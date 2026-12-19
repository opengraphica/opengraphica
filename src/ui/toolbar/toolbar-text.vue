<template>
    <div class="flex container items-center justify-center mx-auto">
        <div class="og-toolbar-overlay">
            <div class="og-toolbar-tool-selector">
                <span class="bi bi-type my-1" aria-hidden="true"></span>
                <span class="og-toolbar-tool-selector__description">
                    {{ t('toolbar.general.settings') }}
                </span>
            </div>
            <el-horizontal-scrollbar-arrows>
                <!-- Font Family -->
                <el-input-group>
                    <template #prepend>
                        <span class="text-xs">{{ t('toolbar.text.font') }}</span>
                    </template>
                    <el-select :aria-label="t('toolbar.text.font')" v-model="family" value-key="value" size="small" style="width: 6rem" @change="onChangeFontFamily">
                        <el-option v-for="family of familyList" :key="family.value" :value="family.value">
                            <span>{{ family.value }}</span>
                            <span v-if="family.isOnline" :class="['bi', 'ml-2', family.isOnline ? 'bi-reception-4' : 'bi-file-earmark-font']" aria-hidden="true" />
                        </el-option>
                        <el-option value="[addFont]" class="border-t border-(--el-color-info)">
                            <span class="bi bi-plus-circle mr-2" aria-hidden="true" />
                            <span>{{ t('toolbar.text.addFont') }}</span>
                        </el-option>
                    </el-select>
                </el-input-group>
                <!-- Text Size -->
                <el-input-group class="ml-3">
                    <template #prepend>
                        <span class="text-xs">{{ t('toolbar.text.size') }}</span>
                    </template>
                    <el-input-number :aria-label="t('toolbar.text.size')" v-model="size" :precision="2" :step="0.01" :min="1" :max="1000" size="small" style="width: 3rem"></el-input-number>
                </el-input-group>
                <el-button-group v-if="false" class="el-button-group--flex ml-3">
                    <!-- Bold -->
                    <el-button :aria-label="t('toolbar.text.bold')" size="small" :aria-pressed="bold"
                        :plain="!bold" :type="bold ? 'primary' : undefined" class="px-3" @click="bold = !bold">
                        <span class="bi bi-type-bold" aria-hidden="true"></span>
                    </el-button>
                    <!-- Italics -->
                    <el-button :aria-label="t('toolbar.text.italic')" size="small" :aria-pressed="oblique"
                        :plain="!oblique" :type="oblique ? 'primary' : undefined" class="px-3" @click="oblique = !oblique">
                        <span class="bi bi-type-italic" aria-hidden="true"></span>
                    </el-button>
                    <!-- Strikethrough -->
                    <el-button :aria-label="t('toolbar.text.strikethrough')" size="small" :aria-pressed="strikethrough != null"
                        :plain="strikethrough == null" :type="strikethrough != null ? 'primary' : undefined" class="px-3" @click="strikethrough = (strikethrough === null ? 0 : null)">
                        <span class="bi bi-type-strikethrough" aria-hidden="true"></span>
                    </el-button>
                    <!-- Underline -->
                    <el-button :aria-label="t('toolbar.text.underline')" size="small" :aria-pressed="underline != null"
                        :plain="underline == null" :type="underline != null ? 'primary' : undefined" class="px-3" @click="underline = (underline === null ? 0 : null)">
                        <span class="bi bi-type-underline" aria-hidden="true"></span>
                    </el-button>
                </el-button-group>
                <!-- Fill Color -->
                 <div class="og-button-group ml-3!">
                    <og-button v-model:pressed="fillColorPaletteDockVisible" outline solid small toggle
                        @click="fillColorPaletteDockLeft = 0; fillColorPaletteDockTop = 0;">
                        <i class="bi bi-palette-fill mr-1" aria-hidden="true" />
                        {{ t('toolbar.text.fill') }}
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
                    <og-button v-model:pressed="strokeColorPaletteDockVisible" outline solid small toggle
                        @click="strokeColorPaletteDockLeft = 0; strokeColorPaletteDockTop = 0;">
                        {{ t('toolbar.text.stroke') }}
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
                <!-- Alignment -->
                <el-popover
                    placement="bottom"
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
                    }">
                    <template #reference>
                        <og-button type="button" small outline solid class="ml-3!">
                            <span class="bi bi-aspect-ratio mr-2" aria-hidden="true" /> {{ t('toolbar.text.alignment.title') }}
                        </og-button>
                    </template>
                    <h2 class="og-dock-title">{{ t('toolbar.text.alignment.title') }}</h2>
                    <el-form novalidate="novalidate" action="javascript:void(0)" class="mb-2">
                        <!-- Boundary Type -->
                        <el-form-item class="el-form-item--menu-item mb-1" :label="t('toolbar.text.alignment.boundary')">
                            <el-select v-model="boundary" size="small" style="width: 6rem">
                                <el-option :label="t('toolbar.text.alignment.boundaryOption.dynamic')" value="dynamic" />
                                <el-option :label="t('toolbar.text.alignment.boundaryOption.box')" value="box" />
                            </el-select>
                        </el-form-item>
                        <!-- Line Alignment -->
                        <el-form-item class="el-form-item--menu-item mb-1" :label="t('toolbar.text.alignment.lineAlignment')">
                            <el-radio-group
                                v-model="lineAlignment"
                                size="small">
                                <el-radio-button label="start">
                                    <i class="bi" :class="{
                                        'bi-text-left': lineDirection !== 'ttb',
                                        'bi-align-top': lineDirection === 'ttb'
                                        }" aria-hidden="true" />
                                    <span class="sr-only">{{ t('toolbar.text.alignment.lineAlignmentOption.start') }}</span>
                                </el-radio-button>
                                <el-radio-button label="center">
                                    <i class="bi" :class="{
                                        'bi-text-center': lineDirection !== 'ttb',
                                        'bi-align-middle': lineDirection === 'ttb'
                                        }" aria-hidden="true" />
                                    <span class="sr-only">{{ t('toolbar.text.alignment.lineAlignmentOption.center') }}</span>
                                </el-radio-button>
                                <el-radio-button label="end">
                                    <i class="bi" :class="{
                                        'bi-text-right': lineDirection !== 'ttb',
                                        'bi-align-bottom': lineDirection === 'ttb'
                                        }" aria-hidden="true" />
                                    <span class="sr-only">{{ t('toolbar.text.alignment.lineAlignmentOption.end') }}</span>
                                </el-radio-button>
                            </el-radio-group>
                        </el-form-item>
                        <!-- Line Direction -->
                        <el-form-item class="el-form-item--menu-item mb-1" :label="t('toolbar.text.alignment.lineDirection')">
                            <el-radio-group
                                v-model="lineDirection"
                                size="small">
                                <el-radio-button label="ltr">
                                    <i class="bi bi-arrow-right" aria-hidden="true" />
                                    <span class="sr-only">{{ t('toolbar.text.alignment.lineDirectionOption.ltr') }}</span>
                                </el-radio-button>
                                <el-radio-button label="rtl">
                                    <i class="bi bi-arrow-left" aria-hidden="true" />
                                    <span class="sr-only">{{ t('toolbar.text.alignment.lineDirectionOption.rtl') }}</span>
                                </el-radio-button>
                                <el-radio-button label="ttb">
                                    <i class="bi bi-arrow-down" aria-hidden="true" />
                                    <span class="sr-only">{{ t('toolbar.text.alignment.lineDirectionOption.ttb') }}</span>
                                </el-radio-button>
                            </el-radio-group>
                        </el-form-item>
                        <!-- Wrap Direction -->
                        <el-form-item class="el-form-item--menu-item mb-1" :label="t('toolbar.text.alignment.wrapDirection')">
                            <el-radio-group
                                v-model="wrapDirection"
                                size="small">
                                <template v-if="lineDirection === 'ttb' || lineDirection === 'btt'">
                                    <el-radio-button label="ltr">
                                        <i class="bi bi-arrow-right" aria-hidden="true" />
                                        <span class="sr-only">{{ t('toolbar.text.alignment.wrapDirectionOption.ltr') }}</span>
                                    </el-radio-button>
                                    <el-radio-button label="rtl">
                                        <i class="bi bi-arrow-left" aria-hidden="true" />
                                        <span class="sr-only">{{ t('toolbar.text.alignment.wrapDirectionOption.rtl') }}</span>
                                    </el-radio-button>
                                </template>
                                <template v-else>
                                    <el-radio-button label="ttb">
                                        <i class="bi bi-arrow-down" aria-hidden="true" />
                                        <span class="sr-only">{{ t('toolbar.text.alignment.wrapDirectionOption.ttb') }}</span>
                                    </el-radio-button>
                                    <el-radio-button label="btt">
                                        <i class="bi bi-arrow-up" aria-hidden="true" />
                                        <span class="sr-only">{{ t('toolbar.text.alignment.wrapDirectionOption.btt') }}</span>
                                    </el-radio-button>
                                </template>
                            </el-radio-group>
                        </el-form-item>
                    </el-form>
                </el-popover>
            </el-horizontal-scrollbar-arrows>
        </div>
        <!-- Fill Style Dock -->
        <floating-dock
            v-if="fillColorPaletteDockVisible"
            v-model:top="fillColorPaletteDockTop"
            v-model:left="fillColorPaletteDockLeft"
            :title="t('toolbar.text.fill')"
            :visible="floatingDocksVisible"
        >
            <!-- <label class="text-sm font-bold mr-4">
                {{ t('toolbar.text.fill') }}
            </label> -->
            <div class="flex flex-wrap gap-2 max-w-105">
                <og-button
                    v-for="(palette, colorIndex) of colorPaletteItems"
                    solid icon small toggle="active"
                    :pressed="colorIndex === fillColorPaletteIndex"
                    :aria-label="t('toolbar.text.fillColor')"
                    class="og-button--color-swatch"
                    :style="{
                        '--og-button-swatch-background': palette.color.style,
                        '--og-button-swatch-color': palette.isLight ? '#000000' : '#ffffff',
                    }"
                    @click="onClickFillColorPalette($event, colorIndex)"
                >
                    <i class="bi bi-palette-fill" aria-hidden="true" />
                </og-button>
                <og-button ref="showFillColorPaletteSettingsButton" :aria-label="t('button.settings')" small slim @click="onEditFillPaletteSettings()">
                    <span class="bi bi-gear-fill" aria-hidden="true" />
                </og-button>
                <og-popover
                    v-model:visible="showFillColorPaletteSettings"
                    ref="fillColorPaletteSettingsPopover"
                    placement="top" arrow :offset="16"
                    :reference="showFillColorPaletteSettingsButton?.$el"
                >
                    <div class="og-popover__content">
                        <el-form action="javascript:void(0)" label-position="top">
                            <el-form-item :label="t('toolbar.text.paletteCount')" class="!m-0 !p-0 !max-w-30">
                                <div class="flex gap-1">
                                    <og-button small class="px-1" :aria-label="t('button.decrement')" @click="incrementColorPaletteCount(-1)">
                                        <span class="bi bi-dash-square-fill" aria-hidden="true" />
                                    </og-button>
                                    <el-input-number
                                        v-model.lazy="colorPaletteCount"
                                        size="small"
                                        :min="1" :max="19" :step="1"
                                        @keydown.enter="showFillColorPaletteSettings = false"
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
            v-if="strokeColorPaletteDockVisible"
            v-model:top="strokeColorPaletteDockTop"
            v-model:left="strokeColorPaletteDockLeft"
            :title="t('toolbar.text.stroke')"
            :visible="floatingDocksVisible"
        >
            <!-- <label class="text-sm font-bold mr-6">
                {{ t('toolbar.text.stroke') }}
            </label> -->
            <div class="flex flex-col gap-2">
                <div class="flex flex-wrap gap-2 max-w-105">
                    <og-button
                        v-for="(palette, colorIndex) of colorPaletteItems"
                        solid icon small toggle="active"
                        :pressed="colorIndex === strokeColorPaletteIndex"
                        :aria-label="t('toolbar.text.strokeColor')"
                        class="og-button--color-swatch"
                        :style="{
                            '--og-button-swatch-background': palette.color.style,
                            '--og-button-swatch-color': palette.isLight ? '#000000' : '#ffffff',
                        }"
                        @click="onClickStrokeColorPalette($event, colorIndex)"
                    >
                        <i class="bi bi-palette-fill" aria-hidden="true" />
                    </og-button>
                    <og-button ref="showStrokeColorPaletteSettingsButton" :aria-label="t('button.settings')" small slim @click="onEditStrokePaletteSettings()">
                        <span class="bi bi-gear-fill" aria-hidden="true" />
                    </og-button>
                    <og-popover
                        v-model:visible="showStrokeColorPaletteSettings"
                        ref="strokeColorPaletteSettingsPopover"
                        placement="top" arrow :offset="16"
                        :reference="showStrokeColorPaletteSettingsButton?.$el"
                    >
                        <div class="og-popover__content">
                            <el-form action="javascript:void(0)" label-position="top">
                                <el-form-item :label="t('toolbar.text.paletteCount')" class="!m-0 !p-0 !max-w-30">
                                    <div class="flex gap-1">
                                        <og-button small class="px-1" :aria-label="t('button.decrement')" @click="incrementColorPaletteCount(-1)">
                                            <span class="bi bi-dash-square-fill" aria-hidden="true" />
                                        </og-button>
                                        <el-input-number
                                            v-model.lazy="colorPaletteCount"
                                            size="small"
                                            :min="1" :max="19" :step="1"
                                            @keydown.enter="showStrokeColorPaletteSettings = false"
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
                    <label for="toolbar-text-stroke-width-slider" class="text-sm w-8 mr-4">
                        {{ t('toolbar.text.strokeSize') }}
                    </label>
                    <el-slider
                        id="toolbar-text-stroke-width-slider"
                        v-model="scaledStrokeSize"
                        :min="0"
                        :max="1"
                        :step="0.01"
                        :format-tooltip="formatStrokeSizeTooltip"
                        class="w-26! grow-1! max-w-full!"
                        @input="onInputStrokeSize"
                        @change="onChangeStrokeSize"
                    />
                </div>
                <div class="flex items-center">
                    <label for="toolbar-text-stroke-join-type" class="text-sm w-8 mr-4">
                        {{ t('toolbar.text.strokeJoinType') }}
                    </label>
                    <el-select
                        id="toolbar-text-stroke-join-type"
                        v-model="strokeJoinType"
                        size="small"
                        class="w-26! grow-1! max-w-full!"
                    >
                        <el-option value="bevel" :label="t('toolbar.text.strokeJoinTypeOption.bevel')" />
                        <el-option value="miter" :label="t('toolbar.text.strokeJoinTypeOption.miter')" />
                        <el-option value="round" :label="t('toolbar.text.strokeJoinTypeOption.round')" />
                        <el-option value="square" :label="t('toolbar.text.strokeJoinTypeOption.square')" />
                    </el-select>
                </div>
            </div>
        </floating-dock>
    </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch } from 'vue';
