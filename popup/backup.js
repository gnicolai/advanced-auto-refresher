/**
 * Popup: export the current settings to a JSON file and import them back.
 */
import { buildBackup, getBackupFileName, parseBackup } from '../shared/backup.js';
import { elements } from './dom.js';
import { t } from './i18n.js';
import { popupState } from './settings-view.js';

const STATUS_HIDE_DELAY_MS = 4000;
let statusTimer = null;

function showBackupStatus(type, message) {
    clearTimeout(statusTimer);
    elements.backupStatus.textContent = message;
    elements.backupStatus.className = `telegram-status ${type}`;
    statusTimer = setTimeout(() => elements.backupStatus.classList.add('hidden'), STATUS_HIDE_DELAY_MS);
}

async function exportSettings() {
    const stored = await chrome.storage.sync.get(['urlBlacklist', 'urlWhitelist', 'telegramSettings']);
    const backup = buildBackup({
        tabSettings: popupState.settings,
        urlBlacklist: stored.urlBlacklist,
        urlWhitelist: stored.urlWhitelist,
        telegramSettings: stored.telegramSettings,
        extensionVersion: chrome.runtime.getManifest().version
    });

    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = getBackupFileName();
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showBackupStatus('success', t('backup.exported', 'Settings exported.'));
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

async function importSettings(file, { sendToBackground, reload }) {
    let parsed;
    try {
        parsed = parseBackup(await file.text());
    } catch {
        showBackupStatus('error', t('backup.invalid', 'This file is not a valid settings backup.'));
        return;
    }

    const { telegramSettings } = await chrome.storage.sync.get(['telegramSettings']);
    await chrome.storage.sync.set({
        urlBlacklist: parsed.urlBlacklist,
        urlWhitelist: parsed.urlWhitelist,
        telegramSettings: {
            botToken: telegramSettings?.botToken || '',
            enabled: parsed.telegram.enabled,
            chatId: parsed.telegram.chatId || telegramSettings?.chatId || ''
        }
    });

    await sendToBackground('UPDATE_SETTINGS', {
        tabUrl: popupState.tabUrl,
        settings: mergeImportedTabSettings(popupState.settings, parsed.tabSettings)
    });
    await reload();
    showBackupStatus('success', t('backup.imported', 'Settings imported.'));
}

export function setupBackupEvents(context) {
    elements.backupToggle.addEventListener('click', () => {
        elements.backupToggle.closest('.collapsible').classList.toggle('collapsed');
    });
    elements.exportSettings.addEventListener('click', () => {
        exportSettings().catch(() => showBackupStatus('error', t('telegram_statusUnknownError', 'Unknown error')));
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
            await importSettings(file, context);
        }
    });
}
