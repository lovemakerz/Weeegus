(function () {
  let busy = false;
  let statusKey = 'stopped';
  let latest = null;
  let lastFailure = '';
  let hooks = {};
  let announcementBusy = false;
  let announcementTimer = null;
  const ANNOUNCEMENT_VERSION = '0.4.272'; // Feature introduction, keep fixed in later app releases.
  const text = (key) => window.WeeegusSteamInputBridgeMessages.text(window.WeeegusI18n?.getLocale?.() || 'en', key);
  const panel = () => document.querySelector('#steamInputBridgePanel');
  function presentation(result = {}) {
    const blocked = !result.supported || result.restartRequired;
    let next = result.nextAction || (result.installed ? 'setup' : 'install');
    if (result.active && result.reason === 'ready') next = 'stop';
    if (result.installed && result.reason === 'restartSteam') next = 'setup';
    return {
      components: !result.installed ? 'missing' : result.restartRequired ? 'restartWindows' : result.installationIssue ? 'installIncomplete' : 'installed',
      steam: result.configured ? 'configured' : 'notConfigured',
      controller: result.active && result.reason === 'ready' ? 'running' : result.active ? 'notTested' : 'idle',
      hint: !result.supported ? 'unsupported' : result.restartRequired ? 'restartWindows' : result.installationIssue ? 'installIncomplete' : !result.installed ? 'firstStep'
        : result.active ? result.reason : result.configured ? 'nextTest' : 'nextPrepare',
      next, blocked,
    };
  }
  function translate(message = '') {
    document.querySelectorAll('[data-bridge-section-text]').forEach((element) => {
      element.textContent = text(element.dataset.bridgeSectionText);
    });
    const scope = panel();
    scope?.querySelectorAll('[data-bridge-text]').forEach((element) => {
      element.textContent = text(element.dataset.bridgeText);
    });
    if (!latest) return;
    const view = presentation(latest);
    scope?.querySelectorAll('[data-bridge-step]').forEach((element) => {
      const key = element.dataset.bridgeStep;
      element.textContent = text(view[key]);
      element.dataset.complete = String(key === 'components' ? latest.installed && !latest.restartRequired && !latest.installationIssue
        : key === 'steam' ? latest.configured : latest.active && latest.reason === 'ready');
    });
    scope?.querySelectorAll('[data-bridge-action]').forEach((button) => {
      const actionName = button.dataset.bridgeAction;
      if (button.dataset.bridgePrimary) {
        button.dataset.bridgeAction = view.next;
        button.textContent = text(view.next === 'install' && latest.installed ? 'repairButton' : { install: 'installButton', setup: 'setupButton', test: 'startButton', stop: 'stopButton' }[view.next] || 'setupButton');
        button.hidden = view.blocked || !view.next;
        button.disabled = busy || latest.busy || view.blocked;
      } else button.disabled = busy || latest.busy || (actionName !== 'diagnostics' && (!latest.supported || latest.restartRequired))
        || (['setup', 'test', 'configure'].includes(actionName) && !latest.installed)
        || (actionName === 'configure' && !latest.configured)
        || (actionName === 'stop' && !latest.active)
        || (actionName === 'install' && latest.active)
        || (actionName.startsWith('uninstall') && latest.sessions > 0)
        || (actionName === 'uninstall' && !latest.installed);
    });
    const status = document.querySelector('#steamInputBridgeStatus');
    if (status) status.textContent = message || text(view.hint);
  }
  function preview() { return document.body?.classList?.contains('settings-live-preview'); }
  async function refresh() {
    if (busy || preview()) return;
    try {
      const result = await window.weegus?.steamInputBridge?.status?.();
      if (!result) return;
      latest = result;
      statusKey = result.supported ? result.reason : 'unsupported';
      translate();
    } catch (error) {
      window.WeeegusRuntimeDiagnostics?.reportCaught?.('steam-input-bridge:status', error, {}, 'info');
    }
  }
  async function action(name) {
    if (busy || preview()) return;
    busy = true;
    const currentPanel = panel();
    currentPanel?.querySelectorAll('[data-bridge-action]').forEach((button) => { button.disabled = true; });
    const status = document.querySelector('#steamInputBridgeStatus');
    let removalAutoInput = null;
    let removalAutoDisabled = false;
    if (status) status.textContent = text('working');
    try {
      if (name === 'install') {
        const confirmed = await window.WeeegusConfirmDialog?.ask?.({ title: text('title'), message: text('confirm'), icon: 'shield' });
        if (!confirmed) { translate(); return; }
      }
      if (name.startsWith('uninstall')) {
        const confirmed = await window.WeeegusConfirmDialog?.ask?.({ title: text('title'), message: text(name === 'uninstall' ? 'uninstallConfirm' : 'sharedConfirm'), icon: 'shield', danger: true });
        if (!confirmed) { translate(); return; }
        removalAutoInput = document.querySelector('#steamInputBridgeAutoStartToggle');
        if (removalAutoInput) { removalAutoDisabled = removalAutoInput.disabled; removalAutoInput.checked = false; removalAutoInput.disabled = true; }
      }
      const result = await window.weegus?.steamInputBridge?.action?.(name);
      if (result) {
        latest = result;
        if (result.data) {
          hooks.onData?.(result.data);
          const toggle = document.querySelector('#steamInputBridgeAutoStartToggle');
          if (toggle) toggle.checked = result.data.settings?.general?.steamInputBridgeAutoStart === true;
          window.dispatchEvent(new CustomEvent('weegus:controller-settings-persisted', { detail: result.data }));
        }
        statusKey = result.reason || 'stopped';
        translate(result.ok === false || name.startsWith('uninstall') ? result.message : '');
      }
    } catch (error) {
      if (status) status.textContent = text('failed');
      window.WeeegusRuntimeDiagnostics?.reportCaught?.('steam-input-bridge:action', error, { action: name }, 'warn');
    } finally {
      if (removalAutoInput) removalAutoInput.disabled = removalAutoDisabled;
      busy = false;
      const previousMessage = status?.textContent || '';
      translate(previousMessage);
    }
  }
  window.addEventListener('DOMContentLoaded', () => {
    translate();
    void refresh();
    panel()?.querySelectorAll('[data-bridge-action]').forEach((button) => {
      button.addEventListener('click', () => { void action(button.dataset.bridgeAction); });
    });
    // Read only, on opening controller settings; no permanent polling while the bridge is off.
    document.querySelector('[data-settings-nav="controllers"]')?.addEventListener('click', () => { void refresh(); });
    window.weegus?.steamInputBridge?.onFailure?.((message) => {
      if (lastFailure === message) return;
      lastFailure = message;
      const status = document.querySelector('#steamInputBridgeStatus');
      if (status) status.textContent = message;
      window.toast?.(message, 'warning');
    });
  });
  window.addEventListener('weegus:language-changed', () => translate());
  async function maybeAnnounce() {
    if (announcementBusy || !hooks.getData || preview()) return;
    const data = hooks.getData();
    if (!data?.settings || data.settings.general?.steamController2026AnnouncementVersion === ANNOUNCEMENT_VERSION) return;
    if (document.hidden || (typeof document.hasFocus === 'function' && !document.hasFocus())
      || data.settings.onboarding?.status === 'pending' || document.querySelector('dialog[open], .weegus-confirm-overlay')) {
      window.clearTimeout(announcementTimer);
      announcementTimer = window.setTimeout(() => { void maybeAnnounce(); }, 2000);
      return;
    }
    announcementBusy = true;
    try {
      const nativeStatus = await window.weegus?.steamInputBridge?.status?.();
      if (!nativeStatus?.announcementAllowed || !nativeStatus.supported) return;
      const nextData = await window.weegus.data.updateSettings({ general: { steamController2026AnnouncementVersion: ANNOUNCEMENT_VERSION } });
      hooks.onData?.(nextData);
      const ownsController = await window.WeeegusConfirmDialog?.ask?.({ title: text('title'), message: text('announcementQuestion'), confirmLabel: text('yes'), cancelLabel: text('no'), icon: 'shield' });
      if (ownsController) hooks.openOptions?.();
    } catch (error) {
      window.WeeegusRuntimeDiagnostics?.reportCaught?.('steam-controller:announcement', error, {}, 'info');
    } finally { announcementBusy = false; }
  }
  function configure(options = {}) {
    hooks = options;
    window.clearTimeout(announcementTimer);
    announcementTimer = window.setTimeout(() => { void maybeAnnounce(); }, 2000);
  }
  window.addEventListener('beforeunload', () => window.clearTimeout(announcementTimer));
  window.addEventListener('focus', () => { void maybeAnnounce(); });
  window.WeeegusSteamInputBridge = { refresh, action, presentation, configure, maybeAnnounce };
}());
