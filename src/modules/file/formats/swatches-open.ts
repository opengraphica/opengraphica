/**
 * This file implements the Procreate Palette Archive specification.
 * @see https://colr.app/formats/procreate-swatches/
 */

import * as fflate from 'fflate';
import { favoriteColors } from '@/tools/store/draw-color-picker-state';
import { colorToHex, colorToRgba } from '@/lib/color';

import type { RGBAColor } from '@/types';

export async function importPaletteFile(file: File) {
    const fileData = new Uint8Array(await file.arrayBuffer());

    const newFavoriteColors: RGBAColor[] = [];
    const encounteredHex = new Set<string>();

    const archive = await new Promise<fflate.Unzipped>((resolve, reject) => {
        fflate.unzip(fileData, {}, (error, data) => {
            if (error) {
                reject(error);
            } else {
                resolve(data);
            }
        });
    });

    if (!archive['Swatches.json']) {
        throw new Error('[src/modules/file/formats/swatches-open.ts] Missing Swatches.json.');
    }
    const textDecoder = new TextDecoder();
    const swatches = JSON.parse(textDecoder.decode(archive['Swatches.json']));
    for (const swatch of swatches.swatches ?? []) {
        if (swatch == null) continue;
        const { hue, saturation, brightness, alpha, colorSpace } = swatch;
        if (typeof hue != 'number' || typeof saturation != 'number' || typeof brightness != 'number') continue;

        const newColor = colorToRgba({
            is: 'color',
            h: hue,
            s: saturation,
            v: brightness,
            alpha: typeof alpha == 'number' ? Math.max(0, Math.min(1, alpha)) : 1,
            style: '',
            displaySpace: colorSpace === 1 ? 'display-p3' : 'srgb',
        }, 'hsva');
        newColor.style = colorToHex(newColor, 'rgba');
        if (!encounteredHex.has(newColor.style)) {
            encounteredHex.add(newColor.style);
            newFavoriteColors.push(newColor);
        }
    }

    if (newFavoriteColors.length > 0) {
        favoriteColors.value = newFavoriteColors;
    }

}