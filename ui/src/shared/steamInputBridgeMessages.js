(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.WeeegusSteamInputBridgeMessages = api;
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const labels = {
    en: ['Steam Controller (2026)', 'Enable automatically for non-Steam games', 'One Steam configuration for all games. Connect your controller before starting. Save this option with Save.', 'Install components', 'Prepare Steam', 'Test bridge', 'Stop bridge', 'Diagnostics', 'Working…', 'If you close Weeegus during a bridged game, it stays in the background until the game ends. No game is added to Steam.', 'Configure controller'],
    fr: ['Steam Controller (2026)', 'Activer automatiquement pour les jeux non-Steam', 'Une configuration Steam pour tous les jeux. Branchez la manette avant de démarrer. Validez cette option avec Enregistrer.', 'Installer les composants', 'Préparer Steam', 'Tester le bridge', 'Arrêter le bridge', 'Diagnostic', 'Opération en cours…', 'Si vous fermez Weeegus pendant un jeu utilisant le bridge, il reste en arrière-plan jusqu’à la fin du jeu. Aucun jeu n’est ajouté à Steam.', 'Configurer la manette'],
    de: ['Steam Controller (2026)', 'Für Nicht-Steam-Spiele automatisch aktivieren', 'Eine Steam-Konfiguration für alle Spiele. Controller zuerst verbinden. Option mit Speichern bestätigen.', 'Komponenten installieren', 'Steam vorbereiten', 'Bridge testen', 'Bridge beenden', 'Diagnose', 'Bitte warten…', 'Wenn Sie Weeegus während des Spiels schließen, bleibt es bis zum Spielende im Hintergrund. Kein Spiel wird zu Steam hinzugefügt.', 'Controller konfigurieren'],
    es: ['Steam Controller (2026)', 'Activar automáticamente para juegos externos a Steam', 'Una configuración de Steam para todos los juegos. Conecta el mando primero. Confirma con Guardar.', 'Instalar componentes', 'Preparar Steam', 'Probar bridge', 'Detener bridge', 'Diagnóstico', 'Procesando…', 'Si cierras Weeegus durante la partida, permanece en segundo plano hasta que termine. No se añade ningún juego a Steam.', 'Configurar mando'],
    'pt-BR': ['Steam Controller (2026)', 'Ativar automaticamente para jogos fora do Steam', 'Uma configuração Steam para todos os jogos. Conecte o controle primeiro. Confirme com Salvar.', 'Instalar componentes', 'Preparar Steam', 'Testar bridge', 'Parar bridge', 'Diagnóstico', 'Processando…', 'Se você fechar Weeegus durante o jogo, ele permanece em segundo plano até o jogo terminar. Nenhum jogo é adicionado ao Steam.', 'Configurar controle'],
    it: ['Steam Controller (2026)', 'Attiva automaticamente per i giochi non Steam', 'Una configurazione Steam per tutti i giochi. Collega prima il controller. Conferma con Salva.', 'Installa componenti', 'Prepara Steam', 'Prova bridge', 'Arresta bridge', 'Diagnostica', 'Operazione in corso…', 'Se chiudi Weeegus durante il gioco, resta in background fino alla fine della partita. Nessun gioco viene aggiunto a Steam.', 'Configura controller'],
    pl: ['Steam Controller (2026)', 'Włączaj automatycznie dla gier spoza Steam', 'Jedna konfiguracja Steam dla wszystkich gier. Najpierw podłącz kontroler. Zatwierdź przyciskiem Zapisz.', 'Zainstaluj składniki', 'Przygotuj Steam', 'Testuj bridge', 'Zatrzymaj bridge', 'Diagnostyka', 'Trwa operacja…', 'Po zamknięciu okna podczas gry Weeegus działa w tle do jej zakończenia. Gry nie są dodawane do Steam.', 'Konfiguruj kontroler'],
    tr: ['Steam Controller (2026)', 'Steam dışı oyunlar için otomatik etkinleştir', 'Tüm oyunlar için tek Steam yapılandırması. Önce kontrolcüyü bağlayın. Kaydet ile onaylayın.', 'Bileşenleri yükle', 'Steam’i hazırla', 'Bridge’i test et', 'Bridge’i durdur', 'Tanılama', 'İşlem sürüyor…', 'Oyun sırasında Weeegus’u kapatırsanız oyun bitene kadar arka planda kalır. Steam’e oyun eklenmez.', 'Kontrolcüyü yapılandır'],
    ru: ['Steam Controller (2026)', 'Включать автоматически для игр вне Steam', 'Одна конфигурация Steam для всех игр. Сначала подключите контроллер. Подтвердите кнопкой сохранения.', 'Установить компоненты', 'Подготовить Steam', 'Проверить bridge', 'Остановить bridge', 'Диагностика', 'Выполняется…', 'Если закрыть Weeegus во время игры, он останется в фоне до её завершения. Игры не добавляются в Steam.', 'Настроить контроллер'],
    uk: ['Steam Controller (2026)', 'Вмикати автоматично для ігор поза Steam', 'Одна конфігурація Steam для всіх ігор. Спочатку підключіть контролер. Підтвердьте кнопкою збереження.', 'Установити компоненти', 'Підготувати Steam', 'Перевірити bridge', 'Зупинити bridge', 'Діагностика', 'Виконується…', 'Якщо закрити Weeegus під час гри, він працюватиме у фоні до її завершення. Ігри не додаються до Steam.', 'Налаштувати контролер'],
    cs: ['Steam Controller (2026)', 'Automaticky zapínat pro hry mimo Steam', 'Jedna konfigurace Steam pro všechny hry. Nejprve připojte ovladač. Potvrďte tlačítkem Uložit.', 'Nainstalovat součásti', 'Připravit Steam', 'Otestovat bridge', 'Zastavit bridge', 'Diagnostika', 'Probíhá operace…', 'Pokud Weeegus během hry zavřete, poběží na pozadí až do konce hry. Do Steamu se nepřidávají žádné hry.', 'Nastavit ovladač'],
    'zh-CN': ['Steam Controller (2026)', '为非 Steam 游戏自动启用', '所有游戏共用一个 Steam 配置。请先连接控制器，再点击保存以确认此选项。', '安装组件', '准备 Steam', '测试桥接', '停止桥接', '诊断', '正在处理…', '如果在游戏期间关闭 Weeegus，它将保持后台运行直到游戏结束。不会向 Steam 添加游戏。', '配置控制器'],
    ja: ['Steam Controller (2026)', '非 Steam ゲームで自動的に有効にする', '全ゲームで一つの Steam 設定を使用します。先にコントローラーを接続し、保存で確定してください。', 'コンポーネントをインストール', 'Steam を準備', 'ブリッジをテスト', 'ブリッジを停止', '診断', '処理中…', 'ゲーム中に Weeegus を閉じると、ゲーム終了までバックグラウンドで動作します。Steam にゲームは追加されません。', 'コントローラー設定'],
    ko: ['Steam Controller (2026)', '비 Steam 게임에서 자동 활성화', '모든 게임에 하나의 Steam 설정을 사용합니다. 컨트롤러를 먼저 연결하고 저장을 눌러 확인하세요.', '구성 요소 설치', 'Steam 준비', '브리지 테스트', '브리지 중지', '진단', '처리 중…', '게임 중 Weeegus를 닫으면 게임이 끝날 때까지 백그라운드에서 실행됩니다. Steam에 게임을 추가하지 않습니다.', '컨트롤러 설정'],
  };
  const messages = {
    en: {
      ready: 'Bridge ready: Steam Input and virtual controller detected.', stopped: 'Bridge stopped.',
      installing: 'Downloading and checking components…', starting: 'Starting bridge…', install: 'Install the bridge components first.',
      steam: 'Install Steam and sign in, then try again.', restartSteam: 'Close and restart Steam normally, then click Prepare Steam again.',
      setup: 'Click Prepare Steam to create or repair the single SISR configuration entry.',
      driver: 'Virtual controller runtime unavailable. Install components, accept Windows prompts and restart Windows if requested.',
      controller: 'No redirected controller found. Connect the Steam Controller, select a Gamepad layout using Configure controller, then test again.',
      unsupported: 'This bridge requires Windows 10/11 x64.', busy: 'Another bridge operation or game session is in progress.',
      runtime: 'Bridge unavailable. Open Diagnostics, then prepare Steam again.', hash: 'Component integrity check failed. Nothing was executed.',
      download: 'Download failed. Check your connection and try again.', version: 'Unsupported bridge runtime version. Reinstall the pinned components.',
      steamConflict: 'Close the current bridged game before starting a native Steam game.', externalRuntime: 'Another SISR instance is already running. Close it normally before using the Weeegus bridge.',
      confirm: 'Install SISR 0.6.2 and its VIIPER / USBIP virtual-controller components? Windows may request administrator approval and a restart. Steam CEF local debugging is needed for the single SISR configuration entry. No individual games will be added.',
      failed: 'Steam Input Bridge could not complete this operation.',
    },
    fr: {
      ready: 'Bridge prêt : Steam Input et manette virtuelle détectés.', stopped: 'Bridge arrêté.',
      installing: 'Téléchargement et vérification des composants…', starting: 'Démarrage du bridge…', install: 'Installez d’abord les composants du bridge.',
      steam: 'Installez Steam et connectez votre compte, puis réessayez.', restartSteam: 'Fermez et relancez Steam normalement, puis cliquez à nouveau sur Préparer Steam.',
      setup: 'Cliquez sur Préparer Steam pour créer ou réparer l’unique entrée de configuration SISR.',
      driver: 'Manette virtuelle indisponible. Installez les composants, acceptez les demandes Windows et redémarrez Windows si demandé.',
      controller: 'Aucune manette redirigée détectée. Branchez le Steam Controller, choisissez un profil Manette avec Configurer la manette, puis retestez.',
      unsupported: 'Ce bridge nécessite Windows 10/11 x64.', busy: 'Une opération du bridge ou une session de jeu est déjà en cours.',
      runtime: 'Bridge indisponible. Ouvrez Diagnostic, puis préparez Steam à nouveau.', hash: 'Échec de vérification des composants. Aucun composant n’a été exécuté.',
      download: 'Téléchargement impossible. Vérifiez la connexion puis réessayez.', version: 'Version du runtime incompatible. Réinstallez les composants prévus.',
      steamConflict: 'Fermez le jeu utilisant le bridge avant de lancer un jeu Steam natif.', externalRuntime: 'Une autre instance SISR est déjà ouverte. Fermez-la normalement avant d’utiliser le bridge Weeegus.',
      confirm: 'Installer SISR 0.6.2 et ses composants de manette virtuelle VIIPER / USBIP ? Windows pourra demander une autorisation administrateur et un redémarrage. Le débogage CEF local de Steam est nécessaire à l’unique entrée de configuration SISR. Aucun jeu individuel ne sera ajouté.',
      failed: 'Steam Input Bridge n’a pas pu terminer cette opération.',
    },
  };
  Object.assign(messages.fr, {
    removalCancelled: 'Désinstallation annulée. L’activation automatique reste désactivée ; vous pouvez la réactiver dans les paramètres.',
    sharedAbsent: 'Ce composant est déjà absent.',
    installIncomplete: 'Fichiers présents, mais installation interrompue ou en échec. Réparez les composants pour terminer.',
    stopping: 'Arrêt du bridge précédent en cours. Attendez sa fermeture avant de relancer un jeu.',
    stabilizing: 'Stabilisation de la manette virtuelle avant lancement…', unstable: 'La liste des manettes reste instable. Le jeu n’a pas été lancé. Arrêtez le bridge puis réessayez.', controllerLost: 'La manette virtuelle a été perdue pendant le jeu. Le bridge ne reçoit plus ses commandes.',
    componentsStep: '1. Composants', steamStep: '2. Configuration Steam', controllerStep: '3. Test de la manette',
    installed: 'Fichiers SISR installés', missing: 'À installer', configured: 'Configuration détectée — à vérifier', notConfigured: 'À préparer',
    notTested: 'À tester', running: 'Manette virtuelle détectée — bridge actif', idle: 'Bridge inactif — les composants restent installés',
    restartWindows: 'Composants installés. Windows demande un redémarrage : redémarrez le PC, puis revenez ici. Ne réinstallez pas les composants.',
    nextPrepare: 'Composants déjà présents. Prochaine étape : Préparer Steam. Aucune réinstallation nécessaire.',
    nextTest: 'Configuration détectée. Branchez votre manette, puis testez le bridge.',
    firstStep: 'Installez les composants une seule fois, puis préparez Steam et testez la manette.',
    advanced: 'Autres actions et dépannage', repairButton: 'Réparer les composants',
  });
  Object.assign(messages.en, {
    removalCancelled: 'Uninstallation cancelled. Automatic activation remains disabled; you can enable it again in settings.',
    sharedAbsent: 'This component is already absent.',
    installIncomplete: 'Files present, but installation was interrupted or failed. Repair components to finish.',
    stopping: 'The previous bridge is still stopping. Wait for it to close before starting another game.',
    stabilizing: 'Waiting for the virtual controller to settle before launch…', unstable: 'Controller topology remains unstable. The game was not launched. Stop the bridge and try again.', controllerLost: 'The virtual controller was lost during play. The bridge no longer receives its input.',
    componentsStep: '1. Components', steamStep: '2. Steam configuration', controllerStep: '3. Controller test',
    installed: 'SISR files installed', missing: 'Not installed', configured: 'Configuration found — verification needed', notConfigured: 'Setup needed',
    notTested: 'Test needed', running: 'Virtual controller detected — bridge active', idle: 'Bridge inactive — components remain installed',
    restartWindows: 'Components installed. Windows requires a restart: restart your PC, then return here. Do not reinstall the components.',
    nextPrepare: 'Components already present. Next step: Prepare Steam. No reinstallation needed.',
    nextTest: 'Configuration found. Connect your controller, then test the bridge.',
    firstStep: 'Install the components once, then prepare Steam and test your controller.',
    advanced: 'Other actions and troubleshooting', repairButton: 'Repair components',
  });
  Object.assign(messages.fr, {
    "confirmMissingLabel": "Manette absente : demander avant de lancer le jeu",
    "confirmMissingHelp": "Activé : une confirmation permet de lancer sans manette. Désactivé : le jeu est lancé directement sans le bridge lorsque la manette manque.",
    "missingQuestion": "Aucune manette compatible n’est détectée. Voulez-vous lancer le jeu sans manette ? Oui : lancer le jeu normalement. Non : annuler pour pouvoir allumer la manette.",
    "yes": "Oui",
    "no": "Non",
    "cancelled": "Lancement annulé.",
    "uninstallButton": "Retirer le bridge Weeegus",
    "uninstallViiperButton": "Désinstaller VIIPER…",
    "uninstallUsbipButton": "Désinstaller USBIP-Win2…",
    "uninstallConfirm": "Retirer les fichiers du bridge gérés par Weeegus et son entrée SISR Marker ? Fermez Steam et les jeux avant de continuer. VIIPER, USBIP et les autres installations SISR seront conservés. Les fichiers de configuration et raccourcis modifiés seront sauvegardés.",
    "sharedConfirm": "Ce composant système est partagé avec d’autres logiciels, par exemple SteamlessController. Sa désinstallation peut arrêter leur prise en charge des manettes. Fermez Steam, tous les jeux et les logiciels concernés. Voulez-vous ouvrir son programme de désinstallation officiel ?",
    "closeSteamForRemoval": "Fermez Steam normalement, puis réessayez la désinstallation. Aucun arrêt forcé de Steam ne sera effectué.",
    "unsafeRemoval": "Le chemin de désinstallation n’est pas celui attendu. Aucune suppression supplémentaire n’a été effectuée. Consultez Diagnostic.",
    "sharedVersion": "La version VIIPER installée diffère de celle vérifiée par Weeegus. Désinstallez-la depuis les Applications installées de Windows.",
    "removed": "Bridge Weeegus retiré. VIIPER et USBIP restent disponibles pour les autres logiciels.",
    "sharedRemoved": "Le programme de désinstallation s’est terminé. Si vous avez annulé sa fenêtre, le composant peut être encore présent.",
    "restartWindowsAfterRemoval": "Désinstallation terminée. Windows demande un redémarrage.",
    "announcementQuestion": "La prise en charge du Steam Controller (2026) est maintenant disponible dans Weeegus. En possédez-vous un ? Oui : ouvrir les options. Non : continuer normalement.",
    "otherControllers": "Cette fonction est destinée au Steam Controller (2026). SISR peut aussi rediriger d’autres manettes reconnues par Steam Input ; elles ne sont pas validées ici."
});
  Object.assign(messages.en, {
    "confirmMissingLabel": "Controller missing: ask before launching the game",
    "confirmMissingHelp": "On: ask whether to launch without a controller. Off: launch normally without the bridge when no controller is detected.",
    "missingQuestion": "No compatible controller was detected. Launch the game without a controller? Yes: launch normally. No: cancel so you can turn on your controller.",
    "yes": "Yes",
    "no": "No",
    "cancelled": "Launch cancelled.",
    "uninstallButton": "Remove Weeegus bridge",
    "uninstallViiperButton": "Uninstall VIIPER…",
    "uninstallUsbipButton": "Uninstall USBIP-Win2…",
    "uninstallConfirm": "Remove the Weeegus-managed bridge files and its SISR Marker entry? Close Steam and games first. VIIPER, USBIP and other SISR installations will be kept. Configuration and changed shortcut files will be backed up.",
    "sharedConfirm": "This system component is shared with other software, such as SteamlessController. Removing it may stop their controller support. Close Steam, games and affected software. Open its official uninstaller?",
    "closeSteamForRemoval": "Close Steam normally, then retry uninstallation. Steam will not be terminated forcibly.",
    "unsafeRemoval": "Unexpected uninstallation path. No additional deletion was performed. Check Diagnostics.",
    "sharedVersion": "Installed VIIPER differs from the verified version. Uninstall it using Windows Installed Apps.",
    "removed": "Weeegus bridge removed. VIIPER and USBIP remain available to other software.",
    "sharedRemoved": "The uninstaller has finished. If you cancelled its window, the component may still be present.",
    "restartWindowsAfterRemoval": "Uninstallation complete. Windows requires a restart.",
    "announcementQuestion": "Steam Controller (2026) support is now available in Weeegus. Do you own one? Yes: open options. No: continue normally.",
    "otherControllers": "This feature targets Steam Controller (2026). SISR can also redirect other Steam Input controllers; they have not been validated here."
});
  const controllerSections = {
  "fr": [
    "Manettes",
    "Configurez vos manettes et la prise en charge de Steam Input pour vos jeux."
  ],
  "en": [
    "Controllers",
    "Configure your controllers and Steam Input support for your games."
  ],
  "de": [
    "Controller",
    "Konfiguriere deine Controller und Steam Input für deine Spiele."
  ],
  "es": [
    "Mandos",
    "Configura tus mandos y la compatibilidad con Steam Input para tus juegos."
  ],
  "pt-BR": [
    "Controles",
    "Configure seus controles e o suporte ao Steam Input para seus jogos."
  ],
  "it": [
    "Controller",
    "Configura i controller e il supporto Steam Input per i tuoi giochi."
  ],
  "pl": [
    "Kontrolery",
    "Skonfiguruj kontrolery i obsługę Steam Input w swoich grach."
  ],
  "tr": [
    "Kontrolcüler",
    "Oyunlarınız için kontrolcülerinizi ve Steam Input desteğini yapılandırın."
  ],
  "ru": [
    "Контроллеры",
    "Настройте контроллеры и поддержку Steam Input для своих игр."
  ],
  "uk": [
    "Контролери",
    "Налаштуйте контролери та підтримку Steam Input для своїх ігор."
  ],
  "cs": [
    "Ovladače",
    "Nastavte ovladače a podporu Steam Input pro své hry."
  ],
  "zh-CN": [
    "控制器",
    "为游戏配置控制器和 Steam 输入支持。"
  ],
  "ja": [
    "コントローラー",
    "ゲーム用のコントローラーと Steam 入力のサポートを設定します。"
  ],
  "ko": [
    "컨트롤러",
    "게임에 사용할 컨트롤러와 Steam Input 지원을 설정하세요."
  ]
};
  for (const [locale, [controllersNav, controllersDescription]] of Object.entries(controllerSections)) {
    Object.assign(messages[locale] ||= {}, { controllersNav, controllersDescription });
  }
  function text(locale, key) {
    const index = ['title', 'auto', 'help', 'installButton', 'setupButton', 'startButton', 'stopButton', 'diagnosticsButton', 'working', 'closeInfo', 'configButton'].indexOf(key);
    return index >= 0 ? (labels[locale] || labels.en)[index] : (messages[locale]?.[key] || messages.en[key] || messages.en.failed);
  }
  return Object.freeze({ text, locales: Object.keys(labels) });
}));
