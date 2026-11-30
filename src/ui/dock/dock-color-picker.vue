<template>
    <div class="og-dock-content">
        <div class="og-dock-mobile-edge-padding">
            <app-color-picker-gradient :modelValue="workingColor" @input="workingColor = $event" v-model:preload="pickerGradientLoading" />
        </div>
        <h2 class="px-5 my-4 text-lg text-center">{{ colorName }}</h2>
        <div class="px-5 my-4 flex flex-wrap justify-center gap-3">
            <el-select v-model="displayColorModel" class="min-w-18! max-w-18!" :aria-label="i18n.colorModel">
                <el-option value="hex" :label="i18n.colorModelOption.hex" />
                <el-option value="rgb" :label="i18n.colorModelOption.rgb" />
                <el-option value="lch" :label="i18n.colorModelOption.lch" />
            </el-select>
            <og-button
                v-if="displayColorModel === 'rgb' || displayColorModel === 'lch'"
                darker outline solid :title="i18n.pickColorFromImage"
                @click="onPickColorFromImage"
            >
                <span class="bi bi-eyedropper" aria-hidden="true" />
            </og-button>
            <div class="og-color-picker-preview">
                <div class="og-color-picker-preview__color" :style="{ '--preview-color': workingColor.style }" />
                <template v-if="displayColorModel === 'hex'">
                    <el-input
                        v-model.lazy="hexCode"
                        class="w-24! sm:w-28!"
                        :aria-label="i18n.hexCode"
                        :placeholder="i18n.hexCode"
                        @change="onChangeHexCode"
                    />
                </template>
                <template v-else-if="displayColorModel === 'rgb'">
                    <el-input-number
                        v-model="red"
                        class="og-color-picker-preview__input-red w-14!"
                        :min="0"
                        :max="100"
                        :step="0.01"
                        :aria-label="i18n.red"
                        placeholder="R"
                        @change="onChangeRed"
                    />
                    <el-input-number
                        v-model="green"
                        class="og-color-picker-preview__input-green w-14!"
                        :min="0"
                        :max="100"
                        :step="0.01"
                        :aria-label="i18n.green"
                        placeholder="G"
                        @change="onChangeGreen"
                    />
                    <el-input-number
                        v-model="blue"
                        class="og-color-picker-preview__input-blue w-14!"
                        :min="0"
                        :max="100"
                        :step="0.01"
                        :aria-label="i18n.blue"
                        placeholder="B"
                        @change="onChangeBlue"
                    />
                </template>
                <template v-else-if="displayColorModel === 'lch'">
                    <el-input-number
                        v-model="lightness"
                        class="og-color-picker-preview__input-lightness w-14!"
                        :min="0"
                        :max="100"
                        :step="0.01"
                        :aria-label="i18n.lightness"
                        placeholder="L"
                        @change="onChangeLightness"
                    />
                    <el-input-number
                        v-model="chroma"
                        class="og-color-picker-preview__input-chroma w-14!"
                        :style="{ '--zero-chroma': zeroChromaHex, '--full-chroma': fullChromaHex }"
                        :min="0"
                        :max="100"
                        :step="0.01"
                        :aria-label="i18n.chroma"
                        placeholder="C"
                        @change="onChangeChroma"
                    />
                    <el-input-number
                        v-model="hue"
                        class="og-color-picker-preview__input-hue w-14!"
                        :min="0"
                        :max="360"
                        :step="0.01"
                        :aria-label="i18n.hue"
                        placeholder="H"
                        @change="onChangeHue"
                    />
                </template>
            </div>
            <og-button v-if="displayColorModel === 'hex'" darker outline solid :title="i18n.pickColorFromImage" @click="onPickColorFromImage">
                <span class="bi bi-eyedropper" aria-hidden="true" />
            </og-button>
        </div>
        <div v-if="showFavoriteColors" class="mt-4 mb-3">
            <el-scrollbar max-height="6rem">
                <div class="px-4 flex flex-wrap justify-center align-center">
                    <div
                        v-for="(color, colorIndex) of favoriteColors"
                        :key="color.style + ' ' + colorIndex"
                        class="relative p-1 cursor-pointer"
                        @click="onForwardClickFavoriteColor($event)"
                    >
                        <og-button
                            :pressed="selectedFavoriteColorIndex == colorIndex"
                            solid icon small toggle="active"
                            :aria-label="i18n.favoriteColorButton + ' ' + color.style"
                            class="og-button--color-swatch p-0! min-w-0! w-6! h-6! flex!"
                            :style="{
                                '--og-button-swatch-background': color.style,
                                '--og-button-swatch-color': 'transparent',
                            }"
                            @click="onClickFavoriteColor($event, colorIndex)"
                        />
                    </div>
                    <div class="p-1">
                        <og-button
                            solid icon small outline
                            :aria-label="selectedFavoriteColorIndex > -1 ? i18n.removeFavoriteColor : i18n.addFavoriteColor"
                            class="p-0! min-w-0! w-6! h-6! flex!"
                            :style="{
                                '--og-button-border-color': 'var(--og-surface-100)',
                                '--og-button-hover-border-color': 'var(--og-surface-100)',
                            }"
                            @click="addOrRemoveFavoriteColor()"
                        >
                            <span
                                class="bi bi-plus text-lg" aria-hidden="true"
                                :class="{
                                    'bi-x': selectedFavoriteColorIndex > -1,
                                    'bi-plus': selectedFavoriteColorIndex == -1,
                                }"
                            />
                        </og-button>
                    </div>
                </div>
            </el-scrollbar>
        </div>
        <template v-if="isDialog">
            <el-divider />
            <div class="px-5 mt-4 pb-5 flex justify-between">
                <og-button
                    icon class="p-0!"
                    :aria-label="i18n.displayOptions"
                    @click="toggleShowDisplayOptions($event)"
                >
                    <span class="bi bi-gear text-md" aria-hidden="true" />
                </og-button>
                <og-popover
                    ref="displayOptionsPopover"
                    v-model:visible="showDisplayOptions"
                    placement="top"
                    arrow
                    :reference="showDisplayOptionsReference"
                >
                    <el-menu
                        class="el-menu--medium el-menu--borderless"
                        :default-active="displayOptionsActiveIndex"
                        @select="onDisplayOptionsSelect($event)"
                    >
                        <el-menu-item index="toggleFavoriteColors">
                            <i class="bi text-sm!" :class="{ 'bi-check-square-fill': showFavoriteColors, 'bi-square': !showFavoriteColors }" />
                            <span>{{ i18n.favoriteColors }}</span>
                        </el-menu-item>
                        <el-divider />
                        <el-menu-item index="importPalette">
                            <i class="bi bi-box-arrow-in-down text-sm!" />
                            <span>{{ i18n.importPalette }}</span>
                        </el-menu-item>
                        <el-menu-item index="exportPalette">
                            <i class="bi bi-box-arrow-up text-sm!" />
                            <span>{{ i18n.exportPalette }}</span>
                        </el-menu-item>
                    </el-menu>
                </og-popover>
                <div class="text-right">
                    <og-button darker outline solid @click="onCancel">{{ i18n.buttonCancel }}</og-button>
                    <og-button darker outline solid class="ml-3!" @click="onConfirmSelection">{{ i18n.buttonOk }}</og-button>
                </div>
            </div>
        </template>
    </div>
