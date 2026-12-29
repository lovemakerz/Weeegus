(function () {
  const { escapeHtml, safeColor } = window.WeeegusDom;

  function t(key, variables = {}) {
    return window.WeeegusI18n?.t?.(key, variables) || String(key || '');
  }

  const HOLD_TO_DRAG_MS = 600;
  let dragState = null;
  let suppressNextClick = false;

  function getSegmentClass(index, total) {
    if (total <= 1) return 'single';
    if (index === 0) return 'left';
    if (index === total - 1) return 'right';
    return 'middle';
  }

  function isVirtualCategory(category = {}) {
    return ['home', 'favorites', 'all', 'uncategorized'].includes(category.id);
  }

  function favoriteSymbol() {
    const style = String(document.body?.dataset?.favoriteStyle || document.documentElement?.dataset?.favoriteStyle || '');
    return style.startsWith('fav-star-') ? '★' : '♥';
  }

  function forbiddenIconHtml() {
    return `
      <svg class="main-category-forbidden-icon" xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 32 32" aria-hidden="true" focusable="false">
        <path d="M0 0h32v32H0z" fill="none" />
        <path fill="currentColor" d="M16 3.667C9.19 3.667 3.667 9.187 3.667 16S9.19 28.333 16 28.333c6.812 0 12.333-5.52 12.333-12.333S22.813 3.667 16 3.667m0 3c1.85 0 3.572.548 5.024 1.48L8.147 21.024A9.26 9.26 0 0 1 6.667 16c0-5.146 4.187-9.333 9.333-9.333m0 18.666a9.27 9.27 0 0 1-5.024-1.48l12.876-12.877A9.26 9.26 0 0 1 25.332 16c0 5.146-4.186 9.333-9.332 9.333" />
      </svg>
    `;
  }

  function categoryLabelHtml(category = {}) {
    if (category.iconHtml) {
      return `<span class="category-pill-icon" aria-hidden="true">${category.iconHtml}</span>`;
    }
    const label = category.id === 'favorites' ? favoriteSymbol() : category.name;
    return `<strong>${escapeHtml(label)}</strong>`;
  }

  function renderCategoryButton(category, activeCategory, index, total) {
    const colorExplicit = Boolean(category.colorExplicit);
    const categoryColor = safeColor(category.color);
    const ubisoftIconStyle = category.id === 'source:ubisoft' && colorExplicit
      ? `; --ubisoft-icon-start: color-mix(in srgb, ${categoryColor} 68%, white 32%); --ubisoft-icon-end: color-mix(in srgb, ${categoryColor} 82%, black 18%)`
      : '';
    const style = `--cat-color: ${categoryColor}${ubisoftIconStyle}`;
    const searchResultCount = Math.max(0, Number.parseInt(category.searchResultCount, 10) || 0);
    const searchResultLabel = searchResultCount > 0 ? String(category.searchResultLabel || '').trim() : '';
    const title = searchResultLabel ? `${category.name} — ${searchResultLabel}` : category.name;
    const isSource = category.kind === 'source';
    const draggable = isSource || !isVirtualCategory(category);
    const dragAttribute = isSource
      ? `data-source-category-drag-id="${escapeHtml(category.id)}"`
      : draggable
        ? `data-main-category-drag-id="${escapeHtml(category.id)}"`
        : `data-main-category-locked-id="${escapeHtml(category.id)}"`;
    const classes = [
      'category-pill',
      getSegmentClass(index, total),
      activeCategory === category.id ? 'active' : '',
      category.kind === 'home' ? 'home-category-pill' : '',
      isSource ? 'source-category-pill' : '',
      searchResultCount > 0 ? 'has-search-results' : '',
    ].filter(Boolean).join(' ');
    return `
      <button
        class="${classes}"
        style="${style}"
        data-category-id="${escapeHtml(category.id)}"
        data-category-color-explicit="${colorExplicit ? 'true' : 'false'}"
        ${dragAttribute}
        title="${escapeHtml(title)}"
        aria-label="${escapeHtml(title)}"
        ${searchResultCount > 0 ? `data-search-result-count="${searchResultCount}"` : ''}
      >
        ${categoryLabelHtml(category)}
      </button>
    `;
  }


  function renderHomeButton(category = {}, activeCategory = '') {
    const style = `--cat-color: ${safeColor(category.color)}`;
    const title = category.name || t('sources.home');
    return `
      <button
        class="home-portal-button${activeCategory === category.id ? ' active' : ''}"
        style="${style}"
        data-category-id="${escapeHtml(category.id || 'home')}"
        title="${escapeHtml(title)}"
        aria-label="${escapeHtml(title)}"
        aria-pressed="${activeCategory === category.id ? 'true' : 'false'}"
      >
        <span class="home-portal-halo" aria-hidden="true"></span>
        <span class="home-portal-core" aria-hidden="true">
          <span class="home-portal-energy"></span>
          <span class="home-portal-flare"></span>
          <span class="home-portal-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" focusable="false" aria-hidden="true">
              <path d="M4 11.5 12 5l8 6.5v7.1c0 .78-.63 1.4-1.4 1.4h-4.2v-5.05a.4.4 0 0 0-.4-.4H10a.4.4 0 0 0-.4.4V20H5.4c-.77 0-1.4-.62-1.4-1.4z" />
            </svg>
          </span>
        </span>
      </button>
    `;
  }

  function selectorForKind(kind = 'main') {
    return kind === 'source' ? '[data-source-category-drag-id]' : '[data-main-category-drag-id]';
  }

  function idForButton(button, kind = 'main') {
    return kind === 'source' ? button?.dataset?.sourceCategoryDragId : button?.dataset?.mainCategoryDragId;
  }

  function editableButtonsFromGroup(group, kind = 'main') {
    return Array.from(group?.querySelectorAll?.(selectorForKind(kind)) || []);
  }

  function getMainCategoryGap(group) {
    const style = window.getComputedStyle(group);
    const gap = Number.parseFloat(style.columnGap || style.gap || '0');
    return Number.isFinite(gap) ? gap : 0;
  }

  function prepareSmoothButtonDrag(group) {
    if (!dragState || dragState.buttons) return;
    dragState.buttons = editableButtonsFromGroup(group, dragState.kind);
    dragState.fromIndex = dragState.buttons.indexOf(dragState.sourceButton);
    dragState.toIndex = dragState.fromIndex;
    dragState.gap = getMainCategoryGap(group);
    dragState.sourceWidth = dragState.sourceButton.getBoundingClientRect().width + dragState.gap;
  }

  function updateButtonSlideTransforms(group, pointerX) {
    if (!dragState?.isDragging || dragState.locked) return;
    prepareSmoothButtonDrag(group);

    const buttons = dragState.buttons || [];
    const source = dragState.sourceButton;
    const fromIndex = dragState.fromIndex;
    if (fromIndex < 0) return;

    const others = buttons.filter((button) => button !== source);
    let insertIndex = others.length;
    for (let index = 0; index < others.length; index += 1) {
      const rect = others[index].getBoundingClientRect();
      if (pointerX < rect.left + rect.width / 2) {
        insertIndex = index;
        break;
      }
    }

    dragState.toIndex = insertIndex;
    buttons.forEach((button, index) => {
      if (button === source) return;
      let offset = 0;
      if (insertIndex > fromIndex && index > fromIndex && index <= insertIndex) offset = -dragState.sourceWidth;
      else if (insertIndex < fromIndex && index >= insertIndex && index < fromIndex) offset = dragState.sourceWidth;

      const roundedOffset = Math.round(offset);
      button.style.setProperty('--main-category-slide-x', `${roundedOffset}px`);
      if (roundedOffset) button.style.setProperty('translate', '0 0', 'important');
      else button.style.removeProperty('translate');
      button.classList.toggle('main-category-sliding', Boolean(roundedOffset));
    });
  }

  function updateFloatingPillPosition(pointerX, pointerY) {
    if (!dragState?.ghost) return;
    const x = pointerX - dragState.offsetX;
    const y = pointerY - dragState.offsetY;
    const deltaX = x - dragState.ghostBaseLeft;
    const deltaY = y - dragState.ghostBaseTop;
    dragState.ghost.style.setProperty('transform', `translate3d(${Math.round(deltaX)}px, ${Math.round(deltaY)}px, 0)`, 'important');
  }

  function createFloatingPill({ locked = false } = {}) {
    if (!dragState || dragState.ghost) return;
    const button = dragState.sourceButton;
    const rect = button.getBoundingClientRect();
    const computed = window.getComputedStyle(button);
    const color = computed.getPropertyValue('--cat-color')?.trim() || '#6c63ff';
    const label = button.getAttribute('aria-label') || button.textContent?.trim() || t('library.categories.generic');

    const ghost = document.createElement('div');
    ghost.className = `main-category-floating-pill${locked ? ' locked' : ''}${dragState.kind === 'source' ? ' source-category-floating-pill' : ''}`;
    ghost.setAttribute('aria-hidden', 'true');
    ghost.dataset.categoryId = button.dataset.categoryId || '';
    ghost.dataset.categoryColorExplicit = button.dataset.categoryColorExplicit || 'false';
    ghost.style.setProperty('--cat-color', color);
    for (const property of ['--ubisoft-icon-start', '--ubisoft-icon-end']) {
      const value = computed.getPropertyValue(property)?.trim();
      if (value) ghost.style.setProperty(property, value);
    }
    ghost.style.setProperty('position', 'fixed', 'important');
    ghost.style.setProperty('left', `${Math.round(rect.left)}px`, 'important');
    ghost.style.setProperty('top', `${Math.round(rect.top)}px`, 'important');
    ghost.style.setProperty('transform', 'translate3d(0, 0, 0)', 'important');
    ghost.style.setProperty('will-change', 'transform', 'important');
    ghost.style.setProperty('width', `${Math.round(Math.max(rect.width, locked ? 112 : rect.width))}px`, 'important');
    ghost.style.setProperty('height', `${Math.round(rect.height)}px`, 'important');
    ghost.style.setProperty('z-index', '2147483647', 'important');
    ghost.style.setProperty('pointer-events', 'none', 'important');
    ghost.style.setProperty('opacity', '1', 'important');
    ghost.style.setProperty('visibility', 'visible', 'important');
    ghost.innerHTML = locked
      ? `<span class="main-category-forbidden-mark">${forbiddenIconHtml()}</span><strong>${escapeHtml(label)}</strong>`
      : `${button.querySelector('.category-pill-icon')?.outerHTML || `<strong>${escapeHtml(label)}</strong>`}`;

    document.body.appendChild(ghost);
    dragState.ghost = ghost;
    dragState.ghostBaseLeft = rect.left;
    dragState.ghostBaseTop = rect.top;
  }

  function startAutoScroll(group) {
    if (!dragState || dragState.autoScrollFrame) return;
    const bar = group.closest('.category-bar') || group;
    const tick = () => {
      if (!dragState?.isDragging) return;
      const rect = bar.getBoundingClientRect();
      const pointerX = dragState.lastClientX;
      const zone = 64;
      let delta = 0;
      if (pointerX < rect.left + zone) delta = -Math.round((1 - Math.max(0, pointerX - rect.left) / zone) * 10);
      else if (pointerX > rect.right - zone) delta = Math.round((1 - Math.max(0, rect.right - pointerX) / zone) * 10);
      if (delta) {
        bar.scrollLeft += delta;
        updateFloatingPillPosition(dragState.lastClientX, dragState.lastClientY);
        updateButtonSlideTransforms(group, dragState.lastClientX);
      }
      dragState.autoScrollFrame = window.requestAnimationFrame(tick);
    };
    dragState.autoScrollFrame = window.requestAnimationFrame(tick);
  }

  function startDrag(group) {
    if (!dragState || dragState.isDragging) return;
    dragState.isDragging = true;
    suppressNextClick = true;
    group.classList.add('main-category-drag-active');
    dragState.sourceButton.classList.add('main-drag-source');
    prepareSmoothButtonDrag(group);
    createFloatingPill();
    updateFloatingPillPosition(dragState.lastClientX, dragState.lastClientY);
    updateButtonSlideTransforms(group, dragState.lastClientX);
    startAutoScroll(group);
  }

  function cleanupDrag(group, { commit = false, onReorder, onSourceReorder } = {}) {
    if (!dragState) return;
    const state = dragState;
    dragState = null;

    window.clearTimeout(state.holdTimer);
    window.removeEventListener('pointermove', state.onMove, true);
    window.removeEventListener('pointerup', state.onUp, true);
    window.removeEventListener('pointercancel', state.onCancel, true);
    if (state.autoScrollFrame) window.cancelAnimationFrame(state.autoScrollFrame);

    const nextOrder = commit && state.isDragging && !state.locked
      ? (() => {
        const ids = (state.buttons || editableButtonsFromGroup(group, state.kind)).map((button) => idForButton(button, state.kind)).filter(Boolean);
        const fromIndex = Number.isInteger(state.fromIndex) ? state.fromIndex : ids.indexOf(idForButton(state.sourceButton, state.kind));
        const toIndex = Number.isInteger(state.toIndex) ? state.toIndex : fromIndex;
        if (fromIndex >= 0 && fromIndex < ids.length) {
          const [moved] = ids.splice(fromIndex, 1);
          ids.splice(Math.max(0, Math.min(toIndex, ids.length)), 0, moved);
        }
        return ids;
      })()
      : null;

    (state.buttons || []).forEach((button) => {
      button.style.removeProperty('--main-category-slide-x');
      button.style.removeProperty('transform');
      button.style.removeProperty('translate');
      button.classList.remove('main-category-sliding');
    });
    group?.classList.remove('main-category-drag-active');
    state.sourceButton?.classList.remove('main-drag-source', 'main-drag-locked-source');
    state.ghost?.remove();

    if (nextOrder) {
      if (state.kind === 'source') onSourceReorder?.(nextOrder);
      else onReorder?.(nextOrder);
    }
    window.setTimeout(() => { suppressNextClick = false; }, 0);
  }

  function beginHoldToDrag(event, group, callbacks = {}) {
    if (document.body?.classList?.contains('settings-live-preview')) return;
    const button = event.target?.closest?.('[data-main-category-drag-id], [data-source-category-drag-id], [data-main-category-locked-id]');
    if (!button || event.button !== 0 || dragState) return;

    const locked = Boolean(button.dataset.mainCategoryLockedId);
    const kind = button.dataset.sourceCategoryDragId ? 'source' : 'main';
    const rect = button.getBoundingClientRect();
    dragState = {
      sourceButton: button,
      kind,
      locked,
      pointerStartX: event.clientX,
      pointerStartY: event.clientY,
      lastClientX: event.clientX,
      lastClientY: event.clientY,
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top,
      holdTimer: null,
      isDragging: false,
      ghost: null,
      buttons: null,
      fromIndex: -1,
      toIndex: -1,
      gap: 0,
      sourceWidth: 0,
      ghostBaseLeft: 0,
      ghostBaseTop: 0,
      autoScrollFrame: null,
      onMove: null,
      onUp: null,
      onCancel: null,
    };

    dragState.holdTimer = window.setTimeout(() => {
      if (!dragState) return;
      if (dragState.locked) {
        suppressNextClick = true;
        dragState.isDragging = true;
        dragState.sourceButton.classList.add('main-drag-locked-source');
        createFloatingPill({ locked: true });
        updateFloatingPillPosition(dragState.lastClientX, dragState.lastClientY);
        return;
      }
      startDrag(group);
    }, HOLD_TO_DRAG_MS);

    dragState.onMove = (moveEvent) => {
      if (!dragState) return;
      dragState.lastClientX = moveEvent.clientX;
      dragState.lastClientY = moveEvent.clientY;
      if (!dragState.isDragging) {
        const dx = moveEvent.clientX - dragState.pointerStartX;
        const dy = moveEvent.clientY - dragState.pointerStartY;
        if (Math.hypot(dx, dy) > 10) cleanupDrag(group, { commit: false, ...callbacks });
        return;
      }
      moveEvent.preventDefault();
      updateFloatingPillPosition(moveEvent.clientX, moveEvent.clientY);
      if (!dragState.locked) updateButtonSlideTransforms(group, moveEvent.clientX);
    };
    dragState.onUp = (upEvent) => {
      if (dragState?.isDragging) upEvent.preventDefault();
      cleanupDrag(group, { commit: !dragState?.locked, ...callbacks });
    };
    dragState.onCancel = () => cleanupDrag(group, { commit: false, ...callbacks });

    window.addEventListener('pointermove', dragState.onMove, true);
    window.addEventListener('pointerup', dragState.onUp, true);
    window.addEventListener('pointercancel', dragState.onCancel, true);
  }


  function setActiveCategory({ bar, activeCategory = 'all' } = {}) {
    if (!bar) return false;
    let changed = false;
    bar.querySelectorAll?.('[data-category-id]')?.forEach?.((button) => {
      const active = String(button.dataset.categoryId || '') === String(activeCategory || '');
      if (button.classList.toggle('active', active) !== active) changed = true;
      button.setAttribute?.('aria-pressed', active ? 'true' : 'false');
    });
    return changed;
  }

  function ensureSearchCountBadgeLayer(bottomBar) {
    if (!bottomBar) return null;
    let layer = bottomBar.querySelector(':scope > .category-search-count-layer');
    if (layer) return layer;
    layer = document.createElement('div');
    layer.className = 'category-search-count-layer';
    layer.setAttribute('aria-hidden', 'true');
    bottomBar.appendChild(layer);
    return layer;
  }

  function layoutSearchCountBadges(bar) {
    if (!bar) return;
    bar.querySelectorAll(':scope > .category-search-count').forEach((badge) => badge.remove());

    const bottomBar = bar.closest('.bottom-bar');
    const existingLayer = bottomBar?.querySelector(':scope > .category-search-count-layer') || null;
    existingLayer?.replaceChildren();

    const buttons = Array.from(bar.querySelectorAll('.category-pill[data-search-result-count]'));
    const hasSearchCounts = buttons.length > 0;
    bar.classList.toggle('has-search-counts', hasSearchCounts);
    bottomBar?.classList.toggle('has-search-counts', hasSearchCounts);

    if (!hasSearchCounts) {
      existingLayer?.remove();
      return;
    }

    const layer = ensureSearchCountBadgeLayer(bottomBar);
    const coordinateRoot = layer ? bottomBar : bar;
    const rootRect = coordinateRoot.getBoundingClientRect();

    buttons.forEach((button) => {
      const count = Math.max(0, Number.parseInt(button.dataset.searchResultCount || '0', 10) || 0);
      if (!count) return;
      const buttonRect = button.getBoundingClientRect();
      const badge = document.createElement('span');
      badge.className = 'category-search-count';
      badge.dataset.categoryId = button.dataset.categoryId || '';
      badge.setAttribute('aria-hidden', 'true');
      badge.textContent = String(count);
      badge.style.setProperty('--cat-color', button.style.getPropertyValue('--cat-color') || '#6c63ff');
      badge.style.left = `${Math.round(buttonRect.left - rootRect.left + (buttonRect.width / 2) + (layer ? 0 : bar.scrollLeft))}px`;
      badge.style.top = `${Math.round(buttonRect.top - rootRect.top + (layer ? 0 : bar.scrollTop))}px`;
      (layer || bar).appendChild(badge);
    });
  }

  let searchBadgeLayoutFrame = 0;
  function scheduleSearchCountBadgeLayout(bar) {
    // Le compteur doit exister immédiatement. Dans la build extraite, un rendu
    // suivant peut annuler la frame avant son exécution et laisser le bon
    // data-search-result-count sans aucune pastille visible.
    layoutSearchCountBadges(bar);
    window.cancelAnimationFrame(searchBadgeLayoutFrame);
    searchBadgeLayoutFrame = window.requestAnimationFrame(() => {
      searchBadgeLayoutFrame = 0;
      layoutSearchCountBadges(bar);
    });
  }

  window.addEventListener('resize', () => {
    document.querySelectorAll('.category-bar.has-search-counts').forEach((bar) => scheduleSearchCountBadgeLayout(bar));
  }, { passive: true });

  function render({ bar, categories = [], activeCategory = 'all', onSelect, onReorder, onSourceReorder } = {}) {
    if (!bar) return;
    const categoryButtons = categories.map((category, index) => renderCategoryButton(category, activeCategory, index, categories.length)).join('');
    bar.innerHTML = `<div class="category-segment-group" role="group" aria-label="${t('bottom.categoryFilters')}">${categoryButtons}</div>`;
    if (bar.dataset.searchBadgeScrollBound !== 'true') {
      bar.dataset.searchBadgeScrollBound = 'true';
      bar.addEventListener('scroll', () => scheduleSearchCountBadgeLayout(bar), { passive: true });
    }
    scheduleSearchCountBadgeLayout(bar);

    const group = bar.querySelector('.category-segment-group');
    group?.addEventListener('pointerdown', (event) => beginHoldToDrag(event, group, { onReorder, onSourceReorder }));
    bar.querySelectorAll('[data-category-id]').forEach((button) => {
      button.addEventListener('click', (event) => {
        if (suppressNextClick) {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        onSelect?.(button.dataset.categoryId);
      });
    });
  }

  window.WeeegusBottomBar = { render, setActiveCategory };
}());
