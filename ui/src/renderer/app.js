const { $, $$, cleanUserMessage, escapeHtml } = window.WeeegusDom;

const state = {
  data: null,
  activeCategory: 'home',
  searchCategory: 'all',
  search: '',
  gameScale: 1,
  homeScale: 1,
  appScale: 1,
  librarySort: window.localStorage?.getItem?.('weegus.sort.library.v1') || 'az',
};

let mainSettingsPreviewData = null;
let mainSettingsPreviewCardSignature = '';
let mainSettingsPreviewLibrarySort = '';

const DEFAULT_THEME_SCALE_RESET_STORAGE_KEY = 'weegus.defaultThemeReset.scales.v1';

function applyMandatoryDefaultThemeScales(data = {}) {
  const marker = data?.settings?.personalization || {};
  const version = String(marker.defaultThemeResetVersion || '');
  const appliedAt = String(marker.defaultThemeResetAt || '');
  if (version !== '0.4.257' || !appliedAt) return false;

  const token = `${version}:${appliedAt}`;
  let previousToken = '';
  try {
    previousToken = window.localStorage?.getItem?.(DEFAULT_THEME_SCALE_RESET_STORAGE_KEY) || '';
  } catch (_) { /* weeegus-benign: stockage Chromium indisponible; les valeurs par défaut restent appliquées pour cette session. */ }
  if (previousToken === token) return false;

  state.appScale = window.WeeegusAppScale?.apply?.(1.12) ?? 1.12;
  state.gameScale = window.WeeegusGameScale?.apply?.(0.85) ?? 0.85;
  try {
    window.localStorage?.setItem?.(DEFAULT_THEME_SCALE_RESET_STORAGE_KEY, token);
  } catch (_) { /* weeegus-benign: stockage Chromium indisponible; aucun réglage utilisateur n'est perdu. */ }
  return true;
}

function getRenderData() {
  return mainSettingsPreviewData || state.data;
}

function restorePreviewLibrarySort() {
  if (!mainSettingsPreviewLibrarySort) return false;
  state.librarySort = mainSettingsPreviewLibrarySort;
  const sortSelect = $('#libraryGameSort');
  if (sortSelect) sortSelect.value = state.librarySort;
  mainSettingsPreviewLibrarySort = '';
  return true;
}

function gameCardSettingsSignature(data = getRenderData()) {
  const appearance = data?.settings?.appearance || {};
  const artworks = data?.settings?.artworks || {};
  return JSON.stringify({
    showGameNames: appearance.showGameNames !== false,
    cardSize: appearance.cardSize || '',
    gameCardStyle: appearance.gameCardStyle || 'classic-glass',
    gameArtworkStyle: appearance.gameArtworkStyle || 'classic-crop',
    gameTitleStyle: appearance.gameTitleStyle || 'classic-label',
    gameHoverStyle: appearance.gameHoverStyle || 'classic-glow',
    gameGlowStyle: appearance.gameGlowStyle || 'classic-glow',
    favoriteStyle: appearance.favoriteStyle || 'classic-halo',
    launchAnimationStyle: appearance.launchAnimationStyle || 'progress-core',
    animatedCovers: artworks.animatedCovers || 'hover',
  });
}

const virtualCategories = [
  { id: 'home', nameKey: 'sources.home', color: '#6c63ff', kind: 'home' },
  { id: 'all', nameKey: 'library.categories.all', color: '#6c63ff' },
];

const uncategorizedCategory = { id: 'uncategorized', nameKey: 'library.categories.other', color: '#9a9aa4' };

function t(key, variables = {}) {
  return window.WeeegusI18n?.t?.(key, variables) || String(key || '');
}

function localizedCategory(category = {}) {
  return {
    ...category,
    name: category.nameKey ? t(category.nameKey) : category.name,
  };
}

function isHexColor(value) {
  return /^#[0-9a-f]{6}$/i.test(String(value || '').trim());
}

function getCategoryColor(category = {}, data = getRenderData()) {
  if (category.id === 'favorites') return '#ff4b6e';
  if (category.kind === 'source' && isHexColor(category.color)) return category.color;
  const categorySettings = data?.settings?.categories || {};
  const globalColor = isHexColor(categorySettings.globalColor) ? categorySettings.globalColor : '#6c63ff';
  const overrides = categorySettings.colors || {};
  if (isHexColor(overrides[category.id])) return overrides[category.id];
  if (category.id === 'all') return globalColor;
  if (isHexColor(category.color) && categorySettings.useLegacyCategoryColors === true) return category.color;
  return globalColor;
}

let gameGridController = null;
let searchGameGridController = null;
let searchController = null;
let gameScaleHintController = null;
let addGameDialogController = null;
let gameActionsController = null;
let settingsDialogController = null;
let updateDialogController = null;
let topBarController = null;
let easterEggCelebrationController = null;
let survivalController = null;
let weeegusGameController = null;
let guidedOnboardingController = null;
let sourceRailController = null;
let homeRecentGridController = null;
let homeFavoriteGridController = null;
let radioController = null;
let homeRecentGames = [];
let homeFavoriteGames = [];
let globalSearchRenderGames = [];
let animatedCoverPreloadTimer = 0;
let animatedCoverMigrationBound = false;
let animatedCoverMigrationCloseTimer = 0;
let animatedCoverGameModeUnsubscribe = null;

function scheduleAnimatedLibraryPreload(games = []) {
  window.clearTimeout(animatedCoverPreloadTimer);
  animatedCoverPreloadTimer = window.setTimeout(() => {
    const profile = state.data?.settings?.artworks?.animatedCoverPerformance || 'performance';
    window.WeeegusAnimatedCoverCache?.configurePerformanceProfile?.(profile);
    const paths = Array.from(games || []).map((game) => String(game?.artworks?.cover || '')).filter(Boolean);
    window.WeeegusAnimatedCoverCache?.scheduleBackgroundDiskIndex?.(paths, { delayMs: 650 });
  }, 20);
}

function syncInstalledVersion(data) {
  const element = document.querySelector('#aboutInstalledVersion');
  const version = String(data?.appVersion || '').trim();
  if (element && version) element.textContent = version;
}

function setData(nextData, options = {}) {
  state.data = nextData;
  syncInstalledVersion(nextData);
  radioController?.syncData?.(nextData);
  if (options.invalidateSearchIndex !== false) invalidateSearchIndex(nextData);
  if (options.scheduleAnimatedPreload !== false) scheduleAnimatedLibraryPreload(nextData?.games || []);
}

