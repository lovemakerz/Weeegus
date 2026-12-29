(function () {
  let lastAnimatedCoverMode = '';
  function fallbackSettings(data = {}) {
    const settings = data?.settings || {};
    const appearance = settings.appearance || {};
    const accessibility = settings.accessibility || {};
    const accentColor = appearance.accentColor || '#6c63ff';

    return {
      appearance: {
        theme: appearance.theme || 'weegus-dev',
        categoryBarStyle: appearance.categoryBarStyle || 'segmented-glass',
        topbarStyle: appearance.topbarStyle || 'neon-compact',
        searchStyle: appearance.searchStyle || 'wide-glow',
        uiButtonStyle: appearance.uiButtonStyle || 'classic-glow',
        panelStyle: appearance.panelStyle || 'classic-glass',
        contextMenuStyle: appearance.contextMenuStyle || 'soft-depth',
        scrollbarStyle: appearance.scrollbarStyle || 'soft-glow',
        favoriteStyle: appearance.favoriteStyle || 'classic-halo',
        gameTitleStyle: appearance.gameTitleStyle || 'classic-label',
        emptyStateStyle: 'clean-message',
        motionStyle: appearance.motionStyle || 'snappy-light',
        libraryLayoutStyle: appearance.libraryLayoutStyle || 'balanced-grid',
        gameCardStyle: appearance.gameCardStyle || 'soft-cover',
        gameArtworkStyle: appearance.gameArtworkStyle || 'classic-crop',
        gameHoverStyle: appearance.gameHoverStyle || 'holo-collector-adaptive',
        gameGlowStyle: appearance.gameGlowStyle || (['steam-art-glow', 'steam-art-glow-realtime'].includes(appearance.gameHoverStyle) ? appearance.gameHoverStyle : 'steam-art-glow-realtime'),
        launchAnimationStyle: appearance.launchAnimationStyle || 'progress-core',
        gameScreenBackground: appearance.gameScreenBackground || 'starlight-bloom',
        accentColor,
        hoverColor: appearance.hoverColor || accentColor,
        tabColor: appearance.tabColor || accentColor,
        hoverGlowStrength: Number.isFinite(Number(appearance.hoverGlowStrength)) ? Number(appearance.hoverGlowStrength) : 2.2,
        hoverGlowSpread: Number.isFinite(Number(appearance.hoverGlowSpread)) ? Number(appearance.hoverGlowSpread) : 0.9,
      },
      categories: {
        globalColor: settings.categories?.globalColor || '#8a2be2',
        colors: settings.categories?.colors || { all: '#6c63ff', pc: '#3f9b5f', arcade: '#0a84ff' },
      },
      artworks: {
        animatedCovers: settings.artworks?.animatedCovers || 'hover',
      },
      accessibility: {
        profile: normalizeAccessibilityProfile(accessibility.profile),
        reduceMotion: Boolean(accessibility.reduceMotion),
        highContrast: Boolean(accessibility.highContrast),
      },
    };
  }

  function getSettings(data = {}) {
    return window.WeeegusSettingsModel?.getSettings?.(data) || fallbackSettings(data);
  }

  function clamp(value, min, max) {
    const number = Number(value);
    if (!Number.isFinite(number)) return min;
    return Math.min(max, Math.max(min, number));
  }

  function percentage(base, strength, min = 2, max = 80) {
    return `${Math.round(clamp(base * strength, min, max) * 10) / 10}%`;
  }

  function size(base, spread, min = 12, max = 180) {
    const next = Math.round(clamp(base * spread, min, max));
    return `calc(${next}px * var(--app-scale))`;
  }

  function applyGlowStrength(strength, spread = 1) {
    const root = document.documentElement;
    const normalized = clamp(strength, 0.55, 2.5);
    const normalizedSpread = clamp(spread, 0.6, 2.5);

    root.style.setProperty('--game-hover-glow-strength', String(normalized));
    root.style.setProperty('--game-hover-glow-spread', String(normalizedSpread));
    root.style.setProperty('--game-hover-glow-bg', percentage(30, normalized, 8, 54));
    root.style.setProperty('--game-hover-glow-bg-secondary', percentage(34, normalized, 9, 58));
    root.style.setProperty('--game-hover-glow-border', percentage(24, normalized, 6, 42));
    root.style.setProperty('--game-hover-glow-card', percentage(22, normalized, 5, 48));
    root.style.setProperty('--game-hover-glow-card-wide', percentage(12, normalized, 3, 30));
    root.style.setProperty('--game-hover-glow-play', percentage(22, normalized, 5, 48));
    root.style.setProperty('--game-hover-glow-play-core', percentage(62, normalized, 16, 94));
    root.style.setProperty('--game-hover-glow-card-size', size(34, normalizedSpread, 18, 130));
    root.style.setProperty('--game-hover-glow-card-wide-size', size(58, normalizedSpread, 26, 180));
    root.style.setProperty('--game-hover-glow-play-size', size(24, normalizedSpread, 14, 120));
  }

  function normalizeAccessibilityProfile(value) {
    return window.WeeegusSettingsModel?.normalizeAccessibilityProfile?.(value) || String(value || 'default').replace(/_/g, '-');
  }

  const ACCESSIBILITY_PALETTES = Object.freeze({
    default: Object.freeze({}),
    deuteranopia: Object.freeze({
      bg: '#17181C',
      bgSoft: '#23242A',
      panel: 'rgba(36, 38, 45, .82)',
      panelSolid: '#24262D',
      panelHover: '#30323A',
      text: '#F7F7FA',
      muted: '#B9BBC6',
      muted2: '#8F93A4',
      border: 'rgba(90, 93, 104, .72)',
      accent: '#0072B2',
      accent2: '#56B4E9',
      success: '#0072B2',
      danger: '#E69F00',
      favorite: '#E69F00',
      category: '#0072B2',
      hover: '#56B4E9',
      warning: '#E69F00',
    }),
    protanopia: Object.freeze({
      bg: '#17181C',
      bgSoft: '#23242A',
      panel: 'rgba(36, 38, 45, .82)',
      panelSolid: '#24262D',
      panelHover: '#30323A',
      text: '#F7F7FA',
      muted: '#B9BBC6',
      muted2: '#8F93A4',
      border: 'rgba(90, 93, 104, .72)',
      accent: '#0072B2',
      accent2: '#56B4E9',
      success: '#0072B2',
      danger: '#F0B35A',
      favorite: '#F0B35A',
      category: '#0072B2',
      hover: '#56B4E9',
      warning: '#F0B35A',
    }),
    tritanopia: Object.freeze({
      bg: '#17181C',
      bgSoft: '#23242A',
      panel: 'rgba(36, 38, 45, .82)',
      panelSolid: '#24262D',
      panelHover: '#30323A',
      text: '#F7F7FA',
      muted: '#B9BBC6',
      muted2: '#8F93A4',
      border: 'rgba(90, 93, 104, .72)',
      accent: '#B85CFF',
      accent2: '#8F4FD6',
      success: '#32D296',
      danger: '#FF7A7A',
      favorite: '#FF7A7A',
      category: '#B85CFF',
      hover: '#FF7A7A',
      warning: '#FF7A7A',
    }),
    achromatopsia: Object.freeze({
      bg: '#101012',
      bgSoft: '#1D1D21',
      panel: 'rgba(36, 36, 40, .86)',
      panelSolid: '#242428',
      panelHover: '#323238',
      text: '#FFFFFF',
      muted: '#D0D0D8',
      muted2: '#AFAFB8',
      border: 'rgba(119, 119, 129, .78)',
      accent: '#F2F2F4',
      accent2: '#D5D5DA',
      success: '#E6E6EA',
      danger: '#BBBBB8',
      favorite: '#FFFFFF',
      category: '#F2F2F4',
      hover: '#FFFFFF',
      warning: '#D8D8DC',
    }),
    contrastOverlay: Object.freeze({
      bg: '#050507',
      bgSoft: '#111116',
      panel: 'rgba(24, 24, 31, .92)',
      panelSolid: '#18181F',
      panelHover: '#24242E',
      text: '#FFFFFF',
      muted: '#D7D7E0',
      muted2: '#BFC1CF',
      border: 'rgba(138, 138, 150, .82)',
      accent: '#00B7FF',
      accent2: '#008FE0',
      success: '#00B7FF',
      danger: '#FFD166',
      favorite: '#FFD166',
      category: '#00B7FF',
      hover: '#00E5FF',
      warning: '#FFD166',
    }),
  });

  const ACCESSIBILITY_VARIABLES = [
    '--accessibility-profile-accent',
    '--accessibility-profile-accent-2',
    '--accessibility-profile-favorite',
    '--accessibility-profile-warning',
  ];

  function clearAccessibilityPalette() {
    const root = document.documentElement;
    [
      '--bg', '--bg-soft', '--panel', '--panel-solid', '--panel-hover', '--text', '--muted', '--muted-2', '--border',
      '--accent', '--accent-2', '--success', '--danger', '--theme-bg', '--theme-bg-soft', '--theme-panel',
      '--theme-panel-solid', '--theme-text', '--theme-muted', '--theme-muted-2', '--theme-border', '--theme-accent',
      '--theme-accent-2', '--theme-danger', '--theme-success', '--theme-window-background', ...ACCESSIBILITY_VARIABLES,
    ].forEach((key) => root.style.removeProperty(key));
  }

  function applyAccessibilityPalette(profile, forceHighContrast = false, appearance = {}) {
    const normalized = normalizeAccessibilityProfile(profile);
    const basePalette = ACCESSIBILITY_PALETTES[normalized] || ACCESSIBILITY_PALETTES.default;
    const fallbackAccent = appearance.accentColor || '#6c63ff';
    const fallbackHover = appearance.hoverColor || fallbackAccent;
    const fallbackCategory = appearance.tabColor || fallbackAccent;
    const colorPalette = normalized === 'default'
      ? {
          accent: fallbackAccent,
          accent2: fallbackHover,
          success: '#58D68D',
          danger: '#FF6B81',
          favorite: '#FFD166',
          category: fallbackCategory,
          hover: fallbackHover,
          warning: '#FFD166',
        }
      : basePalette;
    const contrastStructure = ACCESSIBILITY_PALETTES.contrastOverlay;
    const palette = forceHighContrast
      ? {
          ...basePalette,
          bg: contrastStructure.bg,
          bgSoft: contrastStructure.bgSoft,
          panel: contrastStructure.panel,
          panelSolid: contrastStructure.panelSolid,
          panelHover: contrastStructure.panelHover,
          text: contrastStructure.text,
          muted: contrastStructure.muted,
          muted2: contrastStructure.muted2,
          border: contrastStructure.border,
          accent: colorPalette.accent,
          accent2: colorPalette.accent2,
          success: colorPalette.success,
          danger: colorPalette.danger,
          favorite: colorPalette.favorite,
          category: colorPalette.category,
          hover: colorPalette.hover,
          warning: colorPalette.warning,
        }
      : basePalette;
    document.body.dataset.accessibilityProfile = normalized;
    document.documentElement.dataset.accessibilityProfile = normalized;
    document.body.dataset.highContrast = forceHighContrast ? 'true' : 'false';
    document.documentElement.dataset.highContrast = forceHighContrast ? 'true' : 'false';
    clearAccessibilityPalette();
    if (normalized === 'default' && !forceHighContrast) return null;

    const root = document.documentElement;
    root.style.setProperty('--bg', palette.bg);
    root.style.setProperty('--bg-soft', palette.bgSoft);
    root.style.setProperty('--panel', palette.panel);
    root.style.setProperty('--panel-solid', palette.panelSolid);
    root.style.setProperty('--panel-hover', palette.panelHover);
    root.style.setProperty('--text', palette.text);
    root.style.setProperty('--muted', palette.muted);
    root.style.setProperty('--muted-2', palette.muted2);
    root.style.setProperty('--border', palette.border);
    root.style.setProperty('--accent', palette.accent);
    root.style.setProperty('--accent-2', palette.accent2);
    root.style.setProperty('--success', palette.success);
    root.style.setProperty('--danger', palette.danger);
    root.style.setProperty('--theme-bg', palette.bg);
    root.style.setProperty('--theme-bg-soft', palette.bgSoft);
    root.style.setProperty('--theme-panel', palette.panel);
    root.style.setProperty('--theme-panel-solid', palette.panelSolid);
    root.style.setProperty('--theme-text', palette.text);
    root.style.setProperty('--theme-muted', palette.muted);
    root.style.setProperty('--theme-muted-2', palette.muted2);
    root.style.setProperty('--theme-border', palette.border);
    root.style.setProperty('--theme-accent', palette.accent);
    root.style.setProperty('--theme-accent-2', palette.accent2);
    root.style.setProperty('--theme-danger', palette.danger);
    root.style.setProperty('--theme-success', palette.success);
    root.style.setProperty('--accessibility-profile-accent', palette.accent);
    root.style.setProperty('--accessibility-profile-accent-2', palette.accent2);
    root.style.setProperty('--accessibility-profile-favorite', palette.favorite);
    root.style.setProperty('--accessibility-profile-warning', palette.warning);
    root.style.setProperty('--settings-hover-color', palette.hover);
    root.style.setProperty('--settings-tab-color', palette.category);
    root.style.setProperty('--game-hover-color', palette.hover);
    root.style.setProperty('--category-settings-color', palette.category);
    root.style.setProperty('--theme-window-background', `
      radial-gradient(circle at 12% 10%, color-mix(in srgb, ${palette.accent} 20%, transparent), transparent 24rem),
      radial-gradient(circle at 84% 92%, color-mix(in srgb, ${palette.accent2} 16%, transparent), transparent 23rem),
      linear-gradient(145deg, ${palette.bg}, ${palette.bgSoft} 46%, ${palette.bg})
    `);
    return palette;
  }

  function applyCategoryColors(categorySettings = {}, fallback = '#6c63ff') {
    const globalColor = categorySettings.globalColor || fallback;
    const colors = categorySettings.colors || {};
    document.documentElement.style.setProperty('--category-settings-color', globalColor);
    document.querySelectorAll('.category-pill[data-category-id]').forEach((button) => {
      const id = button.dataset.categoryId;
      if (id === 'favorites') return;
      const color = colors[id] || globalColor;
      button.style.setProperty('--cat-color', color);
    });
  }

  function normalizeChoice(value, allowed, fallback) {
    const raw = String(value || '').trim();
    return allowed.includes(raw) ? raw : fallback;
  }

  function favoriteSymbols(style) {
    const normalized = String(style || '');
    return normalized.startsWith('fav-star-')
      ? { filled: '★', outline: '☆' }
      : { filled: '♥', outline: '♡' };
  }

  function applyFavoriteStyleSymbols(style) {
    const symbols = favoriteSymbols(style);
    document.querySelectorAll('.fav-button').forEach((button) => {
      button.textContent = symbols.filled;
    });
    document.querySelectorAll('.category-pill[data-category-id="favorites"] strong').forEach((label) => {
      label.textContent = symbols.filled;
    });
    document.querySelectorAll('.empty-state.compact-empty-state').forEach((state) => {
      const title = state.querySelector('h2');
      if (!title || !/Aucun favori/i.test(title.textContent || '')) return;
      const orb = state.querySelector('.empty-orb');
      if (orb) orb.textContent = symbols.outline;
      const text = state.querySelector('p');
      if (text) text.textContent = window.WeeegusI18n?.t?.('empty.favorites.text', { symbol: symbols.filled })
        || ('Cliquez ' + symbols.filled + ' sur une carte pour l’ajouter à vos favoris.');
    });
  }

  function applyThemeAttributes(appearance = {}) {
    const theme = normalizeChoice(appearance.theme, ['weegus-dev', 'weegus-classic'], 'weegus-dev');
    const categoryBarStyle = normalizeChoice(appearance.categoryBarStyle, ['segmented-glass', 'soft-glass-dock', 'compact-pills', 'neon-rail', 'glass-glider', 'minimal-underline'], 'segmented-glass');
    const topbarStyle = normalizeChoice(appearance.topbarStyle, ['integrated-glass', 'neon-compact', 'clean-minimal', 'arcade-marquee', 'data-lattice', 'lunar-capsule', 'ghost-frame'], 'neon-compact');
    const searchStyle = normalizeChoice(appearance.searchStyle, ['classic-round', 'wide-glow', 'minimal-line'], 'wide-glow');
    const uiButtonStyle = normalizeChoice(appearance.uiButtonStyle, ['classic-glow', 'soft-bubbles', 'clean-outline'], 'classic-glow');
    const panelStyle = normalizeChoice(appearance.panelStyle, ['classic-glass', 'soft-depth', 'clean-slate'], 'classic-glass');
    const contextMenuStyle = normalizeChoice(appearance.contextMenuStyle, ['classic-glass', 'soft-depth', 'clean-slate'], 'soft-depth');
    const scrollbarStyle = normalizeChoice(appearance.scrollbarStyle, ['classic-glass', 'soft-glow', 'clean-thin'], 'soft-glow');
    const favoriteStyle = normalizeChoice(appearance.favoriteStyle, ['classic-halo', 'fav-rose-glace', 'fav-sunset-heart', 'fav-gold-luxe', 'fav-emerald-orbit', 'fav-aqua-wave', 'fav-cyan-neon', 'fav-sapphire-shield', 'fav-violet-dream', 'fav-plasma-burst', 'fav-star-gold', 'fav-star-neon', 'fav-star-cosmic', 'fav-star-arcade', 'fav-star-ruby', 'fav-star-sunset', 'fav-star-lime', 'fav-star-aqua', 'fav-star-sapphire', 'fav-star-amethyst', 'fav-star-rose', 'fav-star-whitefire'], 'classic-halo');
    const gameTitleStyle = normalizeChoice(appearance.gameTitleStyle, ['classic-label', 'neon-caption', 'clean-meta'], 'classic-label');
    const emptyStateStyle = 'clean-message';
    const motionStyle = normalizeChoice(appearance.motionStyle, ['classic-smooth', 'cinematic-soft', 'snappy-light'], 'snappy-light');
    const libraryLayoutStyle = normalizeChoice(appearance.libraryLayoutStyle, ['balanced-grid', 'airy-showcase', 'dense-shelf'], 'balanced-grid');
    const gameCardStyle = normalizeChoice(appearance.gameCardStyle, ['classic-glass', 'soft-cover', 'clean-poster'], 'soft-cover');
    const gameArtworkStyle = normalizeChoice(appearance.gameArtworkStyle, ['classic-crop', 'full-artwork', 'framed-poster'], 'classic-crop');
    const gameHoverStyle = normalizeChoice(appearance.gameHoverStyle, ['classic-glow', 'minimal-focus', 'neon-border', 'holo-prism', 'holo-collector', 'holo-collector-adaptive'], 'holo-collector-adaptive');
    const gameGlowStyle = normalizeChoice(appearance.gameGlowStyle, ['classic-glow', 'steam-art-glow', 'steam-art-glow-realtime'], ['steam-art-glow', 'steam-art-glow-realtime'].includes(appearance.gameHoverStyle) ? appearance.gameHoverStyle : 'steam-art-glow-realtime');
    const launchAnimationStyle = normalizeChoice(appearance.launchAnimationStyle, ['dual-track-progress', 'progress-core', 'segmented-steps'], 'progress-core');
    const gameScreenBackground = normalizeChoice(appearance.gameScreenBackground, ['cosmic-soft', 'deep-blue', 'nebula-violet', 'blue-circuit', 'void-stars', 'ruby-nebula', 'violet-depths', 'velvet-aurora', 'moon-mist', 'astral-lagoon', 'starlight-bloom', 'polar-dream'], 'starlight-bloom');

    document.body.dataset.theme = theme;
    document.body.dataset.categoryBarStyle = categoryBarStyle;
    document.body.dataset.topbarStyle = topbarStyle;
    document.body.dataset.searchStyle = searchStyle;
    document.body.dataset.uiButtonStyle = uiButtonStyle;
    document.documentElement.dataset.uiButtonStyle = uiButtonStyle;
    document.body.dataset.panelStyle = panelStyle;
    document.body.dataset.contextMenuStyle = contextMenuStyle;
    document.body.dataset.scrollbarStyle = scrollbarStyle;
    document.documentElement.dataset.scrollbarStyle = scrollbarStyle;
    document.body.dataset.favoriteStyle = favoriteStyle;
    document.documentElement.dataset.favoriteStyle = favoriteStyle;
    document.body.dataset.gameTitleStyle = gameTitleStyle;
    document.documentElement.dataset.gameTitleStyle = gameTitleStyle;
    document.body.dataset.emptyStateStyle = emptyStateStyle;
    document.documentElement.dataset.emptyStateStyle = emptyStateStyle;
    document.body.dataset.motionStyle = motionStyle;
    document.documentElement.dataset.motionStyle = motionStyle;
    document.body.dataset.libraryLayoutStyle = libraryLayoutStyle;
    document.documentElement.dataset.libraryLayoutStyle = libraryLayoutStyle;
    document.body.dataset.gameCardStyle = gameCardStyle;
    document.body.dataset.gameArtworkStyle = gameArtworkStyle;
    document.documentElement.dataset.gameArtworkStyle = gameArtworkStyle;
    document.body.dataset.gameHoverStyle = gameHoverStyle;
    document.body.dataset.gameGlowStyle = gameGlowStyle;
    document.body.dataset.launchAnimationStyle = launchAnimationStyle;
    document.documentElement.dataset.launchAnimationStyle = launchAnimationStyle;
    document.body.dataset.gameScreenBackground = gameScreenBackground;
    document.documentElement.style.setProperty('--current-theme-id', theme);
    document.documentElement.style.setProperty('--current-category-bar-style', categoryBarStyle);
    document.documentElement.style.setProperty('--current-topbar-style', topbarStyle);
    document.documentElement.style.setProperty('--current-search-style', searchStyle);
    document.documentElement.style.setProperty('--current-ui-button-style', uiButtonStyle);
    document.documentElement.style.setProperty('--current-panel-style', panelStyle);
    document.documentElement.style.setProperty('--current-context-menu-style', contextMenuStyle);
    document.documentElement.style.setProperty('--current-scrollbar-style', scrollbarStyle);
    document.documentElement.style.setProperty('--current-favorite-style', favoriteStyle);
    document.documentElement.style.setProperty('--current-game-title-style', gameTitleStyle);
    document.documentElement.style.setProperty('--current-empty-state-style', emptyStateStyle);
    document.documentElement.style.setProperty('--current-motion-style', motionStyle);
    document.documentElement.style.setProperty('--current-library-layout-style', libraryLayoutStyle);
    document.documentElement.style.setProperty('--current-game-card-style', gameCardStyle);
    document.documentElement.style.setProperty('--current-game-artwork-style', gameArtworkStyle);
    document.documentElement.style.setProperty('--current-game-hover-style', gameHoverStyle);
    document.documentElement.style.setProperty('--current-game-glow-style', gameGlowStyle);
    document.documentElement.style.setProperty('--current-launch-animation-style', launchAnimationStyle);
    document.documentElement.style.setProperty('--current-game-screen-background', gameScreenBackground);
    applyFavoriteStyleSymbols(favoriteStyle);
  }

  function applyAnimatedCoverMode(settings = {}) {
    const mode = normalizeChoice(settings.artworks?.animatedCovers, ['disabled', 'hover', 'always'], 'hover');
    const previousMode = lastAnimatedCoverMode;
    lastAnimatedCoverMode = mode;
    document.documentElement.dataset.animatedCoverMode = mode;
    document.querySelectorAll?.('.card-cover.has-video-cover, .card-cover.has-animated-image-cover')?.forEach?.((cover) => {
      cover.dataset.coverAnimation = mode;
    });
    if (mode === previousMode) return mode;
    window.dispatchEvent?.(new CustomEvent('weegus:animated-cover-mode-change', {
      detail: { mode, previousMode },
    }));
    return mode;
  }

  function apply(data = {}) {
    const settings = getSettings(data);
    const appearance = settings.appearance || {};
    const categorySettings = settings.categories || {};
    const accessibility = settings.accessibility || {};
    const accent = appearance.accentColor || '#6c63ff';
    const hoverColor = appearance.hoverColor || accent;
    const categoryGlobal = categorySettings.globalColor || appearance.tabColor || accent;

    applyThemeAttributes(appearance);
    applyAnimatedCoverMode(settings);

    // V0.4.140 — La palette d’accessibilité nettoie les variables inline avant
    // d’appliquer un profil. Avec le profil « Par défaut », elle retourne null :
    // les couleurs personnalisées doivent donc être réappliquées après ce nettoyage.
    const profile = normalizeAccessibilityProfile(accessibility.profile);
    const effectivePalette = applyAccessibilityPalette(profile, Boolean(accessibility.highContrast), appearance);
    if (effectivePalette) {
      applyCategoryColors(categorySettings, effectivePalette.category);
    } else {
      const root = document.documentElement;
      root.style.setProperty('--accent', accent);
      root.style.setProperty('--accent-2', hoverColor);
      root.style.setProperty('--settings-hover-color', hoverColor);
      root.style.setProperty('--settings-tab-color', categoryGlobal);
      root.style.setProperty('--game-hover-color', hoverColor);
      applyCategoryColors(categorySettings, categoryGlobal);
    }
    applyGlowStrength(appearance.hoverGlowStrength ?? 1, appearance.hoverGlowSpread ?? 1);

    document.body.classList.toggle('reduce-motion', Boolean(accessibility.reduceMotion));
    document.body.classList.toggle('high-contrast-mode', Boolean(accessibility.highContrast));
  }

  window.WeeegusSettingsRuntime = {
    apply,
  };
}());
