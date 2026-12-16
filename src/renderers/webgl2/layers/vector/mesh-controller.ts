/**
 * This file constructs the necessary assets to render a vector layer.
 * It can run in the main thread or a worker.
 */
import { Color } from 'three/src/math/Color';
import { Group } from 'three/src/objects/Group';
import { ImagePlaneGeometry } from '@/renderers/webgl2/geometries/image-plane-geometry';
import { Matrix4 } from 'three/src/math/Matrix4';
import { Mesh } from 'three/src/objects/Mesh';
import { OrthographicCamera } from 'three/src/cameras/OrthographicCamera';
import { Quaternion } from 'three/src/math/Quaternion';
import { Raycaster } from 'three/src/core/Raycaster';
import { Scene } from 'three/src/scenes/Scene';
import { ShapeGeometry } from 'three/src/geometries/ShapeGeometry';
import { Texture } from 'three/src/textures/Texture';
import { Vector3 } from 'three/src/math/Vector3';
import { Vector4 } from 'three/src/math/Vector4';

import { v4 as uuidv4 } from 'uuid';

import { createPathStrokeShapes } from './svg-stroke-path';

import { generateSvgElementIds } from '@/lib/svg';
import { throttle } from '@/lib/timing';

import { getWebgl2RendererBackend, markRenderDirty, requestFrontendSvg } from '@/renderers/webgl2/backend';
import { messageBus } from '@/renderers/webgl2/backend/message-bus';
import { createCanvasFiltersFromLayerConfig, createLayerShaderUniformsAndDefines } from '../base/material';
import { assignMaterialBlendingMode } from '../base/blending-mode';
import { createRasterMaterials, disposeRasterMaterials, updateRasterMaterials } from '../raster/material';
import { createVectorMaterial, disposeVectorMaterial, updateVectorMaterial } from './material';
import { SVGLoader } from './svg-loader';

import type { ShaderMaterial, SvgShapePath } from 'three';
import type {
    Webgl2RendererCanvasFilter, Webgl2RendererMeshController,
    WorkingFileLayerBlendingMode, WorkingFileVectorLayer, WorkingFileLayerFilter,
    RendererPickedVectorLayerElement
} from '@/types';

const epsilon = 0.000001;

interface QueuedAddVectorLayerElement {
    tagName: string;
    attributes: Record<string, string>;
}

export class VectorLayerMeshController implements Webgl2RendererMeshController {

    /** @deprecated use materials */
    material: InstanceType<typeof ShaderMaterial> | undefined;
    materials: InstanceType<typeof ShaderMaterial>[] = [];
    plane: InstanceType<typeof Mesh> | undefined;
    prepassPlane: InstanceType<typeof Mesh> | undefined;
    planeGeometry: InstanceType<typeof ImagePlaneGeometry> | undefined;
    scene: InstanceType<typeof Scene> | undefined;
    prepassScene: InstanceType<typeof Scene> | undefined;
    prepassCamera: InstanceType<typeof OrthographicCamera> | undefined;
    sourceSvg: Blob | undefined;
    sourceTexture: InstanceType<typeof Texture<any>> | undefined;
    sourceDocument: XMLDocument | undefined;
    shapeGroup: InstanceType<typeof Group> | undefined;
    createdShapeGroups: InstanceType<typeof Group>[] = [];

    domParser: DOMParser;
    svgLoader: SVGLoader;

    id: number = -1;
    blendingMode: WorkingFileLayerBlendingMode = 'normal';
    blendingModeOverride: WorkingFileLayerBlendingMode | undefined = undefined;
    filters: Array<Webgl2RendererCanvasFilter | null> = [];
    filtersOverride: Array<Webgl2RendererCanvasFilter | null> | undefined = undefined;
    height: number = 0;
    lock: number = 0;
    opacity: number = 1;
    sourceUuid: string | undefined;
    tileUpdateId: string | undefined;
    visible: boolean = true;
    visibleOverride: boolean | undefined = undefined;
    width: number = 0;

    lastResizeScaledWidth: number = 0;
    lastResizeScaledHeight: number = 0;

