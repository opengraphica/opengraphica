import { createStoredImage } from '@/store/image';

import type { RendererTextureTile, WorkingFileLayerRasterTileUpdate } from '@/types';

export async function transferRendererTilesToRasterLayerUpdates(tiles: RendererTextureTile[]) {
    const tileUpdates: WorkingFileLayerRasterTileUpdate[] = [];
    for (const tile of tiles) {
        let oldSourceUuid: string | undefined;
        if (tile.oldImage) {
            oldSourceUuid = await createStoredImage(tile.oldImage, {
                width: tile.width,
                height: tile.height,
                flipY: true,
            });
        }
        const tileCanvasUuid = await createStoredImage(tile.image, {
            width: tile.width,
            height: tile.height,
            flipY: true,
        });
        tileUpdates.push({
            x: tile.x,
            y: tile.y,
            width: tile.width,
            height: tile.height,
            oldSourceUuid,
            sourceUuid: tileCanvasUuid,
            mode: 'replace',
        });
    }
    return tileUpdates;
}
