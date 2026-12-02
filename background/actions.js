/**
 * Handlers for requests coming from the popup and from content scripts.
 */
import '../shared/modes.js';
import { normalizeNumericCandidates, normalizeSettings } from '../shared/settings.js';
import { clearBadgeCountdown } from './badge.js';
import { buildContentScriptState, INACTIVE_CONTENT_SCRIPT_STATE, showLocalizedPageSummary, syncContentScriptState } from './content-bridge.js';
import { recordEvent } from './event-log.js';
import { clearRefreshAlarm, scheduleNextRefresh } from './scheduler.js';
import { getTabSettings, saveTabStates, tabStates } from './state.js';
import { buildActivatedState, pauseTimer, primeMonitoringState, startTimer } from './timers.js';

const { isSelectorBasedTextSourceMode, normalizeTextSourceMode } = globalThis.AARModes;

/** Popup start/stop button. */
export async function toggleRefresh(tabId, tabUrl, settings) {
    const existing = await getTabSettings(tabId);
    const nextState = normalizeSettings({ ...existing, ...settings, isActive: Boolean(settings.isActive) }, tabUrl);

    if (nextState.isActive) {
        const activatedState = buildActivatedState(nextState, tabUrl, nextState.tabUrl, existing.urlLock?.lockedUrl);
        await primeMonitoringState(tabId, activatedState);
        await startTimer(tabId, activatedState);
        await recordEvent('refresh', 'monitor_started', tabId, activatedState, {
            interval: activatedState.interval,
            stochastic: activatedState.stochastic
        });
    } else {
        const pausedState = await pauseTimer(tabId, { keepState: true });
        const mergedState = normalizeSettings({
            ...pausedState,
            ...nextState,
            isActive: false,
            pendingRefresh: null,
            schedule: {
                ...pausedState.schedule,
                nextRefreshAt: null
            }
        }, tabUrl);
        tabStates.set(tabId, mergedState);
        await saveTabStates();
        await syncContentScriptState(tabId, mergedState);
        await recordEvent('pause', 'monitor_stopped', tabId, mergedState, { reason: 'popup-toggle' });
    }

    return { success: true };
}

/** Global keyboard command (chrome.commands): start or stop the active tab. */
export async function toggleRefreshFromCommand(tab) {
    if (!tab?.id || !/^(https?|file):/.test(tab.url || '')) {
        return { success: false };
    }

    const existing = await getTabSettings(tab.id);
    const isActive = !existing.isActive;
    await toggleRefresh(tab.id, tab.url, { ...existing, isActive });
    await showLocalizedPageSummary(
        tab.id,
        isActive ? 'command_startedToast' : 'command_stoppedToast',
        isActive ? 'Auto-refresh started.' : 'Auto-refresh stopped.'
    );
    return { success: true, isActive };
}

/** Any settings change made in the popup. */
export async function updateSettings(tabId, tabUrl, settings) {
    const existing = await getTabSettings(tabId);
    const nextState = normalizeSettings({ ...existing, ...settings }, tabUrl);

    if (tabUrl && !nextState.urlLock?.pausedByMismatch) {
        nextState.urlLock = {
            ...nextState.urlLock,
            lockedUrl: tabUrl
        };
    }

    tabStates.set(tabId, nextState);

    if (nextState.isActive) {
        await primeMonitoringState(tabId, nextState);
        await scheduleNextRefresh(tabId, nextState, { resetAlarm: true });
    } else {
        await clearRefreshAlarm(tabId);
        clearBadgeCountdown(tabId);
        nextState.pendingRefresh = null;
        nextState.schedule.nextRefreshAt = null;
        tabStates.set(tabId, nextState);
    }

    await saveTabStates();
    await syncContentScriptState(tabId, nextState);
    return { success: true };
}

