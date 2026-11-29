/**
 * This file implements the GIMP Palette specification.
 * @see https://developer.gimp.org/core/standards/gpl/
 */

import { favoriteColors } from '@/tools/store/draw-color-picker-state';
import { colorToHex } from '@/lib/color';

import type { RGBAColor } from '@/types';

export async function importPaletteFile(file: File) {

    const reader = file.stream()
        .pipeThrough(new TextDecoderStream())
        .getReader();

    let lineIndex = 0;
    const newFavoriteColors: RGBAColor[] = [];
    const encounteredHex = new Set<string>();

    function onLine(line: string) {
        if (lineIndex === 0 && line !== 'GIMP Palette') {
            throw new Error('[src/modules/file/formats/gpl-open.ts] GPL magic missing');
        }
        if (lineIndex === 1 && line.startsWith('Name: ')) {
            return;
        }
        if ((lineIndex === 1 || lineIndex === 2) && line.startsWith('Columns: ')) {
            return;
        }
        if (line.length === 0 || line.startsWith('#')) {
            return;
        }
        const [r, g, b, ...name] = line.trim().split(/\s+/);
        const [rn, gn, bn] = [parseInt(r), parseInt(g), parseInt(b)];
        if (isNaN(rn) || isNaN(gn) || isNaN(bn)) return;
        if (rn < 0 || rn > 255 || gn < 0 || gn > 255 || bn < 0 || bn > 255) return;
        const color: RGBAColor = {
            is: 'color',
            r: rn / 255,
            g: gn / 255,
            b: bn / 255,
            alpha: 1,
            style: '',
        };
        color.style = colorToHex(color, 'rgba');
        if (name.length > 0) {
            const joinedName = name.join(' ');
            if (!/^(undefined|untitled)$/i.test(joinedName)) {
                color.name = name.join(' ');
            }
        }
        if (!encounteredHex.has(color.style)) {
            encounteredHex.add(color.style);
            newFavoriteColors.push(color);
        }
    }

    let buffer = '';
    while (true) {
        const { value, done } = await reader.read();
        buffer += value ?? '';

        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? '';

        for (const line of lines) {
            onLine(line);
            lineIndex++;
        }
        if (done) break;
    }
    if (buffer) {
        onLine(buffer);
        lineIndex++;
    }

    if (newFavoriteColors.length > 0) {
        favoriteColors.value = newFavoriteColors;
    }
}
