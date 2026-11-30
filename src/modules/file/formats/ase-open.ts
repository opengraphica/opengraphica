/**
 * This file implements the Adobe Swatch Exchange specification.
 * @see https://carl.camera/default.aspx?section=color
 * @see https://deepwiki.com/axismaps/colorbrewer/4.1-adobe-swatch-exchange-(ase)-files
 */

import { favoriteColors } from '@/tools/store/draw-color-picker-state';
import { colorToHex, colorToRgba } from '@/lib/color';

import type { RGBAColor } from '@/types';

const BLOCK_TYPE_COLOR_ENTRY = 0x0001;
const BLOCK_TYPE_GROUP = 0xC001;
const COMPONENT_COUNTS = { RGB: 3, CMYK: 4, LAB: 3, GRAY: 1 };

export async function importPaletteFile(file: File) {

    const newFavoriteColors: RGBAColor[] = [];
    const encounteredHex = new Set<string>();

    const buffer = await file.arrayBuffer();
    const view = new DataView(buffer);
    const bytes = new Uint8Array(buffer);
    let offset = 0;

    ensureAvailable(0, 12, bytes.length);

    const magic = String.fromCharCode(...bytes.subarray(0, 4));
    if (magic !== 'ASEF') {
        throw new Error('[src/modules/file/formats/ase-open.ts] Not a valid ASE file: missing ASEF signature.');
    }

    const blockCount = view.getUint32(8, false);
    offset = 12;

    for (let i = 0; i < blockCount; i++) {
        ensureAvailable(offset, 6, bytes.length);

        const blockType = view.getUint16(offset, false);
        const blockLength = view.getUint32(offset + 2, false);
        const bodyStart = offset + 6;
        const bodyEnd = bodyStart + blockLength;

        ensureAvailable(bodyStart, blockLength, bytes.length);

        if (blockType === BLOCK_TYPE_COLOR_ENTRY) {
            ensureAvailable(bodyStart, 2, bodyEnd);

            const nameLength = view.getUint16(bodyStart, false);
            const nameBytesLength = nameLength * 2;
            const modelOffset = bodyStart + 2 + nameBytesLength;

            ensureAvailable(bodyStart + 2, nameBytesLength + 4, bodyEnd);

            const name = readString(bytes, bodyStart + 2, nameBytesLength).replace(/\0$/, '');
            const model = String.fromCharCode(...bytes.subarray(modelOffset, modelOffset + 4)).trimEnd();
            const componentCount = COMPONENT_COUNTS[model];

            if (!componentCount) {
                console.warn('[src/modules/file/formats/ase-open.ts] Unsupported color model ' + model);
                continue;
            };

            const componentsOffset = modelOffset + 4;
            const minimumBodyLength = 2 + nameBytesLength + 4 + componentCount * 4 + 2;
            if (blockLength < minimumBodyLength) {
                console.warn('[src/modules/file/formats/ase-open.ts] Invalid color block length.');
                continue;
            }

            const components: number[] = [];
            for (let j = 0; j < componentCount; j++) {
                components.push(view.getFloat32(componentsOffset + j * 4, false));
            }

            const typeOffset = componentsOffset + componentCount * 4;
            const type = view.getUint16(typeOffset, false);

            let newColor: RGBAColor | null = null;
            switch (model) {
                case 'RGB':
                    // Assuming sRGB
                    newColor = {
                        is: 'color',
                        r: components[0],
                        g: components[1],
                        b: components[2],
                        alpha: 1,
                        style: '',
                    };
                    break;
                case 'CMYK':
                    // CMYK conversion to RGB in sRGB
                    newColor = colorToRgba({
                        is: 'color',
                        c: components[0],
                        m: components[1],
                        y: components[2],
                        k: components[3],
                        alpha: 1,
                        style: '',
                    }, 'cmyka');
                    newColor.printType = type === 1 ? 'spot' : 'process';
                    break;
                case 'LAB':
                    // LAB conversion to RGB, from Oklab to sRGB
                    newColor = colorToRgba({
                        is: 'color',
                        l: components[0],
                        a: components[1],
                        b: components[2],
                        alpha: 1,
                        style: '',
                    }, 'laba');
                    break;
                case 'GRAY':
                    // Assuming sRGB
                    newColor = {
                        is: 'color',
                        r: components[0],
                        g: components[0],
                        b: components[0],
                        alpha: 1,
                        style: '',
                    };
                    break;
            }

            if (!newColor) continue;

            if (name.length > 0) {
                newColor.name = name;
            }
            newColor.style = colorToHex(newColor, 'rgba');
            if (!encounteredHex.has(newColor.style)) {
                encounteredHex.add(newColor.style);
                newFavoriteColors.push(newColor);
            }
        }

        offset = bodyEnd;
    }

    if (newFavoriteColors.length > 0) {
        favoriteColors.value = newFavoriteColors;
    }

}

function ensureAvailable(position: number, size: number, limit: number) {
    if (position < 0 || size < 0 || position + size > limit) {
        throw new Error('[src/modules/file/formats/ase-open.ts] Invalid or truncated ASE file.');
    }
}

function readString(bytes: Uint8Array, position: number, byteLength: number) {
    ensureAvailable(position, byteLength, bytes.length);
    return new TextDecoder('utf-16be').decode(
        bytes.subarray(position, position + byteLength),
    );
}
