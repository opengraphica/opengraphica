import { srgbChannelToLinearSrgbChannel, linearSrgbChannelToSrgbChannel } from './srgb';
import { linearSrgbaToOklab, oklabToLinearSrgba } from './oklab';

import type { HSVAColor, RGBAColor } from '@/types';

interface ST {
    s: number;
    t: number;
}

interface LC {
    l: number;
    c: number;
}

// Toe function for L_r
function toe(x: number) {
    const k1 = 0.206;
    const k2 = 0.03;
    const k3 = (1 + k1) / (1 + k2);
    return 0.5 * (k3 * x - k1 + Math.sqrt((k3 * x - k1) * (k3 * x - k1) + 4 * k2 * k3 * x));
}
// Inverse toe function for L_r
function toeInv(x: number) {
    const k1 = 0.206;
    const k2 = 0.03;
    const k3 = (1 + k1) / (1 + k2);
    return (x * x + k1 * x) / (k3 * (x + k2));
}
function toST(cusp: LC): ST {
    const { l, c } = cusp;
    return { s: c / l, t: c / (1 - l) };
}

// Finds the maximum saturation possible for a given hue that fits in sRGB
// Saturation here is defined as S = C/L
// a and b must be normalized so a^2 + b^2 == 1
function computeMaxSaturation(a: number, b: number): number {
    // Max saturation will be when one of r, g or b goes below zero.

    // Select different coefficients depending on which component goes below zero first
    let k0, k1, k2, k3, k4, wl, wm, ws;

    if (-1.88170328 * a - 0.80936493 * b > 1) {
        // Red component
        k0 = +1.19086277; k1 = +1.76576728; k2 = +0.59662641; k3 = +0.75515197; k4 = +0.56771245;
        wl = +4.0767416621; wm = -3.3077115913; ws = +0.2309699292;
    } else if (1.81444104 * a - 1.19445276 * b > 1) {
        // Green component
        k0 = +0.73956515; k1 = -0.45954404; k2 = +0.08285427; k3 = +0.12541070; k4 = +0.14503204;
        wl = -1.2684380046; wm = +2.6097574011; ws = -0.3413193965;
    } else {
        // Blue component
        k0 = +1.35733652; k1 = -0.00915799; k2 = -1.15130210; k3 = -0.50559606; k4 = +0.00692167;
        wl = -0.0041960863; wm = -0.7034186147; ws = +1.7076147010;
    }

    // Approximate max saturation using a polynomial:
    let S = k0 + k1 * a + k2 * b + k3 * a * a + k4 * a * b;

    // Do one step Halley's method to get closer
    // this gives an error less than 10e6, except for some blue hues where the dS/dh is close to infinite
    // this should be sufficient for most applications, otherwise do two/three steps

    const k_l = +0.3963377774 * a + 0.2158037573 * b;
    const k_m = -0.1055613458 * a - 0.0638541728 * b;
    const k_s = -0.0894841775 * a - 1.2914855480 * b;

    const l_ = 1 + S * k_l;
    const m_ = 1 + S * k_m;
    const s_ = 1 + S * k_s;

    const l = l_ * l_ * l_;
    const m = m_ * m_ * m_;
    const s = s_ * s_ * s_;

    const l_dS = 3 * k_l * l_ * l_;
    const m_dS = 3 * k_m * m_ * m_;
    const s_dS = 3 * k_s * s_ * s_;

    const l_dS2 = 6 * k_l * k_l * l_;
    const m_dS2 = 6 * k_m * k_m * m_;
    const s_dS2 = 6 * k_s * k_s * s_;

    const f = wl * l + wm * m + ws * s;
    const f1 = wl * l_dS + wm * m_dS + ws * s_dS;
    const f2 = wl * l_dS2 + wm * m_dS2 + ws * s_dS2;

    S = S - f * f1 / (f1 * f1 - 0.5 * f * f2);

    return S;
}
// Finds L_cusp and C_cusp for a given hue
// a and b must be normalized so a^2 + b^2 == 1
function findCusp(a: number, b: number): LC {
    // First, find the maximum saturation (saturation S = C/L)
    const sCusp = computeMaxSaturation(a, b);

    // Convert to linear sRGB to find the first point where at least one of r,g or b >= 1:
    const rgbAtMmax = oklabToLinearSrgba({ l: 1, a: sCusp * a, b: sCusp * b });
    const lCusp = Math.cbrt(1 / Math.max(Math.max(rgbAtMmax.r, rgbAtMmax.g), rgbAtMmax.b));
    const cCusp = lCusp * sCusp;

    return { l: lCusp, c: cCusp };
}