function inferToastTone(message = '', type = 'default') {
  const explicitType = String(type || 'default').toLowerCase();
  if (['error', 'danger', 'negative'].includes(explicitType)) return 'negative';
  if (['success', 'positive'].includes(explicitType)) return 'positive';
  if (['warning', 'warn', 'info', 'default'].includes(explicitType) && explicitType !== 'default') return 'warning';

  const normalized = String(message || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  if (/\b(impossible|erreur|echec|refuse|bloque|invalide|introuvable|supprime|suppression impossible|unable|error|failed|invalid|not found|deleted)\b/.test(normalized)) return 'negative';
  if (/\b(choisis|desactive|desactivee|prevue|apercu|recherche|resolution|cible resolue|aucun|annule|annulees|brouillon|unavailable|disabled|preview|cancelled|choose)\b/.test(normalized)) return 'warning';
  return 'positive';
}

const TOAST_DURATION_EXTENSION_MS = 2000;
const DEFAULT_TOAST_DURATION_MS = 3600;
const toastTimers = new WeakMap();

function getOrCreateEasterEggToast() {
  let element = document.querySelector('#easterEggToast');
  if (element) return element;

  element = document.createElement('div');
  element.id = 'easterEggToast';
  element.className = 'toast hidden';
  element.setAttribute('aria-atomic', 'true');
  document.body.appendChild(element);
  return element;
}

function clearToastTimer(element) {
  const timer = toastTimers.get(element);
  if (timer) window.clearTimeout(timer);
  toastTimers.delete(element);
}

function hideToastTopLayer(element) {
  if (!element) return;
  try {
    if (element.matches?.(':popover-open')) element.hidePopover?.();
  } catch (_) { /* weeegus-benign: le toast peut déjà être fermé pendant un changement de vue. */ }
  element.removeAttribute('popover');
  element.classList.remove('toast-global-top-layer');
  delete element.dataset.topLayerMode;
}

function mountToastInGlobalTopLayer(element) {
  element.parentElement?.classList?.remove?.('toast-host-visible');
  document.body.appendChild(element);
  element.setAttribute('popover', 'manual');
  element.dataset.topLayerMode = 'popover';

  try {
    element.showPopover();
    return 'popover';
  } catch (_) {
    // Repli pour un ancien Chromium : une modale HTML ouverte reste le meilleur
    // hôte possible, sinon le toast fixe du body conserve le z-index maximal.
    element.removeAttribute('popover');
    const openDialogs = Array.from(document.querySelectorAll('dialog[open]'));
    const fallbackHost = openDialogs.at(-1) || document.body;
    fallbackHost.appendChild(element);
    element.dataset.topLayerMode = fallbackHost === document.body ? 'fixed' : 'dialog';
    return element.dataset.topLayerMode;
  }
}

function toast(message, type = 'default', options = {}) {
  const displayMessage = cleanUserMessage?.(message, '') || String(message || '').trim();
  const { duration = DEFAULT_TOAST_DURATION_MS, variant = '', exactDuration = false } = options || {};
  const requestedDurationMs = Number(duration) > 0 ? Number(duration) : DEFAULT_TOAST_DURATION_MS;
  const timeoutMs = exactDuration ? requestedDurationMs : requestedDurationMs + TOAST_DURATION_EXTENSION_MS;
  const variantClass = String(variant || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-');
  const isGlobalEasterEggToast = variantClass === 'easter-egg';
  const element = isGlobalEasterEggToast ? getOrCreateEasterEggToast() : $('#toast');
  if (!element) return;

  const topbarSlot = $('.titlebar-drag-space') || $('.topbar-actions') || document.body;
  const tone = inferToastTone(displayMessage, type);

  clearToastTimer(element);
  hideToastTopLayer(element);
  if (!isGlobalEasterEggToast && element.parentElement !== topbarSlot) {
    element.parentElement?.classList?.remove?.('toast-host-visible');
    topbarSlot.appendChild(element);
  }

  element.textContent = displayMessage;
  element.className = `toast ${isGlobalEasterEggToast ? 'toast-global-top-layer' : 'toast-titlebar'} toast-${tone}${variantClass ? ` toast-${variantClass}` : ''}`;
  element.setAttribute('role', 'status');
  element.setAttribute('aria-live', tone === 'negative' ? 'assertive' : 'polite');
  element.classList.remove('hidden');

  if (isGlobalEasterEggToast) {
    element.style.maxWidth = '';
    mountToastInGlobalTopLayer(element);
  } else if (topbarSlot.classList?.contains('titlebar-drag-space')) {
    topbarSlot.classList.add('toast-host-visible');
    // Ne pas limiter le toast à la largeur du petit espace de drag : les longs messages
    // (ex. « Mise à jour Weeegus disponible : 0.5.27 ») doivent rester lisibles en entier.
    const availableWidth = Math.max(160, Math.min(560, Math.floor(window.innerWidth - 24)));
    element.style.maxWidth = `${availableWidth}px`;
  } else {
    element.style.maxWidth = '';
  }

  document.querySelectorAll('.toast-modal-mirror').forEach((mirror) => mirror.remove());

  const timer = window.setTimeout(() => {
    hideToastTopLayer(element);
    element.classList.add('hidden');
    if (!isGlobalEasterEggToast) topbarSlot.classList?.remove('toast-host-visible');
    toastTimers.delete(element);
  }, timeoutMs);
  toastTimers.set(element, timer);
}

window.WeeegusToast = Object.freeze({ show: toast });

function getCategories(data = getRenderData()) {
  const [localizedHomeCategory, ...classicVirtualCategories] = virtualCategories.map(localizedCategory);
  const homeCategory = {
    ...localizedHomeCategory,
    ...(sourceRailController?.homeCategory?.(data) || {}),
  };
  const classicCategories = [
    ...classicVirtualCategories,
    ...(data?.categories || []),
  ];

  if (hasUncategorizedGames(data)) classicCategories.push(localizedCategory(uncategorizedCategory));

  const sourceCategories = sourceRailController?.getSourceCategories?.(data) || [];
  const sourcePosition = sourceRailController?.sourcesSettings?.(data)?.categoryPosition || data?.settings?.sources?.categoryPosition || 'right';
  // Home reste toujours le bouton indépendant le plus à gauche. « Autres » est
  // ajouté à la fin des seules catégories Weeegus, avant les launchers placés à droite.
  const categories = sourcePosition === 'left'
    ? [homeCategory, ...sourceCategories, ...classicCategories]
    : [homeCategory, ...classicCategories, ...sourceCategories];

  return categories.map((category) => ({
    ...category,
    color: getCategoryColor(category, data),
  }));
}

function getEditableCategories() {
  return state.data?.categories || [];
}

function hasUncategorizedGames(data = getRenderData()) {
  return (data?.games || []).some((game) => !game.categoryId);
}

function findCategory(categoryId) {
  if (!categoryId || categoryId === 'uncategorized') return {
    ...localizedCategory(uncategorizedCategory),
    color: getCategoryColor(uncategorizedCategory),
  };
  return getCategories().find((category) => category.id === categoryId) || { name: t('library.categories.generic'), color: '#6c63ff' };
}

function findCategoryName(categoryId) {
  return findCategory(categoryId)?.name || t('library.categories.other');
}

function getLibraryGames() {
  return state.data?.games || [];
}

function categoryNameForGame(game = {}, data = getRenderData()) {
  if (!game.categoryId) return t('library.categories.other');
  return (data?.categories || []).find((category) => category.id === game.categoryId)?.name
    || t('library.categories.generic');
}

// V0.4.153 — perf : index de recherche réutilisé pendant un rendu. Le cache
// reste exact après renommage d'une catégorie, même si le tableau a été muté
// sur place, car sa signature porte les identifiants ET les noms réels.
const searchIndexCache = new WeakMap();

function invalidateSearchIndex(data = null) {
  if (data && typeof data === 'object') searchIndexCache.delete(data);
}

function searchIndexForData(data = getRenderData()) {
  if (!data || typeof data !== 'object') {
    return { categoryNames: new Map(), haystacks: new WeakMap() };
  }
  const categories = Array.isArray(data.categories) ? data.categories : [];
  const categorySignature = categories
    .map((category) => `${String(category?.id || '')}\u0000${String(category?.name || '')}`)
    .join('\u0001');
  const cached = searchIndexCache.get(data);
  if (cached
    && cached.categories === categories
    && cached.games === data.games
    && cached.categorySignature === categorySignature) {
    return cached;
  }
  const index = {
    categories,
    games: data.games,
    categorySignature,
    categoryNames: new Map(categories.map((category) => [String(category?.id || ''), String(category?.name || '')])),
    haystacks: new WeakMap(),
  };
  searchIndexCache.set(data, index);
  return index;
}

function searchCategoryName(game = {}, index = searchIndexForData()) {
  if (!game.categoryId) return t('library.categories.other');
  return index.categoryNames.get(String(game.categoryId)) || t('library.categories.generic');
}

function searchHaystack(game = {}, index = searchIndexForData()) {
  const title = String(game.title || '');
  const categoryId = String(game.categoryId || '');
  const categoryName = searchCategoryName(game, index);
  const target = String(game.launch?.target || '');
  const sourceBadge = String(game.sourceBadge || '');
  const cached = index.haystacks.get(game);
  if (cached
    && cached.title === title
    && cached.categoryId === categoryId
    && cached.categoryName === categoryName
    && cached.target === target
    && cached.sourceBadge === sourceBadge) {
    return cached.haystack;
  }
  const haystack = `${title} ${categoryName} ${target} ${sourceBadge}`.toLowerCase();
  index.haystacks.set(game, { title, categoryId, categoryName, target, sourceBadge, haystack });
  return haystack;
}

function libraryGameMatchesSearch(game = {}, search = state.search, data = getRenderData(), index = null) {
  const query = String(search || '').trim().toLowerCase();
  if (!query) return true;
  return searchHaystack(game, index || searchIndexForData(data)).includes(query);
}

function categoriesWithSearchCounts(categories = [], data = getRenderData()) {
  const search = String(state.search || '').trim();
  const selectedCategoryId = searchController?.isOpen?.() ? state.searchCategory : state.activeCategory;
  if (!search) return categories;
  const games = Array.isArray(data?.games) ? data.games : [];
  const searchIndex = searchIndexForData(data);

  // Un seul balayage de la bibliothèque au lieu d'un filtre complet par
  // catégorie : O(jeux + catégories), sans modifier le résultat affiché.
  const countsByCategory = new Map();
  let uncategorizedCount = 0;
  for (const game of games) {
    if (!libraryGameMatchesSearch(game, search, data, searchIndex)) continue;
    if (!game.categoryId) {
      uncategorizedCount += 1;
      continue;
    }
    countsByCategory.set(game.categoryId, (countsByCategory.get(game.categoryId) || 0) + 1);
  }

  return categories.map((category) => {
    if (!category || category.id === selectedCategoryId || ['home', 'all'].includes(category.id)) return category;

    let resultCount = 0;
    if (category.kind === 'source') {
      resultCount = sourceRailController?.getSourceSearchCount?.(category.sourceId || sourceRailController?.sourceIdFromCategory?.(category.id), search) || 0;
    } else if (category.id === 'uncategorized') {
      resultCount = uncategorizedCount;
    } else {
      resultCount = countsByCategory.get(category.id) || 0;
    }

    if (resultCount < 1) return category;
    return {
      ...category,
      searchResultCount: resultCount,
      searchResultLabel: t('library.view.searchResults', { count: resultCount, search }),
    };
  });
}

function filteredGamesUnsorted() {
  if (sourceRailController?.isSourceCategory?.(state.activeCategory)) {
    const storeId = sourceRailController.sourceIdFromCategory(state.activeCategory);
    return sourceRailController.getSourceGames(storeId, state.search);
  }

  if (sourceRailController?.isHomeCategory?.(state.activeCategory)) return [];

  const games = getLibraryGames();
  const data = getRenderData();
  const searchIndex = searchIndexForData(data);

  sourceRailController?.clearDisplayGames?.();
  return games.filter((game) => {
    if (state.activeCategory === 'uncategorized' && game.categoryId) return false;
    if (!['all', 'uncategorized', 'home'].includes(state.activeCategory) && game.categoryId !== state.activeCategory) return false;
    return libraryGameMatchesSearch(game, state.search, data, searchIndex);
  });
}

function gameSortTimestamp(game = {}) {
  const candidates = [game.createdAt, game.addedAt, game.updatedAt];
  for (const candidate of candidates) {
    const parsed = typeof candidate === 'number' ? candidate : Date.parse(String(candidate || ''));
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return 0;
}

function sortGameList(games = [], mode = 'az') {
  const next = Array.from(games || []);
  if (mode === 'newest') return next.sort((a, b) => gameSortTimestamp(b) - gameSortTimestamp(a) || String(a.title || '').localeCompare(String(b.title || ''), undefined, { sensitivity: 'base', numeric: true }));
  if (mode === 'oldest') return next.sort((a, b) => gameSortTimestamp(a) - gameSortTimestamp(b) || String(a.title || '').localeCompare(String(b.title || ''), undefined, { sensitivity: 'base', numeric: true }));
  return next.sort((a, b) => String(a.title || '').localeCompare(String(b.title || ''), undefined, { sensitivity: 'base', numeric: true }));
}

function filteredGames() {
  const games = filteredGamesUnsorted();
  if (sourceRailController?.isSourceCategory?.(state.activeCategory)) return games;
  return sortGameList(games, state.librarySort);
}

function searchSourceCategoryId(game = {}) {
  // Les catégories launcher représentent le provider qui a détecté/lancé le
  // jeu. Un jeu Heroic peut par exemple provenir du store Epic : dans ce cas
  // la catégorie reste Heroic. Cette identité doit rester identique à celle
  // utilisée par sourceItemsForStore() dans SourceRail.
  return String(
    game?.source?.providerId
      || game?.sourceProviderId
      || game?.sourceStoreId
      || game?.source?.storeId
      || ''
  ).trim().toLowerCase();
}

function searchGamesForCategory(games = [], categoryId = state.searchCategory) {
  const normalizedCategoryId = String(categoryId || 'all');
  if (!normalizedCategoryId || ['all', 'home'].includes(normalizedCategoryId)) return games;

  if (sourceRailController?.isSourceCategory?.(normalizedCategoryId)) {
    const sourceId = String(sourceRailController.sourceIdFromCategory(normalizedCategoryId) || '').toLowerCase();
    return games.filter((game) => searchSourceCategoryId(game) === sourceId);
  }

  if (normalizedCategoryId === 'favorites') {
    return games.filter((game) => Boolean(game?.favorite));
  }

  if (normalizedCategoryId === 'uncategorized') {
    return games.filter((game) => !game?.sourceStoreId && !String(game?.categoryId || '').trim());
  }

  return games.filter((game) => String(game?.categoryId || game?.searchCategoryId || '') === normalizedCategoryId);
}

function globalSearchGames(search = state.search, categoryId = state.searchCategory) {
  const query = String(search || '').trim();
  const sourceGames = sourceRailController?.getAllSourceGames?.(query) || [];
  const linkedLibraryIds = new Set(sourceGames.map((game) => String(game.libraryGameId || '')).filter(Boolean));
  const data = getRenderData();
  const index = searchIndexForData(data);
  const libraryGames = getLibraryGames()
    .filter((game) => !linkedLibraryIds.has(String(game.id || '')))
    .filter((game) => libraryGameMatchesSearch(game, query, data, index))
    .map((game) => ({
      ...game,
      sourceBadge: searchCategoryName(game, index),
      searchCategoryId: game.categoryId || 'uncategorized',
    }));
  return sortGameList(searchGamesForCategory([...libraryGames, ...sourceGames], categoryId), 'az');
}

function searchResultCategory(game = {}) {
  const sourceCategoryId = searchSourceCategoryId(game);
  if (sourceCategoryId) {
    return getCategories().find((category) => category.kind === 'source' && String(category.sourceId || '').toLowerCase() === sourceCategoryId);
  }
  return findCategory(game.searchCategoryId || game.categoryId || 'uncategorized');
}

function sortOptionsHtml(selected = 'az') {
  return [
    ['az', t('sort.az')],
    ['newest', t('sort.newest')],
    ['oldest', t('sort.oldest')],
  ].map(([value, label]) => `<option value="${value}"${value === selected ? ' selected' : ''}>${label}</option>`).join('');
}

function syncLibrarySortControl() {
  const header = $('#libraryViewHeader');
  const select = $('#libraryGameSort');
  const isRegularLibrary = !sourceRailController?.isHomeCategory?.(state.activeCategory)
    && !sourceRailController?.isSourceCategory?.(state.activeCategory)
    && !weeegusGameController?.isSecretSearch?.(state.search);
  header?.classList.toggle('hidden', !isRegularLibrary);
  if (select) select.innerHTML = sortOptionsHtml(state.librarySort);
}

function applyTheme(data = getRenderData()) {
  window.WeeegusSettingsRuntime?.apply?.(data || {});
}

function syncGameZoomControl() {
  const input = document.querySelector('#gameScaleRange');
  const value = document.querySelector('#gameScaleValue');
  if (input && window.WeeegusGameScale) {
    input.min = String(window.WeeegusGameScale.MIN_SCALE);
    input.max = String(window.WeeegusGameScale.dynamicMaxScale?.() || window.WeeegusGameScale.MAX_SCALE);
    input.step = String(window.WeeegusGameScale.STEP || 0.01);
    input.value = String(state.gameScale);
  }
  if (value && window.WeeegusSettingsScale?.formatPercent) {
    value.textContent = window.WeeegusSettingsScale.formatPercent(state.gameScale);
  }
}

function applyGameZoom(nextScale = state.gameScale) {
  state.gameScale = window.WeeegusGameScale?.apply(nextScale) ?? 1;
  syncGameZoomControl();
}

function bumpGameZoom(direction) {
  state.gameScale = window.WeeegusGameScale?.bump(state.gameScale, direction) ?? state.gameScale;
  syncGameZoomControl();
}

const HOME_SCALE_STORAGE_KEY = 'weegus.homeScale.free.v1';
const HOME_SCALE_MIN = 0.32;
const HOME_SCALE_MAX = 4;
const HOME_SCALE_STEP = 0.07;

function cleanHomeScale(value) {
  const numeric = Number.parseFloat(value);
  const safe = Number.isFinite(numeric) ? numeric : 1;
  return Math.round(Math.max(HOME_SCALE_MIN, Math.min(HOME_SCALE_MAX, safe)) * 100) / 100;
}

function readHomeZoom() {
  return cleanHomeScale(localStorage.getItem(HOME_SCALE_STORAGE_KEY) || 1);
}

function applyHomeZoom(nextScale = state.homeScale) {
  state.homeScale = cleanHomeScale(nextScale);
  document.querySelector('#homeView')?.style?.setProperty('--home-game-scale', String(state.homeScale));
  localStorage.setItem(HOME_SCALE_STORAGE_KEY, String(state.homeScale));
  return state.homeScale;
}

function bumpHomeZoom(direction) {
  applyHomeZoom(state.homeScale + (direction * HOME_SCALE_STEP));
  if (sourceRailController?.isHomeCategory?.(state.activeCategory)) {
    renderGames({ animateIntro: false });
  }
}

function renderStats() {
  // Les statistiques visibles ont été retirées de l'écran principal pour garder l'espace Weeegus compact.
}

function renderCategoryOptions() {
  addGameDialogController?.renderCategoryOptions();
}

async function reorderMainCategories(nextOrderIds = []) {
  if (!state.data || !Array.isArray(state.data.categories)) return;

  const currentCategories = state.data.categories || [];
  const byId = new Map(currentCategories.map((category) => [category.id, category]));
  const ordered = nextOrderIds.map((id) => byId.get(id)).filter(Boolean);

  if (ordered.length !== currentCategories.length) return;

  const unchanged = ordered.every((category, index) => category.id === currentCategories[index]?.id);
  if (unchanged) return;

  const previousData = state.data;
  const optimisticData = {
    ...state.data,
    categories: ordered,
  };

  setData(optimisticData);
  render();

  try {
    const nextData = await window.weegus.data.updateSettingsAndCategories(state.data.settings || {}, ordered);
    setData(nextData);
    render();
    toast(t('library.category.reorder.success'), 'success');
  } catch (error) {
    setData(previousData);
    render();
    toast(error.message || t('library.category.reorder.error'), 'error');
  }
}

function renderCategoryBar(data = getRenderData()) {
  if (state.activeCategory === 'uncategorized' && !hasUncategorizedGames(data)) {
    state.activeCategory = 'all';
  }

  const selectedCategoryId = searchController?.isOpen?.() ? state.searchCategory : state.activeCategory;
  window.WeeegusBottomBar.render({
    bar: $('#categoryBar'),
    categories: categoriesWithSearchCounts(getCategories(data), data),
    activeCategory: selectedCategoryId,
    onSelect: (categoryId) => {
      if (searchController?.isOpen?.()) {
        // V0.4.261 — la barre des catégories devient un filtre propre à la
        // recherche. La catégorie normale de bibliothèque reste mémorisée pour
        // être retrouvée intacte quand la recherche est fermée.
        state.searchCategory = categoryId;
        window.WeeegusBottomBar?.setActiveCategory?.({
          bar: $('#categoryBar'),
          activeCategory: categoryId,
        });
        renderSearchResults({ animateIntro: false });
        return;
      }

      state.activeCategory = categoryId;
      window.WeeegusBottomBar?.setActiveCategory?.({
        bar: $('#categoryBar'),
        activeCategory: categoryId,
      });
      const games = filteredGames();
      const profile = state.data?.settings?.artworks?.animatedCoverPerformance || 'performance';
      // Amorcer les posters avant même de reconstruire la vue, sans attendre
      // le disque ni un décodeur. La navigation ne relance plus le rendu global
      // (thème, catégories, paramètres, statistiques) à chaque simple filtre.
      void window.WeeegusAnimatedCoverCache?.prepareView?.(games, {
        scope: `category:${categoryId}`,
        profile,
      });
      renderGames({ animateIntro: false, navigation: true });
    },
    onReorder: reorderMainCategories,
    onSourceReorder: (categoryIds) => sourceRailController?.reorderStores?.(categoryIds),
  });
}

function previewSettingsOnMain({ settings, categories } = {}) {
  const previewData = {
    ...(state.data || {}),
    settings: {
      ...(state.data?.settings || {}),
      ...(settings || {}),
      sources: {
        ...(state.data?.settings?.sources || {}),
        ...(settings?.sources || {}),
      },
    },
    categories: Array.isArray(categories) ? categories : (state.data?.categories || []),
  };

  mainSettingsPreviewData = previewData;
  radioController?.previewSettings?.(previewData);
  renderCategoryBar(previewData);

  const nextCardSignature = gameCardSettingsSignature(previewData);
  if (nextCardSignature !== mainSettingsPreviewCardSignature) {
    renderGames({ animateIntro: false });
    mainSettingsPreviewCardSignature = nextCardSignature;
  }
}

function resetSettingsPreviewOnMain(snapshot = {}) {
  mainSettingsPreviewData = null;

  // V0.4.8 — Annuler doit restaurer l'apparence réelle immédiatement,
  // pas seulement vider les données de preview. Sinon le dernier style testé
  // pouvait rester appliqué au DOM jusqu'au prochain rendu complet.
  const restoredData = snapshot?.settings
    ? {
        ...(state.data || {}),
        settings: snapshot.settings,
        categories: Array.isArray(snapshot.categories) ? snapshot.categories : (state.data?.categories || []),
      }
    : state.data;

  const restoredSignature = gameCardSettingsSignature(restoredData || state.data);
  restorePreviewLibrarySort();
  gameActionsController?.resetLivePreviewState?.();
  sourceRailController?.resetLivePreviewState?.();
  applyTheme(restoredData || state.data);
  radioController?.resetLivePreviewState?.(restoredData || state.data);
  renderCategoryBar(restoredData || state.data);
  // Un rendu complet remet aussi les favoris, tris et lancements simulés à leur
  // état réellement sauvegardé lorsque l'utilisateur quitte le mode Live.
  renderGames({ animateIntro: false });
  survivalController?.sync?.();
  mainSettingsPreviewCardSignature = restoredSignature;
}

function viewTitle() {
  const category = getCategories().find((item) => item.id === state.activeCategory);
  if (!category) return t('library.view.allGames');
  if (category.id === 'home') return t('sources.home');
  if (category.kind === 'source') return category.name;
  if (category.id === 'all') return t('library.view.allGames');
  if (category.id === 'favorites') return t('library.view.favorites');
  if (category.id === 'uncategorized') return t('library.view.uncategorized');
  return category.name;
}

function viewSubtitle(count) {
  if (state.activeCategory === 'home') return '';
  if (sourceRailController?.isSourceCategory?.(state.activeCategory)) {
    return t('sources.detectedSubtitle', { count, store: viewTitle() });
  }
  if (state.search) return t('library.view.searchResults', { count, search: state.search });
  if (state.activeCategory === 'favorites') return t('library.view.favoriteSubtitle');
  if (state.activeCategory === 'uncategorized') return t('library.view.uncategorizedSubtitle');
  if (state.activeCategory !== 'all') return t('library.view.categorySubtitle', { name: viewTitle() });
  return '';
}

function renderGames(options = {}) {
  const grid = $('#gameGrid');
  const empty = $('#emptyState');
  const isHome = sourceRailController?.isHomeCategory?.(state.activeCategory);
  const isSource = sourceRailController?.isSourceCategory?.(state.activeCategory);
  syncLibrarySortControl();

  document.body.classList.toggle('home-view-active', Boolean(isHome));
  document.body.classList.toggle('source-view-active', Boolean(isSource));
  if (isHome) {
    if (grid) grid.className = 'game-grid hidden';
    empty?.classList.add('hidden');
    sourceRailController?.hideSourceHeader?.();
    sourceRailController?.clearDisplayGames?.();
    homeRecentGames = sourceRailController?.getHomeRecentGames?.(state.search) || [];
    homeFavoriteGames = sourceRailController?.getHomeFavoriteGames?.(state.search) || [];
    sourceRailController?.renderHome?.({
      recentCount: homeRecentGames.length,
      favoriteCount: homeFavoriteGames.length,
    });
    homeRecentGridController?.render?.(options);
    homeFavoriteGridController?.render?.(options);
    gameScaleHintController?.sync?.();
    return;
  }

  sourceRailController?.hideHome?.();
  if (grid) grid.className = 'game-grid';
  if (isSource) {
    const storeId = sourceRailController.sourceIdFromCategory(state.activeCategory);
    const games = filteredGames();
    sourceRailController.renderSourceHeader(storeId, games.length);
  } else {
    sourceRailController?.hideSourceHeader?.();
  }
  gameGridController?.render(options);
  gameScaleHintController?.sync?.();
}

function renderSearchResults(options = {}) {
  const query = String(state.search || '').trim();
  const secret = Boolean(weeegusGameController?.isSecretSearch?.(query));
  document.body.classList.toggle('weegus-game-search-active', secret && Boolean(searchController?.isOpen?.()));
  const subtitle = $('#searchViewSubtitle');
  if (secret) {
    weeegusGameController?.renderSearchCard?.();
    if (subtitle) subtitle.textContent = t('library.view.searchResults', { count: 1, search: query });
    return;
  }
  weeegusGameController?.clearSearchCard?.();
  globalSearchRenderGames = globalSearchGames(query);
  const count = globalSearchRenderGames.length;
  if (subtitle) subtitle.textContent = query
    ? t('library.view.searchResults', { count, search: query })
    : t('library.view.allGames');
  searchGameGridController?.render({ animateIntro: options.animateIntro !== false });
  gameScaleHintController?.sync?.();
  const cards = $$('#searchGameGrid .game-card');
  globalSearchRenderGames.forEach((game, index) => {
    const category = searchResultCategory(game);
    cards[index]?.style?.setProperty('--search-category-color', getCategoryColor(category || {}, getRenderData()));
  });
}

function render(options = {}) {
  const renderData = getRenderData();
  applyTheme(renderData);
  applyGameZoom();
  applyHomeZoom();
  renderStats();
  renderCategoryOptions();
  renderCategoryBar(renderData);
  renderGames(options);
  survivalController?.sync?.();
  mainSettingsPreviewCardSignature = gameCardSettingsSignature(renderData);
}

async function renderAfterFavoriteToggle(gameId, isFavorite) {
  try {
    await sourceRailController?.syncLibraryFavorite?.(gameId, isFavorite);
  } catch (error) {
    window.WeeegusRuntimeDiagnostics?.reportCaught?.('favorite:source-sync', error, { gameId, isFavorite }, 'warn');
  }

  // Le clic est déjà reflété localement avant l'IPC. Les vues qui changent de
  // contenu (Accueil/Favoris) sont actualisées ensuite, sans bloquer le feedback.
  window.requestAnimationFrame?.(() => {
    renderStats();
    if (sourceRailController?.isHomeCategory?.(state.activeCategory) || state.activeCategory === 'favorites') {
      renderGames({ animateIntro: false, favoriteFeedbackGameId: '' });
    }
  });
}

// Un favori posé depuis une page launcher ne change jamais la liste des jeux
// affichés dans cette page : seul l'état de la carte bouge, et il a déjà été
// peint de façon optimiste. Seules les vues dont le CONTENU dépend des favoris
// (Accueil, catégorie Favoris) sont réellement reconstruites.
function renderAfterSourceFavoriteToggle(displayGameId = '') {
  window.setTimeout(() => {
    renderStats();
    if (sourceRailController?.isHomeCategory?.(state.activeCategory) || state.activeCategory === 'favorites') {
      renderGames({ animateIntro: false, favoriteFeedbackGameId: String(displayGameId || '') });
    }
  }, 0);
}

function applyFavoriteOptimistic(gameId, isFavorite, options = {}) {
  const feedback = options.feedback !== false;
  gameGridController?.updateFavoriteState?.(gameId, isFavorite, { feedback });
  searchGameGridController?.updateFavoriteState?.(gameId, isFavorite, { feedback });
  homeRecentGridController?.updateFavoriteState?.(gameId, isFavorite, { feedback });
  homeFavoriteGridController?.updateFavoriteState?.(gameId, isFavorite, { feedback });
}

function animatedCoverMigrationNodes() {
  return {
    dialog: document.querySelector('#animatedCoverMigrationDialog'),
    progress: document.querySelector('#animatedCoverMigrationProgress'),
    status: document.querySelector('#animatedCoverMigrationStatus'),
    count: document.querySelector('#animatedCoverMigrationCount'),
    cancel: document.querySelector('#cancelAnimatedCoverMigrationButton'),
  };
}

function closeAnimatedCoverMigration(delay = 0) {
  window.clearTimeout(animatedCoverMigrationCloseTimer);
  animatedCoverMigrationCloseTimer = window.setTimeout(() => {
    const dialog = animatedCoverMigrationNodes().dialog;
    if (dialog?.open) dialog.close();
  }, Math.max(0, Number(delay || 0)));
}

function handleAnimatedCoverMigrationProgress(payload = {}) {
  const nodes = animatedCoverMigrationNodes();
  const total = Math.max(0, Number(payload.total || 0));
  const completed = Math.max(0, Number(payload.completed || 0));
  if (nodes.progress) {
    nodes.progress.max = Math.max(1, total);
    nodes.progress.value = Math.min(total, completed);
  }
  if (nodes.count) nodes.count.textContent = `${completed} / ${total}`;

  if (payload.status === 'started') {
    if (total < 1) return;
    if (nodes.status) nodes.status.textContent = t('animatedCoverV3.starting');
    if (nodes.dialog && !nodes.dialog.open) nodes.dialog.showModal();
    return;
  }
  if (payload.status === 'progress') {
    if (nodes.status) nodes.status.textContent = t('animatedCoverV3.preparing', { current: completed, total });
    return;
  }

  if (payload.data) setData(payload.data);
  if (payload.sources) sourceRailController?.replaceScan?.(payload.sources);
  if (payload.data || payload.sources) render({ animateIntro: false });

  if (payload.status === 'completed') {
    if (nodes.status) nodes.status.textContent = t('animatedCoverV3.completed');
    closeAnimatedCoverMigration(900);
  } else if (payload.status === 'completed-with-errors') {
    if (nodes.status) nodes.status.textContent = t('animatedCoverV3.completedWithErrors', { count: payload.failed || 0 });
    closeAnimatedCoverMigration(1800);
  } else if (payload.status === 'cancelled') {
    if (nodes.status) nodes.status.textContent = t('animatedCoverV3.cancelled');
    closeAnimatedCoverMigration(900);
  }
}

function startAnimatedCoverMigration() {
  if (!animatedCoverMigrationBound) {
    animatedCoverMigrationBound = true;
    window.WeeegusAnimatedCoverCache?.bindMigrationProgress?.(handleAnimatedCoverMigrationProgress);
    const nodes = animatedCoverMigrationNodes();
    nodes.dialog?.addEventListener?.('cancel', (event) => event.preventDefault());
    nodes.cancel?.addEventListener?.('click', () => window.weegus?.animatedCovers?.cancelMigration?.());
    window.addEventListener('weegus:animated-cover-cache-cleared', async () => {
      const refreshed = await window.weegus.data.get();
      setData(refreshed);
      render({ animateIntro: false });
      startAnimatedCoverMigration();
    });
  }
  void window.WeeegusAnimatedCoverCache?.runMigration?.();
}

async function loadData() {
  const nextData = await window.weegus.data.get();
  applyMandatoryDefaultThemeScales(nextData);
  let systemLocale = navigator.language || 'fr';
  try {
    systemLocale = await window.weegus?.app?.getLocale?.() || systemLocale;
  } catch (error) {
    window.WeeegusRuntimeDiagnostics?.reportCaught?.('app:system-locale', error, {}, 'info');
  }
  window.WeeegusI18n?.init?.({
    preference: nextData?.settings?.general?.language || 'auto',
    systemLocale,
  });
  setData(nextData);
  // Le contrôleur Mise à jour est construit avant le chargement des données.
  // Resynchroniser ici empêche la valeur par défaut Stable de rester en mémoire
  // alors que launcher_data.json contient déjà Beta.
  updateDialogController?.syncChannelFromData?.();
  await window.WeeegusAnimatedCoverCache?.initializeLibrary?.(
    nextData?.games || [],
    nextData?.settings?.artworks?.animatedCoverPerformance || 'performance',
  );
  await sourceRailController?.initialize?.();
  createHomeGameGridControllers();
  const initialGames = filteredGames();
  const initialProfile = nextData?.settings?.artworks?.animatedCoverPerformance || 'performance';
  // V3 lit directement posterPath/animationPath depuis les jeux. Aucun lookup,
  // hachage ou travail de conversion ne doit précéder le premier rendu.
  render();
  void window.WeeegusAnimatedCoverCache?.prepareView?.(initialGames, {
    scope: 'initial-view',
    profile: initialProfile,
  });
  startAnimatedCoverMigration();
  guidedOnboardingController?.startIfNeeded?.(nextData);
}

function getGame(gameId) {
  return state.data?.games?.find((item) => item.id === gameId);
}

async function addCategory() {
  const name = await window.weegusDialog.prompt(t('library.category.new.prompt'));
  if (!name?.trim()) return;
  try {
    setData(await window.weegus.category.add(name));
    state.activeCategory = state.data.categories.at(-1)?.id || 'all';
    render();
    toast(t('library.category.new.success'), 'success');
  } catch (error) {
    toast(error.message || t('library.category.new.error'), 'error');
  }
}

function waitForResetBusyPaint() {
  return new Promise((resolve) => {
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => window.setTimeout(resolve, 24));
    });
  });
}

