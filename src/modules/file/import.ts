
export interface ImportPaletteFileOptions {
    file: File;
}

export async function importPaletteFile(options: ImportPaletteFileOptions) {
    const { file } = options;
    let mimeType = file.type;
    if (
        mimeType.length === 0
        || ['application/octet-stream', 'application/x-photoshop-swatch', 'application/x-photoshop'].includes(mimeType)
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
            case 'kpl':
                mimeType = 'application/x-krita-palette';
                break;
        }
    }
    switch (mimeType) {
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
        default:
            throw new Error('[src/modules/file/import.ts] Unrecognized color palette file type.');
    }
}
