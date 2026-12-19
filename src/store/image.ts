import { v4 as uuidv4 } from 'uuid';
import imageDatabase from './data/image-history-database';
import canvasStore from './canvas';
import {
    createCanvasFromArrayBuffer, createImageBlobFromImageBitmap, createCanvasFromImage,
    getImageDataFromCanvas, getImageDataFromImage, getImageDataFromImageBitmap
} from '@/lib/image';

// Map of uuid to image store data

interface StoredImage {
    width: number;
    height: number;
    pixels: Uint8Array<ArrayBuffer> | Float16Array<ArrayBuffer>;
    pixelsAreFlippedY: boolean;
    transferCanvas: HTMLCanvasElement | null; // Created from "pixels" as needed for transfer/display
    transferCanvasIsFlippedY: boolean;
    lockedForEditing: boolean;
    databaseUuid: string | null; // Can be null if failed to store a backup in the database
}

const imageUuidMap = new Map<string | undefined, StoredImage>();
const imageUserUuidMap = new Map<string, Set<string>>();

// Utility

async function isObjectUrlValid(url: string): Promise<boolean> {
    try {
        const response = await fetch(url);
        return response.ok;
    } catch (error) {
        return false;
    }
}

function flipPixelY(
    pixels: Uint8Array<ArrayBuffer> | Float16Array<ArrayBuffer>,
    width: number,
    height: number,
) {
    const rowElements = width * 4;
    const tmp = new (pixels instanceof Uint8Array ? Uint8Array : Float16Array)(rowElements);
    for (let top = 0, bottom = height - 1; top < bottom; top++, bottom--) {
        const topStart = top * rowElements;
        const bottomStart = bottom * rowElements;
        tmp.set(pixels.subarray(topStart, topStart + rowElements));
        pixels.copyWithin(topStart, bottomStart, bottomStart + rowElements);
        pixels.set(tmp, bottomStart);
    }
}

/**
 * Creates a stored image from the image data on the given canvas.
 * @param canvas - HTML canvas that contains image data
 * @returns uuid that can be used to retrieve it later
 */
interface CreateStoredImageOptions {
    width?: number;
    height?: number;
    transfer?: boolean;
    flipY?: boolean;
    uuid?: string; // This is for special cases only, like restoring from indexedDB
}
export async function createStoredImage(
    sourcePixelData: Uint8Array<ArrayBuffer> | Float16Array<ArrayBuffer> | HTMLCanvasElement | HTMLImageElement | ImageBitmap,
    options?: CreateStoredImageOptions,
): Promise<string> {
    let pixels: Uint8Array<ArrayBuffer> | Float16Array<ArrayBuffer> | undefined = undefined;
    let width: number = 0;
    let height: number = 0;
    let transferCanvas: HTMLCanvasElement | null = null;
    if (sourcePixelData instanceof Uint8Array || sourcePixelData instanceof Float16Array) {
        pixels = sourcePixelData;
        if (!options?.width || !options?.height) {
            throw new Error('[src/store/image.ts] createStoredImage() width/height is expected to be provided when passing an array buffer as source.');
        }
        width = options.width;
        height = options.height;
    } else if (sourcePixelData instanceof HTMLCanvasElement) {
        const imageDataArray = getImageDataFromCanvas(sourcePixelData).data;
        pixels = new Uint8Array(
            imageDataArray.buffer as ArrayBuffer,
            imageDataArray.byteOffset,
            imageDataArray.byteLength,
        );
        width = sourcePixelData.width;
        height = sourcePixelData.height;
        transferCanvas = sourcePixelData;
    } else if (sourcePixelData instanceof HTMLImageElement) {
        const imageDataArray = getImageDataFromImage(sourcePixelData).data;
        pixels = new Uint8Array(
            imageDataArray.buffer as ArrayBuffer,
            imageDataArray.byteOffset,
            imageDataArray.byteLength,
        );
        width = sourcePixelData.width;
        height = sourcePixelData.height;
        URL.revokeObjectURL(sourcePixelData.src);
    } else if (sourcePixelData instanceof ImageBitmap) {
        const imageDataArray = getImageDataFromImageBitmap(sourcePixelData).data;
        pixels = new Uint8Array(
            imageDataArray.buffer as ArrayBuffer,
            imageDataArray.byteOffset,
            imageDataArray.byteLength,
        );
        width = sourcePixelData.width;
        height = sourcePixelData.height;
        if (options?.transfer) {
            sourcePixelData.close();
        }
    }
    if (!pixels) {
        throw new Error('[src/store/image.ts] Unrecognized image source format');
    }
    const storedImage: StoredImage = {
        width,
        height,
        pixels: pixels,
        pixelsAreFlippedY: options?.flipY ?? false,
        transferCanvas,
        transferCanvasIsFlippedY: false,
        lockedForEditing: false,
        databaseUuid: null,
    };
    const uuid = options?.uuid ?? uuidv4();
    imageUuidMap.set(uuid, storedImage);
    return uuid;
}

