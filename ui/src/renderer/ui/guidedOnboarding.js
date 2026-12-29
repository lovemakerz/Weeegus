(function () {
  const GUIDE_VERSION = 1;
  const ACTION_STEPS = Object.freeze(['settings', 'category', 'saveSettings', 'addGame', 'gameTarget', 'saveGame']);
  const VALID_STEPS = new Set(ACTION_STEPS);

  function create(options = {}) {
    const {
      getData,
      setData,
      hasExistingContent,
      showSettingsCategories,
      toast,
      onFinished,
    } = options;

    const state = {
      active: false,
      mode: 'idle',
      step: '',
      target: null,
      layer: null,
      frame: null,
      popover: null,
      title: null,
      text: null,
      progress: null,
      skipButton: null,
      startButton: null,
      actions: null,
      shades: [],
      retryTimer: 0,
      trackingFrame: 0,
      persistSerial: 0,
      pendingRestartTimer: 0,
      lastGeometry: '',
      suspended: false,
      blockingObserver: null,
      contentDismissPending: false,
    };

    const t = (key, variables = {}) => window.WeeegusI18n?.t?.(key, variables) || String(key || '');
    const BLOCKING_OVERLAY_SELECTOR = '#sgdbCandidatePicker:not(.hidden), #gameCategoryPicker:not(.hidden), #gameAddPreparationOverlay:not(.hidden)';

    const STEP_CONFIG = Object.freeze({
      settings: Object.freeze({
        selector: '#settingsButton',
        titleKey: 'guidedTour.settings.title',
        textKey: 'guidedTour.settings.text',
        lockOutside: true,
        focusTarget: true,
        padding: 6,
        radius: '13px',
      }),
      category: Object.freeze({
        selector: '.settings-category-create-row',
        titleKey: 'guidedTour.category.title',
        textKey: 'guidedTour.category.text',
        lockOutside: true,
        focusSelector: '#newCategoryNameInput',
        enter: () => showSettingsCategories?.(),
        padding: 7,
        radius: '14px',
      }),
      saveSettings: Object.freeze({
        selector: '#saveSettingsButton',
        titleKey: 'guidedTour.saveSettings.title',
        textKey: 'guidedTour.saveSettings.text',
        lockOutside: true,
        focusTarget: true,
        padding: 7,
        radius: '999px',
      }),
      addGame: Object.freeze({
        selector: '#addGameButton',
        titleKey: 'guidedTour.addGame.title',
        textKey: 'guidedTour.addGame.text',
        lockOutside: false,
        focusTarget: true,
        padding: 6,
        radius: '14px',
      }),
      gameTarget: Object.freeze({
        selector: '#pickTargetButton',
        titleKey: 'guidedTour.gameTarget.title',
        textKey: 'guidedTour.gameTarget.text',
        lockOutside: false,
        focusTarget: true,
        padding: 7,
        radius: '12px',
      }),
      saveGame: Object.freeze({
        selector: '#saveGameButton',
        titleKey: 'guidedTour.saveGame.title',
        textKey: 'guidedTour.saveGame.text',
        lockOutside: false,
        focusTarget: true,
        padding: 7,
        radius: '12px',
      }),
    });

    function onboardingState(data = getData?.() || {}) {
      const source = data?.settings?.onboarding || {};
      const status = ['pending', 'active', 'completed', 'skipped'].includes(source.status)
        ? source.status
        : 'completed';
      const currentStep = VALID_STEPS.has(source.currentStep) ? source.currentStep : '';
      return {
        guideVersion: Number(source.guideVersion) || GUIDE_VERSION,
        status,
        currentStep,
      };
    }

    async function persist(status, currentStep = state.step) {
      const serial = ++state.persistSerial;
      const current = getData?.()?.settings?.onboarding || {};
      const patch = {
        ...current,
        guideVersion: GUIDE_VERSION,
        status,
        currentStep: VALID_STEPS.has(currentStep) ? currentStep : '',
      };
      try {
        const nextData = await window.weegus?.data?.updateSettings?.({ onboarding: patch });
        if (serial !== state.persistSerial || !nextData) return nextData;
        setData?.(nextData);
        return nextData;
      } catch (_) {
        return null;
      }
    }

    function createLayer() {
      if (state.layer?.isConnected) return state.layer;

      const layer = document.createElement('div');
      layer.className = 'guided-tour-layer';
      layer.hidden = true;
      layer.setAttribute('aria-hidden', 'true');

      const shades = ['top', 'left', 'right', 'bottom'].map((side) => {
        const shade = document.createElement('div');
        shade.className = `guided-tour-shade guided-tour-shade-${side}`;
        shade.dataset.side = side;
        layer.appendChild(shade);
        return shade;
      });

      const frame = document.createElement('div');
      frame.className = 'guided-tour-focus-frame';
      frame.setAttribute('aria-hidden', 'true');
      layer.appendChild(frame);

      const popover = document.createElement('section');
      popover.className = 'guided-tour-popover';
      popover.setAttribute('role', 'dialog');
      popover.setAttribute('aria-modal', 'false');
      popover.setAttribute('aria-live', 'polite');
      popover.innerHTML = `
        <div class="guided-tour-popover-head">
          <span class="guided-tour-progress"></span>
          <button class="guided-tour-skip" type="button"></button>
        </div>
        <h2 class="guided-tour-title"></h2>
        <p class="guided-tour-text"></p>
        <div class="guided-tour-actions" hidden>
          <button class="guided-tour-start primary-button" type="button"></button>
        </div>
      `;
      layer.appendChild(popover);
      document.body.appendChild(layer);

      state.layer = layer;
      state.shades = shades;
      state.frame = frame;
      state.popover = popover;
      state.title = popover.querySelector('.guided-tour-title');
      state.text = popover.querySelector('.guided-tour-text');
      state.progress = popover.querySelector('.guided-tour-progress');
      state.skipButton = popover.querySelector('.guided-tour-skip');
      state.startButton = popover.querySelector('.guided-tour-start');
      state.actions = popover.querySelector('.guided-tour-actions');

      state.skipButton?.addEventListener('click', () => { void skip(); });
      state.startButton?.addEventListener('click', () => { void beginGuide(); });
      shades.forEach((shade) => shade.addEventListener('click', (event) => event.preventDefault()));
      return layer;
    }

    function viewportSize() {
      return {
        width: Math.max(1, document.documentElement?.clientWidth || window.innerWidth || 1),
        height: Math.max(1, document.documentElement?.clientHeight || window.innerHeight || 1),
      };
    }

    function clearRetry() {
      window.clearTimeout(state.retryTimer);
      state.retryTimer = 0;
    }

    function cancelTracking() {
      if (state.trackingFrame) window.cancelAnimationFrame(state.trackingFrame);
      state.trackingFrame = 0;
    }

    function hide() {
      clearRetry();
      cancelTracking();
      state.active = false;
      state.mode = 'idle';
      state.suspended = false;
      state.target = null;
      state.lastGeometry = '';
      document.body.classList.remove('guided-tour-active');
      if (state.layer) {
        state.layer.hidden = true;
        state.layer.setAttribute('aria-hidden', 'true');
        state.layer.classList.remove('is-unlocked', 'is-centered', 'is-welcome', 'is-suspended');
      }
      state.frame?.removeAttribute('style');
      state.popover?.removeAttribute('style');
    }

    function isVisibleBlockingOverlay() {
      const overlay = document.querySelector(BLOCKING_OVERLAY_SELECTOR);
      if (!overlay?.isConnected) return false;
      const rect = overlay.getBoundingClientRect?.();
      if (!rect || rect.width <= 0 || rect.height <= 0) return false;
      const style = window.getComputedStyle?.(overlay);
      return style?.display !== 'none' && style?.visibility !== 'hidden';
    }

    function setSuspended(suspended) {
      const next = Boolean(suspended && state.active && state.mode === 'step');
      if (state.suspended === next) return;
      state.suspended = next;
      state.layer?.classList.toggle('is-suspended', next);
      state.layer?.setAttribute('aria-hidden', next ? 'true' : 'false');
      if (next) {
        cancelTracking();
        return;
      }
      state.lastGeometry = '';
      position(true);
      startTracking();
    }

    function syncBlockingOverlayState() {
      if (!state.active || state.mode !== 'step') return setSuspended(false);
      setSuspended(isVisibleBlockingOverlay());
    }

    function observeBlockingOverlays() {
      if (state.blockingObserver || !window.MutationObserver) return;
      state.blockingObserver = new window.MutationObserver(() => syncBlockingOverlayState());
      state.blockingObserver.observe(document.body, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ['class', 'hidden', 'open'],
      });
    }

    function targetRect(target, padding = 6) {
      const raw = target?.getBoundingClientRect?.();
      if (!raw || raw.width <= 0 || raw.height <= 0) return null;
      const viewport = viewportSize();
      if (raw.bottom <= 0 || raw.right <= 0 || raw.top >= viewport.height || raw.left >= viewport.width) return null;
      const safePadding = Math.max(3, Math.min(12, Number(padding) || 6));
      const left = Math.max(4, raw.left - safePadding);
      const top = Math.max(4, raw.top - safePadding);
      const right = Math.min(viewport.width - 4, raw.right + safePadding);
      const bottom = Math.min(viewport.height - 4, raw.bottom + safePadding);
      if (right - left < 8 || bottom - top < 8) return null;
      return { left, top, right, bottom };
    }

    function setRect(element, left, top, width, height) {
      if (!element) return;
      element.style.left = `${Math.max(0, Math.round(left))}px`;
      element.style.top = `${Math.max(0, Math.round(top))}px`;
      element.style.width = `${Math.max(0, Math.round(width))}px`;
      element.style.height = `${Math.max(0, Math.round(height))}px`;
    }

    function positionCentered(force = false) {
      const viewport = viewportSize();
      const margin = 18;
      const geometry = `center:${viewport.width}:${viewport.height}:${state.title?.textContent}:${state.text?.textContent}`;
      if (!force && state.lastGeometry === geometry) return;
      state.lastGeometry = geometry;
      state.layer?.classList.add('is-centered');
      state.frame.style.display = 'none';
      setRect(state.shades[0], 0, 0, viewport.width, viewport.height);
      state.shades.slice(1).forEach((shade) => setRect(shade, 0, 0, 0, 0));
      state.popover.style.visibility = 'hidden';
      state.popover.style.left = `${margin}px`;
      state.popover.style.top = `${margin}px`;
      state.popover.style.width = `${Math.min(470, viewport.width - margin * 2)}px`;
      state.popover.style.removeProperty('--guided-arrow-x');
      state.popover.style.removeProperty('--guided-arrow-y');
      const rect = state.popover.getBoundingClientRect();
      state.popover.style.left = `${Math.max(margin, Math.round((viewport.width - rect.width) / 2))}px`;
      state.popover.style.top = `${Math.max(margin, Math.round((viewport.height - rect.height) / 2))}px`;
      state.popover.style.visibility = 'visible';
      state.popover.dataset.placement = 'center';
    }

    function positionPopover(rect) {
      const viewport = viewportSize();
      const margin = 14;
      const gap = 18;
      const maxWidth = Math.min(400, viewport.width - margin * 2);
      state.popover.style.visibility = 'hidden';
      state.popover.style.width = `${maxWidth}px`;
      state.popover.style.left = `${margin}px`;
      state.popover.style.top = `${margin}px`;
      const measured = state.popover.getBoundingClientRect();
      const width = measured.width;
      const height = measured.height;
      const spaces = {
        bottom: viewport.height - rect.bottom,
        top: rect.top,
        right: viewport.width - rect.right,
        left: rect.left,
      };

      let placement = 'bottom';
      if (spaces.bottom >= height + gap + margin) placement = 'bottom';
      else if (spaces.top >= height + gap + margin) placement = 'top';
      else if (spaces.right >= width + gap + margin) placement = 'right';
      else if (spaces.left >= width + gap + margin) placement = 'left';
      else placement = spaces.bottom >= spaces.top ? 'bottom-overlap' : 'top-overlap';

      let left = rect.left + (rect.right - rect.left - width) / 2;
      let top = rect.bottom + gap;
      if (placement === 'top') top = rect.top - height - gap;
      if (placement === 'right') {
        left = rect.right + gap;
        top = rect.top + (rect.bottom - rect.top - height) / 2;
      }
      if (placement === 'left') {
        left = rect.left - width - gap;
        top = rect.top + (rect.bottom - rect.top - height) / 2;
      }
      if (placement === 'bottom-overlap') top = Math.min(viewport.height - height - margin, rect.bottom + 8);
      if (placement === 'top-overlap') top = Math.max(margin, rect.top - height - 8);

      left = Math.max(margin, Math.min(viewport.width - width - margin, left));
      top = Math.max(margin, Math.min(viewport.height - height - margin, top));

      const targetCenterX = (rect.left + rect.right) / 2;
      const targetCenterY = (rect.top + rect.bottom) / 2;
      const arrowX = Math.max(24, Math.min(width - 24, targetCenterX - left));
      const arrowY = Math.max(24, Math.min(height - 24, targetCenterY - top));
      state.popover.style.setProperty('--guided-arrow-x', `${Math.round(arrowX)}px`);
      state.popover.style.setProperty('--guided-arrow-y', `${Math.round(arrowY)}px`);
      state.popover.style.left = `${Math.round(left)}px`;
      state.popover.style.top = `${Math.round(top)}px`;
      state.popover.style.visibility = 'visible';
      state.popover.dataset.placement = placement.replace('-overlap', '');
    }

    function position(force = false) {
      if (!state.active || state.suspended || !state.layer || state.layer.hidden) return;
      if (state.mode === 'welcome' || !state.target) {
        positionCentered(force);
        return;
      }
      const config = STEP_CONFIG[state.step];
      const rect = targetRect(state.target, config?.padding);
      if (!rect) return;
      const viewport = viewportSize();
      const geometry = [
        state.step,
        viewport.width,
        viewport.height,
        rect.left.toFixed(2),
        rect.top.toFixed(2),
        rect.right.toFixed(2),
        rect.bottom.toFixed(2),
        state.title?.textContent || '',
        state.text?.textContent || '',
      ].join(':');
      if (!force && state.lastGeometry === geometry) return;
      state.lastGeometry = geometry;
      state.layer.classList.remove('is-centered');
      state.frame.style.display = 'block';
      state.frame.style.borderRadius = config?.radius || '14px';
      setRect(state.frame, rect.left, rect.top, rect.right - rect.left, rect.bottom - rect.top);
      setRect(state.shades[0], 0, 0, viewport.width, rect.top);
      setRect(state.shades[1], 0, rect.top, rect.left, rect.bottom - rect.top);
      setRect(state.shades[2], rect.right, rect.top, viewport.width - rect.right, rect.bottom - rect.top);
      setRect(state.shades[3], 0, rect.bottom, viewport.width, viewport.height - rect.bottom);
      positionPopover(rect);
    }

    function startTracking() {
      cancelTracking();
      const trackPosition = () => {
        state.trackingFrame = 0;
        if (!state.active || state.mode !== 'step' || state.suspended) return;
        position(false);
        state.trackingFrame = window.requestAnimationFrame(trackPosition);
      };
      state.trackingFrame = window.requestAnimationFrame(trackPosition);
    }

    function updateWelcomeCopy() {
      if (state.title) state.title.textContent = t('guidedTour.welcome.title');
      if (state.text) state.text.textContent = t('guidedTour.welcome.text');
      if (state.progress) state.progress.textContent = t('guidedTour.region');
      if (state.skipButton) state.skipButton.textContent = t('guidedTour.skip');
      if (state.startButton) state.startButton.textContent = t('guidedTour.welcome.start');
      if (state.actions) state.actions.hidden = false;
      if (state.startButton) state.startButton.hidden = false;
      state.popover?.setAttribute('aria-label', state.title?.textContent || t('guidedTour.region'));
    }

    function updateStepCopy() {
      const config = STEP_CONFIG[state.step];
      if (!config || !state.popover) return;
      const index = ACTION_STEPS.indexOf(state.step);
      if (state.title) state.title.textContent = t(config.titleKey);
      if (state.text) state.text.textContent = t(config.textKey);
      if (state.skipButton) state.skipButton.textContent = t('guidedTour.skip');
      if (state.progress) {
        state.progress.textContent = t('guidedTour.progress', {
          current: Math.max(1, index + 1),
          total: ACTION_STEPS.length,
        });
      }
      if (state.actions) state.actions.hidden = true;
      if (state.startButton) state.startButton.hidden = true;
      state.popover.setAttribute('aria-label', state.title?.textContent || t('guidedTour.region'));
    }

    function focusForStep(config, target) {
      window.setTimeout(() => {
        const focusTarget = config.focusSelector
          ? document.querySelector(config.focusSelector)
          : (config.focusTarget ? target : null);
        focusTarget?.focus?.({ preventScroll: true });
      }, 110);
    }

    function retryTarget(step, delay = 90, attempts = 60) {
      clearRetry();
      if (!state.active || state.mode !== 'step' || state.step !== step) return;
      if (attempts <= 0) {
        if (step === 'category' || step === 'saveSettings') setStep('settings', { delay: 0 });
        else if (step === 'gameTarget' || step === 'saveGame') setStep('addGame', { delay: 0 });
        return;
      }
      state.retryTimer = window.setTimeout(() => {
        const config = STEP_CONFIG[step];
        const target = config?.selector ? document.querySelector(config.selector) : null;
        if (!target || !targetRect(target, config?.padding)) {
          retryTarget(step, Math.min(220, delay + 10), attempts - 1);
          return;
        }
        try {
          target.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
        } catch (_) {
          target.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
        }
        state.target = target;
        state.lastGeometry = '';
        state.layer.classList.toggle('is-unlocked', !config.lockOutside);
        syncBlockingOverlayState();
        if (state.suspended) return;
        focusForStep(config, target);
        position(true);
        startTracking();
      }, delay);
    }

    function showWelcome() {
      createLayer();
      clearRetry();
      cancelTracking();
      state.active = true;
      state.mode = 'welcome';
      state.suspended = false;
      state.step = 'settings';
      state.target = null;
      state.lastGeometry = '';
      document.body.classList.add('guided-tour-active');
      state.layer.hidden = false;
      state.layer.setAttribute('aria-hidden', 'false');
      state.layer.classList.remove('is-unlocked', 'is-suspended');
      state.layer.classList.add('is-welcome');
      updateWelcomeCopy();
      positionCentered(true);
      window.setTimeout(() => state.startButton?.focus?.({ preventScroll: true }), 80);
    }

    function showCurrentStep() {
      createLayer();
      const config = STEP_CONFIG[state.step];
      if (!config) return;
      clearRetry();
      cancelTracking();
      state.active = true;
      state.mode = 'step';
      state.suspended = false;
      state.target = null;
      state.lastGeometry = '';
      document.body.classList.add('guided-tour-active');
      state.layer.hidden = false;
      state.layer.setAttribute('aria-hidden', 'false');
      state.layer.classList.remove('is-welcome', 'is-centered', 'is-suspended');
      state.layer.classList.toggle('is-unlocked', !config.lockOutside);
      updateStepCopy();
      config.enter?.();
      retryTarget(state.step, 45);
      syncBlockingOverlayState();
      window.setTimeout(syncBlockingOverlayState, 0);
    }

    async function beginGuide() {
      state.step = 'settings';
      await persist('active', 'settings');
      showCurrentStep();
    }

    function setStep(step, options = {}) {
      if (!VALID_STEPS.has(step)) return;
      state.step = step;
      state.active = true;
      state.mode = 'step';
      void persist('active', step);
      clearRetry();
      cancelTracking();
      const delay = Math.max(0, Number(options.delay) || 0);
      if (delay) state.retryTimer = window.setTimeout(showCurrentStep, delay);
      else showCurrentStep();
    }

    async function skip() {
      const previousStep = state.step;
      hide();
      await persist('skipped', previousStep);
      toast?.(t('guidedTour.skipped'), 'warning');
      onFinished?.('skipped');
    }

    async function complete() {
      hide();
      await persist('completed', '');
      toast?.(t('guidedTour.completed'), 'positive', { duration: 4000 });
      onFinished?.('completed');
    }

    async function dismissForContent() {
      const onboarding = onboardingState();
      if (!['pending', 'active'].includes(onboarding.status)) return false;
      if (state.contentDismissPending) return true;
      state.contentDismissPending = true;
      hide();
      try {
        await persist('completed', '');
        onFinished?.('content');
        return true;
      } finally {
        state.contentDismissPending = false;
      }
    }

    async function restart(options = {}) {
      hide();
      state.step = 'settings';
      await persist('pending', 'settings');
      window.clearTimeout(state.pendingRestartTimer);
      state.pendingRestartTimer = window.setTimeout(() => {
        showWelcome();
        toast?.(t('guidedTour.restarted'), 'positive');
      }, Math.max(200, Number(options.delay) || 460));
    }

    function startIfNeeded(data = getData?.() || {}) {
      const onboarding = onboardingState(data);
      if (onboarding.guideVersion > GUIDE_VERSION) return false;
      if (!['pending', 'active'].includes(onboarding.status)) return false;
      if (hasExistingContent?.()) {
        void dismissForContent();
        return false;
      }
      const step = VALID_STEPS.has(onboarding.currentStep) ? onboarding.currentStep : 'settings';
      state.step = step;
      state.active = true;
      window.setTimeout(() => {
        if (onboarding.status === 'pending') showWelcome();
        else showCurrentStep();
      }, 720);
      return true;
    }

    function refreshTranslations() {
      if (!state.active) return;
      if (state.mode === 'welcome') updateWelcomeCopy();
      else updateStepCopy();
      state.lastGeometry = '';
      position(true);
    }

    function currentStep() {
      return state.step;
    }

    function bind() {
      window.addEventListener('resize', () => position(true));
      document.addEventListener('scroll', () => position(true), true);
      window.visualViewport?.addEventListener?.('resize', () => position(true));
      window.visualViewport?.addEventListener?.('scroll', () => position(true));
      window.addEventListener('weegus:language-changed', refreshTranslations);
      observeBlockingOverlays();

      document.querySelector('#settingsButton')?.addEventListener('click', () => {
        if (state.active && state.mode === 'step' && state.step === 'settings') setStep('category', { delay: 180 });
      });

      window.addEventListener('weegus:onboarding-category-created', () => {
        if (state.active && state.step === 'category') setStep('saveSettings', { delay: 90 });
      });

      window.addEventListener('weegus:settings-saved', () => {
        if (state.active && state.step === 'saveSettings') setStep('addGame', { delay: 430 });
      });

      window.addEventListener('weegus:game-editor-opened', () => {
        if (state.active && state.step === 'addGame') setStep('gameTarget', { delay: 180 });
      });

      window.addEventListener('weegus:game-target-resolved', () => {
        if (state.active && state.step === 'gameTarget') setStep('saveGame', { delay: 100 });
      });

      document.querySelector('#gameTarget')?.addEventListener('input', (event) => {
        if (!state.active || state.step !== 'gameTarget') return;
        if (String(event.target?.value || '').trim()) setStep('saveGame', { delay: 80 });
      });

      window.addEventListener('weegus:game-added', () => {
        if (state.active) void complete();
      });

      document.querySelector('#settingsDialog')?.addEventListener('close', () => {
        if (state.active && ['category', 'saveSettings'].includes(state.step)) setStep('settings', { delay: 180 });
      });

      window.addEventListener('weegus:game-editor-overlay-change', syncBlockingOverlayState);

      document.querySelector('#gameDialog')?.addEventListener('close', () => {
        if (state.active && ['gameTarget', 'saveGame'].includes(state.step)) setStep('addGame', { delay: 180 });
      });

      window.addEventListener('keydown', (event) => {
        if (!state.active || event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        void skip();
      }, true);
    }

    bind();

    return {
      GUIDE_VERSION,
      startIfNeeded,
      restart,
      dismissForContent,
      skip,
      hide,
      refreshTranslations,
      currentStep,
      isActive: () => state.active,
    };
  }

  window.WeeegusGuidedOnboarding = { GUIDE_VERSION, create };
}());
