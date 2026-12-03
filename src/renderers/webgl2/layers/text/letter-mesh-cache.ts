import {
    area, inflatePaths, difference, getBounds, pointInPolygon,
    isPositive, Paths64, JoinType, EndType, FillRule
} from 'clipper2-ts';

import { mergeGeometries } from '@/renderers/webgl2/geometries/buffer-geometry-utils';

import { Euler } from 'three/src/math/Euler';
import { Matrix4 } from 'three/src/math/Matrix4';
import { Mesh } from 'three/src/objects/Mesh';
import { Path } from 'three/src/extras/core/Path';
import { Quaternion } from 'three/src/math/Quaternion';
import { Shape } from 'three/src/extras/core/Shape';
import { ShapeGeometry } from 'three/src/geometries/ShapeGeometry';
import { Vector2 } from 'three/src/math/Vector2';
import { Vector3 } from 'three/src/math/Vector3';

import { updateTextMaterial } from './material';

import type { BufferGeometry, Object3D, ShaderMaterial } from 'three';
import type { Glyph } from '@opengraphica/opentype.js';
import type { TextDocumentSpanMeta } from '@/types';

interface GeometryMaterialGroup {
    fill?: string;
    stroke?: string;
    strokeSize?: number;
    strokeJoinType?: TextDocumentSpanMeta['strokeJoinType'];
    glyphGroups: Map<string, GlyphGroup>;
    material?: ShaderMaterial;
    mergedGeometry?: BufferGeometry;
    mergedGeometryKey?: MergedGeometryKey;
    mergedMesh?: Mesh;
}

interface GlyphGroup {
    glyph: Glyph;
    fontName: string;
    instances: GlyphGroupInstance[];
    isFallback: boolean;
}

interface GlyphGroupInstance {
    x: number;
    y: number;
    fontSize: number;
    line: number;
    character: number;
    drawType: 'fill' | 'stroke';
}

interface StagedGlyph {
    glyph: Glyph;
    fontName: string;
    isFallbackFont: boolean;
    line: number;
    character: number;
    x: number;
    y: number;
    fontSize: number;
    fill: string;
    stroke: string;
    strokeSize: number;
    strokeJoinType: TextDocumentSpanMeta['strokeJoinType'];
}

type MergedGeometryKey = Array<number | string | boolean>;

interface GeometryToMerge {
    geometry: BufferGeometry;
    x: number;
    y: number;
    fontSize: number;
}

export class LetterMeshCache {

    order: number = 0;
    parent: Object3D;

    material: ShaderMaterial | undefined;

    glyphGeometries: Map<string, BufferGeometry> = new Map();

    geometryMaterialGroups: Map<string, GeometryMaterialGroup> = new Map();

    stagedGlyphs: Map<number, StagedGlyph> = new Map();

    constructor(parent: Object3D) {
        this.parent = parent;
    }

    setMaterial(material: ShaderMaterial) {
        this.material = material;

        for (const materialGroup of this.geometryMaterialGroups.values()) {
            materialGroup.material?.dispose();
            materialGroup.material = this.material.clone();
            updateTextMaterial(materialGroup.material, { fill: materialGroup.fill ?? materialGroup.stroke });
            if (materialGroup.mergedMesh) {
                materialGroup.mergedMesh.material = materialGroup.material;
            }
        }
    }

    updateFromMaterial(material: ShaderMaterial) {
        if (!this.material) return;

        for (const materialGroup of this.geometryMaterialGroups.values()) {
            if (!materialGroup.material) continue;
            for (const uniformName in materialGroup.material.uniforms) {
                const uniform = materialGroup.material.uniforms[uniformName];
                const newUniform = material.uniforms[uniformName];
                if (!newUniform?.value) continue;
                if (typeof uniform.value === 'number') {
                    uniform.value = newUniform.value;
                }
            }
            materialGroup.material.needsUpdate = true;
        }
    }

    createGlyphGeometryKey(
        glyph: Glyph,
        fontName: string,
        isFallback: boolean,
        offset: number,
        offsetJoinType: TextDocumentSpanMeta['strokeJoinType'],
    ) {
        return (isFallback ? 'fallback,' : '') + fontName + ',' + offset.toFixed(2) + ',' + offsetJoinType + ',' + glyph.unicodes.join(',');
    }

