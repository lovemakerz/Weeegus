(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.WeeegusSurvivalRules = api;
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const MAX_HP = 100;
  const EVENTS = Object.freeze({
    'favorite-added': Object.freeze({ delta: 2 }),
    'favorite-removed': Object.freeze({ delta: -3 }),
    'game-launched': Object.freeze({ delta: 15 }),
    'game-deleted': Object.freeze({ delta: -20 }),
    'game-added': Object.freeze({ delta: 10 }),
    'easter-egg': Object.freeze({ delta: 1 }),
    'miss-click': Object.freeze({ delta: -15 }),
  });
  const PROTECTED_ACTIONS = Object.freeze(['launch', 'add', 'delete']);

  function clampHp(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return MAX_HP;
    return Math.max(0, Math.min(MAX_HP, Math.round(number)));
  }

  function normalize(input = {}, legacy = {}) {
    const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
    return {
      ...source,
      enabled: Boolean(source.enabled ?? legacy.hp_mode_enabled ?? false),
      hp: clampHp(source.hp ?? legacy.hp_value ?? MAX_HP),
      maxHp: MAX_HP,
      categoryBonusCount: Math.max(0, Math.min(999, Math.round(Number(source.categoryBonusCount) || 0))),
    };
  }

  function eventDelta(eventId = '') {
    return EVENTS[String(eventId || '')]?.delta ?? null;
  }

  function applyEvent(state = {}, eventId = '') {
    const current = normalize(state);
    const delta = eventDelta(eventId);
    if (delta === null) throw new Error('Événement Survival non autorisé.');
    if (!current.enabled) return { state: current, delta: 0, oldHp: current.hp, ignored: true };
    const oldHp = current.hp;
    const hp = clampHp(oldHp + delta);
    return { state: { ...current, hp, maxHp: MAX_HP }, delta, oldHp, ignored: false };
  }

  function canPerform(state = {}, action = '') {
    const current = normalize(state);
    const normalizedAction = String(action || '');
    if (!PROTECTED_ACTIONS.includes(normalizedAction)) return true;
    return !current.enabled || current.hp > 0;
  }

  return Object.freeze({ MAX_HP, EVENTS, PROTECTED_ACTIONS, clampHp, normalize, eventDelta, applyEvent, canPerform });
}));
