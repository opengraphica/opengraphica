<template>
    <div ref="overlay" class="og-canvas-overlay is-full-canvas-area">
        <div
            ref="drawBoundsContainer"
            class="og-canvas-overlay-draw-bounds"
        >
            <svg
                v-if="selectedLayerSvgPaths.length > 0"
                :width="svgBoundsWidth"
                :height="svgBoundsHeight"
                :viewBox="`0 0 ${svgBoundsWidth} ${svgBoundsHeight}`"
                xmlns="http://www.w3.org/2000/svg"
            >
                <template v-for="svgPath of selectedLayerSvgPaths" :key="svgPath">
                    <path :d="svgPath" stroke="#777" :stroke-width="svgPathStrokeWidth" fill="transparent"/>
                    <path :d="svgPath" stroke="white" :stroke-width="svgPathStrokeWidth" :stroke-dasharray="svgPathStrokeDashArray" fill="transparent"/>
                </template>
            </svg>
        </div>
        <div ref="drawBrushContainer" class="og-canvas-overlay-draw-brush" dir="ltr">
            <svg
                width="2"
                height="2"
                viewBox="-.5 -.5 2 2"
                :style="{
                    transform: `rotate(${cursorHoverAngle}rad) scale(${brushSize * zoom},${brushSize * zoom})`,
                    position: 'absolute',
                    left: transformedCursorHoverX - 1 + 'px',
                    top: transformedCursorHoverY - 1 + 'px'
                }"
                xmlns="http://www.w3.org/2000/svg">
                <path :d="brushShapePath" stroke="#333333" :stroke-width="drawPreviewStrokeWidth / brushSize" fill="transparent"/>
                <path :d="brushShapePath" stroke="white" :stroke-width="drawPreviewStrokeWidth / brushSize * .8" stroke-dasharray="2%" fill="transparent"/>
            </svg>
        </div>
    </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch, toRefs } from 'vue';
import { union, Paths64, FillRule } from 'clipper2-ts';
import { brushShapePath, brushSize, cursorHoverPosition, cursorHoverAngle } from '@/tools/store/draw-brush-state';

import appEmitter, { type AppEmitterEvents } from '@/lib/emitter';
import { findPointListBounds } from '@/lib/math';

import canvasStore from '@/store/canvas';
import workingFileStore, { getSelectedLayers, getLayerBoundingPoints } from '@/store/working-file';

const devicePixelRatio = window.devicePixelRatio || 1;

const { transform, viewWidth, viewHeight, viewDirty } = toRefs(canvasStore.state);

const transformedCursorHoverX = ref(0);
const transformedCursorHoverY = ref(0);

const selectedLayerBoundaryPoints = ref<DOMPoint[][]>([]);
const selectedLayerBounds = ref<ReturnType<typeof findPointListBounds>>({ left: 0, right: 1, top: 0, bottom: 1 });
const selectedLayerSvgPaths = ref<string[]>([]);

const zoom = computed<number>(() => {
    const decomposedTransform = canvasStore.state.decomposedTransform;
    let appliedZoom: number = decomposedTransform.scaleX / devicePixelRatio;
    return appliedZoom;
});

const svgBoundsWidth = computed<number>(() => {
    return viewWidth.value / devicePixelRatio;
});
const svgBoundsHeight = computed<number>(() => {
    return viewHeight.value / devicePixelRatio;
});
const svgPathStrokeWidth = computed<number>(() => {
    return 1;
});
const svgPathStrokeDashArray = computed<number>(() => {
    // Don't allow this number to get too small at high zoom levels because it tanks performance.
    const decomposedTransform = canvasStore.state.decomposedTransform;
    let appliedZoom: number = decomposedTransform.scaleX / devicePixelRatio;
    return Math.max(svgPathStrokeWidth.value * 4, Math.round(appliedZoom));
});

const drawPreviewStrokeWidth = computed<number>(() => {
    return 1.25 / zoom.value;
});

watch(() => workingFileStore.state.selectedLayerIds, () => {
    calculateSelectedLayerBounds();
}, { immediate: true });

watch([selectedLayerBounds, selectedLayerBoundaryPoints, viewDirty], () => {
    const svgPaths: string[] = [];
    for (const path of selectedLayerBoundaryPoints.value) {
        const transformedPoints = path.map((point) => {
            return point.matrixTransform(new DOMMatrix().scale(1 / devicePixelRatio).multiply(transform.value));
        });
        if (transformedPoints.length > 1) {
            let draw = 'M' + transformedPoints[0].x + ' ' + transformedPoints[0].y;
            for (let i = 1; i < transformedPoints.length; i++) {
                const point = transformedPoints[i];
                draw += ' L ' + point.x + ' ' + point.y;
            }
            draw += ' z';
            svgPaths.push(draw);
        }
    }
    selectedLayerSvgPaths.value = svgPaths;
});

watch([cursorHoverPosition], () => {
    const point = cursorHoverPosition.value.matrixTransform(
        new DOMMatrix().scale(1 / devicePixelRatio).multiply(transform.value)
    );
    transformedCursorHoverX.value = point.x;
    transformedCursorHoverY.value = point.y;
});

onMounted(() => {
    appEmitter.on('editor.history.step', onHistoryStep);
});

onUnmounted(() => {
    appEmitter.off('editor.history.step', onHistoryStep);
});

function onHistoryStep(event?: AppEmitterEvents['editor.history.step']) {
    if (!event) return;
    if (
        event.action.id === 'freeTransform'
        || event.action.id === 'rotateLayerClockwise'
        || event.action.id === 'rotateLayerCounterclockwise'
    ) {
        calculateSelectedLayerBounds();
    }
}

function calculateSelectedLayerBounds() {
    const layers = getSelectedLayers();
    
    if (layers.length > 0) {
        const subjectPaths: Paths64 = [];
        const clipPaths: Paths64 = [];
        for (const [layerIndex, layer] of layers.entries()) {
            const path = getLayerBoundingPoints(layer);
            if (layerIndex === 0) {
                subjectPaths.push(path);
            } else {
                clipPaths.push(path);
            }
        }
        const solution = union(subjectPaths, clipPaths, FillRule.EvenOdd);

        selectedLayerBoundaryPoints.value = solution.map((solutions) => {
            return solutions.map(({ x, y }) => new DOMPoint(x, y));
        });
    } else {
        selectedLayerBoundaryPoints.value = [];
    }
    const bounds = findPointListBounds(selectedLayerBoundaryPoints.value.flat());
    bounds.left -= 10;
    bounds.right += 10;
    bounds.top -= 10;
    bounds.bottom += 10;
    selectedLayerBounds.value = bounds;
}
</script>
