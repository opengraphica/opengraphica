import type { RGBAColor, XYZAColor } from '@/types';

const linearize = (v = 0) => {
    const abs = Math.abs(v);
    if (abs >= 16 / 512) {
        return Math.sign(v) * Math.pow(abs, 1.8);
    }
    return v / 16;
};

/**
 * Adapted from https://github.com/danburzo/culori/blob/main/src/prophoto/convertProphotoToXyz50.js
 * @license MIT https://github.com/Evercoder/culori/blob/main/LICENSE
 */
export function prophotoRgbToXyz50(color: RGBAColor): XYZAColor {
    let { r, g, b, alpha, style } = color;
    r = linearize(r);
    g = linearize(g);
    b = linearize(b);
    return {
        is: 'color',
        x:
            0.7977666449006423 * r +
            0.1351812974005331 * g +
            0.0313477341283922 * b,
        y:
            0.2880748288194013 * r +
            0.7118352342418731 * g +
            0.0000899369387256 * b,
        z: 0 * r + 0 * g + 0.8251046025104602 * b,
        alpha,
        style,
        displaySpace: 'xyz-d50',
    };
}