import { useI18n } from '@/i18n';

import ElButton, { ElButtonGroup } from 'element-plus/lib/components/button/index';
import ElForm, { ElFormItem } from 'element-plus/lib/components/form/index';
import ElHorizontalScrollbarArrows from '@/ui/el/el-horizontal-scrollbar-arrows.vue';
import ElInputGroup from '@/ui/el/el-input-group.vue';
import ElInputNumber from '@/ui/el/el-input-number.vue';
import ElPopover from '@/ui/el/el-popover.vue';
import { ElRadioButton, ElRadioGroup } from 'element-plus/lib/components/radio/index';
import ElSelect, { ElOption } from 'element-plus/lib/components/select/index';
import ElSlider from 'element-plus/lib/components/slider/index';

import OgButton from '@/ui/element/button.vue';
import OgPopover from '@/ui/element/popover.vue';
import FloatingDock from '@/ui/dock/floating-dock.vue';

import defaultFontFamilies from '@/config/default-font-families.json';

import { colorToLcha } from '@/lib/color';
import appEmitter from '@/lib/emitter';
import { textMetaDefaults } from '@/lib/text-common';

import { runModule } from '@/modules';

import { allStoredFontsByFamily } from '@/store/font';
import preferencesStore from '@/store/preferences';
import workingFileStore from '@/store/working-file';
import {
    colorPalette, fillColorPaletteIndex,
    fillColorPaletteDockLeft, fillColorPaletteDockTop, fillColorPaletteDockVisible,
    strokeColorPaletteIndex, rememberStrokeSize,
    strokeColorPaletteDockLeft, strokeColorPaletteDockTop, strokeColorPaletteDockVisible,
    editingTextLayer, textToolbarEmitter, toolbarTextMeta, toolbarTextDefaults,
} from '@/tools/store/text-state';

