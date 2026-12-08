/**
 * Parts of this file were adapted from miniPaint
 * @copyright (c) ViliusL
 * @license MIT https://github.com/viliusle/miniPaint/blob/master/MIT-LICENSE.txt
 */

import { saveAs } from 'file-saver';

import { t } from '@/i18n';

import workingFileStore, {
    getCanvasRenderingContext2DSettings,
    getLayersByType,
    ensureUniqueLayerSiblingName
} from '@/store/working-file';
import editorStore from '@/store/editor';
import { createStoredImage } from '@/store/image';
import historyStore from '@/store/history';

import { createDataUriFromBlob } from '@/lib/binary';
import { drawWorkingFileToCanvas2d } from '@/lib/canvas';
import appEmitter from '@/lib/emitter';
import { generateImageBlobHash } from '@/lib/hash';
import { getImageDataEmptyBounds, getImageDataFromCanvas, resizeImage } from '@/lib/image';
import { findPointListBounds, limitMaxDimension } from '@/lib/math';
import { knownFileExtensions } from '@/lib/regex';

import { InsertLayerAction } from '@/actions/insert-layer';

import { activeSelectionMask, appliedSelectionMask } from '@/tools/store/selection-state';

import { useRenderer } from '@/renderers';

// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore
import GIF from '@/lib/gif.js';

import type { WorkingFileRasterSequenceLayer, FileSystemFileHandle, ColorModel } from '@/types';

declare class ClipboardItem {
    constructor(data: { [mimeType: string]: Blob; });
}

export interface ExportAsImageOptions {
    fileName?: string;
    fileType: 'png' | 'jpg' | 'jxl' | 'webp' | 'gif' | 'bmp' | 'tiff' | 'svg';
    layerSelection?: 'all' | 'selected';
    cameraTransform?: DOMMatrix;
    applySelectionMask?: boolean;
    quality?: number;
    maxFileSize?: number;
    toCanvas?: boolean;
    toClipboard?: boolean;
    toBlob?: boolean;
    toFileHandle?: FileSystemFileHandle | null;
    toNewLayer?: boolean;
    autoCrop?: boolean;
    dithering?: string;
    disableBackground?: boolean;
    generateImageHash?: boolean;
}

export interface ExportAsImageResults {
    blob?: Blob;
    canvas?: HTMLCanvasElement;
    generatedImageHash: string;
}

const extensionToMimeType: { [key: string]: string; } = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jxl: 'image/jxl',
    webp: 'image/webp',
    gif: 'image/gif',
    bmp: 'image/bmp',
    tiff: 'image/tiff',
    svg: 'image/svg+xml',
};

