import type { RGBAColor, XYZAColor } from '@/types';

const α = 1.09929682680944;
const β = 0.018053968510807;

const linearize = (v = 0) => {
    const abs = Math.abs(v);
    if (abs < β * 4.5) {
        return v / 4.5;
    }
    return (Math.sign(v) || 1) * Math.pow((abs + α - 1) / α, 1 / 0.45);
};

/**
 * Adapted from https://github.com/danburzo/culori/blob/main/src/rec2020/convertRec2020ToXyz65.js
 * @license MIT https://github.com/Evercoder/culori/blob/main/LICENSE
 */
export function rec2020ToXyz65(color: RGBAColor): XYZAColor {
    let { r, g, b, alpha, style } = color;
    r = linearize(r);
    g = linearize(g);
    b = linearize(b);
    return {
        is: 'color',
        x:
            0.6369580483012911 * r +
            0.1446169035862083 * g +
            0.1688809751641721 * b,
        y:
            0.262700212011267 * r +
            0.6779980715188708 * g +
            0.059301716469862 * b,
        z: 0 * r + 0.0280726930490874 * g + 1.0609850577107909 * b,
        alpha,
        style,
        displaySpace: 'xyz-d65',
    };
}
