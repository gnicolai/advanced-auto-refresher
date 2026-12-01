// The content script files are plain scripts sharing one global scope:
// evaluate them in a VM context with minimal browser stubs.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const root = new URL('..', import.meta.url);
const manifest = JSON.parse(fs.readFileSync(new URL('manifest.json', root), 'utf8'));
const noop = () => {};
const context = vm.createContext({
    document: { addEventListener: noop },
    window: { addEventListener: noop, location: { href: 'https://a.test/dir/page' } },
    navigator: { platform: 'Linux' },
    chrome: { runtime: { onMessage: { addListener: noop }, sendMessage: () => Promise.resolve() }, i18n: { getMessage: () => '' } },
    console: { log: noop },
    URL
});
context.globalThis = context;
for (const file of manifest.content_scripts[0].js) {
    vm.runInContext(fs.readFileSync(new URL(file, root), 'utf8'), context, { filename: file });
}
const run = (code) => vm.runInContext(code, context);

test('numbers are extracted with thousands separators and suffixes', () => {
    assert.deepEqual([...run('extractNumberCandidates("Price 1.234,50 EUR, stock 30, rating 4.5k, 2M views")')], [123450, 30, 4500, 2000000]);
    assert.equal(run('getSelectedNumericValue([1, 2, 3])'), 3, 'last number by default');
    assert.equal(run('getSelectedNumericValue([1, 2, 3], 7)'), 3, 'index is clamped');
});

test('media URLs drop query and hash', () => {
    assert.equal(run('normalizeMediaUrl("/img/a.png?v=2#x")'), 'https://a.test/img/a.png');
    assert.equal(run('normalizeMediaUrl("data:image/png;base64,xx")'), '');
});

test('stop shortcut matching (non-mac)', () => {
    const matches = (event, combo) => run(`matchesStopShortcut(${JSON.stringify(event)}, ${JSON.stringify(combo)})`);
    assert.equal(matches({ key: 'X', ctrlKey: true, shiftKey: true }, 'primaryShiftX'), true);
    assert.equal(matches({ key: 'x', ctrlKey: true, shiftKey: true, altKey: true }, 'primaryShiftX'), false);
    assert.equal(matches({ key: 's', altKey: true, shiftKey: true }, 'altShiftS'), true);
});
