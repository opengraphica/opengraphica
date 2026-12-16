import { nextTick, watch, WatchStopHandle } from 'vue';
import { micromark } from 'micromark';

import BaseCanvasMovementController from './base-movement';
import { t, tm, rt } from '@/i18n';

import { BrushStroke, type BrushStrokePoint } from '@/lib/brush-stroke';
import appEmitter from '@/lib/emitter';
import { isEqualApprox } from '@/lib/math';
import { dismissTutorialNotification, scheduleTutorialNotification, waitForNoOverlays } from '@/lib/tutorial';
import { createPathBrushStroke, movePathBrushStroke, stopPathBrushStroke, createBrushShapePathCap, createBrushShapePathLine } from '@/lib/vector-process';

import canvasStore from '@/store/canvas';
import editorStore from '@/store/editor';
import preferencesStore from '@/store/preferences';
import { prepareStoredImageForArchival, prepareStoredImageForEditing } from '@/store/image';
import historyStore, { createHistoryReserveToken, historyReserveQueueFree, historyBlockInteractionUntilComplete } from '@/store/history';
import workingFileStore, { getSelectedLayers, getSelectedLayersLock, getLayerById } from '@/store/working-file';

import { appliedSelectionMask, activeSelectionMask } from '../store/selection-state';
import {
    showBrushDrawer, isPreviewingSize,
    cursorHoverPosition, cursorHoverAngle,
    brushShape, brushSpacing, brushSize, brushOpacity,
    brushPixelSnap, brushHardness, brushPressureMinSize, brushPressureTaper,
    brushAngle, brushDensity, brushPressureMinDensity, brushSmoothing, brushJitter,
    applyPixelSnapping
} from '../store/erase-brush-state';

import type { BaseAction } from '@/actions/base';
import { BundleAction } from '@/actions/bundle';
import { ClearSelectionAction } from '@/actions/clear-selection';
import { DeleteLayersAction } from '@/actions/delete-layers';
import { DeleteLayerSelectionAreaAction } from '@/actions/delete-layer-selection-area';
import { TrimLayerEmptySpaceAction } from '@/actions/trim-layer-empty-space';
import { UpdateLayerAction } from '@/actions/update-layer';

import { useRenderer, transferRendererTilesToRasterLayerUpdates } from '@/renderers';

import { WorkingFileLayerLockType } from '@/types';
import type {
    RendererFrontend, RendererTextureTile, UpdateRasterLayerOptions,
    VectorPathCommandMove, VectorPathCommandLine, WorkingFileAnyLayer
} from '@/types';

const devicePixelRatio = window.devicePixelRatio || 1;

export default class CanvasEraseController extends BaseCanvasMovementController {

    private canvasViewDirtyUnwatch: WatchStopHandle | null = null;
    private brushSizeUnwatch: WatchStopHandle | null = null;
    private selectedLayerIdsUnwatch: WatchStopHandle | null = null;
    private prepareBrushStrokeUnwatch: WatchStopHandle | null = null;
    private pointerPenMaxPressureMarginUnwatch: WatchStopHandle | null = null;
    private isPreviewingSizeUnwatch: WatchStopHandle | null = null;

    private renderer: RendererFrontend | null = null;

    private erasingPointerId: number | null = null;
    private erasingUsePressure: boolean = false;
    private erasingOnLayers: WorkingFileAnyLayer[] = [];
    private erasingBrushStroke: BrushStroke | null = null;
    private isQueueingInput: boolean = false;
    private queuedBrushStrokePoints: Array<BrushStrokePoint> = [];

    private eraseLoopDeltaAccumulator: number = 0;
    private eraseLoopLastRunTimestamp: number = 0;
    private eraseLoopLastPointerMoveTimestamp: number = 0;

    private pointerPenMaxPressureMargin: number = 0;

    private selectionHasVectorLayers: boolean = false;
    private vectorPathBrushStrokeIndex: number = -1;
    private layerIdsNeedTrim: Set<number> = new Set();

    private willShowEraseOutsideLayerWarning: boolean = true;

