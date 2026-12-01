import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../shared/modes.js';
import {
    applyGeneralPresetData,
    applyKeywordPresetData,
    createPreset,
    getGeneralPresetData,
    getKeywordPresetData,
    normalizePresetLibrary
} from '../shared/presets.js';
import { normalizeSettings } from '../shared/settings.js';

const { DEFAULT_NOISE_FILTER_SELECTOR, normalizeNoiseFilter } = globalThis.AARModes;

test('noise filter settings are normalized with the default card selector', () => {
    assert.deepEqual(normalizeNoiseFilter(null), { enabled: false, selector: DEFAULT_NOISE_FILTER_SELECTOR, keywords: [] });
    assert.deepEqual(
        normalizeNoiseFilter({ enabled: 1, selector: '  .card ', keywords: [' toner ', '', null, 'filtri'] }),
        { enabled: true, selector: '.card', keywords: ['toner', 'filtri'] }
    );
    assert.deepEqual(normalizeSettings({}).noiseFilter, normalizeNoiseFilter({}));
});

test('preset library drops broken entries and fills missing collections', () => {
    const library = normalizePresetLibrary({
        keywordLists: [{ id: 'a', name: ' Vine ', data: { keywords: ['x'] } }, { name: 'no id' }, null],
        telegramProfiles: 'broken'
    });
    assert.deepEqual(library.keywordLists, [{ id: 'a', name: 'Vine', data: { keywords: ['x'] } }]);
    assert.deepEqual(library.telegramProfiles, []);
    assert.deepEqual(library.generalSettings, []);
    assert.deepEqual(normalizePresetLibrary(undefined), { keywordLists: [], telegramProfiles: [], generalSettings: [] });

    const preset = createPreset(' Mine ', { a: 1 }, 1000);
    assert.equal(preset.name, 'Mine');
    assert.equal(preset.createdAt, 1000);
    assert.match(preset.id, /^1000-/);
});

test('keyword presets save selector and keywords and turn the filter on', () => {
    const data = getKeywordPresetData({ enabled: false, selector: '.tile', keywords: ['toner'] });
    assert.deepEqual(data, { selector: '.tile', keywords: ['toner'] });
    assert.deepEqual(applyKeywordPresetData({ enabled: false }, data), { enabled: true, selector: '.tile', keywords: ['toner'] });
});

test('general presets keep selectors and restore timer, alerts and pauses', () => {
    const source = normalizeSettings({
        interval: 90,
        stochastic: true,
        stopOnAlert: true,
        stopOnClick: true,
        urlLock: { enabled: false, mode: 'origin' },
        contentWatch: { selector: '#a', alertMode: 'above', threshold: 5 },
        textWatch: { sourceMode: 'areaMedia', detectMode: 'mediaAdded' }
    });
    const data = getGeneralPresetData(source);

    const target = normalizeSettings({ contentWatch: { enabled: true, selector: '#mine' }, textWatch: { sourceMode: 'pageText' } });
    const applied = normalizeSettings(applyGeneralPresetData(target, data));
    assert.equal(applied.interval, 90);
    assert.equal(applied.stochastic, true);
    assert.equal(applied.stopOnAlert, true);
    assert.equal(applied.stopOnClick, true);
    assert.equal(applied.urlLock.enabled, false);
    assert.equal(applied.urlLock.mode, 'origin');
    assert.equal(applied.contentWatch.alertMode, 'above');
    assert.equal(applied.contentWatch.threshold, 5);
    assert.equal(applied.contentWatch.selector, '#mine');
    // 'mediaAdded' does not exist for page text: falls back to a valid mode.
    assert.equal(applied.textWatch.detectMode, 'change');
});
