<template>
    <ul ref="layerList"
        v-pointer.dragstart="onPointerDragStartList"
        v-pointer.dragend="onPointerDragEndList"
        v-pointer.press="onPointerPressList"
        v-pointer.move.window="onPointerMoveList"
        v-pointer.up.window="onPointerUpList"
        class="og-layer-list"
        :class="{
            'is-dnd-dragging': draggingLayerId != null,
            'grow-1': isRoot,
        }"
    >
        <template v-for="(layer, layerIndex) of reversedLayers" :key="layer.id">
            <li
                v-if="dropTargetLayerId === layer.id && dropTargetPosition === 'above'"
                class="og-layer is-dnd-placeholder"
                :style="{ height: draggingLayerHeight + 'px' }"
            />
            <li class="og-layer"
                :class="{
                    'is-dnd-hover': layer.id === hoveringLayerId,
                    'is-active': selectedLayerIds.includes(layer.id),
                    'is-expanded': isGroupLayer(layer) && layer.expanded,
                    'is-drag-insert-inside': dropTargetLayerId === layer.id && dropTargetPosition === 'inside'
                }"
                :style="{
                    '--layer-group-indent': depth + 'rem'
                }"
                :hidden="layer.id === draggingLayerId && draggingLayerHeight > 0"
                :data-layer-id="layer.id"
            >
                <!-- Name, View, Options -->
                <span class="og-layer-main">
                    <span
                        class="og-layer-dnd-handle"
                        v-pointer.tap="onPointerTapDndHandle"
                        @mouseenter="onMouseEnterDndHandle(layer)"
                        @mouseleave="onMouseLeaveDndHandle(layer)">
                        <app-layer-list-thumbnail :layer="layer" />
                        <span class="og-layer-name">
                            <span class="bi mr-1" :class="getIconClass(layer)" :title="getIconTitle(layer)" aria-hidden="true" />
                            {{ layer.name }}
                        </span>
                        <span
                            v-if="layer.type === 'group'"
                            class="og-layer-group-arrow bi"
                            :class="{ 'bi-chevron-right': !layer.expanded, 'bi-chevron-down': layer.expanded }"
                            aria-hidden="true"
                        />
                    </span>
                    <el-button link type="primary" class="px-2! my-1!" :aria-label="i18n.toggleLayerVisibility" :title="layer.visible ? i18n.hide : i18n.show" @click="onToggleLayerVisibility(layer)">
                        <i class="bi" :class="{ 'bi-eye-fill': layer.visible, 'bi-eye-slash': !layer.visible }" aria-hidden="true" />
                    </el-button>
                    <el-button link type="primary" class="px-2! my-1! mx-0!" :aria-label="i18n.editLayerLock" :title="i18n.editLayerLock" @click="onEditLayerLock($event, layer)">
                        <i class="bi" :class="{ 'bi-lock-fill': layer.lock !== WorkingFileLayerLockType.NONE, 'bi-unlock-fill': layer.lock === WorkingFileLayerLockType.NONE }" aria-hidden="true" />
                    </el-button>
                    <el-button link type="primary" class="px-2! !mr-2 my-1! ml-0!" :aria-label="i18n.layerSettings" :title="showLayerSettingsMenu ? null : i18n.layerSettings" @click="onToggleLayerSettings($event, layer)">
                        <i class="bi bi-three-dots-vertical" aria-hidden="true" />
                    </el-button>
                </span>
                <!-- Raster Sequence Frames -->
                <span v-if="layer.type === 'rasterSequence'" role="group" class="og-layer-attributes og-layer-frames">
                    <span class="og-layer-attributes__title">
                        <i class="bi bi-arrow-return-right" aria-hidden="true" /> {{ i18n.frames }}
                        <el-button v-if="!playingAnimation" link type="primary" class="p-0 ml-1" style="min-height: 0" :aria-label="i18n.playAnimation" @click="onPlayRasterSequence(layer)"><i class="bi bi-play" aria-hidden="true"></i></el-button>
                        <el-button v-else link type="primary" class="p-0 ml-1" style="min-height: 0" :aria-label="i18n.stopAnimation" @click="onStopRasterSequence()"><i class="bi bi-stop" aria-hidden="true"></i></el-button>
                    </span>
                    <div class="flex">
                        <el-scrollbar>
                            <ul class="og-layer-frames-list">
                                <li v-for="(frame, index) in layer.data.sequence" :key="index">
                                    <app-layer-frame-thumbnail :layer="layer" :sequence-index="index" role="button" :tabindex="0" @dragstart.prevent @click="onSelectLayerFrame(layer, index)" />
                                </li>
                            </ul>
                        </el-scrollbar>
                        <el-button :aria-label="i18n.editFrames" class="grow-0 rounded-s-none px-2 py-0 mb-2">
                            <i class="bi bi-pencil-square" aria-hidden="true" />
                        </el-button>
                    </div>
                </span>
                <!-- Effects -->
                <span v-if="layer.filters?.length > 0" role="group" class="og-layer-attributes">
                    <span class="og-layer-attributes__title">
                        <span class="flex flex-row">
                            <i class="bi bi-arrow-return-right mr-1" aria-hidden="true" />
                            {{ i18n.effects }}
                            <transition name="og-transition-fade">
                                <img v-if="layer.isBaking" :src="assetsBasePath + 'images/loading-spinner.svg'" class="self-center ml-3 mr-1" style="width: 1rem" />
                            </transition>
                            <!-- <transition name="og-transition-fade">
                                <span v-if="layer.isBaking" class="has-color-primary">{{ i18n.recalculatingEffect }}</span>
                            </transition> -->
                            <el-button link type="primary" class="!ml-auto !mr-1" style="min-height: 0" @click="rasterizeLayer(layer)">
                                <span class="bi bi-sign-merge-left mr-1" aria-hidden="true" />
                                {{ i18n.rasterizeEffects }}
                            </el-button>
                        </span>
                    </span>
                    <ul class="og-layer-effect-stack">
                        <li v-for="(filter, filterIndex) of layer.filters" :key="filterIndex">
                            <el-button link :type="filter.disabled ? undefined : 'primary'" @click="onEditLayerFilter(layer, filterIndex)">
                                <i class="bi bi-pencil-square mr-1" aria-hidden="true"></i>
                                <span>{{ getLayerFilterDisplayTitle(filter.name) }}</span>
                            </el-button>
                            <el-button
                                link type="primary" class="px-2! !my-0 ml-0!"
                                :disabled="filterIndex === 0" :aria-label="i18n.moveEffectUp"
                                @click="onMoveLayerFilterUp(layer, filterIndex)"
                            >
                                <i class="bi bi-chevron-up" aria-hidden="true" />
                            </el-button>
                            <el-button
                                link type="primary" class="px-2! !my-0 ml-0!"
                                :disabled="filterIndex === layer.filters.length - 1" :aria-label="i18n.moveEffectDown"
                                @click="onMoveLayerFilterDown(layer, filterIndex)"
                            >
                                <i class="bi bi-chevron-down" aria-hidden="true" />
                            </el-button>
                        </li>
                    </ul>
                </span>
                <!-- No Layers Alert -->
                <template v-if="isGroupLayer(layer)">
                    <el-alert
                        v-if="layer.layers && layer.expanded && layer.layers.length === 0"
                        type="info"
                        :title="i18n.emptyGroup"
                        show-icon
                        :closable="false"
                        class="justify-center">
                    </el-alert>
                    <app-layer-list
                        v-if="layer.layers && layer.expanded && layer.layers.length > 0"
                        :layers="layer.layers" :depth="depth + 1"
                        @dragging-layer="onChildDraggingLayer"
                        @close="emit('close')"
                    />
                </template>
            </li>
            <li
                v-if="dropTargetLayerId === layer.id && dropTargetPosition === 'below'"
                class="og-layer is-dnd-placeholder"
                :style="{ height: draggingLayerHeight + 'px' }"
            />
        </template>
        <li
            ref="draggingLayer"
            v-if="isRoot && draggingLayerId != null"
            class="og-layer is-dragging"
            aria-hidden="true"
            v-html="draggingItemHtml"
        />
    </ul>
    <og-popover
        v-model:visible="showLayerLockMenu"
        placement="bottom-end"
        :reference="showLayerLockReference"
    >
        <el-menu
            class="el-menu--medium el-menu--borderless"
            :default-active="layerLockActiveIndex"
            @select="onLayerLockSelect($event)"
        >
            <el-menu-item index="alpha">
                <i
                    class="bi"
                    :class="[!!(showLayerLockMenuForLayerLock & WorkingFileLayerLockType.ALPHA) ? 'bi-lock' : 'bi-unlock']"
                    :style="{
                        transform: 'scale(0.75)',
                        color: !!(showLayerLockMenuForLayerLock & WorkingFileLayerLockType.ALPHA) ? 'var(--el-color-danger)' : 'var(--el-color-info)',
                    }"
                    aria-hidden="true"
                />
                <i class="bi bi-transparency" style="transform: scale(0.875)" aria-hidden="true" />
                <span>{{ i18n.lockAlpha }}</span>
            </el-menu-item>
            <el-menu-item index="pixels">
                <i
                    class="bi"
                    :class="[!!(showLayerLockMenuForLayerLock & WorkingFileLayerLockType.PIXELS) ? 'bi-lock' : 'bi-unlock']"
                    :style="{
                        transform: 'scale(0.75)',
                        color: !!(showLayerLockMenuForLayerLock & WorkingFileLayerLockType.PIXELS) ? 'var(--el-color-danger)' : 'var(--el-color-info)',
                    }"
                    aria-hidden="true"
                />
                <i class="bi bi-grid" style="transform: scale(0.875)" aria-hidden="true" />
                <span>{{ i18n.lockPixels }}</span>
            </el-menu-item>
            <el-menu-item index="transform">
                <i
                    class="bi"
                    :class="[!!(showLayerLockMenuForLayerLock & WorkingFileLayerLockType.TRANSFORM) ? 'bi-lock' : 'bi-unlock']"
                    :style="{
                        transform: 'scale(0.75)',
                        color: !!(showLayerLockMenuForLayerLock & WorkingFileLayerLockType.TRANSFORM) ? 'var(--el-color-danger)' : 'var(--el-color-info)',
                    }"
                    aria-hidden="true"
                />
                <i class="bi bi-arrows-move" style="transform: scale(0.875)" aria-hidden="true" />
                <span>{{ i18n.lockTransforms }}</span>
            </el-menu-item>
        </el-menu>
    </og-popover>
    <og-popover
        v-model:visible="showLayerSettingsMenu"
        placement="bottom-end"
        :reference="showLayerSettingsReference"
    >
        <el-menu
            class="el-menu--medium el-menu--borderless"
            :default-active="layerSettingsActiveIndex"
            @select="onLayerSettingsSelect($event)"
        >
            <el-menu-item v-if="isLayerSettingsEditEnabled" index="edit">
                <i class="bi bi-pencil-square text-md" aria-hidden="true" />
                <span>{{ i18n.edit }}</span>
            </el-menu-item>
            <el-menu-item index="rename">
                <i class="bi bi-alphabet" aria-hidden="true" />
                <span>{{ i18n.rename }}</span>
            </el-menu-item>
            <el-menu-item index="opacity">
                <i class="bi bi-transparency" aria-hidden="true" />
                <span>{{ i18n.opacity }}</span>
            </el-menu-item>
            <el-menu-item v-if="isLayersettingsBlendingModeEnabled" index="blendingMode">
                <i class="bi bi-images text-md" aria-hidden="true" />
                <span>{{ i18n.blendingMode }}</span>
            </el-menu-item>
            <el-menu-item index="effect">
                <i class="bi bi-stars" aria-hidden="true" />
                <span>{{ i18n.addEffect }}</span>
            </el-menu-item>
            <el-menu-item v-if="isLayerSettingsRasterizeEnabled" index="rasterize">
                <i class="bi bi-grid-3x3" aria-hidden="true" />
                <span>{{ i18n.rasterize }}</span>
            </el-menu-item>
            <el-menu-item index="duplicate">
                <i class="bi bi-copy text-md" aria-hidden="true" />
                <span>{{ i18n.duplicate }}</span>
            </el-menu-item>
            <el-menu-item v-if="isLayerSettingsMergeDownEnabled" index="mergeDown">
                <i class="bi bi-arrow-bar-down text-md" aria-hidden="true" />
                <span>{{ i18n.mergeDown }}</span>
            </el-menu-item>
            <el-menu-item index="delete">
                <i class="bi bi-trash" aria-hidden="true" />
                <span>{{ isLayerSettingsMenuLayerSelected && (activeSelectionMask || appliedSelectionMask)
                    ? i18n.deleteSelection
                    : i18n.delete }}</span>
            </el-menu-item>
        </el-menu>
    </og-popover>
