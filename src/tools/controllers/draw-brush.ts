import { nextTick, watch, WatchStopHandle } from 'vue';
import { micromark } from 'micromark';

import BaseCanvasMovementController from './base-movement';

import { BrushStroke, type BrushStrokePoint } from '@/lib/brush-stroke';
import appEmitter from '@/lib/emitter';
import { createEmptyCanvas } from '@/lib/image';
import { limitMaxDimension } from '@/lib/math';
import { AsyncCallbackQueue } from '@/lib/timing';
import { dismissTutorialNotification, scheduleTutorialNotification, waitForNoOverlays } from '@/lib/tutorial';
import { t, tm, rt } from '@/i18n';

import canvasStore from '@/store/canvas';
import editorStore from '@/store/editor';
import { createStoredImage } from '@/store/image';
import historyStore, { createHistoryReserveToken, historyReserveQueueFree, historyBlockInteractionUntilComplete } from '@/store/history';
import preferencesStore from '@/store/preferences';
import workingFileStore, { getSelectedLayers, getSelectedLayersLock, getLayerById, ensureUniqueLayerSiblingName } from '@/store/working-file';

import { appliedSelectionMask, activeSelectionMask } from '../store/selection-state';
import {
    cursorHoverPosition, cursorHoverAngle,
    brushSmoothing, brushSpacing, brushColor, brushShape, brushPixelSnap,
    brushSize, brushAngle, brushJitter, brushPressureMinDensity, brushDensity, showBrushDrawer,
    brushPressureMinSize, brushPressureTaper, brushConcentration, brushPressureMinConcentration,
    brushColorBlendingStrength, brushPressureMinColorBlendingStrength,
    brushColorBlendingPersistence, brushHardness, isPreviewingSize,
    colorPalette, colorPaletteIndex,
    applyPixelSnapping
} from '../store/draw-brush-state';

import type { BaseAction } from '@/actions/base';
import { BundleAction } from '@/actions/bundle';
import { ClearSelectionAction } from '@/actions/clear-selection';
import { DeleteLayersAction } from '@/actions/delete-layers';
import { DeleteLayerSelectionAreaAction } from '@/actions/delete-layer-selection-area';
import { InsertLayerAction } from '@/actions/insert-layer';
import { UpdateLayerAction } from '@/actions/update-layer';

import { useRenderer, transferRendererTilesToRasterLayerUpdates } from '@/renderers';

import { WorkingFileLayerLockType } from '@/types/working-file';
import type { StylusPointerEvent } from '@opengraphica/capacitor-stylus';
import type {
    InsertRasterLayerOptions, RendererFrontend, RendererTextureTile,
    UpdateRasterLayerOptions, WorkingFileAnyLayer,
    WorkingFileRasterLayer
} from '@/types';

const devicePixelRatio = window.devicePixelRatio || 1;

export default class CanvasDrawBrushController extends BaseCanvasMovementController {

    private canvasViewDirtyUnwatch: WatchStopHandle | null = null;
    private prepareBrushStrokeUnwatch: WatchStopHandle | null = null;
    private selectedLayerIdsUnwatch: WatchStopHandle | null = null;
    private pointerPenMaxPressureMarginUnwatch: WatchStopHandle | null = null;
    private isPreviewingSizeUnwatch: WatchStopHandle | null = null;

    private renderer: RendererFrontend | null = null;
    private maxTextureSize: number = Infinity;

    private drawingPointerId: number | null = null;
    private drawingUsePressure: boolean = false;
    private drawingOnLayers: WorkingFileAnyLayer[] = [];
    private drawingBrushStroke: BrushStroke | null = null;
    private isQueueingInput: boolean = false;
    private queuedBrushStrokePoints: Array<BrushStrokePoint> = [];
    private actionQueue: AsyncCallbackQueue = new AsyncCallbackQueue({
        onStart() { historyStore.set('toolBusy', true); },
        onIdle() { historyStore.set('toolBusy', false); },
    });

