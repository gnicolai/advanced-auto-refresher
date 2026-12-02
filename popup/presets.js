/**
 * Popup: saved presets (general settings, noise filter keyword lists and
 * Telegram profiles), stored in chrome.storage.sync.
 */
import {
    applyGeneralPresetData,
    applyKeywordPresetData,
    createPreset,
    getGeneralPresetData,
    getKeywordPresetData,
    normalizePresetLibrary,
    PRESET_LIBRARY_KEY
} from '../shared/presets.js';
import { elements } from './dom.js';
import { getUiLocale, t } from './i18n.js';
import { getSettingsFromUI, popupState, updateUI } from './settings-view.js';

const STATUS_HIDE_DELAY_MS = 2500;

let presetLibrary = normalizePresetLibrary();

function byId(id) {
    return document.getElementById(id);
}

/**
 * Each preset kind: its storage collection, empty label and how to read
 * the current values / apply a saved preset.
 */
function getPresetKinds({ saveSettings, loadTelegramSettings }) {
    return {
        general: {
            collection: 'generalSettings',
            emptyLabel: () => t('presets.emptyGeneral', 'No general presets saved'),
            fallbackName: () => t('presets.generalFallback', 'General preset'),
            read: () => getGeneralPresetData(getSettingsFromUI()),
            async apply(data) {
                popupState.settings = applyGeneralPresetData({ ...popupState.settings, ...getSettingsFromUI() }, data);
                updateUI();
                await saveSettings();
            }
        },
        keyword: {
            collection: 'keywordLists',
            emptyLabel: () => t('presets.emptyKeyword', 'No keyword lists saved'),
            fallbackName: () => t('presets.keywordFallback', 'Keyword list'),
            read() {
                const data = getKeywordPresetData(getSettingsFromUI().noiseFilter);
                if (!data.keywords.length) {
                    throw new Error(t('presets.keywordMissing', 'Add at least one keyword first.'));
                }
                return data;
            },
            async apply(data) {
                popupState.settings.noiseFilter = applyKeywordPresetData(popupState.settings.noiseFilter, data);
                updateUI();
                await saveSettings();
            }
        },
        telegram: {
            collection: 'telegramProfiles',
            emptyLabel: () => t('presets.emptyTelegram', 'No Telegram profiles saved'),
            fallbackName: () => t('presets.telegramFallback', 'Telegram profile'),
            read() {
                const botToken = elements.telegramBotToken.value.trim();
                const chatId = elements.telegramChatId.value.trim();
                if (!botToken || !chatId) {
                    throw new Error(t('telegram_testMissingCredentials', 'Insert Bot Token and Chat ID'));
                }
                return { enabled: elements.telegramEnabled.checked, botToken, chatId };
            },
            async apply(data) {
                await chrome.storage.sync.set({
                    telegramSettings: {
                        enabled: Boolean(data.enabled),
                        botToken: String(data.botToken || ''),
                        chatId: String(data.chatId || '')
                    }
                });
                await loadTelegramSettings();
            }
        }
    };
}

function showStatus(kind, type, message) {
    const status = byId(`${kind}PresetStatus`);
    clearTimeout(status.hideTimer);
    status.textContent = message;
    status.className = `telegram-status ${type}`;
    status.hideTimer = setTimeout(() => status.classList.add('hidden'), STATUS_HIDE_DELAY_MS);
}

function renderSelect(kind, config, selectedId = '') {
    const select = byId(`${kind}PresetSelect`);
    const empty = document.createElement('option');
    empty.value = '';
    empty.textContent = config.emptyLabel();
    const options = presetLibrary[config.collection].map((preset) => {
        const option = document.createElement('option');
        option.value = preset.id;
        option.textContent = preset.name;
        return option;
    });
    select.replaceChildren(empty, ...options);
    select.value = selectedId;
}

export async function loadPresetLibrary() {
    const result = await chrome.storage.sync.get([PRESET_LIBRARY_KEY]);
    presetLibrary = normalizePresetLibrary(result[PRESET_LIBRARY_KEY]);
}

async function storePresetLibrary() {
    presetLibrary = normalizePresetLibrary(presetLibrary);
    await chrome.storage.sync.set({ [PRESET_LIBRARY_KEY]: presetLibrary });
}

function getSelectedPreset(kind, config) {
    const id = byId(`${kind}PresetSelect`).value;
    return presetLibrary[config.collection].find((preset) => preset.id === id) || null;
}

let kinds = {};

export function renderPresetControls() {
    Object.entries(kinds).forEach(([kind, config]) => {
        renderSelect(kind, config, byId(`${kind}PresetSelect`).value);
    });
}

async function savePreset(kind, config) {
    let data;
    try {
        data = config.read();
    } catch (error) {
        showStatus(kind, 'error', error.message);
        return;
    }

    const nameInput = byId(`${kind}PresetName`);
    const name = nameInput.value.trim() || `${config.fallbackName()} ${new Date().toLocaleString(getUiLocale())}`;
    const preset = createPreset(name, data);
    presetLibrary[config.collection] = [...presetLibrary[config.collection], preset];
    await storePresetLibrary();
    renderSelect(kind, config, preset.id);
    nameInput.value = '';
    showStatus(kind, 'success', t('presets.saved', 'Preset saved.'));
}

async function loadPreset(kind, config) {
    const preset = getSelectedPreset(kind, config);
    if (!preset) {
        showStatus(kind, 'error', t('presets.selectFirst', 'Select a preset first.'));
        return;
    }

    await config.apply(preset.data || {});
    showStatus(kind, 'success', t('presets.loaded', 'Preset loaded.'));
}

async function deletePreset(kind, config) {
    const preset = getSelectedPreset(kind, config);
    if (!preset) {
        showStatus(kind, 'error', t('presets.selectFirst', 'Select a preset first.'));
        return;
    }

    presetLibrary[config.collection] = presetLibrary[config.collection].filter((item) => item.id !== preset.id);
    await storePresetLibrary();
    renderSelect(kind, config);
    showStatus(kind, 'success', t('presets.deleted', 'Preset deleted.'));
}

export async function setupPresets(context) {
    kinds = getPresetKinds(context);
    await loadPresetLibrary();

    Object.entries(kinds).forEach(([kind, config]) => {
        const suffix = `${kind.charAt(0).toUpperCase()}${kind.slice(1)}Preset`;
        byId(`save${suffix}`).addEventListener('click', () => savePreset(kind, config));
        byId(`load${suffix}`).addEventListener('click', () => loadPreset(kind, config));
        byId(`delete${suffix}`).addEventListener('click', () => deletePreset(kind, config));
        renderSelect(kind, config);
    });

    elements.generalPresetToggle.addEventListener('click', () => {
        elements.generalPresetToggle.closest('.collapsible').classList.toggle('collapsed');
    });

    // Other popups or an import can change the library.
    chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'sync') {
            return;
        }
        if (changes[PRESET_LIBRARY_KEY]) {
            presetLibrary = normalizePresetLibrary(changes[PRESET_LIBRARY_KEY].newValue);
        }
        if (changes[PRESET_LIBRARY_KEY] || changes.selectedLanguage) {
            renderPresetControls();
        }
    });
}