import type { RGBAColor, TextDocument, TextDocumentSpanMeta } from '@/types';

const { t } = useI18n();
const assetsBasePath = preferencesStore.state.assetsBasePath;

const emit = defineEmits(['close']);

/*----------------*\
|                  |
|   Toolbar Swap   |
|                  |
\*----------------*/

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

/*---------------*\
|                 |
|   Font Family   |
|                 |
\*---------------*/

const family = computed<string>({
    set(value) {
        toolbarTextMeta.family = value;
        textToolbarEmitter.emit('toolbarMetaChanged', {
            name: 'family',
            value,
        });
    },
    get() {
        return toolbarTextMeta.family ?? textMetaDefaults.family;
    }
});
const familyList = computed<Array<{ value: string, isOnline: boolean }>>(() => {
    return [
        ...defaultFontFamilies.filter((family) => !family.isFallback).map((family) => ({
            value: family.family,
            isOnline: false,
        })),
        ...Object.keys(workingFileStore.state.remoteFonts).map((family) => ({
            value: family,
            isOnline: true,
        })),
        ...Object.keys(allStoredFontsByFamily.value).map((family) => ({
            value: family,
            isOnline: false,
        }))
    ].sort((a, b) => a.value.localeCompare(b.value));
});
watch(() => familyList.value, (familyList) => {
    if (!familyList.find((familyListItem) => familyListItem.value === family.value)) {
        family.value = familyList[0].value;
    }
});

