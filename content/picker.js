/**
 * Content script: interactive element picker (hover to preview, click to
 * select, Esc to cancel).
 */

let isPickerActive = false;
let pickerWatchType = 'numeric';
let pickerSourceMode = 'elementText';
let pickerOverlay = null;
let highlightedOverlay = null;

function startPicker(watchType, sourceMode = 'elementText') {
    if (isPickerActive) {
        return;
    }

    pickerWatchType = watchType || 'numeric';
    pickerSourceMode = normalizeTextSourceMode(sourceMode);
    isPickerActive = true;
    createPickerOverlay();
    document.addEventListener('mouseover', handlePickerMouseOver, true);
    document.addEventListener('mouseout', handlePickerMouseOut, true);
    document.addEventListener('click', handlePickerClick, true);
}

function stopPicker() {
    isPickerActive = false;
    removePickerOverlay();
    removePickerHighlight();
    document.removeEventListener('mouseover', handlePickerMouseOver, true);
    document.removeEventListener('mouseout', handlePickerMouseOut, true);
    document.removeEventListener('click', handlePickerClick, true);
}

/** Esc cancels the picker. Returns true when the key event was consumed. */
function handlePickerKeyDown(event) {
    if (!isPickerActive) {
        return false;
    }

    if (event.key === 'Escape') {
        event.preventDefault();
        stopPicker();
    }
    return true;
}

function createPickerOverlay() {
    const title = pickerWatchType === 'text' && pickerSourceMode !== 'elementText'
        ? getMessage('textWatch_pickArea', 'Click to select area')
        : getMessage('picker_title', 'Select an element to monitor');
    pickerOverlay = document.createElement('div');
    pickerOverlay.id = 'aar-picker-overlay';
    pickerOverlay.innerHTML = `
        <div class="aar-picker-header">
            <span class="aar-picker-icon">*</span>
            <span class="aar-picker-title">${title}</span>
            <span class="aar-picker-hint">${getMessage('picker_hint', 'Press ESC to cancel')}</span>
        </div>
    `;
    document.body.appendChild(pickerOverlay);
}

function removePickerOverlay() {
    if (pickerOverlay) {
        pickerOverlay.remove();
        pickerOverlay = null;
    }
}

function handlePickerMouseOver(event) {
    if (!isPickerActive || isExtensionUiElement(event.target)) {
        return;
    }
    highlightPickerTarget(event.target);
}

function handlePickerMouseOut() {
    if (!isPickerActive) {
        return;
    }
    removePickerHighlight();
}

function getPickerHoverLabel(element) {
    const textContent = getElementText(element);
    const mediaSnapshot = extractAreaMediaSnapshot(element);
    const numericValue = getSelectedNumericValue(extractNumberCandidates(textContent));

    if (pickerWatchType === 'numeric' && numericValue !== null) {
        return `Value: ${numericValue}`;
    }

    if (pickerWatchType === 'text' && isMediaSourceMode(pickerSourceMode)) {
        return `Media: ${mediaSnapshot.signatures.length || 0} item(s)`;
    }

    return `Text: ${truncatePreview(textContent, 60) || 'N/A'}`;
}

function highlightPickerTarget(element) {
    removePickerHighlight();

    const rect = element.getBoundingClientRect();
    highlightedOverlay = document.createElement('div');
    highlightedOverlay.className = 'aar-highlight';
    highlightedOverlay.style.cssText = `
        position: fixed;
        top: ${rect.top}px;
        left: ${rect.left}px;
        width: ${rect.width}px;
        height: ${rect.height}px;
        pointer-events: none;
        z-index: 2147483646;
    `;

    const label = document.createElement('div');
    label.className = 'aar-highlight-label';
    label.textContent = getPickerHoverLabel(element);

    highlightedOverlay.appendChild(label);
    highlightedOverlay._targetElement = element;
    document.body.appendChild(highlightedOverlay);
}

function removePickerHighlight() {
    if (highlightedOverlay) {
        highlightedOverlay.remove();
        highlightedOverlay = null;
    }
}

function handlePickerClick(event) {
    if (!isPickerActive || isExtensionUiElement(event.target)) {
        return;
    }

    event.preventDefault();
    event.stopPropagation();

    const targetElement = highlightedOverlay?._targetElement || event.target;
    const selector = generateSelector(targetElement);
    const textContent = getElementText(targetElement);
    const mediaSnapshot = extractAreaMediaSnapshot(targetElement);
    const numericCandidates = extractNumberCandidates(textContent);
    const selectedCandidateIndex = getDefaultCandidateIndex(numericCandidates);

    chrome.runtime.sendMessage({
        type: 'SELECTOR_PICKED',
        watchType: pickerWatchType,
        selector,
        value: getSelectedNumericValue(numericCandidates, selectedCandidateIndex),
        candidateIndex: selectedCandidateIndex,
        candidates: numericCandidates,
        previewText: getElementPreview(targetElement, pickerSourceMode, textContent, mediaSnapshot)
    });

    stopPicker();
    showMonitorToast(getMessage('picker_selected', 'Element selected.'), {
        tone: 'success',
        jumpSelector: selector
    });
}

/**
 * Builds a CSS selector for the element: its id, a unique class
 * combination, or a tag/class/nth-child path up to the closest id.
 */
function generateSelector(element) {
    if (element.id) {
        return `#${CSS.escape(element.id)}`;
    }

    if (element.classList.length > 0) {
        const classes = Array.from(element.classList)
            .filter((className) => !className.startsWith('aar-'))
            .map((className) => `.${CSS.escape(className)}`)
            .join('');

        if (classes) {
            const matches = document.querySelectorAll(classes);
            if (matches.length === 1) {
                return classes;
            }
        }
    }

    const path = [];
    let current = element;

    while (current && current !== document.body) {
        let selector = current.tagName.toLowerCase();

        if (current.id) {
            path.unshift(`#${CSS.escape(current.id)}`);
            break;
        }

        if (current.classList.length > 0) {
            const classes = Array.from(current.classList)
                .filter((className) => !className.startsWith('aar-'))
                .slice(0, 2)
                .map((className) => `.${CSS.escape(className)}`)
                .join('');
            if (classes) {
                selector += classes;
            }
        }

        const parent = current.parentElement;
        if (parent) {
            const siblings = Array.from(parent.children).filter((child) => child.tagName === current.tagName);
            if (siblings.length > 1) {
                selector += `:nth-child(${siblings.indexOf(current) + 1})`;
            }
        }

        path.unshift(selector);
        current = current.parentElement;
    }

    return path.join(' > ');
}
