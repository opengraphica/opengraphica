/**
 * This file implements the Krita Palette specification.
 * @see https://docs.krita.org/sl/untranslatable_pages/kpl_defintion.html#kpl-format-definition
 */

import * as fflate from 'fflate';

import { favoriteColors } from '@/tools/store/draw-color-picker-state';
import { createColorNamer, getColorName, destroyColorNamer } from '@/workers/color-namer.interface';

import { indentXml } from '@/lib/xml';

export async function exportPaletteFile(): Promise<Blob> {
    let colorNamerUuid: string | null = null;
    try {
        colorNamerUuid = createColorNamer();
    } catch (error) {}

    try {
        const colorsetXmlDocument = document.implementation.createDocument(null, 'ColorSet', null);
        for (const [colorIndex, color] of favoriteColors.value.entries()) {
            const row = Math.floor(colorIndex / 10);
            const column = colorIndex % 10;
            const name = color.name ?? ((colorNamerUuid != null) ? await getColorName(colorNamerUuid, color.style) : '');
            const colorSetEntry = colorsetXmlDocument.createElement('ColorSetEntry');
            colorSetEntry.setAttribute('id', `${colorIndex + 1}`);
            colorSetEntry.setAttribute('name', name);
            colorSetEntry.setAttribute('bitdepth', 'U8');
            colorSetEntry.setAttribute('spot', 'false');
            const sRGB = colorsetXmlDocument.createElement('sRGB');
            sRGB.setAttribute('r', `${color.r}`);
            sRGB.setAttribute('g', `${color.g}`);
            sRGB.setAttribute('b', `${color.b}`);
            colorSetEntry.append(sRGB);
            const position = colorsetXmlDocument.createElement('Position');
            position.setAttribute('row', `${row}`);
            position.setAttribute('column', `${column}`);
            colorSetEntry.append(position);
            colorsetXmlDocument.documentElement.append(colorSetEntry);
        }
        colorsetXmlDocument.documentElement.setAttribute('comment', '');
        colorsetXmlDocument.documentElement.setAttribute('name', 'OpenGraphica Export');
        colorsetXmlDocument.documentElement.setAttribute('version', '2.0');
        colorsetXmlDocument.documentElement.setAttribute('rows', `${Math.ceil(favoriteColors.value.length / 10)}`);
        colorsetXmlDocument.documentElement.setAttribute('columns', '10');

        const serializer = new XMLSerializer();
        const colorsetXml = fflate.strToU8(
            indentXml(serializer.serializeToString(colorsetXmlDocument)),
        );

        const profilesXml = fflate.strToU8(
            '<Profiles></Profiles>',
        );

        const zipFileBuffer = await new Promise<Uint8Array<ArrayBuffer>>((resolve, reject) => {
            fflate.zip({
                mimetype: [fflate.strToU8('application/x-krita-palette'), { level: 0 }],
                'colorset.xml': colorsetXml,
                'profiles.xml': profilesXml,
            }, (error, data) => {
                if (error || !data?.length) {
                    reject(error);
                } else {
                    resolve(data);
                }
            });
        });

        return new Blob([zipFileBuffer], { type: 'application/x-krita-palette' });
    } finally {
        if (colorNamerUuid != null) {
            destroyColorNamer(colorNamerUuid);
        }
    }
}