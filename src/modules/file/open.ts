/**
 * Parts of this file were adapted from miniPaint
 * @copyright (c) ViliusL
 * @license MIT https://github.com/viliusle/miniPaint/blob/master/MIT-LICENSE.txt
 */

import { nextTick, watch, type Ref } from 'vue';

import { useRenderer } from '@/renderers';
import { t } from '@/i18n';

import canvasStore from '@/store/canvas';
import editorStore from '@/store/editor';
import historyStore from '@/store/history';
import { deleteAllStoredFonts, createStoredFont } from '@/store/font';
import { createStoredImage } from '@/store/image';
import { createStoredSvg } from '@/store/svg';
import { createStoredVideo } from '@/store/video';
import preferencesStore from '@/store/preferences';
import workingFileStore, {
    getCanvasRenderingContext2DSettings, calculateLayerOrder, discardAllUnusedMasks, type WorkingFileState
} from '@/store/working-file';
import { readWorkingFile, readStoredFonts } from '@/store/data/working-file-database';
import { discardActiveSelectionMask, discardAppliedSelectionMask, activeSelectionPath, appliedSelectionPaths } from '@/tools/store/selection-state';

import { BaseAction } from '@/actions/base';
import { BundleAction } from '@/actions/bundle';
import { UpdateFileAction } from '@/actions/update-file';
import { CreateFileAction } from '@/actions/create-file';
import { InsertLayerAction } from '@/actions/insert-layer';

import { useWebdavClient } from '@/composables/webdav-client';

import { knownFileExtensions } from '@/lib/regex';
import appEmitter from '@/lib/emitter';
import { getMimeTypeForExtension } from '@/lib/file';
import { resizeImage } from '@/lib/image';
import { limitMaxDimension } from '@/lib/math';

import type {
    FileSystemFileHandle,
    ColorModel,
    InsertRasterLayerOptions, InsertRasterSequenceLayerOptions, InsertVectorLayerOptions,
    InsertVideoLayerOptions, WorkingFileRasterSequenceLayer, InsertAnyLayerOptions
} from '@/types';

const devicePixelRatio = window.devicePixelRatio ?? 1;

interface FileDialogOpenOptions {
    insert?: boolean; // False will create a new document, true inserts into current document.
    accept?: string; // Mime type of files to accept, same as input "accept" attribute.
    cancelRef?: Ref<boolean>;
    fileDiscardConfirmed?: boolean;
    pageX?: number;
    pageY?: number;
}

interface FileListOpenOptions {
    files?: FileList | Array<File>;
    dialogOptions?: FileDialogOpenOptions;
}

export async function openChooseSource(options: FileDialogOpenOptions = {}) {
    if (!options?.fileDiscardConfirmed && historyStore.get('hasUnsavedChanges')) {
        const { runModule } = await import('@/modules');
        runModule('file', 'openConfirm');
        return;
    }

    const { connected: isWebdavClientConnected } = useWebdavClient();
    if (isWebdavClientConnected.value) {
        const { runModule } = await import('@/modules');
        runModule('file', 'openWebdavExplorer');
    } else {
        openFromFileDialog({});
    }
}

