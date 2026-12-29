(function (root, factory) {
  const survivalRules = typeof module === 'object' && module.exports
    ? require('./survivalRules')
    : root?.WeeegusSurvivalRules;
  const api = factory(survivalRules);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.WeeegusSettingsSchema = api;
}(typeof globalThis !== 'undefined' ? globalThis : this, function (survivalRules) {
  const SETTINGS_SECTIONS = ['general', 'categories', 'colors', 'appearance', 'controllers', 'accessibility', 'artworks', 'tips', 'easter-eggs', 'backup'];
  const PRESET_SCOPE_VERSION = 21;
  const EASTER_EGG_DISCOVERY_RESET_VERSION = '0.4.240';
  const DEFAULT_THEME_RESET_VERSION = '0.4.257';
  const PERSONALIZATION_GENERAL_KEYS = Object.freeze([
    'radioVisualizerStyle',
    'radioVisualizerColorMode',
    'radioControlsColorMode',
    'radioControlsCustomColor',
  ]);
  const PERSONALIZATION_APPEARANCE_KEYS = Object.freeze([
    'theme',
    'categoryBarStyle',
    'topbarStyle',
    'searchStyle',
    'uiButtonStyle',
    'panelStyle',
    'contextMenuStyle',
    'scrollbarStyle',
    'favoriteStyle',
    'gameTitleStyle',
    'motionStyle',
    'libraryLayoutStyle',
    'gameCardStyle',
    'gameHoverStyle',
    'launchAnimationStyle',
    'gameScreenBackground',
    'accentColor',
    'hoverColor',
    'gameGlowStyle',
    'hoverGlowStrength',
    'hoverGlowSpread',
  ]);
  const SUPPORTED_STORE_IDS = Object.freeze(['steam', 'heroic', 'epic', 'gog', 'amazon', 'ea', 'ubisoft', 'battlenet', 'rockstar', 'riot', 'xbox', 'itch', 'recomplauncher', 'lutris', 'faugus', 'quiver', 'decompbuddy']);
  const BUILTIN_THEME_IDS = Object.freeze(['weegus-dev', 'weegus-classic']);

  const DEFAULT_SETTINGS = Object.freeze({
    general: Object.freeze({
      language: 'auto',
      launchAtWindowsStartup: false,
      steamInputBridgeAutoStart: false,
      steamInputBridgeConfirmMissingController: true,
      steamController2026AnnouncementVersion: '',
      minimizeOnGameLaunch: false,
      closeOnGameLaunch: false,
      showRadioButton: true,
      radioResumeOnStartup: true,
      radioGameLaunchBehavior: 'pause',
      radioResumeAfterGame: true,
      radioAutoReconnect: true,
      radioVisualizerStyle: 'asymmetric',
      radioVisualizerColorMode: 'rainbow',
      radioControlsColorMode: 'custom',
      radioControlsCustomColor: '#000000',
    }),
    updates: Object.freeze({
      channel: 'stable',
    }),
    onboarding: Object.freeze({
      guideVersion: 1,
      status: 'pending',
      currentStep: 'settings',
    }),
    appearance: Object.freeze({
      theme: 'weegus-dev',
      categoryBarStyle: 'segmented-glass',
      topbarStyle: 'neon-compact',
      searchStyle: 'wide-glow',
      uiButtonStyle: 'classic-glow',
      panelStyle: 'classic-glass',
      contextMenuStyle: 'soft-depth',
      scrollbarStyle: 'soft-glow',
      favoriteStyle: 'classic-halo',
      gameTitleStyle: 'classic-label',
      emptyStateStyle: 'clean-message',
      motionStyle: 'snappy-light',
      libraryLayoutStyle: 'balanced-grid',
      gameCardStyle: 'soft-cover',
      gameArtworkStyle: 'classic-crop',
      gameHoverStyle: 'holo-collector-adaptive',
      gameGlowStyle: 'steam-art-glow-realtime',
      launchAnimationStyle: 'progress-core',
      gameScreenBackground: 'starlight-bloom',
      accentColor: '#6c63ff',
      hoverColor: '#6c63ff',
      tabColor: '#6c63ff',
      hoverGlowStrength: 1.5,
      hoverGlowSpread: 0.9,
      showGameNames: true,
      cardSize: 'large',
    }),
    categories: Object.freeze({
      globalColor: '#8a2be2',
      homeIcon: 'home',
      colors: Object.freeze({
        all: '#6c63ff',
        pc: '#3f9b5f',
        arcade: '#0a84ff',
      }),
    }),
    sources: Object.freeze({
      enabledStores: Object.freeze([]),
      hiddenStores: Object.freeze([]),
      storeOrder: SUPPORTED_STORE_IDS,
      categoryPosition: 'right',
      homeTab: 'recent',
      mediaKeepExistingCovers: true,
      mediaPreferAnimatedCovers: false,
      recompLauncherPath: '',
    }),
    artworks: Object.freeze({
      activeSource: 'steamgriddb',
      preferAnimatedCovers: true,
      animatedCovers: 'hover',
      animatedCoverPerformance: 'performance',
      steamgriddbApiKey: '',
    }),
    accessibility: Object.freeze({
      profile: 'default',
      reduceMotion: false,
      highContrast: false,
    }),
    backup: Object.freeze({
      lastExportPath: '',
    }),
    survival: Object.freeze({
      enabled: false,
      hp: 100,
      maxHp: 100,
      categoryBonusCount: 0,
    }),
    easterEggs: Object.freeze({
      total: 3,
      discoveryResetVersion: EASTER_EGG_DISCOVERY_RESET_VERSION,
      discovered: Object.freeze({
        weegusSound: false,
        survival: false,
        weegusGame: false,
      }),
      weegusGame: Object.freeze({
        bestScore: 0,
      }),
    }),
    themePresets: Object.freeze({
      custom: Object.freeze([]),
    }),
    personalization: Object.freeze({
      defaultThemeResetVersion: '',
      defaultThemeResetAt: '',
    }),
  });

  const BUILTIN_THEME_PROFILES = Object.freeze({
    'weegus-dev': Object.freeze({
      id: 'weegus-dev',
      name: 'Weeegus Default',
      settings: Object.freeze({
        general: Object.freeze({
          radioVisualizerStyle: 'asymmetric',
          radioVisualizerColorMode: 'rainbow',
          radioControlsColorMode: 'custom',
          radioControlsCustomColor: '#000000',
        }),
        appearance: Object.freeze({ ...DEFAULT_SETTINGS.appearance, theme: 'weegus-dev' }),
        categories: DEFAULT_SETTINGS.categories,
        artworks: Object.freeze({
          activeSource: 'steamgriddb',
          animatedCovers: 'hover',
          animatedCoverPerformance: 'performance',
        }),
        accessibility: Object.freeze({
          profile: 'default',
          reduceMotion: false,
          highContrast: false,
        }),
      }),
      scales: Object.freeze({ appScale: 1.12, gameScale: 0.85 }),
    }),
    'weegus-classic': Object.freeze({
      id: 'weegus-classic',
      name: 'Weeegus Classic',
      settings: Object.freeze({
        general: Object.freeze({
          radioVisualizerStyle: 'center-peak',
          radioVisualizerColorMode: 'rainbow',
          radioControlsColorMode: 'classic',
          radioControlsCustomColor: '#6c63ff',
        }),
        appearance: Object.freeze({
          theme: 'weegus-classic',
          categoryBarStyle: 'segmented-glass',
          topbarStyle: 'integrated-glass',
          searchStyle: 'classic-round',
          uiButtonStyle: 'classic-glow',
          panelStyle: 'classic-glass',
          contextMenuStyle: 'classic-glass',
          scrollbarStyle: 'classic-glass',
          favoriteStyle: 'classic-halo',
          gameTitleStyle: 'classic-label',
          emptyStateStyle: 'clean-message',
          motionStyle: 'classic-smooth',
          libraryLayoutStyle: 'balanced-grid',
          gameCardStyle: 'classic-glass',
          gameArtworkStyle: 'classic-crop',
          gameHoverStyle: 'classic-glow',
          gameGlowStyle: 'classic-glow',
          launchAnimationStyle: 'progress-core',
          gameScreenBackground: 'cosmic-soft',
          accentColor: '#6c63ff',
          hoverColor: '#6c63ff',
          tabColor: '#6c63ff',
          hoverGlowStrength: 1,
          hoverGlowSpread: 1,
          showGameNames: true,
          cardSize: 'large',
        }),
        categories: Object.freeze({
          globalColor: '#6c63ff',
          homeIcon: 'home',
          colors: Object.freeze({}),
        }),
        artworks: Object.freeze({
          activeSource: 'steamgriddb',
          animatedCovers: 'hover',
          animatedCoverPerformance: 'performance',
        }),
        accessibility: Object.freeze({
          profile: 'default',
          reduceMotion: false,
          highContrast: false,
        }),
      }),
      scales: Object.freeze({ appScale: 1, gameScale: 1 }),
    }),
  });

  function builtinThemeProfile(value) {
    const id = normalizeChoice(value, BUILTIN_THEME_IDS, DEFAULT_SETTINGS.appearance.theme);
    return cloneJson(BUILTIN_THEME_PROFILES[id]);
  }

  function isPlainObject(value) {
    return Boolean(value && typeof value === 'object' && !Array.isArray(value));
  }

  function deepMerge(target, patch) {
    const output = isPlainObject(target) ? { ...target } : {};
    if (!isPlainObject(patch)) return output;
    Object.entries(patch).forEach(([key, value]) => {
      if (isPlainObject(value) && isPlainObject(output[key])) output[key] = deepMerge(output[key], value);
      else output[key] = value;
    });
    return output;
  }

  function normalizeHex(value, fallback = '#6c63ff') {
    const raw = String(value || '').trim();
    return /^#[0-9a-f]{6}$/i.test(raw) ? raw : fallback;
  }

  function normalizeChoice(value, allowed, fallback) {
    const raw = String(value || '').trim();
    return allowed.includes(raw) ? raw : fallback;
  }

  function normalizeHomeIcon(value) {
    let normalized = String(value || '').trim().toLowerCase();
  if (['home2', 'home-heart', 'pacman'].includes(normalized)) normalized = 'home';
  if (normalized === 'snail4') normalized = 'snail2';
  return normalizeChoice(normalized, ['arcade', 'arcade2', 'arcade3', 'butterfly', 'd-pad', 'favorites', 'gamepad', 'home', 'orbe', 'playstation', 'snail', 'snail2', 'snail3', 'snail-colored', 'star', 'sun-animated', 'switch', 'xbox'], DEFAULT_SETTINGS.categories.homeIcon);
  }

  function normalizeAccessibilityProfile(value) {
    const raw = String(value || 'default').trim().toLowerCase().replace(/_/g, '-');
    const aliases = {
      '': 'default',
      none: 'default',
      weeegus: 'default',
      colorblind: 'deuteranopia',
      daltonien: 'deuteranopia',
      deuteranomaly: 'deuteranopia',
      green: 'deuteranopia',
      protanomaly: 'protanopia',
      red: 'protanopia',
      tritanomaly: 'tritanopia',
      'blue-yellow': 'tritanopia',
      grey: 'achromatopsia',
      gray: 'achromatopsia',
      monochrome: 'achromatopsia',
      contrast: 'default',
      highcontrast: 'default',
      'high-contrast': 'default',
    };
    const normalized = aliases[raw] || raw;
    return normalizeChoice(normalized, ['default', 'deuteranopia', 'protanopia', 'tritanopia', 'achromatopsia'], DEFAULT_SETTINGS.accessibility.profile);
  }

  function normalizeLanguage(value) {
    const normalized = String(value || '').trim().replace(/_/g, '-');
    const lowered = normalized.toLowerCase();
    const canonical = lowered === 'pt-br' ? 'pt-BR' : lowered === 'zh-cn' ? 'zh-CN' : lowered;
    return normalizeChoice(canonical, ['auto', 'fr', 'en', 'es', 'de', 'pt-BR', 'it', 'pl', 'tr', 'ru', 'uk', 'cs', 'zh-CN', 'ja', 'ko'], DEFAULT_SETTINGS.general.language);
  }

  function normalizeOnboarding(value, missingStatus = 'completed') {
    const source = isPlainObject(value) ? value : {};
    const status = normalizeChoice(source.status, ['pending', 'active', 'completed', 'skipped'], missingStatus);
    const validSteps = ['settings', 'category', 'saveSettings', 'addGame', 'gameTarget', 'saveGame', 'complete'];
    return {
      guideVersion: Math.max(1, Math.round(Number(source.guideVersion) || 1)),
      status,
      currentStep: validSteps.includes(String(source.currentStep || '')) ? String(source.currentStep) : (status === 'pending' ? 'settings' : ''),
    };
  }

  function normalizeTheme(value) {
    return normalizeChoice(value, ['weegus-dev', 'weegus-classic'], DEFAULT_SETTINGS.appearance.theme);
  }
  function normalizeCategoryBarStyle(value) {
  return normalizeChoice(value, ['segmented-glass', 'soft-glass-dock', 'compact-pills', 'neon-rail', 'glass-glider', 'minimal-underline'], DEFAULT_SETTINGS.appearance.categoryBarStyle);
}


  function normalizeTopbarStyle(value) {
    return normalizeChoice(value, ['integrated-glass', 'neon-compact', 'clean-minimal', 'arcade-marquee', 'data-lattice', 'lunar-capsule', 'ghost-frame'], DEFAULT_SETTINGS.appearance.topbarStyle);
  }

  function normalizeSearchStyle(value) {
    return normalizeChoice(value, ['classic-round', 'wide-glow', 'minimal-line'], DEFAULT_SETTINGS.appearance.searchStyle);
  }

  function normalizeUiButtonStyle(value) {
    return normalizeChoice(value, ['classic-glow', 'soft-bubbles', 'clean-outline'], DEFAULT_SETTINGS.appearance.uiButtonStyle);
  }

  function normalizePanelStyle(value) {
    return normalizeChoice(value, ['classic-glass', 'soft-depth', 'clean-slate'], DEFAULT_SETTINGS.appearance.panelStyle);
  }

  function normalizeContextMenuStyle(value) {
    return normalizeChoice(value, ['classic-glass', 'soft-depth', 'clean-slate'], DEFAULT_SETTINGS.appearance.contextMenuStyle);
  }

  function normalizeScrollbarStyle(value) {
    return normalizeChoice(value, ['classic-glass', 'soft-glow', 'clean-thin'], DEFAULT_SETTINGS.appearance.scrollbarStyle);
  }

  function normalizeFavoriteStyle(value) {
    return normalizeChoice(value, ['classic-halo', 'fav-rose-glace', 'fav-sunset-heart', 'fav-gold-luxe', 'fav-emerald-orbit', 'fav-aqua-wave', 'fav-cyan-neon', 'fav-sapphire-shield', 'fav-violet-dream', 'fav-plasma-burst', 'fav-star-gold', 'fav-star-neon', 'fav-star-cosmic', 'fav-star-arcade', 'fav-star-ruby', 'fav-star-sunset', 'fav-star-lime', 'fav-star-aqua', 'fav-star-sapphire', 'fav-star-amethyst', 'fav-star-rose', 'fav-star-whitefire'], DEFAULT_SETTINGS.appearance.favoriteStyle);
  }

  function normalizeGameTitleStyle(value) {
    return normalizeChoice(value, ['classic-label', 'neon-caption', 'clean-meta'], DEFAULT_SETTINGS.appearance.gameTitleStyle);
  }

  function normalizeEmptyStateStyle(value) {
  return 'clean-message';
}

  function normalizeMotionStyle(value) {
    return normalizeChoice(value, ['classic-smooth', 'cinematic-soft', 'snappy-light'], DEFAULT_SETTINGS.appearance.motionStyle);
  }

  function normalizeLibraryLayoutStyle(value) {
    return normalizeChoice(value, ['balanced-grid', 'airy-showcase', 'dense-shelf'], DEFAULT_SETTINGS.appearance.libraryLayoutStyle);
  }

  function normalizeGameCardStyle(value) {
    return normalizeChoice(value, ['classic-glass', 'soft-cover', 'clean-poster'], DEFAULT_SETTINGS.appearance.gameCardStyle);
  }

  function normalizeGameArtworkStyle(value) {
    return normalizeChoice(value, ['classic-crop', 'full-artwork', 'framed-poster'], DEFAULT_SETTINGS.appearance.gameArtworkStyle);
  }

  function normalizeGameHoverStyle(value) {
    const raw = String(value || '').trim();
    if (raw === 'steam-art-glow' || raw === 'steam-art-glow-realtime') return 'classic-glow';
    return normalizeChoice(raw, ['classic-glow', 'minimal-focus', 'neon-border', 'holo-prism', 'holo-collector', 'holo-collector-adaptive'], DEFAULT_SETTINGS.appearance.gameHoverStyle);
  }

  function normalizeGameGlowStyle(value, legacyHoverStyle = '') {
    const raw = String(value || '').trim();
    if (raw === 'animated-glow') return 'classic-glow';
    const legacyValue = String(legacyHoverStyle || '').trim();
    const fallback = legacyValue === 'steam-art-glow' || legacyValue === 'steam-art-glow-realtime'
      ? legacyValue
      : DEFAULT_SETTINGS.appearance.gameGlowStyle;
    return normalizeChoice(raw, ['classic-glow', 'steam-art-glow', 'steam-art-glow-realtime'], fallback);
  }

  function normalizeLaunchAnimationStyle(value) {
    return normalizeChoice(value, ['dual-track-progress', 'progress-core', 'segmented-steps'], DEFAULT_SETTINGS.appearance.launchAnimationStyle);
  }

  function normalizeGameScreenBackground(value) {
    return normalizeChoice(value, ['cosmic-soft', 'deep-blue', 'nebula-violet', 'blue-circuit', 'void-stars', 'ruby-nebula', 'violet-depths', 'velvet-aurora', 'moon-mist', 'astral-lagoon', 'starlight-bloom', 'polar-dream'], DEFAULT_SETTINGS.appearance.gameScreenBackground);
  }

  function normalizeAnimatedCovers(value) {
    return normalizeChoice(value, ['disabled', 'hover', 'always'], DEFAULT_SETTINGS.artworks.animatedCovers);
  }

  function normalizeAnimatedCoverPerformance(value) {
    return normalizeChoice(value, ['balanced', 'performance', 'maximum'], DEFAULT_SETTINGS.artworks.animatedCoverPerformance);
  }

  function clampNumber(value, min, max, fallback) {
    const number = Number(value);
    if (!Number.isFinite(number)) return fallback;
    return Math.min(max, Math.max(min, number));
  }

  function normalizeGlowStrength(value) {
    return clampNumber(value, 0.55, 2.5, DEFAULT_SETTINGS.appearance.hoverGlowStrength);
  }

  function normalizeGlowSpread(value) {
    return clampNumber(value, 0.6, 2.5, DEFAULT_SETTINGS.appearance.hoverGlowSpread);
  }

  function normalizeSurvival(input, legacySource = {}) {
    return survivalRules?.normalize?.(input, legacySource) || {
      ...DEFAULT_SETTINGS.survival,
      ...(isPlainObject(input) ? input : {}),
      hp: 100,
      maxHp: 100,
    };
  }

  function normalizeCategoryColors(value) {
    const source = isPlainObject(value) ? value : {};
    return Object.fromEntries(Object.entries(source)
      .filter(([key]) => key !== 'favorites')
      .map(([key, color]) => [String(key), normalizeHex(color, DEFAULT_SETTINGS.categories.globalColor)]));
  }

  function normalizeEasterEggs(input, survival = {}) {
    const source = isPlainObject(input) ? input : {};
    const discovered = isPlainObject(source.discovered) ? source.discovered : {};
    const weegusGame = isPlainObject(source.weegusGame) ? source.weegusGame : {};
    const sourceTotal = Math.round(clampNumber(source.total, 3, 9999, DEFAULT_SETTINGS.easterEggs.total));
    const resetDiscoveries = String(source.discoveryResetVersion || '') !== EASTER_EGG_DISCOVERY_RESET_VERSION;
    return {
      ...source,
      total: Math.max(DEFAULT_SETTINGS.easterEggs.total, sourceTotal),
      discoveryResetVersion: EASTER_EGG_DISCOVERY_RESET_VERSION,
      discovered: {
        ...discovered,
        weegusSound: resetDiscoveries ? false : Boolean(discovered.weegusSound),
        survival: resetDiscoveries ? false : Boolean(discovered.survival),
        weegusGame: resetDiscoveries ? false : Boolean(discovered.weegusGame),
      },
      weegusGame: {
        ...weegusGame,
        bestScore: Math.max(0, Math.floor(clampNumber(weegusGame.bestScore, 0, 999999999, 0))),
      },
    };
  }


  function cloneJson(value) {
    if (value === undefined) return undefined;
    return JSON.parse(JSON.stringify(value));
  }

  function pickOwnProperties(source, keys) {
    const input = isPlainObject(source) ? source : {};
    return Object.fromEntries(keys
      .filter((key) => Object.prototype.hasOwnProperty.call(input, key))
      .map((key) => [key, cloneJson(input[key])]));
  }

  function withoutThemePresets(settings = {}) {
    const source = isPlainObject(settings) ? settings : {};
    const categories = isPlainObject(source.categories) ? source.categories : {};
    return {
      general: pickOwnProperties(source.general, PERSONALIZATION_GENERAL_KEYS),
      appearance: pickOwnProperties(source.appearance, PERSONALIZATION_APPEARANCE_KEYS),
      categories: {
        globalColor: normalizeHex(categories.globalColor, DEFAULT_SETTINGS.categories.globalColor),
        colors: normalizeCategoryColors(categories.colors),
      },
    };
  }

  function mergePresetCategoryColors(currentValue = {}, presetValue = {}, existingCategoryIds = [], capturedCategoryIds = []) {
    const current = isPlainObject(currentValue) ? currentValue : {};
    const preset = isPlainObject(presetValue) ? presetValue : {};
    const currentColors = normalizeCategoryColors(current.colors);
    const presetColors = normalizeCategoryColors(preset.colors);
    const existing = new Set((Array.isArray(existingCategoryIds) ? existingCategoryIds : [])
      .map((id) => String(id || '').trim())
      .filter((id) => id && id !== 'favorites'));
    const captured = (Array.isArray(capturedCategoryIds) && capturedCategoryIds.length > 0
      ? capturedCategoryIds
      : Object.keys(presetColors))
      .map((id) => String(id || '').trim())
      .filter((id) => id && id !== 'favorites');
    const colors = { ...currentColors };

    captured.forEach((id) => {
      if (!existing.has(id)) return;
      if (Object.prototype.hasOwnProperty.call(presetColors, id)) colors[id] = presetColors[id];
      else delete colors[id];
    });

    return {
      ...current,
      globalColor: normalizeHex(preset.globalColor, current.globalColor || DEFAULT_SETTINGS.categories.globalColor),
      colors,
    };
  }

  function getPresetSettings(preset = {}) {
    if (isPlainObject(preset.customization?.settings)) return preset.customization.settings;
    if (isPlainObject(preset.settings)) return preset.settings;
    return {};
  }

  function buildPresetCustomization(settingsPatch = {}, scales = {}, existingCustomization = {}) {
    const settings = withoutThemePresets(settingsPatch);
    const appearance = isPlainObject(settings.appearance) ? settings.appearance : {};
    const categories = isPlainObject(settings.categories) ? settings.categories : {};
    const artworks = isPlainObject(settings.artworks) ? settings.artworks : {};
    const accessibility = isPlainObject(settings.accessibility) ? settings.accessibility : {};

    return deepMerge(existingCustomization, {
      ...(isPlainObject(existingCustomization) ? existingCustomization : {}),
      scopeVersion: PRESET_SCOPE_VERSION,
      settings,
      scopes: {
        ...(isPlainObject(existingCustomization?.scopes) ? existingCustomization.scopes : {}),
        theme: {
          id: appearance.theme || DEFAULT_SETTINGS.appearance.theme,
        },
        gameScreen: {
          background: appearance.gameScreenBackground || DEFAULT_SETTINGS.appearance.gameScreenBackground,
        },
        categoryBar: {
          style: appearance.categoryBarStyle || DEFAULT_SETTINGS.appearance.categoryBarStyle,
          type: 'appearance-only',
          recreatesDeletedCategories: false,
          includes: [
            'dock',
            'buttons',
            'active-state',
            'hover-state',
            'drag-state',
            'locked-native-state',
            'future-category-bar-options',
          ],
        },
        topbar: {
          style: appearance.topbarStyle || DEFAULT_SETTINGS.appearance.topbarStyle,
          includes: [
            'brand-zone',
            'search-field-slot',
            'about-button',
            'settings-button',
            'window-controls-frame',
            'future-topbar-options',
          ],
        },
        search: {
          style: appearance.searchStyle || DEFAULT_SETTINGS.appearance.searchStyle,
          includes: [
            'closed-button',
            'open-field',
            'focus-state',
            'filled-state',
            'future-search-options',
          ],
        },
        uiButtons: {
          style: appearance.uiButtonStyle || DEFAULT_SETTINGS.appearance.uiButtonStyle,
          includes: [
            'topbar-action-buttons',
            'window-controls',
            'primary-buttons',
            'ghost-buttons',
            'add-game-button',
            'future-button-options',
          ],
        },
        panels: {
          style: appearance.panelStyle || DEFAULT_SETTINGS.appearance.panelStyle,
          includes: [
            'settings-dialog',
            'add-game-dialog',
            'about-dialog',
            'modal-backdrop',
            'settings-sections',
            'future-panel-options',
          ],
        },
        contextMenus: {
          style: appearance.contextMenuStyle || DEFAULT_SETTINGS.appearance.contextMenuStyle,
          includes: [
            'game-card-menu',
            'menu-items',
            'separator',
            'hover-state',
            'danger-state',
            'future-context-menu-options',
          ],
        },
        scrollbars: {
          style: appearance.scrollbarStyle || DEFAULT_SETTINGS.appearance.scrollbarStyle,
          includes: [
            'library-scrollbar',
            'settings-scrollbar',
            'category-bar-overflow-scrollbar',
            'panel-scrollbars',
            'future-scrollbar-options',
          ],
        },
        favorites: {
          style: appearance.favoriteStyle || DEFAULT_SETTINGS.appearance.favoriteStyle,
          includes: [
            'favorite-card-halo',
            'favorite-ring-overlay',
            'favorite-heart-button-on-state',
            'favorite-feedback-animation-hook',
            'future-favorite-options',
          ],
        },
        emptyStates: {
          style: appearance.emptyStateStyle || DEFAULT_SETTINGS.appearance.emptyStateStyle,
          includes: [
            'library-onboarding-panel',
            'compact-empty-message',
            'empty-orb',
            'search-no-result-state',
            'future-empty-state-options',
          ],
        },
        motion: {
          style: appearance.motionStyle || DEFAULT_SETTINGS.appearance.motionStyle,
          includes: [
            'global-easing',
            'card-intro',
            'hover-transitions',
            'modal-motion',
            'favorite-feedback',
            'future-motion-options',
          ],
        },
        libraryLayout: {
          style: appearance.libraryLayoutStyle || DEFAULT_SETTINGS.appearance.libraryLayoutStyle,
          includes: [
            'grid-density',
            'library-padding',
            'card-spacing',
            'content-breathing-room',
            'future-library-layout-options',
          ],
        },
        gameCards: {
          style: appearance.gameCardStyle || DEFAULT_SETTINGS.appearance.gameCardStyle,
          artworkStyle: appearance.gameArtworkStyle || DEFAULT_SETTINGS.appearance.gameArtworkStyle,
          titleStyle: appearance.gameTitleStyle || DEFAULT_SETTINGS.appearance.gameTitleStyle,
          hoverStyle: appearance.gameHoverStyle || DEFAULT_SETTINGS.appearance.gameHoverStyle,
          launchAnimationStyle: appearance.launchAnimationStyle || DEFAULT_SETTINGS.appearance.launchAnimationStyle,
          showGameNames: appearance.showGameNames !== false,
          cardSize: appearance.cardSize || DEFAULT_SETTINGS.appearance.cardSize,
        },
        colors: {
          ...(isPlainObject(existingCustomization?.scopes?.colors) ? existingCustomization.scopes.colors : {}),
          accentColor: appearance.accentColor || DEFAULT_SETTINGS.appearance.accentColor,
          hoverColor: appearance.hoverColor || appearance.accentColor || DEFAULT_SETTINGS.appearance.hoverColor,
          tabColor: appearance.tabColor || appearance.accentColor || DEFAULT_SETTINGS.appearance.tabColor,
          categoryGlobalColor: categories.globalColor || DEFAULT_SETTINGS.categories.globalColor,
          categoryColors: isPlainObject(categories.colors) ? { ...categories.colors } : {},
          categoryColorsOnly: true,
        },
        radio: {
          visualizerStyle: settings.general?.radioVisualizerStyle || DEFAULT_SETTINGS.general.radioVisualizerStyle,
          visualizerColorMode: settings.general?.radioVisualizerColorMode || DEFAULT_SETTINGS.general.radioVisualizerColorMode,
          controlsColorMode: settings.general?.radioControlsColorMode || DEFAULT_SETTINGS.general.radioControlsColorMode,
          controlsCustomColor: settings.general?.radioControlsCustomColor || DEFAULT_SETTINGS.general.radioControlsCustomColor,
        },
        effects: {
          gameGlowStyle: normalizeGameGlowStyle(appearance.gameGlowStyle, appearance.gameHoverStyle),
          hoverGlowStrength: Number.isFinite(Number(appearance.hoverGlowStrength)) ? Number(appearance.hoverGlowStrength) : DEFAULT_SETTINGS.appearance.hoverGlowStrength,
          hoverGlowSpread: Number.isFinite(Number(appearance.hoverGlowSpread)) ? Number(appearance.hoverGlowSpread) : DEFAULT_SETTINGS.appearance.hoverGlowSpread,
        },
        scales: normalizePresetScales(scales),
        artworks: {
          activeSource: artworks.activeSource || DEFAULT_SETTINGS.artworks.activeSource,
          animatedCovers: normalizeAnimatedCovers(artworks.animatedCovers),
          animatedCoverPerformance: normalizeAnimatedCoverPerformance(artworks.animatedCoverPerformance),
          supportedCoverFormats: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'webm'],
        },
        accessibility: {
          profile: accessibility.profile || DEFAULT_SETTINGS.accessibility.profile,
          reduceMotion: Boolean(accessibility.reduceMotion),
          highContrast: Boolean(accessibility.highContrast),
        },
      },
    });
  }

  function cleanPresetId(value, fallbackName, usedIds = new Set()) {
    const raw = String(value || '').trim().toLowerCase();
    const fallback = String(fallbackName || 'preset')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'preset';
    const base = (raw || fallback)
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '') || fallback;

    let id = base;
    if (!usedIds.has(id)) return id;

    let index = 2;
    while (usedIds.has(`${id}-${index}`)) index += 1;
    return `${id}-${index}`;
  }

  function normalizePresetScale(value, fallback = 1) {
    const number = Number(value);
    if (!Number.isFinite(number)) return fallback;
    return Math.min(2.5, Math.max(0.4, number));
  }

  function normalizePresetScales(value) {
    const source = isPlainObject(value) ? value : {};
    return {
      ...source,
      appScale: clampNumber(source.appScale, 0.82, 1.28, 1),
      gameScale: clampNumber(source.gameScale, 0.55, 1.95, 1),
    };
  }

  function normalizeCustomThemePresets(value) {
    const usedIds = new Set();
    const now = new Date().toISOString();

    return (Array.isArray(value) ? value : [])
      .filter((preset) => isPlainObject(preset))
      .map((preset) => {
        const name = String(preset.name || '').trim() || 'Preset Weeegus';
        const id = cleanPresetId(preset.id, name, usedIds);
        usedIds.add(id);
        const scales = normalizePresetScales(preset.scales);
        const settings = withoutThemePresets(getPresetSettings(preset));

        return {
          ...preset,
          id,
          name,
          scopeVersion: PRESET_SCOPE_VERSION,
          settings,
          customization: buildPresetCustomization(settings, scales, preset.customization),
          scales,
          createdAt: preset.createdAt || now,
          updatedAt: preset.updatedAt || preset.createdAt || now,
        };
      });
  }

  function normalizeThemePresets(value) {
    const source = isPlainObject(value) ? value : {};
    return {
      ...source,
      custom: normalizeCustomThemePresets(source.custom),
    };
  }

  function defaultCategoryColor(categoryId, fallback = DEFAULT_SETTINGS.categories.globalColor) {
    if (categoryId === 'favorites') return '#ff4b6e';
    return fallback;
  }

  function categorySettings(settings = {}) {
    const source = isPlainObject(settings) ? settings : {};
    const categories = isPlainObject(source.categories) ? source.categories : {};
    const appearance = isPlainObject(source.appearance) ? source.appearance : {};
    const globalColor = normalizeHex(categories.globalColor || appearance.tabColor || appearance.accentColor, DEFAULT_SETTINGS.categories.globalColor);
    const categoryColors = isPlainObject(categories.colors)
      ? categories.colors
      : DEFAULT_SETTINGS.categories.colors;
    return {
      ...categories,
      globalColor,
      homeIcon: normalizeHomeIcon(categories.homeIcon),
      colors: normalizeCategoryColors(categoryColors),
    };
  }

  function mergeSettings(settings = {}) {
    const source = isPlainObject(settings) ? settings : {};
    const general = isPlainObject(source.general) ? source.general : {};
    const updates = isPlainObject(source.updates) ? source.updates : {};
    const onboarding = isPlainObject(source.onboarding)
      ? source.onboarding
      : { guideVersion: 1, status: 'completed', currentStep: '' };
    const appearance = isPlainObject(source.appearance) ? source.appearance : {};
    const categories = categorySettings(source);
    const sources = isPlainObject(source.sources) ? source.sources : {};
    const artworks = isPlainObject(source.artworks) ? source.artworks : {};
    const accessibility = isPlainObject(source.accessibility) ? source.accessibility : {};
    const backup = isPlainObject(source.backup) ? source.backup : {};
    const survival = isPlainObject(source.survival) ? source.survival : {};
    const normalizedSurvival = normalizeSurvival(survival, source);
    const easterEggs = isPlainObject(source.easterEggs) ? source.easterEggs : {};
    const themePresets = isPlainObject(source.themePresets) ? source.themePresets : {};
    const personalization = isPlainObject(source.personalization) ? source.personalization : {};
    const rawAccessibilityProfile = String(accessibility.profile || DEFAULT_SETTINGS.accessibility.profile)
      .trim()
      .toLowerCase()
      .replace(/_/g, '-');
    const legacyHighContrastProfile = ['contrast', 'highcontrast', 'high-contrast'].includes(rawAccessibilityProfile);

    return {
      ...source,
      general: {
        ...DEFAULT_SETTINGS.general,
        ...general,
        language: normalizeLanguage(general.language),
        launchAtWindowsStartup: Boolean(general.launchAtWindowsStartup),
        steamInputBridgeAutoStart: general.steamInputBridgeAutoStart === true,
        steamInputBridgeConfirmMissingController: general.steamInputBridgeConfirmMissingController !== false,
        minimizeOnGameLaunch: Boolean(general.minimizeOnGameLaunch) && !Boolean(general.closeOnGameLaunch),
        closeOnGameLaunch: Boolean(general.closeOnGameLaunch),
        showRadioButton: Boolean(general.showRadioButton ?? DEFAULT_SETTINGS.general.showRadioButton),
        radioResumeOnStartup: Boolean(general.radioResumeOnStartup ?? DEFAULT_SETTINGS.general.radioResumeOnStartup),
        radioGameLaunchBehavior: normalizeChoice(general.radioGameLaunchBehavior, ['pause', 'mute', 'continue'], DEFAULT_SETTINGS.general.radioGameLaunchBehavior),
        radioResumeAfterGame: Boolean(general.radioResumeAfterGame ?? DEFAULT_SETTINGS.general.radioResumeAfterGame),
        radioAutoReconnect: Boolean(general.radioAutoReconnect ?? DEFAULT_SETTINGS.general.radioAutoReconnect),
        radioVisualizerStyle: normalizeChoice(general.radioVisualizerStyle, ['center-peak', 'asymmetric', 'waveform', 'mirror', 'pulse'], DEFAULT_SETTINGS.general.radioVisualizerStyle),
        radioVisualizerColorMode: normalizeChoice(general.radioVisualizerColorMode, ['rainbow', 'aurora', 'plasma', 'ocean', 'sunset'], DEFAULT_SETTINGS.general.radioVisualizerColorMode),
        radioControlsColorMode: normalizeChoice(
          general.radioControlsColorMode,
          ['classic', 'custom'],
          general.radioVisualizerColorMode === 'custom' ? 'custom' : DEFAULT_SETTINGS.general.radioControlsColorMode,
        ),
        radioControlsCustomColor: normalizeHex(
          general.radioControlsCustomColor ?? general.radioVisualizerCustomColor,
          DEFAULT_SETTINGS.general.radioControlsCustomColor,
        ),
      },
      updates: {
        ...DEFAULT_SETTINGS.updates,
        ...updates,
        channel: normalizeChoice(String(updates.channel || '').trim().toLowerCase(), ['stable', 'beta'], DEFAULT_SETTINGS.updates.channel),
      },
      onboarding: normalizeOnboarding(onboarding, 'completed'),
      appearance: {
        ...DEFAULT_SETTINGS.appearance,
        ...appearance,
        theme: normalizeTheme(appearance.theme),
        categoryBarStyle: normalizeCategoryBarStyle(appearance.categoryBarStyle),
        topbarStyle: normalizeTopbarStyle(appearance.topbarStyle),
        searchStyle: normalizeSearchStyle(appearance.searchStyle),
        uiButtonStyle: normalizeUiButtonStyle(appearance.uiButtonStyle),
        panelStyle: normalizePanelStyle(appearance.panelStyle),
        contextMenuStyle: normalizeContextMenuStyle(appearance.contextMenuStyle),
        scrollbarStyle: normalizeScrollbarStyle(appearance.scrollbarStyle),
        favoriteStyle: normalizeFavoriteStyle(appearance.favoriteStyle),
        gameTitleStyle: normalizeGameTitleStyle(appearance.gameTitleStyle),
        emptyStateStyle: normalizeEmptyStateStyle(appearance.emptyStateStyle),
        motionStyle: normalizeMotionStyle(appearance.motionStyle),
        libraryLayoutStyle: normalizeLibraryLayoutStyle(appearance.libraryLayoutStyle),
        gameCardStyle: normalizeGameCardStyle(appearance.gameCardStyle),
        gameArtworkStyle: normalizeGameArtworkStyle(appearance.gameArtworkStyle),
        gameHoverStyle: normalizeGameHoverStyle(appearance.gameHoverStyle),
        gameGlowStyle: normalizeGameGlowStyle(appearance.gameGlowStyle, appearance.gameHoverStyle),
        launchAnimationStyle: normalizeLaunchAnimationStyle(appearance.launchAnimationStyle),
        gameScreenBackground: normalizeGameScreenBackground(appearance.gameScreenBackground),
        accentColor: normalizeHex(appearance.accentColor, DEFAULT_SETTINGS.appearance.accentColor),
        hoverColor: normalizeHex(appearance.hoverColor || appearance.accentColor, DEFAULT_SETTINGS.appearance.hoverColor),
        tabColor: normalizeHex(appearance.tabColor || appearance.accentColor, DEFAULT_SETTINGS.appearance.tabColor),
        hoverGlowStrength: normalizeGlowStrength(appearance.hoverGlowStrength),
        hoverGlowSpread: normalizeGlowSpread(appearance.hoverGlowSpread),
        showGameNames: appearance.showGameNames !== false,
      },
      categories,
      sources: {
        ...DEFAULT_SETTINGS.sources,
        ...sources,
        enabledStores: Array.from(new Set((Array.isArray(sources.enabledStores) ? sources.enabledStores : DEFAULT_SETTINGS.sources.enabledStores)
          .map((value) => String(value || '').trim().toLowerCase())
          .filter((value) => SUPPORTED_STORE_IDS.includes(value)))),
        hiddenStores: Array.from(new Set((Array.isArray(sources.hiddenStores) ? sources.hiddenStores : DEFAULT_SETTINGS.sources.hiddenStores)
          .map((value) => String(value || '').trim().toLowerCase())
          .filter((value) => SUPPORTED_STORE_IDS.includes(value)))),
        storeOrder: (() => {
          const ordered = Array.from(new Set((Array.isArray(sources.storeOrder) ? sources.storeOrder : DEFAULT_SETTINGS.sources.storeOrder)
            .map((value) => String(value || '').trim().toLowerCase())
            .filter((value) => SUPPORTED_STORE_IDS.includes(value))));
          return [...ordered, ...SUPPORTED_STORE_IDS.filter((value) => !ordered.includes(value))];
        })(),
        categoryPosition: normalizeChoice(sources.categoryPosition, ['left', 'right'], DEFAULT_SETTINGS.sources.categoryPosition),
        homeTab: normalizeChoice(sources.homeTab, ['recent', 'launchers'], DEFAULT_SETTINGS.sources.homeTab),
        mediaKeepExistingCovers: Boolean(sources.mediaKeepExistingCovers ?? DEFAULT_SETTINGS.sources.mediaKeepExistingCovers),
        mediaPreferAnimatedCovers: Boolean(sources.mediaPreferAnimatedCovers ?? DEFAULT_SETTINGS.sources.mediaPreferAnimatedCovers),
        recompLauncherPath: String(sources.recompLauncherPath || '').trim().slice(0, 2048),
      },
      artworks: {
        ...DEFAULT_SETTINGS.artworks,
        ...artworks,
        activeSource: String(artworks.activeSource || DEFAULT_SETTINGS.artworks.activeSource),
        preferAnimatedCovers: Boolean(artworks.preferAnimatedCovers ?? DEFAULT_SETTINGS.artworks.preferAnimatedCovers),
        animatedCovers: normalizeAnimatedCovers(artworks.animatedCovers),
        animatedCoverPerformance: normalizeAnimatedCoverPerformance(artworks.animatedCoverPerformance),
        steamgriddbApiKey: String(artworks.steamgriddbApiKey || ''),
      },
      accessibility: {
        ...DEFAULT_SETTINGS.accessibility,
        ...accessibility,
        profile: normalizeAccessibilityProfile(accessibility.profile),
        reduceMotion: Boolean(accessibility.reduceMotion),
        highContrast: Boolean(accessibility.highContrast || legacyHighContrastProfile),
      },
      backup: {
        ...DEFAULT_SETTINGS.backup,
        ...backup,
        lastExportPath: String(backup.lastExportPath || ''),
      },
      survival: normalizedSurvival,
      easterEggs: normalizeEasterEggs(easterEggs, normalizedSurvival),
      themePresets: normalizeThemePresets(themePresets),
      personalization: {
        ...DEFAULT_SETTINGS.personalization,
        ...personalization,
        defaultThemeResetVersion: String(personalization.defaultThemeResetVersion || ''),
        defaultThemeResetAt: String(personalization.defaultThemeResetAt || ''),
      },
    };
  }


  function applyMandatoryDefaultThemeReset(settings = {}, options = {}) {
    const version = String(options.version || DEFAULT_THEME_RESET_VERSION);
    const appliedAt = String(options.appliedAt || new Date().toISOString());
    const current = mergeSettings(settings);
    const marker = isPlainObject(current.personalization) ? current.personalization : {};
    const currentVersion = String(marker.defaultThemeResetVersion || '');
    const currentAppliedAt = String(marker.defaultThemeResetAt || '');

    if (currentVersion === version && currentAppliedAt) {
      return {
        settings: current,
        applied: false,
        version,
        token: `${version}:${currentAppliedAt}`,
      };
    }

    const profile = builtinThemeProfile('weegus-dev');
    const next = cloneJson(current);
    const profileSettings = profile.settings || {};

    next.general = {
      ...(isPlainObject(next.general) ? next.general : {}),
      ...(isPlainObject(profileSettings.general) ? profileSettings.general : {}),
    };
    next.appearance = {
      ...(isPlainObject(next.appearance) ? next.appearance : {}),
      ...(isPlainObject(profileSettings.appearance) ? profileSettings.appearance : {}),
    };
    next.categories = {
      ...(isPlainObject(next.categories) ? next.categories : {}),
      ...(isPlainObject(profileSettings.categories) ? profileSettings.categories : {}),
      colors: cloneJson(profileSettings.categories?.colors || {}),
    };
    next.artworks = {
      ...(isPlainObject(next.artworks) ? next.artworks : {}),
      ...(isPlainObject(profileSettings.artworks) ? profileSettings.artworks : {}),
    };
    next.accessibility = {
      ...(isPlainObject(next.accessibility) ? next.accessibility : {}),
      ...(isPlainObject(profileSettings.accessibility) ? profileSettings.accessibility : {}),
    };
    next.personalization = {
      ...(isPlainObject(next.personalization) ? next.personalization : {}),
      defaultThemeResetVersion: version,
      defaultThemeResetAt: appliedAt,
    };

    return {
      settings: mergeSettings(next),
      applied: true,
      version,
      token: `${version}:${appliedAt}`,
    };
  }

  function mergeSettingsPatch(settings, patch) {
    const merged = deepMerge(settings, patch);
    if (isPlainObject(patch?.categories) && isPlainObject(patch.categories.colors)) {
      merged.categories = isPlainObject(merged.categories) ? merged.categories : {};
      merged.categories.colors = { ...patch.categories.colors };
    }
    return normalizeSettings(merged);
  }

  function createDefaultSettings() {
    return mergeSettings({
      onboarding: { ...DEFAULT_SETTINGS.onboarding },
    });
  }

  const normalizeSettings = mergeSettings;

  function getSettings(data) {
    return mergeSettings(data?.settings || {});
  }

  function getGeneral(data) {
    return getSettings(data).general;
  }

  function getUpdates(data) {
    return getSettings(data).updates;
  }

  function getAppearance(data) {
    return getSettings(data).appearance;
  }

  function getCategoriesSettings(data) {
    return getSettings(data).categories;
  }

  function getSources(data) {
    return getSettings(data).sources;
  }

  function getArtworks(data) {
    return getSettings(data).artworks;
  }

  function getAccessibility(data) {
    return getSettings(data).accessibility;
  }

  function getThemePresets(data) {
    return getSettings(data).themePresets;
  }

  function getSurvival(data) {
    return getSettings(data).survival;
  }


  return Object.freeze({
    SETTINGS_SECTIONS,
    PRESET_SCOPE_VERSION,
    EASTER_EGG_DISCOVERY_RESET_VERSION,
    DEFAULT_THEME_RESET_VERSION,
    PERSONALIZATION_GENERAL_KEYS,
    PERSONALIZATION_APPEARANCE_KEYS,
    SUPPORTED_STORE_IDS,
    BUILTIN_THEME_IDS,
    BUILTIN_THEME_PROFILES,
    builtinThemeProfile,
    DEFAULT_SETTINGS,
    isPlainObject,
    deepMerge,
    normalizeHex,
    normalizeChoice,
    normalizeHomeIcon,
    normalizeAccessibilityProfile,
    normalizeLanguage,
    normalizeOnboarding,
    normalizeTheme,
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
    normalizeGameCardStyle,
    normalizeGameArtworkStyle,
    normalizeGameHoverStyle,
    normalizeGameGlowStyle,
    normalizeLaunchAnimationStyle,
    normalizeGameScreenBackground,
    normalizeAnimatedCovers,
    normalizeAnimatedCoverPerformance,
    clampNumber,
    normalizeGlowStrength,
    normalizeGlowSpread,
    normalizeSurvival,
    normalizeCategoryColors,
    normalizeEasterEggs,
    cloneJson,
    withoutThemePresets,
    mergePresetCategoryColors,
    getPresetSettings,
    buildPresetCustomization,
    normalizePresetScales,
    normalizeCustomThemePresets,
    normalizeThemePresets,
    defaultCategoryColor,
    categorySettings,
    mergeSettings,
    normalizeSettings,
    mergeSettingsPatch,
    applyMandatoryDefaultThemeReset,
    createDefaultSettings,
    getSettings,
    getGeneral,
    getUpdates,
    getAppearance,
    getCategoriesSettings,
    getSources,
    getArtworks,
    getAccessibility,
    getThemePresets,
    getSurvival,
  });
}));