/**
 * Returns the archived image or HTML canvas in memory which can be used to draw on to a canvas.
 * @param uuid - ID of the database entry for the image
 * @returns The image, or null if somehow it doesn't exist
 */
export function getStoredImageOrCanvas(uuid?: string): ImageBitmap | HTMLCanvasElement | null {
    const storedImage = imageUuidMap.get(uuid);
    if (!storedImage) return null;
    let imageOrCanvas = storedImage.transferCanvas ?? null;
    if (storedImage.transferCanvas && storedImage.transferCanvasIsFlippedY) {
        imageOrCanvas = null;
    }
    if (imageOrCanvas == null) {
        if (storedImage.pixelsAreFlippedY) {
            flipPixelY(storedImage.pixels, storedImage.width, storedImage.height);
            storedImage.pixelsAreFlippedY = false;
        }
        imageOrCanvas = createCanvasFromArrayBuffer(storedImage.pixels, storedImage.width, storedImage.height);
        storedImage.transferCanvas = imageOrCanvas;
        storedImage.transferCanvasIsFlippedY = false;
    }
    return imageOrCanvas;
}

/**
 * Returns the stored image as a canvas element, but does not guarantee it is the original canvas. So don't try to edit it.
 * @param uuid - ID of the database entry for the image
 * @returns The image canvas, or null if somehow it doesn't exist
 */
export async function getStoredImageCanvas(uuid?: string): Promise<HTMLCanvasElement | null> {
    const storedImage = imageUuidMap.get(uuid);
    if (!storedImage) return null;
    let imageCanvas = storedImage.transferCanvas ?? null;
    if (storedImage.transferCanvas && storedImage.transferCanvasIsFlippedY) {
        imageCanvas = null;
    }
    if (!imageCanvas) {
        if (storedImage.pixelsAreFlippedY) {
            flipPixelY(storedImage.pixels, storedImage.width, storedImage.height);
            storedImage.pixelsAreFlippedY = false;
        }
        imageCanvas = createCanvasFromArrayBuffer(storedImage.pixels, storedImage.width, storedImage.height);
        storedImage.transferCanvas = imageCanvas;
        storedImage.transferCanvasIsFlippedY = false;
        return imageCanvas;
    }
    return imageCanvas ?? null;
}

/**
 * Returns the image as an ImageBitmap. Assume the consumer of the bitmap will dispose it.
 * @param uuid - ID of the database entry for the image
 * @returns The image, or null if somehow it doesn't exist
 */
