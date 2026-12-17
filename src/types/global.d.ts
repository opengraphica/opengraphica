import type { ShowOpenFilePicker } from './file-system-access';

declare global {
    var __BUILD_GIT_COMMIT_ID__: string;
    var __OPENGRAPHICA_WEBPACK_MODULE_TO_CHUNK__: Record<string, string>;

    interface NavigatorUAData {
        brands: string[];
        mobile: boolean;
        platform: string;
    }

    interface Navigator {
        deviceMemory?: number;
        userAgentData?: NavigatorUAData;
    }

    interface CapacitorGlobal {
        isNativePlatform: () => boolean;
    }

    var Capacitor: CapacitorGlobal | undefined;

    interface ElectronGlobal {
        version: string;
        quit: () => void;
    }

    interface ImageData {
        readonly pixelFormat: 'rgba-unorm8' | 'rgba-float16';
    }
    interface ImageDataSettings {
        colorSpace?: 'srgb' | 'display-p3';
        pixelFormat?: 'rgba-unorm8' | 'rgba-float16';
    }
    interface ImageDataConstructor {
        new (
            data: Uint8Array<ArrayBuffer> | Float16Array<ArrayBuffer>,
            sw: number,
            sh?: number,
            settings?: ImageDataSettings,
        ): ImageData;
    }

    var Electron: ElectronGlobal | undefined;

    var showOpenFilePicker: ShowOpenFilePicker | undefined;
}

export {};
