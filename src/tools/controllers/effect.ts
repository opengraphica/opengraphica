import BaseCanvasMovementController from './base-movement';

import { dismissTutorialNotification, scheduleTutorialNotification, waitForNoOverlays } from '@/lib/tutorial';
import { drawWorkingFileToCanvas2d } from '@/lib/canvas';
import appEmitter from '@/lib/emitter';
import { isInput } from '@/lib/events';

import canvasStore from '@/store/canvas';
import editorStore from '@/store/editor';
import historyStore from '@/store/history';
import workingFileStore, { getSelectedLayersLock, getCanvasRenderingContext2DSettings } from '@/store/working-file';

import { appliedSelectionMask, activeSelectionMask } from '../store/selection-state';

import { ClearSelectionAction } from '@/actions/clear-selection';
import { DeleteLayersAction } from '@/actions/delete-layers';
import { DeleteLayerSelectionAreaAction } from '@/actions/delete-layer-selection-area';
import { SelectLayersAction } from '@/actions/select-layers';

import { t, tm, rt } from '@/i18n';

import { WorkingFileLayerLockType } from '@/types/working-file';
import type { DrawWorkingFileOptions } from '@/types';

const devicePixelRatio = window.devicePixelRatio || 1;

export default class EffectController extends BaseCanvasMovementController {

    onEnter(): void {
        super.onEnter();

        this.onDelete = this.onDelete.bind(this);
        appEmitter.on('editor.tool.delete', this.onDelete);
        this.onSelectAll = this.onSelectAll.bind(this);
        appEmitter.on('editor.tool.selectAll', this.onSelectAll);

        // Tutorial message
        if (!editorStore.state.tutorialFlags.effectToolIntroduction) {
            waitForNoOverlays().then(() => {
                const message = (tm('tutorialTip.effectToolIntroduction.introduction') as string[]).map((message) => {
                    return `<p class="mb-3!">${rt(message)}</p>`;
                }).join('');
                scheduleTutorialNotification({
                    flag: 'effectToolIntroduction',
                    title: t('tutorialTip.effectToolIntroduction.title'),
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

        appEmitter.off('editor.tool.delete', this.onDelete);
        appEmitter.off('editor.tool.selectAll', this.onSelectAll);

        // Tutorial Message
        if (!editorStore.state.tutorialFlags.effectToolIntroduction) {
            dismissTutorialNotification('effectToolIntroduction');
        }
    }

    onMultiTouchDown() {
        super.onMultiTouchDown();
        if (this.touches.length === 1) {
            this.onPointerClick();
        }
    }

    onPointerDown(e: PointerEvent): void {
        super.onPointerDown(e);
        if (isInput(e.target)) return;
        if (e.isPrimary && ['mouse', 'pen'].includes(e.pointerType) && e.button === 0) {
            this.onPointerClick();
        }
    }

    onPointerMove(e: PointerEvent): void {
        super.onPointerMove(e);
    }

    private async onPointerClick() {
        const { viewTransformPoint } = this.getTransformedCursorInfo();
        const pickLayerId = this.pickLayer(viewTransformPoint);
        if (pickLayerId != null) {
            await historyStore.dispatch('runAction', {
                action: new SelectLayersAction([pickLayerId]),
                mergeWithHistory: 'selectLayers',
            });
        }
    }

    private async onDelete() {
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

    private pickLayer(viewTransformPoint: DOMPoint): number | null {
        const workingCanvas = document.createElement('canvas');
        workingCanvas.width = 1;
        workingCanvas.height = 1;
        const ctx = workingCanvas.getContext('2d', getCanvasRenderingContext2DSettings());
        if (!ctx) return null;
        const initialTransform = new DOMMatrix().translateSelf(-viewTransformPoint.x, -viewTransformPoint.y);
        const selectionTest: DrawWorkingFileOptions['selectionTest'] = {
            point: new DOMPoint(),
            resultId: undefined,
            resultPixelTest: undefined,
        };
        drawWorkingFileToCanvas2d(workingCanvas, ctx, { initialTransform, selectionTest });
        return selectionTest.resultId != null ? selectionTest.resultId : null;
    }

    private getTransformedCursorInfo(): { viewTransformPoint: DOMPoint; } {
        const devicePixelRatio = window.devicePixelRatio || 1;
        const viewTransform = canvasStore.get('transform');
        const viewTransformPoint = new DOMPoint(this.lastCursorX * devicePixelRatio, this.lastCursorY * devicePixelRatio)
            .matrixTransform(viewTransform.inverse());
        return {
            viewTransformPoint,
        };
    }

    protected handleCursorIcon() {
        const newIcon = super.handleCursorIcon();
        canvasStore.set('cursor', newIcon);
        return newIcon;
    }
}
