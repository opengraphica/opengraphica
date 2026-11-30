/**
 * This file implements the Adobe Color Table (.act) specification.
 * @see https://www.adobe.com/devnet-apps/photoshop/fileformatashtml/#50577411_pgfId-1070626
 * @see https://colr.app/formats/act/
 */

import { favoriteColors } from '@/tools/store/draw-color-picker-state';

import { convertColorModel } from '@/lib/color';

export async function exportPaletteFile(): Promise<Blob> {

    const bytes = new Uint8Array(772);

    for (const [i, color] of favoriteColors.value.slice(0, 256).entries()) {
        const rgbColor = convertColorModel(color, 'rgba');
        bytes[i * 3] = Math.round(rgbColor.r * 255);
        bytes[i * 3 + 1] = Math.round(rgbColor.g * 255);
        bytes[i * 3 + 2] = Math.round(rgbColor.b * 255);
    }

    bytes[768] = (favoriteColors.value.length >> 8) & 0xff;
    bytes[769] = favoriteColors.value.length & 0xff;
    bytes[770] = 0xff;
    bytes[771] = 0xff;

    return new Blob([bytes], { type: 'application/octet-stream' });

}
