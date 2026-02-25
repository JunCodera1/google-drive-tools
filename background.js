/**
 * background.js — Service worker for the Google Drive Clipboard extension.
 *
 * Handles toolbar icon clicks and sends a toggle message to the
 * content script on the active tab.
 */

chrome.action.onClicked.addListener((tab) => {
    if (tab.id) {
        chrome.tabs.sendMessage(tab.id, { type: "TOGGLE_PANEL" });
    }
});
