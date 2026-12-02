/**
 * Per-tab timer lifecycle: start, resume, pause and restore after a
 * browser/extension restart.
 */
import { buildActiveUrlLock, getDefaultTabSettings, normalizeNumericCandidates, normalizeSettings } from '../shared/settings.js';
import { clearBadgeCountdown, clearBadgeText, startBadgeCountdown } from './badge.js';
import { syncContentScriptState } from './content-bridge.js';
import { captureMonitoringSnapshot } from './monitoring.js';
import { clearRefreshAlarm, createRefreshAlarm, scheduleNextRefresh } from './scheduler.js';
import { loadPersistedStates, saveTabStates, tabStates } from './state.js';
import { isBackInsideUrlLock, shouldPauseForUrlChange } from './url-rules.js';

/** Settings for a tab that is being (re)activated on `tabUrl`. */
export function buildActivatedState(state, tabUrl, ...fallbackLockedUrls) {
    return {
        ...state,
        urlLock: buildActiveUrlLock(state.urlLock, tabUrl, ...fallbackLockedUrls)
    };
}

/**
 * Captures the initial numeric value so the first refresh can already be
 * compared against a baseline.
 */
export async function primeMonitoringState(tabId, state) {
    const needsNumericBaseline = state.contentWatch.enabled && state.contentWatch.selector && state.contentWatch.lastValue === null;
    if (!needsNumericBaseline) {
        return;
    }

    const snapshot = await captureMonitoringSnapshot(tabId, state);
    if (!snapshot.success || !snapshot.numeric?.success) {
        return;
    }

    state.contentWatch.lastValue = snapshot.numeric.numericValue;
    state.contentWatch.candidateIndex = snapshot.numeric.selectedCandidateIndex ?? state.contentWatch.candidateIndex ?? 0;
    state.contentWatch.lastCandidates = normalizeNumericCandidates(snapshot.numeric.numericCandidates);

    tabStates.set(tabId, state);
    await saveTabStates();
}

export async function startTimer(tabId, state) {
    const nextState = normalizeSettings({ ...state, isActive: true, pendingRefresh: null }, state.tabUrl);
    tabStates.set(tabId, nextState);
    await scheduleNextRefresh(tabId, nextState, { resetAlarm: true });
    await syncContentScriptState(tabId, nextState);
}

/** Restarts monitoring, keeping the pending deadline when still in the future. */
export async function resumeTimer(tabId, state) {
    const nextState = normalizeSettings(state, state.tabUrl);
    tabStates.set(tabId, nextState);

    const nextRefreshAt = Number(nextState.schedule?.nextRefreshAt) || 0;
    if (nextRefreshAt > Date.now()) {
        await createRefreshAlarm(tabId, nextRefreshAt - Date.now());
        startBadgeCountdown(tabId, nextState);
    } else {
        await scheduleNextRefresh(tabId, nextState, { resetAlarm: true });
    }

    await syncContentScriptState(tabId, nextState);
}

/**
 * Stops the timer of a tab. With `keepState` the (inactive) settings are
 * kept, otherwise the tab is forgotten. `reason` is forwarded to the popup;
 * 'url-changed' marks the pause as caused by the URL lock.
 */
export async function pauseTimer(tabId, { keepState = false, reason = 'manual' } = {}) {
    const existing = tabStates.get(tabId) || getDefaultTabSettings();
    const nextState = normalizeSettings({
        ...existing,
        isActive: false,
        urlLock: {
            ...existing.urlLock,
            pausedByMismatch: reason === 'url-changed'
        },
        pendingRefresh: null,
        schedule: {
            ...existing.schedule,
            nextRefreshAt: null
        }
    }, existing.tabUrl);

    await clearRefreshAlarm(tabId);
    clearBadgeCountdown(tabId);
    await clearBadgeText(tabId);

    if (keepState) {
        tabStates.set(tabId, nextState);
        await saveTabStates();
        await syncContentScriptState(tabId, nextState);
    } else {
        tabStates.delete(tabId);
        await saveTabStates();
    }

    chrome.runtime.sendMessage({
        type: 'TIMER_PAUSED',
        tabId,
        reason
    }).catch(() => { });

    return nextState;
}

/** The inactive state of a tab paused because it left its locked URL. */
export function buildUrlLockPausedState(state, tabUrl) {
    return normalizeSettings({
        ...state,
        isActive: false,
        urlLock: {
            ...state.urlLock,
            pausedByMismatch: true
        },
        pendingRefresh: null,
        schedule: {
            ...state.schedule,
            nextRefreshAt: null
        }
    }, tabUrl);
}

/** Clears the URL lock mismatch flag (the tab is back on its locked URL). */
export function buildUrlLockResumedState(state, tabUrl) {
    return normalizeSettings({
        ...state,
        urlLock: {
            ...state.urlLock,
            pausedByMismatch: false
        }
    }, tabUrl);
}

/**
 * Rebuilds timers after a browser start or extension update. Tabs are
 * matched by id first, then active timers are matched by URL because tab
 * ids are not stable across browser restarts.
 */
export async function restoreTimers() {
    const { savedByTabId, restorableActiveTimers } = await loadPersistedStates();
    const tabs = await chrome.tabs.query({});
    const usedRestorableIndexes = new Set();

    for (const tab of tabs) {
        if (!tab.id) {
            continue;
        }

        let restored = null;

        if (savedByTabId[tab.id]) {
            restored = normalizeSettings(savedByTabId[tab.id], tab.url || savedByTabId[tab.id].tabUrl || '');
        } else if (tab.url) {
            const index = restorableActiveTimers.findIndex((candidate, candidateIndex) => {
                if (usedRestorableIndexes.has(candidateIndex)) {
                    return false;
                }

                return candidate?.isActive && candidate?.tabUrl === tab.url;
            });

            if (index >= 0) {
                usedRestorableIndexes.add(index);
                restored = normalizeSettings(restorableActiveTimers[index], tab.url);
            }
        }

        if (!restored) {
            continue;
        }

        const currentUrl = tab.url || restored.tabUrl;

        if (restored.isActive && shouldPauseForUrlChange(restored, currentUrl)) {
            restored = buildUrlLockPausedState(restored, currentUrl);
        }

        tabStates.set(tab.id, restored);

        if (restored.isActive) {
            await resumeTimer(tab.id, restored);
        } else if (isPausedByUrlLock(restored) && isBackInsideUrlLock(restored, currentUrl)) {
            await resumeTimer(tab.id, buildUrlLockResumedState(restored, currentUrl));
        }
    }

    await saveTabStates();
}

export function isPausedByUrlLock(state) {
    return Boolean(!state.isActive && state.urlLock?.enabled && state.urlLock?.pausedByMismatch);
}
