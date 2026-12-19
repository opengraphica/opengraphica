<template>
    <div class="flex container items-center justify-center mx-auto">
        <div v-if="isExtendingPaths" class="og-toolbar-edit-confirm">
            {{ t('toolbar.drawShape.extendingShape') }}
            <el-button plain size="small" class="ml-3!" @click="onDoneExtending()">
                <span class="bi bi-check-circle-fill mr-2" aria-hidden="true" /> {{ t('button.done') }}
            </el-button>
        </div>
        <div class="og-toolbar-overlay" :class="{ 'is-active': isExtendingPaths }">
            <div class="og-toolbar-tool-selector">
                <span class="bi bi-shapes my-1" aria-hidden="true"></span>
                <span class="og-toolbar-tool-selector__description">
                    {{ t('toolbar.general.settings') }}
                </span>
            </div>
            <el-horizontal-scrollbar-arrows>
                <!-- Shape -->
                <el-input-group :prepend-tooltip="t('toolbar.drawShape.shapeType.label')">
                    <template #prepend>
                        <span class="bi" aria-hidden="true" :class="{
                            'bi-square': selectedShapeType === 'rectangle',
                            'bi-circle': selectedShapeType === 'circle',
                            'bi-ellipse': selectedShapeType === 'ellipse',
                            'bi-line-shape': selectedShapeType === 'line',
                            'bi-polyline': selectedShapeType === 'polyline',
                            'bi-hexagon': selectedShapeType === 'polygon',
                            'bi-bezier': selectedShapeType === 'path',
                        }" />
                    </template>
                    <el-select
                        :aria-label="t('toolbar.drawShape.shapeType.label')"
                        v-model="selectedShapeType"
                        size="small" style="width: 6rem"
                        @change="onChangeSelectedShapeType"
                    >
                        <el-option :label="t('toolbar.drawShape.shapeType.rectangle')" value="rectangle">
                            <span class="bi bi-square mr-1" aria-hidden="true" /> {{ t('toolbar.drawShape.shapeType.rectangle') }}
                        </el-option>
                        <el-option :label="t('toolbar.drawShape.shapeType.circle')" value="circle">
                            <span class="bi bi-circle mr-1" aria-hidden="true" /> {{ t('toolbar.drawShape.shapeType.circle') }}
                        </el-option>
                        <el-option :label="t('toolbar.drawShape.shapeType.ellipse')" value="ellipse">
                            <span class="bi bi-ellipse mr-1" aria-hidden="true" /> {{ t('toolbar.drawShape.shapeType.ellipse') }}
                        </el-option>
                        <el-option :label="t('toolbar.drawShape.shapeType.line')" value="line">
                            <span class="bi bi-line-shape mr-1" aria-hidden="true" /> {{ t('toolbar.drawShape.shapeType.line') }}
                        </el-option>
                        <el-option :label="t('toolbar.drawShape.shapeType.polyline')" value="polyline">
                            <span class="bi bi-polyline mr-1" aria-hidden="true" /> {{ t('toolbar.drawShape.shapeType.polyline') }}
                        </el-option>
                        <el-option :label="t('toolbar.drawShape.shapeType.polygon')" value="polygon">
                            <span class="bi bi-hexagon mr-1" aria-hidden="true" /> {{ t('toolbar.drawShape.shapeType.polygon') }}
                        </el-option>
                        <!--el-option :label="t('toolbar.drawShape.shapeType.path')" value="path">
                            <span class="bi bi-bezier mr-1" aria-hidden="true" /> {{ t('toolbar.drawShape.shapeType.path') }}
                        </el-option-->
                    </el-select>
                </el-input-group>
                <!-- Style -->
                <div class="og-button-group ml-3!">
                    <og-button v-model:pressed="fillStyleDockVisible" outline solid small toggle
                        @click="fillStyleDockLeft = 0; fillStyleDockTop = 0;">
                        <i class="bi bi-palette-fill mr-1" aria-hidden="true" />
                        {{ t('toolbar.drawShape.fillStyle.label') }}
                        <div
                            :style="{ backgroundImage: `url('${assetsBasePath}images/transparency-bg.png')` }"
                            class="rounded-sm ml-2"
                        >
                            <div
                                :style="{
                                    'background': fillColor?.style,
                                }"
                                class="w-4 h-4 rounded-sm"
                            />
                        </div>
                    </og-button>
                    <og-button v-model:pressed="strokeStyleDockVisible" outline solid small toggle
                        @click="strokeStyleDockLeft = 0; strokeStyleDockTop = 0;">
                        {{ t('toolbar.drawShape.strokeStyle.label') }}
                        <div
                            :style="{ backgroundImage: `url('${assetsBasePath}images/transparency-bg.png')` }"
                            class="rounded-sm ml-2"
                        >
                            <div
                                :style="{
                                    'background': strokeColor?.style,
                                }"
                                class="w-4 h-4 rounded-sm"
                            />
                        </div>
                    </og-button>
                </div>
                <!-- Snapping -->
                <og-button v-model:pressed="snappingDockVisible" outline solid small toggle class="ml-3!"
                    @click="snappingDockLeft = 0; snappingDockTop = 0;">
                    <span class="bi bi-magnet-fill mr-1" aria-hidden="true" />
                    {{ t('toolbar.drawShape.snapping.title') }}
                </og-button>
                <!-- Actions -->
                <el-popover
                    v-model:visible="isActionPopoverVisible"
                    placement="top"
                    popper-class="og-dock-popover"
                    trigger="click"
                    :width="250"
                    :popper-options="{
                        modifiers: [
                            {
                                name: 'computeStyles',
                                options: {
                                    adaptive: false,
                                    enabled: false
                                }
                            }
                        ]
                    }"
                >
                    <template #reference>
                        <og-button outline primary small class="ml-3!">
                            <span class="bi bi-gear-fill mr-1" aria-hidden="true" /> {{ t('toolbar.drawShape.actions.title') }}
                        </og-button>
                    </template>
                    <el-menu class="el-menu--medium el-menu--medium-icons el-menu--borderless my-1" :default-active="actionActiveIndex" @select="onActionSelect($event)">
                        <el-menu-item index="convertToPath">
                            <i class="bi bi-bezier2"></i>
                            <span>{{ t('toolbar.drawShape.actions.convertToPath') }}</span>
                        </el-menu-item>
                    </el-menu>
                </el-popover>
            </el-horizontal-scrollbar-arrows>
        </div>
        <!-- Fill Style Dock -->
        <floating-dock
            v-if="fillStyleDockVisible"
            v-model:top="fillStyleDockTop"
            v-model:left="fillStyleDockLeft"
            :title="t('toolbar.drawShape.fillStyle.label')"
            :visible="floatingDocksVisible"
        >
            <div class="flex flex-wrap gap-2 max-w-105">
                <og-button
                    v-for="(palette, colorIndex) of fillColorPaletteItems"
                    solid icon small toggle="active"
                    :pressed="colorIndex === fillColorPaletteIndex"
                    :aria-label="t('toolbar.drawBrush.brushColor')"
                    class="og-button--color-swatch"
                    :style="{
                        '--og-button-swatch-background': palette.color.style,
                        '--og-button-swatch-color': palette.isLight || palette.color.alpha === 0 ? '#000000' : '#ffffff',
                    }"
                    @click="onClickFillColorPalette($event, colorIndex)"
                >
                    <i :class="palette.color.alpha === 0 ? 'bi bi-ban' : 'bi bi-palette-fill'" aria-hidden="true" />
                </og-button>
                <og-button ref="fillShowColorPaletteSettingsButton" :aria-label="t('button.settings')" small slim @click="onEditFillPaletteSettings()">
                    <span class="bi bi-gear-fill" aria-hidden="true" />
                </og-button>
                <og-popover
                    v-model:visible="fillShowColorPaletteSettings"
                    ref="fillColorPaletteSettingsPopover"
                    placement="top" arrow :offset="16"
                    :reference="fillShowColorPaletteSettingsButton?.$el"
                >
                    <div class="og-popover__content">
                        <el-form action="javascript:void(0)" label-position="top">
                            <el-form-item :label="t('toolbar.drawBrush.paletteCount')" class="!m-0 !p-0 !max-w-30">
                                <div class="flex gap-1">
                                    <og-button small class="px-1" :aria-label="t('button.decrement')" @click="incrementColorPaletteCount(-1)">
                                        <span class="bi bi-dash-square-fill" aria-hidden="true" />
                                    </og-button>
                                    <el-input-number
                                        v-model.lazy="colorPaletteCount"
                                        size="small"
                                        :min="1" :max="19" :step="1"
                                        @keydown.enter="fillShowColorPaletteSettings = false"
                                    />
                                    <og-button small class="px-1" :aria-label="t('button.increment')" @click="incrementColorPaletteCount(1)">
                                        <span class="bi bi-plus-square-fill" aria-hidden="true" />
                                    </og-button>
                                </div>
                            </el-form-item>
                        </el-form>
                    </div>
                </og-popover>
            </div>
        </floating-dock>
        <!-- Stroke Style Dock -->
        <floating-dock
            v-if="strokeStyleDockVisible"
            v-model:top="strokeStyleDockTop"
            v-model:left="strokeStyleDockLeft"
            :title="t('toolbar.drawShape.strokeStyle.label')"
            :visible="floatingDocksVisible"
        >
            <div class="flex flex-col gap-2">
                <div class="flex flex-wrap gap-2 max-w-105">
                    <og-button
                        v-for="(palette, colorIndex) of strokeColorPaletteItems"
                        solid icon small toggle="active"
                        :pressed="colorIndex === strokeColorPaletteIndex"
                        :aria-label="t('toolbar.drawBrush.brushColor')"
                        class="og-button--color-swatch"
                        :style="{
                            '--og-button-swatch-background': palette.color.style,
                            '--og-button-swatch-color': palette.isLight || palette.color.alpha === 0 ? '#000000' : '#ffffff',
                        }"
                        @click="onClickStrokeColorPalette($event, colorIndex)"
                    >
                        <i :class="palette.color.alpha === 0 ? 'bi bi-ban' : 'bi bi-palette-fill'" aria-hidden="true" />
                    </og-button>
                    <og-button ref="strokeShowColorPaletteSettingsButton" :aria-label="t('button.settings')" small slim @click="onEditStrokePaletteSettings()">
                        <span class="bi bi-gear-fill" aria-hidden="true" />
                    </og-button>
                    <og-popover
                        v-model:visible="strokeShowColorPaletteSettings"
                        ref="strokeColorPaletteSettingsPopover"
                        placement="top" arrow :offset="16"
                        :reference="strokeShowColorPaletteSettingsButton?.$el"
                    >
                        <div class="og-popover__content">
                            <el-form action="javascript:void(0)" label-position="top">
                                <el-form-item :label="t('toolbar.drawBrush.paletteCount')" class="!m-0 !p-0 !max-w-30">
                                    <div class="flex gap-1">
                                        <og-button small class="px-1" :aria-label="t('button.decrement')" @click="incrementColorPaletteCount(-1)">
                                            <span class="bi bi-dash-square-fill" aria-hidden="true" />
                                        </og-button>
                                        <el-input-number
                                            v-model.lazy="colorPaletteCount"
                                            size="small"
                                            :min="1" :max="19" :step="1"
                                            @keydown.enter="strokeShowColorPaletteSettings = false"
                                        />
                                        <og-button small class="px-1" :aria-label="t('button.increment')" @click="incrementColorPaletteCount(1)">
                                            <span class="bi bi-plus-square-fill" aria-hidden="true" />
                                        </og-button>
                                    </div>
                                </el-form-item>
                            </el-form>
                        </div>
                    </og-popover>
                </div>
                <div class="flex items-center">
                    <label for="toolbar-draw-shape-stroke-width-slider" class="text-sm mr-4">
                        {{ t('toolbar.drawShape.strokeStyle.width') }}
                    </label>
                    <el-slider
                        id="toolbar-draw-shape-stroke-width-slider"
                        v-model="scaledStrokeWidth"
                        :min="0"
                        :max="1"
                        :step="0.01"
                        :format-tooltip="formatStrokeWidthTooltip"
                        class="!w-30 !max-w-full"
                        @input="onInputStrokeWidth"
                        @change="onChangeStrokeWidth"
                    />
                </div>
            </div>
        </floating-dock>
        <!-- Snapping Dock -->
        <floating-dock
            v-if="snappingDockVisible"
            v-model:top="snappingDockTop"
            v-model:left="snappingDockLeft"
            :visible="floatingDocksVisible"
        >
            <el-form novalidate="novalidate" action="javascript:void(0)">
                <el-form-item class="el-form-item--menu-item el-form-item--has-content-right mb-1" :label="t('toolbar.drawShape.snapping.enableSnapping')">
                    <el-switch v-model="useSnapping" />
                </el-form-item>
                <el-form-item class="el-form-item--menu-item el-form-item--has-content-right mb-1" :label="t('toolbar.drawShape.snapping.canvasEdges')">
                    <el-switch v-model="useCanvasEdgeSnapping" :disabled="!useSnapping" />
                </el-form-item>
                <el-form-item class="el-form-item--menu-item el-form-item--has-content-right mb-1" :label="t('toolbar.drawShape.snapping.controlPoint')">
                    <el-switch v-model="useControlPointSnapping" :disabled="!useSnapping" />
                </el-form-item>
            </el-form>
        </floating-dock>
    </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, onMounted, onUnmounted, watch } from 'vue';
