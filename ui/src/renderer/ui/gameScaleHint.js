(function () {
  const STORAGE_KEY = 'weeegus.gameScaleHint.completed.v1';

  function create({ getData, hasSourceGames, isGameScreen } = {}) {
    const state = {
      element: null,
      completed: false,
    };

    function readCompleted() {
      try {
        return window.localStorage?.getItem?.(STORAGE_KEY) === '1';
      } catch (_) {
        return false;
      }
    }

    function ensureElement() {
      if (state.element?.isConnected) return state.element;
      const element = document.createElement('aside');
      element.id = 'gameScaleHint';
      element.className = 'game-scale-hint';
      element.hidden = true;
      element.setAttribute('role', 'status');
      element.setAttribute('aria-live', 'polite');
      element.innerHTML = `
        <strong data-game-scale-hint-title></strong>
        <span data-game-scale-hint-text></span>
      `;
      document.body.appendChild(element);
      state.element = element;
      refreshTranslations();
      return element;
    }

    function t(key) {
      return window.WeeegusI18n?.t?.(key) || String(key || '');
    }

    function refreshTranslations() {
      const element = ensureElement();
      const title = element.querySelector('[data-game-scale-hint-title]');
      const text = element.querySelector('[data-game-scale-hint-text]');
      if (title) title.textContent = t('onboarding.tips.zoom.title');
      if (text) text.textContent = t('onboarding.tips.zoom.text');
    }

    function hasAnyGame() {
      if (Array.isArray(getData?.()?.games) && getData().games.length > 0) return true;
      return Boolean(hasSourceGames?.());
    }

    function sync() {
      state.completed = state.completed || readCompleted();
      const element = ensureElement();
      const visible = !state.completed && hasAnyGame() && Boolean(isGameScreen?.());
      element.hidden = !visible;
      element.classList.toggle('is-visible', visible);
      document.body.classList.toggle('game-scale-hint-visible', visible);
      return visible;
    }

    function complete() {
      if (state.completed) return false;
      state.completed = true;
      try {
        window.localStorage?.setItem?.(STORAGE_KEY, '1');
      } catch (_) {
        // Le raccourci reste fonctionnel même si le stockage local est indisponible.
      }
      if (state.element) {
        state.element.hidden = true;
        state.element.classList.remove('is-visible');
      }
      document.body.classList.remove('game-scale-hint-visible');
      return true;
    }

    state.completed = readCompleted();
    return Object.freeze({ STORAGE_KEY, sync, complete, refreshTranslations });
  }

  window.WeeegusGameScaleHint = Object.freeze({ STORAGE_KEY, create });
}());