</template>

<script setup lang="ts">
import { ref, watch, reactive, computed, toRefs, nextTick, PropType } from 'vue';
import { useI18n } from '@/i18n';

import OgPopover from '@/ui/element/popover.vue';
import ElAlert from 'element-plus/lib/components/alert/index';
import ElButton from 'element-plus/lib/components/button/index';
import ElMenu, { ElMenuItem } from 'element-plus/lib/components/menu/index';
import ElScrollbar from 'element-plus/lib/components/scrollbar/index';
import AppLayerListThumbnail from '@/ui/app/app-layer-list-thumbnail.vue';
import AppLayerFrameThumbnail from '@/ui/app/app-layer-frame-thumbnail.vue';

import vPointer from '@/directives/pointer';
import canvasStore from '@/store/canvas';
import editorStore from '@/store/editor';
import historyStore from '@/store/history';
import preferencesStore from '@/store/preferences';
import workingFileStore, { getLayerById, getParentGroupByLayerId, isGroupLayer } from '@/store/working-file';
import { editingLayerIds as layerOpacityEditingLayerIds } from '@/tools/store/layer-opacity-state';
import { effectEmitter, isToolbarVisible as isEffectToolbarVisible } from '@/tools/store/effect-state';
import { activeSelectionMask, appliedSelectionMask } from '@/tools/store/selection-state';

