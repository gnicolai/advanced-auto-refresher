/**
 * Auto Refresh & Page Monitor - Shared monitoring modes.
 *
 * Plain script (no import/export) so the same file can be loaded by:
 *  - the content script (listed in manifest.json before the content files),
 *  - the service worker and the popup (as a side-effect ES module import).
 * It publishes a frozen `AARModes` object on the global scope.
 */
(function defineSharedModes(root) {
    'use strict';

    const LEGACY_TEXT_SOURCE_MODE_MAP = {
        selectorText: 'elementText',
        selectorHtml: 'areaHtml'
    };

    const TEXT_SOURCE_MODES = ['elementText', 'areaText', 'areaHtml', 'areaMedia', 'pageText', 'pageHtml'];
    const SELECTOR_TEXT_SOURCE_MODES = ['elementText', 'areaText', 'areaHtml', 'areaMedia'];
    const MEDIA_TEXT_SOURCE_MODES = ['areaMedia'];
    const TEXT_DETECT_MODES = ['change', 'keywordAppeared', 'keywordDisappeared', 'keywordState', 'changeOrKeywords'];
    const MEDIA_DETECT_MODES = ['change', 'mediaAdded'];
    const STOP_SHORTCUT_COMBOS = ['primaryShiftX', 'primaryAltS', 'altShiftS'];
    const DEFAULT_STOP_SHORTCUT_COMBO = 'primaryShiftX';
    const URL_LOCK_MODES = ['exact', 'path', 'origin'];
    const ALERT_DURATIONS = ['5s', '30s', 'manual'];
    const ALERT_ROUTING_MODES = ['shared', 'separate'];
    // Product/result cards on common shops and listing pages.
    const DEFAULT_NOISE_FILTER_SELECTOR = '#vvp-items-grid .vvp-item-tile, .vvp-item-tile, [data-component-type="s-search-result"], [data-testid*="product"], [class*="product-card"], article';

    // i18n key + English fallback used to describe each text source.
    const TEXT_SOURCE_LABELS = {
        elementText: ['textWatch_sourceElementText', 'Element text'],
        areaText: ['textWatch_sourceAreaText', 'Area text'],
        areaHtml: ['textWatch_sourceAreaHtml', 'Area HTML'],
        areaMedia: ['textWatch_sourceAreaMedia', 'Area media'],
        pageText: ['textWatch_sourcePageText', 'Page text'],
        pageHtml: ['textWatch_sourcePageHtml', 'Page HTML']
    };

    function normalizeTextSourceMode(sourceMode = '') {
        const normalized = LEGACY_TEXT_SOURCE_MODE_MAP[sourceMode] || sourceMode;
        return TEXT_SOURCE_MODES.includes(normalized)
            ? normalized
            : 'elementText';
    }

    function isSelectorBasedTextSourceMode(sourceMode = '') {
        return SELECTOR_TEXT_SOURCE_MODES.includes(normalizeTextSourceMode(sourceMode));
    }

    function isMediaSourceMode(sourceMode = '') {
        return MEDIA_TEXT_SOURCE_MODES.includes(normalizeTextSourceMode(sourceMode));
    }

    function normalizeStopShortcutCombo(combo = '') {
        return STOP_SHORTCUT_COMBOS.includes(combo)
            ? combo
            : DEFAULT_STOP_SHORTCUT_COMBO;
    }

    function normalizeTextDetectMode(detectMode = '', sourceMode = 'elementText') {
        const mediaMode = isMediaSourceMode(sourceMode);
        const normalizedDetectMode = detectMode === 'keywords' ? 'keywordAppeared' : detectMode;
        const validModes = mediaMode ? MEDIA_DETECT_MODES : TEXT_DETECT_MODES;

        if (validModes.includes(normalizedDetectMode)) {
            return normalizedDetectMode;
        }

        if (!mediaMode && normalizedDetectMode === 'mediaAdded') {
            return 'change';
        }

        return mediaMode ? 'mediaAdded' : 'keywordAppeared';
    }

    function normalizeUrlLockMode(mode) {
        return URL_LOCK_MODES.includes(mode) ? mode : 'exact';
    }

    /**
     * Visual noise filter: hides the page cards (selector) whose text
     * contains one of the keywords. Always returns a complete object.
     */
    function normalizeNoiseFilter(settings) {
        const source = settings && typeof settings === 'object' ? settings : {};
        const keywords = Array.isArray(source.keywords)
            ? source.keywords.map((keyword) => String(keyword ?? '').trim()).filter(Boolean)
            : [];
        return {
            enabled: Boolean(source.enabled),
            selector: String(source.selector || '').trim() || DEFAULT_NOISE_FILTER_SELECTOR,
            keywords
        };
    }

    /**
     * Returns the localized label of a text source.
     * @param {string} sourceMode
     * @param {(key: string, fallback: string) => string} translate
     */
    function getTextSourceLabel(sourceMode, translate) {
        const [key, fallback] = TEXT_SOURCE_LABELS[normalizeTextSourceMode(sourceMode)];
        return translate(key, fallback);
    }

    root.AARModes = Object.freeze({
        TEXT_SOURCE_MODES,
        SELECTOR_TEXT_SOURCE_MODES,
        MEDIA_TEXT_SOURCE_MODES,
        STOP_SHORTCUT_COMBOS,
        DEFAULT_STOP_SHORTCUT_COMBO,
        URL_LOCK_MODES,
        ALERT_DURATIONS,
        ALERT_ROUTING_MODES,
        DEFAULT_NOISE_FILTER_SELECTOR,
        normalizeNoiseFilter,
        normalizeTextSourceMode,
        isSelectorBasedTextSourceMode,
        isMediaSourceMode,
        normalizeStopShortcutCombo,
        normalizeTextDetectMode,
        normalizeUrlLockMode,
        getTextSourceLabel
    });
})(globalThis);
