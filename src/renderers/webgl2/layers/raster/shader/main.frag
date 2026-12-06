
vec4 materialMain(vec2 uv, float lod) {
    vec4 color = sampleLayerTexture(srcTexture, uv, lod);
#if cColorSpaceConversion == RASTER_COLOR_SPACE_CONVERSION_SRGB_TO_LINEAR_SRGB
    color = vec4(srgbToLinearSrgb(color.rgb).rgb, color.a);
#endif
#if cPremultiplyAlphaFix == 1
    float alphaEpsilon = 1.0 / 255.0;
    float isVisibleAlpha = step(alphaEpsilon, color.a / opacity);
    color.rgb = (isVisibleAlpha * color.rgb) / max(color.a / max(opacity, alphaEpsilon), alphaEpsilon);
#endif
    color.a *= opacity;
    return color;
}

void main() {
    //[INJECT_FILTERS_HERE]
}
