
export interface ImportPaletteFileOptions {
    file: File;
}

export async function importPaletteFile(options: ImportPaletteFileOptions) {
    const { file } = options;
    let mimeType = file.type;
    if (mimeType.length === 0) {
        const extension = file.name.split('.').pop();
        switch (extension) {
            case 'gpl':
                mimeType = 'application/x-gimp-palette';
                break;
            case 'kpl':
                mimeType = 'application/x-krita-palette';
                break;
        }
    }
    switch (mimeType) {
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
