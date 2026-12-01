/**
 * Change detection: page snapshots (taken by the content script) and the
 * pure evaluation of a refresh cycle (before/after snapshots -> alerts).
 */
import '../shared/modes.js';
import { normalizeKeywords, normalizeMediaSignatures, normalizeNumericCandidates } from '../shared/settings.js';
import { recordEvent } from './event-log.js';

const { isMediaSourceMode, isSelectorBasedTextSourceMode, normalizeTextSourceMode } = globalThis.AARModes;

// ─── Snapshots ─────────────────────────────────────────────

function emptySnapshot(candidateIndex = 0) {
    return {
        success: false,
        numeric: { success: false, selectorFound: false, numericValue: null, numericCandidates: [], selectedCandidateIndex: candidateIndex, previewText: '' },
        text: { success: false, selectorFound: false, monitoredText: '', previewText: '', debugText: '', mediaSignatures: [] }
    };
}

export async function captureMonitoringSnapshot(tabId, state) {
    const numericEnabled = Boolean(state.contentWatch?.enabled && state.contentWatch?.selector);
    const textEnabled = Boolean(state.textWatch?.enabled);
    const textSourceMode = normalizeTextSourceMode(state.textWatch?.sourceMode);

    if (!numericEnabled && !textEnabled) {
        return emptySnapshot(0);
    }

    try {
        const response = await chrome.tabs.sendMessage(tabId, {
            type: 'CAPTURE_MONITOR_SNAPSHOT',
            numericSelector: state.contentWatch?.selector || '',
            numericCandidateIndex: state.contentWatch?.candidateIndex ?? 0,
            textSelector: state.textWatch?.selector || '',
            textSourceMode,
            includePageText: textEnabled && textSourceMode === 'pageText',
            includePageHtml: textEnabled && textSourceMode === 'pageHtml'
        });

        return {
            success: Boolean(response?.success),
            numeric: {
                success: Boolean(response?.numeric?.success),
                selectorFound: Boolean(response?.numeric?.selectorFound),
                numericValue: response?.numeric?.numericValue ?? null,
                numericCandidates: normalizeNumericCandidates(response?.numeric?.numericCandidates),
                selectedCandidateIndex: Number.isFinite(Number(response?.numeric?.selectedCandidateIndex))
                    ? Number(response.numeric.selectedCandidateIndex)
                    : state.contentWatch?.candidateIndex ?? 0,
                previewText: response?.numeric?.previewText || ''
            },
            text: {
                success: Boolean(response?.text?.success),
                selectorFound: Boolean(response?.text?.selectorFound),
                monitoredText: response?.text?.monitoredText || '',
                previewText: response?.text?.previewText || '',
                debugText: response?.text?.debugText || '',
                mediaSignatures: normalizeMediaSignatures(response?.text?.mediaSignatures)
            }
        };
    } catch (error) {
        console.log('Snapshot capture failed:', error.message);
        await recordEvent('error', 'snapshot_failed', tabId, state, { error: error.message || 'Snapshot capture failed' });
        return emptySnapshot(state.contentWatch?.candidateIndex ?? 0);
    }
}

// ─── Evaluation (pure) ─────────────────────────────────────

export function evaluateNumericAlert(contentWatch, previousValue, currentValue) {
    if (!contentWatch?.enabled || !contentWatch?.selector) {
        return false;
    }

    if (previousValue === null || currentValue === null) {
        return false;
    }

    const threshold = contentWatch.threshold || 0;

    switch (contentWatch.alertMode || 'increase') {
        case 'increase':
            return currentValue > previousValue;
        case 'decrease':
            return currentValue < previousValue;
        case 'any':
            return currentValue !== previousValue;
        case 'above':
            return currentValue > threshold;
        case 'below':
            return currentValue < threshold;
        default:
            return false;
    }
}

export function evaluateTextAlert(textWatch, textChanged, keywordState, mediaAddedSignatures = []) {
    if (!textWatch?.enabled) {
        return false;
    }

    switch (textWatch.detectMode) {
        case 'change':
            return textChanged;
        case 'mediaAdded':
            return mediaAddedSignatures.length > 0;
        case 'keywords':
        case 'keywordAppeared':
            return keywordState.appeared.length > 0;
        case 'keywordDisappeared':
            return keywordState.disappeared.length > 0;
        case 'keywordState':
            return keywordState.changed;
        case 'changeOrKeywords':
            return textChanged || keywordState.changed;
        default:
            return false;
    }
}

/** Case-insensitive substring match; returns the keywords as configured. */
export function findMatchedKeywords(text, keywords = []) {
    const haystack = String(text || '').toLowerCase();
    if (!haystack) {
        return [];
    }

    return keywords.filter((keyword) => haystack.includes(String(keyword).toLowerCase()));
}

