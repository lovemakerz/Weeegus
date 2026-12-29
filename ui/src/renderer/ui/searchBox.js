(function () {
  const SEARCH_DEBOUNCE_MS = 140;

  function create({ view, content, input, button, clearButton, closeButton, getSearch, setSearch, onSearchChange, beforeOpen, onClose } = {}) {
    let searchDebounceTimer = 0;
    let openingPromise = null;
    let lifecycleGeneration = 0;
    let commitGeneration = 0;

    function cancelPendingSearch() {
      if (searchDebounceTimer) window.clearTimeout(searchDebounceTimer);
      searchDebounceTimer = 0;
    }

    async function commitSearchChange() {
      cancelPendingSearch();

      // Les tests unitaires sans vue conservent un chemin synchrone. Dans
      // l'application, toute validation attend obligatoirement la transition
      // Recherche en cours, y compris lorsque `hidden` a déjà été retiré mais
      // que la promesse d'ouverture n'est pas encore résolue.
      if (!view) {
        onSearchChange?.();
        return true;
      }

      const generation = ++commitGeneration;
      const opened = await open({ focus: false });
      if (!opened || generation !== commitGeneration || !isOpen()) return false;
      onSearchChange?.();
      return true;
    }

    function scheduleSearchChange({ immediate = false } = {}) {
      cancelPendingSearch();
      if (immediate) {
        void commitSearchChange();
        return;
      }
      searchDebounceTimer = window.setTimeout(() => {
        searchDebounceTimer = 0;
        void commitSearchChange();
      }, SEARCH_DEBOUNCE_MS);
    }

    function setContentVisible(visible) {
      if (!content) return;
      content.classList.toggle('hidden', !visible);
      content.toggleAttribute('inert', !visible);
      content.setAttribute('aria-hidden', visible ? 'false' : 'true');
    }

    function setOpenState(openState) {
      if (view) view.hidden = !openState;
      setContentVisible(!openState);
      document.body.classList.toggle('search-view-active', Boolean(openState));
      button?.classList.toggle('active', Boolean(openState));
    }

    async function open({ focus = true } = {}) {
      if (!view) {
        if (focus) input?.focus();
        return true;
      }

      // Une ouverture peut avoir déjà rendu la vue visible tout en terminant
      // encore sa transition asynchrone. La promesse partagée fait alors foi
      // avant le simple attribut `hidden`.
      if (openingPromise) {
        const opened = await openingPromise;
        if (focus && opened && isOpen()) window.setTimeout(() => input?.focus(), 20);
        return opened;
      }

      if (!view.hidden) {
        if (focus) input?.focus();
        return true;
      }

      const generation = lifecycleGeneration;
      const pendingOpen = (async () => {
        await beforeOpen?.();
        if (generation !== lifecycleGeneration) return false;
        setOpenState(true);

        // La première peinture ne doit jamais dépendre d'un debounce qui peut
        // avoir été remplacé pendant la fermeture d'un dialogue ou le retour à
        // la bibliothèque. Le rendu lit la valeur la plus récente de la saisie.
        onSearchChange?.();
        return true;
      })();
      openingPromise = pendingOpen;

      let opened = false;
      try {
        opened = await pendingOpen;
      } finally {
        if (openingPromise === pendingOpen) openingPromise = null;
      }

      if (focus && opened && isOpen()) window.setTimeout(() => input?.focus(), 20);
      return opened;
    }

    function close({ clear = true, notify = true } = {}) {
      cancelPendingSearch();
      lifecycleGeneration += 1;
      commitGeneration += 1;
      if (clear) {
        setSearch?.('');
        if (input) input.value = '';
      }
      setOpenState(false);
      input?.blur();
      onClose?.();
      if (notify) onSearchChange?.();
    }

    function clear({ focus = true, notify = true } = {}) {
      cancelPendingSearch();
      setSearch?.('');
      if (input) input.value = '';
      if (notify) {
        if (isOpen()) scheduleSearchChange({ immediate: true });
        else onSearchChange?.();
      }
      if (focus && isOpen()) window.setTimeout(() => input?.focus(), 0);
    }

    function clearAndClose(options = {}) {
      close({ clear: true, notify: options.notify !== false });
    }

    function isOpen() {
      return Boolean(view && !view.hidden);
    }

    function update(value) {
      setSearch?.(value);
      if (!isOpen() || openingPromise) void open({ focus: false });
      scheduleSearchChange({ immediate: !String(value || '').length });
    }

    function insertText(text = '') {
      if (!input || !text) return;
      const start = Number.isInteger(input.selectionStart) ? input.selectionStart : input.value.length;
      const end = Number.isInteger(input.selectionEnd) ? input.selectionEnd : start;
      input.setRangeText(text, start, end, 'end');
      setSearch?.(input.value);
      if (!isOpen() || openingPromise) void open({ focus: false });
      scheduleSearchChange();
    }

    function handleNavigationClick(event) {
      if (!isOpen()) return;
      const target = event.target instanceof Element ? event.target : null;
      if (!target || target.closest('#searchView, #searchToggleButton')) return;
      // Les catégories restent utilisables comme filtres pendant la recherche.
      // Seules les surfaces qui remplacent réellement la bibliothèque peuvent
      // fermer la vue ici ; la fermeture volontaire reste Échap, la loupe ou
      // le bouton d'aide « Échap · Fermer ».
      if (target.closest('#settingsButton, #topAboutButton, #radioOpenButton')) clearAndClose();
    }

    function bind() {
      button?.addEventListener('click', () => {
        if (isOpen()) clearAndClose();
        else void open();
      });
      clearButton?.addEventListener('click', () => clear());
      closeButton?.addEventListener('click', () => clearAndClose());
      input?.addEventListener('input', (event) => update(event.target.value));
      input?.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') {
          event.preventDefault?.();
          clearAndClose();
          return;
        }
        if (event.key !== 'Enter') return;
        event.preventDefault?.();
        scheduleSearchChange({ immediate: true });
      });
      document.addEventListener?.('click', handleNavigationClick, true);
    }

    return Object.freeze({ bind, open, close, clear, clearAndClose, isOpen, insertText, flush: commitSearchChange });
  }

  window.WeeegusSearchBox = { create };
}());
