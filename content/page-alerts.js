/**
 * Content script: in-page alert UI (toast, element highlight, text debug
 * panel) and "jump to" helpers.
 */

const DEFAULT_TOAST_DURATION_MS = 5000;
const TEMPORARY_HIGHLIGHT_MS = 5000;
const TOAST_FADE_OUT_MS = 300;
const KEYWORD_JUMP_SELECTOR = 'a, button, h1, h2, h3, h4, h5, h6, p, span, div, li';
const KEYWORD_JUMP_MAX_TEXT_LENGTH = 280;

let lastTextDebugPayload = null;
let activeMonitorToast = null;
let activeMonitorToastTimeout = null;
const activeHighlightedElements = new Set();
let activeHighlightTimeout = null;

function getDefaultChangeMessage() {
    return getMessage('changeHighlight_default', 'Change detected after refresh.');
}

/** Alert after a refresh: highlight the changed element (if any) and show a toast. */
function applyChangeHighlight(selector, mode, message, jumpToSelectorEnabled, toastActions = [], options = {}) {
    clearManagedAlertPresentation();
    const displayOptions = normalizeAlertDisplayOptions(options);
    const toastOptions = {
        tone: 'info',
        actions: toastActions,
        durationMs: displayOptions.toastDurationMs,
        manualClose: displayOptions.manualClose
    };

    if (mode === 'element' && selector) {
        const element = document.querySelector(selector);
        if (element) {
            applyManagedHighlight(element, displayOptions.highlightDurationMs);
            showMonitorToast(message || getDefaultChangeMessage(), {
                ...toastOptions,
                jumpSelector: jumpToSelectorEnabled ? selector : ''
            });
            return;
        }
    }

    showMonitorToast(message || getDefaultChangeMessage(), toastOptions);
}

function showMonitorToast(message, options = {}) {
    if (!message) {
        return;
    }

    const tone = options.tone || 'info';
    const jumpSelector = options.jumpSelector || '';
    const actions = Array.isArray(options.actions) ? options.actions : [];
    const durationMs = Number.isFinite(Number(options.durationMs)) ? Number(options.durationMs) : DEFAULT_TOAST_DURATION_MS;
    const manualClose = Boolean(options.manualClose);
    clearExistingMonitorToast();

    const toast = document.createElement('div');
    toast.id = 'aar-monitor-toast';
    toast.className = `aar-monitor-toast aar-monitor-toast-${tone}${jumpSelector ? ' aar-monitor-toast-clickable' : ''}`;
    toast.innerHTML = `
        <button type="button" class="aar-monitor-toast-close" aria-label="${getMessage('toast_close', 'Close')}">×</button>
        <div class="aar-monitor-toast-title">${getMessage('notification_title', 'Auto Refresh alert')}</div>
        <div class="aar-monitor-toast-message">${message}</div>
        ${actions.length > 0 ? `<div class="aar-monitor-toast-actions"></div>` : ''}
        ${jumpSelector ? `<div class="aar-monitor-toast-hint">${getMessage('textWatch_jumpHint', 'Click to jump to the element.')}</div>` : ''}
    `;

    if (actions.length > 0) {
        const actionsContainer = toast.querySelector('.aar-monitor-toast-actions');
        actions.forEach((action, index) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'aar-monitor-toast-action';
            button.textContent = action.label || `Action ${index + 1}`;
            button.addEventListener('click', (event) => {
                event.stopPropagation();
                performToastAction(action);
            });
            actionsContainer.appendChild(button);
        });
    }

    if (jumpSelector) {
        toast.addEventListener('click', () => {
            jumpToSelector(jumpSelector);
        });
    }

    toast.querySelector('.aar-monitor-toast-close')?.addEventListener('click', (event) => {
        event.stopPropagation();
        clearManagedAlertPresentation();
    });

    document.body.appendChild(toast);
    activeMonitorToast = toast;
    window.setTimeout(() => toast.classList.add('visible'), 10);

    if (!manualClose) {
        activeMonitorToastTimeout = window.setTimeout(() => {
            clearManagedAlertPresentation();
        }, durationMs);
    }
}

function showTextDebugPanel(options = {}) {
    lastTextDebugPayload = { ...options };
    const {
        sourceMode = 'elementText',
        selector = '',
        previewText = '',
        debugText = '',
        matchedKeywords = []
    } = options;

    document.getElementById('aar-text-debug-panel')?.remove();

    if (isSelectorBasedTextSourceMode(sourceMode) && selector) {
        const element = document.querySelector(selector);
        if (element) {
            applyTemporaryHighlight(element, TEMPORARY_HIGHLIGHT_MS);
        }
    }

    const panel = document.createElement('div');
    panel.id = 'aar-text-debug-panel';
    const keywordsLine = matchedKeywords.length > 0 ? matchedKeywords.join(', ') : '-';
    panel.innerHTML = `
        <div class="aar-debug-header">
            <div class="aar-debug-title">${getMessage('textWatch_debugTitle', 'Text monitor debug')}</div>
            <button type="button" class="aar-debug-close">${getMessage('textWatch_debugClose', 'Close')}</button>
        </div>
        <div class="aar-debug-row"><strong>${getMessage('textWatch_debugSource', 'Source')}:</strong> ${escapeHtml(getTextSourceLabel(sourceMode))}</div>
        ${selector ? `<div class="aar-debug-row"><strong>${getMessage('textWatch_debugSelector', 'Selector')}:</strong> ${escapeHtml(selector)}</div>` : ''}
        <div class="aar-debug-row"><strong>${getMessage('textWatch_debugMatches', 'Matched keywords')}:</strong> ${escapeHtml(keywordsLine)}</div>
        <div class="aar-debug-row"><strong>${getMessage('textWatch_debugPreview', 'Preview')}:</strong> ${escapeHtml(previewText || '-')}</div>
        <div class="aar-debug-block">${escapeHtml(debugText || previewText || getMessage('textWatch_debugEmpty', 'No captured content available.'))}</div>
    `;

    panel.querySelector('.aar-debug-close')?.addEventListener('click', () => {
        panel.remove();
    });

    document.body.appendChild(panel);
    window.setTimeout(() => panel.classList.add('visible'), 10);
}

