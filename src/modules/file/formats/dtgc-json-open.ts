/**
 * This file implements the Design Tokens Community Group JSON (.tokens.json) specification.
 * @see https://design-token-kit.github.io/docs/formats/dtcg/
 */

import { favoriteColors } from '@/tools/store/draw-color-picker-state';
import { colorToHex, colorToRgba } from '@/lib/color';

import type { RGBAColor } from '@/types';

interface DesignTokenColor {
    '$type'?: 'color';
    '$value'?: {
        colorSpace?: 'srgb' | 'srgb-linear' | 'hsl' | 'hwb' | 'lab' | 'lch'
            | 'oklab' | 'oklch' | 'display-p3' | 'a98-rgb' | 'prophoto-rgb'
            | 'rec2020' | 'xyz-d65' | 'xyz-d50';
        components?: [number | 'none', number | 'none', number | 'none'];
        alpha?: number;
    };
}

export async function importPaletteFile(file: File) {

    const tokens = JSON.parse(await file.text());

    const newFavoriteColors: RGBAColor[] = [];
    const encounteredHex = new Set<string>();

    findColors(tokens, undefined, '', newFavoriteColors, encounteredHex);

    if (newFavoriteColors.length > 0) {
        favoriteColors.value = newFavoriteColors;
    }
}

