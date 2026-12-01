/**
 * Auto Refresh & Page Monitor - Content script: shared helpers.
 *
 * The content script is split into plain scripts that share one isolated
 * world (see the order in manifest.json): top-level declarations of a file
 * are visible to the files loaded after it.
 */

const {
    getTextSourceLabel: getSharedTextSourceLabel,
    isMediaSourceMode,
    isSelectorBasedTextSourceMode,
    normalizeStopShortcutCombo,
    normalizeTextSourceMode
} = globalThis.AARModes;

// Catalog of the language selected in the popup, when it differs from the
// browser UI language (null otherwise: chrome.i18n already has the right one).
let selectedLanguageMessages = null;

/** Translation in the popup language, then the browser UI language, then English. */
function getMessage(key, fallback) {
    return selectedLanguageMessages?.[key] || chrome.i18n.getMessage(key) || fallback;
}

function getLanguageBase(lang) {
    return String(lang || '').toLowerCase().split(/[-_]/)[0];
}

/** Loads the popup language catalog from the service worker only when needed. */
async function loadSelectedLanguageMessages() {
    try {
        const { selectedLanguage } = await chrome.storage.sync.get(['selectedLanguage']);
        if (!selectedLanguage || getLanguageBase(selectedLanguage) === getLanguageBase(chrome.i18n.getUILanguage())) {
            selectedLanguageMessages = null;
            return;
        }

        const response = await chrome.runtime.sendMessage({ type: 'GET_UI_MESSAGES' });
        selectedLanguageMessages = response?.messages || null;
    } catch {
        selectedLanguageMessages = null;
    }
}

loadSelectedLanguageMessages();
chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'sync' && changes.selectedLanguage) {
        loadSelectedLanguageMessages();
    }
});

function getTextSourceLabel(sourceMode) {
    return getSharedTextSourceLabel(sourceMode, getMessage);
}

function normalizeText(text) {
    return String(text || '').replace(/\s+/g, ' ').trim();
}

function truncatePreview(text, size) {
    const normalized = normalizeText(text);
    if (normalized.length <= size) {
        return normalized;
    }
    return `${normalized.slice(0, size - 1)}...`;
}

function truncateRaw(text, size) {
    const value = String(text || '').trim();
    if (value.length <= size) {
        return value;
    }
    return `${value.slice(0, size - 1)}...`;
}

function escapeHtml(value) {
    return String(value || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

function getElementText(element) {
    return normalizeText(element.innerText || element.textContent);
}

/** True for nodes that belong to the extension's own in-page UI. */
function isExtensionUiElement(target) {
    if (!(target instanceof Element)) {
        return false;
    }

    return Boolean(
        target.closest('#aar-picker-overlay') ||
        target.closest('.aar-highlight') ||
        target.closest('#aar-monitor-toast')
    );
}

function isEditableTarget(target) {
    if (!(target instanceof Element)) {
        return false;
    }

    if (target instanceof HTMLElement && target.isContentEditable) {
        return true;
    }

    return Boolean(target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])'));
}