    onEnter(): void {
        super.onEnter();

        this.layerIdsNeedTrim.clear();

        this.eraseLoop = this.eraseLoop.bind(this);

        useRenderer().then((renderer) => {
            this.renderer = renderer;
        });

        this.canvasViewDirtyUnwatch = watch(() => canvasStore.state.viewDirty, () => {
            if (isPreviewingSize.value) return;
            if (brushPixelSnap.value) {
                cursorHoverPosition.value = new DOMPoint(
                    this.lastCursorX * devicePixelRatio,
                    this.lastCursorY * devicePixelRatio,
                ).matrixTransform(canvasStore.state.transform.inverse());
                applyPixelSnapping(cursorHoverPosition.value);
            }
        });

        this.selectedLayerIdsUnwatch = watch(() => workingFileStore.state.selectedLayerIds, (newIds, oldIds) => {
            const unusedOldIds = oldIds?.filter(id => newIds.indexOf(id) === -1) ?? [];
            for (const layerId of unusedOldIds) {
                const layer = getLayerById(layerId);
                if (layer?.type === 'raster') {
                    prepareStoredImageForArchival(layer.data.sourceUuid);
                }
            }
            this.selectionHasVectorLayers = false;
            for (const layerId of newIds) {
                const layer = getLayerById(layerId);
                if (layer?.type === 'raster') {
                    prepareStoredImageForEditing(layer.data.sourceUuid);
                } else if (layer?.type === 'vector') {
                    this.selectionHasVectorLayers = true;
                }
            }
            this.willShowEraseOutsideLayerWarning = true;
        }, { immediate: true });

        this.pointerPenMaxPressureMarginUnwatch = watch(() => preferencesStore.state.pointerPenMaxPressureMargin, (pointerPenMaxPressureMargin) => {
            this.pointerPenMaxPressureMargin = pointerPenMaxPressureMargin;
        }, { immediate: true });

        this.prepareBrushStrokeUnwatch = watch(() => [workingFileStore.state.selectedLayerIds, brushSize.value, isPreviewingSize.value], () => {
            if (!isPreviewingSize.value) {
                const selectedLayers = getSelectedLayers();
                if (selectedLayers.length > 0) {
                    this.renderer?.prepareForBrushStroke({
                        layerWidth: selectedLayers[0].width,
                        layerHeight: selectedLayers[0].height,
                        size: brushSize.value,
                    });
                }
            }
        });

        this.isPreviewingSizeUnwatch = watch(() => isPreviewingSize.value, () => {
            if (isPreviewingSize.value) {
                cursorHoverPosition.value = new DOMPoint(
                    canvasStore.get('dndAreaOffsetLeft') + canvasStore.get('dndAreaLeft') + canvasStore.get('dndAreaWidth') / 2,
                    canvasStore.get('dndAreaOffsetTop') + canvasStore.get('dndAreaTop') + canvasStore.get('dndAreaHeight') / 2,
                ).matrixTransform(canvasStore.state.transform.inverse());
                applyPixelSnapping(cursorHoverPosition.value);
            } else {
                cursorHoverPosition.value = new DOMPoint(
                    -100000000000,
                    -100000000000,
                );
            }
        });

        this.onDelete = this.onDelete.bind(this);
        appEmitter.on('editor.tool.delete', this.onDelete);
        this.onSelectAll = this.onSelectAll.bind(this);
        appEmitter.on('editor.tool.selectAll', this.onSelectAll);

        cursorHoverPosition.value = new DOMPoint(
            -100000000000,
            -100000000000,
        );
        cursorHoverAngle.value = 0;

        // Tutorial message
        if (!editorStore.state.tutorialFlags.eraseToolIntroduction) {
            waitForNoOverlays().then(() => {
                const message = (tm('tutorialTip.eraseToolIntroduction.introduction') as string[]).map((message) => {
                    return `<p class="mb-3!">${rt(message)}</p>`;
                }).join('');
                scheduleTutorialNotification({
                    flag: 'eraseToolIntroduction',
                    title: t('tutorialTip.eraseToolIntroduction.title'),
                    message: {
                        touch: message,
                        mouse: message,
                    },
                });
            });
        }

    }