import { useI18n } from '@/i18n';

import {
    isExtendingPaths, selectedShapes, editControlPoints, getSelectedLayerShapeMap,
    selectedEditControlPointIndices, selectedEditControlAttachPointIndices,
    colorPalette, fillColorPaletteIndex, fillColor,
    strokeColorPaletteIndex, strokeColor, strokeWidth,
    drawShapeToolbarEmitter, selectedShapeType,
    useSnapping, useControlPointSnapping, useCanvasEdgeSnapping,
    fillStyleDockVisible, fillStyleDockLeft, fillStyleDockTop,
    strokeStyleDockVisible, strokeStyleDockLeft, strokeStyleDockTop,
    snappingDockVisible, snappingDockLeft, snappingDockTop,
} from '@/tools/store/draw-shape-state';
import preferencesStore from '@/store/preferences';

import ElButton from 'element-plus/lib/components/button/index';
import ElForm, { ElFormItem } from 'element-plus/lib/components/form/index';
import ElHorizontalScrollbarArrows from '@/ui/el/el-horizontal-scrollbar-arrows.vue';
import ElInputGroup from '@/ui/el/el-input-group.vue';
import ElInputNumber from '@/ui/el/el-input-number.vue';
import ElMenu, { ElMenuItem } from 'element-plus/lib/components/menu/index';
import ElPopover from '@/ui/el/el-popover.vue';
import ElSelect, { ElOption } from 'element-plus/lib/components/select/index';
import ElSlider from 'element-plus/lib/components/slider/index';
import ElSwitch from 'element-plus/lib/components/switch/index';