async function runWithResetBusy(operation) {
  const busyDialog = document.querySelector('#backupBusyDialog');
  const busyTitle = busyDialog?.querySelector('#backupBusyTitle');
  const busyMessage = busyDialog?.querySelector('#backupBusyMessage');
  const trackedButtons = Array.from(document.querySelectorAll('#settingsResetDataButton, #resetDataButton'));
  const previousDisabled = trackedButtons.map((button) => button.disabled);

  if (busyTitle) busyTitle.textContent = t('reset.busy.title');
  if (busyMessage) busyMessage.textContent = t('reset.busy.message');
  busyDialog?.setAttribute('aria-busy', 'true');
  document.body.classList.add('backup-operation-active');
  trackedButtons.forEach((button) => { button.disabled = true; });

  try {
    if (busyDialog && !busyDialog.open) busyDialog.showModal();
    await waitForResetBusyPaint();
    return await operation();
  } finally {
    busyDialog?.removeAttribute('aria-busy');
    if (busyDialog?.open) busyDialog.close();
    document.body.classList.remove('backup-operation-active');
    trackedButtons.forEach((button, index) => { button.disabled = previousDisabled[index]; });
  }
}

async function resetData() {
  const ok = await window.WeeegusConfirmDialog?.ask?.({
    kicker: t('reset.confirm.kicker'),
    title: t('reset.confirm.title'),
    message: t('reset.confirm.message'),
    detail: t('reset.confirm.detail'),
    confirmLabel: t('reset.confirm.action'),
    cancelLabel: t('common.cancel'),
    danger: true,
    icon: 'reset',
  });
  if (!ok) return;

  try {
    const resetResult = await runWithResetBusy(() => window.weegus.data.reset());
    setData(resetResult);
    window.WeeegusI18n?.setPreference?.(resetResult?.settings?.general?.language || 'auto');
    state.activeCategory = 'home';
    state.search = '';
    if ($('#searchInput')) $('#searchInput').value = '';
    searchController?.clearAndClose({ notify: false });
    render();
    toast(t('reset.success'));
  } catch (error) {
    toast(error.message || t('reset.error'), 'error');
  }
}