export async function openFromFileDialog(options: FileDialogOpenOptions = {}): Promise<void> {

    // We're working with new APIs
    let isTryOldApi = true;
    tryShowOpenFilePicker:
    if (
        window.isSecureContext
        && window.showOpenFilePicker
        && window.location.protocol !== 'file:'
    ) {
        isTryOldApi = false;
        const showTimestamp = window.performance.now();
        let fileHandles: FileSystemFileHandle[];
        try {
            fileHandles = await window.showOpenFilePicker({
                multiple: true,
                types: [
                    {
                        description: 'Images / Videos',
                        accept: {
                            'text/plain': ['.json'],
                            'image/*': ['.ora'],
                            'video/*': [],
                        },
                    },
                ],
            }) as never;
        } catch (error: any) {
            if (
                error?.message.includes('The user aborted a request')
                && window.performance.now() - showTimestamp < 250
            ) {
                isTryOldApi = true;
                break tryShowOpenFilePicker;
            } else {
                throw error;
            }
        }
        const files: File[] = [];
        let firstFileHandle: FileSystemFileHandle | null = null;
        for (const fileHandle of fileHandles) {
            if (fileHandle.kind === 'file') {
                if (!firstFileHandle) {
                    firstFileHandle = fileHandle as FileSystemFileHandle;
                }
                files.push(await (fileHandle as FileSystemFileHandle).getFile());
            }
        }
        if (files.length > 0) {
            await openFromFileList({ files, dialogOptions: options });
            if (!options.insert && firstFileHandle) {
                workingFileStore.set('fileHandle', firstFileHandle);
            }
        }
    }

    // Peasant old Javascript manual labor.
    if (isTryOldApi) {
        // This container and the file input is purposely left in the dom after creation in order to avoid
        // several bugs revolving around the fact that browsers give you no information if file selection is canceled.
        let temporaryFileInputContainer = document.getElementById('og-tmp-file-input-container') as HTMLDivElement;
        if (!temporaryFileInputContainer) {
            temporaryFileInputContainer = document.createElement('div');
            temporaryFileInputContainer.id = 'og-tmp-file-input-container';
            temporaryFileInputContainer.style.position = 'absolute';
            temporaryFileInputContainer.style.opacity = '0.01';
            temporaryFileInputContainer.style.width = '1px';
            temporaryFileInputContainer.style.height = '1px';
            temporaryFileInputContainer.style.overflow = 'hidden';
            document.body.appendChild(temporaryFileInputContainer);
        }
        temporaryFileInputContainer.innerHTML = '';

        let isChangeFired: boolean = false;
        const fileInput = document.createElement('input');
        fileInput.type = 'file';
        fileInput.setAttribute('accept', options.accept || '.json,.ora,image/*,video/*');
        fileInput.setAttribute('aria-hidden', 'true');
        fileInput.multiple = true;
        temporaryFileInputContainer.appendChild(fileInput);
        await new Promise<void>((resolve, reject) => {
            const activeElement = document.activeElement;
            const checkFocusInterval = setInterval(() => {
                if (activeElement !== document.activeElement) {
                    onFocusAway();
                }
            }, 100);
            fileInput.addEventListener('change', async (e: Event) => {
                clearInterval(checkFocusInterval);
                window.removeEventListener('focus', onFocusAway);
                isChangeFired = true;
                temporaryFileInputContainer.removeChild(fileInput);
                const files = (e.target as HTMLInputElement).files;
                if (files) {
                    try {
                        await openFromFileList({ files, dialogOptions: options });
                        resolve();
                    } catch (error: any) {
                        reject(error);
                    }
                } else {
                    resolve();
                }
            });
            const onFocusAway = () => {
                clearInterval(checkFocusInterval);
                setTimeout(() => {
                    if (!isChangeFired) {
                        resolve();
                    }
                }, 500);
                window.removeEventListener('focus', onFocusAway);
            };
            window.addEventListener('focus', onFocusAway);
            fileInput.click();
        });
    }

};