    onLeave(): void {
        super.onLeave();

        this.renderer?.disposeCachedResources();

        showBrushDrawer.value = false;

        this.canvasViewDirtyUnwatch?.();
        this.canvasViewDirtyUnwatch = null;
        this.brushSizeUnwatch?.();
        this.brushSizeUnwatch = null;
        this.selectedLayerIdsUnwatch?.();
        this.selectedLayerIdsUnwatch = null;
        this.pointerPenMaxPressureMarginUnwatch?.();
        this.pointerPenMaxPressureMarginUnwatch = null;
        this.prepareBrushStrokeUnwatch?.();
        this.prepareBrushStrokeUnwatch = null;
        this.isPreviewingSizeUnwatch?.();
        this.isPreviewingSizeUnwatch = null;

        appEmitter.off('editor.tool.delete', this.onDelete);
        appEmitter.off('editor.tool.selectAll', this.onSelectAll);

        for (const layer of getSelectedLayers()) {
            if (layer.type === 'raster') {
                prepareStoredImageForArchival(layer.data.sourceUuid);
            }
        }

        if (this.layerIdsNeedTrim.size > 0) {
            const trimActions: TrimLayerEmptySpaceAction[] = [];
            for (const layerId of this.layerIdsNeedTrim) {
                trimActions.push(
                    new TrimLayerEmptySpaceAction(layerId),
                );
            }
            historyStore.dispatch('runAction', {
                action: new BundleAction('trimLayerEmptySpace', 'action.trimLayerEmptySpace', trimActions),
            });
            this.layerIdsNeedTrim.clear();
        }

        // Tutorial Message
        if (!editorStore.state.tutorialFlags.eraseToolIntroduction) {
            dismissTutorialNotification('eraseToolIntroduction');
        }

        // Block UI changes until history actions have completed
        historyBlockInteractionUntilComplete();
    }

    onPointerDown(e: PointerEvent) {
        super.onPointerDown(e);

        if (!canvasStore.get('ready')) return;

        if (e.pointerType === 'pen' || !editorStore.state.isPenUser) {
            cursorHoverPosition.value = new DOMPoint(
                this.lastCursorX * devicePixelRatio,
                this.lastCursorY * devicePixelRatio,
            ).matrixTransform(canvasStore.state.transform.inverse());
            applyPixelSnapping(cursorHoverPosition.value);
            cursorHoverAngle.value = brushAngle.value + e.twist;
            isPreviewingSize.value = false;
        }

        this.isQueueingInput = false;
        const hasPressure = (e.pointerType === 'pen' || e.pointerType === 'touch') && e.pressure !== 0.5 && e.pressure !== 1.0;
        if (this.erasingPointerId == null && e.isPrimary && e.button === 0) {
            if (showBrushDrawer.value) {
                showBrushDrawer.value = false;
                return;
            }

            if (
                e.pointerType === 'pen' ||
                (!editorStore.state.isPenUser && e.pointerType === 'mouse')
            ) {
                const { allLocked: isAllLayersLocked } = getSelectedLayersLock();
                if (isAllLayersLocked) {
                    this.warnAllLayersLocked();
                    return;
                }
                this.erasingPointerId = e.pointerId;
                this.erasingUsePressure = hasPressure;
                this.eraseStart(e);
            } else if (e.pointerType === 'touch') {
                this.isQueueingInput = true;
                this.queuedBrushStrokePoints = [];
            }
        }
    }

    onMultiTouchDown() {
        super.onMultiTouchDown();

        if (!canvasStore.get('ready')) return;

        if (this.erasingPointerId != null) return;
        if (showBrushDrawer.value) {
            showBrushDrawer.value = false;
            return;
        }
        if (this.touches.length > 1 && !this.erasingUsePressure) {
            this.erasingPointerId = null;
            this.erasingBrushStroke = null;
        } else if (this.touches.length === 1) {
            const { allLocked: isAllLayersLocked } = getSelectedLayersLock();
            if (isAllLayersLocked) {
                this.warnAllLayersLocked();
                return;
            }
            this.erasingPointerId = this.touches[0].id;
            this.erasingUsePressure = false;
            this.eraseStart(this.touches[0].down);

            for (const point of this.queuedBrushStrokePoints) {
                this.erasingBrushStroke?.addPoint(point);
            }
        }
        if (this.isQueueingInput) {
            this.isQueueingInput = false;
            this.queuedBrushStrokePoints = [];
        }
    }

