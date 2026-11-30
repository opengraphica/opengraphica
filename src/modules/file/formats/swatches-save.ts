/**
 * This file implements the Procreate Palette Archive specification.
 * @see https://colr.app/formats/procreate-swatches/
 */

import * as fflate from 'fflate';
import { favoriteColors } from '@/tools/store/draw-color-picker-state';
import { createColorNamer, getColorName, destroyColorNamer } from '@/workers/color-namer.interface';

import { convertColorModel } from '@/lib/color';

export async function exportPaletteFile(): Promise<Blob> {
    let colorNamerUuid: string | null = null;
    try {
        colorNamerUuid = createColorNamer();
    } catch (error) {}
    try {

        const swatches: any = {
            name: 'OpenGraphica Export',
            swatches: [],
        };

        for (const color of favoriteColors.value.slice(0, 30)) {
            const { h, s, v, alpha } = convertColorModel(color, 'hsva');
            swatches.swatches.push({
                hue: h,
                saturation: s,
                brightness: v,
                alpha,
                colorSpace: 0,
            });
        }

        const zipFileBuffer = await new Promise<Uint8Array<ArrayBuffer>>((resolve, reject) => {
            fflate.zip({
                'Swatches.json': fflate.strToU8(JSON.stringify(swatches)),
            }, (error, data) => {
                if (error || !data?.length) {
                    reject(error);
                } else {
                    resolve(data);
                }
            });
        });

        return new Blob([zipFileBuffer], { type: 'application/zip' });
    } finally {
        if (colorNamerUuid != null) {
            destroyColorNamer(colorNamerUuid);
        }
    }
}