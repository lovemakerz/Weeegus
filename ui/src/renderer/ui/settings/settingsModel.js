(function () {
  const schema = window.WeeegusSettingsSchema;
  if (!schema) throw new Error('WeeegusSettingsSchema indisponible avant SettingsModel.');

  const {
    SETTINGS_SECTIONS,
    PRESET_SCOPE_VERSION,
    DEFAULT_SETTINGS,
    normalizeHex,
    normalizeChoice,
    normalizeHomeIcon,
    normalizeLanguage,
    normalizeTheme,
    normalizeAccessibilityProfile,
    normalizeCategoryBarStyle,
    normalizeTopbarStyle,
    normalizeSearchStyle,
    normalizeUiButtonStyle,
    normalizePanelStyle,
    normalizeContextMenuStyle,
    normalizeScrollbarStyle,
    normalizeFavoriteStyle,
    normalizeGameTitleStyle,
    normalizeEmptyStateStyle,
    normalizeMotionStyle,
    normalizeLibraryLayoutStyle,
    normalizeGameScreenBackground,
    normalizeLaunchAnimationStyle,
    normalizeAnimatedCovers,
    normalizeAnimatedCoverPerformance,
    normalizeGameCardStyle,
    normalizeGameArtworkStyle,
    normalizeGameHoverStyle,
    normalizeGameGlowStyle,
    normalizeGlowStrength,
    normalizeGlowSpread,
  } = schema;

  function readValue(input, fallback = '') {
    return input?.value ?? fallback;
  }

  function mergeVisibleStoreOrder(baselineOrder = [], visibleOrder = []) {
    const baseline = [...new Set((Array.isArray(baselineOrder) ? baselineOrder : []).map((id) => String(id || '').trim().toLowerCase()).filter(Boolean))];
    const visible = [...new Set((Array.isArray(visibleOrder) ? visibleOrder : []).map((id) => String(id || '').trim().toLowerCase()).filter(Boolean))];
    if (!visible.length) return baseline;
    const visibleSet = new Set(visible);
    let index = 0;
    const merged = baseline.map((id) => (visibleSet.has(id) ? visible[index++] : id));
    visible.slice(index).forEach((id) => {
      if (!merged.includes(id)) merged.push(id);
    });
    return merged;
  }

  function buildPatchFromElements(elements = {}, baselineSettings = {}) {
    const {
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
      gameScreenBackgroundSelect,
      gameCardStyleSelect,
      gameArtworkStyleSelect,
      gameHoverStyleSelect,
      gameGlowStyleSelect,
      launchAnimationStyleSelect,
      showGameNamesInput,
      accentColorInput,
      hoverColorInput,
      tabColorInput,
      categoryGlobalColorInput,
      categoryColorList,
      hoverGlowStrengthInput,
      hoverGlowSpreadInput,
      sourceCategoryPositionSelect,
      artworkSourceInput,
      animatedCoversInput,
      animatedCoverPerformanceInput,
      artworkApiKeyInput,
      accessibilityProfileInput,
      reduceMotionInput,
      highContrastInput,
    } = elements;

    const baseline = baselineSettings && typeof baselineSettings === 'object' ? baselineSettings : {};
    const baselineGeneral = baseline.general || {};
    const baselineAppearance = baseline.appearance || {};
    const baselineCategories = baseline.categories || {};
    const baselineSources = baseline.sources || {};
    const baselineArtworks = baseline.artworks || {};
    const baselineAccessibility = baseline.accessibility || {};
    const valueOrBaseline = (input, currentValue, fallback = '') => input ? readValue(input, fallback) : (currentValue ?? fallback);
    const checkedOrBaseline = (input, currentValue, fallback = false) => input ? Boolean(input.checked) : Boolean(currentValue ?? fallback);

    const accentColor = normalizeHex(
      valueOrBaseline(accentColorInput, baselineAppearance.accentColor, DEFAULT_SETTINGS.appearance.accentColor),
      DEFAULT_SETTINGS.appearance.accentColor,
    );
    const visibleStoreOrder = categoryColorList
      ? Array.from(categoryColorList.querySelectorAll('[data-category-row-id^="source:"]'))
        .map((row) => String(row.dataset.categoryRowId || '').replace(/^source:/, ''))
        .filter(Boolean)
      : [];

    return {
      general: {
        language: normalizeLanguage(valueOrBaseline(languageSelect, baselineGeneral.language, DEFAULT_SETTINGS.general.language)),
        launchAtWindowsStartup: checkedOrBaseline(launchAtWindowsStartupInput, baselineGeneral.launchAtWindowsStartup),
        minimizeOnGameLaunch: checkedOrBaseline(minimizeOnGameLaunchInput, baselineGeneral.minimizeOnGameLaunch) && !checkedOrBaseline(closeOnGameLaunchInput, baselineGeneral.closeOnGameLaunch),
        closeOnGameLaunch: checkedOrBaseline(closeOnGameLaunchInput, baselineGeneral.closeOnGameLaunch),
        steamInputBridgeAutoStart: checkedOrBaseline(steamInputBridgeAutoStartInput, baselineGeneral.steamInputBridgeAutoStart),
        steamInputBridgeConfirmMissingController: checkedOrBaseline(steamInputBridgeConfirmMissingControllerInput, baselineGeneral.steamInputBridgeConfirmMissingController, true),
        showRadioButton: checkedOrBaseline(showRadioButtonInput, baselineGeneral.showRadioButton, true),
        radioResumeOnStartup: checkedOrBaseline(radioResumeOnStartupInput, baselineGeneral.radioResumeOnStartup, true),
        radioGameLaunchBehavior: normalizeChoice(valueOrBaseline(radioGameLaunchBehaviorInput, baselineGeneral.radioGameLaunchBehavior, 'pause'), ['pause', 'mute', 'continue'], 'pause'),
        radioResumeAfterGame: checkedOrBaseline(radioResumeAfterGameInput, baselineGeneral.radioResumeAfterGame, true),
        radioAutoReconnect: checkedOrBaseline(radioAutoReconnectInput, baselineGeneral.radioAutoReconnect, true),
        radioVisualizerStyle: normalizeChoice(Array.from(radioVisualizerStyleInputs || []).find((input) => input.checked)?.value || baselineGeneral.radioVisualizerStyle, ['center-peak', 'asymmetric', 'waveform', 'mirror', 'pulse'], 'center-peak'),
        radioVisualizerColorMode: normalizeChoice(Array.from(radioVisualizerColorModeInputs || []).find((input) => input.checked)?.value || baselineGeneral.radioVisualizerColorMode, ['rainbow', 'aurora', 'plasma', 'ocean', 'sunset'], 'rainbow'),
        radioControlsColorMode: normalizeChoice(Array.from(radioControlsColorModeInputs || []).find((input) => input.checked)?.value || baselineGeneral.radioControlsColorMode, ['classic', 'custom'], 'classic'),
        radioControlsCustomColor: normalizeHex(valueOrBaseline(radioControlsCustomColorInput, baselineGeneral.radioControlsCustomColor, '#6c63ff'), '#6c63ff'),
      },
      appearance: {
        theme: normalizeTheme(valueOrBaseline(themeSelect, baselineAppearance.theme, DEFAULT_SETTINGS.appearance.theme)),
        categoryBarStyle: normalizeCategoryBarStyle(valueOrBaseline(categoryBarStyleSelect, baselineAppearance.categoryBarStyle, DEFAULT_SETTINGS.appearance.categoryBarStyle)),
        topbarStyle: normalizeTopbarStyle(valueOrBaseline(topbarStyleSelect, baselineAppearance.topbarStyle, DEFAULT_SETTINGS.appearance.topbarStyle)),
        searchStyle: normalizeSearchStyle(valueOrBaseline(searchStyleSelect, baselineAppearance.searchStyle, DEFAULT_SETTINGS.appearance.searchStyle)),
        uiButtonStyle: normalizeUiButtonStyle(valueOrBaseline(uiButtonStyleSelect, baselineAppearance.uiButtonStyle, DEFAULT_SETTINGS.appearance.uiButtonStyle)),
        panelStyle: normalizePanelStyle(valueOrBaseline(panelStyleSelect, baselineAppearance.panelStyle, DEFAULT_SETTINGS.appearance.panelStyle)),
        contextMenuStyle: normalizeContextMenuStyle(valueOrBaseline(contextMenuStyleSelect, baselineAppearance.contextMenuStyle, DEFAULT_SETTINGS.appearance.contextMenuStyle)),
        scrollbarStyle: normalizeScrollbarStyle(valueOrBaseline(scrollbarStyleSelect, baselineAppearance.scrollbarStyle, DEFAULT_SETTINGS.appearance.scrollbarStyle)),
        favoriteStyle: normalizeFavoriteStyle(valueOrBaseline(favoriteStyleSelect, baselineAppearance.favoriteStyle, DEFAULT_SETTINGS.appearance.favoriteStyle)),
        gameTitleStyle: normalizeGameTitleStyle(valueOrBaseline(gameTitleStyleSelect, baselineAppearance.gameTitleStyle, DEFAULT_SETTINGS.appearance.gameTitleStyle)),
        emptyStateStyle: normalizeEmptyStateStyle(valueOrBaseline(emptyStateStyleSelect, baselineAppearance.emptyStateStyle, DEFAULT_SETTINGS.appearance.emptyStateStyle)),
        motionStyle: normalizeMotionStyle(valueOrBaseline(motionStyleSelect, baselineAppearance.motionStyle, DEFAULT_SETTINGS.appearance.motionStyle)),
        libraryLayoutStyle: normalizeLibraryLayoutStyle(valueOrBaseline(libraryLayoutStyleSelect, baselineAppearance.libraryLayoutStyle, DEFAULT_SETTINGS.appearance.libraryLayoutStyle)),
        gameScreenBackground: normalizeGameScreenBackground(valueOrBaseline(gameScreenBackgroundSelect, baselineAppearance.gameScreenBackground, DEFAULT_SETTINGS.appearance.gameScreenBackground)),
        gameCardStyle: normalizeGameCardStyle(valueOrBaseline(gameCardStyleSelect, baselineAppearance.gameCardStyle, DEFAULT_SETTINGS.appearance.gameCardStyle)),
        gameArtworkStyle: normalizeGameArtworkStyle(valueOrBaseline(gameArtworkStyleSelect, baselineAppearance.gameArtworkStyle, DEFAULT_SETTINGS.appearance.gameArtworkStyle)),
        gameHoverStyle: normalizeGameHoverStyle(valueOrBaseline(gameHoverStyleSelect, baselineAppearance.gameHoverStyle, DEFAULT_SETTINGS.appearance.gameHoverStyle)),
        gameGlowStyle: normalizeGameGlowStyle(valueOrBaseline(gameGlowStyleSelect, baselineAppearance.gameGlowStyle, DEFAULT_SETTINGS.appearance.gameGlowStyle), baselineAppearance.gameHoverStyle),
        launchAnimationStyle: normalizeLaunchAnimationStyle(valueOrBaseline(launchAnimationStyleSelect, baselineAppearance.launchAnimationStyle, DEFAULT_SETTINGS.appearance.launchAnimationStyle)),
        accentColor,
        hoverColor: normalizeHex(valueOrBaseline(hoverColorInput, baselineAppearance.hoverColor, accentColor), accentColor),
        tabColor: normalizeHex(valueOrBaseline(tabColorInput, baselineAppearance.tabColor, accentColor), accentColor),
        hoverGlowStrength: normalizeGlowStrength(valueOrBaseline(hoverGlowStrengthInput, baselineAppearance.hoverGlowStrength, DEFAULT_SETTINGS.appearance.hoverGlowStrength)),
        hoverGlowSpread: normalizeGlowSpread(valueOrBaseline(hoverGlowSpreadInput, baselineAppearance.hoverGlowSpread, DEFAULT_SETTINGS.appearance.hoverGlowSpread)),
        showGameNames: showGameNamesInput ? showGameNamesInput.checked !== false : baselineAppearance.showGameNames !== false,
      },
      categories: {
        globalColor: normalizeHex(valueOrBaseline(categoryGlobalColorInput, baselineCategories.globalColor, DEFAULT_SETTINGS.categories.globalColor), DEFAULT_SETTINGS.categories.globalColor),
        homeIcon: normalizeHomeIcon(categoryColorList?.querySelector?.('[data-category-home-icon]')?.value ?? baselineCategories.homeIcon),
        colors: categoryColorList
          ? Object.fromEntries(Array.from(categoryColorList.querySelectorAll('[data-category-color-id]'))
            .filter((input) => {
              if (!input?.dataset?.categoryColorId || input.dataset.categoryColorId === 'favorites') return false;
              const globalColor = normalizeHex(readValue(categoryGlobalColorInput), DEFAULT_SETTINGS.categories.globalColor);
              const value = normalizeHex(input.value, globalColor);
              return input.dataset.categoryExplicit === 'true' && value.toLowerCase() !== globalColor.toLowerCase();
            })
            .map((input) => {
              const globalColor = normalizeHex(readValue(categoryGlobalColorInput), DEFAULT_SETTINGS.categories.globalColor);
              return [input.dataset.categoryColorId, normalizeHex(input.value, globalColor)];
            }))
          : { ...(baselineCategories.colors || {}) },
      },
      sources: {
        categoryPosition: normalizeChoice(valueOrBaseline(sourceCategoryPositionSelect, baselineSources.categoryPosition, DEFAULT_SETTINGS.sources.categoryPosition), ['left', 'right'], DEFAULT_SETTINGS.sources.categoryPosition),
        storeOrder: mergeVisibleStoreOrder(baselineSources.storeOrder, visibleStoreOrder),
      },
      artworks: {
        activeSource: valueOrBaseline(artworkSourceInput, baselineArtworks.activeSource, DEFAULT_SETTINGS.artworks.activeSource),
        animatedCovers: normalizeAnimatedCovers(valueOrBaseline(animatedCoversInput, baselineArtworks.animatedCovers, DEFAULT_SETTINGS.artworks.animatedCovers)),
        animatedCoverPerformance: normalizeAnimatedCoverPerformance(valueOrBaseline(animatedCoverPerformanceInput, baselineArtworks.animatedCoverPerformance, DEFAULT_SETTINGS.artworks.animatedCoverPerformance)),
        steamgriddbApiKey: String(valueOrBaseline(artworkApiKeyInput, baselineArtworks.steamgriddbApiKey, '')).trim(),
      },
      accessibility: {
        profile: normalizeAccessibilityProfile(valueOrBaseline(accessibilityProfileInput, baselineAccessibility.profile, DEFAULT_SETTINGS.accessibility.profile)),
        reduceMotion: checkedOrBaseline(reduceMotionInput, baselineAccessibility.reduceMotion),
        highContrast: checkedOrBaseline(highContrastInput, baselineAccessibility.highContrast),
      },
    };
  }


  window.WeeegusSettingsModel = Object.freeze({
    ...schema,
    mergeVisibleStoreOrder,
    buildPatchFromElements,
  });
}());