export async function exportAsImage(options: ExportAsImageOptions): Promise<ExportAsImageResults> {
    const results: ExportAsImageResults = {
        generatedImageHash: '',
    };
    return await new Promise<ExportAsImageResults>(async (resolve, reject) => {
        try {
            const fileName = (options.fileName || 'image').replace(knownFileExtensions, '') + '.' + options.fileType;
            const mimeType: string = extensionToMimeType[options.fileType];

            if (!isfileFormatSupported(mimeType)) {
                reject(new Error('File format not supported.'));
                return;
            }

            const renderer = await useRenderer();

            let canvas = document.createElement('canvas');
            const { width: fullWidth, height: fullHeight } = workingFileStore.state;
            const { width, height } = limitMaxDimension(fullWidth, fullHeight, await renderer.getMaxTextureSize());
            canvas.width = width;
            canvas.height = height;

            if (options.toNewLayer) {
                const maxTextureSize = await renderer.getMaxTextureSize();
                const { width: textureWidth, height: textureHeight } = limitMaxDimension(width, height, maxTextureSize);
                canvas.width = textureWidth;
                canvas.height = textureHeight;
            }

            if (!['image/gif'].includes(mimeType)) {
                const snapshotBitmap = await renderer.takeSnapshot(width, height, {
                    cameraTransform: options.cameraTransform,
                    layerIds: options.layerSelection === 'selected' ? workingFileStore.state.selectedLayerIds : undefined,
                    applySelectionMask: options.applySelectionMask && (activeSelectionMask.value != null || appliedSelectionMask.value != null),
                    disableBackground: options.disableBackground,
                });
                const ctx = canvas.getContext('2d', getCanvasRenderingContext2DSettings()) as CanvasRenderingContext2D;
                ctx.scale(canvas.width / width, canvas.height / height);
                ctx.drawImage(snapshotBitmap, 0, 0);
                snapshotBitmap.close();
            }

            autoCropProcess:
            if (options.autoCrop) {
                const emptyBounds = getImageDataEmptyBounds(getImageDataFromCanvas(canvas));
                const emptyCropBounds = findPointListBounds([
                    new DOMPoint(emptyBounds.left, emptyBounds.top),
                    new DOMPoint(emptyBounds.right, emptyBounds.top),
                    new DOMPoint(emptyBounds.left, emptyBounds.bottom),
                    new DOMPoint(emptyBounds.right, emptyBounds.bottom),
                ]);
                const workingCanvas = document.createElement('canvas');
                workingCanvas.width = Math.ceil(emptyCropBounds.right - emptyCropBounds.left);
                workingCanvas.height = Math.ceil(emptyCropBounds.bottom - emptyCropBounds.top);
                const workingCanvasCtx = workingCanvas.getContext('2d', getCanvasRenderingContext2DSettings());
                if (!workingCanvasCtx) break autoCropProcess;
                workingCanvasCtx.save();
                workingCanvasCtx.globalCompositeOperation = 'copy';
                workingCanvasCtx.translate(-emptyCropBounds.left, -emptyCropBounds.top);
                workingCanvasCtx.drawImage(canvas, 0, 0);
                workingCanvasCtx.restore();
                canvas = workingCanvas;
            }

            if (options.toCanvas) {
                results.canvas = canvas;
                resolve(results);
            } else if (options.toNewLayer) {
                historyStore.dispatch('runAction', {
                    action: new InsertLayerAction({
                        type: 'raster',
                        name: ensureUniqueLayerSiblingName(workingFileStore.state.layers[0]?.id, 'Flattened Image'),
                        width: canvas.width,
                        height: canvas.height,
                        transform: new DOMMatrix().scaleSelf(width / canvas.width, height / canvas.height),
                        data: {
                            sourceUuid: await createStoredImage(canvas),
                        },
                    }),
                });
            } else if (options.toClipboard) {
                if (await promptClipboardWritePermission()) {
                    canvas.toBlob(async (blob) => {
                        if (blob) {
                            try {
                                const data = [new ClipboardItem({ [blob.type]: blob })];
                                await (navigator.clipboard as any).write(data);
                                if (options.generateImageHash) {
                                    try {
                                        results.generatedImageHash = await generateImageBlobHash(blob);
                                    } catch (error) {
                                        // Ignore hash generation
                                    }
                                }
                                resolve(results);
                            } catch (error: any) {
                                reject(new Error('Error writing to clipboard.'));
                            }
                        } else {
                            reject(new Error('Image blob was not created.'));
                        }
                    });
                } else {
                    reject(new Error('Clipboard copy not supported.'));
                }
            } else if (mimeType === 'image/gif') {
                convertCanvasToGifBlob(canvas, options).then((blob) => {
                    if (blob) {
                        if (options.toBlob) {
                            results.blob = blob;
                        } else {
                            save(blob, fileName, options.toFileHandle);
                        }
                        resolve(results);
                    } else {
                        reject(new Error('Image blob was not created.'));
                    }
                });
            } else if (mimeType === 'image/svg+xml') {
                const { serializeWorkingFile } = await import('@/modules/file/formats/svg-save');
                const blob = await serializeWorkingFile({
                    layerSelection: options.layerSelection,
                });
                if (blob) {
                    if (options.toBlob) {
                        results.blob = blob;
                    } else {
                        save(blob, fileName, options.toFileHandle);
                    }
                    resolve(results);
                } else {
                    reject(new Error('Image blob was not created.'));
                }
            } else {
                const blob = await toBlobWithMaxFileSize(canvas, options.maxFileSize ?? Infinity, mimeType, options.quality);
                if (blob) {
                    if (options.toBlob) {
                        results.blob = blob;
                    } else {
                        save(blob, fileName, options.toFileHandle);
                    }
                    resolve(results);
                } else {
                    reject(new Error('Image blob was not created.'));
                }
            }
        } catch (error) {
            console.error('[src/modules/file/export.ts]', error);
            reject(new Error('An unexpected error occurred.'));
        }
    });
}

async function toBlobWithMaxFileSize(
    canvas: HTMLCanvasElement,
    fileSize: number,
    mimeType: string,
    quality: number | undefined,
): Promise<Blob | null> {
    const getBlob = (c: HTMLCanvasElement) =>
        new Promise<Blob | null>(resolve => c.toBlob(resolve, mimeType, quality));

    const initialBlob = await getBlob(canvas);
    if (!initialBlob) return null;
    if (initialBlob.size <= fileSize) {
        return initialBlob;
    }

    let low = 0.05;
    let high = 1.0;
    let bestBlob = initialBlob;
    for (let i = 0; i < 6; i++) {
        const mid = (low + high) / 2;
        const targetWidth = Math.max(1, Math.round(canvas.width * mid));
        const targetHeight = Math.max(1, Math.round(canvas.height * mid));

        const resizedCanvas = await resizeImage(canvas, targetWidth, targetHeight);
        const blob = await getBlob(resizedCanvas);
        if (!blob) continue;

        if (blob.size < fileSize) {
            bestBlob = blob;
            if (blob.size >= fileSize * 0.9) {
                break;
            }
            low = mid;
        } else {
            high = mid;
        }
    }

    return bestBlob;
}

