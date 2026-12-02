/**
 * Auto Refresh & Page Monitor - Supported UI languages.
 *
 * The extension lets the user pick a language at runtime (independent from
 * the browser UI language), so translations are fetched directly from the
 * `_locales/<folder>/messages.json` catalogs.
 */

// Order matters: it is the order shown in the popup language selector.
export const LANGUAGES = {
    it: { name: 'Italiano', flag: '\u{1F1EE}\u{1F1F9}', dir: 'ltr', folder: 'it', locale: 'it' },
    en: { name: 'English', flag: '\u{1F1EC}\u{1F1E7}', dir: 'ltr', folder: 'en', locale: 'en' },
    fr: { name: 'Français', flag: '\u{1F1EB}\u{1F1F7}', dir: 'ltr', folder: 'fr', locale: 'fr' },
    de: { name: 'Deutsch', flag: '\u{1F1E9}\u{1F1EA}', dir: 'ltr', folder: 'de', locale: 'de' },
    es: { name: 'Español', flag: '\u{1F1EA}\u{1F1F8}', dir: 'ltr', folder: 'es', locale: 'es' },
    pt: { name: 'Português', flag: '\u{1F1F5}\u{1F1F9}', dir: 'ltr', folder: 'pt_BR', locale: 'pt-BR' },
    pl: { name: 'Polski', flag: '\u{1F1F5}\u{1F1F1}', dir: 'ltr', folder: 'pl', locale: 'pl' },
    uk: { name: 'Українська', flag: '\u{1F1FA}\u{1F1E6}', dir: 'ltr', folder: 'uk', locale: 'uk' },
    hi: { name: 'हिन्दी', flag: '\u{1F1EE}\u{1F1F3}', dir: 'ltr', folder: 'hi', locale: 'hi' },
    ar: { name: 'العربية', flag: '\u{1F1F8}\u{1F1E6}', dir: 'rtl', folder: 'ar', locale: 'ar' }
};

// Chrome locale folder names that are also accepted as language codes.
const LANGUAGE_ALIASES = {
    pt_BR: 'pt'
};

export const DEFAULT_LANGUAGE = 'en';

/** Locale folder for a language code (unknown codes are used as-is). */
export function getLocaleFolder(lang) {
    const code = LANGUAGE_ALIASES[lang] || lang;
    return LANGUAGES[code]?.folder || lang;
}

/** BCP 47 locale for number/date formatting. */
export function getFormattingLocale(lang) {
    const code = LANGUAGE_ALIASES[lang] || lang;
    return LANGUAGES[code]?.locale || DEFAULT_LANGUAGE;
}

/**
 * Maps any stored or browser language tag (e.g. "pt-BR", "it_IT") to a
 * supported language key, falling back to English.
 */
export function resolveLanguage(lang = '') {
    const normalized = String(lang || '').trim().replace('-', '_');
    if (LANGUAGES[normalized] || LANGUAGE_ALIASES[normalized]) {
        return normalized;
    }

    const base = normalized.split('_')[0];
    if (LANGUAGES[base]) {
        return base;
    }

    return DEFAULT_LANGUAGE;
}

/**
 * Loads a locale catalog and flattens it to `{ key: message }`.
 * Throws when the catalog cannot be fetched.
 */
export async function fetchMessages(lang) {
    const folder = getLocaleFolder(lang);
    const url = chrome.runtime.getURL(`_locales/${folder}/messages.json`);
    const response = await fetch(url);
    if (!response.ok) {
        throw new Error(`Failed to load ${url}: ${response.status}`);
    }

    const rawMessages = await response.json();
    const messages = {};
    for (const [key, value] of Object.entries(rawMessages)) {
        messages[key] = value?.message || '';
    }
    return messages;
}
