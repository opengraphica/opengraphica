import { ref } from 'vue';
import packageJson from '../../package.json';

import { checkWebUpdates } from '@/check-updates';

import { PerformantStore } from './performant-store';

import BaseCanvasController from '@/tools/controllers/base';
import BaseCanvasMovementController from '@/tools/controllers/base-movement';
import toolGroupsConfig from '@/config/tool-groups.json';

import appEmitter from '@/lib/emitter';
import { camelCaseToKebabCase } from '@/lib/string';
import { loadStylesheet } from '@/lib/stylesheet';

import canvasStore from './canvas';
import workingFileStore from './working-file';

import type { defineComponent, defineAsyncComponent } from 'vue';
import type {
    CanvasFilter,
    LiveUpdateBuildInfo, MenuBarToolGroupButton, ClassType,
    ToolGroupDefinition, WorkingFileLayer, WorkingFileAnyLayer,
    WorkingFileGroupLayer, WorkingFileRasterSequenceLayer, ColorModel,
    VectorPathCommandMove, VectorPathCommandLine
} from '@/types';

interface EditorDeferredTask {
    name: string;
    priority?: 'clearQueue' | 'filter' | 'last';
    isCanceled?: boolean;
    handler: (bridge: { isCanceled: () => boolean; }) => void;
}

interface TutorialFlags {
    cloneBrushToolIntroduction?: boolean;
    deformBlurToolIntroduction?: boolean;
    deformSharpenToolIntroduction?: boolean;
    drawBrushToolIntroduction?: boolean;
    drawBucketFillToolIntroduction?: boolean;
    drawGradientToolIntroduction?: boolean;
    drawShapeToolIntroduction?: boolean;
    effectToolIntroduction?: boolean;
    eraseBucketFillToolIntroduction?: boolean;
    eraseToolIntroduction?: boolean;
    explainCanvasViewportControls?: boolean;
    freeTransformToolIntroduction?: boolean;
    selectionToolIntroduction?: boolean;
    zoomToolIntroduction?: boolean;
}

const toolGroups: { [key: string]: ToolGroupDefinition; } = toolGroupsConfig as never;

export interface FloatingDockRect {
    id: string;
    left: number;
    top: number;
    width: number;
    height: number;
    order: number;
    mobileFullscreen: boolean;
    visible: boolean;
}

export interface PluginFilterDefinition {
    name: string;
    group: string;
    getPreviewThumbnail: () => Promise<Blob>;
    previewThumbnail?: Blob;
    getSchemaClass: () => Promise<ClassType<CanvasFilter>>;
    schemaClass?: ClassType<CanvasFilter>;
    getFragmentShader: () => Promise<string>;
    fragmentShader?: string;
}

export interface PluginMenuBarToolGroup {
    definition: MenuBarToolGroupButton;
    placeAround?: {
        otherToolGroup: string;
        position: 'before' | 'after';
    };
}

export interface PluginModuleDefinition {
    name: string;
    group: string;
    getDialog: () => Promise<ReturnType<typeof defineComponent | typeof defineAsyncComponent>>;
    dialog?: ReturnType<typeof defineComponent | typeof defineAsyncComponent>;
}

export interface PluginSettingsDockMenuItemDefinition {
    tab: string;
    tabIcon?: string;
    item: {
        icon?: string;
        name: string;
    };
    action: {
        type: 'dock' | 'toolGroup' | 'tool' | 'runModule' | 'appEmit';
        target: string;
    };
    placeAround?: {
        otherItemName: string;
        position: 'before' | 'after';
    };
}

export interface PluginToolDefinition {
    name: string;
    group: string;
    getController: () => Promise<ClassType<BaseCanvasController>>;
    controller?: ClassType<BaseCanvasController>;
    getOverlay: () => Promise<ReturnType<typeof defineComponent | typeof defineAsyncComponent>>;
    overlay?: ReturnType<typeof defineComponent | typeof defineAsyncComponent>;
    getToolbar: () => Promise<ReturnType<typeof defineComponent | typeof defineAsyncComponent>>;
    toolbar?: ReturnType<typeof defineComponent | typeof defineAsyncComponent>;
}

