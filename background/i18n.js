/**
 * Runtime translations for texts produced by the service worker
 * (notifications, in-page toasts, Telegram messages). They follow the
 * language chosen in the popup rather than the browser UI language.
 */
import { DEFAULT_LANGUAGE, fetchMessages, getFormattingLocale, resolveLanguage } from '../shared/languages.js';

const translationCache = new Map();

async function getSelectedLanguage() {
    const result = await chrome.storage.sync.get(['selectedLanguage']);
    return resolveLanguage(result.selectedLanguage || chrome.i18n.getUILanguage?.() || DEFAULT_LANGUAGE);
}

async function loadTranslations(lang) {
    const resolvedLang = resolveLanguage(lang);
    if (translationCache.has(resolvedLang)) {
        return translationCache.get(resolvedLang);
    }

    try {
        const messages = await fetchMessages(resolvedLang);
        translationCache.set(resolvedLang, messages);
        return messages;
    } catch (error) {
        console.error(`Failed to load runtime translations for ${resolvedLang}:`, error);
        if (resolvedLang !== DEFAULT_LANGUAGE) {
            return loadTranslations(DEFAULT_LANGUAGE);
        }

        return {};
    }
}

/**
 * @returns {Promise<{ lang: string, locale: string, t: (key: string, fallback?: string) => string }>}
 */
export async function getRuntimeI18nContext() {
    const lang = await getSelectedLanguage();
    const messages = await loadTranslations(lang);

    return {
        lang,
        locale: getFormattingLocale(lang),
        t(key, fallback = '') {
            return messages[key] || fallback || key;
        }
    };
}

/** The whole message catalog of the selected language (for content scripts). */
export async function getRuntimeMessages() {
    return loadTranslations(await getSelectedLanguage());
}
