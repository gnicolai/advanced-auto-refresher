import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BACKUP_FORMAT, buildBackup, parseBackup } from '../shared/backup.js';
import { normalizeSettings } from '../shared/settings.js';

const tabSettings = normalizeSettings({
    isActive: true,
    interval: 45,
    stopOnAlert: true,
    contentWatch: { enabled: true, selector: '#price', lastValue: 12, alertMode: 'below', threshold: 10 },
    textWatch: { enabled: true, keywords: ['in stock'], sourceMode: 'pageText', detectMode: 'keywordAppeared' },
    schedule: { nextRefreshAt: 123 }
}, 'https://shop.test/item');

test('backup keeps configuration and drops runtime data and secrets', () => {
    const backup = buildBackup({
        tabSettings,
        urlBlacklist: ['*checkout*', ''],
        urlWhitelist: null,
        telegramSettings: { enabled: true, botToken: 'SECRET', chatId: '42' },
        extensionVersion: '1.2.0',
        date: new Date(0)
    });

    assert.equal(backup.format, BACKUP_FORMAT);
    assert.equal(backup.tabSettings.interval, 45);
    assert.equal(backup.tabSettings.stopOnAlert, true);
    assert.equal(backup.tabSettings.contentWatch.selector, '#price');
    assert.deepEqual(backup.tabSettings.textWatch.keywords, ['in stock']);
    assert.deepEqual(backup.urlBlacklist, ['*checkout*']);
    assert.deepEqual(backup.urlWhitelist, []);
    assert.deepEqual(backup.telegram, { enabled: true, chatId: '42' });

    const json = JSON.stringify(backup);
    assert.ok(!json.includes('SECRET'));
    assert.ok(!json.includes('isActive'));
    assert.ok(!json.includes('lastValue'));
    assert.ok(!json.includes('nextRefreshAt'));
    assert.ok(!json.includes('shop.test'));
});

test('parseBackup round-trips and rejects foreign files', () => {
    const backup = buildBackup({ tabSettings, urlBlacklist: ['a'], urlWhitelist: ['b'], telegramSettings: {} });
    const parsed = parseBackup(JSON.stringify(backup));
    assert.deepEqual(parsed.tabSettings, backup.tabSettings);
    assert.deepEqual(parsed.urlWhitelist, ['b']);

    assert.throws(() => parseBackup('not json'), { code: 'invalid-json' });
    assert.throws(() => parseBackup('{"format":"other","tabSettings":{}}'), { code: 'invalid-format' });
    assert.throws(() => parseBackup(JSON.stringify({ format: BACKUP_FORMAT })), { code: 'invalid-format' });
});

test('stopOnAlert defaults to off and is normalized to a boolean', () => {
    assert.equal(normalizeSettings({}).stopOnAlert, false);
    assert.equal(normalizeSettings({ stopOnAlert: 1 }).stopOnAlert, true);
});
