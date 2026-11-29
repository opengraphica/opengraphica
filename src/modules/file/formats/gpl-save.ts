/**
 * This file implements the GIMP Palette specification.
 * @see https://developer.gimp.org/core/standards/gpl/
 */

import { favoriteColors } from '@/tools/store/draw-color-picker-state';
import { createColorNamer, getColorName, destroyColorNamer } from '@/workers/color-namer.interface';

export async function exportPaletteFile(): Promise<Blob> {
    let colorNamerUuid: string | null = null;
    try {
        colorNamerUuid = createColorNamer();
    } catch (error) {}
    try {
        const lines = [
            'GIMP Palette',
            'Name: OpenGraphica Export',
            'Columns: 0',
            '#',
        ];
        for (const color of favoriteColors.value) {
            const r = Math.round(color.r * 255).toFixed(0);
            const g = Math.round(color.g * 255).toFixed(0);
            const b = Math.round(color.b * 255).toFixed(0);
            const name = color.name ?? ((colorNamerUuid != null) ? await getColorName(colorNamerUuid, color.style) : '');
            lines.push(`${r} ${g} ${b} ${name}`);
        }
        return new Blob([lines.join('\n')], { type: 'application/x-gimp-palette' });
    } finally {
        if (colorNamerUuid != null) {
            destroyColorNamer(colorNamerUuid);
        }
    }
}
