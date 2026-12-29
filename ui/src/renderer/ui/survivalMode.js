(function () {
  const t = (key, variables = {}) => window.WeeegusI18n?.t?.(key, variables) || String(key || '');
  const rules = window.WeeegusSurvivalRules;
  const DEFAULT_HP = 100;
  const MAX_HP = rules?.MAX_HP || 100;
  const ABOUT_CLICK_TIMEOUT_MS = 6000;
  const MISS_CLICK_DEBOUNCE_MS = 180;
  const EASTER_EGG_TOTAL = 3;
  const EASTER_EGG_DISCOVERY_RESET_VERSION = '0.4.240';
  const SURVIVAL_SCRIPT_URL = document.currentScript?.src || new URL('ui/survivalMode.js', document.baseURI).href;
  const SURVIVAL_ACTIVATION_ART_URL = new URL('../assets/Weeegus_Survival_Activation.png', SURVIVAL_SCRIPT_URL).href;
  const SURVIVAL_ACTIVATION_FALLBACK_URL = new URL('../assets/Weeegus_Survival.png', SURVIVAL_SCRIPT_URL).href;
  const SURVIVAL_ACTIVATION_PRELOAD = new Image();
  SURVIVAL_ACTIVATION_PRELOAD.decoding = 'async';
  SURVIVAL_ACTIVATION_PRELOAD.src = SURVIVAL_ACTIVATION_ART_URL;

  function isPlainObject(value) {
    return Boolean(value && typeof value === 'object' && !Array.isArray(value));
  }

  function clampHp(value) {
    return rules?.clampHp?.(value) ?? DEFAULT_HP;
  }

  function normalizeSurvival(settings = {}) {
    const source = isPlainObject(settings.survival) ? settings.survival : {};
    return rules?.normalize?.(source, settings) || {
      enabled: Boolean(source.enabled ?? settings.hp_mode_enabled ?? false),
      hp: clampHp(source.hp ?? settings.hp_value ?? DEFAULT_HP),
      maxHp: MAX_HP,
      categoryBonusCount: Math.max(0, Math.round(Number(source.categoryBonusCount) || 0)),
    };
  }

  function normalizeEasterEggs(settings = {}) {
    const source = isPlainObject(settings.easterEggs) ? settings.easterEggs : {};
    const discovered = isPlainObject(source.discovered) ? source.discovered : {};
    const game = isPlainObject(source.weegusGame) ? source.weegusGame : {};
    const resetDiscoveries = String(source.discoveryResetVersion || '') !== EASTER_EGG_DISCOVERY_RESET_VERSION;
    return {
      ...source,
      total: EASTER_EGG_TOTAL,
      discoveryResetVersion: EASTER_EGG_DISCOVERY_RESET_VERSION,
      discovered: {
        ...discovered,
        weegusSound: resetDiscoveries ? false : Boolean(discovered.weegusSound),
        survival: resetDiscoveries ? false : Boolean(discovered.survival),
        weegusGame: resetDiscoveries ? false : Boolean(discovered.weegusGame),
      },
      weegusGame: {
        ...game,
        bestScore: Math.max(0, Math.floor(Number(game.bestScore) || 0)),
      },
    };
  }

  function hpTone(hp) {
    if (hp < 30) return 'danger';
    if (hp < 60) return 'warning';
    return 'safe';
  }

  function topNoticeKind(kind = 'info') {
    if (kind === 'success' || kind === 'positive') return 'positive';
    if (kind === 'warning' || kind === 'error' || kind === 'negative') return 'negative';
    return 'info';
  }

  function snapshotPointerEvent(event) {
    const x = Number(event?.clientX);
    const y = Number(event?.clientY);
    return {
      clientX: Number.isFinite(x) ? x : Math.round(window.innerWidth / 2),
      clientY: Number.isFinite(y) ? y : Math.round(window.innerHeight / 2),
      target: event?.target || null,
    };
  }

  function shouldShowFloatingFeedback(event) {
    if (document.body.classList.contains('settings-live-preview')) return false;
    return Boolean(event);
  }

  function createFloatingFeedback(text, event, kind = 'negative') {
    if (!shouldShowFloatingFeedback(event)) return;
    try {
      const tip = document.createElement('div');
      tip.className = `survival-hp-feedback ${kind === 'positive' ? 'positive' : 'negative'}`;
      tip.textContent = text;
      const x = Number(event?.clientX) || Math.round(window.innerWidth / 2);
      const y = Number(event?.clientY) || Math.round(window.innerHeight / 2);
      tip.style.left = `${Math.min(window.innerWidth - 90, Math.max(8, x + 18))}px`;
      tip.style.top = `${Math.min(window.innerHeight - 32, Math.max(8, y + (kind === 'positive' ? -12 : 4)))}px`;

      // Un <dialog> HTML est rendu dans le top layer : un élément ajouté au body
      // peut rester derrière Paramètres / À propos. On ajoute donc le feedback
      // directement dans la fenêtre active quand le clic vient d'une modale.
      const dialogHost = event?.target?.closest?.('dialog[open]') || null;
      (dialogHost || document.body).appendChild(tip);
      window.setTimeout(() => tip.remove(), 760);
    } catch (_) { /* weeegus-benign: effet visuel optionnel indisponible; les données de survie restent cohérentes. */ }
  }

  function removeZeroOverlay() {
    document.querySelectorAll('.survival-zero-overlay').forEach((overlay) => overlay.remove());
  }

  function showZeroOverlay() {
    if (document.querySelector('.survival-zero-overlay')) return;
    const overlay = document.createElement('div');
    overlay.className = 'survival-zero-overlay';
    overlay.innerHTML = `
      <div class="survival-zero-card" role="dialog" aria-modal="true" aria-label="0 HP">
        <strong>0 HP</strong>
        <span data-i18n="survival.zero.unconscious">${t('survival.zero.unconscious')}</span>
        <button class="primary-button" type="button" data-i18n="survival.zero.resume">${t('survival.zero.resume')}</button>
      </div>
    `;
    window.WeeegusI18n?.apply?.(overlay);
    overlay.querySelector('button')?.addEventListener('click', removeZeroOverlay);
    overlay.addEventListener('click', (event) => {
      if (event.target === overlay) removeZeroOverlay();
    });
    document.body.appendChild(overlay);
  }

  function triggerZeroEffect(showPopup = true) {
    document.body.classList.remove('survival-zero-effect');
    void document.body.offsetWidth;
    document.body.classList.add('survival-zero-effect');
    window.setTimeout(() => document.body.classList.remove('survival-zero-effect'), 4800);
    if (showPopup) window.setTimeout(showZeroOverlay, 180);
  }

  function isInteractiveTarget(target) {
    return Boolean(target?.closest?.([
      'button',
      'input',
      'select',
      'textarea',
      'a',
      'label',
      '[role="button"]',
      '[role="menuitem"]',
      '[data-card-interactive]',
      '[data-action]',
      '.game-card',
      '.search-wrap',
      '.brand',
      '.window-controls',
      '.context-menu',
      '.toast',
      '.survival-zero-overlay',
      '.survival-activation-overlay',
      '.launcher-drop-overlay',
    ].join(',')));
  }

  function isMissClickTarget(target) {
    if (!target || document.body.classList.contains('settings-live-preview')) return false;
    if (isInteractiveTarget(target)) return false;

    const openDialog = target.closest?.('dialog[open]');
    if (openDialog) return true;

    return Boolean(target.closest?.([
      '.app-shell',
      '.topbar',
      '.titlebar-drag-space',
      '.content',
      '#gameGrid',
      '#emptyState',
      '.bottom-bar',
      '.bottom-left-actions',
      '.bottom-actions',
      '.category-bar',
    ].join(','))) || target === document.body;
  }

  function create({
    getData,
    setData,
    render,
    toast,
    statusElement,
    notificationElement,
    aboutLogoButton,
    aboutClickHint,
    settingsCard,
    settingsHpLabel,
    settingsNote,
    disableButton,
    easterEggCountElement,
    easterEggBrandRow,
    easterEggSurvivalRow,
    easterEggBrandStatus,
    easterEggSurvivalStatus,
    easterEggGameRow,
    easterEggGameStatus,
    easterEggGameScore,
    playLogoSound,
    closeAbout,
    onEasterEggDiscovered,
  } = {}) {
    let aboutClicks = 0;
    let lastAboutClickAt = 0;
    let lastMissClickAt = 0;
    let topNoticeTimer = 0;

    const TOP_NOTICE_DURATION_EXTENSION_MS = 2000;

    function showTopNotice(message, kind = 'info', durationMs = 2600) {
      const openDialog = document.querySelector('dialog.modal[open]:not(.modal-closing)');
      if (openDialog || !notificationElement) {
        const toastType = kind === 'negative' ? 'error' : kind === 'positive' ? 'success' : 'warning';
        toast?.(message, toastType);
        return;
      }
      notificationElement.textContent = message;
      notificationElement.dataset.noticeKind = topNoticeKind(kind);
      notificationElement.hidden = false;
      notificationElement.classList.remove('is-visible');
      void notificationElement.offsetWidth;
      notificationElement.classList.add('is-visible');
      window.clearTimeout(topNoticeTimer);
      topNoticeTimer = window.setTimeout(() => {
        notificationElement.classList.remove('is-visible');
        window.setTimeout(() => {
          if (!notificationElement.classList.contains('is-visible')) notificationElement.hidden = true;
        }, 180);
      }, Math.max(0, Number(durationMs) || 0) + TOP_NOTICE_DURATION_EXTENSION_MS);
    }

    function data() {
      return getData?.() || {};
    }

    function survival() {
      return normalizeSurvival(data().settings || {});
    }

    function easterEggs() {
      return normalizeEasterEggs(data().settings || {});
    }

    function applyServiceResult(result = {}) {
      if (result?.data) setData?.(result.data);
      sync();
      return result;
    }

    async function callSurvivalService(operation, fallbackMessage = '') {
      try {
        return applyServiceResult(await operation());
      } catch (error) {
        toast?.(error?.message || fallbackMessage || t('settings.easterEggs.saveError'), 'error');
        try {
          const fresh = await window.weegus?.data?.get?.();
          if (fresh) setData?.(fresh);
          render?.({ animateIntro: false });
          sync();
        } catch (rollbackError) {
          window.WeeegusRuntimeDiagnostics?.reportCaught?.('survival:mutation-rollback', rollbackError, {}, 'error');
        }
        return null;
      }
    }

    function setDiscoveredRow(row, status, discovered, label) {
      if (row) row.dataset.discovered = String(Boolean(discovered));
      if (status) status.textContent = discovered ? label : t('common.notDiscovered');
    }

    function syncEasterEggSettings(currentSurvival = survival()) {
      const eggState = easterEggs();
      const discovered = eggState.discovered || {};
      const count = Object.values(discovered).filter(Boolean).length;
      const total = eggState.total || EASTER_EGG_TOTAL;
      if (easterEggCountElement) easterEggCountElement.textContent = `${count} / ${total}`;
      setDiscoveredRow(easterEggBrandRow, easterEggBrandStatus, discovered.weegusSound, t('settings.easterEggs.discovered'));
      setDiscoveredRow(
        easterEggSurvivalRow,
        easterEggSurvivalStatus,
        discovered.survival,
        currentSurvival.enabled ? t('settings.easterEggs.discoveredActive') : t('settings.easterEggs.discoveredInactive'),
      );
      setDiscoveredRow(easterEggGameRow, easterEggGameStatus, discovered.weegusGame, t('settings.easterEggs.discovered'));
      if (easterEggGameScore) {
        const bestScore = Math.max(0, Math.floor(Number(eggState.weegusGame?.bestScore) || 0));
        easterEggGameScore.hidden = !discovered.weegusGame;
        easterEggGameScore.textContent = t('easter.game.bestScoreValue', { score: bestScore });
      }
    }

    function announceDiscovery(id = '') {
      try {
        onEasterEggDiscovered?.(id);
      } catch (error) {
        window.WeeegusRuntimeDiagnostics?.reportCaught?.('survival:easter-egg-celebration', error, { id }, 'warn');
      }
    }

    async function discoverEasterEgg(id, { replay = false } = {}) {
      const current = easterEggs();
      const key = window.WeeegusMinigameRegistry?.resolveDiscoveryKey?.(id) || '';
      if (!key) {
        sync();
        return current;
      }
      if (current.discovered?.[key]) {
        // Rejouer la célébration (son + feux d'artifice) à chaque clic sur le logo Easter Egg.
        if (replay) announceDiscovery(id);
        sync();
        return current;
      }
      await callSurvivalService(() => window.weegus?.survival?.discover?.(id));
      const next = easterEggs();
      if (next.discovered?.[key]) announceDiscovery(id);
      return next;
    }

    async function recordMinigameScore(gameId = '', score = 0) {
      const key = window.WeeegusMinigameRegistry?.resolveDiscoveryKey?.(gameId) || '';
      const wasDiscovered = Boolean(key && easterEggs().discovered?.[key]);
      await callSurvivalService(() => window.weegus?.survival?.recordScore?.(gameId, score));
      const next = easterEggs();
      if (key && !wasDiscovered && next.discovered?.[key]) announceDiscovery(gameId);
      return next;
    }

    function bindActivationCardFit(overlay) {
      const card = overlay?.querySelector?.('.survival-activation-card');
      if (!overlay || !card) return { sync() {}, destroy() {} };

      let frame = 0;
      const sync = () => {
        if (frame) window.cancelAnimationFrame(frame);
        frame = window.requestAnimationFrame(() => {
          frame = 0;
          card.style.setProperty('--survival-activation-scale', '1');

          const overlayStyle = window.getComputedStyle(overlay);
          const horizontalPadding = (Number.parseFloat(overlayStyle.paddingLeft) || 0)
            + (Number.parseFloat(overlayStyle.paddingRight) || 0);
          const verticalPadding = (Number.parseFloat(overlayStyle.paddingTop) || 0)
            + (Number.parseFloat(overlayStyle.paddingBottom) || 0);
          const availableWidth = Math.max(1, overlay.clientWidth - horizontalPadding);
          const availableHeight = Math.max(1, overlay.clientHeight - verticalPadding);
          const naturalRect = card.getBoundingClientRect();
          const naturalWidth = Math.max(1, card.scrollWidth, naturalRect.width);
          const naturalHeight = Math.max(1, card.scrollHeight, naturalRect.height);
          const scale = Math.min(1, availableWidth / naturalWidth, availableHeight / naturalHeight);

          card.style.setProperty('--survival-activation-scale', String(Math.max(.35, scale).toFixed(4)));
        });
      };

      const observer = typeof window.ResizeObserver === 'function'
        ? new window.ResizeObserver(sync)
        : null;
      observer?.observe(overlay);
      window.addEventListener('resize', sync, { passive: true });
      sync();

      return {
        sync,
        destroy() {
          if (frame) window.cancelAnimationFrame(frame);
          observer?.disconnect?.();
          window.removeEventListener('resize', sync);
        },
      };
    }

    function showActivationDialog(anchorEvent) {
      return new Promise((resolve) => {
        try {
          const host = anchorEvent?.target?.closest?.('dialog[open]') || document.body;
          const overlay = document.createElement('div');
          overlay.className = 'survival-activation-overlay';
          overlay.innerHTML = `
            <div class="survival-activation-card" role="dialog" aria-modal="true" aria-label="${t('survival.activation.dialogAria')}" data-i18n-aria-label="survival.activation.dialogAria">
              <div class="survival-activation-head">
                <strong data-i18n="survival.activation.title">${t('survival.activation.title')}</strong>
              </div>
              <img class="survival-activation-art" alt="${t('survival.activation.artAlt')}" data-i18n-alt="survival.activation.artAlt" />
              <div class="survival-activation-copy">
                <p class="survival-activation-goal" data-i18n-html="survival.activation.goalHtml">${t('survival.activation.goalHtml')}</p>
                <ul class="survival-activation-list" aria-label="${t('survival.activation.listAria')}" data-i18n-aria-label="survival.activation.listAria">
                  <li class="survival-rule-positive"><span>✔</span><span data-i18n="survival.activation.positive">${t('survival.activation.positive')}</span></li>
                  <li class="survival-rule-negative"><span>✖</span><span data-i18n="survival.activation.negative">${t('survival.activation.negative')}</span></li>
                  <li class="survival-rule-settings"><span>⚙</span><span data-i18n-html="survival.activation.settingsHtml">${t('survival.activation.settingsHtml')}</span></li>
                  <li class="survival-rule-safe"><span>🛡</span><span data-i18n-html="survival.activation.safeHtml">${t('survival.activation.safeHtml')}</span></li>
                </ul>
              </div>
              <button class="primary-button" type="button" data-i18n="survival.activation.confirm">${t('survival.activation.confirm')}</button>
            </div>
          `;
          window.WeeegusI18n?.apply?.(overlay);
          const activationArt = overlay.querySelector('.survival-activation-art');
          const fit = bindActivationCardFit(overlay);
          if (activationArt) {
            activationArt.addEventListener('load', fit.sync, { once: true });
            activationArt.addEventListener('error', () => {
              if (activationArt.dataset.fallbackApplied === 'true') {
                activationArt.hidden = true;
                fit.sync();
                return;
              }
              activationArt.dataset.fallbackApplied = 'true';
              activationArt.src = SURVIVAL_ACTIVATION_FALLBACK_URL;
            });
            activationArt.src = SURVIVAL_ACTIVATION_ART_URL;
          }

          const close = () => {
            fit.destroy();
            overlay.remove();
            resolve();
          };
          overlay.querySelector('button')?.addEventListener('click', close, { once: true });
          overlay.addEventListener('click', (event) => {
            if (event.target === overlay) close();
          });
          host.appendChild(overlay);
          fit.sync();
          window.setTimeout(() => overlay.querySelector('button')?.focus?.(), 30);
        } catch (error) {
          window.WeeegusRuntimeDiagnostics?.reportCaught?.('survival:activation-dialog', error, {}, 'warn');
          resolve();
        }
      });
    }

    function sync() {
      const current = survival();
      const enabled = Boolean(current.enabled);
      const hp = clampHp(current.hp, current.maxHp);
      const tone = hpTone(hp);

      document.body.classList.toggle('survival-enabled', enabled);
      if (statusElement) {
        statusElement.hidden = !enabled;
        statusElement.textContent = enabled ? t('survival.status.life', { hp }) : '';
        statusElement.dataset.hpTone = tone;
        statusElement.title = enabled ? t('survival.status.activeTitle') : '';
      }

      if (settingsCard) settingsCard.hidden = !enabled;
      syncEasterEggSettings(current);
      const survivalDiscovered = Boolean(easterEggs().discovered?.survival);
      if (settingsHpLabel) {
        settingsHpLabel.hidden = !enabled;
        settingsHpLabel.textContent = enabled
          ? t('settings.easterEggs.currentHp', { hp, maxHp: current.maxHp })
          : '';
        settingsHpLabel.dataset.hpTone = tone;
      }
      if (settingsNote) settingsNote.hidden = !enabled;
      if (disableButton) disableButton.hidden = !enabled;
      if (!enabled && disableButton) disableButton.title = survivalDiscovered ? t('settings.easterEggs.survivalInactive') : '';

      if (aboutClickHint && enabled) {
        aboutClickHint.hidden = false;
        aboutClickHint.textContent = t('survival.about.activeHint');
      } else if (aboutClickHint && aboutClicks <= 0) {
        aboutClickHint.textContent = '';
        aboutClickHint.hidden = true;
      }
    }

    function pulseAboutLogo() {
      if (!aboutLogoButton) return;
      aboutLogoButton.classList.remove('is-survival-pulsing');
      void aboutLogoButton.offsetWidth;
      aboutLogoButton.classList.add('is-survival-pulsing');
      window.clearTimeout(pulseAboutLogo.timer);
      pulseAboutLogo.timer = window.setTimeout(() => {
        aboutLogoButton.classList.remove('is-survival-pulsing');
      }, 720);
    }

    async function activateFromAbout(event) {
      pulseAboutLogo();
      if (document.body?.classList?.contains('settings-live-preview')) {
        toast?.(t('library.action.previewDisabled', { action: t('about.survivalLogoAria') }), 'warning');
        return;
      }
      playLogoSound?.();
      const current = survival();
      if (current.enabled) {
        if (!easterEggs().discovered?.survival) await discoverEasterEgg('survival');
        if (aboutClickHint) {
          aboutClickHint.hidden = false;
          aboutClickHint.textContent = t('survival.about.activeHint');
        }
        showTopNotice(t('survival.notice.active', { hp: current.hp }), 'positive', 2600);
        return;
      }

      const now = Date.now();
      if (now - lastAboutClickAt > ABOUT_CLICK_TIMEOUT_MS) aboutClicks = 0;
      lastAboutClickAt = now;
      aboutClicks += 1;

      const remaining = Math.max(0, 5 - aboutClicks);
      if (remaining > 0) return;

      aboutClicks = 0;
      const hp = clampHp(current.hp || DEFAULT_HP, current.maxHp || MAX_HP);
      const wasDiscovered = Boolean(easterEggs().discovered?.survival);
      await callSurvivalService(() => window.weegus?.survival?.setEnabled?.(true));
      if (!wasDiscovered && easterEggs().discovered?.survival) announceDiscovery('survival');
      await discoverEasterEgg('survival');
      showTopNotice(t('survival.notice.activated', { hp }), 'positive', 4200);
      if (aboutClickHint) {
        aboutClickHint.hidden = false;
        aboutClickHint.textContent = t('survival.about.activeHint');
      }
      await showActivationDialog(event);
      window.setTimeout(() => closeAbout?.(), 180);
    }

    async function deactivate() {
      const current = survival();
      if (!current.enabled) return;
      if (document.body?.classList?.contains('settings-live-preview')) {
        toast?.(t('library.action.previewDisabled', { action: t('survival.notice.deactivated') }), 'warning');
        return;
      }
      await callSurvivalService(() => window.weegus?.survival?.setEnabled?.(false));
      showTopNotice(t('survival.notice.deactivated'), 'info', 3200);
    }

    function showDeltaFeedback(amount, reason = '', event, { notify = true, floatingDelayMs = 0, oldHp = null } = {}) {
      const result = survival();
      const survivalDiscovered = Boolean(easterEggs().discovered?.survival);
      // Aucun feedback HP ne doit exister avant la découverte et l'activation
      // réelle de Survival. Le Main ignore déjà ces événements ; le Renderer
      // doit refléter exactement cette décision autoritaire au lieu d'afficher
      // des gains/pertes fantômes calculés localement.
      if (!result.enabled || !survivalDiscovered) return result;
      const delta = Math.round(Number(amount) || 0);
      if (!delta) return result;
      const feedbackEvent = snapshotPointerEvent(event);
      const sign = delta > 0 ? '+' : '';
      const showFloating = () => {
        const live = survival();
        if (!live.enabled || !easterEggs().discovered?.survival) return;
        createFloatingFeedback(`${sign}${delta} HP`, feedbackEvent, delta > 0 ? 'positive' : 'negative');
      };
      if (floatingDelayMs > 0) window.setTimeout(showFloating, floatingDelayMs);
      else showFloating();
      if (notify) {
        const message = reason
          ? `${reason}  ${sign}${delta} HP  →  ${result.hp} HP`
          : `${sign}${delta} HP  →  ${result.hp} HP`;
        showTopNotice(message, delta > 0 ? 'positive' : 'negative', 2600);
      }
      const resolvedOldHp = Number.isFinite(Number(oldHp))
        ? Number(oldHp)
        : delta < 0
          ? clampHp(result.hp - delta)
          : null;
      if (Number(resolvedOldHp) > 0 && result.hp === 0) triggerZeroEffect(true);
      return result;
    }

    async function reportEvent(eventId = '', reason = '', event, options = {}) {
      const response = await callSurvivalService(() => window.weegus?.survival?.reportEvent?.(eventId));
      if (!response) return survival();
      return showDeltaFeedback(response.delta, reason, event, { ...options, oldHp: response.oldHp });
    }

    function snapshot() {
      const current = survival();
      return Object.freeze({
        enabled: Boolean(current.enabled),
        discovered: Boolean(easterEggs().discovered?.survival),
        hp: clampHp(current.hp),
        maxHp: MAX_HP,
      });
    }

    function showStateChangeFeedback(beforeState = {}, reason = '', event, options = {}) {
      const before = beforeState && typeof beforeState === 'object' ? beforeState : {};
      // Certaines actions (favori notamment) mettent à jour la carte sans lancer
      // un rendu complet. La barre HP doit donc être synchronisée explicitement
      // dès que le Main renvoie le nouvel état signé.
      sync();
      const current = survival();
      const survivalDiscovered = Boolean(easterEggs().discovered?.survival);
      if (!before.enabled || !before.discovered || !current.enabled || !survivalDiscovered) return current;
      const oldHp = clampHp(before.hp);
      const actualDelta = clampHp(current.hp) - oldHp;
      if (!actualDelta) return current;
      return showDeltaFeedback(actualDelta, reason, event, { ...options, oldHp });
    }

    // Compatibilité interne : ces méthodes restent protégées par
    // showDeltaFeedback, mais les actions réelles utilisent désormais
    // showStateChangeFeedback afin d'afficher uniquement le delta signé réel.
    function add(amount, reason = '', event, options = {}) {
      return showDeltaFeedback(Math.abs(Number(amount) || 0), reason, event, options);
    }

    function remove(amount, reason = '', event, options = {}) {
      return showDeltaFeedback(-Math.abs(Number(amount) || 0), reason, event, options);
    }

    function blockIfNoHp(action = 'action', event) {
      const current = survival();
      if (!current.enabled || current.hp > 0) return false;
      const label = action === 'delete'
        ? t('survival.block.delete')
        : action === 'add'
          ? t('survival.block.add')
          : t('survival.block.launch');
      if (event) createFloatingFeedback('0 HP', snapshotPointerEvent(event), 'negative');
      showTopNotice(label, 'negative', 3600);
      triggerZeroEffect(false);
      return true;
    }

    function missClick(event) {
      const current = survival();
      if (!current.enabled) return;
      const now = Date.now();
      if (now - lastMissClickAt < MISS_CLICK_DEBOUNCE_MS) return;
      lastMissClickAt = now;

      if (current.hp <= 0) {
        createFloatingFeedback('-15 HP', event, 'negative');
        showTopNotice(t('survival.notice.unconscious'), 'negative', 2600);
        triggerZeroEffect(false);
        return;
      }
      reportEvent('miss-click', 'Miss-click', event);
    }

    function handleGlobalClick(event) {
      if (!survival().enabled) return;
      if (!isMissClickTarget(event.target)) return;
      missClick(event);
    }

    function bind() {
      aboutLogoButton?.addEventListener('click', (event) => {
        event.preventDefault?.();
        event.stopPropagation?.();
        activateFromAbout(event);
      });
      aboutLogoButton?.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault?.();
        activateFromAbout(event);
      });
      disableButton?.addEventListener('click', deactivate);
      document.addEventListener('click', handleGlobalClick);
      sync();
    }

    return {
      bind,
      sync,
      survival,
      easterEggs,
      discoverEasterEgg,
      recordMinigameScore,
      reportEvent,
      isEnabled: () => survival().enabled,
      hp: () => survival().hp,
      snapshot,
      showStateChangeFeedback,
      add,
      remove,
      missClick,
      blockIfNoHp,
      triggerZeroEffect,
      activateFromAbout,
      deactivate,
    };
  }

  window.WeeegusSurvivalMode = {
    create,
    normalizeSurvival,
    normalizeEasterEggs,
  };
}());