/** A trusted click in a page with "stop on click" enabled. */
export async function handleUserPageClick(tabId) {
    if (!tabId) {
        return { success: false };
    }

    const state = await getTabSettings(tabId);
    if (!state.isActive || !state.stopOnClick) {
        return { success: false };
    }

    const pausedState = await pauseTimer(tabId, { keepState: true, reason: 'user-click' });
    await recordEvent('pause', 'monitor_paused', tabId, pausedState, { reason: 'user-click' });
    await showLocalizedPageSummary(tabId, 'clickStop_pausedToast', 'Auto-refresh paused after click.');
    return { success: true, settings: pausedState };
}

/** The keyboard shortcut toggles monitoring (pause when active, resume otherwise). */
export async function handleUserPageShortcut(tabId, tabUrl) {
    if (!tabId) {
        return { success: false };
    }

    const state = await getTabSettings(tabId);
    if (!state.stopOnShortcut) {
        return { success: false };
    }

    if (state.isActive) {
        const pausedState = await pauseTimer(tabId, { keepState: true, reason: 'user-shortcut' });
        await recordEvent('pause', 'monitor_paused', tabId, pausedState, { reason: 'user-shortcut' });
        await showLocalizedPageSummary(tabId, 'clickStop_shortcutPausedToast', 'Auto-refresh paused after keyboard shortcut.');
        return { success: true, settings: pausedState };
    }

    const resumedState = normalizeSettings(
        buildActivatedState({ ...state, isActive: true, tabUrl: tabUrl || state.tabUrl }, tabUrl, state.tabUrl, state.urlLock?.lockedUrl),
        tabUrl || state.tabUrl
    );

    await primeMonitoringState(tabId, resumedState);
    await startTimer(tabId, resumedState);
    await recordEvent('refresh', 'monitor_resumed', tabId, resumedState, { reason: 'user-shortcut' });
    await showLocalizedPageSummary(tabId, 'clickStop_shortcutResumedToast', 'Auto-refresh resumed after keyboard shortcut.');
    return { success: true, settings: resumedState };
}

export async function getContentScriptState(tabId) {
    if (!tabId) {
        return { ...INACTIVE_CONTENT_SCRIPT_STATE };
    }

    const state = await getTabSettings(tabId);
    return {
        success: true,
        ...buildContentScriptState(state),
        pendingRefresh: Boolean(state?.pendingRefresh)
    };
}

/** The in-page picker selected an element for the numeric or text watcher. */
export async function handleSelectorPicked(tabId, tabUrl, { watchType, selector, value, previewText, candidateIndex = 0, candidates = [] }) {
    if (!tabId || !tabUrl) {
        console.error('handleSelectorPicked: missing tabId or tabUrl');
        return { success: false, error: 'Missing tab info' };
    }

    const existing = await getTabSettings(tabId);
    const safeCandidateIndex = Number.isFinite(Number(candidateIndex)) ? Number(candidateIndex) : 0;
    const nextState = watchType === 'text'
        ? normalizeSettings({
            ...existing,
            tabUrl,
            textWatch: {
                ...existing.textWatch,
                enabled: true,
                selector,
                sourceMode: isSelectorBasedTextSourceMode(existing.textWatch?.sourceMode)
                    ? normalizeTextSourceMode(existing.textWatch.sourceMode)
                    : 'elementText',
                previewText: previewText || existing.textWatch?.previewText || ''
            }
        }, tabUrl)
        : normalizeSettings({
            ...existing,
            tabUrl,
            contentWatch: {
                ...existing.contentWatch,
                enabled: true,
                selector,
                lastValue: value,
                candidateIndex: safeCandidateIndex,
                lastCandidates: normalizeNumericCandidates(candidates)
            }
        }, tabUrl);

    tabStates.set(tabId, nextState);
    await saveTabStates();

    chrome.runtime.sendMessage({
        type: 'SELECTOR_UPDATED',
        tabId,
        watchType,
        selector,
        value,
        candidateIndex: safeCandidateIndex,
        candidates: normalizeNumericCandidates(candidates),
        previewText
    }).catch(() => { });

    return { success: true };
}
