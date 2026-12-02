/**
 * Auto Refresh & Page Monitor - Dashboard page.
 * Lists the monitored tabs and the local event log, refreshed every 2 s.
 */
import * as i18n from '../popup/i18n.js';

const elements = {
  languageSelector: document.getElementById('languageSelector'),
  refreshDashboard: document.getElementById('refreshDashboard'),
  clearEvents: document.getElementById('clearEvents'),
  eventFilters: document.getElementById('eventFilters'),
  tabList: document.getElementById('tabList'),
  eventList: document.getElementById('eventList'),
  emptyTabs: document.getElementById('emptyTabs'),
  emptyEvents: document.getElementById('emptyEvents'),
  statTotal: document.getElementById('statTotal'),
  statActive: document.getElementById('statActive'),
  statPaused: document.getElementById('statPaused'),
  statEvents: document.getElementById('statEvents'),
  toast: document.getElementById('toast')
};

const REFRESH_MS = 2000;
let dashboardState = { tabs: [], events: [], now: Date.now() };
let activeFilter = 'all';
let refreshTimer = null;

function t(key, fallback = '') {
  return i18n.t(key, fallback);
}

async function initDashboard() {
  try {
    await i18n.init();
    i18n.createLanguageSelector(elements.languageSelector);
  } catch (error) {
    console.error('Dashboard i18n failed:', error);
  }

  elements.refreshDashboard.addEventListener('click', loadDashboardState);
  elements.clearEvents.addEventListener('click', clearEventLog);
  elements.eventFilters.addEventListener('click', handleFilterClick);
  elements.tabList.addEventListener('click', handleTabAction);

  await loadDashboardState();
  refreshTimer = window.setInterval(loadDashboardState, REFRESH_MS);
}

async function loadDashboardState() {
  try {
    const response = await chrome.runtime.sendMessage({ type: 'GET_DASHBOARD_STATE' });
    if (!response?.success) {
      throw new Error(response?.error || 'Dashboard state unavailable');
    }

    dashboardState = response;
    renderDashboard();
  } catch (error) {
    showToast(`${t('dashboard.errorLoad', 'Could not load dashboard')}: ${error.message}`);
  }
}

function renderDashboard() {
  renderStats();
  renderTabs();
  renderEvents();
}

function renderStats() {
  const tabs = dashboardState.tabs || [];
  const active = tabs.filter((tab) => tab.isActive).length;
  elements.statTotal.textContent = tabs.length;
  elements.statActive.textContent = active;
  elements.statPaused.textContent = Math.max(0, tabs.length - active);
  elements.statEvents.textContent = (dashboardState.events || []).length;
}

function renderTabs() {
  const tabs = dashboardState.tabs || [];
  elements.tabList.innerHTML = '';
  elements.emptyTabs.classList.toggle('hidden', tabs.length > 0);

  for (const tab of tabs) {
    elements.tabList.appendChild(createTabRow(tab));
  }
}

function createTabRow(tab) {
  const row = document.createElement('article');
  row.className = 'tab-row';

  const monitoring = Array.isArray(tab.monitoring) && tab.monitoring.length
    ? tab.monitoring.map((item) => t(`dashboard.monitoring_${item}`, item)).join(', ')
    : t('dashboard.monitoring_none', 'None');
  const status = getTabStatus(tab);
  const nextRefresh = tab.pendingRefresh
    ? t('dashboard.pendingRefresh', 'Refreshing...')
    : formatRemaining(tab.remainingMs);
  const lastValue = formatLastValue(tab);

  row.innerHTML = `
    <div>
      <div class="tab-title">
        ${tab.favIconUrl ? `<img class="favicon" src="${escapeAttr(tab.favIconUrl)}" alt="">` : '<span class="favicon"></span>'}
        <span class="truncate">${escapeHtml(tab.title || t('dashboard.untitledTab', 'Untitled tab'))}</span>
      </div>
      <div class="url truncate">${escapeHtml(tab.url || t('dashboard.noUrl', 'No URL available'))}</div>
    </div>
    <div>
      <div class="status-line">
        <span class="pill ${status.className}">${escapeHtml(status.label)}</span>
        ${tab.exists ? '' : `<span class="pill error">${escapeHtml(t('dashboard.closedTab', 'Closed'))}</span>`}
      </div>
      <div class="meta-line">
        <span class="meta">${escapeHtml(t('dashboard.monitoringLabel', 'Monitoring'))}: ${escapeHtml(monitoring)}</span>
        <span class="meta">${escapeHtml(t('dashboard.nextRefresh', 'Next'))}: ${escapeHtml(nextRefresh)}</span>
        <span class="meta">${escapeHtml(lastValue)}</span>
      </div>
    </div>
    <div class="row-actions">
      <button class="btn btn-secondary" data-action="open" data-tab-id="${tab.tabId}" ${tab.exists ? '' : 'disabled'}>${escapeHtml(t('dashboard.actionOpen', 'Open'))}</button>
      <button class="btn btn-primary" data-action="toggle" data-tab-id="${tab.tabId}" ${tab.exists ? '' : 'disabled'}>${escapeHtml(tab.isActive ? t('dashboard.actionPause', 'Pause') : t('dashboard.actionResume', 'Resume'))}</button>
      <button class="btn btn-secondary" data-action="stop" data-tab-id="${tab.tabId}" ${tab.isActive ? '' : 'disabled'}>${escapeHtml(t('dashboard.actionStop', 'Stop'))}</button>
      <button class="btn btn-danger" data-action="remove" data-tab-id="${tab.tabId}">${escapeHtml(t('dashboard.actionRemove', 'Remove'))}</button>
    </div>
  `;

  return row;
}

