/**
 * A device has been discovered, Galaxy Tab S8+, which corrupts pixels when
 * rendering to a render target configured with sRGB color space (instead of linear).
 *
 * This affects the brush tool. The alternative is to bypass the hardware sRGB -> linear
 * conversion when uploading a texture, and handle the conversion in shader instead.
 * The problem with this approach is it can produce incorrect colors with linear interpolation,
 * but that is a **less** problematic issue than seeing horrible discolored pixels created
 * when drawing.
 */

let isSupported: boolean | null = null;

function createShader(gl: WebGL2RenderingContext, type: number, source: string) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    return gl.getShaderParameter(shader, gl.COMPILE_STATUS) ? shader : null;
};

export function isSrgbRenderTargetSupported(): boolean {
    if (isSupported != null) return isSupported;

    isSupported = (() => {
        const canvas = document.createElement('canvas');
        const gl = canvas?.getContext('webgl2', { antialias: false });
        if (!gl) return false;

        const size = 4;
        const expected = [150, 177, 55];

        const vertex = createShader(gl, gl.VERTEX_SHADER, `#version 300 es
            in vec2 position;
            out vec2 uv;
            void main() {
            uv = position * 0.5 + 0.5;
            gl_Position = vec4(position, 0.0, 1.0);
            }`);

        const fragment = createShader(gl, gl.FRAGMENT_SHADER, `#version 300 es
            precision highp float;
            uniform sampler2D image;
            in vec2 uv;
            out vec4 outColor;
            void main() {
            outColor = texture(image, uv);
            }`);

        if (!vertex || !fragment) return false;

        const program = gl.createProgram();
        gl.attachShader(program, vertex);
        gl.attachShader(program, fragment);
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return false;

        const initial = new Uint8Array(size * size * 4);
        for (let i = 0; i < initial.length; i += 4) {
            initial.set([150, 177, 55, 255], i);
        }

        const source = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, source);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texImage2D(
            gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8,
            size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, initial,
        );

        const target = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, target);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texImage2D(
            gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8,
            size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, null,
        );

        const framebuffer = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
        gl.framebufferTexture2D(
            gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0,
            gl.TEXTURE_2D, target, 0,
        );
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
            return false;
        }

        const buffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(
            gl.ARRAY_BUFFER,
            new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
            gl.STATIC_DRAW,
        );

        gl.viewport(0, 0, size, size);
        gl.useProgram(program);

        const position = gl.getAttribLocation(program, 'position');
        gl.enableVertexAttribArray(position);
        gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
        gl.uniform1i(gl.getUniformLocation(program, 'image'), 0);

        const readback = new Uint8Array(size * size * 4);

        for (let pass = 0; pass < 10; pass++) {
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, source);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
            gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, readback);

            if (pass < 9) {
                gl.bindTexture(gl.TEXTURE_2D, source);
                gl.texSubImage2D(
                    gl.TEXTURE_2D, 0, 0, 0, size, size,
                    gl.RGBA, gl.UNSIGNED_BYTE, readback,
                );
            }
        }

        for (let i = 0; i < readback.length; i += 4) {
            if (
                readback[i] !== expected[0] ||
                readback[i + 1] !== expected[1] ||
                readback[i + 2] !== expected[2]
            ) {
                return false;
            }
        }

        return true;
    })();
    return isSupported;
}