    isHalfFloat: boolean = false;
    materialUpdates: Array<'destroyAndCreate' | 'update'> = [];
    regenerateThumbnailTimeoutHandle: number | undefined;
    overrideFilterParamTextures: Texture<any>[] = [];
    isPendingGenerateSvgTexture: boolean = false;
    queuedAddVectorLayerElements: QueuedAddVectorLayerElement[] = [];
    generateSvgMeshesUuid: string | null = null;

    handleResize: (() => void);

    constructor() {
        this.domParser = new DOMParser();
        this.svgLoader = new SVGLoader();

        this.handleResize = throttle(() => {
            this.generateSvgTexture();
        }, 500);
    }

    attach(id: number) {
        this.id = id;
        const backend = getWebgl2RendererBackend();
        backend.addMeshController(id, this);
        this.scene = backend.scene;
        this.plane = new Mesh(undefined, undefined);
        this.plane.matrixAutoUpdate = false;
        this.scene.add(this.plane);

        const gl = backend.renderer.getContext();
        this.isHalfFloat = !!(
            (backend.renderer.capabilities.isWebGL2 || gl.getExtension('OES_texture_half_float'))
        );

        this.beforeRender = this.beforeRender.bind(this);
        this.plane.onBeforeRender = this.beforeRender;

        this.readBufferTextureUpdate = this.readBufferTextureUpdate.bind(this);
        messageBus.on('renderer.pass.readBufferTextureUpdate', this.readBufferTextureUpdate);
    }

    queueRegenerateThumbnail() {
        clearTimeout(this.regenerateThumbnailTimeoutHandle);
        this.regenerateThumbnailTimeoutHandle = setTimeout(this.regenerateThumbnail.bind(this), 25);
    }
    regenerateThumbnail() {
        messageBus.emit('layer.regenerateThumbnail', this.id);
    }

    async scheduleMaterialUpdate(type: 'destroyAndCreate' | 'update') {
        if (
            (type === 'destroyAndCreate' && !this.materialUpdates.slice(0, -1).includes('destroyAndCreate')) ||
            (type === 'update' && !this.materialUpdates.slice(0, -1).includes('update'))
        ) {
            this.materialUpdates.unshift(type);
        }
        if (this.materialUpdates.length === 1) {
            this.disposeOverrideFilterParamTextures();

            while (this.materialUpdates.length > 0) {
                const updateType = this.materialUpdates[this.materialUpdates.length - 1];
                if (!updateType) break;
                if (updateType === 'destroyAndCreate') {
                    if (this.materials.length > 0) {
                        await disposeRasterMaterials(this.materials);
                    }
                }
                if (this.materials.length === 0 || updateType === 'destroyAndCreate') {
                    this.materials = await createRasterMaterials({
                        srcTexture: this.sourceTexture,
                        canvasFilters: this.filtersOverride ?? this.filters,
                        opacity: this.opacity,
                        premultiplyAlphaFix: true,
                        isHalfFloat: this.isHalfFloat,
                    });
                    if (this.materials.length > 1) {
                        this.setupPrepass();
                    }
                    assignMaterialBlendingMode(this.materials[this.materials.length - 1], this.blendingModeOverride ?? this.blendingMode);
                } else {
                    await updateRasterMaterials(this.materials, {
                        srcTexture: this.sourceTexture,
                        canvasFilters: this.filtersOverride ?? this.filters,
                        opacity: this.opacity,
                        premultiplyAlphaFix: true,
                        isHalfFloat: this.isHalfFloat,
                    });
                }
                if (this.plane) {
                    this.plane.material = this.materials[this.materials.length - 1];
                }
                this.materialUpdates.pop();
                if (this.materialUpdates.length < 1) {
                    markRenderDirty();
                    this.queueRegenerateThumbnail();
                }
            }
        }
    }

    setupPrepass() {
        if (
            !this.plane
            || !this.sourceTexture
        ) return;
        if (!this.prepassScene) {
            this.prepassScene = new Scene();
        }
        if (!this.prepassPlane) {
            this.prepassPlane = new Mesh(this.planeGeometry, undefined);
            this.prepassScene.add(this.prepassPlane);
        }
        if (!this.prepassCamera) {
            this.prepassCamera = new OrthographicCamera(0, this.sourceTexture.width, 0, this.sourceTexture.height, 0.1, 10000);
        }
        this.prepassCamera.right = this.sourceTexture.width;
        this.prepassCamera.bottom = this.sourceTexture.height;
        this.prepassCamera.position.z = 1;
        this.prepassCamera.updateProjectionMatrix();
    }