import { runModule } from '@/modules';
import appEmitter from '@/lib/emitter';

import { BundleAction } from '@/actions/bundle';
import { DeleteLayersAction } from '@/actions/delete-layers';
import { DeleteLayerSelectionAreaAction } from '@/actions/delete-layer-selection-area';
import { DuplicateLayerAction } from '@/actions/duplicate-layer';
import { MergeLayerDownAction } from '@/actions/merge-layer-down';
import { RasterizeLayerAction } from '@/actions/rasterize-layer';
import { ReorderLayersAction } from '@/actions/reorder-layers';
import { ReorderLayerFiltersAction } from '@/actions/reorder-layer-filters';
import { SelectLayersAction } from '@/actions/select-layers';
import { UpdateLayerAction } from '@/actions/update-layer';

import { WorkingFileLayerLockType } from '@/types/working-file';
import type { WorkingFileAnyLayer, WorkingFileGroupLayer, ColorModel, WorkingFileRasterSequenceLayer } from '@/types';

const { t } = useI18n();

const i18n = {
    toggleLayerVisibility: t('app.layerList.toggleLayerVisibility'),
    show: t('app.layerList.show'),
    hide: t('app.layerList.hide'),
    editLayerLock: t('app.layerList.editLayerLock'),
    lockPixels: t('app.layerList.lockPixels'),
    lockAlpha: t('app.layerList.lockAlpha'),
    lockTransforms: t('app.layerList.lockTransforms'),
    lockVisibility: t('app.layerList.lockVisibility'),
    layerSettings: t('app.layerList.layerSettings'),
    frames: t('app.layerList.frames'),
    playAnimation: t('app.layerList.playAnimation'),
    stopAnimation: t('app.layerList.stopAnimation'),
    editFrames: t('app.layerList.editFrames'),
    effects: t('app.layerList.effects'),
    recalculatingEffect: t('app.layerList.recalculatingEffect'),
    rasterizeEffects: t('app.layerList.rasterizeEffects'),
    moveEffectUp: t('app.layerList.moveEffectUp'),
    moveEffectDown: t('app.layerList.moveEffectDown'),
    emptyGroup: t('app.layerList.emptyGroup'),
    edit: t('app.layerList.edit'),
    rename: t('app.layerList.rename'),
    blendingMode: t('app.layerList.blendingMode'),
    opacity: t('app.layerList.opacity'),
    addEffect: t('app.layerList.addEffect'),
    rasterize: t('app.layerList.rasterize'),
    duplicate: t('app.layerList.duplicate'),
    mergeDown: t('app.layerList.mergeDown'),
    deleteSelection: t('app.layerList.deleteSelection'),
    delete: t('app.layerList.delete'),
};