function onChangeFontFamily(value: string) {
    if (value === '[addFont]') {
        family.value = familyList[0];
        runModule('file', 'addFont');
    }
}

/*-------------*\
|               |
|   Font Size   |
|               |
\*-------------*/

const size = computed<number>({
    set(value) {
        toolbarTextMeta.size = value;
        textToolbarEmitter.emit('toolbarMetaChanged', {
            name: 'size',
            value,
        });
    },
    get() {
        return parseFloat((toolbarTextMeta.size ?? textMetaDefaults.size).toFixed(2));
    }
});

/*----------------*\
|                  |
|   Text Styling   |
|                  |
\*----------------*/

const bold = computed<boolean>({
    set(value) {
        toolbarTextMeta.bold = value;
        textToolbarEmitter.emit('toolbarMetaChanged', {
            name: 'bold',
            value,
        });
    },
    get() {
        return toolbarTextMeta.bold ?? textMetaDefaults.bold;
    }
});

const oblique = computed<boolean>({
    set(value) {
        toolbarTextMeta.oblique = value;
        textToolbarEmitter.emit('toolbarMetaChanged', {
            name: 'oblique',
            value,
        });
    },
    get() {
        return toolbarTextMeta.oblique ?? textMetaDefaults.oblique;
    }
});

const strikethrough = computed<number | null>({
    set(value) {
        toolbarTextMeta.strikethrough = value;
        textToolbarEmitter.emit('toolbarMetaChanged', {
            name: 'strikethrough',
            value,
        });
    },
    get() {
        return toolbarTextMeta.strikethrough ?? textMetaDefaults.strikethrough;
    }
});

