(function () {
  function t(key, variables = {}) {
    return window.WeeegusI18n?.t?.(key, variables) || String(key || '');
  }

  function stopCardInteraction(event) {
    event.preventDefault?.();
    event.stopPropagation?.();
  }

  function isCardInteractiveTarget(target) {
    return Boolean(target?.closest?.('button, input, select, textarea, a, [data-card-interactive], [role="menuitem"]'));
  }

  const CARD_CONTROL_MIN_HIT_SIZE = 44;

  function expandedCardControlRect(control, card) {
    if (!control || !card || typeof control.getBoundingClientRect !== 'function') return null;
    const rect = control.getBoundingClientRect();
    const cover = card.querySelector?.('.card-cover');
    const boundary = cover?.getBoundingClientRect?.() || card.getBoundingClientRect?.();
    if (!boundary || !Number.isFinite(rect.left) || !Number.isFinite(rect.top)) return null;

    const action = String(control.dataset?.action || '');
    const width = Math.max(CARD_CONTROL_MIN_HIT_SIZE, rect.width || 0);
    const height = Math.max(CARD_CONTROL_MIN_HIT_SIZE, rect.height || 0);
    let left;
    let right;

    if (action === 'menu') {
      right = Math.min(boundary.right, rect.right);
      left = Math.max(boundary.left, right - width);
    } else {
      const centerX = rect.left + ((rect.width || 0) / 2);
      left = Math.max(boundary.left, centerX - (width / 2));
      right = Math.min(boundary.right, left + width);
      left = Math.max(boundary.left, right - width);
    }

    const centerY = rect.top + ((rect.height || 0) / 2);
    let top = Math.max(boundary.top, centerY - (height / 2));
    let bottom = Math.min(boundary.bottom, top + height);
    top = Math.max(boundary.top, bottom - height);

    return { left, top, right, bottom };
  }

  function expandedCardControlFromEvent(event, card) {
    const direct = event.target?.closest?.('[data-action="favorite"], [data-action="menu"]');
    if (direct) return direct;

    const x = Number(event.clientX);
    const y = Number(event.clientY);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;

    const controls = Array.from(card?.querySelectorAll?.('[data-action="favorite"], [data-action="menu"]') || []);
    return controls.find((control) => {
      const rect = expandedCardControlRect(control, card);
      return Boolean(rect && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom);
    }) || null;
  }

  function getCardFromEvent(event) {
    return event.target?.closest?.('.game-card') || null;
  }

  function create(options = {}) {
    let hasRenderedOnce = false;

    const {
      grid,
      empty,
      getGames,
      getAllGames,
      getState,
      getCategory,
      getViewTitle,
      getViewSubtitle,
      onLaunch,
      onFavorite,
      onCover,
      onMenu,
      onAction,
      decorateCard,
      getEmptyView,
      suppressHeaderUpdates = false,
    } = options;

    function cardFromTarget(target) {
      return target?.closest?.('.game-card') || null;
    }

    let coverObserver = null;
    let windowHasFocus = typeof document.hasFocus === 'function' ? document.hasFocus() : true;
    let animatedCoverRecoveryFrame = 0;
    const animatedCoverRecoveryTimers = new Set();
    let mediaWarmQueue = [];
    let mediaWarmTimer = 0;
    const MEDIA_WARM_BATCH_SIZE = 3;
    const MEDIA_WARM_BATCH_DELAY_MS = 24;
    const activeViewMediaScope = `active-view:${grid?.id || 'anonymous-grid'}`;
    const VIDEO_POSTER_MAX_WIDTH = 240;
    const VIDEO_POSTER_MAX_HEIGHT = 360;
    const VIDEO_WARM_TIMEOUT_MS = 500;
    const HOLO_HOVER_STYLE = 'holo-prism';
    const HOLO_HOVER_STYLE_COLLECTOR = 'holo-collector';
    const HOLO_HOVER_STYLE_COLLECTOR_ADAPTIVE = 'holo-collector-adaptive';
    const HOLO_HOVER_STYLES = new Set([HOLO_HOVER_STYLE, HOLO_HOVER_STYLE_COLLECTOR, HOLO_HOVER_STYLE_COLLECTOR_ADAPTIVE]);
    let holoPointerFrame = 0;
    let holoPointerCard = null;
    let holoPointerEvent = null;
    let cardCacheUseSequence = 0;
    let postRenderPrimeFrame = 0;
    let postRenderPrimeSecondFrame = 0;
    const cardNodeCache = new Map();
    const HOVER_INTENT_DELAY_MS = 80;
    const HOVER_RELEASE_GRACE_MS = 1400;
    let activeAnimatedCards = new Set();
    let activeHoverCard = null;
    let activeHoverTrigger = '';
    let hoverIntentCard = null;
    let hoverIntentTimer = 0;
    let hoverReleaseTimer = 0;

    function cardCacheKey(game = {}) {
      const sourceKey = String(game?.sourceKey || game?.source?.sourceKey || '').trim();
      if (sourceKey) return `source:${sourceKey}`;
      const libraryId = String(game?.libraryGameId || game?.id || '').trim();
      return `game:${libraryId}`;
    }

    function cardRenderSignature(game = {}, settings = {}) {
      const animated = game?.artworks?.animatedCover || {};
      return JSON.stringify([
        game?.id || '',
        game?.libraryGameId || '',
        game?.updatedAt || '',
        game?.title || '',
        game?.categoryId || '',
        Boolean(game?.favorite),
        game?.sourceBadge || '',
        game?.source?.storeId || '',
        game?.launch?.target || '',
        game?.launch?.args || '',
        game?.artworks?.cover || '',
        game?.artworks?.icon || '',
        animated?.engineVersion || 0,
        animated?.posterRevision || 0,
        animated?.animationRevision || 0,
        animated?.status || '',
        animated?.sourcePath || '',
        animated?.posterPath || '',
        animated?.animationPath || '',
        animated?.sourceHash || '',
        settings?.artworks?.animatedCovers || 'hover',
        settings?.artworks?.animatedCoverPerformance || 'performance',
        settings?.appearance?.favoriteStyle || 'classic-halo',
        settings?.appearance?.showGameNames !== false,
      ]);
    }

    function createCardNode(html = '') {
      const template = document.createElement('template');
      template.innerHTML = String(html || '').trim();
      return template.content?.firstElementChild || null;
    }

    function cardCacheLimit(settings = {}) {
      const profile = String(settings?.artworks?.animatedCoverPerformance || 'performance');
      if (profile === 'maximum') return 520;
      if (profile === 'balanced') return 96;
      return 240;
    }

    function parkCard(card) {
      if (!card) return;
      if (hoverIntentCard === card) clearHoverIntent();
      if (activeHoverCard === card) releaseActiveHoverCard({ immediate: true });
      clearAnimatedCoverTimers(card);
      window.WeeegusArtworkColorGlow?.stopDynamic?.(card);
      const cover = coverFromCard(card);
      if (cover) {
        cover.dataset.videoHover = 'false';
        cover.dataset.imageHover = 'false';
      }
      const video = videoFromCard(card);
      const image = animatedImageFromCard(card);
      // Une carte garée dans le cache DOM ne doit conserver aucun décodeur actif.
      // C'est particulièrement important pour GIF/WebP, qui continuent autrement
      // à tourner même lorsque leur nœud n'est plus affiché.
      if (video) detachVideoSource(video);
      if (image) detachAnimatedImageSource(image);
      card.classList.remove('favorite-feedback');
    }

    function destroyCachedCard(entry) {
      const card = entry?.card;
      if (!card) return;
      parkCard(card);
      const video = videoFromCard(card);
      const image = animatedImageFromCard(card);
      if (video) detachVideoSource(video);
      if (image) detachAnimatedImageSource(image);
      card.remove?.();
    }

    function trimCardNodeCache(settings = {}, activeKeys = new Set()) {
      const limit = cardCacheLimit(settings);
      if (cardNodeCache.size <= limit) return;
      const candidates = Array.from(cardNodeCache.entries())
        .filter(([key]) => !activeKeys.has(key))
        .sort((a, b) => Number(a[1]?.lastUsed || 0) - Number(b[1]?.lastUsed || 0));
      while (cardNodeCache.size > limit && candidates.length) {
        const [key, entry] = candidates.shift();
        cardNodeCache.delete(key);
        destroyCachedCard(entry);
      }
    }

    function getOrCreateCardNode({ game, index, settings, animateIntro, favoriteFeedback } = {}) {
      const key = cardCacheKey(game);
      const signature = cardRenderSignature(game, settings);
      const cached = cardNodeCache.get(key);
      let card = cached?.card || null;
      let reused = Boolean(card && cached.signature === signature);

      if (!reused) {
        if (cached) destroyCachedCard(cached);
        card = createCardNode(window.WeeegusGameCard.cardTemplate({
          game,
          index,
          category: getCategory?.(game.categoryId),
          settings,
          animateIntro,
          favoriteFeedback,
        }));
        if (!card) return { card: null, key, reused: false };
        cardNodeCache.set(key, {
          card,
          signature,
          lastUsed: ++cardCacheUseSequence,
        });
      } else {
        cached.lastUsed = ++cardCacheUseSequence;
        card.style.setProperty('--card-index', String(index));
        card.classList.toggle('no-intro', !animateIntro);
        card.classList.remove('favorite-feedback');
        const cover = coverFromCard(card);
        if (cover) {
          cover.dataset.videoHover = 'false';
          cover.dataset.imageHover = 'false';
        }
      }

      card.dataset.cardCacheKey = key;
      card.dataset.cardCacheReused = reused ? 'true' : 'false';
      return { card, key, reused };
    }

    function clearPostRenderMediaPrime() {
      if (postRenderPrimeFrame) window.cancelAnimationFrame?.(postRenderPrimeFrame);
      if (postRenderPrimeSecondFrame) window.cancelAnimationFrame?.(postRenderPrimeSecondFrame);
      postRenderPrimeFrame = 0;
      postRenderPrimeSecondFrame = 0;
    }

    function schedulePostRenderMediaPrime() {
      clearPostRenderMediaPrime();
      postRenderPrimeFrame = window.requestAnimationFrame?.(() => {
        postRenderPrimeFrame = 0;
        postRenderPrimeSecondFrame = window.requestAnimationFrame?.(() => {
          postRenderPrimeSecondFrame = 0;
          warmStaticAndAnimatedMedia();
        }) || 0;
      }) || 0;
    }

    // Références stables tant que la carte n'est pas reconstruite. Cela évite
    // plusieurs querySelector par carte, par survol et par cycle d'observation.
    function cachedQuery(card, prop, selector) {
      if (!card) return null;
      const cache = card.__weegusNodeRefs || (card.__weegusNodeRefs = {});
      if (prop in cache) {
        const hit = cache[prop];
        if (hit === null || card.contains?.(hit)) return hit;
      }
      const found = card.querySelector?.(selector) || null;
      cache[prop] = found;
      return found;
    }

    function videoFromCard(card) {
      return cachedQuery(card, 'video', '.cover-video');
    }

    function videoPosterFromCard(card) {
      return cachedQuery(card, 'videoPoster', '.cover-video-poster');
    }

    function animatedImageFromCard(card) {
      return cachedQuery(card, 'animatedImage', '.cover-animated-image');
    }

    function animatedPosterFromCard(card) {
      return cachedQuery(card, 'animatedPoster', '.cover-animated-poster');
    }

    function mediaPlaceholderFromCard(card) {
      return card?.querySelector?.('.cover-media-placeholder') || null;
    }

    function coverCacheKey(card) {
      return String(card?.dataset?.coverCacheKey || '');
    }

    function updateCachedPlaceholder(card, dataUrl = '') {
      if (!card || !dataUrl) return;
      const cover = coverFromCard(card);
      const viewport = card.querySelector?.('.cover-media-viewport');
      if (!cover || !viewport) return;
      let placeholder = mediaPlaceholderFromCard(card);
      if (!placeholder) {
        placeholder = document.createElement('img');
        placeholder.className = 'cover-media-placeholder';
        placeholder.alt = '';
        placeholder.setAttribute('aria-hidden', 'true');
        placeholder.decoding = 'async';
        viewport.prepend(placeholder);
      }
      if (placeholder.src !== dataUrl) placeholder.src = dataUrl;
      cover.dataset.coverPlaceholderReady = 'true';
      const video = videoFromCard(card);
      if (video && !video.getAttribute('poster')) video.setAttribute('poster', dataUrl);
    }

    function cachePosterCanvas(card, canvas) {
      const key = coverCacheKey(card);
      if (!key || !canvas) return;
      window.WeeegusAnimatedCoverCache?.putCanvas?.(key, canvas, (dataUrl) => updateCachedPlaceholder(card, dataUrl));
    }

    function coverFromCard(card) {
      return cachedQuery(card, 'cover', '.card-cover.has-video-cover, .card-cover.has-animated-image-cover');
    }

    function coverMode(card) {
      return coverFromCard(card)?.dataset?.coverAnimation || 'hover';
    }


    function clearHoverIntent() {
      if (hoverIntentTimer) window.clearTimeout(hoverIntentTimer);
      hoverIntentTimer = 0;
      hoverIntentCard = null;
    }

    function clearHoverRelease() {
      if (hoverReleaseTimer) window.clearTimeout(hoverReleaseTimer);
      hoverReleaseTimer = 0;
    }

    function hoverCardStillActive(card) {
      if (!card?.isConnected) return false;
      if (activeHoverTrigger === 'focus') return Boolean(card.contains?.(document.activeElement));
      return Boolean(card.matches?.(':hover'));
    }

    function releaseActiveHoverCard(options = {}) {
      const card = options.card || activeHoverCard;
      if (!card) {
        clearHoverRelease();
        activeHoverCard = null;
        activeHoverTrigger = '';
        return;
      }
      const cover = coverFromCard(card);
      if (cover) {
        cover.dataset.videoHover = 'false';
        cover.dataset.imageHover = 'false';
      }
      const video = videoFromCard(card);
      const image = animatedImageFromCard(card);
      video?.pause?.();
      if (image) detachAnimatedImageSource(image);
      clearHoverRelease();
      const immediate = options.immediate === true;
      const finish = () => {
        hoverReleaseTimer = 0;
        // pointerout/focusout est la source de vérité. Un retour réel sur la carte
        // repasse par activateHoverCard(), qui annule ce timer. Ne pas relire
        // :hover ici : Chromium peut conserver ce pseudo-état quelques frames
        // après un événement synthétique ou pendant une recomposition vidéo,
        // ce qui laisserait sinon le décodeur WebM attaché indéfiniment.
        if (activeHoverCard !== card) return;
        if (video) detachVideoSource(video);
        activeHoverCard = null;
        activeHoverTrigger = '';
      };
      if (immediate || !card.isConnected || !isCoverVisible(card) || !canPlayAnimatedCovers()) {
        finish();
        return;
      }
      // Le WebM reste attaché, mais strictement en pause et invisible, pendant une
      // courte grâce. Un retour immédiat sur la même carte ne recrée pas le décodeur.
      // Un changement de carte évince toujours ce décodeur : un seul est conservé.
      hoverReleaseTimer = window.setTimeout(finish, HOVER_RELEASE_GRACE_MS);
    }

    function activateHoverCard(card, options = {}) {
      clearHoverIntent();
      if (!card?.isConnected || coverMode(card) !== 'hover' || !isCoverVisible(card) || !canPlayAnimatedCovers()) return false;
      if (activeHoverCard && activeHoverCard !== card) releaseActiveHoverCard({ immediate: true });
      clearHoverRelease();
      activeHoverCard = card;
      activeHoverTrigger = options.trigger === 'focus' ? 'focus' : 'pointer';
      const cover = coverFromCard(card);
      if (!cover) return false;
      cover.dataset.videoHover = 'true';
      cover.dataset.imageHover = 'true';
      syncAnimatedCover(card);
      return true;
    }

    function scheduleHoverActivation(card, options = {}) {
      if (!card?.isConnected || coverMode(card) !== 'hover') return false;
      if (activeHoverCard === card) return activateHoverCard(card, options);
      clearHoverIntent();
      hoverIntentCard = card;
      const run = () => {
        hoverIntentTimer = 0;
        const candidate = hoverIntentCard;
        // pointerout annule systématiquement la file d'intention. Éviter ici un
        // matches(':hover') supplémentaire supprime un recalcul de style forcé et
        // rend le déclenchement fiable dans Chromium comme dans le harnais CDP.
        if (candidate && hoverIntentCard === candidate) activateHoverCard(candidate, options);
        hoverIntentCard = null;
      };
      if (options.immediate === true) run();
      else hoverIntentTimer = window.setTimeout(run, HOVER_INTENT_DELAY_MS);
      return true;
    }

    function scheduleHoverRelease(card) {
      if (!card) return;
      if (hoverIntentCard === card) clearHoverIntent();
      if (activeHoverCard !== card) {
        const cover = coverFromCard(card);
        if (cover) {
          cover.dataset.videoHover = 'false';
          cover.dataset.imageHover = 'false';
        }
        return;
      }
      releaseActiveHoverCard({ card, immediate: false });
    }

    function usesArtworkAdaptiveGlow() {
      return ['steam-art-glow', 'steam-art-glow-realtime'].includes(document.body?.dataset?.gameGlowStyle || '');
    }

    function currentHoloHoverStyle() {
      const style = document.body?.dataset?.gameHoverStyle || '';
      return HOLO_HOVER_STYLES.has(style) ? style : '';
    }

    function usesHoloPrismHover() {
      return Boolean(currentHoloHoverStyle());
    }

    function reduceHoloMotion() {
      return document.body?.classList?.contains('reduce-motion')
        || window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true;
    }

    function setHoloRestState(card) {
      if (!card) return;
      card.dataset.holoActive = 'false';
      card.style.setProperty('--holo-pointer-x', '50%');
      card.style.setProperty('--holo-pointer-y', '50%');
      card.style.setProperty('--holo-spectrum-x', '50%');
      card.style.setProperty('--holo-spectrum-y', '50%');
      card.style.setProperty('--holo-foil-x', '50%');
      card.style.setProperty('--holo-foil-y', '50%');
      card.style.setProperty('--holo-rotate-x', '0deg');
      card.style.setProperty('--holo-rotate-y', '0deg');
      card.style.setProperty(
        '--holo-intensity',
        currentHoloHoverStyle() === HOLO_HOVER_STYLE_COLLECTOR ? '0.75' : '0.44',
      );
      if (currentHoloHoverStyle() === HOLO_HOVER_STYLE_COLLECTOR_ADAPTIVE) {
        card.style.setProperty('--holo-intensity', '0.75');
      }
      card.__weegusHoloRect = null;
    }

    function cancelHoloPointerFrame() {
      if (holoPointerFrame) window.cancelAnimationFrame(holoPointerFrame);
      holoPointerFrame = 0;
      holoPointerEvent = null;
    }

    function deactivateHoloCard(card = holoPointerCard) {
      cancelHoloPointerFrame();
      if (card) setHoloRestState(card);
      if (holoPointerCard === card) holoPointerCard = null;
    }

    function activateHoloCard(card) {
      if (!card || !usesHoloPrismHover()) return;
      if (holoPointerCard && holoPointerCard !== card) deactivateHoloCard(holoPointerCard);
      holoPointerCard = card;
      card.__weegusHoloRect = card.getBoundingClientRect();
      if (reduceHoloMotion()) setHoloRestState(card);
      card.dataset.holoActive = 'true';
    }

    function applyHoloPointerFrame() {
      holoPointerFrame = 0;
      const card = holoPointerCard;
      const event = holoPointerEvent;
      holoPointerEvent = null;
      const holoStyle = currentHoloHoverStyle();
      if (!card?.isConnected || !event || !holoStyle) {
        deactivateHoloCard(card);
        return;
      }
      if (reduceHoloMotion()) {
        setHoloRestState(card);
        card.dataset.holoActive = 'true';
        return;
      }

      const rect = card.__weegusHoloRect || card.getBoundingClientRect();
      const width = Math.max(1, rect.width);
      const height = Math.max(1, rect.height);
      const x = Math.min(1, Math.max(0, (event.clientX - rect.left) / width));
      const y = Math.min(1, Math.max(0, (event.clientY - rect.top) / height));
      const xPercent = x * 100;
      const yPercent = y * 100;
      const isCollectorHolo = holoStyle === HOLO_HOVER_STYLE_COLLECTOR || holoStyle === HOLO_HOVER_STYLE_COLLECTOR_ADAPTIVE;
      let rotateX;
      let rotateY;
      let intensity;
      let spectrumX;
      let spectrumY;
      let foilX;
      let foilY;

      if (isCollectorHolo) {
        // Les styles 18 et 19 partagent désormais exactement la même cinématique.
        // Le style 19 ne diffère plus que par l’habillage arc-en-ciel CSS,
        // afin de garder toute la présence visuelle du 18 sans brûler les covers claires.
        const px = Math.abs(Math.floor(x * 100) - 100);
        const py = Math.abs(Math.floor(y * 100) - 100);
        const pa = (50 - px) + (50 - py);
        spectrumX = 50 + ((px - 50) / 1.5);
        spectrumY = 50 + ((py - 50) / 1.5);
        foilX = 50 + ((px - 50) / 7);
        foilY = 50 + ((py - 50) / 7);
        intensity = Math.min(1, (20 + (Math.abs(pa) * 1.5)) / 100);
        rotateX = ((spectrumY - 50) / 2) * -1;
        rotateY = ((spectrumX - 50) / 1.5) * 0.5;
      } else {
        const distance = Math.min(1, Math.hypot(x - 0.5, y - 0.5) * 1.42);
        rotateX = (0.5 - y) * 7;
        rotateY = (x - 0.5) * 9;
        intensity = 0.44 + (distance * 0.14);
        spectrumX = 38 + (x * 24);
        spectrumY = 42 + (y * 16);
        foilX = 47 + (x * 6);
        foilY = 47 + (y * 6);
      }

      card.style.setProperty('--holo-pointer-x', `${xPercent.toFixed(2)}%`);
      card.style.setProperty('--holo-pointer-y', `${yPercent.toFixed(2)}%`);
      card.style.setProperty('--holo-spectrum-x', `${spectrumX.toFixed(2)}%`);
      card.style.setProperty('--holo-spectrum-y', `${spectrumY.toFixed(2)}%`);
      card.style.setProperty('--holo-foil-x', `${foilX.toFixed(2)}%`);
      card.style.setProperty('--holo-foil-y', `${foilY.toFixed(2)}%`);
      card.style.setProperty('--holo-rotate-x', `${rotateX.toFixed(2)}deg`);
      card.style.setProperty('--holo-rotate-y', `${rotateY.toFixed(2)}deg`);
      card.style.setProperty('--holo-intensity', intensity.toFixed(3));
    }

    function scheduleHoloPointer(card, event) {
      if (!card || !usesHoloPrismHover()) return;
      if (holoPointerCard !== card) activateHoloCard(card);
      holoPointerEvent = { clientX: event.clientX, clientY: event.clientY };
      if (!holoPointerFrame) holoPointerFrame = window.requestAnimationFrame(applyHoloPointerFrame);
    }

    function prepareArtworkGlow(card, options = {}) {
      if (!usesArtworkAdaptiveGlow() || !card) return;
      window.WeeegusArtworkColorGlow?.scheduleEnsureCard?.(card, options);
    }

    function refreshWindowFocusState() {
      const visible = document.visibilityState !== 'hidden';
      if (!visible) {
        windowHasFocus = false;
        return false;
      }

      // Les boîtes de dialogue natives (confirm/prompt) peuvent émettre blur sans
      // toujours réémettre focus une fois fermées dans Electron. document.hasFocus()
      // est donc la source de vérité au moment où les médias doivent repartir.
      if (typeof document.hasFocus === 'function' && document.hasFocus()) {
        windowHasFocus = true;
      }
      return windowHasFocus;
    }

    function canPlayAnimatedCovers() {
      return refreshWindowFocusState();
    }

    function isCoverVisible(card) {
      const cover = coverFromCard(card);
      return !cover || cover.dataset.coverVisible === 'true';
    }

    function wantsHoverPlayback(card) {
      return coverFromCard(card)?.dataset?.videoHover === 'true';
    }

    function videoCover(video) {
      return video?.closest?.('.card-cover.has-video-cover') || null;
    }

    function cardFromVideo(video) {
      return video?.closest?.('.game-card') || null;
    }

    function resetVideoFrameReady(video) {
      if (!video) return;
      video.dataset.videoFrameToken = String((Number(video.dataset.videoFrameToken) || 0) + 1);
      if (video.__weegusFrameCallbackId && typeof video.cancelVideoFrameCallback === 'function') {
        try { video.cancelVideoFrameCallback(video.__weegusFrameCallbackId); } catch (_) { /* weeegus-benign: callback déjà consommé. */ }
      }
      video.__weegusFrameCallbackId = 0;
      const cover = videoCover(video);
      if (cover) cover.dataset.videoFrameReady = 'false';
    }

    function markVideoFrameReady(video, token = '') {
      if (!video?.isConnected) return false;
      if (token && video.dataset.videoFrameToken !== token) return false;
      const card = cardFromVideo(video);
      if (!card || !shouldKeepVideoRunning(card) || video.readyState < 2) return false;
      const cover = videoCover(video);
      if (!cover) return false;
      cover.dataset.videoFrameReady = 'true';
      return true;
    }

    function scheduleVideoFrameReveal(video, card = cardFromVideo(video)) {
      if (!video || !card || !shouldKeepVideoRunning(card)) return false;
      const cover = videoCover(video);
      if (!cover || cover.dataset.videoFrameReady === 'true') return true;
      if (video.__weegusFrameCallbackId) return true;
      const token = String((Number(video.dataset.videoFrameToken) || 0) + 1);
      video.dataset.videoFrameToken = token;
      if (typeof video.requestVideoFrameCallback === 'function') {
        video.__weegusFrameCallbackId = video.requestVideoFrameCallback(() => {
          video.__weegusFrameCallbackId = 0;
          markVideoFrameReady(video, token);
        });
        return true;
      }
      window.requestAnimationFrame?.(() => {
        window.requestAnimationFrame?.(() => markVideoFrameReady(video, token));
      });
      return true;
    }

    function markVideoState(video, state) {
      const cover = videoCover(video);
      if (!cover) return;
      if (state === 'ready') {
        cover.dataset.videoReady = 'true';
        cover.dataset.videoError = 'false';
        return;
      }
      if (state === 'error') {
        cover.dataset.videoReady = 'false';
        cover.dataset.videoError = 'true';
        cover.dataset.videoFrameReady = 'false';
        return;
      }
      cover.dataset.videoReady = 'false';
      cover.dataset.videoError = 'false';
      cover.dataset.videoFrameReady = 'false';
    }

    function markAnimatedImageState(image, state) {
      const cover = image?.closest?.('.card-cover.has-animated-image-cover') || null;
      if (!cover) return;
      if (state === 'ready') {
        cover.dataset.imageReady = 'true';
        cover.dataset.imageError = 'false';
        return;
      }
      if (state === 'error') {
        cover.dataset.imageReady = 'false';
        cover.dataset.imageError = 'true';
        return;
      }
      cover.dataset.imageReady = 'false';
      cover.dataset.imageError = 'false';
    }

    function captureAnimatedImagePoster(card, image) {
      const poster = animatedPosterFromCard(card);
      const cover = coverFromCard(card);
      if (!image || !poster || !cover || !image.complete || image.naturalWidth < 1) return false;
      const sourceWidth = image.naturalWidth || 1;
      const sourceHeight = image.naturalHeight || 1;
      const scale = Math.min(1, 360 / sourceWidth, 540 / sourceHeight);
      const width = Math.max(1, Math.round(sourceWidth * scale));
      const height = Math.max(1, Math.round(sourceHeight * scale));
      poster.width = width;
      poster.height = height;
      const context = poster.getContext('2d');
      if (!context) return false;
      try {
        context.drawImage(image, 0, 0, width, height);
      } catch (_) {
        return false;
      }
      cover.dataset.imagePosterLoading = 'false';
      cover.dataset.imagePosterReady = 'true';
      cachePosterCanvas(card, poster);
      prepareArtworkGlow(card, { force: true });
      if (coverMode(card) === 'hover' && !wantsHoverPlayback(card)) {
        window.requestAnimationFrame?.(() => detachAnimatedImageSource(image));
      }
      return true;
    }

    function ensureAnimatedImagePoster(card) {
      const image = animatedImageFromCard(card);
      const cover = coverFromCard(card);
      if (!image || !cover || cover.dataset.imagePosterReady === 'true') return;
      if (!ensureAnimatedImageSource(image)) return;
      cover.dataset.imagePosterLoading = 'true';
      if (image.complete && image.naturalWidth > 0) captureAnimatedImagePoster(card, image);
    }

    function shouldPrepareAnimatedImage(card) {
      if (!card || !canPlayAnimatedCovers() || !isCoverVisible(card)) return false;
      const mode = coverMode(card);
      if (mode === 'always') return true;
      // En mode Survol, aucun GIF/WebP legacy n'est décodé en arrière-plan.
      return mode === 'hover' && activeHoverCard === card && wantsHoverPlayback(card);
    }

    function ensureAnimatedImageSource(image) {
      if (!image || image.dataset.imageBroken === 'true') return false;
      if (image.getAttribute('src')) return true;
      const source = image.dataset.imageSrc || '';
      if (!source) return false;
      const token = String((Number(image.dataset.imageSourceToken) || 0) + 1);
      image.dataset.imageSourceToken = token;
      markAnimatedImageState(image, 'loading');
      const apply = (resolved = source) => {
        if (!image.isConnected || image.dataset.imageSourceToken !== token) return;
        const card = image.closest?.('.game-card');
        if (!shouldPrepareAnimatedImage(card)) return;
        image.setAttribute('src', resolved || source);
        const finalizeDecodedImage = () => {
          if (!image.isConnected || image.dataset.imageSourceToken !== token) return;
          if (!image.complete || image.naturalWidth < 1) return;
          markAnimatedImageState(image, 'ready');
          captureAnimatedImagePoster(card, image);
        };
        if (image.complete && image.naturalWidth > 0) finalizeDecodedImage();
        if (typeof image.decode === 'function') {
          Promise.resolve(image.decode())
            .then(finalizeDecodedImage)
            .catch(() => { /* weeegus-benign: l'événement load conserve le même repli. */ });
        }
      };
      const cached = window.WeeegusAnimatedCoverCache?.readyUrl?.(source) || '';
      // Ne jamais attendre la fin du remplissage du pool pour amorcer le décodeur
      // de la carte. Le fichier local commence immédiatement à se décoder ; si le
      // Blob RAM est déjà prêt, il est utilisé directement.
      apply(cached || source);
      if (!cached) {
        window.WeeegusAnimatedCoverCache?.whenReady?.(source, 'image')?.catch(() => {
          /* weeegus-benign: le média local est déjà attaché à la carte. */
        });
      }
      return true;
    }

    function detachAnimatedImageSource(image) {
      if (!image) return;
      image.dataset.imageSourceToken = String((Number(image.dataset.imageSourceToken) || 0) + 1);
      if (image.getAttribute('src')) image.removeAttribute('src');
      markAnimatedImageState(image, 'idle');
    }

    function clearVideoWarmTimer(card) {
      if (!card?.__weegusVideoWarmTimer) return;
      window.clearTimeout(card.__weegusVideoWarmTimer);
      card.__weegusVideoWarmTimer = null;
    }

    function clearAnimatedCoverTimers(card) {
      clearVideoWarmTimer(card);
      const video = videoFromCard(card);
      if (video) {
        video.dataset.videoWarmToken = String((Number(video.dataset.videoWarmToken) || 0) + 1);
        video.pause?.();
      }
    }

    function ensureVideoSource(video) {
      if (!video || video.dataset.videoBroken === 'true') return false;
      if (video.getAttribute('src')) return true;
      const source = video.dataset.videoSrc || '';
      if (!source) return false;
      const card = cardFromVideo(video);
      if (coverMode(card) === 'disabled') return false;
      const token = String((Number(video.dataset.videoSourceToken) || 0) + 1);
      video.dataset.videoSourceToken = token;
      resetVideoFrameReady(video);
      markVideoState(video, 'loading');
      const apply = (resolved = source) => {
        if (!video.isConnected || video.dataset.videoSourceToken !== token || coverMode(cardFromVideo(video)) === 'disabled') return;
        video.muted = true;
        video.loop = true;
        video.playsInline = true;
        video.setAttribute('loop', '');
        video.setAttribute('src', resolved || source);
        try { video.load?.(); } catch (_) { /* weeegus-benign: API média best-effort; la carte conserve son poster statique. */ }
      };
      const cached = window.WeeegusAnimatedCoverCache?.readyUrl?.(source) || '';
      // Même règle que pour les GIF/WebP : la carte ne doit pas attendre le pool
      // pour commencer son amorçage. Cela supprime le délai du premier survol.
      apply(cached || source);
      if (!cached) {
        window.WeeegusAnimatedCoverCache?.whenReady?.(source, 'video')?.catch(() => {
          /* weeegus-benign: la vidéo locale est déjà attachée à la carte. */
        });
      }
      return true;
    }

    function detachVideoSource(video) {
      if (!video) return;
      video.dataset.videoSourceToken = String((Number(video.dataset.videoSourceToken) || 0) + 1);
      resetVideoFrameReady(video);
      video.pause?.();
      if (video.getAttribute('src')) {
        video.removeAttribute('src');
        try { video.load?.(); } catch (_) { /* weeegus-benign: API média best-effort; la carte conserve son poster statique. */ }
      }
      video.dataset.videoWarming = 'false';
      video.dataset.videoWarmed = 'false';
      markVideoState(video, 'idle');
    }

    function captureVideoPoster(video) {
      const card = cardFromVideo(video);
      const poster = videoPosterFromCard(card);
      const cover = videoCover(video);
      if (!card || !poster || !cover || cover.dataset.videoPosterReady === 'true') return true;
      if (video.videoWidth < 1 || video.videoHeight < 1 || video.readyState < 2) return false;

      const scale = Math.min(
        1,
        VIDEO_POSTER_MAX_WIDTH / video.videoWidth,
        VIDEO_POSTER_MAX_HEIGHT / video.videoHeight,
      );
      const width = Math.max(1, Math.round(video.videoWidth * scale));
      const height = Math.max(1, Math.round(video.videoHeight * scale));
      poster.width = width;
      poster.height = height;
      const context = poster.getContext('2d');
      if (!context) return false;
      try {
        context.drawImage(video, 0, 0, width, height);
      } catch (_) {
        return false;
      }
      cover.dataset.videoPosterReady = 'true';
      cachePosterCanvas(card, poster);
      return true;
    }

    function shouldKeepVideoRunning(card) {
      if (!canPlayAnimatedCovers() || !isCoverVisible(card)) return false;
      const mode = coverMode(card);
      return mode === 'always' || (mode === 'hover' && wantsHoverPlayback(card));
    }

    function syncVideoPlayback(video, card = cardFromVideo(video)) {
      if (!video || !card) return;
      if (!shouldKeepVideoRunning(card)) {
        video.pause?.();
        return;
      }
      try {
        video.muted = true;
        video.loop = true;
        video.playsInline = true;
        video.setAttribute('loop', '');
        video.playbackRate = 1;
        const duration = Number(video.duration || 0);
        if (video.ended || (Number.isFinite(duration) && duration > 0 && Number(video.currentTime || 0) >= duration - 0.035)) {
          video.currentTime = 0;
        }
      } catch (_) { /* weeegus-benign: API média best-effort; la carte conserve son poster statique. */ }
      if (!video.paused && !video.ended) {
        scheduleVideoFrameReveal(video, card);
        return;
      }
      const result = video.play?.();
      scheduleVideoFrameReveal(video, card);
      if (result?.catch) result.catch(() => { /* weeegus-benign: la lecture automatique peut être refusée; le poster reste visible. */ });
    }

    function restartVideoLoop(video) {
      const card = cardFromVideo(video);
      if (!video || !card || !shouldKeepVideoRunning(card)) return false;
      try {
        video.loop = true;
        video.setAttribute('loop', '');
        video.currentTime = 0;
      } catch (_) { /* weeegus-benign: le navigateur peut verrouiller currentTime pendant un changement de source. */ }
      const result = video.play?.();
      if (result?.catch) result.catch(() => { /* weeegus-benign: la prochaine resynchronisation retentera la boucle. */ });
      return true;
    }

    function finishVideoWarm(video, token) {
      if (!video?.isConnected || video.dataset.videoWarmToken !== token || video.dataset.videoBroken === 'true') return;
      const card = cardFromVideo(video);
      clearVideoWarmTimer(card);
      captureVideoPoster(video);
      video.dataset.videoWarming = 'false';
      video.dataset.videoWarmed = 'true';
      markVideoState(video, 'ready');
      syncVideoPlayback(video, card);
      prepareArtworkGlow(card, { force: true });
      if (coverMode(card) === 'hover' && !wantsHoverPlayback(card)
        && !(activeHoverCard === card && Boolean(hoverReleaseTimer))) {
        window.requestAnimationFrame?.(() => detachVideoSource(video));
      }
    }

    function warmVideo(video) {
      if (!video || video.dataset.videoBroken === 'true') return false;
      if (video.dataset.videoWarmed === 'true' || video.dataset.videoWarming === 'true') return true;
      if (video.readyState < 2 || video.videoWidth < 1 || video.videoHeight < 1) return false;

      const card = cardFromVideo(video);
      video.dataset.videoWarming = 'true';
      const token = String((Number(video.dataset.videoWarmToken) || 0) + 1);
      video.dataset.videoWarmToken = token;
      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        finishVideoWarm(video, token);
      };
      const finishPausedPrime = () => {
        if (!video?.isConnected || video.dataset.videoWarmToken !== token) return;
        try {
          // loadeddata garantit déjà qu'une frame est décodée. En mode Survol,
          // ne jamais appeler play() en arrière-plan : sous Windows la surface
          // vidéo peut rester composée au-dessus du poster malgré opacity: 0.
          video.pause?.();
          if (Number(video.currentTime || 0) > 0.001) video.currentTime = 0;
        } catch (_) { /* weeegus-benign: le poster permanent reste la source visuelle. */ }
        video.dataset.videoDecoderPrimed = 'true';
        finish();
      };

      clearVideoWarmTimer(card);
      if (card) card.__weegusVideoWarmTimer = window.setTimeout(finish, VIDEO_WARM_TIMEOUT_MS);

      if (coverMode(card) === 'always') {
        window.requestAnimationFrame(finish);
        return true;
      }

      video.muted = true;
      video.loop = true;
      video.playsInline = true;
      video.pause?.();
      window.requestAnimationFrame(finishPausedPrime);
      return true;
    }

    function clearMediaWarmQueue() {
      if (mediaWarmTimer) window.clearTimeout(mediaWarmTimer);
      mediaWarmTimer = 0;
      mediaWarmQueue.forEach((card) => {
        if (card?.dataset) delete card.dataset.mediaWarmQueued;
      });
      mediaWarmQueue = [];
    }

    function processMediaWarmQueue() {
      mediaWarmTimer = 0;
      const batch = mediaWarmQueue.splice(0, MEDIA_WARM_BATCH_SIZE);
      batch.forEach((card) => {
        if (card?.dataset) delete card.dataset.mediaWarmQueued;
        if (!card?.isConnected || !isCoverVisible(card)) return;
        const video = videoFromCard(card);
        if (video && shouldWarmVideo(card)) {
          ensureVideoSource(video);
          if (video.readyState >= 2) warmVideo(video);
          if (video.getAttribute('src')) syncVideoPlayback(video, card);
        }
        const image = animatedImageFromCard(card);
        if (image && shouldPrepareAnimatedImage(card)) ensureAnimatedImagePoster(card);
      });
      if (mediaWarmQueue.length) mediaWarmTimer = window.setTimeout(processMediaWarmQueue, MEDIA_WARM_BATCH_DELAY_MS);
    }

    function enqueueMediaWarm(card) {
      if (!card?.isConnected || card.dataset.mediaWarmQueued === 'true') return;
      card.dataset.mediaWarmQueued = 'true';
      mediaWarmQueue.push(card);
      if (!mediaWarmTimer) mediaWarmTimer = window.setTimeout(processMediaWarmQueue, 0);
    }

    function shouldWarmVideo(card) {
      const cover = coverFromCard(card);
      if (!cover || cover.dataset.videoError === 'true' || !isCoverVisible(card)) return false;
      const mode = coverMode(card);
      if (mode === 'always') return true;
      // Mode Survol strict : seul le média de la carte réellement activée est amorcé.
      return mode === 'hover' && activeHoverCard === card && wantsHoverPlayback(card);
    }

    function syncAnimatedCover(card) {
      const cover = coverFromCard(card);
      const video = videoFromCard(card);
      const image = animatedImageFromCard(card);
      const mode = coverMode(card);
      const visible = isCoverVisible(card);
      if (video) {
        const hoverPlaying = mode === 'hover' && activeHoverCard === card && wantsHoverPlayback(card);
        const hoverGrace = mode === 'hover'
          && activeHoverCard === card
          && Boolean(hoverReleaseTimer)
          && Boolean(video.getAttribute('src'));
        const shouldAttach = visible && canPlayAnimatedCovers()
          && (mode === 'always' || hoverPlaying || hoverGrace);
        if (!shouldAttach) {
          detachVideoSource(video);
        } else if (!video.getAttribute('src')) {
          ensureVideoSource(video);
        } else {
          if (video.readyState >= 2 && !hoverGrace) warmVideo(video);
          syncVideoPlayback(video, card);
        }
      }

      if (image) {
        const shouldAttach = visible && canPlayAnimatedCovers()
          && (mode === 'always' || (mode === 'hover' && activeHoverCard === card && wantsHoverPlayback(card)));
        if (shouldAttach) {
          if (!image.getAttribute('src')) ensureAnimatedImageSource(image);
          else if (image.complete && image.naturalWidth > 0) {
            markAnimatedImageState(image, 'ready');
            captureAnimatedImagePoster(card, image);
          }
        } else {
          detachAnimatedImageSource(image);
        }
      }
    }

    function syncHoverPlaybackIntent(card) {
      const cover = coverFromCard(card);
      if (!cover || coverMode(card) !== 'hover') return;
      // Pendant la grâce de sortie, la source peut rester attachée en pause,
      // mais l'état visuel doit rester inactif. Une éventuelle valeur CSS :hover
      // encore présente ne doit jamais redémarrer la vidéo.
      const active = activeHoverCard === card
        && !hoverReleaseTimer
        && hoverCardStillActive(card);
      cover.dataset.videoHover = active ? 'true' : 'false';
      cover.dataset.imageHover = active ? 'true' : 'false';
    }

    function cardHasAnimatedMedia(card) {
      return Boolean(videoFromCard(card) || animatedImageFromCard(card));
    }

    function refreshActiveAnimatedCards() {
      // Ne jamais parcourir les cartes statiques dans le runtime média. Sur une
      // bibliothèque de plusieurs centaines de jeux, seules les quelques cartes
      // possédant réellement une cover animée doivent participer aux reprises,
      // à l'IntersectionObserver et aux changements de mode.
      activeAnimatedCards = new Set(Array.from(grid.querySelectorAll?.('.game-card') || [])
        .filter((card) => cardHasAnimatedMedia(card)));
      return activeAnimatedCards;
    }

    function syncAnimatedCovers() {
      refreshWindowFocusState();
      if (!activeAnimatedCards.size) refreshActiveAnimatedCards();
      activeAnimatedCards.forEach((card) => {
        if (!card?.isConnected) return;
        syncHoverPlaybackIntent(card);
        syncAnimatedCover(card);
      });
    }

    function warmStaticAndAnimatedMedia() {
      // Seul le premier écran est décodé avec priorité. Les autres cartes gardent
      // loading=lazy, ce qui évite un pic CPU/GPU à chaque changement de catégorie.
      Array.from(grid.querySelectorAll('.cover-image')).slice(0, 16).forEach((image) => {
        try {
          image.loading = 'eager';
          image.decoding = 'async';
          image.fetchPriority = image.complete ? 'low' : 'high';
          if (!image.complete && typeof image.decode === 'function') image.decode().catch(() => { /* weeegus-benign: optimisation non bloquante. */ });
        } catch (_) { /* weeegus-benign: le navigateur conserve le chargement lazy. */ }
      });
      activeAnimatedCards.forEach((card) => {
        if (!card?.isConnected) return;
        // En mode Survol, le poster V3 est la seule ressource préparée hors interaction.
        if (isCoverVisible(card) && coverMode(card) === 'always') enqueueMediaWarm(card);
      });
    }

    function clearAnimatedCoverRecovery() {
      clearPostRenderMediaPrime();
      clearMediaWarmQueue();
      if (animatedCoverRecoveryFrame) {
        window.cancelAnimationFrame?.(animatedCoverRecoveryFrame);
        animatedCoverRecoveryFrame = 0;
      }
      animatedCoverRecoveryTimers.forEach((timer) => window.clearTimeout(timer));
      animatedCoverRecoveryTimers.clear();
    }

    function scheduleAnimatedCoverRecovery(options = {}) {
      clearAnimatedCoverRecovery();
      if (options.assumeFocused === true && document.visibilityState !== 'hidden') {
        windowHasFocus = true;
      }

      const recover = (warmMedia = false) => {
        if (!grid?.isConnected) return;
        refreshWindowFocusState();
        if (warmMedia) warmStaticAndAnimatedMedia();
        syncAnimatedCovers();
      };

      animatedCoverRecoveryFrame = window.requestAnimationFrame?.(() => {
        animatedCoverRecoveryFrame = 0;
        recover(options.warmMedia !== false);
      }) || 0;

      // Deux resynchronisations légères suffisent au retour de focus Electron.
      // Elles ne reparcourent plus la file de préchauffage de toute la catégorie.
      [80, 260].forEach((delay) => {
        const timer = window.setTimeout(() => {
          animatedCoverRecoveryTimers.delete(timer);
          recover(false);
        }, delay);
        animatedCoverRecoveryTimers.add(timer);
      });
    }

    function observeAnimatedCovers() {
      if (coverObserver) {
        coverObserver.disconnect();
        coverObserver = null;
      }

      const covers = Array.from(activeAnimatedCards)
        .map((card) => coverFromCard(card))
        .filter(Boolean);
      if (!covers.length) return;

      // Aucun getBoundingClientRect() ni amorçage vidéo n'est exécuté pendant la
      // transaction de navigation. Les posters sont déjà dans le DOM ; les médias
      // vivants sont attachés après le premier paint, par lots bornés.
      const initialVisibleCount = Math.max(8, Math.min(24, Math.ceil(Number(window.innerHeight || 720) / 180) * 4));
      covers.forEach((cover, index) => {
        cover.dataset.coverVisible = index < initialVisibleCount ? 'true' : 'false';
      });

      if (!('IntersectionObserver' in window)) {
        covers.forEach((cover) => { cover.dataset.coverVisible = 'true'; });
        return;
      }

      coverObserver = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          const cover = entry.target;
          const card = cover.closest?.('.game-card');
          cover.dataset.coverVisible = entry.isIntersecting ? 'true' : 'false';
          if (card) {
            if (entry.isIntersecting && coverMode(card) === 'always') enqueueMediaWarm(card);
            else if (!entry.isIntersecting && activeHoverCard === card) releaseActiveHoverCard({ immediate: true });
            else syncAnimatedCover(card);
          }
        });
      }, { threshold: 0.01, rootMargin: '80% 0px' });

      covers.forEach((cover) => coverObserver.observe(cover));
    }

    function cardAccessibleTitle(card) {
      return card?.querySelector?.('.card-body h3')?.textContent?.trim() || t('game.card.gameFallback');
    }

    function refreshCardTranslations(card) {
      if (!card) return;
      const title = cardAccessibleTitle(card);
      const favoriteButton = card.querySelector?.('[data-action="favorite"]');
      const favoriteKey = card.classList.contains('is-favorite')
        ? 'game.card.favorite.remove'
        : 'game.card.favorite.add';
      favoriteButton?.setAttribute?.('aria-label', t(favoriteKey, { title }));

      const menuButton = card.querySelector?.('[data-action="menu"]');
      const menuLabel = t('game.card.options', { title });
      menuButton?.setAttribute?.('title', menuLabel);
      menuButton?.setAttribute?.('aria-label', menuLabel);
    }

    function refreshTranslations() {
      const games = getGames?.() || [];
      if (!suppressHeaderUpdates) {
        const currentTitle = document.querySelector('#currentViewTitle');
        if (currentTitle) currentTitle.textContent = getViewTitle?.() || '';
        const subtitle = document.querySelector('#currentViewSubtitle');
        if (subtitle) {
          const currentState = getState?.() || {};
          const showSubtitle = Boolean(String(currentState.search || '').trim());
          const subtitleText = showSubtitle ? (getViewSubtitle?.(games.length) || '') : '';
          subtitle.textContent = subtitleText;
          subtitle.hidden = !subtitleText;
        }
      }
      grid.querySelectorAll('.game-card[data-game-id]').forEach(refreshCardTranslations);
    }

    function pulseFavoriteFeedback(card) {
      if (!card) return;
      card.classList.remove('favorite-feedback');
      window.cancelAnimationFrame?.(card.__weegusFavoriteFeedbackFrame || 0);
      // Aucune lecture de géométrie synchronisée : le feedback repart à la frame
      // suivante sans recalculer toute la grille.
      card.__weegusFavoriteFeedbackFrame = window.requestAnimationFrame?.(() => {
        card.__weegusFavoriteFeedbackFrame = 0;
        if (!card.isConnected) return;
        card.classList.add('favorite-feedback');
      }) || 0;
      window.clearTimeout(card.__weegusFavoriteFeedbackTimer);
      card.__weegusFavoriteFeedbackTimer = window.setTimeout(() => {
        card.classList.remove('favorite-feedback');
      }, 720);
    }

    function updateFavoriteState(gameId, isFavorite, { feedback = true } = {}) {
      const card = Array.from(grid.querySelectorAll('.game-card[data-game-id]'))
        .find((item) => item.dataset.gameId === String(gameId)) || null;
      if (!card) return false;

      const favoriteButton = card.querySelector('[data-action="favorite"]');
      const nextFavorite = Boolean(isFavorite);
      card.classList.toggle('is-favorite', nextFavorite);
      favoriteButton?.classList?.toggle('on', nextFavorite);
      favoriteButton?.setAttribute?.('aria-pressed', nextFavorite ? 'true' : 'false');
      refreshCardTranslations(card);
      if (feedback) pulseFavoriteFeedback(card);
      return true;
    }

    function playLaunchAnimation(card) {
      if (!card) return false;
      const lockKey = String(card.dataset.launchLockKey || card.dataset.gameId || '');
      const guard = window.WeeegusLaunchGuard;
      if (guard && !guard.tryStart(lockKey, guard.DEFAULT_DURATION_MS)) return false;
      document.querySelectorAll('[data-launch-lock-key]').forEach((candidate) => {
        if (candidate.dataset.launchLockKey !== lockKey) return;
        candidate.classList.remove('is-launching');
        void candidate.offsetWidth;
        candidate.classList.add('is-launching');
      });
      return true;
    }

    function render(options = {}) {
      const renderStartedAt = performance.now?.() || Date.now();
      const games = getGames?.() || [];
      const state = getState?.() || {};
      const settings = state.data?.settings || {};
      const allGames = getAllGames?.() || [];
      const favoriteFeedbackGameId = options.favoriteFeedbackGameId || null;
      const animateIntro = options.animateIntro === true || !hasRenderedOnce;

      // Les posters de la vue passent immédiatement en tête du pool décodé. Cette
      // opération ne bloque pas le rendu et ne touche jamais aux vidéos.
      window.WeeegusAnimatedCoverCache?.preloadGames?.(games, {
        scope: activeViewMediaScope,
        priority: 100,
      });

      if (!suppressHeaderUpdates) {
        const currentTitle = document.querySelector('#currentViewTitle');
        if (currentTitle) currentTitle.textContent = getViewTitle?.() || '';
        const subtitle = document.querySelector('#currentViewSubtitle');
        if (subtitle) {
          const currentState = getState?.() || {};
          const showSubtitle = Boolean(String(currentState.search || '').trim());
          const subtitleText = showSubtitle ? (getViewSubtitle?.(games.length) || '') : '';
          subtitle.textContent = subtitleText;
          subtitle.hidden = !subtitleText;
        }
      }

      clearAnimatedCoverRecovery();
      deactivateHoloCard();

      // Construire d'abord la vue cible. Les cartes réutilisées conservent ainsi
      // leurs sources et leurs décodeurs ; seules celles qui quittent la vue sont
      // réellement garées et détachées.
      const previousCards = Array.from(grid.querySelectorAll('.game-card'));

      const fragment = document.createDocumentFragment();
      const activeKeys = new Set();
      const renderedCards = [];
      let reusedCards = 0;
      let createdCards = 0;

      games.forEach((game, index) => {
        const favoriteFeedback = game.id === favoriteFeedbackGameId;
        const result = getOrCreateCardNode({
          game,
          index,
          settings,
          animateIntro,
          favoriteFeedback,
        });
        if (!result.card) return;
        activeKeys.add(result.key);
        renderedCards.push({ card: result.card, game, index, favoriteFeedback, reused: result.reused });
        if (result.reused) reusedCards += 1;
        else createdCards += 1;
        fragment.appendChild(result.card);
      });

      const retainedCards = new Set(renderedCards.map((entry) => entry.card));
      activeAnimatedCards = new Set(renderedCards
        .map((entry) => entry.card)
        .filter((card) => cardHasAnimatedMedia(card)));
      previousCards.forEach((card) => {
        if (!retainedCards.has(card)) parkCard(card);
      });

      grid.replaceChildren(fragment);
      renderedCards.forEach(({ card, game, index, favoriteFeedback, reused }) => {
        if (!reused) decorateCard?.(card, game, index);
        if (favoriteFeedback) pulseFavoriteFeedback(card);
        refreshCardTranslations(card);
      });
      trimCardNodeCache(settings, activeKeys);

      if (games.length === 0) {
        const emptyView = getEmptyView?.({ games, allGames, state }) || window.WeeegusGameCard.emptyStateTemplate({
          hasLibraryGames: allGames.length > 0,
          activeCategory: state.activeCategory,
          search: state.search,
        });
        empty.className = emptyView.className;
        empty.innerHTML = emptyView.html;
      }

      empty.classList.toggle('hidden', games.length > 0);
      grid.classList.toggle('hidden', games.length === 0);
      hasRenderedOnce = true;
      observeAnimatedCovers();
      schedulePostRenderMediaPrime();
      if (usesArtworkAdaptiveGlow()) {
        window.requestAnimationFrame?.(() => window.WeeegusArtworkColorGlow?.prepareGrid?.(grid, { limit: 12 }));
      }

      const durationMs = (performance.now?.() || Date.now()) - renderStartedAt;
      window.dispatchEvent?.(new CustomEvent('weegus:category-render-complete', {
        detail: {
          durationMs,
          games: games.length,
          reusedCards,
          createdCards,
          cacheSize: cardNodeCache.size,
        },
      }));
    }

    function handlePointerDown(event) {
      if (isCardInteractiveTarget(event.target)) stopCardInteraction(event);
    }

    function handleClick(event) {
      const card = getCardFromEvent(event);
      if (!card) return;

      const actionElement = event.target?.closest?.('[data-action]') || expandedCardControlFromEvent(event, card);
      if (actionElement) {
        stopCardInteraction(event);
        const gameId = card.dataset.gameId;
        const action = actionElement.dataset.action;
        if (action === 'favorite') onFavorite?.(gameId, event);
        if (action === 'cover') onCover?.(gameId);
        if (action === 'menu') onMenu?.(gameId, actionElement, event);
        if (!['favorite', 'cover', 'menu'].includes(action)) onAction?.(action, gameId, actionElement, event, card);
        return;
      }

      if (isCardInteractiveTarget(event.target)) return;
      if (!playLaunchAnimation(card)) return;
      onLaunch?.(card.dataset.gameId, event);
    }

    function handleDoubleClick(event) {
      const card = getCardFromEvent(event);
      if (!card) return;
      if (isCardInteractiveTarget(event.target) || expandedCardControlFromEvent(event, card)) stopCardInteraction(event);
    }

    function handlePointerOver(event) {
      const card = cardFromTarget(event.target);
      if (!card || card.contains(event.relatedTarget)) return;
      if (usesHoloPrismHover()) activateHoloCard(card);
      const cover = coverFromCard(card);
      if (cover && coverMode(card) === 'hover') scheduleHoverActivation(card, { trigger: 'pointer' });
      prepareArtworkGlow(card);
      window.WeeegusArtworkColorGlow?.startDynamic?.(card);
    }

    function handlePointerMove(event) {
      const card = cardFromTarget(event.target);
      if (!card || !usesHoloPrismHover()) {
        if (holoPointerCard) deactivateHoloCard(holoPointerCard);
        return;
      }
      scheduleHoloPointer(card, event);
    }

    function handlePointerOut(event) {
      const card = cardFromTarget(event.target);
      if (!card || card.contains(event.relatedTarget)) return;
      if (holoPointerCard === card) deactivateHoloCard(card);
      window.WeeegusArtworkColorGlow?.stopDynamic?.(card);
      const cover = coverFromCard(card);
      if (!cover || coverMode(card) !== 'hover') return;
      scheduleHoverRelease(card);
    }

    function handleVisibilityChange() {
      windowHasFocus = document.visibilityState !== 'hidden'
        && (typeof document.hasFocus !== 'function' || document.hasFocus());
      if (!windowHasFocus) {
        clearHoverIntent();
        releaseActiveHoverCard({ immediate: true });
      }
      syncAnimatedCovers();
      if (windowHasFocus) scheduleAnimatedCoverRecovery();
    }

    function handleWindowBlur() {
      windowHasFocus = false;
      clearHoverIntent();
      releaseActiveHoverCard({ immediate: true });
      syncAnimatedCovers();
    }

    function handleWindowFocus() {
      windowHasFocus = true;
      syncAnimatedCovers();
      scheduleAnimatedCoverRecovery();
      const hoveredCard = grid.querySelector?.('.game-card:hover');
      if (hoveredCard) {
        scheduleHoverActivation(hoveredCard, { trigger: 'pointer' });
        window.WeeegusArtworkColorGlow?.startDynamic?.(hoveredCard);
      }
    }

    function handleFocusIn(event) {
      const card = cardFromTarget(event.target);
      if (card && coverMode(card) === 'hover') scheduleHoverActivation(card, { immediate: true, trigger: 'focus' });
    }

    function handleFocusOut(event) {
      const card = cardFromTarget(event.target);
      if (!card || card.contains?.(event.relatedTarget) || coverMode(card) !== 'hover') return;
      scheduleHoverRelease(card);
    }

    function handleVideoReady(event) {
      const video = event.target?.closest?.('.cover-video');
      if (!video) return;
      video.loop = true;
      video.setAttribute('loop', '');
      warmVideo(video);
      const card = cardFromVideo(video);
      if (card?.matches?.(':hover')) window.WeeegusArtworkColorGlow?.startDynamic?.(card);
    }

    function handleVideoEnded(event) {
      const video = event.target?.closest?.('.cover-video');
      if (!video) return;
      restartVideoLoop(video);
    }

    function handleVideoError(event) {
      const video = event.target?.closest?.('.cover-video');
      if (!video || !video.error) return;
      video.dataset.videoBroken = 'true';
      video.dataset.videoWarmToken = String((Number(video.dataset.videoWarmToken) || 0) + 1);
      video.dataset.videoWarming = 'false';
      video.dataset.videoWarmed = 'false';
      clearVideoWarmTimer(cardFromVideo(video));
      video.pause?.();
      markVideoState(video, 'error');
    }

    function handleAnimatedImageLoad(event) {
      const image = event.target?.closest?.('.cover-animated-image');
      if (image) {
        markAnimatedImageState(image, 'ready');
        const card = image.closest?.('.game-card');
        captureAnimatedImagePoster(card, image);
        prepareArtworkGlow(card, { force: true });
        if (card?.matches?.(':hover')) window.WeeegusArtworkColorGlow?.startDynamic?.(card);
        return;
      }

      const staticImage = event.target?.closest?.('.cover-image');
      if (staticImage) {
        staticImage.dataset.coverImageReady = 'true';
        prepareArtworkGlow(staticImage.closest?.('.game-card'), { force: true });
      }
    }

    function handleAnimatedImageError(event) {
      const image = event.target?.closest?.('.cover-animated-image');
      if (image) {
        image.dataset.imageBroken = 'true';
        markAnimatedImageState(image, 'error');
        return;
      }

      const staticImage = event.target?.closest?.('.cover-image');
      if (!staticImage) return;
      const fallbackCandidates = [
        String(staticImage.dataset.coverFallbackSrc || ''),
        String(staticImage.dataset.coverFinalFallbackSrc || ''),
        String(staticImage.dataset.coverLastFallbackSrc || ''),
      ].filter(Boolean);
      const fallbackIndex = Math.max(0, Number(staticImage.dataset.coverFallbackIndex || 0));
      const fallbackSource = fallbackCandidates[fallbackIndex] || '';
      if (fallbackSource) {
        staticImage.dataset.coverFallbackIndex = String(fallbackIndex + 1);
        staticImage.src = fallbackSource;
        return;
      }
      const cover = staticImage.closest?.('.card-cover');
      staticImage.remove?.();
      cover?.classList?.remove?.('has-cover');
      if (cover) cover.dataset.coverImageError = 'true';
    }

    function resetAnimatedMediaPoster(card) {
      const cover = coverFromCard(card);
      if (!cover) return;
      mediaPlaceholderFromCard(card)?.remove?.();
      cover.dataset.coverPlaceholderReady = 'false';
      cover.dataset.videoPosterReady = 'false';
      cover.dataset.imagePosterReady = 'false';
      const videoPoster = videoPosterFromCard(card);
      const imagePoster = animatedPosterFromCard(card);
      if (videoPoster) { videoPoster.width = 0; videoPoster.height = 0; }
      if (imagePoster) { imagePoster.width = 0; imagePoster.height = 0; }
    }

    function handleAnimatedMediaReady(event) {
      const detail = event?.detail || {};
      const key = String(detail.key || '');
      if (!key || !grid?.isConnected) return;
      grid.querySelectorAll('.game-card').forEach((card) => {
        const video = videoFromCard(card);
        const image = animatedImageFromCard(card);
        const source = String(video?.dataset?.videoSrc || image?.dataset?.imageSrc || '');
        if (!source || window.WeeegusAnimatedCoverCache?.mediaKey?.(source) !== key) return;
        if (detail.replaced) {
          resetAnimatedMediaPoster(card);
          if (video) {
            video.dataset.videoBroken = 'false';
            detachVideoSource(video);
          }
          if (image) {
            image.dataset.imageBroken = 'false';
            detachAnimatedImageSource(image);
          }
        }
        if (detail.posterDataUrl) updateCachedPlaceholder(card, String(detail.posterDataUrl));
        syncAnimatedCover(card);
      });
    }

    function handleAnimatedCoverModeChange(event) {
      const requestedMode = String(event?.detail?.mode || 'hover');
      const mode = ['disabled', 'hover', 'always'].includes(requestedMode) ? requestedMode : 'hover';
      clearHoverIntent();
      releaseActiveHoverCard({ immediate: true });
      refreshActiveAnimatedCards();
      activeAnimatedCards.forEach((card) => {
        const cover = coverFromCard(card);
        if (!cover) return;
        cover.dataset.coverAnimation = mode;
        cover.dataset.videoHover = 'false';
        cover.dataset.imageHover = 'false';
        const video = videoFromCard(card);
        const image = animatedImageFromCard(card);
        if (mode !== 'always') {
          if (video) detachVideoSource(video);
          if (image) detachAnimatedImageSource(image);
        }
      });
      syncAnimatedCovers();
      if (mode === 'always') {
        scheduleAnimatedCoverRecovery({ assumeFocused: true, warmMedia: true });
        return;
      }
      if (mode === 'hover') {
        const hoveredCard = grid.querySelector?.('.game-card:hover');
        if (hoveredCard) scheduleHoverActivation(hoveredCard, { trigger: 'pointer' });
      }
    }

    function handleAnimatedCoverRuntimeMode(event) {
      const gameMode = Boolean(event?.detail?.gameMode);
      if (gameMode) {
        clearAnimatedCoverRecovery();
        clearHoverIntent();
        releaseActiveHoverCard({ immediate: true });
        activeAnimatedCards.forEach((card) => {
          const video = videoFromCard(card);
          const image = animatedImageFromCard(card);
          if (video) detachVideoSource(video);
          if (image) detachAnimatedImageSource(image);
        });
        return;
      }
      // V0.5.9 — Fin de session de jeu : les verrous anti-double-clic de 8 s ne
      // doivent plus empêcher de relancer immédiatement le jeu qui vient d'être fermé.
      window.WeeegusLaunchGuard?.releaseAll?.();
      scheduleAnimatedCoverRecovery({ assumeFocused: true, warmMedia: true });
    }

    function bind() {
      grid.addEventListener('pointerdown', handlePointerDown);
      grid.addEventListener('click', handleClick);
      grid.addEventListener('dblclick', handleDoubleClick);
      grid.addEventListener('pointerover', handlePointerOver);
      grid.addEventListener('pointermove', handlePointerMove, { passive: true });
      grid.addEventListener('pointerout', handlePointerOut);
      grid.addEventListener('focusin', handleFocusIn);
      grid.addEventListener('focusout', handleFocusOut);
      grid.addEventListener('loadeddata', handleVideoReady, true);
      grid.addEventListener('canplay', handleVideoReady, true);
      grid.addEventListener('playing', handleVideoReady, true);
      grid.addEventListener('ended', handleVideoEnded, true);
      grid.addEventListener('load', handleAnimatedImageLoad, true);
      grid.addEventListener('error', handleAnimatedImageError, true);
      grid.addEventListener('error', handleVideoError, true);
      document.addEventListener('visibilitychange', handleVisibilityChange);
      window.addEventListener('blur', handleWindowBlur);
      window.addEventListener('focus', handleWindowFocus);
      window.addEventListener('resize', () => scheduleAnimatedCoverRecovery({ assumeFocused: true, warmMedia: true }));
      window.addEventListener('weegus:live-preview-layout-change', () => scheduleAnimatedCoverRecovery({ assumeFocused: true, warmMedia: true }));
      window.addEventListener('weegus:animated-media-ready', handleAnimatedMediaReady);
      window.addEventListener('weegus:animated-cover-mode-change', handleAnimatedCoverModeChange);
      window.addEventListener('weegus:animated-cover-runtime-mode', handleAnimatedCoverRuntimeMode);
    }

    return {
      bind,
      render,
      updateFavoriteState,
      refreshTranslations,
      syncAnimatedCovers,
      scheduleAnimatedCoverRecovery,
    };
  }

  window.WeeegusGameGrid = {
    create,
  };
}());
