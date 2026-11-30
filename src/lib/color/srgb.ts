import { rgbaColorToHex } from './common';

import type { RGBAColor } from '@/types';

export function srgbChannelToLinearSrgbChannel(value: number): number {
    if (value < 0.04045) return value / 12.92;
    return Math.pow((value + 0.055) / 1.055, 2.4);
}

export function linearSrgbChannelToSrgbChannel(value: number): number {
    if (value <= 0) return 0;
    if (value >= 1) return 1;
    if (value < 0.0031308) return (value * 12.92);
    return (Math.pow(value, 1 / 2.4) * 1.055 - 0.055);
}

/**
 * Converts a color defined in linear standard RGB color space to perceptual space.
 */
export function linearSrgbaToSrgba(color: Partial<RGBAColor>): RGBAColor {
    let { r, g, b, alpha, style } = color as RGBAColor;
    r = linearSrgbChannelToSrgbChannel(r);
    g = linearSrgbChannelToSrgbChannel(g);
    b = linearSrgbChannelToSrgbChannel(b);
    const newColor: RGBAColor = {
        is: 'color',
        r,
        g,
        b,
        alpha,
        style,
        displaySpace: 'srgb',
    };
    newColor.style = rgbaColorToHex(newColor);
    return newColor;
}

/**
 * Converts a color defined in standard RGB (perceptual) color space to linear space.
 */
export function srgbaToLinearSrgba(color: Partial<RGBAColor>): RGBAColor {
    let { r, g, b, alpha, style } = color as RGBAColor;
    r = srgbChannelToLinearSrgbChannel(r);
    g = srgbChannelToLinearSrgbChannel(g);
    b = srgbChannelToLinearSrgbChannel(b);
    const newColor: RGBAColor = {
        is: 'color',
        r,
        g,
        b,
        alpha,
        style,
        displaySpace: 'srgb-linear',
    };
    newColor.style = rgbaColorToHex(newColor);
    return newColor;
}