function findColors(parent: any, inheritedType: string | undefined, namePrefix: string, newFavoriteColors: RGBAColor[], encounteredHex: Set<string>) {
    const type = parent.$type ?? inheritedType;

    if (type === 'color') {
        const colorValue = (parent as DesignTokenColor).$value;

        let newColor: RGBAColor | null = null;

        switch (colorValue?.colorSpace) {
            case 'srgb': {
                const [r, g, b] = colorValue?.components ?? [];
                if (typeof r != 'number' || typeof g != 'number' || typeof b != 'number') break;
                newColor = {
                    is: 'color',
                    r: Math.max(0, Math.min(1, r)),
                    g: Math.max(0, Math.min(1, g)),
                    b: Math.max(0, Math.min(1, b)),
                    alpha: (typeof colorValue.alpha == 'number') ? Math.max(0, Math.min(1, colorValue.alpha)) : 1,
                    style: '',
                    displaySpace: 'srgb',
                };
                break;
            }
            case 'srgb-linear': {
                const [r, g, b] = colorValue?.components ?? [];
                if (typeof r != 'number' || typeof g != 'number' || typeof b != 'number') break;
                newColor = colorToRgba({
                    is: 'color',
                    r: Math.max(0, Math.min(1, r)),
                    g: Math.max(0, Math.min(1, g)),
                    b: Math.max(0, Math.min(1, b)),
                    alpha: (typeof colorValue.alpha == 'number') ? Math.max(0, Math.min(1, colorValue.alpha)) : 1,
                    style: '',
                    displaySpace: 'srgb-linear',
                }, 'rgba');
                break;
            }
            case 'hsl': {
                const [h, s, l] = colorValue?.components ?? [];
                if (typeof h != 'number' || typeof s != 'number' || typeof l != 'number') break;
                newColor = colorToRgba({
                    is: 'color',
                    h: Math.max(0, Math.min(1, h / 360)),
                    s: Math.max(0, Math.min(1, s / 100)),
                    l: Math.max(0, Math.min(1, l / 100)),
                    alpha: (typeof colorValue.alpha == 'number') ? Math.max(0, Math.min(1, colorValue.alpha)) : 1,
                    style: '',
                    displaySpace: 'srgb',
                }, 'hsla');
                break;
            }
            case 'hwb': {
                const [h, w, b] = colorValue?.components ?? [];
                if (typeof h != 'number' || typeof w != 'number' || typeof b != 'number') break;
                newColor = colorToRgba({
                    is: 'color',
                    h: Math.max(0, Math.min(1, h / 360)),
                    w: Math.max(0, Math.min(1, w / 100)),
                    b: Math.max(0, Math.min(1, b / 100)),
                    alpha: (typeof colorValue.alpha == 'number') ? Math.max(0, Math.min(1, colorValue.alpha)) : 1,
                    style: '',
                    displaySpace: 'srgb',
                }, 'hwba');
                break;
            }
            case 'lab': {
                const [l, a, b] = colorValue?.components ?? [];
                if (typeof l != 'number' || typeof a != 'number' || typeof b != 'number') break;
                newColor = colorToRgba({
                    is: 'color',
                    l: Math.max(0, Math.min(100, l)),
                    a,
                    b,
                    alpha: (typeof colorValue.alpha == 'number') ? Math.max(0, Math.min(1, colorValue.alpha)) : 1,
                    style: '',
                    displaySpace: 'cielab',
                }, 'laba');
                break;
            }
            case 'lch': {
                const [l, c, h] = colorValue?.components ?? [];
                if (typeof l != 'number' || typeof c != 'number' || typeof h != 'number') break;
                newColor = colorToRgba({
                    is: 'color',
                    l: Math.max(0, Math.min(100, l)),
                    c: c,
                    h: h,
                    alpha: (typeof colorValue.alpha == 'number') ? Math.max(0, Math.min(1, colorValue.alpha)) : 1,
                    style: '',
                    displaySpace: 'cielab',
                }, 'lcha');
                break;
            }
            case 'oklab': {
                const [l, a, b] = colorValue?.components ?? [];
                if (typeof l != 'number' || typeof a != 'number' || typeof b != 'number') break;
                newColor = colorToRgba({
                    is: 'color',
                    l: Math.max(0, Math.min(1, l)),
                    a: a,
                    b: b,
                    alpha: (typeof colorValue.alpha == 'number') ? Math.max(0, Math.min(1, colorValue.alpha)) : 1,
                    style: '',
                    displaySpace: 'oklab',
                }, 'laba');
                break;
            }
            case 'oklch': {
                const [l, c, h] = colorValue?.components ?? [];
                if (typeof l != 'number' || typeof c != 'number' || typeof h != 'number') break;
                newColor = colorToRgba({
                    is: 'color',
                    l: Math.max(0, Math.min(1, l)),
                    c: c,
                    h: h,
                    alpha: (typeof colorValue.alpha == 'number') ? Math.max(0, Math.min(1, colorValue.alpha)) : 1,
                    style: '',
                    displaySpace: 'oklab',
                }, 'lcha');
                break;
            }
            case 'display-p3':
            case 'a98-rgb':
            case 'prophoto-rgb':
            case 'rec2020': {
                const [r, g, b] = colorValue?.components ?? [];
                if (typeof r != 'number' || typeof g != 'number' || typeof b != 'number') break;
                newColor = colorToRgba({
                    is: 'color',
                    r,
                    g,
                    b,
                    alpha: (typeof colorValue.alpha == 'number') ? Math.max(0, Math.min(1, colorValue.alpha)) : 1,
                    style: '',
                    displaySpace: colorValue.colorSpace,
                }, 'rgba');
                break;
            }
            case 'xyz-d65':
            case 'xyz-d50': {
                const [x, y, z] = colorValue?.components ?? [];
                if (typeof x != 'number' || typeof y != 'number' || typeof z != 'number') break;
                newColor = colorToRgba({
                    is: 'color',
                    x,
                    y,
                    z,
                    alpha: (typeof colorValue.alpha == 'number') ? Math.max(0, Math.min(1, colorValue.alpha)) : 1,
                    style: '',
                    displaySpace: colorValue.colorSpace,
                }, 'xyza');
                break;
            }
        }

        if (newColor != null) {
            newColor.style = colorToHex(newColor, 'rgba');
            if (namePrefix.length > 0) {
                newColor.name = namePrefix.replace(/\.$/, '');
            }
            if (!encounteredHex.has(newColor.style)) {
                encounteredHex.add(newColor.style);
                newFavoriteColors.push(newColor);
            }
        }
    }

    for (const key in parent) {
        if (key.startsWith('$')) continue;
        findColors(parent[key], parent.$type, namePrefix + key + '.', newFavoriteColors, encounteredHex);
    }

}