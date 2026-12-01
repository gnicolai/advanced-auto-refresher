/**
 * Popup: renders the tab settings into the form and reads them back.
 */
import '../shared/modes.js';
import { getDefaultTabSettings } from '../shared/settings.js';
import { elements } from './dom.js';
import { getUiLocale, t } from './i18n.js';

const {
    DEFAULT_NOISE_FILTER_SELECTOR,
    isMediaSourceMode,
    isSelectorBasedTextSourceMode,
    normalizeStopShortcutCombo,
    normalizeTextDetectMode,
    normalizeTextSourceMode
} = globalThis.AARModes;

/** State shared by the popup modules. */
export const popupState = {
    tabId: null,
    tabUrl: null,
    settings: getDefaultTabSettings()
};

// Never overwrite a field the user is editing (the popup re-renders while polling).
function isElementBeingEdited(element) {
    return document.activeElement === element;
}

function setIfNotEditing(element, apply) {
    if (!isElementBeingEdited(element)) {
        apply(element);
    }
}

function setVolumeUI(input, valueLabel, volume) {
    input.value = volume;
    valueLabel.textContent = `${volume}%`;
}

export function bindVolumeLabel(input, valueLabel) {
    input.addEventListener('input', () => setVolumeUI(input, valueLabel, input.value));
}

export function updateUI() {
    updateStatusUI();
    updateTimerUI();
    updateNumericUI();
    updateTextUI();
    updateNoiseFilterUI();
    updateAlertRoutingUI();
    updateVisualFeedbackUI();
}

export function updateStatusUI() {
    const settings = popupState.settings;
    const active = Boolean(settings.isActive);
    const pausedByUrl = !active && Boolean(settings.urlLock?.pausedByMismatch);
    elements.statusIndicator.classList.toggle('active', active);
    elements.statusIndicator.classList.toggle('paused', pausedByUrl);
    elements.statusText.textContent = active
        ? t('status.active')
        : (pausedByUrl ? t('status.pausedUrl', 'Paused: different page') : t('status.inactive'));
    elements.toggleRefresh.classList.toggle('active', active);
    elements.toggleRefresh.querySelector('.btn-text').textContent = active ? t('timer.stop') : t('timer.start');
    updateNextRefreshUI();
}

/** "Next refresh in 12 s" while active, a short hint otherwise. */
export function updateNextRefreshUI(now = Date.now()) {
    const settings = popupState.settings;
    const nextAt = Number(settings.schedule?.nextRefreshAt);
    if (!settings.isActive) {
        elements.nextRefreshText.textContent = '';
        return;
    }
    if (settings.pendingRefresh || !Number.isFinite(nextAt) || nextAt <= 0) {
        elements.nextRefreshText.textContent = t('timer.refreshing', 'Refreshing...');
        return;
    }
    const seconds = Math.max(0, Math.ceil((nextAt - now) / 1000));
    const label = seconds >= 60
        ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
        : `${seconds} s`;
    elements.nextRefreshText.textContent = `${t('timer.nextRefresh', 'Next refresh in')} ${label}`;
}

export function updateTimerUI() {
    const settings = popupState.settings;
    setIfNotEditing(elements.intervalInput, (el) => { el.value = settings.interval; });
    setIfNotEditing(elements.stochasticMode, (el) => { el.checked = settings.stochastic; });
    elements.stochasticOptions.classList.toggle('visible', Boolean(settings.stochastic));
    setIfNotEditing(elements.minLimit, (el) => { el.value = settings.minLimit; });
    elements.distributionRadios.forEach((radio) => {
        setIfNotEditing(radio, (el) => { el.checked = el.value === settings.distribution; });
    });
    setIfNotEditing(elements.stopOnClick, (el) => { el.checked = Boolean(settings.stopOnClick); });
    setIfNotEditing(elements.stopOnShortcut, (el) => { el.checked = Boolean(settings.stopOnShortcut); });
    setIfNotEditing(elements.stopOnAlert, (el) => { el.checked = Boolean(settings.stopOnAlert); });
    setIfNotEditing(elements.stopShortcutCombo, (el) => { el.value = normalizeStopShortcutCombo(settings.stopShortcutCombo); });
    elements.stopShortcutComboGroup.classList.toggle('hidden', !elements.stopOnShortcut.checked);
    setIfNotEditing(elements.urlLockEnabled, (el) => { el.checked = settings.urlLock?.enabled !== false; });
    setIfNotEditing(elements.urlLockMode, (el) => { el.value = settings.urlLock?.mode || 'exact'; });
    elements.urlLockModeGroup.classList.toggle('hidden', elements.urlLockEnabled.checked === false);
}