import OgButton from '@/ui/element/button.vue';
import OgPopover from '@/ui/element/popover.vue';
import FloatingDock from '@/ui/dock/floating-dock.vue';

import { ConvertVectorShapesToPathsAction } from '@/actions/convert-vector-shapes-to-paths';

import appEmitter from '@/lib/emitter';
import { colorToLcha } from '@/lib/color';

import { BundleAction } from '@/actions/bundle';
import historyStore from '@/store/history';

import type { RGBAColor } from '@/types';

defineOptions({
    name:'ToolbarDrawShape',
})

const emit = defineEmits(['close']);

const { t } = useI18n();
const assetsBasePath = preferencesStore.state.assetsBasePath;

/*------------*\
| Toolbar Swap |
\*------------*/

const floatingDocksVisible = ref<boolean>(true);

onMounted(() => {
    appEmitter.on('editor.tool.toolbarSwapping', onToolbarSwap);
});

onUnmounted(() => {
    appEmitter.off('editor.tool.toolbarSwapping', onToolbarSwap);
});

function onToolbarSwap() {
    floatingDocksVisible.value = false;
}

/*-------------------*\
| Selected Shape Type |
\*-------------------*/

function onChangeSelectedShapeType() {
    isExtendingPaths.value = false;
}

/*-------------*\
| Color Palette |
\*-------------*/

