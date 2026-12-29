/* Weeegus Rust — pont de compatibilité renderer ↔ backend Rust (remplace l'ancien preload Electron).
   Expose exactement `window.weegus` attendu par l'interface, au-dessus de l'API Tauri v2. */
(function () {
  'use strict';
  const internals = window.__TAURI_INTERNALS__ || null;
  const invokeRaw = internals && typeof internals.invoke === 'function'
    ? (cmd, args) => internals.invoke(cmd, args)
    : () => Promise.reject(new Error('API Tauri indisponible.'));
  const invoke = (channel, args = []) => invokeRaw('weegus_ipc', { channel, args });
  window.addEventListener('error', (event) => {
    try { invoke('weegus:diagnostics:report', [{ level: 'fatal', source: 'shim.window.error', message: String(event.message || '') + ' @ ' + String(event.filename || '') + ':' + String(event.lineno || 0) + ' — ' + String(event.error?.stack || '') }]); } catch (_) {}
  });
  window.addEventListener('unhandledrejection', (event) => {
    try { invoke('weegus:diagnostics:report', [{ level: 'error', source: 'shim.unhandledrejection', message: String(event.reason?.stack || event.reason || '') }]); } catch (_) {}
  });
  // Remonte les erreurs/avertissements console du renderer dans le journal Weeegus (throttlé).
  (function forwardRendererConsole() {
    const state = { count: 0, seen: new Map() };
    const forward = (level, args) => {
      try {
        if (state.count >= 80) return;
        const text = args.map((value) => {
          try { return typeof value === 'string' ? value : (value && value.stack) || JSON.stringify(value); } catch (_) { return String(value); }
        }).join(' ');
        if (!text || text.startsWith('[weegus-shim]')) return;
        const key = level + '|' + text.slice(0, 140);
        const now = Date.now();
        if (now - (state.seen.get(key) || 0) < 1500) return;
        state.seen.set(key, now);
        state.count += 1;
        invoke('weegus:diagnostics:report', [{ level, source: 'renderer.console', message: text.slice(0, 1500) }]).catch(() => {});
      } catch (_) {}
    };
    ['error', 'warn'].forEach((level) => {
      const original = console[level];
      if (typeof original !== 'function') return;
      console[level] = function (...args) {
        forward(level, args);
        return original.apply(this, args);
      };
    });
  })();
  const PLATFORM = /Windows/i.test(navigator.userAgent || '') ? 'windows' : (/Mac/i.test(navigator.userAgent || '') ? 'macos' : 'linux');

  function listen(eventName, callback) {
    if (typeof callback !== 'function' || !internals || typeof internals.transformCallback !== 'function') return () => {};
    let disposed = false;
    let eventIdPromise = null;
    try {
      const handler = internals.transformCallback((event) => {
        try { callback(event?.payload); } catch (error) { console.error('[weegus-shim] event', eventName, error); }
      });
      eventIdPromise = invokeRaw('plugin:event|listen', { event: eventName, target: { kind: 'Any' }, handler });
      if (eventIdPromise && typeof eventIdPromise.then === 'function') {
        eventIdPromise = eventIdPromise.then((eventId) => {
          if (disposed) {
            try { invokeRaw('plugin:event|unlisten', { event: eventName, eventId }); } catch (_) {}
          }
          return eventId;
        }).catch(() => null);
      }
    } catch (_) { return () => {}; }
    return () => {
      disposed = true;
      if (eventIdPromise && typeof eventIdPromise.then === 'function') {
        eventIdPromise.then((eventId) => { if (eventId !== null && eventId !== undefined) { try { invokeRaw('plugin:event|unlisten', { event: eventName, eventId }); } catch (_) {} } }).catch(() => {});
      }
    };
  }

  function fileToUrl(filePath) {
    const value = String(filePath || '').trim();
    if (!value) return '';
    try {
      const encoded = encodeURIComponent(value);
      return PLATFORM === 'windows'
        ? `http://weegus-media.localhost/local/${encoded}`
        : `weegus-media://local/${encoded}`;
    } catch (_) { return ''; }
  }

  // Synchronise la classe body.is-maximized (masque les poignées de redimensionnement en plein écran fenêtré).
  let frameSyncTimer = 0;
  const runFrameSync = () => invoke('weegus:window:is-maximized')
    .then((maximized) => { document.body?.classList.toggle('is-maximized', Boolean(maximized)); })
    .catch(() => {});
  const syncWindowFrameState = (immediate = false) => {
    window.clearTimeout(frameSyncTimer);
    if (immediate) { runFrameSync(); return; }
    frameSyncTimer = window.setTimeout(runFrameSync, 100);
  };
  window.addEventListener('resize', () => syncWindowFrameState(false));
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { syncWindowFrameState(true); try { listen('tauri://resize', () => syncWindowFrameState(false)); } catch (_) {} }, { once: true });
  else { syncWindowFrameState(true); try { listen('tauri://resize', () => syncWindowFrameState(false)); } catch (_) {} }

  const shim = {
    rust: true,
    platform: PLATFORM,
    window: {
      minimize: () => invoke('weegus:window:minimize'),
      toggleMaximize: () => invoke('weegus:window:toggle-maximize').then((result) => { syncWindowFrameState(true); return result; }),
      close: () => invoke('weegus:window:close'),
      setLivePreviewLayout: (enabled, options) => invoke('weegus:window:set-live-preview-layout', [enabled, options || {}]),
      setModalFitLayout: (enabled, options) => invoke('weegus:window:set-modal-fit-layout', [enabled, options || {}]),
    },
    data: {
      get: () => invoke('weegus:data:get'),
      paths: () => invoke('weegus:data:paths'),
      reset: () => invoke('weegus:data:reset'),
      updateSettings: (patch) => invoke('weegus:data:update-settings', [patch]),
      updateSettingsAndCategories: (patch, categories) => invoke('weegus:data:update-settings-and-categories', [patch, categories]),
    },
    steamInputBridge: {
      status: () => invoke('weegus:steam-input-bridge:status'),
      action: (action) => invoke('weegus:steam-input-bridge:action', [String(action || '')]),
      onFailure: (callback) => listen('weegus:steam-input-bridge:failure', (message) => callback && callback(String(message || ''))),
    },
    radio: {
      save: (patch = {}) => invoke('weegus:radio:save', [patch]),
      resolve: (sourceUrl = '') => invoke('weegus:radio:resolve', [String(sourceUrl || '')]),
      test: (sourceUrl = '') => invoke('weegus:radio:test', [String(sourceUrl || '')]),
      metadata: (metadataUrl = '') => invoke('weegus:radio:metadata', [String(metadataUrl || '')]),
      onEvent: (callback) => listen('weegus:radio:event', (payload) => callback && callback(payload || {})),
    },
    recent: {
      remove: (identity = {}) => invoke('weegus:recent:remove', [identity]),
    },
    survival: {
      status: () => invoke('weegus:survival:status'),
      setEnabled: (enabled) => invoke('weegus:survival:set-enabled', [Boolean(enabled)]),
      reportEvent: (eventId) => invoke('weegus:survival:report-event', [String(eventId || '')]),
      discover: (id) => invoke('weegus:survival:discover', [String(id || '')]),
      recordScore: (gameId, score) => invoke('weegus:survival:record-score', [String(gameId || ''), Number(score) || 0]),
    },
    media: {
      signatures: (paths = []) => invoke('weegus:media:signatures', [paths]),
    },
    animatedCovers: {
      lookup: (paths = []) => invoke('weegus:animated-covers:lookup', [paths]),
      prepare: (paths = [], options = {}) => invoke('weegus:animated-covers:prepare', [paths, options]),
      migrate: (options = {}) => invoke('weegus:animated-covers:migrate', [options]),
      cancelMigration: () => invoke('weegus:animated-covers:cancel-migration'),
      stats: () => invoke('weegus:animated-covers:stats'),
      clear: () => invoke('weegus:animated-covers:clear'),
      setGameMode: (active = false) => invoke('weegus:animated-covers:set-game-mode', [Boolean(active)]),
      onMigrationProgress: (callback) => listen('weegus:animated-covers:migration-progress', (payload) => callback && callback(payload || {})),
      onGameMode: (callback) => listen('weegus:animated-covers:game-mode', (active) => callback && callback(Boolean(active))),
    },
    themePresets: {
      exportFile: (payload) => invoke('weegus:theme-presets:export', [payload]),
      importFile: () => invoke('weegus:theme-presets:import'),
    },
    backup: {
      exportFile: () => invoke('weegus:backup:export'),
      importFile: () => invoke('weegus:backup:import'),
    },
    dialog: {
      pickGame: () => invoke('weegus:dialog:pick-game'),
      resolveLaunchDropPaths: (paths) => invoke('weegus:dialog:resolve-launch-drop-paths', [paths]),
      pickArtwork: (kind) => invoke('weegus:dialog:pick-artwork', [kind]),
      pickArtworkFolder: () => invoke('weegus:dialog:pick-artwork-folder'),
      pickLosslessDll: (options = {}) => invoke('weegus:dialog:pick-lossless-dll', [options.title || '', options.currentPath || '', options.allFilesLabel || '']),
      resolveArtworkDropPaths: (paths) => invoke('weegus:dialog:resolve-artwork-drop-paths', [paths]),
    },
    artwork: {
      scrapeSteamGridDb: (payload) => invoke('weegus:artwork:scrape-steamgriddb', [payload]),
      browseSteamGridDb: (payload) => invoke('weegus:artwork:browse-steamgriddb', [payload]),
      cleanupTemporary: (paths, keepPaths) => invoke('weegus:artwork:cleanup-temporary', [paths, keepPaths]),
      prepareLocal: (payload) => invoke('weegus:artwork:prepare-local', [payload]),
      prepareExecutableIconCover: (payload) => invoke('weegus:artwork:prepare-executable-icon-cover', [payload]),
      previewDataUrl: (sourcePath, options = {}) => invoke('weegus:artwork:preview-data-url', [sourcePath, options]),
    },
    game: {
      add: (payload, options = {}) => invoke('weegus:game:add', [payload, options]),
      cancelAdd: (progressToken = '') => invoke('weegus:game:add-cancel', [String(progressToken || '')]),
      onAddProgress: (callback) => listen('weegus:game:add-progress', (payload) => callback && callback(payload || {})),
      update: (gameId, patch) => invoke('weegus:game:update', [gameId, patch]),
      storage: (game) => invoke('weegus:game:storage', [game]),
      removeWithOptions: async (gameId) => {
        try {
          const data = await invoke('weegus:data:get');
          const game = (data?.games || []).find((g) => g.id === gameId);
          if (!game) return { cancelled: true };
          const folderInfo = await invoke('weegus:game:folder', [gameId]).catch(() => ({}));
          const folder = String(folderInfo?.folder || '');
          const ask = (options) => (window.WeeegusConfirmDialog?.ask ? window.WeeegusConfirmDialog.ask({ ...options, variant: 'game-removal' }) : Promise.resolve(false));
          const title = game.title || 'Weeegus';
          const tKey = (key, vars, fallback) => {
            const translated = window.WeeegusI18n?.t?.(key, vars);
            return translated && translated !== key ? translated : fallback;
          };
          const tr = (key, vars = {}) => tKey(key, vars, key);
          const cancelLabel = tKey('common.cancel', {}, 'Cancel');
          // V0.5.10 — Jeu ajouté à Weeegus depuis un launcher (Steam, Heroic, Lutris, Faugus,
          // Quiver, Decomp Buddy, RecompLauncher…) : on ne propose QUE le retrait de Weeegus.
          // Ses fichiers, son préfixe et ses données appartiennent au launcher d'origine.
          const source = game.source && typeof game.source === 'object' ? game.source : {};
          const sourceProvider = String(source.providerId || source.storeId || game.providerId || game.storeId || '').trim().toLowerCase();
          const sourceExternal = String(source.externalId || game.externalId || '').trim();
          const sourceTarget = String(source.launchTarget || game.launch?.target || game.launchTarget || '').trim().toLowerCase();
          const launcherLinked = Boolean(sourceProvider || sourceExternal || /^(steam|heroic|com\.epicgames\.launcher|epicgameslauncher|goggalaxy|amazon-games|origin|origin2|uplay|ubisoftconnect|msgamelaunch|ms-xbl-|xbox):/.test(sourceTarget));
          if (launcherLinked) {
            const launcherNames = {
              steam: 'Steam', heroic: 'Heroic', lutris: 'Lutris', faugus: 'Faugus',
              quiver: 'Quiver Launcher', decompbuddy: 'Decomp Buddy', recomplauncher: 'RecompLauncher',
              epic: 'Epic Games', gog: 'GOG', amazon: 'Amazon Games', ubisoft: 'Ubisoft Connect',
              xbox: 'Xbox', origin: 'Origin', ea: 'EA',
            };
            const launcherName = launcherNames[sourceProvider] || (sourceProvider ? sourceProvider.charAt(0).toUpperCase() + sourceProvider.slice(1) : '');
            const detail = launcherName
              ? tr('sources.remove.launcherDetail', { launcher: launcherName })
              : tr('sources.remove.launcherDetailGeneric');
            const accepted = await ask({
              kicker: tr('sources.remove.kicker'),
              title: tr('sources.remove.title'),
              icon: 'reset',
              message: tr('sources.remove.message', { title }),
              detail,
              confirmLabel: tr('sources.remove.confirm'),
              cancelLabel,
            });
            if (accepted !== true) return { cancelled: true };
            return { data: await invoke('weegus:game:delete', [gameId]), launcherLinked: true, title };
          }
          // Linux : trois choix explicites (retrait simple, suppression du préfixe, tout supprimer).
          if (shim.platform === 'linux') {
            const prefixInfo = await invoke('weegus:game:prefix', [gameId]).catch(() => ({}));
            const prefix = String(prefixInfo?.prefix || '');
            const prefixExists = Boolean(prefixInfo?.exists);
            const prefixLabel = prefix
              ? `${prefix}${prefixExists ? '' : tr('sources.remove.prefix.missing')}`
              : tr('sources.remove.prefix.none');
            const folderLabel = folder || tr('sources.remove.folderMissing');
            const choice = await ask({
              kicker: 'Weeegus', title, icon: 'reset',
              message: tr('sources.remove.chooseMessage'),
              detail: tr('sources.remove.chooseDetail', { folder: folderLabel, prefix: prefixLabel }),
              choices: [
                { id: 'remove', label: tr('sources.remove.only'), tone: 'primary' },
                { id: 'prefix', label: tr('sources.remove.deletePrefix'), tone: 'warning' },
                { id: 'all', label: tr('sources.remove.deleteAll'), tone: 'danger' },
              ],
              cancelLabel,
            });
            if (!choice || typeof choice !== 'string') return { cancelled: true };
            if (choice === 'remove') {
              return { data: await invoke('weegus:game:delete', [gameId]) };
            }
            if (choice === 'prefix') {
              const confirm = await ask({
                kicker: 'Weeegus', title, icon: 'reset', danger: true, focusCancel: true,
                message: tr('sources.remove.deletePrefixMessage'),
                detail: (prefix || tr('sources.remove.noPrefix')) + tr('sources.remove.deletePrefixDetail'),
                confirmLabel: tr('sources.remove.deletePrefixConfirm'),
                cancelLabel,
              });
              if (confirm !== true) return { cancelled: true };
              return { data: await invoke('weegus:game:remove-prefix', [gameId]) };
            }
            if (choice === 'all') {
              const confirm = await ask({
                kicker: 'Weeegus', title, icon: 'reset', danger: true, focusCancel: true,
                message: tr('sources.remove.deleteAllMessage'),
                detail: tr('sources.remove.deleteAllDetail', { folder: folderLabel, prefix: prefixLabel }),
                confirmLabel: tr('sources.remove.deleteAllConfirm'),
                cancelLabel,
              });
              if (confirm !== true) return { cancelled: true };
              return { data: await invoke('weegus:game:trash-and-delete-all', [gameId]) };
            }
            return { cancelled: true };
          }
          const choice = await ask({
            kicker: 'Weeegus', title, icon: 'reset',
            message: tr('sources.remove.chooseMessage'),
            detail: tr('sources.remove.filesOnlyDetail'),
            confirmLabel: tr('sources.remove.only'),
            alternativeLabel: tr('sources.remove.alsoFiles'),
            cancelLabel,
          });
          if (choice !== true && choice !== 'files') return { cancelled: true };
          if (choice === 'files') {
            if (!folder) throw new Error(tr('sources.remove.folderUnavailable'));
            const confirm = await ask({
              kicker: 'Weeegus', title, icon: 'reset', danger: true, focusCancel: true,
              message: tr('sources.remove.trashMessage'),
              detail: folder + tr('sources.remove.trashDetail'),
              confirmLabel: tr('sources.remove.trashConfirm'),
              cancelLabel,
            });
            if (confirm !== true) return { cancelled: true };
            const dataNext = await invoke('weegus:game:trash-and-delete', [gameId]);
            return { data: dataNext };
          }
          const dataNext = await invoke('weegus:game:delete', [gameId]);
          return { data: dataNext };
        } catch (error) {
          const fallbackError = window.WeeegusI18n?.t?.('sources.remove.error') || 'Unable to remove.';
          throw new Error(String(error?.message || error || fallbackError).replace(/^Error:\s*/i, ''));
        }
      },
      delete: (gameId) => invoke('weegus:game:delete', [gameId]),
      setCover: (gameId, sourcePath) => invoke('weegus:game:set-cover', [gameId, sourcePath]),
      setArtwork: (gameId, kind, sourcePath) => invoke('weegus:game:set-artwork', [gameId, kind, sourcePath]),
      setArtworks: (gameId, artworks = {}) => invoke('weegus:game:set-artworks', [gameId, artworks]),
      launch: (gameId) => invoke('weegus:game:launch', [gameId]),
      runInPrefix: (gameId) => invoke('weegus:game:run-in-prefix', [gameId]),
    },
    steam: {
      addShortcut: (gameId, options = {}) => invoke('weegus:steam:add-shortcut', [gameId, options]),
      removeShortcut: (gameId, options = {}) => invoke('weegus:steam:remove-shortcut', [gameId, options]),
    },
    sources: {
      cached: () => invoke('weegus:sources:cached'),
      scan: (options = {}) => invoke('weegus:sources:scan', [options]),
      locateRecompLauncher: () => invoke('weegus:sources:locate-recomp'),
      add: (key, categoryId = '') => invoke('weegus:sources:add', [key, categoryId]),
      favorite: async (key) => { const result = await invoke('weegus:sources:favorite', [key]); return result?.sources ?? result; },
      hide: async (key, hidden = true) => { const result = await invoke('weegus:sources:hide', [key, hidden]); return result?.sources ?? result; },
      setArtworks: (key, artworks = {}, artworkSearchName = '', title = null) => invoke('weegus:sources:set-artworks', [key, artworks, artworkSearchName, title]),
      ensureCovers: (options = {}) => invoke('weegus:sources:ensure-covers', [options]),
      scrapeMedia: (storeId, options = {}) => invoke('weegus:sources:scrape-media', [storeId, options]),
      cancelMedia: (storeId = '') => invoke('weegus:sources:cancel-media', [storeId]),
      mediaStores: () => invoke('weegus:sources:media-stores'),
      deleteMedia: (storeId = '') => invoke('weegus:sources:delete-media', [storeId]),
      onMediaProgress: (callback) => listen('weegus:sources:media-progress', (payload) => callback && callback(payload)),
      launch: (key) => invoke('weegus:sources:launch', [key]),
    },
    category: {
      add: (name) => invoke('weegus:category:add', [name]),
    },
    shell: {
      openDataFolder: () => invoke('weegus:shell:open-data-folder'),
      showItem: (targetPath) => invoke('weegus:shell:show-item', [targetPath]),
      openExternal: (url) => invoke('weegus:shell:open-external', [url]),
    },
    update: {
      setChannel: (channel = 'stable') => invoke('weegus:update:set-channel', [channel]),
      check: (channel = 'stable') => invoke('weegus:update:check', [channel]),
      download: (info) => invoke('weegus:update:download', [info]),
      install: (filePath, options = {}) => invoke('weegus:update:install', [filePath, options]),
      openFolder: (filePath) => invoke('weegus:update:open-folder', [filePath]),
      openLog: () => invoke('weegus:update:open-log'),
      onDownloadProgress: (callback) => listen('weegus:update:download-progress', (payload) => callback && callback(payload || {})),
    },
    diagnostics: {
      report: (payload = {}) => invoke('weegus:diagnostics:report', [payload]),
    },
    app: {
      rendererReady: () => invoke('weegus:app:renderer-ready'),
      getLocale: () => invoke('weegus:app:get-locale'),
      onNavigationCommand: (callback) => listen('weegus:navigation-command', (command) => callback && callback(String(command || ''))),
    },
    linux: {
      environment: () => invoke('weegus:linux:environment'),
      prefixAction: (gameId, prefix, proton, action, args = '') => invoke('weegus:linux:prefix-action', [gameId, prefix, proton, action, args]),
      detectFile: (filePath) => invoke('weegus:linux:detect-file', [filePath]),
    },
    util: {
      fileToUrl,
      getPathForFile: (file) => String(file?.path || ''),
    },
  };

  window.weegus = shim;

  // ---- Dialogue natif (confirm / prompt) compatible avec les appels synchrones historiques ----
  function ensurePromptStyles() {
    if (document.getElementById('weegusPromptStyles')) return;
    const style = document.createElement('style');
    style.id = 'weegusPromptStyles';
    style.textContent = `
      .weegus-prompt-overlay { position: fixed; inset: 0; z-index: 99999; display: grid; place-items: center; background: rgba(5,7,16,.72); backdrop-filter: blur(10px); }
      .weegus-prompt-card { width: min(460px, calc(100vw - 32px)); border-radius: 22px; padding: 22px; background: linear-gradient(160deg, rgba(32,34,56,.98), rgba(15,16,28,.98)); border: 1px solid rgba(120,130,255,.28); box-shadow: 0 24px 80px rgba(0,0,0,.55); color: #eef0ff; font-family: inherit; display: grid; gap: 14px; }
      .weegus-prompt-card h3 { margin: 0; font-size: 16px; }
      .weegus-prompt-card input { width: 100%; box-sizing: border-box; padding: 11px 12px; border-radius: 12px; border: 1px solid rgba(130,140,255,.3); background: rgba(8,10,20,.75); color: inherit; font: inherit; outline: none; }
      .weegus-prompt-card input:focus { border-color: #6c63ff; box-shadow: 0 0 0 3px rgba(108,99,255,.25); }
      .weegus-prompt-actions { display: flex; justify-content: flex-end; gap: 10px; }
      .weegus-prompt-actions button { padding: 9px 16px; border-radius: 12px; border: 1px solid rgba(130,140,255,.3); background: rgba(255,255,255,.05); color: inherit; cursor: pointer; font: inherit; }
      .weegus-prompt-actions button.primary { background: linear-gradient(135deg, #6c63ff, #8f6bff); border-color: transparent; color: white; }
    `;
    document.head.appendChild(style);
  }

  window.weegusDialog = {
    async confirm(message, options = {}) {
      if (window.WeeegusConfirmDialog && typeof window.WeeegusConfirmDialog.ask === 'function') {
        const result = await window.WeeegusConfirmDialog.ask({
          title: options.title || (window.WeeegusI18n?.t?.('common.confirm') || 'Confirmation'),
          message: String(message || ''),
          confirmLabel: options.confirmLabel || (window.WeeegusI18n?.t?.('common.confirm') || 'Confirmer'),
          cancelLabel: options.cancelLabel || (window.WeeegusI18n?.t?.('common.cancel') || 'Annuler'),
          icon: options.icon || 'reset',
          danger: Boolean(options.danger),
        });
        return result === true;
      }
      return false;
    },
    prompt(message, defaultValue = '') {
      ensurePromptStyles();
      return new Promise((resolve) => {
        const overlay = document.createElement('div');
        overlay.className = 'weegus-prompt-overlay';
        overlay.innerHTML = `<div class="weegus-prompt-card" role="dialog" aria-modal="true">
          <h3></h3>
          <input type="text" />
          <div class="weegus-prompt-actions"><button type="button" data-act="cancel"></button><button type="button" class="primary" data-act="ok"></button></div>
        </div>`;
        overlay.querySelector('h3').textContent = String(message || '');
        const input = overlay.querySelector('input');
        input.value = String(defaultValue || '');
        const t = window.WeeegusI18n?.t || ((k) => k);
        overlay.querySelector('[data-act="cancel"]').textContent = t('common.cancel') || 'Annuler';
        overlay.querySelector('[data-act="ok"]').textContent = t('common.confirm') || 'Valider';
        const previousFocus = document.activeElement;
        const close = (value) => {
          overlay.remove();
          try { previousFocus?.focus?.(); } catch (_) {}
          resolve(value);
        };
        overlay.querySelector('[data-act="cancel"]').addEventListener('click', () => close(null));
        overlay.querySelector('[data-act="ok"]').addEventListener('click', () => { const v = input.value.trim(); close(v || null); });
        overlay.addEventListener('keydown', (event) => {
          if (event.key === 'Escape') { event.preventDefault(); close(null); }
          if (event.key === 'Enter') { event.preventDefault(); const v = input.value.trim(); close(v || null); }
        });
        overlay.addEventListener('mousedown', (event) => { if (event.target === overlay) close(null); });
        document.body.appendChild(overlay);
        setTimeout(() => { try { input.focus(); input.select(); } catch (_) {} }, 30);
      });
    },
  };

  // Neutralise les boîtes natives (non supportées ou bloquantes) : le renderer utilise weegusDialog.
  window.confirm = () => false;
  window.prompt = () => null;
  window.alert = () => {};

  // ---- Déplacement de la fenêtre sans cadre (remplace -webkit-app-region: drag d'Electron) ----
  (function bindFramelessWindowDragging() {
    const startDragging = () => invokeRaw('plugin:window|start_dragging', { label: 'main' }).catch(() => {});
    const toggleMaximize = () => { try { shim.window.toggleMaximize(); } catch (_) {} };
    const INTERACTIVE = 'button, input, select, textarea, a, label, [role="button"], [contenteditable="true"], .search-wrap, .topbar-actions, .window-controls, .weegus-egg-hotspot, [data-no-drag]';
    const DRAG_ZONE = '.topbar, .titlebar-drag-space, .chrome-drag, .integrated-titlebar, [data-tauri-drag-region]';
    document.addEventListener('mousedown', (event) => {
      if (event.button !== 0) return;
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;
      if (target.closest(INTERACTIVE)) return;
      const zone = target.closest(DRAG_ZONE);
      if (!zone) return;
      if (document.body.classList.contains('settings-live-preview') && !zone.matches('.topbar, .integrated-titlebar, [data-tauri-drag-region]')) return;
      if (event.detail >= 2) { event.preventDefault(); toggleMaximize(); return; }
      startDragging();
    }, true);
    document.addEventListener('dblclick', (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target || target.closest(INTERACTIVE)) return;
      const zone = target.closest(DRAG_ZONE);
      if (!zone) return;
      event.preventDefault();
      toggleMaximize();
    }, true);
  })();

  // ---- Poignées de redimensionnement (fenêtre sans cadre) : bords et coins déplaçables ----
  (function bindResizeGrips() {
    const style = document.createElement('style');
    style.id = 'weegusResizeGripsStyle';
    style.textContent = `
      .weegus-resize-grip { position: fixed; z-index: 2147483646; -webkit-app-region: no-drag; touch-action: none; }
      .weegus-resize-grip.n { top: 0; left: 12px; right: 12px; height: 6px; cursor: ns-resize; }
      .weegus-resize-grip.s { bottom: 0; left: 12px; right: 12px; height: 6px; cursor: ns-resize; }
      .weegus-resize-grip.e { right: 0; top: 12px; bottom: 12px; width: 6px; cursor: ew-resize; }
      .weegus-resize-grip.w { left: 0; top: 12px; bottom: 12px; width: 6px; cursor: ew-resize; }
      .weegus-resize-grip.ne { top: 0; right: 0; width: 12px; height: 12px; cursor: nesw-resize; z-index: 2147483647; }
      .weegus-resize-grip.nw { top: 0; left: 0; width: 12px; height: 12px; cursor: nwse-resize; z-index: 2147483647; }
      .weegus-resize-grip.se { bottom: 0; right: 0; width: 12px; height: 12px; cursor: nwse-resize; z-index: 2147483647; }
      .weegus-resize-grip.sw { bottom: 0; left: 0; width: 12px; height: 12px; cursor: nesw-resize; z-index: 2147483647; }
      body.is-maximized .weegus-resize-grip { display: none; }
    `;
    const grips = [['n', 'North'], ['s', 'South'], ['e', 'East'], ['w', 'West'], ['ne', 'NorthEast'], ['nw', 'NorthWest'], ['se', 'SouthEast'], ['sw', 'SouthWest']];
    const setup = () => {
      if (document.getElementById('weegusResizeGrips')) return;
      document.head.appendChild(style);
      const layer = document.createElement('div');
      layer.id = 'weegusResizeGrips';
      layer.setAttribute('aria-hidden', 'true');
      grips.forEach(([cls, direction]) => {
        const grip = document.createElement('div');
        grip.className = `weegus-resize-grip ${cls}`;
        grip.dataset.resizeDirection = direction;
        grip.addEventListener('mousedown', (event) => {
          if (event.button !== 0 || event.detail > 1) return;
          event.preventDefault();
          event.stopPropagation();
          invokeRaw('plugin:window|start_resize_dragging', { label: 'main', value: direction }).catch(() => {});
        }, true);
        grip.addEventListener('dblclick', (event) => { event.preventDefault(); event.stopPropagation(); });
        layer.appendChild(grip);
      });
      document.body.appendChild(layer);
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setup, { once: true });
    else setup();
  })();

  // ---- Glisser-déposer Tauri → événements DOM avec dataTransfer compatible ----
  (function bindTauriDragAndDrop() {
    if (!internals || typeof internals.transformCallback !== 'function') return;
    const dragState = { paths: [], lastOver: 0 };
    const makeTransfer = (paths) => ({
      types: ['Files'],
      files: paths.map((p) => ({ path: p, name: String(p).split(/[\\/]/).pop() || p })),
      items: paths.map((p) => ({ kind: 'file', type: 'application/octet-stream' })),
      dropEffect: 'copy',
      effectAllowed: 'all',
    });
    const dispatchDrag = (type, position, paths, extra = {}) => {
      const dpr = window.devicePixelRatio || 1;
      const x = (Number(position?.x) || 0) / dpr;
      const y = (Number(position?.y) || 0) / dpr;
      let target = document.elementFromPoint(x, y);
      if (!target || target === document.documentElement) target = document.body || document.documentElement;
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'dataTransfer', { value: makeTransfer(paths), configurable: true });
      Object.defineProperty(event, 'clientX', { value: x, configurable: true });
      Object.defineProperty(event, 'clientY', { value: y, configurable: true });
      Object.defineProperty(event, 'pageX', { value: x, configurable: true });
      Object.defineProperty(event, 'pageY', { value: y, configurable: true });
      if (extra.relatedTarget !== undefined) Object.defineProperty(event, 'relatedTarget', { value: extra.relatedTarget, configurable: true });
      try { target.dispatchEvent(event); } catch (error) { console.error('[weegus-shim] drag', type, error); }
    };
    listen('tauri://drag-enter', (payload) => {
      dragState.paths = Array.isArray(payload?.paths) ? payload.paths : [];
      dispatchDrag('dragenter', payload?.position, dragState.paths);
    });
    listen('tauri://drag-over', (payload) => {
      const now = performance.now();
      if (now - dragState.lastOver < 40) return;
      dragState.lastOver = now;
      if (Array.isArray(payload?.paths) && payload.paths.length) dragState.paths = payload.paths;
      dispatchDrag('dragover', payload?.position, dragState.paths);
    });
    listen('tauri://drag-drop', (payload) => {
      const paths = Array.isArray(payload?.paths) ? payload.paths : dragState.paths;
      dispatchDrag('drop', payload?.position, paths);
      dragState.paths = [];
    });
    listen('tauri://drag-leave', (payload) => {
      dispatchDrag('dragleave', payload?.position, dragState.paths, { relatedTarget: null });
      dragState.paths = [];
    });
  })();

  // ---- Défilement fluide à la molette + « grab » au clic maintenu (style tactile) ----
  (function bindSmoothAndGrabScroll() {
    const wheelStates = new WeakMap();
    const trackedScrollers = new Set();

    function prefersReducedMotion() {
      return Boolean(document.body?.classList?.contains('reduce-motion'))
        || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    }

    function findScrollable(target) {
      let el = target instanceof Element ? target : null;
      while (el && el !== document.body && el !== document.documentElement) {
        const style = getComputedStyle(el);
        const oy = style.overflowY;
        if ((oy === 'auto' || oy === 'scroll' || oy === 'overlay') && el.scrollHeight > el.clientHeight + 2) {
          return el;
        }
        el = el.parentElement;
      }
      return null;
    }

    function cancelWheelAnimation(scroller) {
      const st = wheelStates.get(scroller);
      if (st && st.raf) {
        cancelAnimationFrame(st.raf);
        st.raf = 0;
      }
      if (st) {
        st.current = scroller.scrollTop;
        st.target = scroller.scrollTop;
        st.lastApplied = scroller.scrollTop;
      }
    }

    function cancelAllWheelAnimations() {
      trackedScrollers.forEach((scroller) => {
        if (!scroller.isConnected) { trackedScrollers.delete(scroller); return; }
        const st = wheelStates.get(scroller);
        if (st && st.raf) cancelWheelAnimation(scroller);
      });
    }

    document.addEventListener('wheel', (event) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey) return;
      if (prefersReducedMotion()) return;
      if (Math.abs(event.deltaY) < 0.5) return;
      const target = event.target instanceof Element ? event.target : null;
      if (!target || target.closest('select, textarea, input:not([type="range"]), [contenteditable="true"], [data-native-scroll]')) return;
      const scroller = findScrollable(target);
      if (!scroller) return;
      let st = wheelStates.get(scroller);
      if (!st) {
        st = { scroller, current: scroller.scrollTop, target: scroller.scrollTop, raf: 0, lastTime: 0, lastApplied: scroller.scrollTop };
        wheelStates.set(scroller, st);
        trackedScrollers.add(scroller);
      }
      if (!st.raf) {
        // Scroll externe (barre, clavier, drag) depuis la dernière animation : on repart de la position réelle.
        if (Math.abs(scroller.scrollTop - st.lastApplied) > 1.5 || Math.abs(scroller.scrollTop - st.current) > 1.5) {
          st.current = scroller.scrollTop;
          st.target = scroller.scrollTop;
          st.lastApplied = scroller.scrollTop;
        }
      }
      const max = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
      let dy = event.deltaY;
      if (event.deltaMode === 1) dy *= 34;
      else if (event.deltaMode === 2) dy *= Math.max(120, scroller.clientHeight * 0.9);
      if (!st.raf) {
        // Aux extrémités, laisser l'événement remonter (scroll parent ou natif).
        if ((dy > 0 && st.target >= max - 0.5) || (dy < 0 && st.target <= 0.5)) return;
      }
      const nextTarget = Math.max(0, Math.min(max, st.target + dy));
      if (nextTarget === st.target && !st.raf) return;
      st.target = nextTarget;
      event.preventDefault();
      if (st.raf) return;
      st.lastTime = performance.now();
      const step = (now) => {
        st.raf = 0;
        // Modification externe pendant l'animation : on s'arrête proprement.
        if (Math.abs(scroller.scrollTop - st.lastApplied) > 2.5) {
          st.current = scroller.scrollTop;
          st.target = scroller.scrollTop;
          st.lastApplied = scroller.scrollTop;
          return;
        }
        const dt = Math.max(1, Math.min(64, now - st.lastTime));
        st.lastTime = now;
        const diff = st.target - st.current;
        if (Math.abs(diff) < 0.35) {
          st.current = st.target;
          scroller.scrollTop = st.current;
          st.lastApplied = scroller.scrollTop;
          return;
        }
        // Lissage exponentiel temporel : fluide à 60/120/144 Hz, sans à-coup.
        const alpha = 1 - Math.exp(-dt / 65);
        st.current += diff * alpha;
        scroller.scrollTop = st.current;
        st.lastApplied = scroller.scrollTop;
        st.raf = requestAnimationFrame(step);
      };
      st.raf = requestAnimationFrame(step);
    }, { passive: false, capture: true });

    // ---- Clic maintenu : « grab » de la page et défilement vertical comme du tactile ----
    const INTERACTIVE = 'button, a, input, textarea, select, option, label, [contenteditable="true"], [role="button"], [role="slider"], [role="menuitem"], [role="tab"], .weegus-resize-grip, .topbar, .integrated-titlebar, .titlebar-drag-space, .context-menu';
    let drag = null;
    let suppressClick = false;

    function installGrabStyle() {
      if (document.getElementById('weegusGrabScrollStyle')) return;
      const style = document.createElement('style');
      style.id = 'weegusGrabScrollStyle';
      style.textContent = 'html.weegus-drag-scrolling, html.weegus-drag-scrolling * { cursor: grabbing !important; } html.weegus-drag-scrolling * { -webkit-user-select: none !important; user-select: none !important; }';
      document.head?.appendChild(style);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', installGrabStyle, { once: true });
    else installGrabStyle();

    document.addEventListener('mousedown', (event) => {
      if (event.button !== 0 || event.defaultPrevented) return;
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;
      if (target.closest(INTERACTIVE)) return;
      const scroller = findScrollable(target);
      if (!scroller) return;
      const rect = scroller.getBoundingClientRect();
      // Clic sur la barre de défilement native : laisser le comportement natif.
      if (event.clientX >= rect.left + scroller.clientWidth - 0.5 && event.clientX <= rect.right + 0.5
          && event.clientY >= rect.top && event.clientY <= rect.bottom) {
        return;
      }
      cancelAllWheelAnimations();
      drag = { scroller, startX: event.clientX, startY: event.clientY, startTop: scroller.scrollTop, moved: false };
      document.documentElement.classList.add('weegus-drag-scrolling');
      // Empêche la sélection de texte et le glisser natif d'image pendant le geste.
      event.preventDefault();
    }, true);

    document.addEventListener('mousemove', (event) => {
      if (!drag) return;
      // Un mouvement sans bouton gauche enfoncé (relâchement hors fenêtre ou survol synthétique)
      // ne doit jamais faire sauter le défilement.
      if ((event.buttons & 1) === 0) { endDrag(); return; }
      const dx = event.clientX - drag.startX;
      const dy = event.clientY - drag.startY;
      if (!drag.moved && Math.hypot(dx, dy) < 5) return;
      drag.moved = true;
      event.preventDefault();
      drag.scroller.scrollTop = drag.startTop - dy;
    }, { passive: false, capture: true });

    function endDrag() {
      if (!drag) return;
      const finished = drag;
      drag = null;
      document.documentElement.classList.remove('weegus-drag-scrolling');
      if (finished.moved) {
        suppressClick = true;
        window.setTimeout(() => { suppressClick = false; }, 140);
        try { window.getSelection()?.removeAllRanges?.(); } catch (_) {}
      }
    }
    document.addEventListener('mouseup', endDrag, true);
    window.addEventListener('blur', endDrag);
    // Un clic généré juste après un glissement ne doit pas ouvrir/lancer une carte.
    window.addEventListener('click', (event) => {
      if (!suppressClick) return;
      suppressClick = false;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
    }, true);
    window.addEventListener('dragstart', (event) => {
      if (drag?.moved) event.preventDefault();
    }, true);
  })();

})();
