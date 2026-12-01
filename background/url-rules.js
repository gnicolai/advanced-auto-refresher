/**
 * URL based rules: blacklist/whitelist patterns and the per-tab URL lock.
 */

export async function checkBlacklist(url) {
    const result = await chrome.storage.sync.get(['urlBlacklist', 'urlWhitelist']);
    return isUrlBlacklisted(url, result.urlBlacklist || [], result.urlWhitelist || []);
}

/** Whitelist patterns win over blacklist patterns. */
export function isUrlBlacklisted(url, blacklist = [], whitelist = []) {
    if (whitelist.some((pattern) => matchPattern(url, pattern))) {
        return false;
    }

    return blacklist.some((pattern) => matchPattern(url, pattern));
}

/**
 * Patterns without `*` match as case-insensitive substrings; `*` is a
 * wildcard for any sequence of characters.
 */
export function matchPattern(url, pattern) {
    if (!url || !pattern) {
        return false;
    }

    pattern = pattern.trim();
    url = url.trim();

    if (!pattern.includes('*')) {
        return url.toLowerCase().includes(pattern.toLowerCase());
    }

    const regexPattern = pattern
        .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
        .replace(/\*/g, '.*');

    try {
        const regex = new RegExp(regexPattern, 'i');
        return regex.test(url);
    } catch {
        return url.toLowerCase().includes(pattern.toLowerCase().replace(/\*/g, ''));
    }
}

/**
 * True when an active, URL-locked tab navigated outside its locked scope
 * (`exact` URL, same `path` or same `origin`; the hash is always ignored).
 */
export function shouldPauseForUrlChange(state, nextUrl) {
    if (!state?.isActive || !state?.urlLock?.enabled) {
        return false;
    }

    const lockedUrl = normalizeComparableUrl(state.urlLock.lockedUrl || state.tabUrl || '');
    const currentUrl = normalizeComparableUrl(nextUrl);
    if (!lockedUrl || !currentUrl) {
        return false;
    }

    switch (state.urlLock.mode) {
        case 'origin':
            return lockedUrl.origin !== currentUrl.origin;
        case 'path':
            return lockedUrl.origin !== currentUrl.origin || lockedUrl.pathname !== currentUrl.pathname;
        case 'exact':
        default:
            return lockedUrl.href !== currentUrl.href;
    }
}

/** True when a tab paused by the URL lock is back inside its locked scope. */
export function isBackInsideUrlLock(state, url) {
    return !shouldPauseForUrlChange({ ...state, isActive: true }, url);
}

function normalizeComparableUrl(rawUrl) {
    if (!rawUrl) {
        return null;
    }

    try {
        const parsed = new URL(rawUrl);
        parsed.hash = '';
        return {
            href: parsed.toString(),
            origin: parsed.origin,
            pathname: parsed.pathname
        };
    } catch {
        const value = String(rawUrl || '').trim();
        return value
            ? {
                href: value,
                origin: value,
                pathname: value
            }
            : null;
    }
}
