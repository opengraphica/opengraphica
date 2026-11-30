/**
 * Parts of this file were adapted from miniPaint
 * @copyright (c) ViliusL
 * @license MIT https://github.com/viliusle/miniPaint/blob/master/MIT-LICENSE.txt
 *
 * Also mjackson's diff
 * @website https://gist.github.com/mjackson/5311256
 * @license CC BY-SA 3.0 https://creativecommons.org/licenses/by-sa/3.0/deed.en
 */

import { componentToHex, labaToLcha, lchaToLaba, rgbaColorToHex } from './color/common';
import { a98RgbToXyz65 } from './color/a98-rgb';
import { cielabToXyza50 } from './color/cielab';
import { displayP3ToXyz65 } from './color/display-p3';
import { hwbaToRgba, rgbaToHwba } from './color/hwb';
import { linearSrgbaToOklab, oklabToLinearSrgba } from './color/oklab';
import { okhsvToSrgba, srgbaToOkhsv } from './color/okhsv';
import { hslaToRgba, hslaToHsva, rgbaToHsla } from './color/hsl';
import { hsvaToRgba, hsvaToHsla, rgbaToHsva } from './color/hsv';
import { prophotoRgbToXyz50 } from './color/prophoto-rgb';
import { rec2020ToXyz65 } from './color/rec2020';
import {
    srgbChannelToLinearSrgbChannel, linearSrgbChannelToSrgbChannel,
    linearSrgbaToSrgba, srgbaToLinearSrgba
} from './color/srgb';
import { xyza50ToXyza65, xyza65ToLinearSrgba } from './color/xyz';

import {
    ColorModelName, ColorModel, RGBAColor, CMYKAColor, HSLAColor, HSVAColor, LABAColor,
    LCHAColor, ColorSpaceName, XYZAColor, HWBAColor
} from '@/types';

export {
    componentToHex, labaToLcha, lchaToLaba, rgbaColorToHex,
    cielabToXyza50,
    displayP3ToXyz65,
    hwbaToRgba, rgbaToHwba,
    linearSrgbaToOklab, oklabToLinearSrgba,
    srgbChannelToLinearSrgbChannel, linearSrgbChannelToSrgbChannel, linearSrgbaToSrgba, srgbaToLinearSrgba,
    hslaToRgba, hslaToHsva, rgbaToHsla,
    hsvaToRgba, hsvaToHsla, rgbaToHsva,
    okhsvToSrgba, srgbaToOkhsv,
    xyza50ToXyza65, xyza65ToLinearSrgba
};


export function getColorModelName(color: ColorModel): ColorModelName {
    if ((color as RGBAColor).r != null) {
        return 'rgba';
    } else if ((color as CMYKAColor).c != null) {
        return 'cmyka';
    } else if ((color as HSVAColor).v != null) {
        return 'hsva';
    } else if ((color as HSLAColor).l != null) {
        if ((color as LABAColor).b != null) {
            return 'laba';
        } else if ((color as LCHAColor).c != null) {
            return 'lcha';
        }
        return 'hsla';
    } else if ((color as XYZAColor).x != null) {
        return 'xyza';
    } else if ((color as HWBAColor).w != null) {
        return 'hwba';
    }
    return 'rgba';
}

export function generateColorStyle(color: ColorModel, colorModelName: ColorModelName, colorSpace: string): string {
    // TODO - This is a temporary implementation that only works for sRGB.
    // Need to factor in color space mapping. Currently only sRGB available.
    color.style = colorToHex(color, colorModelName);
    return color.style;
}

export function colorToHex(color: ColorModel, colorModelName: ColorModelName): string {
    let rgbaColor: RGBAColor = color as RGBAColor;
    if (colorModelName !== 'rgba') {
        rgbaColor = colorToRgba(color, colorModelName);
    }
    return rgbaColorToHex(rgbaColor);
}

