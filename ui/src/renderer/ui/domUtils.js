(function () {
  function $(selector, root = document) {
    return root.querySelector(selector);
  }

  function $$(selector, root = document) {
    return Array.from(root.querySelectorAll(selector));
  }

  function escapeHtml(value) {
    return String(value ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#039;');
  }

  function escapeCssValue(value) {
    return String(value ?? '').replaceAll('\\', '\\\\').replaceAll('"', '\\"');
  }

  function safeColor(value, fallback = '#6c63ff') {
    const color = String(value || '').trim();
    if (/^#[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$/.test(color)) return color;
    return fallback;
  }

  const CHECKBOX_MARKUP = `
    <svg class="gl-checkbox__check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true" focusable="false">
      <polyline points="20 6 9 17 4 12"></polyline>
    </svg>`;

  function upgradeCheckbox(input) {
    if (!(input instanceof HTMLInputElement) || input.type !== 'checkbox' || input.dataset.glCheckboxReady === 'true') return;

    const host = input.closest('.cosmic-checkbox') || input.closest('label');
    if (!host) return;

    input.dataset.glCheckboxReady = 'true';
    input.classList.add('gl-checkbox__input');
    host.classList.add('gl-checkbox');

    const oldVisual = Array.from(host.children).find((element) => element.classList?.contains('checkbox-container'))
      || input.parentElement?.querySelector?.(':scope > .checkbox-container')
      || null;
    const oldLabel = oldVisual?.querySelector?.('.label-text') || null;

    const box = document.createElement('span');
    box.className = 'gl-checkbox__box';
    box.setAttribute('aria-hidden', 'true');
    box.innerHTML = CHECKBOX_MARKUP;
    input.insertAdjacentElement('afterend', box);

    if (oldLabel) {
      oldLabel.classList.add('gl-checkbox__label');
      box.insertAdjacentElement('afterend', oldLabel);
    }
    if (oldVisual) {
      oldVisual.classList.add('hidden');
      oldVisual.hidden = true;
      oldVisual.setAttribute('aria-hidden', 'true');
    }
  }

  function upgradeCheckboxes(root = document) {
    if (root instanceof HTMLInputElement) upgradeCheckbox(root);
    root.querySelectorAll?.('input[type="checkbox"]').forEach(upgradeCheckbox);
  }

  function installCheckboxTheme() {
    upgradeCheckboxes(document);
    if (!document.documentElement || typeof MutationObserver !== 'function') return;
    const observer = new MutationObserver((records) => {
      records.forEach((record) => record.addedNodes.forEach((node) => {
        if (node instanceof Element) upgradeCheckboxes(node);
      }));
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }


  function cleanUserMessage(value, fallback = '') {
    let message = String(value?.message || value || '').trim();
    if (!message) return fallback;

    const technicalPrefixes = [
      /^Error invoking remote method ['"][^'"]+['"]:\s*/i,
      /^Error occurred in handler for ['"][^'"]+['"]:\s*/i,
      /^Unhandled promise rejection:\s*/i,
      /^Uncaught \(in promise\)\s*/i,
      /^Uncaught\s*/i,
    ];

    let previous = '';
    while (message && message !== previous) {
      previous = message;
      technicalPrefixes.forEach((pattern) => {
        message = message.replace(pattern, '').trim();
      });
      message = message.replace(/^Error:\s*Error:\s*/i, 'Error: ').trim();
    }

    return message || fallback;
  }

  window.WeeegusDom = {
    $,
    $$,
    escapeHtml,
    escapeCssValue,
    safeColor,
    cleanUserMessage,
    upgradeCheckboxes,
  };

  installCheckboxTheme();
}());