    protected async eraseStart(e: PointerEvent) {
        const selectedLayers = getSelectedLayers().filter((layer) => layer.type === 'raster' || layer.type === 'vector');
        if (selectedLayers.length === 0) {
            appEmitter.emit('app.notify', {
                type: 'info',
                title: t('toolbar.eraseBrush.notification.noSelectedLayers.title'),
                message: t('toolbar.eraseBrush.notification.noSelectedLayers.message'),
                duration: 5000,
            });
            return;
        }

        await nextTick();

        // Start a brush stroke for each of the selected layers
        this.erasingOnLayers = (selectedLayers as WorkingFileAnyLayer[]).filter((layer) => {
            return !(layer.lock & WorkingFileLayerLockType.ALPHA) && !(layer.lock & WorkingFileLayerLockType.PIXELS);
        });

        for (const layer of this.erasingOnLayers) {
            await this.renderer?.startBrushStroke({
                layerId: layer.id,
                blendingMode: 'erase',
                shape: brushShape.value,
                size: brushSize.value,
                color: new Float16Array([1, 1, 1, layer.type === 'vector' ? 1 : brushOpacity.value]),
                hardness: layer.type === 'vector' ? 1 : brushHardness.value,
                colorBlendingPersistence: 0,
            });
        }

        // Populate first erasing point
        const transformedPoint = new DOMPoint(
            this.lastCursorX * devicePixelRatio,
            this.lastCursorY * devicePixelRatio,
        ).matrixTransform(canvasStore.state.transform.inverse());
        const pressure = this.erasingUsePressure ? Math.min(1, (e.pressure) / (1 - this.pointerPenMaxPressureMargin)) : 1;
        const size = brushSize.value * (
            brushPressureMinSize.value + (1 - brushPressureMinSize.value) * Math.pow(pressure, brushPressureTaper.value)
        );
        const density = this.calculateDensity(pressure, size);
        this.erasingBrushStroke = new BrushStroke(
            brushSmoothing.value,
            brushSpacing.value,
            brushPixelSnap.value,
            brushJitter.value,
            {
                x: transformedPoint.x,
                y: transformedPoint.y,
                density,
                colorBlendingStrength: 0,
                concentration: 1,
                size,
                tiltX: 0,
                tiltY: 0,
                twist: e.twist,
            },
        );

        // Draw first point
        for (const layer of this.erasingOnLayers) {
            this.renderer?.moveBrushStroke(
                layer.id,
                transformedPoint.x,
                transformedPoint.y,
                size,
                brushAngle.value + -canvasStore.state.decomposedTransform.rotation + (e.twist ?? 0),
                layer.type === 'vector' ? 1 : density,
                0,
                1,
            );
        }
        if (this.selectionHasVectorLayers) {
            this.vectorPathBrushStrokeIndex = await createPathBrushStroke(
                createBrushShapePathCap(
                    transformedPoint.x,
                    transformedPoint.y,
                    brushShape.value,
                    size,
                    e.twist,
                ),
            );
        }

        window.requestAnimationFrame(this.eraseLoop);
    }

    onPointerMove(e: PointerEvent): void {
        super.onPointerMove(e);

        if ((e.pointerType === 'pen' || !editorStore.state.isPenUser) && !isPreviewingSize.value) {
            if (this.moveTranslateStart == null) {
                cursorHoverPosition.value = new DOMPoint(
                    this.lastCursorX * devicePixelRatio,
                    this.lastCursorY * devicePixelRatio,
                ).matrixTransform(canvasStore.state.transform.inverse());
                applyPixelSnapping(cursorHoverPosition.value);
                cursorHoverAngle.value = brushAngle.value + e.twist;
            } else {
                cursorHoverPosition.value = new DOMPoint(
                    -100000000000,
                    -100000000000,
                );
            }
        }

        if (
            this.erasingPointerId === e.pointerId
            || this.isQueueingInput
        ) {
            const transformedPoint = new DOMPoint(
                this.lastCursorX * devicePixelRatio,
                this.lastCursorY * devicePixelRatio,
            ).matrixTransform(canvasStore.state.transform.inverse());

            const pressure = this.erasingUsePressure ? Math.min(1, (e.pressure) / (1 - this.pointerPenMaxPressureMargin)) : 1;
            const size = brushSize.value * (
                brushPressureMinSize.value + (1 - brushPressureMinSize.value) * Math.pow(pressure, brushPressureTaper.value)
            );
            const density = this.calculateDensity(pressure, size);

            const point: BrushStrokePoint = {
                x: transformedPoint.x,
                y: transformedPoint.y,
                density,
                colorBlendingStrength: 0,
                concentration: 1,
                size,
                tiltX: e.tiltX,
                tiltY: e.tiltY,
                twist: e.twist,
            };

            if (this.isQueueingInput) {
                this.queuedBrushStrokePoints.push(point);
            } else {
                this.erasingBrushStroke?.addPoint(point);
            }
            this.eraseLoopLastPointerMoveTimestamp = performance.now();

            if (
                this.lastCursorX < canvasStore.state.dndAreaLeft / devicePixelRatio
                || this.lastCursorX > (canvasStore.state.dndAreaLeft + canvasStore.state.dndAreaWidth) / devicePixelRatio
                || this.lastCursorY < canvasStore.state.dndAreaTop / devicePixelRatio
                || this.lastCursorY > (canvasStore.state.dndAreaTop + canvasStore.state.dndAreaHeight) / devicePixelRatio
            ) {
                editorStore.set('fullyRevealCanvas', true);
            }
        }
    }

