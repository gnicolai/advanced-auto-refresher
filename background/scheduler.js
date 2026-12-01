/**
 * Refresh scheduling: interval computation and chrome.alarms management.
 * Alarms (not setTimeout) are used because the MV3 service worker can be
 * suspended between refreshes.
 */
import { normalizeSettings } from '../shared/settings.js';
import { startBadgeCountdown } from './badge.js';
import { saveTabStates, tabStates } from './state.js';

export const REFRESH_ALARM_PREFIX = 'refresh_';
// Fires when a reload never reported `complete`, to unblock the cycle.
export const RECOVERY_ALARM_PREFIX = 'refresh_recovery_';

const MIN_ALARM_DELAY_MS = 1000;
const MIN_RECOVERY_DELAY_MS = 5000;

/** Next refresh delay in ms, optionally randomized (stochastic mode). */
export function calculateNextInterval(settings, random = Math.random) {
    const target = settings.interval * 1000;
    const minLimit = settings.minLimit * 1000;

    if (!settings.stochastic) {
        return target;
    }

    return settings.distribution === 'gaussian'
        ? calculateGaussian(target, minLimit, random)
        : calculateUniform(target, minLimit, random);
}

/** Uniform in [minLimit, 2 * target - minLimit], so the mean is `target`. */
function calculateUniform(target, minLimit, random) {
    const maxLimit = 2 * target - minLimit;
    const range = maxLimit - minLimit;
    const randomValue = minLimit + random() * range;
    return Math.max(minLimit, Math.round(randomValue));
}

/** Normal distribution (Box-Muller) centred on `target`, sigma = 25%. */
function calculateGaussian(target, minLimit, random) {
    const u1 = random();
    const u2 = random();
    const z0 = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    const sigma = target * 0.25;
    const value = Math.max(minLimit, target + z0 * sigma);
    return Math.round(value);
}

export function parseAlarmTabId(alarmName, prefix) {
    return parseInt(alarmName.replace(prefix, ''), 10);
}

export async function createRefreshAlarm(tabId, delayMs) {
    await chrome.alarms.create(`${REFRESH_ALARM_PREFIX}${tabId}`, {
        when: Date.now() + Math.max(MIN_ALARM_DELAY_MS, delayMs)
    });
}

export async function createRecoveryAlarm(tabId, delayMs = 30000) {
    await chrome.alarms.create(`${RECOVERY_ALARM_PREFIX}${tabId}`, {
        when: Date.now() + Math.max(MIN_RECOVERY_DELAY_MS, delayMs)
    });
}

export async function clearRefreshAlarm(tabId) {
    await chrome.alarms.clear(`${REFRESH_ALARM_PREFIX}${tabId}`);
}

export async function clearRecoveryAlarm(tabId) {
    await chrome.alarms.clear(`${RECOVERY_ALARM_PREFIX}${tabId}`);
}

/** Marks the tab active and arms the alarm for its next refresh. */
export async function scheduleNextRefresh(tabId, state, { resetAlarm = false } = {}) {
    const intervalMs = calculateNextInterval(state);
    const nextRefreshAt = Date.now() + intervalMs;
    const nextState = normalizeSettings({
        ...state,
        isActive: true,
        schedule: {
            ...state.schedule,
            nextRefreshAt,
            lastScheduledIntervalMs: intervalMs
        }
    }, state.tabUrl);

    tabStates.set(tabId, nextState);

    if (resetAlarm) {
        await clearRefreshAlarm(tabId);
    }

    await createRefreshAlarm(tabId, intervalMs);
    startBadgeCountdown(tabId, nextState);
    await saveTabStates();
    return nextState;
}