function createGameGridController() {
  gameGridController = window.WeeegusGameGrid.create({
    grid: $('#gameGrid'),
    empty: $('#emptyState'),
    getGames: filteredGames,
    getAllGames: () => {
      if (!sourceRailController?.isSourceCategory?.(state.activeCategory)) return getLibraryGames();
      const storeId = sourceRailController.sourceIdFromCategory(state.activeCategory);
      return sourceRailController.getSourceGames(storeId, '');
    },
    getState: () => ({
      ...state,
      data: getRenderData(),
    }),
    getCategory: findCategory,
    getViewTitle: viewTitle,
    getViewSubtitle: viewSubtitle,
    onLaunch: (gameId, event) => {
      const sourceGame = sourceRailController?.getDisplayGame?.(gameId);
      if (sourceGame) return sourceRailController.launchSourceGame(sourceGame, event);
      return gameActionsController?.launch(gameId, event);
    },
    onFavorite: (gameId, event) => {
      const sourceGame = sourceRailController?.getDisplayGame?.(gameId);
      if (sourceGame) return sourceRailController.toggleSourceFavorite(sourceGame, event);
      return gameActionsController?.toggleFavorite(gameId, event);
    },
    onCover: (gameId) => {
      const sourceGame = sourceRailController?.getDisplayGame?.(gameId);
      if (sourceGame) {
        if (sourceGame.libraryGameId) openGameEditor(sourceGame.libraryGameId);
        else openSourceGameEditor(sourceGame);
        return;
      }
      openGameEditor(gameId);
    },
    onMenu: (gameId, anchorElement, event) => {
      const sourceGame = sourceRailController?.getDisplayGame?.(gameId);
      if (sourceGame) return sourceRailController.showGameMenu(gameId, anchorElement, event);
      return gameActionsController?.showMenu(gameId, anchorElement, event);
    },
  });

  searchGameGridController = window.WeeegusGameGrid.create({
    grid: $('#searchGameGrid'),
    empty: $('#searchEmptyState'),
    getGames: () => globalSearchRenderGames,
    getAllGames: () => {
      const hasSourceGames = Boolean(sourceRailController?.getScan?.()?.games?.some?.((game) => !game.hidden));
      return getLibraryGames().length || hasSourceGames ? [{}] : [];
    },
    getState: () => ({ ...state, data: getRenderData() }),
    getCategory: findCategory,
    getViewTitle: () => t('topbar.search.action'),
    getViewSubtitle: (count) => t('library.view.searchResults', { count, search: state.search }),
    suppressHeaderUpdates: true,
    onLaunch: (gameId, event) => {
      const sourceGame = sourceRailController?.getDisplayGame?.(gameId);
      if (sourceGame) return sourceRailController.launchSourceGame(sourceGame, event);
      return gameActionsController?.launch(gameId, event);
    },
    onFavorite: (gameId, event) => {
      const sourceGame = sourceRailController?.getDisplayGame?.(gameId);
      if (sourceGame) return sourceRailController.toggleSourceFavorite(sourceGame, event);
      return gameActionsController?.toggleFavorite(gameId, event);
    },
    onCover: (gameId) => {
      const sourceGame = sourceRailController?.getDisplayGame?.(gameId);
      if (sourceGame) {
        if (sourceGame.libraryGameId) openGameEditor(sourceGame.libraryGameId);
        else openSourceGameEditor(sourceGame);
        return;
      }
      openGameEditor(gameId);
    },
    onMenu: (gameId, anchorElement, event) => {
      const sourceGame = sourceRailController?.getDisplayGame?.(gameId);
      if (sourceGame) return sourceRailController.showGameMenu(gameId, anchorElement, event);
      return gameActionsController?.showMenu(gameId, anchorElement, event);
    },
    decorateCard: (card, game) => {
      const category = searchResultCategory(game);
      card?.style?.setProperty('--search-category-color', getCategoryColor(category || {}, getRenderData()));
      card?.classList?.add('search-result-card');
    },
  });
}