interface ColorPaletteItem {
    isLight: boolean;
    color: RGBAColor;
}

const fillShowColorPaletteSettings = ref<boolean>(false);
const fillColorPaletteSettingsPopover = ref<typeof OgPopover>();
const strokeShowColorPaletteSettings = ref<boolean>(false);
const strokeColorPaletteSettingsPopover = ref<typeof OgPopover>();

const colorPaletteCount = computed<number>({
    get() {
        return colorPalette.value.length;
    },
    set(count) {
        count = Math.round(count);
        if (isNaN(count)) return;
        if (fillColorPaletteIndex.value >= count) {
            fillColorPaletteIndex.value = 0;
        }
        if (strokeColorPaletteIndex.value >= count) {
            strokeColorPaletteIndex.value = 0;
        }
        if (colorPalette.value.length > count) {
            colorPalette.value = colorPalette.value.slice(0, count);
        } else if (colorPalette.value.length < count) {
            for (let i = colorPalette.value.length; i < count; i++) {
                colorPalette.value.push({
                    is: 'color',
                    r: 0,
                    g: 0,
                    b: 0,
                    alpha: 1,
                    style: '#000000'
                });
            }
        }

        if (fillShowColorPaletteSettings.value) {
            fillColorPaletteSettingsPopover.value?.updatePlacement();
        }
        if (strokeShowColorPaletteSettings.value) {
            strokeColorPaletteSettingsPopover.value?.updatePlacement();
        }
    }
});

