/**
 * This file implements the Design Tokens Community Group JSON (.tokens.json) specification.
 * @see https://design-token-kit.github.io/docs/formats/dtcg/
 */

import { set } from 'lodash';

import { favoriteColors } from '@/tools/store/draw-color-picker-state';
import { createColorNamer, getColorName, destroyColorNamer } from '@/workers/color-namer.interface';

import { convertColorModel } from '@/lib/color';

export async function exportPaletteFile(): Promise<Blob> {
    let colorNamerUuid: string | null = null;
    try {
        colorNamerUuid = createColorNamer();
    } catch (error) {}
    try {

        const tokens: any = {};

        for (const color of favoriteColors.value) {
            const { r, g, b, alpha } = convertColorModel(color, 'rgba');

            const name = color.name ?? ((colorNamerUuid != null) ? await getColorName(colorNamerUuid, color.style) : '');
            set(tokens, name, {
                '$type': 'color',
                '$value': {
                    colorSpace: 'srgb',
                    components: [r, g, b],
                    alpha,
                },
            });
        }

        return new Blob([JSON.stringify(tokens)], { type: 'application/design-tokens+json' });

    } finally {
        if (colorNamerUuid != null) {
            destroyColorNamer(colorNamerUuid);
        }
    }
}