export async function getStoredImageAsBitmap(
    uuid?: string,
    options?: {
        imageOrientation: 'flipY' | 'none';
    },
): Promise<ImageBitmap | null> {
    const storedImage = imageUuidMap.get(uuid);
    if (!storedImage) return null;
    if (storedImage.transferCanvas) {
        let imageOrientation = options?.imageOrientation ?? 'none';
        if (storedImage.transferCanvasIsFlippedY) {
            imageOrientation = imageOrientation === 'none' ? 'flipY' : 'none';
        }
        return await createImageBitmap(
            storedImage.transferCanvas, 0, 0,
            storedImage.transferCanvas.width, storedImage.transferCanvas.height,
            { imageOrientation, premultiplyAlpha: 'none' },
        );
    } else {
        let imageOrientation = options?.imageOrientation ?? 'none';
        if (storedImage.pixelsAreFlippedY) {
            imageOrientation = imageOrientation === 'none' ? 'flipY' : 'none';
        }
        const imageCanvas = createCanvasFromArrayBuffer(storedImage.pixels, storedImage.width, storedImage.height);
        storedImage.transferCanvas = imageCanvas;
        storedImage.transferCanvasIsFlippedY = storedImage.pixelsAreFlippedY;
        return await createImageBitmap(
            imageCanvas, 0, 0,
            imageCanvas.width, imageCanvas.height,
            { imageOrientation, premultiplyAlpha: 'none' },
        );
    }
}

/**
 * Converts the stored image to an HTML canvas if it isn't one already and returns it. Prevents auto-conversion back to an Image object.
 * @param uuid - ID of the database entry for the image
 * @returns The canvas source of the image, or null if a problem occurred
 */
export async function prepareStoredImageForEditing(uuid?: string): Promise<HTMLCanvasElement | null> {
    const storedImage = imageUuidMap.get(uuid);
    if (!storedImage) return null;
    if (storedImage.transferCanvas == null) {
        let transferBitmap: ImageBitmap | null = null;
        if (!transferBitmap && storedImage.databaseUuid) {
            const imageBlob = await imageDatabase.get<Blob>(storedImage.databaseUuid);
            let width = 1;
            let height = 1;
            const imageBlobUrl = URL.createObjectURL(imageBlob);
            await new Promise<void>((resolve) => {
                const image = new Image();
                image.src = imageBlobUrl;
                image.onload = () => {
                    width = image.width;
                    height = image.height;
                    resolve();
                };
                image.onerror = () => {
                    resolve();
                };
            });
            URL.revokeObjectURL(imageBlobUrl);
            transferBitmap = await createImageBitmap(
                await imageDatabase.get<Blob>(storedImage.databaseUuid),
                0, 0, width, height, {
                    imageOrientation: canvasStore.get('renderer') === '2d' ? 'none' : 'flipY',
                    premultiplyAlpha: 'none',
                },
            );
        }
        if (!transferBitmap) return null;
        try {
            const canvas = await createCanvasFromImage(transferBitmap, { imageOrientation: 'flipY' });
            storedImage.transferCanvas = canvas;
        } catch (error) {
            return null;
        }
    }
    storedImage.lockedForEditing = true;
    return storedImage.transferCanvas;
}

/**
 * Call when the image is no longer being edited, so it can eventually be archived back to a PNG.
 * @param uuid - ID of the database entry for the image
 */
export async function prepareStoredImageForArchival(uuid?: string) {
    const storedImage = imageUuidMap.get(uuid);
    if (!storedImage) return;
    storedImage.lockedForEditing = false;
}

/**
 * Replaces the rectangular portion of the stored image with the given pixels.
 * @param uuid - ID of the database entry for the image
 * @param pixels - Image data
 * @param x - X position to place the pixels at
 * @param y - Y position to place the pixels at
 * @param width - Width of the pixels to place
 * @param height - Height of the pixels to place
 */
