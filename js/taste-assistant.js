// ==========================================
// ASISTENTE DE SABOR V3 (PRESIÓN FIJA 9.0b / OPV 9.5b + CONVERGENCIA MULTI-SHOT)
// ==========================================

const TASTE_FIXED_PRESSURE_BAR = 9.0;
const TASTE_FIXED_OPV_BAR = 9.5;

function clampTasteNum(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function roundTaste1(val) {
  return Math.round(Number(val) * 10) / 10;
}

function fmtTasteComma(val) {
  return Number(val).toFixed(1).replace('.', ',');
}

function normalizarClaveSabor(taste) {
  if (taste === 'sour') return 'sour_high';
  if (taste === 'bitter') return 'bitter_high';
  if (['sour_high', 'sour_low', 'chan_mixed', 'balanced', 'bitter_low', 'bitter_high'].includes(taste)) {
    return taste;
  }
  return 'balanced';
}

function esSaborAcido(t) {
  return t === 'sour_high' || t === 'sour_low' || t === 'sour';
}

function esSaborAmargo(t) {
  return t === 'bitter_high' || t === 'bitter_low' || t === 'bitter';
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
    return { minT: 91, maxT: 97 };
  }
  if (/oscuro|dark|french|italian/.test(roast)) {
    return { minT: 86, maxT: 93 };
  }
  return { minT: 89, maxT: 96 };
}

function normalizarRecetaSabor(raw) {
  const r = raw || {};
  const bMaxP = clampTasteNum(roundTaste1(r.bMaxP ?? TASTE_FIXED_PRESSURE_BAR), 4.0, TASTE_FIXED_OPV_BAR);
  return {
    temp: clampTasteNum(Math.round(Number(r.temp ?? 93)), 80, 105),
    ratio: clampTasteNum(roundTaste1(r.ratio ?? 2.0), 1.0, 4.0),
    pre: clampTasteNum(Math.round(Number(r.pre ?? 3)), 0, 15),
    pausa: clampTasteNum(Math.round(Number(r.pausa ?? 3)), 0, 15),
    bPreM: Number(r.bPreM) === 1 ? 1 : 0,
    bPreP: clampTasteNum(roundTaste1(r.bPreP ?? 3.0), 1.0, 9.0),
    bMaxP,
    pLim: clampTasteNum(roundTaste1(r.pLim ?? TASTE_FIXED_OPV_BAR), 3.0, 15.0),
    b1Drop: (r.b1Drop === undefined ? 1 : (Number(r.b1Drop) !== 0 ? 1 : 0)),
    bTailP: clampTasteNum(roundTaste1(r.bTailP ?? TASTE_FIXED_PRESSURE_BAR), 2.0, bMaxP),
    bTailG: clampTasteNum(Math.round(Number(r.bTailG ?? 0) * 2) / 2, 0, 30),
    bFlowL: clampTasteNum(roundTaste1(r.bFlowL ?? 0.0), 0.0, 5.0),
    grind: clampTasteNum(roundTaste1(r.grind ?? 2.5), 0.0, 9.0),
    expTime: clampTasteNum(Math.round(Number(r.expTime ?? 30)), 10, 90)
  };
}

function analizarFisicaShotParaSabor(log, stats, meta, fallbackTargetTemp) {
  const temps = (log && Array.isArray(log.temp)) ? log.temp.filter((t) => Number(t) > 20) : [];
  const targetT = Number((meta && meta.target) || fallbackTargetTemp || 93);
  const earlyWindow = temps.slice(0, 20);
  const minFromLog = earlyWindow.length ? Math.min(...earlyWindow) : targetT;
  const minFromEsp = (meta && Number(meta.sMinT) > 20) ? Number(meta.sMinT) : minFromLog;
  const minStartT = Math.min(minFromLog, minFromEsp);
  const startTempDrop = (earlyWindow.length || (meta && Number(meta.sMinT) > 20))
    ? roundTaste1(Math.max(0, targetT - minStartT))
    : 0;

  let firstDropSec = (meta && Number(meta.sDropS) > 0.1) ? roundTaste1(Number(meta.sDropS)) : null;
  let firstDropMayLag = Boolean(stats && stats.firstDropMayLag);
  if (firstDropSec === null && stats && stats.firstDropSec !== null && stats.firstDropSec !== undefined) {
    firstDropSec = roundTaste1(Number(stats.firstDropSec));
  } else if (firstDropSec === null && log && Array.isArray(log.weight)) {
    let idxDrop = -1;
    for (let i = 2; i < log.weight.length; i++) {
      const w = Number(log.weight[i] || 0);
      if (w >= 0.2) { idxDrop = i; break; }
      if (w >= 0.1 && i + 1 < log.weight.length && Number(log.weight[i + 1] || 0) >= 0.1) { idxDrop = i; break; }
    }
    if (idxDrop >= 0) {
      firstDropSec = roundTaste1(idxDrop * 0.5);
      const prevW = idxDrop > 0 ? Number(log.weight[idxDrop - 1] || 0) : 0;
      const atW = Number(log.weight[idxDrop] || 0);
      const nextW = idxDrop + 1 < log.weight.length ? Number(log.weight[idxDrop + 1] || 0) : atW;
      const next2W = idxDrop + 2 < log.weight.length ? Number(log.weight[idxDrop + 2] || 0) : nextW;
      firstDropMayLag = ((atW - prevW) >= 0.5) || ((nextW - atW) >= 1.2) || ((next2W - nextW) >= 1.2);
    }
  }

  const avgP = Number((stats && (stats.avgPMain || stats.avgPVal)) || 0);
  const avgFlow = Number((stats && stats.avgFlow) || 0);
  const peakFlow = Number((stats && stats.peakFlow) || 0);

  const puckResistance = (avgP >= 2.0 && avgFlow >= 0.25)
    ? roundTaste1(avgP / (avgFlow * avgFlow))
    : null;
  const flowSpikeRatio = (avgFlow >= 0.25 && peakFlow > 0)
    ? roundTaste1(peakFlow / avgFlow)
    : 1.0;

  return {
    startTempDrop,
    coldStart: startTempDrop >= 1.5,
    firstDropSec,
    firstDropMayLag,
    puckResistance,
    flowSpikeRatio,
    flowSurge: flowSpikeRatio >= 1.85
  };
}