function updateNumericUI() {
    const numeric = popupState.settings.contentWatch;
    setIfNotEditing(elements.contentWatchEnabled, (el) => { el.checked = Boolean(numeric.enabled); });
    elements.contentWatchOptions.classList.toggle('visible', Boolean(numeric.enabled));
    setIfNotEditing(elements.cssSelector, (el) => { el.value = numeric.selector || ''; });
    elements.selectedValue.textContent = numeric.selector || t('contentWatch.none');
    elements.currentValue.textContent = numeric.lastValue ?? '--';
    updateNumericCandidateUI(numeric);
    setIfNotEditing(elements.alertMode, (el) => { el.value = numeric.alertMode || 'increase'; });
    setIfNotEditing(elements.thresholdValue, (el) => { el.value = numeric.threshold ?? 0; });
    updateThresholdVisibility();
    setIfNotEditing(elements.numericAlertSound, (el) => { el.value = numeric.alertSound || 'siren'; });
    setIfNotEditing(elements.numericAlertVolume, (el) => setVolumeUI(el, elements.numericAlertVolumeValue, numeric.alertVolume ?? 80));
}

export function updateThresholdVisibility() {
    elements.thresholdGroup.classList.toggle('hidden', !['above', 'below'].includes(elements.alertMode.value));
}

function updateTextUI() {
    const textWatch = popupState.settings.textWatch;
    setIfNotEditing(elements.textWatchEnabled, (el) => { el.checked = Boolean(textWatch.enabled); });
    elements.textWatchOptions.classList.toggle('visible', Boolean(textWatch.enabled));
    setIfNotEditing(elements.textSourceMode, (el) => { el.value = normalizeTextSourceMode(textWatch.sourceMode); });
    setIfNotEditing(elements.textCssSelector, (el) => { el.value = textWatch.selector || ''; });
    elements.textSelectedValue.textContent = textWatch.selector || t('textWatch.none');
    elements.textCurrentPreview.textContent = textWatch.previewText || '--';
    setIfNotEditing(elements.textAlertMode, (el) => { el.value = normalizeTextDetectMode(textWatch.detectMode, textWatch.sourceMode); });
    setIfNotEditing(elements.textKeywordList, (el) => { el.value = (textWatch.keywords || []).join('\n'); });
    setIfNotEditing(elements.textDebugEnabled, (el) => { el.checked = Boolean(textWatch.debugEnabled); });
    setIfNotEditing(elements.textAlertSound, (el) => { el.value = textWatch.alertSound || 'chime'; });
    setIfNotEditing(elements.textAlertVolume, (el) => setVolumeUI(el, elements.textAlertVolumeValue, textWatch.alertVolume ?? 80));
    updateTextSourceControls();
}

function updateNoiseFilterUI() {
    const noiseFilter = popupState.settings.noiseFilter;
    setIfNotEditing(elements.noiseFilterEnabled, (el) => { el.checked = Boolean(noiseFilter.enabled); });
    elements.noiseFilterOptions.classList.toggle('visible', Boolean(noiseFilter.enabled));
    setIfNotEditing(elements.noiseFilterSelector, (el) => { el.value = noiseFilter.selector; });
    setIfNotEditing(elements.noiseFilterKeywords, (el) => { el.value = noiseFilter.keywords.join('\n'); });
}

function updateAlertRoutingUI() {
    const alertRouting = popupState.settings.alertRouting;
    const isShared = (alertRouting.mode || 'shared') === 'shared';
    setIfNotEditing(elements.alertRoutingMode, (el) => { el.value = isShared ? 'shared' : 'separate'; });
    applyAlertRoutingVisibility(isShared);
    setIfNotEditing(elements.sharedAlertSound, (el) => { el.value = alertRouting.sharedSound || 'siren'; });
    setIfNotEditing(elements.sharedAlertVolume, (el) => setVolumeUI(el, elements.sharedAlertVolumeValue, alertRouting.sharedVolume ?? 80));
}

