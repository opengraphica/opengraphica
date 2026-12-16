/**
 * This file constructs the necessary assets to render a text layer.
 * It can run in the main thread or a worker.
 */

import { Matrix4 } from 'three/src/math/Matrix4';
import { Mesh } from 'three/src/objects/Mesh';
import { Object3D } from 'three/src/core/Object3D';
import { Texture } from 'three/src/textures/Texture';

import { textMetaDefaults } from '@/lib/text-common';
import {
    getUnloadedFontFamilies, loadFontFamilies, calculateTextPlacement
} from '@/lib/text-render';

import { getWebgl2RendererBackend, markRenderDirty, Webgl2RendererBackend } from '@/renderers/webgl2/backend';
import { messageBus } from '@/renderers/webgl2/backend/message-bus';
import { createCanvasFiltersFromLayerConfig, createLayerShaderUniformsAndDefines } from '../base/material';
import { assignMaterialBlendingMode } from '../base/blending-mode';
import { createTextMaterial, updateTextMaterial, disposeTextMaterial } from './material';
import { LetterMeshCache } from './letter-mesh-cache';

import type { Scene, ShaderMaterial } from 'three';
import type {
    Webgl2RendererCanvasFilter, Webgl2RendererMeshController,
    WorkingFileLayerBlendingMode, WorkingFileTextLayer, WorkingFileLayerFilter
} from '@/types';

export class TextLayerMeshController implements Webgl2RendererMeshController {
    backend: Webgl2RendererBackend | undefined;

    letterMeshCache: LetterMeshCache | undefined;
    material: InstanceType<typeof ShaderMaterial> | undefined;
    scene: InstanceType<typeof Scene> | undefined;
    sourceTexture: InstanceType<typeof Texture<any>> | undefined;
    textGroup: InstanceType<typeof Object3D> | undefined;

    id: number = -1;
    blendingMode: WorkingFileLayerBlendingMode = 'normal';
    blendingModeOverride: WorkingFileLayerBlendingMode | undefined = undefined;
    data: WorkingFileTextLayer['data'] | undefined = undefined;
    filters: Array<Webgl2RendererCanvasFilter | null> = [];
    filtersOverride: Array<Webgl2RendererCanvasFilter | null> | undefined = undefined;
    height: number = 0;
    lock: number = 0;
    opacity: number = 1;
    order: number = 0;
    visible: boolean = true;
    visibleOverride: boolean | undefined = undefined;
    width: number = 0;

    materialUpdates: Array<'destroyAndCreate' | 'update'> = [];
    regenerateThumbnailTimeoutHandle: number | undefined;
    waitingToLoadFontFamilies: string[] = [];
    overrideFilterParamTextures: Texture<any>[] = [];

    letterMeshes: InstanceType<typeof Mesh>[] = [];

