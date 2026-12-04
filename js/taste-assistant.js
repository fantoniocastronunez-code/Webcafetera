// ==========================================
// ASISTENTE DE SABOR POST-SHOT (AUTO-BALANCE BBW)
// ==========================================

function clampTasteNum(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function roundTaste1(val) {
  return Math.round(Number(val) * 10) / 10;
}

function fmtTasteComma(val) {
  return Number(val).toFixed(1).replace('.', ',');
}

function calcularMicrasDf54Js(desde, hasta) {
  const low = Math.min(desde, hasta);
  const high = Math.max(desde, hasta);
  let totalUm = 0;
  for (let g = low + 0.05; g < high; g += 0.1) {
    if (g >= 3.0 && g < 5.0) totalUm += 4.0;
    else if (g >= 1.0 && g < 3.0) totalUm += 9.5;
    else totalUm += 11.0;
  }
  const rounded = Math.round(totalUm);
  return (hasta >= desde) ? rounded : -rounded;
}

function obtenerLimitesTempPorTueste(beanMeta) {
  const roast = String((beanMeta && beanMeta.roastLevel) || '').toLowerCase();
  if (/claro|light|n[oó]rdic/.test(roast)) {
    return { minT: 90, maxT: 97 };
  }
  if (/oscuro|dark|french|italian/.test(roast)) {
    return { minT: 87, maxT: 94 };
  }
  return { minT: 88, maxT: 96 };
}

function normalizarRecetaSabor(raw) {
  const r = raw || {};
  return {
    temp: clampTasteNum(Math.round(Number(r.temp ?? 93)), 80, 105),
    ratio: clampTasteNum(roundTaste1(r.ratio ?? 2.0), 1.0, 4.0),
    pre: clampTasteNum(Math.round(Number(r.pre ?? 3)), 0, 15),
    pausa: clampTasteNum(Math.round(Number(r.pausa ?? 3)), 0, 15),
    bPreM: Number(r.bPreM) === 1 ? 1 : 0,
    bPreP: clampTasteNum(roundTaste1(r.bPreP ?? 3.0), 1.0, 9.5),
    bMaxP: clampTasteNum(roundTaste1(r.bMaxP ?? 9.0), 4.0, 12.0),
    grind: clampTasteNum(roundTaste1(r.grind ?? 2.5), 0.0, 9.0),
    expTime: clampTasteNum(Math.round(Number(r.expTime ?? 30)), 10, 90)
  };
}

function calcularAjustePorSabor(taste, ctx) {
  const recipe = normalizarRecetaSabor(ctx && ctx.recipe);
  const tel = (ctx && ctx.telemetry) || {};
  const beanMeta = (ctx && ctx.beanMeta) || {};
  const espDiag = (ctx && ctx.espDiag) || {};

  const dur = Number(tel.dur || 0);
  const expTime = Number(tel.expTime || recipe.expTime || 30);
  const peakP = Number(tel.peakP || 0);
  const avgTemp = Number(tel.avgTemp || 0);
  const targetTemp = Number(tel.targetTemp || recipe.temp || 93);
  const { minT, maxT } = obtenerLimitesTempPorTueste(beanMeta);

  const next = { ...recipe };
  const changes = [];
  const espGrindDelta = Number(espDiag.grindDelta || 0);
  const espAdjustedGrind = Boolean(espDiag.hasAdvice && Math.abs(espGrindDelta) >= 0.05);

  let headline = '';
  let reason = '';
  let grindAdvice = {
    action: 'keep',
    from: recipe.grind,
    to: recipe.grind,
    delta: 0,
    microns: 0,
    alreadyAppliedByEsp: false,
    note: `Mantén la molienda DF54 en ${fmtTasteComma(recipe.grind)}.`
  };

  if (taste === 'balanced') {
    return {
      taste: 'balanced',
      headline: '⚖️ ¡Espresso balanceado! Receta confirmada',
      reason: 'Sin cambios pendientes: se fijan estos parámetros para las próximas extracciones de este grano.',
      nextRecipe: next,
      changes: [],
      grindAdvice
    };
  }

  if (taste === 'sour') {
    const isChannelingFast = (dur > 4 && dur < expTime - 4 && peakP < 5.0);
    const isFast = (dur > 4 && dur < expTime - 2.5 && !isChannelingFast);
    const isSlowOrOnTime = !isChannelingFast && !isFast;
    const coldShot = (avgTemp > 20 && avgTemp < targetTemp - 1.5);

    // 1. Temperatura: subir para aportar energía térmica y dulzor
    let tempStep = 1;
    if (coldShot || recipe.temp <= 92) tempStep = 2;
    next.temp = clampTasteNum(recipe.temp + tempStep, minT, maxT);

    // 2. Ratio BBW: clave cuando el tiempo ya está en rango (evita sobre-afinar y atascar)
    if (isSlowOrOnTime) {
      next.ratio = clampTasteNum(roundTaste1(recipe.ratio + 0.2), 1.5, 2.8);
    } else if (isFast && recipe.ratio < 2.3) {
      next.ratio = clampTasteNum(roundTaste1(recipe.ratio + 0.1), 1.5, 2.5);
    }

    // 3. Pre-infusión & Pausa Bloom: mejor hidratación uniforme antes del pico de presión
    if (recipe.pre < 6) {
      const preStep = recipe.pre <= 1 ? 2 : 1;
      next.pre = clampTasteNum(recipe.pre + preStep, 1, 6);
    }
    if ((isChannelingFast || isSlowOrOnTime) && recipe.pausa < 5) {
      next.pausa = clampTasteNum(recipe.pausa + 1, 0, 5);
    }
    if (recipe.bPreM === 0 && isSlowOrOnTime && recipe.bPreP < 3.5) {
      next.bPreP = clampTasteNum(roundTaste1(recipe.bPreP + 0.5), 1.5, 3.5);
    }

    // 4. Límite de presión BBW: bajar levemente si está alto reduce canalización y acidez punzante
    if ((isChannelingFast || isSlowOrOnTime) && recipe.bMaxP > 8.0) {
      const presFloor = isChannelingFast ? 8.0 : 8.2;
      const candP = roundTaste1(recipe.bMaxP - 0.5);
      if (candP >= presFloor) next.bMaxP = candP;
      else if (recipe.bMaxP > 8.5) next.bMaxP = 8.5;
    }

    // 5. Molienda DF54: respetar lo que la ESP32 ya ajustó tras el shot para no duplicar
    if (espAdjustedGrind && espGrindDelta < -0.05) {
      const prevG = Number(espDiag.prevGrind ?? recipe.grind);
      const um = calcularMicrasDf54Js(prevG, recipe.grind);
      grindAdvice = {
        action: 'finer',
        from: prevG,
        to: recipe.grind,
        delta: roundTaste1(recipe.grind - prevG),
        microns: um,
        alreadyAppliedByEsp: true,
        note: `Ajuste DF54 manual pendiente: gira el dial de ${fmtTasteComma(prevG)} a ${fmtTasteComma(recipe.grind)} (${um}µm) como indicó la cafetera.`
      };
    } else if (isChannelingFast || isFast) {
      const step = (recipe.grind >= 1.2 && (expTime - dur) >= 4.0) ? 0.2 : 0.1;
      const newGrind = clampTasteNum(roundTaste1(recipe.grind - step), 0.0, 9.0);
      next.grind = newGrind;
      const um = calcularMicrasDf54Js(recipe.grind, newGrind);
      if (Math.abs(newGrind - recipe.grind) >= 0.05) {
        grindAdvice = {
          action: 'finer',
          from: recipe.grind,
          to: newGrind,
          delta: roundTaste1(newGrind - recipe.grind),
          microns: um,
          alreadyAppliedByEsp: false,
          note: `Gira manualmente el dial del DF54 a ${fmtTasteComma(newGrind)} (${fmtTasteComma(newGrind - recipe.grind)} / ${um}µm)${isChannelingFast ? ' y revisa WDT/compactación.' : '.'}`
        };
      }
    } else {
      grindAdvice = {
        action: 'keep',
        from: recipe.grind,
        to: recipe.grind,
        delta: 0,
        microns: 0,
        alreadyAppliedByEsp: false,
        note: `Mantén DF54 en ${fmtTasteComma(recipe.grind)}: el tiempo (${dur.toFixed(1)}s) ya está en rango; afinar más podría canalizar.`
      };
    }

    if (isChannelingFast) {
      headline = '🍋 Ácido por flujo rápido / posible canalización';
      reason = `Extracción rápida con baja presión (${dur.toFixed(1)}s | Pico ${peakP.toFixed(1)} bar). Extendemos pre-infusión/bloom, suavizamos presión tope y subimos temperatura.`;
    } else if (isFast) {
      headline = '🍋 Ácido por sub-extracción rápida';
      reason = `Salió antes de la meta (${dur.toFixed(1)}s vs ${expTime}s). Subimos energía térmica/hidratación y ajustamos molienda DF54 hacia más fino.`;
    } else {
      headline = '🍋 Ácido con tiempo en rango → Boost de extracción sin atascar';
      reason = `Aunque el tiempo (${dur.toFixed(1)}s) y presión (${peakP.toFixed(1)}b) estuvieron en rango, faltó extracción de dulzor. Alargamos Ratio BBW, subimos temperatura y mejoramos saturación${coldShot ? ' (el shot además corrió algo frío)' : ''}.`;
    }
  } else if (taste === 'bitter') {
    const isSlowOrHighP = (dur > expTime + 2.5 || peakP >= 9.8);

    // 1. Temperatura: bajar para evitar sobre-extracción de amargos/taninos
    let tempStep = recipe.temp >= 95 ? 2 : 1;
    next.temp = clampTasteNum(recipe.temp - tempStep, minT, maxT);

    // 2. Ratio BBW: acortar para cortar la cola amarga
    const ratioStep = isSlowOrHighP ? 0.1 : 0.2;
    next.ratio = clampTasteNum(roundTaste1(recipe.ratio - ratioStep), 1.5, 2.8);

    // 3. Reducir pausa bloom o pre-infusión si están altas
    if (recipe.pausa > 2) {
      next.pausa = clampTasteNum(recipe.pausa - 1, 0, 15);
    } else if (recipe.pre > 3) {
      next.pre = clampTasteNum(recipe.pre - 1, 1, 15);
    }

    // 4. Bajar presión tope si está sobre 7.8 bar para suavizar astringencia
    if (recipe.bMaxP > 8.0) {
      next.bMaxP = clampTasteNum(roundTaste1(recipe.bMaxP - 0.5), 7.5, 12.0);
    }

    // 5. Molienda DF54
    if (espAdjustedGrind && espGrindDelta > 0.05) {
      const prevG = Number(espDiag.prevGrind ?? recipe.grind);
      const um = calcularMicrasDf54Js(prevG, recipe.grind);
      grindAdvice = {
        action: 'coarser',
        from: prevG,
        to: recipe.grind,
        delta: roundTaste1(recipe.grind - prevG),
        microns: um,
        alreadyAppliedByEsp: true,
        note: `Ajuste DF54 manual pendiente: sube el dial de ${fmtTasteComma(prevG)} a ${fmtTasteComma(recipe.grind)} (+${um}µm) como indicó la cafetera.`
      };
    } else if (isSlowOrHighP) {
      const step = (dur - expTime >= 4.0) ? 0.2 : 0.1;
      const newGrind = clampTasteNum(roundTaste1(recipe.grind + step), 0.0, 9.0);
      next.grind = newGrind;
      const um = calcularMicrasDf54Js(recipe.grind, newGrind);
      if (Math.abs(newGrind - recipe.grind) >= 0.05) {
        grindAdvice = {
          action: 'coarser',
          from: recipe.grind,
          to: newGrind,
          delta: roundTaste1(newGrind - recipe.grind),
          microns: um,
          alreadyAppliedByEsp: false,
          note: `Gira manualmente el dial del DF54 a ${fmtTasteComma(newGrind)} (+${fmtTasteComma(newGrind - recipe.grind)} / +${um}µm).`
        };
      }
    } else {
      grindAdvice = {
        action: 'keep',
        from: recipe.grind,
        to: recipe.grind,
        delta: 0,
        microns: 0,
        alreadyAppliedByEsp: false,
        note: `Mantén DF54 en ${fmtTasteComma(recipe.grind)}: recortamos Ratio, Temperatura y Presión para limpiar el amargor sin perder cuerpo.`
      };
    }

    headline = isSlowOrHighP
      ? '🪵 Amargo por sobre-extracción lenta / presión alta'
      : '🪵 Amargo / Astringente → Recorte suave de extracción';
    reason = isSlowOrHighP
      ? `Extracción prolongada o exigida (${dur.toFixed(1)}s | Pico ${peakP.toFixed(1)} bar). Bajamos temperatura, acortamos ratio y engrosamos molienda.`
      : `Tiempo en rango (${dur.toFixed(1)}s), así que cortamos la cola amarga bajando ratio, temperatura y presión final sin descalibrar el molino.`;
  }

  if (next.temp !== recipe.temp) {
    changes.push({ key: 'temp', label: 'Temperatura', from: `${recipe.temp}°C`, to: `${next.temp}°C`, autoApplied: true });
  }
  if (Math.abs(next.ratio - recipe.ratio) >= 0.05) {
    changes.push({ key: 'ratio', label: 'Ratio BBW', from: `1:${recipe.ratio.toFixed(1)}`, to: `1:${next.ratio.toFixed(1)}`, autoApplied: true });
  }
  if (next.pre !== recipe.pre) {
    changes.push({ key: 'pre', label: 'Pre-infusión', from: `${recipe.pre}s`, to: `${next.pre}s`, autoApplied: true });
  }
  if (next.pausa !== recipe.pausa) {
    changes.push({ key: 'pausa', label: 'Pausa Bloom', from: `${recipe.pausa}s`, to: `${next.pausa}s`, autoApplied: true });
  }
  if (Math.abs(next.bPreP - recipe.bPreP) >= 0.05) {
    changes.push({ key: 'bPreP', label: 'Pres. Pre-inf', from: `${recipe.bPreP.toFixed(1)}b`, to: `${next.bPreP.toFixed(1)}b`, autoApplied: true });
  }
  if (Math.abs(next.bMaxP - recipe.bMaxP) >= 0.05) {
    changes.push({ key: 'bMaxP', label: 'Límite Presión', from: `${recipe.bMaxP.toFixed(1)}b`, to: `${next.bMaxP.toFixed(1)}b`, autoApplied: true });
  }
  if (Math.abs(next.grind - recipe.grind) >= 0.05) {
    changes.push({ key: 'grind', label: 'DF54 (Manual)', from: fmtTasteComma(recipe.grind), to: fmtTasteComma(next.grind), autoApplied: false });
  }

  return {
    taste,
    headline,
    reason,
    nextRecipe: next,
    changes,
    grindAdvice
  };
}

function obtenerGranoActivoParaSabor(meta) {
  if (typeof vaultBeansCache === 'undefined' || !Array.isArray(vaultBeansCache) || vaultBeansCache.length === 0) {
    return null;
  }
  const beanId = (meta && meta.beanId !== undefined && meta.beanId !== null) ? Number(meta.beanId) : null;
  if (beanId !== null) {
    const byId = vaultBeansCache.find((b) => Number(b.id) === beanId);
    if (byId) return byId;
  }
  const beanName = String((meta && meta.bean) || '').trim().toLowerCase();
  if (beanName) {
    const byName = vaultBeansCache.find((b) => String(b.name || '').trim().toLowerCase() === beanName);
    if (byName) return byName;
  }
  if (typeof vaultActiveBeanId !== 'undefined') {
    const active = vaultBeansCache.find((b) => Number(b.id) === Number(vaultActiveBeanId));
    if (active) {
      const info = typeof parsearProcesoYTipoGrano === 'function' ? parsearProcesoYTipoGrano(active) : { isFilter: false };
      if (!info.isFilter) return active;
    }
  }
  return null;
}

function obtenerRecetaActualParaSabor(meta) {
  const prof = (typeof perfilesBbw !== 'undefined' && typeof perfilActivo !== 'undefined' && perfilesBbw[perfilActivo])
    ? perfilesBbw[perfilActivo]
    : {};
  const ls = (typeof lastStatusData !== 'undefined' && lastStatusData) ? lastStatusData : {};
  const pc = (typeof pressureCfg !== 'undefined' && pressureCfg) ? pressureCfg : {};
  const m = meta || {};

  return normalizarRecetaSabor({
    temp: m.target || ls.objetivo || (typeof state !== 'undefined' ? state.target : 93),
    ratio: m.tRatio ?? ls.tRatio ?? prof.tRatio ?? 2.0,
    pre: m.pre ?? ls.pre ?? prof.pre ?? 3,
    pausa: m.pausa ?? ls.pausa ?? prof.pausa ?? 3,
    bPreM: m.bPreM ?? ls.bPreM ?? prof.bPreM ?? pc.bPreM ?? 0,
    bPreP: m.bPreP ?? ls.bPreP ?? prof.bPreP ?? pc.bPreP ?? 3.0,
    bMaxP: m.bMaxP ?? ls.bMaxP ?? prof.bMaxP ?? pc.bMaxP ?? 9.0,
    grind: m.grind ?? ls.grind ?? prof.grind ?? 2.5,
    expTime: m.expTime ?? ls.expTime ?? prof.expTime ?? 30
  });
}

async function aplicarRecetaSaborEnHardware(recipe, targetMeta) {
  const norm = normalizarRecetaSabor(recipe);
  const osterJobs = [];
  let osterOk = false;
  let ikapeOk = false;

  if (typeof lockInputsUntil !== 'undefined') lockInputsUntil = Date.now() + 4500;
  if (typeof lockPresSliderUntil !== 'undefined') lockPresSliderUntil = Date.now() + 4500;

  if (typeof state !== 'undefined') {
    state.target = norm.temp;
    const valMetaEl = document.getElementById('valMeta');
    if (valMetaEl && !state.stm) valMetaEl.innerText = norm.temp;
  }

  if (typeof pressureCfg !== 'undefined') {
    pressureCfg.bPreM = norm.bPreM;
    pressureCfg.bPreP = norm.bPreP;
    pressureCfg.bMaxP = norm.bMaxP;
  }

  if (typeof perfilesBbw !== 'undefined' && typeof perfilActivo !== 'undefined' && perfilesBbw[perfilActivo]) {
    Object.assign(perfilesBbw[perfilActivo], {
      pre: String(norm.pre),
      pausa: String(norm.pausa),
      expTime: String(norm.expTime),
      tRatio: norm.ratio.toFixed(1),
      useRatio: true,
      grind: norm.grind.toFixed(1),
      bPreM: norm.bPreM,
      bPreP: norm.bPreP.toFixed(1),
      bMaxP: norm.bMaxP.toFixed(1),
      _saved: true
    });
    localStorage.setItem('bbw_profiles', JSON.stringify(perfilesBbw));
  }

  if (typeof lastStatusData !== 'undefined' && lastStatusData) {
    Object.assign(lastStatusData, {
      objetivo: norm.temp,
      tRatio: norm.ratio,
      useRatio: 1,
      pre: norm.pre,
      pausa: norm.pausa,
      bPreM: norm.bPreM,
      bPreP: norm.bPreP,
      bMaxP: norm.bMaxP,
      grind: norm.grind
    });
  }

  if (typeof hmiState !== 'undefined' && (typeof hmiDemoActive === 'undefined' || !hmiDemoActive)) {
    Object.assign(hmiState, {
      objetivo: norm.temp,
      tRatio: norm.ratio,
      pre: norm.pre,
      pausa: norm.pausa,
      bPreP: norm.bPreP,
      bMaxP: norm.bMaxP,
      grind: norm.grind
    });
    if (typeof renderHmiUi === 'function' && typeof isHmiPreviewOpen === 'function' && isHmiPreviewOpen()) {
      renderHmiUi();
    }
  }

  // Sincronizar campos visibles del dashboard y modal BBW
  const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = val; };
  setVal('wPre', norm.pre);
  setVal('wPausa', norm.pausa);
  setVal('wRatio', norm.ratio.toFixed(1));
  setVal('wGrind', norm.grind.toFixed(1));
  setVal('wBbwPreP', norm.bPreP.toFixed(1));
  setVal('wBbwMaxP', norm.bMaxP.toFixed(1));
  const useRatioChk = document.getElementById('wUseRatio');
  if (useRatioChk) useRatioChk.checked = true;
  if (typeof actualizarResumenPresionBbw === 'function') actualizarResumenPresionBbw();
  if (typeof actualizarPreviewRatioBbw === 'function') actualizarPreviewRatioBbw();
  if (typeof aplicarEstadoModoVisual === 'function' && typeof isModoBbwActivo === 'function') {
    aplicarEstadoModoVisual(isModoBbwActivo());
  }

  const valGrindEl = document.getElementById('valGrindCard');
  if (valGrindEl) valGrindEl.innerText = fmtTasteComma(norm.grind);

  // Enviar temperatura y ajustes BBW a la Oster (.68)
  const fetchWithTimeout = (url) => {
    const ctrl = new AbortController();
    const tid = setTimeout(() => ctrl.abort(), 3000);
    return fetch(url, { signal: ctrl.signal }).finally(() => clearTimeout(tid));
  };

  if (typeof state === 'undefined' || !state.stm) {
    osterJobs.push(fetchWithTimeout(`http://192.168.1.68/setTemp?val=${norm.temp}`));
  }
  const q = `pre=${norm.pre}&pausa=${norm.pausa}&tRatio=${norm.ratio.toFixed(1)}&useRatio=1&bPreM=${norm.bPreM}&bPreP=${norm.bPreP.toFixed(1)}&bMaxP=${norm.bMaxP.toFixed(1)}&grind=${norm.grind.toFixed(1)}`;
  osterJobs.push(fetchWithTimeout(`http://192.168.1.68/setSettings?${q}`));

  try {
    const results = await Promise.all(osterJobs);
    osterOk = results.every((r) => r && r.ok);
  } catch {
    osterOk = false;
  }

  // Sincronizar receta ajustada en la bolsa activa de la Bóveda IKAPE (.190)
  const activeBean = obtenerGranoActivoParaSabor(targetMeta);
  if (activeBean && activeBean.id !== undefined) {
    activeBean.targetRatio = norm.ratio;
    activeBean.targetTemp = norm.temp;
    activeBean.grindDf54 = norm.grind;
    activeBean.preSec = norm.pre;
    activeBean.pauseSec = norm.pausa;
    if (typeof vaultBeansCache !== 'undefined') {
      localStorage.setItem('ikape_beans_vault_cache', JSON.stringify(vaultBeansCache));
    }
    if (typeof renderizarTarjetasBoveda === 'function') renderizarTarjetasBoveda();
    if (typeof actualizarResumenGranoActivoDashboard === 'function') actualizarResumenGranoActivoDashboard();

    if (typeof ikapeOnline !== 'undefined' && ikapeOnline) {
      const bq = new URLSearchParams({
        id: String(activeBean.id),
        targetRatio: norm.ratio.toFixed(1),
        targetTemp: String(norm.temp),
        grindDf54: norm.grind.toFixed(1),
        preSec: String(norm.pre),
        pauseSec: String(norm.pausa)
      }).toString();
      try {
        const ir = await fetchWithTimeout(`http://192.168.1.190/saveBean?${bq}`);
        ikapeOk = Boolean(ir && ir.ok);
      } catch {
        ikapeOk = false;
      }
    }
  }

  return { osterOk, ikapeOk, hasBean: Boolean(activeBean) };
}

