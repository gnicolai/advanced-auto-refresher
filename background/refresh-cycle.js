/**
 * The refresh cycle of a monitored tab:
 *   alarm -> snapshot "before" -> reload -> tab `complete` -> snapshot "after"
 *   -> evaluate -> alerts -> schedule the next refresh.
 * Also reacts to navigations (URL lock) and closed tabs.
 */
import '../shared/modes.js';
import { normalizeNumericCandidates, normalizeSettings } from '../shared/settings.js';
import { clearBadgeCountdown, startBadgeCountdown } from './badge.js';
import { showLocalizedPageSummary, syncContentScriptState } from './content-bridge.js';
import { recordEvent } from './event-log.js';
import { getRuntimeI18nContext } from './i18n.js';
import { buildAlertSequence, captureMonitoringSnapshot, evaluateMonitoring, getAlertDisplayOptions } from './monitoring.js';
import { createBrowserNotification, playAlertSequence, sendTelegramNotification } from './notifications.js';
import {
    clearRecoveryAlarm,
    clearRefreshAlarm,
    createRecoveryAlarm,
    parseAlarmTabId,
    RECOVERY_ALARM_PREFIX,
    REFRESH_ALARM_PREFIX,
    scheduleNextRefresh
} from './scheduler.js';
import { getTabSettings, saveTabStates, tabStates } from './state.js';
import { buildUrlLockResumedState, isPausedByUrlLock, pauseTimer, resumeTimer } from './timers.js';
import { checkBlacklist, isBackInsideUrlLock, shouldPauseForUrlChange } from './url-rules.js';

const { isSelectorBasedTextSourceMode } = globalThis.AARModes;

// How long to wait for a reload to complete before rescheduling anyway.
const RELOAD_RECOVERY_DELAY_MS = 45000;

export async function handleAlarm(alarm) {
    // Checked first: the recovery prefix also starts with the refresh prefix.
    if (alarm.name.startsWith(RECOVERY_ALARM_PREFIX)) {
        await handleRecoveryAlarm(parseAlarmTabId(alarm.name, RECOVERY_ALARM_PREFIX));
        return;
    }

    if (alarm.name.startsWith(REFRESH_ALARM_PREFIX)) {
        await handleRefreshAlarm(parseAlarmTabId(alarm.name, REFRESH_ALARM_PREFIX));
    }
}

/** The reload never completed: drop the pending cycle and schedule again. */
async function handleRecoveryAlarm(tabId) {
    const state = await getTabSettings(tabId);
    if (!state?.isActive || !state.pendingRefresh) {
        await clearRecoveryAlarm(tabId);
        return;
    }

    const recoveredState = normalizeSettings({
        ...state,
        pendingRefresh: null
    }, state.tabUrl);

    tabStates.set(tabId, recoveredState);
    await saveTabStates();
    await recordEvent('error', 'refresh_recovered', tabId, recoveredState, { reason: 'recovery-alarm' });
    await scheduleNextRefresh(tabId, recoveredState, { resetAlarm: true });
    await syncContentScriptState(tabId, recoveredState);
}

async function handleRefreshAlarm(tabId) {
    const state = await getTabSettings(tabId);

    if (!state?.isActive) {
        await clearRefreshAlarm(tabId);
        return;
    }

    const tab = await chrome.tabs.get(tabId).catch(() => null);
    if (!tab) {
        await recordEvent('pause', 'tab_closed', tabId, state);
        tabStates.delete(tabId);
        clearBadgeCountdown(tabId);
        await saveTabStates();
        return;
    }

    state.tabUrl = tab.url || state.tabUrl;
    tabStates.set(tabId, state);

    const isBlacklisted = await checkBlacklist(state.tabUrl);
    if (isBlacklisted) {
        console.log('Tab is blacklisted, skipping refresh:', state.tabUrl);
        await recordEvent('pause', 'refresh_skipped', tabId, state, { reason: 'blacklist' });
        await scheduleNextRefresh(tabId, state, { resetAlarm: true });
        return;
    }

    const preSnapshot = await captureMonitoringSnapshot(tabId, state);
    const nextState = normalizeSettings({
        ...state,
        pendingRefresh: {
            startedAt: Date.now(),
            tabUrl: state.tabUrl,
            preSnapshot
        }
    }, state.tabUrl);

    tabStates.set(tabId, nextState);
    startBadgeCountdown(tabId, nextState);
    await saveTabStates();
    await recordEvent('refresh', 'refresh_started', tabId, nextState);

    try {
        await clearRecoveryAlarm(tabId);
        await chrome.tabs.reload(tabId);
        await createRecoveryAlarm(tabId, RELOAD_RECOVERY_DELAY_MS);
    } catch (error) {
        console.error('Failed to refresh tab:', error);
        await recordEvent('error', 'refresh_failed', tabId, nextState, { error: error.message || 'Refresh failed' });
        const recoveredState = normalizeSettings({
            ...nextState,
            pendingRefresh: null
        }, nextState.tabUrl);
        tabStates.set(tabId, recoveredState);
        await scheduleNextRefresh(tabId, recoveredState, { resetAlarm: true });
    }
}