/** Shared routing shows one sound picker, separate routing one per watcher. */
export function applyAlertRoutingVisibility(isShared = elements.alertRoutingMode.value === 'shared') {
    elements.sharedAlertSettings.classList.toggle('hidden', !isShared);
    elements.numericAlertSettings.classList.toggle('hidden', isShared);
    elements.textAlertSettings.classList.toggle('hidden', isShared);
}

export function updateVisualFeedbackUI() {
    setIfNotEditing(elements.alertDuration, (el) => { el.value = popupState.settings.visualFeedback?.alertDuration || '30s'; });
}

function getTextPickerCopy(sourceMode = '') {
    if (normalizeTextSourceMode(sourceMode) === 'elementText') {
        return {
            buttonLabel: t('textWatch.pickElement', 'Click to select element'),
            selectedLabel: t('textWatch.selectedElement', 'Selected element:')
        };
    }

    return {
        buttonLabel: t('textWatch.pickArea', 'Click to select area'),
        selectedLabel: t('textWatch.selectedArea', 'Selected area:')
    };
}

/** Adapts the text watcher controls to the selected source (element, area, page, media). */
export function updateTextSourceControls() {
    const sourceMode = normalizeTextSourceMode(elements.textSourceMode.value);
    const showSelectorControls = isSelectorBasedTextSourceMode(sourceMode);
    const mediaMode = isMediaSourceMode(sourceMode);
    const copy = getTextPickerCopy(sourceMode);
    const areaMediaOption = elements.textSourceMode.querySelector('option[value="areaMedia"]');
    const mediaAddedOption = elements.textAlertMode.querySelector('option[value="mediaAdded"]');
    if (areaMediaOption) {
        areaMediaOption.textContent = t('textWatch.sourceAreaMedia', 'Area media (images/videos)');
    }
    if (mediaAddedOption) {
        mediaAddedOption.textContent = t('textWatch.alertModeMediaAdded', 'Only new images/videos added');
    }
    elements.textSelectorControls.classList.toggle('hidden', !showSelectorControls);
    elements.textKeywordGroup?.classList.toggle('hidden', mediaMode);
    if (elements.textPickerActionText) {
        elements.textPickerActionText.textContent = copy.buttonLabel;
    }
    if (elements.textSelectedLabel) {
        elements.textSelectedLabel.textContent = copy.selectedLabel;
    }
    setIfNotEditing(elements.textAlertMode, (el) => { el.value = normalizeTextDetectMode(el.value, sourceMode); });
}

function clampCandidateIndex(candidateIndex, candidateCount) {
    if (!candidateCount) {
        return 0;
    }

    const parsed = parseInt(candidateIndex, 10);
    if (!Number.isFinite(parsed) || parsed < 0) {
        return candidateCount - 1;
    }

    return Math.min(parsed, candidateCount - 1);
}

function formatNumericCandidate(value) {
    const numericValue = Number(value);
    if (!Number.isFinite(numericValue)) {
        return '--';
    }

    const locale = getUiLocale();
    if (Number.isInteger(numericValue)) {
        return numericValue.toLocaleString(locale);
    }

    return numericValue.toLocaleString(locale, {
        minimumFractionDigits: 0,
        maximumFractionDigits: 2
    });
}

/** Lists every number found in the monitored element and the one in use. */
export function updateNumericCandidateUI(numeric = {}) {
    const candidates = toNumberList(numeric.lastCandidates);
    const hasCandidates = candidates.length > 0;
    const hasMultiple = candidates.length > 1;
    const safeIndex = clampCandidateIndex(numeric.candidateIndex, candidates.length);

    elements.numericCandidateGroup.classList.toggle('hidden', !hasCandidates);
    elements.numericCandidateSelect.innerHTML = '';

    candidates.forEach((value, index) => {
        const option = document.createElement('option');
        option.value = String(index);
        option.textContent = `${index + 1}. ${formatNumericCandidate(value)}`;
        if (index === safeIndex) {
            option.selected = true;
        }
        elements.numericCandidateSelect.appendChild(option);
    });

    elements.numericCandidateSelect.disabled = !hasMultiple;
    if (hasMultiple) {
        elements.numericDetectedNumbers.textContent = `${t('contentWatch.numberCandidatesFound', 'Detected numbers')}: ${candidates.map((value) => formatNumericCandidate(value)).join(', ')}`;
    } else if (hasCandidates) {
        elements.numericDetectedNumbers.textContent = `${t('contentWatch.numberCandidatesSingle', 'Detected number')}: ${formatNumericCandidate(candidates[0])}`;
    } else {
        elements.numericDetectedNumbers.textContent = t('contentWatch.numberCandidatesEmpty', 'Select or test an element to see all detected numbers.');
    }

    popupState.settings.contentWatch.candidateIndex = safeIndex;
}

