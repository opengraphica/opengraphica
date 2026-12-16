import {
    LinearFilter, SRGBColorSpace, RGBAFormat,
    HalfFloatType, UnsignedByteType, NoColorSpace
} from 'three/src/constants';
import { OrthographicCamera } from 'three/src/cameras/OrthographicCamera';
import { Object3D } from 'three/src/core/Object3D';
import { Matrix4 } from 'three/src/math/Matrix4';
import { Scene } from 'three/src/scenes/Scene';
import { Vector2 } from 'three/src/math/Vector2';
import { Vector3 } from 'three/src/math/Vector3';
import { Vector4 } from 'three/src/math/Vector4';
import { WebGLRenderer } from 'three/src/renderers/WebGLRenderer';
import { WebGLRenderTarget } from 'three/src/renderers/WebGLRenderTarget';

import { EffectComposer } from './postprocessing/effect-composer';
import { RenderPass } from './postprocessing/render-pass';
import { OutputPass } from './postprocessing/output-pass';

import { Compositor } from './compositor';
import { ImageBackground } from './image-background';
import { ImageBoundaryMask } from './image-boundary-mask';
import { requestFrontendTexture } from './image-transfer';
import { SelectionMask } from './selection-mask';
import { messageBus } from './message-bus';
import { createCanvasFiltersFromLayerConfig } from '@/renderers/webgl2/layers/base/material';

import { srgbChannelToLinearSrgbChannel, linearSrgbChannelToSrgbChannel } from '@/lib/color';
import { setFontFetchDefinitions as setTextRendererFontFetchDefinitions } from '@/lib/text-render';

import { WorkingFileLayerLockType } from '@/types/working-file';
import type { Camera, Texture } from 'three';
import type {
    FontFamilyFetchDefinition,
    RendererBrushStrokeSettings, RendererBrushStrokePreviewSettings, RendererTextureTile,
    Webgl2RendererCanvasFilter, Webgl2RendererMeshController, WorkingFileLayer,
    WorkingFileGroupLayer, WorkingFileLayerFilter, WorkingFileLayerMask,
    RendererFrontendTakeSnapshotCropOptions, ClassType, RendererPrepareBrushStrokeSettings,
    RendererBucketFillSettings, RendererPickedVectorLayerElement
} from '@/types';

const MAX_CPU_PIXEL_FIX_SIZE = 4096;

const noRenderPassModes = new Set(['normal']);

export interface Webgl2RendererBackendTakeSnapshotOptions {
    cameraTransform?: Float64Array;
    layerIds?: Uint32Array;
    filters?: WorkingFileLayerFilter[];
    applySelectionMask?: boolean;
    disableScaleToSize?: boolean;
    disableBackground?: boolean;
}

export interface Webgl2RendererApplySelectionMaskToAlphaChannelOptions {
    invert?: boolean;
}

export type MeshControllerInterface = any & { dispose: () => void; };

interface PassStackInfo {
    writeToGroupMeshController?: MeshControllerInterface;
    readFromGroupMeshController?: MeshControllerInterface;
}

export interface Webgl2RendererBackendPublic {
    isOffscreen: boolean;
    onRequestFrontendSvg?: (request: { sourceUuid: string; requestId: number; width: number; height: number; }) => void;
    onRequestFrontendTexture?: (request: { sourceUuid: string; requestId: number; }) => void;
    initialize(canvas: HTMLCanvasElement | OffscreenCanvas, imageWidth: number, imageHeight: number, viewWidth: number, viewHeight: number): Promise<void>;
    resize(imageWidth: number, imageHeight: number, viewWidth: number, viewHeight: number): Promise<void>;
    getMaxTextureSize(): Promise<number>;
    registerPluginFilter(filter: Webgl2RendererCanvasFilter): Promise<void>;
    setFontFetchDefinitions(definitions: Record<string, FontFamilyFetchDefinition>): Promise<void>;
    enableImageBoundaryMask(enabled: boolean): Promise<void>;
    setBackgroundColor(r: number, g: number, b: number, alpha: number): Promise<void>;
    setMasks(masks: Record<number, WorkingFileLayerMask>): Promise<void>;
    setSelectionMask(image?: ImageBitmap, offset?: { x: number; y: number; }): Promise<void>;
    setViewTransform(transform: Float64Array): Promise<void>;
    setLayerOrder(layerOrder: WorkingFileLayer[]): Promise<void>;
    overrideLayerFilterParams(layerId: number, filterIndex: number, params?: Record<string, any> | null): Promise<void>;
    queueCreateLayerPasses(): Promise<void>;
    applySelectionMaskToAlphaChannel(layerId: number, options?: Webgl2RendererApplySelectionMaskToAlphaChannelOptions): Promise<RendererTextureTile[]>;
    takeSnapshot(imageWidth: number, imageHeight: number, options?: Webgl2RendererBackendTakeSnapshotOptions): Promise<ImageBitmap>;
    prepareForBrushStroke(settings: RendererPrepareBrushStrokeSettings): Promise<void>;
    disposeCachedResources(): Promise<void>;
    startBrushStroke(settings: RendererBrushStrokeSettings): Promise<void>;
    moveBrushStroke(layerId: number, x: number, y: number, size: number, angle: number, density: number, colorBlendingStrength: number, concentration: number): Promise<void>;
    stopBrushStroke(layerId: number): Promise<RendererTextureTile[]>;
    createBrushPreview(settings: RendererBrushStrokePreviewSettings): Promise<ImageBitmap>;
    createBucketFill(settings: RendererBucketFillSettings): Promise<void>;
    previewBucketFill(strength: number): Promise<void>;
    applyBucketFill(strength: number): Promise<RendererTextureTile[]>;
    addVectorLayerElement(layerId: number, tagName: string, attributes: Record<string, string>): Promise<void>;
    updateVectorLayerAttributes(layerId: number, nodeId: string, attributes: Record<string, string | null>): Promise<void>;
    pickVectorLayerElement(layerId: number, x: number, y: number): Promise<RendererPickedVectorLayerElement[]>;
    waitForRasterReadiness(layerId: number): Promise<void>;
    createMeshController(type: string): Promise<MeshControllerInterface>;
    setDirty(): Promise<void>;
    dispose(): Promise<void>;
}

