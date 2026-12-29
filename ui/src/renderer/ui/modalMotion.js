(function () {
  const DEFAULT_OPEN_DURATION_MS = 520;
  const DEFAULT_CLOSE_DURATION_MS = 460;
  const MOTION_DURATIONS = Object.freeze({
    'classic-smooth': Object.freeze({ open: DEFAULT_OPEN_DURATION_MS, close: DEFAULT_CLOSE_DURATION_MS }),
    'cinematic-soft': Object.freeze({ open: 680, close: 560 }),
    'snappy-light': Object.freeze({ open: 230, close: 180 }),
  });

  function currentMotionStyle() {
    return document.body?.dataset?.motionStyle || 'classic-smooth';
  }

  function openDurationMs() {
    return MOTION_DURATIONS[currentMotionStyle()]?.open || DEFAULT_OPEN_DURATION_MS;
  }

  function closeDurationMs() {
    return MOTION_DURATIONS[currentMotionStyle()]?.close || DEFAULT_CLOSE_DURATION_MS;
  }

  function prefersReducedMotion() {
    return document.body.classList.contains('reduce-motion')
      || window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  }

  function modalFitScope(dialog) {
    return `modal:${dialog?.id || 'dialog'}`;
  }

  function modalFitOptions(dialog) {
    const width = Number(dialog?.dataset?.modalFitWidth || 0);
    const height = Number(dialog?.dataset?.modalFitHeight || 0);
    return {
      scope: modalFitScope(dialog),
      minWidth: Number.isFinite(width) && width > 0 ? width : 960,
      minHeight: Number.isFinite(height) && height > 0 ? height : 640,
      margin: 12,
    };
  }

  function requestModalFit(dialog, enabled) {
    try {
      window.weegus?.window?.setModalFitLayout?.(Boolean(enabled), modalFitOptions(dialog));
    } catch (_) { /* weeegus-benign: ajustement de fenêtre optionnel indisponible; le dialogue reste utilisable. */ }
  }

  function enhance(dialog) {
    if (!dialog || dialog.dataset.modalMotionEnhanced === 'true') return;

    dialog.dataset.modalMotionEnhanced = 'true';
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      close(dialog, 'cancel');
    });
    dialog.addEventListener('close', () => {
      if (!window.WeeegusWorkspaceStack?.isEnabled?.()) requestModalFit(dialog, false);
    });
  }

  function markOpening(dialog) {
    if (!dialog) return;
    enhance(dialog);
    dialog.classList.remove('modal-closing');
    dialog.classList.add('modal-opening');
    window.setTimeout(() => {
      dialog.classList.remove('modal-opening');
    }, openDurationMs());
  }

  function markClosing(dialog) {
    if (!dialog) return;
    dialog.classList.remove('modal-opening');
    dialog.classList.add('modal-closing');
  }

  function open(dialog) {
    if (!dialog) return;
    if (window.WeeegusWorkspaceStack?.isEnabled?.()) {
      enhance(dialog);
      window.WeeegusWorkspaceStack.open(dialog);
      return;
    }
    requestModalFit(dialog, true);
    markOpening(dialog);
    window.requestAnimationFrame(() => {
      if (!dialog.open) dialog.showModal?.();
    });
  }

  function close(dialog, returnValue = '') {
    if (!dialog?.open) return;
    if (window.WeeegusWorkspaceStack?.isEnabled?.()) {
      window.WeeegusWorkspaceStack.close(dialog, returnValue);
      return;
    }

    if (prefersReducedMotion()) {
      dialog.close?.(returnValue);
      requestModalFit(dialog, false);
      return;
    }

    markClosing(dialog);
    window.setTimeout(() => {
      dialog.classList.remove('modal-closing');
      if (dialog.open) dialog.close?.(returnValue);
    }, closeDurationMs());
  }

  window.WeeegusModalMotion = {
    get OPEN_DURATION_MS() { return openDurationMs(); },
    get CLOSE_DURATION_MS() { return closeDurationMs(); },
    enhance,
    markOpening,
    markClosing,
    open,
    close,
  };
}());