    createGeometryMaterialGroupKey(
        fill?: string,
        stroke?: string,
        strokeSize?: number,
        strokeJoinType?: TextDocumentSpanMeta['strokeJoinType'],
    ) {
        return `${fill}_${stroke}_${strokeSize}_${strokeJoinType}`;
    }

    createGlyphGroupKey(
        glyph: Glyph,
        fontName: string,
        isFallback: boolean,
    ) {
        return (isFallback ? 'fallback,' : '') + fontName + ',' + glyph.unicodes.join(',');
    }

    addLetter(
        glyph: Glyph,
        fontName: string,
        isFallbackFont: boolean,
        line: number,
        character: number,
        x: number,
        y: number,
        fontSize: number,
        fill: string,
        stroke: string,
        strokeSize: number,
        strokeJoinType: TextDocumentSpanMeta['strokeJoinType'],
    ) {
        this.stagedGlyphs.set(line * 10000 + character, {
            glyph,
            fontName,
            isFallbackFont,
            line,
            character,
            x,
            y,
            fontSize,
            fill,
            stroke,
            strokeSize,
            strokeJoinType,
        });
    }

    createLetterGeometry(
        glyph: Glyph,
        fontName: string,
        isFallback: boolean,
        offset: number,
        offsetJoinType: TextDocumentSpanMeta['strokeJoinType'],
    ) {
        const commands = glyph.getPath(0, 0, 100000, {}).commands;
        let currentPath: Path | null = null;

        const clipPaths: Paths64 = [];

        // Translate path commands to segmented polygon paths
        for (const command of commands) {
            if (command.type === 'M' || command.type === 'Z') {
                if (currentPath != null) {
                    if (command.type === 'Z') {
                        currentPath.closePath();
                    }
                    clipPaths.push(currentPath.getPoints());
                    currentPath = null;
                }
            }
            if (command.type === 'M') {
                currentPath = new Path();
                currentPath?.moveTo(command.x, command.y);
            } else if (command.type === 'L') {
                currentPath?.lineTo(command.x, command.y);
            } else if (command.type === 'Q') {
                currentPath?.quadraticCurveTo(command.x1, command.y1, command.x, command.y);
            } else if (command.type === 'C') {
                currentPath?.bezierCurveTo(command.x1, command.y1, command.x2, command.y2, command.x, command.y);
            }
        }
        if (currentPath != null) {
            clipPaths.push(currentPath.getPoints());
        }

        let shapePaths: Paths64 = clipPaths;

        // Offset (for letter stroke)
        if (offset > 0) {
            let joinType = JoinType.Round;
            switch (offsetJoinType) {
                case 'bevel': joinType = JoinType.Bevel; break;
                case 'miter': joinType = JoinType.Miter; break;
                case 'square': joinType = JoinType.Square; break;
            }
            const outer = inflatePaths(
                clipPaths,
                offset / 2,
                joinType,
                EndType.Polygon,
            );
            const inner = inflatePaths(
                clipPaths,
                -offset / 2,
                joinType,
                EndType.Polygon,
            );
            shapePaths = difference(outer, inner, FillRule.NonZero);
        }

        // Find holes
        const holes: Record<number, Paths64> = {};
        const holeIndices = new Set<number>();
        const absoluteAreas = shapePaths.map((path) => Math.abs(area(path)));
        for (let i = shapePaths.length - 1; i >= 0; i--) {
            if (isPositive(shapePaths[i])) continue;
            const holePath = shapePaths[i];
            const holeBounds = getBounds(holePath);
            let parentIndex = -1;
            let smallestParentArea = Infinity;
            const probe = holePath[0];
            for (let j = 0; j < shapePaths.length; j++) {
                if (i === j || !isPositive(shapePaths[j])) continue;
                const parentPath = shapePaths[j];
                const parentBounds = getBounds(parentPath);
                if (
                    holeBounds.left < parentBounds.left ||
                    holeBounds.right > parentBounds.right ||
                    holeBounds.top < parentBounds.top ||
                    holeBounds.bottom > parentBounds.bottom
                ) {
                    continue;
                }
                if (!pointInPolygon(probe, parentPath)) continue;
                const parentArea = absoluteAreas[j];
                if (parentArea < smallestParentArea) {
                    smallestParentArea = parentArea;
                    parentIndex = j;
                }
            }
            if (parentIndex !== -1) {
                holes[parentIndex] ??= [];
                holes[parentIndex].push(holePath);
                holeIndices.add(i);
            }
        }

        // Generate a shape based on polygons and holes
        const shapeGeometries: ShapeGeometry[] = [];
        for (const [pathIndex, path] of shapePaths.entries()) {
            if (holeIndices.has(pathIndex)) continue;
            const shape = new Shape();
            shape.setFromPoints(
                path.map((point) => new Vector2(point.x, point.y)),
            );
            for (const hole of holes[pathIndex] ?? []) {
                shape.holes.push(
                    new Path().setFromPoints(hole.map((point) => new Vector2(point.x, point.y))),
                );
            }
            shapeGeometries.push(new ShapeGeometry(shape));
        }

        // Merge all the shape geometries together for the glyph
        const geometry = shapeGeometries.length == 0
            ? shapeGeometries[0]
            : mergeGeometries(shapeGeometries);
        if (!geometry || shapeGeometries.length > 1) {
            for (const geometry of shapeGeometries) {
                geometry.dispose();
            }
        }

        if (geometry) {
            const geometryKey = this.createGlyphGeometryKey(glyph, fontName, isFallback, offset, offsetJoinType);
            this.glyphGeometries.set(geometryKey, geometry);
        }

        return geometry;
    }

