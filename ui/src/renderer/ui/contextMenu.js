(function () {
  function t(key, variables = {}) {
    return window.WeeegusI18n?.t?.(key, variables) || String(key || '');
  }

  const MENU_CLASS = 'weegus-context-menu';
  const ITEM_CLASS = 'weegus-context-menu-item';
  let activeMenu = null;
  let cleanupHandlers = [];

  function cleanup() {
    for (const remove of cleanupHandlers.splice(0)) {
      try { remove(); } catch (_) { /* weeegus-benign: nettoyage d’un listener déjà retiré; aucun état persistant n’est affecté. */ }
    }
  }

  function close() {
    cleanup();
    if (!activeMenu) return;
    const menu = activeMenu;
    activeMenu = null;
    menu.classList.add('closing');
    window.setTimeout(() => menu.remove(), 110);
  }

  function escapeHtml(value) {
    return String(value ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#039;');
  }

  function itemClass(kind, disabled) {
    const parts = [ITEM_CLASS];
    if (kind) parts.push(`kind-${kind}`);
    if (disabled) parts.push('is-disabled');
    return parts.join(' ');
  }

  function buildIcon(item, iconClass) {
    const classes = `context-icon${iconClass}`;
    if (item.iconSvg) {
      return `<span class="${classes}" aria-hidden="true">${item.iconSvg}</span>`;
    }
    if (item.icon) {
      return `<span class="${classes}" aria-hidden="true">${escapeHtml(item.icon)}</span>`;
    }
    return `<span class="${classes}" aria-hidden="true"></span>`;
  }

  function buildItem(item) {
    if (item.separator) return '<div class="weegus-context-menu-separator" role="separator"></div>';

    const iconClass = item.iconKind ? ` context-icon-${escapeHtml(item.iconKind)}` : '';
    const icon = buildIcon(item, iconClass);
    const label = `<span class="context-label">${escapeHtml(item.label || '')}</span>`;
    const hint = item.hint ? `<span class="context-hint">${escapeHtml(item.hint)}</span>` : '';
    const disabled = Boolean(item.disabled);
    const disabledAttrs = disabled ? ' aria-disabled="true" tabindex="-1"' : '';

    return `
      <button class="${itemClass(item.kind || 'default', disabled)}" type="button" role="menuitem" data-menu-action="${escapeHtml(item.id || '')}"${disabledAttrs}>
        ${icon}
        ${label}
        ${hint}
      </button>
    `;
  }

  function clampPosition(menu, x, y) {
    const margin = 8;
    const rect = menu.getBoundingClientRect();
    const nextX = Math.max(margin, Math.min(x, window.innerWidth - rect.width - margin));
    const nextY = Math.max(margin, Math.min(y, window.innerHeight - rect.height - margin));
    menu.style.left = `${Math.round(nextX)}px`;
    menu.style.top = `${Math.round(nextY)}px`;
  }

  function show({ x = 0, y = 0, width = 206, items = [] } = {}) {
    close();

    const menu = document.createElement('div');
    menu.className = MENU_CLASS;
    menu.style.width = `${items.some((item) => item.storageGame) ? Math.max(width, 280) : width}px`;
    menu.style.left = '-9999px';
    menu.style.top = '-9999px';
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', t('library.menu.aria'));
    menu.innerHTML = items.map(buildItem).join('');

    document.body.appendChild(menu);
    activeMenu = menu;
    for (const item of items.filter((entry) => entry.storageGame)) {
      const button = Array.from(menu.querySelectorAll('[data-menu-action]')).find((el) => el.dataset.menuAction === item.id);
      const hint = document.createElement('span'); hint.className = 'context-hint'; hint.textContent = '…';
      button?.appendChild(hint);
      void window.weegus?.game?.storage?.(item.storageGame)?.then((size) => {
        if (activeMenu !== menu) return;
        if (!size?.available) { hint.textContent = '—'; return; }
        const units = (window.WeeegusI18n?.getLocale?.() || 'en').startsWith('fr') ? ['o', 'Ko', 'Mo', 'Go', 'To'] : ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
        const exponent = Math.min(4, Math.floor(Math.log2(Math.max(1, size.bytes)) / 10));
        const value = new Intl.NumberFormat(window.WeeegusI18n?.getLocale?.() || 'en', { maximumFractionDigits: 1 }).format(size.bytes / 1024 ** exponent);
        hint.textContent = `${size.complete ? '' : '≥ '}${value} ${units[exponent]}`;
        hint.title = size.complete ? '' : 'Mesure partielle / Partial size';
        clampPosition(menu, x, y);
      }).catch(() => { if (activeMenu === menu) hint.textContent = '—'; });
    }

    for (const button of Array.from(menu.querySelectorAll(`[data-menu-action]`))) {
      const item = items.find((candidate) => candidate.id === button.dataset.menuAction);
      if (!item || item.disabled) continue;
      button.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        close();
        window.setTimeout(() => item.command?.(), 0);
      });
    }

    clampPosition(menu, x, y);
    requestAnimationFrame(() => menu.classList.add('open'));

    const onPointerDown = (event) => {
      if (activeMenu?.contains(event.target)) return;
      close();
    };
    const onKeyDown = (event) => {
      if (event.key === 'Escape') close();
    };
    const onBlur = () => close();
    const onResize = () => close();

    window.setTimeout(() => {
      document.addEventListener('pointerdown', onPointerDown, true);
      window.addEventListener('keydown', onKeyDown, true);
      window.addEventListener('blur', onBlur);
      window.addEventListener('resize', onResize);
      cleanupHandlers = [
        () => document.removeEventListener('pointerdown', onPointerDown, true),
        () => window.removeEventListener('keydown', onKeyDown, true),
        () => window.removeEventListener('blur', onBlur),
        () => window.removeEventListener('resize', onResize),
      ];
    }, 0);

    return menu;
  }

  window.WeeegusContextMenu = { show, close };
}());