    beforeRender() {
        if (
            !this.plane
            || this.materials.length <= 1
            || !this.sourceTexture
            || !this.prepassScene
            || !this.prepassPlane
            || !this.prepassCamera
            || !this.scene
        ) return;
        const backend = getWebgl2RendererBackend();
        const originalRenderTarget = backend.renderer.getRenderTarget();
        const originalViewport = new Vector4();
        const originalAutoClear = backend.renderer.autoClear;
        backend.renderer.autoClear = true;
        backend.renderer.getViewport(originalViewport);
        backend.renderer.setViewport(0, 0, this.sourceTexture.width, this.sourceTexture.height);
        for (const [materialIndex, currentMaterial] of this.materials.entries()) {
            if (materialIndex < this.materials.length - 1) {
                const nextMaterial = this.materials[materialIndex + 1];
                backend.renderer.setRenderTarget(nextMaterial.userData.srcRenderTarget);
                this.prepassPlane.material = currentMaterial;
                backend.renderer.render(this.prepassScene, this.prepassCamera);
            }
        }
        backend.renderer.autoClear = originalAutoClear;
        backend.renderer.setRenderTarget(originalRenderTarget);
        backend.renderer.setViewport(originalViewport);
    }

    updateBlendingMode(blendingMode: WorkingFileLayerBlendingMode) {
        if (blendingMode !== this.blendingMode) {
            this.blendingMode = blendingMode;
            this.scheduleMaterialUpdate('destroyAndCreate');
        }
    }

    updateOpacity(opacity: number) {
        if (opacity !== this.opacity) {
            this.opacity = opacity;
            this.scheduleMaterialUpdate('update');
        }
    }

    async updateData(data: WorkingFileVectorLayer['data']) {
        if (this.sourceUuid != data.sourceUuid) {
            this.sourceUuid = data.sourceUuid;
            this.isPendingGenerateSvgTexture = true;
        }
        if (data.sourceDocument) {
            if (data.sourceDocument !== this.sourceDocument) {
                this.generateSvgMeshes(data.sourceDocument);
            }
        } else if (data.sourceDocumentSerialized) {
            const sourceDocument = this.domParser.parseFromString(data.sourceDocumentSerialized, 'image/svg+xml');
            this.generateSvgMeshes(sourceDocument);
        } else {
            const shapeGroup = this.shapeGroup;
            this.shapeGroup = undefined;
            await this.generateSvgTexture(shapeGroup);
            if (shapeGroup && !this.shapeGroup) {
                this.scene?.remove(shapeGroup);
                if (this.plane) {
                    this.scene?.add(this.plane);
                }
            }
        }
    }

    async updateFilters(filters: WorkingFileLayerFilter[]) {
        this.filters = await createCanvasFiltersFromLayerConfig(filters);
        await this.scheduleMaterialUpdate('destroyAndCreate');
    }

    updateName(name: string) {
        if (this.plane) {
            this.plane.name = name;
        }
    }

    updateSize(width: number, height: number) {
        this.width = width;
        this.height = height;
        this.planeGeometry?.dispose();
        this.planeGeometry = new ImagePlaneGeometry(width, height);
        if (this.plane) {
            this.plane.geometry = this.planeGeometry;
        }
        if (this.shapeGroup?.userData?.svgDocument && this.plane) {
            const viewBox = this.svgLoader.getViewBox(this.shapeGroup.userData.svgDocument);
            const width = viewBox.max.x;
            const height = viewBox.max.y;
            this.shapeGroup.matrix = this.plane.matrix.clone().multiply(
                new Matrix4().makeScale(this.width / width, this.height / height, 0.0),
            ).multiply(
                new Matrix4().makeTranslation(-viewBox.min.x, -viewBox.min.y, 0.0),
            );
        }
        this.handleResize?.();
    }

