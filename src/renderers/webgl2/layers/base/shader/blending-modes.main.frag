
#ifdef cLayerBlendingMode
    vec4 blendSrcColor = gl_FragColor;
    vec4 blendDstColor = texture2D(dstTexture, vScreenUv);

#if cLayerBlendingMode == BLENDING_MODE_NORMAL
    // blendSrcColor.a /= opacity;

    float alphaEpsilon = 1.0 / 255.0;
    // float srcIsVisibleAlpha = step(alphaEpsilon, blendSrcColor.a);
    // blendSrcColor.rgb = (srcIsVisibleAlpha * blendSrcColor.rgb) / max(blendSrcColor.a, alphaEpsilon);
    float dstIsVisibleAlpha = step(alphaEpsilon, blendDstColor.a);
    blendDstColor.rgb = (dstIsVisibleAlpha * blendDstColor.rgb) / max(blendDstColor.a, alphaEpsilon);

    // blendSrcColor.a *= opacity;

    float blendAlpha = blendSrcColor.a + blendDstColor.a * (1.0 - blendSrcColor.a);
    gl_FragColor.rgb = (
        blendSrcColor.rgb * blendSrcColor.a +
        blendDstColor.rgb * blendDstColor.a * (1.0 - blendSrcColor.a)
    ) / max(blendAlpha, 1e-6);
    gl_FragColor.a = blendAlpha;
#elif cLayerBlendingMode == BLENDING_MODE_COLOR_ERASE
    // TODO - not sure about this implementation.
    vec3 topLch = labToLch(rgbToOklab(blendSrcColor.rgb));
    vec3 bottomLch = labToLch(rgbToOklab(blendDstColor.rgb));
    float hueDelta = (180.0 - min(abs(bottomLch.z - topLch.z), 360.0 - abs(bottomLch.z - topLch.z))) / 180.0;
    float lightnessDelta = abs(bottomLch.x - topLch.x);
    float chromaDelta = abs(bottomLch.y - topLch.y);
    float eraseFactor = hueDelta * (1.0 - lightnessDelta) * (1.0 - chromaDelta);
    gl_FragColor.rgb = blendDstColor.rgb;
    gl_FragColor.a = clamp(blendDstColor.a - (eraseFactor * blendSrcColor.a), 0.0, 1.0);
#elif cLayerBlendingMode == BLENDING_MODE_ERASE
    gl_FragColor.rgb = blendDstColor.rgb * (1.0 - blendSrcColor.a);
    gl_FragColor.a = blendDstColor.a * (1.0 - blendSrcColor.a);
#elif cLayerBlendingMode == BLENDING_MODE_MERGE
    float topAlpha = blendSrcColor.a + blendDstColor.a * (1.0 - blendSrcColor.a);
    vec3 topPremultipliedColor =
        blendSrcColor.rgb * blendSrcColor.a + blendDstColor.rgb * (1.0 - blendSrcColor.a);
    float topAlphaMask = step(0.99, blendSrcColor.a + blendDstColor.a);
    gl_FragColor.rgb = mix(blendSrcColor.rgb, topPremultipliedColor / max(topAlpha, 1e-6), topAlphaMask);
    gl_FragColor.a = mix(blendSrcColor.a, 1.0, topAlphaMask);
#elif cLayerBlendingMode == BLENDING_MODE_LIGHTEN_ONLY
    gl_FragColor.r = max(blendSrcColor.r, blendDstColor.r);
    gl_FragColor.g = max(blendSrcColor.g, blendDstColor.g);
    gl_FragColor.b = max(blendSrcColor.b, blendDstColor.b);
#elif cLayerBlendingMode == BLENDING_MODE_LUMA_LIGHTEN_ONLY
    vec3 topLch = labToLch(rgbToOklab(blendSrcColor.rgb));
    vec3 bottomLch = labToLch(rgbToOklab(blendDstColor.rgb));
    float topContribution = step(bottomLch.x, topLch.x);
    gl_FragColor.rgb = (blendSrcColor.rgb * topContribution) + (blendDstColor.rgb * (1.0 - topContribution));
