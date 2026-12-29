(function () {
  const STORAGE_KEY = 'weegus.gameScale.free.v2';
  const DEFAULT_SCALE = 0.85;
  const MIN_SCALE = 0.32;
  const FALLBACK_MAX_SCALE = 4;
  const STEP = 0.07;
  const BASE_CARD_WIDTH = 250;
  const COVER_RATIO = 1.5;
  const BODY_HEIGHT = 38;
  const MIN_GLOW_VERTICAL_RESERVE = 10;
  const MAX_GLOW_VERTICAL_RESERVE = 24;

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function roundScale(value) {
    return Math.round(Number(value) * 100) / 100;
  }

  function cssNumber(name, fallback) {
    const value = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name));
    return Number.isFinite(value) ? value : fallback;
  }

  function libraryAvailableHeight() {
    const content = document.querySelector('.content');
    const grid = document.querySelector('.game-grid');
    const contentRect = content?.getBoundingClientRect?.();
    const gridRect = grid?.getBoundingClientRect?.();

    if (contentRect && contentRect.height > 0) {
      const top = gridRect && gridRect.top > contentRect.top ? gridRect.top : contentRect.top;
      const styles = getComputedStyle(content);
      const bottomPadding = Number.parseFloat(styles.paddingBottom) || 0;
      return Math.max(0, contentRect.bottom - top - Math.max(2, bottomPadding * 0.35));
    }

    const topbar = document.querySelector('.topbar')?.getBoundingClientRect?.().height || 0;
    const bottom = document.querySelector('.bottom-bar')?.getBoundingClientRect?.().height || 0;
    return Math.max(0, window.innerHeight - topbar - bottom - 12);
  }

  function measuredCardBodyHeight(appScale) {
    const body = document.querySelector('.game-card .card-body');
    const rect = body?.getBoundingClientRect?.();
    if (rect && rect.height > 0) return rect.height;
    return BODY_HEIGHT * appScale;
  }

  function dynamicGlowReserve(available, appScale) {
    const min = MIN_GLOW_VERTICAL_RESERVE * appScale;
    const max = MAX_GLOW_VERTICAL_RESERVE * appScale;
    return clamp(available * 0.025, min, max);
  }

  function dynamicMaxScale() {
    const appScale = cssNumber('--app-scale', window.WeeegusAppScale?.read?.() || 1);
    const available = libraryAvailableHeight();
    if (!available || available < 120) return FALLBACK_MAX_SCALE;

    // V0.3.33 : la réserve fixe de glow était trop grande et créait un vide en bas,
    // surtout quand la fenêtre rétrécissait. On mesure maintenant le titre réel de la carte
    // et on garde seulement une petite marge visuelle pour le glow/hover.
    const nonCoverHeight = measuredCardBodyHeight(appScale) + dynamicGlowReserve(available, appScale);
    const coverHeightPerScale = BASE_CARD_WIDTH * appScale * COVER_RATIO;
    const maxByHeight = (available - nonCoverHeight) / coverHeightPerScale;
    return roundScale(clamp(maxByHeight, MIN_SCALE, FALLBACK_MAX_SCALE));
  }

  function cleanScale(value) {
    const numeric = Number.parseFloat(value);
    if (!Number.isFinite(numeric)) return clamp(DEFAULT_SCALE, MIN_SCALE, dynamicMaxScale());
    return roundScale(clamp(numeric, MIN_SCALE, dynamicMaxScale()));
  }

  function read() {
    return cleanScale(localStorage.getItem(STORAGE_KEY) || DEFAULT_SCALE);
  }

  function apply(value) {
    const scale = cleanScale(value);

    // Important : Ctrl + molette ne zoome que la bibliothèque de jeux.
    // On ne touche plus au font-size global, ni à la topbar, ni à la barre basse.
    document.documentElement.style.setProperty('--game-scale', String(scale));
    localStorage.setItem(STORAGE_KEY, String(scale));

    return scale;
  }

  function bump(currentValue, direction) {
    const current = cleanScale(currentValue);
    return apply(current + (direction * STEP));
  }

  window.WeeegusGameScale = {
    STORAGE_KEY,
    DEFAULT_SCALE,
    MIN_SCALE,
    MAX_SCALE: FALLBACK_MAX_SCALE,
    FALLBACK_MAX_SCALE,
    STEP,
    dynamicMaxScale,
    read,
    apply,
    bump,
  };

  // Compat temporaire au cas où une ancienne portion de code référence encore l'ancien nom.
  window.WeeegusUiScale = window.WeeegusGameScale;
}());
