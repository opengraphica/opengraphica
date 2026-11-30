/**
 * This file implements the Adobe Swatch Exchange specification.
 * @see https://carl.camera/default.aspx?section=color
 * @see https://deepwiki.com/axismaps/colorbrewer/4.1-adobe-swatch-exchange-(ase)-files
 */

import { favoriteColors } from '@/tools/store/draw-color-picker-state';
import { createColorNamer, getColorName, destroyColorNamer } from '@/workers/color-namer.interface';

import { convertColorModel } from '@/lib/color';

const BLOCK_TYPE_COLOR_ENTRY = 0x0001;
const HEADER_MAGIC = [0x41, 0x53, 0x45, 0x46];

export async function exportPaletteFile(): Promise<Blob> {
    let colorNamerUuid: string | null = null;
    try {
        colorNamerUuid = createColorNamer();
    } catch (error) {}
    try {

        const blocks: Uint8Array<ArrayBuffer>[] = [];

        for (const color of favoriteColors.value) {
            const rgbaColor = convertColorModel(color, 'rgba');

            const model = 'RGB ';
            const componentCount = 3;

            let name = color.name ?? ((colorNamerUuid != null) ? await getColorName(colorNamerUuid, color.style) : '');
            name = name.slice(0, 0xfffe);
            const lastNameCode = name.charCodeAt(name.length - 1);
            if (lastNameCode >= 0xd800 && lastNameCode <= 0xdbff) {
                name = name.slice(0, -1);
            }
            const nameLength = name.length + 1;

            const bodyLength = 2 + nameLength * 2 + 4 + componentCount * 4 + 2;
            const block = new Uint8Array(6 + bodyLength);
            const view = new DataView(block.buffer);

            view.setUint16(0, BLOCK_TYPE_COLOR_ENTRY, false);
            view.setUint32(2, bodyLength, false);
            view.setUint16(6, nameLength, false);

            let offset = 8;
            for (let i = 0; i < name.length; i++) {
                view.setUint16(offset, name.charCodeAt(i));
                offset += 2;
            }
            view.setUint16(offset, 0);
            offset += 2;

            for (let i = 0; i < 4; i++) {
                block[offset + i] = model.charCodeAt(i);
            }
            offset += 4;

            view.setFloat32(offset, rgbaColor.r, false);
            offset += 4;
            view.setFloat32(offset, rgbaColor.g, false);
            offset += 4;
            view.setFloat32(offset, rgbaColor.b, false);
            offset += 4;

            const type = color.printType === 'spot' ? 1 : 2;
            view.setUint16(offset, type, false);

            blocks.push(block);
        }

        const header = new Uint8Array(12);
        const headerView = new DataView(header.buffer);
        header.set(HEADER_MAGIC, 0);
        headerView.setUint16(4, 1, false);
        headerView.setUint16(6, 0, false);
        headerView.setUint32(8, blocks.length, false);

        return new Blob([header, ...blocks], {
            type: 'application/x-adobe-ase',
        });
    } finally {
        if (colorNamerUuid != null) {
            destroyColorNamer(colorNamerUuid);
        }
    }
}
