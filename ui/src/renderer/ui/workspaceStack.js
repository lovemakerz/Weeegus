(function () {
  const SCREEN_CONFIG = Object.freeze({
    gameDialog: Object.freeze({ key: 'game', titleSelector: '#gameDialogTitle', fallbackTitle: 'Jeu', closeSelector: '[data-close-game-dialog]' }),
    settingsDialog: Object.freeze({ key: 'settings', titleSelector: '.settings-workspace-title', fallbackTitle: 'Centre de contrôle Weeegus', closeSelector: '#cancelSettingsButton' }),
    aboutDialog: Object.freeze({ key: 'about', titleSelector: '', titleKey: 'topbar.about', fallbackTitle: 'À propos', closeSelector: '' }),
    updateDialog: Object.freeze({ key: 'update', titleSelector: '.update-header h2, .modal-header h2', titleKey: 'update.dialog.title', fallbackTitle: 'Mise à jour', closeSelector: '[data-close-update-dialog]' }),
  });

  const state = {
    initialized: false,
    viewport: null,
    library: null,
    backButton: null,
    title: null,
    stack: [],
    panels: new Map(),
    nested: null,
    settingsPreview: false,
    transitionTimer: 0,
    nestedTimer: 0,
    forwardEntry: null,
    replayingForward: false,
    panelOpeners: new Map(),
    lastHardwareCommandAt: 0,
  };

  function livePreviewLabel() {
    return window.WeeegusI18n?.t?.('settings.livePreview') || 'Live preview';
  }

  function refreshLivePreviewBadge() {
    const badge = state.library?.querySelector?.('.workspace-live-preview-badge');
    if (!badge) return;
    const label = livePreviewLabel();
    const text = badge.querySelector('.workspace-live-preview-badge-text');
    if (text) text.textContent = label;
    badge.setAttribute('aria-label', label);
    badge.setAttribute('title', label);
  }


  function usableOpener(element, panel = null) {
    if (!(element instanceof Element) || !element.isConnected) return null;
    if (panel?.contains?.(element)) return null;
    if (element.matches?.(':disabled, [aria-disabled="true"]')) return null;
    return element;
  }

  function rememberOpener(key, panel = null) {
    const opener = usableOpener(document.activeElement, panel);
    if (opener) state.panelOpeners.set(key, opener);
    return opener || state.panelOpeners.get(key) || null;
  }

  function clearForwardHistory() {
    if (!state.replayingForward) state.forwardEntry = null;
  }

  function reducedMotion() {
    return document.body?.classList?.contains('reduce-motion')
      || window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  }

  function transitionMs() {
    return reducedMotion() ? 0 : 320;
  }

  function configFor(panel) {
    return SCREEN_CONFIG[panel?.id] || {
      key: panel?.id || `screen-${state.panels.size + 1}`,
      fallbackTitle: 'Weeegus',
      closeSelector: '',
    };
  }

  function screenTitle(panel) {
    if (!panel) return window.WeeegusI18n?.t?.('workspace.library') || 'Bibliothèque';
    const config = configFor(panel);
    const element = config.titleSelector ? panel.querySelector?.(config.titleSelector) : null;
    return String(element?.textContent || (config.titleKey ? window.WeeegusI18n?.t?.(config.titleKey) : '') || config.fallbackTitle || 'Weeegus').trim();
  }

  function setPanelAccessibility(panel, active) {
    if (!panel) return;
    panel.toggleAttribute?.('inert', !active);
    panel.setAttribute?.('aria-hidden', active ? 'false' : 'true');
  }

  function updateChrome() {
    const top = state.stack[state.stack.length - 1] || state.library;
    const detailActive = top !== state.library;
    const nestedActive = Boolean(state.nested);
    const title = nestedActive
      ? String(state.nested.title || window.WeeegusI18n?.t?.('workspace.artworkBrowser') || 'Artwork Browser')
      : (detailActive ? screenTitle(top) : (window.WeeegusI18n?.t?.('workspace.library') || 'Bibliothèque'));

    document.body.classList.toggle('workspace-detail-active', detailActive);
    document.body.classList.toggle('workspace-nested-active', nestedActive);
    document.body.dataset.workspaceDepth = String(Math.max(0, state.stack.length - 1) + (nestedActive ? 1 : 0));
    if (state.backButton) {
      const aboutActive = !nestedActive && top?.id === 'aboutDialog';
      state.backButton.hidden = !aboutActive;
      state.backButton.setAttribute('aria-label', window.WeeegusI18n?.t?.('about.backAria') || 'Retour à la bibliothèque');
      state.backButton.title = window.WeeegusI18n?.t?.('about.back') || 'Retour';
    }
    if (state.title) {
      state.title.textContent = title;
      state.title.hidden = !detailActive && !nestedActive;
    }
  }

  function refresh() {
    if (!state.initialized) return;
    const active = state.stack[state.stack.length - 1] || state.library;
    const allScreens = [state.library, ...state.panels.values()];
    allScreens.forEach((panel) => {
      const stackIndex = state.stack.indexOf(panel);
      panel.classList.remove('is-workspace-active', 'is-workspace-before', 'is-workspace-after', 'is-workspace-leaving');
      if (panel === active) panel.classList.add('is-workspace-active');
      else if (stackIndex >= 0 && stackIndex < state.stack.length - 1) panel.classList.add('is-workspace-before');
      else panel.classList.add('is-workspace-after');
      setPanelAccessibility(panel, panel === active || (state.settingsPreview && panel === state.library));
    });
    updateChrome();
  }

  function ensureDialogOpen(dialog) {
    if (!dialog || dialog.open) return;
    try {
      dialog.show?.();
    } catch (_) {
      dialog.setAttribute?.('open', '');
    }
  }

  function observeTitle(panel) {
    const config = configFor(panel);
    const target = config.titleSelector ? panel.querySelector?.(config.titleSelector) : null;
    if (!target || typeof MutationObserver !== 'function') return;
    const observer = new MutationObserver(() => {
      if (state.stack[state.stack.length - 1] === panel && !state.nested) updateChrome();
    });
    observer.observe(target, { subtree: true, childList: true, characterData: true });
  }

  function registerDialog(dialog) {
    if (!dialog || state.panels.has(dialog.id)) return;
    const config = configFor(dialog);
    dialog.classList.add('workspace-screen', 'workspace-dialog-screen', `workspace-screen-${config.key}`);
    dialog.dataset.workspaceKey = config.key;
    dialog.setAttribute('aria-hidden', 'true');
    state.viewport.appendChild(dialog);
    state.panels.set(dialog.id, dialog);
    observeTitle(dialog);

    // Invariant Workspace : un dialogue enregistré qui devient ouvert doit
    // toujours appartenir à la pile. Cela répare aussi les ouvertures directes
    // déclenchées par une API de dialogue pendant une transition rapide.
    if (typeof MutationObserver === 'function') {
      const openObserver = new MutationObserver(() => {
        if (!state.initialized || !dialog.open || state.stack.includes(dialog)) return;
        open(dialog);
      });
      openObserver.observe(dialog, { attributes: true, attributeFilter: ['open'] });
    }

    // Une page Workspace ne se ferme jamais par un clic accidentel dans sa marge.
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    }, true);

    // Sécurité anti-écran vide : si un dialog est fermé directement pendant
    // une bascule LIVE / Annuler, la pile Workspace se réaligne immédiatement
    // sur le dernier écran encore ouvert au lieu de garder un niveau fantôme actif.
    dialog.addEventListener('close', () => {
      // L'événement close peut être livré après une réouverture très rapide.
      // Dans ce cas il appartient à l'ancienne fermeture et ne doit jamais
      // retirer le nouveau panneau actif de la pile Workspace.
      if (!state.initialized || dialog.open) return;
      const index = state.stack.indexOf(dialog);
      if (index < 0) return;
      state.stack = index <= 0 ? [state.library] : state.stack.slice(0, index);
      if (dialog.id === 'settingsDialog') setSettingsPreview(false);
      refresh();
    });
  }

  function init() {
    if (state.initialized) return true;
    const shell = document.querySelector('.app-shell');
    const topbar = shell?.querySelector?.('.topbar');
    const content = shell?.querySelector?.('.content');
    const bottomBar = shell?.querySelector?.('.bottom-bar');
    const radioView = shell?.querySelector?.('#radioView');
    const searchView = shell?.querySelector?.('#searchView');
    if (!shell || !topbar || !content || !bottomBar) return false;

    shell.classList.add('workspace-app-shell');

    const viewport = document.createElement('div');
    viewport.id = 'workspaceViewport';
    viewport.className = 'workspace-viewport';
    viewport.setAttribute('aria-label', 'Espace de travail Weeegus');

    const library = document.createElement('section');
    library.id = 'workspaceLibrary';
    library.className = 'workspace-screen workspace-library-screen is-workspace-active';
    library.dataset.workspaceKey = 'library';
    library.setAttribute('aria-hidden', 'false');

    const livePreviewBadge = document.createElement('div');
    livePreviewBadge.className = 'workspace-live-preview-badge';
    livePreviewBadge.setAttribute('aria-hidden', 'true');

    const livePreviewBadgeDot = document.createElement('span');
    livePreviewBadgeDot.className = 'workspace-live-preview-badge-dot';
    livePreviewBadgeDot.setAttribute('aria-hidden', 'true');

    const livePreviewBadgeText = document.createElement('span');
    livePreviewBadgeText.className = 'workspace-live-preview-badge-text';

    livePreviewBadge.append(livePreviewBadgeDot, livePreviewBadgeText);
    library.append(livePreviewBadge);
    library.append(content);
    if (searchView) library.append(searchView);
    if (radioView) library.append(radioView);
    library.append(bottomBar);
    viewport.appendChild(library);
    shell.appendChild(viewport);

    const back = document.getElementById('aboutWorkspaceBackButton');
    back?.addEventListener('click', () => backAction());

    const titleHost = topbar.querySelector('.titlebar-drag-space') || topbar;
    const title = document.createElement('div');
    title.className = 'workspace-current-title';
    title.hidden = true;
    titleHost.appendChild(title);

    state.viewport = viewport;
    state.library = library;
    state.backButton = back;
    state.title = title;
    state.stack = [library];
    refreshLivePreviewBadge();

    window.addEventListener('weegus:language-changed', () => {
      refreshLivePreviewBadge();
    });

    Object.keys(SCREEN_CONFIG).forEach((id) => registerDialog(document.getElementById(id)));

    window.addEventListener('keydown', (event) => {
      if (event.defaultPrevented) return;
      // Le panneau Linux en surcouche consomme Échap en priorité (fermeture du panneau seul,
      // sans quitter l'écran « Modifier le jeu »).
      if (event.key === 'Escape' && document.querySelector('#gameDialog #gameLinuxOptions[open]')) return;
      const visibleChoice = document.querySelector('#sgdbCandidatePicker:not(.hidden), #gameCategoryPicker:not(.hidden)');
      if (visibleChoice) return;

      const browserBack = event.key === 'BrowserBack' || (event.altKey && event.key === 'ArrowLeft');
      const browserForward = event.key === 'BrowserForward' || (event.altKey && event.key === 'ArrowRight');
      if (browserBack || browserForward) {
        event.preventDefault();
        handleNavigationCommand(browserBack ? 'back' : 'forward');
        return;
      }

      if (event.key === 'Escape' && (state.nested || state.stack.length > 1)) {
        event.preventDefault();
        backAction();
      }
    }, true);

    // Fallback Chromium pour les boutons latéraux de souris. Sous Windows,
    // BrowserWindow.app-command reste la source principale et la plus fiable.
    window.addEventListener('mousedown', (event) => {
      if (event.button !== 3 && event.button !== 4) return;
      event.preventDefault();
      event.stopPropagation();
      handleNavigationCommand(event.button === 3 ? 'back' : 'forward');
    }, true);

    window.weegus?.app?.onNavigationCommand?.((command) => handleNavigationCommand(command));

    state.initialized = true;
    refresh();
    return true;
  }

  function open(panel) {
    if (!state.initialized && !init()) return false;
    if (!panel) return false;
    if (!state.panels.has(panel.id)) registerDialog(panel);

    // Une réouverture peut arriver pendant les 320 ms de fermeture (double clic,
    // navigation matérielle ou smoke rapide). L'ancien timer ne doit jamais
    // refermer ensuite un écran qui vient d'être remis au sommet de la pile.
    window.clearTimeout(state.transitionTimer);
    state.transitionTimer = 0;

    rememberOpener(panel.id, panel);
    clearForwardHistory();
    ensureDialogOpen(panel);

    const existingIndex = state.stack.indexOf(panel);
    if (existingIndex >= 0) state.stack = state.stack.slice(0, existingIndex + 1);
    else state.stack.push(panel);

    panel.classList.remove('modal-opening', 'modal-closing', 'is-workspace-leaving');
    refresh();
    window.requestAnimationFrame(() => panel.classList.add('workspace-entered'));
    return true;
  }

  function finalizeDialogClose(panel, returnValue = '') {
    panel.classList.remove('workspace-entered', 'is-workspace-leaving', 'modal-opening', 'modal-closing');
    try {
      if (panel.open) panel.close?.(returnValue);
      else panel.removeAttribute?.('open');
    } catch (_) {
      panel.removeAttribute?.('open');
      panel.dispatchEvent?.(new Event('close'));
    }
  }

  function close(panel, returnValue = '') {
    if (!state.initialized || !panel) return false;
    const index = state.stack.indexOf(panel);
    if (index < 1) return false;

    if (state.nested?.parent === panel) closeNested(state.nested.element, null, true);
    const removed = state.stack.slice(index);
    state.stack = state.stack.slice(0, index);
    removed.forEach((item) => item.classList.add('is-workspace-leaving'));
    if (panel.id === 'settingsDialog') setSettingsPreview(false);
    refresh();

    window.clearTimeout(state.transitionTimer);
    state.transitionTimer = window.setTimeout(() => {
      removed.reverse().forEach((item) => finalizeDialogClose(item, item === panel ? returnValue : 'cancel'));
      refresh();
    }, transitionMs());
    return true;
  }

  function closeToLibrary(returnValue = 'cancel') {
    if (!state.initialized || state.stack.length <= 1) return false;

    if (state.nested) closeNested(state.nested.element, null, true);
    const removed = state.stack.slice(1);
    state.stack = [state.library];
    removed.forEach((item) => item.classList.add('is-workspace-leaving'));
    if (removed.some((item) => item?.id === 'settingsDialog')) setSettingsPreview(false);
    refresh();

    window.clearTimeout(state.transitionTimer);
    state.transitionTimer = window.setTimeout(() => {
      removed.reverse().forEach((item) => finalizeDialogClose(item, returnValue));
      refresh();
    }, transitionMs());
    return true;
  }

  function triggerConfiguredClose(panel) {
    const config = configFor(panel);
    const closeControl = config.closeSelector ? panel?.querySelector?.(config.closeSelector) : null;
    if (closeControl) {
      closeControl.click();
      return true;
    }
    return close(panel, 'cancel');
  }

  function backAction() {
    if (state.nested) {
      const nested = state.nested;
      state.forwardEntry = {
        type: 'nested',
        opener: state.panelOpeners.get('artwork-browser') || null,
        element: nested.element,
        parent: nested.parent,
        title: nested.title,
      };
      const element = nested.element;
      const closeControl = element?.querySelector?.('[data-artwork-browser-close], [data-workspace-close]');
      if (closeControl) closeControl.click();
      else closeNested(element);
      return true;
    }
    const top = state.stack[state.stack.length - 1];
    if (top && top !== state.library) {
      state.forwardEntry = {
        type: 'panel',
        opener: state.panelOpeners.get(top.id) || null,
        panel: top,
      };
      return triggerConfiguredClose(top);
    }
    return false;
  }

  function forwardAction() {
    const entry = state.forwardEntry;
    if (!entry) return false;
    const opener = usableOpener(entry.opener, entry.panel || null);
    state.forwardEntry = null;
    state.replayingForward = true;
    try {
      if (opener) {
        opener.click();
        return true;
      }
      // À propos ne possède pas de brouillon et peut être rouvert directement.
      if (entry.type === 'panel' && entry.panel?.id === 'aboutDialog') {
        return open(entry.panel);
      }
      return false;
    } finally {
      window.setTimeout(() => { state.replayingForward = false; }, 0);
    }
  }

  function handleNavigationCommand(command = '') {
    const normalized = String(command || '').toLowerCase();
    if (normalized !== 'back' && normalized !== 'forward') return false;
    const now = Date.now();
    if (now - state.lastHardwareCommandAt < 90) return false;
    state.lastHardwareCommandAt = now;
    return normalized === 'back' ? backAction() : forwardAction();
  }

  function openNested(element, { parent = null, title = 'Artwork Browser' } = {}) {
    if (!state.initialized && !init()) return false;
    if (!element) return false;
    const host = parent || state.stack[state.stack.length - 1];
    if (!host || host === state.library) return false;
    rememberOpener('artwork-browser', element);
    clearForwardHistory();
    if (element.parentElement !== host) host.appendChild(element);
    window.clearTimeout(state.nestedTimer);
    const parentCard = host.querySelector?.(':scope > .modal-card') || host.querySelector?.('.modal-card') || null;
    state.nested = { element, parent: host, parentCard, title: String(title || 'Artwork Browser') };
    host.classList.add('workspace-has-nested');
    parentCard?.setAttribute?.('aria-hidden', 'true');
    parentCard?.setAttribute?.('inert', '');
    element.removeAttribute?.('inert');
    element.setAttribute?.('aria-hidden', 'false');
    element.classList.remove('hidden', 'workspace-nested-closing');
    element.classList.add('workspace-nested-panel');
    window.requestAnimationFrame(() => element.classList.add('is-workspace-nested-active'));
    updateChrome();
    return true;
  }

  function closeNested(element, afterClose = null, immediate = false) {
    if (!state.nested || (element && state.nested.element !== element)) {
      afterClose?.();
      return false;
    }
    const nested = state.nested;
    state.nested = null;
    nested.parent?.classList?.remove('workspace-has-nested');
    nested.parentCard?.removeAttribute?.('inert');
    nested.parentCard?.setAttribute?.('aria-hidden', 'false');
    nested.element?.setAttribute?.('inert', '');
    nested.element?.setAttribute?.('aria-hidden', 'true');
    nested.element?.classList?.remove('is-workspace-nested-active');
    nested.element?.classList?.add('workspace-nested-closing');
    updateChrome();
    window.clearTimeout(state.nestedTimer);
    state.nestedTimer = window.setTimeout(() => {
      nested.element?.classList?.remove('workspace-nested-closing');
      afterClose?.();
    }, immediate ? 0 : transitionMs());
    return true;
  }

  function setNestedTitle(title = '') {
    if (!state.nested) return;
    state.nested.title = String(title || 'Artwork Browser');
    updateChrome();
  }

  function setSettingsPreview(enabled, layout = {}) {
    state.settingsPreview = Boolean(enabled);
    document.body.classList.toggle('workspace-settings-preview', state.settingsPreview);
    refreshLivePreviewBadge();

    const viewport = state.viewport;
    const variables = [
      '--workspace-live-settings-width',
      '--workspace-live-preview-width',
      '--workspace-live-gap',
      '--workspace-live-edge',
    ];
    if (state.settingsPreview && viewport) {
      const settingsWidth = Number(layout.settingsWidth || layout.panelWidth);
      const previewWidth = Number(layout.previewWidth || layout.mainWidth);
      const gap = Number(layout.gap);
      const edge = Number(layout.edge);
      if (Number.isFinite(settingsWidth) && settingsWidth > 0) viewport.style.setProperty('--workspace-live-settings-width', `${Math.round(settingsWidth)}px`);
      if (Number.isFinite(previewWidth) && previewWidth > 0) viewport.style.setProperty('--workspace-live-preview-width', `${Math.round(previewWidth)}px`);
      if (Number.isFinite(gap) && gap > 0) viewport.style.setProperty('--workspace-live-gap', `${Math.round(gap)}px`);
      if (Number.isFinite(edge) && edge >= 0) viewport.style.setProperty('--workspace-live-edge', `${Math.round(edge)}px`);
    } else if (viewport) {
      variables.forEach((name) => viewport.style.removeProperty(name));
    }

    refresh();

    // La fenêtre native et les deux pages changent de largeur ensemble. Deux passes
    // de resize resynchronisent les grilles, observers et médias animés après l'extension.
    window.requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
    window.setTimeout(() => window.dispatchEvent(new Event('resize')), transitionMs() + 36);
  }

  function isEnabled() {
    return state.initialized;
  }

  function activeKey() {
    if (state.nested) return 'artwork-browser';
    return state.stack[state.stack.length - 1]?.dataset?.workspaceKey || 'library';
  }

  window.WeeegusWorkspaceStack = {
    init,
    open,
    close,
    closeToLibrary,
    openNested,
    closeNested,
    setNestedTitle,
    setSettingsPreview,
    back: backAction,
    forward: forwardAction,
    handleNavigationCommand,
    isEnabled,
    activeKey,
    ...(window.weegus?.app?.smokeHarness === true ? {
      smokeDebugState: () => ({
        initialized: state.initialized,
        stack: state.stack.map((item) => item?.id || item?.dataset?.workspaceKey || ''),
        openPanels: Array.from(state.panels.values()).filter((item) => item?.open).map((item) => item.id),
        transitionTimer: Number(state.transitionTimer || 0),
      }),
    } : {}),
  };

  window.addEventListener('DOMContentLoaded', init);
}());