#elif cLayerBlendingMode == BLENDING_MODE_SCREEN
    gl_FragColor.r = srgbChannelToLinearSrgbChannel(1.0 - ((1.0 - linearSrgbChannelToSrgbChannel(blendSrcColor.r)) * (1.0 - linearSrgbChannelToSrgbChannel(blendDstColor.r))));
    gl_FragColor.g = srgbChannelToLinearSrgbChannel(1.0 - ((1.0 - linearSrgbChannelToSrgbChannel(blendSrcColor.g)) * (1.0 - linearSrgbChannelToSrgbChannel(blendDstColor.g))));
    gl_FragColor.b = srgbChannelToLinearSrgbChannel(1.0 - ((1.0 - linearSrgbChannelToSrgbChannel(blendSrcColor.b)) * (1.0 - linearSrgbChannelToSrgbChannel(blendDstColor.b))));
#elif cLayerBlendingMode == BLENDING_MODE_DODGE
    gl_FragColor.r = srgbChannelToLinearSrgbChannel(linearSrgbChannelToSrgbChannel(blendDstColor.r) / max(0.00001, 1.0 - linearSrgbChannelToSrgbChannel(blendSrcColor.r)));
    gl_FragColor.g = srgbChannelToLinearSrgbChannel(linearSrgbChannelToSrgbChannel(blendDstColor.g) / max(0.00001, 1.0 - linearSrgbChannelToSrgbChannel(blendSrcColor.g)));
    gl_FragColor.b = srgbChannelToLinearSrgbChannel(linearSrgbChannelToSrgbChannel(blendDstColor.b) / max(0.00001, 1.0 - linearSrgbChannelToSrgbChannel(blendSrcColor.b)));
#elif cLayerBlendingMode == BLENDING_MODE_LINEAR_DODGE
    gl_FragColor.r = srgbChannelToLinearSrgbChannel(linearSrgbChannelToSrgbChannel(blendSrcColor.r) + linearSrgbChannelToSrgbChannel(blendDstColor.r));
    gl_FragColor.g = srgbChannelToLinearSrgbChannel(linearSrgbChannelToSrgbChannel(blendSrcColor.g) + linearSrgbChannelToSrgbChannel(blendDstColor.g));
    gl_FragColor.b = srgbChannelToLinearSrgbChannel(linearSrgbChannelToSrgbChannel(blendSrcColor.b) + linearSrgbChannelToSrgbChannel(blendDstColor.b));
#elif cLayerBlendingMode == BLENDING_MODE_ADDITION
    gl_FragColor.r = blendSrcColor.r + blendDstColor.r;
    gl_FragColor.g = blendSrcColor.g + blendDstColor.g;
    gl_FragColor.b = blendSrcColor.b + blendDstColor.b;
#elif cLayerBlendingMode == BLENDING_MODE_DARKEN_ONLY
    gl_FragColor.r = min(blendSrcColor.r, blendDstColor.r);
    gl_FragColor.g = min(blendSrcColor.g, blendDstColor.g);
    gl_FragColor.b = min(blendSrcColor.b, blendDstColor.b);
#elif cLayerBlendingMode == BLENDING_MODE_LUMA_DARKEN_ONLY
    vec3 topLch = labToLch(rgbToOklab(blendSrcColor.rgb));
    vec3 bottomLch = labToLch(rgbToOklab(blendDstColor.rgb));
    float topContribution = step(topLch.x, bottomLch.x);
    gl_FragColor.rgb = (blendSrcColor.rgb * topContribution) + (blendDstColor.rgb * (1.0 - topContribution));
#elif cLayerBlendingMode == BLENDING_MODE_MULTIPLY
    gl_FragColor.r = blendSrcColor.r * blendDstColor.r;
    gl_FragColor.g = blendSrcColor.g * blendDstColor.g;
    gl_FragColor.b = blendSrcColor.b * blendDstColor.b;
