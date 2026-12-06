import { Color } from 'three/src/math/Color';
import { ShaderMaterial } from 'three/src/materials/ShaderMaterial';
import { WebGLRenderTarget } from 'three/src/renderers/WebGLRenderTarget';
import { CopyShader } from './copy-shader';
import { Pass, FullScreenQuad } from './pass';
import { messageBus } from '@/renderers/webgl2/backend';
import { UnsignedByteType, HalfFloatType, RGBAFormat } from 'three/src/constants';

import type { Camera, Material, Scene, WebGLRenderer } from 'three';

export class RenderPass extends Pass {

    private _oldClearColor!: Color;
    private _previousPassMaterial!: ShaderMaterial;
    private _previousPassQuad!: FullScreenQuad;

    public scene!: Scene;
    public camera!: Camera;
    public overrideMaterial?: Material;
    public clearColor?: Color;
    public clearAlpha?: number;
    public clearDepth: boolean;
    public isFirstPass: boolean = false;
    public isHalfFloat: boolean | undefined = undefined;

    constructor(scene: Scene, camera: Camera, overrideMaterial?: Material, clearColor?: Color, clearAlpha?: number) {

        super();

        this.scene = scene;
        this.camera = camera;

        this.overrideMaterial = overrideMaterial;

        this.clearColor = clearColor;
        this.clearAlpha = (clearAlpha !== undefined) ? clearAlpha : 0;

        this.clear = true;
        this.clearDepth = false;
        this.needsSwap = true;

        this._oldClearColor = new Color();
        this._previousPassMaterial = new ShaderMaterial({
            uniforms: CopyShader.uniforms,
            vertexShader: CopyShader.vertexShader,
            fragmentShader: CopyShader.fragmentShader,
        });
        this._previousPassQuad = new FullScreenQuad(this._previousPassMaterial);
    }

    render(renderer: WebGLRenderer, writeBuffer: WebGLRenderTarget, readBuffer: WebGLRenderTarget, deltaTime?: number, maskActive?: boolean) {

        const oldAutoClear = renderer.autoClear;
        renderer.autoClear = false;

        let oldClearAlpha, oldOverrideMaterial;

        if (this.overrideMaterial !== undefined) {
            oldOverrideMaterial = this.scene.overrideMaterial;
            this.scene.overrideMaterial = this.overrideMaterial;
        }

        if (this.clearColor) {
            renderer.getClearColor(this._oldClearColor);
            oldClearAlpha = renderer.getClearAlpha();

            renderer.setClearColor(this.clearColor, this.clearAlpha);
        }

        if (this.clearDepth) {
            renderer.clearDepth();
        }

        renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);

        // TODO: Avoid using autoClear properties, see https://github.com/mrdoob/three.js/pull/15571#issuecomment-465669600
        if (this.clear) {
            renderer.clear(renderer.autoClearColor, renderer.autoClearDepth, renderer.autoClearStencil);
        }

        if (!this.isFirstPass) {
            if (this.scene.userData.writeToGroupMeshController) {
                const writeToMeshController = this.scene.userData.writeToGroupMeshController;

                // Create another render target if we don't already have it.
                if (
                    !writeToMeshController.previousPassRenderTarget
                    || writeToMeshController.previousPassRenderTarget?.width !== readBuffer.width
                    || writeToMeshController.previousPassRenderTarget?.height !== readBuffer.height
                ) {
                    if (this.isHalfFloat == null) {
                        const gl = renderer.getContext();
                        this.isHalfFloat = !!(renderer.capabilities.isWebGL2 || gl.getExtension('OES_texture_half_float'));
                    }
                    writeToMeshController.previousPassRenderTarget?.dispose();
                    writeToMeshController.previousPassRenderTarget = new WebGLRenderTarget(readBuffer.width, writeBuffer.height, {
                        format: RGBAFormat,
                        type: this.isHalfFloat ? HalfFloatType : UnsignedByteType,
                        depthBuffer: false,
                        stencilBuffer: false,
                    });
                }

                // Store the rendered image up to this point on previousPassRenderTarget.
                // It will be retrieved in a later pass when the group is fully drawn.
                this._previousPassMaterial.uniforms.tDiffuse.value = readBuffer.texture;
                this._previousPassMaterial.needsUpdate = true;
                const previousTarget = renderer.getRenderTarget();
                renderer.setRenderTarget(writeToMeshController.previousPassRenderTarget);
                this._previousPassQuad.render(renderer);
                renderer.setRenderTarget(previousTarget);

                // Start with a fresh transparent background for the group.
                messageBus.emit('renderer.pass.readBufferTextureUpdate', undefined);
            } else {
                // Give the next layer's shader a reference to the image from the previous pass.
                // This allows blend modes to do more complex blending math than regular GLSL alpha blending allows.
                messageBus.emit('renderer.pass.readBufferTextureUpdate', readBuffer.texture);

                // Render the previous pass to the writeBuffer. This is for the areas the new pass's scene doesn't cover up.
                if (!this.scene.userData.readFromGroupMeshController) {
                    this._previousPassMaterial.uniforms.tDiffuse.value = readBuffer.texture;
                    this._previousPassMaterial.needsUpdate = true;
                    this._previousPassQuad.render(renderer);
                }
            }
        } else {
            messageBus.emit('renderer.pass.readBufferTextureUpdate', undefined);
        }

        renderer.render(this.scene, this.camera);

        if (this.clearColor) {
            renderer.setClearColor(this._oldClearColor, oldClearAlpha);
        }

        if (this.overrideMaterial !== undefined) {
            this.scene.overrideMaterial = oldOverrideMaterial ?? null;
        }

        renderer.autoClear = oldAutoClear;
    }

    dispose() {
        this._previousPassMaterial?.dispose();
        this._previousPassQuad?.dispose();
    }

}