    private eraseLoop() {
        if (!this.erasingBrushStroke) return;

        const now = performance.now();

        let point: BrushStrokePoint | undefined;
        let count = 0;
        while (this.erasingBrushStroke.hasCollectedPoints()) {
            point = this.erasingBrushStroke.retrieveCatmullRomSegmentPoint();
            if (!point) continue;
            count++;
            this.eraseLoopDeltaAccumulator = 0;
            for (const layer of this.erasingOnLayers) {
                this.renderer?.moveBrushStroke(
                    layer.id,
                    point.x,
                    point.y,
                    point.size,
                    brushAngle.value + -canvasStore.state.decomposedTransform.rotation + point.twist,
                    layer.type === 'vector' ? 1 : point.density,
                    point.colorBlendingStrength,
                    point.concentration,
                );
            }
            if (this.selectionHasVectorLayers) {
                const prevPoint = this.erasingBrushStroke.previousRetrievedPoint1;
                if (
                    !isEqualApprox(point.x, prevPoint.x)
                    || !isEqualApprox(point.y, prevPoint.y)
                    || !isEqualApprox(point.size, prevPoint.size)
                    || !isEqualApprox(point.twist, prevPoint.twist)
                ) {
                    movePathBrushStroke(
                        this.vectorPathBrushStrokeIndex,
                        createBrushShapePathLine(
                            point.x,
                            point.y,
                            prevPoint.x,
                            prevPoint.y,
                            this.erasingBrushStroke.previousRetrievedPoint2.x,
                            this.erasingBrushStroke.previousRetrievedPoint2.y,
                            brushShape.value,
                            point.size,
                            prevPoint.size,
                            brushAngle.value + -canvasStore.state.decomposedTransform.rotation + point.twist,
                            brushAngle.value + -canvasStore.state.decomposedTransform.rotation + prevPoint.twist,
                        ),
                    );
                }
            }

            if (count > 60) break;
        }

        if (now - this.eraseLoopLastPointerMoveTimestamp > 25) {
            this.eraseLoopDeltaAccumulator += now - this.eraseLoopLastRunTimestamp;

            if (this.eraseLoopDeltaAccumulator > 16.66) {
                this.eraseLoopDeltaAccumulator -= 16.66;
                this.erasingBrushStroke.advanceLine();

                if (this.eraseLoopDeltaAccumulator > 16.66 * 6) {
                    this.eraseLoopDeltaAccumulator = 0;
                }
            }
        }
        this.eraseLoopLastRunTimestamp = now;

        window.requestAnimationFrame(this.eraseLoop);
    }

    async onPointerUpBeforePurge(e: PointerEvent): Promise<void> {
        super.onPointerUpBeforePurge(e);
        const pointer = this.pointers.filter((pointer) => pointer.id === e.pointerId)[0];
        if (pointer == null || pointer.type === 'touch') return;
        this.eraseEnd(e);
    }

    onMultiTouchUp(): void {
        super.onMultiTouchUp();
        if (this.multiTouchDownCount != 1) return;
        const pointer = this.multiTouchDownTouches[0];
        this.eraseEnd(pointer.up ?? pointer.down);
    }

