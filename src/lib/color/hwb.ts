import type { HWBAColor, RGBAColor } from '@/types';

import { hsvaToRgba, rgbaToHsva } from './hsv';

/**
 * Adapted from https://github.com/danburzo/culori/blob/main/src/hwb/convertHwbToRgb.js
 * @license MIT https://github.com/Evercoder/culori/blob/main/LICENSE
 */
export function hwbaToRgba(color: HWBAColor): RGBAColor {
    let { h, w, b, alpha, style } = color;
    if (w + b > 1) {
        const s = w + b;
        w /= s;
        b /= s;
    }
    return hsvaToRgba({
        is: 'color',
        h,
        s: b === 1 ? 1 : 1 - w / (1 - b),
        v: 1 - b,
        alpha,
        style,
        displaySpace: 'srgb',
    });
}

/**
 * Adapted from https://github.com/danburzo/culori/blob/main/src/hwb/convertRgbToHwb.js
 * @license MIT https://github.com/Evercoder/culori/blob/main/LICENSE
 */
export function rgbaToHwba(color: RGBAColor): HWBAColor {
    const { h, s, v, alpha, style } = rgbaToHsva(color);
    return {
        is: 'color',
        h,
        w: (1 - s) * v,
        b: 1 - v,
        alpha,
        style,
        displaySpace: 'srgb',
    };
}