function obtenerHistorialSaborGrano(beanName, currentIdx) {
  if (typeof globalHistory === 'undefined' || !Array.isArray(globalHistory)) return [];
  const targetBean = String(beanName || '').trim().toLowerCase();
  const out = [];
  globalHistory.forEach((item, idx) => {
    if (!item || item.isSteam || idx === currentIdx) return;
    const m = (typeof metaPorShot !== 'undefined' && metaPorShot[idx]) ? metaPorShot[idx] : item.savedMeta;
    if (!m || !m.tasteFeedback || m.tasteFeedback.reverted) return;
    const itemBean = String(m.bean || item.bean || '').trim().toLowerCase();
    if (targetBean && itemBean && itemBean !== targetBean) return;
    out.push({
      taste: normalizarClaveSabor(m.tasteFeedback.taste),
      recipe: normalizarRecetaSabor(m.tasteFeedback.before || m)
    });
  });
  return out;
}

function buscarConvergenciaMultiShot(taste, currentRecipe, beanHistory) {
  if (!Array.isArray(beanHistory) || beanHistory.length === 0) return null;
  const isSourNow = esSaborAcido(taste);
  const isBitterNow = esSaborAmargo(taste);
  if (!isSourNow && !isBitterNow) return null;

  // Busca el último shot con el sabor opuesto para interpolar (bisección) sin pasarse de largo
  const opposite = beanHistory.find((entry) => (isSourNow ? esSaborAmargo(entry.taste) : esSaborAcido(entry.taste)));
  if (!opposite || !opposite.recipe) return null;

  const oppR = normalizarRecetaSabor(opposite.recipe);
  const curR = normalizarRecetaSabor(currentRecipe);

  // Ponderación suave: si uno fue leve ("low") y el otro fuerte ("high"), acércate más al leve
  const curMild = (taste === 'sour_low' || taste === 'bitter_low');
  const oppMild = (opposite.taste === 'sour_low' || opposite.taste === 'bitter_low');
  let wCur = 0.5;
  if (curMild && !oppMild) wCur = 0.65;
  else if (!curMild && oppMild) wCur = 0.35;

  const lerp = (a, b) => a * wCur + b * (1 - wCur);
  return {
    oppTaste: opposite.taste,
    oppRecipe: oppR,
    midTemp: Math.round(lerp(curR.temp, oppR.temp)),
    midRatio: roundTaste1(lerp(curR.ratio, oppR.ratio)),
    midPre: Math.round(lerp(curR.pre, oppR.pre)),
    midPausa: Math.round(lerp(curR.pausa, oppR.pausa)),
    midExpTime: Math.round(lerp(curR.expTime, oppR.expTime)),
    midGrind: roundTaste1(lerp(curR.grind, oppR.grind))
  };
}

function evaluarConsejoAguaPorSabor(taste, waterChem) {
  if (!waterChem || typeof waterChem.actualKh !== 'number') return '';
  const kh = Math.round(waterChem.actualKh);
  if (esSaborAcido(taste) && kh < 38) {
    return `Tu agua actual tiene KH bajo (${kh} ppm); subir a ~45–50 ppm con Gotario A suaviza la acidez filosa.`;
  }
  if (esSaborAmargo(taste) && kh > 65) {
    return `Tu agua tiene KH alto (${kh} ppm); bajar hacia ~40–45 ppm devuelve dulzor y claridad.`;
  }
  return '';
}