const underline = computed<number | null>({
    set(value) {
        toolbarTextMeta.underline = value;
        textToolbarEmitter.emit('toolbarMetaChanged', {
            name: 'underline',
            value,
        });
    },
    get() {
        return toolbarTextMeta.underline ?? textMetaDefaults.underline;
    }
});

/*--------------*\
|                |
|   Fill Color   |
|                |
\*--------------*/

const fillColor = computed<RGBAColor>({
    set(value) {
        toolbarTextMeta.fillColor = value;
        textToolbarEmitter.emit('toolbarMetaChanged', {
            name: 'fillColor',
            value,
        });
    },
    get() {
        return (toolbarTextMeta.fillColor ?? {
            is: 'color',
            style: '#000000',
            r: 0, g: 0, b: 0, alpha: 1,
        }) as RGBAColor;
    }
});
watch(() => fillColor.value, (newFillColor) => {
    const currentPalette = colorPalette.value[fillColorPaletteIndex.value];
    if (currentPalette
        && currentPalette.r === newFillColor.r
        && currentPalette.g === newFillColor.g
        && currentPalette.b === newFillColor.b
        && currentPalette.alpha === newFillColor.alpha
    ) {
        return;
    }

    let palleteIndex = -1;
    for (let [index, color] of colorPalette.value.entries()) {
        if (
            color.r === newFillColor.r
            && color.g === newFillColor.g
            && color.b === newFillColor.b
            && color.alpha === newFillColor.alpha
        ) {
            palleteIndex = index;
            break;
        }
    }
    fillColorPaletteIndex.value = palleteIndex;
});