export function getKeywordState(previousMatchedKeywords = [], matchedKeywords = []) {
    const previousSet = new Set(previousMatchedKeywords.map((keyword) => String(keyword).toLowerCase()));
    const currentSet = new Set(matchedKeywords.map((keyword) => String(keyword).toLowerCase()));
    const appeared = matchedKeywords.filter((keyword) => !previousSet.has(String(keyword).toLowerCase()));
    const disappeared = previousMatchedKeywords.filter((keyword) => !currentSet.has(String(keyword).toLowerCase()));

    return {
        appeared,
        disappeared,
        changed: appeared.length > 0 || disappeared.length > 0
    };
}

export function getMediaSignatureDiff(previousSignatures = [], currentSignatures = []) {
    const previousSet = new Set(normalizeMediaSignatures(previousSignatures));
    return normalizeMediaSignatures(currentSignatures)
        .filter((signature) => !previousSet.has(signature));
}

function describeTextChanges({ i18n, mediaSourceMode, mediaAddedSignatures, textChanged, matchedKeywords, keywordState }) {
    const fragments = [];

    if (mediaAddedSignatures.length > 0) {
        fragments.push(`${i18n.t('notification_mediaAdded', 'New media detected:')} ${mediaAddedSignatures.length}`);
    }

    if (textChanged) {
        if (mediaSourceMode) {
            if (mediaAddedSignatures.length === 0) {
                fragments.push(i18n.t('notification_mediaChanged', 'Media list changed.'));
            }
        } else {
            fragments.push(i18n.t('notification_textChanged', 'Text changed.'));
        }
    }

    if (matchedKeywords.length > 0) {
        fragments.push(`${i18n.t('notification_keywordsFound', 'Keywords found:')} ${matchedKeywords.join(', ')}`);
    }

    if (keywordState.disappeared.length > 0) {
        fragments.push(`${i18n.t('notification_keywordsGone', 'Keywords disappeared:')} ${keywordState.disappeared.join(', ')}`);
    }

    return fragments;
}

function buildToastActions({ i18n, state, postSnapshot, numericTriggered, textTriggered, mediaSourceMode, matchedKeywords }) {
    const actions = [];

    if (numericTriggered && state.contentWatch?.selector && postSnapshot.numeric?.selectorFound) {
        actions.push({
            type: 'selector',
            role: 'numeric',
            selector: state.contentWatch.selector,
            label: i18n.t('toast_actionNumber', 'Go to number')
        });
    }

    if (textTriggered) {
        if (isSelectorBasedTextSourceMode(state.textWatch?.sourceMode) && state.textWatch?.selector && postSnapshot.text?.selectorFound) {
            actions.push({
                type: 'selector',
                role: 'text',
                selector: state.textWatch.selector,
                label: mediaSourceMode
                    ? i18n.t('toast_actionMedia', 'Go to media')
                    : i18n.t('toast_actionText', 'Go to text')
            });
        } else if (matchedKeywords.length > 0) {
            actions.push({
                type: 'keywords',
                role: 'text',
                keywords: matchedKeywords,
                label: i18n.t('toast_actionText', 'Go to text')
            });
        }
    }

    if (state.textWatch?.debugEnabled && (textTriggered || matchedKeywords.length > 0)) {
        actions.push({
            type: 'debug',
            role: 'debug',
            label: i18n.t('toast_actionDebug', 'Open debug')
        });
    }

    return actions;
}

/**
 * Compares the snapshots taken before and after a refresh against the tab
 * settings and describes what should be notified/highlighted.
 */
