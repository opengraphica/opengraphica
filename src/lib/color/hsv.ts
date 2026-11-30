import type { HSLAColor, HSVAColor, RGBAColor } from '@/types';

export function hsvaToRgba(color: HSVAColor): RGBAColor {
    const { h, s, v, alpha, style } = color;
    let r = 0, g = 0, b = 0;

    const i = Math.floor(h * 6);
    const f = h * 6 - i;
    const p = v * (1 - s);
    const q = v * (1 - f * s);
    const t = v * (1 - (1 - f) * s);

    switch (i % 6) {
        case 0: r = v; g = t; b = p; break;
        case 1: r = q; g = v; b = p; break;
        case 2: r = p; g = v; b = t; break;
        case 3: r = p; g = q; b = v; break;
        case 4: r = t; g = p; b = v; break;
        case 5: r = v; g = p; b = q; break;
    }

    return { is: 'color', r, g, b, alpha, style, displaySpace: 'srgb' };
}

export function rgbaToHsva(color: RGBAColor): HSVAColor {
    const { r, g, b, alpha, style, displaySpace } = color;
    if (displaySpace === 'srgb-linear') {
        throw new Error('[src/lib/color/hsl.ts] Mistakenly converted linear sRGB color to HSV. This conversion should only happen on sRGB colors.');
    }
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0;
    const v = max;
    const d = max - min;
    s = max == 0 ? 0 : d / max;
    if (max == min) {
        h = 0; // achromatic
    } else {
        switch (max) {
            case r: h = (g - b) / d + (g < b ? 6 : 0); break;
            case g: h = (b - r) / d + 2; break;
            case b: h = (r - g) / d + 4; break;
        }
        h /= 6;
    }
    return { is: 'color', h, s, v, alpha, style, displaySpace: 'srgb' };
}

export function hsvaToHsla(color: HSVAColor): HSLAColor {
    const { h, s, v, alpha, style } = color;
    let h2: number;
    return {
        is: 'color',
        h,
        s: s * v / Math.max(0.00000001, ((h2 = (2 - s) * v) < 1 ? h2 : 2 - h2)),
        l: h / 2,
        alpha,
        style,
        displaySpace: 'srgb',
    };
}
