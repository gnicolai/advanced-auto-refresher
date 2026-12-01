/**
 * Auto Refresh & Page Monitor with Telegram Alerts - Popup Script
 * Handles UI interactions and communication with background service worker.
 *
 *   dom.js            element references
 *   settings-view.js  settings <-> form rendering
 *   url-lists.js      blacklist / whitelist
 *   telegram.js       Telegram configuration
 *   presets.js        saved presets (general, keyword lists, Telegram)
 *   backup.js         configuration export / import
 *   i18n.js           runtime language switching
 */
import '../shared/modes.js';
import { normalizeSettings } from '../shared/settings.js';
import { elements } from './dom.js';
import * as i18n from './i18n.js';
import {
    applyAlertRoutingVisibility,
    bindVolumeLabel,
    getSettingsFromUI,
    popupState,
    syncNumericValueFromSelection,
    toNumberList,
    updateNumericCandidateUI,
    updateStatusUI,
    updateTextSourceControls,
    updateThresholdVisibility,
    updateNextRefreshUI,
    updateTimerUI,
    updateUI,
    updateVisualFeedbackUI
} from './settings-view.js';
import { setupBackupEvents } from './backup.js';
import { loadPresetLibrary, renderPresetControls, setupPresets } from './presets.js';
import { loadTelegramSettings, setupTelegramEvents } from './telegram.js';
import { loadUrlLists, setupUrlListEvents } from './url-lists.js';

const { normalizeStopShortcutCombo, normalizeTextSourceMode } = globalThis.AARModes;

const STATE_POLL_INTERVAL_MS = 1500;
const COUNTDOWN_TICK_MS = 1000;
const TOGGLE_COMMAND = 'toggle-refresh';
const SAVE_DEBOUNCE_MS = 300;

let refreshStatePoll = null;
let saveSettingsDebounce = null;

