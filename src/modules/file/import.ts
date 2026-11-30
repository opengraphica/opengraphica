
export interface ImportPaletteFileOptions {
    file: File;
}

export async function importPaletteFile(options: ImportPaletteFileOptions) {
    const { file } = options;
    let mimeType = file.type;
    if (
        mimeType.length === 0
        || ['application/json', 'application/octet-stream', 'application/x-photoshop-swatch', 'application/x-photoshop', 'application/zip'].includes(mimeType)
    ) {
        const extension = file.name.split('.').pop();
        switch (extension) {
            case 'act':
                mimeType = 'application/x-adobe-act';
                break;
            case 'ase':
                mimeType = 'application/x-adobe-ase';
                break;
            case 'aco':
                mimeType = 'application/x-adobe-aco';
                break;
            case 'gpl':
                mimeType = 'application/x-gimp-palette';
                break;
            case 'json':
                mimeType = 'application/json';
                break;
            case 'kpl':
                mimeType = 'application/x-krita-palette';
                break;
            case 'swatches':
                mimeType = 'application/x-procreate-swatches';
                break;
        }
        const extension2 = file.name.split('.').slice(-2).join('.');
        switch (extension2) {
            case 'tokens.json':
                mimeType = 'application/design-tokens+json';
                break;
        }
    }
    switch (mimeType) {
        case 'application/design-tokens+json': {
            const { importPaletteFile } = await import('./formats/dtgc-json-open');
            await importPaletteFile(file);
            break;
        }
        case 'application/json': {
            // TODO - If more JSON formats are supported, need to do some detection.
            const { importPaletteFile } = await import('./formats/dtgc-json-open');
            await importPaletteFile(file);
            break;
        };
        case 'application/x-adobe-aco': {
            const { importPaletteFile } = await import('./formats/aco-open');
            await importPaletteFile(file);
            break;
        }
        case 'application/x-adobe-act': {
            const { importPaletteFile } = await import('./formats/act-open');
            await importPaletteFile(file);
            break;
        }
        case 'application/x-adobe-ase': {
            const { importPaletteFile } = await import('./formats/ase-open');
            await importPaletteFile(file);
            break;
        }
        case 'application/x-gimp-palette': {
            const { importPaletteFile } = await import('./formats/gpl-open');
            await importPaletteFile(file);
            break;
        }
        case 'application/x-krita-palette': {
            const { importPaletteFile } = await import('./formats/kpl-open');
            await importPaletteFile(file);
            break;
        }
        case 'application/x-procreate-swatches': {
            const { importPaletteFile } = await import('./formats/swatches-open');
            await importPaletteFile(file);
            break;
        }
        default:
            throw new Error('[src/modules/file/import.ts] Unrecognized color palette file type.');
    }
}
