(function () {
  const SUPPORTED_LOCALES = Object.freeze(['fr', 'en', 'es', 'de', 'pt-BR', 'it', 'pl', 'tr', 'ru', 'uk', 'cs', 'zh-CN', 'ja', 'ko']);
  const DEFAULT_LOCALE = 'fr';
  const catalogs = window.WeeegusLocaleCatalogs || {};

  let preference = 'auto';
  let systemLocale = DEFAULT_LOCALE;
  let activeLocale = DEFAULT_LOCALE;
  let initialized = false;

  function canonicalizeLocale(value) {
    const normalized = String(value || '').trim().toLowerCase().replace(/_/g, '-');
    if (normalized === 'pt-br') return 'pt-BR';
    if (normalized === 'zh-cn') return 'zh-CN';
    if (['fr', 'en', 'es', 'de', 'it', 'pl', 'tr', 'ru', 'uk', 'cs', 'ja', 'ko'].includes(normalized)) return normalized;
    return '';
  }

  function normalizePreference(value) {
    const normalized = String(value || 'auto').trim().toLowerCase().replace(/_/g, '-');
    if (normalized === 'auto') return 'auto';
    return canonicalizeLocale(normalized) || 'auto';
  }

  function localeFromSystem(value) {
    const normalized = String(value || '').trim().toLowerCase().replace(/_/g, '-');
    if (normalized === 'pt-br' || normalized.startsWith('pt-br-')) return 'pt-BR';
    if (normalized === 'zh' || normalized === 'zh-cn' || normalized.startsWith('zh-cn-') || normalized === 'zh-sg' || normalized.startsWith('zh-sg-') || normalized === 'zh-hans' || normalized.startsWith('zh-hans-')) return 'zh-CN';
    const base = normalized.split('-')[0];
    return ['fr', 'en', 'es', 'de', 'it', 'pl', 'tr', 'ru', 'uk', 'cs', 'ja', 'ko'].includes(base) ? base : DEFAULT_LOCALE;
  }

  function resolveLocale(nextPreference = preference, nextSystemLocale = systemLocale) {
    const normalizedPreference = normalizePreference(nextPreference);
    return normalizedPreference === 'auto'
      ? localeFromSystem(nextSystemLocale)
      : normalizedPreference;
  }

  function interpolate(value, variables = {}) {
    return String(value || '').replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (_match, key) => {
      const replacement = variables[key];
      return replacement === undefined || replacement === null ? '' : String(replacement);
    });
  }

  function t(key, variables = {}) {
    const normalizedKey = String(key || '').trim();
    if (!normalizedKey) return '';
    const activeValue = catalogs?.[activeLocale]?.[normalizedKey];
    const fallbackValue = catalogs?.[DEFAULT_LOCALE]?.[normalizedKey];
    return interpolate(activeValue ?? fallbackValue ?? normalizedKey, variables);
  }

  function applyAttribute(element, attributeName, key) {
    if (!element || !key) return;
    element.setAttribute(attributeName, t(key));
  }

  function apply(root = document) {
    const scope = root?.querySelectorAll ? root : document;
    scope.querySelectorAll('[data-i18n]').forEach((element) => {
      element.textContent = t(element.dataset.i18n);
    });
    scope.querySelectorAll('[data-i18n-html]').forEach((element) => {
      element.innerHTML = t(element.dataset.i18nHtml);
    });
    scope.querySelectorAll('[data-i18n-title]').forEach((element) => {
      applyAttribute(element, 'title', element.dataset.i18nTitle);
    });
    scope.querySelectorAll('[data-i18n-aria-label]').forEach((element) => {
      applyAttribute(element, 'aria-label', element.dataset.i18nAriaLabel);
    });
    scope.querySelectorAll('[data-i18n-placeholder]').forEach((element) => {
      applyAttribute(element, 'placeholder', element.dataset.i18nPlaceholder);
    });
    scope.querySelectorAll('[data-i18n-alt]').forEach((element) => {
      applyAttribute(element, 'alt', element.dataset.i18nAlt);
    });
    document.documentElement.lang = activeLocale;
    document.documentElement.dataset.locale = activeLocale;
  }

  function emitLanguageChanged(previousLocale, previousPreference) {
    try {
      window.dispatchEvent(new CustomEvent('weegus:language-changed', {
        detail: {
          locale: activeLocale,
          previousLocale,
          preference,
          previousPreference,
          systemLocale,
        },
      }));
    } catch (_) { /* weeegus-benign: événement de traduction optionnel indisponible; le catalogue actif reste appliqué. */ }
  }

  function setPreference(nextPreference, options = {}) {
    const previousLocale = activeLocale;
    const previousPreference = preference;
    preference = normalizePreference(nextPreference);
    if (options.systemLocale) systemLocale = String(options.systemLocale);
    activeLocale = resolveLocale(preference, systemLocale);
    apply(options.root || document);
    if (options.emit !== false && (previousLocale !== activeLocale || previousPreference !== preference)) {
      emitLanguageChanged(previousLocale, previousPreference);
    }
    return activeLocale;
  }

  function init(options = {}) {
    systemLocale = String(options.systemLocale || navigator.language || DEFAULT_LOCALE);
    preference = normalizePreference(options.preference);
    activeLocale = resolveLocale(preference, systemLocale);
    initialized = true;
    apply(document);
    if (options.emit === true) emitLanguageChanged('', '');
    return activeLocale;
  }

  window.WeeegusI18n = {
    SUPPORTED_LOCALES,
    DEFAULT_LOCALE,
    init,
    apply,
    t,
    setPreference,
    normalizePreference,
    resolveLocale,
    getLocale: () => activeLocale,
    getPreference: () => preference,
    getSystemLocale: () => systemLocale,
    isInitialized: () => initialized,
  };
}());