    updateTransform(transform: Float64Array) {
        this.plane?.matrix.set(
            transform[0], transform[1], transform[2], transform[3],
            transform[4], transform[5], transform[6], transform[7],
            transform[8], transform[9], transform[10], transform[11],
            transform[12], transform[13], transform[14], transform[15],
        );
        if (this.plane) {
            for (const shapeGroup of this.createdShapeGroups) {
                const viewBox = this.svgLoader.getViewBox(shapeGroup.userData.svgDocument);
                const width = viewBox.max.x;
                const height = viewBox.max.y;
                shapeGroup.matrix = this.plane.matrix.clone().multiply(
                    new Matrix4().makeScale(this.width / width, this.height / height, 1.0),
                ).multiply(
                    new Matrix4().makeTranslation(-viewBox.min.x, -viewBox.min.y, 0.0),
                );
            }
        }
        markRenderDirty();
        this.handleResize?.();
    }

    updateVisible(visible: boolean) {
        this.visible = visible;
        const oldVisibility = this.plane?.visible;
        if (this.plane) {
            this.plane.visible = this.visibleOverride ?? this.visible;
        }
        for (const shapeGroup of this.createdShapeGroups) {
            shapeGroup.visible = this.visibleOverride ?? this.visible;
        }
        if (this.plane?.visible !== oldVisibility) {
            markRenderDirty();
        }
    }

    async generateSvgTexture(oldShapeGroup?: Group) {
        if (this.shapeGroup) return;
        if (this.sourceUuid && this.plane) {
            const generateSvgMeshesUuid = this.generateSvgMeshesUuid;

            const scale = new Vector3();
            this.plane.matrix.decompose(new Vector3(), new Quaternion(), scale);
            const scaledWidth = scale.x * this.width;
            const scaledHeight = scale.y * this.height;
            if (
                scaledWidth <= 0
                || scaledHeight <= 0
                || (
                    !this.isPendingGenerateSvgTexture
                    && Math.abs(scaledWidth - this.lastResizeScaledWidth) <= epsilon
                    && Math.abs(scaledHeight - this.lastResizeScaledHeight) <= epsilon
                )
            ) {
                return;
            }
            this.lastResizeScaledWidth = scaledWidth;
            this.lastResizeScaledHeight = scaledHeight;

            const sourceTexture = await requestFrontendSvg(
                this.sourceUuid, scaledWidth, scaledHeight,
            );
            this.disposeSourceTexture();
            this.sourceTexture = sourceTexture;

            this.scheduleMaterialUpdate('update');
            this.isPendingGenerateSvgTexture = false;

            if (generateSvgMeshesUuid === this.generateSvgMeshesUuid) {
                this.generateSvgMeshesUuid = null;
            }
            this.disposeSvgMeshes();
        } else {
            this.disposeSourceTexture();
            this.scheduleMaterialUpdate('update');
        }
    }

    generateSvgMeshes(svgDocument: Document) {
        if (!(svgDocument instanceof XMLDocument)) return;
        this.sourceDocument = svgDocument;

        const generateUuid = uuidv4();
        this.generateSvgMeshesUuid = generateUuid;
        this.disposeSvgMeshes();

        if (this.width && this.height) {
            svgDocument.documentElement.setAttribute('width', `${this.width}`);
            svgDocument.documentElement.setAttribute('height', `${this.height}`);
        }
        const { paths } = this.svgLoader.parse(svgDocument);

        const renderOrder = this.plane?.renderOrder ?? this.shapeGroup?.renderOrder ?? 0;

        this.shapeGroup = new Group();
        this.shapeGroup.renderOrder = renderOrder;
        this.shapeGroup.userData.generateUuid = generateUuid;
        this.shapeGroup.userData.svgDocument = svgDocument;
        this.shapeGroup.userData.scene = this.scene;
        this.shapeGroup.userData.svgMeshesById = {};
        this.shapeGroup.matrixAutoUpdate = false;
        this.shapeGroup.visible = this.visibleOverride ?? this.visible;
        this.createdShapeGroups.push(this.shapeGroup);
        if (this.plane) {
            const viewBox = this.svgLoader.getViewBox(this.shapeGroup.userData.svgDocument);
            const width = viewBox.max.x;
            const height = viewBox.max.y;
            this.shapeGroup.matrix = this.plane.matrix.clone().multiply(
                new Matrix4().makeScale(this.width / width, this.height / height, 1.0),
            ).multiply(
                new Matrix4().makeTranslation(-viewBox.min.x, -viewBox.min.y, 0.0),
            );
        }

        for (const [pathIndex, path] of paths.entries()) {
            this.createPathShapes(path, renderOrder + (0.00001 * pathIndex), generateUuid);
        }
        if (this.plane) {
            this.scene?.remove(this.plane);
        }

        this.scene?.add(this.shapeGroup);

        if (this.queuedAddVectorLayerElements.length > 0) {
            const queuedAddVectorLayerElements = this.queuedAddVectorLayerElements.slice();
            this.queuedAddVectorLayerElements = [];
            let promiseChain = Promise.resolve();
            for (const { tagName, attributes } of queuedAddVectorLayerElements) {
                promiseChain = promiseChain.then(() =>
                    this.addVectorLayerElement(tagName, attributes, generateUuid),
                );
            }
        }
    }