function obtenerContextoShotActivoParaSabor() {
  const isHistIdx = (typeof currentChartId !== 'undefined' && currentChartId !== null && typeof globalHistory !== 'undefined' && globalHistory[currentChartId]);
  const log = isHistIdx ? globalHistory[currentChartId] : (typeof activeReportLog !== 'undefined' ? activeReportLog : null);
  const idx = isHistIdx ? currentChartId : null;
  const meta = isHistIdx
    ? ((typeof metaPorShot !== 'undefined' && metaPorShot[idx]) || (log && log.savedMeta) || (typeof activeReportMeta !== 'undefined' ? activeReportMeta : null))
    : (typeof activeReportMeta !== 'undefined' ? activeReportMeta : null);
  const dosis = isHistIdx
    ? (parseFloat((typeof dosisPorShot !== 'undefined' && dosisPorShot[idx]) || (log && log.savedDose) || (log && log.dose) || 0) || 0)
    : (Number(typeof activeReportDosis !== 'undefined' ? activeReportDosis : 0) || 0);
  return { idx, log, meta, dosis };
}

function guardarTasteFeedbackEnShot(idx, meta, tasteFeedback) {
  const nextMeta = { ...(meta || {}), tasteFeedback };
  if (typeof activeReportMeta !== 'undefined') activeReportMeta = nextMeta;
  if (idx !== null && typeof globalHistory !== 'undefined' && globalHistory[idx]) {
    if (typeof metaPorShot !== 'undefined') metaPorShot[idx] = nextMeta;
    globalHistory[idx].savedMeta = nextMeta;
    if (typeof persistirHistorialLocal === 'function') persistirHistorialLocal();
    if (typeof renderHistoryCards === 'function') renderHistoryCards();
  } else if (typeof pendingShotMeta !== 'undefined' && pendingShotMeta) {
    pendingShotMeta = { ...pendingShotMeta, tasteFeedback };
  }
  return nextMeta;
}