const showFillColorPaletteSettingsButton = ref<typeof OgButton>();
const showFillColorPaletteSettings = ref<boolean>(false);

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
                    fillColor.value = event.color;
                }
            }
        });
    } else {
        fillColorPaletteIndex.value = index;
        fillColor.value = colorPalette.value[index];
    }
}

function onEditFillPaletteSettings() {
    showFillColorPaletteSettings.value = !showFillColorPaletteSettings.value;
}

/*----------------*\
|                  |
|   Stroke Color   |
|                  |
\*----------------*/

const strokeColor = computed<RGBAColor>({
    set(value) {
        toolbarTextMeta.strokeColor = value;
        textToolbarEmitter.emit('toolbarMetaChanged', {
            name: 'strokeColor',
            value,
        });
    },
    get() {
        return (toolbarTextMeta.strokeColor ?? {
            is: 'color',
            style: '#000000',
            r: 0, g: 0, b: 0, alpha: 1,
        }) as RGBAColor;
    }
});
watch(() => strokeColor.value, (newStrokeColor) => {
    const currentPalette = colorPalette.value[strokeColorPaletteIndex.value];
    if (currentPalette
        && currentPalette.r === newStrokeColor.r
        && currentPalette.g === newStrokeColor.g
        && currentPalette.b === newStrokeColor.b
        && currentPalette.alpha === newStrokeColor.alpha
    ) {
        return;
    }

    let palleteIndex = -1;
    for (let [index, color] of colorPalette.value.entries()) {
        if (
            color.r === newStrokeColor.r
            && color.g === newStrokeColor.g
            && color.b === newStrokeColor.b
            && color.alpha === newStrokeColor.alpha
        ) {
            palleteIndex = index;
            break;
        }
    }
    strokeColorPaletteIndex.value = palleteIndex;
});

const showStrokeColorPaletteSettingsButton = ref<typeof OgButton>();
const showStrokeColorPaletteSettings = ref<boolean>(false);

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
                    strokeColor.value = event.color;
                }
            }
        });
    } else {
        strokeColorPaletteIndex.value = index;
        strokeColor.value = colorPalette.value[index];
    }
}

function onEditStrokePaletteSettings() {
    showStrokeColorPaletteSettings.value = !showStrokeColorPaletteSettings.value;
}

/*---------------*\
|                 |
|   Stroke Size   |
|                 |
\*---------------*/

const minStrokeSize = ref(0);
const maxStrokeSize = ref(100);

const strokeSize = computed<number>({
    set(value) {
        toolbarTextMeta.strokeSize = value;
        textToolbarEmitter.emit('toolbarMetaChanged', {
            name: 'strokeSize',
            value,
        });
    },
    get() {
        return toolbarTextMeta.strokeSize ?? 0;
    }
});
watch(() => strokeSize.value, (value) => {
    rememberStrokeSize.value = value;
});

const scaledStrokeSize = computed<number>({
    set(value) {
        const easingValue = value * value;
        strokeSize.value = Math.round(minStrokeSize.value + easingValue * (maxStrokeSize.value - minStrokeSize.value));
    },
    get() {
        const scaledStrokeSize = (strokeSize.value - minStrokeSize.value) / (maxStrokeSize.value - minStrokeSize.value);
        return Math.sqrt(scaledStrokeSize);
    }
});

function formatStrokeSizeTooltip() {
    const value = toolbarTextMeta.strokeSize ?? 0;
    const percentage = (value - minStrokeSize.value) / (maxStrokeSize.value - minStrokeSize.value);
    return `${(100 * percentage).toFixed(0)}% - ${value}px`;
}