    getOrCreateGeometryMaterialGroup(
        fill?: string,
        stroke?: string,
        strokeSize?: number,
        strokeJoinType?: TextDocumentSpanMeta['strokeJoinType'],
    ) {
        const materialGroupKey = this.createGeometryMaterialGroupKey(fill, stroke, strokeSize, strokeJoinType);
        let materialGroup = this.geometryMaterialGroups.get(materialGroupKey);
        if (materialGroup) return materialGroup;

        materialGroup = {
            glyphGroups: new Map(),
            mergedGeometry: undefined,
            fill,
            stroke,
            strokeSize,
            strokeJoinType,
        };
        this.geometryMaterialGroups.set(materialGroupKey, materialGroup);
        return materialGroup;
    }

    getGlyphGroup(
        materialGroup: GeometryMaterialGroup,
        glyph: Glyph,
        fontName: string,
        isFallback: boolean,
    ) {
        const glyphGroupInstanceKey = this.createGlyphGroupKey(glyph, fontName, isFallback);
        let glyphGroup = materialGroup.glyphGroups.get(glyphGroupInstanceKey);
        if (glyphGroup) return glyphGroup;

        glyphGroup = {
            glyph,
            fontName,
            instances: [],
            isFallback,
        };
        materialGroup.glyphGroups.set(glyphGroupInstanceKey, glyphGroup);
        return glyphGroup;
    }

    mergedGeometryKeyIsEqual(key1?: MergedGeometryKey, key2?: MergedGeometryKey) {
        if (key1 == null || key2 == null) return false;
        if (key1.length !== key2.length) return false;
        for (let i = 0; i < key1.length; i++) {
            if (key1[i] !== key2[i]) return false;
        }
        return true;
    }

    updateGlyphGroupInstance(
        glyphGroupInstances: GlyphGroupInstance[],
        x: number,
        y: number,
        fontSize: number,
        line: number,
        character: number,
        drawType: 'fill' | 'stroke',
    ) {
        let existingInstance: GlyphGroupInstance | undefined;
        for (const instance of glyphGroupInstances) {
            if (line === instance.line && character === instance.character) {
                existingInstance = instance;
                break;
            }
        }
        if (existingInstance) {
            if (existingInstance.x !== x || existingInstance.y !== y || existingInstance.fontSize != fontSize) {
                existingInstance.x = x;
                existingInstance.y = y;
                existingInstance.fontSize = fontSize;
            }
        } else {
            glyphGroupInstances.push({
                x,
                y,
                fontSize,
                line,
                character,
                drawType,
            });
        }
    }