export function hexToColor(hex: string, colorModelName: 'rgba'): RGBAColor;
export function hexToColor(hex: string, colorModelName: 'hsva'): HSVAColor;
export function hexToColor(hex: string, colorModelName: 'hsla'): HSLAColor;
export function hexToColor(hex: string, colorModelName: 'hwba'): HWBAColor;
export function hexToColor(hex: string, colorModelName: 'cmyka'): CMYKAColor;
export function hexToColor(hex: string, colorModelName: 'laba'): LABAColor;
export function hexToColor(hex: string, colorModelName: 'lcha'): LCHAColor;
export function hexToColor(hex: string, colorModelName: 'xyza'): XYZAColor;
export function hexToColor(hex: string, colorModelName: ColorModelName): ColorModel;
export function hexToColor(hex: string, colorModelName: ColorModelName): ColorModel {
    hex = hex.replace('#', '');
    const redHex = hex.length < 6 ? hex.substring(0, 1) + hex.substring(0, 1) : hex.substring(0, 2);
    const greenHex = hex.length < 6 ? hex.substring(1, 2) + hex.substring(1, 2) : hex.substring(2, 4);
    const blueHex = hex.length < 6 ? hex.substring(2, 3) + hex.substring(2, 3) : hex.substring(4, 6);
    const alphaHex = hex.length < 6 ? hex.substring(3, 4) + hex.substring(3, 4) : hex.substring(6, 8);
    const rgbaColor = createColor('rgba', {
        r: parseInt(redHex, 16) / 255,
        g: parseInt(greenHex, 16) / 255,
        b: parseInt(blueHex, 16) / 255,
        alpha: parseInt(alphaHex, 16) / 255,
    }, 'sRGB');
    if (isNaN(rgbaColor.r)) {
        rgbaColor.r = 0;
    }
    if (isNaN(rgbaColor.g)) {
        rgbaColor.g = 0;
    }
    if (isNaN(rgbaColor.b)) {
        rgbaColor.b = 0;
    }
    if (isNaN(rgbaColor.alpha)) {
        rgbaColor.alpha = 1;
    }
    return convertColorModel(rgbaColor, colorModelName);
}


export function colorToCmyka(
    color: Partial<ColorModel>,
    colorModelName: ColorModelName,
): CMYKAColor {
    if (colorModelName === 'cmyka') {

        return color as CMYKAColor;

    } else if (colorModelName === 'rgba') {

        const { r, g, b, alpha, style } = color as RGBAColor;
        const k = 1 - Math.max(r, g, b);
        const c = k === 1 ? 0 : (1 - r - k) / (1 - k);
        const m = k === 1 ? 0 : (1 - g - k) / (1 - k);
        const y = k === 1 ? 0 : (1 - b - k) / (1 - k);
        return { is: 'color', c, m, y, k, alpha, style, displaySpace: 'srgb' };

    }

    console.warn('[src/lib/color.ts] Defaulting color during conversion.', color, colorModelName);
    console.trace();
    return { is: 'color', c: 0, m: 0, y: 0, k: 0, alpha: 1, style: '#000000' };
}

/**
 * Converts a color to the RGB color model in sRGB display color space.
 * @param color The color to convert.
 * @param colorModelName A hint as to which color model the color to convert is using.
 * @param colorConversionSpace The current color space of the color that we are converting.
 */