export async function openFromTemporaryStorage() {

    if (!canvasStore.get('ready')) {
        await new Promise<void>((resolve) => {
            watch(() => canvasStore.state.ready, () => {
                resolve();
            }, { once: true });
        });
    }

    appEmitter.emit('app.workingFile.detachAllLayers');
    await deleteAllStoredFonts(); // Delete from memory
    const createFonts = await readStoredFonts(); // Read from database
    for (const createFont of createFonts) {
        await createStoredFont(createFont);
    }
    const workingFile = await readWorkingFile();
    const maxMaskId = Object.keys(workingFile.masks).reduce((accumulator, value) => {
        const maskId = parseInt(value);
        if (maskId > accumulator) {
            return maskId;
        } else {
            return accumulator;
        }
    }, -1) + 1;
    workingFileStore.set('background', workingFile.background);
    workingFileStore.set('colorModel', workingFile.colorModel);
    workingFileStore.set('colorSpace', workingFile.colorSpace);
    workingFileStore.set('drawOriginX', workingFile.drawOriginX);
    workingFileStore.set('drawOriginY', workingFile.drawOriginY);
    workingFileStore.set('height', workingFile.height);
    workingFileStore.set('layerIdCounter', workingFile.layerIdCounter);
    workingFileStore.set('masks', workingFile.masks);
    workingFileStore.set('maskIdCounter', maxMaskId);
    workingFileStore.set('measuringUnits', workingFile.measuringUnits);
    workingFileStore.set('remoteFonts', workingFile.remoteFonts);
    workingFileStore.set('resolutionUnits', workingFile.resolutionUnits);
    workingFileStore.set('resolutionX', workingFile.resolutionX);
    workingFileStore.set('resolutionY', workingFile.resolutionY);
    workingFileStore.set('scaleFactor', workingFile.scaleFactor);
    workingFileStore.set('selectedLayerIds', workingFile.selectedLayerIds);
    workingFileStore.set('width', workingFile.width);
    workingFileStore.set('layers', workingFile.layers);
    discardActiveSelectionMask();
    discardAppliedSelectionMask();
    discardAllUnusedMasks();
    calculateLayerOrder();
    appliedSelectionPaths.value = [];
    activeSelectionPath.value = [];
    await historyStore.dispatch('free', {
        memorySize: Infinity,
        databaseSize: Infinity,
    });
    await nextTick();
    appEmitter.emit('app.canvas.resetTransform');
}

export async function insertChooseSource(options: FileDialogOpenOptions = {}) {
    const { connected: isWebdavClientConnected } = useWebdavClient();
    if (isWebdavClientConnected.value) {
        const { runModule } = await import('@/modules');
        runModule('file', 'openWebdavExplorer', { insert: true });
    } else {
        return openFromFileDialog({
            ...options,
            insert: true,
        });
    }
}

