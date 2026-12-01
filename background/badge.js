/**
 * Toolbar badge countdown ("12s", "3m", "..." while a refresh is pending).
 */
import { tabStates } from './state.js';

const BADGE_COLOR_SCHEDULED = '#6366f1';
const BADGE_COLOR_PENDING = '#f59e0b';

const badgeIntervals = new Map();

function hasCountdown(state) {
    return Boolean(state?.isActive && (state.pendingRefresh || state.schedule?.nextRefreshAt));
}

export function startBadgeCountdown(tabId, state) {
    clearBadgeCountdown(tabId);
    updateBadge(tabId, state);

    if (!hasCountdown(state)) {
        return;
    }

    const interval = setInterval(() => {
        const currentState = tabStates.get(tabId);
        if (!hasCountdown(currentState)) {
            clearBadgeCountdown(tabId);
            return;
        }

        updateBadge(tabId, currentState);
    }, 1000);

    badgeIntervals.set(tabId, interval);
}

export function clearBadgeCountdown(tabId) {
    if (badgeIntervals.has(tabId)) {
        clearInterval(badgeIntervals.get(tabId));
        badgeIntervals.delete(tabId);
    }
}

export async function clearBadgeText(tabId) {
    try {
        await chrome.action.setBadgeText({ text: '', tabId });
    } catch {
        // Ignore tabs that no longer exist.
    }
}

function updateBadge(tabId, state) {
    const text = formatBadgeText(state);
    const color = state?.pendingRefresh ? BADGE_COLOR_PENDING : BADGE_COLOR_SCHEDULED;
    chrome.action.setBadgeText({ text, tabId }).catch(() => { });
    chrome.action.setBadgeBackgroundColor({ color, tabId }).catch(() => { });

    if (!text && !state?.pendingRefresh) {
        clearBadgeCountdown(tabId);
    }
}

export function formatBadgeText(state, now = Date.now()) {
    if (state?.pendingRefresh) {
        return '...';
    }

    const remainingMs = Math.max(0, (state?.schedule?.nextRefreshAt || 0) - now);
    if (!remainingMs) {
        return '';
    }

    const remainingSeconds = Math.ceil(remainingMs / 1000);
    if (remainingSeconds >= 60) {
        return `${Math.ceil(remainingSeconds / 60)}m`;
    }

    return `${remainingSeconds}s`;
}
