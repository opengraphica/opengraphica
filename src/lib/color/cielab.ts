import { D50, e, k } from './common';
import type { LABAColor, XYZAColor } from '@/types';

const fn = (v: number) => (Math.pow(v, 3) > e ? Math.pow(v, 3) : (116 * v - 16) / k);

/**
 * Adapted from https://github.com/danburzo/culori/blob/main/src/lab/convertLabToXyz50.js
 * @license MIT https://github.com/Evercoder/culori/blob/main/LICENSE
 */
export function cielabToXyza50(color: LABAColor): XYZAColor {
    const { l, a, b, alpha, style } = color;

    const fy = (l + 16) / 116;
    const fx = a / 500 + fy;
    const fz = fy - b / 200;

    return {
        is: 'color',
        x: fn(fx) * D50.x,
        y: fn(fy) * D50.y,
        z: fn(fz) * D50.z,
        alpha,
        style,
        displaySpace: 'xyz-d50',
    };
}
