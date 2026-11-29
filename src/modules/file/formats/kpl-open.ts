/**
 * This file implements the Krita Palette specification.
 * @see https://docs.krita.org/sl/untranslatable_pages/kpl_defintion.html#kpl-format-definition
 */

import * as fflate from 'fflate';
import { Profile, Transform, eIntent, color, type RGBColor } from 'jscolorengine';

import { favoriteColors } from '@/tools/store/draw-color-picker-state';
import { colorToHex } from '@/lib/color';

import type { RGBAColor } from '@/types';

interface KplColorProfile {
    name: string;
    profile: Profile;
    colorModelId: string;
    colorDepthId: string;
    transforms: Record<string, Transform>;
}

const gplMagicBytes = new TextEncoder().encode('GIMP Palette\n');

function isGplFile(bytes: Uint8Array) {
    if (bytes.length < gplMagicBytes.length) return false;
    for (let i = 0; i < gplMagicBytes.length; i++) {
        if (bytes[i] !== gplMagicBytes[i]) return false;
    }
    return true;
}

export async function importPaletteFile(file: File) {
    const fileData = new Uint8Array(await file.arrayBuffer());

    if (isGplFile(fileData)) {
        const { importPaletteFile } = await import('./gpl-open');
        return await importPaletteFile(file);
    }

    const newFavoriteColors: RGBAColor[] = [];
    const encounteredHex = new Set<string>();

    const archive = await new Promise<fflate.Unzipped>((resolve, reject) => {
        fflate.unzip(fileData, {}, (error, data) => {
            if (error) {
                reject(error);
            } else {
                resolve(data);
            }
        });
    });

    const textDecoder = new TextDecoder();

    if (!archive['mimetype']) {
        throw new Error('[src/modules/file/formats/kpl-open.ts] Missing mimetype.');
    }
    const mimetype = textDecoder.decode(archive['mimetype']);
    if (mimetype !== 'application/x-krita-palette') {
        throw new Error('[src/modules/file/formats/kpl-open.ts] Wrong mimetype.');
    }

    if (!archive['profiles.xml']) {
        throw new Error('[src/modules/file/formats/kpl-open.ts] Missing profiles.xml.');
    }
    const profiles = new DOMParser().parseFromString(textDecoder.decode(archive['profiles.xml']), 'text/xml');
    if (profiles.documentElement.tagName !== 'Profiles') {
        throw new Error('[src/modules/file/formats/kpl-open.ts] Malformed profiles.xml.');
    }
    const profilesMap: Record<string, KplColorProfile> = {};
    for (const profile of Array.from(profiles.documentElement.children).filter((element) => element.tagName === 'Profile')) {
        const name = profile.getAttribute('name');
        const filename = profile.getAttribute('filename');
        const colorDepthId = profile.getAttribute('colorDepthId');
        const colorModelId = profile.getAttribute('colorModelId');
        if (!name || !filename || !archive[filename] || !colorDepthId || !colorModelId) continue;
        const fileBytes = archive[filename];
        try {
            const colorEngineProfile = new Profile(fileBytes);
            if (!colorEngineProfile.loaded) continue;
            profilesMap[name] = {
                name,
                profile: colorEngineProfile,
                colorDepthId,
                colorModelId,
                transforms: {},
            };
        } catch (error) {
            console.warn('[src/modules/file/formats/kpl-open.ts] Error loading icc profile.', error);
            continue;
        }
    }

    if (!archive['colorset.xml']) {
        throw new Error('[src/modules/file/formats/kpl-open.ts] Missing colorset.xml.');
    }
    const colorset = new DOMParser().parseFromString(textDecoder.decode(archive['colorset.xml']), 'text/xml');
    if (colorset.documentElement.tagName !== 'ColorSet') {
        throw new Error('[src/modules/file/formats/kpl-open.ts] Malformed colorset.xml.');
    }
    for (const childElement of Array.from(colorset.documentElement.children)) {
        if (childElement.tagName === 'ColorSetEntry') {
            parseColorSetEntry(childElement, newFavoriteColors, encounteredHex, profilesMap);
        } else if (childElement.tagName === 'Group') {
            parseGroup(childElement, newFavoriteColors, encounteredHex, profilesMap);
        }
    }

    if (newFavoriteColors.length > 0) {
        favoriteColors.value = newFavoriteColors;
    }

}

