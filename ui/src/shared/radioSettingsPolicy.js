(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.WeeegusRadioSettingsPolicy = api;
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const RECONNECT_DELAYS_MS = Object.freeze([2000, 5000, 10000, 20000, 30000]);

  function normalizeGeneral(general = {}) {
    const source = general && typeof general === 'object' ? general : {};
    return {
      showRadioButton: source.showRadioButton !== false,
      resumeOnStartup: source.radioResumeOnStartup !== false,
      gameLaunchBehavior: ['pause', 'mute', 'continue'].includes(source.radioGameLaunchBehavior)
        ? source.radioGameLaunchBehavior
        : 'pause',
      resumeAfterGame: source.radioResumeAfterGame !== false,
      autoReconnect: source.radioAutoReconnect !== false,
    };
  }

  function reconnectDelay(attempt = 0) {
    const normalizedAttempt = Number.isFinite(Number(attempt)) ? Math.max(0, Math.floor(Number(attempt))) : 0;
    return RECONNECT_DELAYS_MS[Math.min(normalizedAttempt, RECONNECT_DELAYS_MS.length - 1)];
  }

  function canAutoReconnect(state = {}) {
    return Boolean(
      state.enabled
      && state.current
      && !state.intentionalPause
      && !state.stoppedExplicitly
      && !state.gameSuspended,
    );
  }

  function createGameFocusSession(id, launchedAt = Date.now()) {
    return {
      id: String(id || ''),
      launchedAt: Number.isFinite(Number(launchedAt)) ? Number(launchedAt) : Date.now(),
      lostFocus: false,
    };
  }

  function markGameFocusLost(session) {
    if (!session || typeof session !== 'object') return null;
    return { ...session, lostFocus: true };
  }

  function canCompleteGameReturn(session) {
    return Boolean(session && typeof session === 'object' && session.id && session.lostFocus === true);
  }

  function gameReturnMatches(gameState, payload = {}) {
    if (!gameState || typeof gameState !== 'object') return false;
    const expected = String(gameState.sessionId || '');
    const received = String(payload?.sessionId || '');
    if (!expected || !received) return true;
    return expected === received;
  }

  return Object.freeze({
    RECONNECT_DELAYS_MS,
    normalizeGeneral,
    reconnectDelay,
    canAutoReconnect,
    createGameFocusSession,
    markGameFocusLost,
    canCompleteGameReturn,
    gameReturnMatches,
  });
}));
