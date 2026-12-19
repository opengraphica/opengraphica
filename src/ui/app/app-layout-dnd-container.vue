<template>
    <div
        ref="dndContainerElement"
        class="og-layout-dnd-container"
        :class="{ 'og-layout-dnd-container--reveal-canvas': editorStore.state.fullyRevealCanvas }"
        :style="{
            '--og-sidebar-left-width': sidebarLeftWidth + 'px',
            '--og-sidebar-right-width': sidebarRightWidth + 'px',
            '--og-footer-height': footerHeight + 'px',
        }"
    >
        <header ref="header" :aria-busy="isShowHistoryNotification && !isHistoryNotificationCompleted">
            <h1 class="sr-only">OpenGraphica</h1>
            <template v-if="!isActiveToolbarExclusive && config.menuBar && menuBarPosition === 'top'">
                <app-layout-menu-bar :config="config.menuBar" layout-placement="top" @resize="onResizeLayout" />
            </template>
            <toolbar
                ref="headerToolbarComponent"
                v-if="activeToolbar && activeToolbarPosition === 'top'"
                :name="activeToolbar"
                :class="['is-top', { 'is-overlay': !isActiveToolbarExclusive, 'is-exclusive': isActiveToolbarExclusive }]"
            />
        </header>
        <div class="og-layout-dnd-center" :aria-busy="isShowHistoryNotification && !isHistoryNotificationCompleted">
            <aside ref="sidebarLeftElement" aria-label="Left Sidebar" class="og-sidebar-left">
                <template v-if="!isActiveToolbarExclusive && config.menuBar && menuBarPosition === 'left'">
                    <app-layout-menu-bar :config="config.menuBar" layout-placement="left" @resize="onResizeLayout" />
                </template>
                <template v-if="showDock && !isActiveToolbarExclusive && config.dock && dockPosition === 'left'">
                    <app-layout-dock :config="config.dock" layout-placement="left"  @resize="onResizeLayout" />
                </template>
            </aside>
            <main
                ref="mainElement"
                tabindex="0"
                :class="[{ 'og-custom-cursor': !!cursor }, cursor ? 'og-custom-cursor--' + cursor : null]"
                :style="{ 'pointer-events': isCanvasInteractable ? undefined : 'none' }"
                @touchstart="onTouchStartMain"
                @pointerdown="onPointerDownMain"
                @wheel="onWheelMain"
            >
            </main>
            <div
                ref="floatingDocksContainer"
                class="og-floating-docks"
                :class="{ 'og-floating-docks--has-visible-mobile-fullscreen': hasVisibleMobileFullscreenFloatingDock }"
            />
            <aside ref="sidebarRightElement" aria-label="Right Sidebar" class="og-sidebar-right">
                <template v-if="showDock && !isActiveToolbarExclusive && config.dock && dockPosition === 'right'">
                    <app-layout-dock :config="config.dock" layout-placement="right" @resize="onResizeLayout" />
                </template>
                <template v-if="!isActiveToolbarExclusive && config.menuBar && menuBarPosition === 'right'">
                    <app-layout-menu-bar :config="config.menuBar" layout-placement="right"  @resize="onResizeLayout" />
                </template>
            </aside>
        </div>
        <footer ref="footer" :aria-busy="isShowHistoryNotification && !isHistoryNotificationCompleted">
            <toolbar
                ref="footerToolbarComponent"
                v-if="activeToolbar && ['bottom', 'auto'].includes(activeToolbarPosition)"
                :name="activeToolbar"
                :class="['is-bottom', 'is-menu-bar-' + menuBarPosition, { 'is-overlay': !isActiveToolbarExclusive }]"
            />
            <app-layout-menu-bar
                v-if="!isActiveToolbarExclusive && config.menuBar && menuBarPosition === 'bottom'"
                :config="config.menuBar"
                layout-placement="bottom" 
                @resize="onResizeLayout"
            />
        </footer>
        <div
            v-if="isShowHistoryNotification"
            class="og-history-notification-overlay theme-dark"
            :class="{ 'og-history-notification-overlay--completed': isHistoryNotificationCompleted }"
            @animationend="onAnimationEndHistoryNotificationOverlay()"
            @click="onClickHistoryNotificationOverlay($event)"
        >
            <div class="og-history-notification-container">
                <div ref="historyNotificationElement" role="alert" class="og-history-notification" :class="{ 'og-history-notification--highlight': isHighlightHistoryNotification }">
                    <i
                        class="bi"
                        :class="{
                            'bi-clock-history': !isHistoryNotificationCompleted,
                            'bi-check-circle': isHistoryNotificationCompleted,
                        }"
                        aria-hidden="true"
                    />
                    <div>
                        <h2>
                            {{ t(`app.historyNotification.title.${historyNotificationActionTrigger}.${isHistoryNotificationCompleted ? 'complete' : 'inProgress'}`) }}
                        </h2>
                        <p>
                            {{ t(currentHistoryStepActionDescription) }}
                        </p>
                    </div>
                </div>
            </div>
        </div>
    </div>
