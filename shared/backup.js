/**
 * Auto Refresh & Page Monitor - Settings export / import.
 *
 * A backup holds the reusable configuration of a tab (timer, monitors,
 * alerts, page controls), the global URL lists and the Telegram chat.
 * Runtime data (current values, schedule, pause flags) and the Telegram bot
 * token are never exported: the token is a secret and stays on this device.
 */
import { normalizeSettings } from './settings.js';

export const BACKUP_FORMAT = 'advanced-auto-refresher-backup';
export const BACKUP_VERSION = 1;

function pickTabSettings(settings) {
    const s = normalizeSettings(settings || {});
    return {
        interval: s.interval,
        stochastic: Boolean(s.stochastic),
        minLimit: s.minLimit,
        distribution: s.distribution,
        contentWatch: {
            enabled: Boolean(s.contentWatch.enabled),
            selector: s.contentWatch.selector || '',
            alertMode: s.contentWatch.alertMode,
            threshold: s.contentWatch.threshold,
            alertSound: s.contentWatch.alertSound,
            alertVolume: s.contentWatch.alertVolume
        },
        textWatch: {
            enabled: Boolean(s.textWatch.enabled),
            selector: s.textWatch.selector || '',
            keywords: [...s.textWatch.keywords],
            sourceMode: s.textWatch.sourceMode,
            detectMode: s.textWatch.detectMode,
            debugEnabled: s.textWatch.debugEnabled,
            alertSound: s.textWatch.alertSound,
            alertVolume: s.textWatch.alertVolume
        },
        alertRouting: { ...s.alertRouting },
        visualFeedback: { ...s.visualFeedback },
        urlLock: {
            enabled: s.urlLock.enabled,
            mode: s.urlLock.mode
        },
        stopOnClick: s.stopOnClick,
        stopOnShortcut: s.stopOnShortcut,
        stopShortcutCombo: s.stopShortcutCombo,
        stopOnAlert: s.stopOnAlert
    };
}

function toStringList(value) {
    return Array.isArray(value)
        ? value.map((entry) => String(entry ?? '').trim()).filter(Boolean)
        : [];
}

export function buildBackup({ tabSettings, urlBlacklist, urlWhitelist, telegramSettings, extensionVersion = '', date = new Date() }) {
    return {
        format: BACKUP_FORMAT,
        version: BACKUP_VERSION,
        extensionVersion,
        exportedAt: date.toISOString(),
        tabSettings: pickTabSettings(tabSettings),
        urlBlacklist: toStringList(urlBlacklist),
        urlWhitelist: toStringList(urlWhitelist),
        telegram: {
            enabled: Boolean(telegramSettings?.enabled),
            chatId: String(telegramSettings?.chatId || '')
        }
    };
}

export function getBackupFileName(date = new Date()) {
    return `auto-refresh-settings-${date.toISOString().slice(0, 10)}.json`;
}

/**
 * Validates a backup file. Returns the parts to apply, or throws an Error
 * whose `code` is 'invalid-json' or 'invalid-format'.
 */
export function parseBackup(text) {
    let data;
    try {
        data = JSON.parse(text);
    } catch {
        throw Object.assign(new Error('The file is not valid JSON.'), { code: 'invalid-json' });
    }

    if (!data || data.format !== BACKUP_FORMAT || typeof data.tabSettings !== 'object' || data.tabSettings === null) {
        throw Object.assign(new Error('The file is not a settings backup of this extension.'), { code: 'invalid-format' });
    }

    return {
        tabSettings: pickTabSettings(data.tabSettings),
        urlBlacklist: toStringList(data.urlBlacklist),
        urlWhitelist: toStringList(data.urlWhitelist),
        telegram: {
            enabled: Boolean(data.telegram?.enabled),
            chatId: String(data.telegram?.chatId || '')
        }
    };
}