export class Webgl2RendererBackend implements Webgl2RendererBackendPublic {
    isOffscreen: boolean = typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope;
    dirty: boolean = false;
    rendererBusy: boolean = false; // Renderer is being used for other operations and shouldn't be used to draw right now

    camera!: OrthographicCamera;
    composer!: EffectComposer;
    compositor!: Compositor;
    imageBackground!: ImageBackground;
    imageBoundaryMask!: ImageBoundaryMask;
    renderer!: WebGLRenderer;
    scene!: Scene;
    selectionMask!: SelectionMask;
    viewport!: Vector4;

    snapshotCanvas?: HTMLCanvasElement | OffscreenCanvas;
    snapshotComposer?: EffectComposer;
    snapshotRenderer?: WebGLRenderer;

    msaaSamples: number = 0;
    maxMsaaSamples: number = 0;
    maxTextureSize: number = 2048;
    viewTransform: Matrix4 = new Matrix4();
    imageWidth: number = 1;
    imageHeight: number = 1;

    layerOrder: WorkingFileLayer[] = [];
    masks: Record<number, WorkingFileLayerMask> = {};
    maskTextures: Record<number, Texture> = {};
    maskTextureRequests: Record<number, Promise<Texture | undefined> | undefined> = {};
    meshControllersById: Map<number, Webgl2RendererMeshController> = new Map();

    queueCreateLayerPassesTimeoutHandle: number | undefined;
    beforeRenderCallbacks: Array<(timelineCursor: number) => void> = [];

    compositorBrushStrokes = new Map<number, number>();

    meshControllersByType: Record<string, ClassType<Webgl2RendererMeshController>> = {};
    fontFetchDefinitions: Record<string, FontFamilyFetchDefinition> = {};

    async createMeshController(type: string) {
        return new this.meshControllersByType[type]();
    }

    async initialize(canvas: HTMLCanvasElement | OffscreenCanvas, imageWidth: number, imageHeight: number, viewWidth: number, viewHeight: number) {
        this.imageWidth = imageWidth;
        this.imageHeight = imageHeight;

        if (!this.isOffscreen) {
            this.meshControllersByType = {
                gradient: (await import('@/renderers/webgl2/layers/gradient/mesh-controller')).GradientLayerMeshController,
                group: (await import('@/renderers/webgl2/layers/group/mesh-controller')).GroupLayerMeshController,
                raster: (await import('@/renderers/webgl2/layers/raster/mesh-controller')).RasterLayerMeshController,
                rasterSequence: (await import('@/renderers/webgl2/layers/raster-sequence/mesh-controller')).RasterSequenceLayerMeshController,
                text: (await import('@/renderers/webgl2/layers/text/mesh-controller')).TextLayerMeshController,
                vector: (await import('@/renderers/webgl2/layers/vector/mesh-controller')).VectorLayerMeshController,
                video: (await import('@/renderers/webgl2/layers/video/mesh-controller')).VideoLayerMeshController,
            };
        }

        this.renderer = new WebGLRenderer({
            alpha: true,
            canvas,
            premultipliedAlpha: false, // KEEP THIS FALSE - It gives the most flexibility for renderer reuse.
            preserveDrawingBuffer: false,
            powerPreference: 'high-performance',
            antialias: false,
        });
        const gl = this.renderer.getContext();
        this.renderer.extensions.get('EXT_float_blend');
        this.renderer.outputColorSpace = SRGBColorSpace;
        this.renderer.sortObjects = true;
        this.renderer.setSize(1, 1, false);
        this.renderer.setTransparentSort((a, b) => {
            if (a.renderOrder !== b.renderOrder) {
                return a.renderOrder - b.renderOrder;
            } else if (a.z !== b.z) {
                return b.z - a.z;
            } else {
                return a.id - b.id;
            }
        });
        this.viewport = new Vector4();
        this.maxTextureSize = this.renderer?.capabilities?.maxTextureSize ?? 2048;
        this.msaaSamples = this.getRecommendedMsaa(gl);
        this.maxMsaaSamples = gl instanceof WebGL2RenderingContext ? gl.getParameter(gl.MAX_SAMPLES) : 0;
        this.scene = new Scene();
        this.scene.background = null;

        this.camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 10000);
        this.camera.matrixAutoUpdate = false;
        // Override the changes made in r183
        this.camera.updateMatrixWorld = function(force) {
            Object3D.prototype.updateMatrixWorld.call(this, force);
            this.matrixWorldInverse.copy(this.matrixWorld).invert();
        };
        // Override the changes made in r183
        this.camera.updateWorldMatrix = function(updateParents, updateChildren, force = false) {
            Object3D.prototype.updateWorldMatrix.call(this, updateParents, updateChildren, force);
            this.matrixWorldInverse.copy(this.matrixWorld).invert();
        };

