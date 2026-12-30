(function () {
  function create(options = {}) {
    const {
      dialog,
      closeButtons = [],
      saveButton,
      cancelButton,
      navButtons = [],
      categoriesPreview,
      categoryGlobalColorInput,
      categoryGlobalResetButton,
      categoryColorList,
      categoryPresetPanel,
      categoryPresetTargetLabel,
      newCategoryNameInput,
      addSettingsCategoryButton,
      languageSelect,
      launchAtWindowsStartupInput,
      minimizeOnGameLaunchInput,
      closeOnGameLaunchInput,
      steamInputBridgeAutoStartInput,
      steamInputBridgeConfirmMissingControllerInput,
      showRadioButtonInput,
      radioResumeOnStartupInput,
      radioGameLaunchBehaviorInput,
      radioResumeAfterGameInput,
      radioAutoReconnectInput,
      radioVisualizerStyleInputs,
      radioVisualizerColorModeInputs,
      radioControlsColorModeInputs,
      radioControlsCustomColorInput,
      radioControlsColorButtons,
      radioControlsResetButton,
      restartGuidedTourButton,
      themeSelect,
      categoryBarStyleSelect,
      topbarStyleSelect,
      searchStyleSelect,
      uiButtonStyleSelect,
      panelStyleSelect,
      contextMenuStyleSelect,
      scrollbarStyleSelect,
      favoriteStyleSelect,
      gameTitleStyleSelect,
      emptyStateStyleSelect,
      motionStyleSelect,
      libraryLayoutStyleSelect,
      sourceCategoryPositionSelect,
      gameCardStyleSelect,
      gameArtworkStyleSelect,
      gameHoverStyleSelect,
      gameGlowStyleSelect,
      launchAnimationStyleSelect,
      gameScreenBackgroundSelect,
      customThemePresetSelect,
      customThemePresetNameInput,
      customThemePresetSummary,
      saveCustomThemePresetButton,
      applyCustomThemePresetButton,
      updateCustomThemePresetButton,
      renameCustomThemePresetButton,
      duplicateCustomThemePresetButton,
      deleteCustomThemePresetButton,
      exportCustomThemePresetsButton,
      importCustomThemePresetsButton,
      appScaleInput,
      appScaleValue,
      appScaleResetButton,
      gameScaleInput,
      gameScaleValue,
      gameScaleResetButton,
      showGameNamesInput,
      accentColorInput,
      hoverColorInput,
      tabColorInput,
      hoverGlowStrengthInput,
      hoverGlowStrengthValue,
      hoverGlowStrengthResetButton,
      hoverGlowSpreadInput,
      hoverGlowSpreadValue,
      hoverGlowSpreadResetButton,
      colorTargetButtons = [],
      colorPresetTargetLabel,
      colorPresetPanel,
      previewToggle,
      previewToggles = [],
      colorPresetButtons = [],
      colorResetButtons = [],
      artworkSourceInput,
      animatedCoversInput,
      animatedCoverPerformanceInput,
      animatedCoverRamUsage,
      animatedCoverDiskUsage,
      clearAnimatedCoverCacheButton,
      artworkApiKeyInput,
      accessibilityProfileInput,
      reduceMotionInput,
      highContrastInput,
      exportFullBackupButton,
      importFullBackupButton,
      openDataFolderButton,
      resetDataButton,
      getData,
      onAppScaleChange,
      onGameScaleChange,
      onSettingsSaved,
      onLanguagePreferenceChanged,
      onResetData,
      onSettingsPreview,
      onSettingsPreviewReset,
      onRestartGuidedTour,
      toast,
    } = options;

    const model = window.WeeegusSettingsModel;
    const fields = window.WeeegusSettingsFields;
    const t = (key, variables = {}) => window.WeeegusI18n?.t?.(key, variables) || String(key || '');
    const scalePanel = window.WeeegusSettingsScale;
    const categoriesPanel = window.WeeegusSettingsCategories;
    const layout = window.WeeegusSettingsLayout.create(dialog);

    let activeSection = 'categories';
    let isPreviewDetached = false;
    let isSwitchingPreviewMode = false;
    let previewModeRequestSerial = 0;
    let openSnapshot = null;
    let isSavingSettings = false;
    let didRestoreForCurrentClose = false;
    let customThemePresetsDraft = [];
    let builtinThemeProfileDraft = null;
    let isBackupOperationRunning = false;

    const PREVIEW_WIDTH = 858;
    const PREVIEW_GAP = 18;

    function getPreviewToggles() {
      const toggles = Array.from(previewToggles || []).filter(Boolean);
      if (previewToggle && !toggles.includes(previewToggle)) toggles.push(previewToggle);
      return toggles;
    }

    function setPreviewTogglesChecked(checked) {
      const enabled = Boolean(checked);
      getPreviewToggles().forEach((toggle) => {
        toggle.checked = enabled;
        toggle.setAttribute?.('aria-checked', enabled ? 'true' : 'false');
        const label = toggle.closest?.('.settings-live-cosmic, .cosmic-checkbox');
        label?.classList?.toggle('is-checked', enabled);
        label?.setAttribute?.('aria-checked', enabled ? 'true' : 'false');
        const control = toggle.closest?.('.settings-global-preview-toggle');
        control?.classList?.toggle('is-checked', enabled);
        control?.setAttribute?.('aria-pressed', enabled ? 'true' : 'false');
      });
    }

    function getPreviewWidth() {
      const scale = window.WeeegusAppScale?.read?.() ?? 1;
      const scaledWidth = Math.round(PREVIEW_WIDTH * Math.min(Math.max(scale, 1), 1.10));
      return Math.min(990, Math.max(806, scaledWidth));
    }

    function applyDetachedLayout(layoutResult = {}) {
      if (!dialog) return;
      const width = Number(layoutResult.panelWidth) || getPreviewWidth();
      const gap = Number(layoutResult.gap) || PREVIEW_GAP;
      const mainWidth = Number(layoutResult.mainWidth) || Math.max(420, window.innerWidth - width - gap * 2);
      const left = Math.max(gap, mainWidth + gap);
      const top = gap;

      dialog.style.setProperty('--settings-preview-left', `${Math.round(left)}px`);
      dialog.style.setProperty('--settings-preview-top', `${Math.round(top)}px`);
      dialog.style.setProperty('--settings-preview-width', `${Math.round(width)}px`);
      document.documentElement.style.setProperty('--settings-preview-width', `${Math.round(width)}px`);
      document.documentElement.style.setProperty('--settings-preview-main-width', `${Math.round(mainWidth)}px`);
      document.documentElement.style.setProperty('--settings-preview-gap', `${Math.round(gap)}px`);
    }

    async function requestNativePreviewLayout(enabled, options = {}) {
      if (!window.weegus?.window?.setLivePreviewLayout) return null;
      try {
        const workspaceDual = Boolean(options.workspaceDual);
        const baseWidth = Math.max(900, Math.round(window.innerWidth || 960));
        return await window.weegus.window.setLivePreviewLayout(Boolean(enabled), workspaceDual ? {
          workspaceDual: true,
          settingsWidth: baseWidth,
          previewWidth: baseWidth,
          gap: 16,
          edge: 8,
        } : {
          panelWidth: getPreviewWidth(),
          gap: PREVIEW_GAP,
          mainWidth: Math.max(780, baseWidth),
        });
      } catch (_) {
        return null;
      }
    }

    function resetDetachedPosition(layoutResult = {}) {
      applyDetachedLayout(layoutResult);
    }

    function setLivePreviewTransitioning(active) {
      document.body.classList.toggle('workspace-live-preview-transitioning', Boolean(active));
      dialog?.classList?.toggle('settings-preview-transitioning', Boolean(active));
    }

    function setTopAboutLiveDisabled(disabled) {
      const aboutButton = document.getElementById('topAboutButton');
      if (aboutButton) {
        aboutButton.disabled = false;
        aboutButton.classList.remove('is-live-disabled');
        aboutButton.setAttribute('aria-disabled', 'false');
        const aboutLabel = window.WeeegusI18n?.t?.('topbar.about') || 'À propos';
        aboutButton.setAttribute('title', aboutLabel);
        aboutButton.setAttribute('aria-label', aboutLabel);
      }
      void disabled;
    }

    function dispatchLivePreviewLayoutChange(detail = {}) {
      try {
        window.dispatchEvent(new CustomEvent('weegus:live-preview-layout-change', { detail }));
      } catch (_) {
        window.dispatchEvent(new Event('resize'));
      }
    }

    async function restoreNativeLivePreviewLayout() {
      setLivePreviewTransitioning(true);
      try {
        return await requestNativePreviewLayout(false);
      } finally {
        setLivePreviewTransitioning(false);
        dispatchLivePreviewLayoutChange({ enabled: false, restored: true });
      }
    }

    function isDialogModal() {
      try {
        return Boolean(dialog?.matches?.(':modal'));
      } catch (_) {
        return false;
      }
    }

    function ensureDialogNonModal() {
      if (!dialog) return;
      try {
        if (dialog.open && isDialogModal()) dialog.close();
        if (!dialog.open) dialog.show?.();
      } catch (_) {
        try {
          if (dialog.open) dialog.close?.();
          dialog.show?.();
        } catch (_) { /* weeegus-benign: API de dialogue optionnelle indisponible; le repli DOM reste utilisé. */ }
      }
    }

    function showDialogNonModal() {
      if (!dialog) return;
      if (window.WeeegusWorkspaceStack?.isEnabled?.()) {
        if (!dialog.open) dialog.show?.();
        isSwitchingPreviewMode = false;
        return;
      }
      isSwitchingPreviewMode = true;
      dialog.classList.remove('modal-closing');
      ensureDialogNonModal();
      window.requestAnimationFrame(() => {
        ensureDialogNonModal();
        window.setTimeout(() => {
          ensureDialogNonModal();
          isSwitchingPreviewMode = false;
        }, 40);
      });
    }

    function showDialogModal() {
      if (!dialog) return;
      if (window.WeeegusWorkspaceStack?.isEnabled?.()) {
        if (!dialog.open) dialog.show?.();
        isSwitchingPreviewMode = false;
        return;
      }
      isSwitchingPreviewMode = true;
      dialog.classList.remove('modal-closing');
      try {
        if (dialog.open) dialog.close();
        dialog.showModal?.();
      } catch (_) {
        try { dialog.showModal?.(); } catch (_) { /* weeegus-benign: API de dialogue optionnelle indisponible; le repli DOM reste utilisé. */ }
      }
      window.requestAnimationFrame(() => {
        isSwitchingPreviewMode = false;
      });
    }

    function isInsideSettingsPanel(target) {
      return Boolean(target?.closest?.('.settings-modal'));
    }

    function isAllowedWindowDragFromMain(target) {
      const titlebar = target?.closest?.('.integrated-titlebar');
      if (!titlebar) return false;
      return !target?.closest?.('button, input, select, textarea, a, label, .search-wrap, .topbar-actions, .window-controls');
    }

    function isAllowedCategorySelectFromMain(target, event) {
      if (!target?.closest?.('#categoryBar [data-category-id]')) return false;
      return ['click', 'pointerdown', 'pointerup', 'mousedown', 'mouseup'].includes(event.type);
    }

    function isAllowedSearchFromMain(target, event) {
      if (!target?.closest?.('#searchWrap')) return false;
      return ['click', 'dblclick', 'pointerdown', 'pointerup', 'mousedown', 'mouseup'].includes(event.type);
    }

    function isAllowedGameContextMenuFromMain(target, event) {
      if (!target?.closest?.('#gameGrid [data-action="menu"]')) return false;
      return ['click', 'pointerdown', 'pointerup', 'mousedown', 'mouseup'].includes(event.type);
    }

    function isAllowedGameFavoritePreviewFromMain(target, event) {
      if (!target?.closest?.('#gameGrid [data-action="favorite"]')) return false;
      return ['click', 'pointerdown', 'pointerup', 'mousedown', 'mouseup'].includes(event.type);
    }

    function blockMainInteractionDuringPreview(event) {
      if (!isPreviewDetached) return;
      if (isInsideSettingsPanel(event.target)) return;

      // V0.4.2 : l'aperçu live doit réellement laisser l'interface principale réagir
      // pour tester les thèmes : survol cartes, favoris temporaires, catégories,
      // recherche et menus. Les actions réelles à risque restent protégées dans
      // leurs contrôleurs dédiés au lieu d'être bloquées globalement ici.
      void event;
    }

    function blockRealSettingsAction(actionLabel = t('library.action.thisAction')) {
      if (!isPreviewDetached) return false;
      toast?.(t('library.action.previewDisabled', { action: actionLabel }), 'warning');
      return true;
    }

    const fieldElements = {
      languageSelect,
      launchAtWindowsStartupInput,
      minimizeOnGameLaunchInput,
      closeOnGameLaunchInput,
      steamInputBridgeAutoStartInput,
      steamInputBridgeConfirmMissingControllerInput,
      showRadioButtonInput,
      radioResumeOnStartupInput,
      radioGameLaunchBehaviorInput,
      radioResumeAfterGameInput,
      radioAutoReconnectInput,
      radioVisualizerStyleInputs,
      radioVisualizerColorModeInputs,
      radioControlsColorModeInputs,
      radioControlsCustomColorInput,
      radioControlsColorButtons,
      themeSelect,
      categoryBarStyleSelect,
      topbarStyleSelect,
      searchStyleSelect,
      uiButtonStyleSelect,
      panelStyleSelect,
      contextMenuStyleSelect,
      scrollbarStyleSelect,
      favoriteStyleSelect,
      gameTitleStyleSelect,
      emptyStateStyleSelect,
      motionStyleSelect,
      libraryLayoutStyleSelect,
      sourceCategoryPositionSelect,
      gameCardStyleSelect,
      gameArtworkStyleSelect,
      gameHoverStyleSelect,
      gameGlowStyleSelect,
      launchAnimationStyleSelect,
      gameScreenBackgroundSelect,
      showGameNamesInput,
      accentColorInput,
      hoverColorInput,
      tabColorInput,
      categoryGlobalColorInput,
      categoryColorList,
      hoverGlowStrengthInput,
      hoverGlowStrengthValue,
      hoverGlowSpreadInput,
      hoverGlowSpreadValue,
      artworkSourceInput,
      animatedCoversInput,
      animatedCoverPerformanceInput,
      animatedCoverRamUsage,
      animatedCoverDiskUsage,
      clearAnimatedCoverCacheButton,
      artworkApiKeyInput,
      accessibilityProfileInput,
      reduceMotionInput,
      highContrastInput,
    };

    const scaleElements = {
      appScaleInput,
      appScaleValue,
      gameScaleInput,
      gameScaleValue,
    };

    function clone(value) {
      if (value === undefined) return undefined;
      return JSON.parse(JSON.stringify(value));
    }

    function isPlainObject(value) {
      return Boolean(value && typeof value === 'object' && !Array.isArray(value));
    }

    function deepMergePlain(target, patch) {
      const output = isPlainObject(target) ? clone(target) : {};
      if (!isPlainObject(patch)) return output;

      Object.entries(patch).forEach(([key, value]) => {
        if (isPlainObject(value) && isPlainObject(output[key])) {
          output[key] = deepMergePlain(output[key], value);
          return;
        }
        output[key] = clone(value);
      });

      return output;
    }

    function mergeThemeProfileSettings(currentSettings = {}, profileSettings = {}) {
      const merged = deepMergePlain(currentSettings, profileSettings);
      if (isPlainObject(profileSettings?.categories?.colors)) {
        merged.categories = isPlainObject(merged.categories) ? merged.categories : {};
        merged.categories.colors = clone(profileSettings.categories.colors);
      }
      return merged;
    }

    function buildCustomizationPatch() {
      const currentSettings = model.getSettings?.(currentData()) || currentData().settings || {};
      const baselineSettings = builtinThemeProfileDraft?.settings
        ? mergeThemeProfileSettings(currentSettings, builtinThemeProfileDraft.settings)
        : currentSettings;
      const patch = model.buildPatchFromElements(fieldElements, baselineSettings);
      const completePatch = deepMergePlain(baselineSettings, patch);

      if (isPlainObject(patch.categories?.colors)) {
        completePatch.categories = isPlainObject(completePatch.categories) ? completePatch.categories : {};
        completePatch.categories.colors = clone(patch.categories.colors);
      }

      delete completePatch.themePresets;
      return completePatch;
    }

    function buildPatchWithPresetDraft() {
      return {
        ...buildCustomizationPatch(),
        themePresets: {
          custom: clone(customThemePresetsDraft),
        },
      };
    }

    function getSelectedCustomThemePreset() {
      const selectedId = String(customThemePresetSelect?.value || '');
      return customThemePresetsDraft.find((preset) => preset.id === selectedId) || null;
    }

    function presetSettings(preset) {
      return model.getPresetSettings?.(preset) || preset?.settings || {};
    }

    function categoryBarStyleLabel(value) {
      return ({
        'segmented-glass': 'Segmented glass',
        'soft-glass-dock': 'Soft glass dock',
        'compact-pills': 'Compact pills',
        'neon-rail': 'Neon rail',
        'glass-glider': 'Glass glider',
        'minimal-underline': 'Minimal underline',
      })[String(value || '')] || String(value || 'Segmented glass');
    }

    function topbarStyleLabel(value) {
      return ({
        'integrated-glass': 'Integrated glass',
        'neon-compact': 'Neon compact',
        'clean-minimal': 'Clean minimal',
        'arcade-marquee': 'Arcade marquee',
        'data-lattice': 'Data lattice',
        'lunar-capsule': 'Lunar capsule',
        'ghost-frame': 'Ghost frame',
      })[String(value || '')] || String(value || 'Integrated glass');
    }

    function searchStyleLabel(value) {
      return ({
        'classic-round': 'Classic round',
        'wide-glow': 'Wide glow',
        'minimal-line': 'Minimal line',
      })[String(value || '')] || String(value || 'Classic round');
    }

    function uiButtonStyleLabel(value) {
      return ({
        'classic-glow': 'Classic glow',
        'soft-bubbles': 'Soft bubbles',
        'clean-outline': 'Clean outline',
      })[String(value || '')] || String(value || 'Classic glow');
    }

    function panelStyleLabel(value) {
      return ({
        'classic-glass': 'Classic glass',
        'soft-depth': 'Soft depth',
        'clean-slate': 'Clean slate',
      })[String(value || '')] || String(value || 'Classic glass');
    }

    function contextMenuStyleLabel(value) {
      return ({
        'classic-glass': 'Classic glass',
        'soft-depth': 'Soft depth',
        'clean-slate': 'Clean slate',
      })[String(value || '')] || String(value || 'Classic glass');
    }

    function scrollbarStyleLabel(value) {
      return ({
        'classic-glass': 'Classic glass',
        'soft-glow': 'Soft glow',
        'clean-thin': 'Clean thin',
      })[String(value || '')] || String(value || 'Classic glass');
    }

    function favoriteStyleLabel(value) {
      return ({
        'classic-halo': 'Classic halo',
        'fav-rose-glace': t('settings.style.favorite.frostedRose'),
        'fav-sunset-heart': 'Sunset heart',
        'fav-gold-luxe': 'Gold luxe',
        'fav-emerald-orbit': 'Emerald orbit',
        'fav-aqua-wave': 'Aqua wave',
        'fav-cyan-neon': 'Cyan neon',
        'fav-sapphire-shield': 'Sapphire shield',
        'fav-violet-dream': 'Violet dream',
        'fav-plasma-burst': 'Plasma burst',
        'fav-star-gold': 'Star gold',
        'fav-star-neon': 'Star neon',
        'fav-star-cosmic': 'Star cosmic',
        'fav-star-arcade': 'Star arcade',
        'fav-star-ruby': 'Star ruby',
        'fav-star-sunset': 'Star sunset',
        'fav-star-lime': 'Star lime',
        'fav-star-aqua': 'Star aqua',
        'fav-star-sapphire': 'Star sapphire',
        'fav-star-amethyst': 'Star amethyst',
        'fav-star-rose': 'Star rose',
        'fav-star-whitefire': 'Star whitefire',
      })[String(value || '')] || String(value || 'Classic halo');
    }

    function gameTitleStyleLabel(value) {
      return ({
        'classic-label': 'Classic label',
        'neon-caption': 'Neon caption',
        'clean-meta': 'Clean meta',
      })[String(value || '')] || String(value || 'Classic label');
    }

    function emptyStateStyleLabel(value) {
      return ({
        'classic-glass': 'Classic glass',
        'soft-guide': 'Soft guide',
        'clean-message': 'Clean message',
      })[String(value || '')] || String(value || 'Classic glass');
    }

    function motionStyleLabel(value) {
      return ({
        'classic-smooth': 'Classic smooth',
        'cinematic-soft': 'Cinematic soft',
        'snappy-light': 'Snappy light',
      })[String(value || '')] || String(value || 'Classic smooth');
    }

    function libraryLayoutStyleLabel(value) {
      return ({
        'balanced-grid': 'Balanced grid',
        'airy-showcase': 'Airy showcase',
        'dense-shelf': 'Dense shelf',
      })[String(value || '')] || String(value || 'Balanced grid');
    }

    function gameCardStyleLabel(value) {
      return ({
        'classic-glass': 'Classic glass',
        'soft-cover': 'Soft cover',
        'clean-poster': 'Clean poster',
      })[String(value || '')] || String(value || 'Classic glass');
    }

    function gameArtworkStyleLabel(value) {
      return ({
        'classic-crop': 'Classic crop',
        'full-artwork': 'Full artwork',
        'framed-poster': 'Framed poster',
      })[String(value || '')] || String(value || 'Classic crop');
    }

    function gameHoverStyleLabel(value) {
      return ({
        'classic-glow': '01 — Classic',
        'minimal-focus': '02 — Minimal focus',
        'neon-border': '03 — Neon border',
        'holo-prism': '04 — Simple Holo Card',
        'holo-collector': '05 — Collector Rainbow Holo',
        'holo-collector-adaptive': '06 — Adaptive Rainbow Holo',
      })[String(value || '')] || String(value || 'Classic');
    }

    function launchAnimationStyleLabel(value) {
      return ({
        'dual-track-progress': t('settings.style.launch.dual'),
        'progress-core': t('settings.style.launch.core'),
        'segmented-steps': t('settings.style.launch.segments'),
      })[String(value || '')] || t('settings.style.launch.core');
    }

    function gameScreenBackgroundLabel(value) {
      return ({
        'cosmic-soft': t('settings.style.background.cosmic'),
        'deep-blue': t('settings.style.background.blue'),
        'nebula-violet': t('settings.style.background.violet'),
        'blue-circuit': t('settings.style.background.circuit'),
        'void-stars': t('settings.style.background.void'),
        'ruby-nebula': t('settings.style.background.ruby'),
        'violet-depths': t('settings.style.background.depths'),
        'velvet-aurora': t('settings.style.background.velvet'),
        'moon-mist': t('settings.style.background.moon'),
        'astral-lagoon': t('settings.style.background.lagoon'),
        'starlight-bloom': t('settings.style.background.bloom'),
        'polar-dream': t('settings.style.background.polar'),
      })[String(value || '')] || t('settings.style.background.cosmic');
    }

    function animatedCoversLabel(value) {
      return ({
        disabled: t('settings.style.animated.disabled'),
        hover: t('settings.style.animated.hover'),
        always: t('settings.style.animated.always'),
      })[String(value || '')] || t('settings.style.animated.hover');
    }

    function buildPresetScales() {
      return {
        appScale: window.WeeegusAppScale?.read?.() ?? 1,
        gameScale: window.WeeegusGameScale?.read?.() ?? 1,
      };
    }

    function currentCategoryColorIds() {
      return Array.from(document.querySelectorAll('[data-category-color-id]'))
        .map((input) => String(input?.dataset?.categoryColorId || '').trim())
        .filter((id) => id && id !== 'favorites');
    }

    function presetSummaryText(preset) {
      if (!preset) {
        return customThemePresetsDraft.length > 0
          ? t('settings.presets.summary.choose')
          : t('settings.presets.summary.empty');
      }

      const scopes = preset.customization?.scopes || {};
      const background = scopes.gameScreen?.background || presetSettings(preset).appearance?.gameScreenBackground || 'cosmic-soft';
      const categoryBar = scopes.categoryBar?.style || presetSettings(preset).appearance?.categoryBarStyle || 'segmented-glass';
      const topbar = scopes.topbar?.style || presetSettings(preset).appearance?.topbarStyle || 'integrated-glass';
      const accent = scopes.colors?.accentColor || presetSettings(preset).appearance?.accentColor || '#6c63ff';
      const gameCards = scopes.gameCards?.style || presetSettings(preset).appearance?.gameCardStyle || 'classic-glass';
      const search = scopes.search?.style || presetSettings(preset).appearance?.searchStyle || 'classic-round';
      const uiButtons = scopes.uiButtons?.style || presetSettings(preset).appearance?.uiButtonStyle || 'classic-glow';
      const panels = scopes.panels?.style || presetSettings(preset).appearance?.panelStyle || 'classic-glass';
      const contextMenus = scopes.contextMenus?.style || presetSettings(preset).appearance?.contextMenuStyle || 'classic-glass';
      const scrollbars = scopes.scrollbars?.style || presetSettings(preset).appearance?.scrollbarStyle || 'classic-glass';
      const favoriteStyle = scopes.favorites?.style || presetSettings(preset).appearance?.favoriteStyle || 'classic-halo';
      const gameTitle = scopes.gameCards?.titleStyle || presetSettings(preset).appearance?.gameTitleStyle || 'classic-label';
      const gameArtwork = scopes.gameCards?.artworkStyle || presetSettings(preset).appearance?.gameArtworkStyle || 'classic-crop';
      const emptyState = 'clean-message';
      const gameHover = scopes.gameCards?.hoverStyle || presetSettings(preset).appearance?.gameHoverStyle || 'classic-glow';
      const launchAnimation = scopes.gameCards?.launchAnimationStyle || presetSettings(preset).appearance?.launchAnimationStyle || 'progress-core';
      const motionStyle = scopes.motion?.style || presetSettings(preset).appearance?.motionStyle || 'classic-smooth';
      const libraryLayout = scopes.libraryLayout?.style || presetSettings(preset).appearance?.libraryLayoutStyle || 'balanced-grid';
      const animatedCovers = scopes.artworks?.animatedCovers || presetSettings(preset).artworks?.animatedCovers || 'hover';
      const categoryCount = Array.isArray(scopes.colors?.categoryIds)
        ? scopes.colors.categoryIds.length
        : Object.keys(scopes.colors?.categoryColors || presetSettings(preset).categories?.colors || {}).length;

      return t('settings.presets.summary.scope', {
        version: preset.scopeVersion || preset.customization?.scopeVersion || 1,
        background: gameScreenBackgroundLabel(background),
        categoryBar: categoryBarStyleLabel(categoryBar),
        topbar: topbarStyleLabel(topbar),
        search: searchStyleLabel(search),
        uiButtons: uiButtonStyleLabel(uiButtons),
        panels: panelStyleLabel(panels),
        contextMenus: contextMenuStyleLabel(contextMenus),
        scrollbars: scrollbarStyleLabel(scrollbars),
        favoriteStyle: favoriteStyleLabel(favoriteStyle),
        gameCards: gameCardStyleLabel(gameCards),
        animatedCovers: animatedCoversLabel(animatedCovers),
        gameTitle: gameTitleStyleLabel(gameTitle),
        gameHover: gameHoverStyleLabel(gameHover),
        launchAnimation: launchAnimationStyleLabel(launchAnimation),
        motionStyle: motionStyleLabel(motionStyle),
        libraryLayout: libraryLayoutStyleLabel(libraryLayout),
        accent,
        categoryCount,
      });
    }

    function updateCustomThemePresetSummary() {
      if (!customThemePresetSummary) return;
      customThemePresetSummary.textContent = presetSummaryText(getSelectedCustomThemePreset());
    }

    function normalizePresetNameInput() {
      return String(customThemePresetNameInput?.value || '').trim().replace(/\s+/g, ' ');
    }

    function hasCustomPresetName(name, excludedId = '') {
      const normalized = String(name || '').trim().toLocaleLowerCase();
      if (!normalized) return false;
      return customThemePresetsDraft.some((preset) => {
        if (excludedId && preset.id === excludedId) return false;
        return String(preset.name || '').trim().toLocaleLowerCase() === normalized;
      });
    }

    function validateCustomPresetName(name, excludedId = '') {
      if (!name) {
        toast?.(t('settings.presets.name.required'), 'error');
        customThemePresetNameInput?.focus?.();
        return false;
      }
      if (hasCustomPresetName(name, excludedId)) {
        toast?.(t('settings.presets.name.duplicate'), 'error');
        customThemePresetNameInput?.focus?.();
        return false;
      }
      return true;
    }

    function uniqueCopyName(baseName) {
      const cleanBase = String(baseName || t('settings.presets.name.default')).trim() || t('settings.presets.name.default');
      let name = t('settings.presets.name.copy', { name: cleanBase });
      let index = 2;
      while (hasCustomPresetName(name)) {
        name = t('settings.presets.name.copyNumber', { name: cleanBase, index });
        index += 1;
      }
      return name;
    }

    function uniqueImportName(baseName, extraNames = new Set()) {
      const cleanBase = String(baseName || t('settings.presets.name.imported')).trim() || t('settings.presets.name.imported');
      const isUsed = (name) => hasCustomPresetName(name) || extraNames.has(String(name || '').trim().toLocaleLowerCase());
      if (!isUsed(cleanBase)) return cleanBase;
      let name = t('settings.presets.name.import', { name: cleanBase });
      let index = 2;
      while (isUsed(name)) {
        name = t('settings.presets.name.importNumber', { name: cleanBase, index });
        index += 1;
      }
      return name;
    }

    function importedPresetSource(payload) {
      if (Array.isArray(payload)) return payload;
      if (!isPlainObject(payload)) return [];
      if (Array.isArray(payload.presets)) return payload.presets;
      if (Array.isArray(payload.custom)) return payload.custom;
      if (Array.isArray(payload.themePresets?.custom)) return payload.themePresets.custom;
      if (isPlainObject(payload.settings) || isPlainObject(payload.customization)) return [payload];
      return [];
    }

    function normalizeImportedPresets(payload) {
      const rawPresets = importedPresetSource(payload);
      const normalized = model.normalizeCustomThemePresets?.(rawPresets) || [];
      const now = new Date().toISOString();
      const importedNames = new Set();

      return normalized.map((preset) => {
        const name = uniqueImportName(preset.name, importedNames);
        importedNames.add(name.trim().toLocaleLowerCase());
        return {
          ...clone(preset),
          id: makeCustomPresetId(name),
          name,
          importedAt: now,
          updatedAt: now,
        };
      });
    }

    function makeCustomPresetId(name, currentId = '') {
      const base = String(name || 'preset')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'preset';
      const used = new Set(customThemePresetsDraft
        .map((preset) => preset.id)
        .filter((id) => id && id !== currentId));
      if (!used.has(base)) return base;
      let index = 2;
      while (used.has(`${base}-${index}`)) index += 1;
      return `${base}-${index}`;
    }

    function renderCustomThemePresets(selectedId = customThemePresetSelect?.value || '') {
      if (!customThemePresetSelect) return;
      const presets = customThemePresetsDraft;
      const hasPresets = presets.length > 0;
      const nextSelectedId = presets.some((preset) => preset.id === selectedId) ? selectedId : '';

      customThemePresetSelect.replaceChildren(new Option(hasPresets ? t('settings.presets.select.choose') : t('settings.presets.none'), ''));
      presets.forEach((preset) => {
        customThemePresetSelect.add(new Option(preset.name, preset.id));
      });
      customThemePresetSelect.value = nextSelectedId;

      const selectedPreset = getSelectedCustomThemePreset();
      if (customThemePresetNameInput) customThemePresetNameInput.value = selectedPreset ? selectedPreset.name : '';
      [applyCustomThemePresetButton, updateCustomThemePresetButton, renameCustomThemePresetButton, duplicateCustomThemePresetButton, deleteCustomThemePresetButton]
        .filter(Boolean)
        .forEach((button) => {
          button.disabled = !selectedPreset;
        });
      if (exportCustomThemePresetsButton) exportCustomThemePresetsButton.disabled = !hasPresets;
      updateCustomThemePresetSummary();
    }

    function resetCustomThemePresetsDraft() {
      customThemePresetsDraft = clone(model.getThemePresets?.(currentData())?.custom || []);
      renderCustomThemePresets('');
    }

    function createPresetSnapshot({ id, name, createdAt, existingCustomization } = {}) {
      const now = new Date().toISOString();
      const settings = model.withoutThemePresets?.(buildCustomizationPatch()) || buildCustomizationPatch();
      const scales = buildPresetScales();
      const categoryIds = currentCategoryColorIds();
      const customizationSeed = deepMergePlain(existingCustomization, {
        scopes: { colors: { categoryIds } },
      });
      return {
        id: id || makeCustomPresetId(name),
        name,
        scopeVersion: model.PRESET_SCOPE_VERSION || 1,
        settings,
        customization: model.buildPresetCustomization?.(settings, scales, customizationSeed) || { settings },
        scales,
        createdAt: createdAt || now,
        updatedAt: now,
      };
    }

    function saveCustomThemePresetToDraft() {
      const name = normalizePresetNameInput();
      if (!validateCustomPresetName(name)) return;

      const preset = createPresetSnapshot({ name });
      customThemePresetsDraft = [...customThemePresetsDraft, preset];
      renderCustomThemePresets(preset.id);
      layout.scheduleStableContentHeight();
      toast?.(t('settings.presets.created'));
    }

    function updateCustomThemePresetFromCurrent() {
      const selectedPreset = getSelectedCustomThemePreset();
      if (!selectedPreset) {
        toast?.(t('settings.presets.selectUpdate'), 'error');
        return;
      }

      const nextPreset = createPresetSnapshot({
        id: selectedPreset.id,
        name: selectedPreset.name,
        createdAt: selectedPreset.createdAt,
        existingCustomization: selectedPreset.customization,
      });
      customThemePresetsDraft = customThemePresetsDraft.map((preset) => (preset.id === selectedPreset.id ? nextPreset : preset));
      renderCustomThemePresets(selectedPreset.id);
      layout.scheduleStableContentHeight();
      toast?.(t('settings.presets.updated'));
    }

    function renameCustomThemePresetInDraft() {
      const selectedPreset = getSelectedCustomThemePreset();
      if (!selectedPreset) {
        toast?.(t('settings.presets.selectRename'), 'error');
        return;
      }

      const name = normalizePresetNameInput();
      if (!validateCustomPresetName(name, selectedPreset.id)) return;
      const now = new Date().toISOString();
      customThemePresetsDraft = customThemePresetsDraft.map((preset) => (
        preset.id === selectedPreset.id
          ? { ...preset, name, updatedAt: now }
          : preset
      ));
      renderCustomThemePresets(selectedPreset.id);
      layout.scheduleStableContentHeight();
      toast?.(t('settings.presets.renamed'));
    }

    function duplicateCustomThemePresetInDraft() {
      const selectedPreset = getSelectedCustomThemePreset();
      if (!selectedPreset) {
        toast?.(t('settings.presets.selectDuplicate'), 'error');
        return;
      }

      const now = new Date().toISOString();
      const name = uniqueCopyName(selectedPreset.name);
      const nextPreset = {
        ...clone(selectedPreset),
        id: makeCustomPresetId(name),
        name,
        createdAt: now,
        updatedAt: now,
      };
      customThemePresetsDraft = [...customThemePresetsDraft, nextPreset];
      renderCustomThemePresets(nextPreset.id);
      layout.scheduleStableContentHeight();
      toast?.(t('settings.presets.duplicated'));
    }

    function applyBuiltInThemeProfile() {
      const profile = model.builtinThemeProfile?.(themeSelect?.value || 'weegus-dev');
      if (!profile?.settings) return;

      builtinThemeProfileDraft = clone(profile);
      const currentSettings = model.getSettings?.(currentData()) || currentData().settings || {};
      const categoryDraft = categoriesPanel.getDraftCategories?.() || currentData().categories || [];
      const syntheticData = {
        ...currentData(),
        categories: categoryDraft,
        settings: mergeThemeProfileSettings(currentSettings, profile.settings),
      };

      fields.syncFields(fieldElements, syntheticData);
      categoriesPanel.resetDraft?.(syntheticData);
      renderCategoriesPreview(syntheticData);

      if (profile.scales?.appScale) applyAppScale(profile.scales.appScale);
      if (profile.scales?.gameScale) applyGameScale(profile.scales.gameScale);

      previewRuntime();
      layout.scheduleStableContentHeight();
      toast?.(t('settings.presets.applied', { name: profile.name || themeSelect?.selectedOptions?.[0]?.textContent || '' }));
    }

    function applyCustomThemePresetFromDraft() {
      const preset = getSelectedCustomThemePreset();
      if (!preset) {
        toast?.(t('settings.presets.selectApply'), 'error');
        return;
      }

      builtinThemeProfileDraft = null;
      const categoryDraft = categoriesPanel.getDraftCategories?.() || currentData().categories || [];
      // La base doit être le brouillon visible, pas les données persistées : un preset
      // Personnalisation ne doit jamais annuler une modification non sauvegardée d’une autre section.
      const currentSettings = buildCustomizationPatch();
      const presetPatch = clone(presetSettings(preset));
      const mergedSettings = deepMergePlain(currentSettings, presetPatch);
      if (isPlainObject(presetPatch.categories)) {
        mergedSettings.categories = model.mergePresetCategoryColors?.(
          currentSettings.categories,
          presetPatch.categories,
          currentCategoryColorIds(),
          preset.customization?.scopes?.colors?.categoryIds,
        ) || mergedSettings.categories;
      }
      const syntheticData = {
        ...currentData(),
        categories: categoryDraft,
        settings: {
          ...mergedSettings,
          themePresets: { custom: clone(customThemePresetsDraft) },
        },
      };

      fields.syncFields(fieldElements, syntheticData);
      categoriesPanel.resetDraft?.(syntheticData);
      renderCategoriesPreview(syntheticData);

      previewRuntime();
      layout.scheduleStableContentHeight();
      toast?.(t('settings.presets.applied', { name: preset.name }));
    }

    function deleteCustomThemePresetFromDraft() {
      const preset = getSelectedCustomThemePreset();
      if (!preset) return;
      customThemePresetsDraft = customThemePresetsDraft.filter((item) => item.id !== preset.id);
      renderCustomThemePresets('');
      previewRuntime();
      layout.scheduleStableContentHeight();
      toast?.(t('settings.presets.removed'));
    }

    async function exportCustomThemePresetsToFile() {
      if (blockRealSettingsAction()) return;
      if (customThemePresetsDraft.length < 1) {
        toast?.(t('settings.presets.noneToExport'), 'error');
        return;
      }

      try {
        const result = await window.weegus?.themePresets?.exportFile?.({
          name: 'weeegus-theme-presets',
          presets: clone(customThemePresetsDraft),
        });
        if (!result) return;
        toast?.(t('settings.presets.exported', { count: result.count || customThemePresetsDraft.length }));
      } catch (error) {
        toast?.(error.message || t('settings.presets.exportError'), 'error');
      }
    }

    async function importCustomThemePresetsFromFile() {
      if (blockRealSettingsAction()) return;
      try {
        const result = await window.weegus?.themePresets?.importFile?.();
        if (!result?.payload) return;

        const importedPresets = normalizeImportedPresets(result.payload);
        if (importedPresets.length < 1) {
          toast?.(t('settings.presets.importInvalid'), 'error');
          return;
        }

        customThemePresetsDraft = [...customThemePresetsDraft, ...importedPresets];
        const lastImported = importedPresets[importedPresets.length - 1];
        renderCustomThemePresets(lastImported?.id || '');
        previewRuntime();
        layout.scheduleStableContentHeight();
        toast?.(t('settings.presets.importedDraft', { count: importedPresets.length }));
      } catch (error) {
        toast?.(error.message || t('settings.presets.importError'), 'error');
      }
    }


    function backupBusyElements() {
      const busyDialog = document.querySelector('#backupBusyDialog');
      return {
        dialog: busyDialog,
        title: busyDialog?.querySelector('#backupBusyTitle'),
        message: busyDialog?.querySelector('#backupBusyMessage'),
      };
    }

    function waitForBackupBusyPaint() {
      return new Promise((resolve) => {
        window.requestAnimationFrame(() => {
          window.requestAnimationFrame(() => window.setTimeout(resolve, 24));
        });
      });
    }

    async function runWithBackupBusy({ title, message }, operation) {
      if (isBackupOperationRunning) return null;
      isBackupOperationRunning = true;

      const busy = backupBusyElements();
      if (busy.title) busy.title.textContent = title;
      if (busy.message) busy.message.textContent = message;
      busy.dialog?.setAttribute('aria-busy', 'true');
      document.body.classList.add('backup-operation-active');

      const trackedButtons = [exportFullBackupButton, importFullBackupButton].filter(Boolean);
      const previousDisabled = trackedButtons.map((button) => button.disabled);
      trackedButtons.forEach((button) => { button.disabled = true; });

      try {
        if (busy.dialog && !busy.dialog.open) busy.dialog.showModal();
        await waitForBackupBusyPaint();
        return await operation();
      } finally {
        busy.dialog?.removeAttribute('aria-busy');
        if (busy.dialog?.open) busy.dialog.close();
        document.body.classList.remove('backup-operation-active');
        trackedButtons.forEach((button, index) => { button.disabled = previousDisabled[index]; });
        isBackupOperationRunning = false;
      }
    }

    async function exportFullBackupToFile() {
      if (blockRealSettingsAction()) return;
      try {
        const result = await runWithBackupBusy({
          title: t('settings.backup.busy.exportTitle'),
          message: t('settings.backup.busy.exportMessage'),
        }, () => window.weegus?.backup?.exportFile?.());
        if (!result) return;
        toast?.(t('settings.backup.exported', { games: result.games || 0, files: result.files || 0 }), 'success', { modalMirror: false, duration: 5200 });
      } catch (error) {
        toast?.(error.message || t('settings.backup.exportError'), 'error');
      }
    }

    async function importFullBackupFromFile() {
      if (blockRealSettingsAction()) return;
      const ok = await window.WeeegusConfirmDialog?.ask?.({
        kicker: t('settings.backup.restore.kicker'),
        title: t('settings.backup.restore.title'),
        message: t('settings.backup.restore.message'),
        detail: t('settings.backup.restore.detail'),
        confirmLabel: t('settings.backup.restore.confirm'),
        cancelLabel: t('common.cancel'),
        danger: true,
        icon: 'restore',
      });
      if (!ok) return;

      let mediaQuiesced = false;
      let importSucceeded = false;
      try {
        mediaQuiesced = true;
        await window.WeeegusAnimatedCoverCache?.quiesceForBackupImport?.();
        const result = await runWithBackupBusy({
          title: t('settings.backup.busy.importTitle'),
          message: t('settings.backup.busy.importMessage'),
        }, () => window.weegus?.backup?.importFile?.());
        if (!result?.data) return;
        importSucceeded = true;
        onSettingsSaved?.(result.data, { forceRender: true, source: 'backup-import' });
        fields.syncFields(fieldElements, result.data);
        categoriesPanel.resetDraft?.(result.data);
        renderCategoriesPreview(result.data);
        builtinThemeProfileDraft = null;
        resetCustomThemePresetsDraft();
        renderCustomThemePresets();
        previewRuntime();
        layout.scheduleStableContentHeight();
        toast?.(t('settings.backup.imported', { games: result.games || 0, files: result.files || 0 }), 'success', { modalMirror: false, duration: 6800 });
      } catch (error) {
        toast?.(error.message || t('settings.backup.importError'), 'error');
      } finally {
        if (mediaQuiesced) await window.WeeegusAnimatedCoverCache?.resumeAfterBackupImport?.({ restoreMedia: !importSucceeded });
      }
    }

    function captureSnapshot() {
      openSnapshot = {
        settings: clone(model.getSettings?.(currentData()) || currentData().settings || {}),
        categories: clone(currentData().categories || []),
        appScale: window.WeeegusAppScale?.read?.() ?? 1,
        gameScale: window.WeeegusGameScale?.read?.() ?? 1,
      };
    }

    function restoreSnapshot() {
      if (!openSnapshot) return;
      const settings = clone(openSnapshot.settings);
      const categories = clone(openSnapshot.categories || []);
      categoriesPanel.resetDraft?.({
        ...currentData(),
        categories,
        settings,
      });
      window.WeeegusI18n?.setPreference?.(settings.general?.language || 'auto');
      window.WeeegusSettingsRuntime?.apply?.({ settings });

      const appScale = window.WeeegusAppScale?.apply?.(openSnapshot.appScale) ?? openSnapshot.appScale;
      const gameScale = window.WeeegusGameScale?.apply?.(openSnapshot.gameScale) ?? openSnapshot.gameScale;
      onAppScaleChange?.(appScale);
      onGameScaleChange?.(gameScale);
      onSettingsPreviewReset?.({ settings, categories });
      sync();
    }

    function restoreSnapshotForDismiss() {
      if (didRestoreForCurrentClose) return;
      didRestoreForCurrentClose = true;
      restoreSnapshot();
    }

    function currentData() {
      return getData?.() || {};
    }

    function syncScales() {
      scalePanel.sync(scaleElements);
    }

    function renderCategoriesPreview(dataOverride = currentData()) {
      categoriesPanel.renderColorControls({
        categoryGlobalColorInput,
        categoryColorList,
        categoryPresetPanel,
        categoryPresetTargetLabel,
        data: dataOverride,
      });
      categoriesPanel.renderPreview({
        categoriesPreview,
        data: dataOverride,
      });
    }

    function syncFields() {
      fields.syncFields(fieldElements, currentData());
    }

    function sync() {
      builtinThemeProfileDraft = null;
      syncScales();
      renderCategoriesPreview();
      syncFields();
      renderCustomThemePresets();
      showSection(activeSection);
    }

    function refreshTranslations() {
      window.WeeegusI18n?.apply?.(dialog || document);
      renderCategoriesPreview();
      renderCustomThemePresets(customThemePresetSelect?.value || '');
      updateCustomThemePresetSummary();
      layout.scheduleStableContentHeight();
    }

    function open() {
      void window.WeeegusSteamInputBridge?.refresh?.();
      isSavingSettings = false;
      didRestoreForCurrentClose = false;
      categoriesPanel.resetDraft?.(currentData());
      resetCustomThemePresetsDraft();
      sync();
      captureSnapshot();
      if (window.WeeegusModalMotion?.open) window.WeeegusModalMotion.open(dialog);
      else dialog?.showModal?.();
      layout.scheduleStableContentHeight();
      void window.WeeegusAnimatedCoverCache?.refreshCacheMetrics?.();
    }

    async function setPreviewMode(enabled) {
      const isEnabled = Boolean(enabled);
      const requestSerial = ++previewModeRequestSerial;
      const workspaceEnabled = Boolean(window.WeeegusWorkspaceStack?.isEnabled?.());
      if (isPreviewDetached === isEnabled) {
        setPreviewTogglesChecked(isEnabled);
        setTopAboutLiveDisabled(isEnabled);
        if (isEnabled && !workspaceEnabled) resetDetachedPosition();
        return;
      }

      // Le retour visuel est appliqué immédiatement au pointerdown/click. L'appel
      // Electron peut prendre un court instant, mais le contrôle ne doit jamais
      // sembler bloqué pendant l'ouverture de la page ou l'extension native.
      isPreviewDetached = isEnabled;
      setPreviewTogglesChecked(isEnabled);
      if (isEnabled) setTopAboutLiveDisabled(true);

      if (workspaceEnabled) {
        setLivePreviewTransitioning(true);
        if (isEnabled) {
          // On étend d'abord la fenêtre native. Les classes de partage ne sont
          // appliquées qu'après confirmation afin d'éviter une frame compressée.
          const layoutResult = await requestNativePreviewLayout(true, { workspaceDual: true });
          if (requestSerial !== previewModeRequestSerial || !isPreviewDetached) {
            if (layoutResult?.enabled && !isPreviewDetached) await restoreNativeLivePreviewLayout();
            return;
          }
          if (!layoutResult?.enabled) {
            isPreviewDetached = false;
            setPreviewTogglesChecked(false);
            setTopAboutLiveDisabled(false);
            setLivePreviewTransitioning(false);
            toast?.(t('settings.live.extendError'), 'error');
            return;
          }
          document.body.classList.add('settings-live-preview');
          dialog?.classList.add('settings-preview-mode');
          window.WeeegusWorkspaceStack.setSettingsPreview(true, layoutResult);
          previewRuntime();
          setLivePreviewTransitioning(false);
          dispatchLivePreviewLayoutChange({ enabled: true, layout: layoutResult });
        } else {
          // En sortie LIVE, on restaure d'abord la fenêtre native puis on rend
          // l'écran bibliothèque normal. Cela évite la grille décalée à droite
          // dans la fenêtre encore étendue.
          await restoreNativeLivePreviewLayout();
          if (requestSerial !== previewModeRequestSerial || isPreviewDetached) return;
          document.body.classList.remove('settings-live-preview');
          dialog?.classList.remove('settings-preview-mode');
          setTopAboutLiveDisabled(false);
          window.WeeegusWorkspaceStack.setSettingsPreview(false);
          setLivePreviewTransitioning(false);
        }
        layout.scheduleStableContentHeight();
        return;
      }

      document.body.classList.toggle('settings-live-preview', isEnabled);
      dialog?.classList.toggle('settings-preview-mode', isEnabled);
      if (isEnabled) previewRuntime();
      dispatchLivePreviewLayoutChange({ enabled: isEnabled });
      if (!isEnabled) setTopAboutLiveDisabled(false);

      if (isEnabled) {
        showDialogNonModal();
        const layoutResult = await requestNativePreviewLayout(true);
        window.requestAnimationFrame(() => {
          showDialogNonModal();
          resetDetachedPosition(layoutResult || {});
          layout.scheduleStableContentHeight();
        });
      } else {
        await requestNativePreviewLayout(false);
        dialog?.style.removeProperty('--settings-preview-left');
        dialog?.style.removeProperty('--settings-preview-top');
        dialog?.style.removeProperty('--settings-preview-width');
        document.documentElement.style.removeProperty('--settings-preview-width');
        document.documentElement.style.removeProperty('--settings-preview-main-width');
        document.documentElement.style.removeProperty('--settings-preview-gap');
        showDialogModal();
        layout.scheduleStableContentHeight();
      }
    }


    async function close() {
      const wasDetached = isPreviewDetached;
      isPreviewDetached = false;
      setPreviewTogglesChecked(false);
      dialog?.style.removeProperty('--settings-preview-left');
      dialog?.style.removeProperty('--settings-preview-top');
      dialog?.style.removeProperty('--settings-preview-width');
      document.documentElement.style.removeProperty('--settings-preview-width');
      document.documentElement.style.removeProperty('--settings-preview-main-width');
      document.documentElement.style.removeProperty('--settings-preview-gap');
      if (window.WeeegusWorkspaceStack?.isEnabled?.()) {
        previewModeRequestSerial += 1;
        if (wasDetached) await restoreNativeLivePreviewLayout();
        document.body.classList.remove('settings-live-preview');
        dialog?.classList.remove('settings-preview-mode');
        setTopAboutLiveDisabled(false);
        window.WeeegusWorkspaceStack.setSettingsPreview(false);
        if (window.WeeegusModalMotion?.close) window.WeeegusModalMotion.close(dialog);
        else dialog?.close?.();
        return;
      }

      document.body.classList.remove('settings-live-preview');
      dialog?.classList.remove('settings-preview-mode');
      setTopAboutLiveDisabled(false);
      if (wasDetached) requestNativePreviewLayout(false);

      if (wasDetached) {
        window.WeeegusModalMotion?.markClosing?.(dialog);
        window.setTimeout(() => {
          if (dialog?.open) dialog.close?.();
          dialog?.classList.remove('modal-closing');
        }, window.WeeegusModalMotion?.CLOSE_DURATION_MS || 560);
        return;
      }

      if (window.WeeegusModalMotion?.close) window.WeeegusModalMotion.close(dialog);
      else dialog?.close?.();
    }

    function showSection(sectionKey) {
      if (!model.SETTINGS_SECTIONS.includes(sectionKey)) return;
      activeSection = sectionKey;

      dialog?.querySelectorAll?.('[data-settings-section]')?.forEach((section) => {
        section.classList.toggle('active', section.dataset.settingsSection === sectionKey);
      });

      navButtons.forEach((button) => {
        button.classList.toggle('active', button.dataset.settingsNav === sectionKey);
      });

      layout.scheduleStableContentHeight();
    }

    function applyAppScale(value) {
      return scalePanel.applyAppScale({
        value,
        appScaleInput,
        appScaleValue,
        onAppScaleChange,
        onScaleLayoutChange: layout.scheduleStableContentHeight,
      });
    }

    function applyGameScale(value) {
      return scalePanel.applyGameScale({
        value,
        gameScaleInput,
        gameScaleValue,
        onGameScaleChange,
      });
    }

    function cancelPendingColorPreviews() {
      fields.cancelPendingColorPreview?.();
      categoriesPanel.cancelPendingColorPreview?.();
    }

    function previewRuntime() {
      const patch = buildPatchWithPresetDraft();
      const categoryDraft = categoriesPanel.getDraftCategories?.() || currentData().categories || [];
      window.WeeegusI18n?.setPreference?.(patch.general?.language || 'auto');
      window.WeeegusSettingsRuntime?.apply?.({ settings: patch });
      onSettingsPreview?.({ settings: patch, categories: categoryDraft });
    }

    async function saveSettings() {
      cancelPendingColorPreviews();
      const patch = buildPatchWithPresetDraft();

      try {
        const categoryDraft = categoriesPanel.getDraftCategories?.() || currentData().categories || [];
        const update = window.weegus.data.updateSettingsAndCategories || window.weegus.data.updateSettings;
        const nextData = update === window.weegus.data.updateSettingsAndCategories
          ? await update(patch, categoryDraft)
          : await update(patch);
        isSavingSettings = true;
        didRestoreForCurrentClose = false;
        onSettingsSaved?.(nextData);
        try {
          window.dispatchEvent(new CustomEvent('weegus:settings-saved', {
            detail: { data: nextData, categories: categoryDraft },
          }));
        } catch (_) { /* weeegus-benign: API de dialogue optionnelle indisponible; le repli DOM reste utilisé. */ }
        toast?.(t('settings.saved'), 'success', { modalMirror: false, duration: 4200 });
        sync();
        close();
      } catch (error) {
        toast?.(error.message || t('settings.saveError'), 'error');
      }
    }

    function cancelSettings() {
      cancelPendingColorPreviews();
      restoreSnapshotForDismiss();
      toast?.(t('settings.cancelled'), 'warning', { modalMirror: false, duration: 3600 });
      close();
    }

    function dismissSettings() {
      cancelPendingColorPreviews();
      restoreSnapshotForDismiss();
      close();
    }

    async function persistLanguagePreference() {
      const requestedLanguage = model.normalizeLanguage?.(languageSelect?.value) || 'auto';
      // La langue est un réglage instantané : contrairement aux aperçus visuels,
      // elle doit survivre à la fermeture de la fenêtre et au redémarrage sans
      // dépendre du bouton Enregistrer.
      window.WeeegusI18n?.setPreference?.(requestedLanguage);
      try {
        const nextData = await onLanguagePreferenceChanged?.(requestedLanguage);
        const persistedLanguage = model.normalizeLanguage?.(nextData?.settings?.general?.language) || requestedLanguage;
        if (openSnapshot?.settings?.general) openSnapshot.settings.general.language = persistedLanguage;
        if (languageSelect && languageSelect.value !== persistedLanguage) languageSelect.value = persistedLanguage;
        return persistedLanguage;
      } catch (error) {
        const persistedLanguage = model.normalizeLanguage?.(model.getGeneral?.(currentData())?.language) || 'auto';
        if (languageSelect) languageSelect.value = persistedLanguage;
        window.WeeegusI18n?.setPreference?.(persistedLanguage);
        toast?.(error?.message || t('settings.saveError'), 'error');
        return persistedLanguage;
      }
    }

    function bindScaleControls() {
      appScaleInput?.addEventListener('input', () => applyAppScale(appScaleInput.value));
      gameScaleInput?.addEventListener('input', () => applyGameScale(gameScaleInput.value));

      appScaleResetButton?.addEventListener('click', () => {
        applyAppScale(window.WeeegusAppScale?.DEFAULT_SCALE ?? 1);
        toast?.(t('settings.scale.appReset'));
      });

      gameScaleResetButton?.addEventListener('click', () => {
        applyGameScale(window.WeeegusGameScale?.DEFAULT_SCALE ?? 1);
        toast?.(t('settings.scale.gameReset'));
      });
    }

    function bind() {
      window.addEventListener('weegus:controller-settings-persisted', (event) => {
        const general = event?.detail?.settings?.general;
        if (!general || !openSnapshot?.settings?.general) return;
        for (const key of ['steamInputBridgeAutoStart', 'steamController2026AnnouncementVersion']) {
          if (Object.prototype.hasOwnProperty.call(general, key)) openSnapshot.settings.general[key] = general[key];
        }
      });

      closeButtons.forEach((button) => button?.addEventListener('click', dismissSettings));
      cancelButton?.addEventListener('click', cancelSettings);
      saveButton?.addEventListener('click', saveSettings);
      restartGuidedTourButton?.addEventListener('click', () => { if (!blockRealSettingsAction()) onRestartGuidedTour?.(); });

      navButtons.forEach((button) => {
        button?.addEventListener('click', () => showSection(button.dataset.settingsNav));
      });

      bindScaleControls();
      window.WeeegusSettingsCurrentData = currentData;

      themeSelect?.addEventListener('change', applyBuiltInThemeProfile);

      languageSelect?.addEventListener('change', () => { void persistLanguagePreference(); });

      [launchAtWindowsStartupInput, minimizeOnGameLaunchInput, closeOnGameLaunchInput, steamInputBridgeAutoStartInput, steamInputBridgeConfirmMissingControllerInput, showRadioButtonInput, radioResumeOnStartupInput, radioGameLaunchBehaviorInput, radioResumeAfterGameInput, radioAutoReconnectInput, ...Array.from(radioVisualizerStyleInputs || []), ...Array.from(radioVisualizerColorModeInputs || []), radioControlsCustomColorInput, categoryBarStyleSelect, topbarStyleSelect, searchStyleSelect, uiButtonStyleSelect, panelStyleSelect, contextMenuStyleSelect, scrollbarStyleSelect, favoriteStyleSelect, gameCardStyleSelect, gameArtworkStyleSelect, gameHoverStyleSelect, gameGlowStyleSelect, launchAnimationStyleSelect, gameTitleStyleSelect, emptyStateStyleSelect, motionStyleSelect, libraryLayoutStyleSelect, sourceCategoryPositionSelect, gameScreenBackgroundSelect, showGameNamesInput, artworkSourceInput, animatedCoversInput, animatedCoverPerformanceInput, artworkApiKeyInput, accessibilityProfileInput, reduceMotionInput, highContrastInput]
        .filter(Boolean)
        .forEach((input) => {
          const eventName = input.type === 'checkbox' ? 'change' : 'input';
          input.addEventListener(eventName, previewRuntime);
          if (eventName !== 'change') input.addEventListener('change', previewRuntime);
        });

      const selectControlsColorMode = (mode) => {
        Array.from(radioControlsColorModeInputs || []).forEach((input) => { input.checked = input.value === mode; });
      };
      const refreshControlsColorButtons = () => {
        const selected = String(radioControlsCustomColorInput?.value || '').toLowerCase();
        Array.from(radioControlsColorButtons || []).forEach((button) => button.classList.toggle('active', String(button.dataset.radioControlsColor || '').toLowerCase() === selected));
        radioControlsCustomColorInput?.closest('.radio-color-picker')?.style.setProperty('--picked-color', selected || '#6c63ff');
      };
      Array.from(radioControlsColorButtons || []).forEach((button) => button.addEventListener('click', () => {
        if (radioControlsCustomColorInput) radioControlsCustomColorInput.value = button.dataset.radioControlsColor || '#6c63ff';
        selectControlsColorMode('custom');
        refreshControlsColorButtons();
        previewRuntime();
      }));
      radioControlsCustomColorInput?.addEventListener('input', () => {
        selectControlsColorMode('custom');
        refreshControlsColorButtons();
      });
      radioControlsResetButton?.addEventListener('click', () => {
        selectControlsColorMode('classic');
        if (radioControlsCustomColorInput) radioControlsCustomColorInput.value = '#6c63ff';
        refreshControlsColorButtons();
        previewRuntime();
      });
      refreshControlsColorButtons();

      minimizeOnGameLaunchInput?.addEventListener('change', () => {
        if (minimizeOnGameLaunchInput.checked && closeOnGameLaunchInput) closeOnGameLaunchInput.checked = false;
        previewRuntime();
      });
      closeOnGameLaunchInput?.addEventListener('change', () => {
        if (closeOnGameLaunchInput.checked && minimizeOnGameLaunchInput) minimizeOnGameLaunchInput.checked = false;
        previewRuntime();
      });

      customThemePresetSelect?.addEventListener('change', () => renderCustomThemePresets(customThemePresetSelect.value));
      saveCustomThemePresetButton?.addEventListener('click', saveCustomThemePresetToDraft);
      applyCustomThemePresetButton?.addEventListener('click', applyCustomThemePresetFromDraft);
      updateCustomThemePresetButton?.addEventListener('click', updateCustomThemePresetFromCurrent);
      renameCustomThemePresetButton?.addEventListener('click', renameCustomThemePresetInDraft);
      duplicateCustomThemePresetButton?.addEventListener('click', duplicateCustomThemePresetInDraft);
      deleteCustomThemePresetButton?.addEventListener('click', deleteCustomThemePresetFromDraft);
      exportCustomThemePresetsButton?.addEventListener('click', exportCustomThemePresetsToFile);
      importCustomThemePresetsButton?.addEventListener('click', importCustomThemePresetsFromFile);
      exportFullBackupButton?.addEventListener('click', exportFullBackupToFile);
      importFullBackupButton?.addEventListener('click', importFullBackupFromFile);
      clearAnimatedCoverCacheButton?.addEventListener('click', () => { if (!blockRealSettingsAction()) window.WeeegusAnimatedCoverCache?.clearDiskCache?.(); });
      document.querySelector('#backupBusyDialog')?.addEventListener('cancel', (event) => event.preventDefault());

      fields.bindColorControls({
        colorTargetButtons,
        colorPresetTargetLabel,
        colorPresetButtons,
        colorResetButtons,
        accentColorInput,
        hoverColorInput,
        tabColorInput,
        hoverGlowStrengthInput,
        hoverGlowStrengthValue,
        hoverGlowStrengthResetButton,
        hoverGlowSpreadInput,
        hoverGlowSpreadValue,
        hoverGlowSpreadResetButton,
        colorPresetPanel,
        onPreview: previewRuntime,
        onLayoutChange: layout.scheduleStableContentHeight,
      });

      categoriesPanel.bindControls({
        categoryGlobalColorInput,
        categoryGlobalResetButton,
        categoryColorList,
        categoryPresetPanel,
        categoryPresetTargetLabel,
        categoriesPreview,
        newCategoryNameInput,
        addSettingsCategoryButton,
        onPreview: previewRuntime,
        onLayoutChange: layout.scheduleStableContentHeight,
      });

      openDataFolderButton?.addEventListener('click', async () => {
        if (blockRealSettingsAction()) return;
        try {
          await window.weegus.shell.openDataFolder();
          toast?.(t('settings.dataFolder.opened'));
        } catch (error) {
          toast?.(error.message || t('settings.dataFolder.openError'), 'error');
        }
      });

      const boundPreviewControls = new Set();
      getPreviewToggles().forEach((toggle) => {
        if (!toggle) return;
        const control = toggle.closest?.('.settings-global-preview-toggle')
          || toggle.closest?.('.settings-live-cosmic')
          || toggle;
        if (boundPreviewControls.has(control)) return;
        boundPreviewControls.add(control);

        // Capture toute la pilule dès pointerdown : la case ne dépend plus du
        // clic natif du label et ne peut plus rester visuellement décochée.
        const activatePreviewToggle = (event) => {
          if (typeof event.button === 'number' && event.button !== 0) return;
          event.preventDefault();
          event.stopPropagation();
          event.stopImmediatePropagation?.();
          toggle.focus?.({ preventScroll: true });
          const nextEnabled = !isPreviewDetached;
          setPreviewTogglesChecked(nextEnabled);
          void setPreviewMode(nextEnabled);
        };

        control.addEventListener('pointerdown', activatePreviewToggle, true);
        control.addEventListener('click', (event) => {
          event.preventDefault();
          event.stopPropagation();
          event.stopImmediatePropagation?.();
        }, true);
      });

      resetDataButton?.addEventListener('click', () => { if (!blockRealSettingsAction()) onResetData?.(); });

      ['click', 'dblclick', 'contextmenu', 'auxclick', 'pointerdown', 'pointerup', 'mousedown', 'mouseup'].forEach((eventName) => {
        window.addEventListener(eventName, blockMainInteractionDuringPreview, true);
      });

      dialog?.addEventListener('close', () => {
        if (isSwitchingPreviewMode) return;
        if (!isSavingSettings && !didRestoreForCurrentClose) restoreSnapshotForDismiss();
        isSavingSettings = false;
        didRestoreForCurrentClose = false;
        isPreviewDetached = false;
        document.body.classList.remove('settings-live-preview');
        dialog?.classList.remove('settings-preview-mode');
        setTopAboutLiveDisabled(false);
        dialog?.style.removeProperty('--settings-preview-left');
        dialog?.style.removeProperty('--settings-preview-top');
        dialog?.style.removeProperty('--settings-preview-width');
        document.documentElement.style.removeProperty('--settings-preview-width');
        document.documentElement.style.removeProperty('--settings-preview-main-width');
        document.documentElement.style.removeProperty('--settings-preview-gap');
        setPreviewTogglesChecked(false);
        if (!window.WeeegusWorkspaceStack?.isEnabled?.()) requestNativePreviewLayout(false);
        else {
          window.WeeegusWorkspaceStack.setSettingsPreview(false);
          requestNativePreviewLayout(false);
        }
        setLivePreviewTransitioning(false);
        sync();
      });
      window.addEventListener('resize', () => {
        if (isPreviewDetached && !window.WeeegusWorkspaceStack?.isEnabled?.()) resetDetachedPosition();
      });
      layout.bind();
    }

    return {
      bind,
      open,
      close,
      sync,
      showSection,
      applyAppScale,
      applyGameScale,
      refreshTranslations,
    };
  }

  window.WeeegusSettingsDialog = {
    create,
  };
}());
