/**
 * Auto Refresh & Page Monitor - Per-tab settings model.
 *
 * Single source of truth for the default tab settings and for the
 * normalization/migration of stored settings. Used by the service worker
 * and by the popup.
 */
import './modes.js';

const {
    ALERT_DURATIONS,
    ALERT_ROUTING_MODES,
    isSelectorBasedTextSourceMode,
    normalizeStopShortcutCombo,
    normalizeNoiseFilter,
    normalizeTextDetectMode,
    normalizeTextSourceMode,
    normalizeUrlLockMode
} = globalThis.AARModes;

export function getDefaultTabSettings(tabUrl = '') {
    return {
        isActive: false,
        interval: 30,
        stochastic: false,
        minLimit: 5,
        distribution: 'uniform',
        tabUrl,
        contentWatch: {
            enabled: false,
            selector: '',
            lastValue: null,
            candidateIndex: 0,
            lastCandidates: [],
            alertMode: 'increase',
            threshold: 0,
            alertSound: 'siren',
            alertVolume: 80
        },
        textWatch: {
            enabled: false,
            selector: '',
            keywords: [],
            lastMatchedKeywords: [],
            sourceMode: 'elementText',
            detectMode: 'keywordAppeared',
            debugEnabled: false,
            previewText: '',
            alertSound: 'chime',
            alertVolume: 80
        },
        alertRouting: {
            mode: 'shared',
            sharedSound: 'siren',
            sharedVolume: 80
        },
        visualFeedback: {
            alertDuration: '30s'
        },
        urlLock: {
            enabled: true,
            mode: 'exact',
            lockedUrl: tabUrl,
            pausedByMismatch: false
        },
        stopOnClick: false,
        stopOnShortcut: false,
        stopShortcutCombo: 'primaryShiftX',
        stopOnAlert: false,
        noiseFilter: normalizeNoiseFilter({}),
        schedule: {
            nextRefreshAt: null,
            lastScheduledIntervalMs: null,
            lastRefreshAt: null
        },
        pendingRefresh: null
    };
}

export function normalizeKeywords(keywords) {
    if (!Array.isArray(keywords)) {
        return [];
    }

    return keywords
        .map((keyword) => String(keyword || '').trim())
        .filter(Boolean);
}

export function normalizeMediaSignatures(signatures) {
    if (!Array.isArray(signatures)) {
        return [];
    }

    return Array.from(new Set(
        signatures
            .map((entry) => String(entry || '').trim())
            .filter(Boolean)
    )).sort();
}

export function normalizeNumericCandidates(candidates) {
    if (!Array.isArray(candidates)) {
        return [];
    }

    return candidates
        .map((value) => Number(value))
        .filter((value) => Number.isFinite(value));
}

function clampVolume(value, fallback) {
    return Math.max(0, Math.min(100, parseInt(value, 10) || fallback));
}

function toNullableNumber(value) {
    if (value === null || value === undefined) {
        return null;
    }

    return Number.isFinite(Number(value)) ? Number(value) : null;
}

/**
 * Builds the text watcher settings, migrating the legacy `keywordWatch`
 * structure (pre text-watch versions) when no `textWatch` is stored yet.
 */
function normalizeTextWatch(settings, defaults, legacyContentWatch, legacyKeywordWatch) {
    if (settings.textWatch) {
        const sourceMode = normalizeTextSourceMode(settings.textWatch.sourceMode);
        return {
            ...defaults.textWatch,
            ...settings.textWatch,
            sourceMode,
            detectMode: normalizeTextDetectMode(settings.textWatch.detectMode, sourceMode),
            keywords: normalizeKeywords(settings.textWatch.keywords),
            lastMatchedKeywords: normalizeKeywords(settings.textWatch.lastMatchedKeywords)
        };
    }

    const legacySourceMode = legacyKeywordWatch.sourceMode || 'auto';
    let sourceMode = 'elementText';
    if (legacySourceMode === 'pageText') {
        sourceMode = 'pageText';
    } else if (legacySourceMode === 'pageHtml') {
        sourceMode = 'pageHtml';
    } else if (!legacyContentWatch.selector) {
        sourceMode = 'pageText';
    }

    return {
        ...defaults.textWatch,
        enabled: Boolean(legacyKeywordWatch.enabled),
        selector: isSelectorBasedTextSourceMode(sourceMode) ? (legacyContentWatch.selector || '') : '',
        keywords: normalizeKeywords(legacyKeywordWatch.keywords),
        lastMatchedKeywords: [],
        sourceMode: normalizeTextSourceMode(sourceMode),
        detectMode: normalizeTextDetectMode(legacyKeywordWatch.detectMode, sourceMode),
        alertSound: legacyContentWatch.alertSound || defaults.textWatch.alertSound,
        alertVolume: legacyContentWatch.alertVolume ?? defaults.textWatch.alertVolume
    };
}

