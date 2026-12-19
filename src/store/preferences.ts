import { KeyboardMapConfigCategory } from '@/types';
import { PerformantStore } from './performant-store';
import appEmitter from '@/lib/emitter';

interface PreferencesState {
    // The URL to check to get a list of available frontend builds for the native mobile app.
    appUpdateBuildListUrl: string;

    // The generated Ed25519 public key associated with the update server's private key,
    // to ensure there is no MITM attack when downloading updates.
    appUpdateSigningEd25519PublicKey: string;

    // The base path to load the included image/font assets from. Set this when OpenGraphica is loaded from a non-root path.
    assetsBasePath: string;

    // Whether or not to check for frontend build updates for the native mobile app.
    checkForAppUpdates: boolean;

    // Viewport-applied screen width, where docks will be hidden if the window is smaller.
    dockHideBreakpoint: number;

    // Position the UI docks display on the screen.
    dockPosition: 'left' | 'right';

    // Pixel radius that is the distance a pointer needs to move to start a drag event.
    dragStartRadius: number;

    // Enables searching for fonts in Google Fonts.
    enableGoogleFonts: boolean;

    // Was used for canvas renderer to fix seams between images next to each other; currently unused.
    enableMultiLayerBuffer: boolean;

    // Allows the user to open and save files to a WebDAV file server. See "webdav***" preferences.
    enableWebdavServer: boolean;

    // The default file type selection that shows in the export dialog.
    exportDefaultFileType: 'png' | 'jpg' | 'jxl' | 'webp' | 'gif' | 'bmp' | 'tiff' | 'svg';

    // The default max file size that shows in the export dialog (in megabytes).
    exportDefaultMaxFileSize: number;

    // Enable the max file size in the export dialog, by default.
    exportEnableMaxFileSize: boolean;

    // The default file type selection that shows in the export palette dialog.
    exportPaletteDefaultFileType: 'aco' | 'act' | 'ase' | 'afpalette' | 'cps' | 'cxf' | 'dtgc' | 'gpl' | 'kpl' | 'swatches';

    // Maximum number of history events before discarding.
    historyStatesMax: number;

    // Keyboard bindings.
    keyboardMapConfig: KeyboardMapConfigCategory[];

    // Zoom percentage at which to switch from smooth to per-pixel interpolation (deprecated).
    imageSmoothingZoomRatio: number;

    // Language code used for i18n.
    languageOverride: string;

    // Position of the tool selection menu on the screen.
    menuBarPosition: 'top' | 'bottom' | 'left' | 'right';

    // Delay between multiple fingers touching down to determine if it counts as a single press.
    multiTouchDownTimeout: number;

    // Delay between multiple fingers touching down to determine if it counts as a single tap.
    multiTouchTapTimeout: number;

    // Delay between pointer down events that will count as a double tap/click.
    pointerDoubleTapTimeout: number;

    // Percentage of the max pressure margin to discard. Makes max pressure easier to reach.
    // Some styluses break screens before reaching max pressure.
    pointerPenMaxPressureMargin: number;

    // Delay when pointer down and hold before the secondary action (such as a context menu) fires.
    pointerPressHoldTimeout: number;

    // Delay between pointer down/up to determine if it counts as a tap.
    pointerTapTimeout: number;

    // For canvas renderer, anti-aliases the viewport.
    postProcessInterpolateImage: boolean;

    // Handle the viewport in the canvas renderer instead of using CSS to transform it.
    preferCanvasViewport: boolean;

    // Unused at the moment.
    renderer: 'canvas2d' | 'webgl2' | 'webgl2-offscreen';

    // Shows tutorial notification popups.
    showTutorialNotifications: boolean;

    // Shows the simplified welcome screen when loading the app in mobile view.
    showWelcomeScreenAtStart: boolean;

    // Pixel radius used for snapping.
    snapSensitivity: number;

