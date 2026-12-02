/**
 * Auto Refresh & Page Monitor with Telegram Alerts - Content Script entry.
 * Handles picker UX, snapshots, in-page highlighting, and optional click-stop.
 *
 * Loaded after (see manifest.json): shared/modes.js, common.js, numbers.js,
 * media.js, snapshot.js, page-alerts.js, picker.js, stop-controls.js.
 */

function handleDocumentKeyDown(event) {
    if (handlePickerKeyDown(event)) {
        return;
    }

    handleStopShortcutKeyDown(event);
}

document.addEventListener('click', handleMonitoredPageClick, true);
document.addEventListener('keydown', handleDocumentKeyDown, true);
window.addEventListener('pageshow', requestInitialMonitorStateSync);
document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
        requestInitialMonitorStateSync();
    }
});

const contentMessageHandlers = {
    START_PICKER: (message) => {
        startPicker(message.watchType || 'numeric', message.sourceMode || 'elementText');
        return { success: true };
    },
    STOP_PICKER: () => {
        stopPicker();
        return { success: true };
    },
    TEST_SELECTOR: (message) => testSelector(message.selector, message.sourceMode || 'elementText'),
    CAPTURE_MONITOR_SNAPSHOT: (message) => captureMonitorSnapshot(message),
    APPLY_CHANGE_HIGHLIGHT: (message) => {
        applyChangeHighlight(
            message.selector,
            message.mode,
            message.message,
            message.jumpToSelector,
            message.toastActions || [],
            message.options || {}
        );
        return { success: true };
    },
    SHOW_MONITOR_TOAST: (message) => {
        showMonitorToast(message.message, {
            tone: message.tone || 'info',
            jumpSelector: message.jumpSelector || '',
            actions: message.actions || [],
            durationMs: message.durationMs,
            manualClose: message.manualClose
        });
        return { success: true };
    },
    SHOW_TEXT_DEBUG: (message) => {
        showTextDebugPanel(message);
        return { success: true };
    },
    JUMP_TO_SELECTOR: (message) => ({ success: jumpToSelector(message.selector) }),
    JUMP_TO_KEYWORDS: (message) => ({ success: jumpToKeywords(message.keywords || []) }),
    SYNC_MONITOR_STATE: (message) => {
        applyStopInteractionState(message);
        return { success: true };
    }
};

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (Object.hasOwn(contentMessageHandlers, message.type)) {
        sendResponse(contentMessageHandlers[message.type](message));
    }

    return true;
});

requestInitialMonitorStateSync();
console.log('Auto Refresh & Page Monitor content script loaded');
