import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BACKUP_APP, BACKUP_SCHEMA_VERSION, buildBackup, getBackupFileName, parseBackup } from '../shared/backup.js';
import { normalizeSettings } from '../shared/settings.js';

const tabSettings = normalizeSettings({
    isActive: true,
    interval: 45,
    stopOnAlert: true,
    contentWatch: { enabled: true, selector: '#price', lastValue: 12, alertMode: 'below', threshold: 10 },
    textWatch: { enabled: true, keywords: ['in stock'], sourceMode: 'pageText', detectMode: 'keywordAppeared' },
    noiseFilter: { enabled: true, keywords: ['toner', ' '] },
    schedule: { nextRefreshAt: 123 }
}, 'https://shop.test/item');

const sync = {
    selectedLanguage: 'it',
    globalSettings: { defaultMinLimit: 5 },
    urlBlacklist: ['*checkout*', ''],
    urlWhitelist: null,
    telegramSettings: { enabled: true, botToken: ' TOKEN ', chatId: '42' },
    presetLibrary: { keywordLists: [{ id: 'k1', name: 'Vine', data: { keywords: ['toner'] } }] }
};

test('backup holds the synced configuration and the reusable tab settings', () => {
    const backup = buildBackup({ sync, tabSettings, extensionVersion: '1.6.0', date: new Date(0) });

    assert.equal(backup.app, BACKUP_APP);
    assert.equal(backup.schemaVersion, BACKUP_SCHEMA_VERSION);
    assert.equal(backup.sync.selectedLanguage, 'it');
    assert.deepEqual(backup.sync.urlBlacklist, ['*checkout*']);
    assert.deepEqual(backup.sync.urlWhitelist, []);
    assert.deepEqual(backup.sync.telegramSettings, { enabled: true, botToken: 'TOKEN', chatId: '42' });
    assert.equal(backup.sync.presetLibrary.keywordLists[0].name, 'Vine');
    assert.deepEqual(backup.sync.presetLibrary.generalSettings, []);

    assert.equal(backup.tabSettings.interval, 45);
    assert.equal(backup.tabSettings.stopOnAlert, true);
    assert.deepEqual(backup.tabSettings.noiseFilter.keywords, ['toner']);
    assert.equal(backup.tabSettings.contentWatch.selector, '#price');

    // Runtime data never leaves the browser.
    const json = JSON.stringify(backup.tabSettings);
    assert.ok(!json.includes('isActive'));
    assert.ok(!json.includes('lastValue'));
    assert.ok(!json.includes('nextRefreshAt'));
    assert.ok(!json.includes('shop.test'));
});

test('parseBackup round-trips, reads version 1 files and rejects foreign files', () => {
    const backup = buildBackup({ sync, tabSettings });
    const parsed = parseBackup(JSON.stringify(backup));
    assert.deepEqual(parsed.tabSettings, backup.tabSettings);
    assert.deepEqual(parsed.sync, backup.sync);

    // Version 1 (the local 1.5.0 build): synced configuration only.
    const v1 = { app: BACKUP_APP, schemaVersion: 1, sync: { selectedLanguage: 'xx', urlBlacklist: ['a'] } };
    const parsedV1 = parseBackup(JSON.stringify(v1), { languages: { it: {}, en: {} }, fallbackLanguage: 'en' });
    assert.equal(parsedV1.tabSettings, null);
    assert.equal(parsedV1.sync.selectedLanguage, 'en');
    assert.deepEqual(parsedV1.sync.urlBlacklist, ['a']);
    assert.deepEqual(parsedV1.sync.telegramSettings, { enabled: false, botToken: '', chatId: '' });

    assert.throws(() => parseBackup('not json'), { code: 'invalid-json' });
    assert.throws(() => parseBackup('{"format":"other"}'), { code: 'invalid-format' });
    assert.throws(() => parseBackup('[1,2]'), { code: 'invalid-format' });
});

test('backup file name carries version and local date', () => {
    const name = getBackupFileName('1.6.0', new Date(2026, 11, 1, 9, 5));
    assert.equal(name, 'advanced-auto-refresher-config-v1.6.0-20261201-0905.json');
});

test('stopOnAlert defaults to off and is normalized to a boolean', () => {
    assert.equal(normalizeSettings({}).stopOnAlert, false);
    assert.equal(normalizeSettings({ stopOnAlert: 1 }).stopOnAlert, true);
});
