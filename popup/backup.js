/**
 * Popup: export the configuration to a JSON file and import it back.
 */
import { BACKUP_SYNC_KEYS, buildBackup, getBackupFileName, parseBackup } from '../shared/backup.js';
import { LANGUAGES } from '../shared/languages.js';
import { elements } from './dom.js';
import { changeLanguage, getCurrentLang, t } from './i18n.js';
import { popupState } from './settings-view.js';

const STATUS_HIDE_DELAY_MS = 4000;
let statusTimer = null;

function showBackupStatus(type, message) {
    clearTimeout(statusTimer);
    elements.backupStatus.textContent = message;
    elements.backupStatus.className = `telegram-status ${type}`;
    statusTimer = setTimeout(() => elements.backupStatus.classList.add('hidden'), STATUS_HIDE_DELAY_MS);
}

async function exportConfiguration() {
    const stored = await chrome.storage.sync.get(BACKUP_SYNC_KEYS);
    const extensionVersion = chrome.runtime.getManifest().version;
    const backup = buildBackup({
        sync: { ...stored, selectedLanguage: stored.selectedLanguage || getCurrentLang() },
        tabSettings: popupState.settings,
        extensionVersion
    });

    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = getBackupFileName(extensionVersion);
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showBackupStatus('success', t('backup.exportSuccess', 'Configuration exported.'));
}

/** Imported monitors keep their last values only when the selector is unchanged. */
function mergeImportedTabSettings(current, imported) {
    const sameNumericSelector = imported.contentWatch.selector === current.contentWatch?.selector;
    const sameTextSelector = imported.textWatch.selector === current.textWatch?.selector;
    return {
        ...imported,
        contentWatch: {
            ...current.contentWatch,
            ...imported.contentWatch,
            ...(sameNumericSelector ? {} : { lastValue: null, lastCandidates: [], candidateIndex: 0 })
        },
        textWatch: {
            ...current.textWatch,
            ...imported.textWatch,
            ...(sameTextSelector ? {} : { previewText: '', lastMatchedKeywords: [] })
        },
        urlLock: {
            ...current.urlLock,
            ...imported.urlLock
        }
    };
}

async function importConfiguration(file, { sendToBackground, reload }) {
    let parsed;
    try {
        parsed = parseBackup(await file.text(), { languages: LANGUAGES, fallbackLanguage: getCurrentLang() });
    } catch (error) {
        showBackupStatus('error', `${t('backup.importError', 'Import failed')}: ${t('backup.invalidFile', 'Invalid backup file.')}`);
        return;
    }

    const confirmed = window.confirm(t(
        'backup.confirmImport',
        'Import this configuration? Current presets, URL lists, Telegram settings, language, and general settings will be overwritten.'
    ));
    if (!confirmed) {
        showBackupStatus('error', t('backup.importCancelled', 'Import cancelled.'));
        return;
    }

    try {
        await chrome.storage.sync.set(parsed.sync);
        if (parsed.sync.selectedLanguage !== getCurrentLang()) {
            await changeLanguage(parsed.sync.selectedLanguage);
        }
        if (parsed.tabSettings) {
            await sendToBackground('UPDATE_SETTINGS', {
                tabUrl: popupState.tabUrl,
                settings: mergeImportedTabSettings(popupState.settings, parsed.tabSettings)
            });
        }
        await reload();
        showBackupStatus('success', t('backup.importSuccess', 'Configuration imported.'));
    } catch (error) {
        showBackupStatus('error', `${t('backup.importError', 'Import failed')}: ${error.message}`);
    }
}

export function setupBackupEvents(context) {
    elements.backupToggle.addEventListener('click', () => {
        elements.backupToggle.closest('.collapsible').classList.toggle('collapsed');
    });
    elements.exportSettings.addEventListener('click', () => {
        exportConfiguration().catch((error) => {
            showBackupStatus('error', `${t('backup.exportError', 'Export failed')}: ${error.message}`);
        });
    });
    elements.importSettings.addEventListener('click', () => {
        if (popupState.openedInTab) {
            elements.importFile.click();
            return;
        }
        // A file picker can close the extension popup: continue in a tab.
        chrome.tabs.create({ url: chrome.runtime.getURL(`popup/popup.html?tabId=${popupState.tabId}&import=1`) });
        window.close();
    });
    if (new URLSearchParams(location.search).has('import')) {
        elements.backupToggle.closest('.collapsible').classList.remove('collapsed');
        elements.backupToggle.scrollIntoView({ block: 'center' });
    }
    elements.importFile.addEventListener('change', async () => {
        const [file] = elements.importFile.files;
        elements.importFile.value = '';
        if (file) {
            await importConfiguration(file, context);
        }
    });
}
