(function () {
  const STORAGE_KEY = 'weegus.appScale.v2';
  const DEFAULT_SCALE = 1.12;
  const MIN_SCALE = 0.85;
  const MAX_SCALE = 1.55;

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function cleanScale(value) {
    const numeric = Number.parseFloat(value);
    if (!Number.isFinite(numeric)) return DEFAULT_SCALE;
    return Math.round(clamp(numeric, MIN_SCALE, MAX_SCALE) * 100) / 100;
  }

  function read() {
    return cleanScale(localStorage.getItem(STORAGE_KEY) || DEFAULT_SCALE);
  }

  function apply(value) {
    const scale = cleanScale(value);

    // Échelle globale de l'interface. On utilise des variables CSS pour rester compatible
    // DPI Windows / 4K / multi-écran, sans activer le zoom navigateur Electron.
    document.documentElement.style.setProperty('--app-scale', String(scale));
    localStorage.setItem(STORAGE_KEY, String(scale));

    return scale;
  }

  window.WeeegusAppScale = {
    STORAGE_KEY,
    DEFAULT_SCALE,
    MIN_SCALE,
    MAX_SCALE,
    read,
    apply,
  };

  apply(read());
}());
