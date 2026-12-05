// ==========================================
// ASISTENTE DE SABOR V2 (FÍSICA BBW + CONVERGENCIA MULTI-SHOT)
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
    return { minT: 90, maxT: 97 };
  }
  if (/oscuro|dark|french|italian/.test(roast)) {
    return { minT: 87, maxT: 94 };
  }
  return { minT: 88, maxT: 96 };
}

function normalizarRecetaSabor(raw) {
  const r = raw || {};
  const bMaxP = clampTasteNum(roundTaste1(r.bMaxP ?? 9.0), 4.0, 12.0);
  return {
    temp: clampTasteNum(Math.round(Number(r.temp ?? 93)), 80, 105),
    ratio: clampTasteNum(roundTaste1(r.ratio ?? 2.0), 1.0, 4.0),
    pre: clampTasteNum(Math.round(Number(r.pre ?? 3)), 0, 15),
    pausa: clampTasteNum(Math.round(Number(r.pausa ?? 3)), 0, 15),
    bPreM: Number(r.bPreM) === 1 ? 1 : 0,
    bPreP: clampTasteNum(roundTaste1(r.bPreP ?? 3.0), 1.0, 9.5),
    bMaxP,
    b1Drop: (r.b1Drop === undefined ? 1 : (Number(r.b1Drop) !== 0 ? 1 : 0)),
    bTailP: clampTasteNum(roundTaste1(r.bTailP ?? 6.0), 2.0, bMaxP),
    bTailG: clampTasteNum(Math.round(Number(r.bTailG ?? 8) * 2) / 2, 0, 30),
    bFlowL: clampTasteNum(roundTaste1(r.bFlowL ?? 2.4), 0.0, 5.0),
    grind: clampTasteNum(roundTaste1(r.grind ?? 2.5), 0.0, 9.0),
    expTime: clampTasteNum(Math.round(Number(r.expTime ?? 30)), 10, 90)
  };
}