/**
 * Convert oklab hsv color to perceptual RGB
 * @license MIT
 * @website https://bottosson.github.io/posts/colorpicker/
 */
export function okhsvToSrgba(hsva: HSVAColor): RGBAColor {
    const { h, s, v, alpha, style } = hsva;

    const a_ = Math.cos(2 * Math.PI * h);
    const b_ = Math.sin(2 * Math.PI * h);

    const cusp: LC = findCusp(a_, b_);
    const stMax = toST(cusp);
    const sMax = stMax.s;
    const tMax = stMax.t;
    const s0 = 0.5;
    const k = 1 - s0 / sMax;

    // first we compute L and V as if the gamut is a perfect triangle:

    // L, C when v==1:
    const lV = 1 - s * s0 / (s0 + tMax - tMax * k * s);
    const cV = s * tMax * s0 / (s0 + tMax - tMax * k * s);

    let L = v * lV;
    let C = v * cV;

    // then we compensate for both toe and the curved top part of the triangle:
    const lVt = toeInv(lV);
    const cVt = cV * lVt / lV;

    const L_new = toeInv(L);
    C = C * L_new / L;
    L = L_new;

    const rgbScale = oklabToLinearSrgba({ l: lVt, a: a_ * cVt, b: b_ * cVt });
    const scale_L = Math.cbrt(1 / Math.max(Math.max(rgbScale.r, rgbScale.g), Math.max(rgbScale.b, 0)));

    L = L * scale_L;
    C = C * scale_L;

    const rgb = oklabToLinearSrgba({ l: L, a: C * a_, b: C * b_ });
    return {
        is: 'color',
        r: linearSrgbChannelToSrgbChannel(rgb.r) || 0,
        g: linearSrgbChannelToSrgbChannel(rgb.g) || 0,
        b: linearSrgbChannelToSrgbChannel(rgb.b) || 0,
        alpha,
        style,
        displaySpace: 'srgb',
    };
}

export function srgbaToOkhsv(rgba: RGBAColor): HSVAColor {
    const { r, g, b, alpha, style } = rgba;

    const lab = linearSrgbaToOklab({
        r: srgbChannelToLinearSrgbChannel(r),
        g: srgbChannelToLinearSrgbChannel(g),
        b: srgbChannelToLinearSrgbChannel(b),
        alpha,
    });

    let C = Math.sqrt(lab.a * lab.a + lab.b * lab.b);
    const a_ = lab.a / C;
    const b_ = lab.b / C;

    let L = lab.l;
    const h = 0.5 + 0.5 * Math.atan2(-lab.b, -lab.a) / Math.PI;

    const cusp = findCusp(a_, b_);
    const stMax = toST(cusp);
    const sMax = stMax.s;
    const tMax = stMax.t;
    const s0 = 0.5;
    const k = 1 - s0 / sMax;

    // first we find L_v, C_v, L_vt and C_vt

    const t = tMax / (C + L * tMax);
    const lV = t * L;
    const cV = t * C;

    const lVt = toeInv(lV);
    const cVt = cV * lVt / lV;

    // we can then use these to invert the step that compensates for the toe and the curved top part of the triangle:
    const rgbScale = oklabToLinearSrgba({ l: lVt, a: a_ * cVt, b: b_ * cVt });
    const scaleL = Math.cbrt(1 / Math.max(Math.max(rgbScale.r, rgbScale.g), Math.max(rgbScale.b, 0)));

    L = L / scaleL;
    C = C / scaleL;

    C = C * toe(L) / L;
    L = toe(L);

    // we can now compute v and s:

    const v = L / lV;
    const s = (s0 + tMax) * cV / ((tMax * s0) + tMax * k * cV);

    return {
        is: 'color',
        h: h || 0,
        s: s || 0,
        v: v || 0,
        alpha,
        style,
        displaySpace: 'okhsv',
    };
}
