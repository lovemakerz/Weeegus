(function () {
  const DEFAULT_DURATION_MS = 8000;
  const locks = new Map();

  function normalizeKey(value = '') {
    return String(value || '').trim();
  }

  function isLocked(key = '') {
    const normalized = normalizeKey(key);
    if (!normalized) return false;
    const entry = locks.get(normalized);
    if (!entry) return false;
    if (entry.until <= Date.now()) {
      window.clearTimeout(entry.timer);
      locks.delete(normalized);
      return false;
    }
    return true;
  }

  function release(key = '') {
    const normalized = normalizeKey(key);
    const entry = locks.get(normalized);
    if (!entry) return;
    window.clearTimeout(entry.timer);
    locks.delete(normalized);
    document.querySelectorAll('[data-launch-lock-key]').forEach((card) => {
      if (card.dataset.launchLockKey === normalized) card.classList.remove('is-launching');
    });
  }

  function releaseAll() {
    Array.from(locks.keys()).forEach((key) => release(key));
  }

  function tryStart(key = '', durationMs = DEFAULT_DURATION_MS) {
    const normalized = normalizeKey(key);
    if (!normalized || isLocked(normalized)) return false;
    const duration = Math.max(250, Number(durationMs) || DEFAULT_DURATION_MS);
    const timer = window.setTimeout(() => release(normalized), duration);
    locks.set(normalized, { until: Date.now() + duration, timer });
    return true;
  }

  window.WeeegusLaunchGuard = {
    DEFAULT_DURATION_MS,
    isLocked,
    tryStart,
    release,
    releaseAll,
  };
}());
