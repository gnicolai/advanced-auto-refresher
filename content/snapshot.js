/**
 * Content script: reads the monitored values from the page.
 */

const PREVIEW_LENGTH = 120;
const DEBUG_TEXT_LENGTH = 1800;
const MAX_PAGE_TEXT_LENGTH = 50000;
const MAX_PAGE_HTML_LENGTH = 500000;

const EMPTY_NUMERIC_SNAPSHOT = Object.freeze({ success: false, selectorFound: false, numericValue: null, previewText: '', numericCandidates: [], selectedCandidateIndex: 0 });

function getPageText() {
    const source = document.body?.innerText || document.body?.textContent || '';
    return normalizeText(source).slice(0, MAX_PAGE_TEXT_LENGTH);
}

function getPageHtml() {
    return String(document.documentElement?.outerHTML || '').slice(0, MAX_PAGE_HTML_LENGTH);
}

/** Short preview of an element, as seen by the given text source. */
function getElementPreview(element, sourceMode, textContent, mediaSnapshot) {
    switch (normalizeTextSourceMode(sourceMode)) {
        case 'areaHtml':
            return truncatePreview(normalizeText(String(element.outerHTML || '')), PREVIEW_LENGTH);
        case 'areaMedia':
            return mediaSnapshot.previewText;
        default:
            return truncatePreview(textContent, PREVIEW_LENGTH);
    }
}

/** "Test" button of the popup: evaluates a selector without saving it. */
function testSelector(selector, sourceMode = 'elementText') {
    try {
        const element = document.querySelector(selector);
        if (!element) {
            return { success: false, error: 'Element not found' };
        }

        const textContent = getElementText(element);
        const mediaSnapshot = extractAreaMediaSnapshot(element);
        const numericCandidates = extractNumberCandidates(textContent);
        const selectedCandidateIndex = getDefaultCandidateIndex(numericCandidates);
        return {
            success: true,
            value: getElementPreview(element, sourceMode, textContent, mediaSnapshot),
            numericValue: getSelectedNumericValue(numericCandidates, selectedCandidateIndex),
            numericCandidates,
            selectedCandidateIndex
        };
    } catch (error) {
        return { success: false, error: error.message };
    }
}

function captureMonitorSnapshot(message) {
    const numeric = captureNumericSnapshot(message.numericSelector || '', message.numericCandidateIndex);
    const text = captureTextSnapshot(
        message.textSelector || '',
        message.textSourceMode || 'elementText',
        Boolean(message.includePageText),
        Boolean(message.includePageHtml)
    );

    return {
        success: Boolean(numeric.success || text.success),
        numeric,
        text
    };
}

function captureNumericSnapshot(selector, preferredIndex) {
    if (!selector) {
        return { ...EMPTY_NUMERIC_SNAPSHOT };
    }

    try {
        const element = document.querySelector(selector);
        if (!element) {
            return { ...EMPTY_NUMERIC_SNAPSHOT };
        }

        const selectorText = getElementText(element);
        const numericCandidates = extractNumberCandidates(selectorText);
        const selectedCandidateIndex = sanitizeCandidateIndex(preferredIndex, numericCandidates.length);
        return {
            success: true,
            selectorFound: true,
            numericValue: getSelectedNumericValue(numericCandidates, selectedCandidateIndex),
            numericCandidates,
            selectedCandidateIndex,
            previewText: truncatePreview(selectorText, PREVIEW_LENGTH)
        };
    } catch (error) {
        return { ...EMPTY_NUMERIC_SNAPSHOT, error: error.message };
    }
}

function captureTextSnapshot(selector, sourceMode, includePageText, includePageHtml) {
    try {
        const normalizedSourceMode = normalizeTextSourceMode(sourceMode);
        const element = selector ? document.querySelector(selector) : null;
        const selectorFound = Boolean(element);
        const selectorText = selectorFound ? getElementText(element) : '';
        const selectorHtml = selectorFound ? String(element.outerHTML || '') : '';
        const mediaSnapshot = selectorFound ? extractAreaMediaSnapshot(element) : { signatures: [], previewText: '', debugText: '' };
        const pageText = includePageText ? getPageText() : '';
        const pageHtml = includePageHtml ? getPageHtml() : '';

        let monitoredText = '';
        let previewText = '';
        let debugText = '';
        let mediaSignatures = [];

        if (normalizedSourceMode === 'areaHtml') {
            monitoredText = selectorHtml;
            previewText = truncatePreview(normalizeText(selectorHtml), PREVIEW_LENGTH);
            debugText = truncateRaw(selectorHtml, DEBUG_TEXT_LENGTH);
        } else if (normalizedSourceMode === 'areaMedia') {
            monitoredText = mediaSnapshot.signatures.join('\n');
            previewText = mediaSnapshot.previewText;
            debugText = mediaSnapshot.debugText;
            mediaSignatures = mediaSnapshot.signatures.slice();
        } else if (normalizedSourceMode === 'pageHtml') {
            monitoredText = pageHtml;
            previewText = truncatePreview(normalizeText(pageHtml), PREVIEW_LENGTH);
            debugText = truncateRaw(pageHtml, DEBUG_TEXT_LENGTH);
        } else if (normalizedSourceMode === 'pageText') {
            monitoredText = pageText;
            previewText = truncatePreview(pageText, PREVIEW_LENGTH);
            debugText = truncatePreview(pageText, DEBUG_TEXT_LENGTH);
        } else {
            monitoredText = selectorText;
            previewText = truncatePreview(selectorText, PREVIEW_LENGTH);
            debugText = truncatePreview(selectorText, DEBUG_TEXT_LENGTH);
        }

        // An empty media area is still a valid (empty) inventory.
        if (!monitoredText && !(normalizedSourceMode === 'areaMedia' && selectorFound)) {
            return {
                success: false,
                selectorFound,
                monitoredText: '',
                previewText: '',
                debugText: '',
                mediaSignatures: []
            };
        }

        return {
            success: true,
            selectorFound,
            monitoredText,
            previewText,
            debugText,
            mediaSignatures
        };
    } catch (error) {
        return {
            success: false,
            selectorFound: false,
            monitoredText: '',
            previewText: '',
            debugText: '',
            mediaSignatures: [],
            error: error.message
        };
    }
}