#elif cLayerBlendingMode == BLENDING_MODE_BURN
    gl_FragColor.r = srgbChannelToLinearSrgbChannel(1.0 - ((1.0 - linearSrgbChannelToSrgbChannel(blendDstColor.r)) / max(0.00001, linearSrgbChannelToSrgbChannel(blendSrcColor.r))));
    gl_FragColor.g = srgbChannelToLinearSrgbChannel(1.0 - ((1.0 - linearSrgbChannelToSrgbChannel(blendDstColor.g)) / max(0.00001, linearSrgbChannelToSrgbChannel(blendSrcColor.g))));
    gl_FragColor.b = srgbChannelToLinearSrgbChannel(1.0 - ((1.0 - linearSrgbChannelToSrgbChannel(blendDstColor.b)) / max(0.00001, linearSrgbChannelToSrgbChannel(blendSrcColor.b))));
#elif cLayerBlendingMode == BLENDING_MODE_LINEAR_BURN
    gl_FragColor.r = srgbChannelToLinearSrgbChannel(linearSrgbChannelToSrgbChannel(blendSrcColor.r) + linearSrgbChannelToSrgbChannel(blendDstColor.r) - 1.0);
    gl_FragColor.g = srgbChannelToLinearSrgbChannel(linearSrgbChannelToSrgbChannel(blendSrcColor.g) + linearSrgbChannelToSrgbChannel(blendDstColor.g) - 1.0);
    gl_FragColor.b = srgbChannelToLinearSrgbChannel(linearSrgbChannelToSrgbChannel(blendSrcColor.b) + linearSrgbChannelToSrgbChannel(blendDstColor.b) - 1.0);
#elif cLayerBlendingMode == BLENDING_MODE_OVERLAY
    float topR = linearSrgbChannelToSrgbChannel(blendSrcColor.r);
    float bottomR = linearSrgbChannelToSrgbChannel(blendDstColor.r);
    float topG = linearSrgbChannelToSrgbChannel(blendSrcColor.g);
    float bottomG = linearSrgbChannelToSrgbChannel(blendDstColor.g);
    float topB = linearSrgbChannelToSrgbChannel(blendSrcColor.b);
    float bottomB = linearSrgbChannelToSrgbChannel(blendDstColor.b);
    gl_FragColor.r = srgbChannelToLinearSrgbChannel(
        (step(bottomR, 0.5) * (topR * bottomR * 2.0)) + 
        (step(0.5, bottomR) * (1.0 - ((1.0 - topR) * (1.0 - bottomR) * 2.0)))
    );
    gl_FragColor.g = srgbChannelToLinearSrgbChannel(
        (step(bottomG, 0.5) * (topG * bottomG * 2.0)) + 
        (step(0.5, bottomG) * (1.0 - ((1.0 - topG) * (1.0 - bottomG) * 2.0)))
    );
    gl_FragColor.b = srgbChannelToLinearSrgbChannel(
        (step(bottomB, 0.5) * (topB * bottomB * 2.0)) + 
        (step(0.5, bottomB) * (1.0 - ((1.0 - topB) * (1.0 - bottomB) * 2.0)))
    );
#elif cLayerBlendingMode == BLENDING_MODE_SOFT_LIGHT
    float topR = linearSrgbChannelToSrgbChannel(blendSrcColor.r);
    float bottomR = linearSrgbChannelToSrgbChannel(blendDstColor.r);
    float topG = linearSrgbChannelToSrgbChannel(blendSrcColor.g);
    float bottomG = linearSrgbChannelToSrgbChannel(blendDstColor.g);
    float topB = linearSrgbChannelToSrgbChannel(blendSrcColor.b);
    float bottomB = linearSrgbChannelToSrgbChannel(blendDstColor.b);
    gl_FragColor.r = srgbChannelToLinearSrgbChannel(
        ((topR * bottomR) * (1.0 - bottomR)) +
        ((1.0 - ((1.0 - topR) * (1.0 - bottomR))) * bottomR)
    );
    gl_FragColor.g = srgbChannelToLinearSrgbChannel(
        ((topG * bottomG) * (1.0 - bottomG)) +
        ((1.0 - ((1.0 - topG) * (1.0 - bottomG))) * bottomG)
    );
    gl_FragColor.b = srgbChannelToLinearSrgbChannel(
        ((topB * bottomB) * (1.0 - bottomB)) +
        ((1.0 - ((1.0 - topB) * (1.0 - bottomB))) * bottomB)
    );