export async function openFromFileList({ files, dialogOptions }: FileListOpenOptions = {}) {
    if (!files) return;
    if (!dialogOptions) dialogOptions = {};

    if (!canvasStore.get('ready')) {
        await new Promise<void>((resolve) => {
            watch(() => canvasStore.state.ready, () => {
                resolve();
            }, { once: true });
        });
    }

    type FileReadType = 'json' | 'media' | 'ora';
    type FileReadResolve =
        { type: 'image'; result: HTMLImageElement; file: File; }
        | { type: 'imageSequence'; result: { image: HTMLImageElement; duration: number; }[]; file: File; }
        | { type: 'json'; result: string; file: File; }
        | { type: 'ora'; result: ArrayBuffer; file: File; }
        | { type: 'svg'; result: HTMLImageElement; file: File; }
        | { type: 'video'; result: HTMLVideoElement; file: File; };

    const readerPromises: Promise<FileReadResolve>[] = [];

    let fileName: string = '';

    for (let fileIndex = 0; fileIndex < files.length; fileIndex++) {
        const file = files[fileIndex];
        let fileType = file.type;

        if (fileType.length === 0) {
            fileType = getMimeTypeForExtension(file.name.split('.').pop() ?? '') ?? '';
        }

        readerPromises.push(
            new Promise(async (resolveReader, rejectReader) => {
                try {
                    // Some images don't have the correct extension, which causes the browser to not recognize the type. Default to read as 'image';
                    let fileReadType: FileReadType = 'media';
                    if (fileType === 'text/plain' || file.name.match(/\.json$/)) {
                        fileReadType = 'json';
                    } else if (fileType === 'image/openraster') {
                        fileReadType = 'ora';
                    }

                    if (!fileName) {
                        fileName = file.name.replace(knownFileExtensions, '');
                    }

                    const fileReader = new FileReader();

                    if (fileReadType === 'media') {
                        if (fileType === 'image/gif') {
                            const result: { image: HTMLImageElement; duration: number; }[] = [];
                            const gifArrayBuffer = await new Promise<ArrayBuffer | null>((resolveArrayBuffer) => {
                                fileReader.onload = async () => {
                                    if (dialogOptions?.cancelRef?.value === true) {
                                        rejectReader('File open canceled.');
                                        resolveArrayBuffer(null);
                                    } else {
                                        resolveArrayBuffer(fileReader.result as ArrayBuffer);
                                    }
                                };
                                fileReader.onerror = () => {
                                    rejectReader('An error occurred while reading the file "' + file.name + '".');
                                    resolveArrayBuffer(null);
                                };
                                fileReader.readAsArrayBuffer(file);
                            });
                            if (gifArrayBuffer === null) {
                                return;
                            }
                            const { Gif, GifPresenter } = await import('gifken');
                            const gif = Gif.parse(gifArrayBuffer);
                            let isNeedManualMerge: boolean = false;
                            let gifSplit: Array<InstanceType<typeof Gif>>;
                            try {
                                gifSplit = gif.split(true);
                            } catch (error: any) {
                                isNeedManualMerge = true;
                                gifSplit = gif.split(false);
                            }
                            const canvas = document.createElement('canvas');
                            if (isNeedManualMerge) {
                                canvas.width = gif.width;
                                canvas.height = gif.height;
                            }
                            const ctx = canvas.getContext('2d', getCanvasRenderingContext2DSettings());
                            if (!ctx) {
                                rejectReader('Not enough memory to parse the gif file "' + file.name + '".');
                                return;
                            }
                            if (isNeedManualMerge) {
                                ctx.clearRect(0, 0, gif.width, gif.height);
                            }
                            const gifFrameImage = new Image();
                            for (const [i, frame] of gif.frames.entries()) {
                                if (isNeedManualMerge) {
                                    await new Promise<void>((resolveImage, rejectImage) => {
                                        gifFrameImage.onload = () => {
                                            resolveImage();
                                        };
                                        gifFrameImage.onerror = (error: any) => {
                                            rejectImage();
                                        };
                                        gifFrameImage.src = GifPresenter.writeToDataUrl(gifSplit[i].writeToArrayBuffer());
                                    });
                                    ctx.drawImage(gifFrameImage, 0, 0);
                                    gifFrameImage.src = '';
                                }
                                if (dialogOptions?.cancelRef?.value === true) {
                                    rejectReader('File open canceled.');
                                    return;
                                }
                                const image = await new Promise<HTMLImageElement>((resolveImage, rejectImage) => {
                                    const image = new Image();
                                    image.onload = () => {
                                        resolveImage(image);
                                    };
                                    image.onerror = (error: any) => {
                                        rejectImage();
                                    };
                                    if (isNeedManualMerge) {
                                        canvas.toBlob((blob) => {
                                            if (blob) {
                                                image.src = URL.createObjectURL(blob);
                                            }
                                        }, 'image/png');
                                    } else {
                                        image.src = URL.createObjectURL(GifPresenter.writeToBlob(gifSplit[i].writeToArrayBuffer()));
                                    }
                                });
                                // @ts-expect-error 2365
                                if (dialogOptions?.cancelRef?.value === true) {
                                    rejectReader('File open canceled.');
                                    return;
                                }
                                result.push({
                                    image,
                                    duration: frame.delayCentiSeconds * 10,
                                });
                            }
                            if (result.length === 1) {
                                resolveReader({ type: 'image', result: result[0].image, file: file });
                            } else if (result.length > 0) {
                                resolveReader({ type: 'imageSequence', result, file: file });
                            } else {
                                rejectReader('No frames found in gif file "' + file.name + '".');
                            }
                        } else if (fileType.startsWith('video/')) {
                            const videoObjectUrl = URL.createObjectURL(file);
                            const video = document.createElement('video');
                            await new Promise<void>((resolve, reject) => {
                                video.addEventListener('loadedmetadata', function() {
                                    resolve();
                                    video.currentTime = 0;
                                });
                                video.addEventListener('error', function(error) {
                                    reject(error.toString());
                                });
                                video.src = videoObjectUrl;
                            });
                            resolveReader({ type: 'video', result: video, file: file });
                        } else if (fileType === 'image/svg+xml') {
                            const fileContents = await new Promise<string>((resolveFileContents, rejectFileContents) => {
                                fileReader.onload = async () => {
                                    resolveFileContents(fileReader.result as string);
                                };
                                fileReader.onerror = () => {
                                    rejectReader('An error occurred while reading the file "' + file.name + '".');
                                };
                                fileReader.readAsText(file);
                            });
                            const xmlParser = new DOMParser();
                            const svgDocument = xmlParser.parseFromString(fileContents, 'text/xml');
                            const svgElement = svgDocument.querySelector('svg');
                            svgElement?.setAttribute('preserveAspectRatio', 'none');
                            const xmlSerializer = new XMLSerializer();
                            const modifiedSvgString = xmlSerializer.serializeToString(svgDocument);
                            const blob = new Blob([modifiedSvgString], { type: 'image/svg+xml' });
                            const modifiedFile = new File([blob], file.name, { type: 'image/svg+xml' });
                            const image = await new Promise<HTMLImageElement>((resolveImage, rejectImage) => {
                                const image = new Image();
                                image.onload = () => {
                                    resolveImage(image);
                                };
                                image.onerror = (error) => {
                                    rejectImage(error);
                                };
                                image.src = URL.createObjectURL(modifiedFile) as string;
                            });
                            resolveReader({ type: 'svg', result: image, file: file });
                        } else {
                            const image = await new Promise<HTMLImageElement>((resolveImage, rejectImage) => {
                                const image = new Image();
                                image.onload = () => {
                                    resolveImage(image);
                                };
                                image.onerror = (error) => {
                                    rejectImage(error);
                                };
                                image.src = URL.createObjectURL(file) as string;
                            });
                            resolveReader({ type: 'image', result: image, file: file });
                        }
                    }
                    else if (fileReadType === 'ora') {
                        fileReader.onload = async () => {
                            if (dialogOptions?.cancelRef?.value === true) {
                                rejectReader('File open canceled.');
                            } else {
                                resolveReader({ type: 'ora', result: fileReader.result as ArrayBuffer, file: file });
                            }
                        };
                        fileReader.onerror = () => {
                            rejectReader('An error occurred while reading the file "' + file.name + '".');
                        };
                        fileReader.readAsArrayBuffer(file);
                    }
                    else if (fileReadType === 'json') {
                        fileReader.onload = async () => {
                            if (dialogOptions?.cancelRef?.value === true) {
                                rejectReader('File open canceled.');
                            } else {
                                resolveReader({ type: 'json', result: fileReader.result as string, file: file });
                            }
                        };
                        fileReader.onerror = () => {
                            rejectReader('An error occurred while reading the file "' + file.name + '".');
                        };
                        fileReader.readAsText(file);
                    }
                } catch (error: any) {
                    rejectReader('An error occurred while parsing the file. ' + error?.toString());
                }
            }),
        );
    }

    let insertLayerOptions: InsertAnyLayerOptions<any>[] = [];
    const loadErrorMessages: string[] = [];

    let largestWidth = 0;
    let largestHeight = 0;
    let isAnyLayerLoaded: boolean = false;

    const newFileOptions: Partial<WorkingFileState> = {
        fileName,
    };

    const maxTextureSize = await (await useRenderer()).getMaxTextureSize();
    let hasResizedDueToMaxTextureConstraints = false;

    const settledReaderPromises = await Promise.allSettled(readerPromises);
    for (const readerSettle of settledReaderPromises) {
        if (readerSettle.status === 'fulfilled') {
            isAnyLayerLoaded = true;
            if (readerSettle.value.type === 'image') {
                let image: HTMLImageElement | HTMLCanvasElement = readerSettle.value.result;
                const originalWidth = image.width;
                const originalHeight = image.height;

                const transform = new DOMMatrix();
                if (originalWidth > maxTextureSize || originalHeight > maxTextureSize) {
                    const { width: textureWidth, height: textureHeight } = limitMaxDimension(
                        originalWidth, originalHeight, maxTextureSize,
                    );
                    image = await resizeImage(image, textureWidth, textureHeight);
                    transform.multiplySelf(new DOMMatrix().scale(originalWidth / textureWidth, originalHeight / textureHeight));
                    hasResizedDueToMaxTextureConstraints = true;
                }

                if (originalWidth > largestWidth) {
                    largestWidth = originalWidth;
                }
                if (originalHeight > largestHeight) {
                    largestHeight = originalHeight;
                }
                insertLayerOptions.push({
                    type: 'raster',
                    name: readerSettle.value.file.name,
                    width: image.width,
                    height: image.height,
                    transform,
                    data: {
                        sourceUuid: await createStoredImage(image),
                    },
                } satisfies InsertRasterLayerOptions<ColorModel>);
            }
            else if (readerSettle.value.type === 'imageSequence') {
                const results = readerSettle.value.result;
                const firstImage = results[0].image;
                const originalWidth = firstImage.width;
                const originalHeight = firstImage.height;

                const transform = new DOMMatrix();
                const { width: textureWidth, height: textureHeight } = limitMaxDimension(
                    originalWidth, originalHeight, maxTextureSize,
                );
                if (originalWidth > maxTextureSize || originalHeight > maxTextureSize) {
                    transform.multiplySelf(new DOMMatrix().scale(originalWidth / textureWidth, originalHeight / textureHeight));
                    hasResizedDueToMaxTextureConstraints = true;
                }

                if (originalWidth > largestWidth) {
                    largestWidth = originalWidth;
                }
                if (originalHeight > largestHeight) {
                    largestHeight = originalHeight;
                }
                let timeIterator = 0;
                const sequence: WorkingFileRasterSequenceLayer<ColorModel>['data']['sequence'] = [];
                for (const result of results) {
                    let frameImage: HTMLImageElement | HTMLCanvasElement = result.image;
                    if (originalWidth > maxTextureSize || originalHeight > maxTextureSize) {
                        frameImage = await resizeImage(frameImage, textureWidth, textureHeight);
                    }
                    sequence.push({
                        start: timeIterator,
                        end: timeIterator + result.duration,
                        image: {
                            sourceUuid: await createStoredImage(frameImage),
                        },
                        thumbnailImageSrc: null,
                    });
                    timeIterator += result.duration;
                }
                insertLayerOptions.push({
                    type: 'rasterSequence',
                    name: readerSettle.value.file.name,
                    width: firstImage.width,
                    height: firstImage.height,
                    transform,
                    data: {
                        currentFrame: sequence[0].image,
                        sequence,
                    },
                } satisfies InsertRasterSequenceLayerOptions<ColorModel>);
            }
            else if (readerSettle.value.type === 'ora') {
                const { parseSerializedFileToActions } = await import('@/modules/file/formats/ora-open');
                try {
                    const { workingFileDefinition, insertLayerOptions: workingFileInsertLayerOptions }
                        = await parseSerializedFileToActions(
                            new Uint8Array(readerSettle.value.result),
                            { insert: dialogOptions.insert },
                        );

                    for (const prop in workingFileDefinition) {
                        if (prop === 'width') {
                            newFileOptions.width = Math.max(newFileOptions.width || 1, workingFileDefinition.width || 1);
                            if (newFileOptions.width > largestWidth) {
                                largestWidth = newFileOptions.width;
                            }
                        } else if (prop === 'height') {
                            newFileOptions.height = Math.max(newFileOptions.height || 1, workingFileDefinition.height || 1);
                            if (newFileOptions.height > largestHeight) {
                                largestHeight = newFileOptions.height;
                            }
                        } else {
                            (newFileOptions as any)[prop as keyof WorkingFileState] = workingFileDefinition[prop as keyof WorkingFileState];
                        }
                    }
                    insertLayerOptions = insertLayerOptions.concat(workingFileInsertLayerOptions);
                } catch (error) {
                    // TODO - show message to user
                    console.error(error);
                }
            }
            else if (readerSettle.value.type === 'json') {
                const { parseSerializedFileToActions } = await import('@/modules/file/formats/json-open');
                const { workingFileDefinition, insertLayerOptions: workingFileInsertLayerOptions }
                    = await parseSerializedFileToActions(JSON.parse(readerSettle.value.result));
                for (const prop in workingFileDefinition) {
                    if (prop === 'width') {
                        newFileOptions.width = Math.max(newFileOptions.width || 1, workingFileDefinition.width || 1);
                        if (newFileOptions.width > largestWidth) {
                            largestWidth = newFileOptions.width;
                        }
                    } else if (prop === 'height') {
                        newFileOptions.height = Math.max(newFileOptions.height || 1, workingFileDefinition.height || 1);
                        if (newFileOptions.height > largestHeight) {
                            largestHeight = newFileOptions.height;
                        }
                    } else {
                        (newFileOptions as any)[prop as keyof WorkingFileState] = workingFileDefinition[prop as keyof WorkingFileState];
                    }
                }
                insertLayerOptions = insertLayerOptions.concat(workingFileInsertLayerOptions);
            }
            else if (readerSettle.value.type === 'svg') {
                const image = readerSettle.value.result;
                if (image.width > largestWidth) {
                    largestWidth = image.width;
                }
                if (image.height > largestHeight) {
                    largestHeight = image.height;
                }
                insertLayerOptions.push({
                    type: 'vector',
                    name: readerSettle.value.file.name,
                    width: image.width,
                    height: image.height,
                    data: {
                        sourceUuid: await createStoredSvg(image),
                    },
                } satisfies InsertVectorLayerOptions<ColorModel>);
            }
            else if (readerSettle.value.type === 'video') {
                const video = readerSettle.value.result;
                if (video.videoWidth > largestWidth) {
                    largestWidth = video.videoWidth;
                }
                if (video.videoHeight > largestHeight) {
                    largestHeight = video.videoHeight;
                }
                insertLayerOptions.push({
                    type: 'video',
                    name: readerSettle.value.file.name,
                    width: video.videoWidth,
                    height: video.videoHeight,
                    data: {
                        sourceUuid: await createStoredVideo(video),
                    },
                } satisfies InsertVideoLayerOptions<ColorModel>);
            }
        } else if (readerSettle.status === 'rejected') {
            loadErrorMessages.push(readerSettle.reason);
        }
    }

    if (isAnyLayerLoaded) {

        if (!newFileOptions.width) {
            newFileOptions.width = largestWidth || 1;
        }
        if (!newFileOptions.height) {
            newFileOptions.height = largestHeight || 1;
        }

        const isEmptyAutoGeneratedFile = workingFileStore.state.layers.length === 0 && editorStore.get('isUsingAutoGeneratedFile');

        const fileUpdateActions: BaseAction[] = [];
        if (dialogOptions.insert) {
            if (isEmptyAutoGeneratedFile) {
                const updateOptions: Partial<WorkingFileState> = {
                    width: largestWidth,
                    height: largestHeight,
                };
                if (newFileOptions.layerIdCounter != null) {
                    updateOptions.layerIdCounter = workingFileStore.get('layerIdCounter') + newFileOptions.layerIdCounter;
                }
                fileUpdateActions.push(new UpdateFileAction(updateOptions));
            } else {
                const halfLargestWidth = largestWidth / 2;
                const halfLargestHeight = largestHeight / 2;
                let workingFilePoint: DOMPoint;
                if (dialogOptions.pageX != null && dialogOptions.pageY != null) {
                    let pageX = dialogOptions.pageX;
                    let pageY = dialogOptions.pageY;
                    pageX -= canvasStore.get('viewportCanvasOffsetLeft');
                    pageY -= canvasStore.get('viewportCanvasOffsetTop');
                    workingFilePoint = new DOMPoint(pageX * devicePixelRatio, pageY * devicePixelRatio)
                        .matrixTransform(canvasStore.get('transform').inverse());
                } else {
                    workingFilePoint = new DOMPoint(
                        (canvasStore.get('dndAreaLeft') + canvasStore.get('dndAreaWidth') / 2),
                        (canvasStore.get('dndAreaTop') + canvasStore.get('dndAreaHeight') / 2),
                    ).matrixTransform(canvasStore.get('transform').inverse());
                }
                if (workingFilePoint.x + halfLargestWidth > workingFileStore.get('width')) {
                    workingFilePoint.x = workingFileStore.get('width') - halfLargestWidth;
                }
                if (workingFilePoint.x - halfLargestWidth < 0) {
                    workingFilePoint.x = halfLargestWidth;
                }
                if (workingFilePoint.y + halfLargestHeight > workingFileStore.get('height')) {
                    workingFilePoint.y = workingFileStore.get('height') - halfLargestHeight;
                }
                if (workingFilePoint.y - halfLargestHeight < 0) {
                    workingFilePoint.y = halfLargestHeight;
                }
                for (const insertLayerOption of insertLayerOptions) {
                    let transform = insertLayerOption.transform ?? new DOMMatrix();
                    transform = new DOMMatrix().translateSelf(
                        workingFilePoint.x - halfLargestWidth,
                        workingFilePoint.y - halfLargestHeight,
                    ).multiplySelf(transform);
                    insertLayerOption.transform = transform;
                }
            }
        } else {
            fileUpdateActions.push(
                new CreateFileAction(newFileOptions),
            );
        }

        preferencesStore.set('useCanvasViewport', preferencesStore.get('preferCanvasViewport'));
        await historyStore.dispatch('runAction', {
            action: new BundleAction('openFile', 'action.openFile', [
                ...fileUpdateActions,
                ...insertLayerOptions.map((options) => new InsertLayerAction(options)),
            ]),
        });
        if (!dialogOptions.insert) {
            discardAllUnusedMasks();
        }
        if (!dialogOptions.insert) {
            await historyStore.dispatch('free', {
                memorySize: Infinity,
                databaseSize: Infinity,
            });
        }

        if (hasResizedDueToMaxTextureConstraints) {
            appEmitter.emit('app.notify', {
                type: 'info',
                title: t('module.fileOpenNotification.maxTextureSizeLimited.title'),
                message: t('module.fileOpenNotification.maxTextureSizeLimited.message'),
                duration: 8000,
            });
        }
    } else {
        if (files.length > 1) {
            throw new Error('None of the files selected could be loaded.');
        } else {
            throw new Error(loadErrorMessages[0] + '');
        }
    }
}

if (window.Capacitor?.isNativePlatform()) {
    import('@capgo/capacitor-share-target').then(({ CapacitorShareTarget }) => {
        CapacitorShareTarget.addListener('shareReceived', async (event) => {
            const { Capacitor } = await import('@capacitor/core');
            appEmitter.emit('app.menuDrawer.closeAll');

            if (event.files) {
                const files: File[] = [];
                for (const sharedFile of event.files) {
                    const fetchUri = Capacitor.isNativePlatform()
                        ? Capacitor.convertFileSrc(sharedFile.uri)
                        : sharedFile.uri;
                    const response = await fetch(fetchUri);
                    if (!response.ok) {
                        continue;
                    }
                    const blob = await response.blob();
                    files.push(new File([blob], sharedFile.name, { type: sharedFile.mimeType }));
                }
                if (files.length > 0) {
                    openFromFileList({
                        files,
                        dialogOptions: {
                            insert: true,
                        },
                    });
                }
            }
        });
    });
}