
// https://ssp.impulsetrain.com/porterduff.html

// vec3 outRgb = src.rgb * src.a + dst.rgb * (1.0 - src.a);
// float outAlpha = src.a + dst.a * (1.0 - src.a);

#define DRAW_MODE_NORMAL 0
#define DRAW_MODE_BLUR 1
#define DRAW_MODE_SHARPEN 2
#define DRAW_MODE_CLONE 3

const int MAX_BLUR_RADIUS = 64;

varying vec2 vUv;

uniform sampler2D srcMap;
uniform sampler2D dstMap;
uniform sampler2D refMap;
uniform sampler2D selectionMaskMap;
uniform vec4 dstOffsetAndSize;
uniform vec4 refOffsetAndSize;
uniform vec4 brushAlphaConcentrationExtra;
uniform mat4 selectionMaskTransform;

vec3 srgbToLinearSrgb(vec3 srgb) {
    vec3 low = srgb / 12.92;
    vec3 high = pow((srgb + vec3(0.055)) / 1.055, vec3(2.4));
    return mix(low, high, step(vec3(0.04045), srgb));
}

vec3 linearSrgbToSrgb(vec3 rgb) {
    vec3 low = rgb * 12.92;
    vec3 high = pow(rgb, vec3(1.0 / 2.4)) * 1.055 - vec3(0.055);
    return clamp(mix(low, high, step(vec3(0.0031308), rgb)), vec3(0.0), vec3(1.0));
}

vec3 rgbToOklab(in vec3 rgb) {
    float L = pow(
        0.41222147079999993 * rgb.r + 0.5363325363 * rgb.g + 0.0514459929 * rgb.b,
        1.0 / 3.0
    );
    float M = pow(
        0.2119034981999999 * rgb.r + 0.6806995450999999 * rgb.g + 0.1073969566 * rgb.b,
        1.0 / 3.0
    );
    float S = pow(
        0.08830246189999998 * rgb.r + 0.2817188376 * rgb.g + 0.6299787005000002 * rgb.b,
        1.0 / 3.0
    );
    return vec3(
        0.2104542553 * L + 0.793617785 * M - 0.0040720468 * S,
        1.9779984951 * L - 2.428592205 * M + 0.4505937099 * S,
        0.0259040371 * L + 0.7827717662 * M - 0.808675766 * S
    );
}

vec3 oklabToRgb(in vec3 lab) {
    float L = pow(
        (lab.x * 0.9999999984505198) + (0.39633779217376786 * lab.y) + (0.2158037580607588 * lab.z),
        3.0
    );
    float M = pow(
        (lab.x * 1.0000000088817608) - (0.10556134232365635 * lab.y) - (0.0638541747717059 * lab.z),
        3.0
    );
    float S = pow(
        (lab.x * 1.0000000546724109) - (0.08948418209496576 * lab.y) - (1.2914855378640917 * lab.z),
        3.0
    );
    return vec3(
        (4.076741661347994 * L) - (3.307711590408193 * M) + (0.230969928729428 * S),
        (-1.2684380040921763 * L) + (2.6097574006633715 * M) - (0.3413193963102197 * S),
        (-0.004196086541837188 * L) - (0.7034186144594493 * M) + (1.7076147009309444 * S)
    );
}

