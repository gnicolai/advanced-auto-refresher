import assert from 'node:assert/strict';
import test from 'node:test';
import { isUrlBlacklisted, matchPattern, shouldPauseForUrlChange } from '../background/url-rules.js';
import { calculateNextInterval } from '../background/scheduler.js';
import { formatBadgeText } from '../background/badge.js';
import { buildTelegramMessage } from '../background/notifications.js';

test('URL patterns: substring or wildcard, whitelist wins', () => {
    assert.equal(matchPattern('https://shop.test/Checkout', 'checkout'), true);
    assert.equal(matchPattern('https://shop.test/cart', '*shop.test/c*t'), true);
    assert.equal(isUrlBlacklisted('https://a.test/login', ['login'], ['a.test']), false);
    assert.equal(isUrlBlacklisted('https://a.test/login', ['login'], []), true);
});

test('URL lock scopes', () => {
    const state = (mode) => ({ isActive: true, urlLock: { enabled: true, mode, lockedUrl: 'https://a.test/p?q=1' } });
    assert.equal(shouldPauseForUrlChange(state('exact'), 'https://a.test/p?q=1#top'), false, 'hash is ignored');
    assert.equal(shouldPauseForUrlChange(state('exact'), 'https://a.test/p?q=2'), true);
    assert.equal(shouldPauseForUrlChange(state('path'), 'https://a.test/p?q=2'), false);
    assert.equal(shouldPauseForUrlChange(state('origin'), 'https://a.test/other'), false);
    assert.equal(shouldPauseForUrlChange(state('origin'), 'https://b.test/p'), true);
});

test('stochastic intervals stay above the minimum limit', () => {
    const settings = { interval: 10, minLimit: 5, stochastic: true };
    assert.equal(calculateNextInterval({ ...settings, stochastic: false }), 10000);
    assert.equal(calculateNextInterval({ ...settings, distribution: 'uniform' }, () => 0), 5000);
    assert.equal(calculateNextInterval({ ...settings, distribution: 'uniform' }, () => 0.5), 10000);
    for (let i = 0; i < 200; i++) {
        assert.ok(calculateNextInterval({ ...settings, distribution: 'gaussian' }) >= 5000);
    }
});

test('badge countdown text', () => {
    const now = 1_000_000;
    assert.equal(formatBadgeText({ pendingRefresh: {} }, now), '...');
    assert.equal(formatBadgeText({ schedule: { nextRefreshAt: now + 1500 } }, now), '2s');
    assert.equal(formatBadgeText({ schedule: { nextRefreshAt: now + 61000 } }, now), '2m');
    assert.equal(formatBadgeText({ schedule: { nextRefreshAt: now - 1 } }, now), '');
});

test('Telegram message escapes HTML and lists keywords', () => {
    const text = buildTelegramMessage({
        url: 'https://a.test/?a=1&b=<2>',
        evaluation: { textTriggered: true, numericTriggered: false, textPreview: '<b>New</b>', matchedKeywords: ['new'], textSourceMode: 'pageText' },
        state: {},
        postSnapshot: {},
        i18n: { locale: 'en', t: (key, fallback) => fallback },
        date: new Date(0)
    });
    assert.match(text, /📝 <b>Preview:<\/b> &lt;b&gt;New&lt;\/b&gt;/);
    assert.match(text, /📍 <b>Source:<\/b> Page text/);
    assert.match(text, /🏷️ <b>Keywords found:<\/b> new/);
    assert.match(text, /https:\/\/a\.test\/\?a=1&amp;b=&lt;2&gt;/);
});

test('Telegram title names what triggered the alert', () => {
    const build = (evaluation) => buildTelegramMessage({
        url: 'https://a.test/',
        evaluation,
        state: {},
        postSnapshot: {},
        i18n: { locale: 'en', t: (key, fallback) => fallback },
        date: new Date(0)
    }).split('\n')[0];
    assert.match(build({ numericTriggered: true, textTriggered: false }), /monitored value changed!/);
    assert.match(build({ numericTriggered: false, textTriggered: true }), /monitored text changed!/);
    assert.match(build({ numericTriggered: true, textTriggered: true }), /value and text changed!/);
});