    finalize() {
        // Add new glyphs
        for (const stagedGlyph of this.stagedGlyphs.values()) {
            const { glyph, fontName, isFallbackFont, fill, stroke, strokeSize, strokeJoinType, x, y, fontSize, line, character } = stagedGlyph;

            const fillMaterialGroup = this.getOrCreateGeometryMaterialGroup(fill);
            const fillGlyphGroup = this.getGlyphGroup(fillMaterialGroup, glyph, fontName, isFallbackFont);
            this.updateGlyphGroupInstance(fillGlyphGroup.instances, x, y, fontSize, line, character, 'fill');

            if (strokeSize > 0) {
                const strokeMaterialGroup = this.getOrCreateGeometryMaterialGroup(undefined, stroke, strokeSize, strokeJoinType);
                const strokeGlyphGroup = this.getGlyphGroup(strokeMaterialGroup, glyph, fontName, isFallbackFont);
                this.updateGlyphGroupInstance(strokeGlyphGroup.instances, x, y, fontSize, line, character, 'stroke');
            }
        }

        // Re-generate geometries and remove old glyphs
        const discardedMaterialGroupKeys: string[] = [];
        const usedStagedGlyphs = new Set<number>();
        for (const [materialGroupKey, materialGroup] of this.geometryMaterialGroups.entries()) {
            let isMaterialGroupUsed = false;

            const mergedGeometryKey: MergedGeometryKey = [];
            const geometriesToMerge: GeometryToMerge[] = [];

            const discardedGlyphGroupKeys: string[] = [];
            usedStagedGlyphs.clear();
            const glyphGroupKeys = Array.from(materialGroup.glyphGroups.keys()).sort((a, b) => {
                return (a.startsWith('fallback,') ? 1 : 0) - (b.startsWith('fallback,') ? 1 : 0);
            });
            for (const glyphGroupKey of glyphGroupKeys) {
                const glyphGroup = materialGroup.glyphGroups.get(glyphGroupKey)!;
                let isGlyphGroupUsed = false;

                for (let i = glyphGroup.instances.length - 1; i >= 0; i--) {
                    const glyphInstance = glyphGroup.instances[i];

                    const stagedGlyphKey = glyphInstance.line * 10000 + glyphInstance.character;
                    if (usedStagedGlyphs.has(stagedGlyphKey)) continue;
                    const expectedGlyph = this.stagedGlyphs.get(glyphInstance.line * 10000 + glyphInstance.character);
                    if (
                        expectedGlyph?.glyph !== glyphGroup.glyph
                        || expectedGlyph?.fontName !== glyphGroup.fontName
                        || (
                            materialGroup.fill != null
                                ? expectedGlyph?.fill !== materialGroup.fill
                                : (
                                    expectedGlyph?.stroke !== materialGroup.stroke
                                    || expectedGlyph?.strokeSize !== materialGroup.strokeSize
                                    || expectedGlyph?.strokeJoinType !== materialGroup.strokeJoinType
                                )
                        )
                    ) {
                        glyphGroup.instances.splice(i, 1);
                        continue;
                    }

                    // At this point we know we're using this glyph, so fetch its geometry and add it to
                    // the list of geometries for this specific material to be merged together.
                    usedStagedGlyphs.add(stagedGlyphKey);

                    isMaterialGroupUsed = true;
                    isGlyphGroupUsed = true;

                    const geometryOffset = ((materialGroup.strokeSize ?? 0) / glyphInstance.fontSize) * 100000;
                    const geometryJoinType = materialGroup.strokeJoinType || 'round';
                    const geometryKey = this.createGlyphGeometryKey(
                        glyphGroup.glyph, glyphGroup.fontName, glyphGroup.isFallback, geometryOffset, geometryJoinType,
                    );
                    const geometry = this.glyphGeometries.get(geometryKey) ?? this.createLetterGeometry(
                        glyphGroup.glyph, glyphGroup.fontName, glyphGroup.isFallback, geometryOffset, geometryJoinType,
                    );
                    if (!geometry) continue;

                    mergedGeometryKey.push(glyphGroup.glyph.index);
                    mergedGeometryKey.push(glyphGroup.fontName);
                    mergedGeometryKey.push(glyphGroup.isFallback);
                    mergedGeometryKey.push(glyphInstance.x);
                    mergedGeometryKey.push(glyphInstance.y);
                    mergedGeometryKey.push(glyphInstance.fontSize);

                    geometriesToMerge.push({
                        geometry,
                        x: glyphInstance.x,
                        y: glyphInstance.y,
                        fontSize: glyphInstance.fontSize,
                    });
                }

                if (!isGlyphGroupUsed) {
                    discardedGlyphGroupKeys.push(glyphGroupKey);
                }
            }
            for (const key of discardedGlyphGroupKeys) {
                materialGroup.glyphGroups.delete(key);
            }

            // Create a new merged geometry for letters that don't repeat enough.
            if (!this.mergedGeometryKeyIsEqual(mergedGeometryKey, materialGroup.mergedGeometryKey)) {
                if (materialGroup.mergedMesh) {
                    this.parent.remove(materialGroup.mergedMesh);
                }
                materialGroup.mergedGeometry?.dispose();
                materialGroup.mergedGeometryKey = mergedGeometryKey;

                if (geometriesToMerge.length > 0) {
                    const geometries: BufferGeometry[] = [];
                    for (const geometry of geometriesToMerge) {
                        const matrix = new Matrix4();
                        matrix.compose(
                            new Vector3(geometry.x, geometry.y, 0),
                            new Quaternion().setFromEuler(new Euler(0, 0, 0)),
                            new Vector3(geometry.fontSize * 0.00001, geometry.fontSize * 0.00001, geometry.fontSize * 0.00001),
                        );
                        geometries.push(geometry.geometry.clone().applyMatrix4(matrix));
                    }

                    // Generate the merged geometry and mesh; add to scene
                    materialGroup.mergedGeometry = mergeGeometries(geometries) ?? undefined;
                    if (materialGroup.mergedGeometry) {
                        if (materialGroup.mergedMesh) {
                            if (materialGroup.mergedMesh.geometry !== materialGroup.mergedGeometry) {
                                materialGroup.mergedMesh.geometry.dispose();
                            }
                            materialGroup.mergedMesh.geometry = materialGroup.mergedGeometry;
                        } else {
                            materialGroup.mergedMesh = new Mesh(materialGroup.mergedGeometry, materialGroup.material);
                            materialGroup.mergedMesh.renderOrder = this.order + 0.1 + (materialGroup.fill ? 0.1 : 0);
                        }
                        this.parent.add(materialGroup.mergedMesh);
                    }

                    // Update the material of the merged mesh
                    if (!materialGroup.material) {
                        materialGroup.material = this.material?.clone();
                        if (materialGroup.material) {
                            updateTextMaterial(materialGroup.material, { fill: materialGroup.fill ?? materialGroup.stroke });
                            if (materialGroup.mergedMesh) {
                                materialGroup.mergedMesh.material = materialGroup.material;
                            }
                        }
                    }
                }
            }

            if (!isMaterialGroupUsed) {
                if (materialGroup.mergedMesh) {
                    this.parent.remove(materialGroup.mergedMesh);
                }
                materialGroup.mergedGeometry?.dispose();
                materialGroup.mergedGeometry = undefined;
                materialGroup.material?.dispose();
                materialGroup.material = undefined;
                discardedMaterialGroupKeys.push(materialGroupKey);
            }
        }
        for (const key of discardedMaterialGroupKeys) {
            this.geometryMaterialGroups.delete(key);
        }

        this.stagedGlyphs.clear();
    }

    reorder(order: number) {
        this.order = order;
        for (const materialGroup of this.geometryMaterialGroups.values()) {
            if (materialGroup.mergedMesh) {
                materialGroup.mergedMesh.renderOrder = order + 0.1 + (materialGroup.fill ? 0.1 : 0);
            }
        }
    }

    dispose() {
        this.material = undefined; // Reference only; Expected that the mesh controller disposes of this.

        for (const materialGroup of this.geometryMaterialGroups.values()) {
            if (materialGroup.mergedMesh) {
                materialGroup.mergedMesh.geometry?.dispose();
                this.parent.remove(materialGroup.mergedMesh);
            }
            materialGroup.material?.dispose();
            materialGroup.mergedGeometry?.dispose();
            materialGroup.glyphGroups.clear();
        }
        for (const geometry of this.glyphGeometries.values()) {
            geometry.dispose();
        }

        this.geometryMaterialGroups.clear();
        this.glyphGeometries.clear();
    }
}
