/**
 * Content script: visual noise filter.
 * Hides the page cards matching the selector whose text contains one of the
 * keywords, and keeps doing it while the page changes. Hidden elements are
 * restored as soon as the filter is turned off or they stop matching.
 */

let noiseFilterSettings = null;
let noiseFilterObserver = null;
let noiseFilterScheduled = false;
const hiddenNoiseElements = new Map();

function isNoiseFilterRunning() {
    return Boolean(noiseFilterSettings?.enabled && noiseFilterSettings.keywords.length > 0);
}

function applyNoiseFilterState(settings = {}) {
    const nextSettings = globalThis.AARModes.normalizeNoiseFilter(settings);
    const changed = JSON.stringify(nextSettings) !== JSON.stringify(noiseFilterSettings);
    noiseFilterSettings = nextSettings;

    if (!isNoiseFilterRunning()) {
        stopNoiseFilterObserver();
        restoreHiddenNoiseElements();
        return;
    }

    startNoiseFilterObserver();
    if (changed) {
        scheduleNoiseFilterScan();
    }
}

function startNoiseFilterObserver() {
    if (noiseFilterObserver || !document.documentElement) {
        return;
    }

    noiseFilterObserver = new MutationObserver(() => {
        scheduleNoiseFilterScan();
    });
    noiseFilterObserver.observe(document.documentElement, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: ['aria-label', 'title', 'alt', 'value']
    });
    scheduleNoiseFilterScan();
}

function stopNoiseFilterObserver() {
    if (!noiseFilterObserver) {
        return;
    }

    noiseFilterObserver.disconnect();
    noiseFilterObserver = null;
    noiseFilterScheduled = false;
}

function scheduleNoiseFilterScan() {
    if (noiseFilterScheduled) {
        return;
    }

    noiseFilterScheduled = true;
    window.setTimeout(() => {
        noiseFilterScheduled = false;
        applyNoiseFilter();
    }, 80);
}

function applyNoiseFilter() {
    if (!isNoiseFilterRunning()) {
        restoreHiddenNoiseElements();
        return;
    }

    const matchedElements = new Set();
    const loweredKeywords = noiseFilterSettings.keywords.map((keyword) => keyword.toLowerCase());

    queryNoiseFilterCandidates(noiseFilterSettings.selector).forEach((element) => {
        if (!(element instanceof HTMLElement) || isExtensionUiElement(element)) {
            return;
        }

        const text = getNoiseFilterText(element).toLowerCase();
        if (!text || !loweredKeywords.some((keyword) => text.includes(keyword))) {
            return;
        }

        matchedElements.add(element);
        hideNoiseElement(element);
    });

    hiddenNoiseElements.forEach((_, element) => {
        if (!matchedElements.has(element) || !document.documentElement.contains(element)) {
            restoreNoiseElement(element);
        }
    });
}

function queryNoiseFilterCandidates(selector) {
    const value = String(selector || globalThis.AARModes.DEFAULT_NOISE_FILTER_SELECTOR).trim();
    if (!value) {
        return [];
    }

    try {
        return Array.from(document.querySelectorAll(value));
    } catch {
        return [];
    }
}

function hideNoiseElement(element) {
    if (hiddenNoiseElements.has(element)) {
        return;
    }

    hiddenNoiseElements.set(element, {
        display: element.style.getPropertyValue('display'),
        priority: element.style.getPropertyPriority('display')
    });
    element.setAttribute('data-aar-noise-hidden', 'true');
    element.style.setProperty('display', 'none', 'important');
}

/** Visible text plus the accessible labels of the card and its children. */
function getNoiseFilterText(element) {
    if (!(element instanceof Element)) {
        return '';
    }

    const chunks = [
        element.textContent || '',
        element.getAttribute('aria-label') || '',
        element.getAttribute('title') || '',
        element.getAttribute('alt') || ''
    ];

    element.querySelectorAll('[aria-label], [title], img[alt], input[value]').forEach((node) => {
        chunks.push(node.getAttribute('aria-label') || '');
        chunks.push(node.getAttribute('title') || '');
        chunks.push(node.getAttribute('alt') || '');
        chunks.push(node.getAttribute('value') || '');
    });

    return normalizeText(chunks.join(' '));
}

function restoreNoiseElement(element) {
    const previousStyle = hiddenNoiseElements.get(element);
    hiddenNoiseElements.delete(element);
    element.removeAttribute('data-aar-noise-hidden');

    if (previousStyle?.display) {
        element.style.setProperty('display', previousStyle.display, previousStyle.priority || '');
    } else {
        element.style.removeProperty('display');
    }
}

function restoreHiddenNoiseElements() {
    Array.from(hiddenNoiseElements.keys()).forEach((element) => {
        restoreNoiseElement(element);
    });
}
