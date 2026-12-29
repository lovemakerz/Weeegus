(function () {
  const COLOR_TARGETS = Object.freeze({
    accent: Object.freeze({ labelKey: 'settings.colors.accent.title', label: 'Accent principal', inputKey: 'accentColorInput', defaultColor: '#6c63ff' }),
    hover: Object.freeze({ labelKey: 'settings.colors.hover.title', label: 'Survol des jeux', inputKey: 'hoverColorInput', defaultColor: '#6c63ff' }),
  });

  let activeColorTarget = 'accent';
  const COLOR_PREVIEW_INTERVAL_MS = 50;
  let pendingColorPreviewController = null;

  function createCoalescedPreview(callback, intervalMs = COLOR_PREVIEW_INTERVAL_MS) {
    let pending = false;
    let timerId = null;
    let frameId = null;
    let lastRunAt = 0;
    const now = () => window.performance?.now?.() ?? Date.now();

    function clearHandles() {
      if (timerId !== null) {
        window.clearTimeout(timerId);
        timerId = null;
      }
      if (frameId !== null) {
        window.cancelAnimationFrame(frameId);
        frameId = null;
      }
    }

    function run() {
      clearHandles();
      if (!pending) return;
      pending = false;
      lastRunAt = now();
      callback();
    }

    function queueFrame(delay = 0) {
      if (timerId !== null || frameId !== null) return;
      if (delay > 0) {
        timerId = window.setTimeout(() => {
          timerId = null;
          frameId = window.requestAnimationFrame(() => {
            frameId = null;
            run();
          });
        }, delay);
        return;
      }
      frameId = window.requestAnimationFrame(() => {
        frameId = null;
        run();
      });
    }

    return {
      schedule() {
        pending = true;
        const elapsed = now() - lastRunAt;
        queueFrame(Math.max(0, intervalMs - elapsed));
      },
      flush() {
        if (!pending) return;
        run();
      },
      cancel() {
        pending = false;
        clearHandles();
      },
    };
  }

  function cancelPendingColorPreview() {
    pendingColorPreviewController?.cancel?.();
  }

  function flushPendingColorPreview() {
    pendingColorPreviewController?.flush?.();
  }

  function setChecked(input, value) {
    if (input) input.checked = Boolean(value);
  }

  function setValue(input, value) {
    if (input) input.value = value ?? '';
  }

  function formatPercent(value) {
    return `${Math.round(Number(value) * 100)}%`;
  }

  function updateRangePercentValue(input, output) {
    if (!input || !output) return;
    output.textContent = formatPercent(input.value || 1);
  }

  function syncFields(elements = {}, data) {
    const model = window.WeeegusSettingsModel;
    const general = model.getGeneral?.(data) || { language: 'auto' };
    const appearance = model.getAppearance(data);
    const sources = model.getSources?.(data) || { categoryPosition: 'right' };
    const artworks = model.getArtworks(data);
    const accessibility = model.getAccessibility(data);

    setValue(elements.languageSelect, model.normalizeLanguage?.(general.language) || 'auto');
    setChecked(elements.launchAtWindowsStartupInput, Boolean(general.launchAtWindowsStartup));
    setChecked(elements.minimizeOnGameLaunchInput, Boolean(general.minimizeOnGameLaunch) && !Boolean(general.closeOnGameLaunch));
    setChecked(elements.closeOnGameLaunchInput, Boolean(general.closeOnGameLaunch));
    setChecked(elements.steamInputBridgeAutoStartInput, general.steamInputBridgeAutoStart === true);
    setChecked(elements.steamInputBridgeConfirmMissingControllerInput, general.steamInputBridgeConfirmMissingController !== false);
    setChecked(elements.showRadioButtonInput, general.showRadioButton !== false);
    setChecked(elements.radioResumeOnStartupInput, general.radioResumeOnStartup !== false);
    setValue(elements.radioGameLaunchBehaviorInput, general.radioGameLaunchBehavior || 'pause');
    setChecked(elements.radioResumeAfterGameInput, general.radioResumeAfterGame !== false);
    setChecked(elements.radioAutoReconnectInput, general.radioAutoReconnect !== false);
    Array.from(elements.radioVisualizerStyleInputs || []).forEach((input) => { input.checked = input.value === (general.radioVisualizerStyle || 'asymmetric'); });
    Array.from(elements.radioVisualizerColorModeInputs || []).forEach((input) => { input.checked = input.value === (general.radioVisualizerColorMode || 'rainbow'); });
    Array.from(elements.radioControlsColorModeInputs || []).forEach((input) => { input.checked = input.value === (general.radioControlsColorMode || 'custom'); });
    setValue(elements.radioControlsCustomColorInput, general.radioControlsCustomColor || '#000000');
    const radioControlsColor = String(general.radioControlsCustomColor || '#000000').toLowerCase();
    Array.from(elements.radioControlsColorButtons || []).forEach((button) => button.classList.toggle('active', String(button.dataset.radioControlsColor || '').toLowerCase() === radioControlsColor));
    elements.radioControlsCustomColorInput?.closest('.radio-color-picker')?.style.setProperty('--picked-color', radioControlsColor);
    setValue(elements.themeSelect, model.normalizeTheme?.(appearance.theme) || 'weegus-dev');
    setValue(elements.categoryBarStyleSelect, model.normalizeCategoryBarStyle?.(appearance.categoryBarStyle) || 'segmented-glass');
    setValue(elements.topbarStyleSelect, model.normalizeTopbarStyle?.(appearance.topbarStyle) || 'neon-compact');
    setValue(elements.searchStyleSelect, model.normalizeSearchStyle?.(appearance.searchStyle) || 'wide-glow');
    setValue(elements.uiButtonStyleSelect, model.normalizeUiButtonStyle?.(appearance.uiButtonStyle) || 'classic-glow');
    setValue(elements.panelStyleSelect, model.normalizePanelStyle?.(appearance.panelStyle) || 'classic-glass');
    setValue(elements.contextMenuStyleSelect, model.normalizeContextMenuStyle?.(appearance.contextMenuStyle) || 'soft-depth');
    setValue(elements.scrollbarStyleSelect, model.normalizeScrollbarStyle?.(appearance.scrollbarStyle) || 'soft-glow');
    setValue(elements.favoriteStyleSelect, model.normalizeFavoriteStyle?.(appearance.favoriteStyle) || 'classic-halo');
    setValue(elements.gameTitleStyleSelect, model.normalizeGameTitleStyle?.(appearance.gameTitleStyle) || 'classic-label');
    setValue(elements.emptyStateStyleSelect, 'clean-message');
    setValue(elements.motionStyleSelect, model.normalizeMotionStyle?.(appearance.motionStyle) || 'snappy-light');
    setValue(elements.libraryLayoutStyleSelect, model.normalizeLibraryLayoutStyle?.(appearance.libraryLayoutStyle) || 'balanced-grid');
    setValue(elements.sourceCategoryPositionSelect, sources.categoryPosition === 'left' ? 'left' : 'right');
    setValue(elements.gameCardStyleSelect, model.normalizeGameCardStyle?.(appearance.gameCardStyle) || 'soft-cover');
    setValue(elements.gameArtworkStyleSelect, model.normalizeGameArtworkStyle?.(appearance.gameArtworkStyle) || 'classic-crop');
    setValue(elements.gameHoverStyleSelect, model.normalizeGameHoverStyle?.(appearance.gameHoverStyle) || 'holo-collector-adaptive');
    setValue(elements.gameGlowStyleSelect, model.normalizeGameGlowStyle?.(appearance.gameGlowStyle, appearance.gameHoverStyle) || 'steam-art-glow-realtime');
    setValue(elements.launchAnimationStyleSelect, model.normalizeLaunchAnimationStyle?.(appearance.launchAnimationStyle) || 'progress-core');
    setValue(elements.gameScreenBackgroundSelect, model.normalizeGameScreenBackground?.(appearance.gameScreenBackground) || 'starlight-bloom');
    setChecked(elements.showGameNamesInput, appearance.showGameNames !== false);
    setValue(elements.accentColorInput, model.normalizeHex(appearance.accentColor, '#6c63ff'));
    setValue(elements.hoverColorInput, model.normalizeHex(appearance.hoverColor || appearance.accentColor, '#6c63ff'));
    setValue(elements.tabColorInput, model.normalizeHex(appearance.tabColor || appearance.accentColor, '#6c63ff'));
    setValue(elements.hoverGlowStrengthInput, model.normalizeGlowStrength(appearance.hoverGlowStrength));
    setValue(elements.hoverGlowSpreadInput, model.normalizeGlowSpread(appearance.hoverGlowSpread));
    updateRangePercentValue(elements.hoverGlowStrengthInput, elements.hoverGlowStrengthValue);
    updateRangePercentValue(elements.hoverGlowSpreadInput, elements.hoverGlowSpreadValue);
    setValue(elements.artworkSourceInput, artworks.activeSource || 'steamgriddb');
    setValue(elements.animatedCoversInput, model.normalizeAnimatedCovers?.(artworks.animatedCovers) || 'hover');
    setValue(elements.animatedCoverPerformanceInput, model.normalizeAnimatedCoverPerformance?.(artworks.animatedCoverPerformance) || 'performance');
    setValue(elements.artworkApiKeyInput, artworks.steamgriddbApiKey || '');
    setValue(elements.accessibilityProfileInput, model.normalizeAccessibilityProfile?.(accessibility.profile) || 'default');
    setChecked(elements.reduceMotionInput, accessibility.reduceMotion);
    setChecked(elements.highContrastInput, accessibility.highContrast);
  }

  function targetConfig(target) {
    return COLOR_TARGETS[target] || COLOR_TARGETS.accent;
  }

  function getTargetInput({ accentColorInput, hoverColorInput, tabColorInput } = {}, target = activeColorTarget) {
    const key = targetConfig(target).inputKey;
    return { accentColorInput, hoverColorInput, tabColorInput }[key] || accentColorInput;
  }

  function setActiveColorTarget(target, { colorTargetButtons = [], colorPresetTargetLabel, colorPresetPanel } = {}) {
    const nextTarget = COLOR_TARGETS[target] ? target : 'accent';
    activeColorTarget = nextTarget;

    colorTargetButtons.forEach((button) => {
      const isActive = button.dataset.colorTarget === nextTarget;
      button.classList.toggle('active', isActive);
      button.setAttribute('aria-checked', String(isActive));

      if (isActive && colorPresetPanel) {
        const slot = button.querySelector(`[data-color-preset-slot="${nextTarget}"]`);
        slot?.appendChild(colorPresetPanel);
      }
    });

    if (colorPresetTargetLabel) colorPresetTargetLabel.textContent = window.WeeegusI18n?.t?.(targetConfig(nextTarget).labelKey) || targetConfig(nextTarget).label;
  }

  function resetColor(target, elements = {}) {
    const model = window.WeeegusSettingsModel;
    const config = targetConfig(target);
    const input = getTargetInput(elements, target);
    setValue(input, model.normalizeHex(config.defaultColor, '#6c63ff'));
  }

  function bindColorControls({
    colorTargetButtons = [],
    colorPresetTargetLabel,
    colorPresetPanel,
    colorPresetButtons = [],
    colorResetButtons = [],
    accentColorInput,
    hoverColorInput,
    tabColorInput,
    hoverGlowStrengthInput,
    hoverGlowStrengthValue,
    hoverGlowStrengthResetButton,
    hoverGlowSpreadInput,
    hoverGlowSpreadValue,
    hoverGlowSpreadResetButton,
    onPreview,
    onLayoutChange,
  } = {}) {
    const model = window.WeeegusSettingsModel;
    const colorElements = { accentColorInput, hoverColorInput, tabColorInput };

    function executePreview() {
      updateRangePercentValue(hoverGlowStrengthInput, hoverGlowStrengthValue);
      updateRangePercentValue(hoverGlowSpreadInput, hoverGlowSpreadValue);
      onPreview?.();
    }

    const colorPreviewController = createCoalescedPreview(executePreview);
    pendingColorPreviewController?.cancel?.();
    pendingColorPreviewController = colorPreviewController;

    function preview({ coalesced = false } = {}) {
      if (coalesced) {
        colorPreviewController.schedule();
        return;
      }
      colorPreviewController.cancel();
      executePreview();
    }

    function flushColorPreview() {
      colorPreviewController.flush();
    }

    setActiveColorTarget(activeColorTarget, { colorTargetButtons, colorPresetTargetLabel, colorPresetPanel });

    colorTargetButtons.forEach((button) => {
      function selectTarget() {
        setActiveColorTarget(button.dataset.colorTarget, { colorTargetButtons, colorPresetTargetLabel, colorPresetPanel });
        onLayoutChange?.();
      }

      button?.addEventListener('click', selectTarget);
      button?.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        selectTarget();
      });
    });

    colorPresetButtons.forEach((button) => {
      button?.addEventListener('click', () => {
        const input = getTargetInput(colorElements, activeColorTarget);
        const value = model.normalizeHex(button.dataset.colorValue, '#6c63ff');
        setValue(input, value);
        preview();
      });
    });

    colorResetButtons.forEach((button) => {
      button?.addEventListener('click', (event) => {
        event.stopPropagation();
        const target = button.dataset.colorReset;
        resetColor(target, colorElements);
        setActiveColorTarget(target, { colorTargetButtons, colorPresetTargetLabel, colorPresetPanel });
        preview();
      });
    });

    [accentColorInput, hoverColorInput, tabColorInput].forEach((input) => {
      input?.addEventListener('click', (event) => event.stopPropagation());
      input?.addEventListener('focus', () => {
        const target = input === hoverColorInput ? 'hover' : input === tabColorInput ? 'tab' : 'accent';
        setActiveColorTarget(target, { colorTargetButtons, colorPresetTargetLabel, colorPresetPanel });
      });
      input?.addEventListener('input', () => preview({ coalesced: true }));
      input?.addEventListener('change', flushColorPreview);
      input?.addEventListener('blur', flushColorPreview);
    });

    hoverGlowStrengthInput?.addEventListener('input', preview);
    hoverGlowStrengthResetButton?.addEventListener('click', () => {
      setValue(hoverGlowStrengthInput, window.WeeegusSettingsModel?.DEFAULT_SETTINGS?.appearance?.hoverGlowStrength ?? 1);
      updateRangePercentValue(hoverGlowStrengthInput, hoverGlowStrengthValue);
      preview();
    });

    hoverGlowSpreadInput?.addEventListener('input', preview);
    hoverGlowSpreadResetButton?.addEventListener('click', () => {
      setValue(hoverGlowSpreadInput, window.WeeegusSettingsModel?.DEFAULT_SETTINGS?.appearance?.hoverGlowSpread ?? 1);
      updateRangePercentValue(hoverGlowSpreadInput, hoverGlowSpreadValue);
      preview();
    });
  }

  window.WeeegusSettingsFields = {
    setChecked,
    setValue,
    syncFields,
    bindColorControls,
    cancelPendingColorPreview,
    flushPendingColorPreview,
    COLOR_PREVIEW_INTERVAL_MS,
  };
}());
