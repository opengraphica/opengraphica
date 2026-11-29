import mitt from 'mitt';
import { ref } from 'vue';
import { PerformantStore } from '@/store/performant-store';

import type {
    RGBAColor
} from '@/types';

export const cursorHoverPosition = ref<DOMPoint>(new DOMPoint());

interface PermanentStorageState {
    displayColorModel: 'hex' | 'rgb' | 'lch';
    favoriteColors: RGBAColor[];
    pickedColor: RGBAColor | null;
    showFavoriteColors: boolean;
}

const permanentStorage = new PerformantStore<{ dispatch: {}; state: PermanentStorageState; }>({
    name: 'drawColorPickerStateStore',
    state: {
        displayColorModel: 'hex',
        favoriteColors: [
            { is: 'color', r: 0, g: 0, b: 0, alpha: 1, style: '#000000' },
            { is: 'color', r: 1, g: 1, b: 1, alpha: 1, style: '#FFFFFF' },
            { is: 'color', r: 1, g: 0, b: 0, alpha: 1, style: '#FF0000' },
            { is: 'color', r: 0, g: 1, b: 0, alpha: 1, style: '#00FF00' },
            { is: 'color', r: 0, g: 0, b: 1, alpha: 1, style: '#0000FF' },
        ],
        pickedColor: null,
        showFavoriteColors: false,
    },
    restore: ['displayColorModel', 'favoriteColors', 'showFavoriteColors'],
});

export const displayColorModel = permanentStorage.getWritableRef('displayColorModel');
export const favoriteColors = permanentStorage.getDeepWritableRef('favoriteColors');
export const pickedColor = permanentStorage.getWritableRef('pickedColor');
export const showFavoriteColors = permanentStorage.getWritableRef('showFavoriteColors');

export const drawColorPickerEmitter = mitt();
