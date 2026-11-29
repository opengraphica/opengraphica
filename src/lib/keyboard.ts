/**
 * Parts of this file were adapted from miniPaint
 * @copyright (c) ViliusL
 * @license MIT https://github.com/viliusle/miniPaint/blob/master/MIT-LICENSE.txt
 */

import defaultKeyboardMapConfig from '@/config/default-keyboard-map.json';
import { ref } from 'vue';
import appEmitter from '@/lib/emitter';
import { isInput } from '@/lib/events';
import { runModule } from '@/modules';
import { KeyboardMapConfigCategory } from '@/types';
import { t } from '@/i18n';

export const isCtrlKeyPressed = ref<boolean>(false);
export const isMetaKeyPressed = ref<boolean>(false);
export const isCtrlOrMetaKeyPressed = ref<boolean>(false);
export const isShiftKeyPressed = ref<boolean>(false);
export const isAltKeyPressed = ref<boolean>(false);
export const isAnyModifierKeyPressed = ref<boolean>(false);
export const hasVisibleDialogs = ref<boolean>(false);

interface ShortcutDefinition {
    alt: boolean;
    ctrl: boolean;
    shift: boolean;
    action: {
        type: 'dock' | 'toolGroup' | 'tool' | 'runModule' | 'appEmit';
        target: string;
    };
}

// Mapping of primary key (such as 'a') to one or more shortcut definitions.
const shortcutKeyMap = new Map<string, ShortcutDefinition[]>();

export function buildShortcutKeyMap(keyboardMapConfig: KeyboardMapConfigCategory[]) {
    for (const configGroup of keyboardMapConfig) {
        for (const action of configGroup.actions) {
            for (const shortcut of action.shortcuts) {
                const keys = shortcut.split(/[\+ ]+/);
                let primaryKey: string = '';
                let isShift: boolean = false;
                let isCtrl: boolean = false;
                let isAlt: boolean = false;
                for (const key of keys) {
                    if (key === 'shift') {
                        isShift = true;
                    } else if (key === 'ctrl') {
                        isCtrl = true;
                    } else if (key === 'alt') {
                        isAlt = true;
                    } else {
                        primaryKey = key;
                    }
                }
                const existingShortcuts = shortcutKeyMap.get(primaryKey) || [];
                existingShortcuts.push({
                    alt: isAlt,
                    ctrl: isCtrl,
                    shift: isShift,
                    action: action.action,
                });
                shortcutKeyMap.set(primaryKey, existingShortcuts);
            }
        }
    }
}
buildShortcutKeyMap(defaultKeyboardMapConfig as any);

async function onDocumentKeyDown(e: KeyboardEvent) {
    if (e.key === 'Control') {
        isCtrlKeyPressed.value = true;
        isCtrlOrMetaKeyPressed.value = true;
        isAnyModifierKeyPressed.value = true;
    } else if (e.key === 'Meta') {
        isMetaKeyPressed.value = true;
        isCtrlOrMetaKeyPressed.value = true;
        isAnyModifierKeyPressed.value = true;
    } else if (e.key === 'Shift') {
        isShiftKeyPressed.value = true;
        isAnyModifierKeyPressed.value = true;
    } else if (e.key === 'Alt') {
        isAltKeyPressed.value = true;
        isAnyModifierKeyPressed.value = true;
    } else if (e.key === 'Escape') {
        if (isInput(e.target) || hasVisibleDialogs.value) return;
        appEmitter.emit('editor.tool.cancelCurrentAction');
    } else if (e.key === 'Enter') {
        if (isInput(e.target) || hasVisibleDialogs.value) return;
        appEmitter.emit('editor.tool.commitCurrentAction');
    } else if (e.key === 'Delete') {
        if (isInput(e.target)) return;
        if (hasVisibleDialogs.value) {
            appEmitter.emit('editor.dialog.delete');
        } else {
            appEmitter.emit('editor.tool.delete');
        }
    } else if (e.key === 'ArrowDown') {
        if (isInput(e.target) || hasVisibleDialogs.value) return;
        e.preventDefault();
        appEmitter.emit('editor.tool.arrowDown');
    } else if (e.key === 'ArrowLeft') {
        if (isInput(e.target) || hasVisibleDialogs.value) return;
        e.preventDefault();
        appEmitter.emit('editor.tool.arrowLeft');
    } else if (e.key === 'ArrowRight') {
        if (isInput(e.target) || hasVisibleDialogs.value) return;
        e.preventDefault();
        appEmitter.emit('editor.tool.arrowRight');
    } else if (e.key === 'ArrowUp') {
        if (isInput(e.target) || hasVisibleDialogs.value) return;
        e.preventDefault();
        appEmitter.emit('editor.tool.arrowUp');
    } else if (isAnyModifierKeyPressed.value === true) {
        if (isInput(e.target)) return;
        const shortcuts = shortcutKeyMap.get(e.key.toLowerCase());
        if (shortcuts) {
            for (const shortcut of shortcuts) {
                if (
                    shortcut.alt === isAltKeyPressed.value &&
                    shortcut.ctrl === isCtrlOrMetaKeyPressed.value &&
                    shortcut.shift === isShiftKeyPressed.value
                ) {
                    e.preventDefault();
                    runShortcutAction(shortcut.action);
                    break;
                }
            }
        }
    }
}

