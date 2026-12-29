(function () {
  const EASTER_EGG_SOUND = 'assets/easter-egg.mp3';
  const SURVIVAL_LOGO_SOUND = 'assets/survival-logo.mp3';
  const SURVIVAL_LOGO_FALLBACK_SOUND = 'assets/survival-logo-fallback.wav';
  const EASTER_EGG_VOLUME = 0.75;
  const SURVIVAL_LOGO_VOLUME = 0.82;
  const activeEasterEggSounds = new Set();


  function playAudioOnce(src, volume = 0.75, fallbackSrc = '') {
    try {
      const audio = new Audio(src);
      audio.preload = 'auto';
      audio.volume = volume;

      activeEasterEggSounds.add(audio);

      const cleanup = () => {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
        activeEasterEggSounds.delete(audio);
      };

      audio.addEventListener('ended', cleanup, { once: true });
      audio.addEventListener('error', () => {
        cleanup();
        if (fallbackSrc) playAudioOnce(fallbackSrc, volume);
      }, { once: true });

      const result = audio.play();
      if (result?.catch) {
        result.catch(() => {
          cleanup();
          if (fallbackSrc) playAudioOnce(fallbackSrc, volume);
        });
      }
    } catch (_) {
      // Sons Easter Egg silencieux en cas de souci audio : aucune erreur visible pour l'utilisateur.
    }
  }

  function playWeeegusEasterEgg() {
    // Comme dans le Weeegus Python, les clics rapides se cumulent et le son peut être lu plusieurs fois en même temps.
    playAudioOnce(EASTER_EGG_SOUND, EASTER_EGG_VOLUME);
  }

  function playSurvivalLogoSound() {
    // Son dédié au logo Survival issu de l’ancien projet Python, distinct du son Easter Egg classique.
    playAudioOnce(SURVIVAL_LOGO_SOUND, SURVIVAL_LOGO_VOLUME, SURVIVAL_LOGO_FALLBACK_SOUND);
  }


  function create({
    eggText,
    aboutButton,
    aboutDialog,
    closeAboutButton,
    settingsButton,
    windowMinimizeButton,
    windowMaximizeButton,
    windowCloseButton,
    externalLinkButtons = [],
    onSettings,
    onBrandEgg,
  } = {}) {
    function isSettingsLivePreview() {
      return Boolean(document.body?.classList?.contains('settings-live-preview'));
    }

    function isAboutLockedByLivePreview() {
      return Boolean(
        aboutButton?.disabled
        || aboutButton?.getAttribute?.('aria-disabled') === 'true'
      );
    }

    function openAbout(event) {
      if (isAboutLockedByLivePreview()) {
        event?.preventDefault?.();
        event?.stopPropagation?.();
        return false;
      }
      if (window.WeeegusModalMotion?.open) window.WeeegusModalMotion.open(aboutDialog);
      else aboutDialog?.showModal?.();
      return true;
    }

    function closeAbout() {
      if (window.WeeegusModalMotion?.close) window.WeeegusModalMotion.close(aboutDialog);
      else aboutDialog?.close?.();
    }

    function bind() {
      eggText?.addEventListener('click', (event) => {
        if (isSettingsLivePreview()) return;
        playWeeegusEasterEgg();
        onBrandEgg?.(event);
      });
      aboutButton?.addEventListener('click', openAbout);
      closeAboutButton?.addEventListener('click', closeAbout);
      settingsButton?.addEventListener('click', () => onSettings?.());
      externalLinkButtons.forEach((button) => {
        button?.addEventListener('click', () => {
          const url = button.dataset.openExternal || '';
          if (url && !isSettingsLivePreview()) window.weegus?.shell?.openExternal?.(url);
        });
      });
      windowMinimizeButton?.addEventListener('click', () => { if (!isSettingsLivePreview()) window.weegus.window.minimize(); });
      windowMaximizeButton?.addEventListener('click', () => { if (!isSettingsLivePreview()) window.weegus.window.toggleMaximize(); });
      windowCloseButton?.addEventListener('click', () => { if (!isSettingsLivePreview()) window.weegus.window.close(); });
    }

    return {
      bind,
      openAbout,
      closeAbout,
      playWeeegusEasterEgg,
      playSurvivalLogoSound,
    };
  }

  window.WeeegusTopBar = {
    create,
    playWeeegusEasterEgg,
    playSurvivalLogoSound,
  };
}());
