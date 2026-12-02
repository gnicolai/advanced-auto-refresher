/**
 * Alert outputs: alert sounds (offscreen document), desktop notifications
 * and Telegram messages.
 */
import '../shared/modes.js';
import { recordEvent } from './event-log.js';
import { getRuntimeI18nContext } from './i18n.js';

const { getTextSourceLabel } = globalThis.AARModes;

const NOTIFICATION_ID_PREFIX = 'aar_alert_';
const NOTIFICATION_ICON_URL = 'assets/icon128.png';
const OFFSCREEN_DOCUMENT_URL = 'offscreen/offscreen.html';
const TELEGRAM_API_BASE = 'https://api.telegram.org';

// notificationId -> { tabId, selector, keywords } to jump to on click.
const notificationTargets = new Map();

// ─── Sounds ────────────────────────────────────────────────

export async function playAlertSound(soundType = 'siren', volume = 0.8, { interrupt = false } = {}) {
    await sendOffscreenPlaybackMessage({
        type: 'PLAY_AUDIO',
        target: 'offscreen',
        soundType,
        volume,
        interrupt
    });
}

export async function playAlertSequence(sequence = [], { interrupt = false } = {}) {
    const normalizedSequence = Array.isArray(sequence)
        ? sequence.filter((entry) => entry?.soundType).map((entry) => ({
            soundType: entry.soundType,
            volume: entry.volume ?? 0.8
        }))
        : [];

    if (!normalizedSequence.length) {
        return;
    }

    await sendOffscreenPlaybackMessage({
        type: 'PLAY_AUDIO_SEQUENCE',
        target: 'offscreen',
        sequence: normalizedSequence,
        interrupt
    });
}

export function stopAlertSound() {
    chrome.runtime.sendMessage({
        type: 'STOP_AUDIO',
        target: 'offscreen'
    }).catch(() => { });
}

async function sendOffscreenPlaybackMessage(message) {
    try {
        const existingContexts = await chrome.runtime.getContexts({
            contextTypes: ['OFFSCREEN_DOCUMENT']
        });

        if (existingContexts.length > 0) {
            chrome.runtime.sendMessage(message).catch(() => { });
            return;
        }

        await chrome.offscreen.createDocument({
            url: OFFSCREEN_DOCUMENT_URL,
            reasons: ['AUDIO_PLAYBACK'],
            justification: 'Playing alert sound for content and keyword change detection'
        });

        // Give the freshly created document time to register its listener.
        setTimeout(() => {
            chrome.runtime.sendMessage(message).catch(() => { });
        }, 100);
    } catch (error) {
        console.error('Failed to create offscreen document:', error);
    }
}

// ─── Desktop notifications ─────────────────────────────────

export async function createBrowserNotification(title, message, target = null) {
    const notificationId = `${NOTIFICATION_ID_PREFIX}${Date.now()}`;
    if (target?.tabId) {
        notificationTargets.set(notificationId, target);
    }
    await chrome.notifications.create(notificationId, {
        type: 'basic',
        iconUrl: NOTIFICATION_ICON_URL,
        title,
        message
    });
}

/** Focuses the alerting tab and scrolls to the changed element/keywords. */
export async function handleNotificationClicked(notificationId) {
    const target = notificationTargets.get(notificationId);
    if (!target?.tabId) {
        return;
    }

    const tab = await chrome.tabs.get(target.tabId).catch(() => null);
    if (!tab) {
        notificationTargets.delete(notificationId);
        return;
    }

    await chrome.tabs.update(target.tabId, { active: true }).catch(() => { });

    if (target.selector) {
        await chrome.tabs.sendMessage(target.tabId, {
            type: 'JUMP_TO_SELECTOR',
            selector: target.selector
        }).catch(() => { });
    } else if (Array.isArray(target.keywords) && target.keywords.length > 0) {
        await chrome.tabs.sendMessage(target.tabId, {
            type: 'JUMP_TO_KEYWORDS',
            keywords: target.keywords
        }).catch(() => { });
    }

    notificationTargets.delete(notificationId);
    chrome.notifications.clear(notificationId).catch(() => { });
}

export function handleNotificationClosed(notificationId) {
    notificationTargets.delete(notificationId);
}

// ─── Telegram ──────────────────────────────────────────────