export async function save(blob: Blob, fileName: string, fileHandle?: FileSystemFileHandle | null) {
    if (window.Capacitor?.isNativePlatform()) {
        const { Directory, Filesystem } = await import('@capacitor/filesystem');
        const { MediaScanner } = await import('@opengraphica/capacitor-media-scanner');
        const { default: writeBlob } = await import('capacitor-blob-writer');
        if (!await Filesystem.checkPermissions()) {
            await Filesystem.requestPermissions();
        }
        const writtenFileUri = await writeBlob({
            path: fileName,
            blob,
            directory: Directory.Documents,
            recursive: true,
        });
        MediaScanner.scanFile({
            path: writtenFileUri,
            mimeType: blob.type,
        });
        appEmitter.emit('app.notify', {
            type: 'info',
            message: t('module.fileExport.nativeSaveToast'),
            duration: 5000,
        });
    } else if (fileHandle) {
        const writable = await fileHandle.createWritable();
        await writable.write(blob);
        await writable.close();
    } else {
        saveAs(blob, fileName);
    }
}

export function isfileFormatSupported(extensionOrMimeType: string) {
    const mimeType = extensionToMimeType[extensionOrMimeType] || extensionOrMimeType;
    if (mimeType === 'image/svg+xml') return true;
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const data = canvas.toDataURL(mimeType);
    const actualType = data.replace(/^data:([^;]*).*/, '$1');
    if (mimeType === 'image/gif') {
        return true;
    }
    else if (mimeType != actualType && mimeType != 'text/plain') {
        return false;
    }
    return true;
}

export async function promptClipboardWritePermission(): Promise<boolean> {
    try {
        // The clipboard-write permission is granted automatically to pages
        // when they are the active tab. So it's not required, but it's more safe.
        const { state } = await navigator.permissions.query({ name: 'clipboard-write' } as any);
        return state === 'granted';
    }
    catch (error: any) {
        if (error.toString() === `TypeError: 'clipboard-write' (value of 'name' member of PermissionDescriptor) is not a valid value for enumeration PermissionName.` && (window as any).ClipboardItem) {
            return true;
        }
        // Browser compatibility / Security error (ONLY HTTPS) ...
        return false;
    }
}

export async function convertCanvasToGifBlob(canvas: HTMLCanvasElement, options: ExportAsImageOptions): Promise<Blob> {
    const quality = options.quality == null ? 1 : options.quality;

    const rasterSequenceLayers = getLayersByType('rasterSequence') as WorkingFileRasterSequenceLayer<ColorModel>[];
    const significantFramesSet = new Set<number>();
    for (const layer of rasterSequenceLayers) {
        for (const frame of layer.data.sequence) {
            significantFramesSet.add(frame.start);
            significantFramesSet.add(frame.end);
        }
    }
    const significantFrames = [...significantFramesSet].sort((a, b) => {
        return a < b ? -1 : 1;
    });
    const minimumFrameTime = 10;
    const frameTimes: number[] = [significantFrames[0]];
    let previousFrame: number = significantFrames[0];
    for (const frame of significantFrames.slice(1)) {
        if (frame > previousFrame + minimumFrameTime) {
            previousFrame = Math.floor(Math.floor(frame / minimumFrameTime) * minimumFrameTime);
            if (frame % minimumFrameTime !== 0) {
                previousFrame += minimumFrameTime;
            }
            frameTimes.push(previousFrame);
        }
    }
    if (frameTimes.length === 1) {
        frameTimes.push(100);
    }

    const gifSettings = {
        workers: navigator.hardwareConcurrency || 4,
        quality: Math.round(1 + ((1 - quality) * 29)), // 1-30, lower is better
        repeat: 0,
        width: workingFileStore.get('width'),
        height: workingFileStore.get('height'),
        dither: options.dithering,
        workerScript: './js/workers/gif.worker.js',
    };
    const gif = new GIF(gifSettings);

    const ctx = canvas.getContext('2d', getCanvasRenderingContext2DSettings()) as CanvasRenderingContext2D;
    const originalTimelineCursorPosition = editorStore.get('timelineCursor');
    ctx.imageSmoothingEnabled = false;
    for (let i = 0; i < frameTimes.length - 1; i++) {
        const frameTime = frameTimes[i];
        const delay = frameTimes[i + 1] - frameTimes[i];
        editorStore.dispatch('setTimelineCursor', frameTime);
        ctx.clearRect(0, 0, gifSettings.width, gifSettings.height);
        drawWorkingFileToCanvas2d(canvas, ctx, {
            force2dRenderer: true,
            selectedLayersOnly: options.layerSelection === 'selected',
        });
        gif.addFrame(ctx, { copy: true, delay: delay });
    }
    editorStore.dispatch('setTimelineCursor', originalTimelineCursorPosition);

    return new Promise<Blob>((resolve) => {
        gif.on('finished', (blob: Blob) => {
            resolve(blob);
        });
        gif.render();
    });
}

export function flattenToNewLayer() {
    exportAsImage({
        fileType: 'png',
        toNewLayer: true,
    });
}
