import type { RGBAColor, XYZAColor } from '@/types';

const linearize = (v = 0) => Math.pow(Math.abs(v), 563 / 256) * Math.sign(v);

/**
 * Adapted from https://github.com/danburzo/culori/blob/main/src/a98/convertA98ToXyz65.js
 * @license MIT https://github.com/Evercoder/culori/blob/main/LICENSE
 */
export function a98RgbToXyz65(color: RGBAColor): XYZAColor {
    let { r, g, b, alpha, style } = color;
    r = linearize(r);
    g = linearize(g);
    b = linearize(b);
    return {
        is: 'color',
        x:
            0.5766690429101305 * r +
            0.1855582379065463 * g +
            0.1882286462349947 * b,
        y:
            0.297344975250536 * r +
            0.6273635662554661 * g +
            0.0752914584939979 * b,
        z:
            0.0270313613864123 * r +
            0.0706888525358272 * g +
            0.9913375368376386 * b,
        alpha,
        style,
        displaySpace: 'xyz-d65',
    };
}