</template>

<script setup lang="ts">
import { ref, toRefs, computed, inject, watch, onMounted, onUnmounted, nextTick, type Ref } from 'vue';
import AppLayoutDock from '@/ui/app/app-layout-dock.vue';
import AppLayoutMenuBar from '@/ui/app/app-layout-menu-bar.vue';
import Toolbar from '@/ui/toolbar/toolbar.vue';
import defaultDndLayoutConfig from '@/config/default-dnd-layout.json';
import appEmitter, { type AppEmitterEvents } from '@/lib/emitter';
import { translateTouchEventToPointerEvents } from '@/lib/events';
import { isInput } from '@/lib/events';
import { DndLayout } from '@/types';

import canvasStore from '@/store/canvas';
import editorStore from '@/store/editor';
import preferencesStore from '@/store/preferences';
import { t } from '@/i18n';

import type { StylusPointerEvent } from '@opengraphica/capacitor-stylus';

defineOptions({
    name: 'AppLayoutDndContainer',
});

const emit = defineEmits(['dnd-ready', 'resize']);

const rootElement = inject<Ref<HTMLDivElement>>('rootElement');
const dndContainerElement = ref<Element>();
const mainElement = ref<Element>();
const floatingDocksContainer = editorStore.getWritableRef('floatingDocksContainer');
const sidebarLeftElement = ref<Element>();
const sidebarRightElement = ref<Element>();
const footerElement = ref<Element>();
const headerToolbarComponent = ref<InstanceType<typeof Toolbar> | undefined>();
const footerToolbarComponent = ref<InstanceType<typeof Toolbar> | undefined>();
const config = ref<DndLayout>(defaultDndLayoutConfig.dndLayout as DndLayout);
const isPointerInsideMain = ref<boolean>(false);
const isPointerEventsSupported: boolean = 'onpointerdown' in document.body;
const sidebarLeftWidth = ref<number>(0);
const sidebarRightWidth = ref<number>(0);
const footerHeight = ref<number>(0);
const showDock = ref<boolean>(true);

const historyNotificationElement = ref<Element>();
const historyNotificationActionTrigger = ref<'do' | 'undo' | 'redo'>('do');
const isShowHistoryNotification = ref<boolean>(false);
const isHistoryNotificationCompleted = ref<boolean>(false);
const isHighlightHistoryNotification = ref<boolean>(false);
const currentHistoryStepActionDescription = ref<string>('');

let footerHeightCalculateTimeoutHandle: number | undefined = undefined;

const { cursor, viewWidth, viewHeight } = toRefs(canvasStore.state);

const activeToolbar = computed<string | null>(() => {
    return editorStore.state.activeToolbar;
});
const activeToolbarPosition = computed<string>(() => {
    return editorStore.state.activeToolbarPosition;
});
const dockPosition = computed<string>(() => {
    return preferencesStore.state.dockPosition;
});
const isActiveToolbarExclusive = computed<boolean>(() => {
    return editorStore.state.isActiveToolbarExclusive;
});
const isCanvasInteractable = computed<boolean>(() => {
    return editorStore.state.activePopoverIds.length === 0;
});
const menuBarPosition = computed<string>(() => {
    return preferencesStore.state.menuBarPosition;
});
const hasVisibleMobileFullscreenFloatingDock = computed<boolean>(() => {
    return !!editorStore.state.floatingDockRects.find((rect) => rect.visible && rect.mobileFullscreen);
});

let resizeDebounceHandle: number | undefined = undefined;
watch([viewWidth, viewHeight, menuBarPosition, activeToolbar], () => {
    clearTimeout(resizeDebounceHandle);
    resizeDebounceHandle = window.setTimeout(async () => {
        if (viewWidth.value > 0) {
            showDock.value = viewWidth.value / (window.devicePixelRatio || 1) > preferencesStore.state.dockHideBreakpoint;
            await nextTick();
            calculateDndArea();
            onResizeLayout();
        }
    }, 400);
});

watch(() => [footerToolbarComponent.value, footerElement.value], () => {
    calculateFooterHeight();
}, { immediate: true })

