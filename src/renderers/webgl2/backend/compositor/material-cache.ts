import blendingModesSetupFragmentShader from '@/renderers/webgl2/layers/base/shader/blending-modes.setup.frag';
import brushCompositorVertexShader from './shader/brush-compositor.vert';
import brushCompositorFragmentShader from './shader/brush-compositor.frag';
import brushStrokeVertexShader from './shader/brush-stroke.vert';
import brushStrokeFragmentShader from './shader/brush-stroke.frag';
import copyTileVertexShader from './shader/copy-tile.vert';
import copyTileFragmentShader from './shader/copy-tile.frag';
import sampleBrushColorVertexShader from './shader/sample-brush-color.vert';
import sampleBrushColorFragmentShader from './shader/sample-brush-color.frag';

import { ShaderMaterial } from 'three/src/materials/ShaderMaterial';

import { isSrgbRenderTargetSupported } from '@/lib/feature-detection/srgb-render-target';

export class MaterialCache {

    private brushCompositorMaterial: ShaderMaterial | null = null;
    private brushCompositorMaterialUsers: number = 0;

    private brushStrokeMaterial: ShaderMaterial | null = null;
    private brushStrokeMaterialUsers: number = 0;

    private copyTileMaterial: ShaderMaterial | null = null;
    private copyTileMaterialUsers: number = 0;

    private sampleBrushColorMaterial: ShaderMaterial | null = null;
    private sampleBrushColorMaterialUsers: number = 0;

    public createBrushCompositorMaterial() {
        if (!this.brushCompositorMaterial) {
            this.brushCompositorMaterial = new ShaderMaterial({
                defines: {
                    cBrushDrawMode: 0,
                    cLayerBlendingMode: 0,
                    cSelectionMaskEnabled: 0,
                    cConvertSrcToLinearSrgb: isSrgbRenderTargetSupported() ? 1 : 0,
                },
                uniforms: {
                    srcMap: { value: undefined },
                    dstMap: { value: undefined },
                    refMap: { value: undefined },
                    selectionMaskMap: { value: undefined },
                    dstOffsetAndSize: { value: undefined },
                    refOffsetAndSize: { value: undefined },
                    brushAlphaConcentrationExtra: { value: undefined },
                    selectionMaskTransform: { value: undefined },
                },
                vertexShader: brushCompositorVertexShader,
                fragmentShader: blendingModesSetupFragmentShader + '\n' + brushCompositorFragmentShader,
                depthTest: false,
                depthWrite: false,
                transparent: true,
                premultipliedAlpha: true,
            });
        }
        this.brushCompositorMaterialUsers++;
        return this.brushCompositorMaterial;
    }

    public releaseBrushCompositorMaterial() {
        this.brushCompositorMaterialUsers--;
        if (this.brushCompositorMaterialUsers < 0) {
            this.brushCompositorMaterialUsers = 0;
        }
    }

    public createBrushStrokeMaterial() {
        if (!this.brushStrokeMaterial) {
            this.brushStrokeMaterial = new ShaderMaterial({
                defines: {
                    cBrushShape: 0,
                },
                uniforms: {
                    brushStrokeMap: { value: undefined },
                    brushColorMap: { value: undefined },
                    tileOffsetAndSize: { value: undefined },
                    brushTransform: { value: undefined },
                    brushHardness: { value: undefined },
                },
                vertexShader: brushStrokeVertexShader,
                fragmentShader: brushStrokeFragmentShader,
                depthTest: false,
                depthWrite: false,
                transparent: true,
                premultipliedAlpha: true,
            });
        }
        this.brushStrokeMaterialUsers++;
        return this.brushStrokeMaterial;
    }

    public releaseBrushStrokeMaterial() {
        this.brushStrokeMaterialUsers--;
        if (this.brushStrokeMaterialUsers < 0) {
            this.brushStrokeMaterialUsers = 0;
        }
    }

    public createCopyTileMaterial() {
        if (!this.copyTileMaterial) {
            this.copyTileMaterial = new ShaderMaterial({
                uniforms: {
                    map: { value: undefined },
                    tileOffsetAndSize: { value: undefined },
                    convertSrgbToLinear: { value: undefined },
                },
                vertexShader: copyTileVertexShader,
                fragmentShader: copyTileFragmentShader,
                depthTest: false,
                depthWrite: false,
                transparent: true,
                premultipliedAlpha: true,
            });
        }
        this.copyTileMaterialUsers++;
        return this.copyTileMaterial;
    }

    public releaseCopyTileMaterial() {
        this.copyTileMaterialUsers--;
        if (this.copyTileMaterialUsers < 0) {
            this.copyTileMaterialUsers = 0;
        }
    }

    public createSampleBrushColorMaterial() {
        if (!this.sampleBrushColorMaterial) {
            this.sampleBrushColorMaterial = new ShaderMaterial({
                defines: {
                    cConvertSrcToSrgb: isSrgbRenderTargetSupported() ? 0 : 1,
                },
                uniforms: {
                    sampleMap: { value: undefined },
                    previousColorMap: { value: undefined },
                    tileOffsetAndSize: { value: undefined },
                    brushColor: { value: undefined },
                    brushBlendingPersistenceBearingConcentration: { value: undefined },
                },
                vertexShader: sampleBrushColorVertexShader,
                fragmentShader: sampleBrushColorFragmentShader,
                depthTest: false,
                depthWrite: false,
                transparent: true,
                premultipliedAlpha: true,
            });
        }
        this.sampleBrushColorMaterialUsers++;
        return this.sampleBrushColorMaterial;
    }

    public releaseSampleBrushColorMaterial() {
        this.sampleBrushColorMaterialUsers--;
        if (this.sampleBrushColorMaterialUsers < 0) {
            this.sampleBrushColorMaterialUsers = 0;
        }
    }

    public disposeUnusedMaterials() {
        if (this.brushCompositorMaterialUsers === 0) {
            this.brushCompositorMaterial?.dispose();
            this.brushCompositorMaterial = null;
        }
        if (this.brushStrokeMaterialUsers === 0) {
            this.brushStrokeMaterial?.dispose();
            this.brushStrokeMaterial = null;
        }
        if (this.copyTileMaterialUsers === 0) {
            this.copyTileMaterial?.dispose();
            this.copyTileMaterial = null;
        }
        if (this.sampleBrushColorMaterialUsers === 0) {
            this.sampleBrushColorMaterial?.dispose();
            this.sampleBrushColorMaterial = null;
        }
    }

}
