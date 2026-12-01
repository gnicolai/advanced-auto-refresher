import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildEvent, normalizeEvents, sanitizeEventDetails, EVENT_LOG_LIMIT } from '../background/event-log.js';
import { buildDashboardTabState, describeMonitoringState, hasDashboardState } from '../background/dashboard.js';
import { normalizeSettings } from '../shared/settings.js';

test('event details never keep Telegram secrets and are size-limited', () => {
    const details = sanitizeEventDetails({
        botToken: 'x', chatId: '1', token: 't', error: 'e'.repeat(600), keywords: Array(20).fill('k'), fn: () => 1, ok: true
    });
    assert.deepEqual(Object.keys(details).sort(), ['error', 'keywords', 'ok']);
    assert.equal(details.error.length, 500);
    assert.equal(details.keywords.length, 12);
});

test('events take title and URL from the tab state', () => {
    const event = buildEvent('alert', 'alert_triggered', '7', { tabUrl: 'https://shop.test/x' }, { keywords: ['a'] }, 5);
    assert.equal(event.tabId, 7);
    assert.equal(event.title, 'shop.test');
    assert.equal(event.url, 'https://shop.test/x');
    assert.equal(event.timestamp, 5);
    assert.equal(buildEvent('info', 'x', null).tabId, null);

    const many = Array.from({ length: EVENT_LOG_LIMIT + 5 }, (_, i) => ({ id: String(i), type: 't' }));
    assert.equal(normalizeEvents(many).length, EVENT_LOG_LIMIT);
    assert.deepEqual(normalizeEvents('broken'), []);
});

test('dashboard lists only tabs that have been monitored', () => {
    assert.equal(hasDashboardState(normalizeSettings({})), false);
    assert.equal(hasDashboardState(normalizeSettings({ noiseFilter: { enabled: true } })), true);
    assert.equal(hasDashboardState(normalizeSettings({ isActive: true })), true);

    const state = normalizeSettings({
        isActive: true,
        contentWatch: { enabled: true, lastValue: 3 },
        textWatch: { enabled: true, sourceMode: 'areaMedia' },
        noiseFilter: { enabled: true, keywords: ['a', 'b'] },
        schedule: { nextRefreshAt: 10_000 }
    }, 'https://a.test/');
    assert.deepEqual(describeMonitoringState(state), ['number', 'media', 'noise']);

    const row = buildDashboardTabState(3, state, null, 4_000);
    assert.equal(row.exists, false);
    assert.equal(row.title, 'a.test');
    assert.equal(row.remainingMs, 6_000);
    assert.equal(row.numericValue, 3);
    assert.equal(row.noiseFilterKeywordCount, 2);
});
