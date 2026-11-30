/**
 * This file implements the Photoshop Swatches (.aco) specification.
 * @see https://www.adobe.com/devnet-apps/photoshop/fileformatashtml/#50577411_pgfId-1055819
 * @see https://colr.app/formats/aco/
 */

import { favoriteColors } from '@/tools/store/draw-color-picker-state';
import { createColorNamer, getColorName, destroyColorNamer } from '@/workers/color-namer.interface';

import { convertColorModel } from '@/lib/color';

enum ColorModelOrSpace {
    RGB = 0,
    HSV = 1,
    CMYK = 2,
    LAB = 7,
    GRAYSCALE = 8,
    PANTONE = 3,
    FOCOLTONE = 4,
    TRUMATCH = 5,
    TOYO_88_COLORFINDER = 6,
    HKS = 10,
};

export async function exportPaletteFile(): Promise<Blob> {
    let colorNamerUuid: string | null = null;
    try {
        colorNamerUuid = createColorNamer();
    } catch (error) {}
    try {
        const blocksV1: Uint8Array<ArrayBuffer>[] = [];
        const blocksV2: Uint8Array<ArrayBuffer>[] = [];

        for (const color of favoriteColors.value.slice(0, 65535)) {
            const rgbaColor = convertColorModel(color, 'rgba');

            const modelOrSpaceId = ColorModelOrSpace.RGB;

            let name = color.name ?? ((colorNamerUuid != null) ? await getColorName(colorNamerUuid, color.style) : '');
            name = name.slice(0, 0xfffffffe);
            const lastNameCode = name.charCodeAt(name.length - 1);
            if (lastNameCode >= 0xd800 && lastNameCode <= 0xdbff) {
                name = name.slice(0, -1);
            }
            const nameLength = name.length + 1;

            const bufferV1Length = 10;
            const bufferV2Length = 10 + 4 + nameLength * 2;

            const blockV1 = new Uint8Array(bufferV1Length);
            const viewV1 = new DataView(blockV1.buffer);
            const blockV2 = new Uint8Array(bufferV2Length);
            const viewV2 = new DataView(blockV2.buffer);

            viewV1.setUint16(0, modelOrSpaceId, false);
            viewV2.setUint16(0, modelOrSpaceId, false);

            viewV1.setUint16(2, Math.floor(Math.max(0, Math.min(1, rgbaColor.r)) * 65535), false);
            viewV2.setUint16(2, Math.floor(Math.max(0, Math.min(1, rgbaColor.r)) * 65535), false);
            viewV1.setUint16(4, Math.floor(Math.max(0, Math.min(1, rgbaColor.g)) * 65535), false);
            viewV2.setUint16(4, Math.floor(Math.max(0, Math.min(1, rgbaColor.g)) * 65535), false);
            viewV1.setUint16(6, Math.floor(Math.max(0, Math.min(1, rgbaColor.b)) * 65535), false);
            viewV2.setUint16(6, Math.floor(Math.max(0, Math.min(1, rgbaColor.b)) * 65535), false);
            viewV1.setUint16(8, 0, false);
            viewV2.setUint16(8, 0, false);

            viewV2.setUint32(10, nameLength, false);

            let offset = 14;
            for (let i = 0; i < name.length; i++) {
                viewV2.setUint16(offset, name.charCodeAt(i));
                offset += 2;
            }
            viewV2.setUint16(offset, 0, false);

            blocksV1.push(blockV1);
            blocksV2.push(blockV2);
        }

        const headerV1 = new Uint8Array(4);
        const headerV1View = new DataView(headerV1.buffer);
        headerV1View.setUint16(0, 1, false);
        headerV1View.setUint16(2, blocksV1.length, false);

        const headerV2 = new Uint8Array(4);
        const headerV2View = new DataView(headerV2.buffer);
        headerV2View.setUint16(0, 2, false);
        headerV2View.setUint16(2, blocksV2.length, false);

        return new Blob([headerV1, ...blocksV1, headerV2, ...blocksV2], {
            type: 'application/x-adobe-aco',
        });
    } finally {
        if (colorNamerUuid != null) {
            destroyColorNamer(colorNamerUuid);
        }
    }
}