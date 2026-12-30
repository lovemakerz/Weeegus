(function () {
  'use strict';

  const catalog = window.WeeegusRadioCatalog || { GENRES: [], STATIONS: [] };
  const settingsPolicy = window.WeeegusRadioSettingsPolicy;
  if (!settingsPolicy) throw new Error('WeeegusRadioSettingsPolicy indisponible avant RadioPlayer.');
  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => Array.from(document.querySelectorAll(selector));
  const baseText = {
    colorTitle: 'Color', colorClassic: 'Classic', colorCustom: 'Custom', colorRainbow: 'Rainbow', colorAurora: 'Aurora', colorPlasma: 'Plasma', colorOcean: 'Ocean', colorSunset: 'Sunset', colorPicker: 'Color palette', colorReset: 'Return to classic color', visualizerTitle: 'Weeegus Music customization', visualizerHelp: 'The visualizer and floating controls use independent colors.', visualizerAudioTitle: 'Audio visualizer', visualizerStyleTitle: 'Style', visualizerColorTitle: 'Color', controlsColorTitle: 'Floating controls', controlsColorHelp: 'The color applies to the buttons and their frame, independently from the visualizer.', visualizerCenter: 'Center', visualizerAsymmetric: 'Asymmetric', visualizerWave: 'Wave', visualizerMirror: 'Mirror', visualizerPulse: 'Pulse', stopped: 'Stopped',
    stations: 'Stations', favorites: 'Favorites', mine: 'My radios', history: 'History', all: 'All styles', search: 'Search for a station', add: 'Add a radio', ready: 'Ready', choose: 'Choose a station', loading: 'Connecting…', playing: 'Live', paused: 'Paused', error: 'Station unavailable', retry: 'Retry', empty: 'No station matches this view.', testOk: 'The stream is available.', saved: 'Radio saved.', removed: 'Radio removed.', sleep: 'Timer', sleepOff: 'Timer off', audioSectionTitle: 'Audio and radio', audioSectionHelp: 'Weeegus Radio audio behavior during games and temporary network interruptions.', settingsStartupResumeTitle: 'Resume music when Weeegus starts', settingsStartupResumeHelp: 'Automatically restarts the station that was playing when Weeegus was last closed.', settingsLaunchTitle: 'Radio when a game starts', settingsLaunchHelp: 'Pause by default so the game owns the audio.', behaviorPause: 'Pause', behaviorMute: 'Mute', behaviorContinue: 'Continue', settingsResumeTitle: 'Resume when a game closes', settingsResumeHelp: 'Only resumes if the radio was playing before the game started.', settingsReconnectTitle: 'Automatic reconnection', settingsReconnectHelp: 'Retries cleanly after a temporary stream interruption.',
    settingsButtonTitle: 'Show the Weeegus Music button', settingsButtonHelp: 'Shows or hides the music button in the category bar.', mineEmptyHelp: 'Click the "Add a radio" button to create one.',
  };
  const translations = {
    fr: { stations: 'Stations', favorites: 'Favoris', mine: 'Mes radios', history: 'Historique', all: 'Tous les styles', search: 'Rechercher une station', add: 'Ajouter une radio', ready: 'Prête', choose: 'Choisissez une station', loading: 'Connexion…', playing: 'En direct', paused: 'En pause', error: 'Station indisponible', empty: 'Aucune station ne correspond à cette vue.', testOk: 'Le flux est disponible.', saved: 'Radio sauvegardée.', removed: 'Radio supprimée.', sleep: 'Minuteur', sleepOff: 'Minuteur arrêté', audioSectionTitle: 'Audio et radio', audioSectionHelp: 'Comportement sonore de Weeegus Radio pendant les jeux et les coupures réseau.', settingsStartupResumeTitle: 'Reprendre la musique au lancement de Weeegus', settingsStartupResumeHelp: 'Relance automatiquement la station qui jouait lors de la fermeture précédente.', settingsLaunchTitle: "Radio au lancement d'un jeu", settingsLaunchHelp: 'Pause par défaut pour libérer le son du jeu.', behaviorPause: 'Pause', behaviorMute: 'Muet', behaviorContinue: 'Continuer', settingsResumeTitle: "Reprendre à la fermeture d'un jeu", settingsResumeHelp: 'Reprend uniquement si la radio jouait avant le lancement du jeu.', settingsReconnectTitle: 'Reconnexion automatique', settingsReconnectHelp: 'Réessaie proprement si une station coupe momentanément.' },
    es: { stations: 'Emisoras', favorites: 'Favoritos', mine: 'Mis radios', history: 'Historial', all: 'Todos los estilos', search: 'Buscar una emisora', add: 'Añadir radio', ready: 'Lista', choose: 'Elige una emisora', loading: 'Conectando…', playing: 'En directo', paused: 'En pausa' },
    de: { stations: 'Sender', favorites: 'Favoriten', mine: 'Meine Radios', history: 'Verlauf', all: 'Alle Stile', search: 'Sender suchen', add: 'Radio hinzufügen', ready: 'Bereit', choose: 'Sender auswählen', loading: 'Verbindung…', playing: 'Live', paused: 'Pausiert' },
    'pt-BR': { stations: 'Estações', favorites: 'Favoritos', mine: 'Minhas rádios', history: 'Histórico', all: 'Todos os estilos', search: 'Buscar estação', add: 'Adicionar rádio', ready: 'Pronta', choose: 'Escolha uma estação', loading: 'Conectando…', playing: 'Ao vivo', paused: 'Pausada' },
    it: { stations: 'Stazioni', favorites: 'Preferiti', mine: 'Le mie radio', history: 'Cronologia', all: 'Tutti gli stili', search: 'Cerca una stazione', add: 'Aggiungi radio', ready: 'Pronta', choose: 'Scegli una stazione', loading: 'Connessione…', playing: 'In diretta', paused: 'In pausa' },
    pl: { stations: 'Stacje', favorites: 'Ulubione', mine: 'Moje radia', history: 'Historia', all: 'Wszystkie style', search: 'Szukaj stacji', add: 'Dodaj radio', ready: 'Gotowe', choose: 'Wybierz stację', loading: 'Łączenie…', playing: 'Na żywo', paused: 'Pauza' },
    tr: { stations: 'İstasyonlar', favorites: 'Favoriler', mine: 'Radyolarım', history: 'Geçmiş', all: 'Tüm tarzlar', search: 'İstasyon ara', add: 'Radyo ekle', ready: 'Hazır', choose: 'Bir istasyon seçin', loading: 'Bağlanıyor…', playing: 'Canlı', paused: 'Duraklatıldı' },
    ru: { stations: 'Станции', favorites: 'Избранное', mine: 'Мои радио', history: 'История', all: 'Все стили', search: 'Поиск станции', add: 'Добавить радио', ready: 'Готово', choose: 'Выберите станцию', loading: 'Подключение…', playing: 'В эфире', paused: 'Пауза' },
    uk: { stations: 'Станції', favorites: 'Обране', mine: 'Мої радіо', history: 'Історія', all: 'Усі стилі', search: 'Пошук станції', add: 'Додати радіо', ready: 'Готово', choose: 'Оберіть станцію', loading: 'Підключення…', playing: 'Наживо', paused: 'Пауза' },
    cs: { stations: 'Stanice', favorites: 'Oblíbené', mine: 'Moje rádia', history: 'Historie', all: 'Všechny styly', search: 'Hledat stanici', add: 'Přidat rádio', ready: 'Připraveno', choose: 'Vyberte stanici', loading: 'Připojování…', playing: 'Živě', paused: 'Pozastaveno' },
    'zh-CN': { stations: '电台', favorites: '收藏', mine: '我的电台', history: '历史', all: '全部风格', search: '搜索电台', add: '添加电台', ready: '就绪', choose: '选择一个电台', loading: '连接中…', playing: '直播', paused: '已暂停' },
    ja: { stations: 'ステーション', favorites: 'お気に入り', mine: 'マイラジオ', history: '履歴', all: 'すべてのジャンル', search: 'ステーションを検索', add: 'ラジオを追加', ready: '準備完了', choose: 'ステーションを選択', loading: '接続中…', playing: 'ライブ', paused: '一時停止' },
    ko: { stations: '방송국', favorites: '즐겨찾기', mine: '내 라디오', history: '기록', all: '모든 스타일', search: '방송국 검색', add: '라디오 추가', ready: '준비됨', choose: '방송국을 선택하세요', loading: '연결 중…', playing: '라이브', paused: '일시 정지' },
  };
  const buttonVisibilityTranslations = Object.freeze({
    fr: { settingsButtonTitle: 'Afficher le bouton Weeegus Music', settingsButtonHelp: 'Affiche ou masque le bouton musical dans la barre des catégories.' },
    es: { settingsButtonTitle: 'Mostrar el botón Weeegus Music', settingsButtonHelp: 'Muestra u oculta el botón de música en la barra de categorías.' },
    de: { settingsButtonTitle: 'Weeegus-Music-Schaltfläche anzeigen', settingsButtonHelp: 'Zeigt oder verbirgt die Musikschaltfläche in der Kategorienleiste.' },
    'pt-BR': { settingsButtonTitle: 'Mostrar o botão Weeegus Music', settingsButtonHelp: 'Mostra ou oculta o botão de música na barra de categorias.' },
    it: { settingsButtonTitle: 'Mostra il pulsante Weeegus Music', settingsButtonHelp: 'Mostra o nasconde il pulsante musicale nella barra delle categorie.' },
    pl: { settingsButtonTitle: 'Pokaż przycisk Weeegus Music', settingsButtonHelp: 'Pokazuje lub ukrywa przycisk muzyki na pasku kategorii.' },
    tr: { settingsButtonTitle: 'Weeegus Music düğmesini göster', settingsButtonHelp: 'Kategori çubuğundaki müzik düğmesini gösterir veya gizler.' },
    ru: { settingsButtonTitle: 'Показывать кнопку Weeegus Music', settingsButtonHelp: 'Показывает или скрывает кнопку музыки на панели категорий.' },
    uk: { settingsButtonTitle: 'Показувати кнопку Weeegus Music', settingsButtonHelp: 'Показує або приховує кнопку музики на панелі категорій.' },
    cs: { settingsButtonTitle: 'Zobrazit tlačítko Weeegus Music', settingsButtonHelp: 'Zobrazí nebo skryje tlačítko hudby na panelu kategorií.' },
    'zh-CN': { settingsButtonTitle: '显示 Weeegus Music 按钮', settingsButtonHelp: '显示或隐藏分类栏中的音乐按钮。' },
    ja: { settingsButtonTitle: 'Weeegus Music ボタンを表示', settingsButtonHelp: 'カテゴリーバーの音楽ボタンを表示または非表示にします。' },
    ko: { settingsButtonTitle: 'Weeegus Music 버튼 표시', settingsButtonHelp: '카테고리 바의 음악 버튼을 표시하거나 숨깁니다.' },
  });
  const audioSettingsTranslations = Object.freeze({
    fr: { settingsStartupResumeTitle: 'Reprendre la musique au lancement de Weeegus', settingsStartupResumeHelp: 'Relance automatiquement la station qui jouait lors de la fermeture précédente.', settingsResumeTitle: "Reprendre à la fermeture d'un jeu", settingsResumeHelp: 'Reprend uniquement si la radio jouait avant le lancement du jeu.' },
    es: { settingsStartupResumeTitle: 'Reanudar la música al iniciar Weeegus', settingsStartupResumeHelp: 'Reinicia automáticamente la emisora que sonaba cuando se cerró Weeegus.', settingsResumeTitle: 'Reanudar al cerrar un juego', settingsResumeHelp: 'Solo reanuda si la radio sonaba antes de iniciar el juego.' },
    de: { settingsStartupResumeTitle: 'Musik beim Start von Weeegus fortsetzen', settingsStartupResumeHelp: 'Startet automatisch den Sender, der beim Schließen von Weeegus lief.', settingsResumeTitle: 'Nach dem Schließen eines Spiels fortsetzen', settingsResumeHelp: 'Setzt nur fort, wenn das Radio vor dem Spielstart lief.' },
    'pt-BR': { settingsStartupResumeTitle: 'Retomar a música ao iniciar o Weeegus', settingsStartupResumeHelp: 'Reinicia automaticamente a estação que tocava quando o Weeegus foi fechado.', settingsResumeTitle: 'Retomar ao fechar um jogo', settingsResumeHelp: 'Só retoma se a rádio estava tocando antes de iniciar o jogo.' },
    it: { settingsStartupResumeTitle: "Riprendi la musica all'avvio di Weeegus", settingsStartupResumeHelp: 'Riavvia automaticamente la stazione in riproduzione alla chiusura di Weeegus.', settingsResumeTitle: 'Riprendi alla chiusura di un gioco', settingsResumeHelp: "Riprende solo se la radio era in riproduzione prima dell'avvio del gioco." },
    pl: { settingsStartupResumeTitle: 'Wznów muzykę przy uruchamianiu Weeegus', settingsStartupResumeHelp: 'Automatycznie uruchamia stację odtwarzaną podczas zamykania Weeegus.', settingsResumeTitle: 'Wznów po zamknięciu gry', settingsResumeHelp: 'Wznawia tylko wtedy, gdy radio grało przed uruchomieniem gry.' },
    tr: { settingsStartupResumeTitle: 'Weeegus açılırken müziği sürdür', settingsStartupResumeHelp: 'Weeegus kapatıldığında çalan istasyonu otomatik olarak yeniden başlatır.', settingsResumeTitle: 'Oyun kapandığında sürdür', settingsResumeHelp: 'Yalnızca oyun başlatılmadan önce radyo çalıyorsa sürdürür.' },
    ru: { settingsStartupResumeTitle: 'Возобновлять музыку при запуске Weeegus', settingsStartupResumeHelp: 'Автоматически запускает станцию, которая играла при закрытии Weeegus.', settingsResumeTitle: 'Возобновлять после закрытия игры', settingsResumeHelp: 'Возобновляет только если радио играло до запуска игры.' },
    uk: { settingsStartupResumeTitle: 'Відновлювати музику під час запуску Weeegus', settingsStartupResumeHelp: 'Автоматично запускає станцію, що грала під час закриття Weeegus.', settingsResumeTitle: 'Відновлювати після закриття гри', settingsResumeHelp: 'Відновлює лише якщо радіо грало до запуску гри.' },
    cs: { settingsStartupResumeTitle: 'Obnovit hudbu při spuštění Weeegus', settingsStartupResumeHelp: 'Automaticky spustí stanici, která hrála při zavření Weeegus.', settingsResumeTitle: 'Obnovit po zavření hry', settingsResumeHelp: 'Obnoví přehrávání pouze tehdy, pokud rádio hrálo před spuštěním hry.' },
    'zh-CN': { settingsStartupResumeTitle: '启动 Weeegus 时恢复音乐', settingsStartupResumeHelp: '自动重新播放上次关闭 Weeegus 时正在播放的电台。', settingsResumeTitle: '游戏关闭后恢复播放', settingsResumeHelp: '仅当游戏启动前电台正在播放时恢复。' },
    ja: { settingsStartupResumeTitle: 'Weeegus 起動時に音楽を再開', settingsStartupResumeHelp: '前回 Weeegus を閉じたときに再生していたステーションを自動で再開します。', settingsResumeTitle: 'ゲーム終了時に再開', settingsResumeHelp: 'ゲーム起動前にラジオが再生中だった場合のみ再開します。' },
    ko: { settingsStartupResumeTitle: 'Weeegus 시작 시 음악 재개', settingsStartupResumeHelp: 'Weeegus를 닫을 때 재생 중이던 방송국을 자동으로 다시 재생합니다.', settingsResumeTitle: '게임 종료 시 재개', settingsResumeHelp: '게임 시작 전에 라디오가 재생 중이었던 경우에만 재개합니다.' },
  });
  const mineEmptyHelpTranslations = Object.freeze({
    fr: 'Cliquez sur le bouton " Ajouter une radio " pour en créer une.',
    es: 'Haz clic en el botón "Añadir radio" para crear una.',
    de: 'Klicke auf „Radio hinzufügen“, um eine zu erstellen.',
    'pt-BR': 'Clique no botão "Adicionar rádio" para criar uma.',
    it: 'Fai clic sul pulsante "Aggiungi radio" per crearne una.',
    pl: 'Kliknij przycisk „Dodaj radio”, aby je utworzyć.',
    tr: 'Bir tane oluşturmak için "Radyo ekle" düğmesine tıklayın.',
    ru: 'Нажмите кнопку «Добавить радио», чтобы создать свою станцию.',
    uk: 'Натисніть кнопку «Додати радіо», щоб створити власну станцію.',
    cs: 'Kliknutím na „Přidat rádio“ vytvoříte vlastní stanici.',
    'zh-CN': '点击“添加电台”按钮即可创建自己的电台。',
    ja: '「ラジオを追加」ボタンをクリックして作成してください。',
    ko: '“라디오 추가” 버튼을 클릭하여 새 라디오를 만드세요.',
  });
  Object.assign(translations.fr, {
    colorTitle: 'Couleur', colorClassic: 'Classique', colorCustom: 'Personnalisée',
    colorRainbow: 'Rainbow', colorAurora: 'Aurore', colorPlasma: 'Plasma', colorOcean: 'Océan', colorSunset: 'Crépuscule', colorPicker: 'Palette de couleur', colorReset: 'Revenir au style Classique', visualizerTitle: 'Personnalisation Weeegus Music', visualizerHelp: 'Le visualiseur et les boutons flottants disposent de couleurs indépendantes.', visualizerAudioTitle: 'Visualiseur audio', visualizerStyleTitle: 'Style', visualizerColorTitle: 'Couleur', controlsColorTitle: 'Boutons flottants', controlsColorHelp: 'La couleur s’applique aux boutons et à leur cadre, indépendamment du visualiseur.', visualizerCenter: 'Central', visualizerAsymmetric: 'Asymétrique', visualizerWave: 'Onde', visualizerMirror: 'Miroir', visualizerPulse: 'Impulsion', stopped: 'Arrêtée', retry: 'Réessayer',
  });
  const genreText = { rock: 'Rock', metal: 'Metal', pop: 'Pop', electronic: 'Electronic', synthwave: 'Synthwave', chill: 'Chill', lounge: 'Lounge', sexy: 'Sexy', love: 'Love', jazz: 'Jazz', classical: 'Classical', hiphop: 'Hip-hop', country: 'Country', gaming: 'Gaming', 'retro-gaming': 'Retro Gaming', 'anime-manga': 'Animé', 'eighties-nineties': '80s / 90s', ambient: 'Ambient', blues: 'Blues', reggae: 'Reggae', soul: 'Soul', world: 'World', folk: 'Folk', soundtrack: 'Soundtracks', relaxation: 'Relaxation', other: 'Other' };
  const genreMenuColors = ['#8f82ff', '#ff5f78', '#ff9b52', '#ffd05e', '#5bdd9a', '#4ccfe0', '#55a7ff', '#b66cff', '#ff67cb'];
  genreText['k-pop'] = 'K-pop';

  const PLAYBACK_CONNECTION_TIMEOUT_MS = 15000;
  const RELAY_CONNECTION_TIMEOUT_MS = 6000;
  const FAILED_RELAY_COOLDOWN_MS = 5 * 60 * 1000;
  const RADIO_VIEWS = Object.freeze(['stations', 'favorites', 'mine', 'history']);
  const RADIO_RENDER_INITIAL_BATCH = 20;
  const RADIO_RENDER_BATCH_SIZE = 20;
  const RADIO_RENDER_BATCH_DELAY_MS = 90;
  const RADIO_RENDER_PROGRESSIVE_THRESHOLD = 40;
  const RADIO_CARD_CACHE_WARM_BATCH_SIZE = 24;
  const RADIO_CARD_CACHE_WARM_DELAY_MS = 36;
  const VISUALIZER_COLOR_PALETTES = Object.freeze({
    rainbow: Object.freeze([['#ff3158', 0], ['#ff9818', .18], ['#ffe74a', .34], ['#3ee98f', .5], ['#25c8ff', .66], ['#7968ff', .82], ['#ff52d5', 1]]),
    aurora: Object.freeze([['#00d9a6', 0], ['#64ffda', .22], ['#35b9ff', .48], ['#8568ff', .74], ['#e05bff', 1]]),
    plasma: Object.freeze([['#4318ff', 0], ['#9138ff', .22], ['#f02bff', .48], ['#ff397d', .74], ['#ff9b32', 1]]),
    ocean: Object.freeze([['#00f0ff', 0], ['#00a8ff', .24], ['#246bff', .5], ['#5048ff', .76], ['#00d9bd', 1]]),
    sunset: Object.freeze([['#ff3158', 0], ['#ff6538', .22], ['#ffb52f', .46], ['#ff55b8', .72], ['#8d5cff', 1]]),
  });
  const QUICK_DOCK_ICONS = Object.freeze({
    previous: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 5v14"/><path d="m18 6-9 6 9 6Z"/></svg>',
    play: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path class="radio-icon-fill" d="m8 5 11 7-11 7Z"/></svg>',
    pause: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path class="radio-icon-fill" d="M7 5h4v14H7zM14 5h4v14h-4z"/></svg>',
    next: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M18 5v14"/><path d="m6 6 9 6-9 6Z"/></svg>',
    volume: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M11 5 6.5 9H3v6h3.5l4.5 4Z"/><path d="M15 9.5a4 4 0 0 1 0 5M17.5 7a7.5 7.5 0 0 1 0 10"/></svg>',
    muted: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M11 5 6.5 9H3v6h3.5l4.5 4Z"/><path d="m16 9 5 6M21 9l-5 6"/></svg>',
    stop: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect class="radio-icon-fill" x="6" y="6" width="12" height="12" rx="2"/></svg>',
    heart: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M20.8 5.7a5.2 5.2 0 0 0-7.4 0L12 7.1l-1.4-1.4a5.2 5.2 0 1 0-7.4 7.4L12 21l8.8-7.9a5.2 5.2 0 0 0 0-7.4Z"/></svg>',
    heartFilled: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path class="radio-icon-fill" d="M20.8 5.7a5.2 5.2 0 0 0-7.4 0L12 7.1l-1.4-1.4a5.2 5.2 0 1 0-7.4 7.4L12 21l8.8-7.9a5.2 5.2 0 0 0 0-7.4Z"/></svg>',
    external: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M14 5h5v5M19 5l-8 8"/><path d="M18 13v5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
    edit: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m4 20 4.2-1 10.6-10.6-3.2-3.2L5 15.8 4 20Z"/><path d="m13.8 7 3.2 3.2"/></svg>',
    remove: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    radio: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path class="radio-icon-fill" d="M20.82 6.49v1a3 3 0 0 1-.32 1.34 3 3 0 0 1-.87 1.07 3.1 3.1 0 0 1-1.25.57q-.301.06-.61.06-.391 0-.77-.09l-4.24-1.2v8.22a4.79 4.79 0 1 1-1.5-3.47V2.46a.6.6 0 0 1 0-.2v-.08a.76.76 0 0 1 .54-.44h.44l6.3 1.79a3 3 0 0 1 2.22 2.93z"/></svg>',
  });

  function create({ getData, setData, toast, beforeOpen } = {}) {
    const elements = {
      view: $('#radioView'), open: $('#radioOpenButton'), dock: $('#radioQuickDock'), visualizer: $('#radioQuickDockVisualizer'), audio: $('#radioAudio'), grid: $('#radioStationGrid'), search: $('#radioSearch'), genre: $('#radioGenre'), genreField: $('.radio-genre-field'), genreButton: $('#radioGenreButton'), genreButtonLabel: $('#radioGenreButtonLabel'), genreMenu: $('#radioGenreMenu'), status: $('#radioStatus'), station: $('#radioStationName'), provider: $('#radioProvider'), track: $('#radioTrackTitle'), pulse: $('#radioPulse'), volume: $('#radioVolume'), quickVolume: $('#radioQuickVolume'), tabs: $$('#radioView [data-radio-tab]'), form: $('#radioStationForm'), formTitle: $('#radioFormTitle'), formId: $('#radioStationId'), formName: $('#radioStationInputName'), formUrl: $('#radioStationInputUrl'), formWebsite: $('#radioStationInputWebsite'), formColor: $('#radioStationInputColor'), genreChoices: $('#radioGenreChoices'), add: $('#radioAddStationButton'), formClose: $('#radioFormCloseButton'), test: $('#radioTestStationButton'), sleep: $('#radioSleepButton'),
      content: $('.content'),
    };
    let radio = {}; let tab = 'stations'; let current = null; let visible = []; let hls = null; let metadataTimer = 0; let reconnectTimer = 0; let reconnectAttempt = 0; let sleepTimer = 0; let sleepMinutes = 0; let saveTimer = 0; let unsubscribe = null; let gameState = null; let intentionalPause = false; let stoppedExplicitly = false; let gameSuspended = false; let automaticReconnectInFlight = false; let playbackToken = 0; let playbackState = 'idle'; let failedStationId = ''; let pendingPlaybackCancel = null; let bufferingTimer = 0; let candidateFailoverActive = false; let viewOpening = false; let previewMuted = false; let previewPlaybackTimer = 0; let previewSnapshot = null; let startupResumeTimer = 0; let startupResumeHandled = false; let audioContext = null; let audioSource = null; let audioAnalyser = null; let audioFrequencyData = null; let audioTimeData = null; let visualizerFrame = 0; let visualizerResizeObserver = null; let visualizerResumeTimer = 0; let stationRenderTimer = 0; let stationRenderToken = 0; let stationCacheWarmTimer = 0; let stationCacheWarmToken = 0; let initialProgressiveRenderComplete = false; let stationViewDirty = true; let cardOverflowMeasureRaf = 0; let cardOverflowResizeRaf = 0; let cardOverflowResizeObserver = null;
    const cardOverflowMeasureQueue = new Set();
    const stationCardCache = new Map();
    let visualizerSettings = { style: 'center-peak', colorMode: 'rainbow', controlsColorMode: 'classic', controlsCustomColor: '#6c63ff' };
    const preferredRelayByStation = new Map();
    const failedRelayUntil = new Map();
    const text = (key) => {
      const locale = window.WeeegusI18n?.getLocale?.();
      return ({ ...baseText, ...(translations[locale] || {}), ...(buttonVisibilityTranslations[locale] || {}), ...(audioSettingsTranslations[locale] || {}), ...(mineEmptyHelpTranslations[locale] ? { mineEmptyHelp: mineEmptyHelpTranslations[locale] } : {}) })[key] || key;
    };
    const stations = () => [...catalog.STATIONS, ...(radio.userStations || [])];
    const findStation = (id) => stations().find((station) => station.id === id) || null;
    const selectedGenres = () => $$('#radioGenreChoices input:checked').map((input) => input.value);
    const setStatus = (value) => { if (elements.status) elements.status.textContent = value; };
    const showToast = (value, tone = 'default') => toast?.(value, tone);
    const normalizeRadioView = (value) => RADIO_VIEWS.includes(String(value || '').trim().toLowerCase())
      ? String(value || '').trim().toLowerCase()
      : 'stations';
    const normalizeRadioGenre = (value) => {
      const requested = String(value || '').trim().toLowerCase();
      return requested === 'all' || catalog.GENRES.includes(requested) ? requested : 'all';
    };

    function cancelStationRendering({ clearGridState = true } = {}) {
      window.clearTimeout(stationRenderTimer);
      stationRenderTimer = 0;
      stationRenderToken += 1;
      if (clearGridState && elements.grid) {
        elements.grid.setAttribute('aria-busy', 'false');
        elements.grid.classList.remove('is-progressive-rendering');
        delete elements.grid.dataset.radioRenderMode;
      }
    }

    function cancelStationCardCacheWarmup() {
      window.clearTimeout(stationCacheWarmTimer);
      stationCacheWarmTimer = 0;
      stationCacheWarmToken += 1;
    }

    function isSettingsLivePreview() {
      return Boolean(document.body?.classList?.contains('settings-live-preview'));
    }

    function showPreviewSimulation(actionLabel = text('ready')) {
      showToast(window.WeeegusI18n?.t?.('library.action.previewDisabled', { action: actionLabel }) || actionLabel, 'warning');
    }

    function setQuickDockIcon(button, icon) {
      if (!button || !QUICK_DOCK_ICONS[icon]) return;
      button.dataset.radioIcon = icon;
      button.innerHTML = QUICK_DOCK_ICONS[icon];
    }

    function resizeAudioVisualizer() {
      const canvas = elements.visualizer;
      if (!canvas) return null;
      const rect = canvas.getBoundingClientRect();
      const cssWidth = Math.max(1, Math.round(rect.width));
      const cssHeight = Math.max(1, Math.round(rect.height));
      const ratio = Math.max(1, Math.min(2, Number(window.devicePixelRatio) || 1));
      const width = Math.round(cssWidth * ratio);
      const height = Math.round(cssHeight * ratio);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      const context = canvas.getContext('2d');
      context?.setTransform(ratio, 0, 0, ratio, 0, 0);
      return { canvas, context, width: cssWidth, height: cssHeight };
    }

    function clearAudioVisualizer() {
      window.cancelAnimationFrame(visualizerFrame);
      visualizerFrame = 0;
      const surface = resizeAudioVisualizer();
      surface?.context?.clearRect(0, 0, surface.width, surface.height);
      elements.visualizer?.classList.remove('is-audio-active');
    }

    async function ensureAudioAnalyser() {
      if (audioAnalyser && audioContext) {
        if (audioContext.state === 'suspended') {
          try { await audioContext.resume(); } catch (_) { /* weeegus-benign: le prochain geste utilisateur pourra réactiver le contexte. */ }
        }
        return audioContext.state === 'running';
      }
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass || !elements.audio) return false;
      try {
        audioContext = new AudioContextClass({ latencyHint: 'playback' });
        audioSource = audioContext.createMediaElementSource(elements.audio);
        audioAnalyser = audioContext.createAnalyser();
        audioAnalyser.fftSize = 512;
        audioAnalyser.smoothingTimeConstant = .74;
        audioAnalyser.minDecibels = -92;
        audioAnalyser.maxDecibels = -18;
        audioFrequencyData = new Uint8Array(audioAnalyser.frequencyBinCount);
        audioTimeData = new Uint8Array(audioAnalyser.fftSize);
        audioSource.connect(audioContext.destination);
        audioSource.connect(audioAnalyser);
        elements.visualizer?.setAttribute('data-audio-reactive', 'true');
        elements.visualizer?.setAttribute('data-spectrum-profile', visualizerSettings.style);
        if (audioContext.state === 'suspended') await audioContext.resume();
        return audioContext.state === 'running';
      } catch (error) {
        window.WeeegusRuntimeDiagnostics?.reportCaught?.('radio:visualizer', error, {}, 'warn');
        return false;
      }
    }

    function drawAudioVisualizer() {
      visualizerFrame = 0;
      if (!audioAnalyser || !audioFrequencyData || playbackState !== 'playing' || elements.audio.paused) {
        clearAudioVisualizer();
        return;
      }
      const surface = resizeAudioVisualizer();
      if (!surface?.context) return;
      const { context, width, height } = surface;
      audioAnalyser.getByteFrequencyData(audioFrequencyData);
      if (audioTimeData) audioAnalyser.getByteTimeDomainData(audioTimeData);
      context.clearRect(0, 0, width, height);
      const palette = VISUALIZER_COLOR_PALETTES[visualizerSettings.colorMode] || VISUALIZER_COLOR_PALETTES.rainbow;
      const spectrumGradient = context.createLinearGradient(0, 0, width, 0);
      palette.forEach(([paletteColor, stop]) => spectrumGradient.addColorStop(stop, paletteColor));
      context.fillStyle = spectrumGradient;
      context.shadowColor = palette[Math.floor(palette.length / 2)][0];
      context.shadowBlur = 8;
      const energyAt = (position, span = 3) => {
        const bin = Math.min(audioFrequencyData.length - 1, Math.floor(Math.pow(Math.max(0, Math.min(1, position)), 1.55) * (audioFrequencyData.length - 1)));
        let total = 0;
        const end = Math.min(audioFrequencyData.length, bin + span);
        for (let sample = bin; sample < end; sample += 1) total += audioFrequencyData[sample];
        return Math.max(0, Math.min(1, (total / Math.max(1, end - bin) - 4) / 251));
      };
      const style = visualizerSettings.style;
      if (style === 'waveform' && audioTimeData) {
        context.beginPath();
        for (let index = 0; index < audioTimeData.length; index += 2) {
          const x = (index / Math.max(1, audioTimeData.length - 2)) * width;
          const amplitude = (audioTimeData[index] - 128) / 128;
          const y = height * .52 - amplitude * height * .43;
          if (!index) context.moveTo(x, y); else context.lineTo(x, y);
        }
        context.strokeStyle = spectrumGradient;
        context.lineWidth = 1.8;
        context.globalAlpha = .96;
        context.stroke();
      } else if (style === 'pulse') {
        const bands = Array.from({ length: 10 }, (_, index) => energyAt((index + .5) / 10, 5 + Math.floor(index / 2)));
        const segmentWidth = width / bands.length;
        bands.forEach((energy, index) => {
          const pulseHeight = Math.max(2, (.16 + Math.pow(energy, .58) * .84) * height);
          const inset = segmentWidth * (.18 - energy * .08);
          context.globalAlpha = .45 + energy * .52;
          context.fillRect(index * segmentWidth + inset, (height - pulseHeight) / 2, segmentWidth - inset * 2, pulseHeight);
        });
      } else {
        const gap = style === 'mirror' ? 1.5 : 2;
        const barCount = Math.max(32, Math.min(82, Math.floor(width / 4.5)));
        const barWidth = Math.max(1.25, (width - (barCount - 1) * gap) / barCount);
        const average = Array.from({ length: 12 }, (_, index) => energyAt(index / 11, 5)).reduce((sum, value) => sum + value, 0) / 12;
        for (let index = 0; index < barCount; index += 1) {
          const position = index / Math.max(1, barCount - 1);
          let sourcePosition = position;
          let envelope = .18 + Math.pow(Math.sin(Math.PI * position), .68) * .82;
          if (style === 'mirror') {
            sourcePosition = Math.abs(position - .5) * 2;
            envelope = .32 + (1 - sourcePosition) * .68;
          } else if (style === 'asymmetric') {
            envelope *= .78 + Math.sin(index * 1.73) * .11 + Math.sin(index * .43 + .8) * .11;
            sourcePosition = Math.min(1, position * .84 + Math.sin(index * .37) * .018 + .02);
          }
          const energy = energyAt(sourcePosition, 4) * .62 + average * .38;
          const barHeight = Math.max(1, envelope * (.08 + Math.pow(energy, .68) * .92) * (height - 1));
          const x = index * (barWidth + gap);
          const y = style === 'mirror' ? (height - barHeight) / 2 : height - barHeight;
          context.globalAlpha = .5 + energy * .42;
          context.fillRect(x, y, barWidth, barHeight);
        }
      }
      context.shadowBlur = 0;
      context.fillStyle = spectrumGradient;
      context.globalAlpha = .38;
      context.fillRect(0, height - 1, width, 1);
      context.globalAlpha = 1;
      elements.visualizer.classList.add('is-audio-active');
      if (!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) visualizerFrame = window.requestAnimationFrame(drawAudioVisualizer);
    }

    function startAudioVisualizer() {
      if (visualizerFrame) return;
      void ensureAudioAnalyser().then((ready) => {
        if (!ready || visualizerFrame || playbackState !== 'playing' || elements.audio.paused) return;
        drawAudioVisualizer();
      });
    }

    function setPlaybackState(value, { stationId = current?.id || '' } = {}) {
      playbackState = value;
      if (value === 'error') failedStationId = stationId;
      else if (stationId && failedStationId === stationId) failedStationId = '';
      if (value === 'connecting') setStatus(text('loading'));
      if (value === 'playing') setStatus(text('playing'));
      if (value === 'paused') setStatus(text('paused'));
      if (value === 'error') setStatus(text('error'));
      if (value === 'stopped') setStatus(text('stopped'));
      refreshMountedStationCardStates();
      updateNowPlaying();
    }

    function cancelPendingPlayback() {
      window.clearTimeout(bufferingTimer);
      bufferingTimer = 0;
      const cancel = pendingPlaybackCancel;
      pendingPlaybackCancel = null;
      cancel?.();
    }

    function waitForConfirmedPlayback(token, timeoutMs = PLAYBACK_CONNECTION_TIMEOUT_MS) {
      return new Promise((resolve, reject) => {
        let settled = false;
        const cleanup = () => {
          window.clearTimeout(bufferingTimer);
          bufferingTimer = 0;
          elements.audio.removeEventListener('playing', onPlaying);
          elements.audio.removeEventListener('error', onError);
          if (pendingPlaybackCancel === cancel) pendingPlaybackCancel = null;
        };
        const finish = (callback, value) => {
          if (settled) return;
          settled = true;
          cleanup();
          callback(value);
        };
        const onPlaying = () => {
          if (token !== playbackToken) return;
          finish(resolve);
        };
        const onError = () => finish(reject, new Error(text('error')));
        const cancel = () => finish(reject, new Error('Playback request superseded'));
        pendingPlaybackCancel = cancel;
        elements.audio.addEventListener('playing', onPlaying);
        elements.audio.addEventListener('error', onError);
        bufferingTimer = window.setTimeout(() => finish(reject, new Error(text('error'))), timeoutMs);
        try {
          const request = elements.audio.play();
          request?.catch?.((error) => finish(reject, error));
        } catch (error) {
          finish(reject, error);
        }
      });
    }

    function normalizedColor(value, fallback = '#6c63ff') {
      const color = String(value || '').trim();
      return /^#[0-9a-f]{6}$/i.test(color) ? color.toLowerCase() : fallback;
    }

    function resolvedClassicRadioColor() {
      return normalizedColor(current?.color);
    }

    function resolvedControlsColor() {
      return visualizerSettings.controlsColorMode === 'custom'
        ? normalizedColor(visualizerSettings.controlsCustomColor)
        : resolvedClassicRadioColor();
    }

    function applyRadioAppearance() {
      const classicColor = resolvedClassicRadioColor();
      const controlsColor = resolvedControlsColor();
      elements.view?.style.setProperty('--radio-color', classicColor);
      elements.pulse?.style.setProperty('--radio-color', classicColor);
      elements.dock?.style.setProperty('--radio-color', controlsColor);
      elements.visualizer?.setAttribute('data-spectrum-profile', visualizerSettings.style);
      elements.visualizer?.setAttribute('data-color-mode', visualizerSettings.colorMode);
      const palette = VISUALIZER_COLOR_PALETTES[visualizerSettings.colorMode] || VISUALIZER_COLOR_PALETTES.rainbow;
      elements.visualizer?.style.setProperty('--radio-visualizer-glow', palette[Math.floor(palette.length / 2)][0]);
    }

    function applyVisualizerSettings(data) {
      const general = data?.settings?.general || {};
      const allowedStyles = ['center-peak', 'asymmetric', 'waveform', 'mirror', 'pulse'];
      const allowedColorModes = ['rainbow', 'aurora', 'plasma', 'ocean', 'sunset'];
      const allowedControlsColorModes = ['classic', 'custom'];
      visualizerSettings = {
        style: allowedStyles.includes(general.radioVisualizerStyle) ? general.radioVisualizerStyle : 'center-peak',
        colorMode: allowedColorModes.includes(general.radioVisualizerColorMode) ? general.radioVisualizerColorMode : 'rainbow',
        controlsColorMode: allowedControlsColorModes.includes(general.radioControlsColorMode) ? general.radioControlsColorMode : 'classic',
        controlsCustomColor: normalizedColor(general.radioControlsCustomColor),
      };
      applyRadioAppearance();
    }

    function setVolume(value, { persistChoice = true, applyAudio = !isSettingsLivePreview() } = {}) {
      const volume = Math.max(0, Math.min(1, Number(value) || 0));
      const progress = `${Math.round(volume * 10000) / 100}%`;
      if (applyAudio) elements.audio.volume = volume;
      [elements.volume, elements.quickVolume].forEach((input) => {
        if (!input) return;
        input.value = String(volume);
        input.style.setProperty('--radio-volume-progress', progress);
      });
      if (persistChoice) persist({ volume });
    }

    function setLibraryContentVisible(visibleState) {
      if (!elements.content) return;
      elements.content.hidden = !visibleState;
      elements.content.classList.toggle('hidden', !visibleState);
      elements.content.toggleAttribute('inert', !visibleState);
      elements.content.setAttribute('aria-hidden', visibleState ? 'false' : 'true');
    }

    async function openView() {
      if (!elements.view?.hidden || viewOpening) return;
      viewOpening = true;
      try {
        await beforeOpen?.();
        setLibraryContentVisible(false);
        elements.view.hidden = false;
        document.body.classList.add('radio-view-active');
        elements.open?.classList.add('active');
        syncTabs();
        syncGenreMenuSelection();
        if (stationViewDirty || !elements.grid?.childElementCount) {
          render({ force: true, progressive: !initialProgressiveRenderComplete });
        }
        scheduleStationCardCacheWarmup();
      } finally {
        viewOpening = false;
      }
    }

    function hideView() {
      elements.view.hidden = true;
      setLibraryContentVisible(true);
      document.body.classList.remove('radio-view-active');
      elements.open?.classList.remove('active');
      closeForm();
    }

    async function toggleView() {
      if (!elements.view?.hidden) {
        hideView();
        return;
      }
      await openView();
    }

    function applyOpenButtonVisibility(data, { closeHiddenView = true } = {}) {
      const showRadioButton = settingsPolicy.normalizeGeneral(data?.settings?.general).showRadioButton;
      const hidden = !showRadioButton;
      if (elements.open) {
        elements.open.hidden = hidden;
        elements.open.classList.toggle('hidden', hidden);
        elements.open.disabled = hidden;
        elements.open.setAttribute('aria-hidden', hidden ? 'true' : 'false');
        if (hidden) elements.open.setAttribute('tabindex', '-1');
        else elements.open.removeAttribute('tabindex');
      }
      if (closeHiddenView && hidden && !elements.view?.hidden) hideView();
    }

    function previewSettings(data) {
      applyOpenButtonVisibility(data, { closeHiddenView: false });
      applyVisualizerSettings(data);
    }

    function scheduleStartupResume(data = getData?.() || {}) {
      if (startupResumeHandled) return false;
      if (!runtimeSettings(data).resumeOnStartup) {
        window.clearTimeout(startupResumeTimer);
        startupResumeTimer = 0;
        return false;
      }
      startupResumeHandled = true;
      if (!radio.resumeOnStartup || !radio.lastStationId || stoppedExplicitly) return false;

      const station = findStation(radio.lastStationId);
      if (!station) return false;
      current = station;
      intentionalPause = false;
      stoppedExplicitly = false;
      gameSuspended = false;
      window.clearTimeout(startupResumeTimer);
      startupResumeTimer = window.setTimeout(() => {
        startupResumeTimer = 0;
        if (isSettingsLivePreview()
          || !runtimeSettings().resumeOnStartup
          || !radio.resumeOnStartup
          || !current
          || current.id !== station.id
          || playbackState === 'playing'
          || playbackState === 'connecting') return;
        void playStation(station, { startup: true });
      }, 180);
      return true;
    }

    function syncData(data) {
      radio = { version: 1, favorites: [], userStations: [], history: [], lastStationId: '', lastView: 'stations', lastGenre: 'all', resumeOnStartup: false, volume: .72, muted: false, colorMode: 'dynamic', customColor: '#6c63ff', ...(data?.radio || {}) };
      tab = normalizeRadioView(radio.lastView);
      if (elements.genre) elements.genre.value = normalizeRadioGenre(radio.lastGenre);
      syncTabs();
      syncGenreMenuSelection();
      applyOpenButtonVisibility(data);
      applyVisualizerSettings(data);
      previewMuted = Boolean(radio.muted);
      setVolume(radio.volume, { persistChoice: false, applyAudio: true });
      elements.audio.muted = gameState?.behavior === 'mute' ? true : Boolean(radio.muted);
      if (!current && !stoppedExplicitly && radio.lastStationId) current = findStation(radio.lastStationId);
      reconcileAutoReconnectSetting(data);
      if (!runtimeSettings(data).resumeOnStartup && startupResumeTimer) {
        window.clearTimeout(startupResumeTimer);
        startupResumeTimer = 0;
      }
      updateNowPlaying(); render();
      scheduleStationCardCacheWarmup();
      scheduleStartupResume(data);
    }

    function captureLivePreviewState() {
      if (previewSnapshot) return;
      previewSnapshot = {
        currentId: current?.id || '',
        playbackState,
        stoppedExplicitly,
        intentionalPause,
        gameSuspended,
      };
      previewMuted = Boolean(elements.audio.muted);
    }

    function resetLivePreviewState(data = getData?.() || {}) {
      const snapshot = previewSnapshot;
      previewSnapshot = null;
      window.clearTimeout(previewPlaybackTimer);
      previewPlaybackTimer = 0;
      syncData(data);
      if (!snapshot) return false;

      current = snapshot.currentId ? findStation(snapshot.currentId) : null;
      playbackState = snapshot.playbackState || (current ? (elements.audio.paused ? 'paused' : 'playing') : 'idle');
      stoppedExplicitly = Boolean(snapshot.stoppedExplicitly);
      intentionalPause = Boolean(snapshot.intentionalPause);
      gameSuspended = Boolean(snapshot.gameSuspended);
      failedStationId = '';
      clearReconnectTimer({ resetAttempt: false });
      reconcileAutoReconnectSetting(data);
      render();
      updateNowPlaying();
      return true;
    }

    function persist(patch = {}, immediate = false) {
      radio = { ...radio, ...patch };
      if (isSettingsLivePreview()) {
        render();
        updateNowPlaying();
        return;
      }
      window.clearTimeout(saveTimer);
      const save = async () => {
        try { const next = await window.weegus?.radio?.save?.(radio); if (next) { setData?.(next, { invalidateSearchIndex: false, scheduleAnimatedPreload: false }); radio = next.radio || radio; } }
        catch (error) { showToast(error?.message || text('error'), 'error'); }
      };
      if (immediate) void save(); else saveTimer = window.setTimeout(save, 180);
    }

    function filteredStations() {
      const query = String(elements.search?.value || '').trim().toLocaleLowerCase();
      const genre = elements.genre?.value || 'all';
      let result = stations();
      if (tab === 'favorites') result = result.filter((station) => (radio.favorites || []).includes(station.id));
      if (tab === 'mine') result = result.filter((station) => station.userAdded);
      if (tab === 'history') result = (radio.history || []).map((item) => findStation(item.id)).filter(Boolean);
      if (genre !== 'all') result = result.filter((station) => station.genres?.includes(genre));
      if (query) result = result.filter((station) => `${station.name} ${station.provider} ${(station.genres || []).join(' ')}`.toLocaleLowerCase().includes(query));
      return Array.from(new Map(result.map((station) => [station.id, station])).values());
    }

    // Le défilement des tags est mesuré une seule fois après l'insertion des cartes (et au
    // redimensionnement), jamais au survol : aucun calcul de layout pendant le mouvement de la souris.
    function queueCardTagOverflowMeasure(cards) {
      for (const card of cards) {
        if (card) cardOverflowMeasureQueue.add(card);
      }
      if (cardOverflowMeasureRaf || !cardOverflowMeasureQueue.size) return;
      cardOverflowMeasureRaf = window.requestAnimationFrame(flushCardTagOverflowMeasurements);
    }

    function flushCardTagOverflowMeasurements() {
      cardOverflowMeasureRaf = 0;
      const cards = Array.from(cardOverflowMeasureQueue);
      cardOverflowMeasureQueue.clear();
      const measurements = [];
      // Lectures d'abord, écritures ensuite : un seul calcul de layout par lot.
      for (const card of cards) {
        if (!card.isConnected) continue;
        const tags = card.querySelector('.radio-station-tags');
        const track = tags?.querySelector('.radio-station-tags-track');
        const clientWidth = tags?.clientWidth || 0;
        if (!tags || !track || clientWidth <= 0) continue;
        measurements.push({ tags, scrollWidth: track.scrollWidth, clientWidth });
      }
      for (const { tags, scrollWidth, clientWidth } of measurements) {
        const overflow = Math.max(0, Math.ceil(scrollWidth - clientWidth));
        tags.style.setProperty('--radio-tags-overflow', `${overflow}px`);
        tags.style.setProperty('--radio-tags-duration', `${Math.max(4.2, Math.min(9, 3.4 + (overflow / 22))).toFixed(2)}s`);
        tags.classList.toggle('is-overflowing', overflow > 2);
      }
    }

    function scheduleAllCardTagOverflowMeasurements() {
      if (!elements.grid) return;
      cardOverflowMeasureQueue.clear();
      queueCardTagOverflowMeasure(elements.grid.querySelectorAll('.radio-station-card'));
    }

    function createStationCard(station) {
      const isCurrent = current?.id === station.id;
      const isConnecting = isCurrent && playbackState === 'connecting';
      const isPlaying = isCurrent && playbackState === 'playing';
      const hasError = failedStationId === station.id;
      const dynamicState = isConnecting ? 'connecting' : hasError ? 'error' : isPlaying ? 'playing' : 'ready';
      const favoriteState = (radio.favorites || []).includes(station.id) ? 'true' : 'false';
      const card = document.createElement('article'); card.className = `radio-station-card${isCurrent ? ' active' : ''}${isConnecting ? ' is-connecting' : ''}${isPlaying ? ' is-playing' : ''}${hasError ? ' is-error' : ''}`; card.style.setProperty('--station-color', station.color || '#6c63ff'); card.dataset.stationId = station.id; card.dataset.radioDynamicState = dynamicState; card.dataset.radioFavoriteState = favoriteState; card.setAttribute('aria-busy', String(isConnecting)); card.setAttribute('role', 'button'); card.setAttribute('tabindex', '0'); card.setAttribute('aria-label', `${station.name} — ${station.provider || 'Weeegus Radio'}`);
      const signal = document.createElement('span'); signal.className = 'radio-card-signal'; signal.setAttribute('aria-hidden', 'true'); signal.append(...Array.from({ length: 4 }, () => document.createElement('i')));
      const body = document.createElement('div'); body.className = 'radio-card-body';
      const head = document.createElement('div'); head.className = 'radio-card-head';
      const provider = document.createElement('small'); provider.textContent = station.provider || 'Weeegus Radio'; head.appendChild(provider);
      const copy = document.createElement('div'); copy.className = 'radio-card-copy';
      const name = document.createElement('strong'); name.className = 'radio-card-name'; name.textContent = station.name; name.title = station.name;
      const tags = document.createElement('div'); tags.className = 'radio-station-tags'; tags.title = (station.genres || []).map((genre) => genreText[genre] || genre).join(' · ');
      const tagsTrack = document.createElement('div'); tagsTrack.className = 'radio-station-tags-track';
      (station.genres || []).forEach((genre) => { const tag = document.createElement('span'); tag.textContent = genreText[genre] || genre; tagsTrack.appendChild(tag); }); tags.appendChild(tagsTrack);
      copy.append(name, tags);
      const state = document.createElement('div'); state.className = 'radio-card-state';
      if (isConnecting) { const spinner = document.createElement('span'); spinner.className = 'radio-card-spinner'; spinner.setAttribute('aria-hidden', 'true'); const label = document.createElement('span'); label.textContent = text('loading'); state.append(spinner, label); }
      else if (hasError) { const marker = document.createElement('span'); marker.className = 'radio-card-error-mark'; marker.textContent = '!'; const label = document.createElement('span'); label.textContent = text('retry'); state.append(marker, label); }
      else if (isPlaying) { const live = document.createElement('span'); live.className = 'radio-card-live-mark'; live.setAttribute('aria-hidden', 'true'); const label = document.createElement('span'); label.textContent = text('playing'); state.append(live, label); }
      else { const ready = document.createElement('span'); ready.className = 'radio-card-ready-mark'; ready.setAttribute('aria-hidden', 'true'); const label = document.createElement('span'); label.textContent = text('ready'); state.append(ready, label); }
      const actions = document.createElement('div'); actions.className = 'radio-card-actions';
      const favorite = document.createElement('button'); favorite.type = 'button'; favorite.dataset.radioCardAction = 'favorite'; setQuickDockIcon(favorite, favoriteState === 'true' ? 'heartFilled' : 'heart'); favorite.title = text('favorites'); favorite.setAttribute('aria-label', text('favorites')); actions.appendChild(favorite);
      if (station.website) { const site = document.createElement('button'); site.type = 'button'; site.dataset.radioCardAction = 'website'; setQuickDockIcon(site, 'external'); site.title = 'Website'; site.setAttribute('aria-label', 'Website'); actions.appendChild(site); }
      if (station.userAdded) { const edit = document.createElement('button'); edit.type = 'button'; edit.dataset.radioCardAction = 'edit'; setQuickDockIcon(edit, 'edit'); edit.setAttribute('aria-label', 'Modifier'); actions.appendChild(edit); const remove = document.createElement('button'); remove.type = 'button'; remove.dataset.radioCardAction = 'remove'; setQuickDockIcon(remove, 'remove'); remove.setAttribute('aria-label', 'Supprimer'); actions.appendChild(remove); }
      const footer = document.createElement('div'); footer.className = 'radio-card-footer'; footer.append(state, actions);
      body.append(head, copy, footer); card.append(signal, body);
      return card;
    }

    function stationCardSignature(station) {
      return JSON.stringify([
        window.WeeegusI18n?.getLocale?.() || 'en',
        station.name || '',
        station.provider || '',
        station.website || '',
        station.color || '',
        Boolean(station.userAdded),
        Array.isArray(station.genres) ? station.genres : [],
      ]);
    }

    function updateCachedStationCardState(card, station) {
      if (!card) return;
      const isCurrent = current?.id === station.id;
      const isConnecting = isCurrent && playbackState === 'connecting';
      const isPlaying = isCurrent && playbackState === 'playing';
      const hasError = failedStationId === station.id;
      card.classList.add('radio-station-card');
      card.classList.toggle('active', isCurrent);
      card.classList.toggle('is-connecting', isConnecting);
      card.classList.toggle('is-playing', isPlaying);
      card.classList.toggle('is-error', hasError);
      card.style.setProperty('--station-color', station.color || '#6c63ff');
      card.dataset.stationId = station.id;
      card.setAttribute('aria-busy', String(isConnecting));
      card.setAttribute('aria-label', `${station.name} — ${station.provider || 'Weeegus Radio'}`);

      const dynamicState = isConnecting ? 'connecting' : hasError ? 'error' : isPlaying ? 'playing' : 'ready';
      const state = card.querySelector('.radio-card-state');
      if (state && card.dataset.radioDynamicState !== dynamicState) {
        state.replaceChildren();
        if (isConnecting) {
          const spinner = document.createElement('span'); spinner.className = 'radio-card-spinner'; spinner.setAttribute('aria-hidden', 'true');
          const label = document.createElement('span'); label.textContent = text('loading'); state.append(spinner, label);
        } else if (hasError) {
          const marker = document.createElement('span'); marker.className = 'radio-card-error-mark'; marker.textContent = '!';
          const label = document.createElement('span'); label.textContent = text('retry'); state.append(marker, label);
        } else if (isPlaying) {
          const live = document.createElement('span'); live.className = 'radio-card-live-mark'; live.setAttribute('aria-hidden', 'true');
          const label = document.createElement('span'); label.textContent = text('playing'); state.append(live, label);
        } else {
          const ready = document.createElement('span'); ready.className = 'radio-card-ready-mark'; ready.setAttribute('aria-hidden', 'true');
          const label = document.createElement('span'); label.textContent = text('ready'); state.append(ready, label);
        }
        card.dataset.radioDynamicState = dynamicState;
      }

      const favoriteState = (radio.favorites || []).includes(station.id) ? 'true' : 'false';
      const favorite = card.querySelector('[data-radio-card-action="favorite"]');
      if (favorite && card.dataset.radioFavoriteState !== favoriteState) {
        setQuickDockIcon(favorite, favoriteState === 'true' ? 'heartFilled' : 'heart');
        card.dataset.radioFavoriteState = favoriteState;
      }
    }


    function refreshMountedStationCardStates(stationIds = null) {
      if (!elements.grid) return;
      if (elements.view?.hidden) {
        stationViewDirty = true;
        return;
      }
      const requestedIds = stationIds ? new Set(Array.isArray(stationIds) ? stationIds : [stationIds]) : null;
      elements.grid.querySelectorAll('.radio-station-card[data-station-id]').forEach((card) => {
        if (requestedIds && !requestedIds.has(card.dataset.stationId)) return;
        const station = findStation(card.dataset.stationId);
        if (station) updateCachedStationCardState(card, station);
      });
    }

    function getCachedStationCard(station) {
      const signature = stationCardSignature(station);
      const cached = stationCardCache.get(station.id);
      if (!cached || cached.signature !== signature) {
        const card = createStationCard(station);
        stationCardCache.set(station.id, { signature, card });
        return card;
      }
      updateCachedStationCardState(cached.card, station);
      return cached.card;
    }

    function pruneStationCardCache() {
      const liveIds = new Set(stations().map((station) => station.id));
      stationCardCache.forEach((_entry, stationId) => {
        if (!liveIds.has(stationId)) stationCardCache.delete(stationId);
      });
    }

    function scheduleStationCardCacheWarmup() {
      cancelStationCardCacheWarmup();
      const items = stations();
      if (!items.length) return;
      pruneStationCardCache();
      const token = ++stationCacheWarmToken;
      let cursor = 0;
      const warmNextBatch = () => {
        if (token !== stationCacheWarmToken) return;
        const end = Math.min(items.length, cursor + RADIO_CARD_CACHE_WARM_BATCH_SIZE);
        for (; cursor < end; cursor += 1) getCachedStationCard(items[cursor]);
        if (cursor < items.length) {
          stationCacheWarmTimer = window.setTimeout(warmNextBatch, RADIO_CARD_CACHE_WARM_DELAY_MS);
          return;
        }
        stationCacheWarmTimer = 0;
      };
      stationCacheWarmTimer = window.setTimeout(warmNextBatch, 120);
    }

    function appendStationBatch(items, from, to) {
      if (!elements.grid || from >= to) return;
      const fragment = document.createDocumentFragment();
      const cards = [];
      for (let index = from; index < to; index += 1) {
        const card = getCachedStationCard(items[index]);
        cards.push(card);
        fragment.appendChild(card);
      }
      elements.grid.appendChild(fragment);
      elements.grid.dataset.radioRenderedCount = String(to);
      queueCardTagOverflowMeasure(cards);
    }

    function render({ force = false, progressive = false } = {}) {
      visible = filteredStations();
      if (!elements.grid) return;
      if (!force && elements.view?.hidden) {
        cancelStationRendering();
        stationViewDirty = true;
        return;
      }

      cancelStationRendering();
      if (cardOverflowMeasureRaf) { window.cancelAnimationFrame(cardOverflowMeasureRaf); cardOverflowMeasureRaf = 0; }
      cardOverflowMeasureQueue.clear();
      pruneStationCardCache();
      elements.grid.replaceChildren();
      elements.grid.dataset.radioTotalCount = String(visible.length);
      if (!visible.length) {
        const empty = document.createElement('div'); empty.className = 'radio-empty';
        const message = document.createElement('p'); message.className = 'radio-empty-main'; message.textContent = text('empty'); empty.appendChild(message);
        if (tab === 'mine') { const help = document.createElement('p'); help.className = 'radio-empty-help'; help.textContent = text('mineEmptyHelp'); empty.appendChild(help); }
        elements.grid.appendChild(empty);
        elements.grid.dataset.radioRenderedCount = '0';
        elements.grid.dataset.radioRenderMode = 'cached';
        elements.grid.setAttribute('aria-busy', 'false');
        stationViewDirty = false;
        initialProgressiveRenderComplete = true;
        return;
      }

      const useProgressiveRendering = Boolean(progressive && visible.length > RADIO_RENDER_PROGRESSIVE_THRESHOLD);
      const initialCount = useProgressiveRendering ? Math.min(RADIO_RENDER_INITIAL_BATCH, visible.length) : visible.length;
      appendStationBatch(visible, 0, initialCount);
      stationViewDirty = false;
      if (!useProgressiveRendering || initialCount >= visible.length) {
        elements.grid.setAttribute('aria-busy', 'false');
        elements.grid.classList.remove('is-progressive-rendering');
        elements.grid.dataset.radioRenderMode = 'cached';
        initialProgressiveRenderComplete = true;
        return;
      }

      const token = ++stationRenderToken;
      elements.grid.setAttribute('aria-busy', 'true');
      elements.grid.classList.add('is-progressive-rendering');
      elements.grid.dataset.radioRenderMode = 'progressive';
      let cursor = initialCount;
      const appendNextBatch = () => {
        if (token !== stationRenderToken || !elements.grid) return;
        const nextCursor = Math.min(visible.length, cursor + RADIO_RENDER_BATCH_SIZE);
        appendStationBatch(visible, cursor, nextCursor);
        cursor = nextCursor;
        if (cursor < visible.length) {
          stationRenderTimer = window.setTimeout(appendNextBatch, RADIO_RENDER_BATCH_DELAY_MS);
          return;
        }
        stationRenderTimer = 0;
        elements.grid.setAttribute('aria-busy', 'false');
        elements.grid.classList.remove('is-progressive-rendering');
        elements.grid.dataset.radioRenderMode = 'cached';
        initialProgressiveRenderComplete = true;
      };
      stationRenderTimer = window.setTimeout(appendNextBatch, RADIO_RENDER_BATCH_DELAY_MS);
    }

    function updateNowPlaying() {
      const previewActive = isSettingsLivePreview() && playbackState === 'playing';
      const active = Boolean(current) && (previewActive || (!isSettingsLivePreview() && !elements.audio.paused));
      const muted = isSettingsLivePreview() ? previewMuted : elements.audio.muted;
      elements.station.textContent = current?.name || text('choose'); elements.provider.textContent = current?.provider || 'Weeegus Radio';
      if (!current) elements.track.textContent = '—';
      elements.pulse.classList.toggle('playing', active);
      applyRadioAppearance();
      $$('[data-radio-action="toggle"]').forEach((button) => setQuickDockIcon(button, active ? 'pause' : 'play'));
      $$('[data-radio-action="mute"]').forEach((button) => setQuickDockIcon(button, muted ? 'muted' : 'volume'));
      $$('[data-radio-action="favorite"]').forEach((button) => setQuickDockIcon(button, current && (radio.favorites || []).includes(current.id) ? 'heartFilled' : 'heart'));
      if (elements.dock) {
        elements.dock.hidden = !current;
        elements.dock.classList.toggle('is-playing', active);
      }
      if (active && !elements.audio.paused) startAudioVisualizer();
      else clearAudioVisualizer();
    }

    function stopHls() { try { hls?.destroy?.(); } catch (_) { /* weeegus-benign: instance HLS déjà détruite. */ } hls = null; }
    function stopMetadata() { window.clearInterval(metadataTimer); metadataTimer = 0; }
    async function updateMetadata() {
      if (!current?.metadataUrl) return;
      try { const result = await window.weegus?.radio?.metadata?.(current.metadataUrl); if (current && result?.title) { elements.track.textContent = result.title; if ('mediaSession' in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: result.title, artist: current.name, album: current.provider || 'Weeegus Radio' }); } } catch (_) { /* weeegus-benign: les métadonnées sont facultatives. */ }
    }
    function startMetadata() { stopMetadata(); void updateMetadata(); if (current?.metadataUrl) metadataTimer = window.setInterval(updateMetadata, 30000); }

    function runtimeSettings(data = getData?.() || {}) {
      return settingsPolicy.normalizeGeneral(data?.settings?.general);
    }

    function clearReconnectTimer({ resetAttempt = true } = {}) {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = 0;
      if (resetAttempt) reconnectAttempt = 0;
    }

    function abortAutomaticReconnect() {
      if (!automaticReconnectInFlight) return false;
      playbackToken += 1;
      candidateFailoverActive = false;
      automaticReconnectInFlight = false;
      cancelPendingPlayback();
      stopHls();
      stopMetadata();
      elements.audio.pause();
      setPlaybackState('error');
      return true;
    }

    function canScheduleReconnect(data = getData?.() || {}) {
      return settingsPolicy.canAutoReconnect({
        enabled: runtimeSettings(data).autoReconnect,
        current,
        intentionalPause,
        stoppedExplicitly,
        gameSuspended,
      });
    }

    function scheduleReconnect(data = getData?.() || {}) {
      if (reconnectTimer || automaticReconnectInFlight || !canScheduleReconnect(data)) return false;
      const stationId = String(current?.id || '');
      const delay = settingsPolicy.reconnectDelay(reconnectAttempt);
      reconnectAttempt += 1;
      reconnectTimer = window.setTimeout(() => {
        reconnectTimer = 0;
        if (!stationId || current?.id !== stationId || !canScheduleReconnect()) return;
        void playStation(current, { reconnect: true });
      }, delay);
      return true;
    }

    function reconcileAutoReconnectSetting(data = getData?.() || {}) {
      if (!runtimeSettings(data).autoReconnect) {
        clearReconnectTimer();
        abortAutomaticReconnect();
        return;
      }
      if (playbackState === 'error') scheduleReconnect(data);
    }

    function orderedPlaybackCandidates(station, resolved = {}) {
      const source = Array.isArray(resolved.candidates) && resolved.candidates.length
        ? resolved.candidates
        : [{ resolvedUrl: resolved.resolvedUrl || station.streamUrl, playbackUrl: resolved.playbackUrl || station.streamUrl, kind: resolved.kind || 'direct' }];
      const unique = Array.from(new Map(source.filter((candidate) => candidate?.playbackUrl).map((candidate) => [candidate.playbackUrl, candidate])).values());
      const now = Date.now();
      const available = unique.filter((candidate) => Number(failedRelayUntil.get(candidate.playbackUrl) || 0) <= now);
      const candidates = available.length ? available : unique;
      const preferred = preferredRelayByStation.get(station.id);
      return [...candidates].sort((left, right) => Number(right.playbackUrl === preferred) - Number(left.playbackUrl === preferred));
    }

    async function connectPlaybackCandidate(candidate, token, timeoutMs) {
      stopHls();
      elements.audio.pause();
      if (candidate.kind === 'hls' && window.Hls?.isSupported?.()) {
        elements.audio.removeAttribute('src');
        hls = new window.Hls({ enableWorker: false, lowLatencyMode: false, backBufferLength: 30 });
        hls.loadSource(candidate.playbackUrl);
        hls.attachMedia(elements.audio);
        hls.on(window.Hls.Events.ERROR, (_event, data) => {
          if (!data?.fatal) return;
          if (candidateFailoverActive) pendingPlaybackCancel?.();
          else handlePlaybackError();
        });
      } else elements.audio.src = candidate.playbackUrl;
      await waitForConfirmedPlayback(token, timeoutMs);
    }

    async function playStation(station, { reconnect = false, startup = false, gameResume = false } = {}) {
      if (!station) return;
      if (gameState && !reconnect && !startup && !gameResume) gameState.userPaused = false;
      if (current?.id === station.id && playbackState === 'connecting') return;
      if (isSettingsLivePreview()) {
        window.clearTimeout(previewPlaybackTimer);
        current = station;
        stoppedExplicitly = false;
        previewMuted = false;
        setPlaybackState('connecting');
        previewPlaybackTimer = window.setTimeout(() => {
          if (!isSettingsLivePreview() || current?.id !== station.id) return;
          setPlaybackState('playing');
        }, 620);
        return;
      }
      void ensureAudioAnalyser();
      stoppedExplicitly = false;
      if (!reconnect) {
        gameSuspended = false;
        clearReconnectTimer();
      } else clearReconnectTimer({ resetAttempt: false });
      automaticReconnectInFlight = Boolean(reconnect);
      const token = ++playbackToken;
      candidateFailoverActive = false;
      cancelPendingPlayback();
      current = station;
      intentionalPause = false;
      elements.track.textContent = '—';
      stopHls();
      stopMetadata();
      setPlaybackState('connecting');
      try {
        const resolved = await window.weegus?.radio?.resolve?.(station.streamUrl);
        if (token !== playbackToken) return;
        const candidates = orderedPlaybackCandidates(station, resolved);
        if (!candidates.length) throw new Error(text('error'));
        let connectedCandidate = null;
        let lastError = null;
        candidateFailoverActive = true;
        for (const candidate of candidates) {
          if (token !== playbackToken) return;
          try {
            await connectPlaybackCandidate(candidate, token, candidates.length > 1 ? RELAY_CONNECTION_TIMEOUT_MS : PLAYBACK_CONNECTION_TIMEOUT_MS);
            connectedCandidate = candidate;
            failedRelayUntil.delete(candidate.playbackUrl);
            preferredRelayByStation.set(station.id, candidate.playbackUrl);
            break;
          } catch (error) {
            if (token !== playbackToken) return;
            lastError = error;
            failedRelayUntil.set(candidate.playbackUrl, Date.now() + FAILED_RELAY_COOLDOWN_MS);
            cancelPendingPlayback();
            stopHls();
            elements.audio.pause();
            setPlaybackState('connecting');
          }
        }
        candidateFailoverActive = false;
        automaticReconnectInFlight = false;
        if (!connectedCandidate) throw lastError || new Error(text('error'));
        if (token !== playbackToken) return;
        reconnectAttempt = 0;
        setPlaybackState('playing');
        startMetadata();
        const history = [{ id: station.id, name: station.name, listenedAt: new Date().toISOString() }, ...(radio.history || []).filter((item) => item.id !== station.id)].slice(0, 50);
        persist({ lastStationId: station.id, resumeOnStartup: true, history }, true);
        if ('mediaSession' in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: station.name, artist: station.provider || 'Weeegus Radio', album: 'Weeegus Radio' });
      } catch (error) {
        candidateFailoverActive = false;
        automaticReconnectInFlight = false;
        if (token !== playbackToken) return;
        if (!reconnect && !startup) showToast(error?.message || text('error'), 'error');
        handlePlaybackError();
      }
    }

    function pause({ intentional = true, forGame = false } = {}) {
      if (intentional && !forGame && gameState) gameState.userPaused = true;
      intentionalPause = intentional;
      gameSuspended = Boolean(forGame);
      playbackToken += 1;
      candidateFailoverActive = false;
      automaticReconnectInFlight = false;
      cancelPendingPlayback();
      clearReconnectTimer();
      window.clearTimeout(previewPlaybackTimer);
      if (!isSettingsLivePreview()) {
        elements.audio.pause();
        if (intentional && !forGame) persist({ resumeOnStartup: false }, true);
      }
      setPlaybackState('paused');
    }

    function stopPlayback({ persistState = true } = {}) {
      if (isSettingsLivePreview()) {
        window.clearTimeout(previewPlaybackTimer);
        current = null;
        stoppedExplicitly = true;
        playbackState = 'stopped';
        failedStationId = '';
        setStatus(text('stopped'));
        render();
        updateNowPlaying();
        return;
      }
      playbackToken += 1;
      candidateFailoverActive = false;
      automaticReconnectInFlight = false;
      cancelPendingPlayback();
      intentionalPause = true;
      stoppedExplicitly = true;
      gameSuspended = false;
      gameState = null;
      clearReconnectTimer();
      stopMetadata();
      stopHls();
      elements.audio.pause();
      elements.audio.removeAttribute('src');
      elements.audio.load();
      current = null;
      elements.dock?.classList.remove('is-expanded', 'is-playing');
      elements.track.textContent = '—';
      playbackState = 'stopped';
      failedStationId = '';
      setStatus(text('stopped'));
      if ('mediaSession' in navigator) navigator.mediaSession.metadata = null;
      if (persistState) persist({ lastStationId: '', resumeOnStartup: false }, true);
      render();
      updateNowPlaying();
    }

    function handlePlaybackError() {
      if (candidateFailoverActive || gameSuspended) return;
      if (playbackState === 'error' && reconnectTimer) return;
      automaticReconnectInFlight = false;
      cancelPendingPlayback();
      stopHls();
      stopMetadata();
      elements.audio.pause();
      setPlaybackState('error');
      scheduleReconnect();
    }

    function toggle() { if (!current) { if (visible[0]) void playStation(visible[0]); return; } if (playbackState === 'connecting') return; if (isSettingsLivePreview() ? playbackState !== 'playing' : elements.audio.paused) void playStation(current); else pause(); }
    function move(direction) { const list = visible.length ? visible : stations(); if (!list.length) return; const index = Math.max(0, list.findIndex((item) => item.id === current?.id)); void playStation(list[(index + direction + list.length) % list.length]); }
    function toggleMute() {
      if (isSettingsLivePreview()) {
        previewMuted = !previewMuted;
        radio = { ...radio, muted: previewMuted };
      } else {
        elements.audio.muted = !elements.audio.muted;
        persist({ muted: elements.audio.muted });
      }
      updateNowPlaying();
    }
    function toggleFavorite(station = current) {
      if (!station) return;
      const values = new Set(radio.favorites || []);
      if (values.has(station.id)) values.delete(station.id); else values.add(station.id);
      persist({ favorites: Array.from(values) }, true);
      if (!isSettingsLivePreview()) {
        if (tab === 'favorites') render();
        else refreshMountedStationCardStates(station.id);
      }
      updateNowPlaying();
    }

    function openForm(station = null) {
      elements.form.hidden = false; elements.formId.value = station?.id || ''; elements.formName.value = station?.name || ''; elements.formUrl.value = station?.streamUrl || ''; elements.formWebsite.value = station?.website || ''; elements.formColor.value = station?.color || '#6c63ff'; elements.formTitle.textContent = station ? 'Modifier la radio' : text('add');
      $$('#radioGenreChoices input').forEach((input) => { input.checked = station?.genres?.includes(input.value) || (!station && input.value === 'other'); }); elements.formName.focus();
    }
    function closeForm() { elements.form.hidden = true; }
    async function testForm() { if (isSettingsLivePreview()) { showPreviewSimulation(text('testOk')); return; } try { setStatus(text('loading')); await window.weegus?.radio?.test?.(elements.formUrl.value); setStatus(text('ready')); showToast(text('testOk'), 'success'); } catch (error) { setStatus(text('error')); showToast(error?.message || text('error'), 'error'); } }
    async function saveForm(event) {
      event.preventDefault();
      try {
        const name = elements.formName.value.trim(); if (!name) throw new Error('Le nom de la radio est obligatoire.');
        if (!isSettingsLivePreview()) await window.weegus?.radio?.test?.(elements.formUrl.value);
        const id = elements.formId.value || `user-radio-${Date.now().toString(36)}`; const previous = (radio.userStations || []).find((station) => station.id === id);
        const station = { id, name, provider: 'Ma radio', streamUrl: elements.formUrl.value.trim(), website: elements.formWebsite.value.trim(), genres: selectedGenres().length ? selectedGenres() : ['other'], color: elements.formColor.value, userAdded: true, createdAt: previous?.createdAt || new Date().toISOString(), updatedAt: new Date().toISOString() };
        const userStations = [...(radio.userStations || []).filter((item) => item.id !== id), station]; tab = 'mine'; syncTabs(); persist({ userStations, lastView: tab }, true); closeForm(); render(); scheduleStationCardCacheWarmup(); showToast(text('saved'), 'success');
      } catch (error) { showToast(error?.message || text('error'), 'error'); }
    }
    async function removeStation(station) {
      if (!station?.userAdded) return;
      if (!isSettingsLivePreview() && !(await window.weegusDialog.confirm(`Supprimer « ${station.name} » ?`, { danger: true }))) return;
      const wasCurrent = current?.id === station.id;
      if (wasCurrent) stopPlayback({ persistState: false });
      persist({
        userStations: (radio.userStations || []).filter((item) => item.id !== station.id),
        favorites: (radio.favorites || []).filter((id) => id !== station.id),
        lastStationId: wasCurrent ? '' : radio.lastStationId,
        resumeOnStartup: wasCurrent ? false : radio.resumeOnStartup,
      }, true);
      render(); updateNowPlaying(); showToast(text('removed'));
    }
    function syncTabs() { elements.tabs.forEach((button) => { const active = button.dataset.radioTab === tab; button.classList.toggle('active', active); button.setAttribute('aria-selected', String(active)); }); }
    function setTab(next, { persistChoice = true } = {}) {
      tab = normalizeRadioView(next);
      syncTabs();
      if (persistChoice) persist({ lastView: tab }, true);
      render();
    }

    function genreMenuOptions() {
      return Array.from(elements.genreMenu?.querySelectorAll?.('[data-radio-genre-value]') || []);
    }

    function syncGenreMenuSelection() {
      if (!elements.genre) return;
      const selectedOption = elements.genre.options[elements.genre.selectedIndex] || elements.genre.options[0];
      if (elements.genreButtonLabel) elements.genreButtonLabel.textContent = selectedOption?.textContent || text('all');
      genreMenuOptions().forEach((button) => button.setAttribute('aria-selected', String(button.dataset.radioGenreValue === elements.genre.value)));
    }

    function closeGenreMenu({ restoreFocus = false } = {}) {
      if (!elements.genreMenu || !elements.genreButton) return;
      elements.genreMenu.hidden = true;
      elements.genreButton.setAttribute('aria-expanded', 'false');
      elements.genreField?.classList.remove('is-open');
      if (restoreFocus) elements.genreButton.focus();
    }

    function openGenreMenu({ focusSelected = false, direction = 0 } = {}) {
      if (!elements.genreMenu || !elements.genreButton) return;
      elements.genreMenu.hidden = false;
      elements.genreButton.setAttribute('aria-expanded', 'true');
      elements.genreField?.classList.add('is-open');
      const options = genreMenuOptions();
      const selectedIndex = Math.max(0, options.findIndex((button) => button.getAttribute('aria-selected') === 'true'));
      const focusIndex = direction < 0 ? Math.max(0, selectedIndex - 1) : direction > 0 ? Math.min(options.length - 1, selectedIndex + 1) : selectedIndex;
      const target = options[focusIndex];
      target?.scrollIntoView?.({ block: 'nearest' });
      if (focusSelected) target?.focus();
    }

    function selectGenre(value) {
      if (!elements.genre || !Array.from(elements.genre.options).some((option) => option.value === value)) return;
      elements.genre.value = value;
      syncGenreMenuSelection();
      closeGenreMenu({ restoreFocus: true });
      elements.genre.dispatchEvent(new Event('change', { bubbles: true }));
    }

    function rebuildGenreMenu() {
      if (!elements.genreMenu || !elements.genre) return;
      elements.genreMenu.textContent = '';
      Array.from(elements.genre.options).forEach((option, index) => {
        const button = document.createElement('button');
        button.type = 'button'; button.className = 'radio-genre-option'; button.setAttribute('role', 'option'); button.dataset.radioGenreValue = option.value;
        button.style.setProperty('--genre-option-color', genreMenuColors[index % genreMenuColors.length]);
        const label = document.createElement('span'); label.textContent = option.textContent; button.appendChild(label); elements.genreMenu.appendChild(button);
      });
      syncGenreMenuSelection();
    }

    function handleGenreButtonKeydown(event) {
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End', 'Escape'].includes(event.key)) return;
      event.preventDefault();
      if (event.key === 'Escape') { closeGenreMenu(); return; }
      openGenreMenu({ focusSelected: true, direction: event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0 });
      const options = genreMenuOptions();
      if (event.key === 'Home') options[0]?.focus();
      if (event.key === 'End') options[options.length - 1]?.focus();
    }

    function handleGenreMenuKeydown(event) {
      const options = genreMenuOptions();
      const currentIndex = Math.max(0, options.indexOf(document.activeElement));
      if (event.key === 'Escape') { event.preventDefault(); closeGenreMenu({ restoreFocus: true }); return; }
      if (event.key === 'Tab') { closeGenreMenu(); return; }
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); document.activeElement?.click?.(); return; }
      let nextIndex = currentIndex;
      if (event.key === 'ArrowDown') nextIndex = Math.min(options.length - 1, currentIndex + 1);
      else if (event.key === 'ArrowUp') nextIndex = Math.max(0, currentIndex - 1);
      else if (event.key === 'Home') nextIndex = 0;
      else if (event.key === 'End') nextIndex = options.length - 1;
      else return;
      event.preventDefault(); options[nextIndex]?.focus(); options[nextIndex]?.scrollIntoView?.({ block: 'nearest' });
    }

    function handleGenreOutsidePointer(event) {
      if (!elements.genreField?.contains(event.target)) closeGenreMenu();
    }

    function refreshTranslations() {
      document.querySelectorAll('[data-radio-text]').forEach((element) => { element.textContent = text(element.dataset.radioText); });
      elements.tabs.forEach((button) => { button.textContent = text(button.dataset.radioTab === 'mine' ? 'mine' : button.dataset.radioTab); }); elements.search.placeholder = text('search'); const addIcon = document.createElement('span'); addIcon.setAttribute('aria-hidden', 'true'); addIcon.textContent = '＋'; elements.add.replaceChildren(addIcon, document.createTextNode(` ${text('add')}`)); updateSleepButton();
      const selected = elements.genre.value; elements.genre.textContent = ''; const all = document.createElement('option'); all.value = 'all'; all.textContent = text('all'); elements.genre.appendChild(all); catalog.GENRES.forEach((genre) => { const option = document.createElement('option'); option.value = genre; option.textContent = genreText[genre] || genre; elements.genre.appendChild(option); }); elements.genre.value = Array.from(elements.genre.options).some((option) => option.value === selected) ? selected : normalizeRadioGenre(radio.lastGenre); rebuildGenreMenu();
      if (!current) { elements.station.textContent = text('choose'); setStatus(text('ready')); } render(); scheduleStationCardCacheWarmup();
    }

    function bindMediaSession() {
      if (!('mediaSession' in navigator)) return;
      const handlers = { play: () => toggle(), pause: () => pause(), previoustrack: () => move(-1), nexttrack: () => move(1), stop: () => stopPlayback() };
      Object.entries(handlers).forEach(([action, handler]) => { try { navigator.mediaSession.setActionHandler(action, handler); } catch (_) { /* weeegus-benign: action média non prise en charge par la plateforme. */ } });
    }
    function handleRadioEvent(payload = {}) {
      if (payload.type === 'game-launch') {
        const runtime = settingsPolicy.normalizeGeneral({
          radioGameLaunchBehavior: payload.behavior,
          radioResumeAfterGame: payload.resumeAfterGame,
        });
        gameState = {
          sessionId: String(payload.sessionId || ''),
          wasPlaying: Boolean(current) && (!elements.audio.paused || playbackState === 'playing'),
          wasMuted: elements.audio.muted,
          behavior: runtime.gameLaunchBehavior,
          resume: runtime.resumeAfterGame,
          userPaused: false,
        };
        suspendForGameForeground(payload);
      }
      if (payload.type === 'game-foreground') suspendForGameForeground(payload);
      if (payload.type === 'app-focus') restoreFromGameForeground(payload, { final: false });
      if (payload.type === 'game-session-ended') restoreFromGameForeground(payload, { final: true });
      if (payload.type === 'game-launch-cancelled') restoreFromGameForeground(payload, { final: true, forceResume: true });
    }

    function suspendForGameForeground(payload = {}) {
      if (!settingsPolicy.gameReturnMatches(gameState, payload)) return false;
      const state = gameState;
      gameSuspended = true;
      if (state.behavior === 'pause' && state.wasPlaying && !state.userPaused) {
        if (!elements.audio.paused || playbackState === 'playing' || playbackState === 'connecting') {
          pause({ intentional: false, forGame: true });
        } else {
          intentionalPause = false;
          clearReconnectTimer();
        }
      }
      if (state.behavior === 'mute' && state.wasPlaying) {
        elements.audio.muted = true;
        updateNowPlaying();
      }
      return true;
    }

    function restoreFromGameForeground(payload = {}, { final = false, forceResume = false } = {}) {
      if (!settingsPolicy.gameReturnMatches(gameState, payload)) return false;
      const state = gameState;
      gameSuspended = false;
      if (state.behavior === 'mute') elements.audio.muted = state.wasMuted;
      const shouldResume = Boolean(state.wasPlaying && !state.userPaused && (forceResume || state.resume));
      if (state.behavior === 'pause' && shouldResume && current && elements.audio.paused) {
        intentionalPause = false;
        void playStation(current, { gameResume: true });
      } else if (state.behavior === 'pause' && state.wasPlaying && elements.audio.paused) {
        intentionalPause = true;
        clearReconnectTimer();
        setPlaybackState('paused');
      }
      if (final) gameState = null;
      updateNowPlaying();
      return true;
    }
    function updateSleepButton() { if (!elements.sleep) return; const icon = document.createElement('span'); icon.setAttribute('aria-hidden', 'true'); icon.textContent = '◷'; elements.sleep.replaceChildren(icon, document.createTextNode(` ${sleepMinutes ? `${sleepMinutes} min` : text('sleep')}`)); }
    function cycleSleep() { const values = [0, 30, 60, 90]; sleepMinutes = values[(values.indexOf(sleepMinutes) + 1) % values.length]; window.clearTimeout(sleepTimer); if (sleepMinutes) sleepTimer = window.setTimeout(() => { stopPlayback(); sleepMinutes = 0; updateSleepButton(); }, sleepMinutes * 60000); updateSleepButton(); }

    function handleNavigationClick(event) {
      const target = event.target instanceof Element ? event.target : null;
      if (!target || elements.view?.hidden) return;
      if (target.closest('#radioView') || target.closest('#radioOpenButton')) return;
      if (target.closest('[data-category-id], #settingsButton, #topAboutButton')) hideView();
    }

    function resumeAudioVisualizerAfterLivePreview(attempt = 0) {
      window.clearTimeout(visualizerResumeTimer);
      visualizerResumeTimer = window.setTimeout(() => {
        if (isSettingsLivePreview()) {
          if (attempt < 20) resumeAudioVisualizerAfterLivePreview(attempt + 1);
          return;
        }
        startAudioVisualizer();
      }, attempt === 0 ? 0 : 50);
    }

    function handleLivePreviewLayoutChange(event) {
      if (event?.detail?.enabled === true) {
        captureLivePreviewState();
        startAudioVisualizer();
        return;
      }
      if (event?.detail?.enabled === false) {
        resetLivePreviewState(getData?.() || {});
        resumeAudioVisualizerAfterLivePreview();
      }
    }

    function bind() {
      document.querySelectorAll('#radioView [data-radio-icon], #radioQuickDock [data-radio-icon]').forEach((button) => setQuickDockIcon(button, button.dataset.radioIcon));
      if (elements.visualizer && 'ResizeObserver' in window) {
        visualizerResizeObserver = new ResizeObserver(() => resizeAudioVisualizer());
        visualizerResizeObserver.observe(elements.visualizer);
      }
      elements.dock?.addEventListener('pointerenter', () => elements.dock.classList.add('is-expanded'));
      elements.dock?.addEventListener('pointerleave', () => { if (!elements.dock.contains(document.activeElement)) elements.dock.classList.remove('is-expanded'); });
      elements.dock?.addEventListener('focusin', () => elements.dock.classList.add('is-expanded'));
      elements.dock?.addEventListener('focusout', () => queueMicrotask(() => { if (!elements.dock.contains(document.activeElement)) elements.dock.classList.remove('is-expanded'); }));
      catalog.GENRES.forEach((genre) => { const label = document.createElement('label'); const input = document.createElement('input'); input.type = 'checkbox'; input.value = genre; label.append(input, document.createTextNode(genreText[genre] || genre)); elements.genreChoices.appendChild(label); });
      refreshTranslations(); elements.open?.addEventListener('click', () => { void toggleView(); });
      elements.dock?.addEventListener('click', (event) => action(event.target.closest('[data-radio-action]')?.dataset.radioAction));
      elements.view?.addEventListener('click', (event) => { const button = event.target.closest('[data-radio-action]'); if (button) action(button.dataset.radioAction); });
      elements.tabs.forEach((button) => button.addEventListener('click', () => setTab(button.dataset.radioTab)));
      elements.search?.addEventListener('input', () => render()); elements.genre?.addEventListener('change', () => { syncGenreMenuSelection(); persist({ lastGenre: elements.genre.value || 'all' }, true); render(); });
      elements.genreButton?.addEventListener('click', () => { if (elements.genreMenu?.hidden) openGenreMenu(); else closeGenreMenu(); });
      elements.genreButton?.addEventListener('keydown', handleGenreButtonKeydown);
      elements.genreMenu?.addEventListener('click', (event) => { const option = event.target.closest('[data-radio-genre-value]'); if (option) selectGenre(option.dataset.radioGenreValue); });
      elements.genreMenu?.addEventListener('keydown', handleGenreMenuKeydown);
      document.addEventListener('pointerdown', handleGenreOutsidePointer, true);
      elements.add?.addEventListener('click', () => openForm()); elements.formClose?.addEventListener('click', closeForm); elements.test?.addEventListener('click', () => void testForm()); elements.form?.addEventListener('submit', saveForm); elements.sleep?.addEventListener('click', cycleSleep);
      elements.volume?.addEventListener('input', () => setVolume(elements.volume.value));
      elements.quickVolume?.addEventListener('input', () => setVolume(elements.quickVolume.value));
      elements.audio.addEventListener('playing', () => { if (!current) return; window.clearTimeout(bufferingTimer); bufferingTimer = 0; setPlaybackState('playing'); }); elements.audio.addEventListener('pause', updateNowPlaying); elements.audio.addEventListener('error', handlePlaybackError); elements.audio.addEventListener('waiting', () => { if (!current || intentionalPause) return; setPlaybackState('connecting'); if (!pendingPlaybackCancel) { const token = playbackToken; window.clearTimeout(bufferingTimer); bufferingTimer = window.setTimeout(() => { if (token === playbackToken && playbackState === 'connecting') handlePlaybackError(); }, PLAYBACK_CONNECTION_TIMEOUT_MS); } });
      elements.grid.addEventListener('click', (event) => {
        const card = event.target.closest('[data-station-id]');
        if (!card) return;
        const station = findStation(card.dataset.stationId);
        const actionName = event.target.closest('[data-radio-card-action]')?.dataset.radioCardAction;
        if (actionName === 'favorite') toggleFavorite(station);
        else if (actionName === 'website') { if (isSettingsLivePreview()) showPreviewSimulation('Website'); else void window.weegus?.shell?.openExternal?.(station.website); }
        else if (actionName === 'edit') openForm(station);
        else if (actionName === 'remove') removeStation(station);
        else { void playStation(station); }
      });
      elements.grid.addEventListener('keydown', (event) => { if (!['Enter', ' '].includes(event.key) || event.target.closest('[data-radio-card-action]')) return; const card = event.target.closest('[data-station-id]'); if (!card) return; event.preventDefault(); const station = findStation(card.dataset.stationId); void playStation(station); });
      if ('ResizeObserver' in window) {
        cardOverflowResizeObserver = new ResizeObserver(() => {
          if (cardOverflowResizeRaf) return;
          cardOverflowResizeRaf = window.requestAnimationFrame(() => {
            cardOverflowResizeRaf = 0;
            if (!elements.view?.hidden) scheduleAllCardTagOverflowMeasurements();
          });
        });
        cardOverflowResizeObserver.observe(elements.grid);
      }
      document.addEventListener('click', handleNavigationClick, true);
      window.addEventListener('weegus:live-preview-layout-change', handleLivePreviewLayoutChange);
      unsubscribe = window.weegus?.radio?.onEvent?.(handleRadioEvent) || null; bindMediaSession();
    }
    function action(name) { if (name === 'toggle') toggle(); if (name === 'previous') move(-1); if (name === 'next') move(1); if (name === 'mute') toggleMute(); if (name === 'favorite') toggleFavorite(); if (name === 'stop') stopPlayback(); if (name === 'open') void toggleView(); }
    function destroy() { cancelStationRendering(); cancelStationCardCacheWarmup(); stationCardCache.clear(); if (cardOverflowMeasureRaf) { window.cancelAnimationFrame(cardOverflowMeasureRaf); cardOverflowMeasureRaf = 0; } if (cardOverflowResizeRaf) { window.cancelAnimationFrame(cardOverflowResizeRaf); cardOverflowResizeRaf = 0; } cardOverflowMeasureQueue.clear(); cardOverflowResizeObserver?.disconnect(); cardOverflowResizeObserver = null; window.clearTimeout(startupResumeTimer); startupResumeTimer = 0; stopPlayback({ persistState: false }); clearReconnectTimer(); automaticReconnectInFlight = false; clearAudioVisualizer(); visualizerResizeObserver?.disconnect(); visualizerResizeObserver = null; try { audioSource?.disconnect?.(); } catch (_) { /* weeegus-benign: source audio déjà déconnectée. */ } try { audioAnalyser?.disconnect?.(); } catch (_) { /* weeegus-benign: analyseur déjà déconnecté. */ } void audioContext?.close?.(); audioSource = null; audioAnalyser = null; audioFrequencyData = null; audioTimeData = null; audioContext = null; document.removeEventListener('click', handleNavigationClick, true); document.removeEventListener('pointerdown', handleGenreOutsidePointer, true); window.removeEventListener('weegus:live-preview-layout-change', handleLivePreviewLayoutChange); window.clearTimeout(saveTimer); window.clearTimeout(sleepTimer); window.clearTimeout(previewPlaybackTimer); window.clearTimeout(visualizerResumeTimer); unsubscribe?.(); unsubscribe = null; }

    return Object.freeze({ bind, syncData, previewSettings, resetLivePreviewState, refreshTranslations, destroy, open: openView, hide: hideView, toggle: toggleView, stop: stopPlayback });
  }

  window.WeeegusRadioPlayer = Object.freeze({ create });
}());
