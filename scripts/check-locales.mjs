/**
 * Validates the `_locales/<lang>/messages.json` catalogs.
 *
 *   node scripts/check-locales.mjs         report problems (exit code 1 if any)
 *   node scripts/check-locales.mjs --fix   also rewrite files with canonical formatting
 *
 * Checks: valid UTF-8 JSON, same keys as the English catalog, no empty
 * messages, no "???" left by a broken encoding conversion.
 */
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const localesRoot = path.join(repoRoot, '_locales');
const referenceLocale = 'en';
const fix = process.argv.includes('--fix');

async function readCatalog(locale) {
    const file = path.join(localesRoot, locale, 'messages.json');
    const raw = await readFile(file, 'utf8');
    return { file, raw, messages: JSON.parse(raw) };
}

async function main() {
    const locales = (await readdir(localesRoot, { withFileTypes: true }))
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name);
    const reference = await readCatalog(referenceLocale);
    const referenceKeys = Object.keys(reference.messages);
    const problems = [];

    for (const locale of locales) {
        const { file, raw, messages } = await readCatalog(locale);
        const keys = new Set(Object.keys(messages));

        referenceKeys.filter((key) => !keys.has(key))
            .forEach((key) => problems.push(`${locale}: missing key "${key}"`));
        [...keys].filter((key) => !(key in reference.messages))
            .forEach((key) => problems.push(`${locale}: unknown key "${key}"`));

        for (const [key, value] of Object.entries(messages)) {
            const message = value?.message;
            if (typeof message !== 'string' || !message.trim()) {
                problems.push(`${locale}: empty message "${key}"`);
            } else if (/\?{3,}/.test(message)) {
                problems.push(`${locale}: corrupted text in "${key}"`);
            }
        }

        const canonical = `${JSON.stringify(messages, null, 2)}\n`;
        if (canonical !== raw) {
            if (fix) {
                await writeFile(file, canonical, 'utf8');
                console.log(`Reformatted ${path.relative(repoRoot, file)}`);
            } else {
                problems.push(`${locale}: not canonically formatted (run with --fix)`);
            }
        }
    }

    if (problems.length > 0) {
        console.error(problems.join('\n'));
        process.exitCode = 1;
        return;
    }

    console.log(`${locales.length} locale catalogs OK (${referenceKeys.length} keys each).`);
}

main().catch((error) => {
    console.error('Locale check failed:', error);
    process.exitCode = 1;
});