    // How long after the user stops typing in a text layer to create a history event.
    textLayerSaveDelay: number;

    // Millisecond delay for displaying tooltips.
    tooltipShowDelay: number;

    // Whether to allow two-finger rotation of the view on a touch screen.
    touchRotation: 'on' | 'snap' | 'off';

    // Handle the viewport in the canvas renderer instead of using CSS to transform it.
    useCanvasViewport: boolean;

    // Enables eruda.
    useMobileDebugger: boolean;

    // Used to implement a custom save button without modifying this codebase.
    vendorCustomSaveCallback: (() => void) | null;

    // Password for WebDAV share (basic auth)
    webdavPassword: string;

    // URL of a WebDAV share to use, example: https://webdav.example.com/marie123
    webdavServerUrl: string;

    // Username for WebDAV share (basic auth)
    webdavUsername: string;
}

interface PreferencesStore {
    dispatch: {};
    state: PreferencesState;
}

const store = new PerformantStore<PreferencesStore>({
    name: 'preferencesStore',
    state: {
        appUpdateBuildListUrl: 'https://app.opengraphica.com/app/updates/updates.json',
        appUpdateSigningEd25519PublicKey: '-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAE2zR3zD+u8EEeGVVSE+80QQrdzTiOiBCDmM+fxygJM4=\n-----END PUBLIC KEY-----\n',
        assetsBasePath: '',
        checkForAppUpdates: false,
        dockHideBreakpoint: 1000,
        dockPosition: 'right',
        dragStartRadius: 5,
        enableGoogleFonts: false,
        enableMultiLayerBuffer: false,
        enableWebdavServer: false,
        exportDefaultFileType: 'png',
        exportDefaultMaxFileSize: 10,
        exportEnableMaxFileSize: false,
        exportPaletteDefaultFileType: 'gpl',
        historyStatesMax: 50,
        imageSmoothingZoomRatio: 1.25,
        keyboardMapConfig: [],
        languageOverride: '',
        menuBarPosition: 'left',
        multiTouchDownTimeout: 75,
        multiTouchTapTimeout: 175,
        pointerDoubleTapTimeout: 300,
        pointerPenMaxPressureMargin: 0.2,
        pointerPressHoldTimeout: 500,
        pointerTapTimeout: 150,
        postProcessInterpolateImage: true,
        preferCanvasViewport: true,
        renderer: 'webgl2',
        showTutorialNotifications: true,
        showWelcomeScreenAtStart: true,
        snapSensitivity: 5,
        textLayerSaveDelay: 5000,
        tooltipShowDelay: 300,
        touchRotation: 'off',
        useCanvasViewport: true,
        useMobileDebugger: false,
        vendorCustomSaveCallback: null,
        webdavPassword: '',
        webdavServerUrl: '',
        webdavUsername: '',
    },
    restore: [
        'checkForAppUpdates',
        'dockPosition',
        'dragStartRadius',
        'historyStatesMax',
        'enableWebdavServer',
        'exportDefaultFileType',
        'exportDefaultMaxFileSize',
        'exportEnableMaxFileSize',
        'exportPaletteDefaultFileType',
        'languageOverride',
        'menuBarPosition',
        'multiTouchDownTimeout',
        'multiTouchTapTimeout',
        'pointerPenMaxPressureMargin',
        'pointerPressHoldTimeout',
        'pointerTapTimeout',
        'renderer',
        'showTutorialNotifications',
        'showWelcomeScreenAtStart',
        'snapSensitivity',
        'tooltipShowDelay',
        'touchRotation',
        'useMobileDebugger',
        'webdavPassword',
        'webdavServerUrl',
        'webdavUsername',
    ],
});

appEmitter.on('store.setPreference', (event) => {
    if (!event) return;
    if (Object.keys(store.state).includes(event.key)) {
        store.set(event.key as keyof PreferencesState, event.value);
    }
});

export default store;

export { PreferencesStore, PreferencesState };