function calcularAjustePorSabor(rawTaste, ctx) {
  const taste = normalizarClaveSabor(rawTaste);
  const recipe = normalizarRecetaSabor(ctx && ctx.recipe);
  const tel = (ctx && ctx.telemetry) || {};
  const beanMeta = (ctx && ctx.beanMeta) || {};
  const espDiag = (ctx && ctx.espDiag) || {};
  const physics = (ctx && ctx.physics) || {
    startTempDrop: Number(tel.startTempDrop || 0),
    coldStart: Number(tel.startTempDrop || 0) >= 1.5,
    firstDropSec: tel.firstDropSec !== undefined ? tel.firstDropSec : null,
    puckResistance: null,
    flowSpikeRatio: 1.0,
    flowSurge: false
  };
  const beanHistory = (ctx && ctx.beanHistory) || [];
  const waterChem = (ctx && ctx.waterChem) || null;

  const dur = Number(tel.dur || 0);
  const expTime = Number(tel.expTime || recipe.expTime || 30);
  const peakP = Number(tel.peakP || 0);
  const avgTemp = Number(tel.avgTemp || 0);
  const targetTemp = Number(tel.targetTemp || recipe.temp || 93);
  const firstDropSec = (physics.firstDropSec !== null && physics.firstDropSec !== undefined)
    ? Number(physics.firstDropSec)
    : null;
  const { minT, maxT } = obtenerLimitesTempPorTueste(beanMeta);

  // Política fija solicitada: presión principal siempre en 9.0 bar y tope OPV digital en 9.5 bar
  const next = {
    ...recipe,
    bMaxP: TASTE_FIXED_PRESSURE_BAR,
    pLim: TASTE_FIXED_OPV_BAR,
    bTailG: 0,
    bTailP: TASTE_FIXED_PRESSURE_BAR,
    bFlowL: 0
  };
  const changes = [];
  const espGrindDelta = Number(espDiag.grindDelta || 0);
  const espAdjustedGrind = Boolean(espDiag.hasAdvice && Math.abs(espGrindDelta) >= 0.05);
  const brewedGrind = clampTasteNum(roundTaste1(
    (espDiag.brewGrind !== undefined && espDiag.brewGrind !== null)
      ? espDiag.brewGrind
      : (espAdjustedGrind && espDiag.prevGrind !== undefined ? espDiag.prevGrind : recipe.grind)
  ), 0.0, 9.0);
  next.grind = brewedGrind;

  let headline = '';
  let reason = '';
  let usedBisection = false;
  let grindAdvice = {
    action: 'keep',
    from: brewedGrind,
    to: brewedGrind,
    delta: 0,
    microns: 0,
    alreadyAppliedByEsp: false,
    note: `Mantén la molienda DF54 en ${fmtTasteComma(brewedGrind)} (extracción fija 9,0b · OPV 9,5b).`
  };

  if (taste === 'balanced') {
    if (dur >= 16 && dur <= 50 && Math.abs(dur - recipe.expTime) >= 1.5) {
      next.expTime = clampTasteNum(Math.round(dur), 15, 55);
      changes.push({ key: 'expTime', label: 'Tiempo Meta', from: `${recipe.expTime}s`, to: `${next.expTime}s`, autoApplied: true });
    }
    if (Math.abs(next.bMaxP - recipe.bMaxP) >= 0.05) {
      changes.push({ key: 'bMaxP', label: 'Presión Fija', from: `${recipe.bMaxP.toFixed(1)}b`, to: `${next.bMaxP.toFixed(1)}b`, autoApplied: true });
    }
    if (Math.abs(next.pLim - recipe.pLim) >= 0.05) {
      changes.push({ key: 'pLim', label: 'OPV Digital', from: `${recipe.pLim.toFixed(1)}b`, to: `${next.pLim.toFixed(1)}b`, autoApplied: true });
    }
    if (espAdjustedGrind && Math.abs(brewedGrind - recipe.grind) >= 0.05) {
      grindAdvice.note = `Shot balanceado tal como se extrajo: fijamos DF54 en ${fmtTasteComma(brewedGrind)} (anulando auto-ajuste previo a ${fmtTasteComma(recipe.grind)}).`;
    } else {
      grindAdvice.note = `Mantén DF54 en ${fmtTasteComma(brewedGrind)}. Receta dulce y equilibrada guardada a 9,0b (OPV 9,5b).`;
    }
    return {
      taste: 'balanced',
      headline: '⚖️ ¡Espresso balanceado! Receta fija a 9,0 bar',
      reason: 'Guardamos Temperatura, Ratio, Tiempo Meta, Pre-infusión, Bloom y DF54 exactos con presión principal fija en 9,0b y OPV en 9,5b.',
      nextRecipe: next,
      changes,
      grindAdvice,
      waterAdvice: '',
      physics,
      usedBisection: false
    };
  }

  const convergence = buscarConvergenciaMultiShot(taste, { ...recipe, grind: brewedGrind }, beanHistory);

  if (taste === 'chan_mixed') {
    // Ácido + Amargo simultáneo = canalización: hidratar mejor sin tocar presión de 9.0 bar ni afinar en vano
    next.b1Drop = 1;
    next.bPreM = 0;
    next.bPreP = 2.5;
    next.pre = clampTasteNum(recipe.pre + 2, 4, 10);
    next.pausa = clampTasteNum(recipe.pausa + 2, 2, 6);
    if (dur > 4 && dur < expTime - 2) {
      next.expTime = clampTasteNum(recipe.expTime + 2, 18, 55);
    }
    if (recipe.ratio > 2.2) {
      next.ratio = clampTasteNum(roundTaste1(recipe.ratio - 0.1), 1.6, 2.6);
    }

    grindAdvice = {
      action: 'keep',
      from: brewedGrind,
      to: brewedGrind,
      delta: 0,
      microns: 0,
      alreadyAppliedByEsp: false,
      note: `Mantén DF54 en ${fmtTasteComma(brewedGrind)} y mejora WDT/nivelado/tamp: ácido+amargo indica canalización.`
    };
    headline = '⚡ Ácido + Amargo → Hidratación suave a 9,0 bar';
    reason = 'Presión principal fija en 9,0b (OPV 9,5b). Alargamos pre-infusión suave (2,5b + 1ª gota) y pausa Bloom para saturar parejo la pastilla sin canalizar.';
  } else if (esSaborAcido(taste)) {
    const isSevere = (taste === 'sour_high');
    const trustFirstDrop = (firstDropSec !== null && !physics.firstDropMayLag);
    const fastPreDrop = (firstDropSec !== null && firstDropSec > 0.5 && firstDropSec < 3.0);
    const slowPreDrop = (trustFirstDrop && firstDropSec >= 10.5);
    const isChannelingFast = (dur > 4 && dur < expTime - 4 && peakP < 5.5) || Boolean(physics.flowSurge && dur < expTime - 1) || (fastPreDrop && dur < expTime - 2);
    const isFast = (dur > 4 && dur < expTime - 2.0 && !isChannelingFast);
    const isSlowOrOnTime = !isChannelingFast && !isFast;
    const coldAvg = (avgTemp > 20 && avgTemp < targetTemp - 1.2);
    const coldSag = Boolean(physics.coldStart);

    // 1. Temperatura (prioridad sabor > curva térmica: nunca subir +2°C por caída normal del thermoblock)
    const tempStep = isSlowOrOnTime ? 1 : ((isSevere && recipe.temp <= minT) ? 1 : 0);
    let candTemp = clampTasteNum(recipe.temp + tempStep, minT, maxT);

    // 2. Ratio BBW
    let candRatio = recipe.ratio;
    if (isSlowOrOnTime) {
      candRatio = clampTasteNum(roundTaste1(recipe.ratio + (isSevere ? 0.2 : 0.1)), 1.5, 2.7);
    } else if (isFast && recipe.ratio < 2.2) {
      candRatio = clampTasteNum(roundTaste1(recipe.ratio + 0.1), 1.5, 2.4);
    }

    // 3. Pre-infusión, Pausa Bloom y Tiempo Meta (presión siempre 9.0b)
    let candPre = slowPreDrop
      ? clampTasteNum(recipe.pre, 2, 8)
      : clampTasteNum(recipe.pre + (isSevere ? 2 : 1), 2, 10);
    let candPausa = clampTasteNum(recipe.pausa + 1, 1, 6);
    let candExpTime = clampTasteNum(recipe.expTime + (isSevere ? 3 : 2), 18, 55);
    let candGrind = brewedGrind;

    if (isChannelingFast || isFast) {
      const step = (brewedGrind >= 1.2 && ((expTime - dur) >= 4.0 || isSevere)) ? 0.2 : 0.1;
      candGrind = clampTasteNum(roundTaste1(brewedGrind - step), 0.0, 9.0);
    }

    // Convergencia multi-shot (punto medio Ácido ↔ Amargo)
    if (convergence && isSlowOrOnTime) {
      if (convergence.midTemp !== recipe.temp) {
        candTemp = clampTasteNum(convergence.midTemp, minT, maxT);
        usedBisection = true;
      }
      if (Math.abs(convergence.midRatio - recipe.ratio) >= 0.05) {
        candRatio = clampTasteNum(convergence.midRatio, 1.5, 2.7);
        usedBisection = true;
      }
      if (convergence.midPre !== recipe.pre) {
        candPre = clampTasteNum(convergence.midPre, 1, 10);
        usedBisection = true;
      }
      if (convergence.midPausa !== recipe.pausa) {
        candPausa = clampTasteNum(convergence.midPausa, 0, 6);
        usedBisection = true;
      }
      if (convergence.midExpTime !== recipe.expTime) {
        candExpTime = clampTasteNum(convergence.midExpTime, 18, 55);
        usedBisection = true;
      }
      if (Math.abs(convergence.midGrind - brewedGrind) >= 0.05) {
        candGrind = clampTasteNum(convergence.midGrind, 0.0, 9.0);
        usedBisection = true;
      }
    }

    next.temp = candTemp;
    next.ratio = candRatio;
    next.b1Drop = 1;
    next.bPreM = 0;
    next.pre = candPre;
    next.pausa = candPausa;
    next.expTime = candExpTime;
    next.grind = candGrind;
    if (isSlowOrOnTime && recipe.bPreP < 3.5) {
      next.bPreP = clampTasteNum(roundTaste1(recipe.bPreP + 0.5), 2.0, 3.5);
    } else if (isChannelingFast) {
      next.bPreP = 2.5;
    }

    const grindDiff = roundTaste1(candGrind - brewedGrind);
    const tempChanged = (candTemp !== recipe.temp);
    if (Math.abs(grindDiff) >= 0.05) {
      const um = calcularMicrasDf54Js(brewedGrind, candGrind);
      grindAdvice = {
        action: grindDiff < 0 ? 'finer' : 'coarser',
        from: brewedGrind,
        to: candGrind,
        delta: grindDiff,
        microns: um,
        alreadyAppliedByEsp: false,
        note: `Gira manualmente el dial del DF54 de ${fmtTasteComma(brewedGrind)} a ${fmtTasteComma(candGrind)} (${grindDiff > 0 ? '+' : ''}${fmtTasteComma(grindDiff)} / ${um > 0 ? '+' : ''}${um}µm)${isChannelingFast ? ' y mejora WDT/tamp.' : '.'}`
      };
    } else {
      grindAdvice = {
        action: 'keep',
        from: brewedGrind,
        to: brewedGrind,
        delta: 0,
        microns: 0,
        alreadyAppliedByEsp: false,
        note: `Mantén DF54 en ${fmtTasteComma(brewedGrind)}: el tiempo (${dur.toFixed(1)}s) ya está en rango; subimos extracción con ${tempChanged ? 'Pre-infusión, Ratio y Temp (+1°C)' : 'Pre-infusión y Ratio'} a 9,0b.`
      };
    }

    const thermalTip = (coldSag || coldAvg)
      ? ` La caída térmica (${coldSag ? `inicio -${physics.startTempDrop.toFixed(1)}°C` : `prom ${avgTemp.toFixed(1)}°C vs ${targetTemp}°C`}) es normal en thermoblock: no subimos °C extra para evitar amargor; haz pre-flush de 4s para templar el grupo.`
      : '';
    if (usedBisection) {
      headline = '🎯 Convergencia multi-shot (punto medio Ácido ↔ Amargo)';
      reason = 'Interpolamos Temperatura, Ratio, Pre-infusión, Pausa y Tiempo Meta con tu shot amargo previo para caer en el punto dulce a 9,0b (OPV 9,5b).';
    } else if (isChannelingFast) {
      headline = '🍋 Ácido por flujo rápido / canalización (9,0b fijo)';
      reason = `Salió rápido (${dur.toFixed(1)}s${firstDropSec !== null ? ` · 1ª gota ${firstDropSec.toFixed(1)}s` : ''} | Pico ${peakP.toFixed(1)}b). Priorizamos pre-infusión suave + 1ª gota y afinar DF54${tempChanged ? ' (+1°C suave)' : ' sin subir °C para evitar amargor'}.${thermalTip}`;
    } else if (isFast) {
      headline = isSevere ? '🍋 Muy ácido por sub-extracción rápida' : '🍊 Algo ácido por flujo rápido';
      reason = `Terminó antes de la meta (${dur.toFixed(1)}s vs ${expTime}s). Priorizamos afinar DF54, Tiempo Meta y Pre-infusión${tempChanged ? ' (+1°C suave)' : ' sin subir °C'} manteniendo 9,0b (OPV 9,5b).${thermalTip}`;
    } else {
      headline = isSevere
        ? '🍋 Muy ácido con tiempo en rango → Pre-infusión, Ratio y ajuste suave'
        : '🍊 Algo ácido con tiempo en rango → Ajuste fino hacia dulzor';
      reason = `Tiempo (${dur.toFixed(1)}s) y presión (${peakP.toFixed(1)}b) estables. Priorizamos Pre-infusión/Bloom y Ratio${tempChanged ? ` con solo +${candTemp - recipe.temp}°C` : ' manteniendo °C'} a 9,0b constantes para buscar dulzor sin irnos a amargo.${thermalTip}`;
    }
  } else if (esSaborAmargo(taste)) {
    const isSevere = (taste === 'bitter_high');
    const trustFirstDrop = (firstDropSec !== null && !physics.firstDropMayLag);
    const isSlowOrHighP = (dur > expTime + 2.0 || peakP >= 9.4 || (trustFirstDrop && firstDropSec >= 11.0));
    const coldAvg = (avgTemp > 20 && avgTemp < targetTemp - 1.5);

    // Prioridad sabor > curva térmica: nunca bloquear el recorte de °C en un shot amargo
    const tempStep = isSevere ? ((recipe.temp - minT >= 2) ? 2 : 1) : 1;
    let candTemp = clampTasteNum(recipe.temp - tempStep, minT, maxT);

    const ratioStep = isSlowOrHighP ? 0.1 : (isSevere ? 0.2 : 0.1);
    let candRatio = clampTasteNum(roundTaste1(recipe.ratio - ratioStep), 1.5, 2.7);
    let candPre = clampTasteNum(recipe.pre - (isSevere ? 2 : 1), 1, 8);
    let candPausa = clampTasteNum(recipe.pausa - (isSevere ? 2 : 1), 0, 6);
    let candExpTime = clampTasteNum(recipe.expTime - (isSevere ? 4 : 2), 18, 55);
    let candGrind = brewedGrind;

    if (isSlowOrHighP) {
      const step = (dur - expTime >= 4.0 || isSevere) ? 0.2 : 0.1;
      candGrind = clampTasteNum(roundTaste1(brewedGrind + step), 0.0, 9.0);
    }

    if (convergence && !isSlowOrHighP) {
      if (convergence.midTemp !== recipe.temp) {
        candTemp = clampTasteNum(convergence.midTemp, minT, maxT);
        usedBisection = true;
      }
      if (Math.abs(convergence.midRatio - recipe.ratio) >= 0.05) {
        candRatio = clampTasteNum(convergence.midRatio, 1.5, 2.7);
        usedBisection = true;
      }
      if (convergence.midPre !== recipe.pre) {
        candPre = clampTasteNum(convergence.midPre, 1, 10);
        usedBisection = true;
      }
      if (convergence.midPausa !== recipe.pausa) {
        candPausa = clampTasteNum(convergence.midPausa, 0, 6);
        usedBisection = true;
      }
      if (convergence.midExpTime !== recipe.expTime) {
        candExpTime = clampTasteNum(convergence.midExpTime, 18, 55);
        usedBisection = true;
      }
      if (Math.abs(convergence.midGrind - brewedGrind) >= 0.05) {
        candGrind = clampTasteNum(convergence.midGrind, 0.0, 9.0);
        usedBisection = true;
      }
    }

    next.temp = candTemp;
    next.ratio = candRatio;
    next.pre = candPre;
    next.pausa = candPausa;
    next.expTime = candExpTime;
    next.grind = candGrind;

    const grindDiff = roundTaste1(candGrind - brewedGrind);
    if (Math.abs(grindDiff) >= 0.05) {
      const um = calcularMicrasDf54Js(brewedGrind, candGrind);
      grindAdvice = {
        action: grindDiff > 0 ? 'coarser' : 'finer',
        from: brewedGrind,
        to: candGrind,
        delta: grindDiff,
        microns: um,
        alreadyAppliedByEsp: false,
        note: `Gira manualmente el dial del DF54 de ${fmtTasteComma(brewedGrind)} a ${fmtTasteComma(candGrind)} (${grindDiff > 0 ? '+' : ''}${fmtTasteComma(grindDiff)} / ${um > 0 ? '+' : ''}${um}µm).`
      };
    } else {
      grindAdvice = {
        action: 'keep',
        from: brewedGrind,
        to: brewedGrind,
        delta: 0,
        microns: 0,
        alreadyAppliedByEsp: false,
        note: `Mantén DF54 en ${fmtTasteComma(brewedGrind)}: recortamos Temperatura, Ratio, Pre-infusión y Tiempo Meta manteniendo 9,0b (OPV 9,5b).`
      };
    }

    if (usedBisection) {
      headline = '🎯 Convergencia multi-shot (punto medio Amargo ↔ Ácido)';
      reason = 'Interpolamos Temperatura, Ratio, Pre-infusión, Pausa y Tiempo Meta con tu shot ácido previo manteniendo 9,0b (OPV 9,5b).';
    } else {
      const curveOverrideNote = coldAvg ? ` (Priorizamos sabor: bajamos °C aunque el promedio térmico estuvo en ${avgTemp.toFixed(1)}°C vs ${targetTemp}°C.)` : '';
      headline = isSlowOrHighP
        ? '🪵 Amargo por sobre-extracción lenta (9,0b fijo)'
        : (isSevere ? '🪵 Muy amargo → Recorte de Temp, Pre-infusión y Ratio' : '🍫 Algo amargo → Ajuste fino de cola y temperatura');
      reason = (isSlowOrHighP
        ? `Extracción lenta (${dur.toFixed(1)}s vs ${expTime}s | Pico ${peakP.toFixed(1)}b). Bajamos Temperatura, acortamos Pre-infusión/Ratio/Meta y engrosamos DF54 a 9,0b constantes.`
        : `Tiempo en rango (${dur.toFixed(1)}s). Bajamos Temperatura, acortamos Ratio, Pre-infusión y Tiempo Meta manteniendo 9,0b (OPV 9,5b) para limpiar la astringencia.`) + curveOverrideNote;
    }
  }

  if (next.temp !== recipe.temp) {
    changes.push({ key: 'temp', label: 'Temperatura', from: `${recipe.temp}°C`, to: `${next.temp}°C`, autoApplied: true });
  }
  if (Math.abs(next.ratio - recipe.ratio) >= 0.05) {
    changes.push({ key: 'ratio', label: 'Ratio BBW', from: `1:${recipe.ratio.toFixed(1)}`, to: `1:${next.ratio.toFixed(1)}`, autoApplied: true });
  }
  if (next.expTime !== recipe.expTime) {
    changes.push({ key: 'expTime', label: 'Tiempo Meta', from: `${recipe.expTime}s`, to: `${next.expTime}s`, autoApplied: true });
  }
  if (next.pre !== recipe.pre) {
    changes.push({ key: 'pre', label: 'Pre-infusión', from: `${recipe.pre}s`, to: `${next.pre}s`, autoApplied: true });
  }
  if (next.pausa !== recipe.pausa) {
    changes.push({ key: 'pausa', label: 'Pausa Bloom', from: `${recipe.pausa}s`, to: `${next.pausa}s`, autoApplied: true });
  }
  if (next.b1Drop !== recipe.b1Drop) {
    changes.push({ key: 'b1Drop', label: 'Pre-inf 1ª Gota', from: recipe.b1Drop ? 'ON' : 'OFF', to: next.b1Drop ? 'ON' : 'OFF', autoApplied: true });
  }
  if (Math.abs(next.bPreP - recipe.bPreP) >= 0.05) {
    changes.push({ key: 'bPreP', label: 'Pres. Pre-inf', from: `${recipe.bPreP.toFixed(1)}b`, to: `${next.bPreP.toFixed(1)}b`, autoApplied: true });
  }
  if (Math.abs(next.bMaxP - recipe.bMaxP) >= 0.05) {
    changes.push({ key: 'bMaxP', label: 'Presión Fija', from: `${recipe.bMaxP.toFixed(1)}b`, to: `${next.bMaxP.toFixed(1)}b`, autoApplied: true });
  }
  if (Math.abs(next.pLim - recipe.pLim) >= 0.05) {
    changes.push({ key: 'pLim', label: 'OPV Digital', from: `${recipe.pLim.toFixed(1)}b`, to: `${next.pLim.toFixed(1)}b`, autoApplied: true });
  }
  if (Math.abs(next.grind - brewedGrind) >= 0.05) {
    changes.push({ key: 'grind', label: 'DF54 (Manual)', from: fmtTasteComma(brewedGrind), to: fmtTasteComma(next.grind), autoApplied: false });
  }

  return {
    taste,
    headline,
    reason,
    nextRecipe: next,
    changes,
    grindAdvice,
    waterAdvice: evaluarConsejoAguaPorSabor(taste, waterChem),
    physics,
    usedBisection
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
    bMaxP: m.bMaxP ?? ls.bMaxP ?? prof.bMaxP ?? pc.bMaxP ?? TASTE_FIXED_PRESSURE_BAR,
    pLim: m.pLim ?? ls.pLim ?? pc.pLim ?? TASTE_FIXED_OPV_BAR,
    b1Drop: m.b1Drop ?? ls.b1Drop ?? prof.b1Drop ?? pc.b1Drop ?? 1,
    bTailP: m.bTailP ?? ls.bTailP ?? prof.bTailP ?? pc.bTailP ?? TASTE_FIXED_PRESSURE_BAR,
    bTailG: m.bTailG ?? ls.bTailG ?? prof.bTailG ?? pc.bTailG ?? 0.0,
    bFlowL: m.bFlowL ?? ls.bFlowL ?? prof.bFlowL ?? pc.bFlowL ?? 0.0,
    grind: m.brewGrind ?? m.grind ?? ls.grind ?? prof.grind ?? 2.5,
    expTime: m.expTime ?? ls.expTime ?? prof.expTime ?? 30
  });
}