/** Uses the number chosen in the candidate list as the current value. */
export function syncNumericValueFromSelection() {
    const contentWatch = popupState.settings.contentWatch;
    const candidates = Array.isArray(contentWatch?.lastCandidates)
        ? contentWatch.lastCandidates
        : [];
    const safeIndex = clampCandidateIndex(contentWatch?.candidateIndex, candidates.length);
    contentWatch.candidateIndex = safeIndex;
    contentWatch.lastValue = candidates.length > 0 ? candidates[safeIndex] : contentWatch.lastValue;
    elements.currentValue.textContent = contentWatch.lastValue ?? '--';
}

/** Finite numbers of a list (anything else is dropped). */
export function toNumberList(values) {
    return Array.isArray(values)
        ? values.map((value) => Number(value)).filter((value) => Number.isFinite(value))
        : [];
}

export function parseKeywords(rawValue) {
    return rawValue
        .split(/\r?\n|,/)
        .map((keyword) => keyword.trim())
        .filter(Boolean);
}

/** Reads the whole form as a settings object for the service worker. */
export function getSettingsFromUI() {
    const { settings, tabUrl } = popupState;
    const distribution = Array.from(elements.distributionRadios).find((radio) => radio.checked)?.value || 'uniform';

    return {
        isActive: settings.isActive,
        interval: parseInt(elements.intervalInput.value, 10) || 30,
        stochastic: elements.stochasticMode.checked,
        minLimit: parseInt(elements.minLimit.value, 10) || 5,
        distribution,
        contentWatch: {
            enabled: elements.contentWatchEnabled.checked,
            selector: elements.cssSelector.value.trim(),
            lastValue: settings.contentWatch?.lastValue ?? null,
            candidateIndex: parseInt(elements.numericCandidateSelect.value, 10) || 0,
            lastCandidates: Array.isArray(settings.contentWatch?.lastCandidates) ? settings.contentWatch.lastCandidates : [],
            alertMode: elements.alertMode.value || 'increase',
            threshold: parseInt(elements.thresholdValue.value, 10) || 0,
            alertSound: elements.numericAlertSound.value || 'siren',
            alertVolume: parseInt(elements.numericAlertVolume.value, 10) || 80
        },
        textWatch: {
            enabled: elements.textWatchEnabled.checked,
            selector: elements.textCssSelector.value.trim(),
            sourceMode: normalizeTextSourceMode(elements.textSourceMode.value),
            detectMode: normalizeTextDetectMode(elements.textAlertMode.value, elements.textSourceMode.value),
            keywords: parseKeywords(elements.textKeywordList.value),
            lastMatchedKeywords: settings.textWatch?.lastMatchedKeywords || [],
            debugEnabled: elements.textDebugEnabled.checked,
            previewText: settings.textWatch?.previewText || '',
            alertSound: elements.textAlertSound.value || 'chime',
            alertVolume: parseInt(elements.textAlertVolume.value, 10) || 80
        },
        alertRouting: {
            mode: elements.alertRoutingMode.value || 'shared',
            sharedSound: elements.sharedAlertSound.value || 'siren',
            sharedVolume: parseInt(elements.sharedAlertVolume.value, 10) || 80
        },
        visualFeedback: {
            alertDuration: elements.alertDuration.value || '30s'
        },
        urlLock: {
            enabled: elements.urlLockEnabled.checked,
            mode: elements.urlLockMode.value || 'exact',
            lockedUrl: settings.urlLock?.lockedUrl || tabUrl || ''
        },
        stopOnClick: elements.stopOnClick.checked,
        stopOnShortcut: elements.stopOnShortcut.checked,
        stopShortcutCombo: normalizeStopShortcutCombo(elements.stopShortcutCombo.value),
        stopOnAlert: elements.stopOnAlert.checked,
        noiseFilter: {
            enabled: elements.noiseFilterEnabled.checked,
            selector: elements.noiseFilterSelector.value.trim() || DEFAULT_NOISE_FILTER_SELECTOR,
            keywords: parseKeywords(elements.noiseFilterKeywords.value)
        }
    };
}
