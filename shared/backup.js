/**
 * Auto Refresh & Page Monitor - Configuration export / import.
 *
 * A backup holds the synced configuration (language, global settings, URL
 * lists, Telegram settings and presets) plus the reusable settings of the
 * current tab (timer, monitors, alerts, noise filter, page controls).
 * Runtime data (current values, schedule, pause flags) and the event log are
 * never exported.
 *
 * Version 1 files (synced configuration only) can still be imported.
 */
import './modes.js';
import { normalizePresetLibrary, PRESET_LIBRARY_KEY } from './presets.js';
import { normalizeSettings } from './settings.js';

export const BACKUP_APP = 'advanced-auto-refresher';
export const BACKUP_SCHEMA_VERSION = 2;
export const BACKUP_SYNC_KEYS = [
    'selectedLanguage',
    'globalSettings',
    'urlBlacklist',
    'urlWhitelist',
    'telegramSettings',
    PRESET_LIBRARY_KEY
];

/** Reusable part of the tab settings (no runtime values). */
export function pickTabSettings(settings) {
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
        noiseFilter: { ...s.noiseFilter, keywords: [...s.noiseFilter.keywords] },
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

export function normalizeTelegramSettings(settings) {
    return {
        enabled: Boolean(settings?.enabled),
        botToken: String(settings?.botToken || '').trim(),
        chatId: String(settings?.chatId || '').trim()
    };
}

function isPlainObject(value) {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function normalizeSyncData(source, { languages = null, fallbackLanguage = 'en' } = {}) {
    const language = String(source.selectedLanguage || '').trim();
    return {
        selectedLanguage: !languages || languages[language] ? (language || fallbackLanguage) : fallbackLanguage,
        globalSettings: isPlainObject(source.globalSettings) ? source.globalSettings : {},
        urlBlacklist: toStringList(source.urlBlacklist),
        urlWhitelist: toStringList(source.urlWhitelist),
        telegramSettings: normalizeTelegramSettings(source.telegramSettings),
        [PRESET_LIBRARY_KEY]: normalizePresetLibrary(source[PRESET_LIBRARY_KEY])
    };
}

export function buildBackup({ sync = {}, tabSettings = null, extensionVersion = '', date = new Date() }) {
    const backup = {
        app: BACKUP_APP,
        schemaVersion: BACKUP_SCHEMA_VERSION,
        extensionVersion,
        exportedAt: date.toISOString(),
        sync: normalizeSyncData(sync)
    };
    if (tabSettings) {
        backup.tabSettings = pickTabSettings(tabSettings);
    }
    return backup;
}

export function getBackupFileName(extensionVersion = '', date = new Date()) {
    const pad = (value) => String(value).padStart(2, '0');
    const stamp = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`;
    const version = extensionVersion ? `-v${extensionVersion}` : '';
    return `advanced-auto-refresher-config${version}-${stamp}.json`;
}

/**
 * Validates a backup file. Returns `{ sync, tabSettings }` (tabSettings is
 * null for files without it), or throws an Error whose `code` is
 * 'invalid-json' or 'invalid-format'.
 */
export function parseBackup(text, options = {}) {
    let data;
    try {
        data = JSON.parse(text);
    } catch {
        throw Object.assign(new Error('The file is not valid JSON.'), { code: 'invalid-json' });
    }

    const source = isPlainObject(data?.sync) ? data.sync : data;
    const looksLikeBackup = isPlainObject(data)
        && (data.app === BACKUP_APP || BACKUP_SYNC_KEYS.some((key) => key in source));
    if (!looksLikeBackup) {
        throw Object.assign(new Error('The file is not a configuration backup of this extension.'), { code: 'invalid-format' });
    }

    return {
        sync: normalizeSyncData(source, options),
        tabSettings: isPlainObject(data.tabSettings) ? pickTabSettings(data.tabSettings) : null
    };
}
