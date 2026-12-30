(function () {
  const IS_LINUX = (window.weegus?.platform === 'linux') || /Linux/i.test(navigator.userAgent || '');
  const STEAM_ICON_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 512 512"><path d="M0 0h512v512H0z" fill="none"/><path fill="currentColor" d="M255.8 0C120.2 0 9.2 105.5.4 239c0 .1.1.1.1.2l137.6 56.6q5.55-3.75 12-6.3c9.7-4 19.8-5.8 30-5.3l62.6-91v-1.3c0-53.7 43.6-97.4 97.2-97.4s97.2 43.7 97.2 97.4s-43.6 97.4-97.2 97.4h-2.2l-89.6 64.1c.3 9.9-1.6 19.8-5.5 29.2c-15 36.1-56.7 53.4-92.8 38.3c-22.1-9.2-37.1-28.3-41.9-50.2l-96.9-40C43 435.7 140.5 512 255.9 512c141.4 0 256-114.6 256-256C511.8 114.6 397.2 0 255.8 0m-96.3 392.1L127.8 379c5.6 11.7 15.3 21.5 28.2 26.9c27.9 11.6 60-1.6 71.6-29.6c5.6-13.5 5.6-28.4.1-42c-5.6-13.5-16-24.1-29.6-29.8c-13.4-5.6-27.8-5.4-40.4-.6l32.7 13.6c20.6 8.6 30.3 32.2 21.7 52.8c-8.5 20.6-32.1 30.3-52.6 21.8m245.2-200.2c0-35.8-29.1-64.9-64.8-64.9s-64.8 29.1-64.8 64.9s29.1 64.9 64.8 64.9s64.8-29.1 64.8-64.9m-113.4-.1c0-26.9 21.8-48.8 48.7-48.8s48.7 21.8 48.7 48.8c0 26.9-21.8 48.7-48.7 48.7s-48.7-21.8-48.7-48.7"/></svg>';

  function create({ getGame, setData, render, toast, onEdit, onFavoriteOptimistic, onFavoriteSaved, onAnimatedCoverResume, survival } = {}) {
    const pendingFavoriteWrites = new Set();
    const previewFavoriteOriginals = new Map();
    const previewLaunchKeys = new Set();

    function isSettingsLivePreview() {
      return Boolean(document.body?.classList?.contains('settings-live-preview'));
    }

    function escapeHtml(value = '') {
      return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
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

    function updatePreviewFavoriteLabel(card, isFavorite) {
      if (!card) return;
      const title = card.querySelector?.('.card-body h3')?.textContent?.trim() || t('game.card.gameFallback');
      const favoriteButton = card.querySelector?.('[data-action="favorite"]');
      favoriteButton?.setAttribute?.('aria-label', t(
        isFavorite ? 'game.card.favorite.remove' : 'game.card.favorite.add',
        { title },
      ));
    }

    function blockRealActionInPreview(actionLabel = t('library.action.thisAction')) {
      if (!isSettingsLivePreview()) return false;
      toast?.(t('library.action.previewDisabled', { action: actionLabel }), 'warning');
      return true;
    }

    function getPreviewCard(gameId) {
      const cards = Array.from(document.querySelectorAll('#gameGrid .game-card[data-game-id]'));
      return cards.find((card) => card.dataset.gameId === String(gameId)) || null;
    }

    function toggleFavoritePreview(gameId) {
      const card = getPreviewCard(gameId);
      if (!card) return;

      const favoriteButton = card.querySelector('[data-action="favorite"]');
      const nextFavorite = !card.classList.contains('is-favorite');
      card.classList.toggle('is-favorite', nextFavorite);
      favoriteButton?.classList?.toggle('on', nextFavorite);
      favoriteButton?.setAttribute?.('aria-pressed', nextFavorite ? 'true' : 'false');
      updatePreviewFavoriteLabel(card, nextFavorite);

      card.classList.remove('favorite-feedback');
      window.cancelAnimationFrame?.(card.__weegusFavoritePreviewFrame || 0);
      card.__weegusFavoritePreviewFrame = window.requestAnimationFrame?.(() => {
        card.__weegusFavoritePreviewFrame = 0;
        if (card.isConnected) card.classList.add('favorite-feedback');
      }) || 0;
      window.clearTimeout(card.__weegusFavoritePreviewTimer);
      card.__weegusFavoritePreviewTimer = window.setTimeout(() => {
        card.classList.remove('favorite-feedback');
      }, 720);
    }

    function resetLivePreviewState() {
      const changed = Boolean(previewFavoriteOriginals.size || previewLaunchKeys.size);
      previewFavoriteOriginals.forEach((favorite, gameId) => {
        const card = getPreviewCard(gameId);
        if (!card) return;
        const favoriteButton = card.querySelector('[data-action="favorite"]');
        card.classList.toggle('is-favorite', Boolean(favorite));
        favoriteButton?.classList?.toggle('on', Boolean(favorite));
        favoriteButton?.setAttribute?.('aria-pressed', favorite ? 'true' : 'false');
        updatePreviewFavoriteLabel(card, Boolean(favorite));
      });
      previewFavoriteOriginals.clear();
      previewLaunchKeys.forEach((lockKey) => window.WeeegusLaunchGuard?.release?.(lockKey));
      previewLaunchKeys.clear();
      return changed;
    }

    async function setFavorite(gameId, favorite, event) {
      const game = getGame?.(gameId);
      if (!game) return false;

      const nextFavorite = Boolean(favorite);
      if (isSettingsLivePreview()) {
        if (!previewFavoriteOriginals.has(String(gameId))) {
          previewFavoriteOriginals.set(String(gameId), Boolean(game.favorite));
        }
        if (Boolean(game.favorite) !== nextFavorite) toggleFavoritePreview(gameId);
        return true;
      }
      if (Boolean(game.favorite) === nextFavorite) return true;
      if (pendingFavoriteWrites.has(String(gameId))) return false;

      const previousFavorite = Boolean(game.favorite);
      const survivalBefore = survival?.snapshot?.();
      pendingFavoriteWrites.add(String(gameId));

      // Feedback immédiat : aucune écriture disque, copie d'artwork ou reconstruction
      // de grille ne doit retarder le cœur. L'état est annulé si l'IPC échoue.
      game.favorite = nextFavorite;
      onFavoriteOptimistic?.(gameId, nextFavorite, { feedback: true });

      try {
        const saved = await window.weegus.game.update(gameId, { favorite: nextFavorite });
        setData?.(saved, { invalidateSearchIndex: false, scheduleAnimatedPreload: false });
        if (typeof onFavoriteSaved === 'function') {
          await onFavoriteSaved(gameId, nextFavorite);
        } else {
          render?.({ favoriteFeedbackGameId: '' });
        }
        // Le feedback HP est légèrement retardé pour laisser la confirmation favori
        // se terminer avant Survival. Il provient exclusivement de la différence
        // entre les états signés avant/après renvoyés par le Main.
        survival?.showStateChangeFeedback?.(
          survivalBefore,
          t(nextFavorite ? 'library.survival.favoriteAdded' : 'library.survival.favoriteRemoved'),
          event,
          { floatingDelayMs: 380 },
        );
        return true;
      } catch (error) {
        game.favorite = previousFavorite;
        onFavoriteOptimistic?.(gameId, previousFavorite, { feedback: false, rollback: true });
        toast?.(error.message || t('library.favorite.error'), 'error');
        return false;
      } finally {
        pendingFavoriteWrites.delete(String(gameId));
      }
    }

    async function toggleFavorite(gameId, event) {
      const game = getGame?.(gameId);
      if (!game) return false;
      return setFavorite(gameId, !Boolean(game.favorite), event);
    }

    async function changeCover(gameId) {
      if (blockRealActionInPreview(t('library.action.changeCover'))) return;
      const picked = await window.weegus.dialog.pickArtwork();
      if (!picked) return;
      try {
        setData?.(await window.weegus.game.setCover(gameId, picked));
        render?.();
        toast?.(t('library.cover.updated'), 'success');
      } catch (error) {
        toast?.(error.message || t('library.cover.error'), 'error');
      }
    }

    async function launch(gameId, event) {
      if (blockRealActionInPreview(t('library.action.launchGame'))) {
        const card = getPreviewCard(gameId);
        const lockKey = String(card?.dataset?.launchLockKey || gameId || '');
        if (lockKey) previewLaunchKeys.add(lockKey);
        return;
      }
      if (survival?.blockIfNoHp?.('launch', event)) return;
      const game = getGame?.(gameId);
      const survivalBefore = survival?.snapshot?.();
      try {
        const result = await window.weegus.game.launch(gameId);
        if (result?.cancelled) return;
        if (result?.data) setData?.(result.data);
        toast?.(t('library.launch.starting', { title: game?.title || t('library.launch.gameFallback') }), 'success');
        survival?.showStateChangeFeedback?.(survivalBefore, t('library.survival.gameLaunched'), event);
      } catch (error) {
        // V0.5.9 — le backend rejette ses erreurs sous forme de chaîne : afficher le
        // vrai motif (ex. « Cible introuvable… ») au lieu du générique « Lancement impossible ».
        const message = localizedErrorMessage(error, 'library.launch.error');
        const card = Array.from(document.querySelectorAll('.game-card[data-game-id]'))
          .find((item) => item.dataset.gameId === String(gameId));
        const lockKey = String(card?.dataset?.launchLockKey || `library:${gameId || ''}`).trim();
        if (lockKey) window.WeeegusLaunchGuard?.release?.(lockKey);
        toast?.(message || t('library.launch.error'), 'error');
      }
    }

    function folderCandidates(game = {}) {
      return window.WeeegusLaunchTargets?.folderCandidates?.(game) || [];
    }

    function canOpenFolder(game = {}) {
      return folderCandidates(game).length > 0;
    }

    async function openFolder(gameId) {
      if (blockRealActionInPreview(t('library.action.openFolder'))) return;
      const game = getGame?.(gameId);
      const candidates = folderCandidates(game);
      for (const candidate of candidates) {
        try {
          if (await window.weegus.shell.showItem(candidate)) return;
        } catch (error) {
          window.WeeegusRuntimeDiagnostics?.reportCaught?.('library:open-folder', error, { candidate, gameId }, 'warn');
        }
      }
      toast?.(t('library.folder.error'), 'error');
    }


    let activeSteamDialog = null;

    function closeActiveSteamDialog(value = null) {
      activeSteamDialog?.close?.(value);
      activeSteamDialog = null;
    }

    function showSteamDialog({
      title = 'Steam',
      message = '',
      detail = '',
      confirmLabel = t('steam.dialog.continue'),
      cancelLabel = t('steam.dialog.cancel'),
      danger = false,
      accounts = [],
    } = {}) {
      closeActiveSteamDialog(null);
      return new Promise((resolve) => {
        const overlay = document.createElement('div');
        overlay.className = `steam-confirm-overlay${danger ? ' is-danger' : ''}`;
        overlay.setAttribute('role', 'dialog');
        overlay.setAttribute('aria-modal', 'true');
        overlay.setAttribute('aria-label', title);

        const safeAccounts = Array.isArray(accounts) ? accounts.filter((item) => item?.id) : [];
        const accountHtml = safeAccounts.length
          ? `<div class="steam-account-list" role="listbox" aria-label="${escapeHtml(t('steam.dialog.accountsAria'))}">${safeAccounts.map((account) => `
              <button class="steam-account-choice" type="button" data-steam-account-id="${escapeHtml(account.id)}">
                <span>${escapeHtml(account.name || account.id)}</span>
                <small>${escapeHtml(account.id)}</small>
              </button>`).join('')}
            </div>`
          : '';
        const confirmHtml = safeAccounts.length
          ? ''
          : `<button class="steam-dialog-button steam-dialog-confirm" type="button">${escapeHtml(confirmLabel)}</button>`;

        overlay.innerHTML = `
          <div class="steam-confirm-card">
            <div class="steam-confirm-icon" aria-hidden="true">${STEAM_ICON_SVG}</div>
            <p class="steam-confirm-kicker">Weeegus × Steam</p>
            <h2>${escapeHtml(title)}</h2>
            <strong>${escapeHtml(message)}</strong>
            ${detail ? `<p class="steam-confirm-detail">${escapeHtml(detail)}</p>` : ''}
            ${accountHtml}
            <div class="steam-confirm-actions">
              <button class="steam-dialog-button steam-dialog-cancel" type="button">${escapeHtml(cancelLabel)}</button>
              ${confirmHtml}
            </div>
          </div>
        `;

        let settled = false;
        const finish = (value) => {
          if (settled) return;
          settled = true;
          document.removeEventListener('keydown', onKeyDown, true);
          overlay.classList.remove('is-visible');
          window.setTimeout(() => overlay.remove(), 130);
          if (activeSteamDialog?.overlay === overlay) activeSteamDialog = null;
          resolve(value);
        };
        const onKeyDown = (event) => {
          if (event.key !== 'Escape') return;
          event.preventDefault();
          finish(null);
        };

        activeSteamDialog = { overlay, close: finish };
        overlay.querySelector('.steam-dialog-cancel')?.addEventListener('click', () => finish(null));
        overlay.querySelector('.steam-dialog-confirm')?.addEventListener('click', () => finish(true));
        overlay.querySelectorAll('[data-steam-account-id]').forEach((button) => {
          button.addEventListener('click', () => finish(String(button.dataset.steamAccountId || '')));
        });
        overlay.addEventListener('mousedown', (event) => {
          if (event.target === overlay) finish(null);
        });
        document.addEventListener('keydown', onKeyDown, true);
        document.body.appendChild(overlay);
        window.requestAnimationFrame(() => {
          overlay.classList.add('is-visible');
          const focusTarget = overlay.querySelector('[data-steam-account-id], .steam-dialog-confirm, .steam-dialog-cancel');
          focusTarget?.focus?.({ preventScroll: true });
        });
      });
    }

    function waitForSteamUiPaint() {
      return new Promise((resolve) => {
        window.requestAnimationFrame(() => window.requestAnimationFrame(resolve));
      });
    }

    const STEAM_BACKEND_TRANSLATIONS = [
      [/Aucun compte Steam trouvé\. Lancez Steam une fois/i, 'steam.error.noAccountLaunchFirst'],
      [/Compte Steam introuvable/i, 'steam.error.accountNotFound'],
      [/Aucun compte Steam trouvé/i, 'steam.error.noAccount'],
      [/Steam ne s’est pas fermé correctement/i, 'steam.error.closeFailed'],
      [/Cible de lancement introuvable/i, 'steam.error.targetMissing'],
      [/Exécutable introuvable/i, 'steam.error.executableMissing'],
      [/Compte Steam invalide/i, 'steam.error.invalidAccount'],
      [/Ce jeu n[’']était pas présent dans Steam/i, 'steam.error.notPresent'],
      [/Jeu introuvable/i, 'steam.error.gameNotFound'],
      [/Ajout à Steam impossible/i, 'steam.operation.addError'],
      [/Retrait de Steam impossible/i, 'steam.operation.removeError'],
      [/Opération Steam impossible/i, 'steam.error.operation'],
    ];

    function localizeSteamBackendMessage(value, fallbackKey = 'steam.error.operation') {
      const raw = String(value || '').replace(/^Error:\s*/i, '').trim();
      if (!raw) return t(fallbackKey);
      const match = STEAM_BACKEND_TRANSLATIONS.find(([pattern]) => pattern.test(raw));
      return match ? t(match[1]) : raw;
    }

    function steamMessage(result, fallbackKey = 'steam.operation.done') {
      return localizeSteamBackendMessage(result?.message || result?.error, fallbackKey);
    }

    function weeeeeLettersHtml() {
      return 'Weeeeeee'.split('').map((letter, index) => `<span style="--loader-i:${index}">${letter}</span>`).join('');
    }

    function closeSteamBusyOverlay() {
      document.querySelectorAll('.steam-busy-overlay').forEach((overlay) => overlay.remove());
    }

    function showSteamBusyOverlay(gameId, shouldRemove = false) {
      closeSteamBusyOverlay();
      const game = getGame?.(gameId);
      const overlay = document.createElement('div');
      overlay.className = 'steam-busy-overlay';
      overlay.setAttribute('role', 'status');
      overlay.setAttribute('aria-live', 'polite');
      overlay.innerHTML = `
        <div class="steam-busy-card">
          <div class="steam-busy-orb" aria-hidden="true"></div>
          <p class="steam-busy-kicker">Steam</p>
          <strong>${escapeHtml(t(shouldRemove ? 'steam.busy.removeTitle' : 'steam.busy.addTitle'))}</strong>
          <span>${escapeHtml(game?.title || t('steam.busy.gameFallback'))}</span>
          <div class="steam-busy-weeeee" aria-label="Weeeeeee">${weeeeeLettersHtml()}</div>
          <small>${escapeHtml(t(shouldRemove ? 'steam.busy.removeDetail' : 'steam.busy.addDetail'))}</small>
        </div>
      `;
      document.body.appendChild(overlay);
    }

    function steamNoticeDetails(result = {}, shouldRemove = false) {
      const meta = result.steam || {};
      const firstLine = t(shouldRemove ? 'steam.operation.removeDone' : 'steam.operation.addDone');
      const secondParts = [];
      if (meta.accountName && !shouldRemove) secondParts.push(t('steam.notice.account', { name: meta.accountName }));
      if (Number(meta.artworkCount) > 0 && !shouldRemove) secondParts.push(t('steam.notice.mediaApplied', { count: Number(meta.artworkCount) }));
      if (Number(meta.artworkRemoved) > 0 && shouldRemove) secondParts.push(t('steam.notice.mediaRemoved', { count: Number(meta.artworkRemoved) }));
      secondParts.push(t('steam.notice.restart'));
      return [firstLine, secondParts.join(' • ')].filter(Boolean);
    }

    function showSteamNotice(result = {}, type = 'success', shouldRemove = false) {
      const isError = type === 'error';
      if (isError) {
        toast?.(steamMessage(result, shouldRemove ? 'steam.operation.removeError' : 'steam.operation.addError'), 'error', {
          duration: 4600,
          modalMirror: false,
        });
        return;
      }
      const summary = t(shouldRemove ? 'steam.notice.removed' : 'steam.notice.added');
      const followUp = result?.steamWasRunning ? t('steam.notice.closedTemporarily') : t('steam.notice.restart');
      toast?.(`${summary} — ${followUp}`, result?.steamWasRunning ? 'warning' : 'success', {
        duration: 5600,
        modalMirror: false,
      });
    }

    async function syncSteamShortcut(gameId, shouldRemove = false) {
      const actionLabel = t(shouldRemove ? 'steam.action.remove' : 'steam.action.add');
      if (blockRealActionInPreview(actionLabel)) return;
      const game = getGame?.(gameId);
      if (!game) return;

      const actionConfirmed = await showSteamDialog({
        title: actionLabel,
        message: t(shouldRemove ? 'steam.confirm.removeMessage' : 'steam.confirm.addMessage', {
          title: game.title || t('game.card.gameFallback'),
        }),
        detail: t(shouldRemove ? 'steam.confirm.removeDetail' : 'steam.confirm.addDetail'),
        confirmLabel: actionLabel,
        danger: shouldRemove,
      });
      if (!actionConfirmed) return;

      const options = {};
      try {
        for (let attempt = 0; attempt < 4; attempt += 1) {
          showSteamBusyOverlay(gameId, shouldRemove);
          await waitForSteamUiPaint();
          const result = shouldRemove
            ? await window.weegus.steam.removeShortcut(gameId, options)
            : await window.weegus.steam.addShortcut(gameId, options);
          closeSteamBusyOverlay();

          if (result?.requiresConfirmation === 'closeSteam') {
            const closeConfirmed = await showSteamDialog({
              title: t('steam.close.title'),
              message: t('steam.close.message'),
              detail: t('steam.close.detail'),
              confirmLabel: t('steam.close.confirm'),
              danger: true,
            });
            if (!closeConfirmed) return;
            options.closeSteamConfirmed = true;
            options.steamWasRunning = true;
            continue;
          }

          if (result?.requiresConfirmation === 'chooseAccount') {
            const accountId = await showSteamDialog({
              title: t('steam.account.title'),
              message: t('steam.account.message'),
              detail: t('steam.account.detail'),
              accounts: result.accounts || [],
            });
            if (!accountId) return;
            options.accountId = accountId;
            continue;
          }

          if (!result?.ok) {
            if (result?.data) setData?.(result.data);
            showSteamNotice(result || { error: t('steam.error.operation') }, 'error', shouldRemove);
            return;
          }

          setData?.(result.data);
          render?.();
          showSteamNotice(result, 'success', shouldRemove);
          return;
        }
        showSteamNotice({ error: t('steam.error.incompleteConfirmation') }, 'error', shouldRemove);
      } catch (error) {
        closeSteamBusyOverlay();
        showSteamNotice({ error: error.message || t('steam.error.operation') }, 'error', shouldRemove);
      }
    }

    async function remove(gameId) {
      if (blockRealActionInPreview(t('library.action.deleteGame'))) return;
      if (survival?.blockIfNoHp?.('delete')) return;
      const game = getGame?.(gameId);
      if (!game) return;

      if (window.weegus.game.removeWithOptions) {
        try {
          const result = await window.weegus.game.removeWithOptions(gameId);
          if (result?.cancelled) return;
          setData?.(result.data); render?.();
          onAnimatedCoverResume?.({ assumeFocused: true });
          const doneMessage = result?.launcherLinked
            ? t('sources.removed', { title: game.title || result?.title || '' })
            : t('library.delete.success');
          toast?.(doneMessage, 'success');
        } catch (error) { toast?.(error.message || t('library.delete.error'), 'error'); }
        return;
      }
      const fromLauncher = isLauncherLinkedGame(game);
      const ok = await window.WeeegusConfirmDialog?.ask?.({
        kicker: fromLauncher ? t('sources.remove.kicker') : t('library.delete.kicker'),
        title: fromLauncher ? t('sources.remove.title') : t('library.delete.title'),
        message: fromLauncher
          ? t('sources.remove.message', { title: game.title || t('game.card.gameFallback') })
          : t('library.delete.message', { title: game.title || t('game.card.gameFallback') }),
        detail: fromLauncher ? t('sources.remove.detail') : t('library.delete.detail'),
        confirmLabel: fromLauncher ? t('sources.remove.confirm') : t('library.delete.confirm'),
        cancelLabel: t('steam.dialog.cancel'),
        danger: !fromLauncher,
        icon: 'reset',
      });
      if (!ok) return;

      try {
        const survivalBefore = survival?.snapshot?.();
        setData?.(await window.weegus.game.delete(gameId));
        render?.();
        // La grille est reconstruite après suppression ; on réarme uniquement les médias survivants.
        onAnimatedCoverResume?.({ assumeFocused: true });
        toast?.(t('library.delete.success'), 'success');
        survival?.showStateChangeFeedback?.(survivalBefore, t('library.survival.gameDeleted'));
      } catch (error) {
        toast?.(error.message || t('library.delete.error'), 'error');
      }
    }

    function protectItem(item, disabled) {
      if (!disabled) return item;
      return {
        ...item,
        previewSimulation: true,
        hint: item.hint || t('library.menu.livePreview'),
      };
    }

    // V0.5.10 — Détecte un jeu de bibliothèque ajouté depuis un launcher (quelle que soit
    // l'application d'origine) : on ne propose alors que « Retirer de Weeegus », jamais
    // la suppression de ses fichiers, préfixe ou données.
    function isLauncherLinkedGame(game = {}) {
      const source = game?.source && typeof game.source === 'object' ? game.source : {};
      const provider = String(source.providerId || source.storeId || game?.providerId || game?.storeId || '').trim();
      const external = String(source.externalId || game?.externalId || '').trim();
      const target = String(source.launchTarget || game?.launch?.target || game?.launchTarget || '').trim().toLowerCase();
      return Boolean(provider || external || /^(steam|heroic|com\.epicgames\.launcher|epicgameslauncher|goggalaxy|amazon-games|origin|origin2|uplay|ubisoftconnect|msgamelaunch|ms-xbl-|xbox):/.test(target));
    }

    function isNativeSteamGame(game = {}) {
      const source = game?.source && typeof game.source === 'object' ? game.source : {};
      const providerId = String(source.providerId || game?.providerId || '').trim().toLowerCase();
      const storeId = String(source.storeId || game?.sourceStoreId || game?.storeId || '').trim().toLowerCase();
      const launchTarget = String(source.launchTarget || game?.launch?.target || '').trim().toLowerCase();
      return providerId === 'steam' || storeId === 'steam' || launchTarget.startsWith('steam://');
    }

    function contextMenuItems(game) {
      const isPreview = isSettingsLivePreview();
      const hasSteamShortcut = Boolean(game?.steamShortcutId || game?.steamAppId || game?.steam_shortcut_id || game?.steam_appid);
      const items = [
        protectItem({
          id: 'edit',
          icon: '✎',
          label: t('library.menu.edit'),
          kind: 'default',
          command: () => onEdit?.(game.id),
        }, isPreview),
      ];

      if (!isNativeSteamGame(game)) {
        items.push(protectItem({
          id: 'steam',
          iconSvg: STEAM_ICON_SVG,
          iconKind: 'steam',
          label: t(hasSteamShortcut ? 'steam.action.remove' : 'steam.action.add'),
          kind: hasSteamShortcut ? 'danger' : 'success',
          command: () => syncSteamShortcut(game.id, hasSteamShortcut),
        }, isPreview));
      }

      // « Lancer en Admin » n'a de sens que sous Windows (UAC / PowerShell RunAs) : masqué sous Linux.
      if (!IS_LINUX && /\.exe$/i.test(String(game.launch?.target || '').replace(/^"|"$/g, '')) && !isNativeSteamGame(game)) {
        items.push(protectItem({ id: 'admin', icon: game.launch?.runAsAdmin ? '✓' : '♢',
          label: t('game.menu.runAsAdmin'),
          command: async () => {
            try { setData?.(await window.weegus.game.update(game.id, { launch: { runAsAdmin: !game.launch?.runAsAdmin } })); }
            catch (error) { toast?.(error.message, 'error'); }
          },
        }, isPreview));
      }
      if (window.weegus?.platform === 'linux' && typeof window.weegus?.game?.runInPrefix === 'function') {
        items.push(protectItem({
          id: 'run-in-prefix',
          icon: '▶',
          label: t('game.menu.runInPrefix'),
          kind: 'default',
          command: async () => {
            try {
              const result = await window.weegus.game.runInPrefix(game.id);
              if (result?.ok) toast?.(t('game.toast.programLaunched', { program: result.program }), 'success');
              else if (!result?.cancelled) toast?.(localizedErrorMessage(result?.error, 'game.toast.launchFailed'), 'error');
            } catch (error) {
              toast?.(localizedErrorMessage(error, 'game.toast.launchFailed'), 'error');
            }
          },
        }, isPreview));
      }

      if (canOpenFolder(game)) {
        items.push(protectItem({
          id: 'folder',
          icon: '📁',
          label: t('library.menu.openFolder'),
          kind: 'warning',
          command: () => openFolder(game.id),
        }, isPreview));
      }
      const fromLauncher = isLauncherLinkedGame(game);
      items.push(
        { separator: true },
        protectItem({
          id: fromLauncher ? 'remove-weegus' : 'delete',
          storageGame: game.id,
          icon: fromLauncher ? '−' : '✕',
          label: fromLauncher ? t('sources.remove.confirm') : t('library.menu.delete'),
          kind: fromLauncher ? 'warning' : 'danger',
          command: () => remove(game.id),
        }, isPreview),
      );
      return items;
    }

    function showMenu(gameId, anchorElement, event) {
      const game = getGame?.(gameId);
      if (!game) return;

      // Le menu doit naître naturellement à l'endroit exact du clic :
      // son coin haut/gauche est posé sur le point cliqué, puis il est seulement
      // ajusté si la fenêtre est trop proche du bord.
      const x = event?.clientX || anchorElement?.getBoundingClientRect?.()?.left || 0;
      const y = event?.clientY || anchorElement?.getBoundingClientRect?.()?.top || 0;

      window.WeeegusContextMenu?.show({
        x,
        y,
        width: 206,
        items: contextMenuItems(game),
      });
    }

    return {
      resetLivePreviewState,
      launch,
      setFavorite,
      toggleFavorite,
      changeCover,
      openFolder,
      syncSteamShortcut,
      remove,
      contextMenuItems,
      showMenu,
    };
  }

  window.WeeegusGameActions = {
    create,
  };
}());
