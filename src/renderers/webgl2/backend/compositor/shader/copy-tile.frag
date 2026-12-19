varying vec2 vUv;

uniform sampler2D map;
uniform vec4 tileOffsetAndSize;
uniform bool convertSrgbToLinear;

void main() {
    vec2 baseUv = vec2(tileOffsetAndSize.x, 1.0 - tileOffsetAndSize.y - tileOffsetAndSize.w) + vUv * tileOffsetAndSize.zw;
    vec4 color = texture2D(map, baseUv);

    // This is being done in the shader because devices have been discovered which create artifacting
    // when rendering from SRGB texture -> SRGB render target
    if (convertSrgbToLinear) {
        vec3 calculatedValue = vec3(0.0);
        calculatedValue += step(color.rgb, vec3(0.0031308)) * color.rgb * vec3(12.92);
        calculatedValue += step(vec3(0.0031308), color.rgb) * (pow(color.rgb, vec3(1.0 / 2.4)) * vec3(1.055) - vec3(0.055));
        color.rgb = clamp(calculatedValue, vec3(0.0), vec3(1.0));
    }

    gl_FragColor = color;
}