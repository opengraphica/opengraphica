
import { ImagePlaneGeometry } from '@/renderers/webgl2/geometries/image-plane-geometry';
import { OrthographicCamera } from 'three/src/cameras/OrthographicCamera';
import { Matrix4 } from 'three/src/math/Matrix4';
import { Mesh } from 'three/src/objects/Mesh';
import { Scene } from 'three/src/scenes/Scene';
import { Texture } from 'three/src/textures/Texture';
import { Vector4 } from 'three/src/math/Vector4';
import { WebGLRenderTarget } from 'three/src/renderers/WebGLRenderTarget';

import { getWebgl2RendererBackend, markRenderDirty } from '@/renderers/webgl2/backend';
import { createCanvasFiltersFromLayerConfig, createLayerShaderUniformsAndDefines } from '../base/material';
import { messageBus } from '@/renderers/webgl2/backend/message-bus';
import { assignMaterialBlendingMode } from '../base/blending-mode';
import { createRasterMaterials, disposeRasterMaterials, updateRasterMaterials } from '../raster/material';

import type { ShaderMaterial } from 'three';
import type {
    RGBAColor, Webgl2RendererCanvasFilter, Webgl2RendererMeshController,
    WorkingFileLayerBlendingMode, WorkingFileGradientLayer, WorkingFileLayerFilter
} from '@/types';

export class GroupLayerMeshController implements Webgl2RendererMeshController {

    materials: InstanceType<typeof ShaderMaterial>[] = [];
    plane: InstanceType<typeof Mesh> | undefined;
    prepassPlane: InstanceType<typeof Mesh> | undefined;
    planeGeometry: InstanceType<typeof ImagePlaneGeometry> | undefined;
    scene: InstanceType<typeof Scene> | undefined;
    prepassScene: InstanceType<typeof Scene> | undefined;
    prepassCamera: InstanceType<typeof OrthographicCamera> | undefined;
    sourceTexture: InstanceType<typeof Texture<any>> | undefined;

    // [src/renderers/webgl2/backend/postprocessing/render-pass.ts] writes to this.
    previousPassRenderTarget: InstanceType<typeof WebGLRenderTarget> | undefined;

    id: number = -1;
    blendingMode: WorkingFileLayerBlendingMode = 'normal';
    blendingModeOverride: WorkingFileLayerBlendingMode | undefined = undefined;
    filters: Array<Webgl2RendererCanvasFilter | null> = [];
    filtersOverride: Array<Webgl2RendererCanvasFilter | null> | undefined = undefined;
    height: number = 0;
    lock: number = 0;
    opacity: number = 1;
    visible: boolean = true;
    visibleOverride: boolean | undefined = undefined;
    width: number = 0;

    isHalfFloat: boolean = false;
    materialUpdates: Array<'destroyAndCreate' | 'update'> = [];
    regenerateThumbnailTimeoutHandle: number | undefined;
    overrideFilterParamTextures: Texture<any>[] = [];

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
                        isHalfFloat: this.isHalfFloat,
                        useScreenUv: true,
                    });
                    if (this.materials.length > 1) {
                        this.setupPrepass();
                    }
                    assignMaterialBlendingMode(
                        this.materials[this.materials.length - 1],
                        this.blendingModeOverride ?? this.blendingMode,
                        { handleNormalModeInShader: true },
                    );
                } else {
                    await updateRasterMaterials(this.materials, {
                        srcTexture: this.sourceTexture,
                        canvasFilters: this.filtersOverride ?? this.filters,
                        opacity: this.opacity,
                        isHalfFloat: this.isHalfFloat,
                    });
                }
                for (const material of this.materials) {
                    if (material.defines.cLayerWidth !== this.width || material.defines.cLayerHeight !== this.height) {
                        material.defines.cLayerWidth = this.width;
                        material.defines.cLayerHeight = this.height;
                        material.needsUpdate = true;
                    }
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
        this.prepassCamera.updateProjectionMatrix();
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

    reorder(order: number) {
        if (this.plane) {
            this.plane.renderOrder = order + 0.1;
        }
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
        return new Matrix4();
    }

    getFilterCount() {
        return this.filtersOverride != null ? this.filtersOverride.length : this.filters.length;
    }

    setDraftTexture(texture?: Texture<any>) {
        // NOOP
    }

    swapScene(scene: Scene) {
        if (!this.plane) return;
        this.scene?.remove(this.plane);
        scene.add(this.plane);
        this.scene = scene;
    }

    overrideBlendingMode(blendingMode?: WorkingFileLayerBlendingMode) {
        this.blendingModeOverride = blendingMode;
        const material = this.materials[this.materials.length - 1];
        if (!material) return;
        if (blendingMode != null) {
            assignMaterialBlendingMode(material, blendingMode, { handleNormalModeInShader: true });
        } else {
            assignMaterialBlendingMode(material, this.blendingMode, { handleNormalModeInShader: true });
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
            material.userData.extendedBounds = material.userData.getExtendedBounds(this.filters);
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

    updateBlendingMode(blendingMode: WorkingFileLayerBlendingMode) {
        if (blendingMode !== this.blendingMode) {
            this.blendingMode = blendingMode;
            this.scheduleMaterialUpdate('destroyAndCreate');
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

    updateOpacity(opacity: number) {
        if (opacity !== this.opacity) {
            this.opacity = opacity;
            this.scheduleMaterialUpdate('update');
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
        if (this.prepassPlane) {
            this.prepassPlane.geometry = this.planeGeometry;
        }
        for (const material of this.materials) {
            if (material.defines.cLayerWidth !== this.width || material.defines.cLayerHeight !== this.height) {
                material.defines.cLayerWidth = this.width;
                material.defines.cLayerHeight = this.height;
                material.needsUpdate = true;
            }
        }
        markRenderDirty();
    }

    updateVisible(visible: boolean) {
        this.visible = visible;
        const oldVisibility = this.plane?.visible;
        if (this.plane) {
            this.plane.visible = this.visibleOverride ?? this.visible;
        }
        if (this.plane?.visible !== oldVisibility) {
            markRenderDirty();
        }
    }

    readBufferTextureUpdate(texture?: Texture) {
        if (!this.materials[this.materials.length - 1]?.uniforms?.dstTexture) return;
        this.materials[this.materials.length - 1].uniforms.dstTexture.value = this.previousPassRenderTarget?.texture;
        this.materials[this.materials.length - 1].uniformsNeedUpdate = true;

        // Unlike every other mesh controller, groups render with the previous pass's texture as their source texture,
        // and use an extra stored texture of the pass *before* the previous pass as their destination texture.
        this.sourceTexture = texture;
        for (const material of this.materials) {
            material.uniforms.srcTexture.value = texture;
        }
    }

    detach() {
        const backend = getWebgl2RendererBackend();
        backend.removeMeshController(this.id);

        messageBus.off('renderer.pass.readBufferTextureUpdate', this.readBufferTextureUpdate);

        this.planeGeometry?.dispose();
        this.planeGeometry = undefined;

        if (this.plane) {
            this.scene?.remove(this.plane);
        }
        this.plane = undefined;

        this.prepassScene = undefined;

        if (this.materials.length > 0) {
            disposeRasterMaterials(this.materials);
            this.materials = [];
        }

        this.scene = undefined;

        this.previousPassRenderTarget?.dispose();
        this.previousPassRenderTarget = undefined;
    }


}
