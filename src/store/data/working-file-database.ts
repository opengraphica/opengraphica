import { reactive, toRaw } from 'vue';

import appEmitter from '@/lib/emitter';
import { deepToRaw } from '@/lib/vue';

import { allStoredFontsByFamily, type CreateStoredFont } from '@/store/font';
import { reserveStoredImage, createStoredImage, getStoredImagePixels } from '@/store/image';
import { getStoredSvgDataUrl, createStoredSvg } from '@/store/svg';
import { getStoredVideoDataUrl, createStoredVideo } from '@/store/video';

import { createImageFromBlob } from '@/lib/image';

import type {
    ColorModel, FontFamilyFetchDefinition,
    WorkingFile, WorkingFileLayerMask, WorkingFileGroupLayer, WorkingFileLayer, WorkingFileAnyLayer,
    WorkingFileRasterLayer, WorkingFileRasterSequenceLayer,
    WorkingFileVectorLayer, SerializedFileVectorLayer, WorkingFileVideoLayer, SerializedFileVideoLayer
} from '@/types';

interface DatabaseMetaLayer {
    id: number;
    layers: DatabaseMetaLayer[];
}
interface DatabaseMeta {
    id: string;
    data: any;
}
interface DatabaseImage {
    id: string;
    data: Blob | {
        bufferType: 'uint8' | 'float16';
        pixelsAreFlippedY: boolean;
        width: number;
        height: number;
    };
}
interface DatabaseImagePixelSlice {
    id: [string, number];
    data: ArrayBuffer;
}
interface DatabaseFont {
    id: string;
    family: string;
    subsets: string[];
    variant: string;
    data: any;
}

let database: IDBDatabase | null = null;
let databaseInitPromise: Promise<void> | null = null;

export async function init() {
    if (!databaseInitPromise) {
        databaseInitPromise = new Promise<void>(async (resolveInit) => {
            try {
                if (window.indexedDB) {
                    // Initialize database
                    await new Promise<void>((resolve, reject) => {
                        const openRequest = window.indexedDB.open('openGraphicaWorkingFileStore', 3);
                        openRequest.onupgradeneeded = function(event) {
                            database = openRequest.result as IDBDatabase;
                            const oldVersion = event.oldVersion;
                            if (oldVersion < 1) {
                                database.createObjectStore('meta', { keyPath: 'id' });
                                database.createObjectStore('layers', { keyPath: 'id' });
                                database.createObjectStore('images', { keyPath: 'id' });
                            }
                            if (oldVersion < 2 && !database.objectStoreNames.contains('fonts')) {
                                database.createObjectStore('fonts', { keyPath: 'id' });
                            }
                            if (oldVersion < 3 && !database.objectStoreNames.contains('imagePixels')) {
                                database.createObjectStore('imagePixels', { keyPath: 'id' });
                            }
                        };
                        openRequest.onerror = () => {
                            reject(openRequest.error);
                        };
                        openRequest.onsuccess = () => {
                            resolve();
                            database = openRequest.result as IDBDatabase;
                        };
                    });
                    if (!database) {
                        throw new Error('indexedDB not initialized');
                    }
                }
            } catch (error) {}
            resolveInit();
        });
        await databaseInitPromise;
    } else if (!database) {
        await databaseInitPromise;
    }
};

/** Converts layers array to the database meta format, that only contains hierarcy information. */
function convertWorkingFileLayersToMeta(layers: WorkingFileLayer[]): DatabaseMetaLayer[] {
    const metaLayers: DatabaseMetaLayer[] = [];
    for (const layer of layers) {
        const layerInfo: DatabaseMetaLayer = {
            id: layer.id,
            layers: [],
        };
        metaLayers.push(layerInfo);
        if (layer.type === 'group' && (layer as WorkingFileGroupLayer).layers) {
            layerInfo.layers = convertWorkingFileLayersToMeta((layer as WorkingFileGroupLayer).layers);
        }
    }
    return metaLayers;
}

/** Stores all working file layers in the database */
async function storeLayersRecursive(layers: WorkingFileLayer[], workingFile?: Partial<WorkingFile>) {
    const putRequests: Promise<Event | void>[] = [];
    for (const layer of layers) {
        putRequests.push(updateWorkingFileLayer(layer, true, workingFile));

        if (layer.type === 'group') {
            putRequests.push(
                storeLayersRecursive((layer as WorkingFileGroupLayer).layers, workingFile),
            );
        }
    }

    await Promise.all(putRequests);
}

