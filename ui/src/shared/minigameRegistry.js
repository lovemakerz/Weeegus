(function (root, factory) {
  const digestApi = typeof module === 'object' && module.exports
    ? require('./securityDigest')
    : root?.WeeegusSecurityDigest;
  const api = factory(digestApi);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.WeeegusMinigameRegistry = api;
}(typeof globalThis !== 'undefined' ? globalThis : this, function (digestApi) {
  const SYSTEM_DISCOVERY_KEYS = Object.freeze(['weegusSound', 'survival']);
  const GAMES = Object.freeze([
    Object.freeze({
      id: 'weeegus-game',
      title: 'Weeegus Game',
      secretDigest: '057de9070559d04df36b1f1bbd050b65e98b9acd48bce21e8b2c430210a3fb52',
      cardHintKey: 'easter.game.cardHint',
      scoreStorageKey: 'weegusGame',
      discoveryKey: 'weegusGame',
    }),
  ]);

  function normalizeSecret(value = '') {
    return String(value || '').trim().toLocaleLowerCase();
  }

  function gameById(gameId = '') {
    const id = String(gameId || '').trim();
    return GAMES.find((game) => game.id === id) || null;
  }

  function gameByDiscoveryKey(key = '') {
    const normalized = String(key || '').trim();
    return GAMES.find((game) => game.discoveryKey === normalized) || null;
  }

  function gamesForSearch(value = '') {
    const secret = normalizeSecret(value);
    if (!secret) return [];
    const digest = digestApi?.sha256?.(secret) || '';
    return GAMES.filter((game) => digestApi?.constantTimeEqual?.(game.secretDigest, digest));
  }

  function isSecretSearch(value = '') {
    return gamesForSearch(value).length > 0;
  }

  function resolveDiscoveryKey(value = '') {
    const key = String(value || '').trim();
    if (SYSTEM_DISCOVERY_KEYS.includes(key)) return key;
    return gameById(key)?.discoveryKey || gameByDiscoveryKey(key)?.discoveryKey || '';
  }

  function scoreStorageKey(gameId = '') {
    return gameById(gameId)?.scoreStorageKey || '';
  }

  function bestScore(easterEggs = {}, gameId = '') {
    const key = scoreStorageKey(gameId);
    return key ? Math.max(0, Math.floor(Number(easterEggs?.[key]?.bestScore) || 0)) : 0;
  }

  function buildScorePatch(easterEggs = {}, gameId = '', score = 0, total = 3) {
    const game = gameById(gameId);
    if (!game) return null;
    const nextScore = Math.max(0, Math.floor(Number(score) || 0));
    const currentBest = bestScore(easterEggs, gameId);
    return {
      ...easterEggs,
      total: Math.max(Number(easterEggs?.total) || 0, Number(total) || 0),
      discovered: {
        ...(easterEggs?.discovered || {}),
        [game.discoveryKey]: true,
      },
      [game.scoreStorageKey]: {
        ...(easterEggs?.[game.scoreStorageKey] || {}),
        bestScore: Math.max(currentBest, nextScore),
      },
    };
  }

  return Object.freeze({
    SYSTEM_DISCOVERY_KEYS,
    GAMES,
    normalizeSecret,
    gameById,
    gameByDiscoveryKey,
    gamesForSearch,
    isSecretSearch,
    resolveDiscoveryKey,
    scoreStorageKey,
    bestScore,
    buildScorePatch,
  });
}));
