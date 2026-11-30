/**
 * This file implements the Adobe Color Table (.act) specification.
 * @see https://www.adobe.com/devnet-apps/photoshop/fileformatashtml/#50577411_pgfId-1070626
 * @see https://colr.app/formats/act/
 */

import { favoriteColors } from '@/tools/store/draw-color-picker-state';
import { colorToHex } from '@/lib/color';

import type { RGBAColor } from '@/types';

export async function importPaletteFile(file: File) {

    const bytes = new Uint8Array(await file.arrayBuffer());

    if (bytes.length !== 768 && bytes.length !== 772) {
        throw new Error(`[src/modules/file/formats/act-open.ts] Invalid ACT file size: expected 768 or 772 bytes, got ${bytes.length}`);
    }

    const count = bytes.length === 772 ? (bytes[768] << 8) | bytes[769] : 256;

    if (count < 0 || count > 256) {
        throw new Error(`[src/modules/file/formats/act-open.ts] Invalid color count in ACT file: ${count}`);
    }

    const newFavoriteColors: RGBAColor[] = [];
    const encounteredHex = new Set<string>();

    for (let i = 0; i < count; i++) {

        const newColor: RGBAColor = {
            is: 'color',
            r: bytes[i * 3] / 255,
            g: bytes[i * 3 + 1] / 255,
            b: bytes[i * 3 + 2] / 255,
            alpha: 1,
            style: '',
        };

        newColor.style = colorToHex(newColor, 'rgba');
        if (!encounteredHex.has(newColor.style)) {
            encounteredHex.add(newColor.style);
            newFavoriteColors.push(newColor);
        }

    }

    favoriteColors.value = newFavoriteColors;

}