function createHomeGameGridControllers() {
  if (homeRecentGridController || homeFavoriteGridController) return;

  function sectionCallbacks() {
    return {
      onLaunch: (gameId, event) => {
        const sourceGame = sourceRailController?.getDisplayGame?.(gameId);
        if (sourceGame) return sourceRailController.launchSourceGame(sourceGame, event);
        return gameActionsController?.launch(gameId, event);
      },
      onFavorite: (gameId, event) => {
        const sourceGame = sourceRailController?.getDisplayGame?.(gameId);
        if (sourceGame) return sourceRailController.toggleSourceFavorite(sourceGame, event);
        return gameActionsController?.toggleFavorite(gameId, event);
      },
      onCover: (gameId) => {
        const sourceGame = sourceRailController?.getDisplayGame?.(gameId);
        if (sourceGame) {
          if (sourceGame.libraryGameId) openGameEditor(sourceGame.libraryGameId);
          else openSourceGameEditor(sourceGame);
          return;
        }
        openGameEditor(gameId);
      },
      onMenu: (gameId, anchorElement, event) => {
        const sourceGame = sourceRailController?.getDisplayGame?.(gameId);
        if (sourceGame) return sourceRailController.showGameMenu(gameId, anchorElement, event);
        return gameActionsController?.showMenu(gameId, anchorElement, event);
      },
    };
  }

  const shared = {
    getState: () => ({ ...state, data: getRenderData() }),
    getCategory: findCategory,
    getViewTitle: () => t('sources.home'),
    getViewSubtitle: () => '',
    suppressHeaderUpdates: true,
    ...sectionCallbacks(),
  };

  const recentGrid = $('#homeRecentGrid');
  const recentEmpty = $('#homeRecentEmpty');
  if (recentGrid && recentEmpty) {
    homeRecentGridController = window.WeeegusGameGrid.create({
      ...shared,
      grid: recentGrid,
      empty: recentEmpty,
      getGames: () => homeRecentGames,
      getAllGames: () => homeRecentGames,
      decorateCard: (card, game) => {
        if (!card || !game?.recentKey) return;
        const button = document.createElement('button');
        button.className = 'home-recent-remove-button';
        button.type = 'button';
        button.dataset.action = 'remove-recent';
        button.dataset.recentKey = String(game.recentKey);
        button.setAttribute('aria-label', t('sources.home.removeRecent'));
        button.setAttribute('title', t('sources.home.removeRecent'));
        button.innerHTML = '<span aria-hidden="true">×</span>';
        card.appendChild(button);
      },
      onAction: (action, _gameId, actionElement) => {
        if (action !== 'remove-recent') return;
        sourceRailController?.removeRecentGame?.(actionElement?.dataset?.recentKey || '');
      },
      getEmptyView: () => ({
        className: 'home-recent-empty',
        html: `<span aria-hidden="true">⌁</span><strong>${t('sources.emptyRecentTitle')}</strong><small>${t('sources.emptyRecentText')}</small>`,
      }),
    });
    homeRecentGridController.bind();
  }

  const favoriteGrid = $('#homeFavoritesGrid');
  const favoriteEmpty = $('#homeFavoritesEmpty');
  if (favoriteGrid && favoriteEmpty) {
    homeFavoriteGridController = window.WeeegusGameGrid.create({
      ...shared,
      grid: favoriteGrid,
      empty: favoriteEmpty,
      getGames: () => homeFavoriteGames,
      getAllGames: () => homeFavoriteGames,
      getEmptyView: () => ({ className: 'home-favorites-empty', html: '' }),
    });
    homeFavoriteGridController.bind();
  }
}

function createSearchController() {
  searchController = window.WeeegusSearchBox.create({
    view: $('#searchView'),
    content: $('.content'),
    input: $('#searchInput'),
    button: $('#searchToggleButton'),
    clearButton: $('#searchClearButton'),
    closeButton: $('#searchCloseButton'),
    getSearch: () => state.search,
    setSearch: (value) => { state.search = value; },
    onSearchChange: () => {
      renderCategoryBar();
      if (searchController?.isOpen?.()) renderSearchResults();
    },
    beforeOpen: async () => {
      state.searchCategory = 'all';
      radioController?.hide?.();
      if ($('#settingsDialog')?.open) await settingsDialogController?.close?.();
      else if (window.WeeegusWorkspaceStack?.activeKey?.() !== 'library') window.WeeegusWorkspaceStack?.closeToLibrary?.('search');
    },
    onClose: () => {
      state.searchCategory = 'all';
      globalSearchRenderGames = [];
      weeegusGameController?.clearSearchCard?.();
      document.body.classList.remove('weegus-game-search-active');
        renderCategoryBar();
      gameScaleHintController?.sync?.();
    },
  });
}

function createGameScaleHintController() {
  gameScaleHintController = window.WeeegusGameScaleHint?.create?.({
    getData: () => state.data,
    hasSourceGames: () => (sourceRailController?.getAllSourceGames?.('') || []).length > 0,
    isGameScreen: () => Boolean(state.data)
      && !searchController?.isOpen?.()
      && !sourceRailController?.isHomeCategory?.(state.activeCategory)
      && !document.body.classList.contains('radio-view-active'),
  }) || null;
  gameScaleHintController?.sync?.();
}

function openGameEditor(gameId) {
  if (document.body?.classList?.contains('settings-live-preview')) {
    toast(t('library.action.previewDisabled', { action: t('library.editor.editPreviewDisabled') }), 'warning');
    return;
  }
  const game = getGame(gameId);
  if (!game) return;
  addGameDialogController?.open(game);
}

function openSourceGameEditor(sourceGame) {
  if (!sourceGame?.sourceKey) return;
  if (document.body?.classList?.contains('settings-live-preview')) {
    toast(t('library.action.previewDisabled', { action: t('library.editor.editPreviewDisabled') }), 'warning');
    return;
  }
  addGameDialogController?.openSource?.(sourceGame);
}

function openNewGame(event) {
  if (document.body?.classList?.contains('settings-live-preview')) {
    toast(t('library.action.previewDisabled', { action: t('library.editor.addPreviewDisabled') }), 'warning');
    return;
  }
  if (survivalController?.blockIfNoHp?.('add', event)) return;
  addGameDialogController?.open();
}