interface EditorState {
    activeMenuDrawerComponentName: string | null;
    activePopoverIds: number[];
    activeTheme: { name: string; linkElement: HTMLLinkElement; } | null;
    activeTool: string | null;
    activeToolGroup: string | null;
    activeToolGroupPrevious: string | null;
    activeToolGroupRestore: string | null;
    activeToolPrevious: string | null;
    activeToolbar: string | null;
    activeToolbarPosition: 'top' | 'bottom';
    activeToolOverlays: string[];
    activeToolRestore: string | null;
    appRootElement: HTMLDivElement | null;
    availableLiveUpdateBuild: LiveUpdateBuildInfo | null;
    bundleVersion: string;
    clipboardBufferImageHash: string | null;
    clipboardBufferLayers: WorkingFileAnyLayer<ColorModel>[];
    clipboardBufferSelectionMask: HTMLImageElement | null;
    clipboardBufferSelectionMaskCanvasOffset: DOMPoint;
    clipboardBufferSelectionPaths: Array<Array<VectorPathCommandMove | VectorPathCommandLine>> | null;
    clipboardBufferUpdateTimestamp: number;
    hasClipboardUpdateSupport: boolean;
    floatingDocksContainer: HTMLElement | null;
    floatingDockRects: FloatingDockRect[];
    fullyRevealCanvas: boolean;
    isActiveToolbarExclusive: boolean;
    isOnline: boolean;
    isPenUser: boolean;
    isTaskRunning: boolean;
    isToolHidingDialogs: boolean;
    isTouchUser: boolean;
    isUsingAutoGeneratedFile: boolean;
    lastActiveThemeName: string | null;
    loadingThemeName: string | null;
    pluginFilters: PluginFilterDefinition[];
    pluginImportMap: Record<string, string>;
    pluginMenuBarToolGroups: PluginMenuBarToolGroup[];
    pluginModules: PluginModuleDefinition[];
    pluginSettingsDockMenuItems: PluginSettingsDockMenuItemDefinition[];
    pluginTools: PluginToolDefinition[];
    showBackupRestore: boolean;
    tasks: EditorDeferredTask[];
    themes: {
        [themeName: string]: string;
    };
    timelineCursor: number; // Milliseconds
    timelineEnd: number; // Milliseconds
    timelinePlayStartTime: number; // Milliseconds
    timelineStart: number; // Milliseconds
    toolCanvasController: BaseCanvasController;
    toolGroupLastActivatedTool: {
        [toolGroup: string]: string;
    };
    tutorialFlags: TutorialFlags;
    waiting: boolean;
}

interface EditorDispatch {
    addTutorialFlag: keyof EditorState['tutorialFlags'];
    removeActiveTheme: undefined;
    scheduleTask: EditorDeferredTask;
    setActiveTheme: string;
    setActiveTool: {
        tool?: string | null;
        group: string;
    };
    setThemes: {
        [themeName: string]: string;
    };
    setTimelineCursor: number;
}

interface EditorStore {
    dispatch: EditorDispatch;
    state: EditorState;
}

let currentTaskRunId: number = 0;

