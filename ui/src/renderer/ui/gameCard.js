(function () {
  const { escapeHtml, escapeCssValue } = window.WeeegusDom;
  const ANIMATED_COVER_POSTER_REVISION = 3;
  const ANIMATED_COVER_ANIMATION_REVISION = 2;

  function t(key, variables = {}) {
    return window.WeeegusI18n?.t?.(key, variables) || String(key || '');
  }

  function htmlT(key, variables = {}) {
    return escapeHtml(t(key, variables));
  }

  function artworkUrl(path, version = '') {
    const baseUrl = window.weegus.util.fileToUrl(path);
    if (!baseUrl || !version || String(baseUrl).startsWith('data:') || String(baseUrl).startsWith('blob:')) return baseUrl;
    try {
      const url = new URL(baseUrl);
      url.searchParams.set('weegus_media_v', String(version));
      return url.toString();
    } catch (_) {
      const separator = String(baseUrl).includes('?') ? '&' : '?';
      return `${baseUrl}${separator}weegus_media_v=${encodeURIComponent(String(version))}`;
    }
  }

  function artworkVersion(game, coverPath = '') {
    return [game?.id || '', game?.updatedAt || '', coverPath || ''].filter(Boolean).join('|');
  }

  function isAnimatedCoverPath(path) {
    return /\.webm$/i.test(String(path || '').split(/[?#]/)[0]);
  }

  function isLegacyAnimatedImageCoverPath(path) {
    const value = String(path || '').split(/[?#]/)[0];
    // GIF reste intrinsèquement animé. Pour WebP/APNG, le renderer ne doit
    // jamais se fier au nom "animated" : seul un enregistrement V3 validé par
    // le main process prouve que le contenu est réellement animé.
    return /\.gif$/i.test(value);
  }

  function animatedCoverRecord(game = {}, sourcePath = '') {
    const record = game?.artworks?.animatedCover && typeof game.artworks.animatedCover === 'object'
      ? game.artworks.animatedCover
      : {};
    const matches = Number(record.engineVersion) === 3
      && String(record.sourcePath || '') === String(sourcePath || '');
    return matches ? record : null;
  }

  function preparedAnimatedCover(game = {}, sourcePath = '') {
    const record = animatedCoverRecord(game, sourcePath);
    const ready = record?.status === 'ready'
      && Number(record.posterRevision || 0) === ANIMATED_COVER_POSTER_REVISION
      && Number(record.animationRevision || 0) === ANIMATED_COVER_ANIMATION_REVISION
      && Boolean(record.posterPath && record.animationPath);
    return ready ? record : null;
  }

  function normalizeAnimatedCoverMode(settings = {}) {
    const mode = String(settings.artworks?.animatedCovers || 'hover');
    return ['disabled', 'hover', 'always'].includes(mode) ? mode : 'hover';
  }

  function isExecutableIconFallbackPath(path = '') {
    return /(?:executable-icon(?:-hq|-native)?\.png)$/i.test(String(path || '').split(/[?#]/)[0]);
  }

  function uniqueArtworkFallbackUrls(game = {}, paths = []) {
    const urls = [];
    const seen = new Set();
    for (const path of paths) {
      const normalizedPath = String(path || '').trim();
      if (!normalizedPath) continue;
      const url = artworkUrl(normalizedPath, artworkVersion(game, normalizedPath));
      if (!url || seen.has(url)) continue;
      seen.add(url);
      urls.push(url);
    }
    return urls;
  }

  function favoriteSymbols(style) {
    const normalized = String(style || '');
    return normalized.startsWith('fav-star-')
      ? { filled: '★', outline: '☆' }
      : { filled: '♥', outline: '♡' };
  }

  function sourceBadgeLabel(game = {}) {
    if (game?.sourceBadge) return String(game.sourceBadge);
    const storeId = String(game?.source?.storeId || '').trim().toLowerCase();
    if (!storeId) return '';
    const keyByStore = {
      steam: 'sources.steam',
      heroic: 'sources.heroic',
      epic: 'sources.epic',
      gog: 'sources.gog',
      amazon: 'sources.amazon',
      ea: 'sources.ea',
      ubisoft: 'sources.ubisoft',
      battlenet: 'sources.battlenet',
      rockstar: 'sources.rockstar',
      riot: 'sources.riot',
      xbox: 'sources.xbox',
      itch: 'sources.itch',
    };
    return keyByStore[storeId] ? t(keyByStore[storeId]) : storeId.toUpperCase();
  }

  function cardTemplate({ game, index = 0, settings = {}, animateIntro = true, favoriteFeedback = false } = {}) {
    const directCoverPath = String(game?.artworks?.cover || '');
    const alternateCoverPath = String(game?.artworks?.coverFallback || '');
    const iconPath = String(game?.artworks?.icon || '');
    const alternateIconPath = String(game?.artworks?.iconFallback || '');
    const coverPath = directCoverPath || iconPath;
    const sourceUsesIconFallback = !directCoverPath && Boolean(iconPath);
    const sourceIsExecutableIconFallback = sourceUsesIconFallback && isExecutableIconFallbackPath(iconPath);
    const candidateAnimatedRecord = Boolean(directCoverPath) ? animatedCoverRecord(game, directCoverPath) : null;
    const sourceAnimatedCover = Boolean(directCoverPath) && isAnimatedCoverPath(directCoverPath);
    const sourceAnimatedImageCover = Boolean(directCoverPath)
      && !sourceAnimatedCover
      && (isLegacyAnimatedImageCoverPath(directCoverPath) || Boolean(candidateAnimatedRecord));
    const sourceIsAnimated = sourceAnimatedCover || sourceAnimatedImageCover;
    const animatedRecord = sourceIsAnimated ? candidateAnimatedRecord : null;
    const prepared = sourceIsAnimated ? preparedAnimatedCover(game, directCoverPath) : null;
    const preparedReady = Boolean(prepared);
    const posterPath = preparedReady
      ? String(prepared.posterPath || '')
      : String(animatedRecord?.posterPath || '');
    // Une ancienne GIF/WebP/WebM ne doit jamais être branchée directement dans le DOM.
    // Tant que V3 n'a pas produit sa vidéo optimisée, Weeegus affiche uniquement le
    // poster déjà disponible, puis l'icône du jeu en repli. Cela garantit zéro
    // décodeur legacy au repos et pendant une mise à jour.
    const staticDisplayPath = preparedReady
      ? ''
      : (sourceIsAnimated ? (posterPath || iconPath) : coverPath);
    const animationPath = preparedReady ? String(prepared.animationPath || '') : '';
    const displayUsesExecutableIconFallback = Boolean(staticDisplayPath && staticDisplayPath === iconPath && isExecutableIconFallbackPath(iconPath));
    const coverVersion = preparedReady
      ? [prepared.sourceHash || '', prepared.posterRevision || 0, prepared.animationRevision || 0, prepared.preparedAt || ''].join('|')
      : artworkVersion(game, staticDisplayPath || coverPath);
    const animationUrl = animationPath ? artworkUrl(animationPath, coverVersion) : '';
    const staticUrl = staticDisplayPath ? artworkUrl(staticDisplayPath, coverVersion) : '';
    const fallbackPaths = staticDisplayPath === directCoverPath
      ? [alternateCoverPath, iconPath, alternateIconPath]
      : (staticDisplayPath === iconPath ? [alternateIconPath] : [alternateCoverPath, iconPath, alternateIconPath]);
    const staticFallbackUrls = uniqueArtworkFallbackUrls(game, fallbackPaths)
      .filter((url) => url !== staticUrl)
      .slice(0, 3);
    const animatedCoverMode = normalizeAnimatedCoverMode(settings);
    const title = escapeHtml(game?.title);
    const target = escapeHtml(game?.launch?.target || '');
    const coverStyle = '';
    const coverCacheKey = preparedReady ? String(prepared.sourceHash || '') : '';
    const immediatePoster = posterPath ? artworkUrl(posterPath, coverVersion) : '';
    const initialMediaPriority = index < 16;
    const placeholder = preparedReady && immediatePoster
      ? `<img class="cover-media-placeholder" src="${escapeHtml(immediatePoster)}" alt="" crossorigin="anonymous" decoding="${initialMediaPriority ? 'sync' : 'async'}" loading="${initialMediaPriority ? 'eager' : 'lazy'}" fetchpriority="${initialMediaPriority ? 'high' : 'low'}" aria-hidden="true" />`
      : '';
    const coverImage = staticUrl
      ? `<img class="cover-image" src="${escapeHtml(staticUrl)}" ${staticFallbackUrls[0] ? `data-cover-fallback-src="${escapeHtml(staticFallbackUrls[0])}"` : ''} ${staticFallbackUrls[1] ? `data-cover-final-fallback-src="${escapeHtml(staticFallbackUrls[1])}"` : ''} ${staticFallbackUrls[2] ? `data-cover-last-fallback-src="${escapeHtml(staticFallbackUrls[2])}"` : ''} alt="" crossorigin="anonymous" decoding="async" loading="${initialMediaPriority ? 'eager' : 'lazy'}" fetchpriority="${initialMediaPriority ? 'high' : 'low'}" aria-hidden="true" />`
      : '';
    const performanceProfile = String(settings.artworks?.animatedCoverPerformance || 'performance');
    const eagerVideoLimit = performanceProfile === 'maximum' ? 6 : (performanceProfile === 'performance' ? 4 : 2);
    const eagerVideoSource = preparedReady && animatedCoverMode === 'always' && index < eagerVideoLimit;
    const coverVideo = animationUrl && preparedReady
      ? `${placeholder}<video class="cover-video" data-video-src="${escapeHtml(animationUrl)}" ${eagerVideoSource ? `src="${escapeHtml(animationUrl)}"` : ''} ${immediatePoster ? `poster="${escapeHtml(immediatePoster)}"` : ''} data-v3-eager="${eagerVideoSource ? 'true' : 'false'}" crossorigin="anonymous" muted loop playsinline preload="${eagerVideoSource ? 'auto' : 'none'}" aria-hidden="true"></video>`
      : '';
    const coverAnimatedImage = '';
    const isAnimatedCover = preparedReady;
    const isAnimatedImageCover = false;
    const isExecutableIconFallback = sourceIsExecutableIconFallback || displayUsesExecutableIconFallback;
    const cover = animationUrl || staticUrl;
    const launchLockKey = String(game?.launchLockKey || (game?.sourceKey ? `source:${game.sourceKey}` : `library:${game?.id || ''}`));
    const classes = ['game-card'];
    if (game?.favorite) classes.push('is-favorite');
    if (window.WeeegusLaunchGuard?.isLocked?.(launchLockKey)) classes.push('is-launching');
    if (!animateIntro) classes.push('no-intro');
    if (isExecutableIconFallback) classes.push('uses-executable-icon-fallback');
    if (favoriteFeedback) classes.push('favorite-feedback');
    if (settings.appearance?.showGameNames === false) classes.push('hide-game-name');
    const cardClasses = classes.join(' ');
    const favoriteStyle = settings.appearance?.favoriteStyle || 'classic-halo';
    const favoriteIcon = favoriteSymbols(favoriteStyle);
    const accessibleTitle = game?.title || t('game.card.gameFallback');
    const projectName = game?.recompProject && String(game.recompProject) !== String(accessibleTitle)
      ? String(game.recompProject) : '';
    const favoriteLabelKey = game?.favorite ? 'game.card.favorite.remove' : 'game.card.favorite.add';
    const sourceBadge = sourceBadgeLabel(game);

    return `
      <article class="${cardClasses}" style="--card-index: ${index}" data-game-id="${escapeHtml(game?.id)}" data-launch-lock-key="${escapeHtml(launchLockKey)}" data-cover-path="${escapeHtml(coverPath)}" data-cover-version="${escapeHtml(artworkVersion(game, coverPath))}" data-cover-cache-key="${escapeHtml(coverCacheKey)}" data-animated-cover-engine="${animatedRecord ? '3' : 'legacy'}" data-art-glow-state="idle">
        <div class="game-card-visual">
        <div class="card-favorite-aura" aria-hidden="true"></div>
        <div class="card-cover ${cover ? 'has-cover' : ''} ${isExecutableIconFallback ? 'has-executable-icon-fallback' : ''} ${isAnimatedCover ? 'has-video-cover' : ''} ${isAnimatedImageCover ? 'has-animated-image-cover' : ''}" ${coverStyle} data-cover-animation="${animatedCoverMode}" data-cover-placeholder-ready="${immediatePoster ? 'true' : 'false'}" data-video-hover="false" data-video-ready="false" data-video-frame-ready="false" data-video-poster-ready="false" data-video-error="false" data-image-hover="false" data-image-ready="false" data-image-error="false">
          <div class="cover-media-viewport" aria-hidden="true">
            ${coverImage}
            ${coverVideo}
            ${coverAnimatedImage}
          </div>
          ${sourceBadge ? `<span class="game-source-badge">${escapeHtml(sourceBadge)}</span>` : ''}
          <div class="favorite-ring"></div>
          <div class="cover-fallback" aria-hidden="true"></div>
          <div class="cover-gradient-band" aria-hidden="true"></div>
          <div class="card-holo-gradient" aria-hidden="true"></div>
          <div class="card-holo-sparkles" aria-hidden="true"></div>
          <div class="card-shine"></div>
          <div class="launch-overlay" aria-hidden="true"></div>
          <button class="fav-button ${game?.favorite ? 'on' : ''}" data-action="favorite" data-card-interactive="true" aria-label="${htmlT(favoriteLabelKey, { title: accessibleTitle })}" aria-pressed="${game?.favorite ? 'true' : 'false'}">${favoriteIcon.filled}</button>
          <button class="kebab" data-action="menu" data-card-interactive="true" title="${htmlT('game.card.options', { title: accessibleTitle })}" aria-label="${htmlT('game.card.options', { title: accessibleTitle })}">⋮</button>
        </div>
        <div class="card-body">
          <h3${projectName ? ` title="${escapeHtml(projectName)}"` : ''}>${title}</h3>
        </div>
        <p class="target-line">${target}</p>
        </div>
      </article>
    `;
  }

  function onboardingCardTemplate({ includeGuideButton = false } = {}) {
    return `
      <div class="onboarding-card" role="region" aria-label="${htmlT('onboarding.region')}">
        <p class="onboarding-kicker">${htmlT('onboarding.kicker')}</p>
        <h2>${htmlT('onboarding.title')}</h2>
        <p class="onboarding-subtitle">${htmlT('onboarding.subtitle')}</p>

        <div class="onboarding-steps">
          <div class="onboarding-step">
            <span class="onboarding-number">1</span>
            <span class="onboarding-icon setup" aria-hidden="true">
              <svg viewBox="0 0 24 24" focusable="false">
                <path d="M12 8.15a3.85 3.85 0 1 0 0 7.7 3.85 3.85 0 0 0 0-7.7Z"></path>
                <path d="M19.05 13.25a7.4 7.4 0 0 0 .04-2.47l1.65-1.28-1.78-3.08-1.95.78a7.65 7.65 0 0 0-2.1-1.22L14.62 3.9h-3.56l-.3 2.08a7.65 7.65 0 0 0-2.1 1.22l-1.95-.78L4.93 9.5l1.65 1.28a7.4 7.4 0 0 0 .04 2.47l-1.58 1.32 1.78 3.08 1.9-.82a7.7 7.7 0 0 0 2.06 1.18l.28 2.09h3.56l.28-2.09a7.7 7.7 0 0 0 2.06-1.18l1.9.82 1.78-3.08-1.58-1.32Z"></path>
              </svg>
            </span>
            <span class="onboarding-copy">
              <strong>${htmlT('onboarding.step1.title')}</strong>
              <small>${htmlT('onboarding.step1.text')}</small>
            </span>
          </div>
          <div class="onboarding-step">
            <span class="onboarding-number">2</span>
            <span class="onboarding-icon add" aria-hidden="true">
              <svg viewBox="0 0 24 24" focusable="false">
                <path d="M12 5v14M5 12h14"></path>
              </svg>
            </span>
            <span class="onboarding-copy">
              <strong>${htmlT('onboarding.step2.title')}</strong>
              <small>${htmlT('onboarding.step2.text')}</small>
            </span>
          </div>
        </div>
        ${includeGuideButton ? `<div class="onboarding-guide-actions"><button class="ghost-button" type="button" data-home-restart-guided-tour>${htmlT('guidedTour.restart.button')}</button></div>` : ''}
      </div>
    `;
  }

  function emptyStateTemplate({ hasLibraryGames = false, activeCategory = 'all', search = '' } = {}) {
    const favoriteStyle = document.body?.dataset?.favoriteStyle || document.documentElement?.dataset?.favoriteStyle || 'classic-halo';
    const favoriteIcon = favoriteSymbols(favoriteStyle);
    if (String(activeCategory || '').startsWith('source:')) {
      return {
        className: 'empty-state source-empty-state',
        html: `<div class="clean-empty-message"><h2>${htmlT('sources.emptyTitle')}</h2><p>${search ? htmlT('library.empty.search', { search }) : htmlT('sources.emptyText')}</p></div>`,
      };
    }
    if (!hasLibraryGames) {
      return {
        className: 'empty-state compact-empty-state',
        html: `<div class="clean-empty-message"><h2>${htmlT('empty.category.title')}</h2><p>${htmlT('empty.category.text')}</p></div>`,
      };
    }


    if (activeCategory === 'favorites') {
      return {
        className: 'empty-state compact-empty-state',
        html: `<div class="empty-orb subtle">${favoriteIcon.outline}</div><h2>${htmlT('empty.favorites.title')}</h2><p>${htmlT('empty.favorites.text', { symbol: favoriteIcon.filled })}</p>`,
      };
    }

    if (activeCategory === 'uncategorized') {
      return {
        className: 'empty-state compact-empty-state',
        html: `<div class="empty-orb subtle">✓</div><h2>${htmlT('empty.uncategorized.title')}</h2><p>${htmlT('empty.uncategorized.text')}</p>`,
      };
    }

    if (search) {
      return {
        className: 'empty-state compact-empty-state',
        html: `<div class="empty-orb subtle">⌕</div><h2>${htmlT('empty.search.title')}</h2><p>${htmlT('empty.search.text', { search })}</p>`,
      };
    }

    return {
      className: 'empty-state compact-empty-state',
      html: `<div class="empty-orb subtle">W</div><h2>${htmlT('empty.category.title')}</h2><p>${htmlT('empty.category.text')}</p>`,
    };
  }

  window.WeeegusGameCard = {
    cardTemplate,
    emptyStateTemplate,
    onboardingCardTemplate,
  };
}());
