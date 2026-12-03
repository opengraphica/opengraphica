import type { RGBAColor, TextDocumentSpanMeta } from '@/types';

// Default settings for styling text.
// WARNING: changing these values can lead to issues with backwards compatibility.
export const textMetaDefaults: TextDocumentSpanMeta<RGBAColor> = Object.freeze({
    direction: 'ltr',
    family: 'Noto Sans',
    size: 32,
    variant: 'regular',
    bold: false,
    oblique: false,
    obliqueAngle: 0,
    underline: null,
    underlineColor: null,
    underlineThickness: 1,
    overline: null,
    overlineColor: null,
    overlineThickness: 1,
    strikethrough: null,
    strikethroughColor: null,
    strikethroughThickness: 1,
    fillColor: { is: 'color', r: 0, g: 0, b: 0, alpha: 1, style: '#000000' } as RGBAColor,
    strokeColor: { is: 'color', r: 0, g: 0, b: 0, alpha: 1, style: '#000000' } as RGBAColor,
    strokeSize: 0,
    strokeJoinType: 'round',
    strokeIsBehind: true,
    tracking: 0,
    leading: 0,
});