#elif cLayerBlendingMode == BLENDING_MODE_HARD_LIGHT
    float topR = linearSrgbChannelToSrgbChannel(blendDstColor.r);
    float bottomR = linearSrgbChannelToSrgbChannel(blendSrcColor.r);
    float topG = linearSrgbChannelToSrgbChannel(blendDstColor.g);
    float bottomG = linearSrgbChannelToSrgbChannel(blendSrcColor.g);
    float topB = linearSrgbChannelToSrgbChannel(blendDstColor.b);
    float bottomB = linearSrgbChannelToSrgbChannel(blendSrcColor.b);
    gl_FragColor.r = srgbChannelToLinearSrgbChannel(
        (step(bottomR, 0.5) * (topR * bottomR * 2.0)) + 
        (step(0.5, bottomR) * (1.0 - ((1.0 - topR) * (1.0 - bottomR) * 2.0)))
    );
    gl_FragColor.g = srgbChannelToLinearSrgbChannel(
        (step(bottomG, 0.5) * (topG * bottomG * 2.0)) + 
        (step(0.5, bottomG) * (1.0 - ((1.0 - topG) * (1.0 - bottomG) * 2.0)))
    );
    gl_FragColor.b = srgbChannelToLinearSrgbChannel(
        (step(bottomB, 0.5) * (topB * bottomB * 2.0)) + 
        (step(0.5, bottomB) * (1.0 - ((1.0 - topB) * (1.0 - bottomB) * 2.0)))
    );
#elif cLayerBlendingMode == BLENDING_MODE_VIVID_LIGHT
    float topR = linearSrgbChannelToSrgbChannel(blendSrcColor.r);
    float bottomR = linearSrgbChannelToSrgbChannel(blendDstColor.r);
    float topG = linearSrgbChannelToSrgbChannel(blendSrcColor.g);
    float bottomG = linearSrgbChannelToSrgbChannel(blendDstColor.g);
    float topB = linearSrgbChannelToSrgbChannel(blendSrcColor.b);
    float bottomB = linearSrgbChannelToSrgbChannel(blendDstColor.b);
    gl_FragColor.r = clamp(srgbChannelToLinearSrgbChannel(
        (step(topR, 0.5) * (1.0 - (1.0 - bottomR) / max(0.00001, 2.0 * topR))) +
        (step(0.5, topR) * (bottomR / max(0.00001, 2.0 * (1.0 - topR))))
    ), 0.0, 1.0);
    gl_FragColor.g = clamp(srgbChannelToLinearSrgbChannel(
        (step(topG, 0.5) * (1.0 - (1.0 - bottomG) / max(0.00001, 2.0 * topG))) +
        (step(0.5, topG) * (bottomG / max(0.00001, 2.0 * (1.0 - topG))))
    ), 0.0, 1.0);
    gl_FragColor.b = clamp(srgbChannelToLinearSrgbChannel(
        (step(topB, 0.5) * (1.0 - (1.0 - bottomB) / max(0.00001, 2.0 * topB))) +
        (step(0.5, topB) * (bottomB / max(0.00001, 2.0 * (1.0 - topB))))
    ), 0.0, 1.0);
#elif cLayerBlendingMode == BLENDING_MODE_PIN_LIGHT
    float topR = linearSrgbChannelToSrgbChannel(blendSrcColor.r);
    float bottomR = linearSrgbChannelToSrgbChannel(blendDstColor.r);
    float topG = linearSrgbChannelToSrgbChannel(blendSrcColor.g);
    float bottomG = linearSrgbChannelToSrgbChannel(blendDstColor.g);
    float topB = linearSrgbChannelToSrgbChannel(blendSrcColor.b);
    float bottomB = linearSrgbChannelToSrgbChannel(blendDstColor.b);
    gl_FragColor.r = srgbChannelToLinearSrgbChannel(
        (step(0.5, topR) * max((topR - 0.5) * 2.0, bottomR)) +
        (step(topR, 0.5) * min(topR * 2.0, bottomR))
    );
    gl_FragColor.g = srgbChannelToLinearSrgbChannel(
        (step(0.5, topG) * max((topG - 0.5) * 2.0, bottomG)) +
        (step(topG, 0.5) * min(topG * 2.0, bottomG))
    );
    gl_FragColor.b = srgbChannelToLinearSrgbChannel(
        (step(0.5, topB) * max((topB - 0.5) * 2.0, bottomB)) +
        (step(topB, 0.5) * min(topB * 2.0, bottomB))
    );
