import type { Matrix4, Scene, Texture } from 'three';
import type {
    RGBAColor, BrushDefinition, FontFamilyFetchDefinition,
    WorkingFileLayer, WorkingFileLayerBlendingMode, WorkingFileLayerFilter, Webgl2RendererCanvasFilter
} from '@/types';

export interface RendererFrontendTakeSnapshotCropOptions {
    x: number;
    y: number;
    width: number;
    height: number;
}

export interface RendererFrontendApplySelectionMaskToAlphaChannelOptions {
    /** Inverts the selection mask during application. */
    invert?: boolean;
}

export interface RendererFrontendTakeSnapshotOptions {
    /** Transform the camera to take a snapshot at a different angle. */
    cameraTransform?: DOMMatrix;
    /** Only take a snapshot of the layers with specified ids. */
    layerIds?: number[];
    /** Filters/effects to override the existing layer's filters. */
    filters?: WorkingFileLayerFilter[];
    /** Uses the current selection mask to erase portions of the snapshot's alpha channel. */
    applySelectionMask?: boolean;
    /** Inverts the selection mask during application. */
    invertSelectionMask?: boolean;
    /** Crops the final image, after all of the other transforms are applied. */
    disableScaleToSize?: boolean;
    /** Makes the background color invisible. */
    disableBackground?: boolean;
}

export interface RendererTextureTile {
    x: number;
    y: number;
    width: number;
    height: number;
    oldImage?: Uint8Array<ArrayBuffer> | Float16Array<ArrayBuffer>;
    image: Uint8Array<ArrayBuffer> | Float16Array<ArrayBuffer>;
}

export enum RendererBrushStrokeDrawMode {
    NORMAL = 0,
    BLUR = 1,
    SHARPEN = 2,
    CLONE = 3,
}

export interface RendererBrushStrokeSettingsCommon {
    color: Float16Array;
    shape: BrushDefinition['shape'];
    size: number;
    hardness: number;
    colorBlendingPersistence: number;
}

export interface RendererBrushStrokePreviewSettings extends RendererBrushStrokeSettingsCommon {
    pixelSnap: boolean;
    colorBlendingStrength: number;
    pressureMinColorBlendingStrength: number;
    density: number;
    pressureMinDensity: number;
    concentration: number;
    pressureMinConcentration: number;
    pressureMinSize: number;
    jitter: number;
    spacing: number;
    pressureTaper: number;
}

export interface RendererBrushStrokeSettings extends RendererBrushStrokeSettingsCommon {
    layerId: number;
    blendingMode?: WorkingFileLayerBlendingMode;
    drawMode?: RendererBrushStrokeDrawMode;
    alphaLocked?: boolean;
}

export interface RendererPrepareBrushStrokeSettings {
    layerWidth: number;
    layerHeight: number;
    size: number;
}

export interface RendererBucketFillSettings {
    layerIds: number[];
    color: Float16Array; // r, g, b, a
    position: Float16Array; // x, y
    feather: number;
    antialias: boolean;
    blendingMode?: WorkingFileLayerBlendingMode;
}

export interface RendererPickedVectorLayerElement {
    id: string;
    area: 'fill' | 'stroke';
}

export interface RendererFrontend {
    initialize(canvas: HTMLCanvasElement | OffscreenCanvas): Promise<void>;
    resize(imageWidth: number, imageHeight: number, viewWidth: number, viewHeight: number): Promise<void>;
    getMaxTextureSize(): Promise<number>;
    applySelectionMaskToAlphaChannel(layerId: number, options?: RendererFrontendApplySelectionMaskToAlphaChannelOptions): Promise<RendererTextureTile[]>;
    takeSnapshot(imageWidth: number, imageHeight: number, options?: RendererFrontendTakeSnapshotOptions): Promise<ImageBitmap>;
    pickColor(canvasX: number, canvasY: number): Promise<RGBAColor>;
    overrideLayerFilterParams(layerId: number, filterIndex: number, params?: Record<string, any> | null): Promise<void>;
    prepareForBrushStroke(settings: RendererPrepareBrushStrokeSettings): Promise<void>;
    disposeCachedResources(): Promise<void>;
    startBrushStroke(settings: RendererBrushStrokeSettings): Promise<void>;
    moveBrushStroke(layerId: number, x: number, y: number, size: number, angle: number, density: number, colorBlendingStrength: number, concentration: number): Promise<void>;
    stopBrushStroke(layerId: number): Promise<RendererTextureTile[]>;
    createBrushPreview(settings: RendererBrushStrokePreviewSettings): Promise<ImageBitmap>;
    createBucketFill(settings: RendererBucketFillSettings);
    previewBucketFill(strength: number);
    applyBucketFill(strength: number): Promise<RendererTextureTile[]>;
    addVectorLayerElement(layerId: number, tagName: string, attributes: Record<string, string>): Promise<void>;
    updateVectorLayerAttributes(layerId: number, nodeId: string, attributes: Record<string, string | null>): Promise<void>;
    pickVectorLayerElement(layerId: number, x: number, y: number): Promise<RendererPickedVectorLayerElement[]>;
    waitForRasterReadiness(layerId: number): Promise<void>;
    dispose(): Promise<void>;
}

export interface RendererLayerWatcher<T = WorkingFileLayer> {
    attach(layer: T): Promise<void>;
    reorder(order: number): Promise<void>;
    detach(): Promise<void>;
}

export interface Webgl2RendererMeshController {
    blendingMode: WorkingFileLayerBlendingMode;
    lock: number;
    opacity: number;
    visible: boolean;
    getLayerWidth(): number;
    getLayerHeight(): number;
    getTexture(wait?: boolean): Promise<Texture<ImageBitmap> | null>;
    getTransform(): Matrix4;
    setDraftTexture(texture?: Texture<any>);
    swapScene(scene: Scene): void;
    overrideBlendingMode(blendingMode?: WorkingFileLayerBlendingMode);
    overrideFilters(filters?: Array<Webgl2RendererCanvasFilter | null>): Promise<void>;
    overrideFilterParams(filterIndex: number, params?: Record<string, any> | null);
    overrideVisibility(visible?: boolean): void;
    updateVectorLayerAttributes?: (nodeId: string, attributes: Record<string, string | null>) => Promise<void>;
    addVectorLayerElement?: (tagName: string, attributes: Record<string, string>) => Promise<void>;
    pickVectorLayerElement?: (x: number, y: number) => Promise<RendererPickedVectorLayerElement[]>;
    waitForRasterReadiness?: () => Promise<void>;
    renderHighQuality?: (isHighQuality: boolean) => void;
    getFilterCount?: () => number;
}

export interface WgpuWasmRendererMeshController {
    blendingMode: WorkingFileLayerBlendingMode;
    overrideFilters(filters?: Array<Webgl2RendererCanvasFilter | null>): Promise<void>;
    overrideVisibility(visible?: boolean): void;
}

export enum WasmRendererMeshControllerType {
    GRADIENT = 0,
    RASTER = 1,
    RASTER_SEQUENCE = 2,
    TEXT = 3,
    VECTOR = 4,
    VIDEO = 5,
}