export function setStoredImagePixelsRect(
    uuid: string | undefined,
    pixels: Uint8Array<ArrayBuffer> | Float16Array<ArrayBuffer>,
    x: number,
    y: number,
    width: number,
    height: number,
    flipY: boolean,
) {
    const storedImage = imageUuidMap.get(uuid);
    if (!storedImage) return;
    if (storedImage.transferCanvas) {
        storedImage.transferCanvas = null;
    }
    if (pixels instanceof Uint8Array && storedImage.pixels instanceof Float16Array) {
        const convertedPixels = new Float16Array(pixels.length);
        for (let i = 0; i < pixels.length; i++) {
            convertedPixels[i] = pixels[i] * 255;
        }
    } else if (pixels instanceof Float16Array && storedImage.pixels instanceof Uint8Array) {
        const convertedPixels = new Uint8Array(pixels.length);
        for (let i = 0; i < pixels.length; i++) {
            convertedPixels[i] = pixels[i] / 255;
        }
        pixels = convertedPixels;
    }
    for (let row = 0; row < height; row++) {
        const sourceRow = flipY ? height - 1 - row : row;
        const i = sourceRow * width * 4;
        storedImage.pixels.set(
            pixels.subarray(i, i + width * 4),
            ((y + row) * storedImage.width + x) * 4,
        );
    }
}

/**
 * Returns the pixel source data of the image.
 */
export function getStoredImagePixels(uuid: string | undefined): Pick<StoredImage, 'pixels' | 'pixelsAreFlippedY' | 'width' | 'height'> | null {
    const storedImage = imageUuidMap.get(uuid);
    if (!storedImage) return null;
    const { pixels, pixelsAreFlippedY, width, height } = storedImage;
    return {
        pixels,
        pixelsAreFlippedY,
        width,
        height,
    };
}

/**
 * Returns an array buffer containing the pixels at the given rectangular area.
 * @param uuid - ID of the database entry for the image
 * @param x - X position to place the pixels at
 * @param y - Y position to place the pixels at
 * @param width - Width of the pixels to place
 * @param height - Height of the pixels to place
 */
export function getStoredImagePixelsRect(
    uuid: string | undefined,
    x: number,
    y: number,
    width: number,
    height: number,
): Uint8Array<ArrayBuffer> | Float16Array<ArrayBuffer> | null {
    const storedImage = imageUuidMap.get(uuid);
    if (!storedImage) return null;
    const { pixels, width: imageWidth, height: imageHeight, pixelsAreFlippedY } = storedImage;
    if (
        ![x, y, width, height, imageWidth, imageHeight].every(Number.isInteger)
        || x < 0 || y < 0 || width < 0 || height < 0
        || x + width > imageWidth || y + height > imageHeight
    ) {
        console.warn('[src/store/image.ts] getStoredImagePixelsRect() Rectangle is outside the image bounds');
        return null;
    }
    const rowElements = width * 4;
    const result = new (pixels instanceof Uint8Array ? Uint8Array : Float16Array)(rowElements * height);
    for (let row = 0; row < height; row++) {
        const imageRow = pixelsAreFlippedY ? imageHeight - 1 - (y + row) : y + row;
        const srcStart = (imageRow * imageWidth + x) * 4;
        const dstStart = row * rowElements;
        result.set(pixels.subarray(srcStart, srcStart + rowElements), dstStart);
    }
    return result;
}

/**
 * Releases the stored image from memory, and from the database.
 * @param uuid - ID of the database entry for the image
 */
export async function deleteStoredImage(uuid?: string) {
    const storedImage = imageUuidMap.get(uuid);
    if (!storedImage) return;
    imageUuidMap.delete(uuid);
    storedImage.transferCanvas = null;
    if (storedImage.databaseUuid) {
        imageDatabase.delete(storedImage.databaseUuid);
    }
}

/**
 * Adds to the user count of the stored image, preventing its deletion.
 * @param uuid - ID of the database entry for the image
 */
export function reserveStoredImage(imageUuid: string, userId: string) {
    const users = imageUserUuidMap.get(imageUuid) ?? new Set<string>();
    users.add(userId);
    imageUserUuidMap.set(imageUuid, users);
}

/**
 * Subtracts from the user count of the stored image, allowing its deletion.
 * @param uuid - ID of the database entry for the image
 */
export function unreserveStoredImage(imageUuid: string, userId: string) {
    const users = imageUserUuidMap.get(imageUuid) ?? new Set<string>();
    users.delete(userId);
    imageUserUuidMap.set(imageUuid, users);
    if (users.size === 0) {
        deleteStoredImage(imageUuid);
    }
}