function incrementColorPaletteCount(count: number) {
    colorPaletteCount.value = Math.min(19, Math.max(1, colorPaletteCount.value + count));
    if (fillShowColorPaletteSettings.value) {
        fillColorPaletteSettingsPopover.value?.updatePlacement();
    }
    if (strokeShowColorPaletteSettings.value) {
        strokeColorPaletteSettingsPopover.value?.updatePlacement();
    }
}

/*----------*\
| Fill Color |
\*----------*/

const fillShowColorPaletteSettingsButton = ref<typeof OgButton>();

const fillColorPaletteItems = computed<ColorPaletteItem[]>(() => {
    return colorPalette.value.map((color) => {
        return {
            isLight: colorToLcha(color, 'rgba').l > 0.65,
            color,
        }
    });
});

watch(() => fillColor.value, (newFillColor) => {
    const currentPalette = colorPalette.value[fillColorPaletteIndex.value];
    if (currentPalette
        && (
            currentPalette.style === newFillColor.style
            || (
                currentPalette.r === newFillColor.r
                && currentPalette.g === newFillColor.g
                && currentPalette.b === newFillColor.b
                && currentPalette.alpha === newFillColor.alpha
            )
        )
    ) {
        return;
    }

    let palleteIndex = -1;
    for (let [index, color] of colorPalette.value.entries()) {
        if (
            color.style === newFillColor.style
            || (
                color.r === newFillColor.r
                && color.g === newFillColor.g
                && color.b === newFillColor.b
                && color.alpha === newFillColor.alpha
            )
        ) {
            palleteIndex = index;
            break;
        }
    }
    fillColorPaletteIndex.value = palleteIndex;
});

function onClickFillColorPalette(e: MouseEvent, index: number) {
    if (index === fillColorPaletteIndex.value) {
        e.preventDefault();
        appEmitter.emit('app.dialogs.openFromDock', {
            name: 'color-picker',
            props: {
                color: colorPalette.value[index],
            },
            onClose: (event?: any) => {
                if (event?.color) {
                    colorPalette.value[index] = event.color;
                    fillColor.value = colorPalette.value[index];
                    drawShapeToolbarEmitter.emit('fillColorChanged', fillColor.value);
                }
            }
        });
    } else {
        fillColorPaletteIndex.value = index;
        fillColor.value = colorPalette.value[index];
        drawShapeToolbarEmitter.emit('fillColorChanged', fillColor.value);
    }
}

function onEditFillPaletteSettings() {
    fillShowColorPaletteSettings.value = !fillShowColorPaletteSettings.value;
}

/*------------*\
| Stroke Color |
\*------------*/

const strokeShowColorPaletteSettingsButton = ref<typeof OgButton>();

const strokeColorPaletteItems = computed<ColorPaletteItem[]>(() => {
    return colorPalette.value.map((color) => {
        return {
            isLight: colorToLcha(color, 'rgba').l > 0.65,
            color,
        }
    });
});