    private async eraseEnd(e: PointerEvent) {
        editorStore.set('fullyRevealCanvas', false);

        if (this.erasingPointerId === e.pointerId) {
            this.erasingPointerId = null;

            const collectedTiles: Array<Promise<Array<RendererTextureTile>>> = [];
            let vectorClipPath: Array<Array<VectorPathCommandMove | VectorPathCommandLine>> = [];

            if (this.erasingBrushStroke && this.renderer) {
                this.erasingBrushStroke.finalizeLine();
                let point: BrushStrokePoint | undefined = undefined;
                while (this.erasingBrushStroke.hasCollectedPoints()) {
                    point = this.erasingBrushStroke.retrieveCatmullRomSegmentPoint();
                    if (!point) continue;
                    for (const layer of this.erasingOnLayers) {
                        this.renderer.moveBrushStroke(
                            layer.id,
                            point.x,
                            point.y,
                            point.size,
                            brushAngle.value + -canvasStore.state.decomposedTransform.rotation + point.twist,
                            layer.type === 'vector' ? 1 : point.density,
                            point.colorBlendingStrength,
                            point.concentration,
                        );
                    }
                    if (this.selectionHasVectorLayers) {
                        await movePathBrushStroke(
                            this.vectorPathBrushStrokeIndex,
                            createBrushShapePathLine(
                                point.x,
                                point.y,
                                this.erasingBrushStroke.previousRetrievedPoint1.x,
                                this.erasingBrushStroke.previousRetrievedPoint1.y,
                                this.erasingBrushStroke.previousRetrievedPoint2.x,
                                this.erasingBrushStroke.previousRetrievedPoint2.y,
                                brushShape.value,
                                point.size,
                                this.erasingBrushStroke.previousRetrievedPoint1.size,
                                brushAngle.value + -canvasStore.state.decomposedTransform.rotation + point.twist,
                                brushAngle.value + -canvasStore.state.decomposedTransform.rotation + this.erasingBrushStroke.previousRetrievedPoint1.twist,
                            ),
                        );
                    }
                }
                while (point = this.erasingBrushStroke.retrieveFinalPoints()) {
                    for (const layer of this.erasingOnLayers) {
                        this.renderer.moveBrushStroke(
                            layer.id,
                            point.x,
                            point.y,
                            point.size,
                            brushAngle.value + -canvasStore.state.decomposedTransform.rotation + point.twist,
                            layer.type === 'vector' ? 1 : point.density,
                            point.colorBlendingStrength,
                            point.concentration,
                        );
                    }
                    if (this.selectionHasVectorLayers) {
                        await movePathBrushStroke(
                            this.vectorPathBrushStrokeIndex,
                            createBrushShapePathLine(
                                point.x,
                                point.y,
                                this.erasingBrushStroke.previousRetrievedPoint1.x,
                                this.erasingBrushStroke.previousRetrievedPoint1.y,
                                this.erasingBrushStroke.previousRetrievedPoint2.x,
                                this.erasingBrushStroke.previousRetrievedPoint2.y,
                                brushShape.value,
                                point.size,
                                this.erasingBrushStroke.previousRetrievedPoint1.size,
                                brushAngle.value + -canvasStore.state.decomposedTransform.rotation + point.twist,
                                brushAngle.value + -canvasStore.state.decomposedTransform.rotation + this.erasingBrushStroke.previousRetrievedPoint1.twist,
                            ),
                        );
                    }
                }
                if (this.selectionHasVectorLayers && this.erasingBrushStroke.lastCollectedPoint1) {
                    const point = this.erasingBrushStroke.lastCollectedPoint1;
                    await movePathBrushStroke(
                        this.vectorPathBrushStrokeIndex,
                        createBrushShapePathCap(
                            point.x,
                            point.y,
                            brushShape.value,
                            point.size,
                            brushAngle.value + -canvasStore.state.decomposedTransform.rotation + point.twist,
                        ),
                    );
                }

                for (const layer of this.erasingOnLayers) {
                    collectedTiles.push(
                        this.renderer.stopBrushStroke(
                            layer.id,
                        ),
                    );
                }
                if (this.selectionHasVectorLayers) {
                    vectorClipPath = await stopPathBrushStroke(this.vectorPathBrushStrokeIndex);
                }
            }

            const erasingOnLayers = this.erasingOnLayers.slice();
            this.erasingBrushStroke = null;
            this.erasingOnLayers = [];

            const updateLayerReserveToken = createHistoryReserveToken();

            await historyReserveQueueFree();

            await historyStore.dispatch('reserve', { token: updateLayerReserveToken });

            const layerActions: BaseAction[] = [];

            for (const [layerIndex, layer] of erasingOnLayers.entries()) {
                if (layer.type === 'raster') {

                    const tiles = await collectedTiles[layerIndex];
                    if (tiles?.length > 0) {
                        layerActions.push(
                            new UpdateLayerAction<UpdateRasterLayerOptions>({
                                id: layer.id,
                                data: {
                                    tileUpdates: await transferRendererTilesToRasterLayerUpdates(tiles),
                                    alreadyRendererd: true,
                                },
                            }),
                        );
                    }

                } else if (layer.type === 'vector') {

                    layerActions.push(
                        new DeleteLayerSelectionAreaAction(
                            [layer.id],
                            {
                                appliedSelectionPaths: vectorClipPath,
                                clearSelection: false,
                            },
                        ),
                    );
                    this.layerIdsNeedTrim.add(layer.id);

                }
            }

            if (layerActions.length > 0) {
                await historyStore.dispatch('runAction', {
                    action: new BundleAction('updateEraseLayer', 'action.updateEraseLayer', layerActions),
                    reserveToken: updateLayerReserveToken,
                });
            } else {
                await historyStore.dispatch('unreserve', { token: updateLayerReserveToken });

                if (erasingOnLayers.length > 0 && this.willShowEraseOutsideLayerWarning) {
                    this.willShowEraseOutsideLayerWarning = false;
                    appEmitter.emit('app.notify', {
                        type: 'info',
                        title: t('toolbar.eraseBrush.error.eraseOutsideLayer.title'),
                        message: micromark(t('toolbar.eraseBrush.error.eraseOutsideLayer.message')),
                        dangerouslyUseHTMLString: true,
                        duration: 12000,
                    });
                }
            }

        }
    }