    addVectorLayerElement(tagName: string, attributes: Record<string, string>, generateUuid?: string): Promise<void> {
        if (!this.sourceDocument || !this.shapeGroup) {
            this.queuedAddVectorLayerElements.push({
                tagName,
                attributes,
            });
            return Promise.resolve();
        };

        let originalSuborder = 0;
        const allNodes = this.sourceDocument.querySelectorAll(`[data-ogr-id]`);
        const lastNode = allNodes[allNodes.length - 1];
        if (lastNode) {
            const mesh = this.shapeGroup.userData.svgMeshesById[lastNode.getAttribute('data-ogr-id')!][0];
            if (mesh) {
                originalSuborder = ((mesh.renderOrder * 10) - Math.floor(mesh.renderOrder * 10)) / 10;
            }
        }

        const renderOrder = (this.plane?.renderOrder ?? this.shapeGroup?.renderOrder ?? 0) + originalSuborder + 0.00001;

        // TODO - Creating xml document doesn't work inside webworker.
        const newDoc = window.document.implementation.createDocument(null, 'svg');
        for (const attribute of Array.from(this.sourceDocument.documentElement.attributes)) {
            newDoc.documentElement.setAttribute(attribute.name, attribute.value);
        }
        const element: Element = newDoc.createElement(tagName);
        for (const attributeName in attributes) {
            element.setAttribute(attributeName, attributes[attributeName]);
        }
        newDoc.documentElement.append(element);

        const clonedElement = element.cloneNode() as Element;
        this.sourceDocument.documentElement.append(clonedElement);
        generateSvgElementIds(this.sourceDocument);
        element.setAttribute('data-ogr-id', clonedElement.getAttribute('data-ogr-id') ?? '');

        const { paths } = this.svgLoader.parse(newDoc);
        const path = paths[0];
        if (!path) return Promise.resolve();

        this.createPathShapes(path, renderOrder, generateUuid);

        markRenderDirty();

        return Promise.resolve();
    }

    async updateVectorLayerAttributes(nodeId: string, attributes: Record<string, string | null>) {
        if (!this.sourceDocument || !this.shapeGroup) return;
        let node = this.sourceDocument.querySelector(`[data-ogr-id="${nodeId}"]`);
        if (!node) return;

        const meshes = this.shapeGroup.userData.svgMeshesById[nodeId];
        let originalSuborder = 0;
        if (meshes) {
            for (const mesh of meshes) {
                if (originalSuborder === 0) {
                    originalSuborder = ((mesh.renderOrder * 10) - Math.floor(mesh.renderOrder * 10)) / 10;
                }
                mesh.geometry?.dispose();
                (mesh.material as any)?.dispose();
                this.shapeGroup.remove(mesh);
            }
        }

        const renderOrder = (this.plane?.renderOrder ?? this.shapeGroup?.renderOrder ?? 0) + originalSuborder;

        let currentChildNode: Element | null = null;
        let isTargetAttributeNode = true;
        while (node.parentElement) {
            const clonedNode = node.cloneNode() as Element;
            if (isTargetAttributeNode) {
                for (const attributeName in attributes) {
                    const value = attributes[attributeName];
                    if (value != null) {
                        clonedNode.setAttribute(attributeName, value);
                    } else {
                        clonedNode.removeAttribute(attributeName);
                    }
                }
                isTargetAttributeNode = false;
            }
            if (currentChildNode) {
                clonedNode.append(currentChildNode);
            }
            currentChildNode = clonedNode;
            node = node?.parentElement;
        }
        if (!currentChildNode) return;

        // TODO - Reference parse document should be cached from generateSvgMeshes method,
        //        also it's missing the styles and defs.

        // TODO - Creating xml document doesn't work inside webworker.
        const newDoc = window.document.implementation.createDocument(null, 'svg');
        for (const attribute of Array.from(this.sourceDocument.documentElement.attributes)) {
            newDoc.documentElement.setAttribute(attribute.name, attribute.value);
        }
        newDoc.documentElement.append(currentChildNode);

        const { paths } = this.svgLoader.parse(newDoc);
        const path = paths[0];
        if (!path) return;

        this.createPathShapes(path, renderOrder);

        markRenderDirty();
    }

