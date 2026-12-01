import assert from 'node:assert/strict';
import test from 'node:test';
import { buildActiveUrlLock, getDefaultTabSettings, normalizeSettings } from '../shared/settings.js';

test('defaults are complete and lock the given URL', () => {
    const defaults = getDefaultTabSettings('https://a.test/p');
    assert.equal(defaults.interval, 30);
    assert.equal(defaults.urlLock.lockedUrl, 'https://a.test/p');
    assert.deepEqual(normalizeSettings(defaults, 'https://a.test/p'), defaults);
});

test('normalization is idempotent', () => {
    const once = normalizeSettings({
        interval: '45',
        contentWatch: { enabled: true, selector: '#x', lastValue: '12', alertVolume: 0 },
        textWatch: { sourceMode: 'selectorHtml', detectMode: 'keywords', keywords: [' a ', '', 'b'] },
        urlLock: { mode: 'bogus' }
    }, 'https://a.test/');
    assert.deepEqual(normalizeSettings(once, once.tabUrl), once);
    assert.equal(once.interval, 45);
    assert.equal(once.contentWatch.lastValue, 12);
    assert.equal(once.contentWatch.alertVolume, 80, 'zero volume falls back to the default (historic behaviour)');
    assert.equal(once.textWatch.sourceMode, 'areaHtml');
    assert.equal(once.textWatch.detectMode, 'keywordAppeared');
    assert.deepEqual(once.textWatch.keywords, ['a', 'b']);
    assert.equal(once.urlLock.mode, 'exact');
});

test('legacy keywordWatch settings are migrated to textWatch', () => {
    const migrated = normalizeSettings({
        keywordWatch: { enabled: true, keywords: ['SALE'], sourceMode: 'auto', detectMode: 'keywords' },
        contentWatch: { selector: '#price', alertSound: 'bell', alertVolume: 30 }
    });
    assert.equal(migrated.textWatch.enabled, true);
    assert.equal(migrated.textWatch.selector, '#price');
    assert.equal(migrated.textWatch.sourceMode, 'elementText');
    assert.equal(migrated.alertRouting.sharedSound, 'bell');
    assert.equal(migrated.alertRouting.sharedVolume, 30);
});

test('media sources only accept media detect modes', () => {
    const settings = normalizeSettings({ textWatch: { sourceMode: 'areaMedia', detectMode: 'keywordState' } });
    assert.equal(settings.textWatch.detectMode, 'mediaAdded');
});

test('an activated URL lock takes the first available URL', () => {
    const lock = buildActiveUrlLock({ enabled: undefined, mode: 'path', pausedByMismatch: true }, '', 'https://b.test/', 'https://c.test/');
    assert.deepEqual(lock, { enabled: true, mode: 'path', lockedUrl: 'https://b.test/', pausedByMismatch: false });
});
