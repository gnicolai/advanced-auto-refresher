/**
 * Auto Refresh & Page Monitor with Telegram Alerts - Background Service Worker
 *
 * Entry point: wires Chrome events to the feature modules. All listeners are
 * registered synchronously at the top level, as required for MV3 service
 * workers to be woken up by events.
 *
 *   state.js          per-tab state registry + persistence
 *   scheduler.js      refresh intervals and alarms
 *   timers.js         start / pause / resume / restore of tab timers
 *   refresh-cycle.js  alarm -> reload -> evaluate -> alert loop, URL lock
 *   actions.js        popup and content-script requests
 *   dashboard.js      dashboard page requests
 *   event-log.js      local event log shown in the dashboard
 *   monitoring.js     snapshots and change evaluation
 *   notifications.js  sounds, desktop notifications, Telegram
 *   url-rules.js      blacklist/whitelist and URL lock matching
 *   badge.js          toolbar countdown badge
 *   i18n.js           runtime translations
 */
import {
    getContentScriptState,
    handleSelectorPicked,
    handleUserPageClick,
    handleUserPageShortcut,
    toggleRefresh,
    toggleRefreshFromCommand,
    updateSettings
} from './actions.js';
import {
    clearDashboardEventLog,
    getDashboardState,
    openDashboardTab,
    removeDashboardTabState,
    stopDashboardTab,
    toggleDashboardTab
} from './dashboard.js';
import {
    handleNotificationClicked,
    handleNotificationClosed,
    playAlertSound,
    stopAlertSound
} from './notifications.js';
import { handleAlarm, handleTabRemoved, handleTabUpdated } from './refresh-cycle.js';
import { getRuntimeMessages } from './i18n.js';
import { getTabSettings } from './state.js';
import { restoreTimers } from './timers.js';

const DEFAULT_GLOBAL_SETTINGS = {
    globalSettings: {
        defaultMinLimit: 5,
        defaultDistribution: 'uniform'
    },
    urlBlacklist: [],
    urlWhitelist: []
};

chrome.runtime.onInstalled.addListener(async () => {
    console.log('Auto Refresh & Page Monitor installed');

    const result = await chrome.storage.sync.get(['globalSettings']);
    if (!result.globalSettings) {
        await chrome.storage.sync.set(structuredClone(DEFAULT_GLOBAL_SETTINGS));
    }

    await restoreTimers();
});

chrome.runtime.onStartup.addListener(async () => {
    await restoreTimers();
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    handleMessage(message, sender)
        .then(sendResponse)
        .catch((error) => {
            console.error('Message handling failed:', error);
            sendResponse({ success: false, error: error.message || 'Unknown error' });
        });
    return true;
});

chrome.alarms.onAlarm.addListener(handleAlarm);
chrome.tabs.onUpdated.addListener(handleTabUpdated);
chrome.tabs.onRemoved.addListener(handleTabRemoved);
chrome.notifications.onClicked.addListener(handleNotificationClicked);
chrome.notifications.onClosed.addListener(handleNotificationClosed);
chrome.commands.onCommand.addListener(async (command, tab) => {
    if (command !== 'toggle-refresh') {
        return;
    }
    const target = tab?.id ? tab : (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
    await toggleRefreshFromCommand(target);
});

const messageHandlers = {
    // From the popup.
    GET_TAB_SETTINGS: (message) => getTabSettings(message.tabId),
    TOGGLE_REFRESH: (message) => toggleRefresh(message.tabId, message.tabUrl, message.settings),
    UPDATE_SETTINGS: (message) => updateSettings(message.tabId, message.tabUrl, message.settings),
    STOP_ALERT: () => {
        stopAlertSound();
        return { success: true };
    },
    PREVIEW_SOUND: async (message) => {
        await playAlertSound(message.soundType || 'siren', message.volume ?? 0.8, { interrupt: true });
        return { success: true };
    },

    // From the dashboard page.
    GET_DASHBOARD_STATE: () => getDashboardState(),
    DASHBOARD_OPEN_TAB: (message) => openDashboardTab(message.tabId),
    DASHBOARD_TOGGLE_TAB: (message) => toggleDashboardTab(message.tabId),
    DASHBOARD_STOP_TAB: (message) => stopDashboardTab(message.tabId),
    DASHBOARD_REMOVE_TAB_STATE: (message) => removeDashboardTabState(message.tabId),
    DASHBOARD_CLEAR_EVENT_LOG: () => clearDashboardEventLog(),

    // From the offscreen document.
    AUDIO_ENDED: () => ({ success: true }),

    // From content scripts.
    SELECTOR_PICKED: (message, sender) => handleSelectorPicked(sender.tab?.id, sender.tab?.url, {
        watchType: message.watchType || 'numeric',
        selector: message.selector,
        value: message.value,
        previewText: message.previewText,
        candidateIndex: message.candidateIndex,
        candidates: message.candidates
    }),
    USER_PAGE_CLICK: (message, sender) => handleUserPageClick(sender.tab?.id),
    USER_PAGE_SHORTCUT: (message, sender) => handleUserPageShortcut(sender.tab?.id, sender.tab?.url),
    GET_CONTENT_SCRIPT_STATE: (message, sender) => getContentScriptState(sender.tab?.id),
    GET_UI_MESSAGES: async () => ({ success: true, messages: await getRuntimeMessages() })
};

async function handleMessage(message, sender) {
    const handler = Object.hasOwn(messageHandlers, message.type) ? messageHandlers[message.type] : null;
    return handler ? handler(message, sender) : null;
}

console.log('Auto Refresh & Page Monitor service worker started');