#elif cLayerBlendingMode == BLENDING_MODE_LINEAR_LIGHT
    float topR = linearSrgbChannelToSrgbChannel(blendSrcColor.r);
    float bottomR = linearSrgbChannelToSrgbChannel(blendDstColor.r);
    float topG = linearSrgbChannelToSrgbChannel(blendSrcColor.g);
    float bottomG = linearSrgbChannelToSrgbChannel(blendDstColor.g);
    float topB = linearSrgbChannelToSrgbChannel(blendSrcColor.b);
    float bottomB = linearSrgbChannelToSrgbChannel(blendDstColor.b);
    gl_FragColor.r = clamp(srgbChannelToLinearSrgbChannel(bottomR + 2.0 * (topR - 0.5)), 0.0, 1.0);
    gl_FragColor.g = clamp(srgbChannelToLinearSrgbChannel(bottomG + 2.0 * (topG - 0.5)), 0.0, 1.0);
    gl_FragColor.b = clamp(srgbChannelToLinearSrgbChannel(bottomB + 2.0 * (topB - 0.5)), 0.0, 1.0);
#elif cLayerBlendingMode == BLENDING_MODE_HARD_MIX
    gl_FragColor.r = floor(srgbChannelToLinearSrgbChannel(linearSrgbChannelToSrgbChannel(blendSrcColor.r) + linearSrgbChannelToSrgbChannel(blendDstColor.r)));
    gl_FragColor.g = floor(srgbChannelToLinearSrgbChannel(linearSrgbChannelToSrgbChannel(blendSrcColor.g) + linearSrgbChannelToSrgbChannel(blendDstColor.g)));
    gl_FragColor.b = floor(srgbChannelToLinearSrgbChannel(linearSrgbChannelToSrgbChannel(blendSrcColor.b) + linearSrgbChannelToSrgbChannel(blendDstColor.b)));
#elif cLayerBlendingMode == BLENDING_MODE_DIFFERENCE
    gl_FragColor.r = srgbChannelToLinearSrgbChannel(abs(linearSrgbChannelToSrgbChannel(blendDstColor.r) - linearSrgbChannelToSrgbChannel(blendSrcColor.r)));
    gl_FragColor.g = srgbChannelToLinearSrgbChannel(abs(linearSrgbChannelToSrgbChannel(blendDstColor.g) - linearSrgbChannelToSrgbChannel(blendSrcColor.g)));
    gl_FragColor.b = srgbChannelToLinearSrgbChannel(abs(linearSrgbChannelToSrgbChannel(blendDstColor.b) - linearSrgbChannelToSrgbChannel(blendSrcColor.b)));
#elif cLayerBlendingMode == BLENDING_MODE_EXCLUSION
    float topR = linearSrgbChannelToSrgbChannel(blendSrcColor.r);
    float bottomR = linearSrgbChannelToSrgbChannel(blendDstColor.r);
    float topG = linearSrgbChannelToSrgbChannel(blendSrcColor.g);
    float bottomG = linearSrgbChannelToSrgbChannel(blendDstColor.g);
    float topB = linearSrgbChannelToSrgbChannel(blendSrcColor.b);
    float bottomB = linearSrgbChannelToSrgbChannel(blendDstColor.b);
    gl_FragColor.r = srgbChannelToLinearSrgbChannel(
        bottomR + topR - 2.0 * bottomR * topR
    );
    gl_FragColor.g = srgbChannelToLinearSrgbChannel(
        bottomG + topG - 2.0 * bottomG * topG
    );
    gl_FragColor.b = srgbChannelToLinearSrgbChannel(
        bottomB + topB - 2.0 * bottomB * topB
    );
#elif cLayerBlendingMode == BLENDING_MODE_SUBTRACT
    gl_FragColor.r = clamp(blendDstColor.r - blendSrcColor.r, 0.0, 1.0);
    gl_FragColor.g = clamp(blendDstColor.g - blendSrcColor.g, 0.0, 1.0);
    gl_FragColor.b = clamp(blendDstColor.b - blendSrcColor.b, 0.0, 1.0);
