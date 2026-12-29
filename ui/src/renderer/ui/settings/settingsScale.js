(function () {
  function formatPercent(value) {
    return `${Math.round(Number(value) * 100)}%`;
  }

  function setRangeMeta(input, scaleApi) {
    if (!input || !scaleApi) return;
    input.min = String(scaleApi.MIN_SCALE);
    input.max = String(scaleApi.dynamicMaxScale?.() || scaleApi.MAX_SCALE);
    input.step = String(scaleApi.STEP || 0.01);
  }

  function sync({ appScaleInput, appScaleValue, gameScaleInput, gameScaleValue } = {}) {
    const appScale = window.WeeegusAppScale?.read?.() ?? 1;
    const gameScale = window.WeeegusGameScale?.read?.() ?? 1;

    setRangeMeta(appScaleInput, window.WeeegusAppScale);
    setRangeMeta(gameScaleInput, window.WeeegusGameScale);

    if (appScaleInput) appScaleInput.value = String(appScale);
    if (appScaleValue) appScaleValue.textContent = formatPercent(appScale);
    if (gameScaleInput) gameScaleInput.value = String(gameScale);
    if (gameScaleValue) gameScaleValue.textContent = formatPercent(gameScale);
  }

  function applyAppScale({ value, appScaleInput, appScaleValue, onAppScaleChange, onScaleLayoutChange } = {}) {
    const scale = window.WeeegusAppScale?.apply?.(value) ?? 1;
    if (appScaleInput) appScaleInput.value = String(scale);
    if (appScaleValue) appScaleValue.textContent = formatPercent(scale);
    onAppScaleChange?.(scale);
    onScaleLayoutChange?.();
    return scale;
  }

  function applyGameScale({ value, gameScaleInput, gameScaleValue, onGameScaleChange } = {}) {
    const scale = window.WeeegusGameScale?.apply?.(value) ?? 1;
    if (gameScaleInput) gameScaleInput.value = String(scale);
    if (gameScaleValue) gameScaleValue.textContent = formatPercent(scale);
    onGameScaleChange?.(scale);
    return scale;
  }

  window.WeeegusSettingsScale = {
    formatPercent,
    sync,
    applyAppScale,
    applyGameScale,
  };
}());