function construirTextoEstadoSyncSabor(syncRes, isReverted, taste) {
  if (isReverted) {
    return syncRes.osterOk
      ? '↩ Ajuste revertido en la cafetera (.68) y perfil BBW.'
      : '↩ Ajuste revertido en perfil local (cafetera .68 sin conexión).';
  }
  if (taste === 'balanced') {
    if (syncRes.hasBean && syncRes.ikapeOk) return '✔ Receta balanceada guardada en perfil BBW y Bóveda IKAPE (.190).';
    return '✔ Receta balanceada confirmada en perfil BBW.';
  }
  const targets = [];
  targets.push(syncRes.osterOk ? 'cafetera Oster (.68)' : 'perfil local (Oster .68 offline)');
  if (syncRes.hasBean) {
    targets.push(syncRes.ikapeOk ? 'Bóveda IKAPE (.190)' : 'caché grano');
  }
  return `✔ Aplicado automáticamente en ${targets.join(' + ')}.`;
}

function renderizarPanelSaborModal(cfg) {
  const panel = document.getElementById('chartTastePanel');
  if (!panel) return;
  const { mode, log, meta, diag } = cfg || {};
  const isSteam = Boolean(log && log.isSteam);
  const isPurge = Boolean(diag && diag.status === 'purge');
  const isLive = (mode === 'live');

  const shotExtMode = (meta && meta.extMode !== undefined)
    ? Number(meta.extMode)
    : ((typeof isModoBbwActivo === 'function' && isModoBbwActivo()) ? 1 : 0);
  const assistEnabled = (typeof isAsistenteSaborBbwActivo === 'function') ? isAsistenteSaborBbwActivo() : true;
  const existingTf = (meta && meta.tasteFeedback) ? meta.tasteFeedback : null;

  const shouldShow = !isLive && !isSteam && !isPurge && ((shotExtMode === 1 && assistEnabled) || Boolean(existingTf));
  panel.hidden = !shouldShow;
  if (!shouldShow) return;

  const btnMap = {
    sour: document.getElementById('btnTasteSour'),
    balanced: document.getElementById('btnTasteBalanced'),
    bitter: document.getElementById('btnTasteBitter')
  };
  Object.entries(btnMap).forEach(([k, btn]) => {
    if (!btn) return;
    const active = Boolean(existingTf && !existingTf.reverted && existingTf.taste === k);
    btn.classList.toggle('is-selected', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });

  const resBox = document.getElementById('chartTasteResult');
  const headlineEl = document.getElementById('chartTasteResultHeadline');
  const reasonEl = document.getElementById('chartTasteResultReason');
  const diffListEl = document.getElementById('chartTasteDiffList');
  const grindNoteEl = document.getElementById('chartTasteGrindNote');
  const syncEl = document.getElementById('chartTasteSyncStatus');
  const undoBtn = document.getElementById('btnUndoTasteAdjust');

  if (!existingTf) {
    if (resBox) resBox.hidden = true;
    return;
  }

  if (resBox) resBox.hidden = false;
  if (headlineEl) {
    headlineEl.textContent = existingTf.reverted
      ? `↩ Ajuste revertido (${existingTf.headline})`
      : existingTf.headline;
  }
  if (reasonEl) {
    reasonEl.textContent = existingTf.reverted
      ? 'Se restauraron los valores anteriores al ajuste de sabor.'
      : (existingTf.reason || '');
  }

  if (diffListEl) {
    diffListEl.innerHTML = '';
    if (!existingTf.reverted && Array.isArray(existingTf.changes) && existingTf.changes.length > 0) {
      existingTf.changes.forEach((ch) => {
        const pill = document.createElement('span');
        pill.className = 'taste-diff-pill' + (ch.autoApplied ? '' : ' is-manual');
        pill.textContent = `${ch.label}: ${ch.from} → ${ch.to}`;
        diffListEl.appendChild(pill);
      });
    } else if (!existingTf.reverted && existingTf.taste === 'balanced') {
      const pill = document.createElement('span');
      pill.className = 'taste-diff-pill';
      pill.textContent = `Receta fija: ${existingTf.after.temp}°C · 1:${Number(existingTf.after.ratio).toFixed(1)} · Pre ${existingTf.after.pre}s · Pausa ${existingTf.after.pausa}s`;
      diffListEl.appendChild(pill);
    }
  }

  if (grindNoteEl) {
    const gNote = existingTf.grindAdvice && existingTf.grindAdvice.note;
    if (!existingTf.reverted && gNote) {
      grindNoteEl.hidden = false;
      grindNoteEl.textContent = `🔧 DF54: ${gNote}`;
    } else {
      grindNoteEl.hidden = true;
    }
  }

  if (undoBtn) {
    const canUndo = !existingTf.reverted && Array.isArray(existingTf.changes) && existingTf.changes.length > 0;
    undoBtn.hidden = !canUndo;
  }

  if (syncEl) {
    syncEl.textContent = existingTf.syncStatusText || '';
  }
}

async function registrarSaborShot(taste) {
  if (typeof pausarAutoCierreChart === 'function') pausarAutoCierreChart();
  const { idx, log, meta, dosis } = obtenerContextoShotActivoParaSabor();
  if (!log || log.isSteam) return;

  const prevTf = (meta && meta.tasteFeedback) ? meta.tasteFeedback : null;
  if (prevTf && !prevTf.reverted && prevTf.taste === taste) {
    return;
  }

  // Si ya había un ajuste aplicado con otro sabor, usamos la receta original previa como base limpia
  let baselineRecipe = null;
  if (prevTf && !prevTf.reverted && prevTf.before) {
    baselineRecipe = normalizarRecetaSabor(prevTf.before);
  } else {
    baselineRecipe = obtenerRecetaActualParaSabor(meta);
  }

  const stats = typeof calcularAnalisisShot === 'function'
    ? calcularAnalisisShot(log, dosis)
    : { peakPVal: log.maxP || 0, avgTVal: 0, maxW: log.maxW || 0 };
  const beanObj = obtenerGranoActivoParaSabor(meta);
  const beanExt = (beanObj && typeof obtenerMetaExtendidaGrano === 'function')
    ? obtenerMetaExtendidaGrano(beanObj, dosis, beanObj.initGrams)
    : {};

  const shownDur = (log.contactTime > 0) ? log.contactTime : Number(log.duration || 0);
  const espDiag = {
    hasAdvice: Boolean(meta && meta.espHasAdvice),
    grindDelta: Number((meta && meta.espGrindDelta) || 0),
    prevGrind: (meta && meta.espPrevGrind !== undefined) ? Number(meta.espPrevGrind) : baselineRecipe.grind,
    grindReason: (meta && meta.espGrindReason) || ''
  };

  const plan = calcularAjustePorSabor(taste, {
    recipe: baselineRecipe,
    telemetry: {
      dur: shownDur,
      expTime: Number((meta && meta.expTime) || baselineRecipe.expTime || 30),
      peakP: Number(stats.peakPVal || log.maxP || 0),
      avgTemp: Number(stats.avgTVal || 0),
      targetTemp: Number((meta && meta.target) || baselineRecipe.temp || 93),
      dosis,
      peso: Number(stats.maxW || 0)
    },
    beanMeta: {
      name: (meta && meta.bean) || (beanObj && beanObj.name) || '',
      roastLevel: beanExt.roastLevel || (meta && meta.beanExt && meta.beanExt.roastLevel) || ''
    },
    espDiag
  });

  const syncRes = await aplicarRecetaSaborEnHardware(plan.nextRecipe, meta);
  const syncStatusText = construirTextoEstadoSyncSabor(syncRes, false, taste);

  const tasteFeedback = {
    taste,
    headline: plan.headline,
    reason: plan.reason,
    changes: plan.changes,
    grindAdvice: plan.grindAdvice,
    before: baselineRecipe,
    after: plan.nextRecipe,
    reverted: false,
    syncStatusText,
    ratedAt: new Date().toISOString()
  };

  const updatedMeta = guardarTasteFeedbackEnShot(idx, meta, tasteFeedback);
  renderizarPanelSaborModal({
    mode: typeof chartModalMode !== 'undefined' ? chartModalMode : 'post_shot',
    log,
    meta: updatedMeta,
    diag: updatedMeta.diag || null
  });

  const badge = document.getElementById('chartPhaseBadge');
  if (badge) {
    badge.hidden = false;
    badge.className = 'phase-badge ' + (taste === 'balanced' ? 'is-good' : 'is-adjust');
    badge.textContent = taste === 'sour' ? '🍋 AJUSTADO vs ACIDEZ' : (taste === 'bitter' ? '🪵 AJUSTADO vs AMARGOR' : '⚖️ RECETA BALANCEADA');
  }

  if (typeof mostrarToast === 'function') {
    const msg = taste === 'balanced'
      ? '⚖️ Receta balanceada guardada ✔'
      : `🎯 Ajuste aplicado (${plan.changes.length} cambio${plan.changes.length === 1 ? '' : 's'}) ✔`;
    mostrarToast(msg, taste === 'balanced' ? '#10b981' : '#f59e0b', 3200);
  }
}

async function deshacerAjusteSaborShot() {
  if (typeof pausarAutoCierreChart === 'function') pausarAutoCierreChart();
  const { idx, log, meta } = obtenerContextoShotActivoParaSabor();
  const tf = meta && meta.tasteFeedback;
  if (!tf || tf.reverted || !tf.before) return;

  const syncRes = await aplicarRecetaSaborEnHardware(tf.before, meta);
  const nextTf = {
    ...tf,
    reverted: true,
    syncStatusText: construirTextoEstadoSyncSabor(syncRes, true, tf.taste)
  };
  const updatedMeta = guardarTasteFeedbackEnShot(idx, meta, nextTf);
  renderizarPanelSaborModal({
    mode: typeof chartModalMode !== 'undefined' ? chartModalMode : 'history',
    log,
    meta: updatedMeta,
    diag: updatedMeta.diag || null
  });
  if (typeof mostrarToast === 'function') {
    mostrarToast('↩ Ajuste de sabor revertido', '#94a3b8', 2500);
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    calcularMicrasDf54Js,
    normalizarRecetaSabor,
    calcularAjustePorSabor
  };
}