</template>

<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref, toRef, watch, PropType } from 'vue';
import { useI18n } from '@/i18n';
import { runModule } from '@/modules';

import ElDivider from 'element-plus/lib/components/divider/index';
import ElInput from 'element-plus/lib/components/input/index';
import ElInputNumber from '@/ui/el/el-input-number.vue';
import ElMenu, { ElMenuItem } from 'element-plus/lib/components/menu/index';
import { ElScrollbar } from 'element-plus/lib/components/scrollbar/index';
import ElSelect, { ElOption } from 'element-plus/lib/components/select/index';

import OgButton from '@/ui/element/button.vue';
import OgPopover from '@/ui/element/popover.vue';

import AppColorPickerGradient from '@/ui/app/app-color-picker-gradient.vue';

import { isWorkerSupported } from '@/lib/feature-detection/worker';
import {
    colorToRgba, colorToHex, hexToColor, getColorModelName,
    srgbaToLinearSrgba, linearSrgbaToOklab, labaToLcha,
} from '@/lib/color';
import appEmitter from '@/lib/emitter';
import { pickFile } from '@/lib/file';
import { throttle } from '@/lib/timing';

import { createColorNamer, getColorName, destroyColorNamer } from '@/workers/color-namer.interface';

import colorNamer from 'color-namer';