const store = new PerformantStore<EditorStore>({
    name: 'editorStore',
    state: {
        activeMenuDrawerComponentName: null,
        activePopoverIds: [],
        activeTheme: null,
        activeTool: null,
        activeToolGroup: null,
        activeToolGroupPrevious: null,
        activeToolGroupRestore: null,
        activeToolPrevious: null,
        activeToolbar: null,
        activeToolbarPosition: 'top',
        activeToolOverlays: [],
        activeToolRestore: null,
        appRootElement: null,
        availableLiveUpdateBuild: null,
        bundleVersion: packageJson.version,
        clipboardBufferImageHash: null,
        clipboardBufferLayers: [],
        clipboardBufferSelectionMask: null,
        clipboardBufferSelectionMaskCanvasOffset: new DOMPoint,
        clipboardBufferSelectionPaths: null,
        clipboardBufferUpdateTimestamp: 0,
        hasClipboardUpdateSupport: false,
        floatingDocksContainer: null,
        floatingDockRects: [],
        fullyRevealCanvas: false,
        isActiveToolbarExclusive: false,
        isOnline: window.navigator.onLine ?? true,
        isPenUser: false,
        isTaskRunning: false,
        isToolHidingDialogs: false,
        isTouchUser: true,
        isUsingAutoGeneratedFile: true,
        lastActiveThemeName: null,
        loadingThemeName: null,
        pluginFilters: [],
        pluginImportMap: {},
        pluginMenuBarToolGroups: [],
        pluginModules: [],
        pluginSettingsDockMenuItems: [],
        pluginTools: [],
        showBackupRestore: true,
        tasks: [],
        themes: {},
        timelineCursor: 0,
        timelineEnd: 0,
        timelinePlayStartTime: 0,
        timelineStart: 0,
        toolCanvasController: new BaseCanvasMovementController(),
        toolGroupLastActivatedTool: {},
        tutorialFlags: {},
        waiting: false,
    },
    nonReactive: ['appRootElement', 'pluginFilters', 'pluginModules', 'pluginTools'],
    readOnly: ['activeTheme', 'activeTool', 'activeToolGroup', 'themes', 'timelineCursor'],
    restore: ['activeToolGroupRestore', 'activeToolRestore', 'isTouchUser', 'lastActiveThemeName', 'toolGroupLastActivatedTool', 'tutorialFlags'],
    onSet(key, value, set) {
        if (key === 'pluginFilters') {
            appEmitter.emit('editor.plugin.addFilter');
        }
    },
    async onDispatch(actionName: string, value: any, set) {
        switch (actionName) {
            case 'addTutorialFlag':
                const tutorialFlags = store.state.tutorialFlags;
                if (!(tutorialFlags as any)[value]) {
                    (tutorialFlags as any)[value] = true;
                    set('tutorialFlags', tutorialFlags);
                }
                break;

            case 'removeActiveTheme':
                let oldLinkElement;
                if (store.state.activeTheme) {
                    oldLinkElement = store.state.activeTheme.linkElement;
                }
                if (oldLinkElement && oldLinkElement.parentNode) {
                    oldLinkElement.parentNode.removeChild(oldLinkElement);
                }
                set('activeTheme', null);
                set('loadingThemeName', null);
                set('lastActiveThemeName', null);

            case 'scheduleTask':
                const newTask: EditorDeferredTask = value;
                if (newTask) {
                    let tasks = store.get('tasks');
                    if (newTask.priority === 'clearQueue') {
                        for (const task of tasks) {
                            task.isCanceled = true;
                        }
                        set('isTaskRunning', false);
                        tasks = [];
                    }
                    tasks.push(newTask);
                    if (tasks[0] === newTask) {
                        runTasks(++currentTaskRunId, set);
                    }
                    set('tasks', tasks);
                }
                break;

            case 'setActiveTheme':
                const activeThemeName: string = value;
                const themes = store.state.themes;
                if (themes[activeThemeName]) {
                    let oldLinkElement;
                    if (store.state.activeTheme) {
                        oldLinkElement = store.state.activeTheme.linkElement;
                    }
                    set('loadingThemeName', activeThemeName);
                    const linkElement = await loadStylesheet(themes[activeThemeName]);
                    await set('activeTheme', { name: activeThemeName, linkElement });
                    set('loadingThemeName', null);
                    if (oldLinkElement && oldLinkElement.parentNode) {
                        oldLinkElement.parentNode.removeChild(oldLinkElement);
                    }
                    set('lastActiveThemeName', activeThemeName);
                }
                break;

            case 'setActiveTool':
                const { tool, group } = value as EditorDispatch['setActiveTool'];
                let activeTool = tool || null;
                const activeGroup = store.get('activeToolGroup');
                const toolGroupLastActivatedTool = store.get('toolGroupLastActivatedTool');
                if (!tool) {
                    let firstToolInGroup = Object.keys(toolGroups[group]?.tools || [])[0];
                    if (firstToolInGroup == null) {
                        const pluginToolDefinition = store.get('pluginTools').find(
                            (pluginTool) => pluginTool.group === group,
                        ) as PluginToolDefinition ?? null;
                        if (pluginToolDefinition) {
                            firstToolInGroup = pluginToolDefinition.name;
                        }
                    }
                    let lastActivatedTool: string | undefined = toolGroupLastActivatedTool[group];
                    if (lastActivatedTool == 'undefined') {
                        lastActivatedTool = undefined;
                    }
                    activeTool = lastActivatedTool ?? firstToolInGroup;
                    if (activeTool && toolGroups[`${group}`]?.tools[activeTool]?.toolbar?.exclusive) {
                        activeTool = firstToolInGroup;
                    }
                }
                if (group !== activeGroup || activeTool !== store.get('activeTool')) {
                    let toolDefinition = toolGroups[group]?.tools[activeTool ?? ''];
                    let pluginToolDefinition: PluginToolDefinition | null = null;
                    if (!toolDefinition && group && activeTool) {
                        pluginToolDefinition = store.get('pluginTools').find(
                            (pluginTool) => pluginTool.name === activeTool && pluginTool.group === group,
                        ) as PluginToolDefinition ?? null;
                        if (pluginToolDefinition != null) {
                            const toolAndGroupId = 'plugin-' + camelCaseToKebabCase(group) + '-' + camelCaseToKebabCase(activeTool);
                            toolDefinition = {
                                controller: toolAndGroupId,
                                toolbar: {
                                    exclusive: false,
                                    position: 'bottom',
                                    target: toolAndGroupId,
                                },
                                overlays: [
                                    toolAndGroupId,
                                ],
                            };
                        }
                    }

                    let isActiveToolbarExclusive = false;
                    let activeToolbar: string | null = null;
                    let activeToolbarPosition = 'top';
                    let activeToolOverlays: string[] = [];
                    let controller: BaseCanvasController | null;

                    if (pluginToolDefinition) {
                        if (!pluginToolDefinition.controller) {
                            pluginToolDefinition.controller = await pluginToolDefinition.getController();
                        }
                        controller = new pluginToolDefinition.controller();
                    } else {
                        let controllerName = 'base-movement';
                        if (toolDefinition?.controller) {
                            controllerName = toolDefinition.controller;
                        }
                        const CanvasControllerGenericClass: typeof BaseCanvasController = (
                            await import(/* webpackChunkName: 'tool-controller-[request]' */ `@/tools/controllers/${controllerName}.ts`)
                                .catch((error) => {
                                    checkWebUpdates();
                                    console.error(error);
                                })
                        ).default;
                        controller = new CanvasControllerGenericClass();
                    }

                    if (this.state.toolCanvasController) {
                        try {
                            this.state.toolCanvasController.onLeave();
                        } catch (error: any) {
                            console.error('[src/store/editor.ts] Error while leaving tool. ', error);
                        }
                    }
                    set('toolCanvasController', controller);
                    if (toolDefinition?.toolbar) {
                        isActiveToolbarExclusive = !!toolDefinition.toolbar.exclusive;
                        activeToolbarPosition = toolDefinition.toolbar.position || 'top';
                        activeToolbar = toolDefinition.toolbar.target;
                    }
                    if (toolDefinition?.overlays) {
                        activeToolOverlays = toolDefinition.overlays;
                    }
                    set('isToolHidingDialogs', !!toolDefinition?.hideDialogs);
                    set('activeToolGroupPrevious', store.get('activeToolGroup'));
                    set('activeToolGroup', group);
                    if (!pluginToolDefinition) {
                        set('activeToolGroupRestore', group);
                    }
                    set('activeToolbar', activeToolbar);
                    set('isActiveToolbarExclusive', isActiveToolbarExclusive);
                    set('activeToolbarPosition', activeToolbarPosition as any);
                    set('activeToolPrevious', store.get('activeTool'));
                    set('activeToolOverlays', activeToolOverlays);
                    set('activeTool', activeTool);
                    if (!pluginToolDefinition) {
                        set('activeToolRestore', activeTool);
                    }
                    if (activeTool) {
                        toolGroupLastActivatedTool[group] = activeTool;
                        set('toolGroupLastActivatedTool', toolGroupLastActivatedTool);
                    }
                    try {
                        store.get('toolCanvasController').onEnter();
                    } catch (error: unknown) {}
                }
                updateSystemBars();
                break;

            case 'setThemes':
                set('themes', value);
                const themeNames = Object.keys(value);
                if (themeNames.length > 0) {
                    let lastActiveThemeName = store.get('lastActiveThemeName');
                    if (!lastActiveThemeName) {
                        lastActiveThemeName = window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
                    }
                    if (!themeNames.includes(lastActiveThemeName ?? '')) lastActiveThemeName = null;
                    await store.dispatch('setActiveTheme', lastActiveThemeName ?? themeNames[0]);
                } else {
                    await store.dispatch('removeActiveTheme');
                }
                break;

            case 'setTimelineCursor':
                set('timelineCursor', value);
                updateLayersWithTimeline();
                canvasStore.set('dirty', true);
                break;
        }
    },
});

