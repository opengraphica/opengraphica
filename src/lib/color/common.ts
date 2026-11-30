import type { LCHAColor, LABAColor, RGBAColor } from '@/types';

export const D50 = {
    x: 0.3457 / 0.3585,
    y: 1,
    z: (1 - 0.3457 - 0.3585) / 0.3585,
};

export const D65 = {
    x: 0.3127 / 0.329,
    y: 1,
    z: (1 - 0.3127 - 0.329) / 0.329,
};

export const k = Math.pow(29, 3) / Math.pow(3, 3);
export const e = Math.pow(6, 3) / Math.pow(29, 3);

export function componentToHex(c: number) {
    const hex = c.toString(16);
    return hex.length == 1 ? '0' + hex : hex;
}

export function rgbaColorToHex(color: RGBAColor) {
    return (
        '#' + componentToHex(Math.round(color.r * 255))
        + componentToHex(Math.round(color.g * 255))
        + componentToHex(Math.round(color.b * 255))
        + (color.alpha < 1 ? componentToHex(Math.round(color.alpha * 255)) : '')
    ).toUpperCase();
}

function normalizeHue(hue: number) { return ((hue = hue % 360) < 0 ? hue + 360 : hue); }

/**
 * Adapted from https://github.com/Evercoder/culori/blob/main/src/lch/convertLchToLab.js
 * @license MIT https://github.com/Evercoder/culori/blob/main/LICENSE
 */
export function lchaToLaba(color: Partial<LCHAColor>): LABAColor {
    const { l, c, h, alpha, style } = color as LCHAColor;
    return {
        is: 'color',
        l,
        a: c ? c * Math.cos((h / 180) * Math.PI) : 0,
        b: c ? c * Math.sin((h / 180) * Math.PI) : 0,
        alpha,
        style,
    };
}

/**
 * Adapted from https://github.com/Evercoder/culori/blob/main/src/lch/convertLabToLch.js
 * @license MIT https://github.com/Evercoder/culori/blob/main/LICENSE
 */
export function labaToLcha(color: Partial<LABAColor>): LCHAColor {
    const { l, a, b, alpha, style } = color as LABAColor;
    const c = Math.sqrt(a * a + b * b) ?? 0;
    return {
        is: 'color',
        l,
        c: (isNaN(c)) ? 0 : c,
        h: (isNaN(c)) ? 0 : normalizeHue((Math.atan2(b, a) * 180) / Math.PI),
        alpha,
        style,
    };
};