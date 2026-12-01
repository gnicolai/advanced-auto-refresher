/**
 * Auto Refresh & Page Monitor - Saved presets.
 *
 * Three collections live in chrome.storage.sync under `presetLibrary`:
 *  - generalSettings:  timer, alert and pause settings of a tab,
 *  - keywordLists:     noise filter selector and keywords,
 *  - telegramProfiles: Telegram bot token, chat ID and enabled flag.
 * Every preset is `{ id, name, createdAt, updatedAt, data }`.
 */
import './modes.js';

const { normalizeNoiseFilter, normalizeStopShortcutCombo, normalizeTextDetectMode } = globalThis.AARModes;

export const PRESET_LIBRARY_KEY = 'presetLibrary';
export const PRESET_COLLECTIONS = ['keywordLists', 'telegramProfiles', 'generalSettings'];

function isValidPreset(preset) {
    return Boolean(preset) && typeof preset === 'object' && typeof preset.id === 'string' && preset.id !== '';
}

export function normalizePresetLibrary(library) {
    const source = library && typeof library === 'object' ? library : {};
    return Object.fromEntries(PRESET_COLLECTIONS.map((collection) => [
        collection,
        Array.isArray(source[collection])
            ? source[collection].filter(isValidPreset).map((preset) => ({
                ...preset,
                name: String(preset.name || '').trim() || preset.id,
                data: preset.data && typeof preset.data === 'object' ? preset.data : {}
            }))
            : []
    ]));
}

export function createPreset(name, data, now = Date.now()) {
    return {
        id: `${now}-${Math.random().toString(36).slice(2, 8)}`,
        name: String(name || '').trim(),
        createdAt: now,
        updatedAt: now,
        data
    };
}

/** Keyword list preset: the noise filter selector and keywords. */
export function getKeywordPresetData(noiseFilter) {
    const { selector, keywords } = normalizeNoiseFilter(noiseFilter);
    return { selector, keywords };
}

export function applyKeywordPresetData(noiseFilter, data) {
    return normalizeNoiseFilter({
        ...noiseFilter,
        enabled: true,
        selector: data?.selector,
        keywords: data?.keywords
    });
}

/** General preset: timer, sounds, alerts and pause rules (no selectors). */
export function getGeneralPresetData(settings) {
    return {
        interval: settings.interval,
        stochastic: Boolean(settings.stochastic),
        minLimit: settings.minLimit,
        distribution: settings.distribution,
        alertRouting: { ...settings.alertRouting },
        visualFeedback: { ...settings.visualFeedback },
        urlLock: {
            enabled: settings.urlLock?.enabled !== false,
            mode: settings.urlLock?.mode || 'exact'
        },
        stopOnClick: Boolean(settings.stopOnClick),
        stopOnShortcut: Boolean(settings.stopOnShortcut),
        stopShortcutCombo: normalizeStopShortcutCombo(settings.stopShortcutCombo),
        stopOnAlert: Boolean(settings.stopOnAlert),
        numericAlert: {
            alertMode: settings.contentWatch?.alertMode,
            threshold: settings.contentWatch?.threshold,
            alertSound: settings.contentWatch?.alertSound,
            alertVolume: settings.contentWatch?.alertVolume
        },
        textAlert: {
            detectMode: settings.textWatch?.detectMode,
            alertSound: settings.textWatch?.alertSound,
            alertVolume: settings.textWatch?.alertVolume,
            debugEnabled: Boolean(settings.textWatch?.debugEnabled)
        }
    };
}

/** Returns a copy of `settings` with the general preset applied. */
export function applyGeneralPresetData(settings, data = {}) {
    const textSourceMode = settings.textWatch?.sourceMode;
    return {
        ...settings,
        interval: data.interval ?? 30,
        stochastic: Boolean(data.stochastic),
        minLimit: data.minLimit ?? 5,
        distribution: data.distribution || 'uniform',
        alertRouting: {
            ...settings.alertRouting,
            mode: data.alertRouting?.mode || 'shared',
            sharedSound: data.alertRouting?.sharedSound || 'siren',
            sharedVolume: data.alertRouting?.sharedVolume ?? 80
        },
        visualFeedback: {
            ...settings.visualFeedback,
            alertDuration: data.visualFeedback?.alertDuration || '30s'
        },
        urlLock: {
            ...settings.urlLock,
            enabled: data.urlLock?.enabled !== false,
            mode: data.urlLock?.mode || 'exact'
        },
        stopOnClick: Boolean(data.stopOnClick),
        stopOnShortcut: Boolean(data.stopOnShortcut),
        stopShortcutCombo: normalizeStopShortcutCombo(data.stopShortcutCombo),
        stopOnAlert: Boolean(data.stopOnAlert),
        contentWatch: {
            ...settings.contentWatch,
            alertMode: data.numericAlert?.alertMode || 'increase',
            threshold: data.numericAlert?.threshold ?? 0,
            alertSound: data.numericAlert?.alertSound || 'siren',
            alertVolume: data.numericAlert?.alertVolume ?? 80
        },
        textWatch: {
            ...settings.textWatch,
            detectMode: normalizeTextDetectMode(data.textAlert?.detectMode || 'keywordAppeared', textSourceMode),
            alertSound: data.textAlert?.alertSound || 'chime',
            alertVolume: data.textAlert?.alertVolume ?? 80,
            debugEnabled: Boolean(data.textAlert?.debugEnabled)
        }
    };
}
