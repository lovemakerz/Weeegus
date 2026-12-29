(function () {
  const { escapeHtml } = window.WeeegusDom;
  const t = (key, variables = {}) => window.WeeegusI18n?.t?.(key, variables) || String(key || '');

  const LAUNCHER_CATEGORY_DEFAULTS = Object.freeze({
    steam: { labelKey: 'sources.steam', color: '#1b9fff' },
    heroic: { labelKey: 'sources.heroic', color: '#20c9c3' },
    epic: { labelKey: 'sources.epic', color: '#f3f3f3' },
    gog: { labelKey: 'sources.gog', color: '#8d4bff' },
    amazon: { labelKey: 'sources.amazon', color: '#ff9900' },
    xbox: { labelKey: 'sources.xbox', color: '#67b446' },
    ea: { labelKey: 'sources.ea', color: '#ff7a1a' },
    ubisoft: { labelKey: 'sources.ubisoft', color: '#b06cff' },
    battlenet: { labelKey: 'sources.battlenet', color: '#33a8ff' },
    rockstar: { labelKey: 'sources.rockstar', color: '#f2c744' },
    riot: { labelKey: 'sources.riot', color: '#ef3340' },
    itch: { labelKey: 'sources.itch', color: '#fa5c5c' },
    recomplauncher: { labelKey: 'sources.recomplauncher', color: '#24d8cd' },
  });

  const QUICK_COLORS = Object.freeze([
    { value: '#6c63ff', labelKey: 'settings.colors.quick.violetWeeegus' },
    { value: '#8a2be2', labelKey: 'settings.colors.quick.pureViolet' },
    { value: '#ff4b6e', labelKey: 'settings.colors.quick.favorite' },
    { value: '#3f9b5f', labelKey: 'settings.colors.quick.green' },
    { value: '#0a84ff', labelKey: 'settings.colors.quick.blue' },
    { value: '#ff9f0a', labelKey: 'settings.colors.quick.orange' },
    { value: '#ff8edb', labelKey: 'settings.colors.quick.pink' },
    { value: '#ffffff', labelKey: 'settings.colors.quick.white' },
  ]);

  let draftCategories = [];
  let draftSourceOrder = [];
  let activeColorTarget = 'global';
  let smoothDrag = null;
  let editingCategoryId = null;
  let categoryPresetPanelRef = null;
  let categoryPresetTargetLabelRef = null;
  const COLOR_PREVIEW_INTERVAL_MS = 50;
  let pendingColorPreviewController = null;

  function createCoalescedPreview(callback, intervalMs = COLOR_PREVIEW_INTERVAL_MS) {
    let pending = false;
    let timerId = null;
    let frameId = null;
    let lastRunAt = 0;

    const now = () => window.performance?.now?.() ?? Date.now();

    function clearHandles() {
      if (timerId !== null) {
        window.clearTimeout(timerId);
        timerId = null;
      }
      if (frameId !== null) {
        window.cancelAnimationFrame(frameId);
        frameId = null;
      }
    }

    function run() {
      clearHandles();
      if (!pending) return;
      pending = false;
      lastRunAt = now();
      callback();
    }

    function queueFrame(delay = 0) {
      if (timerId !== null || frameId !== null) return;
      if (delay > 0) {
        timerId = window.setTimeout(() => {
          timerId = null;
          frameId = window.requestAnimationFrame(() => {
            frameId = null;
            run();
          });
        }, delay);
        return;
      }
      frameId = window.requestAnimationFrame(() => {
        frameId = null;
        run();
      });
    }

    return {
      schedule() {
        pending = true;
        const elapsed = now() - lastRunAt;
        queueFrame(Math.max(0, intervalMs - elapsed));
      },
      flush() {
        if (!pending) return;
        run();
      },
      cancel() {
        pending = false;
        clearHandles();
      },
    };
  }

  function cancelPendingColorPreview() {
    pendingColorPreviewController?.cancel?.();
  }

  function flushPendingColorPreview() {
    pendingColorPreviewController?.flush?.();
  }

  function settingsFor(data = {}) {
    return window.WeeegusSettingsModel.getSettings(data);
  }

  function normalizeHex(value, fallback = '#6c63ff') {
    return window.WeeegusSettingsModel.normalizeHex(value, fallback);
  }

  function categoryDefaults(data = {}) {
    const settings = settingsFor(data);
    const categorySettings = settings.categories || {};
    return {
      globalColor: normalizeHex(categorySettings.globalColor, '#6c63ff'),
      homeIcon: String(categorySettings.homeIcon || 'home').trim().toLowerCase() || 'home',
      colors: categorySettings.colors || {},
    };
  }

  function cloneCategories(categories = []) {
    return (Array.isArray(categories) ? categories : [])
      .filter((category) => category && typeof category === 'object')
      .map((category) => ({
        id: String(category.id || ''),
        name: String(category.name || t('library.categories.generic')),
        color: normalizeHex(category.color, '#6c63ff'),
        colorExplicit: Boolean(category.colorExplicit),
        createdAt: category.createdAt,
        updatedAt: category.updatedAt,
      }));
  }

  function resetDraft(dataOrCategories = {}) {
    if (Array.isArray(dataOrCategories)) {
      draftCategories = cloneCategories(dataOrCategories);
    } else {
      const settings = categoryDefaults(dataOrCategories);
      const sourceSettings = settingsFor(dataOrCategories).sources || {};
      const configuredOrder = Array.isArray(sourceSettings.storeOrder) ? sourceSettings.storeOrder : [];
      draftSourceOrder = [...new Set([
        ...configuredOrder.map((id) => String(id || '').trim().toLowerCase()).filter(Boolean),
        ...Object.keys(LAUNCHER_CATEGORY_DEFAULTS),
      ])];
      draftCategories = cloneCategories(dataOrCategories?.categories).map((category) => ({
        ...category,
        color: normalizeHex(settings.colors[category.id] || settings.globalColor, settings.globalColor),
        colorExplicit: Boolean(settings.colors[category.id]),
      }));
    }
    if (!findTarget(activeColorTarget)) activeColorTarget = 'global';
    if (editingCategoryId && !findTarget(editingCategoryId)) editingCategoryId = null;
  }

  function getDraftCategories() {
    syncDraftNamesFromDom();
    syncDraftColorsFromDom();
    return cloneCategories(draftCategories);
  }

  function getDraftSourceOrder() {
    return [...draftSourceOrder];
  }

  function virtualTopRows(settings) {
    return [
      { id: 'home', name: t('sources.home'), color: settings.colors.home || settings.globalColor, virtual: true, defaultColor: settings.globalColor, explicit: Boolean(settings.colors.home), kind: t('settings.categories.kind.mainButton') },
      { id: 'all', name: t('library.categories.all'), color: settings.colors.all || settings.globalColor, virtual: true, defaultColor: settings.globalColor, explicit: Boolean(settings.colors.all), kind: t('settings.categories.kind.mainButton') },
    ];
  }

  function virtualBottomRows(settings) {
    return [
      { id: 'uncategorized', name: t('library.categories.other'), color: settings.colors.uncategorized || settings.globalColor, virtual: true, defaultColor: settings.globalColor, explicit: Boolean(settings.colors.uncategorized), kind: t('settings.categories.kind.uncategorized') },
    ];
  }

  function launcherRows(settings, data = {}) {
    const sourceSettings = settingsFor(data).sources || {};
    const enabled = new Set(Array.isArray(sourceSettings.enabledStores) ? sourceSettings.enabledStores : []);
    const hidden = new Set(Array.isArray(sourceSettings.hiddenStores) ? sourceSettings.hiddenStores : []);
    const order = draftSourceOrder.length
      ? draftSourceOrder
      : (Array.isArray(sourceSettings.storeOrder) ? sourceSettings.storeOrder : Array.from(enabled));
    return order
      .filter((id) => enabled.has(id) && !hidden.has(id) && LAUNCHER_CATEGORY_DEFAULTS[id])
      .map((id) => {
        const definition = LAUNCHER_CATEGORY_DEFAULTS[id];
        const categoryId = `source:${id}`;
        return {
          id: categoryId,
          sourceId: id,
          name: id === 'recomplauncher' ? 'RecompLauncher' : t(definition.labelKey),
          color: settings.colors[categoryId] || definition.color,
          defaultColor: definition.color,
          explicit: Boolean(settings.colors[categoryId]),
          virtual: true,
          draggable: true,
          dragKind: 'source',
          locked: false,
          kind: t('sources.home.launchersTitle'),
        };
      });
  }

  function customRows(settings) {
    return draftCategories.map((category) => {
      const id = String(category.id || '');
      const explicit = Boolean(category.colorExplicit || settings.colors[id]);
      const color = explicit
        ? normalizeHex(category.color || settings.colors[id], settings.globalColor)
        : settings.globalColor;
      return {
        id,
        name: category.name || t('library.categories.generic'),
        color,
        categoryColor: color,
        defaultColor: settings.globalColor,
        explicit,
        virtual: false,
        locked: false,
        kind: t('settings.categories.kind.custom'),
      };
    });
  }

  function getRows(data = {}) {
    const settings = categoryDefaults(data);
    return [...virtualTopRows(settings), ...customRows(settings), ...launcherRows(settings, data), ...virtualBottomRows(settings)];
  }

  function targetLabel(targetId) {
    if (targetId === 'global') return t('settings.categories.global.title');
    const row = findTarget(targetId);
    return row?.name || t('library.categories.generic');
  }

  function findTarget(targetId) {
    if (targetId === 'global') return { id: 'global', name: t('settings.categories.global.title') };
    if (String(targetId || '').startsWith('source:')) {
      const sourceId = String(targetId).slice(7);
      const definition = LAUNCHER_CATEGORY_DEFAULTS[sourceId];
      if (definition) return { id: targetId, name: t(definition.labelKey) };
    }
    const rows = [
      { id: 'home', name: t('sources.home') },
      { id: 'all', name: t('library.categories.all') },
      { id: 'uncategorized', name: t('library.categories.other') },
      ...draftCategories,
    ];
    return rows.find((row) => row.id === targetId);
  }

  function selectorSafe(value) {
    if (window.CSS?.escape) return window.CSS.escape(String(value));
    return String(value).replace(/"/g, '\\"');
  }

  function getGlobalColor() {
    const input = document.getElementById('categoryGlobalColorInput');
    return normalizeHex(input?.value, '#6c63ff');
  }

  function currentCategorySettingsFromDom() {
    const globalColor = getGlobalColor();
    const colors = Object.fromEntries(Array.from(document.querySelectorAll('[data-category-color-id]'))
      .filter((input) => input?.dataset?.categoryColorId && input.dataset.categoryExplicit === 'true')
      .map((input) => [input.dataset.categoryColorId, normalizeHex(input.value, globalColor)])
      .filter(([, color]) => color.toLowerCase() !== globalColor.toLowerCase()));
    const homeIcon = String(document.querySelector('[data-category-home-icon]')?.value || 'home').trim().toLowerCase() || 'home';
    return { globalColor, homeIcon, colors };
  }

  function currentDraftData() {
    const source = window.WeeegusSettingsCurrentData?.() || {};
    const sourceSettings = settingsFor(source).sources || {};
    return {
      ...source,
      categories: draftCategories,
      settings: {
        ...(source.settings || {}),
        categories: currentCategorySettingsFromDom(),
        sources: {
          ...sourceSettings,
          storeOrder: getDraftSourceOrder(),
        },
      },
    };
  }

  function setActiveTarget(targetId) {
    activeColorTarget = findTarget(targetId) ? targetId : 'global';

    document.querySelectorAll('.settings-category-color-target').forEach((row) => {
      const isActive = row.dataset.categoryColorTarget === activeColorTarget;
      row.classList.toggle('active', isActive);
      row.setAttribute('aria-checked', String(isActive));
    });

    if (categoryPresetPanelRef) {
      const slot = document.querySelector(`[data-category-preset-slot="${selectorSafe(activeColorTarget)}"]`);
      slot?.appendChild(categoryPresetPanelRef);
    }

    if (categoryPresetTargetLabelRef) categoryPresetTargetLabelRef.textContent = targetLabel(activeColorTarget);
  }

  function currentTargetInput() {
    if (activeColorTarget === 'global') return document.getElementById('categoryGlobalColorInput');
    return document.querySelector(`[data-category-color-id="${selectorSafe(activeColorTarget)}"]`);
  }

  function refreshRowFromInput(input) {
    if (!input) return;
    const color = normalizeHex(input.value, getGlobalColor());
    const row = input.closest('.settings-category-color-target, .settings-category-global-target');
    row?.style.setProperty('--cat-color', color);
  }

  function inheritedInputs() {
    return Array.from(document.querySelectorAll('[data-category-color-id]'))
      .filter((input) => input.dataset.categoryExplicit !== 'true');
  }

  function syncInheritedRowsToGlobal() {
    const globalColor = getGlobalColor();
    inheritedInputs().forEach((input) => {
      input.value = globalColor;
      refreshRowFromInput(input);
    });
  }

  function syncDraftNamesFromDom() {
    const names = new Map(Array.from(document.querySelectorAll('[data-category-name-id]'))
      .filter((input) => input.dataset.categoryEditActive !== 'true')
      .map((input) => [input.dataset.categoryNameId, String(input.value || '').trim() || t('library.categories.generic')]));
    draftCategories = draftCategories.map((category) => ({
      ...category,
      name: names.get(category.id) || category.name || t('library.categories.generic'),
    }));
  }

  function syncDraftColorsFromDom() {
    const globalColor = getGlobalColor();
    draftCategories = draftCategories.map((category) => {
      const input = document.querySelector(`[data-category-color-id="${selectorSafe(category.id)}"]`);
      return {
        ...category,
        color: normalizeHex(input?.value, globalColor),
        colorExplicit: input?.dataset?.categoryExplicit === 'true',
      };
    });
  }

  function makeCategoryId(name) {
    const blocked = new Set(['home', 'favorites', 'all', 'uncategorized', 'global']);
    const base = String(name || 'categorie')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'categorie';
    const used = new Set(draftCategories.map((category) => category.id));
    let id = blocked.has(base) ? `cat-${base}` : base;
    if (!used.has(id)) return id;
    let index = 2;
    while (used.has(`${id}-${index}`)) index += 1;
    return `${id}-${index}`;
  }

  function presetButtonsHtml() {
    return QUICK_COLORS.map((color) => {
      const label = t(color.labelKey);
      return `
      <button type="button" data-category-color-value="${color.value}" style="--preset-color:${color.value}" title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}"></button>
    `;
    }).join('');
  }

  function dragHandleIconHtml() {
    return `
      <svg class="settings-category-drag-icon" xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 26 26" aria-hidden="true" focusable="false">
        <path d="M0 0h26v26H0z" fill="none" />
        <g fill="currentColor">
          <path fill-rule="evenodd" d="M13.5 26C20.404 26 26 20.404 26 13.5S20.404 1 13.5 1S1 6.596 1 13.5S6.596 26 13.5 26m0-2C19.299 24 24 19.299 24 13.5S19.299 3 13.5 3S3 7.701 3 13.5S7.701 24 13.5 24" clip-rule="evenodd" opacity=".2" />
          <path d="M6.5 11a1 1 0 0 1 0-2h14.423a1 1 0 1 1 0 2zm0 3.75a1 1 0 1 1 0-2h14.423a1 1 0 1 1 0 2zm0 3.25a1 1 0 1 1 0-2h14.423a1 1 0 1 1 0 2z" opacity=".2" />
          <path d="M5.5 10a.5.5 0 0 1 0-1h15a.5.5 0 0 1 0 1zm0 3.25a.5.5 0 0 1 0-1h15a.5.5 0 0 1 0 1zm0 3.25a.5.5 0 0 1 0-1h15a.5.5 0 0 1 0 1z" />
          <path fill-rule="evenodd" d="M13 24.5c6.351 0 11.5-5.149 11.5-11.5S19.351 1.5 13 1.5S1.5 6.649 1.5 13S6.649 24.5 13 24.5m0 1c6.904 0 12.5-5.596 12.5-12.5S19.904.5 13 .5S.5 6.096.5 13S6.096 25.5 13 25.5" clip-rule="evenodd" />
        </g>
      </svg>
    `;
  }

  function editIconHtml() {
    return `
      <svg class="settings-category-edit-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path fill="currentColor" d="M4 17.25V20h2.75L17.81 8.94l-2.75-2.75L4 17.25Zm15.71-10.04a1 1 0 0 0 0-1.41L18.2 4.29a1 1 0 0 0-1.41 0l-1.18 1.18l2.75 2.75l1.35-1.01Z" />
      </svg>
    `;
  }

  function validateIconHtml() {
    return `
      <svg class="settings-category-validate-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path fill="currentColor" d="M9.2 16.6L4.9 12.3l-1.4 1.4l5.7 5.7L21 7.6l-1.4-1.4z" />
      </svg>
    `;
  }

  function cancelIconHtml() {
    return `
      <svg class="settings-category-cancel-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path fill="currentColor" d="M18.3 5.71L16.89 4.3L12 9.17L7.11 4.3L5.7 5.71L10.59 10.6L5.7 15.49l1.41 1.41L12 12.01l4.89 4.89l1.41-1.41l-4.89-4.89z" />
      </svg>
    `;
  }

  function categoryEditInputWidth(name) {
    const length = Math.max(6, Math.min(32, String(name || '').length + 2));
    return `${length}ch`;
  }

  function homeIconOptions(selected = 'home') {
    const current = String(selected || 'home').trim().toLowerCase();
    const options = [
      { value: 'arcade', label: 'Arcade' },
      { value: 'arcade2', label: 'Arcade 2' },
      { value: 'arcade3', label: 'Arcade 3' },
      { value: 'butterfly', label: 'Butterfly' },
      { value: 'd-pad', label: 'D-Pad' },
      { value: 'favorites', label: 'Favorites' },
      { value: 'gamepad', label: 'Gamepad' },
      { value: 'home', label: 'Home' },
      { value: 'orbe', label: 'Orbe' },
      { value: 'playstation', label: 'Playstation' },
      { value: 'snail', label: 'Snail' },
      { value: 'snail2', label: 'Snail 2' },
      { value: 'snail3', label: 'Snail 3' },
      { value: 'snail-colored', label: 'Snail colored' },
      { value: 'star', label: 'Star' },
      { value: 'sun-animated', label: 'Sun animated' },
      { value: 'switch', label: 'Switch' },
      { value: 'xbox', label: 'Xbox' },
    ];
    return options.map((option) => `<option value="${escapeHtml(option.value)}"${option.value === current ? ' selected' : ''}>${escapeHtml(option.label)}</option>`).join('');
  }

  function homeIconControlHtml(category) {
    if (category.id !== 'home') return '';
    const selected = currentCategorySettingsFromDom().homeIcon || 'home';
    return `
      <label class="settings-category-home-icon-select-wrap">
        <span class="settings-category-home-icon-label">Logo</span>
        <select class="settings-category-home-icon-select" data-category-home-icon aria-label="Logo de la catégorie Home">
          ${homeIconOptions(selected)}
        </select>
      </label>
    `;
  }

  function renderPreview({ categoriesPreview, data } = {}) {
    if (!categoriesPreview) return;
    const rows = getRows(data);

    categoriesPreview.innerHTML = rows.map((category) => `
      <span class="settings-category-chip" style="--cat-color: ${normalizeHex(category.color, '#6c63ff')}">
        <i></i>${escapeHtml(category.name)}
      </span>
    `).join('');
  }

  function rowHtml(category) {
    const color = normalizeHex(category.color, '#6c63ff');
    const defaultColor = normalizeHex(category.defaultColor, getGlobalColor());
    const active = activeColorTarget === category.id ? ' active' : '';


    const dragHandle = category.virtual && !category.draggable ? '<span class="settings-category-drag-placeholder" aria-hidden="true"></span>' : `
      <span class="settings-category-drag-handle" role="button" tabindex="-1" data-category-drag-id="${escapeHtml(category.id)}" title="${escapeHtml(t('settings.categories.move'))}" aria-label="${escapeHtml(t('settings.categories.moveNamed', { name: category.name }))}">${dragHandleIconHtml()}</span>
    `;
    const isEditing = editingCategoryId === category.id;
    const editActions = isEditing ? `
      <span class="settings-category-inline-edit-actions">
        <button class="settings-category-validate" type="button" data-category-validate-id="${escapeHtml(category.id)}" title="${escapeHtml(t('settings.categories.validateName'))}" aria-label="${escapeHtml(t('settings.categories.validateNamed', { name: category.name }))}">${validateIconHtml()}</button>
        <button class="settings-category-cancel-edit" type="button" data-category-cancel-edit-id="${escapeHtml(category.id)}" title="${escapeHtml(t('settings.categories.cancelRename'))}" aria-label="${escapeHtml(t('settings.categories.cancelRenameNamed', { name: category.name }))}">${cancelIconHtml()}</button>
      </span>
    ` : '';
    const title = category.virtual
      ? `<strong><i></i>${escapeHtml(category.name)}</strong>`
      : isEditing
        ? `<span class="settings-category-inline-edit"><label class="settings-category-name-edit active"><i></i><input type="text" value="${escapeHtml(category.name)}" data-category-name-id="${escapeHtml(category.id)}" data-category-edit-active="true" style="width:${categoryEditInputWidth(category.name)}" aria-label="${escapeHtml(t('settings.categories.nameAria', { name: category.name }))}" /></label>${editActions}</span>`
        : `<strong class="settings-category-name-static"><i></i><span>${escapeHtml(category.name)}</span></strong>`;
    const editButton = category.virtual || isEditing ? '' : `
      <button class="settings-category-edit" type="button" data-category-edit-id="${escapeHtml(category.id)}" title="${escapeHtml(t('settings.categories.rename'))}" aria-label="${escapeHtml(t('settings.categories.renameNamed', { name: category.name }))}">${editIconHtml()}</button>
    `;
    const deleteButton = category.virtual ? '' : `
      <button class="settings-category-delete" type="button" data-category-delete-id="${escapeHtml(category.id)}" title="${escapeHtml(t('common.delete'))}" aria-label="${escapeHtml(t('settings.categories.deleteNamed', { name: category.name }))}">×</button>
    `;

    return `
      <div class="settings-color-target settings-category-color-target${active}" role="radio" aria-checked="${active ? 'true' : 'false'}" tabindex="0" draggable="false" data-category-color-target="${escapeHtml(category.id)}" data-category-row-id="${escapeHtml(category.id)}" data-category-drag-kind="${escapeHtml(category.dragKind || (category.virtual ? '' : 'custom'))}" style="--cat-color:${color}">
        <span class="settings-category-row-main">
          ${dragHandle}
          <span class="settings-color-target-copy settings-category-target-copy">
            ${title}
            <small>${escapeHtml(category.kind)}</small>
          </span>
        </span>
        <span class="settings-color-controls settings-category-color-controls">
          ${homeIconControlHtml(category)}
          <input type="color" value="${color}" data-category-color-id="${escapeHtml(category.id)}" data-category-default-color="${defaultColor}" data-category-explicit="${category.explicit ? 'true' : 'false'}" aria-label="${escapeHtml(t('settings.categories.colorNamed', { name: category.name }))}" />
          <button class="settings-color-reset" type="button" data-category-color-reset="${escapeHtml(category.id)}" title="${escapeHtml(t('settings.categories.resetNamed', { name: category.name }))}" aria-label="${escapeHtml(t('settings.categories.resetNamed', { name: category.name }))}">↺</button>
          ${editButton}
          ${deleteButton}
        </span>
        <span class="settings-inline-presets-slot settings-category-presets-slot" data-category-preset-slot="${escapeHtml(category.id)}"></span>
      </div>
    `;
  }

  function renderColorControls({ categoryGlobalColorInput, categoryColorList, categoryPresetPanel, categoryPresetTargetLabel, data } = {}) {
    const settings = categoryDefaults(data);
    categoryPresetPanelRef = categoryPresetPanelRef || categoryPresetPanel;
    categoryPresetTargetLabelRef = categoryPresetTargetLabelRef || categoryPresetTargetLabel;

    if (categoryGlobalColorInput) {
      categoryGlobalColorInput.value = settings.globalColor;
      categoryGlobalColorInput.closest?.('.settings-category-global-target')?.style.setProperty('--cat-color', settings.globalColor);
    }

    if (categoryPresetPanelRef && !categoryPresetPanelRef.dataset.ready) {
      const presets = categoryPresetPanelRef.querySelector('.settings-color-presets');
      if (presets && !presets.children.length) presets.innerHTML = presetButtonsHtml();
      categoryPresetPanelRef.dataset.ready = 'true';
    }

    if (!categoryColorList) return;
    const rows = getRows(data);
    if (!rows.some((row) => row.id === activeColorTarget) && activeColorTarget !== 'global') activeColorTarget = 'global';
    categoryColorList.innerHTML = rows.map(rowHtml).join('');
    setActiveTarget(activeColorTarget);

    if (editingCategoryId) {
      window.requestAnimationFrame(() => {
        const input = document.querySelector(`[data-category-name-id="${selectorSafe(editingCategoryId)}"][data-category-edit-active="true"]`);
        input?.focus?.();
        input?.select?.();
      });
    }
  }


  function editableRowsFromList(categoryColorList, dragKind = '') {
    return Array.from(categoryColorList?.querySelectorAll?.('[data-category-row-id]') || [])
      .filter((row) => {
        const kind = String(row.dataset.categoryDragKind || '');
        if (!['custom', 'source'].includes(kind)) return false;
        return !dragKind || kind === dragKind;
      });
  }

  function animateCategoryReorder(categoryColorList, dragKind, mutate) {
    const rows = editableRowsFromList(categoryColorList, dragKind);
    const before = new Map(rows.map((row) => [row, row.getBoundingClientRect()]));

    mutate();

    const afterRows = editableRowsFromList(categoryColorList, dragKind);
    afterRows.forEach((row) => {
      const first = before.get(row);
      if (!first) return;

      const last = row.getBoundingClientRect();
      const deltaY = first.top - last.top;
      if (!deltaY) return;

      row.animate([
        { transform: `translateY(${Math.round(deltaY)}px)` },
        { transform: 'translateY(0)' },
      ], {
        duration: 180,
        easing: 'cubic-bezier(.16,.84,.22,1)',
      });
    });
  }

  function moveSourceRowInList(categoryColorList, pointerY) {
    if (!smoothDrag?.sourceRow || !smoothDrag.hasStarted) return;

    const sourceRow = smoothDrag.sourceRow;
    const rows = editableRowsFromList(categoryColorList, smoothDrag.dragKind).filter((row) => row !== sourceRow);
    let beforeRow = null;

    for (const row of rows) {
      const rect = row.getBoundingClientRect();
      if (pointerY < rect.top + rect.height / 2) {
        beforeRow = row;
        break;
      }
    }

    const lastRow = rows.at(-1) || null;
    const insertionReference = beforeRow || lastRow?.nextElementSibling || null;
    if (insertionReference === sourceRow || beforeRow === sourceRow.nextElementSibling) return;

    animateCategoryReorder(categoryColorList, smoothDrag.dragKind, () => {
      if (beforeRow) categoryColorList.insertBefore(sourceRow, beforeRow);
      else if (insertionReference) categoryColorList.insertBefore(sourceRow, insertionReference);
      else categoryColorList.appendChild(sourceRow);
    });
  }

  function getCategoryDragScrollParent(categoryColorList) {
    return categoryColorList?.closest?.('.settings-content')
      || categoryColorList?.closest?.('.legacy-settings-card')
      || document.scrollingElement
      || document.documentElement;
  }

  function updateDragGhostPosition(pointerY) {
    if (!smoothDrag?.ghost) return;
    const y = pointerY - smoothDrag.offsetY + (smoothDrag.viewportCorrectionY || 0);

    // Position directe, pas de transform/keyframe : la carte suit vraiment la souris.
    // La correction compense le repère local créé par le Workspace transformé.
    smoothDrag.ghost.style.setProperty('top', `${Math.round(y)}px`, 'important');
    smoothDrag.ghost.style.setProperty('transform', 'none', 'important');
  }

  function resolveFloatingCardMetrics(row) {
    const rect = row.getBoundingClientRect();
    const mainRect = row.querySelector('.settings-category-row-main')?.getBoundingClientRect() || rect;
    const compactHeight = Math.round(Math.max(58, Math.min(76, (mainRect?.height || 34) + 26)));
    const top = rect.top + ((rect.height - compactHeight) / 2);
    return {
      rect,
      mainRect,
      compactHeight,
      top,
      left: rect.left,
      width: rect.width,
    };
  }

  function clampDragPointerOffset(offset, compactHeight) {
    const safePadding = Math.max(10, Math.round(Math.min(18, compactHeight * 0.2)));
    const maxOffset = Math.max(safePadding, compactHeight - safePadding);
    return Math.max(safePadding, Math.min(maxOffset, offset));
  }

  function createDragGhost() {
    if (!smoothDrag || smoothDrag.ghost) return;
    const row = smoothDrag.sourceRow;
    const metrics = smoothDrag.metrics || resolveFloatingCardMetrics(row);
    smoothDrag.metrics = metrics;
    const { rect, mainRect, compactHeight } = metrics;

    const computed = window.getComputedStyle(row);
    const color = computed.getPropertyValue('--cat-color')?.trim() || '#6c63ff';
    const name = row.querySelector('.settings-category-name-static span')?.textContent
      || row.querySelector('.settings-category-target-copy strong')?.textContent
      || t('library.categories.generic');
    const kind = row.querySelector('.settings-category-target-copy small')?.textContent
      || t('settings.categories.kind.custom');

    // La fenêtre Paramètres peut être dans une couche modale/top-layer.
    // On injecte donc la carte flottante dans cette couche, pas dans body,
    // sinon elle peut rester derrière la modale et devenir invisible.
    const dragLayer = row.closest('.settings-modal') || row.closest('.legacy-settings-card') || document.body;
    dragLayer.classList?.add('settings-category-drag-layer-active');

    // Carte flottante dédiée, indépendante des anciens styles de la ligne.
    // On ne clone plus la ligne DOM pour éviter d'hériter de l'état fade/enfoncé.
    const ghost = document.createElement('div');
    ghost.className = 'settings-category-floating-card';
    ghost.setAttribute('aria-hidden', 'true');
    ghost.style.setProperty('--cat-color', color);

    // Styles critiques en inline + important pour passer au-dessus de tous les anciens essais CSS.
    ghost.style.setProperty('position', 'fixed', 'important');
    ghost.style.setProperty('display', 'flex', 'important');
    ghost.style.setProperty('left', `${Math.round(metrics.left)}px`, 'important');
    ghost.style.setProperty('top', `${Math.round(metrics.top)}px`, 'important');
    ghost.style.setProperty('width', `${Math.round(metrics.width)}px`, 'important');
    ghost.style.setProperty('height', `${compactHeight}px`, 'important');
    ghost.style.setProperty('min-height', `${compactHeight}px`, 'important');
    ghost.style.setProperty('z-index', '2147483647', 'important');
    ghost.style.setProperty('pointer-events', 'none', 'important');
    ghost.style.setProperty('opacity', '1', 'important');
    ghost.style.setProperty('visibility', 'visible', 'important');
    ghost.style.setProperty('transform', 'none', 'important');
    ghost.style.setProperty('filter', 'none', 'important');
    ghost.style.setProperty('backdrop-filter', 'none', 'important');
    ghost.style.setProperty('-webkit-backdrop-filter', 'none', 'important');

    ghost.innerHTML = `
      <span class="settings-category-floating-main">
        <span class="settings-category-floating-grab">${dragHandleIconHtml()}</span>
        <span class="settings-category-floating-copy">
          <strong><i></i><span>${escapeHtml(name)}</span></strong>
          <small>${escapeHtml(kind)}</small>
        </span>
      </span>
      <span class="settings-category-floating-badge">${escapeHtml(t('settings.categories.dragging'))}</span>
    `;

    dragLayer.appendChild(ghost);
    smoothDrag.dragLayer = dragLayer;
    smoothDrag.ghost = ghost;

    // Un écran Workspace actif utilise translate3d(0, 0, 0), ce qui crée un
    // repère local pour les descendants en position fixed. On mesure la position
    // réellement rendue puis on calibre le ghost sur les coordonnées viewport
    // utilisées par PointerEvent et getBoundingClientRect().
    const renderedRect = ghost.getBoundingClientRect();
    smoothDrag.viewportCorrectionX = metrics.left - renderedRect.left;
    smoothDrag.viewportCorrectionY = metrics.top - renderedRect.top;
    ghost.style.setProperty(
      'left',
      `${Math.round(metrics.left + smoothDrag.viewportCorrectionX)}px`,
      'important',
    );
    ghost.style.setProperty(
      'top',
      `${Math.round(metrics.top + smoothDrag.viewportCorrectionY)}px`,
      'important',
    );
  }

  function startDragAutoScroll(categoryColorList) {
    if (!smoothDrag || smoothDrag.autoScrollFrame) return;

    smoothDrag.scrollParent = getCategoryDragScrollParent(categoryColorList);

    const tick = () => {
      if (!smoothDrag?.hasStarted) return;

      const parent = smoothDrag.scrollParent;
      const pointerY = smoothDrag.lastClientY;
      if (Number.isFinite(pointerY) && parent) {
        const rect = parent === document.scrollingElement || parent === document.documentElement
          ? { top: 0, bottom: window.innerHeight }
          : parent.getBoundingClientRect();

        const zone = 76;
        let delta = 0;
        if (pointerY < rect.top + zone) {
          delta = -Math.round((1 - Math.max(0, pointerY - rect.top) / zone) * 12);
        } else if (pointerY > rect.bottom - zone) {
          delta = Math.round((1 - Math.max(0, rect.bottom - pointerY) / zone) * 12);
        }

        if (delta) {
          if (parent === document.scrollingElement || parent === document.documentElement) window.scrollBy(0, delta);
          else parent.scrollTop += delta;

          updateDragGhostPosition(pointerY);
          moveSourceRowInList(categoryColorList, pointerY);
        }
      }

      smoothDrag.autoScrollFrame = window.requestAnimationFrame(tick);
    };

    smoothDrag.autoScrollFrame = window.requestAnimationFrame(tick);
  }

  function startActualSmoothDrag(categoryColorList) {
    if (!smoothDrag || smoothDrag.hasStarted) return;

    smoothDrag.hasStarted = true;
    smoothDrag.sourceRow.classList.add('smooth-drag-source');
    smoothDrag.ghost?.classList.add('is-moving');
    categoryColorList.classList.add('smooth-drag-active');
    updateDragGhostPosition(smoothDrag.lastClientY ?? smoothDrag.pointerStartY);
    startDragAutoScroll(categoryColorList);
  }

  function cleanupSmoothDrag(categoryColorList, { commit = false } = {}) {
    if (!smoothDrag) return;

    const state = smoothDrag;
    smoothDrag = null;

    window.removeEventListener('pointermove', state.onMove, true);
    window.removeEventListener('pointerup', state.onUp, true);
    window.removeEventListener('pointercancel', state.onCancel, true);

    if (state.autoScrollFrame) window.cancelAnimationFrame(state.autoScrollFrame);
    state.ghost?.remove();
    state.dragLayer?.classList?.remove('settings-category-drag-layer-active');

    categoryColorList?.classList.remove('smooth-drag-active');
    state.sourceRow?.classList.remove('smooth-drag-source', 'is-lifted-waiting');
    state.sourceRow?.style.removeProperty('transform');

    if (commit && state.hasStarted) {
      syncDraftColorsFromDom();

      const nextOrder = editableRowsFromList(categoryColorList, state.dragKind)
        .map((row) => row.dataset.categoryRowId)
        .filter(Boolean);
      if (state.dragKind === 'source') {
        const visibleOrder = nextOrder.map((id) => String(id).replace(/^source:/, ''));
        const visibleSet = new Set(visibleOrder);
        let visibleIndex = 0;
        draftSourceOrder = draftSourceOrder.map((id) => (
          visibleSet.has(id) ? visibleOrder[visibleIndex++] : id
        ));
        visibleOrder.slice(visibleIndex).forEach((id) => {
          if (!draftSourceOrder.includes(id)) draftSourceOrder.push(id);
        });
        state.rerender?.();
      } else {
        const byId = new Map(draftCategories.map((category) => [category.id, category]));
        const ordered = nextOrder.map((id) => byId.get(id)).filter(Boolean);

        if (ordered.length === draftCategories.length) {
          draftCategories = ordered;
          state.rerender?.();
        }
      }
    }
  }

  function beginSmoothDrag(event, { categoryColorList, rerender } = {}) {
    const handle = event.target?.closest?.('[data-category-drag-id]');
    if (!handle || event.button !== 0 || smoothDrag) return;

    const id = handle.dataset.categoryDragId;
    const row = handle.closest('.settings-category-color-target');
    const dragKind = String(row?.dataset?.categoryDragKind || '');
    if (!id || !row || !['custom', 'source'].includes(dragKind)) return;
    if (dragKind === 'custom' && !draftCategories.some((category) => category.id === id)) return;
    if (dragKind === 'source' && !id.startsWith('source:')) return;

    // Ne pas modifier le scroll ni l'overflow au clic. Le drag ne commence qu'après un vrai mouvement.
    event.preventDefault();
    event.stopPropagation();

    const metrics = resolveFloatingCardMetrics(row);
    const offsetY = clampDragPointerOffset(event.clientY - metrics.top, metrics.compactHeight);

    smoothDrag = {
      id,
      dragKind,
      sourceRow: row,
      metrics,
      offsetY,
      pointerStartX: event.clientX,
      pointerStartY: event.clientY,
      lastClientY: event.clientY,
      hasStarted: false,
      ghost: null,
      dragLayer: null,
      viewportCorrectionX: 0,
      viewportCorrectionY: 0,
      scrollParent: null,
      autoScrollFrame: null,
      rerender,
      onMove: null,
      onUp: null,
      onCancel: null,
    };

    // Dès le grab, la catégorie se "lève". Le réordonnancement ne démarre
    // qu'après le seuil de mouvement, pour conserver le comportement sûr validé.
    createDragGhost();
    smoothDrag.ghost?.classList.add('is-lifted-waiting');
    updateDragGhostPosition(event.clientY);
    row.classList.add('smooth-drag-source', 'is-lifted-waiting');

    smoothDrag.onMove = (moveEvent) => {
      if (!smoothDrag) return;

      const deltaX = moveEvent.clientX - smoothDrag.pointerStartX;
      const deltaY = moveEvent.clientY - smoothDrag.pointerStartY;
      const distance = Math.hypot(deltaX, deltaY);

      if (!smoothDrag.hasStarted && distance < 10) return;

      moveEvent.preventDefault();

      smoothDrag.lastClientY = moveEvent.clientY;

      if (!smoothDrag.hasStarted) {
        smoothDrag.sourceRow?.classList.remove('is-lifted-waiting');
        smoothDrag.ghost?.classList.remove('is-lifted-waiting');
        startActualSmoothDrag(categoryColorList);
      }

      updateDragGhostPosition(moveEvent.clientY);
      moveSourceRowInList(categoryColorList, moveEvent.clientY);
    };

    smoothDrag.onUp = (upEvent) => {
      upEvent.preventDefault();
      cleanupSmoothDrag(categoryColorList, { commit: true });
    };

    smoothDrag.onCancel = () => {
      cleanupSmoothDrag(categoryColorList, { commit: false });
    };

    window.addEventListener('pointermove', smoothDrag.onMove, true);
    window.addEventListener('pointerup', smoothDrag.onUp, true);
    window.addEventListener('pointercancel', smoothDrag.onCancel, true);
  }


  function bindControls({
    categoryGlobalColorInput,
    categoryGlobalResetButton,
    categoryColorList,
    newCategoryNameInput,
    addSettingsCategoryButton,
    categoryPresetPanel,
    categoryPresetTargetLabel,
    categoriesPreview,
    onPreview,
    onLayoutChange,
    onDraftChange,
  } = {}) {
    categoryPresetPanelRef = categoryPresetPanel;
    categoryPresetTargetLabelRef = categoryPresetTargetLabel;

    function executePreview() {
      syncDraftNamesFromDom();
      syncDraftColorsFromDom();
      renderPreview({ categoriesPreview, data: currentDraftData() });
      onPreview?.();
      onDraftChange?.(getDraftCategories());
      onLayoutChange?.();
    }

    const colorPreviewController = createCoalescedPreview(executePreview);
    pendingColorPreviewController?.cancel?.();
    pendingColorPreviewController = colorPreviewController;

    function preview({ coalesced = false } = {}) {
      if (coalesced) {
        colorPreviewController.schedule();
        return;
      }
      colorPreviewController.cancel();
      executePreview();
    }

    function flushColorPreview() {
      colorPreviewController.flush();
    }

    function rerender() {
      renderColorControls({ categoryGlobalColorInput, categoryColorList, categoryPresetPanel, categoryPresetTargetLabel, data: currentDraftData() });
      preview();
    }

    function addCategoryFromInput() {
      const name = String(newCategoryNameInput?.value || '').trim();
      if (!name) return;
      syncDraftNamesFromDom();
      const now = new Date().toISOString();
      const id = makeCategoryId(name);
      draftCategories.push({ id, name, color: getGlobalColor(), colorExplicit: false, createdAt: now, updatedAt: now });
      activeColorTarget = id;
      if (newCategoryNameInput) newCategoryNameInput.value = '';
      rerender();
      try {
        window.dispatchEvent(new CustomEvent('weegus:onboarding-category-created', {
          detail: { id, name },
        }));
      } catch (_) { /* weeegus-benign: événement d’interface optionnel indisponible; l’ordre sauvegardé reste valide. */ }
    }

    categoryGlobalColorInput?.addEventListener('input', () => {
      categoryGlobalColorInput.closest?.('.settings-category-global-target')?.style.setProperty('--cat-color', categoryGlobalColorInput.value);
      syncInheritedRowsToGlobal();
      preview({ coalesced: true });
    });
    categoryGlobalColorInput?.addEventListener('change', flushColorPreview);
    categoryGlobalColorInput?.addEventListener('blur', flushColorPreview);

    categoryGlobalColorInput?.closest?.('.settings-category-global-target')?.addEventListener('click', (event) => {
      if (event.target?.closest?.('button, input, select, textarea, a, label')) return;
      setActiveTarget('global');
      onLayoutChange?.();
    });

    categoryGlobalResetButton?.addEventListener('click', (event) => {
      event.stopPropagation();
      if (categoryGlobalColorInput) categoryGlobalColorInput.value = window.WeeegusSettingsModel?.DEFAULT_SETTINGS?.categories?.globalColor || '#6c63ff';
      categoryGlobalColorInput?.closest?.('.settings-category-global-target')?.style.setProperty('--cat-color', categoryGlobalColorInput.value);
      syncInheritedRowsToGlobal();
      setActiveTarget('global');
      preview();
    });

    addSettingsCategoryButton?.addEventListener('click', addCategoryFromInput);
    newCategoryNameInput?.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      addCategoryFromInput();
    });

    categoryPresetPanel?.addEventListener('click', (event) => {
      const button = event.target?.closest?.('[data-category-color-value]');
      if (!button) return;
      const input = currentTargetInput();
      if (!input) return;
      input.value = normalizeHex(button.dataset.categoryColorValue, '#6c63ff');
      if (activeColorTarget !== 'global') input.dataset.categoryExplicit = 'true';
      refreshRowFromInput(input);
      if (activeColorTarget === 'global') syncInheritedRowsToGlobal();
      preview();
    });

    function validateCategoryName(id) {
      const input = document.querySelector(`[data-category-name-id="${selectorSafe(id)}"][data-category-edit-active="true"]`);
      const cleanName = String(input?.value || '').trim();
      if (!cleanName) return;
      draftCategories = draftCategories.map((category) => (category.id === id
        ? { ...category, name: cleanName, updatedAt: new Date().toISOString() }
        : category));
      editingCategoryId = null;
      activeColorTarget = id;
      rerender();
    }

    function resizeCategoryNameInput(input) {
      if (!input) return;
      const length = Math.max(6, Math.min(32, String(input.value || '').length + 2));
      input.style.width = `${length}ch`;
    }

    categoryColorList?.addEventListener('click', (event) => {
      const activeNameInput = document.querySelector('[data-category-name-id][data-category-edit-active="true"]');
      const clickedInsideEdit = event.target?.closest?.('[data-category-name-id][data-category-edit-active="true"], [data-category-validate-id], [data-category-cancel-edit-id]');
      if (activeNameInput && !clickedInsideEdit) {
        validateCategoryName(activeNameInput.dataset.categoryNameId);
        return;
      }

      const editButton = event.target?.closest?.('[data-category-edit-id]');
      if (editButton) {
        event.preventDefault();
        event.stopPropagation();
        const id = editButton.dataset.categoryEditId;
        if (!draftCategories.some((category) => category.id === id)) return;
        editingCategoryId = id;
        activeColorTarget = id;
        rerender();
        return;
      }

      const validateButton = event.target?.closest?.('[data-category-validate-id]');
      if (validateButton) {
        event.preventDefault();
        event.stopPropagation();
        validateCategoryName(validateButton.dataset.categoryValidateId);
        return;
      }

      const cancelEditButton = event.target?.closest?.('[data-category-cancel-edit-id]');
      if (cancelEditButton) {
        event.preventDefault();
        event.stopPropagation();
        editingCategoryId = null;
        rerender();
        return;
      }

      const deleteButton = event.target?.closest?.('[data-category-delete-id]');
      if (deleteButton) {
        const id = deleteButton.dataset.categoryDeleteId;
        syncDraftNamesFromDom();
        draftCategories = draftCategories.filter((category) => category.id !== id);
        if (editingCategoryId === id) editingCategoryId = null;
        if (activeColorTarget === id) activeColorTarget = 'global';
        rerender();
        return;
      }

      const resetButton = event.target?.closest?.('[data-category-color-reset]');
      if (resetButton) {
        event.stopPropagation();
        const row = resetButton.closest('.settings-category-color-target');
        const input = row?.querySelector?.('[data-category-color-id]');
        if (!input) return;
        input.dataset.categoryExplicit = 'false';
        input.value = normalizeHex(input.dataset.categoryDefaultColor, getGlobalColor());
        refreshRowFromInput(input);
        setActiveTarget(input.dataset.categoryColorId);
        preview();
        return;
      }

      const target = event.target?.closest?.('[data-category-color-target]');
      if (!target) return;
      if (event.target?.closest?.('input, button, select, textarea, a, label')) return;
      setActiveTarget(target.dataset.categoryColorTarget);
      onLayoutChange?.();
    });

    categoryColorList?.addEventListener('keydown', (event) => {
      const activeNameInput = event.target?.closest?.('[data-category-name-id][data-category-edit-active="true"]');
      if (activeNameInput) {
        if (event.key === 'Enter') {
          event.preventDefault();
          validateCategoryName(activeNameInput.dataset.categoryNameId);
        } else if (event.key === 'Escape') {
          event.preventDefault();
          editingCategoryId = null;
          rerender();
        }
        return;
      }

      const target = event.target?.closest?.('[data-category-color-target]');
      if (!target) return;
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      setActiveTarget(target.dataset.categoryColorTarget);
      onLayoutChange?.();
    });

    categoryColorList?.addEventListener('input', (event) => {
      const colorInput = event.target?.closest?.('[data-category-color-id]');
      if (colorInput) {
        colorInput.dataset.categoryExplicit = 'true';
        refreshRowFromInput(colorInput);
        preview({ coalesced: true });
        return;
      }

      const homeIconInput = event.target?.closest?.('[data-category-home-icon]');
      if (homeIconInput) {
        preview();
        return;
      }

      const nameInput = event.target?.closest?.('[data-category-name-id][data-category-edit-active="true"]');
      if (nameInput) {
        resizeCategoryNameInput(nameInput);
      }
    });

    categoryColorList?.addEventListener('change', (event) => {
      if (event.target?.closest?.('[data-category-color-id]')) {
        flushColorPreview();
        return;
      }
      if (event.target?.closest?.('[data-category-home-icon]')) preview();
    });

    categoryColorList?.addEventListener('focusout', (event) => {
      if (event.target?.closest?.('[data-category-color-id]')) flushColorPreview();
      const input = event.target?.closest?.('[data-category-name-id][data-category-edit-active="true"]');
      if (!input) return;

      window.setTimeout(() => {
        const stillEditing = document.querySelector(`[data-category-name-id="${selectorSafe(input.dataset.categoryNameId)}"][data-category-edit-active="true"]`);
        if (!stillEditing) return;
        const active = document.activeElement;
        if (active?.closest?.(`[data-category-name-id="${selectorSafe(input.dataset.categoryNameId)}"][data-category-edit-active="true"], [data-category-validate-id], [data-category-cancel-edit-id]`)) return;
        validateCategoryName(input.dataset.categoryNameId);
      }, 0);
    });

    categoryColorList?.addEventListener('pointerdown', (event) => {
      beginSmoothDrag(event, { categoryColorList, rerender });
    });
  }

  window.WeeegusSettingsCategories = {
    resetDraft,
    getDraftCategories,
    getDraftSourceOrder,
    renderPreview,
    renderColorControls,
    bindControls,
    cancelPendingColorPreview,
    flushPendingColorPreview,
    COLOR_PREVIEW_INTERVAL_MS,
  };
}());
