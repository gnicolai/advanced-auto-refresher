/**
 * In-memory registry of per-tab monitoring state, persisted to
 * chrome.storage.local so it survives service worker suspension.
 */
import { getDefaultTabSettings, normalizeSettings } from '../shared/settings.js';
import { startBadgeCountdown } from './badge.js';

const STORAGE_KEYS = {
    tabStatesByTabId: 'tabStatesByTabId',
    // Active timers keyed by URL: tab ids change after a browser restart.
    restorableActiveTimers: 'restorableActiveTimers'
};

/** @type {Map<number, object>} */
export const tabStates = new Map();

export async function getTabSettings(tabId) {
    if (tabStates.has(tabId)) {
        return tabStates.get(tabId);
    }

    try {
        const result = await chrome.storage.local.get([STORAGE_KEYS.tabStatesByTabId]);
        const savedStates = result[STORAGE_KEYS.tabStatesByTabId] || {};
        if (savedStates[tabId]) {
            const tab = await chrome.tabs.get(tabId).catch(() => null);
            const normalized = normalizeSettings(savedStates[tabId], tab?.url || savedStates[tabId].tabUrl || '');
            tabStates.set(tabId, normalized);
            if (normalized.isActive) {
                startBadgeCountdown(tabId, normalized);
            }
            return normalized;
        }
    } catch (error) {
        console.log('Could not load tab settings from storage:', error);
    }

    const tab = await chrome.tabs.get(tabId).catch(() => null);
    const defaults = getDefaultTabSettings(tab?.url || '');
    tabStates.set(tabId, defaults);
    return defaults;
}

export async function saveTabStates() {
    const tabStatesByTabId = {};
    const restorableActiveTimers = [];

    for (const [tabId, state] of tabStates.entries()) {
        tabStatesByTabId[tabId] = state;
        if (state.isActive) {
            restorableActiveTimers.push({
                ...state,
                pendingRefresh: null
            });
        }
    }

    await chrome.storage.local.set({
        [STORAGE_KEYS.tabStatesByTabId]: tabStatesByTabId,
        [STORAGE_KEYS.restorableActiveTimers]: restorableActiveTimers
    });
}

/**
 * Loads into memory the saved states of tabs not seen yet by this service
 * worker instance (the dashboard lists every known tab).
 */
export async function hydrateTabStatesFromStorage() {
    const result = await chrome.storage.local.get([STORAGE_KEYS.tabStatesByTabId]);
    const savedStates = result[STORAGE_KEYS.tabStatesByTabId] || {};

    for (const [rawTabId, rawState] of Object.entries(savedStates)) {
        const tabId = Number(rawTabId);
        if (!Number.isFinite(tabId) || tabStates.has(tabId)) {
            continue;
        }
        tabStates.set(tabId, normalizeSettings(rawState, rawState?.tabUrl || ''));
    }
}

export async function loadPersistedStates() {
    const result = await chrome.storage.local.get([
        STORAGE_KEYS.tabStatesByTabId,
        STORAGE_KEYS.restorableActiveTimers
    ]);

    return {
        savedByTabId: result[STORAGE_KEYS.tabStatesByTabId] || {},
        restorableActiveTimers: Array.isArray(result[STORAGE_KEYS.restorableActiveTimers])
            ? result[STORAGE_KEYS.restorableActiveTimers]
            : []
    };
}
