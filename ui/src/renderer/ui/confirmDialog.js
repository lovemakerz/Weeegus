(function () {
  const ICONS = {
    backup: `
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M4 7.2h16v12.2a1.6 1.6 0 0 1-1.6 1.6H5.6A1.6 1.6 0 0 1 4 19.4V7.2Z"></path>
        <path d="M7 3h10l2 4.2H5L7 3Z"></path>
        <path d="M9 11.5h6"></path>
      </svg>`,
    restore: `
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M4 7.2h16v12.2a1.6 1.6 0 0 1-1.6 1.6H5.6A1.6 1.6 0 0 1 4 19.4V7.2Z"></path>
        <path d="M7 3h10l2 4.2H5L7 3Z"></path>
        <path d="M12 10v7"></path>
        <path d="m9.5 14.5 2.5 2.5 2.5-2.5"></path>
      </svg>`,
    shield: `
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M12 3 19 6v5.1c0 4.5-2.75 8.15-7 9.9-4.25-1.75-7-5.4-7-9.9V6l7-3Z"></path>
        <path d="m8.75 12 2.05 2.05 4.45-4.45"></path>
      </svg>`,
    reset: `
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M20 11a8 8 0 1 1-2.34-5.66"></path>
        <path d="M20 4v7h-7"></path>
        <path d="M12 8.2v4.35"></path>
        <path d="M12 16.25h.01"></path>
      </svg>`,
  };

  let activeDialog = null;

  function closeActive(value = false) {
    activeDialog?.close?.(value);
    activeDialog = null;
  }

  function createTextElement(tagName, className, text) {
    const element = document.createElement(tagName);
    if (className) element.className = className;
    element.textContent = String(text || '');
    return element;
  }

  function ask({
    kicker = 'Weeegus',
    title = window.WeeegusI18n?.t?.('common.confirm') || 'Confirmation',
    message = '',
    detail = '',
    confirmLabel = window.WeeegusI18n?.t?.('common.confirm') || 'Confirmer',
    cancelLabel = window.WeeegusI18n?.t?.('common.cancel') || 'Annuler',
    danger = false,
    icon = 'backup',
    variant = '',
    alternativeLabel = '',
    focusCancel = false,
    choices = null,
  } = {}) {
    closeActive(false);

    return new Promise((resolve) => {
      const previousFocus = document.activeElement;
      const overlay = document.createElement('div');
      const safeVariant = (['beta-channel-warning', 'updater-elevation-warning'].includes(variant) || variant === 'game-removal')
        ? ` is-${variant}`
        : '';
      overlay.className = `weegus-confirm-overlay${danger ? ' is-danger' : ''}${safeVariant}`;
      overlay.setAttribute('role', 'dialog');
      overlay.setAttribute('aria-modal', 'true');
      overlay.setAttribute('aria-labelledby', 'weegusConfirmTitle');
      overlay.setAttribute('aria-describedby', 'weegusConfirmMessage');

      const card = document.createElement('div');
      card.className = 'weegus-confirm-card';

      const iconWrap = document.createElement('div');
      iconWrap.className = 'weegus-confirm-icon';
      iconWrap.setAttribute('aria-hidden', 'true');
      iconWrap.innerHTML = ICONS[icon] || ICONS.backup;

      const kickerElement = createTextElement('p', 'weegus-confirm-kicker', kicker);
      const titleElement = createTextElement('h2', '', title);
      titleElement.id = 'weegusConfirmTitle';
      const messageElement = createTextElement('strong', '', message);
      messageElement.id = 'weegusConfirmMessage';

      card.append(iconWrap, kickerElement, titleElement, messageElement);
      if (detail) card.appendChild(createTextElement('p', 'weegus-confirm-detail', detail));

      const actions = document.createElement('div');
      actions.className = 'weegus-confirm-actions';
      const cancelButton = createTextElement('button', 'weegus-dialog-button weegus-dialog-cancel', cancelLabel);
      cancelButton.type = 'button';
      const choiceMode = Array.isArray(choices) && choices.length > 0;
      const choiceButtons = [];
      let confirmButton = null;
      let alternativeButton = null;
      if (choiceMode) {
        actions.classList.add('has-choices');
        choices.forEach((choice) => {
          const tone = ['primary', 'alternative', 'danger', 'warning'].includes(String(choice?.tone || '')) ? String(choice.tone) : 'primary';
          const button = createTextElement('button', `weegus-dialog-button weegus-dialog-choice tone-${tone}`, choice?.label || '');
          button.type = 'button';
          button.dataset.choiceId = String(choice?.id || '');
          if (choice?.detail) button.title = String(choice.detail);
          choiceButtons.push(button);
          actions.appendChild(button);
        });
        actions.appendChild(cancelButton);
      } else {
        confirmButton = createTextElement('button', 'weegus-dialog-button weegus-dialog-confirm', confirmLabel);
        confirmButton.type = 'button';
        alternativeButton = alternativeLabel
          ? createTextElement('button', 'weegus-dialog-button weegus-dialog-alternative', alternativeLabel) : null;
        if (alternativeButton) {
          alternativeButton.type = 'button';
          actions.classList.add('has-alternative');
          actions.append(cancelButton, confirmButton, alternativeButton);
        } else actions.append(cancelButton, confirmButton);
      }
      card.appendChild(actions);
      overlay.appendChild(card);

      let settled = false;
      const finish = (value) => {
        if (settled) return;
        settled = true;
        document.removeEventListener('keydown', onKeyDown, true);
        overlay.classList.remove('is-visible');
        document.body.classList.remove('weegus-confirm-active');
        window.setTimeout(() => overlay.remove(), 140);
        if (activeDialog?.overlay === overlay) activeDialog = null;
        window.setTimeout(() => previousFocus?.focus?.({ preventScroll: true }), 0);
        if (choiceMode) {
          resolve(typeof value === 'string' && value && value !== 'files' ? value : (value === 'files' ? false : value));
          return;
        }
        resolve(value === 'files' && alternativeButton ? 'files' : Boolean(value));
      };

      const onKeyDown = (event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          finish(false);
          return;
        }
        if (event.key === 'Enter') {
          if (choiceMode) {
            const active = document.activeElement;
            if (active?.dataset?.choiceId) {
              event.preventDefault();
              finish(active.dataset.choiceId);
            } else if (active === cancelButton) {
              event.preventDefault();
              finish(false);
            }
            return;
          }
          if (document.activeElement === cancelButton) return;
          event.preventDefault();
          finish(document.activeElement === alternativeButton ? 'files' : true);
          return;
        }
        if (event.key !== 'Tab') return;
        const focusables = choiceMode ? [...choiceButtons, cancelButton] : [cancelButton, confirmButton, alternativeButton].filter(Boolean);
        const currentIndex = focusables.indexOf(document.activeElement);
        const nextIndex = event.shiftKey
          ? (currentIndex <= 0 ? focusables.length - 1 : currentIndex - 1)
          : (currentIndex >= focusables.length - 1 ? 0 : currentIndex + 1);
        event.preventDefault();
        focusables[nextIndex].focus({ preventScroll: true });
      };

      activeDialog = { overlay, close: finish };
      cancelButton.addEventListener('click', () => finish(false));
      confirmButton?.addEventListener('click', () => finish(true));
      alternativeButton?.addEventListener('click', () => finish('files'));
      choiceButtons.forEach((button) => button.addEventListener('click', () => finish(button.dataset.choiceId || false)));
      overlay.addEventListener('mousedown', (event) => {
        if (event.target === overlay) finish(false);
      });
      document.addEventListener('keydown', onKeyDown, true);
      document.body.appendChild(overlay);
      document.body.classList.add('weegus-confirm-active');
      window.requestAnimationFrame(() => {
        overlay.classList.add('is-visible');
        const initialFocus = focusCancel ? cancelButton : (choiceMode ? choiceButtons[0] : confirmButton);
        initialFocus?.focus?.({ preventScroll: true });
      });
    });
  }

  window.WeeegusConfirmDialog = {
    ask,
    close: closeActive,
  };
})();
