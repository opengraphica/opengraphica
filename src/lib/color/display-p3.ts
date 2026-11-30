import type { RGBAColor, XYZAColor } from '@/types';

/**
 * Adapted from https://github.com/danburzo/culori/blob/main/src/p3/convertP3ToXyz65.js
 * @license MIT https://github.com/Evercoder/culori/blob/main/LICENSE
 */
export function displayP3ToXyz65(color: RGBAColor): XYZAColor {
    const { r, g, b, alpha, style } = color;
    return {
        is: 'color',
        x:
            0.486570948648216 * r +
            0.265667693169093 * g +
            0.1982172852343625 * b,
        y:
            0.2289745640697487 * r +
            0.6917385218365062 * g +
            0.079286914093745 * b,
        z: 0.0 * r + 0.0451133818589026 * g + 1.043944368900976 * b,
        alpha,
        style,
        displaySpace: 'xyz-d65',
    };
}