async function readStoredImage(sourceUuid: string) {
    const transaction = (database as IDBDatabase).transaction('images', 'readonly');
    const imagesStore = transaction.objectStore('images');
    const getImageRequest = imagesStore.get(sourceUuid);
    const databaseImage = await new Promise<DatabaseImage>((resolve, reject) => {
        getImageRequest.onsuccess = () => {
            resolve(getImageRequest.result);
        };
        getImageRequest.onerror = reject;
    });
    let imageUuid: string = '';
    if (databaseImage.data instanceof Blob) {
        const image = await createImageFromBlob(databaseImage.data);
        imageUuid = await createStoredImage(image, { uuid: sourceUuid });
    } else if (databaseImage.data) {
        const { bufferType, pixelsAreFlippedY, width, height } = databaseImage.data;
        const range = IDBKeyRange.bound([databaseImage.id], [databaseImage.id, []]);

        const getPixelSlices = (database as IDBDatabase)
            .transaction('imagePixels', 'readonly')
            .objectStore('imagePixels')
            .openCursor(range);
        const pixelSlices = (await new Promise<DatabaseImagePixelSlice[]>((resolve, reject) => {
            const pixelSlices: DatabaseImagePixelSlice[] = [];
            getPixelSlices.onsuccess = () => {
                const cursor = getPixelSlices.result;
                if (!cursor) {
                    resolve(pixelSlices);
                    return;
                }
                pixelSlices.push(cursor.value);
                cursor.continue();
            };
            getPixelSlices.onerror = reject;
        })).sort((a, b) => a.id[1] - b.id[1]);

        const ArrayTypeClass = bufferType === 'uint8' ? Uint8Array : Float16Array;
        const totalBytes = pixelSlices.reduce((sum, buffer) => sum + buffer.data.byteLength, 0);
        const pixels = new ArrayTypeClass(totalBytes);
        let offset = 0;
        for (const pixelSlice of pixelSlices) {
            const bytes = new ArrayTypeClass(pixelSlice.data as never);
            pixels.set(bytes, offset);
            offset += bytes.byteLength;
        }
        imageUuid = await createStoredImage(pixels, {
            width, height, flipY: pixelsAreFlippedY, uuid: sourceUuid,
        });
    }
    return imageUuid;
}

async function writeStoredImage(sourceUuid?: string) {
    const pixelData = getStoredImagePixels(sourceUuid);
    if (!pixelData) return;
    const { pixels, pixelsAreFlippedY, width, height } = pixelData;
    const transaction = database!.transaction('images', 'readwrite');
    const imagesStore = transaction.objectStore('images');
    const imageStoreRequest = imagesStore.put({
        id: sourceUuid,
        data: {
            bufferType: pixels instanceof Uint8Array ? 'uint8' : 'float16',
            pixelsAreFlippedY,
            width,
            height,
        },
    });
    await new Promise<Event>((resolve, reject) => {
        imageStoreRequest.onsuccess = resolve;
        imageStoreRequest.onerror = reject;
    });

    const range = IDBKeyRange.bound([sourceUuid], [sourceUuid, []]);
    const deleteTransaction = database!.transaction('imagePixels', 'readwrite');
    deleteTransaction.objectStore('imagePixels').delete(range);
    await new Promise<void>((resolve, reject) => {
        deleteTransaction.oncomplete = () => resolve();
        deleteTransaction.onerror = reject;
        deleteTransaction.onabort = reject;
    });

    const maxSliceLength = 1000000 * 4; // Roughly 20ms per put; prevents main thread freezes.
    for (let i = 0; i < pixels.byteLength; i += maxSliceLength) {
        const pixelStoreRequest = (database as IDBDatabase)
            .transaction('imagePixels', 'readwrite')
            .objectStore('imagePixels')
            .put({
                id: [sourceUuid, i],
                data: pixels.buffer.slice(i, Math.min(i + maxSliceLength, pixels.byteLength)),
            });
        await new Promise<Event>((resolve, reject) => {
            pixelStoreRequest.onsuccess = resolve;
            pixelStoreRequest.onerror = reject;
        });
    }
}

