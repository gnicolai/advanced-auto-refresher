/**
 * Popup: global URL blacklist / whitelist editor.
 */
import { elements } from './dom.js';

const STORAGE_KEYS = {
    blacklist: 'urlBlacklist',
    whitelist: 'urlWhitelist'
};

export async function loadUrlLists() {
    const result = await chrome.storage.sync.get([STORAGE_KEYS.blacklist, STORAGE_KEYS.whitelist]);
    renderUrlList(elements.blacklistList, result[STORAGE_KEYS.blacklist] || [], 'blacklist');
    renderUrlList(elements.whitelistList, result[STORAGE_KEYS.whitelist] || [], 'whitelist');
}

function renderUrlList(container, urls, type) {
    container.innerHTML = '';
    urls.forEach((url) => {
        const item = document.createElement('li');
        const label = document.createElement('span');
        label.textContent = url;
        const removeButton = document.createElement('button');
        removeButton.textContent = 'x';
        removeButton.addEventListener('click', () => removeUrl(type, url));
        item.append(label, removeButton);
        container.appendChild(item);
    });
}

async function addUrl(type) {
    const input = type === 'blacklist' ? elements.blacklistUrl : elements.whitelistUrl;
    const url = input.value.trim();
    if (!url) return;

    const key = STORAGE_KEYS[type];
    const result = await chrome.storage.sync.get([key]);
    const urls = result[key] || [];
    if (!urls.includes(url)) {
        urls.push(url);
        await chrome.storage.sync.set({ [key]: urls });
    }
    input.value = '';
    await loadUrlLists();
}

async function removeUrl(type, url) {
    const key = STORAGE_KEYS[type];
    const result = await chrome.storage.sync.get([key]);
    const urls = (result[key] || []).filter((item) => item !== url);
    await chrome.storage.sync.set({ [key]: urls });
    await loadUrlLists();
}

export function setupUrlListEvents() {
    elements.blacklistToggle.addEventListener('click', () => {
        elements.blacklistToggle.closest('.collapsible').classList.toggle('collapsed');
    });

    elements.tabs.forEach((tab) => {
        tab.addEventListener('click', () => {
            elements.tabs.forEach((item) => item.classList.remove('active'));
            elements.tabContents.forEach((content) => content.classList.remove('active'));
            tab.classList.add('active');
            document.getElementById(`${tab.dataset.tab}Tab`).classList.add('active');
        });
    });

    elements.addBlacklist.addEventListener('click', () => addUrl('blacklist'));
    elements.addWhitelist.addEventListener('click', () => addUrl('whitelist'));
    elements.blacklistUrl.addEventListener('keypress', (event) => {
        if (event.key === 'Enter') addUrl('blacklist');
    });
    elements.whitelistUrl.addEventListener('keypress', (event) => {
        if (event.key === 'Enter') addUrl('whitelist');
    });
}