function getTabStatus(tab) {
  if (tab.pendingRefresh) {
    return { label: t('dashboard.statusRefreshing', 'Refreshing'), className: 'paused' };
  }
  if (tab.isActive) {
    return { label: t('dashboard.statusActive', 'Active'), className: 'active' };
  }
  if (tab.pausedByUrlLock) {
    return { label: t('dashboard.statusUrlLocked', 'URL lock'), className: 'paused' };
  }
  return { label: t('dashboard.statusPaused', 'Paused'), className: 'paused' };
}

function formatLastValue(tab) {
  if (tab.numericValue !== null && tab.numericValue !== undefined) {
    return `${t('dashboard.lastNumber', 'Number')}: ${tab.numericValue}`;
  }
  if (tab.textPreview) {
    return `${t('dashboard.lastText', 'Text')}: ${truncate(tab.textPreview, 80)}`;
  }
  if (tab.noiseFilterEnabled) {
    return `${t('dashboard.noiseFilter', 'Noise filter')}: ${tab.noiseFilterKeywordCount}`;
  }
  return `${t('dashboard.lastValue', 'Last value')}: --`;
}

function renderEvents() {
  const events = getFilteredEvents();
  elements.eventList.innerHTML = '';
  elements.emptyEvents.classList.toggle('hidden', events.length > 0);

  for (const event of events) {
    elements.eventList.appendChild(createEventRow(event));
  }
}

function createEventRow(event) {
  const row = document.createElement('article');
  row.className = 'event-row';
  const typeLabel = t(`dashboard.event_${event.type}`, humanizeEventType(event.type));
  const details = formatEventDetails(event.details);

  row.innerHTML = `
    <div class="event-time">${escapeHtml(formatDate(event.timestamp))}</div>
    <div>
      <div class="event-title">${escapeHtml(typeLabel)}</div>
      <div class="event-details truncate">${escapeHtml(event.title || event.url || t('dashboard.unknownTab', 'Unknown tab'))}</div>
      ${details ? `<div class="event-details">${escapeHtml(details)}</div>` : ''}
    </div>
    <div><span class="pill ${event.category === 'error' ? 'error' : event.category === 'alert' ? 'active' : ''}">${escapeHtml(t(`dashboard.category_${event.category}`, event.category))}</span></div>
  `;

  return row;
}

function getFilteredEvents() {
  const events = dashboardState.events || [];
  if (activeFilter === 'all') {
    return events;
  }
  return events.filter((event) => event.category === activeFilter);
}

async function handleTabAction(event) {
  const button = event.target.closest('button[data-action]');
  if (!button) {
    return;
  }

  const tabId = Number(button.dataset.tabId);
  const action = button.dataset.action;
  const messageType = {
    open: 'DASHBOARD_OPEN_TAB',
    toggle: 'DASHBOARD_TOGGLE_TAB',
    stop: 'DASHBOARD_STOP_TAB',
    remove: 'DASHBOARD_REMOVE_TAB_STATE'
  }[action];

  if (!messageType) {
    return;
  }

  button.disabled = true;
  try {
    const response = await chrome.runtime.sendMessage({ type: messageType, tabId });
    if (!response?.success) {
      throw new Error(response?.error || 'Action failed');
    }
    await loadDashboardState();
  } catch (error) {
    showToast(error.message);
  } finally {
    button.disabled = false;
  }
}

function handleFilterClick(event) {
  const button = event.target.closest('button[data-filter]');
  if (!button) {
    return;
  }

  activeFilter = button.dataset.filter;
  elements.eventFilters.querySelectorAll('.filter').forEach((item) => {
    item.classList.toggle('active', item === button);
  });
  renderEvents();
}

async function clearEventLog() {
  try {
    const response = await chrome.runtime.sendMessage({ type: 'DASHBOARD_CLEAR_EVENT_LOG' });
    if (!response?.success) {
      throw new Error(response?.error || 'Clear failed');
    }
    await loadDashboardState();
  } catch (error) {
    showToast(error.message);
  }
}

function formatRemaining(ms) {
  if (ms === null || ms === undefined) {
    return '--';
  }
  const seconds = Math.max(0, Math.ceil(Number(ms) / 1000));
  if (seconds >= 60) {
    return `${Math.ceil(seconds / 60)}m`;
  }
  return `${seconds}s`;
}

function formatDate(timestamp) {
  try {
    return new Date(timestamp).toLocaleString(getUiLocale());
  } catch {
    return '--';
  }
}

function getUiLocale() {
  return i18n.getUiLocale();
}

function formatEventDetails(details = {}) {
  const entries = Object.entries(details || {})
    .filter(([, value]) => value !== null && value !== undefined && value !== '')
    .map(([key, value]) => `${humanizeEventType(key)}: ${Array.isArray(value) ? value.join(', ') : value}`);
  return entries.join(' | ');
}

function humanizeEventType(value = '') {
  return String(value || '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function truncate(value = '', maxLength = 80) {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  return text.length > maxLength ? `${text.slice(0, maxLength - 1)}...` : text;
}

function escapeHtml(value = '') {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeAttr(value = '') {
  return escapeHtml(value).replace(/`/g, '&#96;');
}

function showToast(message) {
  elements.toast.textContent = message;
  elements.toast.classList.remove('hidden');
  window.setTimeout(() => elements.toast.classList.add('hidden'), 3500);
}

window.addEventListener('beforeunload', () => {
  if (refreshTimer) {
    clearInterval(refreshTimer);
  }
});

initDashboard();