function analizarFisicaShotParaSabor(log, stats, meta, fallbackTargetTemp) {
  const temps = (log && Array.isArray(log.temp)) ? log.temp.filter((t) => Number(t) > 20) : [];
  const targetT = Number((meta && meta.target) || fallbackTargetTemp || 93);
  const earlyWindow = temps.slice(0, 20);
  const minStartT = earlyWindow.length ? Math.min(...earlyWindow) : targetT;
  const startTempDrop = earlyWindow.length ? roundTaste1(Math.max(0, targetT - minStartT)) : 0;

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
    coldStart: startTempDrop >= 1.8,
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
    midBMaxP: roundTaste1(lerp(curR.bMaxP, oppR.bMaxP))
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
    coldStart: Number(tel.startTempDrop || 0) >= 1.8,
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
  const { minT, maxT } = obtenerLimitesTempPorTueste(beanMeta);

  const next = { ...recipe };
  const changes = [];
  const espGrindDelta = Number(espDiag.grindDelta || 0);
  const espAdjustedGrind = Boolean(espDiag.hasAdvice && Math.abs(espGrindDelta) >= 0.05);

  let headline = '';
  let reason = '';
  let usedBisection = false;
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
      reason: 'Sin cambios pendientes: se fijan estos parámetros (incluyendo perfil BBW de 1ª gota, declinación y tope de caudal) para este grano.',
      nextRecipe: next,
      changes: [],
      grindAdvice,
      waterAdvice: '',
      physics,
      usedBisection: false
    };
  }

  const convergence = buscarConvergenciaMultiShot(taste, recipe, beanHistory);

  if (taste === 'chan_mixed') {
    // Ácido + Amargo simultáneo = firma clásica de canalización: NO subir ratio ni afinar DF54
    next.b1Drop = 1;
    next.pre = clampTasteNum(recipe.pre + 2, 3, 8);
    next.pausa = clampTasteNum(recipe.pausa + 1, 2, 6);
    if (dur > 4 && dur < expTime - 2) {
      next.expTime = clampTasteNum(recipe.expTime + 2, 18, 55);
    }
    if (recipe.bMaxP > 7.5) {
      next.bMaxP = clampTasteNum(roundTaste1(recipe.bMaxP - 0.8), 7.5, 12.0);
    }
    if (recipe.bTailG < 6) {
      next.bTailG = 8;
      next.bTailP = clampTasteNum(Math.min(6.0, next.bMaxP - 1.5), 4.0, next.bMaxP);
    }
    const targetFlowCap = recipe.bFlowL > 0.2 ? roundTaste1(recipe.bFlowL - 0.2) : 2.1;
    next.bFlowL = clampTasteNum(targetFlowCap, 1.7, 2.4);

    grindAdvice = {
      action: 'keep',
      from: recipe.grind,
      to: recipe.grind,
      delta: 0,
      microns: 0,
      alreadyAppliedByEsp: false,
      note: `Mantén DF54 en ${fmtTasteComma(recipe.grind)} y mejora WDT/nivelado/tamp: ácido+amargo indica canalización, no falta de molienda.`
    };
    headline = '⚡ Ácido + Amargo → Corrección anti-canalización';
    reason = `Bajamos la presión máxima, activamos pre-infusión por 1ª gota, declinación suave y limitamos el caudal a ${next.bFlowL.toFixed(1)} g/s para proteger la pastilla.`;
  } else if (esSaborAcido(taste)) {
    const isSevere = (taste === 'sour_high');
    const isChannelingFast = (dur > 4 && dur < expTime - 4 && peakP < 5.0) || Boolean(physics.flowSurge && dur < expTime - 1);
    const isFast = (dur > 4 && dur < expTime - 2.5 && !isChannelingFast);
    const isSlowOrOnTime = !isChannelingFast && !isFast;
    const coldAvg = (avgTemp > 20 && avgTemp < targetTemp - 1.5);
    const coldSag = Boolean(physics.coldStart);

    // 1. Temperatura (con consideración de caída térmica inicial y bisección si hubo rebote previo)
    let tempStep = isSevere ? 2 : 1;
    if (!isSevere && (coldAvg || coldSag || recipe.temp <= 91)) tempStep = 2;
    let candTemp = clampTasteNum(recipe.temp + tempStep, minT, maxT);

    // 2. Ratio BBW
    let candRatio = recipe.ratio;
    if (isSlowOrOnTime) {
      candRatio = clampTasteNum(roundTaste1(recipe.ratio + (isSevere ? 0.2 : 0.1)), 1.5, 2.8);
    } else if (isFast && recipe.ratio < 2.3) {
      candRatio = clampTasteNum(roundTaste1(recipe.ratio + 0.1), 1.5, 2.5);
    }

    // 3. Presión máx
    let candMaxP = recipe.bMaxP;
    if ((isChannelingFast || (isSlowOrOnTime && isSevere)) && recipe.bMaxP > 8.0) {
      const presFloor = isChannelingFast ? 8.0 : 8.2;
      const steppedP = roundTaste1(recipe.bMaxP - 0.5);
      candMaxP = steppedP >= presFloor ? steppedP : (recipe.bMaxP > 8.5 ? 8.5 : recipe.bMaxP);
    }

    // Si existe un shot opuesto (amargo) reciente para este grano, converger al punto medio
    if (convergence && isSlowOrOnTime) {
      if (convergence.midTemp !== recipe.temp) {
        candTemp = clampTasteNum(convergence.midTemp, minT, maxT);
        usedBisection = true;
      }
      if (Math.abs(convergence.midRatio - recipe.ratio) >= 0.05) {
        candRatio = clampTasteNum(convergence.midRatio, 1.5, 2.8);
        usedBisection = true;
      }
      if (Math.abs(convergence.midBMaxP - recipe.bMaxP) >= 0.2) {
        candMaxP = clampTasteNum(convergence.midBMaxP, 7.5, 10.0);
        usedBisection = true;
      }
    }

    next.temp = candTemp;
    next.ratio = candRatio;
    next.bMaxP = candMaxP;

    // 4. Física BBW: pre-infusión por 1ª gota, bloom, tiempo meta, declinación al final y tope de caudal
    next.b1Drop = 1;
    next.pre = clampTasteNum(recipe.pre + (isSevere ? 2 : 1), 2, 8);
    next.pausa = clampTasteNum(recipe.pausa + 1, 1, 6);
    next.expTime = clampTasteNum(recipe.expTime + (isSevere ? 4 : 2), 18, 55);
    if (recipe.bPreM === 0 && isSlowOrOnTime && recipe.bPreP < 3.5) {
      next.bPreP = clampTasteNum(roundTaste1(recipe.bPreP + 0.5), 1.5, 3.5);
    }
    // Activar declinación final si estaba apagada para poder alargar ratio sin arrastrar amargor
    if (recipe.bTailG < 4) {
      next.bTailG = 8;
      next.bTailP = clampTasteNum(Math.min(6.0, next.bMaxP - 1.5), 4.0, next.bMaxP);
    } else if (next.bTailP > next.bMaxP) {
      next.bTailP = next.bMaxP;
    }
    if (isChannelingFast || physics.flowSurge) {
      const targetCap = recipe.bFlowL > 0.2 ? roundTaste1(recipe.bFlowL - 0.2) : 2.2;
      next.bFlowL = clampTasteNum(targetCap, 1.8, 2.5);
    }

    // 5. Molienda DF54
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
      const step = (recipe.grind >= 1.2 && ((expTime - dur) >= 4.0 || isSevere)) ? 0.2 : 0.1;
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

    if (usedBisection) {
      headline = '🎯 Convergencia inteligente (punto medio Ácido ↔ Amargo)';
      reason = `Combinamos este shot con tu extracción previa de este grano para converger al punto dulce exacto sin pasarnos de temperatura ni ratio.`;
    } else if (isChannelingFast) {
      headline = '🍋 Ácido por flujo rápido / posible canalización';
      reason = `Salió rápido (${dur.toFixed(1)}s | Pico ${peakP.toFixed(1)}b${physics.flowSurge ? ` | Pico flujo ${physics.flowSpikeRatio}x` : ''}). Activamos tope de caudal, pre-infusión por 1ª gota y mayor energía térmica.`;
    } else if (isFast) {
      headline = isSevere ? '🍋 Muy ácido por sub-extracción rápida' : '🍊 Algo ácido por flujo rápido';
      reason = `Terminó antes de la meta (${dur.toFixed(1)}s vs ${expTime}s). Subimos temperatura, hidratación por 1ª gota y afinamos DF54.`;
    } else {
      headline = isSevere
        ? '🍋 Muy ácido con tiempo en rango → Boost completo sin atascar'
        : '🍊 Algo ácido con tiempo en rango → Ajuste fino hacia dulzor';
      const coldNote = coldSag ? ` Detectamos caída térmica inicial de ${physics.startTempDrop.toFixed(1)}°C.` : '';
      reason = `Tiempo (${dur.toFixed(1)}s) y presión (${peakP.toFixed(1)}b) en rango.${coldNote} Subimos Ratio BBW + Temperatura con pre-infusión por 1ª gota y declinación final para extraer dulzor sin amargor.`;
    }
  } else if (esSaborAmargo(taste)) {
    const isSevere = (taste === 'bitter_high');
    const isSlowOrHighP = (dur > expTime + 2.5 || peakP >= 9.8);

    let tempStep = isSevere ? (recipe.temp >= 94 ? 2 : 1) : 1;
    let candTemp = clampTasteNum(recipe.temp - tempStep, minT, maxT);

    const ratioStep = isSlowOrHighP ? 0.1 : (isSevere ? 0.2 : 0.1);
    let candRatio = clampTasteNum(roundTaste1(recipe.ratio - ratioStep), 1.5, 2.8);

    let candMaxP = recipe.bMaxP;
    if (recipe.bMaxP > (isSevere ? 7.8 : 8.4)) {
      candMaxP = clampTasteNum(roundTaste1(recipe.bMaxP - 0.5), 7.5, 12.0);
    }

    if (convergence && !isSlowOrHighP) {
      if (convergence.midTemp !== recipe.temp) {
        candTemp = clampTasteNum(convergence.midTemp, minT, maxT);
        usedBisection = true;
      }
      if (Math.abs(convergence.midRatio - recipe.ratio) >= 0.05) {
        candRatio = clampTasteNum(convergence.midRatio, 1.5, 2.8);
        usedBisection = true;
      }
      if (Math.abs(convergence.midBMaxP - recipe.bMaxP) >= 0.2) {
        candMaxP = clampTasteNum(convergence.midBMaxP, 7.5, 10.0);
        usedBisection = true;
      }
    }

    next.temp = candTemp;
    next.ratio = candRatio;
    next.bMaxP = candMaxP;
    next.pre = clampTasteNum(recipe.pre - (isSevere ? 2 : 1), 1, 8);
    next.pausa = clampTasteNum(recipe.pausa - (isSevere ? 2 : 1), 0, 6);
    next.expTime = clampTasteNum(recipe.expTime - (isSevere ? 4 : 2), 18, 55);

    // Declinación final suaviza taninos amargos al cierre del shot
    if (recipe.bTailG < 4) {
      next.bTailG = 8;
      next.bTailP = clampTasteNum(Math.min(5.5, next.bMaxP - 1.5), 4.0, next.bMaxP);
    } else if (isSevere && recipe.bTailP > 5.0) {
      next.bTailP = clampTasteNum(roundTaste1(recipe.bTailP - 0.5), 4.0, next.bMaxP);
    }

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
      const step = (dur - expTime >= 4.0 || isSevere) ? 0.2 : 0.1;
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
        note: `Mantén DF54 en ${fmtTasteComma(recipe.grind)}: recortamos Ratio, Temperatura y activamos declinación final para limpiar la cola amarga.`
      };
    }

    if (usedBisection) {
      headline = '🎯 Convergencia inteligente (punto medio Amargo ↔ Ácido)';
      reason = `Interpolamos entre este shot y tu shot ácido previo para caer justo en el punto balanceado de este grano.`;
    } else {
      headline = isSlowOrHighP
        ? '🪵 Amargo por sobre-extracción lenta / presión alta'
        : (isSevere ? '🪵 Muy amargo → Recorte fuerte de cola y temperatura' : '🍫 Algo amargo → Suavizado final de extracción');
      reason = isSlowOrHighP
        ? `Extracción exigida (${dur.toFixed(1)}s | Pico ${peakP.toFixed(1)} bar). Bajamos temperatura, acortamos ratio, activamos declinación y engrosamos molienda.`
        : `Tiempo en rango (${dur.toFixed(1)}s). Acortamos ratio, bajamos temperatura y declinamos presión al final para eliminar astringencia.`;
    }
  }

  if (next.temp !== recipe.temp) {
    changes.push({ key: 'temp', label: 'Temperatura', from: `${recipe.temp}°C`, to: `${next.temp}°C`, autoApplied: true });
  }
  if (Math.abs(next.ratio - recipe.ratio) >= 0.05) {
    changes.push({ key: 'ratio', label: 'Ratio BBW', from: `1:${recipe.ratio.toFixed(1)}`, to: `1:${next.ratio.toFixed(1)}`, autoApplied: true });
  }
  if (next.b1Drop !== recipe.b1Drop) {
    changes.push({ key: 'b1Drop', label: 'Pre-inf 1ª Gota', from: recipe.b1Drop ? 'ON' : 'OFF', to: next.b1Drop ? 'ON' : 'OFF', autoApplied: true });
  }
  if (next.pre !== recipe.pre) {
    changes.push({ key: 'pre', label: 'Pre-infusión máx', from: `${recipe.pre}s`, to: `${next.pre}s`, autoApplied: true });
  }
  if (next.pausa !== recipe.pausa) {
    changes.push({ key: 'pausa', label: 'Pausa Bloom', from: `${recipe.pausa}s`, to: `${next.pausa}s`, autoApplied: true });
  }
  if (next.expTime !== recipe.expTime) {
    changes.push({ key: 'expTime', label: 'Tiempo Meta', from: `${recipe.expTime}s`, to: `${next.expTime}s`, autoApplied: true });
  }
  if (Math.abs(next.bPreP - recipe.bPreP) >= 0.05) {
    changes.push({ key: 'bPreP', label: 'Pres. Pre-inf', from: `${recipe.bPreP.toFixed(1)}b`, to: `${next.bPreP.toFixed(1)}b`, autoApplied: true });
  }
  if (Math.abs(next.bMaxP - recipe.bMaxP) >= 0.05) {
    changes.push({ key: 'bMaxP', label: 'Límite Presión', from: `${recipe.bMaxP.toFixed(1)}b`, to: `${next.bMaxP.toFixed(1)}b`, autoApplied: true });
  }
  if (Math.abs(next.bTailG - recipe.bTailG) >= 0.1 || Math.abs(next.bTailP - recipe.bTailP) >= 0.05) {
    const fromTail = recipe.bTailG > 0.1 ? `${recipe.bTailP.toFixed(1)}b (-${recipe.bTailG.toFixed(0)}g)` : 'OFF';
    const toTail = next.bTailG > 0.1 ? `${next.bTailP.toFixed(1)}b (-${next.bTailG.toFixed(0)}g)` : 'OFF';
    if (fromTail !== toTail) {
      changes.push({ key: 'bTail', label: 'Declinación', from: fromTail, to: toTail, autoApplied: true });
    }
  }
  if (Math.abs(next.bFlowL - recipe.bFlowL) >= 0.05) {
    const fromFlw = recipe.bFlowL > 0.2 ? `${recipe.bFlowL.toFixed(1)} g/s` : 'OFF';
    const toFlw = next.bFlowL > 0.2 ? `${next.bFlowL.toFixed(1)} g/s` : 'OFF';
    if (fromFlw !== toFlw) {
      changes.push({ key: 'bFlowL', label: 'Tope Caudal', from: fromFlw, to: toFlw, autoApplied: true });
    }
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
    bMaxP: m.bMaxP ?? ls.bMaxP ?? prof.bMaxP ?? pc.bMaxP ?? 9.0,
    b1Drop: m.b1Drop ?? ls.b1Drop ?? prof.b1Drop ?? pc.b1Drop ?? 1,
    bTailP: m.bTailP ?? ls.bTailP ?? prof.bTailP ?? pc.bTailP ?? 6.0,
    bTailG: m.bTailG ?? ls.bTailG ?? prof.bTailG ?? pc.bTailG ?? 8.0,
    bFlowL: m.bFlowL ?? ls.bFlowL ?? prof.bFlowL ?? pc.bFlowL ?? 2.4,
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
      b1Drop: norm.b1Drop,
      bTailP: norm.bTailP,
      bTailG: norm.bTailG,
      bFlowL: norm.bFlowL,
      grind: norm.grind
    });
  }

  if (typeof hmiState !== 'undefined' && (typeof hmiDemoActive === 'undefined' || !hmiDemoActive)) {
    Object.assign(hmiState, {
      objetivo: norm.temp,
      tRatio: norm.ratio,
      pre: norm.pre,
      pausa: norm.pausa,
      expTime: norm.expTime,
      bPreP: norm.bPreP,
      bMaxP: norm.bMaxP,
      grind: norm.grind
    });
    if (typeof renderHmiUi === 'function' && typeof isHmiPreviewOpen === 'function' && isHmiPreviewOpen()) {
      renderHmiUi();
    }
  }

  const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = val; };
  setVal('wPre', norm.pre);
  setVal('wPausa', norm.pausa);
  setVal('wExp', norm.expTime);
  setVal('wRatio', norm.ratio.toFixed(1));
  setVal('wGrind', norm.grind.toFixed(1));
  setVal('wBbwPreP', norm.bPreP.toFixed(1));
  setVal('wBbwMaxP', norm.bMaxP.toFixed(1));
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

  const fetchWithTimeout = (url) => {
    const ctrl = new AbortController();
    const tid = setTimeout(() => ctrl.abort(), 3000);
    return fetch(url, { signal: ctrl.signal }).finally(() => clearTimeout(tid));
  };

  if (typeof state === 'undefined' || !state.stm) {
    osterJobs.push(fetchWithTimeout(`http://192.168.1.68/setTemp?val=${norm.temp}`));
  }
  const q = `extMode=1&pre=${norm.pre}&pausa=${norm.pausa}&expTime=${norm.expTime}&tRatio=${norm.ratio.toFixed(1)}&useRatio=1&bPreM=${norm.bPreM}&bPreP=${norm.bPreP.toFixed(1)}&bMaxP=${norm.bMaxP.toFixed(1)}&b1Drop=${norm.b1Drop}&bTailP=${norm.bTailP.toFixed(1)}&bTailG=${norm.bTailG.toFixed(1)}&bFlowL=${norm.bFlowL.toFixed(1)}&grind=${norm.grind.toFixed(1)}`;
  osterJobs.push(fetchWithTimeout(`http://192.168.1.68/setSettings?${q}`));

  try {
    const results = await Promise.all(osterJobs);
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
    if (ph && !existingTf.reverted) {
      const mPills = [];
      if (ph.puckResistance !== null && ph.puckResistance !== undefined) {
        mPills.push(`Resistencia pastilla: ${Number(ph.puckResistance).toFixed(1)} bar/(g/s)²`);
      }
      if (ph.startTempDrop >= 0.5) {
        mPills.push(`Caída térmica inicio: -${Number(ph.startTempDrop).toFixed(1)}°C`);
      }
      if (ph.flowSpikeRatio >= 1.5) {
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
    grindReason: (meta && meta.espGrindReason) || ''
  };

  const plan = calcularAjustePorSabor(taste, {
    recipe: baselineRecipe,
    telemetry: {
      dur: shownDur,
      expTime: Number((meta && meta.expTime) || baselineRecipe.expTime || 30),
      peakP: Number(stats.peakPVal || log.maxP || 0),
      avgTemp: Number(stats.avgTVal || 0),
      targetTemp: targetTempRef,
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

  const syncRes = await aplicarRecetaSaborEnHardware(plan.nextRecipe, meta);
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
    normalizarClaveSabor,
    normalizarRecetaSabor,
    analizarFisicaShotParaSabor,
    buscarConvergenciaMultiShot,
    calcularAjustePorSabor
  };
}
