(function () {
  const t = (key, variables = {}) => window.WeeegusI18n?.t?.(key, variables) || String(key || '');

  // Les erreurs backend localisables arrivent sous la forme « i18n:cle|détail » :
  // on traduit la clé dans la langue active et on conserve le détail technique éventuel.
  function localizedErrorMessage(error, fallbackKey = '') {
    const raw = String(error?.message || error || '').replace(/^Error:\s*/i, '').trim();
    const match = raw.match(/^i18n:([a-z0-9_.-]+)(?:\|([\s\S]*))?$/i);
    if (match) {
      const translated = t(match[1]);
      const base = translated && translated !== match[1] ? translated : raw;
      const detail = String(match[2] || '').trim();
      return detail ? `${base} (${detail})` : base;
    }
    if (!raw && fallbackKey) return t(fallbackKey);
    return raw || String(fallbackKey || '');
  }
  const ARTWORK_SLOTS = [
    { key: 'cover', labelKey: 'artwork.slot.label.cover', letter: 'C', emptyKey: 'artwork.slot.cover.empty', selectedImageKey: 'artwork.slot.cover.selectedImage', selectedVideoKey: 'artwork.slot.cover.selectedVideo' },
    { key: 'hero', labelKey: 'artwork.slot.label.hero', letter: 'H', emptyKey: 'artwork.slot.hero.empty', selectedImageKey: 'artwork.slot.hero.selectedImage', selectedVideoKey: 'artwork.slot.hero.selectedVideo' },
    { key: 'header', labelKey: 'artwork.slot.label.header', letter: 'Hd', emptyKey: 'artwork.slot.header.empty', selectedImageKey: 'artwork.slot.header.selectedImage', selectedVideoKey: 'artwork.slot.header.selectedVideo' },
    { key: 'logo', labelKey: 'artwork.slot.label.logo', letter: 'L', emptyKey: 'artwork.slot.logo.empty', selectedImageKey: 'artwork.slot.logo.selectedImage', selectedVideoKey: 'artwork.slot.logo.selectedVideo' },
    { key: 'icon', labelKey: 'artwork.slot.label.icon', letter: 'I', emptyKey: 'artwork.slot.icon.empty', selectedImageKey: 'artwork.slot.icon.selectedImage', selectedVideoKey: 'artwork.slot.icon.selectedVideo' },
  ];
  const ARTWORK_POSTER_PREVIEW_OPTIONS = Object.freeze({ maxWidth: 480, maxHeight: 720, quality: 'best' });

  function isAnimatedArtworkPath(path) {
    return /\.webm$/i.test(String(path || '').split(/[?#]/)[0]);
  }

  function isScrapedAnimatedImagePath(path) {
    const value = String(path || '').split(/[?#]/)[0];
    return /(?:cover-[^-]+-animated-|cover-animated\.)/i.test(value) && /\.(webp|gif|png)$/i.test(value);
  }

  function isAnyAnimatedArtworkPath(path) {
    return isAnimatedArtworkPath(path) || isScrapedAnimatedImagePath(path);
  }

  function isIcoArtworkPath(path) {
    return /\.ico$/i.test(String(path || '').split(/[?#]/)[0]);
  }

  function isSupportedArtworkPath(path) {
    return /\.(png|jpe?g|webp|gif|bmp|webm|ico|svg)$/i.test(String(path || '').split(/[?#]/)[0]);
  }

  function artworkPathAllowedForKind(path, kind) {
    return !isIcoArtworkPath(path) || kind === 'icon';
  }

  function isExecutableIconFallbackPath(path) {
    return /(?:executable-icon-cover|exe-icon-cover|exeicon_|iconfile_)/i.test(String(path || '').split(/[?#]/)[0]);
  }

  async function prepareArtworkPathForKind(kind, sourcePath) {
    const path = String(sourcePath || '').trim();
    if (!path) return { path, converted: false, temporary: false };
    if (isIcoArtworkPath(path) && kind !== 'icon') throw new Error(t('artwork.error.iconReserved'));
    const preparer = window.weegus?.artwork?.prepareLocal;
    if (!preparer) return { path, converted: false, temporary: false };
    const prepared = await preparer({ kind, path });
    return { ...(prepared || {}), path: prepared?.path || path };
  }

  function hasDraggedFiles(event) {
    return Array.from(event?.dataTransfer?.types || []).includes('Files');
  }

  function draggedArtworkPaths(event) {
    const getPathForFile = window.weegus?.util?.getPathForFile;
    return Array.from(event?.dataTransfer?.files || [])
      .map((file) => {
        try {
          return getPathForFile?.(file) || file?.path || '';
        } catch (_) {
          return file?.path || '';
        }
      })
      .filter(Boolean);
  }

  function draggedArtworkPath(event) {
    return draggedArtworkPaths(event)[0] || '';
  }

  function dirnameFromPath(filePath) {
    const value = String(filePath || '').trim();
    if (!value) return '';
    const normalized = value.replace(/[\/]+$/, '');
    const index = Math.max(normalized.lastIndexOf('\\'), normalized.lastIndexOf('/'));
    if (index <= 0) return '';
    return normalized.slice(0, index);
  }

  function parentDirFromPath(dirPath) {
    return dirnameFromPath(dirPath);
  }

  function pathBaseName(path) {
    return String(path || '').replace(/[\/]+$/, '').split(/[\/]/).pop() || '';
  }

  async function resolveDroppedArtworkPaths(paths = []) {
    const sourcePaths = Array.from(paths || []).map((item) => String(item || '')).filter(Boolean);
    if (!sourcePaths.length) {
      return { paths: [], expandedDirectories: 0, ignoredDropPaths: [], sourceFiles: 0, sourceDirectories: 0, scanTruncated: false };
    }

    const resolver = window.weegus?.dialog?.resolveArtworkDropPaths;
    if (!resolver) {
      return { paths: sourcePaths, expandedDirectories: 0, ignoredDropPaths: [], sourceFiles: sourcePaths.length, sourceDirectories: 0, scanTruncated: false };
    }

    try {
      const result = await resolver(sourcePaths);
      if (Array.isArray(result)) {
        return { paths: result, expandedDirectories: 0, ignoredDropPaths: [], sourceFiles: sourcePaths.length, sourceDirectories: 0, scanTruncated: false };
      }
      return {
        paths: Array.isArray(result?.paths) ? result.paths : sourcePaths,
        expandedDirectories: Number(result?.expandedDirectories || 0),
        ignoredDropPaths: Array.isArray(result?.ignoredDropPaths) ? result.ignoredDropPaths : [],
        sourceFiles: Number(result?.sourceFiles || 0),
        sourceDirectories: Number(result?.sourceDirectories || 0),
        scanTruncated: Boolean(result?.scanTruncated),
        scanLimits: result?.scanLimits || null,
      };
    } catch (_) {
      return { paths: sourcePaths, expandedDirectories: 0, ignoredDropPaths: [], sourceFiles: sourcePaths.length, sourceDirectories: 0, scanTruncated: false };
    }
  }

  function basename(path) {
    return String(path || '').split(/[\\/]/).pop() || '';
  }


  function compactFileList(paths, limit = 3) {
    const names = paths.map((path) => basename(path)).filter(Boolean);
    if (names.length <= limit) return names.join(', ');
    return `${names.slice(0, limit).join(', ')} +${names.length - limit}`;
  }

  function create({
    dialog,
    form,
    eyebrowLabel,
    headingLabel,
    titleInput,
    categorySelect,
    targetInput,
    argsInput,
    coverInput,
    coverPreview,
    coverHint,
    favoriteInput,
    pickTargetButton,
    pickCoverButton,
    clearCoverButton,
    saveButton,
    closeButtons = [],
    getCategories,
    getSettings,
    setData,
    beforeAddSave,
    onSaved,
    onSourceSaved,
    toast,
  } = {}) {
    let mode = 'add';
    let editingGameId = null;
    let editingSourceKey = '';
    const MISSING_CATEGORY_VALUE = '__missing_category__';
    let activeArtworkKind = 'cover';
    let originalArtworkPaths = createArtworkPathMap('');
    let artworkDirty = createArtworkPathMap(false);
    let artworkDropFeedbackTimers = {};
    let pendingLaunchMetadata = null;
    let titleUserEdited = false;
    let programmaticTitleChange = false;
    let artworkSearchNameUserEdited = false;
    let programmaticArtworkSearchNameChange = false;
    let initialAutoScrapeStarted = false;
    let lastAutoScrapeSignature = '';
    let autoScrapeTimer = 0;
    let manualScrapeCycle = 0;
    let manualScrapeCyclesByKind = createArtworkPathMap(0);
    let artworkNavigationByKind = createArtworkNavigationMap();
    let pendingScrapeChoiceContext = null;
    let editingLinuxProfile = {};
    let linuxEnvironmentPromise = null;
    let linuxOptionsManaged = false;
    let linuxManagedLauncherId = '';
    let linuxLosslessEnv = null;

    const linuxField = (id) => document.getElementById(id);
    const LAUNCHER_LABELS = Object.freeze({
      steam: 'Steam', heroic: 'Heroic', epic: 'Epic Games', gog: 'GOG', amazon: 'Amazon Games',
      ea: 'EA', ubisoft: 'Ubisoft Connect', battlenet: 'Battle.net', rockstar: 'Rockstar Games',
      riot: 'Riot Games', xbox: 'Xbox', itch: 'itch.io',
      lutris: 'Lutris', faugus: 'Faugus Launcher', quiver: 'Quiver Launcher',
      decompbuddy: 'Decomp Buddy', recomplauncher: 'RecompLauncher',
    });

    function launcherSourceId(source = {}) {
      return String(source?.providerId || source?.storeId || '').trim().toLowerCase();
    }

    function clampLosslessInt(raw, fallback, min, max) {
      const n = Number(String(raw ?? '').trim());
      return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback;
    }

    function updateLinuxLosslessStatus() {
      const status = linuxField('gameLinuxLosslessStatus');
      const input = linuxField('gameLinuxLosslessDll');
      if (!status) return;
      if (!linuxLosslessEnv) {
        status.textContent = '';
        status.removeAttribute('data-state');
        return;
      }
      const currentPath = String(input?.value || '').trim();
      const autoPath = String(linuxLosslessEnv?.dllPath || '').trim();
      const dllPath = currentPath || autoPath;
      const layerAvailable = Boolean(linuxLosslessEnv?.layerAvailable);
      const dllAvailable = Boolean(dllPath);
      let key = 'game.linux.lossless.statusMissingBoth';
      if (dllAvailable && layerAvailable) key = 'game.linux.lossless.statusReady';
      else if (dllAvailable) key = 'game.linux.lossless.statusMissingLayer';
      else if (layerAvailable) key = 'game.linux.lossless.statusMissingDll';
      status.textContent = t(key, { dll: dllPath || '—' });
      status.dataset.state = key === 'game.linux.lossless.statusReady' ? 'ready' : 'warning';
    }

    function setLinuxOptionsManaged(managed, launcherId = '') {
      linuxOptionsManaged = Boolean(managed);
      linuxManagedLauncherId = String(launcherId || '');
      const details = linuxField('gameLinuxOptions');
      const note = linuxField('gameLinuxManagedNote');
      if (details) details.hidden = linuxOptionsManaged;
      if (note) {
        note.hidden = !linuxOptionsManaged;
        if (linuxOptionsManaged) {
          const label = LAUNCHER_LABELS[linuxManagedLauncherId] || t('game.linux.defaultLauncher');
          note.textContent = t('game.linux.managed', { launcher: label });
        } else {
          note.textContent = '';
        }
      }
    }

    function loadLinuxEnvironment() {
      if (!linuxEnvironmentPromise) {
        const api = window.weegus?.linux?.environment;
        linuxEnvironmentPromise = typeof api === 'function' ? Promise.resolve(api()).catch(() => null) : Promise.resolve(null);
      }
      return linuxEnvironmentPromise;
    }

    async function refreshLinuxEnvironmentUi() {
      const env = await loadLinuxEnvironment();
      if (!env) return null;
      const protonSelect = linuxField('gameLinuxProton');
      const gpuSelect = linuxField('gameLinuxGpu');
      const info = linuxField('gameLinuxInfo');
      const prefixHint = linuxField('gameLinuxPrefixHint');
      if (protonSelect) {
        const current = protonSelect.value;
        const options = [`<option value="">${t('game.linux.proton.auto').replace(/</g, '&lt;')}</option>`];
        (env.protons || []).forEach((p) => {
          const label = String(p.name || p.path || 'Proton') + (p.source ? ` — ${p.source}` : '');
          options.push(`<option value="${String(p.path || '').replace(/"/g, '&quot;')}">${label.replace(/</g, '&lt;')}</option>`);
        });
        if (current && !(env.protons || []).some((p) => String(p.path) === current)) {
          options.push(`<option value="${current.replace(/"/g, '&quot;')}">${current.replace(/</g, '&lt;')}</option>`);
        }
        protonSelect.innerHTML = options.join('');
        if (current) protonSelect.value = current;
      }
      if (gpuSelect) {
        const current = gpuSelect.value;
        const options = [`<option value="">${t('game.linux.gpu.auto').replace(/</g, '&lt;')}</option>`];
        (env.gpus || []).forEach((g) => {
          const value = `${g.vendor}:${g.device}:${g.slot}`;
          options.push(`<option value="${value}">${String(g.name || value).replace(/</g, '&lt;')}</option>`);
        });
        gpuSelect.innerHTML = options.join('');
        if (current) gpuSelect.value = current;
      }
      if (info && env.platform === 'linux') {
        const parts = [];
        parts.push(env.umuAvailable ? t('game.linux.info.umuAvailable') : t('game.linux.info.umuMissing'));
        parts.push(t('game.linux.info.protons', { count: (env.protons || []).length }));
        parts.push(t('game.linux.info.wines', { count: (env.wines || []).length }));
        if (env.mangohud) parts.push(t('game.linux.info.mangohud'));
        if (env.gamemoderun) parts.push(t('game.linux.info.gamemode'));
        info.textContent = parts.join(' · ');
      }
      if (prefixHint) {
        const base = String(env.prefixBase || '');
        prefixHint.textContent = base ? t('game.linux.prefixHint', { base }) : '';
      }
      linuxLosslessEnv = env.lossless && typeof env.lossless === 'object' ? env.lossless : null;
      const dllInput = linuxField('gameLinuxLosslessDll');
      const autoDll = String(linuxLosslessEnv?.dllPath || '').trim();
      if (dllInput) {
        const current = dllInput.value.trim();
        const wasAuto = dllInput.dataset.autoFilled === 'true';
        if (!current && autoDll) {
          dllInput.value = autoDll;
          dllInput.dataset.autoFilled = 'true';
        } else if (wasAuto && autoDll) {
          dllInput.value = autoDll;
        } else if (wasAuto && !autoDll) {
          dllInput.value = '';
        }
      }
      updateLinuxLosslessStatus();
      return env;
    }

    function applyLinuxOptionValues(profile = {}) {
      const p = profile && typeof profile === 'object' ? profile : {};
      const set = (id, value) => { const el = linuxField(id); if (el) el.value = value ?? ''; };
      const check = (id, value) => { const el = linuxField(id); if (el) el.checked = Boolean(value); };
      set('gameLinuxRunner', p.runner || 'auto');
      set('gameLinuxProton', p.proton || '');
      set('gameLinuxPrefix', p.prefix || '');
      set('gameLinuxLaunchArgs', p.launchArgs || '');
      set('gameLinuxPreLaunch', p.preLaunch || '');
      set('gameLinuxPostLaunch', p.postLaunch || '');
      set('gameLinuxGameId', p.gameId || '');
      set('gameLinuxGpu', p.gpu || '');
      check('gameLinuxMangohud', Boolean(p.mangohud));
      check('gameLinuxGamemode', Boolean(p.gamemode));
      check('gameLinuxSdl', Boolean(p.sdl));
      check('gameLinuxWayland', Boolean(p.wayland));
      check('gameLinuxWow64', Boolean(p.wow64));
      check('gameLinuxOptiscaler', Boolean(p.optiscaler));
      check('gameLinuxNoSleep', Boolean(p.noSleep));
      check('gameLinuxLogging', Boolean(p.logging));
      check('gameLinuxUseUmu', p.useUmu !== false);
      check('gameLinuxLosslessEnabled', Boolean(p.losslessEnabled));
      set('gameLinuxLosslessDll', p.losslessDll || '');
      const losslessDllInput = linuxField('gameLinuxLosslessDll');
      if (losslessDllInput) losslessDllInput.dataset.autoFilled = 'false';
      set('gameLinuxLosslessMultiplier', String(clampLosslessInt(p.losslessMultiplier, 2, 2, 20)));
      set('gameLinuxLosslessFlow', String(clampLosslessInt(p.losslessFlow, 100, 25, 100)));
      set('gameLinuxLosslessPresent', ['fifo', 'mailbox', 'immediate'].includes(String(p.losslessPresent || '')) ? p.losslessPresent : 'fifo');
      check('gameLinuxLosslessPerformance', Boolean(p.losslessPerformance));
      check('gameLinuxLosslessHdr', Boolean(p.losslessHdr));
      updateLinuxLosslessStatus();
      void refreshLinuxEnvironmentUi().then(() => {
        set('gameLinuxProton', p.proton || '');
        set('gameLinuxGpu', p.gpu || '');
        updateLinuxLosslessStatus();
      });
    }

    function fillLinuxOptions(profile = {}) {
      editingLinuxProfile = profile && typeof profile === 'object' ? { ...profile } : {};
      applyLinuxOptionValues(editingLinuxProfile);
    }

    function collectLinuxOptions() {
      const value = (id, fallback = '') => String(linuxField(id)?.value ?? fallback).trim();
      const checked = (id) => Boolean(linuxField(id)?.checked);
      return {
        ...editingLinuxProfile,
        runner: value('gameLinuxRunner', 'auto') || 'auto',
        proton: value('gameLinuxProton'),
        prefix: value('gameLinuxPrefix'),
        launchArgs: String(linuxField('gameLinuxLaunchArgs')?.value ?? ''),
        preLaunch: String(linuxField('gameLinuxPreLaunch')?.value ?? ''),
        postLaunch: String(linuxField('gameLinuxPostLaunch')?.value ?? ''),
        gameId: value('gameLinuxGameId'),
        gpu: value('gameLinuxGpu'),
        mangohud: checked('gameLinuxMangohud'),
        gamemode: checked('gameLinuxGamemode'),
        sdl: checked('gameLinuxSdl'),
        wayland: checked('gameLinuxWayland'),
        wow64: checked('gameLinuxWow64'),
        optiscaler: checked('gameLinuxOptiscaler'),
        noSleep: checked('gameLinuxNoSleep'),
        logging: checked('gameLinuxLogging'),
        useUmu: checked('gameLinuxUseUmu'),
        losslessEnabled: checked('gameLinuxLosslessEnabled'),
        losslessDll: value('gameLinuxLosslessDll'),
        losslessMultiplier: clampLosslessInt(value('gameLinuxLosslessMultiplier'), 2, 2, 20),
        losslessFlow: clampLosslessInt(value('gameLinuxLosslessFlow'), 100, 25, 100),
        losslessPerformance: checked('gameLinuxLosslessPerformance'),
        losslessHdr: checked('gameLinuxLosslessHdr'),
        losslessPresent: ['fifo', 'mailbox', 'immediate'].includes(value('gameLinuxLosslessPresent')) ? value('gameLinuxLosslessPresent') : 'fifo',
      };
    }

    function bindLinuxOptions() {
      const pick = linuxField('pickLinuxPrefix');
      pick?.addEventListener?.('click', async () => {
        const folder = await window.weegus?.dialog?.pickArtworkFolder?.();
        const input = linuxField('gameLinuxPrefix');
        if (folder && input) input.value = folder;
      });
      const losslessDllInput = linuxField('gameLinuxLosslessDll');
      losslessDllInput?.addEventListener?.('input', () => {
        losslessDllInput.dataset.autoFilled = 'false';
        updateLinuxLosslessStatus();
      });
      const pickLossless = linuxField('pickLinuxLosslessDll');
      pickLossless?.addEventListener?.('click', async () => {
        try {
          const picked = await window.weegus?.dialog?.pickLosslessDll?.({
            title: t('game.linux.lossless.pickTitle'),
            currentPath: losslessDllInput?.value?.trim?.() || '',
            allFilesLabel: t('game.linux.lossless.pickAllFiles'),
          });
          if (picked && losslessDllInput) {
            losslessDllInput.value = String(picked);
            losslessDllInput.dataset.autoFilled = 'false';
            updateLinuxLosslessStatus();
          }
        } catch (_) { /* weeegus-benign: sélection de fichier facultative, la saisie manuelle reste active. */ }
      });
      document.querySelectorAll?.('[data-linux-prefix-action]')?.forEach?.((button) => {
        button.addEventListener('click', async () => {
          const action = button.dataset.linuxPrefixAction || '';
          if (!action) return;
          const api = window.weegus?.linux?.prefixAction;
          if (typeof api !== 'function') { toast?.(t('game.linux.prefix.unavailable'), 'error'); return; }
          let extra = '';
          if (action === 'winetricks') {
            const verbs = await window.weegusDialog?.prompt?.(t('game.linux.winetricks.prompt'), 'corefonts');
            if (verbs === null || verbs === undefined) return;
            extra = String(verbs || '').trim() || '--gui';
          } else if (action === 'init') {
            const ok = await window.weegusDialog?.confirm?.(t('game.linux.init.confirm'), { title: t('game.linux.prefix.wineTitle') });
            if (!ok) return;
          }
          const previous = button.disabled;
          button.disabled = true;
          try {
            const result = await api(editingGameId || '', linuxField('gameLinuxPrefix')?.value || '', linuxField('gameLinuxProton')?.value || '', action, extra);
            if (result?.ok) toast?.(action === 'winetricks' ? t('game.linux.winetricks.started') : t('game.linux.prefix.started'), 'success');
            else toast?.(result?.message || t('game.linux.prefix.done'), 'info');
          } catch (error) {
            toast?.(localizedErrorMessage(error, 'game.linux.prefix.failed'), 'error');
          } finally { button.disabled = previous; }
        });
      });
      const layout = document.querySelector?.('#gameDialog .game-editor-layout');
      layout?.addEventListener?.('click', (event) => {
        const details = linuxField('gameLinuxOptions');
        if (!details?.open) return;
        // La surcouche bloque le contenu derrière elle : un clic sur le voile referme le panneau.
        if (event.target === layout) details.open = false;
      });
      void refreshLinuxEnvironmentUi();
    }

    let artworkBrowserState = null;
    let artworkBrowserGeneration = 0;
    let artworkBrowserResizeObserver = null;
    let artworkBrowserResizeFrame = 0;
    let temporaryArtworkPaths = new Set();
    let artworkBrowserTempPaths = new Set();
    let savedSuccessfully = false;
    let preferAnimatedCoversPreference = null;
    let preferAnimatedCoversSaveSerial = 0;
    let saveInProgress = false;
    let pendingCategoryCommit = false;
    let activeAddProgressToken = '';
    let addProgressCancelRequested = false;
    let addProgressLastStatus = '';

    function formError() {
      return dialog?.querySelector?.('#gameFormError') || null;
    }

    function artworkSearchNameInput() {
      return dialog?.querySelector?.('[data-artwork-search-name]') || null;
    }

    function currentArtworkSearchName() {
      return artworkSearchNameInput()?.value?.trim?.() || '';
    }

    function setArtworkSearchNameProgrammatically(value = '', options = {}) {
      const input = artworkSearchNameInput();
      if (!input) return;
      const next = String(value || '').trim();
      programmaticArtworkSearchNameChange = true;
      input.value = next;
      if (options.markManual) artworkSearchNameUserEdited = true;
      else if (options.resetManual) artworkSearchNameUserEdited = false;
      window.setTimeout?.(() => { programmaticArtworkSearchNameChange = false; }, 0);
    }

    function syncArtworkSearchNameFromTitle(options = {}) {
      const title = titleInput?.value?.trim?.() || '';
      if (!title) return;
      const input = artworkSearchNameInput();
      if (!input) return;
      if (options.force || !artworkSearchNameUserEdited) {
        setArtworkSearchNameProgrammatically(title, { resetManual: !options.markManual, markManual: Boolean(options.markManual) });
      }
    }

    function setTitleAndSearchNameFromManualChoice(value = '') {
      const next = String(value || '').trim();
      if (!next) return;
      if (titleInput && (mode === 'add' || !titleInput.value.trim())) {
        setTitleProgrammatically(next);
        titleUserEdited = true;
      }
      setArtworkSearchNameProgrammatically(next, { markManual: true });
    }

    function clearFieldErrors() {
      [titleInput, categorySelect, targetInput].forEach((field) => field?.classList?.remove('field-error'));
    }

    function clearFormError() {
      const error = formError();
      if (!error) return;
      error.textContent = '';
      error.classList.add('hidden');
      clearFieldErrors();
    }

    function cleanRemoteErrorMessage(error, fallback = t('artwork.error.generic')) {
      const clean = window.WeeegusDom?.cleanUserMessage?.(error, fallback) || fallback;
      const value = String(clean || '').replace(/^Error:\s*/i, '').trim();
      const exactMappings = [
        [/^Artwork introuvable\.?$/i, 'artwork.error.notFound'],
        [/^Nom du jeu obligatoire pour (?:rechercher des artworks|le scraping)\.?$/i, 'artwork.error.searchNameRequired'],
        [/^Aucune clé API SteamGridDB disponible\.?$/i, 'artwork.error.apiKeyMissing'],
        [/^Cache Weeegus introuvable\.?$/i, 'artwork.error.cacheMissing'],
        [/^Tous les slots sont déjà remplis\.?$/i, 'artwork.error.allSlotsFilled'],
        [/^Format artwork non pris en charge\.?$/i, 'artwork.error.unsupportedFormat'],
        [/^Le format ICO est réservé au slot Icône\.?$/i, 'artwork.error.iconReserved'],
      ];
      for (const [pattern, key] of exactMappings) {
        if (pattern.test(value)) return t(key);
      }
      const noGame = value.match(/^Aucun jeu trouvé sur SteamGridDB pour [“"](.+?)[”"]\.?$/i);
      if (noGame) return t('artwork.error.gameNotFound', { name: noGame[1] });
      if (/^Le moteur réseau Electron\/Node ne fournit pas fetch\./i.test(value)) return t('artwork.error.fetchUnavailable');
      const localMissing = value.match(/^Asset local (.+?) introuvable\.?$/i);
      if (localMissing) return t('artwork.error.localAssetMissing', { kind: localMissing[1] });
      const localInvalid = value.match(/^(.+?) local invalide ou trop lourd\.?$/i);
      if (localInvalid) return t('artwork.error.localInvalid', { kind: localInvalid[1] });
      const downloadFailed = value.match(/^Téléchargement (.+?) impossible \((.+?)\)\.?$/i);
      if (downloadFailed) return t('artwork.error.downloadFailed', { kind: downloadFailed[1], status: downloadFailed[2] });
      const tooLarge = value.match(/^(.+?) trop lourd pour le cache Weeegus\.?$/i);
      if (tooLarge) return t('artwork.error.tooLarge', { kind: tooLarge[1] });
      if (/^Cover WebP animée refusée\s*:/i.test(value)) {
        return t('artwork.error.tooLarge', { kind: slotMeta('cover').label });
      }
      const assetInvalid = value.match(/^Asset (.+?) (cover|hero|header|logo|icon) invalide, miniature ou réponse non-image\.?$/i);
      if (assetInvalid) return t('artwork.error.assetInvalid', { source: assetInvalid[1], kind: assetInvalid[2] });
      return value || fallback;
    }

    function cssContentValue(value = '') {
      const escaped = String(value || '')
        .replace(/\\/g, '\\\\')
        .replace(/"/g, '\\"')
        .replace(/\r?\n/g, '\\A ');
      return `"${escaped}"`;
    }

    function syncTranslatedCssContent() {
      if (!dialog?.style) return;
      dialog.style.setProperty('--i18n-artwork-empty-prompt', cssContentValue(t('artwork.preview.emptyPrompt')));
      dialog.style.setProperty('--i18n-artwork-drop-here', cssContentValue(t('artwork.drop.here')));
      dialog.style.setProperty('--i18n-artwork-drop-multiple', cssContentValue(t('artwork.drop.multiple')));
      dialog.style.setProperty('--i18n-artwork-drop-compact', cssContentValue(t('artwork.drop.compact')));
    }


    function setSaveInProgress(active = false) {
      saveInProgress = Boolean(active);
      if (saveButton) {
        saveButton.disabled = saveInProgress;
        if (saveInProgress) {
          saveButton.setAttribute('aria-busy', 'true');
          saveButton.textContent = t('sources.media.preparing');
        } else {
          saveButton.removeAttribute('aria-busy');
        }
      }
      closeButtons.forEach((button) => {
        if (!button) return;
        button.disabled = saveInProgress;
        if (saveInProgress) button.setAttribute('aria-disabled', 'true');
        else button.removeAttribute('aria-disabled');
      });
      form?.classList?.toggle?.('is-saving', saveInProgress);
      if (saveInProgress) dialog?.setAttribute?.('aria-busy', 'true');
      else {
        dialog?.removeAttribute?.('aria-busy');
        updateDialogTexts();
      }
    }

    function preparationStageKey(stage = '') {
      const known = new Set(['saving', 'analyzing', 'decoding', 'poster', 'video', 'finalizing', 'cached', 'completed', 'cancelled', 'error']);
      const normalized = String(stage || '').trim().toLowerCase();
      return `game.editor.preparation.${known.has(normalized) ? normalized : 'preparing'}`;
    }

    function formatPreparationSeconds(milliseconds = 0) {
      const seconds = Math.max(0, Number(milliseconds || 0) / 1000);
      return seconds >= 10 ? String(Math.round(seconds)) : seconds.toFixed(1).replace(/\.0$/, '');
    }

    function addPreparationOverlay() {
      let overlay = dialog?.querySelector?.('#gameAddPreparationOverlay') || null;
      if (overlay) return overlay;
      overlay = document.createElement('div');
      overlay.id = 'gameAddPreparationOverlay';
      overlay.className = 'game-add-preparation-overlay hidden';
      overlay.setAttribute('role', 'dialog');
      overlay.setAttribute('aria-modal', 'true');
      overlay.setAttribute('aria-labelledby', 'gameAddPreparationTitle');
      overlay.innerHTML = `
        <div class="game-add-preparation-card">
          <div class="game-add-preparation-brand" aria-hidden="true">
            <span class="game-add-preparation-play">▶</span>
          </div>
          <div class="game-add-preparation-copy">
            <p class="eyebrow" data-i18n="game.editor.preparation.eyebrow">Animated Covers Engine V3</p>
            <h3 id="gameAddPreparationTitle" data-i18n="game.editor.preparation.title">Préparation du jeu</h3>
            <p data-add-preparation-description></p>
          </div>
          <div class="game-add-preparation-progress-row">
            <progress data-add-preparation-progress value="0" max="100"></progress>
            <strong data-add-preparation-percent>0%</strong>
          </div>
          <div class="game-add-preparation-status" aria-live="polite">
            <strong data-add-preparation-stage></strong>
            <small data-add-preparation-detail></small>
          </div>
          <div class="game-add-preparation-actions">
            <button type="button" class="ghost-button" data-add-preparation-cancel data-i18n="common.cancel">Annuler</button>
          </div>
        </div>
      `;
      (form || dialog)?.appendChild?.(overlay);
      window.WeeegusI18n?.apply?.(overlay);
      overlay.querySelector?.('[data-add-preparation-cancel]')?.addEventListener?.('click', async () => {
        if (!activeAddProgressToken || addProgressCancelRequested) return;
        addProgressCancelRequested = true;
        const button = overlay.querySelector?.('[data-add-preparation-cancel]');
        if (button) {
          button.disabled = true;
          button.textContent = t('game.editor.preparation.cancelling');
        }
        const stage = overlay.querySelector?.('[data-add-preparation-stage]');
        if (stage) stage.textContent = t('game.editor.preparation.cancelling');
        try {
          await window.weegus?.game?.cancelAdd?.(activeAddProgressToken);
        } catch (error) {
          window.WeeegusRuntimeDiagnostics?.reportCaught?.('game-editor:add-cancel', error, {}, 'warn');
        }
      });
      return overlay;
    }

    function updateAddPreparationProgress(payload = {}) {
      if (!activeAddProgressToken || String(payload.progressToken || '') !== activeAddProgressToken) return;
      const overlay = addPreparationOverlay();
      const percent = Math.max(0, Math.min(100, Number(payload.percent) || 0));
      const progress = overlay?.querySelector?.('[data-add-preparation-progress]');
      const percentLabel = overlay?.querySelector?.('[data-add-preparation-percent]');
      const stageLabel = overlay?.querySelector?.('[data-add-preparation-stage]');
      const detailLabel = overlay?.querySelector?.('[data-add-preparation-detail]');
      if (progress) progress.value = percent;
      if (percentLabel) percentLabel.textContent = `${Math.round(percent)}%`;
      if (stageLabel) stageLabel.textContent = t(preparationStageKey(payload.stage));
      if (detailLabel) {
        if (payload.stage === 'video' && Number(payload.durationMs) > 0) {
          detailLabel.textContent = t('game.editor.preparation.videoDetail', {
            current: formatPreparationSeconds(payload.encodedMs),
            total: formatPreparationSeconds(payload.durationMs),
          });
        } else if (Number(payload.pages) > 0) {
          detailLabel.textContent = t('game.editor.preparation.frames', { count: Number(payload.pages) });
        } else {
          detailLabel.textContent = t('game.editor.preparation.help');
        }
      }
      addProgressLastStatus = String(payload.status || addProgressLastStatus || 'progress');
      if (payload.status === 'cancelled' || payload.status === 'error' || payload.status === 'completed') {
        const button = overlay?.querySelector?.('[data-add-preparation-cancel]');
        if (button) button.disabled = true;
      }
    }

    function showAddPreparationOverlay(progressToken, payload = {}) {
      activeAddProgressToken = String(progressToken || '');
      addProgressCancelRequested = false;
      addProgressLastStatus = 'started';
      const overlay = addPreparationOverlay();
      const description = overlay?.querySelector?.('[data-add-preparation-description]');
      const button = overlay?.querySelector?.('[data-add-preparation-cancel]');
      if (description) description.textContent = t('game.editor.preparation.description', { title: payload.title || '' });
      if (button) {
        button.disabled = false;
        button.textContent = t('common.cancel');
      }
      overlay?.classList?.remove?.('hidden');
      notifyGameEditorOverlayChange('add-preparation', true);
      updateAddPreparationProgress({ progressToken: activeAddProgressToken, stage: 'saving', status: 'started', percent: 1 });
    }

    function hideAddPreparationOverlay() {
      const overlay = dialog?.querySelector?.('#gameAddPreparationOverlay') || null;
      overlay?.classList?.add?.('hidden');
      notifyGameEditorOverlayChange('add-preparation', false);
      activeAddProgressToken = '';
      addProgressCancelRequested = false;
    }

    function showFormError(message, field = null) {
      const cleanMessage = cleanRemoteErrorMessage(message, t('artwork.error.generic'));
      const error = formError();
      if (error) {
        error.textContent = cleanMessage;
        error.classList.remove('hidden');
      }
      // L'erreur est déjà affichée dans la modale avec role=alert. Ne pas la
      // dupliquer dans la notification globale située en haut de la fenêtre.
      clearFieldErrors();
      field?.classList?.add('field-error');
      field?.focus?.();
    }

    function categoryPicker() {
      let picker = dialog?.querySelector?.('#gameCategoryPicker') || null;
      if (picker) return picker;
      picker = document.createElement('div');
      picker.id = 'gameCategoryPicker';
      picker.className = 'game-category-picker hidden';
      picker.setAttribute('role', 'dialog');
      picker.setAttribute('aria-modal', 'true');
      picker.setAttribute('aria-labelledby', 'gameCategoryPickerTitle');
      picker.innerHTML = `
        <div class="game-category-picker-card">
          <div class="game-category-picker-head">
            <div>
              <p class="eyebrow" data-i18n="game.editor.category.requiredEyebrow">Catégorie obligatoire</p>
              <h3 id="gameCategoryPickerTitle" data-i18n="game.editor.category.chooseTitle">Où ajouter ce jeu ?</h3>
              <small data-i18n="game.editor.category.chooseHelp">Choisis une catégorie visible ou Autres pour le garder sans catégorie.</small>
            </div>
            <button type="button" class="icon-button" data-category-picker-cancel aria-label="Fermer" data-i18n-aria-label="common.close">×</button>
          </div>
          <div class="game-category-picker-list" data-category-picker-list></div>
          <div class="game-category-picker-actions">
            <button type="button" class="ghost-button" data-category-picker-cancel data-i18n="common.cancel">Annuler</button>
          </div>
        </div>
      `;
      (form || dialog)?.appendChild?.(picker);
      window.WeeegusI18n?.apply?.(picker);
      picker.querySelectorAll('[data-category-picker-cancel]').forEach((button) => {
        button.addEventListener('click', () => closeCategoryPicker());
      });
      picker.addEventListener('click', (event) => {
        if (event.target !== picker) return;
        closeCategoryPicker();
      });
      picker.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') {
          event.preventDefault?.();
          closeCategoryPicker();
        }
      });
      return picker;
    }

    function categoryPickerOptions() {
      const customCategories = (getCategories?.() || [])
        .filter((category) => !['home', 'all', 'favorites', 'uncategorized'].includes(category.id));
      return [
        ...customCategories.map((category) => ({
          id: category.id,
          name: category.name || t('game.editor.category.defaultName'),
          detail: t('game.editor.category.detail'),
          color: category.color || '#6c63ff',
        })),
        { id: '', name: t('game.editor.category.other'), detail: t('game.editor.category.uncategorizedDetail'), color: '#9a9aa4' },
      ];
    }

    function renderCategoryPickerList() {
      const picker = categoryPicker();
      const list = picker?.querySelector?.('[data-category-picker-list]');
      if (!list) return;
      resetSgdbCandidatePickerPosition(picker);
      list.innerHTML = '';
      categoryPickerOptions().forEach((category) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'game-category-choice';
        button.dataset.categoryChoice = category.id;
        button.style.setProperty('--choice-color', category.color || '#6c63ff');
        button.innerHTML = `
          <span class="game-category-choice-dot" aria-hidden="true"></span>
          <span class="game-category-choice-copy">
            <strong></strong>
            <small></small>
          </span>
        `;
        button.querySelector('strong').textContent = category.name;
        button.querySelector('small').textContent = category.detail;
        button.addEventListener('click', () => selectCategoryFromPicker(category.id));
        list.appendChild(button);
      });
    }

    function notifyGameEditorOverlayChange(kind, visible) {
      try {
        window.dispatchEvent(new CustomEvent('weegus:game-editor-overlay-change', {
          detail: { kind, visible: Boolean(visible) },
        }));
      } catch (_) { /* weeegus-benign: aperçu ou notification optionnelle indisponible; la saisie principale reste active. */ }
    }

    function openCategoryPicker() {
      clearFormError();
      renderCategoryPickerList();
      const picker = categoryPicker();
      picker.classList.remove('hidden');
      notifyGameEditorOverlayChange('category-picker', true);
      picker.querySelector?.('.game-category-choice')?.focus?.();
    }

    function closeCategoryPicker(options = {}) {
      const picker = dialog?.querySelector?.('#gameCategoryPicker') || null;
      picker?.classList.add('hidden');
      notifyGameEditorOverlayChange('category-picker', false);
      if (options.keepPending !== true) pendingCategoryCommit = false;
    }

    function selectCategoryFromPicker(categoryId) {
      if (saveInProgress) return;
      const shouldCommit = mode === 'add' && pendingCategoryCommit;
      pendingCategoryCommit = false;
      if (categorySelect) {
        categorySelect.value = categoryId || '';
        categorySelect.dispatchEvent(new Event('change', { bubbles: true }));
      }
      closeCategoryPicker({ keepPending: true });
      clearFormError();
      if (shouldCommit) {
        // Le premier clic sur Ajouter valide le formulaire. Le choix de catégorie
        // constitue ensuite la dernière étape et lance directement la transaction,
        // avec une vraie fenêtre de progression au lieu d'un second clic ambigu.
        window.setTimeout?.(() => { void commitSave(buildPayload()); }, 0);
        return;
      }
      window.setTimeout?.(() => saveButton?.focus?.(), 0);
    }

    function isSupportedLaunchDropPath(filePath) {
      return /\.(exe|bat|cmd|sh|lnk|url)$/i.test(String(filePath || '').split(/[?#]/)[0]);
    }

    function draggedLaunchPaths(event) {
      return draggedArtworkPaths(event).filter(isSupportedLaunchDropPath);
    }

    function sgdbCandidatePicker() {
      let picker = dialog?.querySelector?.('#sgdbCandidatePicker') || null;
      if (picker) return picker;
      picker = document.createElement('div');
      picker.id = 'sgdbCandidatePicker';
      picker.className = 'game-category-picker hidden sgdb-candidate-picker';
      picker.setAttribute('role', 'dialog');
      picker.setAttribute('aria-modal', 'true');
      picker.setAttribute('aria-label', t('artwork.candidate.aria'));
      picker.dataset.i18nAriaLabel = 'artwork.candidate.aria';
      picker.innerHTML = `
        <div class="game-category-picker-card sgdb-candidate-picker-card">
          <div class="game-category-picker-head sgdb-candidate-picker-head">
            <p class="eyebrow sgdb-candidate-title" data-i18n="artwork.candidate.eyebrow">CHOIX DU JEU</p>
            <button type="button" class="icon-button" data-sgdb-choice-cancel aria-label="Fermer" data-i18n-aria-label="common.close">×</button>
          </div>
          <h3 class="sgdb-detected-title" data-i18n="artwork.candidate.detected">Jeux détectés :</h3>
          <div class="game-category-picker-list" data-sgdb-choice-list></div>
          <div class="game-category-picker-actions sgdb-candidate-picker-actions">
            <div class="sgdb-manual-footer">
              <p class="sgdb-manual-title" data-i18n="artwork.candidate.manual">Saisie manuelle :</p>
              <label class="sgdb-manual-name-field">
                <span data-i18n="artwork.candidate.gameName">Nom du jeu</span>
                <span class="sgdb-manual-input-row">
                  <input data-sgdb-choice-name placeholder="Nom du jeu à utiliser…" data-i18n-placeholder="artwork.candidate.placeholder" />
                  <button type="button" class="sgdb-manual-validate-button" data-sgdb-choice-keep aria-label="Valider la saisie manuelle" data-i18n-aria-label="artwork.candidate.validateAria">
                    <svg class="sgdb-manual-edit-icon" viewBox="0 0 256 256" aria-hidden="true" focusable="false">
                      <path d="M0 0h256v256H0z" fill="none" />
                      <path fill="currentColor" d="m232.49 55.51l-32-32a12 12 0 0 0-17 0l-96 96A12 12 0 0 0 84 128v32a12 12 0 0 0 12 12h32a12 12 0 0 0 8.49-3.51l96-96a12 12 0 0 0 0-16.98M192 49l15 15l-11 11l-15-15Zm-69 99h-15v-15l56-56l15 15Zm105-7.43V208a20 20 0 0 1-20 20H48a20 20 0 0 1-20-20V48a20 20 0 0 1 20-20h67.43a12 12 0 0 1 0 24H52v152h152v-63.43a12 12 0 0 1 24 0" />
                    </svg>
                    <span data-i18n="common.validate">Valider</span>
                  </button>
                </span>
              </label>
            </div>
          </div>
        </div>
      `;
      dialog?.appendChild?.(picker);
      window.WeeegusI18n?.apply?.(picker);
      picker.querySelectorAll('[data-sgdb-choice-cancel]').forEach((button) => {
        button.addEventListener('click', () => closeSgdbCandidatePicker());
      });
      picker.querySelector('[data-sgdb-choice-keep]')?.addEventListener?.('click', () => confirmSgdbTypedName());
      picker.querySelector('[data-sgdb-choice-name]')?.addEventListener?.('keydown', (event) => {
        if (event.key !== 'Enter') return;
        event.preventDefault?.();
        confirmSgdbTypedName();
      });
      picker.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') {
          event.preventDefault?.();
          closeSgdbCandidatePicker();
        }
      });
      return picker;
    }

    function closeSgdbCandidatePicker() {
      const picker = dialog?.querySelector?.('#sgdbCandidatePicker') || null;
      picker?.classList.add('hidden');
      notifyGameEditorOverlayChange('game-choice-picker', false);
    }

    function resetSgdbCandidatePickerPosition() {
      // V0.3.2 : le flou ne déplace plus la popup dans Weeegus.
      // Il redevient une zone native -webkit-app-region: drag pour déplacer toute la fenêtre.
    }

    function openSgdbCandidatePicker(result = {}, context = {}) {
      pendingScrapeChoiceContext = { ...context };
      const picker = sgdbCandidatePicker();
      const list = picker?.querySelector?.('[data-sgdb-choice-list]');
      const manualInput = picker?.querySelector?.('[data-sgdb-choice-name]');
      const proposedName = result.searchName || context.title || currentArtworkSearchName() || titleInput?.value?.trim?.() || '';
      if (manualInput) manualInput.value = proposedName;
      if (!list) return;
      list.innerHTML = '';
      (result.candidates || []).forEach((candidate) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'game-category-choice';
        button.innerHTML = `
          <span class="game-category-choice-dot" aria-hidden="true"></span>
          <span class="game-category-choice-copy">
            <strong></strong>
            <small></small>
          </span>
        `;
        button.querySelector('strong').textContent = candidate.name || t('artwork.candidate.gameFallback', { id: candidate.id });
        const detail = [];
        if (candidate.releaseDate) detail.push(candidate.releaseDate);
        if (candidate.steamAppid) detail.push(`Steam ${candidate.steamAppid}`);
        if (candidate.score) detail.push(`score ${candidate.score}`);
        if (Array.isArray(candidate.types) && candidate.types.length) detail.push(candidate.types.slice(0, 3).join(', '));
        button.querySelector('small').textContent = detail.join(' · ') || t('artwork.candidate.match');
        button.addEventListener('click', () => chooseSgdbCandidate(candidate));
        list.appendChild(button);
      });
      picker.classList.remove('hidden');
      notifyGameEditorOverlayChange('game-choice-picker', true);
      (picker.querySelector?.('.game-category-choice') || picker.querySelector?.('[data-sgdb-choice-name]'))?.focus?.();
    }

    function confirmSgdbTypedName() {
      const picker = dialog?.querySelector?.('#sgdbCandidatePicker') || null;
      const typed = picker?.querySelector?.('[data-sgdb-choice-name]')?.value?.trim?.() || '';
      if (!typed) {
        showFormError(t('artwork.candidate.nameRequired'), artworkSearchNameInput() || titleInput);
        return;
      }
      const context = pendingScrapeChoiceContext || {};
      pendingScrapeChoiceContext = null;
      closeSgdbCandidatePicker();

      if (context.mode === 'artwork-browser') {
        const browser = artworkBrowser();
        const input = browser.querySelector?.('[data-artwork-browser-search]');
        if (input) input.value = typed;
        setArtworkSearchNameProgrammatically(typed, { markManual: true });
        restartArtworkBrowserSearch();
        return;
      }

      setTitleAndSearchNameFromManualChoice(typed);
      lastAutoScrapeSignature = '';
      initialAutoScrapeStarted = true;
      setScrapeAutoStatus(t('artwork.status.searchNameDefined', { name: typed }), 'done');
    }

    async function chooseSgdbCandidate(candidate = {}) {
      closeSgdbCandidatePicker();
      const context = pendingScrapeChoiceContext || {};
      pendingScrapeChoiceContext = null;
      if (!candidate.id) return;
      if (context.mode === 'artwork-browser') {
        const browser = artworkBrowser();
        const grid = browser.querySelector?.('[data-artwork-browser-results]');
        if (grid) grid.innerHTML = '';
        artworkBrowserState = {
          ...(artworkBrowserState || {}),
          kind: context.kind || artworkBrowserState?.kind || activeArtworkKind,
          query: context.query || artworkBrowserQuery(),
          gameId: candidate.id || '',
          gameName: candidate.name || context.query || artworkBrowserQuery(),
          steamAppid: candidate.steamAppid || '',
          offset: 0,
          total: 0,
          hasMore: false,
          loading: false,
        };
        if (candidate.name) setArtworkSearchNameProgrammatically(candidate.name, { markManual: true });
        setArtworkBrowserStatus(t('artwork.browser.selected', { name: candidate.name || 'SteamGridDB' }), 'working');
        await loadArtworkBrowserBatch();
        return;
      }
      if (candidate.name) setArtworkSearchNameProgrammatically(candidate.name, { markManual: true });
      await runSteamGridDbScrape({
        ...context,
        gameId: candidate.id,
        gameName: candidate.name || context.title || '',
        steamAppid: candidate.steamAppid || '',
        forceTitle: candidate.name || context.title || '',
        allowTitleUpdate: Boolean(context.allowTitleUpdate),
      });
    }

    function requestArtworkZoomFit() {
      // V0.2.149 — le zoom artwork est une action rapide : il reste dans la fenêtre actuelle.
      // Les modales gardent leur garde de visibilité, mais on ne redimensionne plus Weeegus pour un zoom.
    }

    function closeArtworkZoom() {
      dialog?.querySelectorAll?.('.artwork-legacy-card.preview-zoomed').forEach((card) => {
        card.classList.remove('preview-zoomed');
        const preview = card.querySelector?.('[data-artwork-preview]');
        preview?.setAttribute?.('aria-expanded', 'false');
        card.querySelectorAll?.('[data-artwork-zoom-close]').forEach?.((button) => button.remove());
      });
      requestArtworkZoomFit(false);
    }

    function toggleArtworkZoom(kind) {
      const card = slotCard(kind);
      const preview = slotPreview(kind);
      if (!card || !preview || !currentPath(kind)) return;
      const shouldOpen = !card.classList.contains('preview-zoomed');
      closeArtworkZoom();
      if (!shouldOpen) return;
      setActiveArtworkKind(kind);
      card.querySelectorAll?.('[data-artwork-zoom-close]').forEach?.((button) => button.remove());
      card.classList.add('preview-zoomed');
      preview.setAttribute('aria-expanded', 'true');
      syncArtworkPreviewVideo(kind);
      requestArtworkZoomFit(true);
    }

    function slotMeta(kind) {
      const slot = ARTWORK_SLOTS.find((item) => item.key === kind) || ARTWORK_SLOTS[0];
      return {
        ...slot,
        label: t(slot.labelKey),
        empty: t(slot.emptyKey),
        stateEmpty: t('artwork.slot.empty'),
        selectedImage: t(slot.selectedImageKey),
        selectedVideo: t(slot.selectedVideoKey),
      };
    }

    function allArtworkKinds() {
      return ARTWORK_SLOTS.map((slot) => slot.key);
    }

    function createArtworkPathMap(value = '') {
      return allArtworkKinds().reduce((result, kind) => ({
        ...result,
        [kind]: value,
      }), {});
    }

    function createArtworkNavigationMap() {
      return allArtworkKinds().reduce((result, kind) => ({
        ...result,
        [kind]: { index: 0, total: 0, paths: {}, searchKey: '', gameId: '', gameName: '' },
      }), {});
    }

    function emptyArtworkNavigationState() {
      return { index: 0, total: 0, paths: {}, searchKey: '', gameId: '', gameName: '' };
    }

    function slotInput(kind) {
      if (kind === 'cover' && coverInput) return coverInput;
      return dialog?.querySelector?.(`[data-artwork-input][data-artwork-kind="${kind}"]`) || null;
    }

    function slotCard(kind) {
      return dialog?.querySelector?.(`[data-artwork-slot="${kind}"]`) || null;
    }

    function slotPreview(kind) {
      return dialog?.querySelector?.(`[data-artwork-preview][data-artwork-kind="${kind}"]`) || null;
    }

    function slotHint(kind) {
      return slotCard(kind)?.querySelector?.('[data-artwork-hint]') || (kind === 'cover' ? coverHint : null);
    }

    function slotState(kind) {
      return slotCard(kind)?.querySelector?.('[data-artwork-slot-state]') || null;
    }

    function currentPath(kind) {
      return slotInput(kind)?.value.trim() || '';
    }

    function createArtworkScrapeLoader() {
      const overlay = document.createElement('div');
      overlay.className = 'artwork-scrape-loader-overlay';
      overlay.setAttribute('aria-hidden', 'true');

      const wrapper = document.createElement('div');
      wrapper.className = 'weegus-scrape-loader artwork-scrape-loader';

      const orb = document.createElement('div');
      orb.className = 'weegus-scrape-orb';
      wrapper.appendChild(orb);

      const label = document.createElement('span');
      label.className = 'weegus-scrape-label';
      label.setAttribute('aria-label', 'Weeeeeeee');
      label.innerHTML = 'Weeeeeeee'.split('').map((letter, index) => `<span class="weegus-scrape-letter" style="--loader-i:${index}">${letter}</span>`).join('');
      wrapper.appendChild(label);

      overlay.appendChild(wrapper);
      return overlay;
    }

    function appendArtworkScrapeLoader(preview) {
      if (!preview) return;
      preview.appendChild(createArtworkScrapeLoader());
    }

    function setArtworkScrapingLoading(active = false, kinds = null) {
      const requestedKinds = Array.isArray(kinds) && kinds.length
        ? new Set(kinds.filter((kind) => allArtworkKinds().includes(kind)))
        : null;
      let anyActive = false;
      dialog?.querySelectorAll?.('[data-artwork-slot]').forEach((card) => {
        const kind = card.getAttribute('data-artwork-slot') || '';
        const shouldMark = Boolean(active) && (!requestedKinds || requestedKinds.has(kind));
        card.classList.toggle('is-scraping', shouldMark);
        if (shouldMark) {
          anyActive = true;
          card.setAttribute('aria-busy', 'true');
        } else {
          card.removeAttribute('aria-busy');
        }
      });
      artworkManager()?.classList?.toggle('is-scraping', Boolean(active) && (!requestedKinds || anyActive));
    }

    function animatedCoverMode() {
      const settings = getSettings?.() || {};
      const mode = String(settings.artworks?.animatedCovers || 'hover');
      return ['disabled', 'hover', 'always'].includes(mode) ? mode : 'hover';
    }

    function playArtworkVideo(video) {
      if (!video) return;
      const result = video.play?.();
      if (result?.catch) result.catch(() => { /* weeegus-benign: la lecture de l’aperçu média peut être refusée. */ });
    }

    function pauseArtworkVideo(video, freezeToStart = true) {
      if (!video) return;
      video.pause?.();
      if (!freezeToStart) return;
      try {
        if (Number.isFinite(video.currentTime) && video.currentTime !== 0) video.currentTime = 0;
      } catch (_) { /* weeegus-benign: aperçu ou notification optionnelle indisponible; la saisie principale reste active. */ }
    }

    function shouldPlayArtworkVideo(kind, preview) {
      const mode = animatedCoverMode();
      if (mode === 'always') return true;
      if (mode !== 'hover') return false;
      return Boolean(
        preview?.matches?.(':hover')
        || preview?.matches?.(':focus-visible')
        || preview?.querySelector?.(':focus-visible')
      );
    }

    function attachArtworkPreviewVideo(video) {
      const source = String(video?.dataset?.artworkSrc || '');
      if (!video || !source || video.getAttribute('src')) return Boolean(video?.getAttribute?.('src'));
      video.setAttribute('src', source);
      try { video.load?.(); } catch (_) { /* weeegus-benign: aperçu local optionnel. */ }
      return true;
    }

    function detachArtworkPreviewVideo(video) {
      if (!video) return;
      pauseArtworkVideo(video, true);
      if (!video.getAttribute('src')) return;
      video.removeAttribute('src');
      try { video.load?.(); } catch (_) { /* weeegus-benign: aperçu local optionnel. */ }
    }

    function syncArtworkPreviewVideo(kind) {
      const preview = slotPreview(kind);
      const video = preview?.querySelector?.('video[data-artwork-video="true"]') || null;
      if (!video) return;
      const mode = String(video.dataset.artworkAnimationMode || animatedCoverMode());
      if (mode === 'always' || shouldPlayArtworkVideo(kind, preview)) {
        attachArtworkPreviewVideo(video);
        playArtworkVideo(video);
      } else {
        // Survol et Désactivé doivent conserver zéro décodeur vidéo en veille
        // dans Artwork. Le poster reste visible jusqu'à l'interaction suivante.
        detachArtworkPreviewVideo(video);
      }
    }

    function bindArtworkPreviewVideo(kind, preview, video) {
      cleanupArtworkAnimatedImageHandlers(preview);
      const mode = animatedCoverMode();
      video.autoplay = mode === 'always';
      video.preload = mode === 'always' ? 'auto' : 'none';
      video.dataset.artworkAnimationMode = mode;
      preview.dataset.artworkAnimationMode = mode;

      const sync = () => syncArtworkPreviewVideo(kind);
      video.addEventListener('loadeddata', sync);
      if (mode === 'hover') {
        preview.addEventListener('pointerenter', sync);
        preview.addEventListener('pointerleave', sync);
        preview.addEventListener('focusin', sync);
        preview.addEventListener('focusout', sync);
      }
      preview._weegusAnimatedImageCleanup = () => {
        video.removeEventListener('loadeddata', sync);
        preview.removeEventListener('pointerenter', sync);
        preview.removeEventListener('pointerleave', sync);
        preview.removeEventListener('focusin', sync);
        preview.removeEventListener('focusout', sync);
        detachArtworkPreviewVideo(video);
      };
      sync();
    }

    function renderCategoryOptions() {
      if (!categorySelect) return;
      const selected = categorySelect.value;
      categorySelect.innerHTML = '';

      const placeholder = document.createElement('option');
      placeholder.value = MISSING_CATEGORY_VALUE;
      placeholder.textContent = t('artwork.category.select');
      placeholder.disabled = true;
      categorySelect.appendChild(placeholder);

      const uncategorized = document.createElement('option');
      uncategorized.value = '';
      uncategorized.textContent = t('artwork.category.uncategorized');
      categorySelect.appendChild(uncategorized);

      for (const category of getCategories?.() || []) {
        if (['home', 'all', 'favorites', 'uncategorized'].includes(category.id)) continue;
        const option = document.createElement('option');
        option.value = category.id;
        option.textContent = category.name;
        categorySelect.appendChild(option);
      }

      const hasSelected = Array.from(categorySelect.options).some((option) => option.value === selected);
      categorySelect.value = hasSelected ? selected : MISSING_CATEGORY_VALUE;
    }

    function updateDialogTexts() {
      const editing = mode !== 'add';
      const titleKey = editing ? 'game.editor.editTitle' : 'game.editor.addTitle';
      const actionKey = editing ? 'game.editor.saveAction' : 'game.editor.addAction';
      const title = t(titleKey);
      if (eyebrowLabel) eyebrowLabel.textContent = title;
      if (headingLabel) headingLabel.textContent = title;
      if (saveButton) saveButton.textContent = t(actionKey);
      dialog?.setAttribute?.('aria-label', title);
      syncTranslatedCssContent();
    }

    function updateClearAllArtworkButtonState() {
      const button = dialog?.querySelector?.('[data-artwork-clear-all]') || null;
      if (!button) return;
      const hasAnyArtwork = allArtworkKinds().some((kind) => Boolean(currentPath(kind)));
      button.disabled = !hasAnyArtwork;
      button.title = hasAnyArtwork
        ? t('artwork.clearAll.title')
        : t('artwork.clearAll.none');
    }

    function artworkNavigationState(kind) {
      return artworkNavigationByKind?.[kind] || emptyArtworkNavigationState();
    }

    function setArtworkNavigationState(kind, nextState = {}) {
      if (!allArtworkKinds().includes(kind)) return;
      const current = artworkNavigationState(kind);
      const total = Math.max(0, Number(nextState.total ?? current.total ?? 0));
      const maxIndex = total > 0 ? total - 1 : 0;
      const requestedIndex = Number(nextState.index ?? current.index ?? 0);
      const index = Math.min(Math.max(0, Number.isFinite(requestedIndex) ? requestedIndex : 0), maxIndex);
      artworkNavigationByKind = {
        ...artworkNavigationByKind,
        [kind]: {
          index,
          total,
          paths: { ...(current.paths || {}), ...(nextState.paths || {}) },
          searchKey: String(nextState.searchKey ?? current.searchKey ?? ''),
          gameId: String(nextState.gameId ?? current.gameId ?? ''),
          gameName: String(nextState.gameName ?? current.gameName ?? ''),
        },
      };
      updateArtworkNavigationControls(kind);
    }

    function resetArtworkNavigation(kind = '') {
      if (kind && allArtworkKinds().includes(kind)) {
        artworkNavigationByKind = {
          ...artworkNavigationByKind,
          [kind]: emptyArtworkNavigationState(),
        };
        updateArtworkNavigationControls(kind);
        return;
      }
      artworkNavigationByKind = createArtworkNavigationMap();
      updateAllArtworkNavigationControls();
    }

    function artworkNavigationButton(kind, direction) {
      return dialog?.querySelector?.(`[data-artwork-scrape-kind="${kind}"][data-artwork-scrape-direction="${direction}"]`) || null;
    }

    function updateArtworkNavigationControls(kind) {
      if (!allArtworkKinds().includes(kind)) return;
      const state = artworkNavigationState(kind);
      const currentIndex = Number(state.index || 0);
      const total = Number(state.total || 0);
      const hasArtwork = Boolean(currentPath(kind));
      const hasSearchContext = Boolean(currentArtworkSearchName() || titleInput?.value?.trim?.() || pendingLaunchMetadata?.providedName || pendingLaunchMetadata?.target || targetInput?.value?.trim?.());
      const hasPrevious = hasArtwork && currentIndex > 0;
      const hasNext = hasArtwork && ((total > 0 && currentIndex < total - 1) || (total === 0 && hasSearchContext));
      const meta = slotMeta(kind);
      const previousButton = artworkNavigationButton(kind, 'previous');
      const nextButton = artworkNavigationButton(kind, 'next');
      if (previousButton) {
        previousButton.disabled = isScrapingArtwork || !hasPrevious;
        previousButton.title = hasPrevious
          ? t('artwork.navigation.previousAvailable', { label: meta.label, current: currentIndex, total })
          : t('artwork.previous.none');
        previousButton.setAttribute('aria-disabled', previousButton.disabled ? 'true' : 'false');
      }
      if (nextButton) {
        nextButton.disabled = isScrapingArtwork || !hasNext;
        nextButton.title = hasNext
          ? (total > 0
            ? t('artwork.navigation.nextAvailable', { label: meta.label, current: currentIndex + 2, total })
            : t('artwork.navigation.nextSimple', { label: meta.label }))
          : t('artwork.next.none');
        nextButton.setAttribute('aria-disabled', nextButton.disabled ? 'true' : 'false');
      }
      const wrapper = dialog?.querySelector?.(`[data-artwork-nav-kind="${kind}"]`) || null;
      if (wrapper) {
        wrapper.dataset.artworkNavIndex = String(currentIndex);
        wrapper.dataset.artworkNavTotal = String(total);
        wrapper.title = total > 1 ? `${meta.label} ${currentIndex + 1}/${total}` : '';
      }
    }

    function updateAllArtworkNavigationControls() {
      allArtworkKinds().forEach((kind) => updateArtworkNavigationControls(kind));
    }

    function renderSlotList() {
      allArtworkKinds().forEach((kind) => {
        const card = slotCard(kind);
        const state = slotState(kind);
        const path = currentPath(kind);
        if (card) {
          card.classList.toggle('active', kind === activeArtworkKind);
          card.classList.toggle('has-artwork', Boolean(path));
          card.title = path || slotMeta(kind).empty;
          card.setAttribute('aria-current', kind === activeArtworkKind ? 'true' : 'false');
        }
        if (state) {
          state.textContent = path ? basename(path) : slotMeta(kind).stateEmpty;
          state.title = path || slotMeta(kind).stateEmpty;
        }
      });
      updateClearAllArtworkButtonState();
      updateAllArtworkNavigationControls();
    }

    function cleanupArtworkAnimatedImageHandlers(preview) {
      const cleanup = preview?._weegusAnimatedImageCleanup;
      if (typeof cleanup === 'function') cleanup();
      if (preview) preview._weegusAnimatedImageCleanup = null;
    }

    function renderScrapedAnimatedImagePreview(preview, url, kind, sourcePath = '') {
      cleanupArtworkAnimatedImageHandlers(preview);
      const mode = animatedCoverMode();
      const canvas = document.createElement('canvas');
      canvas.className = 'artwork-animated-image-poster';
      canvas.setAttribute('aria-hidden', 'true');

      const live = mode === 'disabled' ? null : document.createElement('img');
      if (live) {
        live.className = 'artwork-animated-image-live';
        live.alt = '';
        live.decoding = 'async';
        live.crossOrigin = 'anonymous';
        live.dataset.artworkSrc = url;
        if (mode === 'always') live.src = url;
      }

      const drawPoster = async () => {
        let posterUrl = '';
        try {
          const result = sourcePath ? await window.weegus?.artwork?.previewDataUrl?.(sourcePath, ARTWORK_POSTER_PREVIEW_OPTIONS) : null;
          posterUrl = result?.ok ? String(result.dataUrl || '') : '';
        } catch (_) { /* weeegus-benign: le repli renderer reste disponible. */ }
        const loader = new Image();
        loader.crossOrigin = 'anonymous';
        loader.onload = () => {
          const width = loader.naturalWidth || 1;
          const height = loader.naturalHeight || 1;
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (ctx) ctx.drawImage(loader, 0, 0, width, height);
          preview.classList.add('has-animated-image-poster');
          loader.onload = null;
          loader.onerror = null;
          loader.removeAttribute?.('src');
        };
        loader.src = posterUrl || url;
      };

      const play = () => {
        if (mode === 'disabled') return;
        if (live && !live.getAttribute('src')) live.setAttribute('src', live.dataset.artworkSrc || url);
        preview.classList.add('is-animated-image-playing');
      };
      const pause = () => {
        if (mode === 'always') return;
        preview.classList.remove('is-animated-image-playing');
        live?.removeAttribute?.('src');
      };

      preview.classList.add('has-scraped-animated-image');
      preview.dataset.artworkAnimationMode = mode;
      preview.appendChild(canvas);
      if (live) preview.appendChild(live);
      drawPoster();
      if (mode === 'always') play();
      const enter = () => play();
      const leave = () => pause();
      if (mode === 'hover') {
        preview.addEventListener('pointerenter', enter);
        preview.addEventListener('pointerleave', leave);
        preview.addEventListener('focusin', enter);
        preview.addEventListener('focusout', leave);
      }
      preview._weegusAnimatedImageCleanup = () => {
        preview.removeEventListener('pointerenter', enter);
        preview.removeEventListener('pointerleave', leave);
        preview.removeEventListener('focusin', enter);
        preview.removeEventListener('focusout', leave);
        preview.classList.remove('is-animated-image-playing');
      };
    }

    function renderArtworkPreview(kind = activeArtworkKind) {
      const path = currentPath(kind);
      const meta = slotMeta(kind);
      const preview = slotPreview(kind) || (kind === 'cover' ? coverPreview : null);
      const hint = slotHint(kind);
      const card = slotCard(kind);
      if (!preview) return;

      cleanupArtworkAnimatedImageHandlers(preview);
      preview.classList.remove('has-scraped-animated-image', 'has-animated-image-poster', 'is-animated-image-playing');
      preview.removeAttribute('data-artwork-animation-mode');
      preview.innerHTML = '';
      preview.classList.toggle('has-artwork', Boolean(path));
      preview.dataset.artworkKind = kind;
      preview.setAttribute('role', 'button');
      preview.setAttribute('tabindex', path ? '0' : '-1');
      preview.setAttribute('aria-expanded', 'false');
      preview.title = path ? t('artwork.preview.zoom') : meta.empty;

      if (card) card.classList.toggle('has-artwork', Boolean(path));
      const clearButton = card?.querySelector?.(`[data-artwork-clear-kind="${kind}"]`) || null;
      if (clearButton) clearButton.disabled = !path;
      const input = slotInput(kind);
      if (input) input.title = path || meta.stateEmpty;

      if (!path) {
        appendArtworkScrapeLoader(preview);
        if (hint) {
          hint.textContent = meta.empty;
          hint.title = meta.empty;
        }
        const input = slotInput(kind);
        if (input) input.placeholder = t('artwork.file.none');
        renderSlotList();
        return;
      }

      const url = window.weegus.util.fileToUrl(path);
      if (isAnimatedArtworkPath(path)) {
        const video = document.createElement('video');
        video.crossOrigin = 'anonymous';
        video.dataset.artworkSrc = url;
        video.muted = true;
        video.loop = true;
        video.playsInline = true;
        video.dataset.artworkVideo = 'true';
        video.setAttribute('aria-hidden', 'true');
        preview.appendChild(video);
        bindArtworkPreviewVideo(kind, preview, video);
      } else if (kind === 'cover' && isScrapedAnimatedImagePath(path)) {
        renderScrapedAnimatedImagePreview(preview, url, kind, path);
      } else {
        const img = document.createElement('img');
        img.crossOrigin = 'anonymous';
        img.src = url;
        img.alt = '';
        preview.appendChild(img);
      }
      appendArtworkScrapeLoader(preview);

      if (hint) {
        const typeLabel = isAnyAnimatedArtworkPath(path) ? meta.selectedVideo : meta.selectedImage;
        hint.textContent = `${typeLabel} ${basename(path)}`;
        hint.title = path;
      }
      renderSlotList();
    }

    function renderAllArtworkPreviews() {
      allArtworkKinds().forEach((kind) => renderArtworkPreview(kind));
      renderSlotList();
    }

    function setActiveArtworkKind(kind) {
      if (!allArtworkKinds().includes(kind)) return;
      activeArtworkKind = kind;
      renderSlotList();
    }

    function setArtworkPath(kind, path, dirty = true, options = {}) {
      const input = slotInput(kind);
      if (input) input.value = path || '';
      artworkDirty = {
        ...artworkDirty,
        [kind]: dirty,
      };
      if (!options.keepNavigation) resetArtworkNavigation(kind);
      activeArtworkKind = kind;
      renderArtworkPreview(kind);
      renderSlotList();
    }

    async function setArtworkPathPrepared(kind, path, dirty = true) {
      const prepared = await prepareArtworkPathForKind(kind, path);
      const preparedPath = prepared?.path || path;
      if ((prepared?.converted || prepared?.temporary) && preparedPath) temporaryArtworkPaths.add(preparedPath);
      setArtworkPath(kind, preparedPath, dirty);
      return preparedPath;
    }

    function executableIconFallbackPayload() {
      const target = targetInput?.value?.trim?.() || pendingLaunchMetadata?.target || '';
      return {
        targetPath: target,
        shortcutPath: pendingLaunchMetadata?.shortcutPath || '',
        pickedPath: pendingLaunchMetadata?.pickedPath || pendingLaunchMetadata?.shortcutPath || target,
        iconSourcePath: pendingLaunchMetadata?.iconSourcePath || '',
      };
    }

    async function prepareExecutableIconFallbackCover(options = {}) {
      if (currentPath('cover')) return '';
      const preparer = window.weegus?.artwork?.prepareExecutableIconCover;
      if (!preparer) return '';
      const payload = executableIconFallbackPayload();
      if (!payload.targetPath && !payload.shortcutPath && !payload.pickedPath && !payload.iconSourcePath) return '';
      try {
        const result = await preparer(payload);
        const fallbackPath = result?.path || '';
        if (!fallbackPath || currentPath('cover')) return '';
        temporaryArtworkPaths.add(fallbackPath);
        setArtworkPath('cover', fallbackPath, true);
        if (!options.silent) setScrapeAutoStatus(t('artwork.status.localFallbackCover'), 'done');
        return fallbackPath;
      } catch (_) {
        return '';
      }
    }

    function resetArtworkState() {
      closeArtworkZoom();
      activeArtworkKind = 'cover';
      originalArtworkPaths = createArtworkPathMap('');
      artworkDirty = createArtworkPathMap(false);
      resetArtworkNavigation();
      allArtworkKinds().forEach((kind) => {
        const input = slotInput(kind);
        if (input) input.value = '';
      });
      renderAllArtworkPreviews();
    }

    function reset() {
      closeCategoryPicker();
      closeSgdbCandidatePicker();
      closeArtworkBrowser();
      mode = 'add';
      editingGameId = null;
      editingSourceKey = '';
      [titleInput, targetInput, argsInput].forEach((field) => { if (field) field.readOnly = false; });
      [categorySelect, favoriteInput, pickTargetButton].forEach((field) => { if (field) field.disabled = false; });
      dialog?.classList?.remove?.('source-game-edit-mode');
      pendingLaunchMetadata = null;
      savedSuccessfully = false;
      pendingCategoryCommit = false;
      hideAddPreparationOverlay();
      addProgressLastStatus = '';
      setSaveInProgress(false);
      temporaryArtworkPaths = new Set();
      artworkBrowserTempPaths = new Set();
      titleUserEdited = false;
      programmaticTitleChange = false;
      artworkSearchNameUserEdited = false;
      programmaticArtworkSearchNameChange = false;
      initialAutoScrapeStarted = false;
      lastAutoScrapeSignature = '';
      manualScrapeCycle = 0;
      manualScrapeCyclesByKind = createArtworkPathMap(0);
      artworkNavigationByKind = createArtworkNavigationMap();
      pendingScrapeChoiceContext = null;
      setLinuxOptionsManaged(false);
      fillLinuxOptions({});
      setArtworkScrapingLoading(false);
      window.clearTimeout?.(autoScrapeTimer);
      autoScrapeTimer = 0;
      setScrapeAutoStatus();
      form?.reset?.();
      setPreferAnimatedCoversEnabled(storedPreferAnimatedCoversPreference());
      setArtworkSearchNameProgrammatically('', { resetManual: true });
      renderCategoryOptions();
      if (categorySelect) categorySelect.value = MISSING_CATEGORY_VALUE;
      clearFormError();
      updateDialogTexts();
      resetArtworkState();
    }

    function fillForEdit(game) {
      mode = 'edit';
      editingGameId = game?.id || null;
      const artworks = game?.artworks || {};
      originalArtworkPaths = allArtworkKinds().reduce((result, kind) => ({
        ...result,
        [kind]: artworks[kind] || '',
      }), {});
      artworkDirty = createArtworkPathMap(false);
      artworkNavigationByKind = createArtworkNavigationMap();
      activeArtworkKind = 'cover';
      renderCategoryOptions();
      if (titleInput) titleInput.value = game?.title || '';
      setArtworkSearchNameProgrammatically(game?.artworkSearchName || game?.title || '', { markManual: Boolean(game?.artworkSearchName) });
      artworkSearchNameUserEdited = Boolean(game?.artworkSearchName);
      if (categorySelect) {
        const categoryValue = game?.categoryId || '';
        const hasCategory = Array.from(categorySelect.options).some((option) => option.value === categoryValue);
        categorySelect.value = hasCategory ? categoryValue : '';
      }
      if (targetInput) targetInput.value = game?.launch?.target || '';
      if (argsInput) argsInput.value = game?.launch?.args || '';
      pendingLaunchMetadata = {
        target: game?.launch?.target || '',
        type: game?.launch?.type || '',
        cwd: game?.launch?.cwd || '',
        args: game?.launch?.args || '',
        shortcutPath: game?.launch?.shortcutPath || '',
        pickedPath: game?.launch?.pickedPath || '',
        iconSourcePath: game?.launch?.iconSourcePath || '',
        providedName: game?.title || '',
        gameNameSource: 'USER',
        searchCandidates: null,
      };
      if (favoriteInput) favoriteInput.checked = Boolean(game?.favorite);
      const sourceLauncher = launcherSourceId(game?.source);
      fillLinuxOptions(game?.linux && typeof game.linux === 'object' ? game.linux : {});
      setLinuxOptionsManaged(Boolean(sourceLauncher), sourceLauncher);
      allArtworkKinds().forEach((kind) => {
        const input = slotInput(kind);
        if (input) input.value = originalArtworkPaths[kind] || '';
      });
      updateDialogTexts();
      renderAllArtworkPreviews();
    }

    function fillForSourceEdit(game = {}) {
      fillForEdit(game);
      mode = 'source-edit';
      editingGameId = null;
      editingSourceKey = String(game?.sourceKey || '');
      setLinuxOptionsManaged(true, launcherSourceId(game?.source) || String(game?.sourceStoreId || '').toLowerCase());
      // Le nom est une personnalisation Weeegus. Les cibles et arguments
      // appartiennent toujours au launcher externe et restent verrouillés.
      if (titleInput) titleInput.readOnly = false;
      if (targetInput) targetInput.readOnly = true;
      if (argsInput) argsInput.readOnly = true;
      if (categorySelect) categorySelect.disabled = true;
      if (favoriteInput) favoriteInput.disabled = true;
      if (pickTargetButton) pickTargetButton.disabled = true;
      pendingLaunchMetadata = {
        ...(pendingLaunchMetadata || {}),
        steamAppid: game?.source?.storeId === 'steam' ? String(game?.source?.externalId || '') : '',
        providedName: game?.title || '',
        gameNameSource: 'LAUNCHER_EXACT',
        searchCandidates: [game?.title || ''].filter(Boolean),
      };
      dialog?.classList?.add?.('source-game-edit-mode');
      updateDialogTexts();
    }

    function openSource(game = {}) {
      reset();
      fillForSourceEdit(game);
      if (window.WeeegusModalMotion?.open) window.WeeegusModalMotion.open(dialog);
      else dialog?.showModal?.();
      artworkSearchNameInput()?.focus?.();
      try {
        window.dispatchEvent(new CustomEvent('weegus:game-editor-opened', { detail: { mode: 'source-edit' } }));
      } catch (_) { /* weeegus-benign: aperçu ou notification optionnelle indisponible; la saisie principale reste active. */ }
    }

    function open(game = null) {
      reset();
      if (game) fillForEdit(game);
      if (window.WeeegusModalMotion?.open) window.WeeegusModalMotion.open(dialog);
      else dialog?.showModal?.();
      if (!game) syncArtworkSearchNameFromTitle({ force: false });
      if (game && !currentPath('cover')) window.setTimeout?.(() => { void prepareExecutableIconFallbackCover({ silent: true }); }, 80);
      titleInput?.focus?.();
      try {
        window.dispatchEvent(new CustomEvent('weegus:game-editor-opened', {
          detail: { mode: game ? 'edit' : 'add' },
        }));
      } catch (_) { /* weeegus-benign: aperçu ou notification optionnelle indisponible; la saisie principale reste active. */ }
    }

    function openFromLaunchTarget(resolved = {}) {
      open(null);
      applyResolvedLaunchTarget(resolved, { autoScrape: true, forceTitle: true, toast: true });
    }

    function close() {
      if (saveInProgress) return;
      closeCategoryPicker();
      closeArtworkBrowser(Object.values(currentArtworkPaths()));
      cleanupUnsavedTemporaryArtworks();
      closeArtworkZoom();
      if (window.WeeegusModalMotion?.close) window.WeeegusModalMotion.close(dialog, 'cancel');
      else dialog?.close?.('cancel');
    }

    function setTitleProgrammatically(value) {
      if (!titleInput || !value) return;
      programmaticTitleChange = true;
      titleInput.value = value;
      window.setTimeout?.(() => { programmaticTitleChange = false; }, 0);
    }

    function applyResolvedLaunchTarget(resolved = {}, options = {}) {
      const target = resolved?.target || resolved?.pickedPath || '';
      if (!target) return;
      pendingLaunchMetadata = {
        type: resolved.type || '',
        cwd: resolved.cwd || '',
        args: resolved.args || '',
        sourceKind: resolved.sourceKind || '',
        platform: resolved.platform || '',
        shortcutPath: resolved.shortcutPath || '',
        iconSourcePath: resolved.iconSourcePath || resolved.icon || '',
        gameNameSource: resolved.gameNameSource || '',
        providedName: resolved.suggestedTitle || '',
        searchCandidates: Array.isArray(resolved.searchCandidates) ? resolved.searchCandidates : [],
        pickedPath: resolved.pickedPath || resolved.shortcutPath || target,
        target,
      };
      if (targetInput) targetInput.value = target;
      try {
        window.dispatchEvent(new CustomEvent('weegus:game-target-resolved', {
          detail: { target, resolved },
        }));
      } catch (_) { /* weeegus-benign: aperçu ou notification optionnelle indisponible; la saisie principale reste active. */ }
      if (argsInput && resolved.args) argsInput.value = resolved.args;
      resetArtworkNavigation();
      if (titleInput && resolved.suggestedTitle && (!titleInput.value.trim() || !titleUserEdited || options.forceTitle)) {
        setTitleProgrammatically(resolved.suggestedTitle);
      }
      const initialSearchName = resolved.suggestedTitle || titleInput?.value?.trim?.() || pendingLaunchMetadata.providedName || basename(target);
      if (initialSearchName && (!artworkSearchNameUserEdited || options.forceTitle)) {
        setArtworkSearchNameProgrammatically(initialSearchName, { resetManual: true });
      }
      clearFormError();
      if (options.toast !== false) {
        const foundName = resolved.suggestedTitle || titleInput?.value?.trim?.() || pendingLaunchMetadata.providedName || basename(target);
        if (foundName) toast?.(t('game.editor.found', { name: foundName }), 'success');
      }
      if (options.autoScrape !== false) scheduleAutoSteamGridDbScrape('target');
    }

    async function pickTarget() {
      const picked = await window.weegus.dialog.pickGame();
      if (!picked) return;
      applyResolvedLaunchTarget(picked, { autoScrape: true });
    }

    let isPickingArtwork = false;

    function syncArtworkBrowserGridMetrics(browser = null) {
      const target = browser || dialog?.querySelector?.('#artworkBrowser') || document.querySelector?.('#artworkBrowser');
      const wrap = target?.querySelector?.('.artwork-browser-results-wrap');
      const grid = target?.querySelector?.('[data-artwork-browser-results]');
      if (!target || !wrap || !grid || target.classList.contains('hidden')) return;
      const width = Math.floor(wrap.clientWidth || 0);
      const height = Math.floor(wrap.clientHeight || 0);
      if (width < 120 || height < 120) return;

      let columns = 1;
      if (width >= 1320) columns = 4;
      else if (width >= 720) columns = 3;
      else if (width >= 460) columns = 2;

      const resultCount = Math.max(1, grid.querySelectorAll('.artwork-browser-result').length || 6);
      columns = Math.min(columns, resultCount);
      const preferredRows = height >= 330 ? 2 : 1;
      const gap = width <= 720 ? 8 : 11;
      const verticalPadding = width <= 720 ? 10 : 14;
      const availableHeight = Math.max(150, height - (verticalPadding * 2) - (gap * (preferredRows - 1)));
      const rowHeight = Math.max(150, Math.min(430, Math.floor(availableHeight / preferredRows)));

      grid.style.setProperty('--artwork-browser-columns', String(columns));
      grid.style.setProperty('--artwork-browser-row-height', `${rowHeight}px`);
      target.dataset.artworkBrowserColumns = String(columns);
      target.dataset.artworkBrowserRowHeight = String(rowHeight);
    }

    function scheduleArtworkBrowserGridMetrics(browser = null) {
      window.cancelAnimationFrame?.(artworkBrowserResizeFrame);
      artworkBrowserResizeFrame = window.requestAnimationFrame?.(() => {
        artworkBrowserResizeFrame = 0;
        syncArtworkBrowserGridMetrics(browser);
      }) || 0;
    }

    function bindArtworkBrowserResponsiveLayout(browser) {
      if (!browser || browser.dataset.responsiveGridBound === 'true') {
        scheduleArtworkBrowserGridMetrics(browser);
        return;
      }
      browser.dataset.responsiveGridBound = 'true';
      const wrap = browser.querySelector?.('.artwork-browser-results-wrap');
      if (typeof window.ResizeObserver === 'function' && wrap) {
        artworkBrowserResizeObserver?.disconnect?.();
        artworkBrowserResizeObserver = new window.ResizeObserver(() => scheduleArtworkBrowserGridMetrics(browser));
        artworkBrowserResizeObserver.observe(wrap);
      }
      window.addEventListener('resize', () => scheduleArtworkBrowserGridMetrics(browser), { passive: true });
      scheduleArtworkBrowserGridMetrics(browser);
    }

    function artworkBrowser() {
      let browser = dialog?.querySelector?.('#artworkBrowser') || document.querySelector?.('#artworkBrowser') || null;
      if (browser) return browser;
      browser = document.createElement('div');
      browser.id = 'artworkBrowser';
      browser.className = 'artwork-browser hidden';
      browser.setAttribute('role', 'dialog');
      browser.setAttribute('aria-modal', 'true');
      browser.innerHTML = `
        <div class="artwork-browser-card">
          <div class="artwork-browser-head">
            <div>
              <p class="eyebrow" data-i18n="artwork.browser.eyebrow">Artwork Browser</p>
              <h3 data-artwork-browser-title data-i18n="artwork.browser.title">Rechercher un artwork</h3>
              <small data-artwork-browser-subtitle data-i18n="artwork.browser.subtitle">SteamGridDB · résultats par lots de 6</small>
            </div>
          </div>
          <div class="artwork-browser-toolbar">
            <span class="artwork-browser-source">SteamGridDB</span>
            <input class="artwork-browser-search" data-artwork-browser-search placeholder="Nom du jeu…" data-i18n-placeholder="artwork.browser.searchPlaceholder" />
            <button type="button" class="ghost-button" data-artwork-browser-search-button data-i18n="common.search">Rechercher</button>
            <label class="artwork-browser-animated-toggle" data-artwork-browser-animated-toggle title="Prioriser les covers animées dans cette recherche et synchroniser le réglage avec l’écran précédent." data-i18n-title="artwork.browser.animatedTitle">
              <span class="cosmic-checkbox settings-row-cosmic artwork-scrape-cosmic">
                <input type="checkbox" data-artwork-browser-prefer-animated />
                <span class="checkbox-container" aria-hidden="true">
                  <span class="checkbox-box">
                    <span class="checkbox-bg"></span>
                    <svg class="checkmark" viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
                      <path d="M4 12.5L9.5 18L20 6" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"></path>
                    </svg>
                    <span class="particle p1"></span><span class="particle p2"></span><span class="particle p3"></span>
                    <span class="particle p4"></span><span class="particle p5"></span><span class="particle p6"></span>
                    <span class="ring ring-1"></span><span class="ring ring-2"></span><span class="ring ring-3"></span>
                    <span class="spark s1"></span><span class="spark s2"></span><span class="spark s3"></span><span class="spark s4"></span>
                    <span class="spark s5"></span><span class="spark s6"></span><span class="spark s7"></span><span class="spark s8"></span>
                  </span>
                </span>
              </span>
              <span data-i18n="artwork.browser.animated">Animées</span>
            </label>
          </div>
          <div class="artwork-browser-status" data-artwork-browser-status data-i18n="artwork.browser.ready">Prêt.</div>
          <div class="artwork-browser-results-wrap">
            <div class="artwork-browser-results" data-artwork-browser-results></div>
            <div class="artwork-browser-loading" data-artwork-browser-loading aria-hidden="true"></div>
          </div>
          <div class="artwork-browser-actions">
            <button type="button" class="ghost-button artwork-browser-more" data-artwork-browser-more data-i18n="artwork.browser.more">Chercher davantage</button>
            <button type="button" class="ghost-button" data-artwork-browser-close data-i18n="common.cancel">Annuler</button>
          </div>
        </div>
      `;
      dialog?.appendChild?.(browser);
      window.WeeegusI18n?.apply?.(browser);
      browser.querySelectorAll('[data-artwork-browser-close]').forEach((button) => {
        button.addEventListener('click', () => closeArtworkBrowser());
      });
      browser.addEventListener('click', (event) => {
        if (event.target === browser) closeArtworkBrowser();
      });
      browser.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') {
          event.preventDefault?.();
          closeArtworkBrowser();
        }
      });
      browser.querySelector('[data-artwork-browser-search-button]')?.addEventListener?.('click', () => restartArtworkBrowserSearch());
      browser.querySelector('[data-artwork-browser-search]')?.addEventListener?.('keydown', (event) => {
        if (event.key !== 'Enter') return;
        event.preventDefault?.();
        restartArtworkBrowserSearch();
      });
      browser.querySelector('[data-artwork-browser-more]')?.addEventListener?.('click', () => loadArtworkBrowserBatch());
      browser.querySelector('[data-artwork-browser-prefer-animated]')?.addEventListener?.('change', (event) => {
        setPreferAnimatedCoversEnabled(Boolean(event.currentTarget?.checked), { restartBrowser: true, persist: true });
      });
      bindArtworkBrowserResponsiveLayout(browser);
      return browser;
    }

    function closeArtworkBrowser(keepPaths = []) {
      artworkBrowserGeneration += 1;
      artworkBrowserState = null;
      cleanupArtworkBrowserTempPaths(keepPaths);
      const browser = artworkBrowser();
      setArtworkBrowserLoading(false);
      const hideBrowser = () => browser?.classList?.add('hidden');
      if (window.WeeegusWorkspaceStack?.activeKey?.() === 'artwork-browser') {
        window.WeeegusWorkspaceStack.closeNested(browser, hideBrowser);
      } else {
        hideBrowser();
      }
    }

    function setArtworkBrowserStatus(message = '', state = '') {
      const browser = artworkBrowser();
      const status = browser.querySelector?.('[data-artwork-browser-status]');
      if (!status) return;
      status.textContent = cleanRemoteErrorMessage(message, t('artwork.browser.ready'));
      status.classList.remove('is-working', 'is-done', 'is-error');
      if (state) status.classList.add(`is-${state}`);
    }

    function setArtworkBrowserLoading(active = false) {
      const browser = artworkBrowser();
      const loading = browser.querySelector?.('[data-artwork-browser-loading]');
      if (!loading) return;
      browser.classList.toggle('is-loading', Boolean(active));
      if (active && !loading.childElementCount) loading.appendChild(createArtworkScrapeLoader());
    }

    function artworkBrowserResultUrl(path) {
      return window.weegus?.util?.fileToUrl?.(path) || '';
    }

    function rememberTemporaryArtworkPaths(paths = []) {
      (Array.isArray(paths) ? paths : [paths]).forEach((item) => {
        const value = String(item || '').trim();
        if (value) temporaryArtworkPaths.add(value);
      });
    }

    function rememberArtworkBrowserTempPaths(paths = []) {
      (Array.isArray(paths) ? paths : [paths]).forEach((item) => {
        const value = String(item || '').trim();
        if (!value) return;
        artworkBrowserTempPaths.add(value);
        temporaryArtworkPaths.add(value);
      });
    }

    function cleanupTemporaryArtworkPaths(paths = [], keepPaths = []) {
      const list = [...new Set((Array.isArray(paths) ? paths : []).filter(Boolean))];
      if (!list.length) return;
      const keep = [...new Set((Array.isArray(keepPaths) ? keepPaths : []).filter(Boolean))];
      window.weegus?.artwork?.cleanupTemporary?.(list, keep)?.catch?.(() => {});
      const keepSet = new Set(keep.map((item) => String(item || '')));
      list.forEach((item) => {
        if (!keepSet.has(String(item || ''))) {
          temporaryArtworkPaths.delete(item);
          artworkBrowserTempPaths.delete(item);
        }
      });
    }

    function cleanupArtworkBrowserTempPaths(keepPaths = []) {
      cleanupTemporaryArtworkPaths([...artworkBrowserTempPaths], keepPaths);
      artworkBrowserTempPaths = new Set((Array.isArray(keepPaths) ? keepPaths : [])
        .filter((item) => temporaryArtworkPaths.has(item)));
    }

    function cleanupUnsavedTemporaryArtworks() {
      if (savedSuccessfully) return;
      cleanupTemporaryArtworkPaths([...temporaryArtworkPaths], []);
      temporaryArtworkPaths = new Set();
      artworkBrowserTempPaths = new Set();
    }

    function renderArtworkBrowserCandidates(payload = {}) {
      const query = artworkBrowserQuery();
      setArtworkBrowserStatus(t('artwork.browser.candidates', { query: payload.searchName || query || '' }), 'working');
      openSgdbCandidatePicker(payload, {
        mode: 'artwork-browser',
        kind: artworkBrowserState?.kind || activeArtworkKind,
        query,
      });
    }

    async function drawArtworkBrowserAnimatedPoster(poster, sourcePath, url) {
      let posterUrl = '';
      try {
        const result = sourcePath ? await window.weegus?.artwork?.previewDataUrl?.(sourcePath, ARTWORK_POSTER_PREVIEW_OPTIONS) : null;
        posterUrl = result?.ok ? String(result.dataUrl || '') : '';
      } catch (_) { /* weeegus-benign: le repli renderer reste disponible. */ }
      const loader = new Image();
      loader.crossOrigin = 'anonymous';
      loader.onload = () => {
        const width = loader.naturalWidth || 1;
        const height = loader.naturalHeight || 1;
        poster.width = width;
        poster.height = height;
        const context = poster.getContext('2d');
        if (context) context.drawImage(loader, 0, 0, width, height);
        loader.onload = null;
        loader.onerror = null;
        loader.removeAttribute?.('src');
      };
      loader.src = posterUrl || url;
    }

    function bindArtworkBrowserVideo(card, video, mode) {
      const source = String(video.dataset.artworkSrc || '');
      video.autoplay = mode === 'always';
      video.preload = mode === 'always' ? 'auto' : 'none';
      video.dataset.artworkAnimationMode = mode;
      const attach = () => {
        if (!source || video.getAttribute('src')) return;
        video.setAttribute('src', source);
        try { video.load?.(); } catch (_) { /* weeegus-benign: aperçu local optionnel. */ }
      };
      const detach = () => {
        pauseArtworkVideo(video, true);
        if (video.getAttribute('src')) {
          video.removeAttribute('src');
          try { video.load?.(); } catch (_) { /* weeegus-benign: aperçu local optionnel. */ }
        }
      };
      const play = () => {
        if (mode !== 'hover') return;
        attach();
        playArtworkVideo(video);
      };
      const pause = () => {
        if (mode === 'hover') detach();
      };
      const sync = () => {
        if (mode === 'always') {
          attach();
          playArtworkVideo(video);
        } else if (mode === 'disabled') detach();
      };
      video.addEventListener('loadeddata', sync);
      if (mode === 'hover') {
        card.addEventListener('pointerenter', play);
        card.addEventListener('pointerleave', pause);
        card.addEventListener('focusin', play);
        card.addEventListener('focusout', pause);
      }
      sync();
    }

    function createArtworkBrowserAnimatedImage(card, path, mode) {
      const url = artworkBrowserResultUrl(path);
      if (mode === 'always') {
        const live = document.createElement('img');
        live.className = 'artwork-browser-result-media';
        live.crossOrigin = 'anonymous';
        live.src = url;
        live.alt = '';
        live.loading = 'lazy';
        live.decoding = 'async';
        live.dataset.artworkAnimationMode = mode;
        return [live];
      }

      const poster = document.createElement('canvas');
      poster.className = 'artwork-browser-result-media';
      poster.dataset.artworkAnimationMode = mode;
      poster.style.gridArea = '1 / 1';
      poster.style.alignSelf = 'center';
      poster.style.justifySelf = 'center';
      poster.style.setProperty('width', 'auto', 'important');
      poster.style.setProperty('height', 'auto', 'important');
      poster.style.setProperty('max-width', '100%', 'important');
      poster.style.setProperty('max-height', '100%', 'important');
      void drawArtworkBrowserAnimatedPoster(poster, path, url);
      if (mode === 'disabled') return [poster];

      const live = document.createElement('img');
      live.className = 'artwork-browser-result-media';
      live.crossOrigin = 'anonymous';
      live.alt = '';
      live.loading = 'lazy';
      live.decoding = 'async';
      live.dataset.artworkAnimationMode = mode;
      live.dataset.artworkSrc = url;
      live.style.gridArea = '1 / 1';
      live.style.opacity = '0';
      const showLive = () => {
        if (!live.getAttribute('src')) live.setAttribute('src', url);
        poster.style.opacity = '0';
        live.style.opacity = '1';
      };
      const showPoster = () => {
        poster.style.opacity = '1';
        live.style.opacity = '0';
        live.removeAttribute('src');
      };
      card.addEventListener('pointerenter', showLive);
      card.addEventListener('pointerleave', showPoster);
      card.addEventListener('focusin', showLive);
      card.addEventListener('focusout', showPoster);
      return [poster, live];
    }

    function appendArtworkBrowserResults(results = []) {
      const browser = artworkBrowser();
      const grid = browser.querySelector?.('[data-artwork-browser-results]');
      if (!grid) return null;
      const animationMode = animatedCoverMode();
      let firstNewCard = null;
      results.forEach((item) => {
        const path = item.path || '';
        if (!path) return;
        rememberArtworkBrowserTempPaths([path]);
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'artwork-browser-result is-new-result';
        card.title = basename(path);
        const mediaItems = [];
        if (isAnimatedArtworkPath(path)) {
          const media = document.createElement('video');
          media.className = 'artwork-browser-result-media';
          media.crossOrigin = 'anonymous';
          media.dataset.artworkSrc = artworkBrowserResultUrl(path);
          if (animationMode === 'always') media.src = media.dataset.artworkSrc;
          media.muted = true;
          media.loop = true;
          media.playsInline = true;
          bindArtworkBrowserVideo(card, media, animationMode);
          mediaItems.push(media);
        } else if (item.animated || isScrapedAnimatedImagePath(path)) {
          mediaItems.push(...createArtworkBrowserAnimatedImage(card, path, animationMode));
        } else {
          const media = document.createElement('img');
          media.className = 'artwork-browser-result-media';
          media.crossOrigin = 'anonymous';
          media.src = artworkBrowserResultUrl(path);
          media.alt = '';
          media.loading = 'lazy';
          media.decoding = 'async';
          mediaItems.push(media);
        }
        const meta = document.createElement('span');
        meta.className = 'artwork-browser-result-meta';
        const source = item.source === 'steam_original' ? 'Steam Original' : 'SGDB';
        meta.textContent = `${source}${item.animated ? ` · ${t('artwork.browser.metaAnimated')}` : ''}`;
        card.append(...mediaItems, meta);
        card.addEventListener('click', async () => {
          const kind = artworkBrowserState?.kind || activeArtworkKind;
          const preparedPath = await setArtworkPathPrepared(kind, path, true);
          setActiveArtworkKind(kind);
          closeArtworkBrowser([preparedPath, ...Object.values(currentArtworkPaths())]);
        });
        grid.appendChild(card);
        if (!firstNewCard) firstNewCard = card;
        window.setTimeout?.(() => card.classList.remove('is-new-result'), 850);
      });
      scheduleArtworkBrowserGridMetrics(browser);
      return firstNewCard;
    }

    function artworkBrowserQuery() {
      return artworkBrowser()?.querySelector?.('[data-artwork-browser-search]')?.value?.trim?.()
        || currentArtworkSearchName()
        || titleInput?.value?.trim?.()
        || '';
    }

    function artworkBrowserContext() {
      const query = artworkBrowserQuery();
      const stateQuery = artworkBrowserState?.query || '';
      const sameStateQuery = !stateQuery || stateQuery.toLocaleLowerCase() === query.toLocaleLowerCase();
      return {
        kind: artworkBrowserState?.kind || activeArtworkKind,
        title: query,
        targetPath: '',
        providedName: query,
        nameSource: 'USER_BROWSER',
        searchCandidates: null,
        gameId: sameStateQuery ? (artworkBrowserState?.gameId || '') : '',
        gameName: sameStateQuery ? (artworkBrowserState?.gameName || '') : '',
        steamAppid: sameStateQuery ? (artworkBrowserState?.steamAppid || '') : '',
        offset: Number(artworkBrowserState?.offset || 0),
        limit: 6,
        preferAnimatedCovers: preferAnimatedCoversEnabled(),
      };
    }

    async function loadArtworkBrowserBatch() {
      const browser = artworkBrowser();
      const state = artworkBrowserState;
      if (!state || state.loading) return;
      const browse = window.weegus?.artwork?.browseSteamGridDb;
      if (!browse) {
        setArtworkBrowserStatus(t('artwork.browser.unavailable'), 'error');
        return;
      }
      const generation = artworkBrowserGeneration;
      const requestedQuery = artworkBrowserQuery();
      const previousShown = browser.querySelectorAll?.('.artwork-browser-result')?.length || 0;
      artworkBrowserState = { ...state, query: requestedQuery, loading: true };
      setArtworkBrowserLoading(true);
      browser.querySelector?.('[data-artwork-browser-more]')?.setAttribute?.('disabled', 'disabled');
      setArtworkBrowserStatus(t('artwork.browser.searchSlot', { label: slotMeta(state.kind).label }), 'working');
      try {
        const result = await browse(artworkBrowserContext());
        if (generation !== artworkBrowserGeneration) return;
        if (result?.error) {
          artworkBrowserState = { ...artworkBrowserState, loading: false, hasMore: false };
          setArtworkBrowserStatus(cleanRemoteErrorMessage(result.error, t('artwork.browser.searchError')), 'error');
          return;
        }
        if (result.needsChoice) {
          renderArtworkBrowserCandidates(result);
          artworkBrowserState = { ...artworkBrowserState, loading: false, offset: 0, hasMore: false };
          return;
        }
        const firstNewCard = appendArtworkBrowserResults(result.results || []);
        artworkBrowserState = {
          ...artworkBrowserState,
          loading: false,
          gameId: result.game?.id || artworkBrowserState.gameId || '',
          gameName: result.game?.name || artworkBrowserState.gameName || '',
          steamAppid: result.game?.steamAppid || artworkBrowserState.steamAppid || '',
          offset: Number(result.loadedUntil || 0),
          total: Number(result.total || 0),
          hasMore: Boolean(result.hasMore),
        };
        const shown = artworkBrowser()?.querySelectorAll?.('.artwork-browser-result')?.length || 0;
        const total = Number(result.total || 0);
        if (!shown) setArtworkBrowserStatus(t('artwork.browser.noResults'), 'error');
        else setArtworkBrowserStatus(t('artwork.browser.resultsShown', { shown, total: total || shown }), 'done');
        if (previousShown > 0 && firstNewCard) {
          window.setTimeout?.(() => firstNewCard.scrollIntoView?.({ behavior: 'smooth', block: 'start', inline: 'nearest' }), 80);
        }
      } catch (error) {
        if (generation !== artworkBrowserGeneration) return;
        artworkBrowserState = { ...artworkBrowserState, loading: false };
        setArtworkBrowserStatus(cleanRemoteErrorMessage(error, t('artwork.browser.searchError')), 'error');
      } finally {
        if (generation === artworkBrowserGeneration) {
          setArtworkBrowserLoading(false);
          const more = browser.querySelector?.('[data-artwork-browser-more]');
          more?.toggleAttribute?.('disabled', !artworkBrowserState?.hasMore);
          more?.classList?.toggle('hidden', !artworkBrowserState?.hasMore);
        }
      }
    }

    function restartArtworkBrowserSearch() {
      const browser = artworkBrowser();
      const query = artworkBrowserQuery();
      if (query) setArtworkSearchNameProgrammatically(query, { markManual: true });
      const grid = browser.querySelector?.('[data-artwork-browser-results]');
      if (grid) grid.innerHTML = '';
      artworkBrowserState = {
        ...(artworkBrowserState || {}),
        query: artworkBrowserQuery(),
        offset: 0,
        total: 0,
        hasMore: false,
        gameId: '',
        gameName: '',
        loading: false,
      };
      loadArtworkBrowserBatch();
    }

    function openArtworkBrowser(kind = activeArtworkKind) {
      if (!allArtworkKinds().includes(kind)) return;
      closeArtworkZoom();
      setActiveArtworkKind(kind);
      const browser = artworkBrowser();
      const meta = slotMeta(kind);
      browser.querySelector('[data-artwork-browser-title]').textContent = t('artwork.browser.titleForSlot', { label: meta.label });
      browser.querySelector('[data-artwork-browser-subtitle]').textContent = t('artwork.browser.subtitleProgressive');
      const input = browser.querySelector('[data-artwork-browser-search]');
      if (input) input.value = currentArtworkSearchName() || titleInput?.value?.trim?.() || pendingLaunchMetadata?.providedName || '';
      const grid = browser.querySelector('[data-artwork-browser-results]');
      if (grid) grid.innerHTML = '';
      cleanupArtworkBrowserTempPaths(Object.values(currentArtworkPaths()));
      artworkBrowserTempPaths = new Set();
      artworkBrowserGeneration += 1;
      artworkBrowserState = { kind, query: input?.value?.trim?.() || '', offset: 0, total: 0, hasMore: false, gameId: '', gameName: '', steamAppid: '', loading: false };
      syncArtworkBrowserAnimatedToggle(kind);
      browser.classList.remove('hidden');
      window.WeeegusWorkspaceStack?.openNested?.(browser, {
        parent: dialog,
        title: t('artwork.browser.workspaceTitle', { label: meta.label }),
      });
      scheduleArtworkBrowserGridMetrics(browser);
      window.setTimeout?.(() => scheduleArtworkBrowserGridMetrics(browser), 360);
      setArtworkBrowserStatus(t('artwork.browser.searchReady'), 'working');
      input?.focus?.();
      window.setTimeout?.(() => loadArtworkBrowserBatch(), 80);
    }

    async function pickArtworkLocal(kind = activeArtworkKind) {
      if (isPickingArtwork) return;
      isPickingArtwork = true;
      try {
        const picked = await window.weegus.dialog.pickArtwork(kind);
        if (!picked) return;
        await setArtworkPathPrepared(kind, picked, true);
        closeArtworkBrowser();
      } finally {
        isPickingArtwork = false;
      }
    }

    async function pickArtwork(kind = activeArtworkKind) {
      openArtworkBrowser(kind);
    }

    function clearArtwork(kind = activeArtworkKind) {
      closeArtworkZoom();
      setArtworkPath(kind, '', true);
    }

    async function clearAllArtwork() {
      closeArtworkZoom();
      const hadArtwork = allArtworkKinds().some((kind) => Boolean(currentPath(kind)));
      allArtworkKinds().forEach((kind) => setArtworkPath(kind, '', true));
      setActiveArtworkKind('cover');
      const fallback = await prepareExecutableIconFallbackCover({ silent: true });
      if (fallback) {
        toast?.(t('artwork.clear.removedFallback'));
      } else if (hadArtwork) {
        toast?.(t('artwork.clear.removedAll'));
      } else {
        toast?.(t('artwork.clear.none'));
      }
    }

    function clearArtworkDragState() {
      dialog?.querySelectorAll?.('.artwork-legacy-card.is-drag-over').forEach((card) => {
        card.classList.remove('is-drag-over');
      });
    }

    function markArtworkDropTarget(kind, active) {
      const card = slotCard(kind);
      if (!card) return;
      card.classList.toggle('is-drag-over', Boolean(active));
    }

    function artworkManager() {
      return dialog?.querySelector?.('.artwork-manager.artwork-manager-legacy') || null;
    }

    function scrapeAutoStatusEl() {
      return dialog?.querySelector?.('[data-scrape-auto-status]') || null;
    }

    function setScrapeAutoStatus(message = '', state = '') {
      const status = scrapeAutoStatusEl();
      if (!status) return false;
      status.textContent = cleanRemoteErrorMessage(message, t('artwork.status.autoReady'));
      status.classList.remove('is-working', 'is-done', 'is-error');
      if (state) status.classList.add(`is-${state}`);
      return true;
    }

    function preferAnimatedCoversEnabled() {
      return Boolean(dialog?.querySelector?.('[data-artwork-prefer-animated]')?.checked);
    }

    function storedPreferAnimatedCoversPreference() {
      if (typeof preferAnimatedCoversPreference === 'boolean') return preferAnimatedCoversPreference;
      const settings = getSettings?.() || {};
      preferAnimatedCoversPreference = Boolean(settings?.artworks?.preferAnimatedCovers ?? true);
      return preferAnimatedCoversPreference;
    }

    async function persistPreferAnimatedCoversPreference(enabled) {
      const next = Boolean(enabled);
      preferAnimatedCoversPreference = next;
      const serial = ++preferAnimatedCoversSaveSerial;
      try {
        const nextData = await window.weegus?.data?.updateSettings?.({
          artworks: { preferAnimatedCovers: next },
        });
        if (serial !== preferAnimatedCoversSaveSerial || !nextData) return;
        setData?.(nextData);
      } catch (error) {
        window.WeeegusRuntimeDiagnostics?.reportCaught?.(
          'game-editor:animated-cover-preference',
          error,
          { enabled: next },
          'warn',
        );
      }
    }

    function setPreferAnimatedCoversEnabled(enabled, options = {}) {
      const next = Boolean(enabled);
      preferAnimatedCoversPreference = next;
      const mainToggle = dialog?.querySelector?.('[data-artwork-prefer-animated]') || null;
      const browserToggle = dialog?.querySelector?.('[data-artwork-browser-prefer-animated]') || null;
      if (mainToggle) mainToggle.checked = next;
      if (browserToggle) browserToggle.checked = next;
      if (options.persist) void persistPreferAnimatedCoversPreference(next);
      if (options.restartBrowser && artworkBrowserState?.kind === 'cover') restartArtworkBrowserSearch();
    }

    function syncArtworkBrowserAnimatedToggle(kind = artworkBrowserState?.kind || activeArtworkKind) {
      const browser = artworkBrowser();
      const toggleRow = browser.querySelector?.('[data-artwork-browser-animated-toggle]') || null;
      const toggle = browser.querySelector?.('[data-artwork-browser-prefer-animated]') || null;
      const isCover = kind === 'cover';
      toggleRow?.classList?.toggle('hidden', !isCover);
      if (toggle) {
        toggle.checked = preferAnimatedCoversEnabled();
        toggle.disabled = !isCover;
      }
    }

    function replaceFilledArtworkEnabled() {
      // V0.2.230 — plus de remplacement automatique global.
      // Seules les actions explicites sur un slot peuvent remplacer le slot visé.
      return false;
    }

    function clearArtworkManagerDragState() {
      artworkManager()?.classList?.remove('is-drag-over');
    }

    function flashArtworkDropFeedback(kinds = []) {
      [...new Set(kinds)].forEach((kind) => {
        const card = slotCard(kind);
        if (!card) return;
        window.clearTimeout?.(artworkDropFeedbackTimers[kind]);
        card.classList.remove('is-drop-confirmed');
        // Force le redémarrage de l'animation si le même slot reçoit plusieurs drops.
        void card.offsetWidth;
        card.classList.add('is-drop-confirmed');
        artworkDropFeedbackTimers[kind] = window.setTimeout?.(() => {
          card.classList.remove('is-drop-confirmed');
        }, 980);
      });
    }

    function normalizeArtworkSearchText(value) {
      return String(value || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
    }

    function artworkNameStem(path) {
      return basename(path).replace(/\.[^.]+$/, '');
    }

    function normalizedArtworkName(path) {
      return normalizeArtworkSearchText(artworkNameStem(path));
    }

    function compactArtworkSearchText(value) {
      return normalizeArtworkSearchText(value).replace(/\s+/g, '');
    }

    function artworkSearchTokens(value) {
      return normalizeArtworkSearchText(value)
        .split(/\s+/)
        .filter((token) => token.length >= 2);
    }

    function artworkGameTokens(value) {
      const noiseTokens = new Set([
        'the', 'a', 'an', 'le', 'la', 'les', 'l', 'un', 'une', 'des', 'du', 'de', 'del', 'of', 'and', 'et',
        'game', 'jeu', 'edition', 'ed', 'remastered', 'remaster', 'definitive', 'complete', 'goty', 'hd', 'dx',
      ]);
      const romanTokens = new Set(['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x', 'xi', 'xii']);
      return artworkSearchTokens(value)
        .filter((token) => !noiseTokens.has(token))
        .filter((token) => !(romanTokens.has(token) && token.length <= 4));
    }

    function currentGameNameForArtworkMatch() {
      return titleInput?.value?.trim?.() || '';
    }

    function artworkGameNameMatchScore(path, gameName = currentGameNameForArtworkMatch()) {
      const normalizedGameName = normalizeArtworkSearchText(gameName);
      const normalizedFileName = normalizedArtworkName(path);
      if (!normalizedGameName || !normalizedFileName) return 0;

      let score = 0;
      if (normalizedFileName.includes(normalizedGameName)) score += 100;

      const compactGameName = compactArtworkSearchText(normalizedGameName);
      const compactFileName = compactArtworkSearchText(normalizedFileName);
      if (compactGameName && compactFileName.includes(compactGameName)) score += 90;

      const gameTokens = artworkGameTokens(normalizedGameName);
      const fileTokens = new Set(artworkSearchTokens(normalizedFileName));
      if (!gameTokens.length || !fileTokens.size) return score;

      let matchedTokens = 0;
      gameTokens.forEach((token) => {
        if (fileTokens.has(token)) {
          matchedTokens += 1;
          score += token.length >= 4 ? 32 : 16;
          return;
        }
        if (token.length >= 4 && normalizedFileName.includes(token)) {
          matchedTokens += 1;
          score += 24;
        }
      });

      const requiredMatches = gameTokens.length <= 2
        ? 1
        : Math.max(1, Math.ceil(gameTokens.length * 0.55));
      if (matchedTokens >= requiredMatches) score += 20;

      return score;
    }

    function artworkPathMatchesGameName(path, gameName = currentGameNameForArtworkMatch()) {
      return artworkGameNameMatchScore(path, gameName) > 0;
    }

    function prioritizeArtworkPathsForCurrentGame(paths = []) {
      const gameName = currentGameNameForArtworkMatch();
      const normalizedGameName = normalizeArtworkSearchText(gameName);
      if (!normalizedGameName || paths.length < 2) {
        return { ordered: paths, prioritizedByGameName: [], gameName: '' };
      }

      const scored = paths.map((path, index) => ({
        path,
        index,
        score: artworkGameNameMatchScore(path, gameName),
      }));
      const prioritized = scored.filter((item) => item.score > 0).map((item) => item.path);
      if (!prioritized.length) {
        return { ordered: paths, prioritizedByGameName: [], gameName: '' };
      }

      return {
        ordered: scored
          .sort((a, b) => (b.score - a.score) || (a.index - b.index))
          .map((item) => item.path),
        prioritizedByGameName: prioritized,
        gameName,
      };
    }

    function artworkKindKeywords() {
      return {
        hero: ['hero', 'banner', 'banniere', 'marquee', 'background', 'backdrop', 'wallpaper', 'wide', 'fanart'],
        header: ['header', 'capsule', 'steam-header', 'steam header', 'store', 'widecapsule', 'wide-capsule'],
        logo: ['logo', 'clearlogo', 'title', 'titre'],
        icon: ['icon', 'icone', 'ico', 'favicon', 'thumb', 'thumbnail', 'avatar', 'miniature'],
        cover: ['cover', 'grid', 'gridx', 'poster', 'box', 'front', 'capsule', 'card', 'jaquette'],
      };
    }

    function artworkKindMatchScore(path, kind) {
      const keywords = artworkKindKeywords()[kind] || [];
      if (!keywords.length) return 0;

      const name = normalizedArtworkName(path);
      const compactName = compactArtworkSearchText(name);
      const tokens = artworkSearchTokens(name);
      let score = 0;

      keywords.forEach((keyword) => {
        const compactKeyword = compactArtworkSearchText(keyword);
        if (!compactKeyword) return;

        tokens.forEach((token) => {
          if (token === compactKeyword) score += 70;
          else if (token.startsWith(compactKeyword) && compactKeyword.length >= 3) score += 58;
          else if (compactKeyword.startsWith(token) && token.length >= 3) score += 34;
        });

        if (compactName.includes(compactKeyword)) score += 20;
      });

      return score;
    }

    function inferArtworkKindFromPath(path) {
      if (isIcoArtworkPath(path)) return 'icon';
      const kinds = allArtworkKinds();
      const scoredKinds = kinds
        .map((kind) => ({ kind, score: artworkKindMatchScore(path, kind) }))
        .filter((item) => item.score > 0)
        .sort((a, b) => (b.score - a.score) || (kinds.indexOf(a.kind) - kinds.indexOf(b.kind)));
      return scoredKinds[0]?.kind || '';
    }

    function orderedArtworkKinds(preferredKind = '') {
      const kinds = allArtworkKinds();
      return preferredKind && kinds.includes(preferredKind)
        ? [preferredKind, ...kinds.filter((kind) => kind !== preferredKind)]
        : kinds;
    }

    function artworkKindCanReceive(kind, assignments = {}, replaceExisting = false) {
      return Boolean(kind && !assignments[kind] && (replaceExisting || !currentPath(kind)));
    }

    function firstFreeArtworkKind(assignments = {}, preferredKind = '', replaceExisting = false) {
      return orderedArtworkKinds(preferredKind)
        .find((kind) => artworkKindCanReceive(kind, assignments, replaceExisting)) || '';
    }

    function compareArtworkDropCandidates(a, b, kind = '') {
      const aKindScore = kind ? artworkKindMatchScore(a.path, kind) : a.kindScore;
      const bKindScore = kind ? artworkKindMatchScore(b.path, kind) : b.kindScore;
      return (b.gameScore - a.gameScore)
        || (bKindScore - aKindScore)
        || (a.index - b.index);
    }

    function buildArtworkDropAssignments(paths, preferredKind = '', options = {}) {
      const replaceExisting = Boolean(options?.replaceExisting);
      const valid = [];
      const unsupported = [];

      paths.forEach((path) => {
        if (isSupportedArtworkPath(path)) valid.push(path);
        else unsupported.push(path);
      });

      const gameName = currentGameNameForArtworkMatch();
      const metadata = valid.map((path, index) => {
        const inferredKind = inferArtworkKindFromPath(path);
        return {
          path,
          index,
          inferredKind,
          kindScore: inferredKind ? artworkKindMatchScore(path, inferredKind) : 0,
          gameScore: artworkGameNameMatchScore(path, gameName),
        };
      });
      const prioritizedByGameName = metadata
        .filter((item) => item.gameScore > 0)
        .sort((a, b) => compareArtworkDropCandidates(a, b))
        .map((item) => item.path);

      const assignments = {};
      const usedPaths = new Set();
      const protectedKinds = new Set();
      const directPreferredDrop = Boolean(options?.directPreferredDrop);

      if (metadata.length === 1 && allArtworkKinds().includes(preferredKind)) {
        if (artworkPathAllowedForKind(metadata[0].path, preferredKind) && (directPreferredDrop || artworkKindCanReceive(preferredKind, assignments, replaceExisting))) {
          assignments[preferredKind] = metadata[0].path;
          return { valid, unsupported, assignments, prioritizedByGameName, protectedKinds: [], gameName: prioritizedByGameName.length ? gameName : '' };
        }
        protectedKinds.add(preferredKind);
      }

      allArtworkKinds().forEach((kind) => {
        const candidates = metadata
          .filter((item) => item.inferredKind === kind && artworkPathAllowedForKind(item.path, kind) && !usedPaths.has(item.path))
          .sort((a, b) => compareArtworkDropCandidates(a, b, kind));
        if (!candidates.length) return;
        if (!artworkKindCanReceive(kind, assignments, replaceExisting)) {
          if (currentPath(kind)) protectedKinds.add(kind);
          return;
        }
        const best = candidates[0];
        assignments[kind] = best.path;
        usedPaths.add(best.path);
      });

      const unknownPriority = metadata
        .filter((item) => !item.inferredKind && item.gameScore > 0 && !usedPaths.has(item.path))
        .sort((a, b) => compareArtworkDropCandidates(a, b));
      unknownPriority.forEach((item) => {
        const kind = firstFreeArtworkKind(assignments, preferredKind, replaceExisting);
        if (!kind || !artworkPathAllowedForKind(item.path, kind)) return;
        assignments[kind] = item.path;
        usedPaths.add(item.path);
      });

      const unknownFallback = metadata
        .filter((item) => !usedPaths.has(item.path))
        .sort((a, b) => compareArtworkDropCandidates(a, b));
      unknownFallback.forEach((item) => {
        if (item.inferredKind) {
          if (!artworkPathAllowedForKind(item.path, item.inferredKind) || !artworkKindCanReceive(item.inferredKind, assignments, replaceExisting)) {
            if (currentPath(item.inferredKind)) protectedKinds.add(item.inferredKind);
            return;
          }
          assignments[item.inferredKind] = item.path;
          usedPaths.add(item.path);
          return;
        }

        const kind = firstFreeArtworkKind(assignments, preferredKind, replaceExisting);
        if (!kind || !artworkPathAllowedForKind(item.path, kind)) return;
        assignments[kind] = item.path;
        usedPaths.add(item.path);
      });

      return {
        valid,
        unsupported,
        assignments,
        prioritizedByGameName,
        protectedKinds: [...protectedKinds],
        gameName: prioritizedByGameName.length ? gameName : '',
      };
    }

    async function applyDroppedArtworkPaths(paths, preferredKind = activeArtworkKind, dropInfo = {}) {
      const replaceExisting = Boolean(dropInfo?.replaceExisting || replaceFilledArtworkEnabled());
      const directPreferredDrop = Boolean(dropInfo?.directPreferredDrop);
      const {
        valid,
        unsupported,
        assignments,
        prioritizedByGameName = [],
        protectedKinds = [],
        gameName = '',
      } = buildArtworkDropAssignments(paths, preferredKind, { replaceExisting, directPreferredDrop });
      const assignedEntries = Object.entries(assignments);
      const assignedPaths = new Set(assignedEntries.map(([, path]) => path));
      const unusedValid = valid.filter((path) => !assignedPaths.has(path));
      const expandedDirectories = Number(dropInfo?.expandedDirectories || 0);
      const ignoredDropPaths = Array.isArray(dropInfo?.ignoredDropPaths) ? dropInfo.ignoredDropPaths : [];
      const autoScan = Boolean(dropInfo?.autoScan);
      const manualFolderScan = Boolean(dropInfo?.manualFolderScan);
      const scannedDirectories = Array.isArray(dropInfo?.scannedDirectories) ? dropInfo.scannedDirectories : [];
      const scanTruncated = Boolean(dropInfo?.scanTruncated);
      const scanLimits = dropInfo?.scanLimits || null;

      if (!valid.length) {
        const refused = [...unsupported, ...ignoredDropPaths];
        const refusedDetail = refused.length ? t('artwork.drop.refusedDetail', { files: compactFileList(refused) }) : '';
        const scanDetail = (autoScan || manualFolderScan) && scannedDirectories.length
          ? t('artwork.drop.scannedFoldersDetail', { folders: compactFileList(scannedDirectories, 2) })
          : '';
        const limitDetail = scanTruncated ? t('artwork.drop.scanTruncatedDetail') : '';
        showFormError(t('artwork.drop.noneCompatible', { scanDetail, refusedDetail, limitDetail }));
        return;
      }

      if (!assignedEntries.length) {
        const protectedDetail = protectedKinds.length
          ? t('artwork.drop.protectedSlotsDetail', { slots: protectedKinds.map((kind) => slotMeta(kind).label).join(', ') })
          : '';
        showFormError(t('artwork.drop.noAvailableSlot', { protectedDetail }));
        return;
      }

      closeArtworkZoom();
      for (const [kind, path] of assignedEntries) {
        await setArtworkPathPrepared(kind, path, true);
      }
      const firstKind = assignedEntries[0]?.[0] || preferredKind;
      setActiveArtworkKind(firstKind);
      flashArtworkDropFeedback(assignedEntries.map(([kind]) => kind));
      clearFormError();

      const mappingLabel = assignedEntries
        .map(([kind, path]) => `${slotMeta(kind).label} : ${basename(path)}`)
        .join(' · ');
      const ignoredParts = [];
      if (autoScan && scannedDirectories.length) ignoredParts.push(t('artwork.drop.autoGameFolder', { folders: compactFileList(scannedDirectories, 2) }));
      if (manualFolderScan && scannedDirectories.length) ignoredParts.push(t('artwork.drop.chosenFolder', { folders: compactFileList(scannedDirectories, 2) }));
      if (expandedDirectories > 0) ignoredParts.push(t('artwork.drop.foldersExplored', { count: expandedDirectories }));
      if (scanTruncated) {
        const limits = scanLimits?.maxFiles
          ? t('artwork.drop.filesLimit', { count: scanLimits.maxFiles })
          : t('artwork.drop.limitReached');
        ignoredParts.push(t('artwork.drop.scanLimited', { limits }));
      }
      if (prioritizedByGameName.length) ignoredParts.push(t('artwork.drop.priority', { name: gameName, files: compactFileList(prioritizedByGameName) }));
      if (protectedKinds.length && !replaceExisting) ignoredParts.push(t('artwork.drop.kept', { slots: protectedKinds.map((kind) => slotMeta(kind).label).join(', ') }));
      if (replaceExisting) ignoredParts.push(t('artwork.drop.replacementEnabled'));
      if (unsupported.length) ignoredParts.push(t('artwork.drop.ignored', { files: compactFileList(unsupported) }));
      if (ignoredDropPaths.length) ignoredParts.push(t('artwork.drop.withoutArtwork', { files: compactFileList(ignoredDropPaths) }));
      if (unusedValid.length) ignoredParts.push(t('artwork.drop.unused', { files: compactFileList(unusedValid) }));
      const suffix = ignoredParts.length ? ` — ${ignoredParts.join(' · ')}` : '';

      if (assignedEntries.length === 1) {
        toast?.(t('artwork.drop.oneAdded', { mapping: mappingLabel, suffix }));
        return;
      }

      const prefix = autoScan
        ? t('artwork.drop.fromGameFolder')
        : (manualFolderScan ? t('artwork.drop.fromChosenFolder') : t('artwork.drop.distributed'));
      toast?.(t('artwork.drop.manyAdded', { prefix, mapping: mappingLabel, suffix }));
    }

    async function dropArtwork(event, kind = activeArtworkKind) {
      event.preventDefault?.();
      event.stopPropagation?.();
      clearArtworkDragState();
      clearArtworkManagerDragState();
      const filePaths = draggedArtworkPaths(event);
      if (!filePaths.length) {
        showFormError(t('artwork.error.unavailable'));
        return;
      }
      const resolved = await resolveDroppedArtworkPaths(filePaths);
      const sourceFiles = Number(resolved.sourceFiles || 0);
      const sourceDirectories = Number(resolved.sourceDirectories || 0);
      await applyDroppedArtworkPaths(resolved.paths, kind, {
        ...resolved,
        directPreferredDrop: filePaths.length === 1 && sourceFiles === 1 && sourceDirectories === 0 && resolved.paths?.length === 1,
      });
    }

    function artworkAutoScanDirectoriesFromTarget() {
      const target = targetInput?.value?.trim?.() || '';
      if (!target) return [];

      const targetDir = dirnameFromPath(target);
      if (!targetDir) return [];

      const directories = [targetDir];
      const targetDirName = normalizeArtworkSearchText(pathBaseName(targetDir));
      const parentDir = parentDirFromPath(targetDir);
      const parentDirName = normalizeArtworkSearchText(pathBaseName(parentDir));
      const technicalDirs = new Set(['bin', 'binaries', 'binary', 'x64', 'x86', 'win64', 'win32', 'windows', 'shipping', 'retail', 'release', 'debug', 'build', 'builds']);

      if (parentDir && technicalDirs.has(targetDirName)) {
        directories.push(parentDir);
        const grandParentDir = parentDirFromPath(parentDir);
        if (grandParentDir && technicalDirs.has(parentDirName)) directories.push(grandParentDir);
      }

      return [...new Set(directories.filter(Boolean))];
    }

    async function autoFillArtworkFromGameFolder() {
      closeArtworkZoom();
      clearFormError();
      clearArtworkDragState();
      clearArtworkManagerDragState();

      const directories = artworkAutoScanDirectoriesFromTarget();
      if (!directories.length) {
        showFormError(t('artwork.scan.targetRequired'), targetInput);
        return;
      }

      toast?.(t('artwork.scan.gameFolderSearching'));
      const resolved = await resolveDroppedArtworkPaths(directories);
      await applyDroppedArtworkPaths(resolved.paths, 'cover', {
        ...resolved,
        autoScan: true,
        scannedDirectories: directories,
      });
    }

    async function autoFillArtworkFromChosenFolder() {
      closeArtworkZoom();
      clearFormError();
      clearArtworkDragState();
      clearArtworkManagerDragState();

      const folderPath = await window.weegus?.dialog?.pickArtworkFolder?.();
      if (!folderPath) return;

      toast?.(t('artwork.scan.chosenFolderSearching'));
      const resolved = await resolveDroppedArtworkPaths([folderPath]);
      await applyDroppedArtworkPaths(resolved.paths, 'cover', {
        ...resolved,
        manualFolderScan: true,
        scannedDirectories: [folderPath],
      });
    }



    let isScrapingArtwork = false;

    function compactScrapeResultDetail(result = {}) {
      const details = [];
      if (result.game?.name) details.push(t('artwork.result.gameFound', { name: result.game.name }));
      if (result.usedSearchName) details.push(t('artwork.result.search', { name: result.usedSearchName }));
      if (result.game?.steamAppid) details.push(t('artwork.result.steamAppid', { id: result.game.steamAppid }));
      const skipped = Array.isArray(result.skippedKinds) ? result.skippedKinds : [];
      if (skipped.length) details.push(t('artwork.result.kept', { slots: skipped.map((kind) => slotMeta(kind).label).join(', ') }));
      const errors = result.errors && typeof result.errors === 'object'
        ? Object.entries(result.errors).filter(([kind]) => allArtworkKinds().includes(kind))
        : [];
      if (errors.length) details.push(t('artwork.result.errors', { slots: errors.map(([kind]) => slotMeta(kind).label).join(', ') }));
      const candidateEntries = result.candidates && typeof result.candidates === 'object'
        ? Object.entries(result.candidates).filter(([, count]) => Number(count) > 0)
        : [];
      if (candidateEntries.length) {
        const items = candidateEntries.map(([kind, count]) => `${slotMeta(kind).label} ${count}`).join(', ');
        details.push(t('artwork.result.candidates', { items }));
      }
      const sourceEntries = result.sources && typeof result.sources === 'object'
        ? Object.entries(result.sources).filter(([, source]) => source)
        : [];
      if (sourceEntries.length) {
        const hasSteamOriginal = sourceEntries.some(([, source]) => source === 'steam_original');
        if (hasSteamOriginal) details.push(t('artwork.result.steamOriginalFallback'));
      }
      if (result.preferAnimatedCovers) details.push(t('artwork.result.animatedPriority'));
      if (result.animatedCoverSelected) details.push(t('artwork.result.animatedSelected'));
      else if (result.preferAnimatedCovers && result.animatedCoverFallbackStatic && Number(result.animatedCoverCandidates || 0) > 0) details.push(t('artwork.result.animatedFallbackDownload'));
      else if (result.preferAnimatedCovers && result.animatedCoverFallbackStatic) details.push(t('artwork.result.animatedFallbackMissing'));
      else if (result.preferAnimatedCovers && Number(result.animatedCoverCandidates || 0) > 0) details.push(t('artwork.result.animatedDownloadFailed'));
      else if (result.preferAnimatedCovers && result.animatedCoverLookupTried) details.push(t('artwork.result.animatedNone'));
      if (result.replaceExisting) details.push(t('artwork.result.replacement'));
      return details.length ? ` — ${details.join(' · ')}` : '';
    }

    function artworkNavigationSearchKey(result = {}, context = {}) {
      return [
        context.gameId || result.game?.id || '',
        context.gameName || result.game?.name || '',
        context.steamAppid || result.game?.steamAppid || '',
        context.title || result.usedSearchName || '',
        context.providedName || '',
        context.nameSource || '',
        context.preferAnimatedCovers ? 'animated' : 'static',
      ].map((part) => String(part || '').trim().toLocaleLowerCase()).join('|');
    }

    function registerArtworkNavigationFromScrape(kind, path, result = {}, context = {}) {
      if (!allArtworkKinds().includes(kind) || !path) return;
      const searchKey = artworkNavigationSearchKey(result, context);
      const previous = artworkNavigationState(kind);
      const keepKnownPaths = previous.searchKey && previous.searchKey === searchKey;
      const candidateCount = Number(result.candidates?.[kind] || 0);
      const requestedIndex = Number(context.navigationIndex ?? result.assetOffset ?? context.assetOffset ?? 0);
      const index = Math.max(0, Number.isFinite(requestedIndex) ? requestedIndex : 0);
      const total = Math.max(candidateCount, index + 1, 1);
      const paths = keepKnownPaths ? { ...(previous.paths || {}) } : {};
      const gameId = String(context.gameId || result.game?.id || previous.gameId || '').trim();
      const gameName = String(context.gameName || result.game?.name || context.forceTitle || previous.gameName || '').trim();
      const steamAppid = String(context.steamAppid || result.game?.steamAppid || previous.steamAppid || '').trim();
      paths[index] = path;
      setArtworkNavigationState(kind, { index, total, paths, searchKey, gameId, gameName, steamAppid });
    }

    async function scrapeArtworkKindAtIndex(kind = activeArtworkKind, index = 0) {
      if (!allArtworkKinds().includes(kind)) return;
      const navigationState = artworkNavigationState(kind);
      closeSgdbCandidatePicker();
      closeArtworkZoom();
      clearFormError();
      clearArtworkDragState();
      clearArtworkManagerDragState();
      const safeIndex = Math.max(0, Number(index || 0));
      manualScrapeCyclesByKind = {
        ...manualScrapeCyclesByKind,
        [kind]: safeIndex,
      };
      const searchName = currentArtworkSearchName() || titleInput?.value?.trim?.() || '';
      if (searchName) setArtworkSearchNameProgrammatically(searchName, { markManual: true });
      lastAutoScrapeSignature = '';
      setActiveArtworkKind(kind);
      await runSteamGridDbScrape(scrapeContextFromCurrentState({
        silentAuto: true,
        autoAction: true,
        manualRetry: true,
        replaceExisting: true,
        kinds: [kind],
        assetOffset: safeIndex,
        navigationKind: kind,
        navigationIndex: safeIndex,
        gameId: navigationState.gameId || '',
        gameName: navigationState.gameName || '',
        steamAppid: navigationState.steamAppid || '',
      }));
    }

    async function navigateArtworkKind(kind = activeArtworkKind, direction = 'next') {
      if (isScrapingArtwork || !allArtworkKinds().includes(kind)) return;
      let state = artworkNavigationState(kind);
      const currentIndex = Math.max(0, Number(state.index || 0));
      const total = Math.max(0, Number(state.total || 0));
      const currentSlotPath = currentPath(kind);
      if (currentSlotPath && !state.paths?.[currentIndex]) {
        setArtworkNavigationState(kind, { paths: { [currentIndex]: currentSlotPath } });
        state = artworkNavigationState(kind);
      }
      const delta = direction === 'previous' ? -1 : 1;
      const nextIndex = currentIndex + delta;
      if (nextIndex < 0 || (total > 0 && nextIndex >= total)) {
        updateArtworkNavigationControls(kind);
        return;
      }
      const cachedPath = state.paths?.[nextIndex] || '';
      closeSgdbCandidatePicker();
      closeArtworkZoom();
      clearFormError();
      clearArtworkDragState();
      clearArtworkManagerDragState();
      setActiveArtworkKind(kind);
      if (cachedPath) {
        setArtworkPath(kind, cachedPath, true, { keepNavigation: true });
        setArtworkNavigationState(kind, { index: nextIndex });
        flashArtworkDropFeedback([kind]);
        setScrapeAutoStatus(t('artwork.status.position', { label: slotMeta(kind).label, current: nextIndex + 1, total: total || nextIndex + 1 }), 'done');
        return;
      }
      await scrapeArtworkKindAtIndex(kind, nextIndex);
    }

    function applyScrapedArtworkResult(result = {}, context = {}) {
      if (result.needsChoice) {
        if (context.navigationKind && allArtworkKinds().includes(context.navigationKind)) {
          const kind = context.navigationKind;
          const state = artworkNavigationState(kind);
          const attemptedIndex = Math.max(0, Number(context.navigationIndex ?? context.assetOffset ?? 0));
          const currentIndex = Math.max(0, Number(state.index || 0));
          const nextTotal = Math.max(Number(state.total || 0), currentIndex + 1, attemptedIndex);
          setArtworkNavigationState(kind, { index: currentIndex, total: nextTotal });
          setScrapeAutoStatus(t('artwork.status.selectGameFirst', { label: slotMeta(kind).label }), 'error');
          return;
        }
        openSgdbCandidatePicker(result, context);
        return;
      }

      const assignments = result.assignments && typeof result.assignments === 'object'
        ? Object.entries(result.assignments).filter(([kind, path]) => allArtworkKinds().includes(kind) && path)
        : [];

      if (!assignments.length) {
        const detail = compactScrapeResultDetail(result);
        const message = cleanRemoteErrorMessage(result.message, t('artwork.scrape.noUsable'));
        if (context.navigationKind && allArtworkKinds().includes(context.navigationKind)) {
          const state = artworkNavigationState(context.navigationKind);
          const attemptedIndex = Math.max(0, Number(context.navigationIndex ?? context.assetOffset ?? 0));
          const currentIndex = Math.max(0, Number(state.index || 0));
          const nextTotal = Math.max(Number(state.total || 0), currentIndex + 1, attemptedIndex);
          setArtworkNavigationState(context.navigationKind, { index: currentIndex, total: nextTotal });
          setScrapeAutoStatus(t('artwork.status.noNext', { label: slotMeta(context.navigationKind).label, detail }), 'error');
        } else if (context.silentAuto) {
          setScrapeAutoStatus(t('artwork.status.fallbackAttempt', { message, detail }), 'error');
        } else {
          showFormError(`${message}${detail}`);
        }
        void prepareExecutableIconFallbackCover({ silent: true });
        return;
      }

      closeArtworkZoom();
      rememberTemporaryArtworkPaths(assignments.map(([, path]) => path));
      assignments.forEach(([kind, path]) => {
        setArtworkPath(kind, path, true, { keepNavigation: true });
        registerArtworkNavigationFromScrape(kind, path, result, context);
      });
      if (!assignments.some(([kind]) => kind === 'cover')) void prepareExecutableIconFallbackCover({ silent: true });
      const firstKind = assignments[0]?.[0] || 'cover';
      setActiveArtworkKind(firstKind);
      flashArtworkDropFeedback(assignments.map(([kind]) => kind));
      clearFormError();

      if (result.game?.name) {
        if (!currentArtworkSearchName() || !artworkSearchNameUserEdited || context.gameId) {
          setArtworkSearchNameProgrammatically(result.game.name, { markManual: Boolean(context.manualRetry || context.gameId) });
        }
        if (context.allowTitleUpdate && titleInput && !titleUserEdited && result.game.name !== titleInput.value.trim()) {
          setTitleProgrammatically(result.game.name);
        }
      }

      const mappingLabel = assignments
        .map(([kind, path]) => `${slotMeta(kind).label} : ${basename(path)}`)
        .join(' · ');
      const prefix = context.manualRetry
        ? t('artwork.scrape.manualSearchDone')
        : (context.silentAuto ? t('artwork.scrape.initialAutoDone') : t('artwork.scrape.manualDone'));
      if (context.silentAuto) setScrapeAutoStatus(`${prefix} — ${mappingLabel}`, 'done');
    }

    function scrapeContextFromCurrentState(extra = {}) {
      const metadata = pendingLaunchMetadata || {};
      const displayTitle = titleInput?.value?.trim?.() || '';
      const searchName = String(extra.forceTitle || currentArtworkSearchName() || displayTitle || metadata.providedName || '').trim();
      const isAuto = Boolean(extra.silentAuto || extra.autoAction);
      const isManualSearch = Boolean(extra.manualRetry || artworkSearchNameUserEdited || extra.forceManualSearch);
      const canUseResolvedMetadata = !isManualSearch && !extra.gameId;
      const metadataBaseName = String(metadata.providedName || titleInput?.value?.trim?.() || '').trim().toLocaleLowerCase();
      const currentSearchKey = searchName.toLocaleLowerCase();
      const canUseResolvedSearchCandidates = canUseResolvedMetadata
        && !artworkSearchNameUserEdited
        && (!metadataBaseName || metadataBaseName === currentSearchKey);
      return {
        title: searchName,
        existingArtworks: artworkPathsForSearch(),
        replaceExisting: Boolean(extra.replaceExisting ?? false),
        refreshSteamOriginalExisting: Boolean(extra.refreshSteamOriginalExisting ?? false),
        preferAnimatedCovers: Boolean(extra.preferAnimatedCovers ?? preferAnimatedCoversEnabled()),
        targetPath: canUseResolvedMetadata ? (metadata.target || targetInput?.value?.trim?.() || '') : '',
        providedName: isManualSearch ? searchName : (metadata.providedName || searchName || ''),
        nameSource: isManualSearch ? 'USER_ARTWORK_SEARCH' : (metadata.gameNameSource || ''),
        searchCandidates: canUseResolvedSearchCandidates && Array.isArray(metadata.searchCandidates) && metadata.searchCandidates.length ? metadata.searchCandidates : null,
        silentAuto: Boolean(extra.silentAuto),
        autoAction: isAuto,
        manualRetry: Boolean(extra.manualRetry),
        allowTitleUpdate: Boolean(extra.allowTitleUpdate),
        assetOffset: Number(extra.assetOffset || 0),
        kinds: Array.isArray(extra.kinds) ? extra.kinds.filter((kind) => allArtworkKinds().includes(kind)) : null,
        navigationKind: extra.navigationKind || '',
        navigationIndex: Number(extra.navigationIndex ?? extra.assetOffset ?? 0),
        gameId: extra.gameId || '',
        gameName: extra.gameName || '',
        steamAppid: extra.steamAppid || metadata.steamAppid || '',
      };
    }

    function currentScrapeEngine() {
      const select = dialog?.querySelector?.('[data-artwork-scrape-engine]') || null;
      return String(select?.value || 'steamgriddb');
    }

    async function runSteamGridDbScrape(context = {}) {
      if (isScrapingArtwork) return;
      if (currentScrapeEngine() !== 'steamgriddb') {
        showFormError(t('artwork.error.engineFuture'));
        return;
      }
      const scraper = window.weegus?.artwork?.scrapeSteamGridDb;
      if (!scraper) {
        showFormError(t('artwork.error.scraperUnavailable'));
        return;
      }

      const title = context.title || titleInput?.value?.trim?.() || '';
      if (!title && !context.targetPath) {
        if (!context.silentAuto) showFormError(t('artwork.error.searchNameRequired'), titleInput);
        return;
      }

      const buttons = [...(dialog?.querySelectorAll?.('[data-artwork-scrape], [data-artwork-scrape-kind]') || [])];
      isScrapingArtwork = true;
      buttons.forEach((button) => button?.setAttribute?.('disabled', 'disabled'));
      updateAllArtworkNavigationControls();
      setArtworkScrapingLoading(true, context.kinds);
      setScrapeAutoStatus(t('artwork.status.searching', { name: title || context.targetPath }), 'working');

      try {
        const result = await scraper({
          title,
          existingArtworks: context.existingArtworks || currentArtworkPaths(),
          replaceExisting: Boolean(context.replaceExisting),
          refreshSteamOriginalExisting: Boolean(context.refreshSteamOriginalExisting),
          preferAnimatedCovers: Boolean(context.preferAnimatedCovers),
          targetPath: context.targetPath || '',
          providedName: context.providedName || '',
          nameSource: context.nameSource || '',
          searchCandidates: context.searchCandidates || null,
          gameId: context.gameId || '',
          gameName: context.gameName || '',
          steamAppid: context.steamAppid || '',
          assetOffset: Number(context.assetOffset || 0),
          kinds: Array.isArray(context.kinds) ? context.kinds : null,
        });
        if (result?.error) {
          const message = cleanRemoteErrorMessage(result.error, t('artwork.error.scrapeFailed'));
          if (context.silentAuto) setScrapeAutoStatus(message, 'error');
          else showFormError(message);
          return;
        }
        applyScrapedArtworkResult(result, context);
      } catch (error) {
        if (context.silentAuto) {
          const message = cleanRemoteErrorMessage(error, t('artwork.error.autoScrapeFailed'));
          setScrapeAutoStatus(message, 'error');
        } else {
          showFormError(cleanRemoteErrorMessage(error, t('artwork.error.scrapeFailed')));
        }
      } finally {
        isScrapingArtwork = false;
        setArtworkScrapingLoading(false, context.kinds);
        buttons.forEach((button) => button?.removeAttribute?.('disabled'));
        updateAllArtworkNavigationControls();
      }
    }

    function scheduleAutoSteamGridDbScrape(reason = 'target') {
      if (initialAutoScrapeStarted) return;
      const metadata = pendingLaunchMetadata || {};
      const title = currentArtworkSearchName() || titleInput?.value?.trim?.() || metadata.providedName || '';
      const target = metadata.target || targetInput?.value?.trim?.() || '';
      if (!title && !target) {
        setScrapeAutoStatus();
        return;
      }
      initialAutoScrapeStarted = true;
      const signature = `initial|${title}|${target}|animated:${preferAnimatedCoversEnabled()}`;
      lastAutoScrapeSignature = signature;
      window.clearTimeout?.(autoScrapeTimer);
      setScrapeAutoStatus(t('artwork.status.autoScheduled', { name: title || target }), 'working');
      autoScrapeTimer = window.setTimeout?.(() => {
        runSteamGridDbScrape(scrapeContextFromCurrentState({
          silentAuto: true,
          autoAction: true,
          replaceExisting: false,
          allowTitleUpdate: true,
        }));
      }, reason === 'target' ? 280 : 720);
    }

    async function scrapeArtworkFromSteamGridDb() {
      closeSgdbCandidatePicker();
      closeArtworkZoom();
      clearFormError();
      clearArtworkDragState();
      clearArtworkManagerDragState();
      const searchName = currentArtworkSearchName() || titleInput?.value?.trim?.() || '';
      if (searchName) setArtworkSearchNameProgrammatically(searchName, { markManual: true });
      manualScrapeCycle = 0;
      manualScrapeCyclesByKind = createArtworkPathMap(0);
      resetArtworkNavigation();
      lastAutoScrapeSignature = '';
      await runSteamGridDbScrape(scrapeContextFromCurrentState({
        silentAuto: true,
        autoAction: true,
        manualRetry: true,
        refreshSteamOriginalExisting: true,
        assetOffset: manualScrapeCycle,
      }));
    }

    async function scrapeArtworkKindAgain(kind = activeArtworkKind) {
      const nextIndex = Math.max(0, Number(artworkNavigationState(kind).index || 0) + 1);
      await scrapeArtworkKindAtIndex(kind, nextIndex);
    }

    function currentArtworkPaths() {
      return allArtworkKinds().reduce((result, kind) => ({
        ...result,
        [kind]: currentPath(kind),
      }), {});
    }

    function artworkPathsForSearch() {
      const paths = currentArtworkPaths();
      if (isExecutableIconFallbackPath(paths.cover)) paths.cover = '';
      return paths;
    }

    function buildPayload() {
      const artworkPaths = currentArtworkPaths();
      return {
        title: titleInput?.value.trim() || '',
        artworkSearchName: currentArtworkSearchName() || titleInput?.value.trim() || '',
        categoryId: categorySelect?.value === MISSING_CATEGORY_VALUE ? MISSING_CATEGORY_VALUE : (categorySelect?.value || ''),
        target: targetInput?.value.trim() || '',
        args: argsInput?.value.trim() || '',
        type: pendingLaunchMetadata?.target === (targetInput?.value.trim() || '') ? (pendingLaunchMetadata.type || '') : '',
        cwd: pendingLaunchMetadata?.target === (targetInput?.value.trim() || '') ? (pendingLaunchMetadata.cwd || '') : '',
        shortcutPath: pendingLaunchMetadata?.target === (targetInput?.value.trim() || '') ? (pendingLaunchMetadata.shortcutPath || '') : '',
        pickedPath: pendingLaunchMetadata?.target === (targetInput?.value.trim() || '') ? (pendingLaunchMetadata.pickedPath || '') : '',
        iconSourcePath: pendingLaunchMetadata?.target === (targetInput?.value.trim() || '') ? (pendingLaunchMetadata.iconSourcePath || '') : '',
        coverPath: artworkPaths.cover || '',
        artworkPaths,
        favorite: Boolean(favoriteInput?.checked),
        linux: linuxOptionsManaged ? editingLinuxProfile : collectLinuxOptions(),
      };
    }

    function invokePostSaveCallback(callback, args = [], source = 'game-editor:post-save') {
      if (typeof callback !== 'function') return;
      try {
        callback(...args);
      } catch (error) {
        // La transaction Main est déjà validée. Une erreur de rafraîchissement ou
        // de feedback renderer ne doit jamais transformer une réussite en échec,
        // laisser la modale ouverte ou inviter l'utilisateur à recréer un doublon.
        window.WeeegusRuntimeDiagnostics?.reportCaught?.(source, error, {
          mode,
          gameId: editingGameId || '',
          sourceKey: editingSourceKey || '',
        }, 'warn');
      }
    }

    async function saveAdd(payload) {
      const progressToken = `manual-add-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
      showAddPreparationOverlay(progressToken, payload);
      const nextData = await window.weegus.game.add(payload, { progressToken });
      updateAddPreparationProgress({ progressToken, status: 'completed', stage: 'completed', percent: 100 });
      invokePostSaveCallback(onSaved, [nextData, payload, { mode: 'add' }], 'game-editor:add-post-save');
      toast?.(t('game.editor.toast.added'), 'success', { modalMirror: false, duration: 4200 });
    }

    async function saveEdit(payload) {
      if (!editingGameId) throw new Error(t('game.editor.error.gameMissing'));

      const artworkPatch = {};
      for (const kind of allArtworkKinds()) {
        if (!artworkDirty[kind]) continue;
        const nextPath = payload.artworkPaths[kind] || '';
        if (nextPath === originalArtworkPaths[kind]) continue;
        artworkPatch[kind] = nextPath;
      }

      const patch = {
        title: payload.title,
        artworkSearchName: payload.artworkSearchName,
        categoryId: payload.categoryId,
        favorite: payload.favorite,
        launch: {
          target: payload.target,
          args: payload.args,
          shortcutPath: payload.shortcutPath || '',
          pickedPath: payload.pickedPath || '',
          iconSourcePath: payload.iconSourcePath || '',
          ...(payload.type ? { type: payload.type } : {}),
          ...(payload.cwd ? { cwd: payload.cwd } : {}),
        },
        linux: payload.linux,
      };

      // Les résultats SteamGridDB vivent dans cache/scraped-artworks jusqu'à
      // l'installation définitive. La sauvegarde des métadonnées passe avant
      // setArtworks() et peut déclencher le nettoyage des médias gérés, notamment
      // lorsqu'une fiche Steam sans cover tente un repli sur l'icône native.
      // Ces chemins sont donc protégés pendant cette étape intermédiaire. Le
      // DataManager retire ce champ interne avant toute écriture utilisateur.
      const pendingArtworkPaths = Object.values(artworkPatch)
        .map((value) => String(value || '').trim())
        .filter(Boolean);
      if (pendingArtworkPaths.length) patch.__keepArtworkPaths = pendingArtworkPaths;

      let nextData = await window.weegus.game.update(editingGameId, patch);
      const skippedMissingArtworks = [];
      if (Object.keys(artworkPatch).length) {
        const artworkResult = await window.weegus.game.setArtworks(editingGameId, artworkPatch);
        if (artworkResult?.error) {
          const cleanMessage = cleanRemoteErrorMessage(artworkResult.error, t('artwork.error.notFound'));
          if (artworkResult?.expected || /Artwork introuvable|Artwork not found/i.test(cleanMessage)) {
            const missingKinds = Array.isArray(artworkResult.missingKinds) && artworkResult.missingKinds.length
              ? artworkResult.missingKinds
              : Object.keys(artworkPatch);
            missingKinds
              .filter((kind) => allArtworkKinds().includes(kind))
              .forEach((kind) => skippedMissingArtworks.push(slotMeta(kind).label));
          } else {
            throw new Error(cleanMessage);
          }
        } else {
          nextData = artworkResult;
        }
      }

      invokePostSaveCallback(onSaved, [nextData, payload, { mode: 'edit', gameId: editingGameId }], 'game-editor:edit-post-save');
      if (skippedMissingArtworks.length) {
        toast?.(t('game.editor.toast.editedMissingArtwork', { slots: skippedMissingArtworks.join(', ') }), 'warning', { modalMirror: false, duration: 5600 });
      } else {
        toast?.(t('game.editor.toast.edited'), 'success', { modalMirror: false, duration: 4200 });
      }
    }

    async function saveSource(payload) {
      if (!editingSourceKey) throw new Error(t('game.editor.error.gameMissing'));
      const artworkPatch = {};
      for (const kind of allArtworkKinds()) {
        if (!artworkDirty[kind]) continue;
        artworkPatch[kind] = payload.artworkPaths?.[kind] || '';
      }
      const nextSources = await window.weegus.sources.setArtworks(editingSourceKey, artworkPatch, payload.artworkSearchName || payload.title || '', payload.title);
      invokePostSaveCallback(onSourceSaved, [nextSources, payload, { mode: 'source-edit', sourceKey: editingSourceKey }], 'game-editor:source-post-save');
      toast?.(t('sources.media.editorSaved'), 'success', { modalMirror: false, duration: 4200 });
    }

    async function commitSave(payload) {
      if (saveInProgress) return;
      setSaveInProgress(true);
      try {
        if (mode === 'source-edit') await saveSource(payload);
        else if (mode === 'edit') await saveEdit(payload);
        else await saveAdd(payload);

        savedSuccessfully = true;
        temporaryArtworkPaths = new Set();
        artworkBrowserTempPaths = new Set();

        if (window.WeeegusModalMotion?.close) window.WeeegusModalMotion.close(dialog);
        else dialog?.close?.();
      } catch (error) {
        const cancelled = mode === 'add' && (addProgressLastStatus === 'cancelled' || addProgressCancelRequested);
        hideAddPreparationOverlay();
        showFormError(cancelled
          ? t('game.editor.preparation.cancelled')
          : cleanRemoteErrorMessage(error, t(mode !== 'add' ? 'game.editor.error.editFailed' : 'game.editor.error.addFailed')));
      } finally {
        if (mode === 'add' && savedSuccessfully) hideAddPreparationOverlay();
        setSaveInProgress(false);
      }
    }

    async function save(event) {
      event?.preventDefault?.();
      if (saveInProgress) return;

      const payload = buildPayload();

      closeCategoryPicker();
      clearFormError();

      if (mode === 'add' && typeof beforeAddSave === 'function' && beforeAddSave(event) === false) {
        return;
      }

      if (!payload.title) {
        showFormError(t('game.editor.validation.nameRequired'), titleInput);
        return;
      }

      if (!payload.target) {
        showFormError(t('game.editor.validation.targetRequired'), targetInput);
        return;
      }

      if (payload.categoryId === MISSING_CATEGORY_VALUE) {
        pendingCategoryCommit = mode === 'add';
        openCategoryPicker();
        return;
      }

      await commitSave(payload);
    }

    function bindArtworkManager() {
      dialog?.querySelectorAll?.('[data-artwork-tab]').forEach((card) => {
        const kind = card.dataset.artworkTab || 'cover';
        card.addEventListener('click', (event) => {
          if (event.target?.closest?.('button, input')) return;
          event.preventDefault?.();
          setActiveArtworkKind(kind);
        });
        card.addEventListener('dragenter', (event) => {
          if (!hasDraggedFiles(event)) return;
          event.preventDefault?.();
          event.stopPropagation?.();
          setActiveArtworkKind(kind);
          markArtworkDropTarget(kind, true);
        });
        card.addEventListener('dragover', (event) => {
          if (!hasDraggedFiles(event)) return;
          event.preventDefault?.();
          event.stopPropagation?.();
          if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
          markArtworkDropTarget(kind, true);
        });
        card.addEventListener('dragleave', (event) => {
          if (event.relatedTarget && card.contains(event.relatedTarget)) return;
          markArtworkDropTarget(kind, false);
        });
        card.addEventListener('drop', (event) => dropArtwork(event, kind));
      });
      const manager = artworkManager();
      manager?.addEventListener?.('dragenter', (event) => {
        if (!hasDraggedFiles(event)) return;
        event.preventDefault?.();
        manager.classList.add('is-drag-over');
      });
      manager?.addEventListener?.('dragover', (event) => {
        if (!hasDraggedFiles(event)) return;
        event.preventDefault?.();
        if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
        manager.classList.add('is-drag-over');
      });
      manager?.addEventListener?.('dragleave', (event) => {
        if (event.relatedTarget && manager.contains(event.relatedTarget)) return;
        manager.classList.remove('is-drag-over');
      });
      manager?.addEventListener?.('drop', (event) => {
        if (!hasDraggedFiles(event)) return;
        if (event.target?.closest?.('[data-artwork-slot]')) return;
        dropArtwork(event, activeArtworkKind);
      });
      dialog?.addEventListener?.('dragover', (event) => {
        if (!hasDraggedFiles(event)) return;
        event.preventDefault?.();
        if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
      });
      dialog?.addEventListener?.('drop', async (event) => {
        if (!hasDraggedFiles(event)) return;
        if (event.target?.closest?.('[data-artwork-slot], .artwork-manager.artwork-manager-legacy')) return;
        event.preventDefault?.();
        clearArtworkDragState();
        clearArtworkManagerDragState();
        const launchPaths = draggedLaunchPaths(event);
        if (!launchPaths.length) return;
        if (mode === 'add' && typeof beforeAddSave === 'function' && beforeAddSave(event) === false) return;
        const resolved = await window.weegus?.dialog?.resolveLaunchDropPaths?.(launchPaths);
        if (!resolved?.ok || !resolved.target) {
          showFormError(t('game.editor.validation.targetInvalid'), targetInput);
          return;
        }
        if (launchPaths.length > 1) {
          const retained = resolved.suggestedTitle || basename(resolved.pickedPath || resolved.target) || t('game.editor.multipleDrop.fallback');
          const ok = await window.weegusDialog.confirm(t('game.editor.multipleDrop.confirm', { title: retained }));
          if (!ok) return;
        }
        applyResolvedLaunchTarget(resolved, { autoScrape: true, forceTitle: mode === 'add' && !titleUserEdited });
      });
      dialog?.addEventListener?.('dragend', () => {
        clearArtworkDragState();
        clearArtworkManagerDragState();
      });
      dialog?.querySelectorAll?.('[data-artwork-preview]').forEach((preview) => {
        preview.addEventListener('click', (event) => {
          event.preventDefault?.();
          event.stopPropagation?.();
          const kind = preview.dataset.artworkKind || 'cover';
          toggleArtworkZoom(kind);
        });
        preview.addEventListener('keydown', (event) => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault?.();
          const kind = preview.dataset.artworkKind || 'cover';
          toggleArtworkZoom(kind);
        });
        preview.addEventListener('pointerenter', () => syncArtworkPreviewVideo(preview.dataset.artworkKind || 'cover'));
        preview.addEventListener('pointerleave', () => syncArtworkPreviewVideo(preview.dataset.artworkKind || 'cover'));
        preview.addEventListener('loadeddata', () => syncArtworkPreviewVideo(preview.dataset.artworkKind || 'cover'), true);
        preview.addEventListener('canplay', () => syncArtworkPreviewVideo(preview.dataset.artworkKind || 'cover'), true);
      });
      dialog?.querySelectorAll?.('[data-artwork-pick-kind]').forEach((button) => {
        button.addEventListener('click', (event) => {
          event.preventDefault?.();
          event.stopPropagation?.();
          const kind = button.dataset.artworkPickKind || activeArtworkKind;
          closeArtworkZoom();
          setActiveArtworkKind(kind);
          pickArtwork(kind);
        });
      });
      dialog?.querySelectorAll?.('[data-artwork-clear-kind]').forEach((button) => {
        button.addEventListener('click', (event) => {
          event.preventDefault?.();
          event.stopPropagation?.();
          const kind = button.dataset.artworkClearKind || activeArtworkKind;
          closeArtworkZoom();
          setActiveArtworkKind(kind);
          clearArtwork(kind);
        });
      });
      dialog?.querySelector?.('[data-artwork-clear-all]')?.addEventListener?.('click', (event) => {
        event.preventDefault?.();
        event.stopPropagation?.();
        void clearAllArtwork();
      });
      dialog?.querySelectorAll?.('[data-artwork-scrape]')?.forEach((button) => {
        button.addEventListener('click', (event) => {
          event.preventDefault?.();
          event.stopPropagation?.();
          scrapeArtworkFromSteamGridDb();
        });
      });
      dialog?.querySelectorAll?.('[data-artwork-scrape-kind]')?.forEach((button) => {
        button.addEventListener('click', (event) => {
          event.preventDefault?.();
          event.stopPropagation?.();
          const kind = button.dataset.artworkScrapeKind || activeArtworkKind;
          const direction = button.dataset.artworkScrapeDirection || 'next';
          navigateArtworkKind(kind, direction);
        });
      });
      dialog?.querySelector?.('[data-artwork-auto-fill]')?.addEventListener?.('click', (event) => {
        event.preventDefault?.();
        event.stopPropagation?.();
        autoFillArtworkFromGameFolder();
      });
      dialog?.querySelector?.('[data-artwork-folder-fill]')?.addEventListener?.('click', (event) => {
        event.preventDefault?.();
        event.stopPropagation?.();
        autoFillArtworkFromChosenFolder();
      });
    }

    function refreshTranslations() {
      window.WeeegusI18n?.apply?.(dialog || document);
      if (linuxOptionsManaged) setLinuxOptionsManaged(true, linuxManagedLauncherId);
      void refreshLinuxEnvironmentUi();
      updateDialogTexts();
      syncTranslatedCssContent();
      const categoryPickerElement = dialog?.querySelector?.('#gameCategoryPicker') || null;
      if (categoryPickerElement && !categoryPickerElement.classList.contains('hidden')) renderCategoryPickerList();
      const browser = dialog?.querySelector?.('#artworkBrowser') || null;
      const picker = dialog?.querySelector?.('#sgdbCandidatePicker') || null;
      window.WeeegusI18n?.apply?.(browser || document.createDocumentFragment());
      window.WeeegusI18n?.apply?.(picker || document.createDocumentFragment());
      if (browser && !browser.classList.contains('hidden')) {
        const meta = slotMeta(artworkBrowserState?.kind || activeArtworkKind);
        const title = browser.querySelector?.('[data-artwork-browser-title]');
        const subtitle = browser.querySelector?.('[data-artwork-browser-subtitle]');
        if (title) title.textContent = t('artwork.browser.titleForSlot', { label: meta.label });
        if (subtitle) subtitle.textContent = t('artwork.browser.subtitleProgressive');
        const shown = browser.querySelectorAll?.('.artwork-browser-result')?.length || 0;
        if (artworkBrowserState?.loading) {
          setArtworkBrowserStatus(t('artwork.browser.searchSlot', { label: meta.label }), 'working');
        } else if (shown) {
          setArtworkBrowserStatus(t('artwork.browser.resultsShown', { shown, total: artworkBrowserState?.total || shown }), 'done');
        } else {
          setArtworkBrowserStatus(t('artwork.browser.searchReady'), 'working');
        }
      }
      renderCategoryOptions();
      renderAllArtworkPreviews();
      updateClearAllArtworkButtonState();
      updateAllArtworkNavigationControls();
    }

    function bind() {
      bindLinuxOptions();
      pickTargetButton?.addEventListener('click', pickTarget);
      titleInput?.addEventListener?.('input', () => {
        clearFormError();
        if (!programmaticTitleChange) titleUserEdited = true;
        manualScrapeCycle = 0;
        manualScrapeCyclesByKind = createArtworkPathMap(0);
        resetArtworkNavigation();
        setScrapeAutoStatus(t('artwork.status.titleChanged'), 'done');
      });
      artworkSearchNameInput()?.addEventListener?.('input', () => {
        clearFormError();
        if (!programmaticArtworkSearchNameChange) artworkSearchNameUserEdited = true;
        manualScrapeCycle = 0;
        manualScrapeCyclesByKind = createArtworkPathMap(0);
        resetArtworkNavigation();
        lastAutoScrapeSignature = '';
        setScrapeAutoStatus(t('artwork.status.searchNameChanged'), 'done');
      });
      dialog?.querySelector?.('[data-copy-title-to-artwork-search]')?.addEventListener?.('click', (event) => {
        event.preventDefault?.();
        event.stopPropagation?.();
        const title = titleInput?.value?.trim?.() || '';
        if (!title) {
          showFormError(t('game.editor.validation.copyNameRequired'), titleInput);
          return;
        }
        setArtworkSearchNameProgrammatically(title, { markManual: true });
        setScrapeAutoStatus(t('artwork.status.titleCopied', { name: title }), 'done');
      });
      targetInput?.addEventListener?.('input', () => {
        clearFormError();
        manualScrapeCycle = 0;
        manualScrapeCyclesByKind = createArtworkPathMap(0);
        resetArtworkNavigation();
        pendingLaunchMetadata = {
          ...(pendingLaunchMetadata || {}),
          target: targetInput?.value?.trim?.() || '',
          pickedPath: targetInput?.value?.trim?.() || pendingLaunchMetadata?.pickedPath || '',
          shortcutPath: pendingLaunchMetadata?.shortcutPath || '',
          iconSourcePath: pendingLaunchMetadata?.iconSourcePath || '',
          providedName: titleInput?.value?.trim?.() || pendingLaunchMetadata?.providedName || '',
          searchCandidates: null,
        };
        setScrapeAutoStatus(t('artwork.status.targetChanged'), 'done');
      });
      dialog?.querySelector?.('[data-artwork-prefer-animated]')?.addEventListener?.('change', (event) => {
        setPreferAnimatedCoversEnabled(Boolean(event.currentTarget?.checked), { persist: true });
        resetArtworkNavigation();
        setScrapeAutoStatus(t('artwork.status.animatedPreferenceChanged'), 'done');
      });
      [categorySelect, argsInput, favoriteInput].forEach((field) => {
        field?.addEventListener?.('input', clearFormError);
        field?.addEventListener?.('change', clearFormError);
      });
      bindArtworkManager();
      window.weegus?.game?.onAddProgress?.((payload = {}) => updateAddPreparationProgress(payload));
      form?.addEventListener('submit', save);
      closeButtons.forEach((button) => button?.addEventListener('click', close));
      dialog?.addEventListener?.('cancel', (event) => {
        if (!saveInProgress) return;
        event.preventDefault?.();
      });
      dialog?.addEventListener?.('keydown', (event) => {
        if (event.key !== 'Escape') return;
        if (saveInProgress) {
          event.preventDefault?.();
          event.stopPropagation?.();
          return;
        }
        const linuxDetails = dialog.querySelector?.('#gameLinuxOptions');
        if (linuxDetails?.open) {
          event.preventDefault?.();
          event.stopPropagation?.();
          linuxDetails.open = false;
          return;
        }
        const sgdbPicker = dialog.querySelector?.('#sgdbCandidatePicker:not(.hidden)');
        if (sgdbPicker) {
          event.preventDefault?.();
          closeSgdbCandidatePicker();
          return;
        }
        const picker = dialog.querySelector?.('#gameCategoryPicker:not(.hidden)');
        if (picker) {
          event.preventDefault?.();
          closeCategoryPicker();
          return;
        }
        const zoomed = dialog.querySelector?.('.artwork-legacy-card.preview-zoomed');
        if (!zoomed) return;
        event.preventDefault?.();
        closeArtworkZoom();
      });
    }

    return {
      bind,
      open,
      openSource,
      openFromLaunchTarget,
      close,
      reset,
      renderCategoryOptions,
      refreshTranslations,
    };
  }

  window.WeeegusAddGameDialog = {
    create,
  };
}());