export async function readStoredFonts(): Promise<CreateStoredFont[]> {
    await init();
    if (!database) return [];
    const transaction = (database as IDBDatabase).transaction('fonts', 'readonly');
    const fontsStore = transaction.objectStore('fonts');
    const getFontsRequest = fontsStore.getAll();
    const fonts = await new Promise<DatabaseFont[]>((resolve, reject) => {
        getFontsRequest.onsuccess = () => {
            resolve(getFontsRequest.result);
        };
        getFontsRequest.onerror = reject;
    });
    const createFonts: CreateStoredFont[] = [];
    for (const font of fonts) {
        let createFont = createFonts.find((createdFont) => createdFont.family === font.family);
        if (!createFont) {
            createFont = {
                family: font.family,
                subsets: font.subsets,
                variants: {},
            };
            createFonts.push(createFont);
        }
        createFont.variants[font.variant] = font.data;
    }
    return createFonts;
}

/** Stores a font family in the database */
export async function updateStoredFontFamily(definition: FontFamilyFetchDefinition) {
    await init();
    if (!database) return;

    const records = await Promise.allSettled(
        Object.entries(definition.variants).map(async ([variantKey, variant]) => ({
            id: `${definition.family}_${variantKey}`,
            family: definition.family,
            subsets: deepToRaw(definition.subsets),
            variant: variantKey,
            data: await (await fetch(variant.file)).blob(),
        })),
    );

    const transaction = (database as IDBDatabase).transaction('fonts', 'readwrite');
    const fontsStore = transaction.objectStore('fonts');
    const requests: IDBRequest<IDBValidKey>[] = [];
    for (const record of records) {
        if (record.status === 'fulfilled') {
            requests.push(fontsStore.put(record.value));
        } else {
            console.error('[src/store/data/working-file-database.ts] Error storing font.', record.reason);
        }
    }
    await Promise.all(requests.map((request) => {
        return new Promise((resolve, reject) => {
            request.onsuccess = resolve;
            request.onerror = reject;
        });
    }));
}

async function readStoredLayersRecursive(metaLayers: DatabaseMetaLayer[], workingFile: Partial<WorkingFile>): Promise<WorkingFileAnyLayer[]> {
    const layers: WorkingFileAnyLayer[] = reactive([]);
    for (const metaLayer of metaLayers) {
        const transaction = (database as IDBDatabase).transaction('layers', 'readonly');
        const layersStore = transaction.objectStore('layers');
        const layerRequest = layersStore.get(metaLayer.id);
        const layerResult = await new Promise<WorkingFileAnyLayer>((resolve, reject) => {
            layerRequest.onsuccess = () => {
                resolve(layerRequest.result);
            };
            layerRequest.onerror = reject;
        });
        if (layerResult.lock == null) layerResult.lock = 0;
        const transformArray: number[] = layerResult.transform as never;
        layerResult.transform = new DOMMatrix(transformArray);
        if (layerResult.type === 'group') {
            (layerResult as WorkingFileGroupLayer).layers = await readStoredLayersRecursive(metaLayer.layers, workingFile);
        } else if (layerResult.type === 'raster') {
            const rasterLayer = layerResult as WorkingFileRasterLayer;
            if (rasterLayer.data.sourceUuid) {
                try {
                    const imageUuid = await readStoredImage(rasterLayer.data.sourceUuid);
                    reserveStoredImage(imageUuid, `${layerResult.id}`);
                    rasterLayer.data.sourceUuid = imageUuid;
                } catch (error) {
                    console.warn('[src/store/data/working-file-database.ts] Failed to read a layer\'s source image from the store.');
                }
            }
        } else if (layerResult.type === 'rasterSequence') {
            const rasterSequenceLayer = layerResult as WorkingFileRasterSequenceLayer;
            for (const frame of rasterSequenceLayer.data.sequence) {
                if (frame.image.sourceUuid) {
                    try {
                        const imageUuid = await readStoredImage(frame.image.sourceUuid);
                        reserveStoredImage(imageUuid, `${layerResult.id}`);
                        frame.image.sourceUuid = imageUuid;
                    } catch (error) {
                        console.warn('[src/store/data/working-file-database.ts] Failed to read a layer\'s source image from the store.');
                    }
                }
            }
        } else if (layerResult.type === 'vector') {
            const vectorLayer = layerResult as WorkingFileVectorLayer;
            const serializedVectorLayer = layerResult as unknown as SerializedFileVectorLayer;
            if (serializedVectorLayer?.data?.sourceSvgSerialized) {
                const image = new Image();
                image.src = serializedVectorLayer.data.sourceSvgSerialized;
                vectorLayer.data.sourceUuid = await createStoredSvg(image);
                delete serializedVectorLayer.data.sourceSvgSerialized;
            }
        } else if (layerResult.type === 'video') {
            const videoLayer = layerResult as WorkingFileVideoLayer;
            const serializedVideoLayer = layerResult as unknown as SerializedFileVideoLayer;
            if (serializedVideoLayer?.data?.sourceVideoSerialized) {
                const video = document.createElement('video');
                video.src = serializedVideoLayer.data.sourceVideoSerialized;
                videoLayer.data.sourceUuid = await createStoredVideo(video);
            }
        }

        if (workingFile.masks) {
            for (const filter of layerResult.filters) {
                if (filter.maskId != null) {
                    const mask = workingFile.masks[filter.maskId];
                    if (mask) {
                        reserveStoredImage(mask.sourceUuid, `${layerResult.id}`);
                    }
                }
            }
        }

        layers.push(layerResult);
    }
    for (const layer of layers) {
        appEmitter.emit('app.workingFile.layerAttached', layer);
    }
    return layers;
}