export function colorToRgba(
    color: Partial<ColorModel>,
    colorModelName: ColorModelName,
    colorConversionSpace?: ColorSpaceName,
): RGBAColor {
    const oldDisplaySpace = color.displaySpace ?? 'srgb';
    const conversionSpace = colorConversionSpace ?? color.conversionSpace ?? 'srgb';

    if (colorModelName === 'cmyka') {

        const { c, m, y, k, alpha, style } = color as CMYKAColor;
        const r = (1 - c) * (1 - k);
        const g = (1 - m) * (1 - k);
        const b = (1 - y) * (1 - k);
        return { is: 'color', r, g, b, alpha, style, displaySpace: 'srgb' };

    } else if (colorModelName === 'hsla') {

        return hslaToRgba(color as HSLAColor);

    } else if (colorModelName === 'hsva') {

        if (oldDisplaySpace === 'display-p3') {
            const displayP3Color = hsvaToRgba(color as HSVAColor);
            displayP3Color.displaySpace = 'display-p3';
            return colorToRgba(displayP3Color, 'rgba', conversionSpace);
        } else if (oldDisplaySpace === 'okhsv') {
            const srgb = okhsvToSrgba(color as HSVAColor);
            if (conversionSpace === 'srgb-linear') {
                return srgbaToLinearSrgba(srgb);
            } else {
                return srgb;
            }
        } else {
            return hsvaToRgba(color as HSVAColor);
        }

    } else if (colorModelName === 'hwba') {

        return hwbaToRgba(color as HWBAColor);

    } else if (colorModelName === 'laba') {

        if (oldDisplaySpace === 'cielab') {
            const linearSrgb = xyza65ToLinearSrgba(xyza50ToXyza65(cielabToXyza50(color as LABAColor)));
            if (conversionSpace === 'srgb-linear') {
                return linearSrgb;
            } else {
                return linearSrgbaToSrgba(linearSrgb);
            }
        } else { // Default to oklab
            const linearSrgb = oklabToLinearSrgba(color);
            if (conversionSpace === 'srgb-linear') {
                return linearSrgb;
            } else {
                return linearSrgbaToSrgba(linearSrgb);
            }
        }

    } else if (colorModelName === 'lcha') {

        if (oldDisplaySpace === 'cielab') {
            const linearSrgb = xyza65ToLinearSrgba(xyza50ToXyza65(cielabToXyza50(lchaToLaba(color))));
            if (conversionSpace === 'srgb-linear') {
                return linearSrgb;
            } else {
                return linearSrgbaToSrgba(linearSrgb);
            }
        } else { // Default to oklab
            const linearSrgb = oklabToLinearSrgba(lchaToLaba(color));
            if (conversionSpace === 'srgb-linear') {
                return linearSrgb;
            } else {
                return linearSrgbaToSrgba(linearSrgb);
            }
        }

    } else if (colorModelName === 'rgba') {

        if (oldDisplaySpace === 'a98-rgb') {
            const linearSrgb = xyza65ToLinearSrgba(a98RgbToXyz65(color as RGBAColor));
            if (conversionSpace === 'srgb') {
                return linearSrgbaToSrgba(linearSrgb);
            } else {
                return linearSrgb;
            }
        } else if (oldDisplaySpace === 'display-p3') {
            const linearSrgb = xyza65ToLinearSrgba(displayP3ToXyz65(color as RGBAColor));
            if (conversionSpace === 'srgb') {
                return linearSrgbaToSrgba(linearSrgb);
            } else {
                return linearSrgb;
            }
        } else if (oldDisplaySpace === 'prophoto-rgb') {
            const linearSrgb = xyza65ToLinearSrgba(xyza50ToXyza65(prophotoRgbToXyz50(color as RGBAColor)));
            if (conversionSpace === 'srgb') {
                return linearSrgbaToSrgba(linearSrgb);
            } else {
                return linearSrgb;
            }
        } else if (oldDisplaySpace === 'rec2020') {
            const linearSrgb = xyza65ToLinearSrgba(rec2020ToXyz65(color as RGBAColor));
            if (conversionSpace === 'srgb') {
                return linearSrgbaToSrgba(linearSrgb);
            } else {
                return linearSrgb;
            }
        } else if (oldDisplaySpace === 'srgb-linear') {
            if (conversionSpace === 'srgb') {
                return linearSrgbaToSrgba(color);
            } else {
                return color as RGBAColor;
            }
        } else {
            if (conversionSpace === 'srgb-linear') {
                return srgbaToLinearSrgba(color);
            } else {
                return color as RGBAColor;
            }
        }

    } else if (colorModelName === 'xyza') {

        if (oldDisplaySpace === 'xyz-d50') {
            const linearSrgb = xyza65ToLinearSrgba(xyza50ToXyza65(color as XYZAColor));
            if (conversionSpace === 'srgb') {
                return linearSrgbaToSrgba(linearSrgb);
            } else {
                return linearSrgb;
            }
        } else { // Assume xyz-d65
            const linearSrgb = xyza65ToLinearSrgba(color as XYZAColor);
            if (conversionSpace === 'srgb') {
                return linearSrgbaToSrgba(linearSrgb);
            } else {
                return linearSrgb;
            }
        }

    } else {

        console.warn('[src/lib/color.ts] Defaulting color during conversion.', color, colorModelName);
        console.trace();
        return { is: 'color', r: 0, g: 0, b: 0, alpha: 1, style: '#000000' };

    }
}

export function colorToHsla(color: Partial<ColorModel>, colorModelName: ColorModelName): HSLAColor {

    if (colorModelName === 'hsla') {

        return color as HSLAColor;

    } if (colorModelName === 'hsva') {

        return hsvaToHsla(color as HSVAColor);

    } else if (colorModelName === 'rgba') {

        return rgbaToHsla(color as RGBAColor);

    } else {

        console.warn('[src/lib/color.ts] Defaulting color during conversion.', color, colorModelName);
        console.trace();
        return { is: 'color', h: 0, s: 0, l: 0, alpha: 1, style: '#000000' };

    }
}