const props = defineProps({
    depth: {
        type: Number,
        default: 0,
    },
    isRoot: {
        type: Boolean,
        default: false
    },
    layers: {
        type: Array as PropType<WorkingFileAnyLayer<ColorModel>[]>,
        required: true
    },
    scrollContainerHeight: {
        type: Number,
        default: 0
    },
    scrollTop: {
        type: Number,
        default: 0
    }
});

const emit = defineEmits([
    'close',
    'scroll-by',
    'dragging-layer'
]);

const assetsBasePath = preferencesStore.state.assetsBasePath;

const layerList = ref<HTMLUListElement>(null as unknown as HTMLUListElement);

const conditionalDragStartEventModifier: string = props.isRoot ? 'dragstart' : '';
const { playingAnimation } = toRefs(canvasStore.state);
const { selectedLayerIds } = toRefs(workingFileStore.state);

const reversedLayers = computed<WorkingFileAnyLayer<ColorModel>[]>(() => {
    return reverseLayerList(props.layers);
});

function reverseLayerList(layerList: WorkingFileAnyLayer<ColorModel>[]): WorkingFileAnyLayer<ColorModel>[] {
    const newLayersList: WorkingFileAnyLayer[] = [];
    for (let i = layerList.length - 1; i >= 0; i--) {
        newLayersList.push(reactive(layerList[i]));
    }
    return newLayersList;
}

/*---------------*\
|                 |
|   Layer Icons   |
|                 |
\*---------------*/

function getIconClass(layer: WorkingFileAnyLayer) {
    switch (layer.type) {
        case 'gradient': return 'bi-shadows';
        case 'group': return (layer as WorkingFileGroupLayer).expanded ? 'bi-folder2-open' : 'bi-folder';
        case 'raster': return 'bi-image';
        case 'rasterSequence': return 'bi-images';
        case 'text': return 'bi-textarea-t';
        case 'vector': return 'bi-shapes';
        case 'video': return 'bi-film';
    }
    return 'bi-question';
}

function getIconTitle(layer: WorkingFileAnyLayer) {
    return t('app.layerList.iconTitle.' + layer.type);
}

/*--------------------*\
|                      |
|   Layer Visibility   |
|                      |
\*--------------------*/

function onToggleLayerVisibility(layer: WorkingFileAnyLayer<ColorModel>) {
    let visibility = layer.visible;
    historyStore.dispatch('runAction', {
        action: new BundleAction('toggleLayerVisibility', 'action.toggleLayerVisibility' + (visibility ? 'Off' : 'On'), [
            new UpdateLayerAction({
                id: layer.id,
                visible: !visibility
            })
        ])
    });
}

/*-----------------*\
|                   |
|   Layer Locking   |
|                   |
\*-----------------*/

const showLayerLockReference = ref<HTMLButtonElement>();
const showLayerLockMenu = ref(false);
const showLayerLockMenuFor = ref<number | null>(null);
const layerLockActiveIndex = ref('');

const showLayerLockMenuForLayer = computed<WorkingFileAnyLayer | null>(() => {
    return getLayerById(showLayerLockMenuFor.value ?? -1);
});

const showLayerLockMenuForLayerLock = computed<number>(() => {
    return showLayerLockMenuForLayer.value?.lock ?? 0;
});

async function onEditLayerLock(event: MouseEvent, layer: WorkingFileAnyLayer<ColorModel>) {
    const button = (event.target as HTMLElement)?.closest('button');
    if (!button) return;
    showLayerLockReference.value = button;
    if (showLayerLockMenu.value && showLayerLockMenuFor.value === layer.id) {
        showLayerLockMenuFor.value = null;
    } else {
        showLayerLockMenuFor.value = layer.id;
    }
    showLayerLockMenu.value = false;
    nextTick(() => { showLayerLockMenu.value = showLayerLockMenuFor.value != null });
}