/** Clears all database tables */
export async function deleteWorkingFile() {
    await init();
    if (!database) return;

    // Clear all the existing object stores
    const transaction = database.transaction(['meta', 'layers', 'images', 'imagePixels', 'fonts'], 'readwrite');
    const metaStore = transaction.objectStore('meta');
    let request = metaStore.clear();
    await new Promise((resolve) => {
        request.onsuccess = resolve;
        request.onerror = resolve;
    });
    const layersStore = transaction.objectStore('layers');
    request = layersStore.clear();
    await new Promise((resolve) => {
        request.onsuccess = resolve;
        request.onerror = resolve;
    });
    const imagesStore = transaction.objectStore('images');
    request = imagesStore.clear();
    await new Promise((resolve) => {
        request.onsuccess = resolve;
        request.onerror = resolve;
    });
    const imagePixels = transaction.objectStore('imagePixels');
    request = imagePixels.clear();
    await new Promise((resolve) => {
        request.onsuccess = resolve;
        request.onerror = resolve;
    });
    const fontsStore = transaction.objectStore('fonts');
    request = fontsStore.clear();
    await new Promise((resolve) => {
        request.onsuccess = resolve;
        request.onerror = resolve;
    });
}

/** Delete layer from database by id */
export async function deleteWorkingFileLayer(id: number) {
    await init();
    if (!database) return;

    const transaction = database.transaction('layers', 'readwrite');
    const layersStore = transaction.objectStore('layers');
    const request = layersStore.delete(id);
    await new Promise((resolve) => {
        request.onsuccess = resolve;
        request.onerror = resolve;
    });
}

/** Writes the working file to the database */
export async function writeWorkingFile(workingFile: WorkingFile<ColorModel>) {
    await init();
    if (!database) return;

    // Clear all the existing object stores
    await deleteWorkingFile();

    try {
        // Store the meta data (root object properties) of the file
        const transaction = (database as IDBDatabase).transaction('meta', 'readwrite');
        const metaStore = transaction.objectStore('meta');
        for (const key in workingFile) {
            const value = toRaw(workingFile[key as keyof WorkingFile<ColorModel>]);
            let request: IDBRequest<IDBValidKey>;
            if (key === 'layers') {
                request = metaStore.put({
                    id: 'layers',
                    data: convertWorkingFileLayersToMeta(value as WorkingFileLayer[]),
                });
            } else {
                request = metaStore.put({ id: key, data: value });
            }
            await new Promise((resolve, reject) => {
                request.onsuccess = resolve;
                request.onerror = reject;
            });
        }

        // Store each layer as a flat object in the layers store
        await storeLayersRecursive(workingFile.layers, workingFile);

        for (const familyName in allStoredFontsByFamily.value) {
            await updateStoredFontFamily(allStoredFontsByFamily.value[familyName]);
        }
    } catch (error) {
        await deleteWorkingFile();
        throw error;
    }
};

export async function updateWorkingFileMasks(masks: Record<number, WorkingFileLayerMask>, maskIdCounter: number) {
    await init();
    if (!database) return;
    try {
        const transaction = (database as IDBDatabase).transaction('meta', 'readwrite');
        const metaStore = transaction.objectStore('meta');
        let request = metaStore.put({ id: 'masks', data: toRaw(masks) });
        await new Promise((resolve, reject) => {
            request.onsuccess = resolve;
            request.onerror = reject;
        });
        request = metaStore.put({ id: 'maskIdCounter', data: maskIdCounter });
        await new Promise((resolve, reject) => {
            request.onsuccess = resolve;
            request.onerror = reject;
        });
    } catch (error) {
        throw error;
    }
}

