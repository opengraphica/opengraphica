import {
    ClampToEdgeWrapping, NearestFilter, RGBAFormat,
    LinearSRGBColorSpace, SRGBColorSpace, UnsignedByteType, HalfFloatType
} from 'three/src/constants';
import { ShaderMaterial } from 'three/src/materials/ShaderMaterial';
import { WebGLRenderTarget } from 'three/src/renderers/WebGLRenderTarget';
import { CopyShader } from '../postprocessing/copy-shader';
import { FullScreenQuad } from '../postprocessing/pass';

import type { WebGLRenderer, RenderTargetOptions } from 'three';

export class ReusableWebGLRenderTarget extends WebGLRenderTarget {
    public bucketKey: string;
    public userData: any;

    constructor(
        bucketKey: string,
        width: number,
        height: number,
        options: RenderTargetOptions,
    ) {
        super(width, height, options);
        this.bucketKey = bucketKey;
    }
}

interface RenderTargetBucket {
    lastUseTs: number;
    used: ReusableWebGLRenderTarget[];
    available: ReusableWebGLRenderTarget[];
}

interface CreateRenderTargetOptions {
    width: number;
    height: number;
    type: RenderTargetOptions['type'];
    internalFormat: RenderTargetOptions['internalFormat'];
    colorSpace: RenderTargetOptions['colorSpace'];
}

export class RenderTargetFactory {
    private renderer!: WebGLRenderer;
    private clearTargetMaterial!: ShaderMaterial;
    private clearTargetQuad!: FullScreenQuad;

    private renderTargetBuckets: Record<string, RenderTargetBucket> = {};
    private isHalfFloat: boolean;

    constructor(renderer: WebGLRenderer) {
        this.renderer = renderer;
        this.clearTargetMaterial = new ShaderMaterial({
            uniforms: CopyShader.uniforms,
            vertexShader: CopyShader.vertexShader,
            fragmentShader: CopyShader.fragmentShader,
        });
        this.clearTargetQuad = new FullScreenQuad(this.clearTargetMaterial);
        const gl = renderer.getContext();
        this.isHalfFloat = !!(renderer.capabilities.isWebGL2 || gl.getExtension('OES_texture_half_float'));
    }

    public estimateBrushTileSize(brushSize: number, textureWidth: number, textureHeight: number) {
        const maxTileSize = 8192;
        const minTileSize = Math.max(64, Math.max(textureWidth, textureHeight) / 8);
        const approxTileCount = Math.ceil(Math.sqrt(brushSize * brushSize) / 1024);
        const estimatedTileSize = Math.max(minTileSize, Math.min(maxTileSize, Math.floor(Math.sqrt((brushSize * brushSize) / approxTileCount))));
        return Math.pow(2, Math.round(Math.log2(estimatedTileSize)));
    }

    public prepareForBrushStroke(brushSize: number, textureWidth: number, textureHeight: number) {
        const tileSize = this.estimateBrushTileSize(brushSize, textureWidth, textureHeight);
        const xCount = Math.max(4, Math.floor(textureWidth / tileSize));
        const yCount = Math.max(4, Math.floor(textureHeight / tileSize));
        for (let x = 0; x < xCount; x++) {
            for (let y = 0; y < yCount; y++) {
                // Destination & output tile
                this.createRenderTarget({
                    width: tileSize,
                    height: tileSize,
                    type: UnsignedByteType,
                    internalFormat: null,
                    colorSpace: SRGBColorSpace,
                }, 16);
                // Brush blend & brush texture
                this.createRenderTarget({
                    width: tileSize,
                    height: tileSize,
                    type: this.isHalfFloat ? HalfFloatType : UnsignedByteType,
                    internalFormat: null,
                    colorSpace: LinearSRGBColorSpace,
                }, 16);
            }
        }
        this.disposeOldRenderTargets();
    }

    public createRenderTarget(options: CreateRenderTargetOptions): ReusableWebGLRenderTarget;
    public createRenderTarget(options: CreateRenderTargetOptions, reserveCount: number): ReusableWebGLRenderTarget | null;
    public createRenderTarget(options: CreateRenderTargetOptions, reserveCount?: number): ReusableWebGLRenderTarget | null {
        const { width, height, type, internalFormat, colorSpace } = options;
        const bucketKey = `${width}_${height}_${type}_${internalFormat}_${colorSpace}`;
        if (!this.renderTargetBuckets[bucketKey]) {
            this.renderTargetBuckets[bucketKey] = {
                lastUseTs: 0,
                used: [],
                available: [],
            };
        }
        this.renderTargetBuckets[bucketKey].lastUseTs = performance.now();

        if (reserveCount != null && this.renderTargetBuckets[bucketKey].available.length >= reserveCount) {
            return null;
        }

        if (reserveCount == null && this.renderTargetBuckets[bucketKey].available.length > 0) {
            const renderTarget = this.renderTargetBuckets[bucketKey].available.pop()!;
            this.renderTargetBuckets[bucketKey].used.push(renderTarget);
            const previousTarget = this.renderer.getRenderTarget();
            this.renderer.setRenderTarget(renderTarget);
            this.clearTargetQuad.render(this.renderer);
            this.renderer.setRenderTarget(previousTarget);
            return renderTarget;
        }

        const renderTarget = new ReusableWebGLRenderTarget(bucketKey, width, height, {
            type,
            minFilter: NearestFilter,
            magFilter: NearestFilter,
            wrapS: ClampToEdgeWrapping,
            wrapT: ClampToEdgeWrapping,
            format: RGBAFormat,
            internalFormat,
            depthBuffer: false,
            colorSpace,
            stencilBuffer: false,
            generateMipmaps: false,
        });
        if (reserveCount == null) {
            this.renderTargetBuckets[bucketKey].used.push(renderTarget);
        } else {
            this.renderTargetBuckets[bucketKey].available.push(renderTarget);
        }
        return renderTarget;
    }

    public disposeOldRenderTargets() {
        const now = performance.now();
        for (const bucketKey in this.renderTargetBuckets) {
            const bucket = this.renderTargetBuckets[bucketKey];
            if (bucket.used.length === 0 && bucket.lastUseTs < now - 10000) {
                for (const renderTarget of bucket.available) {
                    renderTarget.dispose();
                }
                bucket.available = [];
            }
            if (bucket.used.length === 0 && bucket.available.length === 0) {
                delete this.renderTargetBuckets[bucketKey];
            }
        }
    }

    public disposeUnusedRenderTargets() {
        for (const bucketKey in this.renderTargetBuckets) {
            const bucket = this.renderTargetBuckets[bucketKey];
            for (const renderTarget of bucket.available) {
                renderTarget.dispose();
            }
            if (bucket.used.length === 0) {
                delete this.renderTargetBuckets[bucketKey];
            } else {
                bucket.available = [];
            }
        }
    }

    public releaseRenderTarget(renderTarget?: ReusableWebGLRenderTarget) {
        if (!renderTarget) return;
        const bucket = this.renderTargetBuckets[renderTarget.bucketKey];
        if (bucket) {
            const usedIndex = bucket.used.indexOf(renderTarget);
            if (usedIndex > -1) {
                bucket.used.splice(usedIndex, 1);
            }
            const availableIndex = bucket.available.indexOf(renderTarget);
            if (availableIndex === -1) {
                bucket.available.push(renderTarget);
            }
        } else {
            renderTarget.dispose();
        }
    }

}