void main() {
    vec2 dstUv = vec2(dstOffsetAndSize.x, 1.0 - dstOffsetAndSize.y - dstOffsetAndSize.w) + vUv * dstOffsetAndSize.zw;
    
#if cSelectionMaskEnabled == 1
    vec2 selectionMaskUv = (selectionMaskTransform * vec4(vUv, 0.0, 1.0)).xy;
    float selectionMaskVisible = step(0.0, selectionMaskUv.x) * step(0.0, selectionMaskUv.y) *
        step(selectionMaskUv.x, 1.0) * step(selectionMaskUv.y, 1.0);
    float selectionMaskMultiplier = texture2D(selectionMaskMap, selectionMaskUv).a * selectionMaskVisible;
#else
    float selectionMaskMultiplier = 1.0;
#endif

    vec4 srcColor = texture2D(srcMap, vUv);
    vec4 dstColor = texture2D(dstMap, dstUv);

#if cBrushDrawMode == DRAW_MODE_BLUR

    vec2 refUv = vec2(refOffsetAndSize.x, 1.0 - refOffsetAndSize.y - refOffsetAndSize.w) + vUv * refOffsetAndSize.zw;

    float blurAmount = srcColor.a * brushAlphaConcentrationExtra.x * selectionMaskMultiplier;
    blurAmount = clamp(blurAmount, 0.0, 1.0);

    vec4 blurredColor = texture2D(refMap, refUv);
    if (brushAlphaConcentrationExtra.y < 0.0001) {
        blurredColor.a = max(dstColor.a, brushAlphaConcentrationExtra.y);
    }

    gl_FragColor = mix(dstColor, blurredColor, blurAmount);

#elif cBrushDrawMode == DRAW_MODE_SHARPEN

    vec2 refUv = vec2(refOffsetAndSize.x, 1.0 - refOffsetAndSize.y - refOffsetAndSize.w) + vUv * refOffsetAndSize.zw;

    float sharpenAmount = srcColor.a * brushAlphaConcentrationExtra.x * selectionMaskMultiplier;
    sharpenAmount = clamp(sharpenAmount, 0.0, 1.0);

    vec4 sharpenedColor = texture2D(refMap, refUv);

    gl_FragColor = mix(dstColor, sharpenedColor, sharpenAmount);

#elif cBrushDrawMode == DRAW_MODE_CLONE

    vec2 refUv = vec2(refOffsetAndSize.x, 1.0 - refOffsetAndSize.y - refOffsetAndSize.w) + vUv * refOffsetAndSize.zw;
    refUv += brushAlphaConcentrationExtra.zw;

    float cloneBlendAmount = srcColor.a * brushAlphaConcentrationExtra.x * selectionMaskMultiplier;
    float edgeMask = step(0.0, refUv.x) * step(refUv.x, 1.0) * step(0.0, refUv.y) * step(refUv.y, 1.0);
    cloneBlendAmount = clamp(cloneBlendAmount * edgeMask, 0.0, 1.0);

    vec4 cloneColor = texture2D(refMap, refUv);
    if (brushAlphaConcentrationExtra.y < 0.0001) {
        cloneColor.a = max(dstColor.a, brushAlphaConcentrationExtra.y);
    }

    gl_FragColor = mix(dstColor, cloneColor, cloneBlendAmount);

#elif cBrushDrawMode == DRAW_MODE_NORMAL

    float srcAlpha = srcColor.a * brushAlphaConcentrationExtra.x * selectionMaskMultiplier;

#if cLayerBlendingMode == BLENDING_MODE_ERASE
    float alpha = max(dstColor.a - srcAlpha, 0.0);
    gl_FragColor = vec4(
        dstColor.rgb, alpha
    );
#else

    srcColor.rgb = srgbToLinearSrgb(srcColor.rgb);
#if cConvertSrcToLinearSrgb == 0
    dstColor.rgb = srgbToLinearSrgb(dstColor.rgb);
#endif
    vec3 preserveAlphaRgb = mix(dstColor.rgb, srcColor.rgb, srcAlpha);
    float alpha = srcAlpha + dstColor.a * (1.0 - srcAlpha);

    vec3 premultipliedRgb = srcColor.rgb * srcAlpha + dstColor.rgb * dstColor.a * (1.0 - srcAlpha);
    premultipliedRgb /= max(alpha, 0.000001);

    vec3 outLinearRgb = mix(preserveAlphaRgb, premultipliedRgb, brushAlphaConcentrationExtra.y);
    float outAlpha = mix(dstColor.a, alpha, brushAlphaConcentrationExtra.y);

#if cConvertSrcToLinearSrgb == 0
    gl_FragColor = vec4(linearSrgbToSrgb(outLinearRgb), outAlpha);
#else
    gl_FragColor = vec4(outLinearRgb, outAlpha);
#endif

#endif

#endif

}