import editorStore from '@/store/editor';
import {
    displayColorModel, favoriteColors, pickedColor, showFavoriteColors, drawColorPickerEmitter
} from '@/tools/store/draw-color-picker-state';

import type { ColorModel, ColorModelName, RGBAColor } from '@/types';

const { t } = useI18n();

const props = defineProps({
    color: {
        type: Object as PropType<ColorModel>,
        default: { is: 'color', r: 0, g: 0, b: 0, alpha: 1, style: '#000000' }
    },
    isDialog: {
        type: Boolean,
        default: false
    }
});

const emit = defineEmits([
    'hide',
    'show',
    'close',
    'update:title',
    'update:loading',
]);

emit('update:title', 'dock.colorPicker.title');
emit('update:loading', true);

// t() in template is very slow.
const i18n = {
    colorModel: t('dock.colorPicker.colorModel'),
    colorModelOption: {
        hex: t('dock.colorPicker.colorModelOption.hex'),
        rgb: t('dock.colorPicker.colorModelOption.rgb'),
        lch: t('dock.colorPicker.colorModelOption.lch'),
    },
    pickColorFromImage: t('dock.colorPicker.pickColorFromImage'),
    hexCode: t('dock.colorPicker.hexCode'),
    red: t('dock.colorPicker.red'),
    green: t('dock.colorPicker.green'),
    blue: t('dock.colorPicker.blue'),
    lightness: t('dock.colorPicker.lightness'),
    chroma: t('dock.colorPicker.chroma'),
    hue: t('dock.colorPicker.hue'),
    favoriteColorButton: t('dock.colorPicker.favoriteColorButton'),
    removeFavoriteColor: t('dock.colorPicker.removeFavoriteColor'),
    addFavoriteColor: t('dock.colorPicker.addFavoriteColor'),
    displayOptions: t('dock.colorPicker.displayOptions'),
    favoriteColors: t('dock.colorPicker.favoriteColors'),
    importPalette: t('dock.colorPicker.importPalette'),
    exportPalette: t('dock.colorPicker.exportPalette'),
    buttonCancel: t('button.cancel'),
    buttonOk: t('button.ok'),
};

const workingColor = ref<RGBAColor>({ is: 'color', r: 0, g: 0, b: 0, alpha: 1, style: '#000000' });
let outputColorModelName: ColorModelName = 'rgba';

/*-------------------------*\
|                           |
|   Color Picker Gradient   |
|                           |
\*-------------------------*/

const pickerGradientLoading = ref<boolean>(true);

watch(() => pickerGradientLoading.value, (pickerGradientLoading, wasPickerGradientLoading) => {
    if (wasPickerGradientLoading && !pickerGradientLoading) {
        emit('update:loading', false);
    }
}, { immediate: true });

watch([toRef(props, 'color')], ([inputColor]) => {
    outputColorModelName = getColorModelName(inputColor);
    workingColor.value = colorToRgba(inputColor, outputColorModelName);
}, { immediate: true });

/*----------------*\
|                  |
|   Color Naming   |
|                  |
\*----------------*/

const colorName = ref<string>('\u00A0');
let colorNamerWorkerUuid: string | null = null;

const nameColor = throttle(async function (hexColor: string) {
    if (selectedFavoriteColorIndex.value > -1 && favoriteColors.value[selectedFavoriteColorIndex.value]?.name) {
        colorName.value = favoriteColors.value[selectedFavoriteColorIndex.value].name ?? '';
    } else if (colorNamerWorkerUuid) {
        colorName.value = await getColorName(colorNamerWorkerUuid, hexColor);
    } else if (colorNamer) {
        colorName.value = colorNamer(hexColor, { pick: ['ntc'] }).ntc[0]?.name;
    }
}, 50);

onMounted(async () => {
    if (await isWorkerSupported()) {
        colorNamerWorkerUuid = createColorNamer();
    }
});

onUnmounted(() => {
    if (colorNamerWorkerUuid) {
        destroyColorNamer(colorNamerWorkerUuid);
    }
});

/*------------*\
|              |
|   Hex Code   |
|              |
\*------------*/

const hexCode = ref<string>('');

function onChangeHexCode(newHexCode: string) {
    workingColor.value = hexToColor(newHexCode, 'rgba');
}

/*-------*\
|         |
|   RGB   |
|         |
\*-------*/

const red = ref<number>(0);
const green = ref<number>(0);
const blue = ref<number>(0);

