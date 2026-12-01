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

/** chrome.i18n lookup with an English fallback (browser UI language). */
function getMessage(key, fallback) {
    return chrome.i18n.getMessage(key) || fallback;
}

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