function onInputStrokeSize() {
    textToolbarEmitter.emit('strokeSizePreview', toolbarTextMeta.strokeSize);
}

function onChangeStrokeSize() {
    textToolbarEmitter.emit('strokeSizeChanged', toolbarTextMeta.strokeSize);
}

/*--------------------*\
|                      |
|   Stroke Join Type   |
|                      |
\*--------------------*/

const strokeJoinType = computed<TextDocumentSpanMeta['strokeJoinType']>({
    set(value) {
        toolbarTextMeta.strokeJoinType = value;
        textToolbarEmitter.emit('toolbarMetaChanged', {
            name: 'strokeJoinType',
            value,
        });
    },
    get() {
        return toolbarTextMeta.strokeJoinType ?? textMetaDefaults.strokeJoinType;
    }
});

/*------------------------*\
|                          |
|   Color Palette Common   |
|                          |
\*------------------------*/

interface ColorPaletteItem {
    isLight: boolean;
    color: RGBAColor;
}

const fillColorPaletteSettingsPopover = ref<typeof OgPopover>();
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

        if (showFillColorPaletteSettings.value) {
            fillColorPaletteSettingsPopover.value?.updatePlacement();
        }
        if (showStrokeColorPaletteSettings.value) {
            strokeColorPaletteSettingsPopover.value?.updatePlacement();
        }
    }
});

const colorPaletteItems = computed<ColorPaletteItem[]>(() => {
    return colorPalette.value.map((color) => {
        return {
            isLight: colorToLcha(color, 'rgba').l > 0.65,
            color,
        }
    });
});

function incrementColorPaletteCount(count: number) {
    colorPaletteCount.value = Math.min(19, Math.max(1, colorPaletteCount.value + count));
    if (showFillColorPaletteSettings.value) {
        fillColorPaletteSettingsPopover.value?.updatePlacement();
    }
    if (showStrokeColorPaletteSettings.value) {
        strokeColorPaletteSettingsPopover.value?.updatePlacement();
    }
}

/*------------------*\
|                    |
|   Text Alignment   |
|                    |
\*------------------*/

const boundary = computed<TextDocument['boundary']>({
    set(value) {
        textToolbarEmitter.emit('toolbarDocumentChanged', {
            name: 'boundary',
            value,
        });
    },
    get() {
        return editingTextLayer.value?.data.boundary ?? 'dynamic';
    }
});

const lineAlignment = computed<TextDocument['lineAlignment']>({
    set(value) {
        textToolbarEmitter.emit('toolbarDocumentChanged', {
            name: 'lineAlignment',
            value,
        });
        toolbarTextDefaults.lineAlignment = value;
    },
    get() {
        return editingTextLayer.value?.data?.lineAlignment ?? 'start';
    }
});

const lineDirection = computed<TextDocument['lineDirection']>({
    set(value) {
        textToolbarEmitter.emit('toolbarDocumentChanged', {
            name: 'lineDirection',
            value,
        });
        toolbarTextDefaults.lineDirection = value;
        if (['ltr', 'rtl'].includes(value) && !['ttb', 'btt'].includes(wrapDirection.value)) {
            textToolbarEmitter.emit('toolbarDocumentChanged', {
                name: 'wrapDirection',
                value: 'ttb',
            });
            toolbarTextDefaults.wrapDirection = 'ttb';
        } else if (['ttb', 'btt'].includes(value) && !['ltr', 'rtl'].includes(wrapDirection.value)) {
            textToolbarEmitter.emit('toolbarDocumentChanged', {
                name: 'wrapDirection',
                value: 'rtl',
            });
            toolbarTextDefaults.wrapDirection = 'rtl';
        }
    },
    get() {
        return editingTextLayer.value?.data?.lineDirection ?? 'ltr';
    }
});

const wrapDirection = computed<TextDocument['wrapDirection']>({
    set(value) {
        textToolbarEmitter.emit('toolbarDocumentChanged', {
            name: 'wrapDirection',
            value,
        });
        toolbarTextDefaults.wrapDirection = value;
    },
    get() {
        return editingTextLayer.value?.data.wrapDirection ?? 'ltr';
    }
});
</script>