async function onLayerLockSelect(action: string) {
    const layer = showLayerLockMenuForLayer.value;
    if (!layer) return;

    if (action === 'alpha') {
        const hasAlphaLock = !!(showLayerLockMenuForLayerLock.value & WorkingFileLayerLockType.ALPHA);
        historyStore.dispatch('runAction', {
            action: new BundleAction('toggleLayerLockAlpha', 'action.toggleLayerLockAlpha' + (hasAlphaLock ? 'Off' : 'On'), [
                new UpdateLayerAction({
                    id: layer.id,
                    lock: layer.lock ^ WorkingFileLayerLockType.ALPHA,
                })
            ])
        });
    } else if (action === 'pixels') {
        const hasPixelsLock = !!(showLayerLockMenuForLayerLock.value & WorkingFileLayerLockType.PIXELS);
        historyStore.dispatch('runAction', {
            action: new BundleAction('toggleLayerLockPixels', 'action.toggleLayerLockPixels' + (hasPixelsLock ? 'Off' : 'On'), [
                new UpdateLayerAction({
                    id: layer.id,
                    lock: layer.lock ^ WorkingFileLayerLockType.PIXELS,
                })
            ])
        });
    } else if (action === 'transform') {
        const hasTransformLock = !!(showLayerLockMenuForLayerLock.value & WorkingFileLayerLockType.TRANSFORM);
        historyStore.dispatch('runAction', {
            action: new BundleAction('toggleLayerLockTransform', 'action.toggleLayerLockTransform' + (hasTransformLock ? 'Off' : 'On'), [
                new UpdateLayerAction({
                    id: layer.id,
                    lock: layer.lock ^ WorkingFileLayerLockType.TRANSFORM,
                })
            ])
        });
    }

    layerLockActiveIndex.value = ' ';
    await nextTick();
    layerLockActiveIndex.value = '';
}

/*------------------*\
|                    |
|   Layer Settings   |
|                    |
\*------------------*/

const showLayerSettingsReference = ref<HTMLButtonElement>();
const showLayerSettingsMenu = ref(false);
const showLayerSettingsMenuFor = ref<number | null>(null);
const layerSettingsActiveIndex = ref('');
const isLayerSettingsMenuLayerSelected = computed(() => {
    return selectedLayerIds.value.includes(showLayerSettingsMenuFor.value ?? -1);
});

const showLayerSettingsMenuForLayer = computed<WorkingFileAnyLayer | null>(() => {
    return getLayerById(showLayerSettingsMenuFor.value ?? -1);
});

const isLayersettingsBlendingModeEnabled = computed<boolean>(() => {
    const layer = showLayerSettingsMenuForLayer.value;
    if (!layer) return false;
    return layer.type !== 'group';
});

const isLayerSettingsEditEnabled = computed<boolean>(() => {
    const layer = showLayerSettingsMenuForLayer.value;
    if (!layer) return false;
    if (
        (layer.type === 'gradient' && editorStore.state.activeTool !== 'gradient')
        || (layer.type === 'text' && editorStore.state.activeTool !== 'text')
        || (layer.type === 'vector' && editorStore.state.activeTool !== 'shape')
    ) {
        return true;
    }
    return false;
});

const isLayerSettingsMergeDownEnabled = computed<boolean>(() => {
    const layerId = showLayerSettingsMenuFor.value ?? -1;
    const layer = showLayerSettingsMenuForLayer.value;
    if (!layer) return false;
    if (layer.type === 'group') return false;
    const layerList = getParentGroupByLayerId(layerId)?.layers ?? workingFileStore.get('layers');
    const layerListIndex = layerList.findIndex((otherLayer) => otherLayer.id === layerId);
    return layerListIndex > 0 && layerList[layerListIndex - 1]?.type !== 'group';
});

const isLayerSettingsRasterizeEnabled = computed<boolean>(() => {
    const layer = showLayerSettingsMenuForLayer.value;
    if (!layer) return false;
    if (['gradient', 'text', 'vector', 'video'].includes(layer.type)) return true;
    return false;
});

async function onLayerSettingsSelect(action: string) {
    const layer = showLayerSettingsMenuForLayer.value;
    if (!layer) return;

    if (action === 'edit') {
        if (layer.type === 'gradient') {
            editorStore.dispatch('setActiveTool', { group: 'draw', tool: 'gradient' });
        } else if (layer.type === 'text') {
            editorStore.dispatch('setActiveTool', { group: 'text', tool: 'text' });
        } else if (layer.type === 'vector') {
            editorStore.dispatch('setActiveTool', { group: 'draw', tool: 'shape' });
        }
        if (!selectedLayerIds.value.includes(layer.id)) {
            historyStore.dispatch('runAction', {
                action: new SelectLayersAction([layer.id])
            });
        }
        emit('close');
    } else if (action === 'rename') {
        runModule('layer', 'rename', { layerId: layer.id, });
    } else if (action === 'blendingMode') {
        runModule('layer', 'blendingMode', { layerId: layer.id });
    } else if (action === 'opacity') {
        if (selectedLayerIds.value.includes(layer.id)) {
            layerOpacityEditingLayerIds.value = selectedLayerIds.value.slice();
        } else {
            layerOpacityEditingLayerIds.value = [layer.id];
        }
        editorStore.dispatch('setActiveTool', { group: 'layer', tool: 'opacity' });
    } else if (action === 'effect') {
        runModule('layer', 'layerEffectBrowser', { layerId: layer.id });
        emit('close');
    } else if (action === 'rasterize') {
        historyStore.dispatch('runAction', {
            action: new RasterizeLayerAction(layer.id)
        });
    } else if (action === 'duplicate') {
        historyStore.dispatch('runAction', {
            action: new DuplicateLayerAction(layer.id)
        });
    } else if (action === 'mergeDown') {
        historyStore.dispatch('runAction', {
            action: new MergeLayerDownAction(layer.id)
        });
    } else if (action === 'delete') {
        if (selectedLayerIds.value.includes(layer.id) && (activeSelectionMask.value || appliedSelectionMask.value)) {
            const isLocked = (layer.lock & WorkingFileLayerLockType.ALPHA) || (layer.lock & WorkingFileLayerLockType.PIXELS);
            if (isLocked) {
                appEmitter.emit('app.notify', {
                    type: 'error',
                    title: t('toolbar.selection.notification.deleteSelectionLocked.title'),
                    message: t('toolbar.selection.notification.deleteSelectionLocked.message'),
                    duration: 8000,
                });
            } else {
                historyStore.dispatch('runAction', {
                    action: new DeleteLayerSelectionAreaAction([layer.id])
                });
            }
        } else {
            historyStore.dispatch('runAction', {
                action: new DeleteLayersAction([layer.id])
            });
        }
    }
    showLayerSettingsMenu.value = false;
    showLayerSettingsMenuFor.value = null;
    layerSettingsActiveIndex.value = ' ';
    await nextTick();
    layerSettingsActiveIndex.value = '';
}