/**
 * Alert routing did not exist in early versions: the numeric watcher sound
 * was the only sound, so it becomes the shared sound.
 */
function normalizeAlertRouting(settings, defaults, legacyContentWatch) {
    if (settings.alertRouting) {
        return {
            ...defaults.alertRouting,
            ...settings.alertRouting
        };
    }

    return {
        ...defaults.alertRouting,
        mode: 'shared',
        sharedSound: legacyContentWatch.alertSound || defaults.alertRouting.sharedSound,
        sharedVolume: legacyContentWatch.alertVolume ?? defaults.alertRouting.sharedVolume
    };
}

/**
 * Returns a complete, validated copy of the given (possibly partial or
 * legacy) tab settings. Never mutates the input.
 */
export function normalizeSettings(settings = {}, tabUrl = settings.tabUrl || '') {
    const defaults = getDefaultTabSettings(tabUrl);
    const legacyContentWatch = settings.contentWatch || {};
    const legacyKeywordWatch = settings.keywordWatch || {};
    const normalized = {
        ...defaults,
        ...settings,
        tabUrl: tabUrl || settings.tabUrl || '',
        contentWatch: {
            ...defaults.contentWatch,
            ...legacyContentWatch
        },
        textWatch: normalizeTextWatch(settings, defaults, legacyContentWatch, legacyKeywordWatch),
        alertRouting: normalizeAlertRouting(settings, defaults, legacyContentWatch),
        visualFeedback: {
            ...defaults.visualFeedback,
            ...(settings.visualFeedback || {})
        },
        urlLock: {
            ...defaults.urlLock,
            ...(settings.urlLock || {})
        },
        schedule: {
            ...defaults.schedule,
            ...(settings.schedule || {})
        },
        pendingRefresh: settings.pendingRefresh || null
    };

    const { contentWatch, textWatch, alertRouting, visualFeedback, urlLock } = normalized;

    normalized.interval = Math.max(1, parseInt(normalized.interval, 10) || defaults.interval);
    normalized.minLimit = Math.max(1, parseInt(normalized.minLimit, 10) || defaults.minLimit);

    contentWatch.threshold = parseInt(contentWatch.threshold, 10) || 0;
    contentWatch.candidateIndex = Math.max(0, parseInt(contentWatch.candidateIndex, 10) || 0);
    contentWatch.lastCandidates = normalizeNumericCandidates(contentWatch.lastCandidates);
    contentWatch.alertVolume = clampVolume(contentWatch.alertVolume, defaults.contentWatch.alertVolume);
    contentWatch.lastValue = toNullableNumber(contentWatch.lastValue);

    textWatch.keywords = normalizeKeywords(textWatch.keywords);
    textWatch.lastMatchedKeywords = normalizeKeywords(textWatch.lastMatchedKeywords);
    textWatch.sourceMode = normalizeTextSourceMode(textWatch.sourceMode);
    textWatch.detectMode = normalizeTextDetectMode(textWatch.detectMode, textWatch.sourceMode);
    textWatch.debugEnabled = Boolean(textWatch.debugEnabled);
    textWatch.alertVolume = clampVolume(textWatch.alertVolume, defaults.textWatch.alertVolume);

    alertRouting.mode = ALERT_ROUTING_MODES.includes(alertRouting.mode) ? alertRouting.mode : 'shared';
    alertRouting.sharedVolume = clampVolume(alertRouting.sharedVolume, defaults.alertRouting.sharedVolume);

    visualFeedback.alertDuration = ALERT_DURATIONS.includes(visualFeedback.alertDuration)
        ? visualFeedback.alertDuration
        : '30s';

    urlLock.enabled = urlLock.enabled !== false;
    urlLock.mode = normalizeUrlLockMode(urlLock.mode);
    urlLock.lockedUrl = urlLock.lockedUrl || normalized.tabUrl || '';
    urlLock.pausedByMismatch = Boolean(urlLock.pausedByMismatch);

    normalized.stopOnClick = Boolean(normalized.stopOnClick);
    normalized.stopOnShortcut = Boolean(normalized.stopOnShortcut);
    normalized.stopShortcutCombo = normalizeStopShortcutCombo(normalized.stopShortcutCombo);
    normalized.stopOnAlert = Boolean(normalized.stopOnAlert);
    normalized.noiseFilter = normalizeNoiseFilter(settings.noiseFilter);
    normalized.isActive = Boolean(normalized.isActive);

    return normalized;
}

/**
 * URL lock used when monitoring is (re)started: the lock is re-armed on the
 * first non-empty candidate URL and the mismatch flag is cleared.
 */
export function buildActiveUrlLock(urlLock = {}, ...lockedUrlCandidates) {
    return {
        ...urlLock,
        enabled: urlLock?.enabled !== false,
        mode: normalizeUrlLockMode(urlLock?.mode),
        lockedUrl: lockedUrlCandidates.find(Boolean) || '',
        pausedByMismatch: false
    };
}