export async function runShortcutAction(action: ShortcutDefinition['action']) {
    if (action.type === 'toolGroup') {
        (async () => {
            const editorStore = (await import('@/store/editor')).default;
            editorStore.dispatch('setActiveTool', { group: action.target });
        })();
    } else if (action.type === 'tool') {
        (async () => {
            const editorStore = (await import('@/store/editor')).default;
            const [group, tool] = action.target.split(';');
            editorStore.dispatch('setActiveTool', { group, tool });
        })();
    } else if (action.type === 'dock') {
        appEmitter.emit('app.dialogs.openFromDock', { name: action.target });
    } else if (action.type === 'runModule') {
        const actionSplit = action.target.split('/');
        try {
            await runModule(actionSplit[0], actionSplit[1]);
        } catch (error) {
            appEmitter.emit('app.notify', {
                type: 'error',
                title: t(`moduleGroup.${actionSplit[0]}.modules.${actionSplit[1]}.name`),
                message: 'Error running action: ' + error,
                duration: 5000,
            });
        }
    } else if (action.type === 'appEmit') {
        appEmitter.emit(action.target as any);
    }
}

export function getKeyboardAction(primaryKey: string, isCtrl: boolean = false, isShift: boolean = false, isAlt: boolean = false) {
    for (const shortcut of shortcutKeyMap.get(primaryKey) ?? []) {
        if (shortcut.ctrl === isCtrl && shortcut.shift === isShift && shortcut.alt === isAlt) {
            return shortcut.action;
        }
    }
}

function onDocumentKeyUp(e: KeyboardEvent) {
    if (e.key === 'Control') {
        isCtrlKeyPressed.value = false;
    } else if (e.key === 'Meta') {
        isMetaKeyPressed.value = false;
    } else if (e.key === 'Shift') {
        isShiftKeyPressed.value = false;
    } else if (e.key === 'Alt') {
        isAltKeyPressed.value = false;
    }
    if (!isCtrlKeyPressed.value && !isMetaKeyPressed.value) {
        isCtrlOrMetaKeyPressed.value = false;
    }
    if (!isCtrlKeyPressed.value && !isMetaKeyPressed.value && !isShiftKeyPressed.value && !isAltKeyPressed.value) {
        isAnyModifierKeyPressed.value = false;
    }
}

function onWindowBlur() {
    isCtrlKeyPressed.value = false;
    isMetaKeyPressed.value = false;
    isShiftKeyPressed.value = false;
    isAltKeyPressed.value = false;
    isCtrlOrMetaKeyPressed.value = false;
    isAnyModifierKeyPressed.value = false;
}

async function onDocumentPaste(e: ClipboardEvent) {
    if (isInput(e.target)) return;

    if (e.clipboardData) {
        const items = e.clipboardData.items;
        const files: File[] = [];
        if (items) {
            for (let i = 0; i < items.length; i++) {
                const item = items[i];
                if (item.type.indexOf('image') !== -1) {
                    const file = item.getAsFile();
                    if (file) {
                        files.push(file);
                    }
                }
            }
        }
        runModule('image', 'paste', { files, isDocumentPaste: true });
    } else {
        runModule('image', 'paste', { files: [], isDocumentPaste: true });
    }

    e.preventDefault();
}

window.addEventListener('blur', onWindowBlur, true);
document.addEventListener('keydown', onDocumentKeyDown, true);
document.addEventListener('keyup', onDocumentKeyUp, true);
document.addEventListener('paste', onDocumentPaste, false);