    async pickVectorLayerElement(x: number, y: number): Promise<RendererPickedVectorLayerElement[]> {
        if (!this.shapeGroup) {
            await new Promise<void>((resolve) => {
                const intervalHandle = setInterval(() => {
                    if (this.shapeGroup) {
                        clearTimeout(timeoutHandle);
                        resolve();
                    }
                }, 50);
                const timeoutHandle = setTimeout(() => {
                    clearInterval(intervalHandle);
                    resolve();
                }, 500);
            });
        }

        const elements: RendererPickedVectorLayerElement[] = [];

        const raycaster = new Raycaster();
        const rayOrigin = new Vector3(x, y, -1);
        const rayDirection = new Vector3(0, 0, 1).normalize();
        raycaster.set(rayOrigin, rayDirection);

        const intersections = raycaster.intersectObjects(this.shapeGroup?.children ?? [], true, []);

        intersections.sort((a, b) => {
            if (a.object.renderOrder !== b.object.renderOrder) {
                return b.object.renderOrder - a.object.renderOrder;
            }
            return 0;
        });

        for (const intersection of intersections) {
            elements.push({
                id: intersection.object.userData.id,
                area: intersection.object.userData.area,
            });
        }

        return elements;
    }

    createPathShapes(path: SvgShapePath, renderOrder: number, generateUuid?: string) {
        if (!this.shapeGroup) return;
        const node = path.userData.node as Element;
        const id = node?.getAttribute('data-ogr-id');
        const nodeName = node?.nodeName ?? 'path';
        if (id) {
            this.shapeGroup.userData.svgMeshesById[id] = [];
        }
        createFill:
        if (true) {
            const shapes = path.toShapes();
            if (shapes.length === 0) break createFill;

            const color = new Color(path.color);

            const visible = (
                path.userData.style.fill !== 'none'
                && (path.userData.style.fillOpacity ?? 1) > 0
            );

            const meshes: Mesh[] = [];
            for (const shape of shapes) {
                const geometry = new ShapeGeometry(shape, 32);
                const mesh = new Mesh(geometry, undefined);
                mesh.renderOrder = renderOrder;
                if (id && this.shapeGroup.userData.svgMeshesById[id]) {
                    mesh.userData.id = id;
                    mesh.userData.area = 'fill';
                    mesh.visible = visible;
                    this.shapeGroup.userData.svgMeshesById[id].push(mesh);
                    this.shapeGroup.add(mesh);
                    meshes.push(mesh);
                } else {
                    geometry.dispose();
                }
            }

            createVectorMaterial({
                fill: new Vector4(color.r, color.g, color.b, (path.userData.style.fillOpacity ?? 1) * this.opacity),
            }).then((material) => {
                if (generateUuid != null && this.generateSvgMeshesUuid !== generateUuid) {
                    material.dispose();
                } else {
                    assignMaterialBlendingMode(material, this.blendingModeOverride ?? this.blendingMode);
                    for (const mesh of meshes) {
                        mesh.material = material;
                    }
                }
                markRenderDirty();
            });
        }
        createStroke:
        if (path.userData.style.stroke && path.userData.style.stroke != 'none' && path.userData.style.strokeWidth > 0) {
            const shapes = createPathStrokeShapes(path, {
                lineCap: path.userData.style.strokeLineCap,
                lineJoin: path.userData.style.strokeLineJoin,
                miterLimit: path.userData.style.strokeMiterLimit,
                width: path.userData.style.strokeWidth,
                closed: nodeName !== 'polyline'
                    && nodeName !== 'line'
                    && nodeName !== 'path',
            });
            if (shapes.length === 0) break createStroke;

            const color = new Color(path.userData.style.stroke);
            if (!this.shapeGroup) return;

            const meshes: Mesh[] = [];
            for (const shape of shapes) {
                const geometry = new ShapeGeometry(shape);
                const mesh = new Mesh(geometry, undefined);
                mesh.renderOrder = renderOrder + 0.000001;
                if (id && this.shapeGroup.userData.svgMeshesById[id]) {
                    mesh.userData.id = id;
                    mesh.userData.area = 'stroke';
                    this.shapeGroup.userData.svgMeshesById[id]?.push(mesh);
                    this.shapeGroup.add(mesh);
                    meshes.push(mesh);
                } else {
                    geometry.dispose();
                }
            }

            createVectorMaterial({
                fill: new Vector4(color.r, color.g, color.b, (path.userData.style.strokeOpacity ?? 1) * this.opacity),
            }).then((material) => {
                if (generateUuid != null && this.generateSvgMeshesUuid !== generateUuid) {
                    material.dispose();
                } else {
                    assignMaterialBlendingMode(material, this.blendingModeOverride ?? this.blendingMode);
                    for (const mesh of meshes) {
                        mesh.material = material;
                    }
                }
                markRenderDirty();
            });
        }
    }

