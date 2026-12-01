import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeSettings } from '../shared/settings.js';
import { buildAlertSequence, evaluateMonitoring, evaluateNumericAlert, getKeywordState } from '../background/monitoring.js';

const i18n = { locale: 'en', t: (key, fallback) => fallback || key };

function snapshot({ value = null, text = '', media } = {}) {
    return {
        success: true,
        numeric: { success: value !== null, selectorFound: true, numericValue: value, numericCandidates: value === null ? [] : [value] },
        text: { success: Boolean(text), selectorFound: true, monitoredText: text, previewText: text, debugText: text, mediaSignatures: media }
    };
}

test('numeric alert modes', () => {
    const watch = (alertMode, threshold = 0) => ({ enabled: true, selector: '#n', alertMode, threshold });
    assert.equal(evaluateNumericAlert(watch('increase'), 1, 2), true);
    assert.equal(evaluateNumericAlert(watch('increase'), 2, 1), false);
    assert.equal(evaluateNumericAlert(watch('decrease'), 2, 1), true);
    assert.equal(evaluateNumericAlert(watch('any'), 2, 2), false);
    assert.equal(evaluateNumericAlert(watch('above', 10), 2, 11), true);
    assert.equal(evaluateNumericAlert(watch('below', 10), 20, 9), true);
    assert.equal(evaluateNumericAlert(watch('increase'), null, 9), false, 'no baseline, no alert');
});

test('keyword state is case insensitive', () => {
    assert.deepEqual(getKeywordState(['Sale'], ['sale', 'new']), { appeared: ['new'], disappeared: [], changed: true });
});

test('a numeric increase triggers notification, highlight and jump action', () => {
    const state = normalizeSettings({ contentWatch: { enabled: true, selector: '#count', lastValue: 10 } });
    const result = evaluateMonitoring(state, snapshot({ value: 10 }), snapshot({ value: 20 }), i18n);
    assert.equal(result.numericTriggered, true);
    assert.equal(result.notificationMessage, 'Value changed: 10 -> 20');
    assert.equal(result.highlightSelector, '#count');
    assert.deepEqual(result.toastActions.map((action) => action.type), ['selector']);
});

test('keywordAppeared only fires for new matches', () => {
    const state = normalizeSettings({ textWatch: { enabled: true, sourceMode: 'pageText', keywords: ['available'], lastMatchedKeywords: ['available'] } });
    const result = evaluateMonitoring(state, snapshot({ text: 'x' }), snapshot({ text: 'Now AVAILABLE' }), i18n);
    assert.equal(result.textTriggered, false);
    assert.deepEqual(result.matchedKeywords, ['available']);
});

test('area media reports only newly added media', () => {
    const state = normalizeSettings({ textWatch: { enabled: true, selector: '#g', sourceMode: 'areaMedia', detectMode: 'mediaAdded' } });
    const result = evaluateMonitoring(state, snapshot({ text: 'a', media: ['img:a'] }), snapshot({ text: 'a\nb', media: ['img:a', 'img:b'] }), i18n);
    assert.equal(result.textTriggered, true);
    assert.deepEqual(result.mediaAddedSignatures, ['img:b']);
    assert.equal(result.notificationMessage, 'New media detected: 1');
});

test('separate alert routing plays one sound per triggered watcher', () => {
    const state = normalizeSettings({ alertRouting: { mode: 'separate' }, contentWatch: { alertSound: 'bell', alertVolume: 50 }, textWatch: { alertSound: 'beep' } });
    assert.deepEqual(buildAlertSequence(state, { numericTriggered: true, textTriggered: true }), [
        { soundType: 'bell', volume: 0.5 },
        { soundType: 'beep', volume: 0.8 }
    ]);
});
