/**
 * Local event log shown in the dashboard (chrome.storage.local, newest first).
 * Secrets such as the Telegram token or chat ID are never stored.
 */
export const EVENT_LOG_KEY = 'dashboardEventLog';
export const EVENT_LOG_LIMIT = 500;

const SECRET_DETAIL_KEYS = ['botToken', 'chatId', 'token'];

export function getUrlDisplayName(url = '') {
    try {
        return new URL(url).hostname || url || 'Tab';
    } catch {
        return url || 'Tab';
    }
}

export function sanitizeEventDetails(details = {}) {
    const sanitized = {};
    for (const [key, value] of Object.entries(details || {})) {
        if (SECRET_DETAIL_KEYS.includes(key) || value === undefined || typeof value === 'function') {
            continue;
        }
        if (typeof value === 'string') {
            sanitized[key] = value.slice(0, 500);
        } else if (Array.isArray(value)) {
            sanitized[key] = value.map((item) => String(item).slice(0, 120)).slice(0, 12);
        } else if (value === null || ['number', 'boolean'].includes(typeof value)) {
            sanitized[key] = value;
        }
    }
    return sanitized;
}

export function normalizeEvents(events = []) {
    if (!Array.isArray(events)) {
        return [];
    }

    return events
        .filter((event) => event && typeof event === 'object')
        .map((event) => ({
            id: String(event.id || `${event.timestamp || Date.now()}-${Math.random().toString(36).slice(2, 8)}`),
            timestamp: Number(event.timestamp) || Date.now(),
            category: String(event.category || 'info'),
            type: String(event.type || 'event'),
            tabId: Number.isFinite(Number(event.tabId)) && event.tabId !== null ? Number(event.tabId) : null,
            title: String(event.title || getUrlDisplayName(event.url || '')),
            url: String(event.url || ''),
            details: sanitizeEventDetails(event.details || {})
        }))
        .slice(0, EVENT_LOG_LIMIT);
}

export function buildEvent(category, type, tabId = null, state = null, details = {}, now = Date.now()) {
    const url = details.url || state?.tabUrl || '';
    return {
        id: `${now}-${Math.random().toString(36).slice(2, 8)}`,
        timestamp: now,
        category: String(category || 'info'),
        type: String(type || 'event'),
        tabId: tabId !== null && Number.isFinite(Number(tabId)) ? Number(tabId) : null,
        title: details.title || getUrlDisplayName(url),
        url,
        details: sanitizeEventDetails(details)
    };
}

// Writes are chained: two events recorded at the same time must not
// overwrite each other (read-modify-write on the same storage key).
let writeChain = Promise.resolve();

/**
 * Appends an event to the log. Never throws: logging must not break a
 * refresh or an alert.
 */
export function recordEvent(category, type, tabId = null, state = null, details = {}) {
    const event = buildEvent(category, type, tabId, state, details);
    writeChain = writeChain.then(async () => {
        try {
            const result = await chrome.storage.local.get([EVENT_LOG_KEY]);
            const events = normalizeEvents(result[EVENT_LOG_KEY]);
            events.unshift(event);
            await chrome.storage.local.set({ [EVENT_LOG_KEY]: events.slice(0, EVENT_LOG_LIMIT) });
        } catch (error) {
            console.log('Dashboard event logging failed:', error.message);
        }
    });
    return writeChain;
}

export async function getEvents() {
    const result = await chrome.storage.local.get([EVENT_LOG_KEY]);
    return normalizeEvents(result[EVENT_LOG_KEY]);
}

export async function clearEvents() {
    writeChain = writeChain.then(() => chrome.storage.local.set({ [EVENT_LOG_KEY]: [] }));
    await writeChain;
}