export async function handleTabUpdated(tabId, changeInfo, tab) {
    const state = tabStates.get(tabId);
    if (!state) {
        return;
    }

    const currentUrl = tab?.url || changeInfo.url || state.tabUrl;
    const urlLockPaused = isPausedByUrlLock(state);

    // Navigated away from the locked URL: pause until the tab comes back.
    if (state.isActive && currentUrl && shouldPauseForUrlChange(state, currentUrl)) {
        const pausedState = await pauseTimer(tabId, { keepState: true, reason: 'url-changed' });
        const nextState = normalizeSettings({
            ...pausedState,
            tabUrl: currentUrl
        }, currentUrl);
        tabStates.set(tabId, nextState);
        await saveTabStates();
        await syncContentScriptState(tabId, nextState);
        await recordEvent('pause', 'url_lock_paused', tabId, nextState, { reason: 'url-changed', url: currentUrl });
        await showLocalizedPageSummary(tabId, 'urlLock_pausedToast', 'Auto-refresh paused because the tab navigated to another page.');
        return;
    }

    if (currentUrl) {
        state.tabUrl = currentUrl;
        tabStates.set(tabId, state);
    }

    // Back on the locked URL: resume once the page finished loading.
    if (urlLockPaused && currentUrl && isBackInsideUrlLock(state, currentUrl)) {
        if (changeInfo.status !== 'complete') {
            return;
        }

        const resumedState = buildUrlLockResumedState(state, currentUrl);
        await resumeTimer(tabId, resumedState);
        await recordEvent('refresh', 'url_lock_resumed', tabId, resumedState, { reason: 'url-restored', url: currentUrl });
        await showLocalizedPageSummary(tabId, 'urlLock_resumedToast', 'Auto-refresh resumed after returning to the monitored page.');
        return;
    }

    if (changeInfo.status !== 'complete') {
        return;
    }

    if (state.pendingRefresh) {
        await clearRecoveryAlarm(tabId);
        await finalizeRefreshCycle(tabId, state);
        return;
    }

    await syncContentScriptState(tabId, state);
    if (state.isActive) {
        startBadgeCountdown(tabId, state);
    }
}

export async function handleTabRemoved(tabId) {
    await clearRefreshAlarm(tabId);
    await clearRecoveryAlarm(tabId);
    clearBadgeCountdown(tabId);

    if (tabStates.has(tabId)) {
        await recordEvent('pause', 'tab_closed', tabId, tabStates.get(tabId));
        tabStates.delete(tabId);
        await saveTabStates();
    }
}

/** State stored after a completed refresh (new baseline values). */
function buildPostRefreshState(state, postSnapshot, evaluation) {
    const numericSnapshot = postSnapshot.numeric?.success ? postSnapshot.numeric : null;

    return normalizeSettings({
        ...state,
        pendingRefresh: null,
        contentWatch: {
            ...state.contentWatch,
            lastValue: numericSnapshot && state.contentWatch.enabled && state.contentWatch.selector
                ? numericSnapshot.numericValue
                : state.contentWatch.lastValue,
            candidateIndex: numericSnapshot
                ? numericSnapshot.selectedCandidateIndex ?? state.contentWatch.candidateIndex ?? 0
                : state.contentWatch.candidateIndex ?? 0,
            lastCandidates: normalizeNumericCandidates(numericSnapshot
                ? numericSnapshot.numericCandidates
                : state.contentWatch.lastCandidates)
        },
        textWatch: {
            ...state.textWatch,
            previewText: postSnapshot.text?.previewText || state.textWatch.previewText || '',
            lastMatchedKeywords: evaluation.matchedKeywords || []
        },
        schedule: {
            ...state.schedule,
            lastRefreshAt: Date.now()
        }
    }, state.tabUrl);
}

