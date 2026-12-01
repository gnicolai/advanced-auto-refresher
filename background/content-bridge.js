/**
 * Messages from the service worker to the content script of a tab.
 */
import '../shared/modes.js';
import { getRuntimeI18nContext } from './i18n.js';

const { normalizeNoiseFilter, normalizeStopShortcutCombo, DEFAULT_STOP_SHORTCUT_COMBO } = globalThis.AARModes;

/** Subset of the tab state the content script needs (stop controls, noise filter). */
export function buildContentScriptState(state) {
    return {
        isActive: Boolean(state?.isActive),
        stopOnClickEnabled: Boolean(state?.isActive && state?.stopOnClick),
        stopOnShortcutEnabled: Boolean(state?.stopOnShortcut),
        stopShortcutCombo: normalizeStopShortcutCombo(state?.stopShortcutCombo),
        noiseFilter: normalizeNoiseFilter(state?.noiseFilter)
    };
}

export const INACTIVE_CONTENT_SCRIPT_STATE = Object.freeze({
    success: false,
    isActive: false,
    stopOnClickEnabled: false,
    stopOnShortcutEnabled: false,
    stopShortcutCombo: DEFAULT_STOP_SHORTCUT_COMBO,
    noiseFilter: Object.freeze(normalizeNoiseFilter({})),
    pendingRefresh: false
});

export async function syncContentScriptState(tabId, state) {
    try {
        await chrome.tabs.sendMessage(tabId, {
            type: 'SYNC_MONITOR_STATE',
            ...buildContentScriptState(state)
        });
    } catch {
        // Content script may not be ready yet.
    }
}

export async function showPageSummary(tabId, message) {
    try {
        await chrome.tabs.sendMessage(tabId, {
            type: 'SHOW_MONITOR_TOAST',
            message
        });
    } catch {
        // Ignore pages where the content script is not available.
    }
}

/** Shows a localized toast in the page. */
export async function showLocalizedPageSummary(tabId, key, fallback) {
    const i18n = await getRuntimeI18nContext();
    await showPageSummary(tabId, i18n.t(key, fallback));
}
