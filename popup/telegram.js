/**
 * Popup: Telegram bot settings, test message and last delivery status.
 */
import { elements } from './dom.js';
import { getUiLocale, t } from './i18n.js';

export async function loadTelegramSettings() {
    const result = await chrome.storage.sync.get(['telegramSettings']);
    const settings = result.telegramSettings || { enabled: false, botToken: '', chatId: '' };
    elements.telegramEnabled.checked = settings.enabled;
    elements.telegramBotToken.value = settings.botToken || '';
    elements.telegramChatId.value = settings.chatId || '';
    elements.telegramOptions.classList.toggle('hidden', !settings.enabled);
    await loadLastTelegramStatus();
}

async function saveTelegramSettings() {
    await chrome.storage.sync.set({
        telegramSettings: {
            enabled: elements.telegramEnabled.checked,
            botToken: elements.telegramBotToken.value.trim(),
            chatId: elements.telegramChatId.value.trim()
        }
    });
}

async function testTelegramNotification() {
    const botToken = elements.telegramBotToken.value.trim();
    const chatId = elements.telegramChatId.value.trim();

    if (!botToken || !chatId) {
        showTelegramStatus('error', t('telegram_testMissingCredentials', 'Insert Bot Token and Chat ID'));
        return;
    }

    showTelegramStatus('loading', t('telegram_testSending', 'Sending...'));

    try {
        const response = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                chat_id: chatId,
                text: t('telegram_testMessage', 'Auto Refresh & Page Monitor\n\nTelegram test completed successfully.'),
                parse_mode: 'HTML'
            })
        });

        const data = await response.json();
        if (data.ok) {
            showTelegramStatus('success', t('telegram_testSuccess', 'Notification sent successfully'));
        } else {
            showTelegramStatus('error', `Error: ${data.description || t('telegram_statusUnknownError', 'Unknown error')}`);
        }
    } catch (error) {
        showTelegramStatus('error', `${t('telegram_statusNetworkError', 'Network error')}: ${error.message}`);
    }
}

/** Result of the last automatic (alert) message, written by the service worker. */
async function loadLastTelegramStatus() {
    const result = await chrome.storage.local.get(['telegramLastStatus']);
    const status = result.telegramLastStatus;
    const statusEl = document.getElementById('lastNotificationStatus');
    if (!statusEl) return;

    if (!status) {
        statusEl.classList.add('hidden');
        return;
    }

    statusEl.classList.remove('hidden', 'success', 'error');
    statusEl.classList.add(status.success ? 'success' : 'error');
    const date = new Date(status.time).toLocaleString(getUiLocale());
    const prefix = status.success ? 'OK' : 'ERR';
    const text = status.success
        ? (status.message || t(status.messageKey || 'telegram_statusSentSuccessfully', 'Sent successfully'))
        : (status.error || t('telegram_statusFailed', 'Failed'));

    const timeEl = document.createElement('span');
    timeEl.className = 'time';
    timeEl.textContent = date;
    const messageEl = document.createElement('div');
    messageEl.className = 'message';
    messageEl.textContent = `${prefix} ${t('telegram_statusAutomaticLast', 'Last automatic Telegram event')}: ${text}`;
    statusEl.replaceChildren(timeEl, messageEl);
}

function showTelegramStatus(type, message) {
    elements.telegramStatus.textContent = message;
    elements.telegramStatus.className = `telegram-status ${type}`;
    elements.telegramStatus.classList.remove('hidden');

    if (type === 'success') {
        setTimeout(() => {
            elements.telegramStatus.classList.add('hidden');
        }, 3000);
    }
}

export function setupTelegramEvents() {
    elements.telegramEnabled.addEventListener('change', () => {
        elements.telegramOptions.classList.toggle('hidden', !elements.telegramEnabled.checked);
        saveTelegramSettings();
    });
    elements.telegramToggleLabel.addEventListener('click', (event) => event.stopPropagation());
    elements.telegramBotToken.addEventListener('change', saveTelegramSettings);
    elements.telegramChatId.addEventListener('change', saveTelegramSettings);
    elements.testTelegram.addEventListener('click', testTelegramNotification);
}
