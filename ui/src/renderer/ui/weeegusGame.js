(function () {
  const registry = window.WeeegusMinigameRegistry;
  const MINIGAMES = registry?.GAMES || Object.freeze([]);
  const SECRET_FINGERPRINT = MINIGAMES[0]?.secretDigest || '';
  const LOGICAL_WIDTH = 960;
  const LOGICAL_HEIGHT = 360;
  const GROUND_Y = 292;
  const BASE_SPEED = 300;
  const LEGACY_SPEED_KNEE = 760;
  const LEGACY_ACCELERATION = .012;
  const LEGACY_SPEED_KNEE_DISTANCE = (LEGACY_SPEED_KNEE - BASE_SPEED) / LEGACY_ACCELERATION;
  const ENDLESS_SPEED_GROWTH = 1.65;

  function gameAudioAssetUrl(fileName = '') {
    try {
      const baseUrl = document.currentScript?.src || document.baseURI || window.location.href;
      return new URL(`../assets/weeegus-game/${fileName}`, baseUrl).href;
    } catch (_) {
      return `assets/weeegus-game/${fileName}`;
    }
  }

  const GAME_AUDIO = Object.freeze({
    wind: gameAudioAssetUrl('wind.mp3'),
    jump: gameAudioAssetUrl('jump.mp3'),
    ground: gameAudioAssetUrl('ground.mp3'),
  });



  const STAR_FIELD = Object.freeze([
    [34, 42, 1.5, .42], [89, 116, 2.2, .74], [147, 67, 1.2, .5], [206, 151, 1.8, .62],
    [258, 31, 2.5, .82], [312, 98, 1.3, .48], [367, 55, 1.8, .7], [421, 132, 1.1, .44],
    [476, 84, 2.3, .76], [523, 22, 1.4, .52], [579, 163, 1.9, .66], [628, 73, 1.2, .46],
    [684, 119, 2.6, .84], [735, 39, 1.4, .54], [789, 145, 1.7, .64], [842, 92, 1.1, .4],
    [904, 54, 2.1, .72], [951, 127, 1.5, .56], [116, 181, 1.1, .36], [337, 187, 1.5, .46],
    [548, 197, 1.2, .4], [772, 184, 1.8, .55], [925, 204, 1.1, .34],
  ]);

  const t = (key, variables = {}) => window.WeeegusI18n?.t?.(key, variables) || String(key || '');

  const isSecretSearch = (value = '') => Boolean(registry?.isSecretSearch?.(value));
  const gamesForSearch = (value = '') => registry?.gamesForSearch?.(value) || [];


  function wrap(value, size) {
    const next = value % size;
    return next < 0 ? next + size : next;
  }

  function drawCloudPath(ctx, x, y, scale = 1) {
    ctx.beginPath();
    ctx.moveTo(x, y + 20 * scale);
    ctx.bezierCurveTo(x - 16 * scale, y + 6 * scale, x + 8 * scale, y - 10 * scale, x + 28 * scale, y + 2 * scale);
    ctx.bezierCurveTo(x + 38 * scale, y - 12 * scale, x + 64 * scale, y - 8 * scale, x + 72 * scale, y + 8 * scale);
    ctx.bezierCurveTo(x + 92 * scale, y + 6 * scale, x + 104 * scale, y + 20 * scale, x + 100 * scale, y + 34 * scale);
    ctx.lineTo(x + 6 * scale, y + 34 * scale);
    ctx.bezierCurveTo(x - 8 * scale, y + 32 * scale, x - 10 * scale, y + 26 * scale, x, y + 20 * scale);
    ctx.closePath();
  }

  function create({ grid, empty, getData, setData, toast, survival, playCollisionSound } = {}) {
    let overlay = null;
    let canvas = null;
    let ctx = null;
    let animationFrame = 0;
    let lastTime = 0;
    let started = false;
    let gameOver = false;
    let paused = false;
    let muted = false;
    let score = 0;
    let distance = 0;
    let speed = BASE_SPEED;
    let spawnTimer = 0;
    let parallax = { sky: 0, hillsFar: 0, hillsNear: 0, ground: 0 };
    let obstacles = [];
    let player = null;
    let resizeObserver = null;
    let restartUnlockAt = 0;
    let restartUnlockTimer = 0;
    let windAudio = null;
    let jumpAudio = null;
    let groundAudio = null;

    function createGameAudio(src, { volume = 1, loop = false } = {}) {
      try {
        const audio = new Audio(src);
        audio.preload = 'auto';
        audio.volume = volume;
        audio.loop = loop;
        return audio;
      } catch (_) {
        return null;
      }
    }

    function ensureGameAudio() {
      // Ne jamais rappeler load() sur une piste déjà créée : load() remet le média
      // à zéro et interrompait wind.mp3 dès qu'un effet jump/ground était joué.
      if (!windAudio) {
        windAudio = createGameAudio(GAME_AUDIO.wind, { volume: .39, loop: true });
        try { windAudio?.load?.(); } catch (_) { /* weeegus-benign: API audio best-effort; le mini-jeu doit continuer sans son. */ }
      }
      if (!jumpAudio) {
        jumpAudio = createGameAudio(GAME_AUDIO.jump, { volume: .385 });
        try { jumpAudio?.load?.(); } catch (_) { /* weeegus-benign: API audio best-effort; le mini-jeu doit continuer sans son. */ }
      }
      if (!groundAudio) {
        groundAudio = createGameAudio(GAME_AUDIO.ground, { volume: .28 });
        try { groundAudio?.load?.(); } catch (_) { /* weeegus-benign: API audio best-effort; le mini-jeu doit continuer sans son. */ }
      }
      applyAudioMuteState();
    }

    function applyAudioMuteState() {
      [windAudio, jumpAudio, groundAudio].forEach((audio) => {
        if (audio) audio.muted = muted;
      });
    }

    function playAudio(audio) {
      if (!audio || muted) return;
      try {
        audio.currentTime = 0;
        const result = audio.play?.();
        if (result?.catch) result.catch(() => { /* weeegus-benign: la lecture audio peut être refusée; le jeu continue sans son. */ });
      } catch (_) { /* weeegus-benign: API audio best-effort; le mini-jeu doit continuer sans son. */ }
    }

    function playWind() {
      ensureGameAudio();
      if (!windAudio || !overlay || !started || paused || gameOver || muted) return;
      try {
        const result = windAudio.play?.();
        if (result?.catch) result.catch(() => { /* weeegus-benign: la lecture audio peut être refusée; le jeu continue sans son. */ });
      } catch (_) { /* weeegus-benign: API audio best-effort; le mini-jeu doit continuer sans son. */ }
    }

    function pauseWind() {
      try { windAudio?.pause?.(); } catch (_) { /* weeegus-benign: API audio best-effort; le mini-jeu doit continuer sans son. */ }
    }

    function updateGameControls() {
      if (!overlay) return;
      const muteButton = overlay.querySelector('[data-weeegus-game-mute]');
      const pauseButton = overlay.querySelector('[data-weeegus-game-pause]');
      const restartButton = overlay.querySelector('[data-weeegus-game-restart]');
      const muteLabel = t(muted ? 'easter.game.unmute' : 'easter.game.mute');
      const pauseLabel = t(paused ? 'easter.game.resume' : 'easter.game.pauseAction');

      if (muteButton) {
        muteButton.dataset.state = muted ? 'muted' : 'audible';
        muteButton.setAttribute('aria-pressed', String(muted));
        muteButton.setAttribute('aria-label', muteLabel);
        muteButton.title = muteLabel;
        const label = muteButton.querySelector('[data-weeegus-game-mute-label]');
        if (label) label.textContent = muteLabel;
      }

      if (pauseButton) {
        pauseButton.dataset.state = !started ? 'idle' : paused ? 'paused' : 'running';
        pauseButton.setAttribute('aria-pressed', String(started && paused));
        pauseButton.setAttribute('aria-label', pauseLabel);
        pauseButton.title = pauseLabel;
        pauseButton.disabled = Boolean(gameOver || !started);
        const label = pauseButton.querySelector('[data-weeegus-game-pause-label]');
        if (label) label.textContent = pauseLabel;
      }

      if (restartButton) {
        restartButton.disabled = Boolean(!gameOver || Date.now() < restartUnlockAt);
      }
    }

    function toggleMuted() {
      muted = !muted;
      ensureGameAudio();
      applyAudioMuteState();
      if (muted) pauseWind();
      else if (overlay && started && !paused && !gameOver) playWind();
      updateGameControls();
    }

    function releaseGameAudio() {
      [windAudio, jumpAudio, groundAudio].forEach((audio) => {
        if (!audio) return;
        try {
          audio.pause?.();
          audio.removeAttribute?.('src');
          audio.load?.();
        } catch (_) { /* weeegus-benign: API audio best-effort; le mini-jeu doit continuer sans son. */ }
      });
      windAudio = null;
      jumpAudio = null;
      groundAudio = null;
    }

    function data() {
      return getData?.() || {};
    }

    function minigameById(gameId = '') {
      return registry?.gameById?.(gameId) || MINIGAMES[0];
    }

    function bestScore(gameId = 'weeegus-game') {
      const game = minigameById(gameId);
      const storeKey = game.settingsScoreKey || 'weegusGame';
      return Math.max(0, Math.floor(Number(data()?.settings?.easterEggs?.[storeKey]?.bestScore) || 0));
    }

    function updateHud() {
      if (!overlay) return;
      const scoreNode = overlay.querySelector('[data-weeegus-game-score]');
      const bestNode = overlay.querySelector('[data-weeegus-game-best]');
      if (scoreNode) scoreNode.textContent = String(score).padStart(5, '0');
      if (bestNode) bestNode.textContent = String(Math.max(bestScore(), score)).padStart(5, '0');
    }

    function refreshTranslations() {
      if (overlay) {
        window.WeeegusI18n?.apply?.(overlay);
        updateHud();
        const stateLabel = overlay.querySelector('[data-weeegus-game-state-label]');
        if (stateLabel) {
          stateLabel.textContent = gameOver ? t('easter.game.gameOver') : paused ? t('easter.game.paused') : '';
        }
        updateGameControls();
      }
      grid?.querySelectorAll?.('[data-weeegus-game-launch]').forEach((card) => {
        const hint = card.querySelector('[data-weeegus-game-card-hint]');
        if (hint) hint.textContent = t('easter.game.cardHint');
        card.setAttribute('aria-label', `${card.dataset.weeegusGameTitle || t('easter.game.title')}. ${t('easter.game.cardHint')}`);
      });
    }

    async function recordScore(nextScore = 0) {
      try {
        await survival?.recordMinigameScore?.('weeegus-game', Math.max(0, Math.floor(Number(nextScore) || 0)));
      } catch (error) {
        toast?.(error?.message || t('settings.easterEggs.saveError'), 'error');
      }
    }

    function attachSearchCardEvents() {
      grid?.querySelectorAll?.('[data-weeegus-game-launch]')?.forEach((button) => {
        button.addEventListener('click', () => open(button.dataset.weeegusGameId || 'weeegus-game'));
      });
    }

    function renderSearchCard() {
      if (!grid) return;
      const games = gamesForSearch(window.document.querySelector('#searchInput')?.value || '');
      empty?.classList.add('hidden');
      grid.className = 'game-grid search-game-grid weeegus-game-search-grid';
      grid.innerHTML = games.map((game) => `
        <button class="weegus-game-search-card game-card card-style-coverless" type="button" data-weeegus-game-launch data-weeegus-game-id="${game.id}" data-weeegus-game-title="${game.title}" aria-label="${game.title}. ${t(game.cardHintKey)}">
          <span class="weegus-game-card-art"><img src="assets/weeegus-game-cover.png" alt="" draggable="false" /></span>
          <span class="weegus-game-card-copy">
            <span class="weegus-game-card-topline">Easter Egg #3</span>
            <strong>${game.title}</strong>
            <small data-weeegus-game-card-hint>${t(game.cardHintKey)}</small>
          </span>
          <span class="weegus-game-card-footer">
            <span class="weegus-game-card-badge">Mini game</span>
            <span class="weegus-game-card-action">▶</span>
          </span>
        </button>
      `).join('');
      attachSearchCardEvents();
    }

    function clearSearchCard() {
      if (!grid?.classList?.contains('weegus-game-search-grid')) return;
      grid.classList.remove('weegus-game-search-grid');
      grid.innerHTML = '';
    }

    function fitCanvas() {
      if (!canvas || !ctx) return;
      const rect = canvas.getBoundingClientRect();
      const ratio = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
      canvas.width = Math.max(1, Math.round(rect.width * ratio));
      canvas.height = Math.max(1, Math.round(rect.height * ratio));
      ctx.setTransform(canvas.width / LOGICAL_WIDTH, 0, 0, canvas.height / LOGICAL_HEIGHT, 0, 0);
    }

    function prepareGame() {
      score = 0;
      distance = 0;
      speed = BASE_SPEED;
      spawnTimer = 1.45;
      parallax = { sky: 0, hillsFar: 0, hillsNear: 0, ground: 0 };
      obstacles = [];
      player = {
        x: 102,
        y: GROUND_Y - 50,
        w: 90,
        h: 50,
        vy: 0,
        grounded: true,
        jumpPose: 0,
      };
      started = false;
      gameOver = false;
      paused = false;
      restartUnlockAt = 0;
      if (restartUnlockTimer) window.clearTimeout(restartUnlockTimer);
      restartUnlockTimer = 0;
      pauseWind();
      window.cancelAnimationFrame(animationFrame);
      animationFrame = 0;
      overlay?.classList.remove('is-game-over', 'is-paused', 'is-new-record', 'is-restart-locked');
      overlay?.classList.add('is-awaiting-start');
      const stateLabel = overlay?.querySelector('[data-weeegus-game-state-label]');
      if (stateLabel) stateLabel.textContent = '';
      updateHud();
      updateGameControls();
      draw();
    }

    function resetGame() {
      score = 0;
      distance = 0;
      speed = BASE_SPEED;
      spawnTimer = 1.45;
      parallax = { sky: 0, hillsFar: 0, hillsNear: 0, ground: 0 };
      obstacles = [];
      player = {
        x: 102,
        y: GROUND_Y - 50,
        w: 90,
        h: 50,
        vy: 0,
        grounded: true,
        jumpPose: 0,
      };
      gameOver = false;
      restartUnlockAt = 0;
      if (restartUnlockTimer) window.clearTimeout(restartUnlockTimer);
      restartUnlockTimer = 0;
      paused = false;
      started = true;
      playWind();
      lastTime = performance.now();
      overlay?.classList.remove('is-awaiting-start', 'is-game-over', 'is-paused', 'is-new-record', 'is-restart-locked');
      const stateLabel = overlay?.querySelector('[data-weeegus-game-state-label]');
      if (stateLabel) stateLabel.textContent = '';
      updateHud();
      updateGameControls();
      window.cancelAnimationFrame(animationFrame);
      animationFrame = window.requestAnimationFrame(loop);
    }

    function jump() {
      if (!overlay || !started) return;
      if (gameOver) {
        if (Date.now() < restartUnlockAt) return;
        resetGame();
        return;
      }
      if (paused) {
        setPaused(false);
        return;
      }
      if (!player?.grounded) return;
      player.vy = -715;
      player.grounded = false;
      player.jumpPose = 1;
      ensureGameAudio();
      playAudio(jumpAudio);
    }

    function smallObstacle(index) {
      return ['salad', 'tomato', 'carrot'][index % 3];
    }

    function largeObstacle(index) {
      return ['bucket', 'basket', 'ladder'][index % 3];
    }

    function obstacleDimensions(kind) {
      switch (kind) {
        case 'salad': return { w: 50, h: 34, size: 'small' };
        case 'tomato': return { w: 34, h: 34, size: 'small' };
        case 'carrot': return { w: 24, h: 56, size: 'small' };
        case 'bucket': return { w: 54, h: 74, size: 'large' };
        case 'basket': return { w: 64, h: 60, size: 'large' };
        case 'ladder': return { w: 40, h: 76, size: 'large' };
        default: return { w: 48, h: 42, size: 'small' };
      }
    }

    function spawnObstacle() {
      const tierIndex = Math.floor(distance / 380);
      const wantsLarge = distance > 1900 && Math.random() < Math.min(.42, .05 + distance / 11500);
      const kind = wantsLarge ? largeObstacle(tierIndex + obstacles.length) : smallObstacle(tierIndex + obstacles.length);
      const dimensions = obstacleDimensions(kind);
      obstacles.push({
        x: LOGICAL_WIDTH + 30,
        y: GROUND_Y - dimensions.h,
        ...dimensions,
        kind,
      });
      const pressure = Math.min(.2, distance / 32000);
      spawnTimer = wantsLarge ? (1.9 - pressure + Math.random() * .52) : (1.38 - pressure + Math.random() * .48);
    }

    function collides(a, b) {
      const padX = 12;
      const padY = 7;
      return a.x + padX < b.x + b.w - 6
        && a.x + a.w - padX > b.x + 6
        && a.y + padY < b.y + b.h - 4
        && a.y + a.h - 4 > b.y + 4;
    }

    async function endGame() {
      if (gameOver) return;
      gameOver = true;
      restartUnlockAt = Date.now() + 1000;
      pauseWind();
      if (!muted) {
        try { playCollisionSound?.(); } catch (_) { /* weeegus-benign: API audio best-effort; le mini-jeu doit continuer sans son. */ }
      }
      overlay?.classList.add('is-game-over', 'is-restart-locked');
      const restartButton = overlay?.querySelector('[data-weeegus-game-restart]');
      if (restartButton) restartButton.disabled = true;
      if (restartUnlockTimer) window.clearTimeout(restartUnlockTimer);
      restartUnlockTimer = window.setTimeout(() => {
        restartUnlockTimer = 0;
        overlay?.classList.remove('is-restart-locked');
        updateGameControls();
      }, 1000);
      const stateLabel = overlay?.querySelector('[data-weeegus-game-state-label]');
      if (stateLabel) stateLabel.textContent = t('easter.game.gameOver');
      const oldBest = bestScore();
      if (score > oldBest) {
        overlay?.classList.add('is-new-record');
        toast?.(t('easter.game.newRecord', { score }), 'success');
      }
      await recordScore(score);
      updateHud();
      updateGameControls();
    }

    function difficultySpeed(currentDistance = 0) {
      const safeDistance = Math.max(0, Number(currentDistance) || 0);
      const legacySpeed = BASE_SPEED + safeDistance * LEGACY_ACCELERATION;
      if (legacySpeed <= LEGACY_SPEED_KNEE) return legacySpeed;

      // Jusqu'au palier historique, la difficulté reste exactement identique.
      // Ensuite, la racine carrée maintient une progression sans plafond fixe
      // tout en évitant une accélération exponentielle injouable sur les longues parties.
      const endlessDistance = safeDistance - LEGACY_SPEED_KNEE_DISTANCE;
      return LEGACY_SPEED_KNEE + Math.sqrt(endlessDistance) * ENDLESS_SPEED_GROWTH;
    }

    function update(dt) {
      if (!player || gameOver || paused) return;
      speed = difficultySpeed(distance);
      distance += speed * dt;
      score = Math.floor(distance / 10);

      parallax.sky = wrap(parallax.sky + speed * dt * .08, LOGICAL_WIDTH);
      parallax.hillsFar = wrap(parallax.hillsFar + speed * dt * .18, 520);
      parallax.hillsNear = wrap(parallax.hillsNear + speed * dt * .32, 420);
      parallax.ground = wrap(parallax.ground + speed * dt * 1.45, 82);

      const wasAirborne = !player.grounded;
      player.vy += 1940 * dt;
      player.y += player.vy * dt;
      player.jumpPose = Math.max(0, player.jumpPose - dt * 1.8);
      const floorY = GROUND_Y - player.h;
      if (player.y >= floorY) {
        player.y = floorY;
        player.vy = 0;
        player.grounded = true;
        player.jumpPose = 0;
        if (wasAirborne) {
          ensureGameAudio();
          playAudio(groundAudio);
        }
      }

      spawnTimer -= dt;
      if (spawnTimer <= 0) spawnObstacle();
      obstacles.forEach((obstacle) => { obstacle.x -= speed * dt; });
      obstacles = obstacles.filter((obstacle) => obstacle.x + obstacle.w > -24);
      if (obstacles.some((obstacle) => collides(player, obstacle))) endGame();
      updateHud();
    }

    function tileLoop(drawOne, spacing, start = -spacing, end = LOGICAL_WIDTH + spacing) {
      for (let x = start; x <= end; x += spacing) drawOne(x);
    }

    function drawBackground() {
      const gradient = ctx.createLinearGradient(0, 0, 0, LOGICAL_HEIGHT);
      gradient.addColorStop(0, '#171022');
      gradient.addColorStop(.52, '#2a1c4a');
      gradient.addColorStop(1, '#152824');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

      STAR_FIELD.forEach(([baseX, y, radius, alpha]) => {
        const x = wrap(baseX - parallax.sky, LOGICAL_WIDTH);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.globalAlpha = 1;

      ctx.save();
      ctx.globalAlpha = .16;
      ctx.fillStyle = '#ffffff';
      tileLoop((seed) => {
        drawCloudPath(ctx, seed - parallax.sky * .58, 62 + (seed % 2) * 18, .9 + (seed % 3) * .18);
        ctx.fill();
      }, 248, -248, LOGICAL_WIDTH + 248);
      ctx.restore();

      ctx.fillStyle = '#43305e';
      tileLoop((baseX) => {
        const x = baseX - parallax.hillsFar;
        ctx.beginPath();
        ctx.moveTo(x, LOGICAL_HEIGHT);
        ctx.quadraticCurveTo(x + 90, 214, x + 180, LOGICAL_HEIGHT);
        ctx.closePath();
        ctx.fill();
      }, 180, -180, LOGICAL_WIDTH + 180);

      ctx.fillStyle = '#2a5d48';
      tileLoop((baseX) => {
        const x = baseX - parallax.hillsNear;
        ctx.beginPath();
        ctx.moveTo(x, LOGICAL_HEIGHT);
        ctx.quadraticCurveTo(x + 70, 228, x + 140, LOGICAL_HEIGHT);
        ctx.closePath();
        ctx.fill();
      }, 140, -140, LOGICAL_WIDTH + 140);

      ctx.fillStyle = '#18241c';
      ctx.fillRect(0, GROUND_Y, LOGICAL_WIDTH, LOGICAL_HEIGHT - GROUND_Y);
      ctx.fillStyle = '#7ebd5d';
      ctx.fillRect(0, GROUND_Y - 2, LOGICAL_WIDTH, 6);
      ctx.fillStyle = '#244129';
      tileLoop((x) => { ctx.fillRect(x - parallax.ground, GROUND_Y + 15, 36, 5); }, 82, -82, LOGICAL_WIDTH + 82);
      tileLoop((x) => {
        const px = x - parallax.ground * 1.15;
        ctx.strokeStyle = 'rgba(170, 223, 109, .18)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(px, GROUND_Y + 20);
        ctx.lineTo(px + 8, GROUND_Y + 8);
        ctx.lineTo(px + 18, GROUND_Y + 20);
        ctx.stroke();
      }, 44, -44, LOGICAL_WIDTH + 44);
    }

    function drawSnail() {
      const p = player;
      if (!p) return;
      const jumpProgress = Math.min(1, Math.max(0, (GROUND_Y - p.h - p.y) / 82));
      const isJumpingPose = !p.grounded && jumpProgress > .18;
      const bob = p.grounded ? Math.sin(distance / 26) * 1.5 : -jumpProgress * 2;
      const speedStretch = Math.min(1.45, speed / LEGACY_SPEED_KNEE);
      const antennaBend = 8 + speedStretch * 8;

      ctx.save();
      ctx.translate(p.x, p.y + bob);

      // Cape
      ctx.fillStyle = '#c61e36';
      ctx.beginPath();
      ctx.moveTo(46, 18);
      ctx.quadraticCurveTo(22, 0, 8, 18 + Math.sin(distance / 18) * 4);
      ctx.quadraticCurveTo(26, 22, 48, 36);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255,150,150,.35)';
      ctx.beginPath();
      ctx.moveTo(44, 19);
      ctx.quadraticCurveTo(28, 16, 18, 23);
      ctx.strokeStyle = 'rgba(255,170,170,.42)';
      ctx.lineWidth = 2.6;
      ctx.stroke();

      // Body and tail
      ctx.fillStyle = '#abd75e';
      ctx.beginPath();
      ctx.ellipse(44, 37, 43, 12.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(77, 27, 23, 19, -.12, 0, Math.PI * 2);
      ctx.fill();

      // Shell
      const shell = ctx.createRadialGradient(28, 14, 4, 32, 20, 32);
      shell.addColorStop(0, '#ffd8ff');
      shell.addColorStop(.46, '#b967ea');
      shell.addColorStop(1, '#4b256f');
      ctx.fillStyle = shell;
      ctx.beginPath();
      ctx.arc(32, 22, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(249, 223, 255, .75)';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(32, 22, 18, .14, Math.PI * 2.1);
      ctx.arc(32, 22, 9, .26, Math.PI * 2.1);
      ctx.stroke();

      // Antennas with speed bend
      ctx.strokeStyle = '#abd75e';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(76, 16);
      ctx.quadraticCurveTo(74 - antennaBend * .45, 6, 70 - antennaBend, 3 + Math.sin(distance / 14) * 1.5);
      ctx.moveTo(86, 18);
      ctx.quadraticCurveTo(82 - antennaBend * .3, 6, 78 - antennaBend * .68, 0 + Math.sin(distance / 12) * 1.7);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(70 - antennaBend, 3 + Math.sin(distance / 14) * 1.5, 4, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(78 - antennaBend * .68, 0 + Math.sin(distance / 12) * 1.7, 4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#191720';
      ctx.beginPath(); ctx.arc(70 - antennaBend, 3 + Math.sin(distance / 14) * 1.5, 1.6, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(78 - antennaBend * .68, 0 + Math.sin(distance / 12) * 1.7, 1.6, 0, Math.PI * 2); ctx.fill();

      // Face
      ctx.strokeStyle = '#31421d';
      ctx.lineCap = 'round';
      if (isJumpingPose) {
        // Sourire bouche fermée pendant le saut, sans bras ni yeux dupliqués.
        ctx.strokeStyle = '#31421d';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(72, 31);
        ctx.quadraticCurveTo(80, 39, 90, 31);
        ctx.stroke();
      } else {
        ctx.strokeStyle = '#31421d';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(69, 31);
        ctx.quadraticCurveTo(78, 43, 93, 34);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(73, 35);
        ctx.quadraticCurveTo(80, 45, 89, 38);
        ctx.stroke();
        ctx.fillStyle = '#8b2940';
        ctx.beginPath();
        ctx.ellipse(83, 36.5, 5.5, 3.4, .2, 0, Math.PI);
        ctx.fill();
      }

      ctx.restore();
    }

    function drawSalad(obstacle) {
      ctx.fillStyle = '#75c24b';
      for (let i = 0; i < 4; i += 1) {
        ctx.beginPath();
        ctx.ellipse(10 + i * 11, obstacle.h - 10 - (i % 2) * 4, 12, 10, i * .25, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#9edf6d';
      ctx.beginPath();
      ctx.ellipse(obstacle.w * .48, obstacle.h - 14, obstacle.w * .42, obstacle.h * .26, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    function drawTomato(obstacle) {
      ctx.fillStyle = '#dc473c';
      ctx.beginPath();
      ctx.arc(obstacle.w * .5, obstacle.h * .55, obstacle.w * .34, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#4d8d34';
      ctx.beginPath();
      ctx.moveTo(obstacle.w * .5, obstacle.h * .14);
      for (let i = 0; i < 5; i += 1) {
        const angle = (-Math.PI / 2) + (i * Math.PI * 2 / 5);
        const radius = i % 2 === 0 ? 11 : 4;
        const x = obstacle.w * .5 + Math.cos(angle) * radius;
        const y = obstacle.h * .14 + Math.sin(angle) * radius;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
    }

    function drawCarrot(obstacle) {
      ctx.save();
      ctx.translate(obstacle.w * .5, obstacle.h * .5);
      ctx.rotate(.22);
      ctx.fillStyle = '#f28d27';
      ctx.beginPath();
      ctx.moveTo(-8, -22);
      ctx.lineTo(8, -22);
      ctx.lineTo(4, 24);
      ctx.lineTo(-4, 24);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(168, 95, 21, .4)';
      ctx.lineWidth = 2;
      for (let y = -12; y < 16; y += 10) {
        ctx.beginPath();
        ctx.moveTo(-5, y);
        ctx.lineTo(5, y + 2);
        ctx.stroke();
      }
      ctx.fillStyle = '#63b050';
      ctx.beginPath();
      ctx.moveTo(0, -22);
      ctx.lineTo(-7, -34);
      ctx.lineTo(-1, -31);
      ctx.lineTo(1, -38);
      ctx.lineTo(6, -28);
      ctx.lineTo(10, -34);
      ctx.lineTo(6, -21);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    function drawBucket(obstacle) {
      const grd = ctx.createLinearGradient(0, 0, obstacle.w, obstacle.h);
      grd.addColorStop(0, '#9aa6af');
      grd.addColorStop(1, '#54616e');
      ctx.fillStyle = grd;
      ctx.beginPath();
      ctx.moveTo(7, 10);
      ctx.lineTo(obstacle.w - 7, 10);
      ctx.lineTo(obstacle.w - 12, obstacle.h);
      ctx.lineTo(12, obstacle.h);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#dbe4ea';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(obstacle.w * .5, 18, obstacle.w * .3, Math.PI * .05, Math.PI * .95, true);
      ctx.stroke();
    }

    function drawBasket(obstacle) {
      ctx.fillStyle = '#9e6636';
      ctx.beginPath();
      ctx.roundRect(4, 18, obstacle.w - 8, obstacle.h - 18, 8);
      ctx.fill();
      ctx.strokeStyle = '#73431f';
      ctx.lineWidth = 3;
      for (let x = 10; x < obstacle.w - 5; x += 10) {
        ctx.beginPath();
        ctx.moveTo(x, 18); ctx.lineTo(x, obstacle.h - 2); ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(obstacle.w * .5, 20, obstacle.w * .26, Math.PI, Math.PI * 2);
      ctx.stroke();
    }

    function drawLadder(obstacle) {
      ctx.strokeStyle = '#d3b07b';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(10, 0); ctx.lineTo(5, obstacle.h);
      ctx.moveTo(obstacle.w - 10, 0); ctx.lineTo(obstacle.w - 5, obstacle.h);
      ctx.stroke();
      for (let y = 12; y < obstacle.h - 6; y += 14) {
        ctx.beginPath();
        ctx.moveTo(11, y); ctx.lineTo(obstacle.w - 11, y); ctx.stroke();
      }
    }

    function drawObstacle(obstacle) {
      ctx.save();
      ctx.translate(obstacle.x, obstacle.y);
      if (obstacle.kind === 'salad') drawSalad(obstacle);
      else if (obstacle.kind === 'tomato') drawTomato(obstacle);
      else if (obstacle.kind === 'carrot') drawCarrot(obstacle);
      else if (obstacle.kind === 'bucket') drawBucket(obstacle);
      else if (obstacle.kind === 'basket') drawBasket(obstacle);
      else if (obstacle.kind === 'ladder') drawLadder(obstacle);
      ctx.restore();
    }

    function draw() {
      if (!ctx) return;
      ctx.save();
      ctx.setTransform(canvas.width / LOGICAL_WIDTH, 0, 0, canvas.height / LOGICAL_HEIGHT, 0, 0);
      drawBackground();
      obstacles.forEach(drawObstacle);
      drawSnail();
      ctx.restore();
    }

    function loop(now) {
      if (!overlay || !started || paused || gameOver) {
        draw();
        return;
      }
      const dt = Math.min(.035, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;
      update(dt);
      draw();
      if (!gameOver && !paused && overlay) animationFrame = window.requestAnimationFrame(loop);
    }

    function setPaused(nextPaused) {
      if (!overlay || gameOver || !started) return;
      paused = Boolean(nextPaused);
      overlay.classList.toggle('is-paused', paused);
      const label = overlay.querySelector('[data-weeegus-game-state-label]');
      if (label) label.textContent = paused ? t('easter.game.paused') : '';
      if (paused) {
        pauseWind();
        window.cancelAnimationFrame(animationFrame);
        draw();
      } else {
        playWind();
        lastTime = performance.now();
        animationFrame = window.requestAnimationFrame(loop);
      }
      updateGameControls();
    }

    function close() {
      window.cancelAnimationFrame(animationFrame);
      animationFrame = 0;
      if (restartUnlockTimer) window.clearTimeout(restartUnlockTimer);
      restartUnlockTimer = 0;
      releaseGameAudio();
      resizeObserver?.disconnect?.();
      resizeObserver = null;
      overlay?.remove();
      overlay = null;
      canvas = null;
      ctx = null;
      document.body.classList.remove('weegus-game-open');
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    }

    function onKeyDown(event) {
      if (!overlay) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        close();
        return;
      }
      if (!started) return;
      if (event.key === ' ' || event.key === 'ArrowUp' || event.key === 'w' || event.key === 'W') {
        event.preventDefault();
        event.stopImmediatePropagation();
        jump();
      }
    }

    function onBlur() {
      pauseWind();
      setPaused(true);
    }
    function onFocus() {
      if (overlay && started && !paused && !gameOver) playWind();
    }
    function onVisibilityChange() {
      if (document.hidden) {
        pauseWind();
        setPaused(true);
      }
    }

    async function open(gameId = 'weeegus-game') {
      const currentGame = minigameById(gameId);
      if (overlay) return;
      overlay = document.createElement('div');
      overlay.className = 'weegus-game-overlay';
      overlay.innerHTML = `
        <section class="weegus-game-window" role="dialog" aria-modal="true" aria-labelledby="weegusGameTitle">
          <header class="weegus-game-header">
            <div>
              <span class="weegus-game-kicker">EASTER EGG #3</span>
              <h2 id="weegusGameTitle">${currentGame.title}</h2>
            </div>
            <button class="weegus-game-close" type="button" data-weeegus-game-close aria-label="${t('easter.game.close')}" data-i18n-aria-label="easter.game.close">×</button>
          </header>
          <div class="weegus-game-hud">
            <span><small data-i18n="easter.game.score">${t('easter.game.score')}</small><strong data-weeegus-game-score>00000</strong></span>
            <span><small data-i18n="easter.game.highScore">${t('easter.game.highScore')}</small><strong data-weeegus-game-best>00000</strong></span>
          </div>
          <div class="weegus-game-stage">
            <canvas class="weegus-game-canvas" width="960" height="360" aria-label="${t('easter.game.canvasAria')}" data-i18n-aria-label="easter.game.canvasAria"></canvas>
            <div class="weegus-game-state" aria-live="polite">
              <strong data-weeegus-game-state-label></strong>
              <button class="primary-button weeegus-game-start-button" type="button" data-weeegus-game-start data-i18n="easter.game.start">${t('easter.game.start')}</button>
              <button class="primary-button" type="button" data-weeegus-game-restart data-i18n="easter.game.restart">${t('easter.game.restart')}</button>
            </div>
          </div>
          <footer class="weegus-game-footer">
            <span data-i18n="easter.game.controls">${t('easter.game.controls')}</span>
            <div class="weegus-game-footer-actions">
              <button class="weegus-game-control-button" type="button" data-weeegus-game-pause data-state="running" aria-pressed="false" aria-label="${t('easter.game.pauseAction')}" title="${t('easter.game.pauseAction')}">
                <span class="weegus-game-control-icon" aria-hidden="true">
                  <svg data-weeegus-game-icon="pause" viewBox="0 0 24 24"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>
                  <svg data-weeegus-game-icon="resume" viewBox="0 0 24 24"><path d="m8 5 11 7-11 7z"/></svg>
                </span>
                <span data-weeegus-game-pause-label>${t('easter.game.pauseAction')}</span>
              </button>
              <button class="weegus-game-control-button" type="button" data-weeegus-game-mute data-state="audible" aria-pressed="false" aria-label="${t('easter.game.mute')}" title="${t('easter.game.mute')}">
                <span class="weegus-game-control-icon" aria-hidden="true">
                  <svg data-weeegus-game-icon="sound" viewBox="0 0 24 24"><path d="M11 5 6.5 9H3v6h3.5l4.5 4z"/><path d="M15 9.2a4 4 0 0 1 0 5.6M17.8 6.5a7.5 7.5 0 0 1 0 11"/></svg>
                  <svg data-weeegus-game-icon="muted" viewBox="0 0 24 24"><path d="M11 5 6.5 9H3v6h3.5l4.5 4z"/><path d="m16 9 5 6M21 9l-5 6"/></svg>
                </span>
                <span data-weeegus-game-mute-label>${t('easter.game.mute')}</span>
              </button>
              <button class="ghost-button" type="button" data-weeegus-game-footer-close data-i18n="easter.game.close">${t('easter.game.close')}</button>
            </div>
          </footer>
        </section>`;
      document.body.appendChild(overlay);
      document.body.classList.add('weegus-game-open');
      window.WeeegusI18n?.apply?.(overlay);
      canvas = overlay.querySelector('canvas');
      ctx = canvas?.getContext?.('2d', { alpha: false });
      updateGameControls();
      overlay.querySelector('[data-weeegus-game-close]')?.addEventListener('click', close);
      overlay.querySelector('[data-weeegus-game-footer-close]')?.addEventListener('click', close);
      overlay.querySelector('[data-weeegus-game-mute]')?.addEventListener('click', toggleMuted);
      overlay.querySelector('[data-weeegus-game-pause]')?.addEventListener('click', () => setPaused(!paused));
      overlay.querySelector('[data-weeegus-game-start]')?.addEventListener('click', resetGame);
      overlay.querySelector('[data-weeegus-game-restart]')?.addEventListener('click', () => {
        if (!gameOver || Date.now() < restartUnlockAt) return;
        resetGame();
      });
      canvas?.addEventListener('pointerdown', (event) => { event.preventDefault(); jump(); });
      overlay.addEventListener('pointerdown', (event) => { if (event.target === overlay) close(); });
      window.addEventListener('keydown', onKeyDown, true);
      window.addEventListener('blur', onBlur);
      window.addEventListener('focus', onFocus);
      document.addEventListener('visibilitychange', onVisibilityChange);
      resizeObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { fitCanvas(); draw(); }) : null;
      resizeObserver?.observe?.(canvas);
      fitCanvas();
      prepareGame();
      await recordScore(0);
      window.setTimeout(() => overlay?.querySelector('[data-weeegus-game-start]')?.focus?.(), 40);
    }

    return {
      SECRET_FINGERPRINT,
      GAMES: MINIGAMES,
      isSecretSearch,
      gamesForSearch,
      renderSearchCard,
      clearSearchCard,
      open,
      close,
      refreshTranslations,
    };
  }

  window.WeeegusGame = Object.freeze({
    SECRET_FINGERPRINT,
    GAMES: MINIGAMES,
    isSecretSearch,
    gamesForSearch,
    create,
  });
}());