async function init() {
    try {
        await i18n.init();
        i18n.createLanguageSelector(document.getElementById('languageSelector'));
    } catch (error) {
        console.error('i18n initialization failed:', error);
    }

    // The popup page can also be opened in a normal tab for a given target tab
    // (used by the import, because a file picker may close the popup).
    const targetTabId = Number(new URLSearchParams(location.search).get('tabId'));
    const tab = targetTabId
        ? await chrome.tabs.get(targetTabId)
        : (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
    popupState.tabId = tab.id;
    popupState.tabUrl = tab.url;
    popupState.openedInTab = Boolean(targetTabId);
    document.body.classList.toggle('in-tab', popupState.openedInTab);

    await loadTabSettings();
    setupEventListeners();
    await setupPresets({ saveSettings, loadTelegramSettings });
    await loadUrlLists();
    await loadTelegramSettings();
    updateUI();
    startStatePolling();
    window.setInterval(() => updateNextRefreshUI(), COUNTDOWN_TICK_MS);
    await showCommandShortcut();

    const versionEl = document.getElementById('versionText');
    if (versionEl) {
        versionEl.textContent = `v${chrome.runtime.getManifest().version}`;
    }
}

function sendToBackground(type, payload = {}) {
    return chrome.runtime.sendMessage({ type, tabId: popupState.tabId, ...payload });
}

function sendToPage(message) {
    return chrome.tabs.sendMessage(popupState.tabId, message);
}

/** Shows the global start/stop shortcut (users can change it in Chrome). */
async function showCommandShortcut() {
    try {
        const commands = await chrome.commands.getAll();
        const shortcut = commands.find((command) => command.name === TOGGLE_COMMAND)?.shortcut;
        elements.commandShortcut.textContent = shortcut || i18n.t('command.notSet', 'not set');
    } catch {
        elements.commandHint.classList.add('hidden');
    }
}

async function loadTabSettings() {
    const response = await sendToBackground('GET_TAB_SETTINGS');
    popupState.settings = normalizeSettings(response || {}, response?.tabUrl || '');
}

// ─── Settings persistence ──────────────────────────────────

// Writes to the service worker run one after the other: a debounced save
// still in flight must not overwrite a later Start/Stop (or the reverse).
let writeQueue = Promise.resolve();

function enqueueWrite(task) {
    const run = writeQueue.then(task, task);
    writeQueue = run.catch(() => { });
    return run;
}

function saveSettings() {
    return enqueueWrite(async () => {
        const settings = getSettingsFromUI();
        popupState.settings = {
            ...popupState.settings,
            ...settings
        };

        await sendToBackground('UPDATE_SETTINGS', { tabUrl: popupState.tabUrl, settings });
    });
}

function flushPendingSave() {
    if (saveSettingsDebounce) {
        clearTimeout(saveSettingsDebounce);
        saveSettingsDebounce = null;
        saveSettings().catch(() => { });
    }
}

function scheduleSaveSettings() {
    if (saveSettingsDebounce) {
        clearTimeout(saveSettingsDebounce);
    }

    saveSettingsDebounce = window.setTimeout(() => {
        saveSettingsDebounce = null;
        saveSettings().catch(() => { });
    }, SAVE_DEBOUNCE_MS);
}

async function toggleRefresh() {
    flushPendingSave();
    popupState.settings.isActive = !popupState.settings.isActive;
    updateUI();
    await enqueueWrite(() => sendToBackground('TOGGLE_REFRESH', { tabUrl: popupState.tabUrl, settings: getSettingsFromUI() }));
}

/**
 * The service worker changes the state on its own (refresh results, pauses
 * from the page), so the popup polls it while open.
 */
function startStatePolling() {
    if (refreshStatePoll) {
        clearInterval(refreshStatePoll);
    }

    refreshStatePoll = window.setInterval(async () => {
        if (!popupState.tabId) {
            return;
        }

        try {
            const response = await sendToBackground('GET_TAB_SETTINGS');
            if (!response) {
                return;
            }

            applyPolledState(response);
            updateStatusUI();
            updateTimerUI();
            updateNumericCandidateUI(popupState.settings.contentWatch);
            elements.currentValue.textContent = popupState.settings.contentWatch.lastValue ?? '--';
            elements.textCurrentPreview.textContent = popupState.settings.textWatch.previewText || '--';
            updateVisualFeedbackUI();
        } catch {
            // Ignore transient popup polling errors.
        }
    }, STATE_POLL_INTERVAL_MS);
}

/** Merges the fields the service worker may have changed into the popup state. */
function applyPolledState(response) {
    const settings = popupState.settings;
    settings.isActive = Boolean(response.isActive);
    if (response.contentWatch) {
        settings.contentWatch = {
            ...settings.contentWatch,
            lastValue: response.contentWatch.lastValue ?? settings.contentWatch.lastValue,
            candidateIndex: Number.isFinite(Number(response.contentWatch.candidateIndex))
                ? Number(response.contentWatch.candidateIndex)
                : settings.contentWatch.candidateIndex,
            lastCandidates: Array.isArray(response.contentWatch.lastCandidates)
                ? toNumberList(response.contentWatch.lastCandidates)
                : settings.contentWatch.lastCandidates
        };
    }
    if (response.textWatch) {
        settings.textWatch = {
            ...settings.textWatch,
            previewText: response.textWatch.previewText ?? settings.textWatch.previewText
        };
    }
    if (response.visualFeedback) {
        settings.visualFeedback = {
            ...settings.visualFeedback,
            ...response.visualFeedback
        };
    }
    if ('stopOnClick' in response) {
        settings.stopOnClick = Boolean(response.stopOnClick);
    }
    if ('stopOnShortcut' in response) {
        settings.stopOnShortcut = Boolean(response.stopOnShortcut);
    }
    if ('stopOnAlert' in response) {
        settings.stopOnAlert = Boolean(response.stopOnAlert);
    }
    settings.pendingRefresh = response.pendingRefresh || null;
    if (response.schedule) {
        settings.schedule = {
            ...settings.schedule,
            ...response.schedule
        };
    }
    if ('stopShortcutCombo' in response) {
        settings.stopShortcutCombo = normalizeStopShortcutCombo(response.stopShortcutCombo);
    }
    if (response.urlLock) {
        settings.urlLock = {
            ...settings.urlLock,
            ...response.urlLock
        };
    }
}

// ─── Element picker / selector test ────────────────────────

function getPickerSourceMode(watchType) {
    return watchType === 'text' ? normalizeTextSourceMode(elements.textSourceMode.value) : 'elementText';
}

function toggleSelectorMode(watchType, mode) {
    const isText = watchType === 'text';
    const pickerBtn = isText ? elements.textPickerModeBtn : elements.pickerModeBtn;
    const advancedBtn = isText ? elements.textAdvancedModeBtn : elements.advancedModeBtn;
    const pickerMode = isText ? elements.textPickerMode : elements.pickerMode;
    const advancedMode = isText ? elements.textAdvancedMode : elements.advancedMode;

    const showPicker = mode === 'picker';
    pickerBtn.classList.toggle('active', showPicker);
    advancedBtn.classList.toggle('active', !showPicker);
    pickerMode.classList.toggle('hidden', !showPicker);
    advancedMode.classList.toggle('hidden', showPicker);
}

async function startElementPicker(watchType) {
    await sendToPage({
        type: 'START_PICKER',
        watchType,
        sourceMode: getPickerSourceMode(watchType)
    });
    // The popup must close so the user can click in the page.
    window.close();
}

function showSelectorTestError(watchType) {
    const target = watchType === 'text' ? elements.textCurrentPreview : elements.currentValue;
    target.textContent = i18n.t('contentWatch.error');
}

async function testCssSelector(watchType) {
    const selector = watchType === 'text' ? elements.textCssSelector.value.trim() : elements.cssSelector.value.trim();
    if (!selector) return;

    try {
        const response = await sendToPage({
            type: 'TEST_SELECTOR',
            selector,
            sourceMode: getPickerSourceMode(watchType)
        });

        if (!response.success) {
            showSelectorTestError(watchType);
            return;
        }

        const settings = popupState.settings;
        if (watchType === 'text') {
            const preview = response.value || '--';
            elements.textCurrentPreview.textContent = preview;
            settings.textWatch.previewText = preview;
        } else {
            settings.contentWatch.lastCandidates = toNumberList(response.numericCandidates);
            settings.contentWatch.candidateIndex = Number.isFinite(Number(response.selectedCandidateIndex))
                ? Number(response.selectedCandidateIndex)
                : 0;
            elements.currentValue.textContent = response.numericValue ?? '--';
            settings.contentWatch.lastValue = response.numericValue ?? null;
            updateNumericCandidateUI(settings.contentWatch);
        }
        await saveSettings();
    } catch (error) {
        showSelectorTestError(watchType);
    }
}

/** The in-page picker reported a new selector. */
function handleSelectorUpdated(message) {
    const settings = popupState.settings;
    if (message.watchType === 'text') {
        settings.textWatch = {
            ...settings.textWatch,
            enabled: true,
            selector: message.selector,
            previewText: message.previewText || settings.textWatch.previewText || ''
        };
        elements.textSelectedValue.textContent = message.selector;
        elements.textCssSelector.value = message.selector;
        if (message.previewText) {
            elements.textCurrentPreview.textContent = message.previewText;
        }
    } else {
        settings.contentWatch = {
            ...settings.contentWatch,
            enabled: true,
            selector: message.selector,
            lastValue: message.value,
            candidateIndex: Number.isFinite(Number(message.candidateIndex)) ? Number(message.candidateIndex) : 0,
            lastCandidates: toNumberList(message.candidates)
        };
        elements.selectedValue.textContent = message.selector;
        elements.cssSelector.value = message.selector;
        elements.currentValue.textContent = message.value ?? '--';
    }

    updateUI();
}

// ─── Sounds / alert overlay ────────────────────────────────

async function previewSound(soundType, volume) {
    await chrome.runtime.sendMessage({
        type: 'PREVIEW_SOUND',
        soundType: soundType || 'siren',
        volume: (parseInt(volume, 10) || 80) / 100
    });
}

function showAlertOverlay(message) {
    if (message) {
        elements.alertMessage.textContent = message;
    }
    elements.alertOverlay.classList.remove('hidden');
}

async function stopAlert() {
    elements.alertOverlay.classList.add('hidden');
    await chrome.runtime.sendMessage({ type: 'STOP_ALERT' });
}

// ─── Event wiring ──────────────────────────────────────────

/** Save on `change`, and debounced while typing when `live` is set. */
function saveOnChange(element, { live = false } = {}) {
    element.addEventListener('change', saveSettings);
    if (live) {
        element.addEventListener('input', scheduleSaveSettings);
    }
}

/** Checkbox that shows/hides a dependent block before saving. */
function bindToggle(checkbox, target, className) {
    checkbox.addEventListener('change', () => {
        target.classList.toggle(className, className === 'hidden' ? !checkbox.checked : checkbox.checked);
        saveSettings();
    });
}

function setupTimerEvents() {
    elements.toggleRefresh.addEventListener('click', toggleRefresh);
    saveOnChange(elements.intervalInput, { live: true });
    bindToggle(elements.stochasticMode, elements.stochasticOptions, 'visible');
    saveOnChange(elements.minLimit, { live: true });
    elements.distributionRadios.forEach((radio) => radio.addEventListener('change', saveSettings));
}

function setupSoundEvents() {
    elements.alertRoutingMode.addEventListener('change', () => {
        applyAlertRoutingVisibility();
        saveSettings();
    });

    const soundControls = [
        [elements.sharedAlertSound, elements.sharedAlertVolume, elements.sharedAlertVolumeValue, elements.previewSharedSound],
        [elements.numericAlertSound, elements.numericAlertVolume, elements.numericAlertVolumeValue, elements.previewNumericSound],
        [elements.textAlertSound, elements.textAlertVolume, elements.textAlertVolumeValue, elements.previewTextSound]
    ];
    soundControls.forEach(([sound, volume, volumeLabel, previewButton]) => {
        saveOnChange(sound);
        bindVolumeLabel(volume, volumeLabel);
        saveOnChange(volume);
        previewButton.addEventListener('click', () => previewSound(sound.value, volume.value));
    });
}

function setupNumericWatchEvents() {
    bindToggle(elements.contentWatchEnabled, elements.contentWatchOptions, 'visible');
    elements.pickerModeBtn.addEventListener('click', () => toggleSelectorMode('numeric', 'picker'));
    elements.advancedModeBtn.addEventListener('click', () => toggleSelectorMode('numeric', 'advanced'));
    elements.startPicker.addEventListener('click', () => startElementPicker('numeric'));
    elements.testSelector.addEventListener('click', () => testCssSelector('numeric'));
    saveOnChange(elements.cssSelector);
    elements.numericCandidateSelect.addEventListener('change', async () => {
        const selectedIndex = parseInt(elements.numericCandidateSelect.value, 10);
        popupState.settings.contentWatch.candidateIndex = Number.isFinite(selectedIndex) ? selectedIndex : 0;
        syncNumericValueFromSelection();
        await saveSettings();
    });
    elements.alertMode.addEventListener('change', () => {
        updateThresholdVisibility();
        saveSettings();
    });
    saveOnChange(elements.thresholdValue, { live: true });
}

function setupTextWatchEvents() {
    bindToggle(elements.textWatchEnabled, elements.textWatchOptions, 'visible');
    elements.textSourceMode.addEventListener('change', () => {
        updateTextSourceControls();
        if (elements.textSelectedValue.textContent === i18n.t('textWatch.none')) {
            elements.textCurrentPreview.textContent = '--';
        }
        saveSettings();
    });
    elements.textPickerModeBtn.addEventListener('click', () => toggleSelectorMode('text', 'picker'));
    elements.textAdvancedModeBtn.addEventListener('click', () => toggleSelectorMode('text', 'advanced'));
    elements.textStartPicker.addEventListener('click', () => startElementPicker('text'));
    elements.textTestSelector.addEventListener('click', () => testCssSelector('text'));
    saveOnChange(elements.textCssSelector);
    saveOnChange(elements.textAlertMode);
    saveOnChange(elements.textKeywordList, { live: true });
    saveOnChange(elements.textDebugEnabled);
    saveOnChange(elements.alertDuration);
}

function setupNoiseFilterEvents() {
    bindToggle(elements.noiseFilterEnabled, elements.noiseFilterOptions, 'visible');
    saveOnChange(elements.noiseFilterSelector, { live: true });
    saveOnChange(elements.noiseFilterKeywords, { live: true });
}

/** Opens the dashboard, or focuses it when it is already open. */
async function openDashboard() {
    const dashboardUrl = chrome.runtime.getURL('dashboard/dashboard.html');
    const tabs = await chrome.tabs.query({});
    const existingTab = tabs.find((tab) => tab.url === dashboardUrl);
    if (existingTab?.id) {
        await chrome.tabs.update(existingTab.id, { active: true });
        await chrome.windows.update(existingTab.windowId, { focused: true }).catch(() => { });
    } else {
        await chrome.tabs.create({ url: dashboardUrl });
    }
    if (!popupState.openedInTab) {
        window.close();
    }
}

function setupPageControlEvents() {
    saveOnChange(elements.stopOnClick);
    saveOnChange(elements.stopOnAlert);
    bindToggle(elements.stopOnShortcut, elements.stopShortcutComboGroup, 'hidden');
    saveOnChange(elements.stopShortcutCombo);
    bindToggle(elements.urlLockEnabled, elements.urlLockModeGroup, 'hidden');
    saveOnChange(elements.urlLockMode);
}

function setupRuntimeMessages() {
    chrome.runtime.onMessage.addListener((message) => {
        if (message.type === 'ALERT_TRIGGERED') {
            showAlertOverlay(message.message);
        }

        if (message.type === 'SELECTOR_UPDATED' && message.tabId === popupState.tabId) {
            handleSelectorUpdated(message);
        }

        if (message.type === 'TIMER_PAUSED' && message.tabId === popupState.tabId) {
            popupState.settings.isActive = false;
            updateUI();
        }
    });
}

function setupEventListeners() {
    setupTimerEvents();
    setupSoundEvents();
    setupNumericWatchEvents();
    setupTextWatchEvents();
    setupNoiseFilterEvents();
    setupPageControlEvents();
    setupUrlListEvents();
    setupTelegramEvents();
    setupBackupEvents({
        sendToBackground,
        async reload() {
            await loadTabSettings();
            updateUI();
            await loadUrlLists();
            await loadTelegramSettings();
            await loadPresetLibrary();
            renderPresetControls();
        }
    });
    elements.openDashboard.addEventListener('click', () => {
        openDashboard().catch(() => { });
    });
    elements.editShortcut.addEventListener('click', () => {
        chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
    });
    elements.stopAlert.addEventListener('click', stopAlert);
    setupRuntimeMessages();
}

init();
