(function () {
  const t = (key, variables = {}) => window.WeeegusI18n?.t?.(key, variables) || String(key || '');
  const AUTO_UPDATE_INTERVAL_MS = 60 * 60 * 1000;

  const LEGACY_MESSAGE_KEYS = new Map([
    ['Weeegus est déjà à jour.', 'update.upToDate'],
    ['Mise à jour Windows empaquetée disponible.', 'update.service.packagedAvailable'],
    ['Nouvelle version détectée, mais son package Windows vérifié n’est pas encore disponible.', 'update.service.packageNotReady'],
    ['Téléchargement vérifié. Prêt à installer.', 'update.service.downloadVerified'],
    ['Téléchargement vérifié, mais updater.exe est absent ou invalide.', 'update.service.updaterMissing'],
    ['Téléchargement vérifié. L’installation automatique nécessite la version Windows empaquetée.', 'update.service.packagedRequired'],
    ['Installation externe lancée. Weeegus va se fermer puis redémarrer.', 'update.service.externalStarted'],
    ['Aucun package vérifié par le dernier contrôle de version.', 'update.service.noVerifiedPackage'],
    ['La demande ne correspond pas au dernier manifest vérifié.', 'update.service.requestMismatch'],
    ['Le manifest ne fournit pas un ZIP Windows empaqueté compatible.', 'update.service.packageTypeInvalid'],
    ['Le téléchargement de mise à jour doit utiliser HTTPS.', 'update.service.httpsRequired'],
    ['Le SHA-256 du ZIP est absent ou invalide.', 'update.service.shaMissing'],
    ['Trop de redirections pendant le téléchargement.', 'update.service.tooManyRedirects'],
    ['Redirection de mise à jour non HTTPS refusée.', 'update.service.redirectHttpsRefused'],
    ['ZIP de mise à jour vérifié introuvable.', 'update.service.installZipMissing'],
    ['Le ZIP ne correspond pas au téléchargement vérifié de cette session.', 'update.service.installPackageMismatch'],
    ['L’installation automatique est disponible uniquement dans la version Windows empaquetée.', 'update.service.installPackagedOnly'],
    ['updater.exe est absent ou invalide. L’installation est interrompue sans toucher à Weeegus.', 'update.service.updaterMissingSafe'],
    ['updater.exe n’a pas confirmé son démarrage.', 'update.service.updaterNoStart'],
  ]);

  function currentLocale() {
    const locale = window.WeeegusI18n?.getLocale?.() || 'fr';
    return ({ fr: 'fr-FR', en: 'en-US', es: 'es-ES', de: 'de-DE', 'pt-BR': 'pt-BR', it: 'it-IT', pl: 'pl-PL', tr: 'tr-TR', ru: 'ru-RU', uk: 'uk-UA', cs: 'cs-CZ', 'zh-CN': 'zh-CN', ja: 'ja-JP', ko: 'ko-KR' })[locale] || 'fr-FR';
  }

  function formatSize(value) {
    const number = Number(value || 0);
    if (!Number.isFinite(number) || number <= 0) return '';
    const units = [t('update.size.bytes'), t('update.size.kilobytes'), t('update.size.megabytes'), t('update.size.gigabytes')];
    let size = number;
    let unit = 0;
    while (size >= 1024 && unit < units.length - 1) {
      size /= 1024;
      unit += 1;
    }
    const formatter = new Intl.NumberFormat(currentLocale(), {
      minimumFractionDigits: unit === 0 ? 0 : 1,
      maximumFractionDigits: unit === 0 ? 0 : 1,
    });
    return `${formatter.format(unit === 0 ? Math.round(size) : size)} ${units[unit]}`;
  }

  function escapeHtml(value) {
    return String(value || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function cleanMessage(value = '', fallback = '') {
    return window.WeeegusDom?.cleanUserMessage?.(value, fallback) || String(fallback || '');
  }

  function messageDescriptor(source, fallbackKey = '') {
    if (source && typeof source === 'object' && !(source instanceof Error)) {
      const key = String(source.messageKey || source.message_key || '').trim();
      if (key) {
        const variables = source.messageVars && typeof source.messageVars === 'object'
          ? { ...source.messageVars }
          : source.message_vars && typeof source.message_vars === 'object'
            ? { ...source.message_vars }
            : {};
        return { key, variables, raw: String(source.message || '') };
      }
      if ('message' in source) return messageDescriptor(source.message, fallbackKey);
    }

    const rawSource = source instanceof Error ? source.message : source;
    const value = String(cleanMessage(rawSource, '') || '')
      .replace(/^Error:\s*/i, '')
      .trim();
    const exactKey = LEGACY_MESSAGE_KEYS.get(value);
    if (exactKey) return { key: exactKey, variables: {}, raw: value };

    const patterns = [
      [/^Vérification impossible\s*:\s*(.+)$/i, 'update.checkFailedWithDetail'],
      [/^Téléchargement impossible\s*:\s*(.+)$/i, 'update.downloadFailedWithDetail'],
      [/^Téléchargement interrompu\s*:\s*(.+)$/i, 'update.downloadInterruptedWithDetail'],
      [/^Validation impossible\s*:\s*(.+)$/i, 'update.validationFailedWithDetail'],
      [/^Écriture impossible\s*:\s*(.+)$/i, 'update.writeFailedWithDetail'],
      [/^Lancement de updater\.exe impossible\s*:\s*(.+)$/i, 'update.service.updaterLaunchFailedWithDetail'],
      [/^Installation impossible\s*:\s*(.+)$/i, 'update.installFailedWithDetail'],
    ];
    for (const [pattern, key] of patterns) {
      const match = value.match(pattern);
      if (match) return { key, variables: { detail: match[1] }, raw: value };
    }

    if (value) return { key: '', variables: {}, raw: value };
    return fallbackKey ? { key: fallbackKey, variables: {}, raw: '' } : { key: '', variables: {}, raw: '' };
  }

  function renderMessage(descriptor, fallbackKey = '') {
    const normalized = descriptor?.key || descriptor?.raw !== undefined
      ? descriptor
      : messageDescriptor(descriptor, fallbackKey);
    if (normalized?.key) return t(normalized.key, normalized.variables || {});
    if (normalized?.raw) return String(normalized.raw);
    return fallbackKey ? t(fallbackKey) : '';
  }

  function translateServiceMessage(source = '', fallbackKey = '') {
    return renderMessage(messageDescriptor(source, fallbackKey), fallbackKey);
  }

  function normalizeUpdateChannel(value = 'stable') {
    return String(value || '').trim().toLowerCase() === 'beta' ? 'beta' : 'stable';
  }

  function normalizeInfo(info = {}) {
    return {
      ok: Boolean(info.ok),
      channel: normalizeUpdateChannel(info.channel || info.requestedChannel),
      requestedChannel: normalizeUpdateChannel(info.requestedChannel || info.channel),
      aheadOfChannel: Boolean(info.aheadOfChannel),
      updateAvailable: Boolean(info.updateAvailable),
      currentVersion: String(info.currentVersion || ''),
      latestVersion: String(info.latestVersion || ''),
      downloadUrl: String(info.downloadUrl || ''),
      releaseUrl: String(info.releaseUrl || ''),
      mandatory: Boolean(info.mandatory),
      minimumVersion: String(info.minimumVersion || ''),
      releaseDate: String(info.releaseDate || ''),
      sha256: String(info.sha256 || ''),
      crc32: String(info.crc32 || ''),
      size: Number(info.size || 0) || 0,
      packageType: String(info.packageType || ''),
      packageCompatible: Boolean(info.packageCompatible),
      downloadReady: Boolean(info.downloadReady),
      fileName: String(info.fileName || ''),
      installChannel: String(info.installChannel || ''),
      managedBy: String(info.managedBy || ''),
      changelog: Array.isArray(info.changelog) ? info.changelog.map((line) => String(line || '')).filter(Boolean) : [],
      message: String(info.message || ''),
      messageKey: String(info.messageKey || info.message_key || ''),
      messageVars: info.messageVars && typeof info.messageVars === 'object'
        ? { ...info.messageVars }
        : info.message_vars && typeof info.message_vars === 'object'
          ? { ...info.message_vars }
          : {},
    };
  }

  function create({
    dialog,
    checkButton,
    channelSelect,
    channelDescription,
    statusElement,
    aboutButton,
    closeButtons = [],
    getData,
    setData,
    toast,
  } = {}) {
    let currentInfo = null;
    let removeProgressListener = null;
    let operationToken = 0;
    let operationRunning = false;
    let updateCheckPromise = null;
    let automaticCheckTimer = null;
    let automaticChecksStarted = false;
    let lastCompletedCheckAt = 0;
    let lastAutomaticNotificationVersion = '';
    let manualCheckRunning = false;
    let aboutStatusState = null;
    let dialogStatusState = { descriptor: messageDescriptor('', 'update.ready'), tone: 'muted' };
    let applyState = { textKey: 'update.apply', disabled: false, titleDescriptor: null };
    let progressState = { downloaded: 0, total: 0 };
    let updateChannel = normalizeUpdateChannel(getData?.()?.settings?.updates?.channel);
    let channelRevision = 0;
    let channelSaveRunning = false;

    function isSettingsLivePreview() {
      return Boolean(document.body?.classList?.contains('settings-live-preview'));
    }

    function showPreviewSimulation(actionLabel = t('library.action.thisAction')) {
      toast?.(t('library.action.previewDisabled', { action: actionLabel }), 'warning');
    }

    function automaticCheckRemainingDelay(now = Date.now()) {
      if (!lastCompletedCheckAt) return 0;
      return Math.max(0, AUTO_UPDATE_INTERVAL_MS - (now - lastCompletedCheckAt));
    }

    function elements() {
      return {
        current: dialog?.querySelector?.('[data-update-current]'),
        latest: dialog?.querySelector?.('[data-update-latest]'),
        date: dialog?.querySelector?.('[data-update-date]'),
        badge: dialog?.querySelector?.('[data-update-badge]'),
        changelog: dialog?.querySelector?.('[data-update-changelog]'),
        status: dialog?.querySelector?.('[data-update-status]'),
        progress: dialog?.querySelector?.('[data-update-progress]'),
        size: dialog?.querySelector?.('[data-update-size]'),
        apply: dialog?.querySelector?.('[data-update-apply]'),
      };
    }

    function channelDescriptionKey(channel = updateChannel) {
      return normalizeUpdateChannel(channel) === 'beta'
        ? 'about.updates.channel.betaDescription'
        : 'about.updates.channel.stableDescription';
    }

    function syncChannelUi() {
      updateChannel = normalizeUpdateChannel(getData?.()?.settings?.updates?.channel || updateChannel);
      if (channelSelect) {
        channelSelect.value = updateChannel;
        channelSelect.disabled = channelSaveRunning;
      }
      if (channelDescription) channelDescription.textContent = t(channelDescriptionKey(updateChannel));
      const card = channelSelect?.closest?.('.about-update-card');
      if (card) card.dataset.updateChannel = updateChannel;
    }

    function clearUpdateIndicator() {
      if (!aboutButton) return;
      aboutButton.classList.remove('has-update');
      aboutButton.dataset.updateAvailable = 'false';
      const label = t('topbar.about');
      aboutButton.title = label;
      aboutButton.setAttribute('aria-label', label);
    }

    async function persistUpdateChannel(nextValue, { skipCheck = false } = {}) {
      const requested = normalizeUpdateChannel(nextValue);
      const previous = updateChannel;
      if (requested === previous || channelSaveRunning) {
        syncChannelUi();
        return false;
      }

      if (isSettingsLivePreview()) {
        updateChannel = requested;
        if (channelSelect) channelSelect.value = requested;
        if (channelDescription) channelDescription.textContent = t(channelDescriptionKey(requested));
        const card = channelSelect?.closest?.('.about-update-card');
        if (card) card.dataset.updateChannel = requested;
        showPreviewSimulation(t('about.updates.channelLabel'));
        return false;
      }

      if (requested === 'beta') {
        const accepted = await window.WeeegusConfirmDialog?.ask?.({
          kicker: t('about.updates.channel.betaConfirmKicker'),
          title: t('about.updates.channel.betaConfirmTitle'),
          message: t('about.updates.channel.betaConfirmMessage'),
          detail: t('about.updates.channel.betaConfirmDetail'),
          confirmLabel: t('about.updates.channel.betaConfirmAction'),
          cancelLabel: t('common.cancel'),
          danger: false,
          icon: 'backup',
          variant: 'beta-channel-warning',
        });
        if (!accepted) {
          if (channelSelect) channelSelect.value = previous;
          return false;
        }
      }

      channelSaveRunning = true;
      syncChannelUi();
      try {
        const nextData = await window.weegus?.update?.setChannel?.(requested);
        if (!nextData) throw new Error(t('about.updates.channel.saveError'));
        setData?.(nextData);
        updateChannel = normalizeUpdateChannel(nextData?.settings?.updates?.channel || requested);
        channelRevision += 1;
        updateCheckPromise = null;
        currentInfo = null;
        lastAutomaticNotificationVersion = '';
        aboutStatusState = null;
        clearUpdateIndicator();
        syncChannelUi();
        toast?.(t('about.updates.channel.changed', { channel: updateChannel === 'beta' ? 'Beta' : 'Stable' }), 'success');
        if (!skipCheck) void checkForUpdate({ automatic: true, force: true });
        return true;
      } catch (error) {
        updateChannel = previous;
        if (channelSelect) channelSelect.value = previous;
        toast?.(error?.message || t('about.updates.channel.saveError'), 'error');
        return false;
      } finally {
        channelSaveRunning = false;
        syncChannelUi();
      }
    }

    function renderAboutStatus() {
      if (!statusElement) return;
      const message = aboutStatusState ? renderMessage(aboutStatusState.descriptor) : '';
      statusElement.textContent = message;
      statusElement.dataset.updateTone = aboutStatusState?.tone || 'muted';
      statusElement.hidden = !message;
    }

    function setAboutStatus(source, tone = 'muted', fallbackKey = '') {
      aboutStatusState = { descriptor: messageDescriptor(source, fallbackKey), tone };
      renderAboutStatus();
    }

    function syncAboutUpdateIndicator(info = currentInfo || {}) {
      if (!aboutButton || !info?.ok) return;
      const available = Boolean(info.updateAvailable);
      const version = String(info.latestVersion || '').trim();
      aboutButton.classList.toggle('has-update', available);
      aboutButton.dataset.updateAvailable = available ? 'true' : 'false';
      const label = available
        ? version
          ? t('topbar.about.updateAvailableVersion', { version })
          : t('topbar.about.updateAvailable')
        : t('topbar.about');
      aboutButton.title = label;
      aboutButton.setAttribute('aria-label', label);
    }

    function notifyUpdateAvailable(info = {}, { automatic = false } = {}) {
      const version = String(info.latestVersion || '').trim();
      const message = version
        ? t('update.toastAvailableVersion', { version })
        : t('update.toastAvailable');
      toast?.(message, 'success', {
        duration: automatic ? 9000 : 7000,
        variant: 'update-available',
      });
    }

    function renderProgress() {
      const els = elements();
      const downloaded = Number(progressState.downloaded || 0);
      const total = Number(progressState.total || 0);
      const ratio = total > 0 ? Math.max(0, Math.min(1, downloaded / total)) : 0;
      if (els.progress) els.progress.value = ratio;
      if (els.size) els.size.textContent = total > 0
        ? `${formatSize(downloaded)} / ${formatSize(total)}`
        : formatSize(downloaded);
    }

    function setProgress(downloaded = 0, total = 0) {
      progressState = { downloaded: Number(downloaded || 0), total: Number(total || 0) };
      renderProgress();
    }

    function renderDialogStatus() {
      const status = elements().status;
      if (!status) return;
      status.textContent = renderMessage(dialogStatusState.descriptor);
      status.dataset.updateTone = dialogStatusState.tone || 'muted';
    }

    function setDialogStatus(source, tone = 'muted', fallbackKey = '') {
      dialogStatusState = { descriptor: messageDescriptor(source, fallbackKey), tone };
      renderDialogStatus();
    }

    function renderApplyState() {
      const apply = elements().apply;
      if (!apply) return;
      apply.textContent = applyState.textKey ? t(applyState.textKey, applyState.textVariables || {}) : String(applyState.text || '');
      apply.disabled = Boolean(applyState.disabled);
      apply.title = applyState.titleDescriptor ? renderMessage(applyState.titleDescriptor) : '';
      apply.setAttribute('aria-busy', operationRunning ? 'true' : 'false');
    }

    function setApplyState({ textKey = '', text = '', textVariables = {}, disabled = false, titleSource = null, titleKey = '' } = {}) {
      applyState = {
        textKey,
        text,
        textVariables: { ...textVariables },
        disabled: Boolean(disabled),
        titleDescriptor: titleSource !== null
          ? messageDescriptor(titleSource, titleKey)
          : titleKey
            ? messageDescriptor('', titleKey)
            : null,
      };
      renderApplyState();
    }

    function renderChangelog(lines = currentInfo?.changelog || []) {
      const container = elements().changelog;
      if (!container) return;
      const items = Array.isArray(lines) && lines.length ? lines : [t('update.fallbackChangelog')];
      container.innerHTML = items.map((line) => `<li><span aria-hidden="true">✓</span><p>${escapeHtml(line)}</p></li>`).join('');
    }

    function renderInfo() {
      if (!currentInfo) return;
      const els = elements();
      if (els.current) els.current.textContent = currentInfo.currentVersion || '—';
      const installed = document.querySelector('#aboutInstalledVersion');
      if (installed && currentInfo.currentVersion) installed.textContent = currentInfo.currentVersion;
      if (els.latest) els.latest.textContent = currentInfo.latestVersion || '—';
      if (els.date) {
        els.date.textContent = currentInfo.releaseDate
          ? t('update.releaseDate', { date: currentInfo.releaseDate })
          : t('update.releaseDateUnknown');
      }
      if (els.badge) {
        els.badge.textContent = currentInfo.mandatory ? t('update.mandatory') : t('update.available');
        els.badge.dataset.updateBadge = currentInfo.mandatory ? 'mandatory' : 'available';
      }
      renderChangelog(currentInfo.changelog);
    }

    function refreshTranslations() {
      window.WeeegusI18n?.apply?.(dialog || document);
      if (checkButton) checkButton.textContent = manualCheckRunning ? t('update.checking') : t('about.updates.check');
      syncChannelUi();
      renderAboutStatus();
      renderInfo();
      renderDialogStatus();
      renderApplyState();
      renderProgress();
      syncAboutUpdateIndicator(currentInfo || {});
    }

    function openDialog(info) {
      if (!dialog) return;
      currentInfo = normalizeInfo(info);
      operationToken += 1;
      operationRunning = false;
      removeProgressListener?.();
      removeProgressListener = null;

      renderInfo();
      setProgress(0, currentInfo.size || 0);
      if (currentInfo.downloadReady) {
        setDialogStatus('', 'muted', 'update.readyToInstall');
        setApplyState({ textKey: 'update.apply', disabled: false });
      } else {
        setDialogStatus(currentInfo, 'error', 'update.packageUnavailable');
        setApplyState({
          textKey: 'update.apply',
          disabled: true,
          titleSource: currentInfo,
          titleKey: 'update.packageUnavailable',
        });
      }

      if (window.WeeegusModalMotion?.open) window.WeeegusModalMotion.open(dialog);
      else dialog.showModal?.();
    }

    function requestUpdateInfo() {
      if (!window.weegus?.update?.check) return Promise.resolve(null);
      // Le contrôleur est créé avant loadData(). Il doit donc relire la source
      // de vérité au moment du contrôle, et non conserver la valeur Stable
      // capturée lorsque state.data était encore vide.
      syncChannelUi();
      if (updateCheckPromise) return updateCheckPromise;
      const requestedChannel = updateChannel;
      const requestedRevision = channelRevision;
      const promise = Promise.resolve()
        .then(() => window.weegus.update.check(requestedChannel))
        .then((info) => {
          if (requestedRevision !== channelRevision || requestedChannel !== updateChannel) return null;
          return normalizeInfo(info);
        })
        .finally(() => {
          if (requestedRevision === channelRevision) lastCompletedCheckAt = Date.now();
          if (updateCheckPromise === promise) updateCheckPromise = null;
        });
      updateCheckPromise = promise;
      return promise;
    }

    async function checkForUpdate(options = {}) {
      const automatic = options?.automatic === true;
      if (!window.weegus?.update?.check) return null;
      if (isSettingsLivePreview()) {
        if (!automatic) showPreviewSimulation(t('about.updates.check'));
        return null;
      }

      if (!automatic) {
        manualCheckRunning = true;
        if (checkButton) {
          checkButton.disabled = true;
          checkButton.textContent = t('update.checking');
        }
        setAboutStatus('', 'working', 'update.checkingStatus');
      }

      try {
        const info = await requestUpdateInfo();
        if (!info) return null;
        currentInfo = info;
        syncAboutUpdateIndicator(info);

        if (!info.ok) {
          if (!automatic) {
            setAboutStatus(info, 'error', 'update.checkFailed');
            toast?.(translateServiceMessage(info, 'update.checkFailedFull'), 'error');
          }
          return info;
        }

        if (!info.updateAvailable) {
          // Canal géré en dehors de l'application (gestionnaire de paquets) : on informe sans jamais proposer d'installation.
          if (info.managedBy && info.messageKey) {
            setAboutStatus(info, 'muted');
            if (!automatic) toast?.(translateServiceMessage(info, 'update.upToDate'), 'success');
            return info;
          }
          const fallbackKey = info.aheadOfChannel ? 'update.channel.stableAhead' : 'update.upToDate';
          setAboutStatus(info, info.aheadOfChannel ? 'muted' : 'success', fallbackKey);
          if (!automatic) toast?.(translateServiceMessage(info, fallbackKey), info.aheadOfChannel ? 'warning' : 'success');
          return info;
        }

        setAboutStatus({ messageKey: 'update.newVersionAvailable', messageVars: { version: info.latestVersion } }, 'success');
        if (automatic) {
          if (info.latestVersion && info.latestVersion !== lastAutomaticNotificationVersion) {
            lastAutomaticNotificationVersion = info.latestVersion;
            notifyUpdateAvailable(info, { automatic: true });
          }
          return info;
        }

        notifyUpdateAvailable(info);
        openDialog(info);
        return info;
      } catch (error) {
        if (!automatic) {
          setAboutStatus(error, 'error', 'update.checkFailedFull');
          toast?.(translateServiceMessage(error, 'update.checkFailedFull'), 'error');
        }
        return null;
      } finally {
        if (!automatic) {
          manualCheckRunning = false;
          if (checkButton) {
            checkButton.disabled = false;
            checkButton.textContent = t('about.updates.check');
          }
        }
      }
    }

    function scheduleNextAutomaticCheck(delay = AUTO_UPDATE_INTERVAL_MS) {
      if (!automaticChecksStarted) return;
      if (automaticCheckTimer) window.clearTimeout(automaticCheckTimer);
      const safeDelay = Math.max(1000, Number(delay) || AUTO_UPDATE_INTERVAL_MS);
      automaticCheckTimer = window.setTimeout(() => {
        automaticCheckTimer = null;
        void runAutomaticCheck();
      }, safeDelay);
    }

    async function runAutomaticCheck({ force = false } = {}) {
      if (!automaticChecksStarted || !window.weegus?.update?.check) return null;
      const remainingDelay = automaticCheckRemainingDelay();
      if (!force && remainingDelay > 0) {
        scheduleNextAutomaticCheck(remainingDelay);
        return null;
      }
      const result = await checkForUpdate({ automatic: true });
      if (automaticChecksStarted) scheduleNextAutomaticCheck(AUTO_UPDATE_INTERVAL_MS);
      return result;
    }

    function handleAutomaticCheckResume() {
      if (!automaticChecksStarted || document.visibilityState === 'hidden') return;
      void runAutomaticCheck();
    }

    function startAutomaticChecks() {
      if (automaticChecksStarted || !window.weegus?.update?.check) return;
      // initializeRenderer() appelle cette méthode après loadData(). Cette
      // resynchronisation garantit que le premier contrôle automatique utilise
      // le canal réellement persisté, même si le contrôleur a été créé avant.
      syncChannelUi();
      automaticChecksStarted = true;
      window.addEventListener('online', handleAutomaticCheckResume);
      window.addEventListener('focus', handleAutomaticCheckResume);
      document.addEventListener('visibilitychange', handleAutomaticCheckResume);
      void runAutomaticCheck({ force: true });
    }

    function stopAutomaticChecks() {
      if (!automaticChecksStarted) return;
      automaticChecksStarted = false;
      if (automaticCheckTimer) window.clearTimeout(automaticCheckTimer);
      automaticCheckTimer = null;
      window.removeEventListener('online', handleAutomaticCheckResume);
      window.removeEventListener('focus', handleAutomaticCheckResume);
      document.removeEventListener('visibilitychange', handleAutomaticCheckResume);
    }

    async function downloadAndInstall() {
      if (isSettingsLivePreview()) {
        showPreviewSimulation(t('update.apply'));
        return;
      }
      if (!currentInfo?.downloadReady || operationRunning) return;

      // L'élévation Windows (updater.exe) n'existe pas sous Linux : l'installation utilisateur se fait sans autorisation.
      if (window.weegus?.platform === 'windows') {
        const elevationAccepted = await window.WeeegusConfirmDialog?.ask?.({
          kicker: t('update.elevation.kicker'),
          title: t('update.elevation.title'),
          message: t('update.elevation.message'),
          detail: t('update.elevation.detail'),
          confirmLabel: t('update.elevation.confirm'),
          cancelLabel: t('common.cancel'),
          danger: false,
          icon: 'shield',
          variant: 'updater-elevation-warning',
        });
        if (!elevationAccepted) {
          setDialogStatus('', 'muted', 'update.elevation.cancelled');
          return;
        }
      }

      const token = ++operationToken;
      operationRunning = true;
      setApplyState({ textKey: 'update.downloading', disabled: true });
      setDialogStatus('', 'working', 'update.downloadInProgress');
      setProgress(0, currentInfo.size || 0);

      removeProgressListener?.();
      removeProgressListener = window.weegus?.update?.onDownloadProgress?.((payload) => {
        if (token !== operationToken) return;
        setProgress(Number(payload.downloaded || 0), Number(payload.total || currentInfo.size || 0));
      }) || null;

      try {
        const downloadResult = await window.weegus.update.download(currentInfo);
        removeProgressListener?.();
        removeProgressListener = null;
        if (token !== operationToken) return;

        if (!downloadResult?.ok) {
          operationRunning = false;
          setDialogStatus(downloadResult, 'error', 'update.downloadFailed');
          setApplyState({ textKey: 'update.retry', disabled: false });
          return;
        }

        const downloadedFile = String(downloadResult.filePath || '').trim();
        setProgress(
          downloadResult.bytesDownloaded || downloadResult.totalBytes || currentInfo.size || 1,
          downloadResult.totalBytes || downloadResult.bytesDownloaded || currentInfo.size || 1,
        );

        if (!downloadResult.installAvailable || !downloadedFile) {
          operationRunning = false;
          setDialogStatus(downloadResult, 'error', 'update.installUnavailable');
          setApplyState({
            textKey: 'update.installUnavailable',
            disabled: true,
            titleSource: downloadResult,
            titleKey: 'update.installUnavailable',
          });
          return;
        }

        setApplyState({ textKey: 'update.installing', disabled: true });
        setDialogStatus('', 'working', 'update.launchingInstall');
        const installResult = await window.weegus.update.install(downloadedFile, {
          locale: window.WeeegusI18n?.getLocale?.() || 'fr',
          channel: updateChannel,
        });
        if (token !== operationToken) return;

        if (!installResult?.ok) {
          operationRunning = false;
          setDialogStatus(installResult, 'error', 'update.installFailed');
          setApplyState({
            textKey: installResult?.pendingExternalUpdater ? 'update.updaterUnavailable' : 'update.retry',
            disabled: Boolean(installResult?.pendingExternalUpdater),
            titleSource: installResult,
            titleKey: 'update.installFailed',
          });
          return;
        }

        setDialogStatus(installResult, 'success', 'update.installLaunched');
        setApplyState({ textKey: 'update.restarting', disabled: true });
      } catch (error) {
        if (token !== operationToken) return;
        removeProgressListener?.();
        removeProgressListener = null;
        operationRunning = false;
        setDialogStatus(error, 'error', 'update.updateFailed');
        setApplyState({ textKey: 'update.retry', disabled: false });
      }
    }

    function close() {
      operationToken += 1;
      operationRunning = false;
      removeProgressListener?.();
      removeProgressListener = null;
      if (window.WeeegusWorkspaceStack?.isEnabled?.() && window.WeeegusWorkspaceStack?.closeToLibrary) {
        window.WeeegusWorkspaceStack.closeToLibrary('cancel');
      } else if (window.WeeegusModalMotion?.close) {
        window.WeeegusModalMotion.close(dialog, 'cancel');
      } else {
        dialog?.close?.('cancel');
      }
    }

    function bind() {
      syncChannelUi();
      checkButton?.addEventListener('click', checkForUpdate);
      channelSelect?.addEventListener('change', () => { void persistUpdateChannel(channelSelect.value); });
      closeButtons.forEach((button) => button?.addEventListener('click', close));
      dialog?.addEventListener('cancel', (event) => {
        event.preventDefault();
        close();
      });
      dialog?.addEventListener('click', (event) => {
        if (event.target === dialog) close();
      });
      elements().apply?.addEventListener('click', downloadAndInstall);
      window.addEventListener('weegus:live-preview-layout-change', (event) => {
        if (event?.detail?.enabled === false) syncChannelUi();
      });
    }

    return {
      bind,
      checkForUpdate,
      startAutomaticChecks,
      stopAutomaticChecks,
      openDialog,
      refreshTranslations,
      getUpdateChannel: () => updateChannel,
      syncChannelFromData: syncChannelUi,
      setUpdateChannel: persistUpdateChannel,
    };
  }

  window.WeeegusUpdateDialog = { create, translateServiceMessage };
})();
