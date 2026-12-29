(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.WeeegusSecurityDigest = api;
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // SHA-256 synchrone, volontairement autonome pour être utilisable dans le Main
  // et le renderer sans dépendance ni API asynchrone. Il ne chiffre rien : il évite
  // seulement de livrer les déclencheurs secrets en clair dans la build publique.
  function rightRotate(value, amount) {
    return (value >>> amount) | (value << (32 - amount));
  }

  function sha256(value = '') {
    const input = unescape(encodeURIComponent(String(value || '')));
    const maxWord = 2 ** 32;
    const words = [];
    const hash = [];
    const constants = [];
    let primeCounter = 0;
    const isComposite = {};

    for (let candidate = 2; primeCounter < 64; candidate += 1) {
      if (isComposite[candidate]) continue;
      for (let multiple = candidate * candidate; multiple < 313; multiple += candidate) isComposite[multiple] = true;
      if (primeCounter < 8) hash[primeCounter] = (Math.sqrt(candidate) * maxWord) | 0;
      constants[primeCounter] = (Math.cbrt(candidate) * maxWord) | 0;
      primeCounter += 1;
    }

    const bitLength = input.length * 8;
    let message = `${input}\x80`;
    while ((message.length % 64) !== 56) message += '\x00';
    for (let index = 0; index < message.length; index += 1) {
      words[index >> 2] |= message.charCodeAt(index) << ((3 - index) % 4) * 8;
    }
    words.push((bitLength / maxWord) | 0);
    words.push(bitLength | 0);

    for (let block = 0; block < words.length; block += 16) {
      const schedule = words.slice(block, block + 16);
      const oldHash = hash.slice(0);

      for (let index = 0; index < 64; index += 1) {
        const w15 = schedule[index - 15];
        const w2 = schedule[index - 2];
        const a = hash[0];
        const e = hash[4];
        const scheduleValue = index < 16
          ? schedule[index]
          : (schedule[index - 16]
            + (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3))
            + schedule[index - 7]
            + (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) | 0;
        schedule[index] = scheduleValue;

        const temp1 = (hash[7]
          + (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25))
          + ((e & hash[5]) ^ ((~e) & hash[6]))
          + constants[index]
          + scheduleValue) | 0;
        const temp2 = ((rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22))
          + ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]))) | 0;

        hash.pop();
        hash.unshift((temp1 + temp2) | 0);
        hash[4] = (hash[4] + temp1) | 0;
      }

      for (let index = 0; index < 8; index += 1) hash[index] = (hash[index] + oldHash[index]) | 0;
    }

    return hash.map((word) => {
      let hex = '';
      for (let byte = 3; byte >= 0; byte -= 1) hex += ((word >> (byte * 8)) & 255).toString(16).padStart(2, '0');
      return hex;
    }).join('');
  }

  function constantTimeEqual(left = '', right = '') {
    const a = String(left || '');
    const b = String(right || '');
    let mismatch = a.length ^ b.length;
    const size = Math.max(a.length, b.length);
    for (let index = 0; index < size; index += 1) mismatch |= (a.charCodeAt(index) || 0) ^ (b.charCodeAt(index) || 0);
    return mismatch === 0;
  }

  return Object.freeze({ sha256, constantTimeEqual });
}));
