import type { HSLAColor, HSVAColor, RGBAColor } from '@/types';

function hueToRgb(p: number, q: number, t: number) {
    if (t < 0)
        t += 1;
    if (t > 1)
        t -= 1;
    if (t < 1 / 6)
        return p + (q - p) * 6 * t;
    if (t < 1 / 2)
        return q;
    if (t < 2 / 3)
        return p + (q - p) * (2 / 3 - t) * 6;
    return p;
}

export function hslaToRgba(color: HSLAColor): RGBAColor {
    const { h, s, l, alpha, style } = color as HSLAColor;
    let r: number, g: number, b: number;
    if (s == 0) {
        r = g = b = l; // achromatic
    }
    else {
        const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
        const p = 2 * l - q;
        r = hueToRgb(p, q, h + 1 / 3);
        g = hueToRgb(p, q, h);
        b = hueToRgb(p, q, h - 1 / 3);
    }
    return { is: 'color', r, g, b, alpha, style, displaySpace: 'srgb' };
}

export function rgbaToHsla(color: RGBAColor): HSLAColor {
    const { r, g, b, alpha, style, displaySpace } = color as RGBAColor;
    if (displaySpace === 'srgb-linear') {
        throw new Error('[src/lib/color/hsl.ts] Mistakenly converted linear sRGB color to HSL. This conversion should only happen on sRGB colors.');
    }
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0;
    const l = (max + min) / 2;

    if (max == min) {
        h = s = 0; // achromatic
    }
    else {
        const d = max - min;
        s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
        switch (max) {
            case r: h = (g - b) / d + (g < b ? 6 : 0); break;
            case g: h = (b - r) / d + 2; break;
            case b: h = (r - g) / d + 4; break;
        }
        h /= 6;
    }
    return { is: 'color', h, s, l, alpha, style, displaySpace: 'srgb' };
}

export function hslaToHsva(color: HSLAColor): HSVAColor {
    const { h, s, l, alpha, style } = color as HSLAColor;
    const s2 = s * (l < 0.5 ? l : 1 - l);
    return {
        is: 'color',
        h,
        s: 2 * s2 / Math.max(0.00000001, (l + s2)),
        v: l + s2,
        alpha,
        style,
        displaySpace: 'srgb',
    };
}