export const cssViewTransform = ref<string>('');

async function runTasks(runId: number, set: PerformantStore<EditorStore>['directSet']) {
    if (!store.get('isTaskRunning')) {
        set('isTaskRunning', true);
        let tasks = store.get('tasks');
        while (tasks.length > 0) {
            const runningTask = tasks[0];
            await runningTask.handler({
                isCanceled() {
                    return tasks[0].isCanceled || false;
                },
            });
            if (runId !== currentTaskRunId) {
                return;
            }
            tasks = store.get('tasks');
            if (runningTask === tasks[0]) {
                tasks.shift();
            }
            set('tasks', tasks);
        }
        set('isTaskRunning', false);
    }
}

function updateLayersWithTimeline(parentLayers?: WorkingFileLayer<ColorModel>[]) {
    parentLayers = parentLayers || workingFileStore.get('layers');
    for (const layer of parentLayers) {
        if (layer.type === 'rasterSequence') {
            updateRasterSequenceLayerWithTimeline(layer as WorkingFileRasterSequenceLayer<ColorModel>);
        } else if (layer.type === 'group') {
            updateLayersWithTimeline((layer as WorkingFileGroupLayer<ColorModel>).layers);
        }
    }
}

function updateRasterSequenceLayerWithTimeline(layer: WorkingFileRasterSequenceLayer<ColorModel>) {
    const timelineCursor = store.get('timelineCursor');
    for (const frame of layer.data.sequence) {
        if (frame.start <= timelineCursor && frame.end > timelineCursor) {
            layer.data.currentFrame = frame.image;
            break;
        }
    }
}

async function updateSystemBars() {
    if (window.Capacitor?.isNativePlatform()) {
        const { SystemBars, SystemBarsStyle } = await import('@capacitor/core');
        if (store.get('isActiveToolbarExclusive')) {
            if (store.get('activeTheme')?.name === 'dark') {
                SystemBars.setStyle({ style: SystemBarsStyle.Dark });
            } else {
                SystemBars.setStyle({ style: SystemBarsStyle.Light });
            }
        } else {
            SystemBars.setStyle({ style: SystemBarsStyle.Light });
        }
    }
}

window.addEventListener('online', () => store.set('isOnline', true));
window.addEventListener('offline', () => store.set('isOnline', false));

export default store;

export { EditorStore, EditorState, TutorialFlags, updateRasterSequenceLayerWithTimeline };