/* Updates the meta data of the working file in the database */
export async function updateWorkingFile(workingFile: Partial<WorkingFile<ColorModel>>) {
    await init();
    if (!database) return;

    try {
        const updatePromises: Promise<unknown>[] = [];

        // Store the meta data (root object properties) of the file
        const transaction = (database as IDBDatabase).transaction('meta', 'readwrite');
        const metaStore = transaction.objectStore('meta');
        for (const key in workingFile) {
            const value = toRaw(workingFile[key as keyof WorkingFile<ColorModel>]);
            let request: IDBRequest<IDBValidKey>;
            if (key === 'layers') {
                request = metaStore.put({
                    id: 'layers',
                    data: convertWorkingFileLayersToMeta(value as WorkingFileLayer[]),
                });
            } else {
                request = metaStore.put({ id: key, data: value });
            }
            updatePromises.push(new Promise((resolve, reject) => {
                request.onsuccess = resolve;
                request.onerror = reject;
            }));
        }

        await Promise.all(updatePromises);
    } catch (error) {
        throw error;
    }
}

const updateWorkingFileLayerRequestIds = new Map<number, number>();

export async function updateWorkingFileLayer(layer: WorkingFileLayer, assumeIsNew: boolean = false, workingFile?: Partial<WorkingFile>): Promise<void> {
    const requestId = Math.random();
    updateWorkingFileLayerRequestIds.set(layer.id, requestId);

    await init();
    if (!database) throw new Error('Database not created.');

    const putRequests: Promise<Event | void>[] = [];

    let existingLayer: WorkingFileLayer | null = null;
    if (!assumeIsNew) {
        const transaction = (database as IDBDatabase).transaction('layers', 'readonly');
        const layersStore = transaction.objectStore('layers');
        const request = layersStore.get(layer.id);
        await new Promise<Event | void>((resolve) => {
            request.onsuccess = () => {
                existingLayer = request.result;
                resolve();
            };
            request.onerror = resolve;
        });
    }
    if (updateWorkingFileLayerRequestIds.get(layer.id) !== requestId) return;

    const storedLayer: Record<string, any> = { ...layer, data: { ...(layer as any).data ?? {} } };
    storedLayer.thumbnailImageSrc = null;
    storedLayer.drafts = null;
    storedLayer.bakedImage = null;
    storedLayer.isBaking = false;
    storedLayer.transform = [layer.transform.a, layer.transform.b, layer.transform.c, layer.transform.d, layer.transform.e, layer.transform.f];
    delete storedLayer.renderer;
    delete storedLayer.layers;
    if (storedLayer.type === 'raster') {
        const storedRasterLayer = storedLayer as WorkingFileRasterLayer;
        const originalDatabaseUpdateId = (existingLayer as any)?.data?.databaseUpdateId ?? null;
        if (storedRasterLayer.data.databaseUpdateId !== originalDatabaseUpdateId) {
            putRequests.push(writeStoredImage(storedRasterLayer.data.sourceUuid));
        }
        delete storedRasterLayer.data.tileUpdates;
    } else if (storedLayer.type === 'rasterSequence') {
        const storedRasterSequenceLayer = storedLayer as WorkingFileRasterSequenceLayer;
        for (const [frameIndex, frame] of storedRasterSequenceLayer.data.sequence.entries()) {
            frame.thumbnailImageSrc = null;
            frame.image.tileUpdates = undefined;
            let originalSourceUuid = null;
            const existingFrame = (existingLayer as unknown as WorkingFileRasterSequenceLayer)?.data?.sequence?.[frameIndex] ?? null;
            if (existingFrame) {
                originalSourceUuid = (existingFrame?.image as any)?.sourceUuid ?? null;
            }
            if (frame.image.sourceUuid && frame.image.sourceUuid != originalSourceUuid) {
                putRequests.push(writeStoredImage(frame.image.sourceUuid));
            } else {
                frame.image.sourceUuid = originalSourceUuid ?? undefined;
            }
        }
    } else if (storedLayer.type === 'vector') {
        const storedVectorLayer = storedLayer as SerializedFileVectorLayer;
        const workingVectorLayer = layer as WorkingFileVectorLayer;
        const originalSourceUuid = (existingLayer as any)?.data?.originalSourceUuid ?? null;
        if (workingVectorLayer.data.sourceUuid && workingVectorLayer.data.sourceUuid != originalSourceUuid) {
            storedVectorLayer.data.sourceSvgSerialized = getStoredSvgDataUrl(workingVectorLayer.data.sourceUuid) ?? undefined;
        }
    } else if (storedLayer.type === 'video') {
        const storedVideoLayer = storedLayer as SerializedFileVideoLayer;
        const workingVideoLayer = layer as WorkingFileVideoLayer;
        const originalSourceUuid = (existingLayer as any)?.data?.originalSourceUuid ?? null;
        if (workingVideoLayer.data.sourceUuid && workingVideoLayer.data.sourceUuid != originalSourceUuid) {
            storedVideoLayer.data.sourceVideoSerialized = getStoredVideoDataUrl(workingVideoLayer.data.sourceUuid) ?? undefined;
        }
    }

    if (workingFile?.masks) {
        let hasMasks = false;
        for (const filter of layer.filters) {
            if (filter.maskId != null) {
                const mask = workingFile.masks[filter.maskId];
                if (mask) {
                    hasMasks = true;
                    putRequests.push(writeStoredImage(mask.sourceUuid));
                }
            }
        }
        if (hasMasks) {
            updateWorkingFileMasks(
                workingFile.masks,
                workingFile.maskIdCounter
                    ?? (parseInt(Object.keys(workingFile.masks).sort((a, b) => (a < b ? 1 : -1))[0]) + 1),
            );
        }
    }

    if (updateWorkingFileLayerRequestIds.get(layer.id) !== requestId) return;
    const transaction = (database as IDBDatabase).transaction('layers', 'readwrite');
    const layersStore = transaction.objectStore('layers');
    const request = layersStore.put(deepToRaw(storedLayer));
    putRequests.push(
        new Promise<Event>((resolve, reject) => {
            request.onsuccess = resolve;
            request.onerror = reject;
        }),
    );

    return Promise.all(putRequests) as unknown as Promise<void>;
}