function createAddGameDialogController() {
  addGameDialogController = window.WeeegusAddGameDialog.create({
    dialog: $('#gameDialog'),
    form: $('#gameForm'),
    eyebrowLabel: $('#gameDialogEyebrow'),
    headingLabel: $('#gameDialogTitle'),
    titleInput: $('#gameTitle'),
    categorySelect: $('#gameCategory'),
    targetInput: $('#gameTarget'),
    argsInput: $('#gameArgs'),
    coverInput: $('#gameCover'),
    coverPreview: $('#gameCoverPreview'),
    coverHint: $('#gameCoverHint'),
    favoriteInput: $('#gameFavorite'),
    pickTargetButton: $('#pickTargetButton'),
    pickCoverButton: $('#pickCoverButton'),
    clearCoverButton: $('#clearCoverButton'),
    saveButton: $('#saveGameButton'),
    closeButtons: $$('[data-close-game-dialog]'),
    getCategories: getEditableCategories,
    getSettings: () => state.data?.settings || {},
    setData,
    toast,
    beforeAddSave: (event) => !survivalController?.blockIfNoHp?.('add', event),
    onSaved: (nextData, payload, meta = {}) => {
      const survivalBefore = survivalController?.snapshot?.();
      setData(nextData);
      if (meta.mode === 'add') state.activeCategory = payload.categoryId || 'uncategorized';
      render();
      if (meta.mode === 'add') {
        survivalController?.showStateChangeFeedback?.(survivalBefore, t('survival.event.gameAdded'));
        try {
          window.dispatchEvent(new CustomEvent('weegus:game-added', {
            detail: { data: nextData, payload },
          }));
        } catch (error) {
          window.WeeegusRuntimeDiagnostics?.reportCaught?.('app:game-added-event', error, { gameId: payload?.id || '' }, 'warn');
        }
      }
    },
    onSourceSaved: (result) => {
      if (result?.data) setData(result.data);
      sourceRailController?.replaceScan?.(result?.sources || result);
      render();
    },
  });
}


function createEasterEggCelebrationController() {
  easterEggCelebrationController = window.WeeegusEasterEggCelebration?.create?.({ toast }) || null;
}

function createSurvivalController() {
  survivalController = window.WeeegusSurvivalMode?.create({
    getData: () => state.data,
    setData,
    render,
    toast,
    statusElement: $('#survivalStatus'),
    notificationElement: $('#survivalTopNotice'),
    aboutLogoButton: $('#aboutSurvivalLogoButton'),
    aboutClickHint: $('#aboutSurvivalHint'),
    settingsCard: $('#survivalSettingsCard'),
    settingsHpLabel: $('#survivalSettingsHp'),
    settingsNote: $('#survivalSettingsNote'),
    disableButton: $('#disableSurvivalButton'),
    easterEggCountElement: $('#easterEggDiscoveredCount'),
    easterEggBrandRow: $('#easterEggBrandSoundRow'),
    easterEggSurvivalRow: $('#easterEggSurvivalRow'),
    easterEggBrandStatus: $('#easterEggBrandSoundStatus'),
    easterEggSurvivalStatus: $('#easterEggSurvivalStatus'),
    easterEggGameRow: $('#easterEggGameRow'),
    easterEggGameStatus: $('#easterEggGameStatus'),
    easterEggGameScore: $('#easterEggGameScore'),
    playLogoSound: () => window.WeeegusTopBar?.playSurvivalLogoSound?.(),
    closeAbout: () => topBarController?.closeAbout?.(),
    onEasterEggDiscovered: (id) => easterEggCelebrationController?.celebrate?.(id),
  });
}

function createWeeegusGameController() {
  weeegusGameController = window.WeeegusGame?.create?.({
    grid: $('#searchGameGrid'),
    empty: $('#searchEmptyState'),
    getData: () => state.data,
    setData,
    toast,
    survival: survivalController,
    playCollisionSound: () => window.WeeegusTopBar?.playSurvivalLogoSound?.(),
  }) || null;
}

function createGameActionsController() {
  gameActionsController = window.WeeegusGameActions.create({
    getGame,
    setData,
    render,
    toast,
    onEdit: openGameEditor,
    onFavoriteOptimistic: applyFavoriteOptimistic,
    onFavoriteSaved: renderAfterFavoriteToggle,
    onAnimatedCoverResume: (options) => gameGridController?.scheduleAnimatedCoverRecovery?.(options),
    survival: survivalController,
  });
}


function createSourceRailController() {
  sourceRailController = window.WeeegusSourceRail?.create?.({
    home: $('#homeView'),
    header: $('#sourceViewHeader'),
    grid: $('#gameGrid'),
    empty: $('#emptyState'),
    getData: () => state.data,
    setData,
    renderApp: render,
    toast,
    launchLibraryGame: (gameId, event) => gameActionsController?.launch?.(gameId, event),
    setLibraryFavorite: (gameId, favorite, event) => gameActionsController?.setFavorite?.(gameId, favorite, event),
    toggleLibraryFavorite: (gameId, event) => gameActionsController?.toggleFavorite?.(gameId, event),
    editLibraryGame: openGameEditor,
    editSourceGame: openSourceGameEditor,
    survival: survivalController,
    onRestartGuidedTour: () => guidedOnboardingController?.restart?.({ delay: 260 }),
    onHomeContentAvailable: () => { void guidedOnboardingController?.dismissForContent?.(); },
    onFavoriteOptimistic: applyFavoriteOptimistic,
    onSourceFavoriteSettled: renderAfterSourceFavoriteToggle,
  }) || null;
}


function createSettingsDialogController() {
  settingsDialogController = window.WeeegusSettingsDialog.create({
    dialog: $('#settingsDialog'),
    closeButtons: $$('[data-close-settings-dialog]'),
    saveButton: $('#saveSettingsButton'),
    cancelButton: $('#cancelSettingsButton'),
    navButtons: $$('[data-settings-nav]'),
    categoriesPreview: $('#settingsCategoriesPreview'),
    categoryGlobalColorInput: $('#categoryGlobalColorInput'),
    categoryGlobalResetButton: $('#resetCategoryGlobalColorButton'),
    categoryColorList: $('#settingsCategoryColorList'),
    categoryPresetPanel: $('#categoryPresetPanel'),
    categoryPresetTargetLabel: $('#categoryPresetTargetLabel'),
    newCategoryNameInput: $('#newCategoryNameInput'),
    addSettingsCategoryButton: $('#addSettingsCategoryButton'),
    languageSelect: $('#languageSelect'),
    launchAtWindowsStartupInput: $('#launchAtWindowsStartupToggle'),
    minimizeOnGameLaunchInput: $('#minimizeOnGameLaunchToggle'),
    closeOnGameLaunchInput: $('#closeOnGameLaunchToggle'),
    steamInputBridgeAutoStartInput: $('#steamInputBridgeAutoStartToggle'),
    steamInputBridgeConfirmMissingControllerInput: $('#steamInputBridgeConfirmMissingControllerToggle'),
    showRadioButtonInput: $('#showRadioButtonToggle'),
    radioResumeOnStartupInput: $('#radioResumeOnStartupToggle'),
    radioGameLaunchBehaviorInput: $('#radioGameLaunchBehaviorSelect'),
    radioResumeAfterGameInput: $('#radioResumeAfterGameToggle'),
    radioAutoReconnectInput: $('#radioAutoReconnectToggle'),
    radioVisualizerStyleInputs: $$('input[name="radioVisualizerStyle"]'),
    radioVisualizerColorModeInputs: $$('input[name="radioVisualizerColorMode"]'),
    radioControlsColorModeInputs: $$('input[name="radioControlsColorMode"]'),
    radioControlsCustomColorInput: $('#radioControlsCustomColorInput'),
    radioControlsColorButtons: $$('[data-radio-controls-color]'),
    radioControlsResetButton: $('#radioControlsResetButton'),
    restartGuidedTourButton: $('#restartGuidedTourButton'),
    themeSelect: $('#themePresetSelect'),
    categoryBarStyleSelect: $('#categoryBarStyleSelect'),
    topbarStyleSelect: $('#topbarStyleSelect'),
    searchStyleSelect: $('#searchStyleSelect'),
    uiButtonStyleSelect: $('#uiButtonStyleSelect'),
    panelStyleSelect: $('#panelStyleSelect'),
    contextMenuStyleSelect: $('#contextMenuStyleSelect'),
    scrollbarStyleSelect: $('#scrollbarStyleSelect'),
    favoriteStyleSelect: $('#favoriteStyleSelect'),
    gameTitleStyleSelect: $('#gameTitleStyleSelect'),
    emptyStateStyleSelect: $('#emptyStateStyleSelect'),
    motionStyleSelect: $('#motionStyleSelect'),
    libraryLayoutStyleSelect: $('#libraryLayoutStyleSelect'),
    sourceCategoryPositionSelect: $('#sourceCategoryPositionSelect'),
    gameCardStyleSelect: $('#gameCardStyleSelect'),
    gameArtworkStyleSelect: $('#gameArtworkStyleSelect'),
    gameHoverStyleSelect: $('#gameHoverStyleSelect'),
    gameGlowStyleSelect: $('#gameGlowStyleSelect'),
    launchAnimationStyleSelect: $('#launchAnimationStyleSelect'),
    gameScreenBackgroundSelect: $('#gameScreenBackgroundSelect'),
    customThemePresetSelect: $('#customThemePresetSelect'),
    customThemePresetNameInput: $('#customThemePresetNameInput'),
    customThemePresetSummary: $('#customThemePresetSummary'),
    saveCustomThemePresetButton: $('#saveCustomThemePresetButton'),
    applyCustomThemePresetButton: $('#applyCustomThemePresetButton'),
    updateCustomThemePresetButton: $('#updateCustomThemePresetButton'),
    renameCustomThemePresetButton: $('#renameCustomThemePresetButton'),
    duplicateCustomThemePresetButton: $('#duplicateCustomThemePresetButton'),
    deleteCustomThemePresetButton: $('#deleteCustomThemePresetButton'),
    exportCustomThemePresetsButton: $('#exportCustomThemePresetsButton'),
    importCustomThemePresetsButton: $('#importCustomThemePresetsButton'),
    appScaleInput: $('#appScaleRange'),
    appScaleValue: $('#appScaleValue'),
    appScaleResetButton: $('#resetAppScaleButton'),
    gameScaleInput: $('#gameScaleRange'),
    gameScaleValue: $('#gameScaleValue'),
    gameScaleResetButton: $('#resetGameScaleButton'),
    showGameNamesInput: $('#showGameNamesToggle'),
    accentColorInput: $('#accentColorInput'),
    hoverColorInput: $('#hoverColorInput'),
    tabColorInput: $('#tabColorInput'),
    hoverGlowStrengthInput: $('#hoverGlowStrengthRange'),
    hoverGlowStrengthValue: $('#hoverGlowStrengthValue'),
    hoverGlowStrengthResetButton: $('#resetHoverGlowStrengthButton'),
    hoverGlowSpreadInput: $('#hoverGlowSpreadRange'),
    hoverGlowSpreadValue: $('#hoverGlowSpreadValue'),
    hoverGlowSpreadResetButton: $('#resetHoverGlowSpreadButton'),
    colorTargetButtons: $$('.settings-color-target[data-color-target]'),
    colorPresetTargetLabel: $('#colorPresetTargetLabel'),
    colorPresetPanel: $('#colorPresetPanel'),
    previewToggle: $('#settingsPreviewToggle'),
    previewToggles: $$('[data-settings-preview-toggle]'),
    colorPresetButtons: $$('.settings-color-presets [data-color-value]'),
    colorResetButtons: $$('[data-color-reset]'),
    artworkSourceInput: $('#artworkSourceSelect'),
    animatedCoversInput: $('#animatedCoversSelect'),
    animatedCoverPerformanceInput: $('#animatedCoverPerformanceSelect'),
    animatedCoverRamUsage: $('#animatedCoverRamUsage'),
    animatedCoverDiskUsage: $('#animatedCoverDiskUsage'),
    clearAnimatedCoverCacheButton: $('#clearAnimatedCoverCacheButton'),
    artworkApiKeyInput: $('#artworkApiKeyInput'),
    accessibilityProfileInput: $('#accessibilityProfileSelect'),
    reduceMotionInput: $('#reduceMotionToggle'),
    highContrastInput: $('#highContrastToggle'),
    exportFullBackupButton: $('#exportFullBackupButton'),
    importFullBackupButton: $('#importFullBackupButton'),
    openDataFolderButton: $('#openDataFolderButton'),
    resetDataButton: $('#settingsResetDataButton'),
    getData: () => state.data,
    toast,
    onAppScaleChange: (scale) => {
      state.appScale = scale;
      render();
    },
    onGameScaleChange: (scale) => {
      state.gameScale = scale;
      applyGameZoom(scale);
    },
    onLanguagePreferenceChanged: async (language) => {
      const nextData = await window.weegus.data.updateSettings({ general: { language } });
      // La langue n'affecte ni l'index de recherche ni les médias animés :
      // éviter tout travail de fond inutile pour ce micro-enregistrement.
      setData(nextData, { invalidateSearchIndex: false, scheduleAnimatedPreload: false });
      window.WeeegusI18n?.setPreference?.(nextData?.settings?.general?.language || 'auto');
      return nextData;
    },
    onSettingsSaved: (nextData, saveOptions = {}) => {
      const wasLivePreview = document.body?.classList?.contains('settings-live-preview');
      const previousCardSignature = gameCardSettingsSignature(state.data);
      mainSettingsPreviewData = null;
      restorePreviewLibrarySort();
      gameActionsController?.resetLivePreviewState?.();
      sourceRailController?.resetLivePreviewState?.();
      radioController?.resetLivePreviewState?.(nextData);
      setData(nextData);
      window.WeeegusI18n?.setPreference?.(nextData?.settings?.general?.language || 'auto');
      const nextCardSignature = gameCardSettingsSignature(state.data);

      if (wasLivePreview) {
        render({ animateIntro: false });
        gameGridController?.scheduleAnimatedCoverRecovery?.({ assumeFocused: true, warmMedia: true });
        return;
      }

      if (saveOptions.forceRender === true) {
        if (saveOptions.source === 'backup-import') {
          state.activeCategory = 'home';
          state.search = '';
          const searchInput = $('#searchInput');
          if (searchInput) searchInput.value = '';
          searchController?.clearAndClose({ notify: false });
        }
        render({ animateIntro: false });
        gameGridController?.scheduleAnimatedCoverRecovery?.({ assumeFocused: true, warmMedia: true });
        return;
      }

      // Une modification de topbar, panneaux, couleurs ou disposition ne doit pas
      // reconstruire toutes les cartes et redémarrer les décodeurs animés.
      if (previousCardSignature === nextCardSignature) {
        applyTheme(state.data);
        applyGameZoom();
        renderStats();
        renderCategoryOptions();
        renderCategoryBar(state.data);
        survivalController?.sync?.();
        mainSettingsPreviewCardSignature = nextCardSignature;
        gameGridController?.scheduleAnimatedCoverRecovery?.({ assumeFocused: true, warmMedia: true });
        return;
      }
      render({ animateIntro: false });
    },
    onResetData: resetData,
    onSettingsPreview: previewSettingsOnMain,
    onSettingsPreviewReset: resetSettingsPreviewOnMain,
    onRestartGuidedTour: async () => {
      await settingsDialogController?.close?.();
      void guidedOnboardingController?.restart?.({ delay: 520 });
    },
  });
  $('#deleteLauncherMediaButton')?.addEventListener('click', () => {
    if (document.body?.classList?.contains('settings-live-preview')) {
      toast(t('library.action.previewDisabled', { action: t('library.action.thisAction') }), 'warning');
      return;
    }
    sourceRailController?.showMediaCleanupManager?.();
  });
}


