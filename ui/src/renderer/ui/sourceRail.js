(function () {
  const STEAM_ICON = '<svg viewBox="0 0 512 512" aria-hidden="true" focusable="false"><path fill="currentColor" d="M255.8 0C120.2 0 9.2 105.5.4 239l137.7 56.8a71 71 0 0 1 42-11.6l62.6-91v-1.3a97.3 97.3 0 1 1 105 97.1l-89.6 64.4a71 71 0 1 1-140.2 17.3l-96.9-40C43 435.7 140.5 512 255.9 512 397.3 512 512 397.4 512 256S397.2 0 255.8 0Zm-96.3 392.1L127.8 379a54.8 54.8 0 1 0 29.9-75.1l32.7 13.6a40.4 40.4 0 1 1-30.9 74.6Zm180.4-135.3a64.9 64.9 0 1 0 0-129.8 64.9 64.9 0 0 0 0 129.8Zm0-16.3a48.7 48.7 0 1 1 0-97.5 48.7 48.7 0 0 1 0 97.5Z"/></svg>';
  const REFRESH_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M19 8.2V4.5l-2 2A8 8 0 1 0 19.5 15"></path><path d="M19 4.5h-4"></path></svg>';
  const HEROIC_ICON = '<i class="storemark-icon storemark-icon-heroic" aria-hidden="true"></i>';
  const EPIC_ICON = '<i class="storemark-icon storemark-icon-epic" aria-hidden="true"></i>';
  const GOG_ICON = '<i class="storemark-icon storemark-icon-gog" aria-hidden="true"></i>';
  const AMAZON_ICON = '<i class="storemark-icon storemark-icon-amazon" aria-hidden="true"></i>';
  // Symbole RecompLauncher (monochrome, teinté par le thème via currentColor).
  const RECOMP_ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" aria-hidden="true" focusable="false"><g fill="currentColor" transform="translate(4 -2)"><path d="M40 40H88V168H116L64 220L12 168H40Z"/><path d="M104 40H172L216 84V116L180 152H104V116H164L180 100V92L164 76H104Z"/><path d="M132 168H184L236 220H184Z"/></g></svg>';
  const EA_ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M0 0h24v24H0z" fill="none" /><path fill="currentColor" d="m16.635 6.162l-5.928 9.377H4.24l1.508-2.3h4.024l1.474-2.335H2.264L.79 13.239h2.156L0 17.84h12.072l4.563-7.259l1.652 2.66h-1.401l-1.473 2.299h4.347l1.473 2.3H24zm-11.461.107L3.7 8.604l9.52-.035l1.474-2.3z" /></svg>'
  const UBISOFT_ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M0 0h24v24H0z" fill="none" /><path fill="currentColor" d="M11.41 2c-6.2 0-8.88 5.53-8.88 5.53l.79.56S2.33 10 2.35 12.4c0 4.94 3.94 9.6 9.72 9.6c5.26 0 9.6-4.29 9.6-9.59C21.67 5.5 16.31 2 11.41 2m.06 1.69c4.84 0 8.6 3.91 8.6 8.45c0 4.81-3.62 8.16-7.84 8.16c-3.1 0-5.9-2.36-5.9-5.6c0-1.88.99-3.2 2.11-3.88l.16.18c-.3.24-1.17 1.64-1.17 3c0 2.56 2 4.33 4.52 4.33c3.21 0 5.35-2.74 5.35-5.92c0-3.7-3.27-6.84-7.2-6.84c-2.17 0-4.01.93-5.07 1.76l-.17-.15c1.39-2.14 3.79-3.49 6.61-3.49M10 7.23c2.53 0 4.97 1.66 5.59 4.02l-.23.08c-1.09-1.45-2.89-2.65-5.01-2.65c-3.91 0-5.96 3.55-5.66 6.51l-.23.09s-.43-.95-.43-2.08c0-3.27 2.68-5.97 5.97-5.97m1.68 4.1c1.18 0 2.13.97 2.13 2.11c0 .94-.6 1.5-.6 1.5l.71.51s-.71 1.12-2.16 1.12c-1.39 0-2.63-1.13-2.63-2.64c0-1.55 1.34-2.6 2.55-2.6" /></svg>';

  const IS_LINUX = (window.weegus?.platform === 'linux') || /Linux/i.test(navigator.userAgent || '');
  const ALL_STORE_DEFINITIONS = Object.freeze([
    { id: 'steam', labelKey: 'sources.steam', icon: STEAM_ICON, supported: true, color: '#1b9fff' },
    { id: 'heroic', labelKey: 'sources.heroic', icon: HEROIC_ICON, supported: true, color: '#20c9c3' },
    { id: 'epic', labelKey: 'sources.epic', icon: EPIC_ICON, supported: true, color: '#f3f3f3' },
    { id: 'gog', labelKey: 'sources.gog', icon: GOG_ICON, supported: true, color: '#8d4bff' },
    { id: 'amazon', labelKey: 'sources.amazon', icon: AMAZON_ICON, supported: true, color: '#ff9900' },
    { id: 'ea', labelKey: 'sources.ea', icon: EA_ICON, supported: true, color: '#ff7a1a' },
    { id: 'ubisoft', labelKey: 'sources.ubisoft', icon: UBISOFT_ICON, supported: true, color: '#b06cff' },
    { id: 'battlenet', labelKey: 'sources.battlenet', glyph: 'B', color: '#33a8ff' },
    { id: 'rockstar', labelKey: 'sources.rockstar', glyph: 'R★', color: '#f2c744' },
    { id: 'riot', labelKey: 'sources.riot', glyph: 'R', color: '#ef3340' },
    { id: 'xbox', labelKey: 'sources.xbox', icon: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" aria-hidden="true" focusable="false"><path fill="currentColor" d="M5.469 28.041A15.9 15.9 0 0 0 16 32c4.036 0 7.719-1.489 10.536-3.959c2.5-2.547-5.755-11.609-10.536-15.219c-4.776 3.609-13.036 12.672-10.531 15.219m14.88-19.202c3.333 3.948 9.979 13.749 8.104 17.213A15.92 15.92 0 0 0 32 16.005c0-4.453-1.817-8.484-4.76-11.38c0 0-.037-.032-.109-.057a1 1 0 0 0-.376-.057c-.785 0-2.645.577-6.405 4.328zM4.869 4.568c-.072.025-.109.057-.115.057a15.93 15.93 0 0 0-4.755 11.38c0 3.807 1.328 7.297 3.547 10.041c-1.864-3.468 4.771-13.265 8.109-17.208C7.895 5.082 6.03 4.51 5.244 4.51a.9.9 0 0 0-.376.063zM16 4.735s-3.927-2.297-6.995-2.407c-1.203-.041-1.937.391-2.027.453C9.838.86 12.879 0 15.978 0h.021c3.115 0 6.14.86 9.021 2.781c-.089-.063-.819-.495-2.027-.453c-3.068.109-6.995 2.401-6.995 2.401z"/></svg>', supported: true, color: '#67b446' },
    { id: 'itch', labelKey: 'sources.itch', glyph: 'i', color: '#fa5c5c' },
    { id: 'recomplauncher', name: 'RecompLauncher', icon: RECOMP_ICON, supported: true, color: '#24d8cd' },
    { id: 'lutris', name: 'Lutris', icon: '<i class="storemark-icon storemark-icon-lutris" aria-hidden="true"></i>', supported: true, color: '#ff9f1c' },
    { id: 'faugus', name: 'Faugus', icon: '<i class="storemark-icon storemark-icon-faugus" aria-hidden="true"></i>', supported: true, color: '#7c5cff' },
    { id: 'quiver', name: 'Quiver Launcher', icon: '<i class="storemark-icon storemark-icon-quiver" aria-hidden="true"></i>', supported: true, color: '#3b82f6' },
    { id: 'decompbuddy', name: 'Decomp Buddy', icon: '<i class="storemark-icon storemark-icon-decompbuddy" aria-hidden="true"></i>', supported: true, color: '#e67e22' },
  ]);
  // Sous Linux : uniquement les launchers qui existent réellement.
  const LINUX_STORE_ORDER = Object.freeze(['steam', 'heroic', 'lutris', 'faugus', 'quiver', 'decompbuddy', 'recomplauncher']);
  const LINUX_ONLY_STORES = new Set(['lutris', 'faugus', 'quiver', 'decompbuddy']);
  const STORE_DEFINITIONS = Object.freeze(IS_LINUX
    ? LINUX_STORE_ORDER.map((id) => ALL_STORE_DEFINITIONS.find((store) => store.id === id)).filter(Boolean)
    : ALL_STORE_DEFINITIONS.filter((store) => !LINUX_ONLY_STORES.has(store.id)));

  // Adresses officielles fixes : un launcher absent peut être découvert sans téléchargement automatique.
  const STORE_DISCOVERY_URLS = Object.freeze({
    steam: 'https://store.steampowered.com/about/',
    heroic: 'https://heroicgameslauncher.com/downloads',
    epic: 'https://store.epicgames.com/download',
    gog: 'https://www.gog.com/galaxy',
    amazon: 'https://gaming.amazon.com/amazon-games-app',
    ea: 'https://www.ea.com/fr-fr/ea-app',
    ubisoft: 'https://www.ubisoft.com/fr-fr/ubisoft-connect',
    battlenet: 'https://download.battle.net/fr-fr/desktop',
    rockstar: 'https://www.rockstargames.com/downloads',
    riot: 'https://www.riotgames.com/fr',
    xbox: 'https://www.xbox.com/fr-FR/apps/xbox-app-on-pc',
    itch: 'https://itch.io/app',
    recomplauncher: 'https://github.com/elripalda/RecompLauncher',
    lutris: 'https://lutris.net/downloads',
    faugus: 'https://github.com/Faugus/faugus-launcher',
    quiver: 'https://github.com/QuiverLauncher/quiver-launcher',
    decompbuddy: 'https://github.com/TanookiStudios/decomp-buddy',
  });

  // Messages additionnels, hors catalogues historiques de 1 092 clés.
  const DISCOVER_LAUNCHER_LABELS = Object.freeze({
    en: 'Discover this launcher',
    fr: 'Découvrir ce launcher',
    es: 'Descubrir este launcher',
    de: 'Diesen Launcher entdecken',
    'pt-br': 'Conhecer este launcher',
    it: 'Scopri questo launcher',
    pl: 'Poznaj ten launcher',
    tr: 'Bu başlatıcıyı keşfet',
    ru: 'Узнать об этом лаунчере',
    uk: 'Дізнатися про цей лаунчер',
    cs: 'Objevit tento launcher',
    'zh-cn': '了解此启动器',
    ja: 'このランチャーを詳しく見る',
    ko: '이 런처 알아보기',
  });

  function discoverLauncherText() {
    const locale = String(window.WeeegusI18n?.getLocale?.() || 'en').toLowerCase();
    const language = locale.startsWith('pt') ? 'pt-br' : locale.startsWith('zh') ? 'zh-cn' : locale.split('-')[0];
    return DISCOVER_LAUNCHER_LABELS[language] || DISCOVER_LAUNCHER_LABELS.en;
  }

  function t(key, variables = {}) {
    return window.WeeegusI18n?.t?.(key, variables) || String(key || '');
  }

  function localizedErrorMessage(error, fallbackKey = '') {
    const raw = String(error?.message || error || '').replace(/^Error:\s*/i, '').trim();
    const match = raw.match(/^i18n:([a-z0-9_.-]+)(?:\|([\s\S]*))?$/i);
    if (match) {
      const translated = t(match[1]);
      const base = translated && translated !== match[1] ? translated : raw;
      const detail = String(match[2] || '').trim();
      return detail ? `${base} (${detail})` : base;
    }
    if (!raw && fallbackKey) return t(fallbackKey);
    return raw || String(fallbackKey || '');
  }

  function escapeHtml(value = '') {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function artworkUrl(filePath = '') {
    return window.weegus?.util?.fileToUrl?.(filePath) || '';
  }

  function storeDefinition(id = '') {
    return STORE_DEFINITIONS.find((store) => store.id === String(id || '').toLowerCase()) || null;
  }

  // Libellés additionnels : les 14 catalogues historiques restent inchangés.
  const RECOMP_UI_LABELS = Object.freeze({
    en: ['Locate RecompLauncher', 'Change location', 'RecompLauncher located. Library refreshed.', 'Could not locate RecompLauncher.exe.'],
    fr: ['Localiser RecompLauncher', 'Changer son emplacement', 'RecompLauncher localisé. Bibliothèque actualisée.', 'Impossible de localiser RecompLauncher.exe.'],
    es: ['Localizar RecompLauncher', 'Cambiar ubicación', 'RecompLauncher localizado. Biblioteca actualizada.', 'No se pudo localizar RecompLauncher.exe.'],
    de: ['RecompLauncher suchen', 'Speicherort ändern', 'RecompLauncher gefunden. Bibliothek aktualisiert.', 'RecompLauncher.exe konnte nicht gefunden werden.'],
    'pt-br': ['Localizar RecompLauncher', 'Alterar localização', 'RecompLauncher encontrado. Biblioteca atualizada.', 'Não foi possível localizar RecompLauncher.exe.'],
    it: ['Trova RecompLauncher', 'Cambia percorso', 'RecompLauncher trovato. Libreria aggiornata.', 'Impossibile trovare RecompLauncher.exe.'],
    pl: ['Znajdź RecompLauncher', 'Zmień lokalizację', 'Znaleziono RecompLauncher. Biblioteka zaktualizowana.', 'Nie można znaleźć RecompLauncher.exe.'],
    tr: ['RecompLauncher konumunu bul', 'Konumu değiştir', 'RecompLauncher bulundu. Kitaplık yenilendi.', 'RecompLauncher.exe bulunamadı.'],
    ru: ['Найти RecompLauncher', 'Изменить расположение', 'RecompLauncher найден. Библиотека обновлена.', 'Не удалось найти RecompLauncher.exe.'],
    uk: ['Знайти RecompLauncher', 'Змінити розташування', 'RecompLauncher знайдено. Бібліотеку оновлено.', 'Не вдалося знайти RecompLauncher.exe.'],
    cs: ['Najít RecompLauncher', 'Změnit umístění', 'RecompLauncher nalezen. Knihovna aktualizována.', 'Soubor RecompLauncher.exe se nepodařilo najít.'],
    'zh-cn': ['定位 RecompLauncher', '更改位置', '已找到 RecompLauncher。游戏库已刷新。', '无法找到 RecompLauncher.exe。'],
    ja: ['RecompLauncher を探す', '場所を変更', 'RecompLauncher が見つかりました。ライブラリを更新しました。', 'RecompLauncher.exe が見つかりません。'],
    ko: ['RecompLauncher 찾기', '위치 변경', 'RecompLauncher를 찾았습니다. 라이브러리를 새로고침했습니다.', 'RecompLauncher.exe를 찾을 수 없습니다.'],
  });
  function recompUiText(key = '') {
    const locale = String(window.WeeegusI18n?.getLocale?.() || 'en').toLowerCase();
    const lang = locale.startsWith('pt') ? 'pt-br' : locale.startsWith('zh') ? 'zh-cn' : locale.split('-')[0];
    const index = { locate: 0, change: 1, found: 2, notFound: 3 }[key];
    return (RECOMP_UI_LABELS[lang] || RECOMP_UI_LABELS.en)[index] || '';
  }

  function storeLabel(id = '') {
    const definition = storeDefinition(id);
    return definition ? (definition.name || t(definition.labelKey)) : String(id || 'Weeegus');
  }

  function storeIconHtml(id = '', { compact = false } = {}) {
    const definition = storeDefinition(id);
    if (!definition) return `<span class="source-letter" aria-hidden="true">${escapeHtml(String(id || '?').slice(0, 1).toUpperCase())}</span>`;
    if (definition.icon) {
      return definition.icon;
    }
    return `<span class="source-letter${compact ? ' is-compact' : ''}" aria-hidden="true">${escapeHtml(definition.glyph || definition.id.slice(0, 1).toUpperCase())}</span>`;
  }

  function homeIconHtml(iconId = 'home') {
    let id = String(iconId || 'home').trim().toLowerCase();
    if (['home2', 'home-heart', 'pacman'].includes(id)) id = 'home';
    if (id === 'snail4') id = 'snail2';
    if (id === 'arcade') return '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M11 8.275V7.85q-1.1-.325-1.8-1.237T8.5 4.5q0-1.45 1.025-2.475T12 1t2.475 1.025T15.5 4.5q0 1.2-.7 2.113T13 7.85v.425l7 4.025q.475.275.738.738T21 14.05v1.9q0 .55-.262 1.013T20 17.7l-7 4.025Q12.525 22 12 22t-1-.275L4 17.7q-.475-.275-.737-.737T3 15.95v-1.9q0-.55.263-1.012T4 12.3zM6.8 13l5.2 3l5.2-3l-4.2-2.425V14h-2v-3.425z"/></svg>';
    if (id === 'arcade2') return '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M4 4a4 4 0 1 1 4.5 3.969V13.5a.5.5 0 0 1-1 0V7.97A4 4 0 0 1 4 3.999zm2.493 8.574a.5.5 0 0 1-.411.575c-.712.118-1.28.295-1.655.493a1.3 1.3 0 0 0-.37.265a.3.3 0 0 0-.057.09V14l.002.008l.016.033a.6.6 0 0 0 .145.15c.165.13.435.27.813.395c.751.25 1.82.414 3.024.414s2.273-.163 3.024-.414c.378-.126.648-.265.813-.395a.6.6 0 0 0 .146-.15l.015-.033L12 14v-.004a.3.3 0 0 0-.057-.09a1.3 1.3 0 0 0-.37-.264c-.376-.198-.943-.375-1.655-.493a.5.5 0 1 1 .164-.986c.77.127 1.452.328 1.957.594C12.5 13 13 13.4 13 14c0 .426-.26.752-.544.977c-.29.228-.68.413-1.116.558c-.878.293-2.059.465-3.34.465s-2.462-.172-3.34-.465c-.436-.145-.826-.33-1.116-.558C3.26 14.752 3 14.426 3 14c0-.599.5-1 .961-1.243c.505-.266 1.187-.467 1.957-.594a.5.5 0 0 1 .575.411"/></svg>';
    if (id === 'arcade3') return '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M.198 18.24a.97.97 0 0 1-.194-.571v-.955s0-.571.563-.313c0 0 6.919 3.135 8.033 3.626a7.8 7.8 0 0 0 3.408.729a8.2 8.2 0 0 0 3.396-.729l8.037-3.626c.559-.258.559.313.559.313v.955a1.04 1.04 0 0 1-.198.575c-.19.258-.515.539-1.411.959c-.713.337-6.23 2.818-6.995 3.17a8 8 0 0 1-3.4.729a8.34 8.34 0 0 1-3.82-.927c-1.435-.65-5.849-2.631-6.567-2.972c-.9-.428-1.153-.654-1.411-.963m1.411-5.973l6.987-3.17a8 8 0 0 1 2.164-.634v5.707c0 .396.571.697 1.236.697s1.141-.313 1.141-.697V8.479c.778.105 1.54.313 2.263.618l6.987 3.17c.579.273 1.609.761 1.609 1.538s-1.011 1.236-1.609 1.53l-6.987 3.17a8.2 8.2 0 0 1-3.396.729a7.8 7.8 0 0 1-3.408-.729l-6.987-3.17C1.011 15.042 0 14.574 0 13.801s1.03-1.264 1.609-1.534M12 7.595a3.35 3.35 0 1 1 3.349-3.351A3.35 3.35 0 0 1 12 7.595"/></svg>';
    if (id === 'butterfly') return '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fill-opacity="0" stroke="currentColor" stroke-dasharray="76" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7.47 5.94c1.83 1.37 3.81 4.14 4.53 5.63c.72-1.49 2.7-4.26 4.53-5.63c1.33-.99 3.47-1.75 3.47.68c0 .49-.28 4.08-.45 4.66c-.57 2.03-2.65 2.55-4.5 2.23c3.24.55 4.06 2.36 2.28 4.17c-3.38 3.44-4.85-.87-5.23-1.97c-.07-.2-.1-.3-.1-.22c0-.08-.03.02-.1.22c-.38 1.1-1.86 5.41-5.23 1.97c-1.78-1.81-.96-3.63 2.28-4.17c-1.85.31-3.93-.21-4.5-2.23c-.17-.58-.45-4.18-.45-4.66c0-2.43 2.14-1.67 3.47-.68Z"><animate fill="freeze" attributeName="stroke-dashoffset" dur=".6s" values="76;0"/><animate fill="freeze" attributeName="fill-opacity" begin=".6s" dur=".4s" to="1"/></path></svg>';
    if (id === 'd-pad') return '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="m11.3 9.8l-2-2q-.15-.15-.225-.337T9 7.075V3q0-.425.288-.712T10 2h4q.425 0 .713.288T15 3v4.075q0 .2-.075.388T14.7 7.8l-2 2q-.15.15-.325.213t-.375.062t-.375-.062T11.3 9.8m2.9 2.9q-.15-.15-.212-.325T13.925 12t.063-.375t.212-.325l2-2q.15-.15.338-.225T16.925 9H21q.425 0 .713.288T22 10v4q0 .425-.288.713T21 15h-4.075q-.2 0-.387-.075T16.2 14.7zM2 14v-4q0-.425.288-.712T3 9h4.075q.2 0 .388.075T7.8 9.3l2 2q.15.15.213.325t.062.375t-.062.375t-.213.325l-2 2q-.15.15-.337.225T7.075 15H3q-.425 0-.712-.288T2 14m7 7v-4.075q0-.2.075-.387T9.3 16.2l2-2q.15-.15.325-.212t.375-.063t.375.063t.325.212l2 2q.15.15.225.338t.075.387V21q0 .425-.288.713T14 22h-4q-.425 0-.712-.288T9 21"/></svg>';
    if (id === 'gamepad') return '<svg viewBox="0 0 512 512" aria-hidden="true"><path fill="currentColor" d="M483.13 245.38C461.92 149.49 430 98.31 382.65 84.33A107.1 107.1 0 0 0 352 80c-13.71 0-25.65 3.34-38.28 6.88C298.5 91.15 281.21 96 256 96s-42.51-4.84-57.76-9.11C185.6 83.34 173.67 80 160 80a115.7 115.7 0 0 0-31.73 4.32c-47.1 13.92-79 65.08-100.52 161C4.61 348.54 16 413.71 59.69 428.83a56.6 56.6 0 0 0 18.64 3.22c29.93 0 53.93-24.93 70.33-45.34c18.53-23.1 40.22-34.82 107.34-34.82c59.95 0 84.76 8.13 106.19 34.82c13.47 16.78 26.2 28.52 38.9 35.91c16.89 9.82 33.77 12 50.16 6.37c25.82-8.81 40.62-32.1 44-69.24c2.57-28.48-1.39-65.89-12.12-114.37M208 240h-32v32a16 16 0 0 1-32 0v-32h-32a16 16 0 0 1 0-32h32v-32a16 16 0 0 1 32 0v32h32a16 16 0 0 1 0 32m84 4a20 20 0 1 1 20-20a20 20 0 0 1-20 20m44 44a20 20 0 1 1 20-19.95A20 20 0 0 1 336 288m0-88a20 20 0 1 1 20-20a20 20 0 0 1-20 20m44 44a20 20 0 1 1 20-20a20 20 0 0 1-20 20"/></svg>';
    if (id === 'orbe') return '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fill-opacity="0" stroke="currentColor" stroke-dasharray="60" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 12c0-4.97 4.03-9 9-9s9 4.03 9 9s-4.03 9-9 9s-9-4.03-9-9Z"><animate fill="freeze" attributeName="stroke-dashoffset" dur=".6s" values="60;0"/><animate fill="freeze" attributeName="fill-opacity" begin=".6s" dur=".4s" to="1"/></path></svg>';
    if (id === 'playstation') return '<svg viewBox="0 0 31 24" aria-hidden="true"><path fill="currentColor" d="M18.646 5.077a6.5 6.5 0 0 1 .061 1.286v7.017c.655.34 1.427.549 2.245.57c2.5.08 3.38-1.9 3.38-5.25c0-3.62-1.48-5.5-3.03-6.4C18.9.91 15.2.18 11.629.003v22.393l5.065 1.607V5.176c0-.84.25-1.35.9-1.25c.55.1.94.55 1.05 1.15ZM5.42 18.349c1.738-.621 3.475-1.249 5.216-1.866v-2.946l-6.594 2.342C1.2 16.91-.22 17.7.07 18.87c.57 2.34 7.33 3.12 10.67 2.08v-2.62c-2.45.88-5.24 1.55-6.1.72c-.18-.18.15-.47.78-.7Zm25.184-1.68c-2.7-2.65-9.12-2.18-12.948-.866v3.04c4.7-1.65 8.12-2.66 8.93-1.74c.22.25-.23.57-1.17.88l-7.699 2.745v2.834l10.121-3.635c2.55-.86 4.25-1.8 2.766-3.258Z"/></svg>';
    if (id === 'switch') return '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M10.04 20.4H7.12c-.93 0-1.82-.4-2.48-1.04C4 18.7 3.6 17.81 3.6 16.88V7.12c0-.93.4-1.82 1.04-2.48C5.3 4 6.19 3.62 7.12 3.62h2.92zM7.12 2A5.12 5.12 0 0 0 2 7.12v9.76C2 19.71 4.29 22 7.12 22h4.53V2zM5.11 8c0 1.04.84 1.88 1.89 1.88c1.03 0 1.87-.84 1.87-1.88S8.03 6.12 7 6.12c-1.05 0-1.89.84-1.89 1.88m12.5 3c1.11 0 2.01.89 2.01 2c0 1.12-.9 2-2.01 2s-2.03-.88-2.03-2c0-1.11.92-2 2.03-2m-.73 11A5.12 5.12 0 0 0 22 16.88V7.12C22 4.29 19.71 2 16.88 2h-3.23v20z"/></svg>';
    if (id === 'xbox') return '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M7.202 15.967a8 8 0 0 1-3.552-1.26c-.898-.585-1.101-.826-1.101-1.306c0-.965 1.062-2.656 2.879-4.583C6.459 7.723 7.897 6.44 8.052 6.475c.302.068 2.718 2.423 3.622 3.531c1.43 1.753 2.088 3.189 1.754 3.829c-.254.486-1.83 1.437-2.987 1.802c-.954.301-2.207.429-3.239.33M1.336 12.397C.589 11.253.212 10.127.03 8.497c-.06-.539-.038-.846.137-1.95c.218-1.377 1.002-2.97 1.945-3.95c.401-.417.437-.427.926-.263c.595.2 1.23.638 2.213 1.528l.574.519l-.313.385C4.056 6.553 2.52 9.086 1.94 10.653c-.315.852-.442 1.707-.306 2.063c.091.24.007.15-.3-.319Zm13.101.195c.074-.36-.019-1.02-.238-1.687c-.473-1.443-2.055-4.128-3.508-5.953l-.457-.575l.494-.454c.646-.593 1.095-.948 1.58-1.25c.381-.237.927-.448 1.161-.448c.145 0 .654.528 1.065 1.104a8.4 8.4 0 0 1 1.343 3.102c.153.728.166 2.286.024 3.012a9.5 9.5 0 0 1-.6 1.893c-.179.393-.624 1.156-.82 1.404c-.1.128-.1.127-.043-.148ZM7.335 1.952c-.67-.34-1.704-.705-2.276-.803a4 4 0 0 0-.759-.043c-.471.024-.45 0 .306-.358A7.8 7.8 0 0 1 6.47.128c.8-.169 2.306-.17 3.094-.005c.85.18 1.853.552 2.418.9l.168.103l-.385-.02c-.766-.038-1.88.27-3.078.853c-.361.176-.676.316-.699.312a12 12 0 0 1-.654-.319Z"/></svg>';
    if (id === 'sun-animated') return '<svg viewBox="0 0 24 24" aria-hidden="true"><g stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><circle cx="12" cy="12" r="6" fill="currentColor"/><g fill="none"><path d="M12 21v1M21 12h1M12 3V2M3 12H2M18.5 18.5l.5.5M18.5 5.5 19 5M5.5 5.5 5 5M5.5 18.5 5 19"><animateTransform attributeName="transform" dur="30s" repeatCount="indefinite" type="rotate" values="0 12 12;360 12 12"/></path></g></g></svg>';
    if (id === 'snail') {
      return '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" transform="translate(24 0) scale(-1 1)"><path d="M2 13a6 6 0 1 0 12 0a4 4 0 1 0-8 0a2 2 0 0 0 4 0" /><circle cx="10" cy="13" r="8" /><path d="M2 21h12c4.4 0 8-3.6 8-8V7a2 2 0 1 0-4 0v6m0-10l1.1 2.2M22 3l-1.1 2.2" /></g></svg>';
    }
    if (id === 'snail2') {
      return '<svg viewBox="0 0 512 512" aria-hidden="true" focusable="false"><g transform="translate(512 0) scale(-1 1)"><path fill="currentColor" d="M425.5 74.313c-8.895 0-16.35 6.21-18.25 14.53c-8.593 3.7-15.195 10.617-19.03 18.813c-5.254 11.223-6.848 24.648-7.158 39.313c-.525 24.904 2.99 53.73 4.532 79.03c-1.782 14.666-4.867 28.518-9.063 41.406c2.84 17.934 3.39 36.487.94 55.188c-5.017 38.286-36.52 61.134-70.22 67.937c-31.048 6.27-65.312.42-87.656-19.405c-34.752 22.61-76.646 28.578-112.406 16.594c-42.048 16.248-74.53 38.826-87.626 61.436H341.25c103.105 0 137.952-107.888 111.406-225.53c-5.71-40.853.98-70.45 14.906-88.905c12.5 4 24.876-5.2 24.876-17.625c0-10.332-8.355-18.718-18.688-18.718s-18.72 8.386-18.72 18.72c0 1.017.095 1.994.25 2.968c-21.242 25.165-28.854 65.708-19.25 117.906c-10.296 4.836-21.152 2.878-31.436-6.75c-1.286-28.002-5.364-59.27-4.844-83.905c.45-21.3 5.16-34.6 12.845-38.8c3.355 3.196 7.904 5.187 12.905 5.187c10.333 0 18.688-8.386 18.688-18.72c0-10.332-8.355-18.718-18.688-18.718M193.344 106.25c-37.7-.17-75.4 13.8-105.657 41.375c-56.73 50.558-59.43 144.59-9.187 201.125c38.648 38.3 106.856 34.79 151.5-9.844c37.712-37.61 40.61-94.977 8.78-127c-22.1-22.23-60.996-24.817-85.843 1.188c-18.9 19.8-6.4 57.1 19.126 66.437c14.8 5.4 40.25-.2 40.25-25.374c0-15.72-10.332-24.428-21.937-26.28c7.773-.697 14.783.618 20.594 3.81c25.8 14.2 18.4 54.2-10.407 64.876c-21.8 8.1-48.4-.7-61.376-15.533c-20.2-24.1-18.7-57.3.218-77.344c32.03-33.52 83.263-31 112.625-1.467c39.98 40.22 35.282 109.352-8.843 153.374c17.017 12.7 44.022 17.605 68.532 12.657c28.256-5.706 51.524-22.667 55.375-52.064c9.492-72.455-34.215-147.342-72.25-179.25c-27.663-23.21-60.402-34.506-93.343-34.656Z"/></g></svg>';
    }
    if (id === 'snail3') {
      return '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><g transform="translate(16 0) scale(-1 1)"><path fill="currentColor" fill-rule="evenodd" d="M13.864 1.107a.75.75 0 1 1 .768 1.29a2 2 0 0 0-.397.414c-.205.287-.432.748-.477 1.44a2.11 2.11 0 0 1 .388 2.78l-.028.043a2.28 2.28 0 0 0-.266 1.982l.471 1.414A3.44 3.44 0 0 1 11.06 15H2.332A1.333 1.333 0 0 1 1 13.667c0-1.223.822-2.253 1.944-2.568C2.344 10.27 2 9.15 2 8c0-1.412.458-2.674 1.349-3.587C4.243 3.498 5.509 3 7 3c1.522 0 2.643.802 3.246 1.93q.159-.254.37-.46a3.46 3.46 0 0 1-.36-2a3.3 3.3 0 0 1 .293-.999l.036-.069l.013-.023l.005-.008l.002-.004l.001-.001v-.002a.75.75 0 1 1 1.285.778q-.015.028-.044.099c-.036.094-.08.236-.103.415a1.96 1.96 0 0 0 .208 1.131q.173-.029.351-.034a4.1 4.1 0 0 1 .712-1.814a3.5 3.5 0 0 1 .548-.607a3 3 0 0 1 .263-.201l.022-.015l.01-.005l.003-.002l.002-.001zM7.75 10.75c.877 0 1.57-.38 2.06-.94a5.2 5.2 0 0 0 1.165-2.169L11.401 6a1 1 0 0 1 1.09-.74a.6.6 0 0 1 .509.595a.63.63 0 0 1-.102.344l-.028.043a3.78 3.78 0 0 0-.44 3.289l.47 1.413a1.94 1.94 0 0 1-1.84 2.556H2.512c.08-.565.567-1 1.155-1h.678a.905.905 0 0 0 .436-1.7C4.131 10.438 3.5 9.374 3.5 8c0-1.088.348-1.95.922-2.538C4.993 4.877 5.852 4.5 7 4.5c1.346 0 2.25 1.056 2.25 2.5c0 .639-.162 1.235-.437 1.646c-.26.39-.604.604-1.063.604c-.87 0-1.25-.568-1.25-1c0-.551.38-.75.5-.75A.75.75 0 0 0 7 6C5.89 6 5 7.04 5 8.25c0 1.329 1.12 2.5 2.75 2.5" clip-rule="evenodd"/></g></svg>';
    }
    if (id === 'snail-colored') {
      return '<svg viewBox="0 0 48 48" aria-hidden="true" focusable="false"><g transform="translate(48 0) scale(-1 1)"><path fill="#45413c" d="M5.51 44.39a19.31 1.61 0 1 0 38.62 0a19.31 1.61 0 1 0-38.62 0" opacity=".15" /><path fill="#f7e5c6" d="M44.64 19.54a3.68 3.68 0 0 0-.79-2.27a10 10 0 0 1-2-6.23V8.47h-2.29v2.77A2.77 2.77 0 0 1 36.79 14h-1.85a2.78 2.78 0 0 1-2.77-2.77V8.47h-2.3v14.65a11.19 11.19 0 0 1-11.19 11.19h-4A9.68 9.68 0 0 0 5 43a.93.93 0 0 0 .92 1h20.26a15.69 15.69 0 0 0 15.69-15.69v-4.56a.92.92 0 0 1 .55-.84a3.67 3.67 0 0 0 2.22-3.37" /><path fill="#fff5e3" d="M5.62 43.93a9.69 9.69 0 0 1 9-6.16h4a11.19 11.19 0 0 0 11.25-11.18v-3.47a11.19 11.19 0 0 1-11.19 11.19h-4A9.68 9.68 0 0 0 5 43a.92.92 0 0 0 .62.93M30.19 14.2a3.9 3.9 0 0 1 2.36 1.89a2.75 2.75 0 0 0 2.39 1.38h1.85a2.77 2.77 0 0 0 2.66-2a1.24 1.24 0 0 1 1.1-.86a1.28 1.28 0 0 1 1.38 1.16a9.54 9.54 0 0 0 1.92 5a5 5 0 0 1 .35.54a3.7 3.7 0 0 0 .44-1.73a3.68 3.68 0 0 0-.79-2.27a10 10 0 0 1-2-6.23V8.47h-2.29v2.77A2.77 2.77 0 0 1 36.79 14h-1.85a2.78 2.78 0 0 1-2.77-2.77V8.47h-2.3v5.65Z" /><path fill="none" stroke="#45413c" stroke-linecap="round" stroke-linejoin="round" d="M44.64 19.54a3.68 3.68 0 0 0-.79-2.27a10 10 0 0 1-2-6.23V8.47h-2.29v2.77A2.77 2.77 0 0 1 36.79 14h-1.85a2.78 2.78 0 0 1-2.77-2.77V8.47h-2.3v14.65a11.19 11.19 0 0 1-11.19 11.19h-4A9.68 9.68 0 0 0 5 43a.93.93 0 0 0 .92 1h20.26a15.69 15.69 0 0 0 15.69-15.69v-4.56a.92.92 0 0 1 .55-.84a3.67 3.67 0 0 0 2.22-3.37" /><path fill="#fff" stroke="#45413c" stroke-linecap="round" stroke-linejoin="round" d="M34.85 5.77A3.83 3.83 0 1 1 31 2a3.82 3.82 0 0 1 3.85 3.77" /><path fill="#45413c" d="M32.18 5.77A1.16 1.16 0 1 1 31 4.62a1.16 1.16 0 0 1 1.18 1.15" /><path fill="#fff" stroke="#45413c" stroke-linecap="round" stroke-linejoin="round" d="M44.64 5.77A3.83 3.83 0 1 1 40.81 2a3.84 3.84 0 0 1 3.83 3.77" /><path fill="#45413c" d="M42 5.77a1.16 1.16 0 1 1-1.16-1.15A1.16 1.16 0 0 1 42 5.77" /><path fill="#dea47a" d="M21.56 14.47a13.83 13.83 0 0 0-13.81 13a10.62 10.62 0 1 0 21.2.85h4.11a2.14 2.14 0 0 0 2.12-2.51a13.84 13.84 0 0 0-13.62-11.34" /><path fill="#f0c2a1" d="M21.56 18.39c6.28 0 9.67 4.19 11.37 9.92h.13a2.14 2.14 0 0 0 2.12-2.51a13.85 13.85 0 0 0-27.46 2.51a11 11 0 0 0 .17 1.85a13.83 13.83 0 0 1 13.67-11.77" /><path fill="none" stroke="#45413c" stroke-linecap="round" stroke-linejoin="round" d="M21.56 14.47a13.83 13.83 0 0 0-13.81 13a10.62 10.62 0 1 0 21.2.85h4.11a2.14 2.14 0 0 0 2.12-2.51a13.84 13.84 0 0 0-13.62-11.34" /><path fill="none" stroke="#45413c" stroke-linecap="round" stroke-linejoin="round" d="M19.26 28.31a2.77 2.77 0 1 1 5.53 0a5.31 5.31 0 1 1-10.61 0a7.39 7.39 0 0 1 14.77 0" /></g></svg>';
    }
    if (id === 'favorites') {
      return '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="m12 21l-1.45-1.3q-2.525-2.275-4.175-3.925T3.75 12.812T2.388 10.4T2 8.15Q2 5.8 3.575 4.225T7.5 2.65q1.3 0 2.475.55T12 4.75q.85-1 2.025-1.55t2.475-.55q2.35 0 3.925 1.575T22 8.15q0 1.15-.387 2.25t-1.363 2.412t-2.625 2.963T13.45 19.7z" /></svg>';
    }
    if (id === 'star') {
      return '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M17.562 21.56a1 1 0 0 1-.465-.116L12 18.764l-5.097 2.68a1 1 0 0 1-1.45-1.053l.973-5.676l-4.124-4.02a1 1 0 0 1 .554-1.705l5.699-.828l2.549-5.164a1.04 1.04 0 0 1 1.793 0l2.548 5.164l5.699.828a1 1 0 0 1 .554 1.705l-4.124 4.02l.974 5.676a1 1 0 0 1-.985 1.169Z" /></svg>';
    }
    return '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M4 11.5 12 5l8 6.5v7.1c0 .78-.63 1.4-1.4 1.4h-4.2v-5.05a.4.4 0 0 0-.4-.4H10a.4.4 0 0 0-.4.4V20H5.4c-.77 0-1.4-.62-1.4-1.4z" /></svg>';
  }

  function providerFor(scan = {}, id = '') {
    return (scan.providers || []).find((provider) => provider.id === id || provider.storeId === id) || null;
  }

  function sourceCategoryId(storeId = '') {
    return `source:${String(storeId || '').trim().toLowerCase()}`;
  }

  function sourceIdFromCategory(categoryId = '') {
    return String(categoryId || '').startsWith('source:') ? String(categoryId).slice(7) : '';
  }

  function create({
    home,
    header,
    grid,
    empty,
    getData,
    setData,
    renderApp,
    toast,
    launchLibraryGame,
    setLibraryFavorite,
    toggleLibraryFavorite,
    editLibraryGame,
    editSourceGame,
    survival,
    onRestartGuidedTour,
    onHomeContentAvailable,
    onFavoriteOptimistic,
    onSourceFavoriteSettled,
  } = {}) {
    let scan = { providers: [], games: [], scannedAt: '', ui: { hiddenKeys: [], favoriteKeys: [] } };
    let loading = false;
    let loadingContext = '';
    let loadingProviderIds = new Set();
    const pendingLauncherActions = new Set();
    let showOtherLaunchers = false;
    // V0.4.217 — L'onglet Home est volontairement temporaire. Chaque nouvelle
    // arrivée sur Home repart sur Accueil, sans sauvegarde dans les réglages.
    let activeHomeTab = 'recent';
    const pendingSourceFavorites = new Set();
    let homeBound = false;
    let headerBound = false;
    let resizeObserver = null;
    let resizeTimer = 0;
    let recentCardCount = 5;
    let coverEnsuring = false;
    let mediaProgressOverlay = null;
    let mediaProgressUnsubscribe = null;
    let activeMediaStore = '';
    const displayGames = new Map();
    let favoriteSort = window.localStorage?.getItem?.('weegus.sort.home.favorites.v1') || 'az';
    let previewFavoriteSort = '';
    const previewSourceSorts = new Map();
    const previewFavoriteOriginals = new Map();

    function isSettingsLivePreview() {
      return Boolean(document.body?.classList?.contains('settings-live-preview'));
    }

    function blockRealActionInPreview(actionLabel = t('library.action.thisAction')) {
      if (!isSettingsLivePreview()) return false;
      toast?.(t('library.action.previewDisabled', { action: actionLabel }), 'warning');
      return true;
    }

    function normalizedStoreId(storeId = '') { return String(storeId || '').trim().toLowerCase(); }
    function gameBelongsToStore(game = {}, storeId = '') {
      const wanted = normalizedStoreId(storeId);
      return wanted && normalizedStoreId(game.providerId || game.storeId) === wanted;
    }
    function providerIsBusy(storeId = '') {
      const normalized = normalizedStoreId(storeId);
      return pendingLauncherActions.has(normalized)
        || (loading && (!loadingProviderIds.size || loadingProviderIds.has(normalized)));
    }

    function sourceSortKey(storeId = '') { return `weegus.sort.source.${String(storeId || '').toLowerCase()}.v1`; }
    function homeFavoriteSort() { return isSettingsLivePreview() && previewFavoriteSort ? previewFavoriteSort : favoriteSort; }
    function sourceSort(storeId = '') {
      const key = normalizedStoreId(storeId);
      if (isSettingsLivePreview() && previewSourceSorts.has(key)) return previewSourceSorts.get(key);
      return window.localStorage?.getItem?.(sourceSortKey(key)) || 'az';
    }
    function saveSourceSort(storeId = '', mode = 'az') {
      const key = normalizedStoreId(storeId);
      if (isSettingsLivePreview()) {
        previewSourceSorts.set(key, mode);
        return;
      }
      window.localStorage?.setItem?.(sourceSortKey(key), mode);
    }

    function resetLivePreviewState() {
      let changed = Boolean(previewFavoriteSort || previewSourceSorts.size || previewFavoriteOriginals.size);
      previewFavoriteOriginals.forEach(({ game, favorite }) => {
        if (game && typeof game === 'object') game.favorite = Boolean(favorite);
      });
      previewFavoriteOriginals.clear();
      previewSourceSorts.clear();
      previewFavoriteSort = '';
      return changed;
    }
    function sortTimestamp(game = {}) {
      const raw = game.lastUpdatedAt || game.updatedAt || game.createdAt || 0;
      if (Number.isFinite(Number(raw)) && Number(raw) > 0) return Number(raw) < 100000000000 ? Number(raw) * 1000 : Number(raw);
      const parsed = Date.parse(String(raw || ''));
      return Number.isFinite(parsed) ? parsed : 0;
    }
    function sortGames(games = [], mode = 'az') {
      const next = Array.from(games || []);
      const titleSort = (a, b) => String(a.title || '').localeCompare(String(b.title || ''), undefined, { sensitivity: 'base', numeric: true });
      if (mode === 'newest') return next.sort((a, b) => sortTimestamp(b) - sortTimestamp(a) || titleSort(a, b));
      if (mode === 'oldest') return next.sort((a, b) => sortTimestamp(a) - sortTimestamp(b) || titleSort(a, b));
      return next.sort(titleSort);
    }
    function sortOptions(selected = 'az', temporal = true, sourceLabels = false) {
      const options = [['az', t('sort.az')]];
      if (temporal) options.push(
        ['newest', t(sourceLabels ? 'sort.sourceNewest' : 'sort.newest')],
        ['oldest', t(sourceLabels ? 'sort.sourceOldest' : 'sort.oldest')],
      );
      return options.map(([value, label]) => `<option value="${value}"${selected === value ? ' selected' : ''}>${escapeHtml(label)}</option>`).join('');
    }

    function sourcesSettings(data = getData()) {
      const raw = data?.settings?.sources || {};
      const enabledStores = Array.from(new Set((Array.isArray(raw.enabledStores) ? raw.enabledStores : [])
        .map((id) => String(id || '').trim().toLowerCase())
        .filter(Boolean)));
      const knownIds = STORE_DEFINITIONS.map((store) => store.id);
      const hiddenStores = Array.from(new Set((Array.isArray(raw.hiddenStores) ? raw.hiddenStores : [])
        .map((id) => String(id || '').trim().toLowerCase())
        .filter((id) => knownIds.includes(id))));
      const requestedOrder = Array.from(new Set((Array.isArray(raw.storeOrder) ? raw.storeOrder : ['steam'])
        .map((id) => String(id || '').trim().toLowerCase())
        .filter((id) => knownIds.includes(id))));
      return {
        enabledStores,
        hiddenStores,
        storeOrder: [...requestedOrder, ...knownIds.filter((id) => !requestedOrder.includes(id))],
        categoryPosition: raw.categoryPosition === 'left' ? 'left' : 'right',
        homeTab: raw.homeTab === 'launchers' ? 'launchers' : 'recent',
        recompLauncherPath: String(raw.recompLauncherPath || ''),
      };
    }

    function isStoreEnabled(storeId = '', data = getData()) {
      return sourcesSettings(data).enabledStores.includes(String(storeId || '').toLowerCase());
    }

    function isStoreDetected(storeId = '', currentScan = scan) {
      const provider = providerFor(currentScan, storeId) || {};
      return provider.installed === true || Number(provider.gameCount || 0) > 0;
    }

    function hasCompletedLauncherDetection(currentScan = scan) {
      if (String(currentScan?.scannedAt || '').trim()) return true;
      return STORE_DEFINITIONS
        .filter((definition) => definition.supported === true)
        .some((definition) => {
          const provider = providerFor(currentScan, definition.id) || {};
          return provider.detectedThroughProvider === true
            || provider.installed === true
            || Number(provider.gameCount || 0) > 0
            || provider.available === true;
        });
    }

    function hasActivatedLaunchers(data = getData(), currentScan = scan) {
      const settings = sourcesSettings(data);
      return settings.enabledStores.some((storeId) => isStoreDetected(storeId, currentScan));
    }

    function hasStartedHomeContent(data = getData(), currentScan = scan) {
      const games = Array.isArray(data?.games) ? data.games : [];
      return games.length > 0 || hasActivatedLaunchers(data, currentScan);
    }

    function getSourceCategories(data = getData()) {
      const settings = sourcesSettings(data);
      const categoryColors = data?.settings?.categories?.colors || {};
      const categoryOrder = IS_LINUX ? STORE_DEFINITIONS.map((definition) => definition.id) : settings.storeOrder;
      return categoryOrder
        .filter((id) => settings.enabledStores.includes(id) && isStoreDetected(id) && !settings.hiddenStores.includes(id))
        .map((id) => {
          const definition = storeDefinition(id);
          const categoryId = sourceCategoryId(id);
          return {
            id: categoryId,
            sourceId: id,
            kind: 'source',
            name: storeLabel(id),
            color: categoryColors[categoryId] || definition?.color || '#6c63ff',
            colorExplicit: Boolean(categoryColors[categoryId]),
            iconHtml: storeIconHtml(id, { compact: true }),
            draggable: true,
          };
        });
    }

    function isHomeCategory(categoryId = '') {
      return categoryId === 'home';
    }

    function isSourceCategory(categoryId = '') {
      return Boolean(sourceIdFromCategory(categoryId));
    }

    function normalizeComparableValue(value = '') {
      return String(value || '').trim().replace(/\\/g, '/').toLowerCase();
    }

    // V0.4.154 — `libraryGameFor` était appelée par `normalizeSourceGame` pour
    // CHAQUE jeu détecté, et rouvrait à chaque fois un `.find()` complet sur
    // toute la bibliothèque. Afficher une catégorie launcher coûtait donc
    // « détectés × bibliothèque » : environ 117 ms par rendu sur 400 jeux et
    // 800 détectés, payés à chaque favori puisque le rendu global était relancé.
    // L'index ci-dessous est construit une seule fois par jeu de données et
    // réutilisé tant que `data.games` n'a pas été remplacé.
    let libraryMatchIndexCache = { games: null, index: null };

    function buildLibraryMatchIndex(games = []) {
      const byId = new Map();
      const byExternalId = new Map();
      const byLaunchTarget = new Map();
      const byInstallPath = new Map();
      for (const game of games) {
        const id = String(game?.id || '');
        if (id && !byId.has(id)) byId.set(id, game);
        const source = game?.source || {};
        const providerId = String(source.providerId || source.storeId || '').trim().toLowerCase();
        const externalId = String(source.externalId || '').trim();
        if (externalId && providerId) {
          const key = `${providerId}|${externalId}`;
          if (!byExternalId.has(key)) byExternalId.set(key, game);
        }
        const launchTarget = normalizeComparableValue(source.launchTarget || game?.launch?.target);
        if (launchTarget && !byLaunchTarget.has(launchTarget)) byLaunchTarget.set(launchTarget, game);
        const installPath = normalizeComparableValue(source.installPath || game?.launch?.cwd);
        if (installPath && !byInstallPath.has(installPath)) byInstallPath.set(installPath, game);
      }
      return { byId, byExternalId, byLaunchTarget, byInstallPath };
    }

    function libraryMatchIndex(data) {
      const games = Array.isArray(data?.games) ? data.games : [];
      if (libraryMatchIndexCache.games === games && libraryMatchIndexCache.index) {
        return libraryMatchIndexCache.index;
      }
      const index = buildLibraryMatchIndex(games);
      libraryMatchIndexCache = { games, index };
      return index;
    }

    function invalidateLibraryMatchIndex() {
      libraryMatchIndexCache = { games: null, index: null };
    }

    // Priorité de correspondance strictement identique à l'implémentation
    // d'origine : identifiant de bibliothèque, puis identifiant externe du
    // fournisseur, puis cible de lancement, puis dossier d'installation.
    function libraryGameFor(item = {}, data = getData()) {
      const index = libraryMatchIndex(data);

      const libraryGameId = String(item.libraryGameId || '').trim();
      if (libraryGameId) {
        const byId = index.byId.get(libraryGameId);
        if (byId) return byId;
      }

      const providerId = String(item.providerId || '').trim().toLowerCase();
      const externalId = String(item.externalId || '').trim();
      if (externalId) {
        const hit = index.byExternalId.get(`${providerId}|${externalId}`);
        if (hit) return hit;
      }

      const launchTarget = normalizeComparableValue(item.launchTarget);
      if (launchTarget) {
        const hit = index.byLaunchTarget.get(launchTarget);
        if (hit) return hit;
      }

      const installPath = normalizeComparableValue(item.installPath);
      if (installPath) {
        const hit = index.byInstallPath.get(installPath);
        if (hit) return hit;
      }

      return null;
    }

    function displayIdFor(item = {}) {
      return `detected:${String(item.key || item.externalId || '').trim()}`;
    }

    function normalizedArtworkPath(value = '') {
      return String(value || '').trim();
    }

    function mergeSourceDisplayArtworks(sourceValue = {}, libraryValue = {}) {
      const sourceArtworks = sourceValue && typeof sourceValue === 'object' ? sourceValue : {};
      const libraryArtworks = libraryValue && typeof libraryValue === 'object' ? libraryValue : {};
      const merged = {};
      const artworkKinds = ['cover', 'hero', 'header', 'logo', 'icon'];

      // La copie launcher est la référence d'affichage sur les pages de launchers.
      // Les modifications faites depuis la bibliothèque sont déjà synchronisées vers
      // cette copie par le Main. Une valeur vide ou obsolète de la fiche liée ne doit
      // donc plus écraser un média launcher valide et provoquer une icône agrandie.
      for (const kind of artworkKinds) {
        const sourcePath = normalizedArtworkPath(sourceArtworks[kind]);
        const libraryPath = normalizedArtworkPath(libraryArtworks[kind]);
        merged[kind] = sourcePath || libraryPath;
        if (sourcePath && libraryPath && sourcePath !== libraryPath) {
          merged[`${kind}Fallback`] = libraryPath;
        }
      }

      const coverPath = normalizedArtworkPath(merged.cover);
      const libraryAnimated = libraryArtworks.animatedCover && typeof libraryArtworks.animatedCover === 'object'
        ? libraryArtworks.animatedCover
        : {};
      const sourceAnimated = sourceArtworks.animatedCover && typeof sourceArtworks.animatedCover === 'object'
        ? sourceArtworks.animatedCover
        : {};
      const matchesCover = (record) => coverPath && normalizedArtworkPath(record?.sourcePath) === coverPath;
      merged.animatedCover = matchesCover(sourceAnimated)
        ? sourceAnimated
        : (matchesCover(libraryAnimated) ? libraryAnimated : {});
      return merged;
    }

    function normalizeSourceGame(item = {}, { registerDisplay = true } = {}) {
      const data = getData() || {};
      const libraryGame = libraryGameFor(item, data);
      const id = displayIdFor(item);
      const storeId = String(item.storeId || item.providerId || '').toLowerCase();
      const sourceGame = {
        id,
        sourceKey: item.key,
        launchLockKey: libraryGame?.id ? `library:${libraryGame.id}` : `source:${item.key}`,
        title: libraryGame?.title || item.title,
        originalSourceTitle: item.originalTitle || item.title || '',
        recompProject: storeId === 'recomplauncher' ? String(item.metadata?.recompProject || '') : '',
        favorite: Boolean(libraryGame?.favorite || item.sourceFavorite),
        sourceFavorite: Boolean(item.sourceFavorite),
        categoryId: libraryGame?.categoryId || '',
        launch: {
          type: item.launchType || 'protocol',
          target: item.launchTarget || libraryGame?.launch?.target || '',
          args: '',
          cwd: item.installPath || libraryGame?.launch?.cwd || '',
        },
        artworks: mergeSourceDisplayArtworks(item.artworks, libraryGame?.artworks),
        artworkSearchName: libraryGame?.artworkSearchName || item.artworkSearchName || item.title || '',
        updatedAt: libraryGame?.updatedAt || scan.scannedAt || '',
        lastUpdatedAt: Number(item.lastUpdatedAt || 0),
        source: {
          providerId: item.providerId,
          storeId,
          externalId: item.externalId,
          installPath: item.installPath,
          launchTarget: item.launchTarget,
        },
        sourceBadge: storeLabel(storeId),
        sourceStoreId: storeId,
        libraryGameId: libraryGame?.id || '',
        isDetectedGame: true,
        hidden: Boolean(item.hidden),
      };
      if (registerDisplay) displayGames.set(id, sourceGame);
      return sourceGame;
    }

    function preloadAnimatedScanMedia() {
      try {
        const animatedGames = (scan.games || []).map(normalizeSourceGame);
        const paths = animatedGames.map((game) => String(game?.artworks?.cover || '')).filter(Boolean);
        window.WeeegusAnimatedCoverCache?.scheduleBackgroundDiskIndex?.(paths, { delayMs: 900 });
      } catch (error) {
        window.WeeegusRuntimeDiagnostics?.reportCaught?.('sources:animated-preload', error, { gameCount: (scan.games || []).length }, 'warn');
      }
    }

    function sourceGameMatchesSearch(game = {}, search = '') {
      const query = String(search || '').trim().toLowerCase();
      if (!query) return true;
      const haystack = `${game.title || ''} ${game.launch?.target || ''} ${game.sourceBadge || ''}`.toLowerCase();
      return haystack.includes(query);
    }

    function sourceItemsForStore(storeId = '') {
      const normalizedStore = String(storeId || '').trim().toLowerCase();
      return (scan.games || [])
        .filter((item) => !item.hidden)
        .filter((item) => String(item.providerId || item.storeId || '').trim().toLowerCase() === normalizedStore);
    }

    function getSourceSearchCount(storeId = '', search = '') {
      if (!String(search || '').trim()) return 0;
      return sourceItemsForStore(storeId)
        .map((item) => normalizeSourceGame(item, { registerDisplay: false }))
        .filter((game) => sourceGameMatchesSearch(game, search))
        .length;
    }

    function getSourceGames(storeId = '', search = '') {
      displayGames.clear();
      const normalizedStore = String(storeId || '').toLowerCase();
      const sourceItems = sourceItemsForStore(normalizedStore);
      const hasTemporalData = sourceItems.some((item) => Number(item.lastUpdatedAt || 0) > 0);
      const games = sourceItems
        .map(normalizeSourceGame)
        .filter((game) => sourceGameMatchesSearch(game, search));
      return sortGames(games, hasTemporalData ? sourceSort(normalizedStore) : 'az');
    }

    function getAllSourceGames(search = '') {
      displayGames.clear();
      return sortGames((scan.games || [])
        .filter((item) => !item.hidden)
        .map(normalizeSourceGame)
        .filter((game) => sourceGameMatchesSearch(game, search)), 'az');
    }

    function getFavoriteSourceGames(search = '') {
      const query = String(search || '').trim().toLowerCase();
      return (scan.games || [])
        .filter((item) => !item.hidden && item.sourceFavorite)
        .map(normalizeSourceGame)
        .filter((game) => {
          if (!query) return true;
          const haystack = `${game.title} ${game.launch?.target || ''} ${game.sourceBadge || ''}`.toLowerCase();
          return haystack.includes(query);
        });
    }

    function clearDisplayGames() {
      displayGames.clear();
    }

    function getDisplayGame(gameId = '') {
      const id = String(gameId || '');
      const cached = displayGames.get(id);
      if (cached) return cached;
      // Repli : le cache d'affichage est vidé à chaque recomposition de liste
      // (recherche, page launcher, accueil). Une carte déjà rendue (Accueil,
      // Récents, Recherche) doit rester résoluble après ce vidage, sinon son clic
      // retombait sur weegus:game:launch avec un identifiant de source → « Jeu introuvable ».
      if (id.startsWith('detected:')) {
        const item = (scan.games || []).find((game) => displayIdFor(game) === id);
        if (item) return normalizeSourceGame(item);
      }
      return null;
    }

    function matchesHomeSearch(game = {}, search = '') {
      const query = String(search || '').trim().toLowerCase();
      if (!query) return true;
      const haystack = `${game.title || ''} ${game.launch?.target || ''} ${game.sourceBadge || ''}`.toLowerCase();
      return haystack.includes(query);
    }

    function calculateRecentCount() {
      const width = Math.max(0, home?.clientWidth || window.innerWidth || 0);
      const rootStyle = window.getComputedStyle?.(document.documentElement);
      const appScale = Math.max(.45, Number.parseFloat(rootStyle?.getPropertyValue('--app-scale')) || 1);
      const homeScale = Math.max(.25, Number.parseFloat(home?.style?.getPropertyValue('--home-game-scale')) || Number.parseFloat(rootStyle?.getPropertyValue('--home-game-scale')) || 1);
      const recentScale = homeScale * .8;
      const cardWidth = 250 * appScale * recentScale;
      const gap = Math.max(8, 17 * appScale * recentScale);
      const availableWidth = Math.max(1, width - (32 * appScale));
      recentCardCount = Math.max(1, Math.min(10, Math.floor((availableWidth + gap) / (cardWidth + gap))));
      home?.style?.setProperty('--home-recent-count', String(recentCardCount));
      return recentCardCount;
    }

    function getHomeRecentGames(search = '') {
      calculateRecentCount();
      const data = getData() || {};
      const libraryById = new Map((data.games || []).map((game) => [game.id, game]));
      const sourceByKey = new Map((scan.games || []).map((game) => [game.key, game]));
      const seen = new Set();
      const games = [];

      for (const entry of (data.recentLaunches || []).slice(0, 10)) {
        const libraryGame = entry.gameId ? libraryById.get(entry.gameId) : null;
        if (libraryGame) {
          const lockKey = `library:${libraryGame.id}`;
          if (!seen.has(lockKey)) {
            seen.add(lockKey);
            const normalized = { ...libraryGame, launchLockKey: lockKey, recentKey: entry.key || lockKey };
            if (matchesHomeSearch(normalized, search)) games.push(normalized);
          }
          continue;
        }

        const sourceItem = entry.key ? sourceByKey.get(entry.key) : null;
        if (!sourceItem || sourceItem.hidden) continue;
        const normalized = { ...normalizeSourceGame(sourceItem), recentKey: entry.key || sourceItem.key };
        if (seen.has(normalized.launchLockKey)) continue;
        seen.add(normalized.launchLockKey);
        if (matchesHomeSearch(normalized, search)) games.push(normalized);
      }
      return games.slice(0, recentCardCount);
    }

    function getHomeFavoriteGames(search = '') {
      const data = getData() || {};
      const libraryFavorites = (data.games || [])
        .filter((game) => game.favorite)
        .map((game) => ({ ...game, launchLockKey: `library:${game.id}` }))
        .filter((game) => matchesHomeSearch(game, search));
      const sourceFavorites = getFavoriteSourceGames(search);
      const seen = new Set();
      const favorites = [];
      for (const game of [...libraryFavorites, ...sourceFavorites]) {
        const key = String(game.launchLockKey || game.id || game.sourceKey || '').trim();
        if (key && seen.has(key)) continue;
        if (key) seen.add(key);
        favorites.push(game);
      }
      return sortGames(favorites, homeFavoriteSort());
    }

    function ensureHomeStructure() {
      if (!home || home.querySelector('#homeRecentGrid')) return;
      home.innerHTML = `
        <section class="home-tabbed-section" aria-label="${escapeHtml(t('sources.home'))}">
          <div class="home-hub-tabs" role="tablist" aria-label="${escapeHtml(t('sources.home'))}">
            <button id="homeRecentTab" class="home-hub-tab" type="button" role="tab" aria-controls="homeRecentPanel" data-home-tab="recent"></button>
            <button id="homeLaunchersTab" class="home-hub-tab" type="button" role="tab" aria-controls="homeLaunchersPanel" data-home-tab="launchers"></button>
          </div>

          <div id="homeRecentPanel" class="home-tab-panel home-welcome-panel" role="tabpanel" aria-labelledby="homeRecentTab">
            <section id="homeFirstRunOnboarding" class="home-first-run-onboarding empty-state library-onboarding hidden" aria-label="${escapeHtml(t('onboarding.region'))}">
              ${window.WeeegusGameCard?.onboardingCardTemplate?.({ includeGuideButton: true }) || ''}
            </section>
            <section id="homeRecentSection" class="home-recent-section is-empty" aria-labelledby="homeRecentTitle">
              <div class="home-section-heading home-recent-heading"><h2 id="homeRecentTitle"></h2></div>
              <div id="homeRecentGrid" class="game-grid home-game-grid home-recent-game-grid" aria-live="polite"></div>
              <div id="homeRecentEmpty" class="home-recent-empty hidden" aria-live="polite"></div>
            </section>

            <section id="homeFavoritesSection" class="home-favorites-section is-empty" aria-labelledby="homeFavoritesTitle">
              <div class="home-section-heading home-favorites-heading"><h2 id="homeFavoritesTitle"></h2><label><span class="sr-only">${escapeHtml(t('sort.label'))}</span><select class="home-game-sort" data-home-game-sort="favorites" aria-label="${escapeHtml(t('sort.label'))}">${sortOptions(homeFavoriteSort(), true)}</select></label></div>
              <div id="homeFavoritesGrid" class="game-grid home-game-grid home-favorites-game-grid" aria-live="polite"></div>
              <div id="homeFavoritesEmpty" class="home-favorites-empty hidden" aria-live="polite"></div>
            </section>
          </div>

          <div id="homeLaunchersPanel" class="home-tab-panel home-launchers-panel hidden" role="tabpanel" aria-labelledby="homeLaunchersTab">
            <div class="home-launcher-toolbar">
              <p id="homeLaunchersHelp"></p>
              <div class="home-launcher-heading-actions">
                <button class="ghost-button small home-source-refresh" type="button" data-home-source-refresh>${REFRESH_ICON}<span></span></button>
              </div>
            </div>
            <div id="homeLauncherDetectRow" class="home-launcher-detect-row hidden">
              <button class="primary-button home-launcher-detect-button" type="button" data-home-detect-launchers></button>
            </div>
            <div id="homeLauncherList" class="home-launcher-list"></div>
            <p id="homeNoDetectedLaunchers" class="home-no-detected-launchers hidden"></p>
            <section id="homeOtherLaunchersSection" class="home-other-launchers-section hidden">
              <button class="ghost-button small home-other-launchers-toggle" type="button" data-home-other-launchers-toggle aria-expanded="false"></button>
              <div id="homeOtherLauncherList" class="home-launcher-list home-other-launcher-list hidden"></div>
            </section>
          </div>
        </section>
      `;
    }

    function launcherButtonHtml(definition = {}, { userHidden = false, firstDetection = false } = {}) {
      const provider = providerFor(scan, definition.id) || {};
      const active = isStoreEnabled(definition.id);
      const supported = definition.supported === true || provider.available === true;
      const detected = provider.installed === true || Number(provider.gameCount || 0) > 0;
      const count = Number(provider.gameCount || 0);
      const busy = providerIsBusy(definition.id);
      // Un launcher activé reste actif même si la détection est momentanément indisponible
      // (évite qu'il apparaisse « désactivé » après un scan).
      const visuallyActive = active && !userHidden;
      const mediaEnabled = visuallyActive && supported && count > 0 && !busy;
      const undetected = !detected && !visuallyActive;
      const discoveryUrl = undetected && hasCompletedLauncherDetection(scan) ? STORE_DISCOVERY_URLS[definition.id] : '';
      const classes = [
        'home-launcher-button',
        visuallyActive ? 'is-active' : '',
        supported ? 'is-supported' : 'is-planned',
        detected ? 'is-detected' : 'is-dimmed',
        userHidden ? 'is-user-hidden' : '',
        firstDetection ? 'is-first-detection' : '',
        busy ? 'is-loading' : '',
      ].filter(Boolean).join(' ');
      const stateLabel = busy
        ? t('sources.media.preparing')
        : userHidden
          ? t('sources.home.manuallyHidden')
        : visuallyActive
          ? t('sources.home.enabled')
          : supported
            ? t(detected ? 'sources.status.detected' : 'sources.status.notDetected', { count })
            : t('sources.status.planned');
      const disabled = (undetected || busy) ? ' disabled aria-disabled="true"' : '';
      const tileClasses = [
        'home-launcher-tile',
        visuallyActive ? 'is-active' : '',
        mediaEnabled ? 'has-media-action' : '',
        undetected ? 'is-undetected' : '',
        userHidden ? 'is-user-hidden' : '',
        busy ? 'is-loading' : '',
      ].filter(Boolean).join(' ');
      const visibilityAction = detected && !busy
        ? userHidden
          ? `<button class="home-launcher-visibility-button is-restore" type="button" data-home-launcher-restore="${escapeHtml(definition.id)}" title="${escapeHtml(t('sources.home.restoreLauncher'))}" aria-label="${escapeHtml(t('sources.home.restoreLauncher'))}">↺</button>`
          : `<button class="home-launcher-visibility-button is-hide" type="button" data-home-launcher-hide="${escapeHtml(definition.id)}" title="${escapeHtml(t('sources.home.hideLauncher'))}" aria-label="${escapeHtml(t('sources.home.hideLauncher'))}">✕</button>`
        : '';
      return `
        <div class="${tileClasses}" style="--launcher-color:${escapeHtml(definition.color || '#6c63ff')}">
          ${visibilityAction}
          <button class="${classes}" type="button" data-home-launcher="${escapeHtml(definition.id)}" aria-pressed="${visuallyActive ? 'true' : 'false'}" title="${escapeHtml(`${storeLabel(definition.id)} — ${stateLabel}`)}"${disabled}>
            <span class="home-launcher-visual">
              <span class="home-launcher-icon">${storeIconHtml(definition.id)}</span>
              ${detected && count > 0 ? `<span class="home-launcher-count">${count}</span>` : ''}
              ${busy ? `<span class="home-launcher-busy-indicator">${REFRESH_ICON}</span>` : ''}
            </span>
            <span class="home-launcher-footer">
              <span class="home-launcher-copy"><strong>${escapeHtml(storeLabel(definition.id))}</strong><small>${escapeHtml(stateLabel)}</small></span>
              <span class="home-launcher-switch" aria-hidden="true"><span></span></span>
            </span>
          </button>
          ${definition.id === 'recomplauncher' ? `
            <button class="home-launcher-media-button" type="button" data-home-launcher-locate="recomplauncher">${escapeHtml(sourcesSettings().recompLauncherPath ? recompUiText('change') : recompUiText('locate'))}</button>
          ` : ''}
          ${mediaEnabled ? `
            <button class="home-launcher-media-button" type="button" data-home-launcher-media="${escapeHtml(definition.id)}">
              <span aria-hidden="true">⬇</span><span>${escapeHtml(t('sources.media.retrieveAll'))}</span>
            </button>
          ` : ''}
          ${discoveryUrl ? `
            <button class="home-launcher-media-button" style="background:#baa3fc;color:#241639;min-height:40px;white-space:normal;line-height:1.15" type="button" data-home-launcher-discover="${escapeHtml(definition.id)}" title="${escapeHtml(`${discoverLauncherText()} — ${storeLabel(definition.id)}`)}">${escapeHtml(discoverLauncherText())}</button>
          ` : ''}
        </div>
      `;
    }

    function closeMediaProgress() {
      mediaProgressUnsubscribe?.();
      mediaProgressUnsubscribe = null;
      mediaProgressOverlay?.remove?.();
      mediaProgressOverlay = null;
      activeMediaStore = '';
    }

    function updateMediaProgress(progress = {}) {
      if (!mediaProgressOverlay || String(progress.storeId || '') !== activeMediaStore) return;
      const total = Math.max(0, Number(progress.total || 0));
      const completed = Math.max(0, Number(progress.completed || 0));
      const current = Math.max(completed, Number(progress.current || 0));
      const done = progress.status === 'done';
      const cancelled = progress.status === 'cancelled';
      const percent = done ? 100 : (total ? Math.max(0, Math.min(100, Math.round((completed / total) * 100))) : 0);
      const card = mediaProgressOverlay.querySelector('.source-media-progress-card');
      const title = mediaProgressOverlay.querySelector('[data-source-media-current]');
      const count = mediaProgressOverlay.querySelector('[data-source-media-count]');
      const fill = mediaProgressOverlay.querySelector('[data-source-media-progress-fill]');
      const status = mediaProgressOverlay.querySelector('[data-source-media-status]');
      const cancel = mediaProgressOverlay.querySelector('[data-source-media-cancel]');
      card?.classList.toggle('is-complete', done);
      card?.classList.toggle('is-cancelled', cancelled);
      if (title) title.textContent = done
        ? t('sources.media.done')
        : cancelled
          ? t('sources.media.cancelled')
          : (progress.title || t('sources.media.preparing'));
      if (count) count.textContent = t('sources.media.progressCount', { current, total });
      if (fill) fill.style.width = `${percent}%`;
      if (status) status.textContent = cancelled
        ? t('sources.media.cancelled')
        : done
          ? t('sources.media.completed', { count: completed })
          : t('sources.media.progressHelp');
      if (cancel && (done || cancelled)) {
        cancel.textContent = t('common.close');
        cancel.dataset.sourceMediaClose = 'true';
        cancel.disabled = false;
        cancel.classList.remove('ghost-button', 'danger');
        cancel.classList.add('primary-button');
      }
    }

    function showMediaProgress(storeId = '') {
      closeMediaProgress();
      activeMediaStore = String(storeId || '').toLowerCase();
      const overlay = document.createElement('div');
      overlay.className = 'source-media-progress-overlay';
      overlay.innerHTML = `
        <div class="source-media-progress-card" role="dialog" aria-modal="true" aria-label="${escapeHtml(t('sources.media.progressTitle', { store: storeLabel(activeMediaStore) }))}">
          <p class="eyebrow">${escapeHtml(storeLabel(activeMediaStore))}</p>
          <h2>${escapeHtml(t('sources.media.progressTitle', { store: storeLabel(activeMediaStore) }))}</h2>
          <strong data-source-media-current>${escapeHtml(t('sources.media.preparing'))}</strong>
          <small data-source-media-count>${escapeHtml(t('sources.media.progressCount', { current: 0, total: 0 }))}</small>
          <div class="source-media-progress-track" aria-hidden="true"><span data-source-media-progress-fill></span></div>
          <p data-source-media-status>${escapeHtml(t('sources.media.progressHelp'))}</p>
          <div class="source-media-progress-actions"><button class="ghost-button danger" type="button" data-source-media-cancel>${escapeHtml(t('common.cancel'))}</button></div>
        </div>
      `;
      overlay.addEventListener('click', async (event) => {
        const button = event.target.closest('[data-source-media-cancel]');
        if (!button) return;
        if (button.dataset.sourceMediaClose === 'true') {
          closeMediaProgress();
          return;
        }
        button.disabled = true;
        button.textContent = t('sources.media.cancelling');
        await window.weegus.sources.cancelMedia(activeMediaStore);
      });
      document.body.appendChild(overlay);
      mediaProgressOverlay = overlay;
      mediaProgressUnsubscribe = window.weegus.sources.onMediaProgress(updateMediaProgress);
    }

    function mediaOptionSettings() {
      const sources = sourcesSettings() || {};
      return {
        keepExistingCovers: Boolean(sources.mediaKeepExistingCovers ?? true),
        preferAnimatedCovers: Boolean(sources.mediaPreferAnimatedCovers ?? false),
      };
    }

    function chooseMediaOptions(storeId = '') {
      return new Promise((resolve) => {
        const overlay = document.createElement('div');
        overlay.className = 'source-category-overlay';
        overlay.innerHTML = `
          <div class="source-category-dialog source-media-options-dialog" role="dialog" aria-modal="true" aria-label="${escapeHtml(t('sources.media.retrieveAll'))}">
            <div class="source-media-options-head">
              <span class="source-media-options-store">${escapeHtml(storeLabel(storeId))}</span>
              <h2>${escapeHtml(t('sources.media.retrieveAll'))}</h2>
              <p>${escapeHtml(t('sources.media.progressHelp'))}</p>
            </div>
            <div class="source-media-options-list">
              <button class="source-media-option-card" type="button" data-source-media-mode="keep" data-source-media-keep-existing="true">
                <span class="source-media-option-copy">
                  <strong>${escapeHtml(t('sources.media.keepExistingCovers'))}</strong>
                  <small>${escapeHtml(t('sources.media.keepExistingCoversHelp'))}</small>
                </span>
              </button>
              <button class="source-media-option-card" type="button" data-source-media-mode="animated" data-source-media-prefer-animated="true">
                <span class="source-media-option-copy">
                  <strong>${escapeHtml(t('artwork.animated.label'))}</strong>
                  <small>${escapeHtml(t('artwork.animated.title'))}</small>
                </span>
              </button>
            </div>
            <div class="source-category-actions source-media-options-actions">
              <button class="ghost-button" type="button" data-source-media-options-cancel>${escapeHtml(t('common.cancel'))}</button>
            </div>
          </div>
        `;
        const onKeyDown = (event) => {
          if (event.key === 'Escape') close(null);
        };
        const close = (value = null) => {
          document.removeEventListener('keydown', onKeyDown, true);
          overlay.remove();
          resolve(value);
        };
        const choose = (mode = 'keep') => {
          if (mode === 'animated') {
            close({ keepExistingCovers: true, preferAnimatedCovers: true });
            return;
          }
          close({ keepExistingCovers: true, preferAnimatedCovers: false });
        };
        overlay.addEventListener('click', (event) => {
          if (event.target === overlay || event.target.closest('[data-source-media-options-cancel]')) {
            close(null);
          }
        });
        overlay.querySelector('[data-source-media-mode="keep"]')?.addEventListener('click', (event) => {
          event.preventDefault();
          event.stopPropagation();
          choose('keep');
        });
        overlay.querySelector('[data-source-media-mode="animated"]')?.addEventListener('click', (event) => {
          event.preventDefault();
          event.stopPropagation();
          choose('animated');
        });
        document.addEventListener('keydown', onKeyDown, true);
        document.body.appendChild(overlay);
        overlay.querySelector('[data-source-media-mode="keep"]')?.focus();
      });
    }

    async function scrapeAllMedia(storeId = '', { gameKeys = [] } = {}) {
      if (blockRealActionInPreview()) return;
      const provider = providerFor(scan, storeId) || {};
      if (!provider.available || Number(provider.gameCount || 0) <= 0) return;
      const options = await chooseMediaOptions(storeId);
      if (!options) return;
      await updateSourceSettings({
        mediaKeepExistingCovers: Boolean(options.keepExistingCovers),
        mediaPreferAnimatedCovers: Boolean(options.preferAnimatedCovers),
      });
      showMediaProgress(storeId);
      try {
        const apiKey = getData()?.settings?.artworks?.steamgriddbApiKey || '';
        const result = await window.weegus.sources.scrapeMedia(storeId, { apiKey, ...options, gameKeys: Array.isArray(gameKeys) ? gameKeys : [] });
        if (result?.sources) scan = result.sources;
        preloadAnimatedScanMedia();
        if (result?.data) setData?.(result.data);
        updateMediaProgress({
          storeId,
          status: result?.status || 'done',
          completed: result?.completed || 0,
          total: result?.total || 0,
          failures: result?.failures || 0,
          current: result?.completed || 0,
          title: '',
        });
        renderApp?.({ animateIntro: false });
        toast?.(t(result?.status === 'cancelled' ? 'sources.media.cancelledToast' : 'sources.media.completedToast', { store: storeLabel(storeId) }), result?.status === 'cancelled' ? 'warning' : 'success');
      } catch (_) {
        closeMediaProgress();
        toast?.(t('sources.media.error'), 'error');
      }
    }

    async function ensurePrimaryCovers(force = false) {
      if (coverEnsuring) return;
      const stores = STORE_DEFINITIONS
        .filter((definition) => definition.supported === true)
        .map((definition) => definition.id)
        .filter((storeId) => Number(providerFor(scan, storeId)?.gameCount || 0) > 0);
      if (!stores.length) return;
      coverEnsuring = true;
      try {
        const apiKey = getData()?.settings?.artworks?.steamgriddbApiKey || '';
        let latest = null;
        for (const storeId of stores) {
          try {
            latest = await window.weegus.sources.ensureCovers({ storeId, apiKey, force });
            if (latest) scan = latest.sources || latest;
          } catch (_) {
            // Un launcher indisponible ne doit pas empêcher les autres de récupérer leur cover.
          }
        }
        if (latest) {
          preloadAnimatedScanMedia();
          if (latest.data) setData?.(latest.data);
          renderApp?.({ animateIntro: false });
        }
      } finally {
        coverEnsuring = false;
      }
    }

    // V0.4.154 — Les deux panneaux Accueil existent déjà dans le DOM et sont
    // remplis par renderHome. Basculer d'onglet n'est donc qu'un changement de
    // visibilité : cela ne doit ni attendre le disque ni relancer un rendu global.
    function applyHomeTabState(homeTab = 'recent') {
      if (!home) return;
      const recentActive = String(homeTab || 'recent') !== 'launchers';
      const recentPanel = home.querySelector('#homeRecentPanel');
      const launchersPanel = home.querySelector('#homeLaunchersPanel');
      const recentTab = home.querySelector('[data-home-tab="recent"]');
      const launchersTab = home.querySelector('[data-home-tab="launchers"]');
      recentPanel?.classList.toggle('hidden', !recentActive);
      launchersPanel?.classList.toggle('hidden', recentActive);
      recentTab?.classList.toggle('active', recentActive);
      launchersTab?.classList.toggle('active', !recentActive);
      recentTab?.setAttribute('aria-selected', String(recentActive));
      launchersTab?.setAttribute('aria-selected', String(!recentActive));
      recentTab?.setAttribute('tabindex', recentActive ? '0' : '-1');
      launchersTab?.setAttribute('tabindex', recentActive ? '-1' : '0');
    }

    function renderHome({ recentCount = null, favoriteCount = null } = {}) {
      if (!home) return;
      ensureHomeStructure();
      calculateRecentCount();

      const settings = sourcesSettings();
      const orderedDefinitions = IS_LINUX
        ? [...STORE_DEFINITIONS]
        : settings.storeOrder.map((id) => storeDefinition(id)).filter(Boolean);
      const orderedDefinitionIds = new Set(orderedDefinitions.map((definition) => definition.id));
      for (const definition of STORE_DEFINITIONS) {
        if (orderedDefinitionIds.has(definition.id)) continue;
        orderedDefinitions.push(definition);
        orderedDefinitionIds.add(definition.id);
      }
      const supportedDefinitions = orderedDefinitions.filter((definition) => definition.supported === true);
      const detectionCompleted = Boolean(String(scan?.scannedAt || '').trim());
      const launcherDetectionReady = detectionCompleted || hasCompletedLauncherDetection(scan);
      const hiddenStoreSet = new Set(settings.hiddenStores);
      const detectedDefinitions = supportedDefinitions.filter((definition) => isStoreDetected(definition.id));
      // Toujours afficher les launchers absents, grisés avec un accès à leur site officiel.
      // Un launcher détecté et volontairement masqué reste dans la section de restauration.
      const visibleDefinitions = launcherDetectionReady
        ? orderedDefinitions.filter((definition) => !isStoreDetected(definition.id) || !hiddenStoreSet.has(definition.id))
        : orderedDefinitions;
      const visibleDefinitionIds = new Set(visibleDefinitions.map((definition) => definition.id));
      const otherDefinitions = launcherDetectionReady
        ? orderedDefinitions
          .filter((definition) => !visibleDefinitionIds.has(definition.id))
          .map((definition) => ({
            definition,
            userHidden: hiddenStoreSet.has(definition.id),
          }))
        : [];
      const launcherList = home.querySelector('#homeLauncherList');
      const otherLauncherList = home.querySelector('#homeOtherLauncherList');
      const otherLaunchersSection = home.querySelector('#homeOtherLaunchersSection');
      const otherLaunchersToggle = home.querySelector('[data-home-other-launchers-toggle]');
      const detectRow = home.querySelector('#homeLauncherDetectRow');
      const detectButton = home.querySelector('[data-home-detect-launchers]');
      const noDetected = home.querySelector('#homeNoDetectedLaunchers');
      const recentPanel = home.querySelector('#homeRecentPanel');
      const launchersPanel = home.querySelector('#homeLaunchersPanel');
      const recentTab = home.querySelector('[data-home-tab="recent"]');
      const launchersTab = home.querySelector('[data-home-tab="launchers"]');
      const refreshButton = home.querySelector('[data-home-source-refresh]');
      const firstRunOnboarding = home.querySelector('#homeFirstRunOnboarding');
      const recentSection = home.querySelector('#homeRecentSection');
      const favoritesSection = home.querySelector('#homeFavoritesSection');

      const launchersHelp = home.querySelector('#homeLaunchersHelp');
      const recentTitle = home.querySelector('#homeRecentTitle');
      const favoritesTitle = home.querySelector('#homeFavoritesTitle');
      if (recentTab) recentTab.textContent = t('sources.home.recentTitle');
      if (launchersTab) launchersTab.textContent = t('sources.home.launchersTitle');
      if (launchersHelp) launchersHelp.textContent = t('sources.home.launchersHelp');
      if (recentTitle) recentTitle.textContent = t('sources.home.recentSectionTitle');
      if (favoritesTitle) favoritesTitle.textContent = t('library.categories.favorites');
      const favoriteSortSelect = home.querySelector('[data-home-game-sort="favorites"]');
      if (favoriteSortSelect) favoriteSortSelect.innerHTML = sortOptions(homeFavoriteSort(), true);

      if (launcherList) launcherList.innerHTML = visibleDefinitions
        .map((definition) => launcherButtonHtml(definition, { firstDetection: !launcherDetectionReady }))
        .join('');
      if (otherLauncherList) {
        otherLauncherList.innerHTML = otherDefinitions
          .map(({ definition, userHidden }) => launcherButtonHtml(definition, { userHidden }))
          .join('');
        otherLauncherList.classList.toggle('hidden', !showOtherLaunchers);
      }
      const hasOtherLaunchers = otherDefinitions.length > 0;
      otherLaunchersSection?.classList.toggle('hidden', !hasOtherLaunchers);
      if (otherLaunchersToggle) {
        otherLaunchersToggle.textContent = t(showOtherLaunchers ? 'sources.home.hideOtherLaunchers' : 'sources.home.showOtherLaunchers', { count: otherDefinitions.length });
        otherLaunchersToggle.setAttribute('aria-expanded', String(showOtherLaunchers));
      }
      detectRow?.classList.toggle('hidden', launcherDetectionReady);
      if (detectButton) {
        const detecting = loading && loadingContext === 'detect';
        detectButton.innerHTML = `${detecting ? REFRESH_ICON : ''}<span>${escapeHtml(detecting ? t('sources.media.preparing') : t('sources.home.detectLaunchers'))}</span>`;
        detectButton.disabled = loading;
        detectButton.classList.toggle('is-loading', detecting);
      }
      const noLauncherDetected = launcherDetectionReady && detectedDefinitions.length === 0;
      noDetected?.classList.toggle('hidden', !noLauncherDetected);
      if (noDetected) noDetected.textContent = t('sources.home.noDetectedLaunchers');

      applyHomeTabState(activeHomeTab);
      if (refreshButton) {
        refreshButton.classList.toggle('is-loading', loading);
        refreshButton.disabled = loading;
        const label = refreshButton.querySelector('span');
        if (label) label.textContent = loading ? t('sources.media.preparing') : t('sources.refresh');
      }

      const currentData = getData() || {};
      const resolvedRecentCount = recentCount === null ? getHomeRecentGames('').length : Number(recentCount || 0);
      const resolvedFavoriteCount = favoriteCount === null ? getHomeFavoriteGames('').length : Number(favoriteCount || 0);
      const hasHomeContent = hasStartedHomeContent(currentData) || resolvedRecentCount > 0 || resolvedFavoriteCount > 0;
      if (firstRunOnboarding && !hasHomeContent) {
        firstRunOnboarding.innerHTML = window.WeeegusGameCard?.onboardingCardTemplate?.({ includeGuideButton: true }) || '';
        firstRunOnboarding.setAttribute('aria-label', t('onboarding.region'));
      }
      firstRunOnboarding?.classList.toggle('hidden', hasHomeContent);
      recentSection?.classList.toggle('hidden', !hasHomeContent);
      favoritesSection?.classList.toggle('hidden', !hasHomeContent);
      recentSection?.classList.toggle('is-empty', resolvedRecentCount === 0);
      favoritesSection?.classList.toggle('is-empty', resolvedFavoriteCount === 0);
      home.dataset.recentCount = String(resolvedRecentCount);
      home.dataset.favoriteCount = String(resolvedFavoriteCount);

      header?.classList.add('hidden');
      grid?.classList.add('hidden');
      empty?.classList.add('hidden');
      home.classList.remove('hidden');
    }

    function hideHome() {
      home?.classList.add('hidden');
      activeHomeTab = 'recent';
      applyHomeTabState(activeHomeTab);
    }

    function hiddenGamesForStore(storeId = '') {
      const normalizedStore = String(storeId || '').toLowerCase();
      return (scan.games || []).filter((item) => item.hidden && String(item.providerId || item.storeId || '').toLowerCase() === normalizedStore);
    }

    function renderSourceHeader(storeId = '', visibleCount = 0) {
      if (!header) return;
      const normalizedStore = normalizedStoreId(storeId);
      const hiddenCount = hiddenGamesForStore(normalizedStore).length;
      const busy = providerIsBusy(normalizedStore);
      header.innerHTML = `
        <p class="source-view-summary">${escapeHtml(t('sources.detectedSubtitle', { count: visibleCount, store: storeLabel(normalizedStore) }))}</p>
        <div class="source-page-actions">
          <label><span class="sr-only">${escapeHtml(t('sort.label'))}</span><select class="source-game-sort" data-source-game-sort="${escapeHtml(normalizedStore)}" aria-label="${escapeHtml(t('sort.label'))}">${sortOptions(sourceSort(normalizedStore), (scan.games || []).some((game) => normalizedStoreId(game.providerId || game.storeId) === normalizedStore && Number(game.lastUpdatedAt || 0) > 0), true)}</select></label>
          ${hiddenCount ? `<button class="ghost-button small" type="button" data-source-hidden-manager="${escapeHtml(normalizedStore)}">${escapeHtml(t('sources.hidden.manage', { count: hiddenCount }))}</button>` : ''}
          <button class="ghost-button small source-view-refresh${busy ? ' is-loading' : ''}" type="button" data-source-refresh-view="${escapeHtml(normalizedStore)}" ${busy ? 'disabled aria-disabled="true"' : ''}>${REFRESH_ICON}<span>${escapeHtml(busy ? t('sources.media.preparing') : t('sources.refresh'))}</span></button>
        </div>
      `;
      header.classList.remove('hidden');
    }

    function hideSourceHeader() {
      header?.classList.add('hidden');
    }

    function chooseCategory({ title = '', currentCategoryId = '', confirmKey = 'sources.addToWeeegus', preferFirstCategory = false } = {}) {
      return new Promise((resolve) => {
        const data = getData() || {};
        const categories = Array.isArray(data.categories) ? data.categories : [];
        const validCurrentCategoryId = categories.some((category) => category.id === currentCategoryId) ? currentCategoryId : '';
        const initialCategoryId = validCurrentCategoryId || (preferFirstCategory ? (categories[0]?.id || '') : '');
        const overlay = document.createElement('div');
        overlay.className = 'source-category-overlay';
        overlay.innerHTML = `
          <div class="source-category-dialog" role="dialog" aria-modal="true" aria-label="${escapeHtml(t('sources.category.title'))}">
            <p class="eyebrow">${escapeHtml(t('sources.category.kicker'))}</p>
            <h2>${escapeHtml(title)}</h2>
            <p>${escapeHtml(t('sources.category.help'))}</p>
            <select data-source-category-select aria-label="${escapeHtml(t('sources.category.title'))}">
              ${categories.map((category) => `<option value="${escapeHtml(category.id)}" ${category.id === initialCategoryId ? 'selected' : ''}>${escapeHtml(category.name)}</option>`).join('')}
              <option value="" ${initialCategoryId ? '' : 'selected'}>${escapeHtml(t('sources.category.none'))}</option>
            </select>
            <div class="source-category-actions"><button class="ghost-button" type="button" data-source-category-cancel>${escapeHtml(t('common.cancel'))}</button><button class="primary-button" type="button" data-source-category-confirm>${escapeHtml(t(confirmKey))}</button></div>
          </div>
        `;
        const onKeyDown = (event) => {
          if (event.key === 'Escape') close(null);
        };
        const close = (value = null) => {
          document.removeEventListener('keydown', onKeyDown, true);
          overlay.remove();
          resolve(value);
        };
        overlay.addEventListener('click', (event) => {
          if (event.target === overlay || event.target.closest('[data-source-category-cancel]')) close(null);
          if (event.target.closest('[data-source-category-confirm]')) close(overlay.querySelector('[data-source-category-select]')?.value || '');
        });
        document.addEventListener('keydown', onKeyDown, true);
        document.body.appendChild(overlay);
        overlay.querySelector('select')?.focus();
      });
    }

    function sourceGameIdentity(game = {}) {
      return String(game.key || `${normalizedStoreId(game.providerId || game.storeId)}:${game.externalId || game.launchTarget || game.title || ''}`).trim();
    }

    function showNewGamesDialog(storeId = '', games = []) {
      const sortedGames = Array.from(games || []).sort((a, b) => String(a.title || '').localeCompare(String(b.title || ''), undefined, { sensitivity: 'base', numeric: true }));
      if (!sortedGames.length) return Promise.resolve(false);
      return new Promise((resolve) => {
        const overlay = document.createElement('div');
        overlay.className = 'source-category-overlay source-new-games-overlay';
        overlay.innerHTML = `
          <div class="source-category-dialog source-new-games-dialog" role="dialog" aria-modal="true" aria-label="${escapeHtml(t('sources.refreshNewGames.title', { count: sortedGames.length }))}">
            <p class="eyebrow">${escapeHtml(storeLabel(storeId))}</p>
            <h2>${escapeHtml(t('sources.refreshNewGames.title', { count: sortedGames.length }))}</h2>
            <div class="source-new-games-list" role="list">
              ${sortedGames.map((game) => `<div class="source-new-game-row" role="listitem"><span class="home-launcher-icon">${storeIconHtml(storeId, { compact: true })}</span><strong>${escapeHtml(game.title || '')}</strong></div>`).join('')}
            </div>
            <p>${escapeHtml(t('sources.refreshNewGames.help'))}</p>
            <div class="source-category-actions">
              <button class="ghost-button" type="button" data-source-new-games-later>${escapeHtml(t('common.cancel'))}</button>
              <button class="primary-button" type="button" data-source-new-games-media>${escapeHtml(t('sources.refreshNewGames.mediaAction'))}</button>
            </div>
          </div>
        `;
        const close = (value = false) => {
          document.removeEventListener('keydown', onKeyDown, true);
          overlay.remove();
          resolve(Boolean(value));
        };
        const onKeyDown = (event) => {
          if (event.key === 'Escape') close(false);
        };
        overlay.addEventListener('click', (event) => {
          if (event.target === overlay || event.target.closest('[data-source-new-games-later]')) close(false);
          if (event.target.closest('[data-source-new-games-media]')) close(true);
        });
        document.addEventListener('keydown', onKeyDown, true);
        document.body.appendChild(overlay);
        overlay.querySelector('[data-source-new-games-media]')?.focus();
      });
    }

    async function refreshLauncherCategory(storeId = '') {
      const normalizedStore = normalizedStoreId(storeId);
      if (!normalizedStore || providerIsBusy(normalizedStore) || loading) return;
      const result = await refresh(true, [normalizedStore], { context: 'category', notify: false });
      if (!result) return;
      if (!result.newGames.length) {
        const detectedCount = (result.scan?.games || []).filter((game) => gameBelongsToStore(game, normalizedStore)).length;
        toast?.(t('sources.refreshNewGames.none', { store: storeLabel(normalizedStore) }), 'success');
        return;
      }
      const scrape = await showNewGamesDialog(normalizedStore, result.newGames);
      if (scrape) {
        await scrapeAllMedia(normalizedStore, { gameKeys: result.newGames.map(sourceGameIdentity).filter(Boolean) });
      }
    }

    async function refresh(force = true, providerIds = null, { context = 'scan', notify = true } = {}) {
      if (blockRealActionInPreview(t('sources.refresh'))) return null;
      if (loading) return null;
      const requestedProviders = Array.isArray(providerIds)
        ? providerIds.map(normalizedStoreId).filter(Boolean)
        : STORE_DEFINITIONS.filter((definition) => definition.supported === true).map((definition) => definition.id);
      if (!requestedProviders.length) {
        scan = await window.weegus.sources.cached();
        renderApp?.({ animateIntro: false });
        return { scan, newGames: [] };
      }
      const requestedSet = new Set(requestedProviders);
      const previousKeys = new Set((scan.games || [])
        .filter((game) => requestedSet.has(normalizedStoreId(game.providerId || game.storeId)))
        .map(sourceGameIdentity)
        .filter(Boolean));
      loading = true;
      loadingContext = String(context || 'scan');
      loadingProviderIds = requestedSet;
      renderApp?.({ animateIntro: false });
      try {
        scan = await window.weegus.sources.scan({ force, providerIds: requestedProviders });
        preloadAnimatedScanMedia();
        const newGames = (scan.games || [])
          .filter((game) => requestedSet.has(normalizedStoreId(game.providerId || game.storeId)))
          .filter((game) => !previousKeys.has(sourceGameIdentity(game)));
        renderApp?.({ animateIntro: false });
        if (force && notify) toast?.(t('sources.scanComplete', { count: (scan.games || []).length }), 'success');
        return { scan, newGames };
      } catch (error) {
        window.WeeegusRuntimeDiagnostics?.reportCaught?.('sources:refresh', error, {
          providerIds: requestedProviders,
          force: Boolean(force),
        }, 'error');
        try {
          scan = await window.weegus.sources.cached();
          preloadAnimatedScanMedia();
        } catch (_) { /* weeegus-benign: conserver le dernier rendu déjà présent. */ }
        toast?.(t('sources.scanError'), 'error');
        return null;
      } finally {
        loading = false;
        loadingContext = '';
        loadingProviderIds = new Set();
        renderApp?.({ animateIntro: false });
        window.setTimeout(() => { void ensurePrimaryCovers(false); }, 120);
      }
    }

    async function updateSourceSettings(patch = {}) {
      if (blockRealActionInPreview()) return getData() || {};
      const currentData = getData() || {};
      const current = sourcesSettings(currentData);
      const nextSources = {
        ...(currentData.settings?.sources || {}),
        ...current,
        ...patch,
      };
      const nextData = await window.weegus.data.updateSettings({ sources: nextSources });
      setData?.(nextData);
      renderApp?.({ animateIntro: false });
      return nextData;
    }

    // V0.4.217 — La bascule reste instantanée, mais elle ne modifie plus les
    // données persistantes. Mes launchers reste actif uniquement jusqu'à ce que
    // l'utilisateur quitte Home ; hideHome() restaure alors Accueil.
    async function selectHomeTab(tabId = 'recent') {
      const homeTab = tabId === 'launchers' ? 'launchers' : 'recent';
      if (activeHomeTab === homeTab) return;
      activeHomeTab = homeTab;
      applyHomeTabState(activeHomeTab);
    }

    async function removeRecentGame(recentKey = '') {
      const key = String(recentKey || '').trim();
      if (!key) return;
      if (blockRealActionInPreview()) return;
      try {
        const nextData = await window.weegus.recent.remove({ key });
        setData?.(nextData);
        renderApp?.({ animateIntro: false });
      } catch (_) {
        // Une suppression des récents ne doit jamais bloquer l'interface.
      }
    }

    async function setLauncherHidden(storeId = '', hidden = true) {
      if (blockRealActionInPreview()) return;
      const normalizedStore = String(storeId || '').trim().toLowerCase();
      if (!storeDefinition(normalizedStore) || !isStoreDetected(normalizedStore)) return;
      const current = sourcesSettings();
      const hiddenStores = new Set(current.hiddenStores);
      if (hidden) hiddenStores.add(normalizedStore);
      else hiddenStores.delete(normalizedStore);
      await updateSourceSettings({ hiddenStores: Array.from(hiddenStores) });
      toast?.(t(hidden ? 'sources.home.launcherHidden' : 'sources.home.launcherRestored', { store: storeLabel(normalizedStore) }), hidden ? 'warning' : 'success');
    }

    async function locateRecompLauncher() {
      if (blockRealActionInPreview()) return;
      try {
        const choice = await window.weegus.sources.locateRecompLauncher();
        if (choice?.cancelled || !choice?.path) return;
        await updateSourceSettings({ recompLauncherPath: String(choice.path) });
        const result = await refresh(true, ['recomplauncher'], { context: 'detect', notify: false });
        if (result) toast?.(recompUiText('found'), 'success');
      } catch (error) {
        window.WeeegusRuntimeDiagnostics?.reportCaught?.('sources:locate-recomp', error, {}, 'warn');
        toast?.(recompUiText('notFound'), 'error');
      }
    }

    async function toggleStore(storeId = '') {
      if (blockRealActionInPreview()) return;
      const normalizedStore = normalizedStoreId(storeId);
      const definition = storeDefinition(normalizedStore);
      const provider = providerFor(scan, normalizedStore) || {};
      const supported = definition?.supported === true || provider.available === true;
      if (!definition || !supported) {
        toast?.(t('sources.plannedToast', { store: definition ? storeLabel(definition.id) : storeLabel(normalizedStore) }), 'warning');
        return;
      }
      if (loading || pendingLauncherActions.has(normalizedStore)) return;
      const current = sourcesSettings();
      const enabled = new Set(current.enabledStores);
      const activating = !enabled.has(normalizedStore);
      if (activating) enabled.add(normalizedStore);
      else enabled.delete(normalizedStore);
      const order = current.storeOrder.includes(normalizedStore) ? current.storeOrder : [...current.storeOrder, normalizedStore];
      pendingLauncherActions.add(normalizedStore);
      renderApp?.({ animateIntro: false });
      try {
        await updateSourceSettings({ enabledStores: Array.from(enabled), storeOrder: order });
        if (activating) {
          await refresh(true, [normalizedStore], { context: 'activate', notify: false });
          onHomeContentAvailable?.();
        }
        toast?.(t(activating ? 'sources.home.activated' : 'sources.home.deactivated', { store: storeLabel(normalizedStore) }), activating ? 'success' : 'warning');
      } catch (error) {
        window.WeeegusRuntimeDiagnostics?.reportCaught?.('sources:toggle-store', error, { storeId: normalizedStore, activating }, 'error');
        toast?.(t('sources.scanError'), 'error');
      } finally {
        pendingLauncherActions.delete(normalizedStore);
        renderApp?.({ animateIntro: false });
      }
    }

    async function reorderStores(categoryIds = []) {
      if (blockRealActionInPreview()) return;
      const current = sourcesSettings();
      const requested = categoryIds.map(sourceIdFromCategory).filter(Boolean);
      const enabled = current.enabledStores;
      if (requested.length !== enabled.length || enabled.some((id) => !requested.includes(id))) return;
      const fullOrder = [...requested, ...current.storeOrder.filter((id) => !requested.includes(id))];
      await updateSourceSettings({ storeOrder: fullOrder });
      toast?.(t('sources.categoryOrderSaved'), 'success');
    }

    async function launchSourceGame(game = {}, event) {
      if (!game?.sourceKey) return;
      if (blockRealActionInPreview(t('library.action.launchGame'))) return;
      const libraryGameId = String(game.libraryGameId || '').trim();
      const libraryExists = Boolean(libraryGameId)
        && (getData()?.games || []).some((entry) => String(entry?.id || '') === libraryGameId);
      if (libraryExists) {
        await launchLibraryGame?.(libraryGameId, event);
        renderApp?.({ animateIntro: false });
        return;
      }
      try {
        const result = await window.weegus.sources.launch(game.sourceKey);
        if (result?.cancelled) return;
        if (result?.data) setData?.(result.data);
        toast?.(t('library.launch.starting', { title: game.title }), 'success');
        renderApp?.({ animateIntro: false });
      } catch (error) {
        // V0.5.9 — afficher l'erreur réelle renvoyée par le backend et libérer le
        // verrou de la carte pour permettre un nouvel essai immédiat.
        const lockKey = String(game.launchLockKey || `source:${game.sourceKey}`).trim();
        if (lockKey) window.WeeegusLaunchGuard?.release?.(lockKey);
        toast?.(localizedErrorMessage(error, 'library.launch.error') || t('library.launch.error'), 'error');
      }
    }

    // V0.4.154 — Un jeu détecté par un launcher, une fois ajouté dans une
    // catégorie Weeegus, déclenchait ici un gel de deux à trois secondes à
    // chaque favori. La cause : cette fonction comparait CHAQUE jeu détecté à
    // TOUTE la bibliothèque (libraryGameFor rouvrant un .find() complet dans
    // data.games pour chaque élément de scan.games), soit un coût qui grandit
    // au carré avec la taille de la bibliothèque et du scan. Les jeux
    // uniquement affichés dans une page launcher (jamais ajoutés à Weeegus)
    // n'empruntaient jamais ce chemin, ce qui explique qu'ils restaient
    // fluides.
    //
    // Le dernier scan connu porte déjà `libraryGameId` pour chaque jeu
    // détecté : Main l'a calculé une seule fois lors du dernier scan/cached().
    // Comparer directement cet identifiant transforme la recherche en un
    // simple parcours du scan, sans jamais rouvrir la bibliothèque.
    function findSourceItemForLibraryGame(gameId = '', data = getData()) {
      const games = Array.isArray(scan.games) ? scan.games : [];
      const fastMatch = games.find((item) => item.libraryGameId === gameId) || null;
      if (fastMatch) return fastMatch;

      // Repli rare : le dernier scan connu ne porte pas encore ce lien (jeu
      // tout juste ajouté depuis le dernier scan/cached()). On calcule
      // l'identité UNE fois à partir du jeu ciblé, puis on parcourt le scan
      // une seule fois — jamais de boucle imbriquée sur toute la bibliothèque.
      const libraryGame = (Array.isArray(data?.games) ? data.games : []).find((game) => game.id === gameId) || null;
      if (!libraryGame) return null;
      const source = libraryGame.source && typeof libraryGame.source === 'object' ? libraryGame.source : {};
      const providerId = String(source.providerId || '').trim().toLowerCase();
      const externalId = String(source.externalId || '').trim();
      const launchTarget = normalizeComparableValue(source.launchTarget || libraryGame.launch?.target);
      const installPath = normalizeComparableValue(source.installPath || libraryGame.launch?.cwd);
      if (!externalId && !launchTarget && !installPath) return null;

      return games.find((item) => {
        const itemProviderId = String(item.providerId || '').trim().toLowerCase();
        const itemExternalId = String(item.externalId || '').trim();
        if (externalId && itemExternalId === externalId && itemProviderId === providerId) return true;
        if (launchTarget && normalizeComparableValue(item.launchTarget) === launchTarget) return true;
        if (installPath && normalizeComparableValue(item.installPath) === installPath) return true;
        return false;
      }) || null;
    }

    async function syncLibraryFavorite(gameId = '', favorite = false) {
      const normalizedGameId = String(gameId || '').trim();
      if (!normalizedGameId) return false;
      const data = getData() || {};
      const sourceItem = findSourceItemForLibraryGame(normalizedGameId, data);
      if (!sourceItem?.key) return false;
      const nextFavorite = Boolean(favorite);
      if (Boolean(sourceItem.sourceFavorite) === nextFavorite) return true;
      scan = await window.weegus.sources.favorite(sourceItem.key);
      return true;
    }

    // V0.4.154 — Le favori d'un jeu launcher n'avait aucun retour optimiste : le
    // cœur n'était repeint qu'après la fin de toute la chaîne IPC, puis un rendu
    // GLOBAL complet était relancé (thème, catégories, grille entière). Pour un
    // jeu également présent dans une catégorie Weeegus, cette chaîne compte en
    // plus un second aller-retour IPC, d'où un lag plus visible sur ces jeux.
    //
    // ATTENTION — contrat critique : `scan` est la vérité renvoyée par le Main et
    // sert de référence pour décider s'il faut appeler `sources.favorite()`, qui
    // BASCULE l'état côté launcher. Écrire un état optimiste dans `scan` rendrait
    // cette comparaison toujours vraie et l'IPC ne serait jamais émis : le cœur
    // s'allumerait sans que rien ne soit enregistré. Le feedback optimiste ne
    // doit donc toucher que la carte affichée et l'objet d'affichage, jamais
    // `scan`.
    function applyDisplayFavorite(game = {}, nextFavorite = false) {
      if (game && typeof game === 'object') game.favorite = Boolean(nextFavorite);
    }

    async function toggleSourceFavorite(game = {}, event) {
      if (!game?.sourceKey) return;
      if (isSettingsLivePreview()) {
        if (!previewFavoriteOriginals.has(String(game.sourceKey))) {
          previewFavoriteOriginals.set(String(game.sourceKey), { game, favorite: Boolean(game.favorite) });
        }
        const nextFavorite = !Boolean(game.favorite);
        applyDisplayFavorite(game, nextFavorite);
        onFavoriteOptimistic?.(game.id, nextFavorite, { feedback: true });
        return;
      }
      const sourceKey = String(game.sourceKey);
      if (pendingSourceFavorites.has(sourceKey)) return;
      pendingSourceFavorites.add(sourceKey);

      const previousFavorite = Boolean(game.favorite);
      const nextFavorite = !previousFavorite;

      // Feedback immédiat : carte et objet d'affichage seulement.
      applyDisplayFavorite(game, nextFavorite);
      onFavoriteOptimistic?.(game.id, nextFavorite, { feedback: true });

      const rollback = () => {
        applyDisplayFavorite(game, previousFavorite);
        onFavoriteOptimistic?.(game.id, previousFavorite, { feedback: false, rollback: true });
      };

      try {
        if (game.libraryGameId) {
          let librarySaved = true;
          if (typeof setLibraryFavorite === 'function') {
            librarySaved = await setLibraryFavorite(game.libraryGameId, nextFavorite, event);
          } else if (typeof toggleLibraryFavorite === 'function') {
            await toggleLibraryFavorite(game.libraryGameId, event);
          }
          if (librarySaved === false) {
            rollback();
            return;
          }
        }

        // `setLibraryFavorite` a pu resynchroniser le launcher via
        // `syncLibraryFavorite()`, qui remplace alors `scan` par la réponse du
        // Main. On relit donc l'état réellement enregistré avant de décider.
        const currentSource = (scan.games || []).find((item) => item.key === sourceKey) || null;
        const persistedFavorite = currentSource ? Boolean(currentSource.sourceFavorite) : null;

        if (persistedFavorite === null || persistedFavorite !== nextFavorite) {
          scan = await window.weegus.sources.favorite(sourceKey);
        } else if (!game.libraryGameId) {
          scan = await window.weegus.sources.cached();
        }

        // Le contenu de la page launcher ouverte ne change pas : seules les vues
        // réellement pilotées par les favoris sont reconstruites.
        onSourceFavoriteSettled?.(game.id);
      } catch (_) {
        rollback();
        toast?.(t('library.favorite.error'), 'error');
      } finally {
        pendingSourceFavorites.delete(sourceKey);
      }
    }

    async function addToWeeegus(game = {}) {
      if (!game?.sourceKey || game.libraryGameId) return;
      if (blockRealActionInPreview()) return;
      const categoryId = await chooseCategory({ title: game.title, confirmKey: 'sources.addToWeeegus', preferFirstCategory: true });
      if (categoryId === null) return;
      try {
        const survivalBefore = survival?.snapshot?.();
        const result = await window.weegus.sources.add(game.sourceKey, categoryId);
        if (result?.data) setData?.(result.data);
        if (result?.sources) scan = result.sources;
        toast?.(t('sources.added', { title: game.title }), 'success');
        onHomeContentAvailable?.();
        renderApp?.({ animateIntro: false });
        survival?.showStateChangeFeedback?.(survivalBefore, t('survival.event.gameAdded'));
      } catch (_) {
        toast?.(t('sources.addError'), 'error');
      }
    }

    async function changeCategory(game = {}) {
      if (!game?.libraryGameId) return;
      if (blockRealActionInPreview()) return;
      const data = getData() || {};
      const libraryGame = (data.games || []).find((entry) => entry.id === game.libraryGameId);
      if (!libraryGame) return;
      const categoryId = await chooseCategory({ title: libraryGame.title, currentCategoryId: libraryGame.categoryId || '', confirmKey: 'sources.saveCategory' });
      if (categoryId === null) return;
      try {
        setData?.(await window.weegus.game.update(libraryGame.id, { categoryId }));
        scan = await window.weegus.sources.cached();
        toast?.(t('sources.categorySaved'), 'success');
        renderApp?.({ animateIntro: false });
      } catch (_) {
        toast?.(t('sources.categoryError'), 'error');
      }
    }

    async function removeFromWeeegus(game = {}) {
      if (!game?.libraryGameId) return;
      if (blockRealActionInPreview()) return;
      const data = getData() || {};
      const libraryGame = (data.games || []).find((entry) => entry.id === game.libraryGameId);
      if (!libraryGame) return;
      if (window.weegus.game.removeWithOptions) {
        try {
          const result = await window.weegus.game.removeWithOptions(libraryGame.id);
          if (result?.cancelled) return;
          setData?.(result.data); scan = await window.weegus.sources.cached();
          toast?.(t('sources.removed', { title: libraryGame.title }), 'success');
          renderApp?.({ animateIntro: false });
        } catch (error) { toast?.(error.message || t('library.delete.error'), 'error'); }
        return;
      }
      const accepted = await window.WeeegusConfirmDialog?.ask?.({
        kicker: t('sources.remove.kicker'),
        title: t('sources.remove.title'),
        message: t('sources.remove.message', { title: libraryGame.title }),
        detail: t('sources.remove.detail'),
        confirmLabel: t('sources.remove.confirm'),
        cancelLabel: t('common.cancel'),
        danger: true,
        icon: 'reset',
      });
      if (!accepted) return;
      try {
        setData?.(await window.weegus.game.delete(libraryGame.id));
        scan = await window.weegus.sources.cached();
        toast?.(t('sources.removed', { title: libraryGame.title }), 'success');
        renderApp?.({ animateIntro: false });
      } catch (_) {
        toast?.(t('library.delete.error'), 'error');
      }
    }

    function linkedSourceId(game = {}) {
      const sourceProviderId = String(game?.source?.providerId || game?.providerId || '').trim().toLowerCase();
      const sourceStoreId = String(game?.source?.storeId || game?.sourceStoreId || game?.storeId || '').trim().toLowerCase();
      const target = String(game?.source?.launchTarget || game?.launch?.target || game?.launchTarget || '').trim().toLowerCase();
      if (sourceProviderId) return sourceProviderId;
      if (sourceStoreId) return sourceStoreId;
      if (target.startsWith('steam://')) return 'steam';
      if (target.startsWith('heroic://')) return 'heroic';
      if (target.startsWith('com.epicgames.launcher://') || target.startsWith('epicgameslauncher://')) return 'epic';
      if (target.startsWith('goggalaxy://')) return 'gog';
      if (target.startsWith('amazon-games://')) return 'amazon';
      if (target.startsWith('msgamelaunch://') || target.startsWith('ms-xbl') || target.startsWith('xbox:') || target.startsWith('shell:appsfolder')) return 'xbox';
      return '';
    }

    function replaceSteamWord(text = '', replacement = '') {
      const label = String(replacement || 'Steam').trim() || 'Steam';
      return String(text || '').replace(/Steam/gi, label);
    }

    function linkedSourceLabel(game = {}) {
      const sourceId = linkedSourceId(game);
      return storeLabel(sourceId || 'steam');
    }

    function chooseLinkedHideAction(game = {}) {
      const sourceName = linkedSourceLabel(game);
      return new Promise((resolve) => {
        const overlay = document.createElement('div');
        overlay.className = 'source-category-overlay source-hide-linked-overlay';
        overlay.innerHTML = `
          <div class="source-category-dialog source-hide-linked-dialog" role="dialog" aria-modal="true" aria-label="${escapeHtml(replaceSteamWord(t('sources.hidden.linked.title'), sourceName))}">
            <p class="eyebrow">${escapeHtml(sourceName)} × Weeegus</p>
            <h2>${escapeHtml(replaceSteamWord(t('sources.hidden.linked.title'), sourceName))}</h2>
            <strong>${escapeHtml(t('sources.hidden.linked.message', { title: game.title || '' }))}</strong>
            <p>${escapeHtml(replaceSteamWord(t('sources.hidden.linked.detail'), sourceName))}</p>
            <div class="source-category-actions source-hide-linked-actions" style="grid-template-columns:repeat(2,minmax(0,1fr))">
              <button class="ghost-button" style="white-space:normal" type="button" data-hide-linked-keep>${escapeHtml(replaceSteamWord(t('sources.hidden.linked.keep'), sourceName))}</button>
              <button class="ghost-button danger" style="white-space:normal" type="button" data-hide-linked-remove>${escapeHtml(t('sources.hidden.linked.remove'))}</button>
              <span aria-hidden="true"></span>
              <button class="ghost-button" style="justify-self:end" type="button" data-hide-linked-cancel>${escapeHtml(t('common.cancel'))}</button>
            </div>
          </div>`;
        let settled = false;
        const finish = (value) => {
          if (settled) return;
          settled = true;
          document.removeEventListener('keydown', onKeyDown, true);
          overlay.remove();
          resolve(value);
        };
        const onKeyDown = (event) => {
          if (event.key !== 'Escape') return;
          event.preventDefault();
          finish('cancel');
        };
        overlay.addEventListener('click', (event) => {
          if (event.target === overlay || event.target.closest('[data-hide-linked-cancel]')) finish('cancel');
          else if (event.target.closest('[data-hide-linked-keep]')) finish('keep');
          else if (event.target.closest('[data-hide-linked-remove]')) finish('remove');
        });
        document.addEventListener('keydown', onKeyDown, true);
        document.body.appendChild(overlay);
        overlay.querySelector('[data-hide-linked-keep]')?.focus?.({ preventScroll: true });
      });
    }

    async function hideGame(game = {}) {
      if (!game?.sourceKey) return;
      if (blockRealActionInPreview()) return;
      let linkedAction = 'keep';
      if (game.libraryGameId) {
        linkedAction = await chooseLinkedHideAction(game);
        if (linkedAction === 'cancel') return;
      }
      try {
        scan = await window.weegus.sources.hide(game.sourceKey, true);
        if (linkedAction === 'remove' && game.libraryGameId) {
          setData?.(await window.weegus.game.delete(game.libraryGameId));
          scan = await window.weegus.sources.cached();
        }
        const successKey = linkedAction === 'remove' ? 'sources.hidden.linked.removedSuccess' : 'sources.hidden.success';
        const successMessage = linkedAction === 'remove'
          ? replaceSteamWord(t(successKey, { title: game.title }), linkedSourceLabel(game))
          : t(successKey, { title: game.title });
        toast?.(successMessage, 'success');
        renderApp?.({ animateIntro: false });
      } catch (_) {
        toast?.(t('sources.hidden.error'), 'error');
      }
    }

    async function restoreGame(sourceKey = '') {
      if (blockRealActionInPreview()) return;
      try {
        scan = await window.weegus.sources.hide(sourceKey, false);
        renderApp?.({ animateIntro: false });
      } catch (_) {
        toast?.(t('sources.hidden.error'), 'error');
      }
    }

    function folderCandidates(game = {}) {
      return window.WeeegusLaunchTargets?.folderCandidates?.(game) || [];
    }

    function canOpenFolder(game = {}) {
      return folderCandidates(game).length > 0;
    }

    async function openFolder(game = {}) {
      if (blockRealActionInPreview(t('library.menu.openFolder'))) return;
      for (const folder of folderCandidates(game)) {
        try {
          if (await window.weegus.shell.showItem(folder)) return;
        } catch (error) {
          window.WeeegusRuntimeDiagnostics?.reportCaught?.('sources:open-folder', error, { folder, gameId: game?.id || '' }, 'warn');
        }
      }
      toast?.(t('library.folder.error'), 'error');
    }

    function showGameMenu(gameId = '', anchorElement, event) {
      const game = getDisplayGame(gameId);
      if (!game) return;
      const x = event?.clientX || anchorElement?.getBoundingClientRect?.().left || 0;
      const y = event?.clientY || anchorElement?.getBoundingClientRect?.().top || 0;
      const items = [
        { id: 'edit', icon: '✎', label: t('library.menu.edit'), command: () => game.libraryGameId ? editLibraryGame?.(game.libraryGameId) : editSourceGame?.(game) },
      ];
      if (game.libraryGameId) {
        items.push(
          { id: 'category', icon: '▦', label: t('sources.changeCategory'), command: () => changeCategory(game) },
          { id: 'remove-weegus', storageGame: game.libraryGameId, icon: '−', label: t('sources.remove.confirm'), kind: 'warning', command: () => removeFromWeeegus(game) },
        );
      } else {
        items.push({ id: 'add-weegus', icon: '+', label: t('sources.addToWeeegus'), kind: 'success', command: () => addToWeeegus(game) });
      }
      const libraryGame = game.libraryGameId ? (getData()?.games || []).find((entry) => entry.id === game.libraryGameId) : null;
      // « Toujours lancer en administrateur » est réservé à Windows ; inutile sous Linux.
      if (!IS_LINUX && libraryGame && /\.exe$/i.test(String(libraryGame.launch?.target || '').replace(/^"|"$/g, ''))) {
        items.push({ id: 'admin', icon: libraryGame.launch?.runAsAdmin ? '✓' : '♢',
          label: t('sources.menu.alwaysAdmin'),
          command: async () => {
            if (blockRealActionInPreview()) return;
            try { setData?.(await window.weegus.game.update(libraryGame.id, { launch: { runAsAdmin: !libraryGame.launch?.runAsAdmin } })); }
            catch (error) { toast?.(error.message, 'error'); }
          },
        });
      }
      if (canOpenFolder(game)) {
        items.push({ id: 'folder', icon: '📁', label: t('library.menu.openFolder'), kind: 'warning', command: () => openFolder(game) });
      }
      items.push(
        { separator: true },
        { id: 'hide', storageGame: game.libraryGameId ? null : game, icon: '◌', label: t('sources.hidden.action'), kind: 'danger', command: () => hideGame(game) },
      );
      window.WeeegusContextMenu?.show({ x, y, width: 240, items });
    }

    function showHiddenManager(storeId = '') {
      const hidden = hiddenGamesForStore(storeId);
      const overlay = document.createElement('div');
      overlay.className = 'source-category-overlay';
      overlay.innerHTML = `
        <div class="source-category-dialog source-hidden-dialog" role="dialog" aria-modal="true" aria-label="${escapeHtml(t('sources.hidden.title'))}">
          <p class="eyebrow">${escapeHtml(storeLabel(storeId))}</p>
          <h2>${escapeHtml(t('sources.hidden.title'))}</h2>
          <p>${escapeHtml(t('sources.hidden.help'))}</p>
          <div class="source-hidden-list">
            ${hidden.map((item) => `<div class="source-hidden-row"><strong>${escapeHtml(item.title)}</strong><button class="ghost-button small" type="button" data-source-restore="${escapeHtml(item.key)}">${escapeHtml(t('sources.hidden.restore'))}</button></div>`).join('') || `<p>${escapeHtml(t('sources.hidden.empty'))}</p>`}
          </div>
          <div class="source-category-actions"><button class="primary-button" type="button" data-source-hidden-close>${escapeHtml(t('common.close'))}</button></div>
        </div>
      `;
      const close = () => overlay.remove();
      overlay.addEventListener('click', async (event) => {
        if (event.target === overlay || event.target.closest('[data-source-hidden-close]')) close();
        const restore = event.target.closest('[data-source-restore]');
        if (restore) {
          await restoreGame(restore.dataset.sourceRestore || '');
          close();
        }
      });
      document.body.appendChild(overlay);
    }

    function bindHome() {
      if (!home || homeBound) return;
      ensureHomeStructure();
      homeBound = true;
      home.addEventListener('change', (event) => {
        const select = event.target?.closest?.('[data-home-game-sort="favorites"]');
        if (!select) return;
        const nextSort = ['az', 'newest', 'oldest'].includes(select.value) ? select.value : 'az';
        if (isSettingsLivePreview()) previewFavoriteSort = nextSort;
        else {
          favoriteSort = nextSort;
          window.localStorage?.setItem?.('weegus.sort.home.favorites.v1', favoriteSort);
        }
        renderApp?.({ animateIntro: false });
      });
      home.addEventListener('click', (event) => {
        const restartGuideButton = event.target.closest('[data-home-restart-guided-tour]');
        if (restartGuideButton) {
          event.preventDefault();
          if (blockRealActionInPreview()) return;
          onRestartGuidedTour?.();
          return;
        }
        if (event.target.closest('[data-home-detect-launchers]')) {
          void refresh(true, null, { context: 'detect' });
          return;
        }
        if (event.target.closest('[data-home-other-launchers-toggle]')) {
          showOtherLaunchers = !showOtherLaunchers;
          renderHome();
          return;
        }
        const hideLauncherButton = event.target.closest('[data-home-launcher-hide]');
        if (hideLauncherButton) {
          void setLauncherHidden(hideLauncherButton.dataset.homeLauncherHide || '', true);
          return;
        }
        const restoreLauncherButton = event.target.closest('[data-home-launcher-restore]');
        if (restoreLauncherButton) {
          void setLauncherHidden(restoreLauncherButton.dataset.homeLauncherRestore || '', false);
          return;
        }
        if (event.target.closest('[data-home-launcher-locate]')) {
          void locateRecompLauncher();
          return;
        }
        const discoverLauncherButton = event.target.closest('[data-home-launcher-discover]');
        if (discoverLauncherButton) {
          event.preventDefault();
          if (blockRealActionInPreview()) return;
          const storeId = normalizedStoreId(discoverLauncherButton.dataset.homeLauncherDiscover);
          const website = STORE_DISCOVERY_URLS[storeId];
          if (!website || isStoreDetected(storeId) || !hasCompletedLauncherDetection(scan)) return;
          void window.weegus.shell.openExternal(website).catch((error) => {
            window.WeeegusRuntimeDiagnostics?.reportCaught?.('sources:discover-launcher', error, { storeId }, 'warn');
            toast?.(t('sources.scanError'), 'warning');
          });
          return;
        }
        const media = event.target.closest('[data-home-launcher-media]');
        if (media) {
          scrapeAllMedia(media.dataset.homeLauncherMedia || '');
          return;
        }
        const launcher = event.target.closest('[data-home-launcher]');
        if (launcher) {
          toggleStore(launcher.dataset.homeLauncher || '');
          return;
        }
        if (event.target.closest('[data-home-source-refresh]')) {
          void refresh(true, null, { context: 'detect' });
          return;
        }
        const tab = event.target.closest('[data-home-tab]');
        if (tab) {
          void selectHomeTab(tab.dataset.homeTab || 'recent');
          return;
        }
      });
      if ('ResizeObserver' in window) {
        resizeObserver = new ResizeObserver(() => {
          window.clearTimeout(resizeTimer);
          resizeTimer = window.setTimeout(() => {
            const previousCount = recentCardCount;
            calculateRecentCount();
            if (previousCount !== recentCardCount && !home.classList.contains('hidden')) renderApp?.({ animateIntro: false });
          }, 90);
        });
        resizeObserver.observe(home);
      } else {
        window.addEventListener('resize', () => {
          window.clearTimeout(resizeTimer);
          resizeTimer = window.setTimeout(() => {
            if (!home.classList.contains('hidden')) renderApp?.({ animateIntro: false });
          }, 90);
        });
      }
    }

    function bindHeader() {
      if (!header || headerBound) return;
      headerBound = true;
      header.addEventListener('change', (event) => {
        const select = event.target?.closest?.('[data-source-game-sort]');
        if (!select) return;
        const mode = ['az', 'newest', 'oldest'].includes(select.value) ? select.value : 'az';
        saveSourceSort(select.dataset.sourceGameSort || '', mode);
        renderApp?.({ animateIntro: false });
      });
      header.addEventListener('click', (event) => {
        const refreshButton = event.target.closest('[data-source-refresh-view]');
        if (refreshButton) void refreshLauncherCategory(refreshButton.dataset.sourceRefreshView || '');
        const hiddenManager = event.target.closest('[data-source-hidden-manager]');
        if (hiddenManager) showHiddenManager(hiddenManager.dataset.sourceHiddenManager || '');
      });
    }

    async function showMediaCleanupManager() {
      let stores = [];
      try {
        stores = await window.weegus.sources.mediaStores();
      } catch (error) {
        window.WeeegusRuntimeDiagnostics?.reportCaught?.('sources:media-stores', error, {}, 'warn');
      }
      if (!stores.length) {
        toast?.(t('sources.media.cleanup.empty'), 'warning');
        return;
      }
      const overlay = document.createElement('div');
      overlay.className = 'source-category-overlay';
      overlay.innerHTML = `
        <div class="source-category-dialog source-media-cleanup-dialog" role="dialog" aria-modal="true" aria-label="${escapeHtml(t('sources.media.cleanup.title'))}">
          <p class="eyebrow">${escapeHtml(t('settings.artworks.heading'))}</p>
          <h2>${escapeHtml(t('sources.media.cleanup.title'))}</h2>
          <p>${escapeHtml(t('sources.media.cleanup.help'))}</p>
          <div class="source-media-cleanup-list">
            ${stores.map((entry, index) => `
              <label class="source-media-cleanup-choice">
                <input type="radio" name="source-media-cleanup-store" value="${escapeHtml(entry.storeId)}" ${index === 0 ? 'checked' : ''} />
                <span class="home-launcher-icon">${storeIconHtml(entry.storeId)}</span>
                <span><strong>${escapeHtml(storeLabel(entry.storeId))}</strong><small>${escapeHtml(t('sources.media.cleanup.count', { games: entry.gameCount, media: entry.mediaCount }))}</small></span>
              </label>
            `).join('')}
          </div>
          <div class="source-category-actions"><button class="ghost-button" type="button" data-source-media-cleanup-cancel>${escapeHtml(t('common.cancel'))}</button><button class="ghost-button danger" type="button" data-source-media-cleanup-confirm>${escapeHtml(t('sources.media.cleanup.action'))}</button></div>
        </div>
      `;
      const close = () => overlay.remove();
      overlay.addEventListener('click', async (event) => {
        if (event.target === overlay || event.target.closest('[data-source-media-cleanup-cancel]')) {
          close();
          return;
        }
        if (!event.target.closest('[data-source-media-cleanup-confirm]')) return;
        const storeId = overlay.querySelector('input[name="source-media-cleanup-store"]:checked')?.value || '';
        if (!storeId) return;
        const accepted = await window.WeeegusConfirmDialog?.ask?.({
          kicker: storeLabel(storeId),
          title: t('sources.media.cleanup.confirmTitle'),
          message: t('sources.media.cleanup.confirmMessage', { store: storeLabel(storeId) }),
          detail: t('sources.media.cleanup.confirmDetail'),
          confirmLabel: t('sources.media.cleanup.action'),
          cancelLabel: t('common.cancel'),
          danger: true,
          icon: 'reset',
        });
        if (!accepted) return;
        try {
          const result = await window.weegus.sources.deleteMedia(storeId);
          if (result?.sources) scan = result.sources;
          close();
          renderApp?.({ animateIntro: false });
          toast?.(t('sources.media.cleanup.done', { store: storeLabel(storeId) }), 'success');
        } catch (_) {
          toast?.(t('sources.media.cleanup.error'), 'error');
        }
      });
      document.body.appendChild(overlay);
    }

    async function initialize() {
      ensureHomeStructure();
      bindHome();
      bindHeader();
      try {
        scan = await window.weegus.sources.cached();
        preloadAnimatedScanMedia();
      } catch (error) {
        window.WeeegusRuntimeDiagnostics?.reportCaught?.('sources:initial-cache', error, {}, 'warn');
      }
      // Aucun scan automatique au démarrage : le cache portable est affiché
      // immédiatement. Un provider est rescanné à son activation ou via Actualiser.
    }

    function refreshTranslations() {
      renderApp?.({ animateIntro: false });
    }

    return {
      initialize,
      refresh,
      refreshTranslations,
      renderHome,
      hideHome,
      renderSourceHeader,
      hideSourceHeader,
      getSourceCategories,
      getSourceGames,
      getAllSourceGames,
      getSourceSearchCount,
      hasActivatedLaunchers,
      hasStartedHomeContent,
      getFavoriteSourceGames,
      getHomeRecentGames,
      getHomeFavoriteGames,
      removeRecentGame,
      calculateRecentCount,
      refreshHomeLayout: () => { calculateRecentCount(); renderApp?.({ animateIntro: false }); },
      clearDisplayGames,
      getDisplayGame,
      getScan: () => scan,
      replaceScan: (nextScan) => { if (nextScan) scan = nextScan; },
      resetLivePreviewState,
      showMediaCleanupManager,
      isHomeCategory,
      isSourceCategory,
      sourceIdFromCategory,
      toggleSourceFavorite,
      syncLibraryFavorite,
      launchSourceGame,
      showGameMenu,
      reorderStores,
      sourcesSettings,
      homeCategory: (data = getData?.()) => {
        const settings = data?.settings?.categories || {};
        const color = /^#[0-9a-f]{6}$/i.test(String(settings.colors?.home || '').trim())
          ? String(settings.colors.home).trim()
          : (/^#[0-9a-f]{6}$/i.test(String(settings.globalColor || '').trim()) ? String(settings.globalColor).trim() : '#6c63ff');
        const iconId = String(settings.homeIcon || 'home').trim().toLowerCase();
        return { id: 'home', name: t('sources.home'), nameKey: 'sources.home', color, iconHtml: homeIconHtml(iconId), kind: 'home' };
      },
    };
  }

  window.WeeegusSourceRail = { create, sourceCategoryId, sourceIdFromCategory };
}());