/** Reads the working file from the database */
export async function readWorkingFile(): Promise<WorkingFile<ColorModel>> {
    await init();
    if (!database) throw new Error('Database not created.');

    const workingFile: Partial<WorkingFile<ColorModel>> = {};

    const transaction = database.transaction(['meta', 'layers', 'images'], 'readonly');
    const metaStore = transaction.objectStore('meta');
    const metaRequest = metaStore.getAll();
    const metaResults = await new Promise<DatabaseMeta[]>((resolve, reject) => {
        metaRequest.onsuccess = () => {
            resolve(metaRequest.result);
        };
        metaRequest.onerror = reject;
    });
    let layers: DatabaseMetaLayer[] = [];
    for (const meta of metaResults) {
        if (meta.id === 'layers') {
            layers = meta.data;
        } else if (meta.id === 'masks') {
            const databaseMasks = meta.data;
            const masks: Record<number, WorkingFileLayerMask> = {};
            for (const maskId of Object.keys(meta.data).map(key => parseInt(key))) {
                const mask = databaseMasks[maskId];
                try {
                    masks[maskId] = {
                        sourceUuid: await readStoredImage(mask.sourceUuid),
                        hash: mask.hash,
                        offset: mask.offset,
                    };
                } catch {
                    console.warn('[src/store/data/working-file-database.ts] Failed to read a mask image from the store.');
                }
            }
            workingFile.masks = masks;
        } else {
            workingFile[meta.id as keyof WorkingFile<ColorModel>] = meta.data;
        }
    }
    workingFile.layers = await readStoredLayersRecursive(layers, workingFile);

    workingFile.masks = workingFile.masks ?? {};

    return workingFile as WorkingFile<ColorModel>;
}

export async function hasWorkingFile(): Promise<boolean> {
    await init();
    if (!database) throw new Error('Database not created.');

    const transaction = database.transaction('layers', 'readonly');
    const layersStore = transaction.objectStore('layers');
    const layersRequest = layersStore.getAll();

    return new Promise<boolean>((resolve, reject) => {
        layersRequest.onsuccess = () => {
            resolve(layersRequest.result?.length > 0);
        };
        layersRequest.onerror = reject;
    });
}