    disposeSvgMeshes() {
        for (let i = this.createdShapeGroups.length - 1; i >= 0; i--) {
            const shapeGroup = this.createdShapeGroups[i];
            if (this.generateSvgMeshesUuid !== shapeGroup.userData.generateUuid) {
                shapeGroup.userData.scene?.remove(shapeGroup);
                for (const child of shapeGroup.children) {
                    if (child instanceof Mesh) {
                        child.geometry?.dispose();
                        child.geometry = undefined;
                        disposeVectorMaterial(child.material);
                        child.material = undefined;
                    }
                }
                this.createdShapeGroups.splice(i, 1);
                shapeGroup.userData.svgMeshesById = {};
            }
        }
    }

    reorder(order: number) {
        if (this.plane) {
            this.plane.renderOrder = order + 0.1;
        }
        if (this.shapeGroup) {
            this.shapeGroup.renderOrder = order + 0.1;
            for (const id of Object.keys(this.shapeGroup.userData.svgMeshesById)) {
                for (const mesh of this.shapeGroup.userData.svgMeshesById[id]) {
                    const originalSuborder = ((mesh.renderOrder * 10) - Math.floor(mesh.renderOrder * 10)) / 10;
                    mesh.renderOrder = order + 0.1 + originalSuborder;
                }
            }
        }
    }

    async waitForRasterReadiness() {
        if (this.plane && !this.shapeGroup && this.sourceTexture) return;
        await new Promise<void>((resolve) => {
            const intervalHandle = setInterval(() => {
                if (this.plane && !this.shapeGroup && this.sourceTexture) {
                    clearTimeout(timeoutHandle);
                    resolve();
                }
            }, 50);
            const timeoutHandle = setTimeout(() => {
                clearInterval(intervalHandle);
                resolve();
            }, 500);
        });
    }

    getLayerWidth() {
        return this.width;
    }

    getLayerHeight() {
        return this.height;
    }

    getTexture() {
        return Promise.resolve(this.sourceTexture ?? null);
    }

    getTransform() {
        return this.plane?.matrix ?? new Matrix4();
    }

    setDraftTexture(texture?: Texture<any>) {
        // TODO
    }

    swapScene(scene: Scene) {
        if (!this.plane) return;
        this.scene?.remove(this.plane);
        if (this.shapeGroup) {
            this.scene?.remove(this.shapeGroup);
            scene.add(this.shapeGroup);
            this.shapeGroup.userData.scene = scene;
        } else {
            scene.add(this.plane);
        }
        this.scene = scene;
    }

