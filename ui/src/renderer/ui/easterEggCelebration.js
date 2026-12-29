(function () {
  const t = (key, variables = {}) => window.WeeegusI18n?.t?.(key, variables) || String(key || '');
  const NOTIFICATION_DURATION_MS = 10_000;
  const FIREWORK_DURATION_MS = 4_000;
  const EASTER_EGG_NUMBERS = Object.freeze({
    weegusSound: 1,
    survival: 2,
    'weeegus-game': 3,
    weegusGame: 3,
  });
  const BURSTS = Object.freeze([
    Object.freeze({ x: 10, y: 22, delay: 420, hue: 332, distance: 25, ring: 20 }),
    Object.freeze({ x: 88, y: 20, delay: 610, hue: 42, distance: 27, ring: 22 }),
    Object.freeze({ x: 50, y: 28, delay: 780, hue: 194, distance: 29, ring: 24 }),
    Object.freeze({ x: 23, y: 55, delay: 990, hue: 278, distance: 24, ring: 20 }),
    Object.freeze({ x: 77, y: 53, delay: 1_160, hue: 116, distance: 26, ring: 22 }),
    Object.freeze({ x: 50, y: 70, delay: 1_340, hue: 8, distance: 30, ring: 25 }),
    Object.freeze({ x: 8, y: 76, delay: 1_520, hue: 214, distance: 24, ring: 21 }),
    Object.freeze({ x: 92, y: 74, delay: 1_690, hue: 318, distance: 25, ring: 22 }),
    Object.freeze({ x: 34, y: 34, delay: 1_860, hue: 62, distance: 28, ring: 23 }),
    Object.freeze({ x: 66, y: 32, delay: 2_020, hue: 154, distance: 28, ring: 23 }),
    Object.freeze({ x: 31, y: 81, delay: 2_210, hue: 258, distance: 27, ring: 24 }),
    Object.freeze({ x: 69, y: 81, delay: 2_390, hue: 352, distance: 29, ring: 25 }),
  ]);
  const SPARKS_PER_BURST = 32;
  const GLITTERS_PER_BURST = 12;

  function eggNumber(id = '') {
    return Number(EASTER_EGG_NUMBERS[String(id || '').trim()] || 0);
  }

  function removeFireworks() {
    document.querySelectorAll('.easter-egg-fireworks').forEach((element) => element.remove());
  }

  function createRocket(config) {
    const rocket = document.createElement('span');
    rocket.className = 'easter-egg-firework-rocket';
    rocket.style.left = `${config.x}%`;
    rocket.style.top = `${config.y}%`;
    rocket.style.setProperty('--rocket-delay', `${Math.max(0, config.delay - 420)}ms`);
    rocket.style.setProperty('--rocket-hue', String(config.hue));
    rocket.style.setProperty('--rocket-travel', `${Math.max(34, Math.min(68, 92 - config.y))}vh`);
    return rocket;
  }

  function createSpark({ angle, distance, delay, hue, index }) {
    const radians = (angle * Math.PI) / 180;
    const spark = document.createElement('span');
    spark.className = 'easter-egg-firework-spark';
    spark.style.setProperty('--firework-dx', `${(Math.cos(radians) * distance).toFixed(3)}vmin`);
    spark.style.setProperty('--firework-dy', `${(Math.sin(radians) * distance + 2.5 + (index % 4) * 0.8).toFixed(3)}vmin`);
    spark.style.setProperty('--firework-rotation', `${angle + 90}deg`);
    spark.style.setProperty('--firework-delay', `${delay + (index % 4) * 16}ms`);
    spark.style.setProperty('--firework-hue', String((hue + index * 23) % 360));
    spark.style.setProperty('--firework-width', `${4 + (index % 4)}px`);
    spark.style.setProperty('--firework-length', `${18 + (index % 5) * 4}px`);
    return spark;
  }

  function createGlitter({ angle, distance, delay, hue, index }) {
    const radians = (angle * Math.PI) / 180;
    const glitter = document.createElement('span');
    glitter.className = 'easter-egg-firework-glitter';
    glitter.style.setProperty('--glitter-dx', `${(Math.cos(radians) * distance).toFixed(3)}vmin`);
    glitter.style.setProperty('--glitter-dy', `${(Math.sin(radians) * distance + 4 + (index % 3) * 1.2).toFixed(3)}vmin`);
    glitter.style.setProperty('--glitter-delay', `${delay + 120 + (index % 4) * 38}ms`);
    glitter.style.setProperty('--glitter-hue', String((hue + 42 + index * 31) % 360));
    glitter.style.setProperty('--glitter-size', `${7 + (index % 4) * 2}px`);
    return glitter;
  }

  function launchFireworks() {
    removeFireworks();
    const overlay = document.createElement('div');
    overlay.className = 'easter-egg-fireworks';
    overlay.setAttribute('aria-hidden', 'true');
    overlay.dataset.durationMs = String(FIREWORK_DURATION_MS);
    overlay.dataset.intensity = 'spectacular';
    overlay.dataset.burstCount = String(BURSTS.length);
    overlay.dataset.sparkCount = String(BURSTS.length * (SPARKS_PER_BURST + GLITTERS_PER_BURST));

    BURSTS.forEach((config, burstIndex) => {
      overlay.appendChild(createRocket(config));

      const burst = document.createElement('span');
      burst.className = 'easter-egg-firework-burst';
      burst.style.left = `${config.x}%`;
      burst.style.top = `${config.y}%`;
      burst.style.setProperty('--burst-delay', `${config.delay}ms`);
      burst.style.setProperty('--burst-hue', String(config.hue));
      burst.style.setProperty('--burst-ring-size', `${config.ring}vmin`);

      for (let index = 0; index < SPARKS_PER_BURST; index += 1) {
        burst.appendChild(createSpark({
          angle: (360 / SPARKS_PER_BURST) * index + burstIndex * 8.5,
          distance: config.distance + (index % 5) * 1.7,
          delay: config.delay,
          hue: config.hue,
          index,
        }));
      }

      for (let index = 0; index < GLITTERS_PER_BURST; index += 1) {
        burst.appendChild(createGlitter({
          angle: (360 / GLITTERS_PER_BURST) * index + burstIndex * 13,
          distance: config.distance * 0.72 + (index % 4) * 1.35,
          delay: config.delay,
          hue: config.hue,
          index,
        }));
      }

      overlay.appendChild(burst);
    });

    document.body.appendChild(overlay);
    window.clearTimeout(launchFireworks.timer);
    launchFireworks.timer = window.setTimeout(removeFireworks, FIREWORK_DURATION_MS);
    return overlay;
  }

  function create({ toast } = {}) {
    function celebrate(id = '') {
      const number = eggNumber(id);
      if (!number) return false;
      toast?.(t('easter.discovery.found', { number }), 'success', {
        duration: NOTIFICATION_DURATION_MS,
        exactDuration: true,
        variant: 'easter-egg',
      });
      launchFireworks();
      return true;
    }

    return Object.freeze({ celebrate, launchFireworks, removeFireworks, eggNumber });
  }

  window.WeeegusEasterEggCelebration = Object.freeze({
    create,
    eggNumber,
    NOTIFICATION_DURATION_MS,
    FIREWORK_DURATION_MS,
  });
}());