function createGuidedOnboardingController() {
  guidedOnboardingController = window.WeeegusGuidedOnboarding?.create?.({
    getData: () => state.data,
    setData,
    hasExistingContent: () => Boolean(sourceRailController?.hasStartedHomeContent?.()),
    showSettingsCategories: () => settingsDialogController?.showSection?.('categories'),
    toast,
  });
}


function createUpdateDialogController() {
  updateDialogController = window.WeeegusUpdateDialog?.create?.({
    dialog: $('#updateDialog'),
    checkButton: $('#checkUpdateButton'),
    channelSelect: $('#updateChannelSelect'),
    channelDescription: $('#updateChannelDescription'),
    statusElement: $('#aboutUpdateStatus'),
    aboutButton: $('#topAboutButton'),
    closeButtons: $$('[data-close-update-dialog]'),
    getData: () => state.data,
    setData: (nextData) => setData(nextData, { invalidateSearchIndex: false, scheduleAnimatedPreload: false }),
    toast,
  });
  if (window.weegus?.app?.smokeHarness === true) {
    window.__weegusSmokeUpdateDialogController = updateDialogController;
  }
}

function createTopBarController() {
  topBarController = window.WeeegusTopBar.create({
    eggText: $('#weeegusEggHotspot'),
    aboutButton: $('#topAboutButton'),
    aboutDialog: $('#aboutDialog'),
    settingsButton: $('#settingsButton'),
    windowMinimizeButton: $('#windowMinimizeButton'),
    windowMaximizeButton: $('#windowMaximizeButton'),
    windowCloseButton: $('#windowCloseButton'),
    externalLinkButtons: $$('[data-open-external]'),
    onSettings: () => settingsDialogController?.open(),
    onBrandEgg: (event) => {
      survivalController?.discoverEasterEgg?.('weegusSound', { replay: true });
      survivalController?.reportEvent?.('easter-egg', 'Easter Egg', event);
    },
  });
}

function createRadioController() {
  radioController = window.WeeegusRadioPlayer?.create?.({
    getData: () => state.data,
    setData,
    toast,
    beforeOpen: async () => {
      // Ne fermer la recherche que si elle est réellement ouverte : inutile de
      // reconstruire la barre de catégories ni d'attendre deux frames au clic.
      let closedOverlay = false;
      const searchInput = $('#searchInput');
      if (searchController?.isOpen?.() || (searchInput && searchInput.value)) {
        searchController?.clearAndClose?.({ notify: false });
        closedOverlay = true;
      }
      if ($('#settingsDialog')?.open) {
        if (!document.body?.classList?.contains('settings-live-preview')) {
          await settingsDialogController?.close?.();
          closedOverlay = true;
        }
      } else if (window.WeeegusWorkspaceStack?.activeKey?.() !== 'library') {
        window.WeeegusWorkspaceStack?.closeToLibrary?.('radio');
        closedOverlay = true;
      }
      if (closedOverlay) {
        await new Promise((resolve) => window.requestAnimationFrame(() => window.requestAnimationFrame(resolve)));
      }
    },
  }) || null;
  radioController?.bind?.();
}

function createControllers() {
  createEasterEggCelebrationController();
  createSurvivalController();
  createWeeegusGameController();
  createGameActionsController();
  createSettingsDialogController();
  createGameGridController();
  createSourceRailController();
  createSearchController();
  createGameScaleHintController();
  createAddGameDialogController();
  createUpdateDialogController();
  createTopBarController();
  createGuidedOnboardingController();
  createRadioController();
}

let ctrlWheelZoomState = null;

function applyCtrlZoomPreview(mode, value) {
  if (mode === 'home') {
    document.querySelector('#homeView')?.style?.setProperty('--home-game-scale', String(value));
  } else {
    document.documentElement.style.setProperty('--game-scale', String(value));
  }
}

function finishCtrlWheelZoom() {
  const st = ctrlWheelZoomState;
  if (!st) return;
  ctrlWheelZoomState = null;
  if (st.raf) window.cancelAnimationFrame(st.raf);
  if (st.mode === 'home') {
    applyHomeZoom(st.target);
    if (sourceRailController?.isHomeCategory?.(state.activeCategory)) {
      renderGames({ animateIntro: false });
    }
  } else {
    applyGameZoom(st.target);
    gameScaleHintController?.complete?.();
  }
}

function handleCtrlWheelZoom(event) {
  if (!event.ctrlKey) return;
  event.preventDefault();
  let mode = 'game';
  if (sourceRailController?.isHomeCategory?.(state.activeCategory)) {
    if (event.target?.closest?.('#homeLaunchersPanel, .home-hub-tabs')) return;
    mode = 'home';
  }
  if (ctrlWheelZoomState && ctrlWheelZoomState.mode !== mode) finishCtrlWheelZoom();
  if (!ctrlWheelZoomState) {
    const start = mode === 'home' ? state.homeScale : state.gameScale;
    ctrlWheelZoomState = { mode, current: start, target: start, raf: 0, lastTime: 0, lastApplied: start };
  }
  const st = ctrlWheelZoomState;
  const direction = event.deltaY < 0 ? 1 : -1;
  const step = mode === 'home' ? HOME_SCALE_STEP : (window.WeeegusGameScale?.STEP ?? 0.07);
  const min = mode === 'home' ? HOME_SCALE_MIN : (window.WeeegusGameScale?.MIN_SCALE ?? 0.32);
  const max = mode === 'home' ? HOME_SCALE_MAX : (window.WeeegusGameScale?.dynamicMaxScale?.() ?? 4);
  st.target = Math.round(Math.max(min, Math.min(max, st.target + direction * step)) * 100) / 100;
  if (st.raf) return;
  st.lastTime = performance.now();
  const tick = (now) => {
    st.raf = 0;
    const dt = Math.max(1, Math.min(64, now - st.lastTime));
    st.lastTime = now;
    const diff = st.target - st.current;
    if (Math.abs(diff) < 0.002) {
      st.current = st.target;
      if (st.lastApplied !== st.target) {
        applyCtrlZoomPreview(st.mode, st.current);
        st.lastApplied = st.target;
      }
      finishCtrlWheelZoom();
      return;
    }
    st.current += diff * (1 - Math.exp(-dt / 70));
    // N'écrit la variable CSS (qui déclenche un recalage de la grille) que par paliers de 0.02 :
    // le zoom reste progressif sans recalculer la grille à chaque image.
    const quantized = Math.round(st.current / 0.02) * 0.02;
    if (Math.abs(quantized - st.lastApplied) >= 0.019) {
      st.lastApplied = quantized;
      applyCtrlZoomPreview(st.mode, quantized);
    }
    st.raf = window.requestAnimationFrame(tick);
  };
  st.raf = window.requestAnimationFrame(tick);
}