function parseColorSetEntry(
    colorSetEntry: Element,
    newFavoriteColors: RGBAColor[],
    encounteredHex: Set<string>,
    profilesMap: Record<string, KplColorProfile>,
) {
    const name = colorSetEntry.getAttribute('name');
    for (const childElement of Array.from(colorSetEntry.children)) {
        switch (childElement.tagName) {
            case 'Gray': {
                const space = childElement.getAttribute('space') ?? '';
                const g = childElement.getAttribute('g');
                if (!space || !g || !profilesMap[space]) continue;
                const gn = parseFloat(g);
                if (isNaN(gn)) continue;
                let transform = profilesMap[space].transforms['srgb'];
                if (!transform) {
                    transform = new Transform();
                    transform.create(profilesMap[space].profile, '*sRGB', eIntent.relative);
                    profilesMap[space].transforms['srgb'] = transform;
                }
                const result = transform.transform<RGBColor>(color.Gray(gn));
                addSrgbColor(newFavoriteColors, encounteredHex, name, result.R, result.G, result.B);
                break;
            }
            case 'sRGB': {
                const r = childElement.getAttribute('r');
                const g = childElement.getAttribute('g');
                const b = childElement.getAttribute('b');
                if (!r || !g || !b) continue;
                const [rn, gn, bn] = [parseFloat(r), parseFloat(g), parseFloat(b)];
                if (isNaN(rn) || isNaN(gn) || isNaN(bn)) continue;
                addSrgbColor(newFavoriteColors, encounteredHex, name, rn, gn, bn);
                break;
            }
            case 'RGB': {
                const space = childElement.getAttribute('space');
                const r = childElement.getAttribute('r');
                const g = childElement.getAttribute('g');
                const b = childElement.getAttribute('b');
                if (!space || !r || !g || !b || !profilesMap[space]) continue;
                const [rn, gn, bn] = [parseFloat(r), parseFloat(g), parseFloat(b)];
                if (isNaN(rn) || isNaN(gn) || isNaN(bn)) continue;
                let transform = profilesMap[space].transforms['srgb'];
                if (!transform) {
                    transform = new Transform();
                    transform.create(profilesMap[space].profile, '*sRGB', eIntent.relative);
                    profilesMap[space].transforms['srgb'] = transform;
                }
                const result = transform.transform<RGBColor>(color.RGB(rn, gn, bn));
                addSrgbColor(newFavoriteColors, encounteredHex, name, result.R, result.G, result.B);
                break;
            }
            case 'XYZ': {
                const space = childElement.getAttribute('space');
                const x = childElement.getAttribute('x');
                const y = childElement.getAttribute('y');
                const z = childElement.getAttribute('z');
                if (!space || !x || !y || !z || !profilesMap[space]) continue;
                const [xn, yn, zn] = [parseFloat(x), parseFloat(y), parseFloat(z)];
                if (isNaN(xn) || isNaN(yn) || isNaN(zn)) continue;
                let transform = profilesMap[space].transforms['srgb'];
                if (!transform) {
                    transform = new Transform();
                    transform.create(profilesMap[space].profile, '*sRGB', eIntent.relative);
                    profilesMap[space].transforms['srgb'] = transform;
                }
                const result = transform.transform<RGBColor>(color.XYZ(xn, yn, zn));
                addSrgbColor(newFavoriteColors, encounteredHex, name, result.R, result.G, result.B);
                break;
            }
            case 'CMYK': {
                const space = childElement.getAttribute('space');
                const c = childElement.getAttribute('c');
                const m = childElement.getAttribute('m');
                const y = childElement.getAttribute('y');
                const k = childElement.getAttribute('k');
                if (!space || !c || !m || !y || !k || !profilesMap[space]) continue;
                const [cn, mn, yn, kn] = [parseFloat(c), parseFloat(m), parseFloat(y), parseFloat(k)];
                if (isNaN(cn) || isNaN(mn) || isNaN(yn) || isNaN(kn)) continue;
                let transform = profilesMap[space].transforms['srgb'];
                if (!transform) {
                    transform = new Transform();
                    transform.create(profilesMap[space].profile, '*sRGB', eIntent.relative);
                    profilesMap[space].transforms['srgb'] = transform;
                }
                const result = transform.transform<RGBColor>(color.CMYK(cn, mn, yn, kn));
                addSrgbColor(newFavoriteColors, encounteredHex, name, result.R, result.G, result.B);
                break;
            }
            case 'Lab': {
                const space = childElement.getAttribute('space');
                const l = childElement.getAttribute('L');
                const a = childElement.getAttribute('a');
                const b = childElement.getAttribute('b');
                if (!space || !l || !a || !b || !profilesMap[space]) continue;
                const [ln, an, bn] = [parseFloat(l), parseFloat(a), parseFloat(b)];
                if (isNaN(ln) || isNaN(an) || isNaN(bn)) continue;
                let transform = profilesMap[space].transforms['srgb'];
                if (!transform) {
                    transform = new Transform();
                    transform.create(profilesMap[space].profile, '*sRGB', eIntent.relative);
                    profilesMap[space].transforms['srgb'] = transform;
                }
                const result = transform.transform<RGBColor>(color.Lab(ln, an, bn));
                addSrgbColor(newFavoriteColors, encounteredHex, name, result.R, result.G, result.B);
                break;
            }
        }
    }
}

function parseGroup(
    group: Element,
    newFavoriteColors: RGBAColor[],
    encounteredHex: Set<string>,
    profilesMap: Record<string, KplColorProfile>,
) {
    for (const childElement of Array.from(group.children)) {
        if (childElement.tagName === 'ColorSetEntry') {
            parseColorSetEntry(childElement, newFavoriteColors, encounteredHex, profilesMap);
        }
    }
}

function addSrgbColor(newFavoriteColors: RGBAColor[], encounteredHex: Set<string>, name: string | null, r: number, g: number, b: number) {
    const newColor: RGBAColor = {
        is: 'color',
        r: Math.max(0, Math.min(1, r)),
        g: Math.max(0, Math.min(1, g)),
        b: Math.max(0, Math.min(1, b)),
        alpha: 1,
        style: '',
    };
    newColor.style = colorToHex(newColor, 'rgba');
    if (name != null) {
        newColor.name = name;
    }
    if (!encounteredHex.has(newColor.style)) {
        encounteredHex.add(newColor.style);
        newFavoriteColors.push(newColor);
    }
}