import { createI18n, useI18n } from 'vue-i18n';
import { merge } from 'lodash';
import preferencesStore from '@/store/preferences';
import i18nMessagesEn from '@/i18n/en.json';

async function loadLanguage(language: string) {
    if (language === 'en') {
        return i18nMessagesEn;
    } else {
        try {
            return (await import(/* webpackChunkName: 'i18n-language-[request]' */ `@/i18n/${language}.json`)).default;
        } catch (error) {
            return {};
        }
    }
}

const i18n = createI18n({
    legacy: false,
    locale: 'en',
    fallbackLocale: 'en',
    fallbackWarn: false,
    missingWarn: false,
    warnHtmlMessage: false,
    messages: {
        en: i18nMessagesEn,
    },
});

export async function initializeI18n() {
    const userLanguage = preferencesStore.state.languageOverride || (window.navigator?.language ?? 'en').split('-')[0].toLowerCase() || 'en';
    if (userLanguage != '') {
        await setEditorLanguage(userLanguage);
    }
}

export async function setEditorLanguage(language: string) {
    if (language == '') {
        language = preferencesStore.state.languageOverride || (window.navigator?.language ?? 'en').split('-')[0].toLowerCase() || 'en';
    }
    if (language !== 'en') {
        i18n.global.setLocaleMessage(language, await loadLanguage(language));
    }
    i18n.global.locale.value = language as never;
}

export async function mergeMessages(language: string, messages: Record<string, any>) {
    const existingMessages = await loadLanguage(language);
    merge(existingMessages, messages);
    i18n.global.setLocaleMessage(language, existingMessages);
}

export function createCachedT(): typeof i18n.global.t {
    const { t: rawT } = useI18n();
    const i18nCache: Record<string, string> = {};
    const t = (key: string, ...args): string => {
        if (i18nCache[key]) {
            return i18nCache[key];
        }
        const message = rawT.apply(null, [key, ...args as never]);
        i18nCache[key] = message;
        return message;
    };
    return t;
}

export const { t, tm, rt } = i18n.global;

export { useI18n };
export default i18n;
