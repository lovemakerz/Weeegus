(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.WeeegusLaunchTargets = api;
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const LOCAL_LAUNCH_EXTENSIONS = Object.freeze(['.exe', '.bat', '.cmd', '.sh', '.lnk', '.url']);
  const EXTERNAL_SCHEMES = new Set([
    'steam', 'heroic', 'com.epicgames.launcher', 'goggalaxy', 'amazon-games', 'origin', 'origin2', 'ealink', 'uplay', 'ubisoftconnect', 'http', 'https', 'msgamelaunch', 'ms-xbl', 'xbox', 'ms-windows-store',
  ]);

  function cleanTarget(value = '') {
    return String(value || '').trim().replace(/^['"]+|['"]+$/g, '');
  }

  function lowerTarget(value = '') {
    return cleanTarget(value).toLowerCase();
  }

  function isWindowsDrivePath(value = '') {
    return /^[A-Za-z]:[\\/]/.test(cleanTarget(value));
  }

  function schemeOf(value = '') {
    const target = cleanTarget(value);
    if (!target || isWindowsDrivePath(target)) return '';
    const match = target.match(/^([A-Za-z][A-Za-z0-9+.-]*):/);
    return String(match?.[1] || '').toLowerCase();
  }

  function isFileUrl(value = '') {
    return /^file:\/\//i.test(cleanTarget(value));
  }

  function isShellAppsFolderTarget(value = '') {
    return /^shell:appsfolder(?:[\\/]|$)/i.test(cleanTarget(value));
  }

  function isProtocolTarget(value = '') {
    const target = cleanTarget(value);
    if (!target || isWindowsDrivePath(target) || isFileUrl(target)) return false;
    return Boolean(schemeOf(target));
  }

  function isExternalUrlTarget(value = '') {
    const scheme = schemeOf(value);
    return Boolean(scheme && EXTERNAL_SCHEMES.has(scheme));
  }

  function looksLikeAppUserModelId(value = '') {
    const target = cleanTarget(value);
    return Boolean(target && target.includes('_') && target.includes('!') && !/[\\/]/.test(target));
  }

  function isWindowsStoreTarget(value = '', type = '') {
    const target = lowerTarget(value);
    const launchType = String(type || '').trim().toLowerCase();
    return launchType === 'windows-store'
      || isShellAppsFolderTarget(target)
      || target.startsWith('ms-windows-store:')
      || target.startsWith('xbox:')
      || target.startsWith('ms-xbl')
      || looksLikeAppUserModelId(target);
  }

  function isSpecialLaunchTarget(value = '') {
    const target = cleanTarget(value);
    if (!target || isFileUrl(target) || isWindowsDrivePath(target)) return false;
    return isProtocolTarget(target) || looksLikeAppUserModelId(target);
  }

  function extensionOf(value = '') {
    const clean = cleanTarget(value).split(/[?#]/)[0];
    const match = clean.match(/(\.[A-Za-z0-9]+)$/);
    return String(match?.[1] || '').toLowerCase();
  }

  function inferLaunchType(value = '') {
    const target = lowerTarget(value);
    const extension = extensionOf(target);
    if (target.startsWith('steam://')) return 'steam-url';
    if (target.startsWith('heroic://') || target.startsWith('com.epicgames.launcher://') || target.startsWith('goggalaxy://') || target.startsWith('amazon-games://') || target.startsWith('origin://') || target.startsWith('origin2://') || target.startsWith('ealink://') || target.startsWith('uplay://') || target.startsWith('ubisoftconnect://')) return 'protocol';
    if (target.startsWith('msgamelaunch://') || target.startsWith('ms-xbl') || target.startsWith('xbox:')) return 'xbox-url';
    if (isWindowsStoreTarget(target)) return 'windows-store';
    if (target.startsWith('http://') || target.startsWith('https://')) return 'url';
    if (extension === '.bat') return 'bat';
    if (extension === '.cmd') return 'cmd';
    if (extension === '.lnk') return 'shortcut';
    if (extension === '.url') return 'internet-shortcut';
    if (extension === '.sh') return 'shell-script';
    return 'exe';
  }

  function dirnameOrEmpty(value = '') {
    const target = cleanTarget(value);
    if (!target || isSpecialLaunchTarget(target)) return '';
    const normalized = target.replace(/[\\/]+$/, '');
    const index = Math.max(normalized.lastIndexOf('/'), normalized.lastIndexOf('\\'));
    if (index < 0) return '';
    if (index === 2 && /^[A-Za-z]:/.test(normalized)) return normalized.slice(0, 3);
    return normalized.slice(0, index) || (normalized.startsWith('/') ? '/' : '');
  }

  function isProtectedWindowsAppsPath(value = '') {
    return /[\\/]WindowsApps(?:[\\/]|$)/i.test(cleanTarget(value));
  }

  function isLocalPathCandidate(value = '') {
    const target = cleanTarget(value);
    return Boolean(target && !isSpecialLaunchTarget(target));
  }

  function isSupportedLaunchDropPath(value = '') {
    const target = cleanTarget(value);
    if (!target) return false;
    return LOCAL_LAUNCH_EXTENSIONS.includes(extensionOf(target))
      || /^msgamelaunch:/i.test(target)
      || /^ms-xbl/i.test(target)
      || /^xbox:/i.test(target);
  }

  function sourceStoreId(game = {}) {
    const source = game?.source && typeof game.source === 'object' ? game.source : {};
    return String(source.storeId || source.providerId || game?.sourceStoreId || '').trim().toLowerCase();
  }

  function folderCandidates(game = {}) {
    const source = game?.source && typeof game.source === 'object' ? game.source : {};
    const raw = [source.installPath, source.executablePath, game?.launch?.cwd, game?.launch?.target]
      .map(cleanTarget)
      .filter((value) => value && isLocalPathCandidate(value));
    const unique = Array.from(new Set(raw));
    if (['xbox', 'microsoft', 'msstore'].includes(sourceStoreId(game))) {
      return unique.filter((value) => !isProtectedWindowsAppsPath(value));
    }
    return unique;
  }

  function isSteamGame(game = {}) {
    const target = lowerTarget(game?.launchTarget || game?.launch?.target || '');
    return sourceStoreId(game) === 'steam' || target.startsWith('steam://');
  }

  return Object.freeze({
    LOCAL_LAUNCH_EXTENSIONS,
    cleanTarget,
    lowerTarget,
    isWindowsDrivePath,
    schemeOf,
    isFileUrl,
    isShellAppsFolderTarget,
    isProtocolTarget,
    isExternalUrlTarget,
    looksLikeAppUserModelId,
    isWindowsStoreTarget,
    isSpecialLaunchTarget,
    extensionOf,
    inferLaunchType,
    dirnameOrEmpty,
    isProtectedWindowsAppsPath,
    isLocalPathCandidate,
    isSupportedLaunchDropPath,
    sourceStoreId,
    folderCandidates,
    isSteamGame,
  });
}));