function escapeTelegramHtml(unsafe) {
    if (!unsafe && unsafe !== 0) {
        return unsafe;
    }

    return String(unsafe)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

function truncate(str, n) {
    return (str && str.length > n) ? str.substring(0, n - 1) + '...' : str;
}

/** The title names what triggered the alert: the number, the text, or both. */
function getTelegramTitle(evaluation, t) {
    if (evaluation.textTriggered && evaluation.numericTriggered) {
        return t('telegram_messageTitleBoth', 'Alert: monitored value and text changed!');
    }
    if (evaluation.textTriggered) {
        return t('telegram_messageTitleText', 'Alert: monitored text changed!');
    }
    return t('telegram_messageTitle', 'Alert: monitored value changed!');
}

/**
 * Builds the HTML (Telegram flavour) alert message.
 * @param {{ url: string, evaluation: object, state: object, postSnapshot: object, i18n: object, date?: Date }} params
 */
export function buildTelegramMessage({ url, evaluation, state, postSnapshot, i18n, date = new Date() }) {
    const t = (key, fallback) => escapeTelegramHtml(i18n.t(key, fallback));
    const safeOld = escapeTelegramHtml(truncate(evaluation.numericOldValue, 1000));
    const safeNew = escapeTelegramHtml(truncate(evaluation.numericNewValue, 1000));
    const safeUrl = escapeTelegramHtml(url);
    const formattedTime = escapeTelegramHtml(date.toLocaleString(i18n.locale || 'en'));

    const title = `🔔 <b>${getTelegramTitle(evaluation, t)}</b>`;
    const valueLine = `📊 <b>${t('telegram_messageValue', 'Value')}:</b> ${safeOld || 'N/A'} → ${safeNew || 'N/A'}`;
    const urlLine = `🔗 <b>${t('telegram_messageUrl', 'URL')}:</b> ${safeUrl || t('telegram_messageUnknownUrl', 'Unknown')}`;
    const timeLine = `⏰ <b>${t('telegram_messageTime', 'Time')}:</b> ${formattedTime}`;
    const footer = `<i>${t('appName', 'Auto Refresh & Page Monitor with Telegram Alerts')}</i>`;

    if (!evaluation.textTriggered) {
        return `${title}\n\n${valueLine}\n${urlLine}\n${timeLine}\n\n${footer}`;
    }

    const parts = [title];

    if (evaluation.numericTriggered) {
        parts.push(valueLine);
    }

    const previewValue = evaluation.textPreview
        || postSnapshot?.text?.previewText
        || postSnapshot?.text?.debugText
        || '';
    const previewText = escapeTelegramHtml(truncate(previewValue, 500))
        || t('textWatch_debugEmpty', 'No captured content available.');
    const sourceValue = escapeTelegramHtml(getTextSourceLabel(evaluation.textSourceMode || state?.textWatch?.sourceMode, i18n.t));

    parts.push(`📝 <b>${t('textWatch_debugPreview', 'Preview')}:</b> ${previewText}`);
    parts.push(`📍 <b>${t('textWatch_debugSource', 'Source')}:</b> ${sourceValue}`);

    if (Array.isArray(evaluation.matchedKeywords) && evaluation.matchedKeywords.length > 0) {
        parts.push(`🏷️ <b>${t('notification_keywordsFound', 'Keywords found:')}</b> ${escapeTelegramHtml(evaluation.matchedKeywords.join(', '))}`);
    }

    parts.push(urlLine);
    parts.push(timeLine);
    parts.push(footer);

    return parts.join('\n\n');
}

/** POSTs a message to the Telegram Bot API and returns the parsed reply. */
export async function postTelegramMessage(botToken, chatId, text) {
    const response = await fetch(`${TELEGRAM_API_BASE}/bot${botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            chat_id: chatId,
            text,
            parse_mode: 'HTML'
        })
    });

    return response.json();
}

async function saveTelegramStatus({ success, ...details }) {
    await chrome.storage.local.set({
        telegramLastStatus: {
            success,
            time: Date.now(),
            ...details
        }
    });
}

export async function sendTelegramNotification(url, evaluation, state, postSnapshot, i18n = null, tabId = null) {
    try {
        const result = await chrome.storage.sync.get(['telegramSettings']);
        const settings = result.telegramSettings;

        if (!settings?.enabled || !settings?.botToken || !settings?.chatId) {
            return;
        }

        const runtimeI18n = i18n || await getRuntimeI18nContext();
        const text = buildTelegramMessage({ url, evaluation, state, postSnapshot, i18n: runtimeI18n });
        const data = await postTelegramMessage(settings.botToken, settings.chatId, text);

        if (!data.ok) {
            const error = data.description || runtimeI18n.t('telegram_statusUnknownError', 'Unknown error');
            await saveTelegramStatus({ success: false, error });
            await recordEvent('telegram', 'telegram_failed', tabId, state, { error, url });
        } else {
            await saveTelegramStatus({
                success: true,
                messageKey: 'telegram_statusSentSuccessfully'
            });
            await recordEvent('telegram', 'telegram_sent', tabId, state, { url });
        }
    } catch (error) {
        const runtimeI18n = i18n || await getRuntimeI18nContext();
        const message = error.message || runtimeI18n.t('telegram_statusNetworkError', 'Network error');
        await saveTelegramStatus({ success: false, error: message });
        await recordEvent('telegram', 'telegram_failed', tabId, state, { error: message, url });
    }
}