function onChangeRed(newRed: number) {
    workingColor.value = {
        is: 'color',
        r: newRed / 100,
        g: workingColor.value.g,
        b: workingColor.value.b,
        alpha: workingColor.value.alpha,
        style: '',
    };
    workingColor.value.style = colorToHex(workingColor.value, 'rgba');
}

function onChangeGreen(newGreen: number) {
    workingColor.value = {
        is: 'color',
        r: workingColor.value.r,
        g: newGreen / 100,
        b: workingColor.value.b,
        alpha: workingColor.value.alpha,
        style: '',
    };
    workingColor.value.style = colorToHex(workingColor.value, 'rgba');
}

function onChangeBlue(newBlue: number) {
    workingColor.value = {
        is: 'color',
        r: workingColor.value.r,
        g: workingColor.value.g,
        b: newBlue / 100,
        alpha: workingColor.value.alpha,
        style: '',
    };
    workingColor.value.style = colorToHex(workingColor.value, 'rgba');
}

/*-------*\
|         |
|   LCH   |
|         |
\*-------*/

const lightness = ref<number>(0);
const chroma = ref<number>(0);
const hue = ref<number>(0);
const zeroChromaHex = ref<string>('#000000');
const fullChromaHex = ref<string>('#FF0000');

function onChangeLightness(newLightness: number) {
    const color = colorToRgba({
        is: 'color',
        l: newLightness / 100,
        c: chroma.value / 100,
        h: hue.value,
        alpha: workingColor.value.alpha,
        style: workingColor.value.style,
    }, 'lcha');
    workingColor.value = color;
    workingColor.value.style = colorToHex(workingColor.value, 'rgba');
}

function onChangeChroma(newChroma: number) {
    const color = colorToRgba({
        is: 'color',
        l: lightness.value / 100,
        c: newChroma / 100,
        h: hue.value,
        alpha: workingColor.value.alpha,
        style: workingColor.value.style,
    }, 'lcha');
    workingColor.value = color;
    workingColor.value.style = colorToHex(workingColor.value, 'rgba');
}

function onChangeHue(newHue: number) {
    const color = colorToRgba({
        is: 'color',
        l: lightness.value / 100,
        c: chroma.value / 100,
        h: newHue,
        alpha: workingColor.value.alpha,
        style: workingColor.value.style,
    }, 'lcha');
    workingColor.value = color;
    workingColor.value.style = colorToHex(workingColor.value, 'rgba');
}

/*----------------*\
|                  |
|   Color Picker   |
|                  |
\*----------------*/

function onPickColorFromImage() {
    emit('hide');
    editorStore.dispatch('setActiveTool', { group: 'draw', tool: 'colorPicker' });

    function onColorPickerClose() {
        pickedColorUnwatch();
        drawColorPickerEmitter.off('close', onColorPickerClose);
        emit('show');
    }

    const pickedColorUnwatch = watch(() => pickedColor.value, (pickedColor) => {
        pickedColorUnwatch();
        drawColorPickerEmitter.off('close', onColorPickerClose);
        if (pickedColor) {
            workingColor.value = { ...pickedColor };
        }
        nextTick(() => {
            emit('show');
        });
    });

    drawColorPickerEmitter.on('close', onColorPickerClose);
}

/*-------------------*\
|                     |
|   Favorite Colors   |
|                     |
\*-------------------*/

const selectedFavoriteColorIndex = ref<number>(-1);

function setSelectedFavoriteColor() {
    selectedFavoriteColorIndex.value = favoriteColors.value.findIndex((favoriteColor) => {
        return hexCode.value === favoriteColor.style;
    });
}

function onForwardClickFavoriteColor(e: MouseEvent) {
    const target = e.target as HTMLElement;
    if (!target) return;
    const button = target.querySelector('button');
    if (!button) return;
    if (target.closest('button') !== button) {
        button.click();
    }
}

function onClickFavoriteColor(e: MouseEvent, index: number) {
    if (index === selectedFavoriteColorIndex.value) {
        e.preventDefault();
    } else {
        workingColor.value = { ...favoriteColors.value[index] };
        selectedFavoriteColorIndex.value = index;
    }
}