async function finalizeRefreshCycle(tabId, state) {
    const postSnapshot = await captureMonitoringSnapshot(tabId, state);
    const i18n = await getRuntimeI18nContext();
    const evaluation = evaluateMonitoring(state, state.pendingRefresh?.preSnapshot, postSnapshot, i18n);
    const nextState = buildPostRefreshState(state, postSnapshot, evaluation);

    tabStates.set(tabId, nextState);
    await saveTabStates();
    await recordEvent('refresh', 'refresh_completed', tabId, nextState, {
        numericValue: nextState.contentWatch?.lastValue,
        textPreview: nextState.textWatch?.previewText || ''
    });

    try {
        if (evaluation.shouldNotify) {
            await recordEvent('alert', 'alert_triggered', tabId, nextState, {
                numericTriggered: evaluation.numericTriggered,
                textTriggered: evaluation.textTriggered,
                message: evaluation.notificationMessage,
                keywords: evaluation.matchedKeywords || []
            });
            await notifyAlert(tabId, nextState, evaluation, postSnapshot, i18n);
        }

        if (evaluation.shouldHighlight) {
            await chrome.tabs.sendMessage(tabId, {
                type: 'APPLY_CHANGE_HIGHLIGHT',
                selector: evaluation.highlightSelector,
                mode: evaluation.highlightSelector ? 'element' : 'summary',
                message: evaluation.highlightMessage,
                jumpToSelector: Boolean(evaluation.highlightSelector),
                toastActions: evaluation.toastActions || [],
                options: getAlertDisplayOptions(nextState)
            }).catch(() => { });
        }

        if (nextState.textWatch?.enabled && nextState.textWatch?.debugEnabled && postSnapshot.text?.success) {
            await chrome.tabs.sendMessage(tabId, {
                type: 'SHOW_TEXT_DEBUG',
                sourceMode: nextState.textWatch.sourceMode,
                selector: isSelectorBasedTextSourceMode(nextState.textWatch.sourceMode) ? nextState.textWatch.selector : '',
                previewText: postSnapshot.text.previewText || '',
                debugText: postSnapshot.text.debugText || postSnapshot.text.previewText || '',
                matchedKeywords: evaluation.matchedKeywords || []
            }).catch(() => { });
        }
    } catch (error) {
        console.error('Refresh-cycle post-processing failed:', error);
        await recordEvent('error', 'post_processing_failed', tabId, nextState, { error: error.message || 'Post-processing failed' });
    } finally {
        if (evaluation.shouldNotify && nextState.stopOnAlert) {
            // "Stop after an alert": keep the page as it is so the change stays visible.
            const pausedState = await pauseTimer(tabId, { keepState: true, reason: 'alert' });
            await recordEvent('pause', 'monitor_paused', tabId, pausedState, { reason: 'stop-on-alert' });
        } else {
            await scheduleNextRefresh(tabId, nextState, { resetAlarm: true });
            await syncContentScriptState(tabId, nextState);
        }
    }
}

/** Sound, desktop notification, Telegram message and popup overlay. */
async function notifyAlert(tabId, state, evaluation, postSnapshot, i18n) {
    await playAlertSequence(buildAlertSequence(state, evaluation));
    await createBrowserNotification(evaluation.notificationTitle, evaluation.notificationMessage, {
        tabId,
        selector: evaluation.highlightSelector,
        keywords: evaluation.notificationJumpKeywords || []
    }).catch(() => { });

    if (evaluation.numericTriggered || evaluation.textTriggered) {
        await sendTelegramNotification(state.tabUrl, evaluation, state, postSnapshot, i18n, tabId);
    }

    chrome.runtime.sendMessage({
        type: 'ALERT_TRIGGERED',
        tabId,
        message: evaluation.notificationMessage
    }).catch(() => { });
}