function onToggleLayerSettings(event: MouseEvent, layer: WorkingFileAnyLayer<ColorModel>) {
    const button = (event.target as HTMLElement)?.closest('button');
    if (!button) return;
    showLayerSettingsReference.value = button;
    if (showLayerSettingsMenu.value && showLayerSettingsMenuFor.value === layer.id) {
        showLayerSettingsMenuFor.value = null;
    } else {
        showLayerSettingsMenuFor.value = layer.id;
    }
    showLayerSettingsMenu.value = false;
    nextTick(() => { showLayerSettingsMenu.value = showLayerSettingsMenuFor.value != null });
}

function rasterizeLayer(layer: WorkingFileAnyLayer<ColorModel>) {
    historyStore.dispatch('runAction', {
        action: new RasterizeLayerAction(layer.id)
    })
}

/*------------------------------*\
|                                |
|   Drag & Drop Reorder Layers   |
|                                |
\*------------------------------*/

const draggingLayer = ref<HTMLLIElement | null>(null);
const dropTargetLayerId = ref<number | null>(null);
const dropTargetPosition = ref<'above' | 'inside' | 'below'>('above');
const hoveringLayerId = ref<number | null>(null);
const draggingLayerHeight = ref<number>(0);
const dragStartPageY = ref<number>(0);
let dragStartLayerListTop: number = 0;
let draggingLayerPointerOffset: number = 0;
let dragItemOffsets: { isExpanded: boolean; top: number; height: number; id: number; }[] = [];
let dragItemOffsetCalculatedScrollTop: number = 0;
let lastDragPageY: number = 0;
let isDragMoveUp: boolean = false;
let dragScrollMargin: number = 20;
let draggingLayerStartPointerId: number | null = null;
const draggingLayerId = ref<number | null>(null);
const draggingItemHtml = ref<string>('');

watch(() => props.scrollTop, () => {
    if (draggingLayerId.value != null) {
        requestAnimationFrame(() => {
            calculateDropPosition(lastDragPageY);
        });
    }
});

function onMouseEnterDndHandle(layer: WorkingFileAnyLayer<ColorModel>) {
    hoveringLayerId.value = layer.id;
}

function onMouseLeaveDndHandle(layer: WorkingFileAnyLayer<ColorModel>) {
    hoveringLayerId.value = null;
}

function onPointerTapDndHandle(e: PointerEvent) {
    const layerId: number = parseInt((e.target as Element)?.closest('.og-layer')?.getAttribute('data-layer-id') || '-1', 10);
    const layer = getLayerById(layerId);
    if (layer) {
        if (layer.type === 'group' && (selectedLayerIds.value.includes(layerId) || (e.target as HTMLElement)?.classList?.contains('og-layer-group-arrow'))) {
            layer.expanded = !layer.expanded;
        }
        if (!workingFileStore.get('selectedLayerIds').includes(layerId)) {
            historyStore.dispatch('runAction', {
                action: new SelectLayersAction([layerId]),
                mergeWithHistory: 'selectLayers',
            });
        }
    }
}
async function onPointerDragStartList(e: PointerEvent) {
    if (e.pointerType != 'touch') {
        handleDragStartList(e);
    }
}
function onPointerPressList(e: PointerEvent) {
    if (e.pointerType === 'touch') {
        handleDragStartList(e);
    }
}
async function handleDragStartList(e: PointerEvent) {
    draggingLayerStartPointerId = e.pointerId;
    const target = e.target;
    const pageY = e.pageY;
    lastDragPageY = pageY;
    dragStartPageY.value = pageY;
    const layerElement: Element | null | undefined = (target as Element)?.closest('.og-layer-dnd-handle')?.closest('.og-layer');

    if (layerElement?.parentNode !== layerList.value) {
        return;
    }

    const layerId: number = parseInt(layerElement?.getAttribute('data-layer-id') || '-1', 10);
    if (layerId > -1 && layerElement) {
        draggingItemHtml.value = layerElement.innerHTML;
        draggingLayerHeight.value = 0;
        if (!props.isRoot) {
            const layerElementClientRect = layerElement.getBoundingClientRect();
            emit('dragging-layer', {
                id: layerId,
                html: draggingItemHtml.value,
                layerHeight: layerElementClientRect.height,
                pointerOffset: pageY - (layerElementClientRect.top + window.scrollY),
            });
        } else {
            draggingLayerId.value = layerId;
            await nextTick();
            if (draggingLayer.value) {
                const layerElementClientRect = layerElement.getBoundingClientRect();
                const layerListTop = layerList.value.getBoundingClientRect().top + window.scrollY;
                const layerElementTop = layerElementClientRect.top + window.scrollY;
                draggingLayerPointerOffset = pageY - layerElementTop;
                draggingLayerHeight.value = layerElementClientRect.height;
                draggingLayer.value.style.top = (pageY - layerListTop - draggingLayerPointerOffset) + 'px';
                calculateDragOffsets();
            }
        }
    }
}
function onPointerMoveList(e: PointerEvent) {
    if (draggingLayerId.value != null) {
        const pageY = (e as any).pageY;
        calculateDropPosition(pageY);
        lastDragPageY = pageY;
    }
}
function onPointerUpList(e: PointerEvent) {
    if (e.pointerId === draggingLayerStartPointerId) {
        onPointerDragEndList(e);
    }
}

