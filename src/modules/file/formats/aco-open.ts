/**
 * This file implements the Photoshop Swatches (.aco) specification.
 * @see https://www.adobe.com/devnet-apps/photoshop/fileformatashtml/#50577411_pgfId-1055819
 * @see https://colr.app/formats/aco/
 */

import { favoriteColors } from '@/tools/store/draw-color-picker-state';
import { colorToHex, colorToRgba } from '@/lib/color';

import type { RGBAColor } from '@/types';

const COLOR_MODELS_OR_SPACES = {
    0: 'RGB',
    1: 'HSV',
    2: 'CMYK',
    7: 'Lab',
    8: 'Grayscale',
    3: 'Pantone',
    4: 'Focoltone',
    5: 'Trumatch',
    6: 'Toyo 88 Colorfinder',
    10: 'HKS',
};

export async function importPaletteFile(file: File) {

    const buffer = await file.arrayBuffer();
    const view = new DataView(buffer);
    let offset = 0;

    const v1OrV2Colors: RGBAColor[] = [];
    const v1OrV2EncounteredHex = new Set<string>();
    ({ offset } = readVersionedSection(view, offset, v1OrV2Colors, v1OrV2EncounteredHex));

    const v2Colors: RGBAColor[] = [];
    const v2EncounteredHex = new Set<string>();
    if (offset < view.byteLength) {
        if (view.byteLength - offset >= 4) {
            readVersionedSection(view, offset, v2Colors, v2EncounteredHex);
        }
    }

    for (const newColor of v1OrV2Colors) {
        if (!v2EncounteredHex.has(newColor.style)) {
            v2Colors.push(newColor);
        }
    }

    if (v2Colors.length > 0) {
        favoriteColors.value = v2Colors;
    }
}

function readVersionedSection(
    view: DataView<ArrayBuffer>,
    offset: number,
    newFavoriteColors: RGBAColor[],
    encounteredHex: Set<string>,
) {
    const version = view.getUint16(offset, false);
    offset += 2;
    if (version !== 1 && version !== 2) {
        throw new Error(`[src/modules/file/formats/aco-open.ts] Unsupported ACO version: ${version}`);
    }

    const colorCount = view.getUint16(offset, false);
    offset += 2;

    for (let i = 0; i < colorCount; i++) {
        const modelOrSpaceId = view.getUint16(offset, false);
        offset += 2;

        const modelOrSpace = COLOR_MODELS_OR_SPACES[modelOrSpaceId];

        const components = [
            view.getUint16(offset, false),
            modelOrSpace === 'LAB'
                ? view.getInt16(offset + 2, false)
                : view.getUint16(offset + 2, false),
            modelOrSpace === 'LAB'
                ? view.getInt16(offset + 4, false)
                : view.getUint16(offset + 4, false),
            view.getUint16(offset + 6, false),
        ];
        offset += 8;

        let newColor: RGBAColor | null = null;

        switch (modelOrSpace) {
            case 'RGB': {
                // Assuming sRGB
                newColor = {
                    is: 'color',
                    r: components[0] / 65535,
                    g: components[1] / 65535,
                    b: components[2] / 65535,
                    alpha: 1,
                    style: '',
                };
                break;
            }
            case 'HSV': {
                // HSV conversion to RGB in sRGB
                newColor = colorToRgba({
                    is: 'color',
                    h: components[0] / 65535,
                    s: components[1] / 65535,
                    v: components[2] / 65535,
                    alpha: 1,
                    style: '',
                }, 'hsva');
                break;
            }
            case 'CMYK': {
                // CMYK conversion to RGB in sRGB
                newColor = colorToRgba({
                    is: 'color',
                    c: 1 - (components[0] / 65535),
                    m: 1 - (components[1] / 65535),
                    y: 1 - (components[2] / 65535),
                    k: 1 - (components[3] / 65535),
                    alpha: 1,
                    style: '',
                }, 'cmyka');
                break;
            }
            case 'Lab': {
                // LAB conversion to RGB, from Oklab to sRGB
                newColor = colorToRgba({
                    is: 'color',
                    l: Math.max(0, Math.min(10000, components[0])) / 10000,
                    a: Math.max(-12800, Math.min(12700, components[1])) / 10000,
                    b: Math.max(-12800, Math.min(12700, components[2])) / 10000,
                    alpha: 1,
                    style: '',
                }, 'laba');
                break;
            }
            case 'Grayscale': {
                // Assuming sRGB
                newColor = {
                    is: 'color',
                    r: Math.max(0, Math.min(10000, components[0])) / 10000,
                    g: Math.max(0, Math.min(10000, components[0])) / 10000,
                    b: Math.max(0, Math.min(10000, components[0])) / 10000,
                    alpha: 1,
                    style: '',
                };
                break;
            }
        }

        if (version === 2) {
            ensureAvailable(offset, 4, view.byteLength);

            const units = view.getUint32(offset, false);
            offset += 4;

            if (units > Math.floor((view.byteLength - offset) / 2)) {
                throw new Error('[src/modules/file/formats/aco-open.ts] Invalid ACO file: color name exceeds file size.');
            }

            let name = '';
            for (let j = 0; j < units; j++) {
                const characterCode = view.getUint16(offset, false);
                name += String.fromCharCode(characterCode);
                offset += 2;
            }

            if (newColor) {
                newColor.name = name.replace(/\0$/, '');
            }
        }

        if (!newColor) continue;

        newColor.style = colorToHex(newColor, 'rgba');
        if (!encounteredHex.has(newColor.style)) {
            encounteredHex.add(newColor.style);
            newFavoriteColors.push(newColor);
        }

    }

    return { offset };
}

function ensureAvailable(position: number, size: number, limit: number) {
    if (position < 0 || size < 0 || position + size > limit) {
        throw new Error('[src/modules/file/formats/aco-open.ts] Invalid or truncated ACO file.');
    }
}