        this.selectionMask = new SelectionMask();

        this.compositor = new Compositor(this.renderer, this.selectionMask);
        this.compositor.setOriginalViewport(this.viewport);

        this.imageBackground = new ImageBackground();
        this.imageBoundaryMask = new ImageBoundaryMask();

        await Promise.all([
            this.imageBackground.initialize(this.scene, imageWidth, imageHeight),
            this.imageBoundaryMask.initialize(this.scene, viewWidth, viewHeight),
            this.selectionMask.initialize(this.camera, this.scene, viewWidth, viewHeight),
        ]);

        this.composer = new EffectComposer(this.renderer);
        this.createLayerPasses();

        await this.resize(imageWidth, imageHeight, viewWidth, viewHeight);

        this.render(0);
    }

    async resize(imageWidth: number, imageHeight: number, viewWidth: number, viewHeight: number) {
        this.imageWidth = imageWidth;
        this.imageHeight = imageHeight;
        const viewWidthInteger = Math.round(viewWidth);
        const viewHeightInteger = Math.round(viewHeight);
        if (this.renderer) {
            this.renderer.setSize(viewWidthInteger, viewHeightInteger, false);
            this.renderer.getViewport(this.viewport);
        }
        if (this.composer) {
            this.composer.setSize(viewWidthInteger, viewHeightInteger);
        }
        if (this.camera) {
            this.camera.left = 0;
            this.camera.right = viewWidthInteger;
            this.camera.top = 0;
            this.camera.bottom = viewHeightInteger;
            this.camera.updateProjectionMatrix();
        }
        if (this.compositor) {
            this.compositor.setOriginalViewport(this.viewport);
        }
        if (this.imageBackground) {
            this.imageBackground.resize(imageWidth, imageHeight);
        }
        if (this.imageBoundaryMask) {
            this.imageBoundaryMask.resize(imageWidth, imageHeight);
        }
        this.dirty = true;
    }

    async getMaxTextureSize(): Promise<number> {
        return this.renderer?.capabilities?.maxTextureSize ?? Infinity;
    }

    async registerPluginFilter(filter: Webgl2RendererCanvasFilter): Promise<void> {
        const { registerPluginFilter } = await import('@/renderers/webgl2/layers/base/material');
        registerPluginFilter(filter);
    }

    async setFontFetchDefinitions(definitions: Record<string, FontFamilyFetchDefinition>): Promise<void> {
        this.fontFetchDefinitions = definitions;
        setTextRendererFontFetchDefinitions(definitions);
        messageBus.emit('backend.setFontFetchDefinitions', definitions);
    }

    async enableImageBoundaryMask(enabled: boolean) {
        if (!this.imageBoundaryMask) return;
        this.imageBoundaryMask.visible = enabled;
        this.dirty = true;
    }

    async setBackgroundColor(r: number, g: number, b: number, alpha: number) {
        if (!this.imageBackground) return;
        this.imageBackground.setColor(r, g, b, alpha);
        this.dirty = true;
    }

    async setMasks(masks: Record<number, WorkingFileLayerMask>) {
        const maskIds = new Set(Object.keys(masks));
        const maskTextureIds = new Set(Object.keys(this.maskTextures));

        const addedOrChanged = [...maskIds].filter((id) => {
            const idNumber = parseInt(id);
            return !maskTextureIds.has(id) || this.masks[idNumber].hash !== masks[idNumber].hash;
        });
        const removed = [...maskTextureIds].filter((id) => !maskIds.has(id));

        for (const key of addedOrChanged) {
            const id = parseInt(key);
            this.maskTextures[id]?.dispose();
            this.maskTextureRequests[id] = requestFrontendTexture(masks[id].sourceUuid);
            this.maskTextureRequests[id]!.then((texture) => {
                if (texture) {
                    this.maskTextures[id] = texture;
                }
                delete this.maskTextureRequests[id];
                return texture;
            });
        }
        for (const key of removed) {
            const id = parseInt(key);
            this.maskTextures[id]?.dispose();
            delete this.maskTextures[id];
        }
        this.masks = JSON.parse(JSON.stringify(masks));
    }

    async getMaskTexture(maskId: number): Promise<Texture | undefined> {
        if (this.maskTextureRequests[maskId]) {
            return await this.maskTextureRequests[maskId];
        }
        return this.maskTextures[maskId];
    }

    async setSelectionMask(image?: ImageBitmap, offset?: { x: number; y: number; }) {
        this.selectionMask.setImage(image, offset);
        this.dirty = true;
    }

    async setViewTransform(transform: Float64Array) {
        this.viewTransform.set(
            transform[0], transform[1], transform[2], transform[3],
            transform[4], transform[5], transform[6], transform[7],
            transform[8], transform[9], transform[10], transform[11],
            transform[12], transform[13], transform[14], transform[15],
        );
        this.dirty = true;
    }

    addMeshController(id: number, controller: Webgl2RendererMeshController) {
        this.meshControllersById.set(id, controller);
        this.queueCreateLayerPasses();
    }

    removeMeshController(id: number) {
        this.meshControllersById.delete(id);
    }

    async setLayerOrder(layerOrder: WorkingFileLayer[]) {
        this.layerOrder = layerOrder;
        this.createLayerPasses();
    }

    async overrideLayerFilterParams(layerId: number, filterIndex: number, params?: Record<string, any> | null) {
        const meshController = this.meshControllersById.get(layerId);
        if (!meshController) return;
        meshController.overrideFilterParams(filterIndex, params);
    }

    async queueCreateLayerPasses() {
        clearTimeout(this.queueCreateLayerPassesTimeoutHandle);
        this.queueCreateLayerPassesTimeoutHandle = setTimeout(this.createLayerPasses.bind(this), 0);
    }

    createLayerPasses(composer?: EffectComposer, camera?: Camera, includeLayerIds?: Uint32Array, highQuality?: boolean) {
        clearTimeout(this.queueCreateLayerPassesTimeoutHandle);

        composer = composer ?? this.composer;
        camera = camera ?? this.camera;

        if (!composer) return;

        const includeLayerIdsSet = includeLayerIds ? new Set(includeLayerIds) : undefined;

        composer.disposeAllPasses();
        // Prevents bug where readTarget contains old texture (delete layers with merge blend mode).
        composer.clearRenderer();

        const passScenes: Array<Scene> = [];

        let currentScene = new Scene();
        currentScene.background = null;
        let currentSceneIsUsed = false;

        const stack: Array<[WorkingFileLayer, PassStackInfo?]> = [];
        for (const layer of this.layerOrder) {
            stack.unshift([layer, undefined]);
        }
        while (stack.length > 0) {
            const [layer, stackInfo] = stack.pop()!;

            if (layer.type === 'group') {
                const includesGroupLayerId = includeLayerIdsSet?.has(layer.id);
                const meshController = this.meshControllersById.get(layer.id);
                if (meshController?.visible) {
                    const childLayers = (layer as WorkingFileGroupLayer).layers;
                    const firstStackInfo: PassStackInfo = {};
                    const lastStackInfo: PassStackInfo = childLayers.length > 1 ? {} : firstStackInfo;
                    let needsRenderPass: boolean = meshController.opacity < 1 || (meshController.getFilterCount?.() ?? 0) > 0;
                    let firstStackIndex: number | null = null;
                    let lastStackIndex: number | null = null;
                    for (let childLayerIndex = childLayers.length - 1; childLayerIndex >= 0; childLayerIndex--) {
                        const childLayer = childLayers[childLayerIndex];
                        if (childLayer.type === 'empty') continue;
                        if (childLayer.blendingMode !== 'normal') {
                            needsRenderPass = true;
                        }
                        stack.push([childLayer, undefined]);
                        if (lastStackIndex == null) {
                            lastStackIndex = stack.length - 1;
                        }
                        firstStackIndex = stack.length - 1;
                        if (includesGroupLayerId) {
                            includeLayerIdsSet?.add(childLayer.id);
                        }
                    }
                    if (includeLayerIdsSet == null && needsRenderPass && firstStackIndex != null && lastStackIndex != null) {
                        firstStackInfo.writeToGroupMeshController = meshController;
                        lastStackInfo.readFromGroupMeshController = meshController;
                        stack[firstStackIndex][1] = firstStackInfo;
                        stack[lastStackIndex][1] = lastStackInfo;
                    }
                }
            } else {
                const meshController = includeLayerIdsSet == null || includeLayerIdsSet?.has(layer.id)
                    ? this.meshControllersById.get(layer.id)
                    : undefined;
                if (meshController) {
                    if (!noRenderPassModes.has(meshController.blendingMode) || stackInfo?.writeToGroupMeshController) {
                        if (currentSceneIsUsed) {
                            passScenes.push(currentScene);
                            currentScene = new Scene();
                            currentScene.userData.writeToGroupMeshController = stackInfo?.writeToGroupMeshController;
                            currentScene.background = null;
                            currentSceneIsUsed = false;
                        }
                    }
                    meshController.swapScene(currentScene);
                    currentSceneIsUsed = true;
                    if (stackInfo?.readFromGroupMeshController) {
                        passScenes.push(currentScene);
                        currentScene = new Scene();
                        currentScene.background = null;
                        currentScene.userData.readFromGroupMeshController = stackInfo.readFromGroupMeshController;
                        stackInfo.readFromGroupMeshController.swapScene(currentScene);
                    }
                }
            }
        }

        if (currentSceneIsUsed) {
            passScenes.push(currentScene);
        }

        if (this.selectionMask && passScenes.length > 0) {
            this.selectionMask.swapScene(passScenes[passScenes.length - 1]);
        }

        let isFirstPass = true;
        for (const scene of passScenes) {
            const renderPass = new RenderPass(scene, camera);
            renderPass.isFirstPass = isFirstPass;
            if (isFirstPass) isFirstPass = false;
            composer.addPass(renderPass);
        }

        const msaaSamples = highQuality ? Math.min(this.maxMsaaSamples, 4) : this.msaaSamples;

        if (composer.passes.length === 0) {
            const renderPass = new RenderPass(currentScene, camera);
            renderPass.isFirstPass = true;
            composer.addPass(renderPass);
        }
        composer.addPass(new OutputPass(this.imageBackground, this.imageBoundaryMask, camera));
        composer.renderTarget1.samples = msaaSamples;
        composer.renderTarget2.samples = msaaSamples;
        this.dirty = true;
    }

    registerBeforeRenderCallback(callback: (timelineCursor: number) => void) {
        this.beforeRenderCallbacks.push(callback);
    }

    unregisterBeforeRenderCallback(callback: (timelineCursor: number) => void) {
        const index = this.beforeRenderCallbacks.indexOf(callback);
        if (index > -1) {
            this.beforeRenderCallbacks.splice(index, 1);
        }
    }

    render(timelineCursor: number) {
        if (!this.camera || this.rendererBusy) return;

        for (const callback of this.beforeRenderCallbacks) {
            callback(timelineCursor);
        }

        this.camera.matrix = this.viewTransform.clone().invert().multiply(new Matrix4().makeTranslation(0, 0, 1));
        this.camera.updateMatrixWorld(true);
        this.camera.updateProjectionMatrix();

        this.composer.render();

        this.dirty = false;
        messageBus.emit('renderer.renderComplete');
    }

    async applySelectionMaskToAlphaChannel(layerId: number, options?: Webgl2RendererApplySelectionMaskToAlphaChannelOptions): Promise<RendererTextureTile[]> {
        const meshController = this.meshControllersById.get(layerId);
        if (!meshController) return [];
        const texture = await meshController.getTexture();
        if (!texture) return [];
        const transform = meshController.getTransform();
        try {
            this.rendererBusy = true;
            const tiles = await this.selectionMask.applyToTextureAlphaChannel(
                texture,
                new Matrix4().multiply(transform),
                this.renderer,
                this.viewport,
                options?.invert,
            );
            this.rendererBusy = false;
            this.dirty = true;
            return tiles;
        } catch (error) {
            this.rendererBusy = false;
            console.error('[renderers/webgl2/backend/renderer.ts] Error when applying selection mask.', error);
        }
        return [];
    }

    async takeSnapshot(
        imageWidth: number,
        imageHeight: number,
        options?: Webgl2RendererBackendTakeSnapshotOptions,
    ): Promise<ImageBitmap> {
        imageWidth = Math.floor(imageWidth);
        imageHeight = Math.floor(imageHeight);

        let filtersOverride: Array<Webgl2RendererCanvasFilter | null> | undefined;
        if (options?.filters) {
            filtersOverride = await createCanvasFiltersFromLayerConfig(options.filters);
        }

        const snapshotCamera = new OrthographicCamera(0, imageWidth, 0, imageHeight, 0.1, 10000);
        snapshotCamera.position.z = 1;
        snapshotCamera.updateProjectionMatrix();
        if (options?.cameraTransform) {
            const t = options.cameraTransform;
            snapshotCamera.projectionMatrix.multiply(
                new Matrix4(
                    t[0], t[4], t[8], t[12],
                    t[1], t[5], t[9], t[13],
                    t[2], t[6], t[10], t[14],
                    t[3], t[7], t[11], t[15],
                ),
            );
        }
        if (!options?.disableScaleToSize) {
            snapshotCamera.projectionMatrix.scale(
                new Vector3(imageWidth / this.imageWidth, imageHeight / this.imageHeight, 1),
            );
        }

        const gl = this.renderer.getContext();
        const isHalfFloat = (
            (this.renderer.capabilities.isWebGL2 || gl.getExtension('OES_texture_half_float'))
            && imageWidth <= MAX_CPU_PIXEL_FIX_SIZE
            && imageHeight <= MAX_CPU_PIXEL_FIX_SIZE
        );

        const snapshotRenderTarget = new WebGLRenderTarget(imageWidth, imageHeight, {
            type: isHalfFloat ? HalfFloatType : UnsignedByteType,
            minFilter: LinearFilter,
            magFilter: LinearFilter,
            format: RGBAFormat,
            colorSpace: NoColorSpace,
            depthBuffer: false,
            stencilBuffer: false,
        });

        const isHighQuality = imageWidth > 80 || imageHeight > 80;

        this.rendererBusy = true;

        try {

            this.renderer.setViewport(0, 0, imageWidth, imageHeight);

            if (!this.snapshotComposer) {
                this.snapshotComposer = new EffectComposer(this.renderer, snapshotRenderTarget);
            } else {
                this.snapshotComposer.reset(snapshotRenderTarget);
                this.snapshotComposer.setSize(imageWidth, imageHeight);
            }

            const selectionMaskWasVisible = !!(this.selectionMask?.visible);
            if (this.selectionMask) {
                if (options?.applySelectionMask) {
                    this.selectionMask.visible = true;
                    this.selectionMask.setCamera(snapshotCamera);
                    this.selectionMask.useClipping(true);
                } else {
                    this.selectionMask.visible = false;
                }
            }

            const imageBoundaryMaskWasVisible = !!(this.imageBoundaryMask?.visible);
            if (this.imageBoundaryMask) {
                this.imageBoundaryMask.visible = false;
            }

            if (options?.disableBackground) {
                this.imageBackground.hide();
            } else {
                this.imageBackground.disableTransparencyGrid();
            }

            if (options?.layerIds) {
                if (options.layerIds.length === 1) {
                    // TODO - this logic should be more complex. Basically any layer is on top of
                    // another layer that isn't in the layerIds list should be 'normal'.
                    const meshController = this.meshControllersById.get(options.layerIds[0]);
                    meshController?.overrideBlendingMode('normal');
                }
                for (const layerId of options.layerIds) {
                    const meshController = this.meshControllersById.get(layerId);
                    meshController?.overrideVisibility(true);
                    if (filtersOverride) {
                        await meshController?.overrideFilters(filtersOverride);
                    }
                    if (isHighQuality) {
                        meshController?.renderHighQuality?.(true);
                    }
                }
            } else {
                if (isHighQuality) {
                    for (const meshController of this.meshControllersById.values()) {
                        meshController?.renderHighQuality?.(true);
                    }
                }
            }

            this.createLayerPasses(this.snapshotComposer, snapshotCamera, options?.layerIds, isHighQuality);
            this.snapshotComposer.renderToScreen = false;

            this.snapshotComposer.render();

            if (this.selectionMask) {
                this.selectionMask.visible = selectionMaskWasVisible;
                if (options?.applySelectionMask) {
                    this.selectionMask.setCamera(this.camera);
                    this.selectionMask.useClipping(false);
                }
            }
            if (imageBoundaryMaskWasVisible && this.imageBoundaryMask) {
                this.imageBoundaryMask.visible = true;
            }

            if (options?.disableBackground) {
                this.imageBackground.show();
            } else {
                this.imageBackground.enableTransparencyGrid();
            }

            if (options?.layerIds) {
                if (options.layerIds.length === 1) {
                    const meshController = this.meshControllersById.get(options.layerIds[0]);
                    meshController?.overrideBlendingMode(undefined);
                }
                for (const layerId of options.layerIds) {
                    const meshController = this.meshControllersById.get(layerId);
                    meshController?.overrideVisibility(undefined);
                    if (filtersOverride) {
                        meshController?.overrideFilters(undefined);
                    }
                    if (isHighQuality) {
                        meshController?.renderHighQuality?.(false);
                    }
                }
            } else {
                if (isHighQuality) {
                    for (const meshController of this.meshControllersById.values()) {
                        meshController?.renderHighQuality?.(false);
                    }
                }
            }

            this.createLayerPasses();
        } catch (error) {
            console.error('[renderers/webgl2/backend/renderer] Error taking snapshot. ', error);
        }

        this.renderer.setViewport(this.viewport);

        this.rendererBusy = false;

        const buffer = new Uint8Array(imageWidth * imageHeight * 4);
        if (this.snapshotComposer) {
            const isApplyAlphaFix = (
                (
                    options?.disableBackground
                    || this.imageBackground.getAlpha() < 1
                )
                && imageWidth < MAX_CPU_PIXEL_FIX_SIZE
                && imageHeight < MAX_CPU_PIXEL_FIX_SIZE
            );

            if (isHalfFloat) {
                const halfFloatBuffer = new Uint16Array(imageWidth * imageHeight * 4);
                await this.renderer.readRenderTargetPixelsAsync(this.snapshotComposer.readBuffer, 0, 0, imageWidth, imageHeight, halfFloatBuffer);

                function convertHalfFloatToUint(value: number): number {
                    const sign = (value & 0x8000) ? -1 : 1;
                    const exponent = (value >> 10) & 0x1f;
                    const fraction = value & 0x03ff;
                    if (exponent === 0) {
                        value = sign * 2 ** -14 * (fraction / 1024);
                    } else if (exponent === 31) {
                        value = fraction ? NaN : sign * Infinity;
                    } else {
                        value = sign * 2 ** (exponent - 15) * (1 + fraction / 1024);
                    }
                    return Math.round(Math.max(0, Math.min(1, value)) * 255);
                }

                for (let i = 0; i < halfFloatBuffer.length; i += 4) {
                    buffer[i] = convertHalfFloatToUint(halfFloatBuffer[i]);
                    buffer[i + 1] = convertHalfFloatToUint(halfFloatBuffer[i + 1]);
                    buffer[i + 2] = convertHalfFloatToUint(halfFloatBuffer[i + 2]);
                    buffer[i + 3] = convertHalfFloatToUint(halfFloatBuffer[i + 3]);

                    if (isApplyAlphaFix) {
                        const alpha = buffer[i + 3] / 255;
                        if (alpha > 0) {
                            buffer[i] = Math.min(255, Math.round(
                                linearSrgbChannelToSrgbChannel(srgbChannelToLinearSrgbChannel(buffer[i] / 255) / alpha) * 255,
                            ));
                            buffer[i + 1] = Math.min(255, Math.round(
                                linearSrgbChannelToSrgbChannel(srgbChannelToLinearSrgbChannel(buffer[i + 1] / 255) / alpha) * 255,
                            ));
                            buffer[i + 2] = Math.min(255, Math.round(
                                linearSrgbChannelToSrgbChannel(srgbChannelToLinearSrgbChannel(buffer[i + 2] / 255) / alpha) * 255,
                            ));
                        }
                    }
                }
            } else {
                await this.renderer.readRenderTargetPixelsAsync(this.snapshotComposer.readBuffer, 0, 0, imageWidth, imageHeight, buffer);
            }

            if (isApplyAlphaFix && !isHalfFloat) {
                for (let i = 0; i < buffer.length; i += 4) {
                    const alpha = buffer[i + 3] / 255;
                    if (alpha > 0) {
                        buffer[i] = Math.min(255, Math.round(
                            linearSrgbChannelToSrgbChannel(srgbChannelToLinearSrgbChannel(buffer[i] / 255) / alpha) * 255,
                        ));
                        buffer[i + 1] = Math.min(255, Math.round(
                            linearSrgbChannelToSrgbChannel(srgbChannelToLinearSrgbChannel(buffer[i + 1] / 255) / alpha) * 255,
                        ));
                        buffer[i + 2] = Math.min(255, Math.round(
                            linearSrgbChannelToSrgbChannel(srgbChannelToLinearSrgbChannel(buffer[i + 2] / 255) / alpha) * 255,
                        ));
                    }
                }
            }
        }

        const bitmap = await createImageBitmap(
            new ImageData(new Uint8ClampedArray(buffer), imageWidth, imageHeight),
            { imageOrientation: 'flipY' },
        );

        snapshotRenderTarget.dispose();

        return bitmap;
    }

    async prepareForBrushStroke(
        settings: RendererPrepareBrushStrokeSettings,
    ) {
        const { size, layerWidth, layerHeight } = settings;
        this.compositor.prepareForBrushStroke(size, layerWidth, layerHeight);
    }

    async disposeCachedResources() {
        this.compositor.disposeCachedResources();
    }

    async startBrushStroke(
        settings: RendererBrushStrokeSettings,
    ) {
        const meshController = this.meshControllersById.get(settings.layerId);
        if (!meshController) return;
        const texture = await meshController.getTexture(true);
        if (!texture) return;
        const transform = meshController.getTransform();
        const alphaLocked = !!(meshController.lock & WorkingFileLayerLockType.ALPHA);
        if (alphaLocked) {
            settings.alphaLocked = true;
        }

        this.compositorBrushStrokes.set(settings.layerId,
            this.compositor.startBrushStroke(
                texture,
                new Vector2(meshController.getLayerWidth(), meshController.getLayerHeight()),
                transform,
                settings,
            ),
        );
    }

    async moveBrushStroke(
        layerId: number,
        x: number,
        y: number,
        size: number,
        angle: number,
        density: number,
        colorBlendingStrength: number,
        concentration: number,
    ) {
        const brushStrokeId = this.compositorBrushStrokes.get(layerId);
        if (brushStrokeId == null) return;

        this.compositor.moveBrushStroke(brushStrokeId, x, y, size, angle, density, colorBlendingStrength, concentration);
    }

    async stopBrushStroke(
        layerId: number,
    ): Promise<RendererTextureTile[]> {
        const brushStrokeId = this.compositorBrushStrokes.get(layerId);
        if (brushStrokeId == null) return [];

        return this.compositor.stopBrushStroke(brushStrokeId);
    }

    async createBrushPreview(
        settings: RendererBrushStrokePreviewSettings,
    ): Promise<ImageBitmap> {
        return await this.compositor.createBrushPreview(settings);
    }

    async createBucketFill(settings: RendererBucketFillSettings): Promise<void> {
        const meshControllers: Webgl2RendererMeshController[] = [];
        const textures: Texture<ImageBitmap>[] = [];
        const positions: Vector2[] = [];
        for (const layerId of settings.layerIds) {
            const meshController = this.meshControllersById.get(layerId);
            if (!meshController) continue;
            const texture = await meshController.getTexture(true);
            if (!texture) continue;
            meshControllers.push(meshController);
            textures.push(texture);
            const layerSpacePoint = new Vector3(settings.position[0], settings.position[1], 0)
                .applyMatrix4(meshController.getTransform().clone().invert());
            positions.push(
                new Vector2(
                    layerSpacePoint.x / texture.width,
                    layerSpacePoint.y / texture.height,
                ),
            );
        }
        await this.compositor.createBucketFill(
            meshControllers,
            textures,
            positions,
            new Vector4(settings.color[0], settings.color[1], settings.color[2], settings.color[3]),
            settings.feather,
            settings.antialias,
            settings.blendingMode ?? 'normal',
        );
    }

    async previewBucketFill(strength: number): Promise<void> {
        await this.compositor.previewBucketFill(strength);
    }

    async applyBucketFill(strength: number): Promise<RendererTextureTile[]> {
        return await this.compositor.applyBucketFill(strength);
    }

    async addVectorLayerElement(layerId: number, tagName: string, attributes: Record<string, string>) {
        const meshController = this.meshControllersById.get(layerId);
        if (!meshController) return;
        await meshController.addVectorLayerElement?.(tagName, attributes);
    }

    async updateVectorLayerAttributes(layerId: number, nodeId: string, attributes: Record<string, string | null>) {
        const meshController = this.meshControllersById.get(layerId);
        if (!meshController) return;
        await meshController.updateVectorLayerAttributes?.(nodeId, attributes);
    }

    async pickVectorLayerElement(layerId: number, x: number, y: number): Promise<RendererPickedVectorLayerElement[]> {
        const meshController = this.meshControllersById.get(layerId);
        if (!meshController) return [];
        return meshController.pickVectorLayerElement?.(x, y) ?? [];
    }

    async waitForRasterReadiness(layerId) {
        const meshController = this.meshControllersById.get(layerId);
        if (!meshController) return;
        await meshController.waitForRasterReadiness?.();
    }

    async setDirty() {
        this.dirty = true;
    }

    getRecommendedMsaa(gl?: WebGLRenderingContext | WebGL2RenderingContext): number {
        if (!gl || !window.navigator) return 0;

        const isMobileUA = (
            navigator.userAgentData?.mobile === true
            || /Android|iPhone|iPad|iPod|Windows Phone/i.test(navigator.userAgent)
        );

        const hasCoarsePointer = matchMedia('(pointer: coarse)').matches;
        const hasTouch = navigator.maxTouchPoints > 0;

        const screenWidth = Math.max(
            screen.width || 0,
            screen.height || 0,
        );

        const isMobileLike = isMobileUA || (hasCoarsePointer && hasTouch && screenWidth < 1400);

        // const memoryGB = navigator.deviceMemory || 0;
        // const cores = navigator.hardwareConcurrency || 0;

        // const lowEnd = (memoryGB <= 4) || (cores <= 4);

        let requestedSamples: number;

        if (isMobileLike) {
            requestedSamples = 2;
        } else {
            requestedSamples = 4;
        }

        if (gl) {
            const maxSamples = gl instanceof WebGL2RenderingContext ? gl.getParameter(gl.MAX_SAMPLES) : 0;
            requestedSamples = Math.min(requestedSamples, maxSamples);
        }

        return requestedSamples;
    }

    async dispose() {
        this.composer?.dispose();
        this.imageBackground?.dispose();
        this.imageBoundaryMask?.dispose();
        this.renderer?.dispose();
        this.selectionMask?.dispose();

        (this.composer as any) = undefined;
        (this.imageBackground as any) = undefined;
        (this.imageBoundaryMask as any) = undefined;
        (this.renderer as any) = undefined;
        (this.selectionMask as any) = undefined;
    }
}

let rendererBackendInstance: Webgl2RendererBackend | undefined;

export function getWebgl2RendererBackend(): Webgl2RendererBackend {
    if (!rendererBackendInstance) {
        rendererBackendInstance = new Webgl2RendererBackend();
    }
    return rendererBackendInstance;
}

export function disposeWebgl2RendererBackend() {
    if (rendererBackendInstance) {
        rendererBackendInstance.dispose();
    }
    rendererBackendInstance = undefined;
}
