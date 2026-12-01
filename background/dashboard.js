/**
 * Dashboard page API: list of monitored tabs, event log and tab actions.
 */
import '../shared/modes.js';
import { normalizeSettings } from '../shared/settings.js';
import { clearBadgeCountdown, clearBadgeText } from './badge.js';
import { clearEvents, getEvents, getUrlDisplayName, recordEvent } from './event-log.js';
import { clearRecoveryAlarm, clearRefreshAlarm } from './scheduler.js';
import { getTabSettings, hydrateTabStatesFromStorage, saveTabStates, tabStates } from './state.js';
import { buildActivatedState, pauseTimer, primeMonitoringState, startTimer } from './timers.js';

const { isMediaSourceMode } = globalThis.AARModes;

export function describeMonitoringState(state) {
    const labels = [];
    if (state.contentWatch?.enabled) {
        labels.push('number');
    }
    if (state.textWatch?.enabled) {
        labels.push(isMediaSourceMode(state.textWatch.sourceMode) ? 'media' : 'text');
    }
    if (state.noiseFilter?.enabled) {
        labels.push('noise');
    }
    return labels;
}

/** Only tabs that were monitored at some point appear in the dashboard. */
export function hasDashboardState(state = {}) {
    return Boolean(
        state.isActive
        || state.pendingRefresh
        || state.schedule?.lastRefreshAt
        || state.schedule?.lastScheduledIntervalMs
        || state.contentWatch?.enabled
        || state.textWatch?.enabled
        || state.noiseFilter?.enabled
        || state.urlLock?.pausedByMismatch
    );
}

export function buildDashboardTabState(tabId, state, tab = null, now = Date.now()) {
    const url = tab?.url || state.tabUrl || '';
    const nextRefreshAt = Number(state.schedule?.nextRefreshAt) || null;

    return {
        tabId: Number(tabId),
        exists: Boolean(tab),
        title: tab?.title || getUrlDisplayName(url),
        url,
        favIconUrl: tab?.favIconUrl || '',
        isActive: Boolean(state.isActive),
        pausedByUrlLock: Boolean(state.urlLock?.pausedByMismatch),
        pendingRefresh: Boolean(state.pendingRefresh),
        interval: state.interval,
        stochastic: Boolean(state.stochastic),
        nextRefreshAt,
        remainingMs: nextRefreshAt ? Math.max(0, nextRefreshAt - now) : null,
        lastRefreshAt: Number(state.schedule?.lastRefreshAt) || null,
        monitoring: describeMonitoringState(state),
        numericValue: state.contentWatch?.lastValue ?? null,
        textPreview: state.textWatch?.previewText || '',
        matchedKeywords: Array.isArray(state.textWatch?.lastMatchedKeywords) ? state.textWatch.lastMatchedKeywords : [],
        noiseFilterEnabled: Boolean(state.noiseFilter?.enabled),
        noiseFilterKeywordCount: Array.isArray(state.noiseFilter?.keywords) ? state.noiseFilter.keywords.length : 0
    };
}

export async function getDashboardState() {
    await hydrateTabStatesFromStorage();

    const [tabs, events] = await Promise.all([chrome.tabs.query({}), getEvents()]);
    const tabsById = new Map(tabs.filter((tab) => tab.id).map((tab) => [tab.id, tab]));

    const monitoredTabs = Array.from(tabStates.entries())
        .filter(([, state]) => hasDashboardState(state))
        .map(([tabId, state]) => buildDashboardTabState(tabId, state, tabsById.get(Number(tabId))))
        .sort((a, b) => Number(b.isActive) - Number(a.isActive) || String(a.title).localeCompare(String(b.title)));

    return {
        success: true,
        now: Date.now(),
        tabs: monitoredTabs,
        events
    };
}

export async function openDashboardTab(tabId) {
    const tab = await chrome.tabs.get(Number(tabId)).catch(() => null);
    if (!tab) {
        return { success: false, error: 'Tab not found' };
    }

    await chrome.tabs.update(tab.id, { active: true });
    if (tab.windowId) {
        await chrome.windows.update(tab.windowId, { focused: true }).catch(() => { });
    }
    return { success: true };
}

/** Pause an active tab, or resume a paused one. */
export async function toggleDashboardTab(tabId) {
    const numericTabId = Number(tabId);
    const state = await getTabSettings(numericTabId);

    if (state.isActive) {
        const pausedState = await pauseTimer(numericTabId, { keepState: true, reason: 'dashboard-toggle' });
        await recordEvent('pause', 'monitor_paused', numericTabId, pausedState, { reason: 'dashboard-toggle' });
        return { success: true, settings: pausedState };
    }

    const tab = await chrome.tabs.get(numericTabId).catch(() => null);
    if (!tab) {
        return { success: false, error: 'Tab not found' };
    }

    const tabUrl = tab.url || state.tabUrl;
    const resumedState = normalizeSettings(
        buildActivatedState({ ...state, isActive: true, tabUrl }, tabUrl, state.tabUrl, state.urlLock?.lockedUrl),
        tabUrl
    );

    await primeMonitoringState(numericTabId, resumedState);
    await startTimer(numericTabId, resumedState);
    await recordEvent('refresh', 'monitor_resumed', numericTabId, resumedState);
    return { success: true, settings: resumedState };
}

export async function stopDashboardTab(tabId) {
    const numericTabId = Number(tabId);
    const state = await getTabSettings(numericTabId);
    if (!state.isActive) {
        return { success: true, settings: state };
    }

    const pausedState = await pauseTimer(numericTabId, { keepState: true, reason: 'dashboard-stop' });
    await recordEvent('pause', 'monitor_stopped', numericTabId, pausedState, { reason: 'dashboard-stop' });
    return { success: true, settings: pausedState };
}

/** Forgets the saved state of a tab (it leaves the dashboard). */
export async function removeDashboardTabState(tabId) {
    const numericTabId = Number(tabId);
    const state = tabStates.get(numericTabId) || null;

    await clearRefreshAlarm(numericTabId);
    await clearRecoveryAlarm(numericTabId);
    clearBadgeCountdown(numericTabId);
    await clearBadgeText(numericTabId);
    tabStates.delete(numericTabId);
    await saveTabStates();

    await recordEvent('pause', 'tab_state_removed', numericTabId, state, { reason: 'dashboard-remove' });
    return { success: true };
}

export async function clearDashboardEventLog() {
    await clearEvents();
    return { success: true };
}