function bindGlobalShortcuts() {
  window.addEventListener('wheel', handleCtrlWheelZoom, { passive: false });

  window.addEventListener('resize', () => {
    window.requestAnimationFrame(() => {
      applyGameZoom(state.gameScale);
      applyHomeZoom(state.homeScale);
    });
  });

  window.addEventListener('keydown', (event) => {
    if (event.ctrlKey && event.key.toLowerCase() === 'f') {
      event.preventDefault();
      void searchController.open();
      return;
    }

    if (event.key === 'Escape' && searchController?.isOpen()) {
      searchController.clearAndClose();
      return;
    }

    const target = event.target instanceof Element ? event.target : null;
    const isEditable = Boolean(target?.closest?.('input, textarea, select, [contenteditable="true"], [role="textbox"]'));
    const isInteractiveActivation = Boolean(target?.closest?.('button, a, [role="button"], [role="menuitem"]'))
      && [' ', 'Enter'].includes(event.key);
    const hasBlockingSurface = Boolean(document.querySelector('dialog[open], .context-menu:not(.hidden), .modal-backdrop:not(.hidden)'));
    if (!event.defaultPrevented
      && event.key?.length === 1
      && !event.ctrlKey && !event.metaKey && !event.altKey
      && !isEditable && !isInteractiveActivation && !hasBlockingSurface
      && document.hasFocus?.()) {
      event.preventDefault();
      void searchController.open({ focus: false }).then(() => {
        searchController.insertText(event.key);
        $('#searchInput')?.focus();
      });
      return;
    }

    if (event.ctrlKey && event.shiftKey && event.key.toLowerCase() === 'r') {
      document.body.classList.toggle('show-dev-reset');
    }
  });
}


function isSupportedLaunchDropPath(filePath) {
  return Boolean(window.WeeegusLaunchTargets?.isSupportedLaunchDropPath?.(filePath));
}

function isSupportedLaunchDropItem(item) {
  return isSupportedLaunchDropPath(item?.path || '') || isSupportedLaunchDropPath(item?.name || '');
}

function hasDraggedFiles(event) {
  const transfer = event?.dataTransfer;
  if (!transfer) return false;
  if (Array.from(transfer.files || []).length) return true;
  return Array.from(transfer.items || []).some((item) => item?.kind === 'file');
}

function pathFromDraggedFile(file) {
  if (!file) return '';
  return file.path || window.weegus?.util?.getPathForFile?.(file) || '';
}

function draggedFilePaths(event) {
  return Array.from(event?.dataTransfer?.files || [])
    .map((file) => ({
      path: pathFromDraggedFile(file),
      name: file?.name || '',
    }))
    .filter((item) => item.path || item.name);
}

function launcherDropBlocked(event) {
  return Boolean(event.target?.closest?.('#gameDialog[open], .modal[open], .game-category-picker:not(.hidden), .artwork-browser:not(.hidden), .sgdb-candidate-picker:not(.hidden)'));
}

function mainLaunchDropOverlay() {
  let overlay = document.querySelector('.main-launch-drop-overlay');
  if (overlay) return overlay;
  overlay = document.createElement('div');
  overlay.className = 'main-launch-drop-overlay';
  overlay.setAttribute('aria-hidden', 'true');
  document.body.appendChild(overlay);
  return overlay;
}

function setLauncherDropOverlay(active = false) {
  mainLaunchDropOverlay().classList.toggle('is-active', Boolean(active));
}

function bindGlobalLaunchDrops() {
  let dragDepth = 0;

  document.addEventListener('dragenter', (event) => {
    if (!hasDraggedFiles(event) || launcherDropBlocked(event)) return;
    dragDepth += 1;
    setLauncherDropOverlay(true);
  });

  document.addEventListener('dragover', (event) => {
    if (!hasDraggedFiles(event) || launcherDropBlocked(event)) return;
    event.preventDefault?.();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    setLauncherDropOverlay(true);
  });

  document.addEventListener('dragleave', (event) => {
    if (!hasDraggedFiles(event)) return;
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0 || event.target === document || event.target === document.body) setLauncherDropOverlay(false);
  });

  document.addEventListener('drop', async (event) => {
    if (!hasDraggedFiles(event) || launcherDropBlocked(event)) return;
    event.preventDefault?.();
    dragDepth = 0;
    setLauncherDropOverlay(false);

    if (document.body?.classList?.contains('settings-live-preview')) {
      toast(t('library.action.previewDisabled', { action: t('library.editor.addPreviewDisabled') }), 'warning');
      return;
    }

    if (survivalController?.blockIfNoHp?.('add', event)) return;

    const allPaths = draggedFilePaths(event);
    const paths = allPaths.filter(isSupportedLaunchDropItem);
    if (!paths.length) {
      if (allPaths.length) toast(t('library.drop.unsupported'), 'error');
      return;
    }

    try {
      const resolved = await window.weegus?.dialog?.resolveLaunchDropPaths?.(paths);
      if (!resolved?.ok || !resolved.target) {
        toast(t('library.drop.unrecognized'), 'error');
        return;
      }
      if (paths.length > 1) {
        const retained = resolved.suggestedTitle || (resolved.pickedPath || resolved.target || '').split(/[\\/]/).pop() || t('library.drop.firstRecognized');
        const ok = await window.weegusDialog.confirm(t('library.drop.multiple', { title: retained }));
        if (!ok) return;
      }
      addGameDialogController?.openFromLaunchTarget?.(resolved);
    } catch (error) {
      toast(error?.message || t('library.drop.error'), 'error');
    }
  });

  window.addEventListener('blur', () => {
    dragDepth = 0;
    setLauncherDropOverlay(false);
  });
}

function bindEvents() {
  createControllers();

  animatedCoverGameModeUnsubscribe?.();
  animatedCoverGameModeUnsubscribe = window.weegus?.animatedCovers?.onGameMode?.((active) => {
    window.dispatchEvent(new CustomEvent('weegus:animated-cover-runtime-mode', {
      detail: { gameMode: Boolean(active) },
    }));
  }) || null;

  window.addEventListener('weegus:language-changed', () => {
    if (!state.data) return;
    renderCategoryOptions();
    renderCategoryBar(state.data);
    syncLibrarySortControl();
    gameGridController?.refreshTranslations?.();
    searchGameGridController?.refreshTranslations?.();
    settingsDialogController?.refreshTranslations?.();
    addGameDialogController?.refreshTranslations?.();
    updateDialogController?.refreshTranslations?.();
    guidedOnboardingController?.refreshTranslations?.();
    gameScaleHintController?.refreshTranslations?.();
    sourceRailController?.refreshTranslations?.();
    weeegusGameController?.refreshTranslations?.();
    survivalController?.sync?.();
    radioController?.refreshTranslations?.();
    if ((state.data.games || []).length === 0 || filteredGames().length === 0) {
      renderGames({ animateIntro: false });
    }
  });

  window.addEventListener('weegus:live-preview-layout-change', (event) => {
    if (event?.detail?.enabled !== false) return;
    restorePreviewLibrarySort();
    gameActionsController?.resetLivePreviewState?.();
    sourceRailController?.resetLivePreviewState?.();
    radioController?.resetLivePreviewState?.(state.data || {});
    // Les favoris et lancements simulés ne vivent que dans le DOM : un rendu
    // depuis les données réelles garantit qu'aucun état de test ne survit.
    renderGames({ animateIntro: false });
  });

  $('#libraryGameSort')?.addEventListener('change', (event) => {
    const nextSort = ['az', 'newest', 'oldest'].includes(event.target.value) ? event.target.value : 'az';
    if (document.body?.classList?.contains('settings-live-preview')) {
      if (!mainSettingsPreviewLibrarySort) mainSettingsPreviewLibrarySort = state.librarySort;
      state.librarySort = nextSort;
    } else {
      state.librarySort = nextSort;
      window.localStorage?.setItem?.('weegus.sort.library.v1', state.librarySort);
    }
    renderGames({ animateIntro: false });
  });
  $('#addGameButton').addEventListener('click', openNewGame);
  bindGlobalLaunchDrops();
  $('#resetDataButton').addEventListener('click', resetData);
  gameGridController.bind();
  searchGameGridController.bind();
  searchController.bind();
  addGameDialogController.bind();
  settingsDialogController.bind();
  updateDialogController?.bind?.();
  topBarController.bind();
  survivalController?.bind?.();
  bindGlobalShortcuts();
}

function notifyRendererReady() {
  window.requestAnimationFrame(() => {
    window.requestAnimationFrame(() => {
      window.weegus?.app?.rendererReady?.();
    });
  });
}

function applyPlatformUiAdjustments() {
  // Sous Linux, la section « Manettes » (Steam Input Bridge / Steam Controller) est spécifique à Windows.
  if (window.weegus?.platform === 'linux') {
    document.querySelectorAll('[data-settings-nav="controllers"], [data-settings-section="controllers"]').forEach((element) => element.remove());
    document.documentElement.classList.add('platform-linux');
  }
}

async function initializeRenderer() {
  applyPlatformUiAdjustments();
  state.appScale = window.WeeegusAppScale?.apply(window.WeeegusAppScale.read()) ?? 1;
  state.gameScale = window.WeeegusGameScale?.read() ?? 1;
  state.homeScale = readHomeZoom();
  bindEvents();
  applyGameZoom();
  applyHomeZoom();
  await loadData();
  window.WeeegusSteamInputBridge?.configure?.({
    getData: () => state.data,
    onData: (nextData) => setData(nextData, { invalidateSearchIndex: false, scheduleAnimatedPreload: false }),
    openOptions: () => {
      if (window.weegus?.platform === 'linux') return;
      settingsDialogController.open();
      settingsDialogController.showSection('controllers');
      window.requestAnimationFrame(() => document.querySelector('#steamInputBridgePanel')?.scrollIntoView({ block: 'center' }));
    },
  });
  // Le Main ne doit lancer le smoke test qu'une fois les données, les sources
  // et le premier rendu réellement prêts. Le signal envoyé avant loadData()
  // rendait le scénario dépendant de la vitesse de la machine CI.
  notifyRendererReady();
  updateDialogController?.startAutomaticChecks?.();
}

window.addEventListener('DOMContentLoaded', () => {
  const run = window.WeeegusRuntimeDiagnostics?.run;
  if (typeof run === 'function') {
    void run('renderer.initialize', initializeRenderer).catch(() => { /* weeegus-benign: run() a déjà journalisé et marqué l’erreur fatale. */ });
    return;
  }
  void initializeRenderer();
});

window.addEventListener('beforeunload', () => {
  updateDialogController?.stopAutomaticChecks?.();
  animatedCoverGameModeUnsubscribe?.();
  animatedCoverGameModeUnsubscribe = null;
  radioController?.destroy?.();
  radioController = null;
});