function calculateDropPosition(pageY: number) {
    if (draggingLayer.value) {
        let newDropTargetLayerId: number | null = null;
        let newDropTargetPosition: 'above' | 'inside' | 'below' = 'above';

        const previousDropTargetLayerId = dropTargetLayerId.value ?? draggingLayerId.value;
        const previousDropTargetPosition = dropTargetPosition.value ?? 'above';
        const layerListTop = layerList.value.getBoundingClientRect().top + window.scrollY;
        draggingLayer.value.style.top = pageY - layerListTop - draggingLayerPointerOffset + 'px';
        const dragItemHandleHeight = 64;
        const dragItemTop = pageY - draggingLayerPointerOffset;
        const dragItemBottom = dragItemTop + draggingLayerHeight.value;
        const dragItemTopOffset = dragItemTop + (props.scrollTop - dragItemOffsetCalculatedScrollTop);
        const dragItemBottomOffset = dragItemBottom + (props.scrollTop - dragItemOffsetCalculatedScrollTop);

        const dragItemRelativeCenter = dragItemTopOffset - dragStartLayerListTop + draggingLayerHeight.value / 2;
        if (pageY < lastDragPageY) {
            isDragMoveUp = true;
        } else if (pageY > lastDragPageY) {
            isDragMoveUp = false;
        }

        findDropTarget:
        {
            let runningOffset = 0;
            let id: number, height: number, isPreviousTargetEncountered: boolean = false, nextId: number = -1, nextHeight: number = 0, isExpanded: boolean = false;
            for (let i = 0; i < dragItemOffsets.length; i++) {
                ({ id, height, isExpanded } = dragItemOffsets[i]);
                if (dragItemOffsets[i + 1]) {
                    ({ id: nextId, height: nextHeight } = dragItemOffsets[i + 1]);
                } else {
                    nextId = -1;
                    nextHeight = draggingLayerHeight.value;
                }

                if (
                    isExpanded
                    && dragItemRelativeCenter > runningOffset + draggingLayerHeight.value - 10
                    && dragItemRelativeCenter < runningOffset + height
                ) {
                    newDropTargetLayerId = id;
                    newDropTargetPosition = 'inside';
                    break findDropTarget;
                }

                // Dragging the first item, and the position hasn't changed.
                if (i === 0 && id === previousDropTargetLayerId && previousDropTargetPosition === 'above') {
                    if (dragItemRelativeCenter < (draggingLayerHeight.value + height) / 2) {
                        newDropTargetLayerId = id;
                        newDropTargetPosition = 'above';
                        break findDropTarget;
                    }
                }

                // The previous loop run identified this index as the original position of the item being dragged.
                if (isPreviousTargetEncountered) {
                    isPreviousTargetEncountered = false;
                    if (dragItemRelativeCenter < runningOffset + (draggingLayerHeight.value + height) / 2) {
                        newDropTargetLayerId = id;
                        newDropTargetPosition = 'above';
                        break findDropTarget;
                    }
                }

                // Inform the next loop run that it's the original position of the item being dragged.
                if (nextId === previousDropTargetLayerId && previousDropTargetPosition === 'above') {
                    nextId = previousDropTargetLayerId;
                    nextHeight = draggingLayerHeight.value;
                    isPreviousTargetEncountered = true;
                }

                // Drop above any item that's past the dragging offset.
                if (dragItemRelativeCenter < runningOffset + (draggingLayerHeight.value + height) / 2) {
                    newDropTargetLayerId = id;
                    newDropTargetPosition = 'above';
                    break findDropTarget;
                }
                runningOffset += height;
            }

            // Default to the last item in the list.
            if (dragItemOffsets.length > 0) {
                newDropTargetLayerId = dragItemOffsets[dragItemOffsets.length - 1].id;
                newDropTargetPosition = 'below';
            }
        }

        if (dragItemTop - layerListTop - props.scrollTop < dragScrollMargin) {
            emit('scroll-by', -5);
        }
        if (dragItemBottom - layerListTop - props.scrollTop > props.scrollContainerHeight - dragScrollMargin) {
            emit('scroll-by', 5);
        }

        if (dropTargetLayerId.value !== newDropTargetLayerId || dropTargetPosition.value !== newDropTargetPosition) {
            dropTargetLayerId.value = newDropTargetLayerId;
            dropTargetPosition.value = newDropTargetPosition;
        }
    }
}

