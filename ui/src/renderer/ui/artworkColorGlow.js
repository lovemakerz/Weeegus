(function () {
  const GLOW_PROFILES = Object.freeze({
    'steam-art-glow': Object.freeze({
      id: 'steam-art-glow',
      sampleWidth: 30,
      sampleHeight: 45,
      dynamicSampleWidth: 24,
      dynamicSampleHeight: 36,
      captureWidth: 36,
      captureHeight: 54,
      hueBins: 24,
      dynamicSampleMs: 420,
      smoothingRatio: 0.42,
      precision: false,
    }),
    'steam-art-glow-precision': Object.freeze({
      id: 'steam-art-glow-precision',
      sampleWidth: 64,
      sampleHeight: 96,
      dynamicSampleWidth: 36,
      dynamicSampleHeight: 54,
      captureWidth: 72,
      captureHeight: 108,
      hueBins: 48,
      dynamicSampleMs: 200,
      smoothingRatio: 0.68,
      precision: true,
    }),
    'steam-art-glow-realtime': Object.freeze({
      id: 'steam-art-glow-realtime',
      sampleWidth: 96,
      sampleHeight: 144,
      dynamicSampleWidth: 36,
      dynamicSampleHeight: 54,
      captureWidth: 72,
      captureHeight: 108,
      hueBins: 48,
      dynamicSampleMs: 160,
      minSampleMs: 120,
      maxSampleMs: 320,
      smoothingRatio: 0.78,
      minPaletteDelta: 0.010,
      precision: true,
      realtime: true,
    }),
  });

  const paletteCache = new Map();
  const pendingCache = new Map();
  const dynamicTimers = new WeakMap();
  const ensureSchedules = new WeakMap();
  const dynamicStates = new WeakMap();
  const livePalettes = new WeakMap();
  const samplingCanvas = document.createElement('canvas');
  let activeDynamicCard = null;

  function activeProfile() {
    const style = String(document.body?.dataset?.gameGlowStyle || '');
    return GLOW_PROFILES[style] || null;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function rgbToHsl(r, g, b) {
    const red = r / 255;
    const green = g / 255;
    const blue = b / 255;
    const max = Math.max(red, green, blue);
    const min = Math.min(red, green, blue);
    const lightness = (max + min) / 2;
    const delta = max - min;
    if (delta === 0) return { h: 0, s: 0, l: lightness };
    const saturation = delta / (1 - Math.abs((2 * lightness) - 1));
    let hue = 0;
    if (max === red) hue = ((green - blue) / delta) % 6;
    else if (max === green) hue = ((blue - red) / delta) + 2;
    else hue = ((red - green) / delta) + 4;
    hue = ((hue * 60) + 360) % 360;
    return { h: hue, s: saturation, l: lightness };
  }

  function hslToRgb(h, s, l) {
    const chroma = (1 - Math.abs((2 * l) - 1)) * s;
    const x = chroma * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = l - (chroma / 2);
    let red = 0;
    let green = 0;
    let blue = 0;
    if (h < 60) [red, green, blue] = [chroma, x, 0];
    else if (h < 120) [red, green, blue] = [x, chroma, 0];
    else if (h < 180) [red, green, blue] = [0, chroma, x];
    else if (h < 240) [red, green, blue] = [0, x, chroma];
    else if (h < 300) [red, green, blue] = [x, 0, chroma];
    else [red, green, blue] = [chroma, 0, x];
    return {
      r: Math.round((red + m) * 255),
      g: Math.round((green + m) * 255),
      b: Math.round((blue + m) * 255),
    };
  }

  function polishedColor(color, fallback, profile) {
    if (!color) return fallback;
    const hsl = rgbToHsl(color.r, color.g, color.b);
    const precisionBoost = profile?.precision ? 1.1 : 1;
    const minimumSaturation = profile?.precision ? 0.34 : 0.42;
    const saturation = clamp(Math.max(hsl.s * 1.18 * precisionBoost, hsl.s > 0.08 ? minimumSaturation : 0.16), 0, 0.94);
    const lightness = clamp(hsl.l, profile?.precision ? 0.30 : 0.34, profile?.precision ? 0.72 : 0.68);
    return hslToRgb(hsl.h, saturation, lightness);
  }

  function representativeColor(data, width, height, includesPixel, fallback, profile) {
    const hueBins = Array.from({ length: profile?.hueBins || 24 }, () => ({ weight: 0, r: 0, g: 0, b: 0 }));
    const neutral = { weight: 0, r: 0, g: 0, b: 0 };
    const centerX = (width - 1) / 2;
    const centerY = (height - 1) / 2;

    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        if (!includesPixel(x, y, width, height)) continue;
        const index = ((y * width) + x) * 4;
        const alpha = data[index + 3] / 255;
        if (alpha < 0.38) continue;
        const red = data[index];
        const green = data[index + 1];
        const blue = data[index + 2];
        const hsl = rgbToHsl(red, green, blue);
        if (hsl.l < 0.025 || hsl.l > 0.985) continue;

        const midtone = 1 - Math.min(1, Math.abs(hsl.l - 0.52) * 1.72);
        const distanceX = Math.abs(x - centerX) / Math.max(1, centerX);
        const distanceY = Math.abs(y - centerY) / Math.max(1, centerY);
        const localContrastWeight = profile?.precision
          ? 0.86 + (Math.min(1, distanceX + distanceY) * 0.18)
          : 1;
        const weight = alpha * localContrastWeight * (0.18 + (hsl.s * 2.8) + (midtone * 0.72));

        if (hsl.s < 0.075) {
          const neutralWeight = weight * (profile?.precision ? 0.28 : 0.34);
          neutral.weight += neutralWeight;
          neutral.r += red * neutralWeight;
          neutral.g += green * neutralWeight;
          neutral.b += blue * neutralWeight;
          continue;
        }

        const binIndex = Math.min(hueBins.length - 1, Math.floor((hsl.h / 360) * hueBins.length));
        const bin = hueBins[binIndex];
        bin.weight += weight;
        bin.r += red * weight;
        bin.g += green * weight;
        bin.b += blue * weight;
      }
    }

    const sortedBins = hueBins
      .filter((item) => item.weight > 0)
      .sort((a, b) => b.weight - a.weight);
    const winner = sortedBins[0];
    if (winner?.weight > 0) {
      return polishedColor({
        r: winner.r / winner.weight,
        g: winner.g / winner.weight,
        b: winner.b / winner.weight,
      }, fallback, profile);
    }

    if (neutral.weight > 0) {
      return polishedColor({
        r: neutral.r / neutral.weight,
        g: neutral.g / neutral.weight,
        b: neutral.b / neutral.weight,
      }, fallback, profile);
    }

    return fallback;
  }

  function createRealtimeRegion(hueBinCount) {
    return {
      weight: new Float64Array(hueBinCount),
      red: new Float64Array(hueBinCount),
      green: new Float64Array(hueBinCount),
      blue: new Float64Array(hueBinCount),
      neutralWeight: 0,
      neutralRed: 0,
      neutralGreen: 0,
      neutralBlue: 0,
    };
  }

  function addRealtimeSample(region, binIndex, red, green, blue, saturation, weight) {
    if (!region || weight <= 0) return;
    if (saturation < 0.075) {
      const neutralWeight = weight * 0.24;
      region.neutralWeight += neutralWeight;
      region.neutralRed += red * neutralWeight;
      region.neutralGreen += green * neutralWeight;
      region.neutralBlue += blue * neutralWeight;
      return;
    }
    region.weight[binIndex] += weight;
    region.red[binIndex] += red * weight;
    region.green[binIndex] += green * weight;
    region.blue[binIndex] += blue * weight;
  }

  function realtimeRegionColor(region, fallback, profile) {
    const binCount = region?.weight?.length || 0;
    if (!binCount) return fallback;

    let winnerIndex = -1;
    let winnerWeight = 0;
    for (let index = 0; index < binCount; index += 1) {
      if (region.weight[index] > winnerWeight) {
        winnerWeight = region.weight[index];
        winnerIndex = index;
      }
    }

    if (winnerIndex >= 0 && winnerWeight > 0) {
      // Fusionne le groupe gagnant avec ses deux voisins circulaires : cela
      // évite qu'une teinte située à la frontière de deux bins ne papillonne.
      const indexes = [
        (winnerIndex - 1 + binCount) % binCount,
        winnerIndex,
        (winnerIndex + 1) % binCount,
      ];
      let totalWeight = 0;
      let red = 0;
      let green = 0;
      let blue = 0;
      indexes.forEach((index) => {
        const localWeight = region.weight[index];
        if (localWeight <= 0) return;
        totalWeight += localWeight;
        red += region.red[index];
        green += region.green[index];
        blue += region.blue[index];
      });
      if (totalWeight > 0) {
        return polishedColor({
          r: red / totalWeight,
          g: green / totalWeight,
          b: blue / totalWeight,
        }, fallback, profile);
      }
    }

    if (region.neutralWeight > 0) {
      return polishedColor({
        r: region.neutralRed / region.neutralWeight,
        g: region.neutralGreen / region.neutralWeight,
        b: region.neutralBlue / region.neutralWeight,
      }, fallback, profile);
    }
    return fallback;
  }

  function realtimePaletteFromImageData(imageData, profile) {
    const { data, width, height } = imageData;
    const hueBinCount = profile?.hueBins || 72;
    const regionNames = [
      'dominant', 'top', 'bottom', 'left', 'right',
      'topLeft', 'topCenter', 'topRight',
      'middleLeft', 'center', 'middleRight',
      'leftUpper', 'rightUpper', 'leftLower', 'rightLower',
      'bottomLeft', 'bottomCenter', 'bottomRight',
    ];
    const regions = Object.fromEntries(regionNames.map((name) => [name, createRealtimeRegion(hueBinCount)]));
    const centerX = (width - 1) / 2;
    const centerY = (height - 1) / 2;

    // Une seule lecture des pixels alimente toutes les zones. Le style 15
    // reparcourt l'image pour chaque zone ; ce chemin est volontairement
    // séparé afin de pouvoir monter à 10–14 analyses/s sans multiplier le CPU.
    for (let y = 0; y < height; y += 1) {
      const normalizedY = (y + 0.5) / height;
      for (let x = 0; x < width; x += 1) {
        const index = ((y * width) + x) * 4;
        const alpha = data[index + 3] / 255;
        if (alpha < 0.38) continue;

        const red = data[index];
        const green = data[index + 1];
        const blue = data[index + 2];
        const hsl = rgbToHsl(red, green, blue);
        if (hsl.l < 0.025 || hsl.l > 0.985) continue;

        const normalizedX = (x + 0.5) / width;
        const midtone = 1 - Math.min(1, Math.abs(hsl.l - 0.52) * 1.72);
        const distanceX = Math.abs(x - centerX) / Math.max(1, centerX);
        const distanceY = Math.abs(y - centerY) / Math.max(1, centerY);
        const edgeDetail = 0.84 + (Math.min(1, distanceX + distanceY) * 0.22);
        const weight = alpha * edgeDetail * (0.16 + (hsl.s * 2.95) + (midtone * 0.78));
        const binIndex = Math.min(hueBinCount - 1, Math.floor((hsl.h / 360) * hueBinCount));
        const add = (name, multiplier = 1) => addRealtimeSample(
          regions[name], binIndex, red, green, blue, hsl.s, weight * multiplier,
        );

        add('dominant');
        if (normalizedY < 0.40) add('top', 1.04);
        if (normalizedY >= 0.60) add('bottom', 1.04);
        if (normalizedX < 0.34) add('left', 1.03);
        if (normalizedX >= 0.66) add('right', 1.03);

        if (normalizedX < 0.45 && normalizedY < 0.38) add('topLeft', 1.10);
        if (normalizedX >= 0.22 && normalizedX < 0.78 && normalizedY < 0.32) add('topCenter', 1.12);
        if (normalizedX >= 0.55 && normalizedY < 0.38) add('topRight', 1.10);
        if (normalizedX < 0.29 && normalizedY >= 0.18 && normalizedY < 0.82) add('middleLeft', 1.10);
        if (normalizedX >= 0.25 && normalizedX < 0.75 && normalizedY >= 0.23 && normalizedY < 0.77) add('center', 1.02);
        if (normalizedX >= 0.71 && normalizedY >= 0.18 && normalizedY < 0.82) add('middleRight', 1.10);
        if (normalizedX < 0.30 && normalizedY >= 0.10 && normalizedY < 0.46) add('leftUpper', 1.08);
        if (normalizedX >= 0.70 && normalizedY >= 0.10 && normalizedY < 0.46) add('rightUpper', 1.08);
        if (normalizedX < 0.30 && normalizedY >= 0.54 && normalizedY < 0.90) add('leftLower', 1.08);
        if (normalizedX >= 0.70 && normalizedY >= 0.54 && normalizedY < 0.90) add('rightLower', 1.08);
        if (normalizedX < 0.45 && normalizedY >= 0.62) add('bottomLeft', 1.10);
        if (normalizedX >= 0.22 && normalizedX < 0.78 && normalizedY >= 0.68) add('bottomCenter', 1.12);
        if (normalizedX >= 0.55 && normalizedY >= 0.62) add('bottomRight', 1.10);
      }
    }

    const fallback = { r: 108, g: 99, b: 255 };
    const dominant = realtimeRegionColor(regions.dominant, fallback, profile);
    const top = realtimeRegionColor(regions.top, dominant, profile);
    const bottom = realtimeRegionColor(regions.bottom, dominant, profile);
    const left = realtimeRegionColor(regions.left, dominant, profile);
    const right = realtimeRegionColor(regions.right, dominant, profile);
    return {
      dominant,
      top,
      bottom,
      left,
      right,
      topLeft: realtimeRegionColor(regions.topLeft, top, profile),
      topCenter: realtimeRegionColor(regions.topCenter, top, profile),
      topRight: realtimeRegionColor(regions.topRight, top, profile),
      middleLeft: realtimeRegionColor(regions.middleLeft, left, profile),
      center: realtimeRegionColor(regions.center, dominant, profile),
      middleRight: realtimeRegionColor(regions.middleRight, right, profile),
      leftUpper: realtimeRegionColor(regions.leftUpper, left, profile),
      rightUpper: realtimeRegionColor(regions.rightUpper, right, profile),
      leftLower: realtimeRegionColor(regions.leftLower, left, profile),
      rightLower: realtimeRegionColor(regions.rightLower, right, profile),
      bottomLeft: realtimeRegionColor(regions.bottomLeft, bottom, profile),
      bottomCenter: realtimeRegionColor(regions.bottomCenter, bottom, profile),
      bottomRight: realtimeRegionColor(regions.bottomRight, bottom, profile),
    };
  }

  function paletteFromImageData(imageData, profile) {
    if (profile?.realtime) return realtimePaletteFromImageData(imageData, profile);
    const { data, width, height } = imageData;
    const defaultColor = { r: 108, g: 99, b: 255 };
    const pick = (predicate, fallback) => representativeColor(data, width, height, predicate, fallback, profile);
    const dominant = pick(() => true, defaultColor);
    const top = pick((_x, y, _w, h) => y < h * 0.38, dominant);
    const bottom = pick((_x, y, _w, h) => y >= h * 0.62, dominant);
    const left = pick((x, _y, w) => x < w * 0.31, dominant);
    const right = pick((x, _y, w) => x >= w * 0.69, dominant);

    if (!profile?.precision) return { dominant, top, bottom, left, right };

    const topLeft = pick((x, y, w, h) => x < w * 0.46 && y < h * 0.36, top);
    const topCenter = pick((x, y, w, h) => x >= w * 0.24 && x < w * 0.76 && y < h * 0.31, top);
    const topRight = pick((x, y, w, h) => x >= w * 0.54 && y < h * 0.36, top);
    const middleLeft = pick((x, y, w, h) => x < w * 0.27 && y >= h * 0.20 && y < h * 0.80, left);
    const center = pick((x, y, w, h) => x >= w * 0.26 && x < w * 0.74 && y >= h * 0.25 && y < h * 0.75, dominant);
    const middleRight = pick((x, y, w, h) => x >= w * 0.73 && y >= h * 0.20 && y < h * 0.80, right);
    const leftUpper = pick((x, y, w, h) => x < w * 0.29 && y >= h * 0.10 && y < h * 0.45, left);
    const rightUpper = pick((x, y, w, h) => x >= w * 0.71 && y >= h * 0.10 && y < h * 0.45, right);
    const leftLower = pick((x, y, w, h) => x < w * 0.29 && y >= h * 0.55 && y < h * 0.90, left);
    const rightLower = pick((x, y, w, h) => x >= w * 0.71 && y >= h * 0.55 && y < h * 0.90, right);
    const bottomLeft = pick((x, y, w, h) => x < w * 0.46 && y >= h * 0.64, bottom);
    const bottomCenter = pick((x, y, w, h) => x >= w * 0.24 && x < w * 0.76 && y >= h * 0.69, bottom);
    const bottomRight = pick((x, y, w, h) => x >= w * 0.54 && y >= h * 0.64, bottom);

    return {
      dominant,
      top,
      bottom,
      left,
      right,
      topLeft,
      topCenter,
      topRight,
      middleLeft,
      center,
      middleRight,
      leftUpper,
      rightUpper,
      leftLower,
      rightLower,
      bottomLeft,
      bottomCenter,
      bottomRight,
    };
  }

  function imageDataFromDrawable(drawable, profile, options = {}) {
    const dynamic = options.dynamic === true;
    const width = dynamic
      ? (profile?.dynamicSampleWidth || Math.min(profile?.sampleWidth || 30, 48))
      : (profile?.sampleWidth || 30);
    const height = dynamic
      ? (profile?.dynamicSampleHeight || Math.min(profile?.sampleHeight || 45, 72))
      : (profile?.sampleHeight || 45);
    if (samplingCanvas.width !== width) samplingCanvas.width = width;
    if (samplingCanvas.height !== height) samplingCanvas.height = height;
    const context = samplingCanvas.getContext('2d', { willReadFrequently: true, alpha: true });
    if (!context) return null;
    context.clearRect(0, 0, width, height);
    context.drawImage(drawable, 0, 0, width, height);
    return context.getImageData(0, 0, width, height);
  }

  function drawableFromCard(card, options = {}) {
    const dynamic = options.dynamic === true;
    const video = card?.querySelector?.('.cover-video');
    const mediaPlaceholder = card?.querySelector?.('.cover-media-placeholder');
    const videoPoster = card?.querySelector?.('.cover-video-poster');
    const videoCover = (mediaPlaceholder || videoPoster)?.closest?.('.card-cover');
    const animatedImage = card?.querySelector?.('.cover-animated-image');
    const animatedPoster = card?.querySelector?.('.cover-animated-poster');
    const animatedCover = animatedPoster?.closest?.('.card-cover');

    // Le style 16 doit lire la frame réellement affichée. Les posters restent
    // prioritaires pour le pré-calcul statique afin d'éviter les flashes noirs.
    if (dynamic) {
      // Style 16 : lire systématiquement le média animé lui-même, jamais son poster.
      // Une vidéo prête expose sa frame courante même pendant une transition de lecture.
      if (video?.readyState >= 2 && video.videoWidth > 0) return video;
      if (animatedCover?.dataset?.imageReady === 'true' && animatedImage?.complete && animatedImage.naturalWidth > 0) return animatedImage;
    }

    if (mediaPlaceholder?.complete && mediaPlaceholder.naturalWidth > 0) return mediaPlaceholder;
    if (videoCover?.dataset?.videoPosterReady === 'true' && videoPoster?.width > 0 && videoPoster?.height > 0) return videoPoster;
    if (animatedCover?.dataset?.imagePosterReady === 'true' && animatedPoster?.width > 0 && animatedPoster?.height > 0) return animatedPoster;

    if (video?.readyState >= 2 && video.videoWidth > 0) return video;
    if (animatedCover?.dataset?.imageReady === 'true' && animatedImage?.complete && animatedImage.naturalWidth > 0) return animatedImage;

    const staticImage = card?.querySelector?.('.cover-image');
    if (staticImage?.complete && staticImage.naturalWidth > 0) return staticImage;
    return null;
  }

  function cssColor(color) {
    return `rgb(${Math.round(color.r)} ${Math.round(color.g)} ${Math.round(color.b)})`;
  }

  function applyPalette(card, palette) {
    if (!card || !palette) return false;
    const variables = {
      dominant: '--art-glow-dominant',
      top: '--art-glow-top',
      bottom: '--art-glow-bottom',
      left: '--art-glow-left',
      right: '--art-glow-right',
      topLeft: '--art-glow-top-left',
      topCenter: '--art-glow-top-center',
      topRight: '--art-glow-top-right',
      middleLeft: '--art-glow-middle-left',
      center: '--art-glow-center',
      middleRight: '--art-glow-middle-right',
      leftUpper: '--art-glow-left-upper',
      rightUpper: '--art-glow-right-upper',
      leftLower: '--art-glow-left-lower',
      rightLower: '--art-glow-right-lower',
      bottomLeft: '--art-glow-bottom-left',
      bottomCenter: '--art-glow-bottom-center',
      bottomRight: '--art-glow-bottom-right',
    };
    Object.entries(variables).forEach(([key, variable]) => {
      const color = palette[key];
      if (color) card.style.setProperty(variable, cssColor(color));
    });
    card.dataset.artGlowState = 'ready';
    card.dataset.artGlowProfile = activeProfile()?.id || '';
    return true;
  }

  function paletteFromDrawable(drawable, profile, options = {}) {
    try {
      const imageData = imageDataFromDrawable(drawable, profile, options);
      return imageData ? paletteFromImageData(imageData, profile) : null;
    } catch (_) {
      return null;
    }
  }

  function loadImage(dataUrl) {
    return new Promise((resolve) => {
      if (!dataUrl) return resolve(null);
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => resolve(null);
      image.src = dataUrl;
    });
  }

  async function paletteFromNativePreview(sourcePath, profile) {
    const result = await window.weegus?.artwork?.previewDataUrl?.(sourcePath);
    if (!result?.ok || !result.dataUrl) return null;
    const image = await loadImage(result.dataUrl);
    return image ? paletteFromDrawable(image, profile) : null;
  }

  function cacheKeyForCard(card, profile) {
    const sourcePath = String(card?.dataset?.coverPath || '').trim();
    const version = String(card?.dataset?.coverVersion || '').trim();
    return sourcePath ? `${profile?.id || 'base'}|${sourcePath}|${version}` : '';
  }

  async function resolvePalette(card, profile) {
    const drawable = drawableFromCard(card);
    const directPalette = drawable ? paletteFromDrawable(drawable, profile) : null;
    if (directPalette) return directPalette;

    const sourcePath = String(card?.dataset?.coverPath || '').trim();
    if (!sourcePath) return null;
    try {
      return await paletteFromNativePreview(sourcePath, profile);
    } catch (_) {
      return null;
    }
  }

  function clearScheduledWork(handle) {
    if (!handle) return;
    handle.cancelled = true;
    if (handle.delayTimer) window.clearTimeout(handle.delayTimer);
    if (handle.idleHandle && typeof window.cancelIdleCallback === 'function') {
      window.cancelIdleCallback(handle.idleHandle);
    }
    if (handle.fallbackTimer) window.clearTimeout(handle.fallbackTimer);
  }

  function scheduleIdleWork(callback, options = {}) {
    const handle = {
      cancelled: false,
      delayTimer: 0,
      idleHandle: 0,
      fallbackTimer: 0,
    };
    const delay = Math.max(0, Number(options.delay || 0));
    const timeout = Math.max(80, Number(options.timeout || 220));
    const run = () => {
      if (handle.cancelled) return;
      callback();
    };
    const queueIdle = () => {
      if (handle.cancelled) return;
      handle.delayTimer = 0;
      if (typeof window.requestIdleCallback === 'function') {
        handle.idleHandle = window.requestIdleCallback(run, { timeout });
      } else {
        handle.fallbackTimer = window.setTimeout(run, 0);
      }
    };
    if (delay > 0) handle.delayTimer = window.setTimeout(queueIdle, delay);
    else queueIdle();
    return handle;
  }

  function scheduleEnsureCard(card, options = {}) {
    if (!card) return false;
    const previous = ensureSchedules.get(card);
    if (previous) clearScheduledWork(previous);
    const ensureOptions = { ...options };
    delete ensureOptions.delay;
    delete ensureOptions.timeout;
    const handle = scheduleIdleWork(() => {
      ensureSchedules.delete(card);
      if (!card.isConnected) return;
      ensureCard(card, ensureOptions).catch((error) => window.WeeegusRuntimeDiagnostics?.reportCaught?.('artwork-glow:ensure-card', error, {}, 'warn'));
    }, {
      delay: Number(options.delay || 0),
      timeout: Number(options.timeout || 240),
    });
    ensureSchedules.set(card, handle);
    return true;
  }

  async function ensureCard(card, options = {}) {
    if (!card) return false;
    const profile = activeProfile();
    if (!profile) return false;
    const key = cacheKeyForCard(card, profile);
    if (!key) {
      card.dataset.artGlowState = 'fallback';
      return false;
    }

    const correctProfile = card.dataset.artGlowProfile === profile.id;
    if (!options.force && correctProfile && card.dataset.artGlowState === 'ready') return true;
    if (!options.force && paletteCache.has(key)) return applyPalette(card, paletteCache.get(key));
    if (!options.force && pendingCache.has(key)) {
      const palette = await pendingCache.get(key);
      return applyPalette(card, palette);
    }

    card.dataset.artGlowState = 'loading';
    const pending = resolvePalette(card, profile).then((palette) => {
      pendingCache.delete(key);
      if (palette) paletteCache.set(key, palette);
      return palette;
    });
    pendingCache.set(key, pending);
    const palette = await pending;
    if (!palette) {
      card.dataset.artGlowState = 'fallback';
      return false;
    }
    if (activeProfile()?.id !== profile.id) return false;
    // Un calcul statique lancé avant le survol peut terminer après la première
    // frame live. Il ne doit jamais écraser le glow dynamique du style 16.
    if (
      profile.id === 'steam-art-glow-realtime'
      && card.dataset.artGlowRealtimeActive === 'true'
    ) return true;
    return applyPalette(card, palette);
  }

  function mixColor(previous, next, ratio) {
    if (!previous) return next;
    return {
      r: previous.r + ((next.r - previous.r) * ratio),
      g: previous.g + ((next.g - previous.g) * ratio),
      b: previous.b + ((next.b - previous.b) * ratio),
    };
  }

  function srgbChannelToLinear(value) {
    const channel = clamp(Number(value || 0) / 255, 0, 1);
    return channel <= 0.04045
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4;
  }

  function rgbToOklab(color) {
    const red = srgbChannelToLinear(color?.r);
    const green = srgbChannelToLinear(color?.g);
    const blue = srgbChannelToLinear(color?.b);
    const l = (0.4122214708 * red) + (0.5363325363 * green) + (0.0514459929 * blue);
    const m = (0.2119034982 * red) + (0.6806995451 * green) + (0.1073969566 * blue);
    const s = (0.0883024619 * red) + (0.2817188376 * green) + (0.6299787005 * blue);
    const lRoot = Math.cbrt(l);
    const mRoot = Math.cbrt(m);
    const sRoot = Math.cbrt(s);
    return {
      l: (0.2104542553 * lRoot) + (0.793617785 * mRoot) - (0.0040720468 * sRoot),
      a: (1.9779984951 * lRoot) - (2.428592205 * mRoot) + (0.4505937099 * sRoot),
      b: (0.0259040371 * lRoot) + (0.7827717662 * mRoot) - (0.808675766 * sRoot),
    };
  }

  function perceptualColorDistance(first, second) {
    if (!first || !second) return 1;
    const a = rgbToOklab(first);
    const b = rgbToOklab(second);
    return Math.hypot(a.l - b.l, a.a - b.a, a.b - b.b);
  }

  function paletteDelta(previous, next) {
    if (!previous || !next) return 1;
    const weightedKeys = [
      ['topLeft', 1.2], ['topCenter', 1.25], ['topRight', 1.2],
      ['middleLeft', 1.2], ['center', 0.75], ['middleRight', 1.2],
      ['bottomLeft', 1.2], ['bottomCenter', 1.25], ['bottomRight', 1.2],
      ['dominant', 0.45],
    ];
    let weightedTotal = 0;
    let totalWeight = 0;
    let maximum = 0;
    weightedKeys.forEach(([key, weight]) => {
      const distance = perceptualColorDistance(previous[key], next[key]);
      maximum = Math.max(maximum, distance);
      weightedTotal += distance * weight;
      totalWeight += weight;
    });
    const average = totalWeight > 0 ? weightedTotal / totalWeight : 0;
    return (average * 0.72) + (maximum * 0.28);
  }

  function smoothPalette(card, palette, profile, ratioOverride = null) {
    const previousEntry = livePalettes.get(card);
    const previous = previousEntry?.profileId === profile.id ? previousEntry.palette : null;
    if (!previous) {
      livePalettes.set(card, { profileId: profile.id, palette });
      return palette;
    }

    const ratio = Number.isFinite(Number(ratioOverride))
      ? clamp(Number(ratioOverride), 0.05, 1)
      : (profile?.smoothingRatio || 0.42);
    const smoothed = {};
    Object.keys(palette).forEach((key) => {
      smoothed[key] = mixColor(previous[key], palette[key], ratio);
    });
    livePalettes.set(card, { profileId: profile.id, palette: smoothed });
    return smoothed;
  }

  function isAnimatedCard(card) {
    return Boolean(card?.querySelector?.('.card-cover.has-video-cover, .card-cover.has-animated-image-cover'));
  }

  function stopDynamic(card) {
    const scheduled = dynamicTimers.get(card);
    if (scheduled) clearScheduledWork(scheduled);
    dynamicTimers.delete(card);
    const state = dynamicStates.get(card);
    if (state) state.token += 1;
    dynamicStates.delete(card);
    if (card?.dataset) delete card.dataset.artGlowRealtimeActive;
    if (activeDynamicCard === card) activeDynamicCard = null;
  }

  function dynamicAllowed(card) {
    return Boolean(
      card?.isConnected
      && card.matches?.(':hover')
      && card.dataset?.artGlowRealtimeActive === 'true'
      && activeProfile()?.id === 'steam-art-glow-realtime'
      && document.visibilityState !== 'hidden'
      && !document.body?.classList?.contains('reduce-motion')
      && isAnimatedCard(card)
    );
  }

  function realtimeTiming(profile, delta, stableFrames) {
    if (!profile?.realtime) return profile?.dynamicSampleMs || 420;
    if (delta >= 0.105) return profile.minSampleMs || 120;
    if (delta >= 0.060) return 140;
    if (delta >= 0.034) return profile.dynamicSampleMs || 160;
    if (delta >= 0.020) return 190;
    if (delta >= 0.012) return 230;
    if (stableFrames >= 7) return profile.maxSampleMs || 320;
    if (stableFrames >= 3) return 280;
    return 250;
  }

  function realtimeSmoothing(profile, delta) {
    if (!profile?.realtime) return profile?.smoothingRatio || 0.42;
    if (delta >= 0.105) return 0.90;
    if (delta >= 0.060) return 0.84;
    if (delta >= 0.034) return 0.78;
    if (delta >= 0.020) return 0.70;
    return 0.58;
  }

  async function sampleDynamic(card) {
    if (!dynamicAllowed(card)) {
      stopDynamic(card);
      return;
    }

    const profile = activeProfile();
    if (!profile) {
      stopDynamic(card);
      return;
    }

    const state = dynamicStates.get(card) || {
      token: 1,
      stableFrames: 0,
      lastRawPalette: null,
      targetMs: profile.dynamicSampleMs || 420,
    };
    dynamicStates.set(card, state);
    const sampleToken = state.token;

    const startedAt = performance.now();
    // Le média local est même-origine via weegus-media : lire directement sa frame
    // dans un canvas minuscule. L'ancien capturePage() par IPC provoquait une capture
    // GPU, un encodage PNG et un redécodage jusqu'à 14 fois par seconde.
    const drawable = drawableFromCard(card, { dynamic: true });
    let palette = drawable ? paletteFromDrawable(drawable, profile, { dynamic: true }) : null;
    if (!palette) {
      // Repli statique et borné : conserver le glow du poster plutôt que capturer
      // toute la fenêtre Electron en boucle lorsque le pilote refuse drawImage().
      const fallbackDrawable = drawableFromCard(card, { dynamic: false });
      palette = fallbackDrawable ? paletteFromDrawable(fallbackDrawable, profile) : null;
    }

    if (state.token !== sampleToken) return;

    let delta = 1;
    if (palette && activeProfile()?.id === profile.id) {
      delta = paletteDelta(state.lastRawPalette, palette);
      state.stableFrames = delta < (profile.minPaletteDelta || 0) ? state.stableFrames + 1 : 0;
      state.targetMs = realtimeTiming(profile, delta, state.stableFrames);

      // Le profil quasi temps réel ne pousse pas de nouvelles ombres CSS quand
      // la différence est invisible. L'analyse continue à cadence adaptative,
      // mais Chromium évite ainsi un recalcul de paint inutile.
      const shouldApply = !profile.realtime
        || !state.lastRawPalette
        || delta >= (profile.minPaletteDelta || 0.010)
        || state.stableFrames === 1;
      state.lastRawPalette = palette;
      if (shouldApply) {
        applyPalette(card, smoothPalette(card, palette, profile, realtimeSmoothing(profile, delta)));
      }
    }

    if (!dynamicAllowed(card)) {
      stopDynamic(card);
      return;
    }

    const elapsed = performance.now() - startedAt;
    const targetMs = profile.realtime ? state.targetMs : profile.dynamicSampleMs;
    const delay = Math.max(24, targetMs - elapsed);
    const scheduled = scheduleIdleWork(() => {
      dynamicTimers.delete(card);
      sampleDynamic(card);
    }, { delay, timeout: Math.max(180, targetMs + 80) });
    dynamicTimers.set(card, scheduled);
  }

  function startDynamic(card) {
    const profile = activeProfile();
    if (!card || profile?.id !== 'steam-art-glow-realtime' || !isAnimatedCard(card)) {
      stopDynamic(card);
      return false;
    }
    if (activeDynamicCard && activeDynamicCard !== card) stopDynamic(activeDynamicCard);
    stopDynamic(card);
    activeDynamicCard = card;
    card.dataset.artGlowRealtimeActive = 'true';
    dynamicStates.set(card, {
      token: 1,
      stableFrames: 0,
      lastRawPalette: null,
      targetMs: profile.dynamicSampleMs || 90,
    });

    // Laisser le navigateur appliquer le survol et présenter la première frame
    // animée avant l'échantillonnage. La boucle reste ensuite auto-adaptative.
    const scheduled = scheduleIdleWork(() => {
      dynamicTimers.delete(card);
      if (dynamicAllowed(card)) sampleDynamic(card);
    }, { delay: 96, timeout: 240 });
    dynamicTimers.set(card, scheduled);
    return true;
  }

  function prepareGrid(grid, options = {}) {
    if (!grid || !activeProfile()) return;
    const limit = Number.isFinite(Number(options.limit)) ? Math.max(0, Number(options.limit)) : 12;
    const cards = Array.from(grid.querySelectorAll('.game-card')).slice(0, limit);
    cards.forEach((card, index) => {
      scheduleEnsureCard(card, { delay: index * 24, timeout: 320 });
    });
  }

  window.WeeegusArtworkColorGlow = {
    ensureCard,
    scheduleEnsureCard,
    prepareGrid,
    startDynamic,
    stopDynamic,
  };
}());