export function colorToHsva(color: Partial<ColorModel>, colorModelName: ColorModelName, colorConversionSpace?: ColorSpaceName): HSVAColor {
    const conversionSpace = colorConversionSpace ?? color.conversionSpace ?? 'srgb';

    if (colorModelName === 'hsla') {

        return hslaToHsva(color as HSLAColor);

    } else if (colorModelName === 'hsva') {

        return color as HSVAColor;

    } else if (colorModelName === 'rgba') {

        if (conversionSpace === 'oklab' || conversionSpace === 'okhsv') {
            const newColor = srgbaToOkhsv(color as RGBAColor);
            newColor.conversionSpace = 'okhsv';
            return newColor;
        } else {
            const newColor = rgbaToHsva(color as RGBAColor);
            newColor.conversionSpace = 'srgb';
            return newColor;
        }

    } else {

        console.warn('[src/lib/color.ts] Defaulting color during conversion.', color, colorModelName);
        console.trace();
        return { is: 'color', h: 0, s: 0, v: 0, alpha: 1, style: '#000000' };

    }
}

export function colorToLcha(color: Partial<ColorModel>, colorModelName: ColorModelName, colorConversionSpace?: ColorSpaceName): LCHAColor {
    const conversionSpace = colorConversionSpace ?? color.conversionSpace ?? 'srgb';

    if (colorModelName === 'lcha') {

        return color as LCHAColor;

    } else if (colorModelName === 'rgba') {

        return labaToLcha(linearSrgbaToOklab(srgbaToLinearSrgba(color)));

    } else {

        console.warn('[src/lib/color.ts] Defaulting color during conversion.', color, colorModelName);
        console.trace();
        return { is: 'color', l: 0, c: 0, h: 0, alpha: 1, style: '#000000' };

    }
}

export function createColor(colorModelName: 'rgba', definition: { r: number; g: number; b: number; alpha: number; }, colorSpace: string, colorConversionSpace?: ColorSpaceName): RGBAColor;
export function createColor(colorModelName: 'hsva', definition: { h: number; s: number; v: number; alpha: number; }, colorSpace: string, colorConversionSpace?: ColorSpaceName): HSVAColor;
export function createColor(colorModelName: 'hsla', definition: { h: number; s: number; l: number; alpha: number; }, colorSpace: string, colorConversionSpace?: ColorSpaceName): HSLAColor;
export function createColor(colorModelName: 'cmyka', definition: { c: number; m: number; y: number; k: number; alpha: number; }, colorSpace: string, colorConversionSpace?: ColorSpaceName): CMYKAColor;
export function createColor(colorModelName: 'laba', definition: { l: number; a: number; b: number; alpha: number; }, colorSpace: string, colorConversionSpace?: ColorSpaceName): LABAColor;
export function createColor(colorModelName: 'lcha', definition: { l: number; c: number; h: number; alpha: number; }, colorSpace: string, colorConversionSpace?: ColorSpaceName): LCHAColor;
export function createColor(colorModelName: ColorModelName, definition: any, colorSpace: string, colorConversionSpace: ColorSpaceName = 'srgb'): ColorModel {
    const color: ColorModel = {
        is: 'color',
        ...definition,
        conversionSpace: colorConversionSpace,
    };
    generateColorStyle(color, colorModelName, colorSpace);
    return color;
}

export function convertColorModel(color: ColorModel, targetColorModelName: 'rgba'): RGBAColor;
export function convertColorModel(color: ColorModel, targetColorModelName: 'hsva'): HSVAColor;
export function convertColorModel(color: ColorModel, targetColorModelName: 'hsla'): HSLAColor;
export function convertColorModel(color: ColorModel, targetColorModelName: 'cmyka'): CMYKAColor;
export function convertColorModel(color: ColorModel, targetColorModelName: ColorModelName): ColorModel;
export function convertColorModel(color: ColorModel, targetColorModelName: ColorModelName): any {
    const currentColorModel = getColorModelName(color);
    if (targetColorModelName === 'cmyka') {
        return colorToCmyka(color, currentColorModel);
    } else if (targetColorModelName === 'hsla') {
        return colorToHsla(color, currentColorModel);
    } else if (targetColorModelName === 'hsva') {
        return colorToHsva(color, currentColorModel);
    } else if (targetColorModelName === 'lcha') {
        return colorToLcha(color, currentColorModel);
    } else if (targetColorModelName === 'rgba') {
        return colorToRgba(color, currentColorModel);
    }
    return color;
}