#elif cLayerBlendingMode == BLENDING_MODE_GRAIN_EXTRACT
    gl_FragColor.r = clamp(
        srgbChannelToLinearSrgbChannel(
            linearSrgbChannelToSrgbChannel(blendDstColor.r) - linearSrgbChannelToSrgbChannel(blendSrcColor.r) + 0.5
        ), 0.0, 1.0
    );
    gl_FragColor.g = clamp(
        srgbChannelToLinearSrgbChannel(
            linearSrgbChannelToSrgbChannel(blendDstColor.g) - linearSrgbChannelToSrgbChannel(blendSrcColor.g) + 0.5
        ), 0.0, 1.0
    );
    gl_FragColor.b = clamp(
        srgbChannelToLinearSrgbChannel(
            linearSrgbChannelToSrgbChannel(blendDstColor.b) - linearSrgbChannelToSrgbChannel(blendSrcColor.b) + 0.5
        ), 0.0, 1.0
    );
#elif cLayerBlendingMode == BLENDING_MODE_GRAIN_MERGE
    gl_FragColor.r = clamp(
        srgbChannelToLinearSrgbChannel(
            linearSrgbChannelToSrgbChannel(blendDstColor.r) + linearSrgbChannelToSrgbChannel(blendSrcColor.r) - 0.5
        ), 0.0, 1.0
    );
    gl_FragColor.g = clamp(
        srgbChannelToLinearSrgbChannel(
            linearSrgbChannelToSrgbChannel(blendDstColor.g) + linearSrgbChannelToSrgbChannel(blendSrcColor.g) - 0.5
        ), 0.0, 1.0
    );
    gl_FragColor.b = clamp(
        srgbChannelToLinearSrgbChannel(
            linearSrgbChannelToSrgbChannel(blendDstColor.b) + linearSrgbChannelToSrgbChannel(blendSrcColor.b) - 0.5
        ), 0.0, 1.0
    );
#elif cLayerBlendingMode == BLENDING_MODE_DIVIDE
    gl_FragColor.r = clamp(blendDstColor.r / max(0.00001, blendSrcColor.r), 0.0, 1.0);
    gl_FragColor.g = clamp(blendDstColor.g / max(0.00001, blendSrcColor.g), 0.0, 1.0);
    gl_FragColor.b = clamp(blendDstColor.b / max(0.00001, blendSrcColor.b), 0.0, 1.0);
#elif cLayerBlendingMode == BLENDING_MODE_HUE
    vec3 topLch = labToLch(rgbToOklab(blendSrcColor.rgb));
    vec3 bottomLch = labToLch(rgbToOklab(blendDstColor.rgb));
    gl_FragColor.rgb = oklabToRgb(lchToLab(vec3(bottomLch.x, bottomLch.y, topLch.z)));
#elif cLayerBlendingMode == BLENDING_MODE_CHROMA
    vec3 topLch = labToLch(rgbToOklab(blendSrcColor.rgb));
    vec3 bottomLch = labToLch(rgbToOklab(blendDstColor.rgb));
    gl_FragColor.rgb = oklabToRgb(lchToLab(vec3(bottomLch.x, topLch.y, bottomLch.z)));
#elif cLayerBlendingMode == BLENDING_MODE_COLOR
    vec3 topLch = labToLch(rgbToOklab(blendSrcColor.rgb));
    vec3 bottomLch = labToLch(rgbToOklab(blendDstColor.rgb));
    gl_FragColor.rgb = oklabToRgb(lchToLab(vec3(bottomLch.x, topLch.y, topLch.z)));
#elif cLayerBlendingMode == BLENDING_MODE_LIGHTNESS
    vec3 topLch = labToLch(rgbToOklab(blendSrcColor.rgb));
    vec3 bottomLch = labToLch(rgbToOklab(blendDstColor.rgb));
    gl_FragColor.rgb = oklabToRgb(lchToLab(vec3(topLch.x, bottomLch.y, bottomLch.z)));
#endif

#endif