onMounted(async () => {
    if (editorStore.state.activeToolGroupRestore) {
        editorStore.dispatch('setActiveTool', {
            group: editorStore.state.activeToolGroupRestore,
            tool: editorStore.state.activeToolRestore,
        });
    }

    showDock.value = viewWidth.value / (window.devicePixelRatio || 1) > preferencesStore.state.dockHideBreakpoint;

    appEmitter.on('app.canvas.calculateDndArea', calculateDndArea);
    appEmitter.on('editor.history.startBlocking', showHistoryNotification);
    appEmitter.on('editor.history.step', stepHistoryNotification);
    appEmitter.on('editor.history.stopBlocking', hideHistoryNotification);
    window.addEventListener('touchmove', onTouchMoveWindow);
    window.addEventListener('touchend', onTouchEndWindow);
    window.addEventListener('touchcancel', onTouchCancelWindow);
    window.addEventListener('pointercancel', onPointerCancelWindow);
    window.addEventListener('pointerup', onPointerUpWindow);
    window.addEventListener('pointermove', onPointerMoveWindow);
    document.addEventListener('visibilitychange', onVisibilityChange);

    nextTick(() => {
        calculateDndArea();
        onResizeLayout();
    });

    emit('dnd-ready', { mainElement: mainElement.value });
    appEmitter.emit('app.canvas.resetTransform');

    if (window.Capacitor?.isNativePlatform()) {
        const { Stylus } = await import('@opengraphica/capacitor-stylus');
        Stylus.addListener('buttonDown', onStylusButtonDown);
        Stylus.addListener('buttonUp', onStylusButtonUp);
    }
});

onUnmounted( async () => {
    appEmitter.off('app.canvas.calculateDndArea', calculateDndArea);
    appEmitter.off('editor.history.startBlocking', showHistoryNotification);
    appEmitter.off('editor.history.step', stepHistoryNotification);
    appEmitter.off('editor.history.stopBlocking', hideHistoryNotification);
    window.removeEventListener('touchmove', onTouchMoveWindow);
    window.removeEventListener('touchend', onTouchEndWindow);
    window.removeEventListener('touchcancel', onTouchCancelWindow);
    window.removeEventListener('pointercancel', onPointerCancelWindow);
    window.removeEventListener('pointerup', onPointerUpWindow);
    window.removeEventListener('pointermove', onPointerMoveWindow);
    document.removeEventListener('visibilitychange', onVisibilityChange);

    if (window.Capacitor?.isNativePlatform()) {
        const { Stylus } = await import('@opengraphica/capacitor-stylus');
        Stylus.removeAllListeners();
    }
});

function calculateDndArea() {
    if (rootElement?.value && dndContainerElement.value && mainElement.value) {
        const rootElementRect = rootElement.value.getBoundingClientRect();
        const dndContainerRect = dndContainerElement.value.getBoundingClientRect();
        const mainRect = mainElement.value.getBoundingClientRect();
        const devicePixelRatio = window.devicePixelRatio || 1;
        const dndTop = mainRect.top - dndContainerRect.top;
        canvasStore.set('dndAreaOffsetLeft', (dndContainerRect.left - rootElementRect.left) * devicePixelRatio);
        canvasStore.set('dndAreaOffsetTop', (dndContainerRect.top - rootElementRect.top) * devicePixelRatio);
        canvasStore.set('dndAreaLeft', (mainRect.left - dndContainerRect.left) * devicePixelRatio);
        canvasStore.set('dndAreaTop', dndTop * devicePixelRatio);
        canvasStore.set('dndAreaWidth', mainRect.width * devicePixelRatio);
        if (footerToolbarComponent.value?.$el) {
            const toolbarRect = footerToolbarComponent.value.$el.getBoundingClientRect();
            mainRect.height -= toolbarRect.height + 16; // (toolbarRect.top - canvasStore.state.viewportCanvasOffsetTop) - top - 8;
        }
        canvasStore.set('dndAreaHeight', mainRect.height * devicePixelRatio);
    }
}

function onTouchStartMain(e: TouchEvent) {
    e.preventDefault();
    if (e.target == mainElement.value) {
        const activeElement: any = document.activeElement;
        if (activeElement && activeElement?.blur && isInput(activeElement)) {
            activeElement?.blur();
        }
        if (isCanvasInteractable.value === true) {
            for (const event of translateTouchEventToPointerEvents('pointerdown', e)) {
                editorStore.get('toolCanvasController').onPointerDown(event);
            }
        }
    }
    (document.body as any).focus();
    return false;
};
function onTouchMoveWindow(e: TouchEvent) {
    if (isCanvasInteractable.value === true) {
        for (const event of translateTouchEventToPointerEvents('pointermove', e)) {
            editorStore.get('toolCanvasController').onPointerMove(event);
        }
    }
}
function onTouchCancelWindow(e: TouchEvent) {
    if (isCanvasInteractable.value === true) {
        for (const event of translateTouchEventToPointerEvents('pointerup', e)) {
            editorStore.get('toolCanvasController').onPointerCancel(event);
        }
    }
}
function onTouchEndWindow(e: TouchEvent) {
    if (isCanvasInteractable.value === true) {
        for (const event of translateTouchEventToPointerEvents('pointerup', e)) {
            editorStore.get('toolCanvasController').onPointerUp(event);
        }
    }
}