watch(() => strokeColor.value, (newStrokeColor) => {
    const currentPalette = colorPalette.value[strokeColorPaletteIndex.value];
    if (currentPalette
        && (
            currentPalette.style === newStrokeColor.style
            || (
                currentPalette.r === newStrokeColor.r
                && currentPalette.g === newStrokeColor.g
                && currentPalette.b === newStrokeColor.b
                && currentPalette.alpha === newStrokeColor.alpha
            )
        )
    ) {
        return;
    }

    let palleteIndex = -1;
    for (let [index, color] of colorPalette.value.entries()) {
        if (
            color.style === newStrokeColor.style
            || (
                color.r === newStrokeColor.r
                && color.g === newStrokeColor.g
                && color.b === newStrokeColor.b
                && color.alpha === newStrokeColor.alpha
            )
        ) {
            palleteIndex = index;
            break;
        }
    }
    strokeColorPaletteIndex.value = palleteIndex;
});

function onClickStrokeColorPalette(e: MouseEvent, index: number) {
    if (index === strokeColorPaletteIndex.value) {
        e.preventDefault();
        appEmitter.emit('app.dialogs.openFromDock', {
            name: 'color-picker',
            props: {
                color: colorPalette.value[index],
            },
            onClose: (event?: any) => {
                if (event?.color) {
                    colorPalette.value[index] = event.color;
                    strokeColor.value = colorPalette.value[index];
                    drawShapeToolbarEmitter.emit('strokeColorChanged', strokeColor.value);
                }
            }
        });
    } else {
        strokeColorPaletteIndex.value = index;
        strokeColor.value = colorPalette.value[index];
        drawShapeToolbarEmitter.emit('strokeColorChanged', strokeColor.value);
    }
}

function onEditStrokePaletteSettings() {
    strokeShowColorPaletteSettings.value = !strokeShowColorPaletteSettings.value;
}

/*------------*\
| Stroke Width |
\*------------*/

const minStrokeWidth = ref(0);
const maxStrokeWidth = ref(100);

const scaledStrokeWidth = computed<number>({
    set(value) {
        const easingValue = value * value;
        strokeWidth.value = Math.round(minStrokeWidth.value + easingValue * (maxStrokeWidth.value - minStrokeWidth.value));
    },
    get() {
        const scaledBrushSize = (strokeWidth.value - minStrokeWidth.value) / (maxStrokeWidth.value - minStrokeWidth.value);
        return Math.sqrt(scaledBrushSize);
    }
});

function formatStrokeWidthTooltip() {
    const value = strokeWidth.value;
    const percentage = (value - minStrokeWidth.value) / (maxStrokeWidth.value - minStrokeWidth.value);
    return `${(100 * percentage).toFixed(0)}% - ${value}px`;
}

function onInputStrokeWidth() {
    drawShapeToolbarEmitter.emit('strokeWidthPreview', strokeWidth.value);
}

function onChangeStrokeWidth() {
    drawShapeToolbarEmitter.emit('strokeWidthChanged', strokeWidth.value);
}

/*-------*\
| Actions |
\*-------*/

const isActionPopoverVisible = ref<boolean>(false);
const actionActiveIndex = ref<string>('');

async function onActionSelect(action: string) {
    if (action === 'convertToPath') {
        const layerShapeMap = getSelectedLayerShapeMap();
        const actions: ConvertVectorShapesToPathsAction[] = [];
        for (const [layerId, shapeIds] of layerShapeMap.entries()) {
            actions.push(
                new ConvertVectorShapesToPathsAction(
                    layerId,
                    Array.from(shapeIds),
                )
            );
        }
        if (actions.length > 0) {
            historyStore.dispatch('runAction', {
                action: new BundleAction('convertVectorShapesToPaths', 'action.convertVectorShapesToPaths', actions),
            });
        }
    }
    actionActiveIndex.value = ' ';
    await nextTick();
    actionActiveIndex.value = '';
    isActionPopoverVisible.value = false;
}

/*-----------------------*\
| Finished Editing Button |
\*-----------------------*/

function onDoneExtending() {
    isExtendingPaths.value = false;
    selectedEditControlPointIndices.value = [];
    selectedEditControlAttachPointIndices.value = [];
}
</script>
