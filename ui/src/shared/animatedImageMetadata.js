(function universalAnimatedImageMetadata(root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.WeeegusAnimatedImageMetadata = api;
}(typeof globalThis !== 'undefined' ? globalThis : this, function createAnimatedImageMetadata() {
  const DEFAULT_ANIMATION_DURATION_MS = 8000;
  const MAX_ANIMATION_DURATION_MS = 120000;

  function readUint24LE(view, offset) {
    return Number(view[offset] || 0)
      | (Number(view[offset + 1] || 0) << 8)
      | (Number(view[offset + 2] || 0) << 16);
  }

  function gifLoopDuration(input) {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input || 0);
    if (bytes.length < 13) return 0;
    const signature = String.fromCharCode(...bytes.subarray(0, 6));
    if (signature !== 'GIF87a' && signature !== 'GIF89a') return 0;
    let offset = 13;
    const packed = bytes[10] || 0;
    if (packed & 0x80) offset += 3 * (2 ** ((packed & 0x07) + 1));
    let pendingDelayMs = 100;
    let durationMs = 0;
    let frames = 0;
    const skipSubBlocks = () => {
      while (offset < bytes.length) {
        const size = Number(bytes[offset] || 0);
        offset += 1;
        if (size === 0) break;
        offset += size;
      }
    };
    while (offset < bytes.length) {
      const marker = bytes[offset];
      offset += 1;
      if (marker === 0x3B) break;
      if (marker === 0x21) {
        const label = bytes[offset];
        offset += 1;
        if (label === 0xF9 && bytes[offset] === 4 && offset + 5 < bytes.length) {
          const delayCentiseconds = Number(bytes[offset + 2] || 0)
            | (Number(bytes[offset + 3] || 0) << 8);
          pendingDelayMs = Math.max(20, delayCentiseconds > 0 ? delayCentiseconds * 10 : 100);
          offset += 6;
        } else {
          skipSubBlocks();
        }
        continue;
      }
      if (marker === 0x2C) {
        if (offset + 9 > bytes.length) break;
        const imagePacked = bytes[offset + 8] || 0;
        offset += 9;
        if (imagePacked & 0x80) offset += 3 * (2 ** ((imagePacked & 0x07) + 1));
        offset += 1;
        skipSubBlocks();
        durationMs += pendingDelayMs;
        pendingDelayMs = 100;
        frames += 1;
        continue;
      }
      break;
    }
    return frames > 1 ? Math.min(MAX_ANIMATION_DURATION_MS, Math.max(250, durationMs)) : 0;
  }

  function webpLoopDuration(input) {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input || 0);
    if (bytes.length < 20) return 0;
    const ascii = (start, length) => String.fromCharCode(...bytes.subarray(start, start + length));
    if (ascii(0, 4) !== 'RIFF' || ascii(8, 4) !== 'WEBP') return 0;
    let offset = 12;
    let durationMs = 0;
    let frames = 0;
    while (offset + 8 <= bytes.length) {
      const chunkType = ascii(offset, 4);
      const size = (Number(bytes[offset + 4] || 0)
        | (Number(bytes[offset + 5] || 0) << 8)
        | (Number(bytes[offset + 6] || 0) << 16)
        | (Number(bytes[offset + 7] || 0) << 24)) >>> 0;
      const payload = offset + 8;
      if (chunkType === 'ANMF' && size >= 16 && payload + 16 <= bytes.length) {
        durationMs += Math.max(20, readUint24LE(bytes, payload + 12) || 100);
        frames += 1;
      }
      offset = payload + size + (size % 2);
    }
    return frames > 1 ? Math.min(MAX_ANIMATION_DURATION_MS, Math.max(250, durationMs)) : 0;
  }

  function animationLoopDuration(input, sourcePath = '') {
    const clean = String(sourcePath || '').split(/[?#]/)[0].toLowerCase();
    if (clean.endsWith('.gif')) return gifLoopDuration(input) || DEFAULT_ANIMATION_DURATION_MS;
    if (clean.endsWith('.webp')) return webpLoopDuration(input) || DEFAULT_ANIMATION_DURATION_MS;
    return DEFAULT_ANIMATION_DURATION_MS;
  }

  return Object.freeze({
    DEFAULT_ANIMATION_DURATION_MS,
    MAX_ANIMATION_DURATION_MS,
    gifLoopDuration,
    webpLoopDuration,
    animationLoopDuration,
  });
}));