function performToastAction(action) {
    if (!action || typeof action !== 'object') {
        return;
    }

    if (action.type === 'selector') {
        jumpToSelector(action.selector);
        return;
    }

    if (action.type === 'keywords') {
        const jumped = jumpToKeywords(action.keywords || []);
        if (!jumped && lastTextDebugPayload) {
            showTextDebugPanel(lastTextDebugPayload);
        }
        return;
    }

    if (action.type === 'debug' && lastTextDebugPayload) {
        showTextDebugPanel(lastTextDebugPayload);
    }
}

/** Scrolls to the smallest visible element containing one of the keywords. */
function jumpToKeywords(keywords = []) {
    const lowered = keywords
        .map((keyword) => String(keyword || '').trim().toLowerCase())
        .filter(Boolean);

    if (lowered.length === 0) {
        return false;
    }

    const candidates = Array.from(document.querySelectorAll(KEYWORD_JUMP_SELECTOR))
        .map((element) => {
            const text = getElementText(element);
            if (!text || text.length > KEYWORD_JUMP_MAX_TEXT_LENGTH) {
                return null;
            }

            const match = lowered.find((keyword) => text.toLowerCase().includes(keyword));
            if (!match) {
                return null;
            }

            const rect = element.getBoundingClientRect();
            if (rect.width <= 0 || rect.height <= 0) {
                return null;
            }

            return {
                element,
                match,
                score: text.length
            };
        })
        .filter(Boolean)
        .sort((left, right) => left.score - right.score);

    const target = candidates[0]?.element;
    if (!target) {
        return false;
    }

    scrollToAndFlash(target);
    return true;
}

function jumpToSelector(selector) {
    if (!selector) {
        return false;
    }

    const element = document.querySelector(selector);
    if (!element) {
        return false;
    }

    scrollToAndFlash(element);
    return true;
}

function scrollToAndFlash(element) {
    element.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
    applyTemporaryHighlight(element, TEMPORARY_HIGHLIGHT_MS);
}

function normalizeAlertDisplayOptions(options = {}) {
    const durationMs = Number.isFinite(Number(options.durationMs)) ? Number(options.durationMs) : DEFAULT_TOAST_DURATION_MS;
    const manualClose = Boolean(options.manualClose);
    return {
        manualClose,
        toastDurationMs: manualClose ? null : durationMs,
        highlightDurationMs: manualClose ? null : durationMs
    };
}

/** Highlight that is cleared together with the alert toast. */
function applyManagedHighlight(element, durationMs = null) {
    if (!(element instanceof Element)) {
        return;
    }

    element.classList.add('aar-change-highlight');
    activeHighlightedElements.add(element);

    if (activeHighlightTimeout) {
        clearTimeout(activeHighlightTimeout);
        activeHighlightTimeout = null;
    }

    if (Number.isFinite(Number(durationMs)) && Number(durationMs) > 0) {
        activeHighlightTimeout = window.setTimeout(() => {
            clearManagedHighlights();
        }, Number(durationMs));
    }
}

function clearManagedHighlights() {
    activeHighlightedElements.forEach((element) => {
        if (element instanceof Element) {
            element.classList.remove('aar-change-highlight');
        }
    });
    activeHighlightedElements.clear();

    if (activeHighlightTimeout) {
        clearTimeout(activeHighlightTimeout);
        activeHighlightTimeout = null;
    }
}

function clearExistingMonitorToast() {
    if (activeMonitorToastTimeout) {
        clearTimeout(activeMonitorToastTimeout);
        activeMonitorToastTimeout = null;
    }

    const existingToast = activeMonitorToast || document.getElementById('aar-monitor-toast');
    if (!existingToast) {
        activeMonitorToast = null;
        return;
    }

    existingToast.classList.remove('visible');
    window.setTimeout(() => {
        existingToast.remove();
    }, TOAST_FADE_OUT_MS);
    activeMonitorToast = null;
}

function clearManagedAlertPresentation() {
    clearExistingMonitorToast();
    clearManagedHighlights();
}

function applyTemporaryHighlight(element, durationMs = TEMPORARY_HIGHLIGHT_MS) {
    if (!(element instanceof Element)) {
        return;
    }

    element.classList.add('aar-change-highlight');
    window.setTimeout(() => {
        element.classList.remove('aar-change-highlight');
    }, durationMs);
}
