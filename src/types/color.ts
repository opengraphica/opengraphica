// WARNING: When updating these types, ensure you also update the validation in file parsers.
export type ColorModelName = 'rgba' | 'cmyka' | 'hsla' | 'hsva' | 'hwba' | 'laba' | 'lcha' | 'xyza';
export type ColorSpaceName = 'srgb' | 'srgb-linear' | 'oklab' | 'okhsv' | 'cielab'
    | 'display-p3' | 'a98-rgb' | 'prophoto-rgb' | 'rec2020' | 'xyz-d65' | 'xyz-d50';

export interface GenericColor {
    is: 'color';
    // CSS or canvas style statement that takes the conversion of
    // image color space to the screen color space into account.
    style: string;
    // Color space used for conversion between color models, where it would
    // otherwise be ambiguous (such as okhsv vs hsv conversion to sRGB)
    conversionSpace?: ColorSpaceName;
    // If you were to draw the color to the screen in its current state,
    // this is the color space that the screen should be configured to accept.
    displaySpace?: ColorSpaceName;
    name?: string;
    printType?: 'spot' | 'process';
}

export interface RGBAColor extends GenericColor {
    r: number;
    g: number;
    b: number;
    alpha: number;
}

export interface CMYKAColor extends GenericColor {
    c: number;
    m: number;
    y: number;
    k: number;
    alpha: number;
}

export interface HSLAColor extends GenericColor {
    h: number;
    s: number;
    l: number;
    alpha: number;
}

export interface HSVAColor extends GenericColor {
    h: number;
    s: number;
    v: number;
    alpha: number;
}

export interface HWBAColor extends GenericColor {
    h: number;
    w: number;
    b: number;
    alpha: number;
}

export interface LABAColor extends GenericColor {
    l: number;
    a: number;
    b: number;
    alpha: number;
}

export interface LCHAColor extends GenericColor {
    l: number;
    c: number;
    h: number;
    alpha: number;
}

export interface XYZAColor extends GenericColor {
    x: number;
    y: number;
    z: number;
    alpha: number;
}

export type ColorModel = RGBAColor | CMYKAColor | HSLAColor | HSVAColor | HWBAColor | LABAColor | LCHAColor | XYZAColor;

type ColorModelNameMap = {
    rgba: RGBAColor;
    cmyka: CMYKAColor;
    hsla: HSLAColor;
    hsva: HSVAColor;
    hwba: HWBAColor;
    laba: LABAColor;
    lcha: LCHAColor;
    xyza: XYZAColor;
};
export type ColorModelNameToModel<T extends ColorModelName> = ColorModelNameMap[T];

export interface GradientStop<T extends ColorModel> {
    percent: number;
    color: T;
}

export interface Gradient<T extends ColorModel> {
    is: 'gradient';
    stops: GradientStop<T>[];
    type: 'linear' | 'radial';
}

export interface LinearGradient<T extends ColorModel> extends Gradient<T> {
    angle: number; // Radians
    type: 'linear';
}

export interface RadialGradient<T extends ColorModel> extends Gradient<T> {
    shape: 'circle' | 'ellipse';
    type: 'radial';
}

export type ColorOrGradient<T extends ColorModel> = T | LinearGradient<T> | RadialGradient<T>;