function onStylusButtonDown(e: StylusPointerEvent) {
    if (isCanvasInteractable.value === true) {
        editorStore.get('toolCanvasController').onStylusButtonDown(e);
    }
}
function onStylusButtonUp(e: StylusPointerEvent) {
    if (isCanvasInteractable.value === true) {
        editorStore.get('toolCanvasController').onStylusButtonUp(e);
    }
}

function onPointerDownMain(e: PointerEvent) {
    if (e.pointerType !== 'touch') {
        if (isCanvasInteractable.value === true) {
            editorStore.get('toolCanvasController').onPointerDown(e);
        }
        (document.body as any).focus();
        return false;
    }
};
function onPointerMoveWindow(e: PointerEvent) {
    if (e.pointerType !== 'touch') {
        if (isCanvasInteractable.value === true) {
            editorStore.get('toolCanvasController').onPointerMove(e);
        }
    }
};
function onPointerCancelWindow(e: PointerEvent) {
    if (e.pointerType !== 'touch') {
        if (isCanvasInteractable.value === true) {
            editorStore.get('toolCanvasController').onPointerCancel(e);
        }
    }
}
function onPointerUpWindow(e: PointerEvent) {
    if (e.pointerType !== 'touch') {
        if (isCanvasInteractable.value === true) {
            editorStore.get('toolCanvasController').onPointerUp(e);
        }
    }
};
function onWheelMain(e: WheelEvent) {
    if (isCanvasInteractable.value === true) {
        editorStore.get('toolCanvasController').onWheel(e);
    }
};

function onVisibilityChange() {
    editorStore.get('toolCanvasController').onVisibilityChange();
}

function onResizeLayout() {
    sidebarLeftWidth.value = sidebarLeftElement.value?.clientWidth || 0;
    sidebarRightWidth.value = sidebarRightElement.value?.clientWidth || 0;
    calculateFooterHeight();
    emit('resize', { sidebarLeftWidth: sidebarLeftWidth.value, sidebarRightWidth: sidebarRightWidth.value });
}

function calculateFooterHeight () {
    if (dndContainerElement.value && footerToolbarComponent.value?.$el) {
        const dndContainerRect = dndContainerElement.value.getBoundingClientRect();
        const toolbarRect = footerToolbarComponent.value.$el.getBoundingClientRect();
        footerHeight.value = dndContainerRect.y + dndContainerRect.height - toolbarRect.y;

        if (toolbarRect.height === 0) {
            clearTimeout(footerHeightCalculateTimeoutHandle);
            footerHeightCalculateTimeoutHandle = setTimeout(calculateFooterHeight, 50);
        } else {
            calculateDndArea();
        }
        return;
    }

    let totalFooterHeight = 0;

    if (footerToolbarComponent?.value?.$el) {
        const toolbarRect = footerToolbarComponent.value.$el.getBoundingClientRect();
        totalFooterHeight += toolbarRect.height;
    }
    if (footerElement.value) {
        const footerRect = footerElement.value.getBoundingClientRect();
        totalFooterHeight += footerRect.height;
    }
    footerHeight.value = totalFooterHeight;
}

function showHistoryNotification(event?: AppEmitterEvents['editor.history.startBlocking']) {
    calculateFooterHeight();
    historyNotificationActionTrigger.value = event?.trigger ?? 'do';
    currentHistoryStepActionDescription.value = event?.actions[0].description ?? 'pleaseWait';
    isShowHistoryNotification.value = true;
    isHighlightHistoryNotification.value = false;
    isHistoryNotificationCompleted.value = false;
}

function stepHistoryNotification(event?: AppEmitterEvents['editor.history.step']) {
    currentHistoryStepActionDescription.value = event?.action.description ?? 'action.pleaseWait';
}

function hideHistoryNotification() {
    isHistoryNotificationCompleted.value = true;
}

async function onClickHistoryNotificationOverlay(event: MouseEvent) {
    if (historyNotificationElement.value?.contains(event?.target as Node)) return;
    isHighlightHistoryNotification.value = false;
    await nextTick();
    setTimeout(() => {
        isHighlightHistoryNotification.value = true;
    }, 50);
}

function onAnimationEndHistoryNotificationOverlay() {
    if (isHistoryNotificationCompleted.value === true) {
        isShowHistoryNotification.value = false;
    }
}
</script>
