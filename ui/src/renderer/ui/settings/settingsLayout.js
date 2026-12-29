(function () {
  function getContent(dialog) {
    return dialog?.querySelector?.('.settings-content') || null;
  }

  function getPages(dialog) {
    return Array.from(dialog?.querySelectorAll?.('[data-settings-section]') || []);
  }

  function lockContentToTallestSection(dialog) {
    const content = getContent(dialog);
    const pages = getPages(dialog);
    if (!content || pages.length === 0) return;

    const workspaceManaged = dialog?.classList?.contains('workspace-dialog-screen');
    const livePreview = document.body?.classList?.contains('settings-live-preview');

    // Dans le Workspace Stack, le panneau dispose déjà d'une ligne minmax(0, 1fr).
    // L'ancien verrou à 72vh laissait une bande inutilisée sous la colonne droite.
    // On laisse donc le CSS occuper toute la hauteur et on ne mesure plus les pages.
    if (workspaceManaged || livePreview) {
      content.style.height = '100%';
      content.style.maxHeight = 'none';
      content.style.overflow = 'auto';
      pages.forEach((page) => {
        page.style.minHeight = page.classList.contains('active') ? '100%' : '';
      });
      return;
    }

    const previousContentHeight = content.style.height;
    const previousContentOverflow = content.style.overflow;
    const previousStyles = pages.map((page) => ({
      page,
      display: page.style.display,
      visibility: page.style.visibility,
      position: page.style.position,
      width: page.style.width,
      inset: page.style.inset,
      pointerEvents: page.style.pointerEvents,
    }));

    content.style.height = '';
    content.style.overflow = 'hidden';

    let tallest = 0;
    const contentWidth = content.clientWidth || content.getBoundingClientRect().width || 0;

    pages.forEach((page) => {
      page.style.display = 'grid';
      page.style.visibility = 'hidden';
      page.style.position = 'absolute';
      page.style.inset = '0 auto auto 0';
      page.style.pointerEvents = 'none';
      if (contentWidth > 0) page.style.width = `${contentWidth}px`;

      tallest = Math.max(tallest, page.scrollHeight, page.getBoundingClientRect().height);
    });

    previousStyles.forEach((style) => {
      style.page.style.display = style.display;
      style.page.style.visibility = style.visibility;
      style.page.style.position = style.position;
      style.page.style.width = style.width;
      style.page.style.inset = style.inset;
      style.page.style.pointerEvents = style.pointerEvents;
    });

    const viewportLimit = Math.max(360, Math.floor(window.innerHeight * 0.72));
    const stableHeight = Math.ceil(Math.min(Math.max(tallest, 420), viewportLimit));

    content.style.height = `${stableHeight}px`;
    content.style.overflow = previousContentOverflow || 'auto';

    if (!Number.isFinite(stableHeight) || stableHeight <= 0) {
      content.style.height = previousContentHeight;
    }
  }

  function create(dialog) {
    function scheduleStableContentHeight() {
      window.requestAnimationFrame(() => lockContentToTallestSection(dialog));
    }

    function bind() {
      window.addEventListener('resize', scheduleStableContentHeight);
    }

    return {
      bind,
      scheduleStableContentHeight,
      lockContentToTallestSection: () => lockContentToTallestSection(dialog),
    };
  }

  window.WeeegusSettingsLayout = {
    create,
    lockContentToTallestSection,
  };
}());