async function aplicarRecetaSaborEnHardware(recipe, targetMeta, tasteOpt = null) {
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
    pressureCfg.pLim = norm.pLim;
    pressureCfg.b1Drop = norm.b1Drop;
    pressureCfg.bTailP = norm.bTailP;
    pressureCfg.bTailG = norm.bTailG;
    pressureCfg.bFlowL = norm.bFlowL;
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
      b1Drop: norm.b1Drop,
      bTailP: norm.bTailP.toFixed(1),
      bTailG: norm.bTailG.toFixed(1),
      bFlowL: norm.bFlowL.toFixed(1),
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
      expTime: norm.expTime,
      bPreM: norm.bPreM,
      bPreP: norm.bPreP,
      bMaxP: norm.bMaxP,
      pLim: norm.pLim,
      b1Drop: norm.b1Drop,
      bTailP: norm.bTailP,
      bTailG: norm.bTailG,
      bFlowL: norm.bFlowL,
      grind: norm.grind,
      prevGrind: norm.grind,
      recGrind: norm.grind,
      grindDelta: 0,
      grindUm: 0,
      grindReason: 'OK',
      hasAdvice: 0
    });
  }

  const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = val; };
  setVal('wPre', norm.pre);
  setVal('wPausa', norm.pausa);
  setVal('wExp', norm.expTime);
  setVal('wRatio', norm.ratio.toFixed(1));
  setVal('wGrind', norm.grind.toFixed(1));
  setVal('wBbwPreP', norm.bPreP.toFixed(1));
  setVal('wBbwMaxP', norm.bMaxP.toFixed(1));
  setVal('maqPresLim', norm.pLim.toFixed(1));
  setVal('wBbwTailP', norm.bTailP.toFixed(1));
  setVal('wBbwTailG', Math.round(norm.bTailG));
  setVal('wBbwFlowL', norm.bFlowL.toFixed(1));
  const useRatioChk = document.getElementById('wUseRatio');
  if (useRatioChk) useRatioChk.checked = true;
  const fdChk = document.getElementById('wBbwFirstDrop');
  if (fdChk) fdChk.checked = (norm.b1Drop === 1);
  if (typeof actualizarResumenPresionBbw === 'function') actualizarResumenPresionBbw();
  if (typeof actualizarPreviewRatioBbw === 'function') actualizarPreviewRatioBbw();
  if (typeof aplicarEstadoModoVisual === 'function' && typeof isModoBbwActivo === 'function') {
    aplicarEstadoModoVisual(isModoBbwActivo());
  }

  const valGrindEl = document.getElementById('valGrindCard');
  if (valGrindEl) valGrindEl.innerText = fmtTasteComma(norm.grind);
  if (typeof actualizarUiMoliendaGlobal === 'function') {
    actualizarUiMoliendaGlobal();
  }

  const fetchWithTimeout = (url) => {
    const ctrl = new AbortController();
    const tid = setTimeout(() => ctrl.abort(), 3000);
    return fetch(url, { signal: ctrl.signal }).finally(() => clearTimeout(tid));
  };

  if (typeof state === 'undefined' || !state.stm) {
    osterJobs.push(fetchWithTimeout(`http://192.168.1.189/setTemp?val=${norm.temp}`));
  }
  const q = `extMode=1&pre=${norm.pre}&pausa=${norm.pausa}&expTime=${norm.expTime}&tRatio=${norm.ratio.toFixed(1)}&useRatio=1&bPreM=${norm.bPreM}&bPreP=${norm.bPreP.toFixed(1)}&bMaxP=${norm.bMaxP.toFixed(1)}&pLim=${norm.pLim.toFixed(1)}&b1Drop=${norm.b1Drop}&bTailP=${norm.bTailP.toFixed(1)}&bTailG=${norm.bTailG.toFixed(1)}&bFlowL=${norm.bFlowL.toFixed(1)}&grind=${norm.grind.toFixed(1)}`;
  osterJobs.push(fetchWithTimeout(`http://192.168.1.189/setSettings?${q}`));

  let tasteSyncPromise = Promise.resolve(false);
  if (tasteOpt && tasteOpt.taste) {
    const tq = new URLSearchParams({
      taste: String(tasteOpt.taste),
      shotId: String(tasteOpt.shotId || 0),
      bean: String(tasteOpt.bean || '')
    }).toString();
    tasteSyncPromise = fetchWithTimeout(`http://192.168.1.189/setTaste?${tq}`)
      .then((r) => Boolean(r && r.ok))
      .catch(() => false);
  }

  try {
    const [results] = await Promise.all([Promise.all(osterJobs), tasteSyncPromise]);
    osterOk = results.every((r) => r && r.ok);
  } catch {
    osterOk = false;
  }

  const activeBean = obtenerGranoActivoParaSabor(targetMeta);
  if (activeBean && activeBean.id !== undefined) {
    activeBean.targetRatio = norm.ratio;
    activeBean.targetTemp = norm.temp;
    activeBean.grindDf54 = norm.grind;
    activeBean.preSec = norm.pre;
    activeBean.pauseSec = norm.pausa;
    activeBean.expSec = norm.expTime;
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
        pauseSec: String(norm.pausa),
        expSec: String(norm.expTime)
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
      ? '↩ Ajuste revertido en la cafetera (.189) y perfil BBW.'
      : '↩ Ajuste revertido en perfil local (cafetera .189 sin conexión).';
  }
  if (taste === 'balanced') {
    if (syncRes.hasBean && syncRes.ikapeOk) return '✔ Receta balanceada guardada en perfil BBW y Bóveda IKAPE (.190).';
    return '✔ Receta balanceada confirmada en perfil BBW.';
  }
  const targets = [];
  targets.push(syncRes.osterOk ? 'cafetera Oster (.189)' : 'perfil local (Oster .189 offline)');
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

  const normalizedExisting = existingTf ? normalizarClaveSabor(existingTf.taste) : null;
  const btnMap = {
    sour_high: document.getElementById('btnTasteSourHigh'),
    sour_low: document.getElementById('btnTasteSourLow'),
    chan_mixed: document.getElementById('btnTasteChanMixed'),
    balanced: document.getElementById('btnTasteBalanced'),
    bitter_low: document.getElementById('btnTasteBitterLow'),
    bitter_high: document.getElementById('btnTasteBitterHigh')
  };
  Object.entries(btnMap).forEach(([k, btn]) => {
    if (!btn) return;
    const active = Boolean(existingTf && !existingTf.reverted && normalizedExisting === k);
    btn.classList.toggle('is-selected', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });

  const resBox = document.getElementById('chartTasteResult');
  const headlineEl = document.getElementById('chartTasteResultHeadline');
  const telPillsEl = document.getElementById('chartTasteTelemetryPills');
  const reasonEl = document.getElementById('chartTasteResultReason');
  const diffListEl = document.getElementById('chartTasteDiffList');
  const grindNoteEl = document.getElementById('chartTasteGrindNote');
  const waterNoteEl = document.getElementById('chartTasteWaterNote');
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

  if (telPillsEl) {
    telPillsEl.innerHTML = '';
    const ph = existingTf.physics || null;
    if (!existingTf.reverted) {
      const mPills = ['🔒 Presión 9,0b · OPV 9,5b'];
      if (ph && ph.firstDropSec !== null && ph.firstDropSec !== undefined) {
        mPills.push(`1ª gota (peso): ${ph.firstDropMayLag ? '≤' : ''}${Number(ph.firstDropSec).toFixed(1)}s${ph.firstDropMayLag ? '* (lag)' : ''}`);
      }
      if (ph && ph.puckResistance !== null && ph.puckResistance !== undefined) {
        mPills.push(`Resistencia pastilla: ${Number(ph.puckResistance).toFixed(1)} bar/(g/s)²`);
      }
      if (ph && ph.startTempDrop >= 0.5) {
        mPills.push(`Caída térmica inicio: -${Number(ph.startTempDrop).toFixed(1)}°C`);
      }
      if (ph && ph.flowSpikeRatio >= 1.5) {
        mPills.push(`Pico/Prom flujo: ${Number(ph.flowSpikeRatio).toFixed(1)}x${ph.flowSurge ? ' (Canalización)' : ''}`);
      }
      telPillsEl.hidden = mPills.length === 0;
      mPills.forEach((txt) => {
        const span = document.createElement('span');
        span.className = 'taste-diff-pill is-metric';
        span.textContent = txt;
        telPillsEl.appendChild(span);
      });
    } else {
      telPillsEl.hidden = true;
    }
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
    } else if (!existingTf.reverted && normalizarClaveSabor(existingTf.taste) === 'balanced') {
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

  if (waterNoteEl) {
    if (!existingTf.reverted && existingTf.waterAdvice) {
      waterNoteEl.hidden = false;
      waterNoteEl.textContent = `💧 ${existingTf.waterAdvice}`;
    } else {
      waterNoteEl.hidden = true;
    }
  }

  const tunerEl = document.getElementById('chartTasteTunerGrid');
  if (tunerEl) {
    if (!existingTf.reverted && existingTf.after) {
      const a = normalizarRecetaSabor(existingTf.after);
      tunerEl.hidden = false;
      const items = [
        { key: 'temp', label: 'Temp', val: `${a.temp}°C`, step: 1 },
        { key: 'ratio', label: 'Ratio', val: `1:${a.ratio.toFixed(1)}`, step: 0.1 },
        { key: 'expTime', label: 'Tiempo Meta', val: `${a.expTime}s`, step: 1 },
        { key: 'pre', label: 'Pre-infusión', val: `${a.pre}s`, step: 1 },
        { key: 'pausa', label: 'Pausa Bloom', val: `${a.pausa}s`, step: 1 },
        { key: 'grind', label: 'DF54', val: fmtTasteComma(a.grind), step: 0.1 }
      ];
      tunerEl.innerHTML = items.map((it) => `
        <div class="taste-tuner-tile">
          <span class="taste-tuner-lbl">${it.label}</span>
          <div class="taste-tuner-ctrl">
            <button type="button" aria-label="Bajar ${it.label}" onclick="ajustarParametroSaborDirecto('${it.key}', -${it.step})">−</button>
            <b>${it.val}</b>
            <button type="button" aria-label="Subir ${it.label}" onclick="ajustarParametroSaborDirecto('${it.key}', ${it.step})">+</button>
          </div>
        </div>
      `).join('');
    } else {
      tunerEl.hidden = true;
      tunerEl.innerHTML = '';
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

async function registrarSaborShot(rawTaste) {
  const taste = normalizarClaveSabor(rawTaste);
  if (typeof pausarAutoCierreChart === 'function') pausarAutoCierreChart();
  const { idx, log, meta, dosis } = obtenerContextoShotActivoParaSabor();
  if (!log || log.isSteam) return;

  const prevTf = (meta && meta.tasteFeedback) ? meta.tasteFeedback : null;
  if (prevTf && !prevTf.reverted && normalizarClaveSabor(prevTf.taste) === taste) {
    return;
  }

  let baselineRecipe = null;
  if (prevTf && !prevTf.reverted && prevTf.before) {
    baselineRecipe = normalizarRecetaSabor(prevTf.before);
  } else {
    baselineRecipe = obtenerRecetaActualParaSabor(meta);
  }

  const stats = typeof calcularAnalisisShot === 'function'
    ? calcularAnalisisShot(log, dosis)
    : { peakPVal: log.maxP || 0, avgPMain: log.maxP || 0, avgTVal: 0, maxW: log.maxW || 0, avgFlow: 0, peakFlow: 0 };
  const beanObj = obtenerGranoActivoParaSabor(meta);
  const beanExt = (beanObj && typeof obtenerMetaExtendidaGrano === 'function')
    ? obtenerMetaExtendidaGrano(beanObj, dosis, beanObj.initGrams)
    : {};

  const shownDur = (log.contactTime > 0) ? log.contactTime : Number(log.duration || 0);
  const targetTempRef = Number((meta && meta.target) || baselineRecipe.temp || 93);
  const physics = analizarFisicaShotParaSabor(log, stats, meta, targetTempRef);
  const beanName = (meta && meta.bean) || (beanObj && beanObj.name) || '';
  const beanHistory = obtenerHistorialSaborGrano(beanName, idx);
  const waterChem = (typeof calcularGotasAguaHervidor === 'function') ? calcularGotasAguaHervidor() : null;

  const espDiag = {
    hasAdvice: Boolean(meta && meta.espHasAdvice),
    grindDelta: Number((meta && meta.espGrindDelta) || 0),
    prevGrind: (meta && meta.espPrevGrind !== undefined) ? Number(meta.espPrevGrind) : baselineRecipe.grind,
    brewGrind: (meta && meta.brewGrind !== undefined) ? Number(meta.brewGrind) : ((meta && meta.espPrevGrind !== undefined) ? Number(meta.espPrevGrind) : baselineRecipe.grind),
    grindReason: (meta && meta.espGrindReason) || ''
  };

  const plan = calcularAjustePorSabor(taste, {
    recipe: baselineRecipe,
    telemetry: {
      dur: shownDur,
      expTime: Number((meta && meta.expTime) || baselineRecipe.expTime || 30),
      peakP: Number(stats.peakPVal || log.maxP || 0),
      avgTemp: Number((meta && meta.sAvgT > 20 ? meta.sAvgT : stats.avgTVal) || 0),
      targetTemp: targetTempRef,
      firstDropSec: physics.firstDropSec,
      dosis,
      peso: Number(stats.maxW || 0)
    },
    beanMeta: {
      name: beanName,
      roastLevel: beanExt.roastLevel || (meta && meta.beanExt && meta.beanExt.roastLevel) || ''
    },
    espDiag,
    physics,
    beanHistory,
    waterChem
  });

  const syncRes = await aplicarRecetaSaborEnHardware(plan.nextRecipe, meta, {
    taste,
    shotId: Number((log && log.id) || 0),
    bean: beanName
  });
  const syncStatusText = construirTextoEstadoSyncSabor(syncRes, false, taste);

  const tasteFeedback = {
    taste,
    headline: plan.headline,
    reason: plan.reason,
    changes: plan.changes,
    grindAdvice: plan.grindAdvice,
    waterAdvice: plan.waterAdvice,
    physics: plan.physics,
    usedBisection: plan.usedBisection,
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
    const badgeMap = {
      sour_high: '🍋 AJUSTADO vs ACIDEZ',
      sour_low: '🍊 AJUSTE FINO DULZOR',
      chan_mixed: '⚡ ANTI-CANALIZACIÓN',
      balanced: '⚖️ RECETA BALANCEADA',
      bitter_low: '🍫 SUAVIZADO FINAL',
      bitter_high: '🪵 AJUSTADO vs AMARGOR'
    };
    badge.textContent = badgeMap[taste] || '🎯 AJUSTADO';
  }

  if (typeof mostrarToast === 'function') {
    const msg = taste === 'balanced'
      ? '⚖️ Receta balanceada guardada ✔'
      : `🎯 Ajuste aplicado (${plan.changes.length} cambio${plan.changes.length === 1 ? '' : 's'}) ✔`;
    mostrarToast(msg, taste === 'balanced' ? '#10b981' : '#f59e0b', 3200);
  }
}

async function ajustarParametroSaborDirecto(key, delta) {
  if (typeof pausarAutoCierreChart === 'function') pausarAutoCierreChart();
  const { idx, log, meta } = obtenerContextoShotActivoParaSabor();
  const tf = meta && meta.tasteFeedback;
  if (!tf || tf.reverted || !tf.after) return;

  const after = normalizarRecetaSabor(tf.after);
  if (key === 'temp') after.temp = clampTasteNum(Math.round(after.temp + delta), 80, 105);
  else if (key === 'ratio') after.ratio = clampTasteNum(roundTaste1(after.ratio + delta), 1.0, 4.0);
  else if (key === 'expTime') after.expTime = clampTasteNum(Math.round(after.expTime + delta), 10, 90);
  else if (key === 'pre') after.pre = clampTasteNum(Math.round(after.pre + delta), 0, 15);
  else if (key === 'pausa') after.pausa = clampTasteNum(Math.round(after.pausa + delta), 0, 15);
  else if (key === 'grind') after.grind = clampTasteNum(roundTaste1(after.grind + delta), 0.0, 9.0);
  after.bMaxP = TASTE_FIXED_PRESSURE_BAR;
  after.pLim = TASTE_FIXED_OPV_BAR;
  after.bTailG = 0;
  after.bTailP = TASTE_FIXED_PRESSURE_BAR;

  const before = normalizarRecetaSabor(tf.before || after);
  const nextChanges = [];
  if (after.temp !== before.temp) nextChanges.push({ key: 'temp', label: 'Temperatura', from: `${before.temp}°C`, to: `${after.temp}°C`, autoApplied: true });
  if (Math.abs(after.ratio - before.ratio) >= 0.05) nextChanges.push({ key: 'ratio', label: 'Ratio BBW', from: `1:${before.ratio.toFixed(1)}`, to: `1:${after.ratio.toFixed(1)}`, autoApplied: true });
  if (after.expTime !== before.expTime) nextChanges.push({ key: 'expTime', label: 'Tiempo Meta', from: `${before.expTime}s`, to: `${after.expTime}s`, autoApplied: true });
  if (after.pre !== before.pre) nextChanges.push({ key: 'pre', label: 'Pre-infusión', from: `${before.pre}s`, to: `${after.pre}s`, autoApplied: true });
  if (after.pausa !== before.pausa) nextChanges.push({ key: 'pausa', label: 'Pausa Bloom', from: `${before.pausa}s`, to: `${after.pausa}s`, autoApplied: true });
  if (Math.abs(after.grind - before.grind) >= 0.05) nextChanges.push({ key: 'grind', label: 'DF54 (Manual)', from: fmtTasteComma(before.grind), to: fmtTasteComma(after.grind), autoApplied: false });

  const syncRes = await aplicarRecetaSaborEnHardware(after, meta, {
    taste: tf.taste,
    shotId: Number((log && log.id) || 0),
    bean: (meta && meta.bean) || ''
  });
  const nextTf = {
    ...tf,
    after,
    changes: nextChanges,
    syncStatusText: construirTextoEstadoSyncSabor(syncRes, false, tf.taste)
  };
  const updatedMeta = guardarTasteFeedbackEnShot(idx, meta, nextTf);
  renderizarPanelSaborModal({
    mode: typeof chartModalMode !== 'undefined' ? chartModalMode : 'post_shot',
    log,
    meta: updatedMeta,
    diag: updatedMeta.diag || null
  });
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
    TASTE_FIXED_PRESSURE_BAR,
    TASTE_FIXED_OPV_BAR,
    calcularMicrasDf54Js,
    normalizarClaveSabor,
    normalizarRecetaSabor,
    analizarFisicaShotParaSabor,
    buscarConvergenciaMultiShot,
    calcularAjustePorSabor
  };
}
