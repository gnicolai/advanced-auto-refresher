/**
 * Auto Refresh & Page Monitor - Popup internationalization.
 * Uses the Chrome `_locales` catalogs but supports switching language at
 * runtime (chrome.i18n always follows the browser UI language).
 */
import { DEFAULT_LANGUAGE, fetchMessages, getFormattingLocale, LANGUAGES } from '../shared/languages.js';

const LANGUAGE_ARROW = '▾';

let currentLang = 'it';
let translations = {};

export async function init() {
    const result = await chrome.storage.sync.get(['selectedLanguage']);
    currentLang = result.selectedLanguage || detectBrowserLanguage();
    await loadTranslations(currentLang);
    applyTranslations();
    applyDocumentLanguage(currentLang);
    return currentLang;
}

function detectBrowserLanguage() {
    const browserLang = navigator.language.split('-')[0];
    return LANGUAGES[browserLang] ? browserLang : DEFAULT_LANGUAGE;
}

function applyDocumentLanguage(lang) {
    document.documentElement.lang = lang;
    document.documentElement.dir = LANGUAGES[lang]?.dir || 'ltr';
}

async function loadTranslations(lang) {
    try {
        translations = await fetchMessages(lang);
        currentLang = lang;
    } catch (error) {
        console.error(`Failed to load ${lang}, falling back to English`, error);
        if (lang !== DEFAULT_LANGUAGE) {
            await loadTranslations(DEFAULT_LANGUAGE);
        }
    }
}

/** Translation by key path: 'status.active' reads the 'status_active' message. */
export function t(keyPath, fallback = '') {
    const flatKey = keyPath.replace(/\./g, '_');
    return translations[flatKey] || fallback || keyPath;
}

export function getCurrentLang() {
    return currentLang;
}

/** Locale used to format numbers and dates in the popup. */
export function getUiLocale() {
    return getFormattingLocale(currentLang);
}

/** Fills every element carrying data-i18n / data-i18n-placeholder / data-i18n-tooltip. */
function applyTranslations() {
    document.querySelectorAll('[data-i18n]').forEach((element) => {
        const key = element.getAttribute('data-i18n');
        const translation = t(key);
        if (element.hasAttribute('data-i18n-attr')) {
            element.setAttribute(element.getAttribute('data-i18n-attr'), translation);
        } else if (element.tagName === 'LI' && translation.includes('<')) {
            // Only the Telegram setup steps contain markup (<strong>, <code>).
            element.innerHTML = translation;
        } else {
            element.textContent = translation;
        }
    });

    document.querySelectorAll('[data-i18n-placeholder]').forEach((element) => {
        element.placeholder = t(element.getAttribute('data-i18n-placeholder'));
    });

    document.querySelectorAll('[data-i18n-tooltip]').forEach((element) => {
        element.setAttribute('data-tooltip', t(element.getAttribute('data-i18n-tooltip')));
    });
}

export async function changeLanguage(lang) {
    if (!LANGUAGES[lang]) {
        return;
    }

    await loadTranslations(lang);
    await chrome.storage.sync.set({ selectedLanguage: lang });
    applyTranslations();
    applyDocumentLanguage(lang);
    updateLanguageSelector();
    return lang;
}

function renderLanguageButtonContent() {
    return `${LANGUAGES[currentLang].flag} <span class="lang-arrow">${LANGUAGE_ARROW}</span>`;
}

function updateLanguageSelector() {
    const btn = document.getElementById('currentLangBtn');
    if (btn) {
        btn.innerHTML = renderLanguageButtonContent();
    }
}

export function createLanguageSelector(container) {
    const selector = document.createElement('div');
    selector.className = 'language-selector';
    selector.innerHTML = `
        <button id="currentLangBtn" class="lang-btn">
            ${renderLanguageButtonContent()}
        </button>
        <div class="lang-dropdown" id="langDropdown">
            ${Object.entries(LANGUAGES).map(([code, lang]) => `
                <button class="lang-option ${code === currentLang ? 'active' : ''}" data-lang="${code}">
                    <span class="lang-flag">${lang.flag}</span>
                    <span class="lang-name">${lang.name}</span>
                </button>
            `).join('')}
        </div>
    `;

    container.appendChild(selector);

    const btn = selector.querySelector('#currentLangBtn');
    const dropdown = selector.querySelector('#langDropdown');

    btn.addEventListener('click', (event) => {
        event.stopPropagation();
        dropdown.classList.toggle('visible');
    });

    selector.querySelectorAll('.lang-option').forEach((option) => {
        option.addEventListener('click', async () => {
            const lang = option.getAttribute('data-lang');
            await changeLanguage(lang);
            selector.querySelectorAll('.lang-option').forEach((item) => item.classList.remove('active'));
            option.classList.add('active');
            dropdown.classList.remove('visible');
        });
    });

    document.addEventListener('click', () => {
        dropdown.classList.remove('visible');
    });
}
