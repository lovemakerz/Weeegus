(function () {
  const RATE_WINDOW_MS = 10_000;
  const RATE_LIMIT = 3;
  const MAX_TEXT = 12_000;
  const rateState = new Map();

  function clip(value = '', limit = MAX_TEXT) {
    const text = String(value ?? '');
    return text.length > limit ? `${text.slice(0, limit)}…` : text;
  }

  function cleanError(error) {
    if (!error) return { message: 'Erreur inconnue', stack: '' };
    if (typeof error === 'string') return { message: clip(error), stack: '' };
    return {
      message: clip(error.message || String(error)),
      stack: clip(error.stack || ''),
      name: clip(error.name || 'Error', 120),
    };
  }

  function allowed(fingerprint) {
    const timestamp = Date.now();
    const current = rateState.get(fingerprint);
    if (!current || timestamp - current.startedAt >= RATE_WINDOW_MS) {
      rateState.set(fingerprint, { startedAt: timestamp, count: 1 });
      return true;
    }
    current.count += 1;
    return current.count <= RATE_LIMIT;
  }

  function report(source, error, context = {}, level = 'error') {
    const cleaned = cleanError(error);
    const fingerprint = `${level}|${source}|${cleaned.message}`;
    if (!allowed(fingerprint)) return Promise.resolve(false);
    const payload = {
      source: clip(source || 'runtime', 220),
      level,
      message: cleaned.message,
      stack: cleaned.stack,
      context,
      userAgent: navigator.userAgent || '',
    };
    try {
      const result = window.weegus?.diagnostics?.report?.(payload);
      return result?.catch ? result.catch(() => false) : Promise.resolve(Boolean(result));
    } catch (_) {
      return Promise.resolve(false);
    }
  }

  function reportCaught(source, error, context = {}, level = 'warn') {
    void report(source, error, {
      caught: true,
      ...(context && typeof context === 'object' ? context : {}),
    }, level);
    return false;
  }

  async function run(label, callback) {
    try {
      return await callback();
    } catch (error) {
      document.body?.classList?.add?.('renderer-fatal-error');
      document.body?.setAttribute?.('data-renderer-fatal-source', clip(label, 160));
      await report(label, error, { phase: 'guarded-run' }, 'fatal');
      throw error;
    }
  }

  window.addEventListener('error', (event) => {
    report('window.error', event.error || event.message, {
      filename: event.filename || '',
      line: Number(event.lineno || 0),
      column: Number(event.colno || 0),
    });
  });

  window.addEventListener('unhandledrejection', (event) => {
    report('window.unhandledrejection', event.reason, { phase: 'promise' });
  });

  window.WeeegusRuntimeDiagnostics = Object.freeze({
    report,
    reportCaught,
    run,
  });
}());
