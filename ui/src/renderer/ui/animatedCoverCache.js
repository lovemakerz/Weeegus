(function () {
  'use strict';

  const ENGINE_VERSION = 3;
  const POSTER_REVISION = 2;
  const ANIMATION_REVISION = 2;
  const PROFILE_BUDGETS = Object.freeze({
    balanced: 512 * 1024 * 1024,
    performance: 1536 * 1024 * 1024,
    maximum: 4 * 1024 * 1024 * 1024,
  });
  const POSTER_POOL_LIMITS = Object.freeze({
    balanced: 72,
    performance: 220,
    maximum: 520,
  });
  const VIEW_POSTER_PRIME_LIMITS = Object.freeze({
    balanced: 8,
    performance: 16,
    maximum: 24,
  });
  const POSTER_WARM_BATCH = 2;

  let performanceProfile = 'performance';
  let migrationRunning = false;
  let migrationUnsubscribe = null;
  let posterUseSequence = 0;
  let posterWarmTimer = 0;
  let backupImportMediaSnapshot = null;
  const readyUrls = new Set();
  const posterPool = new Map();
  const posterWarmQueue = [];
  const queuedPosters = new Set();

  function animatedKind(filePath = '') {
    const clean = String(filePath || '').split(/[?#]/)[0];
    if (/\.webm$/i.test(clean)) return 'video';
    if (/\.(gif|webp)$/i.test(clean)) return 'image';
    return '';
  }

  function mediaKey(filePath = '') {
    return String(filePath || '').split(/[?#]/)[0].replace(/\\/g, '/').toLowerCase();
  }

  function configurePerformanceProfile(profile = 'performance') {
    performanceProfile = ['balanced', 'performance', 'maximum'].includes(String(profile))
      ? String(profile)
      : 'performance';
    document.documentElement?.setAttribute?.('data-animated-cover-performance', performanceProfile);
    trimPosterPool();
    refreshCacheMetrics();
    return performanceProfile;
  }

  function readyUrl(filePath = '') {
    return String(filePath || '');
  }

  async function whenReady(filePath = '') {
    const value = String(filePath || '');
    if (value) readyUrls.add(mediaKey(value));
    return value;
  }

  function putCanvas(_key = '', canvas, callback) {
    if (!canvas || typeof callback !== 'function') return false;
    try {
      const dataUrl = canvas.toDataURL?.('image/webp', 0.82) || canvas.toDataURL?.('image/jpeg', 0.82) || '';
      if (dataUrl) callback(dataUrl);
      return Boolean(dataUrl);
    } catch (_) {
      return false;
    }
  }

  function preparedRecordsFromGames(games = []) {
    return Array.from(games || [])
      .map((game) => game?.artworks?.animatedCover || {})
      .filter((record) => Number(record.engineVersion) === ENGINE_VERSION
        && Number(record.posterRevision || 0) === POSTER_REVISION
        && Number(record.animationRevision || 0) === ANIMATION_REVISION
        && record.status === 'ready');
  }

  function preparedPathsFromGames(games = []) {
    return preparedRecordsFromGames(games)
      .flatMap((record) => [record.posterPath, record.animationPath].filter(Boolean));
  }

  function preparedPosterPathsFromGames(games = []) {
    return Array.from(new Set(preparedRecordsFromGames(games)
      .map((record) => String(record.posterPath || ''))
      .filter(Boolean)));
  }

  function posterPoolLimit() {
    return POSTER_POOL_LIMITS[performanceProfile] || POSTER_POOL_LIMITS.performance;
  }

  function releasePosterRecord(record) {
    if (!record?.image) return;
    try {
      record.image.onload = null;
      record.image.onerror = null;
      record.image.removeAttribute?.('src');
    } catch (_) { /* weeegus-benign: libération best-effort d'une image de préchauffage. */ }
  }

  function trimPosterPool() {
    const limit = posterPoolLimit();
    if (posterPool.size <= limit) return;
    const entries = Array.from(posterPool.entries())
      .sort((a, b) => Number(a[1]?.lastUsed || 0) - Number(b[1]?.lastUsed || 0));
    while (posterPool.size > limit && entries.length) {
      const [key, record] = entries.shift();
      posterPool.delete(key);
      releasePosterRecord(record);
    }
  }

  function primePoster(filePath = '', { highPriority = false } = {}) {
    const sourcePath = String(filePath || '');
    const key = mediaKey(sourcePath);
    if (!key || typeof Image !== 'function' || typeof window.weegus?.util?.fileToUrl !== 'function') return Promise.resolve(false);

    const existing = posterPool.get(key);
    if (existing) {
      existing.lastUsed = ++posterUseSequence;
      if (highPriority && existing.image) existing.image.fetchPriority = 'high';
      return existing.promise || Promise.resolve(existing.ready === true);
    }

    const url = window.weegus.util.fileToUrl(sourcePath);
    if (!url) return Promise.resolve(false);
    const image = new Image();
    image.alt = '';
    image.decoding = 'async';
    image.loading = 'eager';
    image.fetchPriority = highPriority ? 'high' : 'low';
    const record = {
      image,
      sourcePath,
      url,
      ready: false,
      failed: false,
      lastUsed: ++posterUseSequence,
      promise: null,
    };
    const settle = (ready) => {
      record.ready = Boolean(ready);
      record.failed = !ready;
      record.lastUsed = ++posterUseSequence;
      if (ready) readyUrls.add(key);
      trimPosterPool();
      return Boolean(ready);
    };
    record.promise = new Promise((resolve) => {
      let settled = false;
      const finish = (ready) => {
        if (settled) return;
        settled = true;
        resolve(settle(ready));
      };
      image.onload = () => finish(true);
      image.onerror = () => finish(false);
      image.src = url;
      if (image.complete && image.naturalWidth > 0) finish(true);
      if (typeof image.decode === 'function') {
        Promise.resolve(image.decode()).then(() => finish(true)).catch(() => {
          /* weeegus-benign: l'événement load reste le repli autoritaire. */
        });
      }
    });
    posterPool.set(key, record);
    trimPosterPool();
    return record.promise;
  }

  function processPosterWarmQueue(deadline = null) {
    posterWarmTimer = 0;
    let processed = 0;
    while (posterWarmQueue.length && processed < POSTER_WARM_BATCH) {
      if (deadline?.timeRemaining && processed > 0 && deadline.timeRemaining() < 2) break;
      const sourcePath = posterWarmQueue.shift();
      queuedPosters.delete(mediaKey(sourcePath));
      void primePoster(sourcePath, { highPriority: false });
      processed += 1;
    }
    if (posterWarmQueue.length) schedulePosterWarmPump();
  }

  function schedulePosterWarmPump() {
    if (posterWarmTimer || !posterWarmQueue.length) return;
    if (typeof window.requestIdleCallback === 'function') {
      posterWarmTimer = window.requestIdleCallback(processPosterWarmQueue, { timeout: 180 });
      return;
    }
    posterWarmTimer = window.setTimeout(() => processPosterWarmQueue(null), 24);
  }

  function queuePosterWarm(paths = []) {
    Array.from(paths || []).forEach((sourcePath) => {
      const key = mediaKey(sourcePath);
      if (!key || posterPool.has(key) || queuedPosters.has(key)) return;
      queuedPosters.add(key);
      posterWarmQueue.push(String(sourcePath));
    });
    schedulePosterWarmPump();
  }

  function preloadPosters(games = [], { highPriority = false } = {}) {
    const paths = preparedPosterPathsFromGames(games);
    const immediateLimit = highPriority
      ? (VIEW_POSTER_PRIME_LIMITS[performanceProfile] || VIEW_POSTER_PRIME_LIMITS.performance)
      : 0;
    paths.slice(0, immediateLimit).forEach((sourcePath) => {
      void primePoster(sourcePath, { highPriority: true });
    });
    queuePosterWarm(paths.slice(immediateLimit));
    return paths.length;
  }

  function estimatePosterPoolBytes() {
    let bytes = 0;
    posterPool.forEach((record) => {
      if (!record?.ready) return;
      const width = Math.max(1, Number(record.image?.naturalWidth || 360));
      const height = Math.max(1, Number(record.image?.naturalHeight || 540));
      bytes += width * height * 4;
    });
    return bytes;
  }

  function estimateRuntimeBytes() {
    const videos = Array.from(document.querySelectorAll?.('.cover-video[src]') || []);
    const videoBytes = videos.reduce((total, video) => {
      const width = Math.max(1, Number(video.videoWidth || 360));
      const height = Math.max(1, Number(video.videoHeight || 540));
      const bufferedFrames = video.paused ? 2 : 4;
      return total + (width * height * 4 * bufferedFrames);
    }, 0);
    return videoBytes + estimatePosterPoolBytes();
  }

  function stats() {
    return {
      engineVersion: ENGINE_VERSION,
      profile: performanceProfile,
      budgetBytes: PROFILE_BUDGETS[performanceProfile] || PROFILE_BUDGETS.performance,
      memoryBytes: estimateRuntimeBytes(),
      readyUrls: readyUrls.size,
      posterPool: posterPool.size,
      migrationRunning,
    };
  }

  function formatBytes(value = 0) {
    const bytes = Math.max(0, Number(value || 0));
    if (bytes < 1024) return `${Math.round(bytes)} o`;
    if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} Ko`;
    if (bytes < 1024 ** 3) return `${(bytes / (1024 ** 2)).toFixed(1)} Mo`;
    return `${(bytes / (1024 ** 3)).toFixed(2)} Go`;
  }

  async function refreshCacheMetrics() {
    const ramNode = document.querySelector?.('#animatedCoverRamUsage');
    const diskNode = document.querySelector?.('#animatedCoverDiskUsage');
    if (ramNode) ramNode.textContent = formatBytes(estimateRuntimeBytes());
    if (typeof window.weegus?.animatedCovers?.stats === 'function') {
      try {
        const stats = await window.weegus.animatedCovers.stats();
        if (ramNode) {
          const rss = Number(stats?.rssBytes || 0);
          // RAM réelle mesurée par le backend (processus Weeegus + WebKit) ; repli sur
          // l'estimation JS du cache de covers si la mesure système est indisponible.
          ramNode.textContent = formatBytes(rss > 0 ? rss : estimateRuntimeBytes());
          ramNode.title = rss > 0 ? `Cache covers estimé : ${formatBytes(estimateRuntimeBytes())}` : '';
        }
        if (diskNode) diskNode.textContent = formatBytes(stats?.diskBytes || 0);
      } catch (_) {
        if (diskNode) diskNode.textContent = '—';
      }
    }
  }

  async function initializeLibrary(games = [], profile = 'performance') {
    configurePerformanceProfile(profile);
    preparedPathsFromGames(games).forEach((filePath) => readyUrls.add(mediaKey(filePath)));
    // Le pool de posters se remplit en arrière-plan par petits lots. Il ne bloque
    // jamais le premier rendu, mais les catégories visitées ensuite disposent
    // déjà de leurs images décodées dans Chromium.
    preloadPosters(games, { highPriority: false });
    await refreshCacheMetrics();
    return stats();
  }

  function preloadGames(games = [], options = {}) {
    preparedPathsFromGames(games).forEach((filePath) => readyUrls.add(mediaKey(filePath)));
    preloadPosters(games, { highPriority: Number(options.priority || 0) >= 100 });
    return preparedPathsFromGames(games).length;
  }

  async function prepareView(games = [], options = {}) {
    configurePerformanceProfile(options.profile || performanceProfile);
    preloadGames(games, { priority: 100 });
    window.dispatchEvent?.(new CustomEvent('weegus:animated-cover-v3-view-ready', {
      detail: { profile: performanceProfile, games: Array.from(games || []).length },
    }));
    window.setTimeout(refreshCacheMetrics, 80);
    return { ok: true, engineVersion: ENGINE_VERSION };
  }

  function scheduleBackgroundDiskIndex() {
    // V3 ne recherche plus le cache pendant la navigation. Les chemins préparés
    // sont persistés directement dans les données des jeux.
    return false;
  }

  async function lookupDiskRecords() {
    return [];
  }

  function clearPosterPool() {
    if (posterWarmTimer) {
      if (typeof window.cancelIdleCallback === 'function') window.cancelIdleCallback(posterWarmTimer);
      else window.clearTimeout(posterWarmTimer);
    }
    posterWarmTimer = 0;
    posterWarmQueue.length = 0;
    queuedPosters.clear();
    posterPool.forEach(releasePosterRecord);
    posterPool.clear();
  }

  function backupMediaAttributes(node) {
    const names = node instanceof HTMLImageElement
      ? ['src', 'srcset']
      : (node instanceof HTMLSourceElement ? ['src', 'srcset'] : ['src', 'poster']);
    return {
      node,
      attributes: names.map((name) => ({ name, value: node.getAttribute(name), present: node.hasAttribute(name) })),
    };
  }

  async function quiesceForBackupImport() {
    if (backupImportMediaSnapshot) return { suspended: true, media: backupImportMediaSnapshot.length };
    await window.weegus?.animatedCovers?.setGameMode?.(true);
    clearPosterPool();

    const nodes = Array.from(document.querySelectorAll('img, video, audio, source'));
    backupImportMediaSnapshot = nodes.map(backupMediaAttributes);
    const transparentPixel = 'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=';

    nodes.forEach((node) => {
      if (node instanceof HTMLMediaElement) {
        try { node.pause(); } catch (_) { /* weeegus-benign: média déjà arrêté. */ }
        node.removeAttribute('src');
        node.removeAttribute('poster');
      } else if (node instanceof HTMLSourceElement) {
        node.removeAttribute('src');
        node.removeAttribute('srcset');
      } else if (node instanceof HTMLImageElement) {
        node.removeAttribute('srcset');
        node.setAttribute('src', transparentPixel);
      }
    });
    nodes.filter((node) => node instanceof HTMLMediaElement).forEach((node) => {
      try { node.load(); } catch (_) { /* weeegus-benign: média détaché pendant le nettoyage. */ }
    });

    await new Promise((resolve) => {
      const afterPaint = () => window.requestAnimationFrame?.(() => resolve()) || window.setTimeout(resolve, 16);
      window.requestAnimationFrame?.(afterPaint) || window.setTimeout(afterPaint, 16);
    });
    return { suspended: true, media: backupImportMediaSnapshot.length };
  }

  async function resumeAfterBackupImport({ restoreMedia = true } = {}) {
    const snapshot = backupImportMediaSnapshot || [];
    backupImportMediaSnapshot = null;
    if (restoreMedia) snapshot.forEach(({ node, attributes }) => {
      if (!node?.isConnected) return;
      attributes.forEach(({ name, value, present }) => {
        if (present) node.setAttribute(name, value);
        else node.removeAttribute(name);
      });
    });
    if (restoreMedia) snapshot.filter(({ node }) => node?.isConnected && node instanceof HTMLMediaElement).forEach(({ node }) => {
      try { node.load(); } catch (_) { /* weeegus-benign: vue remplacée après import. */ }
    });
    await window.weegus?.animatedCovers?.setGameMode?.(false);
    return { suspended: false, media: snapshot.length, restored: restoreMedia };
  }

  async function clearDiskCache() {
    if (typeof window.weegus?.animatedCovers?.clear !== 'function') return null;
    const result = await window.weegus.animatedCovers.clear();
    readyUrls.clear();
    clearPosterPool();
    await refreshCacheMetrics();
    window.dispatchEvent?.(new CustomEvent('weegus:animated-cover-cache-cleared'));
    return result;
  }

  async function runMigration(options = {}) {
    if (migrationRunning || typeof window.weegus?.animatedCovers?.migrate !== 'function') return null;
    migrationRunning = true;
    try {
      return await window.weegus.animatedCovers.migrate(options);
    } finally {
      migrationRunning = false;
      await refreshCacheMetrics();
    }
  }

  function bindMigrationProgress(callback) {
    migrationUnsubscribe?.();
    migrationUnsubscribe = window.weegus?.animatedCovers?.onMigrationProgress?.((payload) => {
      if (payload?.status === 'completed' || payload?.status === 'completed-with-errors' || payload?.status === 'cancelled') {
        migrationRunning = false;
      }
      callback?.(payload || {});
      refreshCacheMetrics();
    }) || null;
    return migrationUnsubscribe;
  }

  window.setInterval?.(refreshCacheMetrics, 2000);

  window.WeeegusAnimatedCoverCache = {
    ENGINE_VERSION,
    animatedKind,
    mediaKey,
    configurePerformanceProfile,
    initializeLibrary,
    preloadGames,
    preloadPosters,
    prepareView,
    scheduleBackgroundDiskIndex,
    lookupDiskRecords,
    readyUrl,
    whenReady,
    putCanvas,
    stats,
    refreshCacheMetrics,
    clearDiskCache,
    runMigration,
    bindMigrationProgress,
    quiesceForBackupImport,
    resumeAfterBackupImport,
  };
}());