export function evaluateMonitoring(state, preSnapshot, postSnapshot, i18n) {
    const previousNumericValue = state.contentWatch?.lastValue ?? null;
    const currentNumericValue = postSnapshot.numeric?.success ? postSnapshot.numeric.numericValue : null;
    const numericTriggered = evaluateNumericAlert(state.contentWatch, previousNumericValue, currentNumericValue);
    const textSourceMode = normalizeTextSourceMode(state.textWatch?.sourceMode);
    const mediaSourceMode = isMediaSourceMode(textSourceMode);
    const preText = preSnapshot?.text?.monitoredText || '';
    const postText = postSnapshot.text?.monitoredText || '';
    const mediaAddedSignatures = mediaSourceMode
        ? getMediaSignatureDiff(preSnapshot?.text?.mediaSignatures, postSnapshot?.text?.mediaSignatures)
        : [];
    const previousMatchedKeywords = normalizeKeywords(state.textWatch?.lastMatchedKeywords || []);
    const matchedKeywords = state.textWatch?.enabled && !mediaSourceMode
        ? findMatchedKeywords(postText, state.textWatch.keywords)
        : [];
    const textChanged = Boolean(state.textWatch?.enabled && (preText || postText) && preText !== postText);
    const keywordState = getKeywordState(previousMatchedKeywords, matchedKeywords);
    const textTriggered = evaluateTextAlert(state.textWatch, textChanged, keywordState, mediaAddedSignatures);
    const numericChanged = previousNumericValue !== null && currentNumericValue !== null && previousNumericValue !== currentNumericValue;
    const shouldHighlight = Boolean(textTriggered || numericChanged || numericTriggered);
    const highlightSelector = state.textWatch?.enabled
        && isSelectorBasedTextSourceMode(state.textWatch.sourceMode)
        && postSnapshot.text?.selectorFound
        ? state.textWatch.selector
        : (numericTriggered && state.contentWatch?.selector && postSnapshot.numeric?.selectorFound ? state.contentWatch.selector : '');
    const notificationJumpKeywords = textTriggered && !highlightSelector ? matchedKeywords.slice() : [];

    const notificationTitle = i18n.t('notification_title', 'Auto Refresh alert');
    let notificationMessage = i18n.t('notification_defaultBody', 'A monitored page changed.');
    let highlightMessage = i18n.t('changeHighlight_default', 'Change detected after refresh.');
    const textFragments = describeTextChanges({ i18n, mediaSourceMode, mediaAddedSignatures, textChanged, matchedKeywords, keywordState });
    const valueChangedMessage = `${i18n.t('notification_valueChanged', 'Value changed')}: ${previousNumericValue ?? 'N/A'} -> ${currentNumericValue ?? 'N/A'}`;

    if (numericTriggered && textTriggered) {
        notificationMessage = `${valueChangedMessage}. ${textFragments.join(' ')}`.trim();
        highlightMessage = i18n.t('changeHighlight_combined', 'Numeric and text changes detected.');
    } else if (numericTriggered) {
        notificationMessage = valueChangedMessage;
        highlightMessage = i18n.t('changeHighlight_numeric', 'Monitored value changed after refresh.');
    } else if (textTriggered) {
        notificationMessage = textFragments.join(' ')
            || (mediaAddedSignatures.length > 0
                ? i18n.t('notification_mediaAdded', 'New media detected:')
                : i18n.t('notification_textChanged', 'Text changed.'));
        if (mediaAddedSignatures.length > 0) {
            highlightMessage = i18n.t('changeHighlight_mediaAdded', 'New media detected after refresh.');
        } else if (matchedKeywords.length > 0) {
            highlightMessage = i18n.t('changeHighlight_keywords', 'Monitored keywords found after refresh.');
        } else {
            highlightMessage = i18n.t('changeHighlight_text', 'Monitored text changed after refresh.');
        }
    }

    const toastActions = buildToastActions({ i18n, state, postSnapshot, numericTriggered, textTriggered, mediaSourceMode, matchedKeywords });

    return {
        numericTriggered,
        textTriggered,
        textChanged,
        keywordStateChanged: keywordState.changed,
        matchedKeywords,
        mediaAddedSignatures,
        mediaAddedCount: mediaAddedSignatures.length,
        textPreview: postSnapshot.text?.previewText || '',
        textDebugText: postSnapshot.text?.debugText || '',
        textSourceMode,
        shouldNotify: Boolean(numericTriggered || textTriggered),
        shouldHighlight,
        highlightSelector,
        highlightMessage,
        notificationTitle,
        notificationMessage,
        notificationJumpKeywords,
        toastActions,
        numericOldValue: previousNumericValue,
        numericNewValue: currentNumericValue
    };
}

// ─── Alert presentation helpers (pure) ─────────────────────

/** Sounds to play for an alert, honoring the shared/separate routing. */
export function buildAlertSequence(state, evaluation) {
    if (state.alertRouting?.mode === 'shared') {
        return [{
            soundType: state.alertRouting.sharedSound || 'siren',
            volume: (state.alertRouting.sharedVolume ?? 80) / 100
        }];
    }

    const sequence = [];

    if (evaluation.numericTriggered) {
        sequence.push({
            soundType: state.contentWatch?.alertSound || 'siren',
            volume: (state.contentWatch?.alertVolume ?? 80) / 100
        });
    }

    if (evaluation.textTriggered) {
        sequence.push({
            soundType: state.textWatch?.alertSound || 'chime',
            volume: (state.textWatch?.alertVolume ?? 80) / 100
        });
    }

    return sequence;
}

/** How long the in-page toast/highlight stay visible. */
export function getAlertDisplayOptions(state) {
    switch (state?.visualFeedback?.alertDuration || '30s') {
        case '5s':
            return { durationMs: 5000, manualClose: false };
        case 'manual':
            return { durationMs: null, manualClose: true };
        case '30s':
        default:
            return { durationMs: 30000, manualClose: false };
    }
}
