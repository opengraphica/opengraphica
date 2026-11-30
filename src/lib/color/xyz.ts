import { RGBAColor, XYZAColor } from '@/types';

/**
 * Adapted from https://github.com/danburzo/culori/blob/main/src/xyz65/convertXyz50ToXyz65.js
 * @license MIT https://github.com/Evercoder/culori/blob/main/LICENSE
 */
export function xyza50ToXyza65(color: XYZAColor): XYZAColor {
    const { x, y, z, alpha, style } = color;
    if (color.displaySpace === 'xyz-d65') return color;
    return {
        is: 'color',
        x:
            0.9554734527042182 * x -
            0.0230985368742614 * y +
            0.0632593086610217 * z,
        y:
            -0.0283697069632081 * x +
            1.0099954580058226 * y +
            0.021041398966943 * z,
        z:
            0.0123140016883199 * x -
            0.0205076964334779 * y +
            1.3303659366080753 * z,
        alpha,
        style,
        displaySpace: 'xyz-d65',
    };
}

/**
 * Adapted from https://github.com/danburzo/culori/blob/main/src/xyz65/convertXyz65ToRgb.js
 * @license MIT https://github.com/Evercoder/culori/blob/main/LICENSE
 */
export function xyza65ToLinearSrgba(color: XYZAColor): RGBAColor {
    const { x, y, z, alpha, style } = color;
    return {
        is: 'color',
        r:
            x * 3.2409699419045226 -
            y * 1.5373831775700939 -
            0.4986107602930034 * z,
        g:
            x * -0.9692436362808796 +
            y * 1.8759675015077204 +
            0.0415550574071756 * z,
        b:
            x * 0.0556300796969936 -
            y * 0.2039769588889765 +
            1.0569715142428784 * z,
        alpha,
        style,
        displaySpace: 'srgb-linear',
    };
}