function addOrRemoveFavoriteColor() {
    if (selectedFavoriteColorIndex.value > -1) {
        favoriteColors.value.splice(selectedFavoriteColorIndex.value, 1);
        selectedFavoriteColorIndex.value = -1;
    } else {
        const hex = colorToHex(workingColor.value, 'rgba');
        for (const favoriteColor of favoriteColors.value) {
            const favoriteHex = colorToHex(favoriteColor, 'rgba');
            if (hex == favoriteHex) {
                return;
            }
        }
        favoriteColors.value.push({ ...workingColor.value });
        selectedFavoriteColorIndex.value = favoriteColors.value.length - 1;
    }
}

function onDialogDelete() {
    if (selectedFavoriteColorIndex.value > -1) {
        favoriteColors.value.splice(selectedFavoriteColorIndex.value, 1);
        selectedFavoriteColorIndex.value = -1;
    }
}

onMounted(() => {
    appEmitter.on('editor.dialog.delete', onDialogDelete);
});

onUnmounted(() => {
    appEmitter.off('editor.dialog.delete', onDialogDelete);
});

/*-------------------*\
|                     |
|   Display Options   |
|                     |
\*-------------------*/

const showDisplayOptions = ref<boolean>(false);
const displayOptionsPopover = ref<typeof OgPopover>();
const showDisplayOptionsReference = ref<HTMLButtonElement>();
const displayOptionsActiveIndex = ref<string>('');

function toggleShowDisplayOptions(event: MouseEvent) {
    const button = (event.target as HTMLElement)?.closest('button');
    if (!button) return;
    showDisplayOptionsReference.value = button;
    const willShow = !showDisplayOptions.value;
    nextTick(() => {
        showDisplayOptions.value = willShow;
    });
}

async function onDisplayOptionsSelect(action: string) {
    switch (action) {
        case 'toggleFavoriteColors':
            showFavoriteColors.value = !showFavoriteColors.value;
            break;
        case 'importPalette':
            const file = await pickFile({
                types: [
                    {
                        description: 'Color Palette',
                        accept: {
                            'application/design-tokens+json': ['.tokens.json', '.json'],
                            'application/octet-stream': ['.act'],
                            'application/x-adobe-aco': ['.aco'],
                            'application/x-adobe-ase': ['.ase'],
                            'application/x-gimp-palette': ['.gpl'],
                            'application/x-krita-palette': ['.kpl'],
                            'application/zip': ['.swatches'],
                        },
                    },
                ],
            });
            try {
                await runModule('file', 'importPaletteFile', { file });
                selectedFavoriteColorIndex.value = -1;
                showFavoriteColors.value = true;
            } catch (error) {
                console.warn(error);
                appEmitter.emit('app.notify', {
                    type: 'error',
                    title: t('dock.colorPicker.importPaletteError.title'),
                    message: t('dock.colorPicker.importPaletteError.message'),
                    duration: 6000,
                });
            } finally {
                showDisplayOptions.value = false;
            }
            break;
        case 'exportPalette':
            await runModule('file', 'exportPalette');
            showDisplayOptions.value = false;
            break;
    }
    displayOptionsActiveIndex.value = ' ';
    await nextTick();
    displayOptionsActiveIndex.value = '';

    displayOptionsPopover.value?.updatePlacement();
}

/*------------------------*\
|                          |
|   Manage Working Color   |
|                          |
\*------------------------*/

watch([workingColor], () => {
    hexCode.value = colorToHex(workingColor.value, 'rgba');
    red.value = parseFloat((workingColor.value.r * 100).toFixed(2));
    green.value = parseFloat((workingColor.value.g * 100).toFixed(2));
    blue.value = parseFloat((workingColor.value.b * 100).toFixed(2));

    const oklchColor = labaToLcha(linearSrgbaToOklab(srgbaToLinearSrgba(workingColor.value)));
    lightness.value = parseFloat((oklchColor.l * 100).toFixed(2));
    chroma.value = parseFloat((oklchColor.c * 100).toFixed(2));
    hue.value = parseFloat((oklchColor.h).toFixed(2));

    zeroChromaHex.value = colorToHex({ ...oklchColor, c: 0 }, 'lcha');
    fullChromaHex.value = colorToHex({ ...oklchColor, c: 0.4 }, 'lcha');

    setSelectedFavoriteColor();

    nameColor(hexCode.value);
}, { immediate: true });

/*-----------------*\
|                   |
|   Modal Actions   |
|                   |
\*-----------------*/

function onCancel() {
    emit('close');
}

function onConfirmSelection() {
    emit('close', { color: JSON.parse(JSON.stringify(workingColor.value)) });
}
</script>