    attach(id: number) {
        this.id = id;
        this.backend = getWebgl2RendererBackend();
        this.backend.addMeshController(id, this);
        this.scene = this.backend.scene;
        this.textGroup = new Object3D();
        this.textGroup.matrixAutoUpdate = false;
        this.letterMeshCache = new LetterMeshCache(this.textGroup);

        this.readBufferTextureUpdate = this.readBufferTextureUpdate.bind(this);
        messageBus.on('renderer.pass.readBufferTextureUpdate', this.readBufferTextureUpdate);
        this.setFontFetchDefinitions = this.setFontFetchDefinitions.bind(this);
        messageBus.on('backend.setFontFetchDefinitions', this.setFontFetchDefinitions);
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
                    if (this.material) {
                        await disposeTextMaterial(this.material);
                    }
                }
                if (!this.material || updateType === 'destroyAndCreate') {
                    this.material = await createTextMaterial({
                        canvasFilters: this.filtersOverride ?? this.filters,
                        opacity: this.opacity,
                    });
                    assignMaterialBlendingMode(this.material, this.blendingModeOverride ?? this.blendingMode);
                    this.letterMeshCache?.setMaterial(this.material);
                } else {
                    await updateTextMaterial(this.material, {
                        opacity: this.opacity,
                    });
                    this.letterMeshCache?.updateFromMaterial(this.material);
                }
                this.materialUpdates.pop();
                if (this.materialUpdates.length < 1) {
                    markRenderDirty();
                    this.queueRegenerateThumbnail();
                }
            }
        }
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

    async updateData(data: WorkingFileTextLayer['data']) {
        this.data = data;
        this.waitingToLoadFontFamilies = getUnloadedFontFamilies(data).filter((familyName) => {
            return !!this.backend?.fontFetchDefinitions[familyName];
        });
        this.loadFontFamilies();
        this.regenerateFromData();
    }

    async setFontFetchDefinitions() {
        if (this.data) {
            this.updateData(this.data);
        }
    }

    regenerateFromData() {
        const data = this.data;
        if (!data) return;

        const isHorizontal = ['ltr', 'rtl'].includes(data.lineDirection);

        if (data.boundary !== 'dynamic' && ((isHorizontal && this.width === 0) || (!isHorizontal && this.height === 0))) return;

        const wrapSize = isHorizontal ? this.width : this.height;
        const { lines, lineDirectionSize, wrapDirection, wrapDirectionSize } = calculateTextPlacement(data, { wrapSize });
        const wrapSign = ['ltr', 'ttb'].includes(wrapDirection) ? 1 : -1;
        const wrapOffsetStart = wrapSign > 0 ? 0 : wrapDirectionSize;

        const width = isHorizontal ? data.boundary === 'box' ? this.width : lineDirectionSize : wrapDirectionSize;
        const height = isHorizontal ? wrapDirectionSize : data.boundary === 'box' ? this.height : lineDirectionSize;
        if (this.width !== width || this.height !== height) {
            this.width = width;
            this.height = height;
            messageBus.emit('layer.text.notifySizeUpdate', { id: this.id, width, height });
        }

        for (const mesh of this.letterMeshes) {
            this.textGroup?.remove(mesh);
            mesh.geometry?.dispose();
            (mesh.material as ShaderMaterial)?.dispose();
        }
        this.letterMeshes = [];

        if (isHorizontal) {
            for (const line of lines) {
                const wrapOffsetLine = wrapSign > 0 ? 0 : -(line.heightAboveBaseline + line.heightBelowBaseline);
                for (const { glyph, meta, advanceOffset, documentCharacterIndex, drawOffset, fontName, fontSize, isFallbackFont } of line.glyphs) {
                    this.letterMeshCache?.addLetter(
                        glyph,
                        fontName,
                        isFallbackFont,
                        line.documentLineIndex,
                        documentCharacterIndex,
                        line.lineStartOffset + drawOffset.x + advanceOffset,
                        wrapOffsetStart + wrapOffsetLine + (line.wrapOffset * wrapSign) + drawOffset.y + line.heightAboveBaseline,
                        fontSize,
                        meta.fillColor?.style ?? textMetaDefaults.fillColor.style,
                        meta.strokeColor?.style ?? textMetaDefaults.strokeColor.style,
                        meta.strokeSize ?? textMetaDefaults.strokeSize,
                        meta.strokeJoinType ?? textMetaDefaults.strokeJoinType,
                    );
                }
            }
        } else {
            for (const line of lines) {
                const wrapOffsetLine = wrapSign > 0 ? 0 : -line.largestCharacterWidth;
                for (const { glyph, meta, advanceOffset, documentCharacterIndex, drawOffset, fontName, characterWidth, fontSize, isFallbackFont } of line.glyphs) {
                    this.letterMeshCache?.addLetter(
                        glyph,
                        fontName,
                        isFallbackFont,
                        line.documentLineIndex,
                        documentCharacterIndex,
                        wrapOffsetStart + wrapOffsetLine + (line.wrapOffset * wrapSign) + drawOffset.x + (line.largestCharacterWidth / 2.0) - (characterWidth / 2.0),
                        line.lineStartOffset + drawOffset.y + advanceOffset,
                        fontSize,
                        meta.fillColor?.style ?? textMetaDefaults.fillColor.style,
                        meta.strokeColor?.style ?? textMetaDefaults.strokeColor.style,
                        meta.strokeSize ?? textMetaDefaults.strokeSize,
                        meta.strokeJoinType ?? textMetaDefaults.strokeJoinType,
                    );
                }
            }
        }

        this.letterMeshCache?.finalize();

        markRenderDirty();
    }

    async updateFilters(filters: WorkingFileLayerFilter[]) {
        this.filters = await createCanvasFiltersFromLayerConfig(filters);
        await this.scheduleMaterialUpdate('destroyAndCreate');
    }

    updateName(name: string) {
        if (this.textGroup) {
            this.textGroup.name = name;
        }
    }

    updateSize(width: number, height: number) {
        this.width = width;
        this.height = height;
        this.regenerateFromData();
    }

    updateTransform(transform: Float64Array) {
        this.textGroup?.matrix.set(
            transform[0], transform[1], transform[2], transform[3],
            transform[4], transform[5], transform[6], transform[7],
            transform[8], transform[9], transform[10], transform[11],
            transform[12], transform[13], transform[14], transform[15],
        );
        markRenderDirty();
    }

    updateVisible(visible: boolean) {
        this.visible = visible;
        const oldVisibility = this.textGroup?.visible;
        if (this.textGroup) {
            this.textGroup.visible = this.visibleOverride ?? this.visible;
        }
        if (this.textGroup?.visible !== oldVisibility) {
            markRenderDirty();
        }
    }

    reorder(order: number) {
        this.order = order;
        if (this.textGroup) {
            this.textGroup.renderOrder = order + 0.1;
        }
        this.letterMeshCache?.reorder(order);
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
        return this.textGroup?.matrix ?? new Matrix4();
    }

    setDraftTexture(texture?: Texture<any>) {
        // TODO
    }

    swapScene(scene: Scene) {
        if (!this.textGroup) return;
        this.scene?.remove(this.textGroup);
        scene.add(this.textGroup);
        this.scene = scene;
    }

    overrideBlendingMode(blendingMode?: WorkingFileLayerBlendingMode) {
        this.blendingModeOverride = blendingMode;
        if (!this.material) return;
        if (blendingMode != null) {
            assignMaterialBlendingMode(this.material, blendingMode);
        } else {
            assignMaterialBlendingMode(this.material, this.blendingMode);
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

        if (!this.material) return;

        this.disposeOverrideFilterParamTextures();

        const { defines, uniforms, textures } = createLayerShaderUniformsAndDefines(
            this.sourceTexture?.width ?? 1,
            this.sourceTexture?.height ?? 1,
            this.filters,
        );
        this.overrideFilterParamTextures = textures;

        for (const defineName in defines) {
            if (this.material.defines[defineName] !== defines[defineName]) {
                this.material.defines[defineName] = defines[defineName];
                needsDestroyAndCreate = true;
            }
        }
        for (const uniformName in uniforms) {
            this.material.uniforms[uniformName] = uniforms[uniformName];
        }
        this.material.uniformsNeedUpdate = true;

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

    async loadFontFamilies() {
        const hadUnloadedFont = await loadFontFamilies(this.waitingToLoadFontFamilies);
        if (hadUnloadedFont && this.data) {
            this.updateData(this.data);
            messageBus.emit('layer.text.notifyFontLoaded');
        }
    }

    readBufferTextureUpdate(texture?: Texture) {
        if (!this.material?.uniforms?.dstTexture) return;
        this.material.uniforms.dstTexture.value = texture;
        this.material.uniformsNeedUpdate = true;
    }

    detach() {
        const backend = getWebgl2RendererBackend();
        backend.removeMeshController(this.id);

        messageBus.off('renderer.pass.readBufferTextureUpdate', this.readBufferTextureUpdate);

        for (const mesh of this.letterMeshes) {
            mesh.geometry?.dispose();
            (mesh.material as ShaderMaterial)?.dispose();
        }

        this.letterMeshCache?.dispose();
        this.letterMeshCache = undefined;

        if (this.textGroup) {
            this.scene?.remove(this.textGroup);
        }
        this.textGroup = undefined;

        if (this.material) {
            disposeTextMaterial(this.material);
            this.material = undefined;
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