    private drawLoopDeltaAccumulator: number = 0;
    private drawLoopLastRunTimestamp: number = 0;
    private drawLoopLastPointerMoveTimestamp: number = 0;

    private pointerPenMaxPressureMargin: number = 0;

    private willShowDrawOutsideLayerWarning: boolean = true;

    onEnter(): void {
        super.onEnter();

        this.drawLoop = this.drawLoop.bind(this);

        useRenderer().then((renderer) => {
            this.renderer = renderer;
            this.renderer.getMaxTextureSize().then((maxTextureSize) => {
                this.maxTextureSize = maxTextureSize;
            });
            const selectedLayers = getSelectedLayers();
            if (selectedLayers.length > 0) {
                this.renderer.prepareForBrushStroke({
                    layerWidth: selectedLayers[0].width,
                    layerHeight: selectedLayers[0].height,
                    size: brushSize.value,
                });
            }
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

        this.selectedLayerIdsUnwatch = watch(() => workingFileStore.state.selectedLayerIds, () => {
            this.willShowDrawOutsideLayerWarning = true;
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
        if (!editorStore.state.tutorialFlags.drawBrushToolIntroduction) {
            waitForNoOverlays().then(() => {
                const message = (tm('tutorialTip.drawBrushToolIntroduction.introduction') as string[]).map((message) => {
                    return `<p class="mb-3!">${rt(message)}</p>`;
                }).join('');
                scheduleTutorialNotification({
                    flag: 'drawBrushToolIntroduction',
                    title: t('tutorialTip.drawBrushToolIntroduction.title'),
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
        this.prepareBrushStrokeUnwatch?.();
        this.prepareBrushStrokeUnwatch = null;
        this.pointerPenMaxPressureMarginUnwatch?.();
        this.pointerPenMaxPressureMarginUnwatch = null;
        this.selectedLayerIdsUnwatch?.();
        this.selectedLayerIdsUnwatch = null;
        this.isPreviewingSizeUnwatch?.();
        this.isPreviewingSizeUnwatch = null;

        appEmitter.off('editor.tool.delete', this.onDelete);
        appEmitter.off('editor.tool.selectAll', this.onSelectAll);

        // Tutorial Message
        if (!editorStore.state.tutorialFlags.drawBrushToolIntroduction) {
            dismissTutorialNotification('drawBrushToolIntroduction');
        }

        // Block UI changes until history actions have completed
        historyBlockInteractionUntilComplete();
    }

    onPointerDown(e: PointerEvent) {
        super.onPointerDown(e);

        if (!canvasStore.get('ready')) return;

        if ((e.pointerType === 'pen' || !editorStore.state.isPenUser)) {
            cursorHoverPosition.value = new DOMPoint(
                this.lastCursorX * devicePixelRatio,
                this.lastCursorY * devicePixelRatio,
            ).matrixTransform(canvasStore.state.transform.inverse());
            applyPixelSnapping(cursorHoverPosition.value);
            cursorHoverAngle.value = brushAngle.value + e.twist;
            isPreviewingSize.value = false;
        }

        this.isQueueingInput = false;
        const hasPressure = (e.pointerType === 'pen' || e.pointerType === 'touch') && e.pressure !== 0.0 && e.pressure !== 0.5 && e.pressure !== 1.0;
        if (this.drawingPointerId == null && e.isPrimary && e.button === 0) {
            if (showBrushDrawer.value) {
                showBrushDrawer.value = false;
                return;
            }

            if (
                e.pointerType === 'pen' ||
                (!editorStore.state.isPenUser && e.pointerType === 'mouse')
            ) {
                const { allLocked: isAllLayersLocked } = getSelectedLayersLock(WorkingFileLayerLockType.PIXELS);
                if (isAllLayersLocked) {
                    this.warnAllLayersLocked();
                    return;
                }
                this.drawingPointerId = e.pointerId;
                this.drawingUsePressure = hasPressure;
                this.drawStart(e);
            } else if (e.pointerType === 'touch') {
                this.isQueueingInput = true;
                this.queuedBrushStrokePoints = [];
            }
        }
    }

    onMultiTouchDown() {
        super.onMultiTouchDown();

        if (!canvasStore.get('ready')) return;

        if (this.drawingPointerId != null) return;
        if (showBrushDrawer.value) {
            showBrushDrawer.value = false;
            return;
        }
        if (this.touches.length > 1 && !this.drawingUsePressure) {
            this.drawingPointerId = null;
            this.drawingBrushStroke = null;
        } else if (this.touches.length === 1) {
            const { allLocked: isAllLayersLocked } = getSelectedLayersLock(WorkingFileLayerLockType.PIXELS);
            if (isAllLayersLocked) {
                this.warnAllLayersLocked();
                return;
            }
            const hasPressure = this.touches[0].down.pressure !== 0.0 && this.touches[0].down.pressure !== 0.5 && this.touches[0].down.pressure !== 1.0;
            this.drawingPointerId = this.touches[0].id;
            this.drawingUsePressure = hasPressure;
            this.drawStart(this.touches[0].down);

            for (const point of this.queuedBrushStrokePoints) {
                this.drawingBrushStroke?.addPoint(point);
            }
        }
        if (this.isQueueingInput) {
            this.isQueueingInput = false;
            this.queuedBrushStrokePoints = [];
        }
    }

    protected async drawStart(e: PointerEvent) {
        // Create layer if one does not exist
        const startDrawReserveToken = createHistoryReserveToken();
        await historyStore.dispatch('reserve', { token: startDrawReserveToken });

        const { width, height } = workingFileStore.state;
        const { width: textureWidth, height: textureHeight } = limitMaxDimension(width, height, this.maxTextureSize);
        let selectedLayers = getSelectedLayers().filter(layer => layer.type === 'raster' || layer.type === 'empty');
        const layerActions: BaseAction[] = [];

        // Insert raster layer if none selected
        if (selectedLayers.length === 0) {
            layerActions.push(new InsertLayerAction<InsertRasterLayerOptions>({
                type: 'raster',
                name: ensureUniqueLayerSiblingName(workingFileStore.state.layers[0]?.id, t('toolbar.drawBrush.newBrushLayerName')),
                width: textureWidth,
                height: textureHeight,
                transform: new DOMMatrix().scaleSelf(width / textureWidth, height / textureHeight),
                data: {
                    sourceUuid: await createStoredImage(createEmptyCanvas(textureWidth, textureHeight)),
                },
            }));
        }

        // Convert any empty layers to raster layers
        for (let i = selectedLayers.length - 1; i >= 0; i--) {
            const selectedLayer = selectedLayers[i];
            if (selectedLayer.type === 'empty') {
                layerActions.push(
                    new UpdateLayerAction<UpdateRasterLayerOptions>({
                        id: selectedLayer.id,
                        type: 'raster',
                        width: textureWidth,
                        height: textureHeight,
                        transform: new DOMMatrix().scaleSelf(width / textureWidth, height / textureHeight),
                        data: {
                            sourceUuid: await createStoredImage(createEmptyCanvas(textureWidth, textureHeight)),
                        },
                    }),
                );
            } else if (selectedLayer.type !== 'raster') {
                selectedLayers.splice(i, 1);
            }
        }

        this.actionQueue.push(async () => {
            // Finalize layer creation / conversion actions.
            if (layerActions.length > 0) {
                try {
                    await historyStore.dispatch('runAction', {
                        action: new BundleAction('createDrawLayer', 'action.createDrawLayer', layerActions),
                        reserveToken: startDrawReserveToken,
                    });
                } catch {
                    await historyStore.dispatch('unreserve', { token: startDrawReserveToken });
                }
            } else {
                await historyStore.dispatch('unreserve', { token: startDrawReserveToken });
            }

            await nextTick();

            // Start a brush stroke for each of the selected layers
            selectedLayers = getSelectedLayers<WorkingFileRasterLayer>().filter((layer) => {
                return layer.type === 'raster' && !(layer.lock & WorkingFileLayerLockType.PIXELS);
            });
            this.drawingOnLayers = selectedLayers as WorkingFileAnyLayer[];

            for (const layer of this.drawingOnLayers) {
                await this.renderer?.startBrushStroke({
                    layerId: layer.id,
                    shape: brushShape.value,
                    size: brushSize.value,
                    color: new Float16Array([brushColor.value.r, brushColor.value.g, brushColor.value.b, brushColor.value.alpha]),
                    hardness: brushHardness.value,
                    colorBlendingPersistence: brushColorBlendingPersistence.value,
                });
            }

            // Populate first drawing point
            const transformedPoint = new DOMPoint(
                this.lastCursorX * devicePixelRatio,
                this.lastCursorY * devicePixelRatio,
            ).matrixTransform(canvasStore.state.transform.inverse());
            applyPixelSnapping(transformedPoint);

            const pressure = this.drawingUsePressure ? Math.min(1, (e.pressure) / (1 - this.pointerPenMaxPressureMargin)) : 1;
            const size = brushSize.value * (
                brushPressureMinSize.value + (1 - brushPressureMinSize.value) * Math.pow(pressure, brushPressureTaper.value)
            );
            const density = this.calculateDensity(pressure, size);
            const colorBlendingStrength = brushPressureMinColorBlendingStrength.value + (brushColorBlendingStrength.value - brushPressureMinColorBlendingStrength.value) * pressure;
            const concentration = brushPressureMinConcentration.value + (brushConcentration.value - brushPressureMinConcentration.value) * pressure;
            this.drawingBrushStroke = new BrushStroke(
                brushSmoothing.value,
                brushSpacing.value,
                brushPixelSnap.value,
                brushJitter.value,
                {
                    x: transformedPoint.x,
                    y: transformedPoint.y,
                    density,
                    colorBlendingStrength,
                    concentration,
                    size,
                    tiltX: 0,
                    tiltY: 0,
                    twist: e.twist,
                },
            );

            // Draw first point
            for (const layer of this.drawingOnLayers) {
                this.renderer?.moveBrushStroke(
                    layer.id,
                    transformedPoint.x,
                    transformedPoint.y,
                    size,
                    brushAngle.value + -canvasStore.state.decomposedTransform.rotation + (e.twist ?? 0),
                    density,
                    colorBlendingStrength,
                    concentration,
                );
            }

            window.requestAnimationFrame(this.drawLoop);
        });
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
            this.drawingPointerId === e.pointerId
            || this.isQueueingInput
        ) {
            const transformedPoint = new DOMPoint(
                this.lastCursorX * devicePixelRatio,
                this.lastCursorY * devicePixelRatio,
            ).matrixTransform(canvasStore.state.transform.inverse());
            applyPixelSnapping(transformedPoint);

            const pressure = this.drawingUsePressure ? Math.min(1, (e.pressure) / (1 - this.pointerPenMaxPressureMargin)) : 1;
            const size = brushSize.value * (
                brushPressureMinSize.value + (1 - brushPressureMinSize.value) * Math.pow(pressure, brushPressureTaper.value)
            );
            const density = this.calculateDensity(pressure, size);

            const point: BrushStrokePoint = {
                x: transformedPoint.x,
                y: transformedPoint.y,
                density,
                colorBlendingStrength: brushPressureMinColorBlendingStrength.value + (brushColorBlendingStrength.value - brushPressureMinColorBlendingStrength.value) * (1 - pressure),
                concentration: brushPressureMinConcentration.value + (brushConcentration.value - brushPressureMinConcentration.value) * pressure,
                size,
                tiltX: e.tiltX,
                tiltY: e.tiltY,
                twist: e.twist,
            };

            if (this.isQueueingInput) {
                this.queuedBrushStrokePoints.push(point);
            } else {
                this.drawingBrushStroke?.addPoint(point);
            }
            this.drawLoopLastPointerMoveTimestamp = performance.now();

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

    private drawLoop() {
        if (!this.drawingBrushStroke) return;

        const now = performance.now();

        let point: BrushStrokePoint | undefined;
        let count = 0;
        while (this.drawingBrushStroke.hasCollectedPoints()) {
            point = this.drawingBrushStroke.retrieveCatmullRomSegmentPoint();
            if (!point) continue;
            count++;
            this.drawLoopDeltaAccumulator = 0;
            for (const layer of this.drawingOnLayers) {
                this.renderer?.moveBrushStroke(
                    layer.id,
                    point.x,
                    point.y,
                    point.size,
                    brushAngle.value + -canvasStore.state.decomposedTransform.rotation + point.twist,
                    point.density,
                    point.colorBlendingStrength,
                    point.concentration,
                );
            }

            if (count > 60) break;
        }

        if (now - this.drawLoopLastPointerMoveTimestamp > 25) {
            this.drawLoopDeltaAccumulator += now - this.drawLoopLastRunTimestamp;

            if (this.drawLoopDeltaAccumulator > 16.66) {
                this.drawLoopDeltaAccumulator -= 16.66;
                this.drawingBrushStroke.advanceLine();

                if (this.drawLoopDeltaAccumulator > 16.66 * 6) {
                    this.drawLoopDeltaAccumulator = 0;
                }
            }
        }
        this.drawLoopLastRunTimestamp = now;

        window.requestAnimationFrame(this.drawLoop);
    }

    async onPointerUpBeforePurge(e: PointerEvent): Promise<void> {
        super.onPointerUpBeforePurge(e);
        const pointer = this.pointers.filter((pointer) => pointer.id === e.pointerId)[0];
        if (pointer == null || pointer.type === 'touch') return;
        this.drawEnd(e);
    }

    onMultiTouchUp(): void {
        super.onMultiTouchUp();
        if (this.multiTouchDownCount != 1) return;
        const pointer = this.multiTouchDownTouches[0];
        this.drawEnd(pointer.up ?? pointer.down);
    }

    private async drawEnd(e: PointerEvent) {
        editorStore.set('fullyRevealCanvas', false);

        if (this.drawingPointerId === e.pointerId) {
            this.drawingPointerId = null;

            const renderer = this.renderer;

            await this.actionQueue.wait();

            const drawingBrushStroke = this.drawingBrushStroke;
            this.drawingBrushStroke = null;
            const drawingOnLayers = this.drawingOnLayers.slice();
            this.drawingOnLayers = [];

            const collectedTiles: Array<Promise<Array<RendererTextureTile>>> = [];

            if (drawingBrushStroke && renderer) {
                drawingBrushStroke.finalizeLine();
                let point: BrushStrokePoint | undefined;
                while (drawingBrushStroke.hasCollectedPoints()) {
                    point = drawingBrushStroke.retrieveCatmullRomSegmentPoint();
                    if (!point) continue;
                    for (const layer of drawingOnLayers) {
                        renderer.moveBrushStroke(
                            layer.id,
                            point.x,
                            point.y,
                            point.size,
                            brushAngle.value + -canvasStore.state.decomposedTransform.rotation + point.twist,
                            point.density,
                            point.colorBlendingStrength,
                            point.concentration,
                        );
                    }
                }
                while (point = drawingBrushStroke.retrieveFinalPoints()) {
                    for (const layer of drawingOnLayers) {
                        renderer.moveBrushStroke(
                            layer.id,
                            point.x,
                            point.y,
                            point.size,
                            brushAngle.value + -canvasStore.state.decomposedTransform.rotation + point.twist,
                            point.density,
                            point.colorBlendingStrength,
                            point.concentration,
                        );
                    }
                }

                for (const layer of drawingOnLayers) {
                    collectedTiles.push(
                        renderer.stopBrushStroke(
                            layer.id,
                        ),
                    );
                }
            }

            const updateLayerReserveToken = createHistoryReserveToken();
            await historyReserveQueueFree();
            await historyStore.dispatch('reserve', { token: updateLayerReserveToken });

            try {
                const layerActions: BaseAction[] = [];

                for (const [layerIndex, layer] of drawingOnLayers.entries()) {
                    if (layer.type === 'raster') {
                        canvasStore.set('dirty', true);
                        const tiles = await collectedTiles[layerIndex];
                        if (tiles?.length > 0) {
                            const tileUpdates = await transferRendererTilesToRasterLayerUpdates(tiles);
                            layerActions.push(
                                new UpdateLayerAction<UpdateRasterLayerOptions>({
                                    id: layer.id,
                                    data: {
                                        tileUpdates,
                                        alreadyRendererd: true,
                                    },
                                }),
                            );
                        }
                    }
                }

                if (layerActions.length > 0) {
                    await historyStore.dispatch('runAction', {
                        action: new BundleAction('updateDrawLayer', 'action.updateDrawLayer', layerActions),
                        reserveToken: updateLayerReserveToken,
                    });
                } else {
                    await historyStore.dispatch('unreserve', { token: updateLayerReserveToken });

                    if (drawingOnLayers.length > 0 && this.willShowDrawOutsideLayerWarning) {
                        this.willShowDrawOutsideLayerWarning = false;
                        appEmitter.emit('app.notify', {
                            type: 'info',
                            title: t('toolbar.drawBrush.error.drawOutsideLayer.title'),
                            message: micromark(t('toolbar.drawBrush.error.drawOutsideLayer.message')),
                            dangerouslyUseHTMLString: true,
                            duration: 12000,
                        });
                    }
                }
            } catch (error) {
                console.error('[src/tools/controllers/draw-brush.ts] Error when creating draw layer updates ', error);
                await historyStore.dispatch('unreserve', { token: updateLayerReserveToken });
            }
        }
    }

    async onStylusButtonDown(e: StylusPointerEvent) {
        super.onStylusButtonDown(e);
        const devicePixelRatio = window.devicePixelRatio || 1;
        const viewTransform = canvasStore.get('transform');
        const viewTransformPoint = new DOMPoint(this.lastStylusButtonX * devicePixelRatio, this.lastStylusButtonY * devicePixelRatio)
            .matrixTransform(viewTransform.inverse());
        const color = await this.renderer?.pickColor(-viewTransformPoint.x, -viewTransformPoint.y);
        if (!color) return;
        colorPalette.value[colorPaletteIndex.value] = color;
    }

    private async onDelete() {
        if (this.drawingPointerId != null) return;
        if (activeSelectionMask.value || appliedSelectionMask.value) {
            const { allLocked: isAllLayersLocked, lockedLayers } = getSelectedLayersLock(WorkingFileLayerLockType.PIXELS | WorkingFileLayerLockType.ALPHA);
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
        const pressureSmoothStep = this.drawingUsePressure ? Math.min(1, 3 * Math.pow(pressure, 2) - 2 * Math.pow(pressure, 3)) : 0.8;
        const linearPressure = (brushPressureMinDensity.value + (brushDensity.value - brushPressureMinDensity.value) * pressureSmoothStep);
        const stampCount = Math.min(1 / (brushSpacing.value * 2), size);
        const stampAlpha = Math.max(1 - Math.pow(1 - linearPressure, 1 / stampCount), 1 / 255);
        return stampAlpha;
    }

    warnAllLayersLocked() {
        appEmitter.emit('app.notify', {
            type: 'info',
            title: t('toolbar.drawBrush.error.drawLockedLayer.title'),
            message: t('toolbar.drawBrush.error.drawLockedLayer.message'),
            duration: 8000,
        });
    }

    protected handleCursorIcon() {
        const newIcon = super.handleCursorIcon();
        canvasStore.set('cursor', newIcon);
        return newIcon;
    }
}