    overrideBlendingMode(blendingMode?: WorkingFileLayerBlendingMode) {
        this.blendingModeOverride = blendingMode;
        const material = this.materials[this.materials.length - 1];
        if (!material) return;
        if (blendingMode != null) {
            assignMaterialBlendingMode(material, blendingMode);
        } else {
            assignMaterialBlendingMode(material, this.blendingMode);
        }
    }

    async overrideFilters(filters?: Array<Webgl2RendererCanvasFilter | null>) {
        this.filtersOverride = filters;
        await this.scheduleMaterialUpdate('destroyAndCreate');
    }

    overrideFilterParams(filterIndex: number, params?: Record<string, any> | null) {
        if (params === null) {
            this.filtersOverride = this.filters?.map((filter, otherIndex) => {
                return filterIndex === otherIndex ? null : filter;
            });
            this.scheduleMaterialUpdate('destroyAndCreate');
            return;
        } else if (this.filtersOverride) {
            this.filtersOverride = undefined;
            this.scheduleMaterialUpdate('destroyAndCreate');
        }

        let needsDestroyAndCreate = false;

        if (this.filters[filterIndex]) {
            if (params != null) {
                this.filters[filterIndex].overrideParams = params;
                this.filters[filterIndex].overrideDisabled = false;
            } else if (params === undefined) {
                if (this.filters[filterIndex].overrideDisabled != null) {
                    needsDestroyAndCreate = true;
                }
                delete this.filters[filterIndex].overrideParams;
                delete this.filters[filterIndex].overrideDisabled;
            }
        }

        if (this.materials.length === 0) return;

        this.disposeOverrideFilterParamTextures();

        const { defines, uniforms, textures } = createLayerShaderUniformsAndDefines(
            this.sourceTexture?.width ?? 1,
            this.sourceTexture?.height ?? 1,
            this.filters,
        );
        this.overrideFilterParamTextures = textures;

        for (const material of this.materials) {
            for (const defineName in defines) {
                if (material.defines[defineName] !== defines[defineName]) {
                    material.defines[defineName] = defines[defineName];
                    needsDestroyAndCreate = true;
                }
            }
            for (const uniformName in uniforms) {
                material.uniforms[uniformName] = uniforms[uniformName];
            }
            material.uniformsNeedUpdate = true;
        }

        if (needsDestroyAndCreate) {
            this.scheduleMaterialUpdate('destroyAndCreate');
        }

        markRenderDirty();
    }

    disposeOverrideFilterParamTextures() {
        for (const texture of this.overrideFilterParamTextures) {
            texture.dispose();
        }
        this.overrideFilterParamTextures = [];
    }

    overrideVisibility(visible?: boolean) {
        this.visibleOverride = visible;
        this.updateVisible(this.visible);
    }

    readBufferTextureUpdate(texture?: Texture) {
        // if (!this.materials[this.materials.length - 1]?.uniforms?.dstTexture) return;
        // this.materials[this.materials.length - 1].uniforms.dstTexture.value = texture;
        // this.materials[this.materials.length - 1].uniformsNeedUpdate = true;
    }

    detach() {
        const backend = getWebgl2RendererBackend();
        backend.removeMeshController(this.id);

        messageBus.off('renderer.pass.readBufferTextureUpdate', this.readBufferTextureUpdate);

        this.generateSvgMeshesUuid = null;

        this.planeGeometry?.dispose();
        this.planeGeometry = undefined;

        if (this.plane) {
            this.scene?.remove(this.plane);
        }
        this.plane = undefined;

        this.disposeSvgMeshes();

        if (this.materials.length > 0) {
            disposeRasterMaterials(this.materials);
            this.materials = [];
        }

        this.disposeSourceTexture();

        this.scene = undefined;
    }

    disposeSourceTexture() {
        if (this.sourceTexture) {
            if (this.sourceTexture.userData.shouldDisposeBitmap) {
                this.sourceTexture.image?.close();
            }
            this.sourceTexture.dispose();
            this.sourceTexture = undefined;
        }
    }

}