    private async onDelete() {
        if (this.erasingPointerId != null) return;
        if (activeSelectionMask.value || appliedSelectionMask.value) {
            const { allLocked: isAllLayersLocked, lockedLayers } = getSelectedLayersLock();
            if (!isAllLayersLocked) {
                await historyStore.dispatch('runAction', {
                    action: new DeleteLayerSelectionAreaAction(workingFileStore.state.selectedLayerIds),
                });
            }
            if (lockedLayers.length > 0) {
                appEmitter.emit('app.notify', {
                    type: 'error',
                    title: t('toolbar.selection.notification.deleteSelectionLocked.title'),
                    message: t('toolbar.selection.notification.deleteSelectionLocked.message'),
                    duration: 8000,
                });
            }
        } else if (workingFileStore.state.selectedLayerIds.length > 0) {
            await historyStore.dispatch('runAction', {
                action: new DeleteLayersAction(workingFileStore.state.selectedLayerIds),
            });
        }
    }

    private onSelectAll() {
        if (activeSelectionMask.value || appliedSelectionMask.value) {
            historyStore.dispatch('runAction', {
                action: new ClearSelectionAction(),
            });
        }
    }

    private calculateDensity(pressure: number, size: number): number {
        const pressureSmoothStep = this.erasingUsePressure ? Math.min(1, 3 * Math.pow(pressure, 2) - 2 * Math.pow(pressure, 3)) : 0.8;
        const linearPressure = (brushPressureMinDensity.value + (brushDensity.value - brushPressureMinDensity.value) * pressureSmoothStep);
        const stampCount = Math.min(1 / (brushSpacing.value * 2), size);
        const stampAlpha = Math.max(1 - Math.pow(1 - linearPressure, 1 / stampCount), 1 / 255);
        return stampAlpha;
    }

    warnAllLayersLocked() {
        appEmitter.emit('app.notify', {
            type: 'info',
            title: t('toolbar.eraseBrush.error.eraseLockedLayer.title'),
            message: t('toolbar.eraseBrush.error.eraseLockedLayer.message'),
            duration: 8000,
        });
    }

    protected handleCursorIcon() {
        const newIcon = super.handleCursorIcon();
        canvasStore.set('cursor', newIcon);
        return newIcon;
    }

}
