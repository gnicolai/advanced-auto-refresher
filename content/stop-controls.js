/**
 * Content script: "stop on click" and "pause/resume shortcut" controls.
 * The service worker owns the timer; this file only reports user actions.
 */

let stopOnClickEnabled = false;
let stopOnShortcutEnabled = false;
let stopShortcutCombo = globalThis.AARModes.DEFAULT_STOP_SHORTCUT_COMBO;
// Avoids sending several pause requests before the new state is synced.
let pauseSignalSent = false;

function applyStopInteractionState(state = {}) {
    const isActive = Boolean(state.isActive);
    stopOnClickEnabled = Boolean(state.stopOnClickEnabled);
    stopOnShortcutEnabled = Boolean(state.stopOnShortcutEnabled);
    stopShortcutCombo = normalizeStopShortcutCombo(state.stopShortcutCombo);
    applyNoiseFilterState(state.noiseFilter || {});

    if (!isActive || (!stopOnClickEnabled && !stopOnShortcutEnabled)) {
        pauseSignalSent = false;
    }
}

function requestInitialMonitorStateSync() {
    chrome.runtime.sendMessage({ type: 'GET_CONTENT_SCRIPT_STATE' })
        .then((response) => {
            applyStopInteractionState(response || {});
        })
        .catch(() => { });
}

function handleMonitoredPageClick(event) {
    if (!stopOnClickEnabled || pauseSignalSent || isPickerActive) {
        return;
    }

    if (!event.isTrusted || isExtensionUiElement(event.target)) {
        return;
    }

    sendPauseSignal('USER_PAGE_CLICK');
}

function handleStopShortcutKeyDown(event) {
    if (!stopOnShortcutEnabled || pauseSignalSent || event.repeat) {
        return;
    }

    if (!event.isTrusted || isExtensionUiElement(event.target) || isEditableTarget(event.target)) {
        return;
    }

    if (!matchesStopShortcut(event, stopShortcutCombo)) {
        return;
    }

    event.preventDefault();
    event.stopPropagation();
    sendPauseSignal('USER_PAGE_SHORTCUT');
}

function sendPauseSignal(type) {
    pauseSignalSent = true;
    chrome.runtime.sendMessage({ type }).catch(() => {
        pauseSignalSent = false;
    });
}

function isMacPlatform() {
    return /mac/i.test(navigator.platform || '');
}

/** "primary" is Cmd on macOS and Ctrl elsewhere. */
function matchesStopShortcut(event, combo) {
    const key = String(event.key || '').toLowerCase();
    const mac = isMacPlatform();
    const primaryPressed = mac ? event.metaKey : event.ctrlKey;
    const secondaryPrimaryPressed = mac ? event.ctrlKey : event.metaKey;

    switch (normalizeStopShortcutCombo(combo)) {
        case 'primaryAltS':
            return primaryPressed && event.altKey && !event.shiftKey && !secondaryPrimaryPressed && key === 's';
        case 'altShiftS':
            return !event.ctrlKey && !event.metaKey && event.altKey && event.shiftKey && key === 's';
        case 'primaryShiftX':
        default:
            return primaryPressed && event.shiftKey && !event.altKey && !secondaryPrimaryPressed && key === 'x';
    }
}