function calculateDragOffsets() {
    dragStartLayerListTop = layerList.value.getBoundingClientRect().top + window.scrollY;
    dragItemOffsetCalculatedScrollTop = props.scrollTop;
    dragItemOffsets = [];
    let hasEncounteredCurrentLayer = false;
    const layers = layerList.value.querySelectorAll(':scope > .og-layer:not(.is-dragging)');
    layers.forEach((layerEl) => {
        const clientRect = layerEl.getBoundingClientRect();
        const id = parseInt(layerEl.getAttribute('data-layer-id') + '', 10);
        if (id != draggingLayerId.value) {
            if (hasEncounteredCurrentLayer) {
                hasEncounteredCurrentLayer = false;
                dropTargetLayerId.value = id;
                dropTargetPosition.value = 'above';
            }
            dragItemOffsets.push({
                isExpanded: layerEl.classList.contains('is-expanded'),
                top: clientRect.top + window.scrollY,
                height: clientRect.height,
                id,
            });
        } else {
            hasEncounteredCurrentLayer = true;
        }
    });
    if (hasEncounteredCurrentLayer) {
        dropTargetLayerId.value = dragItemOffsets[dragItemOffsets.length - 1].id;
        dropTargetPosition.value = 'below';
    }
}

async function onPointerDragEndList(e: PointerEvent | MouseEvent | TouchEvent) {
    if (draggingLayerId.value != null && dropTargetLayerId.value != null && draggingLayerId.value !== dropTargetLayerId.value) {
        await historyStore.dispatch('runAction', {
            action: new ReorderLayersAction(
                [draggingLayerId.value],
                dropTargetLayerId.value,
                (dropTargetPosition.value === 'above'
                    ? 'above'
                    : (dropTargetPosition.value === 'inside' ? 'topChild' : 'below')
                )
            )
        });
    }
    draggingLayerId.value = null;
    draggingItemHtml.value = '';
    dropTargetLayerId.value = null;
}

async function onChildDraggingLayer(draggingProps: { id: number, html: string, layerHeight: number, pointerOffset: number }) {
    if (props.isRoot) {
        draggingLayerId.value = draggingProps.id;
        draggingItemHtml.value = draggingProps.html;
        draggingLayerHeight.value = draggingProps.layerHeight;
        draggingLayerPointerOffset = draggingProps.pointerOffset;
        await nextTick();
        if (draggingLayer.value) {
            calculateDragOffsets();
        }
    } else {
        emit('dragging-layer', draggingProps);
    }
}

/*-----------------------------*\
|                               |
|   Raster Sequence Animation   |
|                               |
\*-----------------------------*/

function onSelectLayerFrame(layer: WorkingFileRasterSequenceLayer<ColorModel>, index: number) {
    editorStore.dispatch('setTimelineCursor', layer.data.sequence[index].start);
}

function onPlayRasterSequence(layer: WorkingFileRasterSequenceLayer<ColorModel>) {
    editorStore.set({
        timelineEnd: layer.data.sequence[layer.data.sequence.length - 1].end,
        timelinePlayStartTime: performance.now(),
        timelineStart: layer.data.sequence[0].start
    });
    editorStore.dispatch('setTimelineCursor', layer.data.sequence[0].start);
    canvasStore.set('playingAnimation', true);
}

function onStopRasterSequence() {
    editorStore.dispatch('setTimelineCursor', 0);
    canvasStore.set('playingAnimation', false);
}

/*-----------------*\
|                   |
|   Layer Filters   |
|                   |
\*-----------------*/

const layerFilterDisplayTitleCache: Record<string, string> = {};
function getLayerFilterDisplayTitle(name: string) {
    if (!layerFilterDisplayTitleCache[name]) {
        layerFilterDisplayTitleCache[name] = t(`layerFilter.${name}.name`);
    }
    return layerFilterDisplayTitleCache[name];
}

async function onEditLayerFilter(layer: WorkingFileAnyLayer<ColorModel>, filterIndex: number) {
    await editorStore.dispatch('setActiveTool', { group: 'effect', tool: 'effect' });
    if (isEffectToolbarVisible.value) {
        effectEmitter.emit('editFilter', { layerId: layer.id, filterIndex });
    } else {
        watch(() => isEffectToolbarVisible.value, () => {
            effectEmitter.emit('editFilter', { layerId: layer.id, filterIndex });
        }, { once: true });
    }
    emit('close');
}

function onMoveLayerFilterUp(layer: WorkingFileAnyLayer<ColorModel>, filterIndex: number) {
    historyStore.dispatch('runAction', {
        action: new ReorderLayerFiltersAction(layer.id, [filterIndex], filterIndex - 1, 'before')
    });
}

function onMoveLayerFilterDown(layer: WorkingFileAnyLayer<ColorModel>, filterIndex: number) {
    historyStore.dispatch('runAction', {
        action: new ReorderLayerFiltersAction(layer.id, [filterIndex], filterIndex + 1, 'after')
    });
}
</script>
