// ==========================================
// BREW ASSIST POUR-OVER (FLUJO SINGLE-DOSE AUTOMATIZADO)
// Flujo: Granos + Bóveda -> Jarra + Auto-Tara -> ¿Caliente o Hielo? -> [Hielo] -> Café Molido -> Armado -> 1er Chorro
// ==========================================

const BA_VESSEL_MIN_G = 25.0;
const BA_VESSEL_TOL_G = 0.6;
const BA_VESSEL_STABLE_MS = 1200;

const BA_COFFEE_MIN_G = 5.0;
const BA_COFFEE_MAX_G = 75.0;
const BA_COFFEE_TOL_G = 0.3;
const BA_COFFEE_STABLE_MS = 1800;

const BA_ICE_TOL_G = 0.6;
const BA_ICE_STABLE_MS = 1800;

const BA_TARE_WAIT_MS = 1000;

let poBrewAssistInternalReset = false;
let poBrewAssistRenderedStep = null;

function _baClamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function crearEstadoBrewAssist(opts = {}) {
  const ratioRaw = Number(opts.ratio || 16);
  const ratio = Number.isFinite(ratioRaw) ? Number(_baClamp(ratioRaw, 5, 25).toFixed(2)) : 16;
  const targetDoseG = Number.isFinite(Number(opts.targetDoseG))
    ? Number(_baClamp(Number(opts.targetDoseG), BA_COFFEE_MIN_G, BA_COFFEE_MAX_G).toFixed(1))
    : 15;
  const iced = Boolean(opts.iced);
  const icePct = iced ? Math.round(_baClamp(Number(opts.icePct || 40), 20, 60)) : 0;
  const selectedBeanId = (opts.selectedBeanId !== undefined && opts.selectedBeanId !== null && opts.selectedBeanId !== '')
    ? Number(opts.selectedBeanId)
    : null;
  const beansDoseG = Number.isFinite(Number(opts.beansDoseG)) ? Number(opts.beansDoseG) : 0;
  const targetIceG = Number.isFinite(Number(opts.targetIceG)) ? Number(opts.targetIceG) : 0;
  const actualIceG = Number.isFinite(Number(opts.actualIceG)) ? Number(opts.actualIceG) : 0;
  const calculatedWaterG = Number.isFinite(Number(opts.calculatedWaterG)) ? Number(opts.calculatedWaterG) : 0;
  const pourWaterG = Number.isFinite(Number(opts.pourWaterG)) ? Number(opts.pourWaterG) : 0;

  return {
    active: Boolean(opts.active),
    // 'idle' | 'beans' | 'vessel' | 'temp_mode' | 'ice' | 'grounds' | 'armed' | 'brewing' | 'done'
    step: opts.step || (opts.active ? 'beans' : 'idle'),
    ratio,
    targetDoseG,
    iced,
    icePct,
    autoAdvance: opts.autoAdvance !== false,
    selectedBeanId: Number.isFinite(selectedBeanId) ? selectedBeanId : null,
    deductVault: opts.deductVault !== false,
    vaultDeducted: Boolean(opts.vaultDeducted),
    beansDoseG,
    vesselWeightG: Number.isFinite(Number(opts.vesselWeightG)) ? Number(opts.vesselWeightG) : 0,
    targetIceG,
    actualIceG,
    measuredGroundsG: Number.isFinite(Number(opts.measuredGroundsG)) ? Number(opts.measuredGroundsG) : 0,
    calculatedWaterG,
    pourWaterG,
    seenZeroAfterTare: Boolean(opts.seenZeroAfterTare),
    tareWaitUntilMs: Number(opts.tareWaitUntilMs || 0),
    stableAnchorW: 0,
    stableSinceMs: 0
  };
}

let poBrewAssist = crearEstadoBrewAssist();

function calcularAguaDesdeDosisBrewAssist(doseG, ratio, iced = false, icePct = 40, fixedIceG = null) {
  const d = Number(_baClamp(Number(doseG || 15), BA_COFFEE_MIN_G, BA_COFFEE_MAX_G).toFixed(1));
  const r = Number(_baClamp(Number(ratio || 16), 5, 25).toFixed(2));
  let totalWaterG = Math.round(_baClamp(d * r, 50, 1500));
  const isIced = Boolean(iced);
  let pct = 0;
  let iceWaterG = 0;
  let pourWaterG = totalWaterG;

  if (isIced) {
    if (fixedIceG !== null && fixedIceG !== undefined && Number(fixedIceG) > 0) {
      iceWaterG = Math.round(Number(fixedIceG));
      pourWaterG = Math.max(40, totalWaterG - iceWaterG);
      totalWaterG = pourWaterG + iceWaterG;
      pct = Math.round(_baClamp((iceWaterG / Math.max(1, totalWaterG)) * 100, 20, 60));
    } else {
      pct = Math.round(_baClamp(Number(icePct || 40), 20, 60));
      iceWaterG = Math.round(totalWaterG * (pct / 100));
      pourWaterG = Math.max(40, totalWaterG - iceWaterG);
      totalWaterG = pourWaterG + iceWaterG;
    }
  }

  return {
    doseG: d,
    ratio: r,
    totalWaterG,
    iced: isIced,
    icePct: pct,
    iceWaterG,
    pourWaterG
  };
}

function aplicarModalidadBrewAssist(state, iced, icePct = 40) {
  const next = { ...state };
  const isIced = Boolean(iced);
  const baseDose = next.beansDoseG >= BA_COFFEE_MIN_G ? next.beansDoseG : next.targetDoseG;
  const pct = isIced ? Math.round(_baClamp(Number(icePct || next.icePct || 40), 20, 60)) : 0;
  const calc = calcularAguaDesdeDosisBrewAssist(baseDose, next.ratio, isIced, pct, null);

  next.iced = isIced;
  next.icePct = calc.icePct;
  next.calculatedWaterG = calc.totalWaterG;
  next.targetIceG = calc.iceWaterG;
  next.actualIceG = 0;
  next.pourWaterG = calc.pourWaterG;
  next.step = isIced ? 'ice' : 'grounds';
  next.seenZeroAfterTare = false;
  next.tareWaitUntilMs = 0;
  next.stableSinceMs = 0;
  next.stableAnchorW = 0;
  return next;
}

function procesarTickBrewAssist(state, input = {}) {
  const next = { ...state };
  let action = null;
  let progressPct = 0;
  let liveCalc = null;

  if (!next.active || next.step === 'idle') {
    return { nextState: next, action, progressPct, liveCalc };
  }

  const nowMs = Number(input.nowMs || 0);
  const weightG = Math.max(0, Number(input.weightG || 0));
  const connected = Boolean(input.connected);
  const brewState = Number(input.brewState || 0);

  if (next.step === 'beans') {
    if (weightG <= 0.6) {
      next.seenZeroAfterTare = true;
    }
    if (next.seenZeroAfterTare && weightG >= 4.0 && weightG <= BA_COFFEE_MAX_G) {
      liveCalc = calcularAguaDesdeDosisBrewAssist(weightG, next.ratio, next.iced, next.icePct, null);
    }
    if (
      next.autoAdvance &&
      connected &&
      next.seenZeroAfterTare &&
      nowMs >= next.tareWaitUntilMs &&
      weightG >= BA_COFFEE_MIN_G &&
      weightG <= BA_COFFEE_MAX_G
    ) {
      if (next.stableSinceMs > 0 && Math.abs(weightG - next.stableAnchorW) <= BA_COFFEE_TOL_G) {
        const elapsed = Math.max(0, nowMs - next.stableSinceMs);
        progressPct = Math.min(100, Math.round((elapsed / BA_COFFEE_STABLE_MS) * 100));
        if (elapsed >= BA_COFFEE_STABLE_MS) {
          const calc = calcularAguaDesdeDosisBrewAssist(weightG, next.ratio, next.iced, next.icePct, null);
          liveCalc = calc;
          next.beansDoseG = calc.doseG;
          next.calculatedWaterG = calc.totalWaterG;
          next.targetIceG = calc.iceWaterG;
          next.pourWaterG = calc.pourWaterG;
          next.step = 'vessel';
          next.seenZeroAfterTare = false;
          next.tareWaitUntilMs = nowMs + BA_TARE_WAIT_MS;
          next.stableSinceMs = 0;
          next.stableAnchorW = 0;
          action = 'confirm_beans';
          progressPct = 100;
        }
      } else {
        next.stableAnchorW = weightG;
        next.stableSinceMs = nowMs;
      }
    } else {
      next.stableSinceMs = 0;
      next.stableAnchorW = 0;
    }
  } else if (next.step === 'vessel') {
    // Espera primero a que se retire el vasito dosificador (<= 2.0g)
    if (weightG <= 2.0) {
      next.seenZeroAfterTare = true;
    }
    if (
      next.autoAdvance &&
      connected &&
      next.seenZeroAfterTare &&
      nowMs >= next.tareWaitUntilMs &&
      weightG >= BA_VESSEL_MIN_G
    ) {
      if (next.stableSinceMs > 0 && Math.abs(weightG - next.stableAnchorW) <= BA_VESSEL_TOL_G) {
        const elapsed = Math.max(0, nowMs - next.stableSinceMs);
        progressPct = Math.min(100, Math.round((elapsed / BA_VESSEL_STABLE_MS) * 100));
        if (elapsed >= BA_VESSEL_STABLE_MS) {
          next.vesselWeightG = Number(weightG.toFixed(1));
          next.step = 'temp_mode';
          next.seenZeroAfterTare = false;
          next.tareWaitUntilMs = nowMs + BA_TARE_WAIT_MS;
          next.stableSinceMs = 0;
          next.stableAnchorW = 0;
          action = 'tare_vessel';
          progressPct = 100;
        }
      } else {
        next.stableAnchorW = weightG;
        next.stableSinceMs = nowMs;
      }
    } else {
      next.stableSinceMs = 0;
      next.stableAnchorW = 0;
    }
  } else if (next.step === 'temp_mode') {
    // Paso de decisión explícita del usuario (Caliente vs Con Hielo)
    next.stableSinceMs = 0;
    next.stableAnchorW = 0;
  } else if (next.step === 'ice') {
    if (weightG <= 0.6) {
      next.seenZeroAfterTare = true;
    }
    const baseDose = next.beansDoseG >= BA_COFFEE_MIN_G ? next.beansDoseG : next.targetDoseG;
    const minIceG = Math.max(15, Math.round((next.targetIceG || 60) * 0.55));
    const maxIceG = Math.max(100, Math.round((next.calculatedWaterG || 240) * 0.75));
    if (next.seenZeroAfterTare && weightG >= 5.0) {
      liveCalc = calcularAguaDesdeDosisBrewAssist(baseDose, next.ratio, true, next.icePct || 40, weightG);
    }
    if (
      next.autoAdvance &&
      connected &&
      next.seenZeroAfterTare &&
      nowMs >= next.tareWaitUntilMs &&
      weightG >= minIceG &&
      weightG <= maxIceG
    ) {
      if (next.stableSinceMs > 0 && Math.abs(weightG - next.stableAnchorW) <= BA_ICE_TOL_G) {
        const elapsed = Math.max(0, nowMs - next.stableSinceMs);
        progressPct = Math.min(100, Math.round((elapsed / BA_ICE_STABLE_MS) * 100));
        if (elapsed >= BA_ICE_STABLE_MS) {
          const calc = calcularAguaDesdeDosisBrewAssist(baseDose, next.ratio, true, next.icePct || 40, weightG);
          liveCalc = calc;
          next.actualIceG = calc.iceWaterG;
          next.calculatedWaterG = calc.totalWaterG;
          next.pourWaterG = calc.pourWaterG;
          next.icePct = calc.icePct;
          next.step = 'grounds';
          next.seenZeroAfterTare = false;
          next.tareWaitUntilMs = nowMs + BA_TARE_WAIT_MS;
          next.stableSinceMs = 0;
          next.stableAnchorW = 0;
          action = 'confirm_ice';
          progressPct = 100;
        }
      } else {
        next.stableAnchorW = weightG;
        next.stableSinceMs = nowMs;
      }
    } else {
      next.stableSinceMs = 0;
      next.stableAnchorW = 0;
    }
  } else if (next.step === 'grounds') {
    if (weightG <= 0.6) {
      next.seenZeroAfterTare = true;
    }
    const fixedIce = (next.iced && next.actualIceG > 0) ? next.actualIceG : null;
    if (next.seenZeroAfterTare && weightG >= 4.0 && weightG <= BA_COFFEE_MAX_G) {
      liveCalc = calcularAguaDesdeDosisBrewAssist(weightG, next.ratio, next.iced, next.icePct, fixedIce);
    }
    if (
      next.autoAdvance &&
      connected &&
      next.seenZeroAfterTare &&
      nowMs >= next.tareWaitUntilMs &&
      weightG >= BA_COFFEE_MIN_G &&
      weightG <= BA_COFFEE_MAX_G
    ) {
      if (next.stableSinceMs > 0 && Math.abs(weightG - next.stableAnchorW) <= BA_COFFEE_TOL_G) {
        const elapsed = Math.max(0, nowMs - next.stableSinceMs);
        progressPct = Math.min(100, Math.round((elapsed / BA_COFFEE_STABLE_MS) * 100));
        if (elapsed >= BA_COFFEE_STABLE_MS) {
          const calc = calcularAguaDesdeDosisBrewAssist(weightG, next.ratio, next.iced, next.icePct, fixedIce);
          liveCalc = calc;
          next.measuredGroundsG = calc.doseG;
          next.calculatedWaterG = calc.totalWaterG;
          next.pourWaterG = calc.pourWaterG;
          next.icePct = calc.icePct;
          next.step = 'armed';
          next.stableSinceMs = 0;
          next.stableAnchorW = 0;
          action = 'confirm_grounds';
          progressPct = 100;
        }
      } else {
        next.stableAnchorW = weightG;
        next.stableSinceMs = nowMs;
      }
    } else {
      next.stableSinceMs = 0;
      next.stableAnchorW = 0;
    }
  } else if (next.step === 'armed') {
    if (brewState === 2) {
      next.step = 'brewing';
    } else if (brewState === 3) {
      next.step = 'done';
    }
  } else if (next.step === 'brewing') {
    if (brewState === 3) {
      next.step = 'done';
    }
  }

  return { nextState: next, action, progressPct, liveCalc };
}

function _baToast(msg, color) {
  if (typeof mostrarToastIkape === 'function') mostrarToastIkape(msg, color);
  else if (typeof mostrarToast === 'function') mostrarToast(msg, color, 2800);
}

function _baEscape(str) {
  if (typeof escapeHtmlSafe === 'function') return escapeHtmlSafe(str);
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function _baNormText(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function _baSyncLaunchBtn() {
  if (typeof document === 'undefined') return;
  const btn = document.getElementById('btnPoBrewAssist');
  if (!btn) return;
  btn.classList.toggle('is-active', Boolean(poBrewAssist.active));
  btn.setAttribute('aria-pressed', poBrewAssist.active ? 'true' : 'false');
}

function _baGetActiveBean() {
  const allBeans = (typeof vaultBeansCache !== 'undefined' && Array.isArray(vaultBeansCache)) ? vaultBeansCache : [];
  const targetId = poBrewAssist.selectedBeanId !== null
    ? poBrewAssist.selectedBeanId
    : (typeof poSelectedBeanId !== 'undefined' ? poSelectedBeanId : null);
  if (targetId === null) return null;
  return allBeans.find((b) => Number(b.id) === Number(targetId)) || null;
}

function _baGetGrinderReminder() {
  const imp = (typeof obtenerRecetaImportadaPourover === 'function')
    ? obtenerRecetaImportadaPourover()
    : null;
  const activeValTxt = document.getElementById('poActiveGrindVal')?.textContent?.trim() || '';
  const grinderSelEl = document.getElementById('poGrinderSel');
  const activeNameTxt = grinderSelEl?.selectedOptions?.[0]?.textContent?.trim() || '';
  if (activeValTxt && activeValTxt !== '--') {
    return activeNameTxt ? `${activeNameTxt}: ${activeValTxt}` : activeValTxt;
  }
  const primaryTxt = document.getElementById('poGrinderPrimaryVal')?.textContent?.trim() || '';
  const nameTxt = document.getElementById('poGrinderNameBadge')?.textContent?.trim() || '';
  if (primaryTxt && primaryTxt !== '--') {
    return nameTxt ? `${nameTxt}: ${primaryTxt}` : primaryTxt;
  }
  if (imp && imp.grinders) {
    const first = imp.grinders.m40 || imp.grinders.df54 || imp.grinders.r3 || imp.grinders.whirly;
    if (first) return String(first);
  }
  return 'Ajusta tu molinillo según la receta';
}

function _baAutoMatchVaultBeanForRecipe(imp) {
  const allBeans = (typeof vaultBeansCache !== 'undefined' && Array.isArray(vaultBeansCache)) ? vaultBeansCache : [];
  if (!imp || !imp.coffee || !imp.coffee.name || allBeans.length === 0) return null;
  const needle = _baNormText(imp.coffee.name);
  const tokens = needle.split(' ').filter((t) => t.length >= 4);
  let best = null;
  let bestScore = 0;
  for (const b of allBeans) {
    if (Number(b.remGrams || 0) <= 0.05) continue;
    const hay = _baNormText(`${b.name || ''} ${b.origin || ''} ${b.roaster || ''}`);
    if (!hay) continue;
    let score = 0;
    if (hay.includes(needle)) score += 10;
    for (const tk of tokens) {
      if (hay.includes(tk)) score += 2;
    }
    if (score > bestScore) {
      bestScore = score;
      best = b;
    }
  }
  return bestScore >= 2 ? best : null;
}

function _baSyncIceControls(isIced, icePct) {
  const icedSw = document.getElementById('poIcedSwitch');
  const iceSel = document.getElementById('poIcePctSel');
  if (icedSw) icedSw.checked = Boolean(isIced);
  if (isIced && iceSel) {
    if (typeof _poImpSyncIceOption === 'function') {
      _poImpSyncIceOption(iceSel, icePct);
    } else {
      iceSel.value = String(Math.round(icePct));
    }
  }
  if (iceSel) iceSel.hidden = !isIced;
  try {
    localStorage.setItem('po_iced_enabled', isIced ? '1' : '0');
    if (isIced) localStorage.setItem('po_ice_pct', String(Math.round(icePct)));
  } catch { }
}

function iniciarBrewAssistPourover() {
  const method = document.getElementById('poMethodSel')?.value || 'v60';
  const dose = parseFloat(String(document.getElementById('poDoseInp')?.value || '15').replace(',', '.')) || 15.0;
  const totalWater = parseFloat(String(document.getElementById('poWaterInp')?.value || '240').replace(',', '.')) || 240;
  const split = (typeof obtenerBalanceHieloPourover === 'function')
    ? obtenerBalanceHieloPourover(method, dose, totalWater)
    : { iced: false, icePct: 0, totalWater };
  const imp = (typeof obtenerRecetaImportadaPourover === 'function')
    ? obtenerRecetaImportadaPourover()
    : null;
  const ratio = (imp && imp.brew && Number(imp.brew.ratio) > 0)
    ? Number(imp.brew.ratio)
    : Number((totalWater / Math.max(1, dose)).toFixed(2));
  const targetDoseG = (imp && imp.brew && Number(imp.brew.doseG) > 0)
    ? Number(imp.brew.doseG)
    : dose;

  if (imp && (typeof poSelectedBeanId === 'undefined' || poSelectedBeanId === null)) {
    const matched = _baAutoMatchVaultBeanForRecipe(imp);
    if (matched) {
      poSelectedBeanId = Number(matched.id);
      const sel = document.getElementById('poBeanSel');
      if (sel) sel.value = String(matched.id);
      if (typeof seleccionarGranoPourover === 'function') seleccionarGranoPourover();
    }
  }

  const initBeanId = (typeof poSelectedBeanId !== 'undefined' && poSelectedBeanId !== null)
    ? Number(poSelectedBeanId)
    : null;

  poBrewAssist = crearEstadoBrewAssist({
    active: true,
    step: 'beans',
    ratio,
    targetDoseG,
    iced: Boolean(split.iced),
    icePct: split.iced ? (split.icePct || 40) : 0,
    autoAdvance: true,
    selectedBeanId: initBeanId,
    deductVault: initBeanId !== null,
    vaultDeducted: false
  });
  poBrewAssistRenderedStep = null;

  if (typeof reconectarHardwareEsp === 'function') {
    reconectarHardwareEsp(true);
  }
  poBrewAssistInternalReset = true;
  try {
    if (typeof comandoPourover === 'function') {
      comandoPourover('reset', false);
    }
  } finally {
    poBrewAssistInternalReset = false;
  }

  _baSyncLaunchBtn();
  renderizarBrewAssistPourover(0, null, true);
  const card = document.getElementById('poBrewAssistCard');
  if (card && typeof card.scrollIntoView === 'function') {
    card.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  _baToast('🧭 Brew Assist iniciado: pesa el café en grano y confirma tu bolsa', '#fbbf24');
}

function cancelarBrewAssistPourover(silent = false) {
  poBrewAssist = crearEstadoBrewAssist();
  poBrewAssistRenderedStep = null;
  const card = document.getElementById('poBrewAssistCard');
  if (card) {
    card.hidden = true;
    card.innerHTML = '';
  }
  _baSyncLaunchBtn();
  if (!silent) {
    _baToast('Brew Assist cerrado', '#94a3b8');
  }
}

function alternarAutoBrewAssistPourover() {
  poBrewAssist.autoAdvance = !poBrewAssist.autoAdvance;
  poBrewAssist.stableSinceMs = 0;
  renderizarBrewAssistPourover(0, null, true);
}

function seleccionarBolsaBrewAssist(val) {
  const nextId = (val === '' || val === null || val === undefined) ? null : Number(val);
  poBrewAssist.selectedBeanId = Number.isFinite(nextId) ? nextId : null;
  if (typeof poSelectedBeanId !== 'undefined') {
    poSelectedBeanId = poBrewAssist.selectedBeanId;
  }
  const mainSel = document.getElementById('poBeanSel');
  if (mainSel) {
    mainSel.value = poBrewAssist.selectedBeanId !== null ? String(poBrewAssist.selectedBeanId) : '';
  }
  if (typeof seleccionarGranoPourover === 'function') {
    seleccionarGranoPourover();
  }
  poBrewAssist.deductVault = poBrewAssist.selectedBeanId !== null;
  renderizarBrewAssistPourover(0, null, true);
}

function alternarDescuentoBrewAssist(checked) {
  poBrewAssist.deductVault = Boolean(checked);
  renderizarBrewAssistPourover(0, null, true);
}

function tararVasitoBrewAssistPourover() {
  if (!poBrewAssist.active) return;
  poBrewAssist.seenZeroAfterTare = false;
  poBrewAssist.tareWaitUntilMs = Date.now() + BA_TARE_WAIT_MS;
  poBrewAssist.stableSinceMs = 0;
  poBrewAssist.stableAnchorW = 0;
  if (typeof tararBalanzaPourover === 'function') {
    tararBalanzaPourover();
  }
  renderizarBrewAssistPourover(0, null, true);
  _baToast('⚖️ Vasito tarado (0.0g) — agrega el café en grano', '#fbbf24');
}

function confirmarGranosBrewAssistPourover(manualWeightOpt = null) {
  if (!poBrewAssist.active) return;
  const liveW = (typeof poLocal !== 'undefined' && poLocal) ? Number(poLocal.currentWeight || 0) : 0;
  const rawDose = (manualWeightOpt !== null && Number(manualWeightOpt) > 0)
    ? Number(manualWeightOpt)
    : (liveW >= BA_COFFEE_MIN_G ? liveW : poBrewAssist.targetDoseG);

  const calc = calcularAguaDesdeDosisBrewAssist(rawDose, poBrewAssist.ratio, poBrewAssist.iced, poBrewAssist.icePct, null);
  poBrewAssist.beansDoseG = calc.doseG;
  poBrewAssist.calculatedWaterG = calc.totalWaterG;
  poBrewAssist.targetIceG = calc.iceWaterG;
  poBrewAssist.pourWaterG = calc.pourWaterG;

  const doseEl = document.getElementById('poDoseInp');
  const waterEl = document.getElementById('poWaterInp');
  if (doseEl) doseEl.value = String(calc.doseG);
  if (waterEl) waterEl.value = String(calc.totalWaterG);
  if (typeof actualizarPreviewDescuentoPourover === 'function') {
    actualizarPreviewDescuentoPourover();
  }
  if (typeof enviarConfigPourover === 'function') {
    enviarConfigPourover(false);
  }

  const bean = _baGetActiveBean();
  if (
    poBrewAssist.deductVault &&
    !poBrewAssist.vaultDeducted &&
    bean &&
    typeof descontarGramosBovedaPourover === 'function'
  ) {
    poBrewAssist.vaultDeducted = true;
    descontarGramosBovedaPourover(false);
  }

  poBrewAssist.step = 'vessel';
  poBrewAssist.seenZeroAfterTare = false;
  poBrewAssist.tareWaitUntilMs = Date.now() + BA_TARE_WAIT_MS;
  poBrewAssist.stableSinceMs = 0;
  poBrewAssist.stableAnchorW = 0;

  renderizarBrewAssistPourover(0, calc, true);
  _baToast(`🫘 ${calc.doseG}g registrados · Retira el vasito y coloca jarra + método`, '#38bdf8');
}

function tararJarraBrewAssistPourover() {
  if (!poBrewAssist.active) return;
  const curW = (typeof poLocal !== 'undefined' && poLocal) ? Number(poLocal.currentWeight || 0) : 0;
  poBrewAssist.vesselWeightG = Number(Math.max(0, curW).toFixed(1));
  poBrewAssist.step = 'temp_mode';
  poBrewAssist.seenZeroAfterTare = false;
  poBrewAssist.tareWaitUntilMs = Date.now() + BA_TARE_WAIT_MS;
  poBrewAssist.stableSinceMs = 0;
  poBrewAssist.stableAnchorW = 0;
  if (typeof tararBalanzaPourover === 'function') {
    tararBalanzaPourover();
  }
  renderizarBrewAssistPourover(0, null, true);
  _baToast('⚖️ Jarra tarada (0.0g) — elige ¿Caliente o Con Hielo?', '#38bdf8');
}

function omitirJarraBrewAssistPourover() {
  if (!poBrewAssist.active) return;
  poBrewAssist.step = 'temp_mode';
  poBrewAssist.seenZeroAfterTare = false;
  poBrewAssist.tareWaitUntilMs = 0;
  poBrewAssist.stableSinceMs = 0;
  poBrewAssist.stableAnchorW = 0;
  renderizarBrewAssistPourover(0, null, true);
  _baToast('Paso 3: elige si prepararás Caliente o Con Hielo', '#38bdf8');
}

function elegirModalidadBrewAssistPourover(isIced, icePctOpt = null) {
  if (!poBrewAssist.active) return;
  const iceSelEl = document.getElementById('poBaIcePctSel');
  const rawPct = icePctOpt !== null && icePctOpt !== undefined
    ? Number(icePctOpt)
    : (iceSelEl ? Number(iceSelEl.value) : (poBrewAssist.icePct || 40));
  const pct = Math.round(_baClamp(rawPct || 40, 20, 60));

  poBrewAssist = aplicarModalidadBrewAssist(poBrewAssist, Boolean(isIced), pct);

  const imp = (typeof obtenerRecetaImportadaPourover === 'function')
    ? obtenerRecetaImportadaPourover()
    : null;
  if (imp && typeof aplicarVariacionRecetaImportada === 'function') {
    aplicarVariacionRecetaImportada({
      iced: Boolean(isIced),
      icePct: isIced ? pct : undefined
    });
    // Preserva la dosis real pesada en grano y su agua recalculada
    const doseEl = document.getElementById('poDoseInp');
    const waterEl = document.getElementById('poWaterInp');
    const baseDose = poBrewAssist.beansDoseG >= BA_COFFEE_MIN_G ? poBrewAssist.beansDoseG : poBrewAssist.targetDoseG;
    if (doseEl) doseEl.value = String(baseDose);
    if (waterEl) waterEl.value = String(poBrewAssist.calculatedWaterG);
    if (typeof actualizarPreviewDescuentoPourover === 'function') actualizarPreviewDescuentoPourover();
    if (typeof enviarConfigPourover === 'function') enviarConfigPourover(false);
  } else {
    _baSyncIceControls(Boolean(isIced), pct);
    const waterEl = document.getElementById('poWaterInp');
    if (waterEl) waterEl.value = String(poBrewAssist.calculatedWaterG);
    if (typeof enviarConfigPourover === 'function') enviarConfigPourover(false);
  }

  if (typeof tararBalanzaPourover === 'function') {
    tararBalanzaPourover();
  }
  poBrewAssist.tareWaitUntilMs = Date.now() + BA_TARE_WAIT_MS;
  poBrewAssist.seenZeroAfterTare = false;

  renderizarBrewAssistPourover(0, null, true);
  if (isIced) {
    _baToast(`🧊 Modo Hielo (${poBrewAssist.icePct}%): agrega ${poBrewAssist.targetIceG}g de hielo a la jarra`, '#38bdf8');
  } else {
    _baToast('🔥 Modo Caliente: agrega el café molido en el método (en 0.0g)', '#fbbf24');
  }
}

function confirmarHieloBrewAssistPourover(manualIceOpt = null) {
  if (!poBrewAssist.active) return;
  const liveW = (typeof poLocal !== 'undefined' && poLocal) ? Number(poLocal.currentWeight || 0) : 0;
  const rawIce = (manualIceOpt !== null && Number(manualIceOpt) > 0)
    ? Number(manualIceOpt)
    : (liveW >= 5.0 ? liveW : poBrewAssist.targetIceG);
  const baseDose = poBrewAssist.beansDoseG >= BA_COFFEE_MIN_G ? poBrewAssist.beansDoseG : poBrewAssist.targetDoseG;
  const calc = calcularAguaDesdeDosisBrewAssist(baseDose, poBrewAssist.ratio, true, poBrewAssist.icePct || 40, rawIce);

  poBrewAssist.actualIceG = calc.iceWaterG;
  poBrewAssist.calculatedWaterG = calc.totalWaterG;
  poBrewAssist.pourWaterG = calc.pourWaterG;
  poBrewAssist.icePct = calc.icePct;
  poBrewAssist.step = 'grounds';
  poBrewAssist.seenZeroAfterTare = false;
  poBrewAssist.tareWaitUntilMs = Date.now() + BA_TARE_WAIT_MS;
  poBrewAssist.stableSinceMs = 0;
  poBrewAssist.stableAnchorW = 0;

  _baSyncIceControls(true, calc.icePct);
  const waterEl = document.getElementById('poWaterInp');
  if (waterEl) waterEl.value = String(calc.totalWaterG);
  if (typeof enviarConfigPourover === 'function') enviarConfigPourover(false);
  if (typeof tararBalanzaPourover === 'function') tararBalanzaPourover();

  renderizarBrewAssistPourover(0, calc, true);
  _baToast(`🧊 Hielo fijado (${calc.iceWaterG}g) → ${calc.pourWaterG}g cal. · Agrega el café molido`, '#10b981');
}

function confirmarMolidoBrewAssistPourover(manualWeightOpt = null) {
  if (!poBrewAssist.active) return;
  const liveW = (typeof poLocal !== 'undefined' && poLocal) ? Number(poLocal.currentWeight || 0) : 0;
  const fallbackDose = poBrewAssist.beansDoseG >= BA_COFFEE_MIN_G ? poBrewAssist.beansDoseG : poBrewAssist.targetDoseG;
  const rawDose = (manualWeightOpt !== null && Number(manualWeightOpt) > 0)
    ? Number(manualWeightOpt)
    : (liveW >= BA_COFFEE_MIN_G ? liveW : fallbackDose);

  const fixedIce = (poBrewAssist.iced && poBrewAssist.actualIceG > 0) ? poBrewAssist.actualIceG : null;
  const calc = calcularAguaDesdeDosisBrewAssist(rawDose, poBrewAssist.ratio, poBrewAssist.iced, poBrewAssist.icePct, fixedIce);

  poBrewAssist.measuredGroundsG = calc.doseG;
  poBrewAssist.calculatedWaterG = calc.totalWaterG;
  poBrewAssist.pourWaterG = calc.pourWaterG;
  poBrewAssist.icePct = calc.icePct;
  poBrewAssist.step = 'armed';
  poBrewAssist.stableSinceMs = 0;
  poBrewAssist.stableAnchorW = 0;

  const doseEl = document.getElementById('poDoseInp');
  const waterEl = document.getElementById('poWaterInp');
  if (doseEl) doseEl.value = String(calc.doseG);
  if (waterEl) waterEl.value = String(calc.totalWaterG);
  if (poBrewAssist.iced) _baSyncIceControls(true, calc.icePct);
  if (typeof actualizarPreviewDescuentoPourover === 'function') actualizarPreviewDescuentoPourover();
  if (typeof enviarConfigPourover === 'function') enviarConfigPourover(false);
  if (typeof comandoPourover === 'function') comandoPourover('arm', true);

  renderizarBrewAssistPourover(100, calc, true);
  const splitMsg = calc.iced
    ? `${calc.pourWaterG}g cal. + ${calc.iceWaterG}g hielo`
    : `${calc.totalWaterG}g`;
  _baToast(`🎯 ${calc.doseG}g · 1:${calc.ratio} → ${splitMsg} · Tarado y esperando 1er chorro`, '#10b981');
}

function _baStepperHtml(step, iced) {
  const order = iced
    ? ['beans', 'vessel', 'temp_mode', 'ice', 'grounds', 'armed']
    : ['beans', 'vessel', 'temp_mode', 'grounds', 'armed'];
  const labels = iced
    ? ['Granos', 'Jarra', 'Modo', 'Hielo', 'Molido', 'Extracción']
    : ['Granos', 'Jarra', 'Modo', 'Molido', 'Extracción'];
  const curIdx = (step === 'brewing' || step === 'done') ? order.length : order.indexOf(step);
  return `<div class="po-ba-stepper" role="list" aria-label="Progreso Brew Assist">${labels.map((lbl, i) => {
    const cls = i < curIdx ? 'is-done' : (i === curIdx ? 'is-current' : '');
    return `<div class="po-ba-step ${cls}" role="listitem"><span>${i + 1}</span><b>${lbl}</b></div>`;
  }).join('')}</div>`;
}

function _baBuildVaultSelectHtml() {
  const allBeans = (typeof vaultBeansCache !== 'undefined' && Array.isArray(vaultBeansCache)) ? vaultBeansCache : [];
  const activeBean = _baGetActiveBean();
  const selId = activeBean ? Number(activeBean.id) : null;
  const opts = [`<option value="">-- Sin descontar de la bóveda --</option>`];
  allBeans.forEach((b) => {
    const rem = Math.max(0, Number(b.remGrams || 0));
    const isSelected = selId !== null && Number(b.id) === selId;
    const disabled = rem <= 0.05 && !isSelected ? ' disabled' : '';
    const sel = isSelected ? ' selected' : '';
    opts.push(`<option value="${b.id}"${sel}${disabled}>${_baEscape(b.name)} (${rem.toFixed(1)}g disp.)</option>`);
  });
  const stockTxt = activeBean
    ? `Stock: <b>${Math.max(0, Number(activeBean.remGrams || 0)).toFixed(1)}g</b>`
    : 'Sin bolsa seleccionada';
  const chkAttr = poBrewAssist.deductVault ? ' checked' : '';
  const chkDis = activeBean ? '' : ' disabled';
  return `
    <div class="po-ba-vault-row">
      <div class="po-ba-vault-select-wrap">
        <label for="poBaBeanSel">Bolsa de Bóveda</label>
        <select id="poBaBeanSel" class="report-select" onchange="seleccionarBolsaBrewAssist(this.value)">${opts.join('')}</select>
      </div>
      <div class="po-ba-vault-meta">
        <span>${stockTxt}</span>
        <label class="po-ba-deduct-lbl">
          <input type="checkbox"${chkAttr}${chkDis} onchange="alternarDescuentoBrewAssist(this.checked)">
          Descontar al confirmar
        </label>
      </div>
    </div>
  `;
}

function renderizarBrewAssistPourover(progressPct = 0, liveCalc = null, forceRebuild = false) {
  if (typeof document === 'undefined') return;
  const card = document.getElementById('poBrewAssistCard');
  if (!card) return;
  if (!poBrewAssist.active || poBrewAssist.step === 'idle') {
    card.hidden = true;
    card.innerHTML = '';
    poBrewAssistRenderedStep = null;
    return;
  }

  const ba = poBrewAssist;
  const src = (typeof obtenerEstadoBalanzaPourover === 'function')
    ? obtenerEstadoBalanzaPourover()
    : { connected: false, label: 'Sin balanza' };
  const liveW = (typeof poLocal !== 'undefined' && poLocal) ? Number(poLocal.currentWeight || 0) : 0;
  const isCompact = (ba.step === 'armed' || ba.step === 'brewing' || ba.step === 'done');

  card.hidden = false;
  card.classList.toggle('is-compact', isCompact);
  card.classList.remove(
    'is-step-beans', 'is-step-vessel', 'is-step-temp_mode',
    'is-step-ice', 'is-step-grounds', 'is-step-armed', 'is-step-brewing', 'is-step-done'
  );
  card.classList.add(`is-step-${ba.step}`);

  if (!forceRebuild && poBrewAssistRenderedStep === ba.step) {
    const wEl = card.querySelector('[data-ba="weight"]');
    if (wEl) wEl.textContent = `${liveW.toFixed(1)} g`;
    const fillEl = card.querySelector('[data-ba="stable-fill"]');
    if (fillEl) fillEl.style.inlineSize = `${progressPct}%`;
    const hintEl = card.querySelector('[data-ba="hint"]');
    if (hintEl) {
      if (!src.connected && !isCompact && ba.step !== 'temp_mode') {
        hintEl.textContent = `⚠️ Balanza no conectada (${src.label}). Conéctala o avanza con el botón.`;
      } else if (ba.step === 'beans') {
        hintEl.textContent = !ba.seenZeroAfterTare
          ? '⏳ Tarando vasito a 0.0g… (o pulsa «Tarar vasito»)'
          : (progressPct > 0
            ? `Fijando grano y descontando bóveda… ${progressPct}%`
            : `Agrega ~${ba.targetDoseG}g de café en grano (auto-confirma al estabilizar 1.8 s).`);
      } else if (ba.step === 'vessel') {
        hintEl.textContent = !ba.seenZeroAfterTare
          ? 'Retira el vasito dosificador (≤ 2.0g) y coloca la jarra + método.'
          : (progressPct > 0
            ? `Estabilizando jarra… ${progressPct}% (auto-tara en breve)`
            : 'Coloca la jarra + método y espera 1.2 s para auto-tara.');
      } else if (ba.step === 'ice') {
        hintEl.textContent = !ba.seenZeroAfterTare
          ? '⏳ Esperando lectura 0.0g tras la tara…'
          : (progressPct > 0
            ? `Fijando hielo real… ${progressPct}%`
            : `Agrega ~${ba.targetIceG}g de hielo (se recalcula el agua caliente en vivo).`);
      } else if (ba.step === 'grounds') {
        hintEl.textContent = !ba.seenZeroAfterTare
          ? '⏳ Esperando lectura 0.0g tras la tara…'
          : (progressPct > 0
            ? `Fijando café molido y armando… ${progressPct}%`
            : `Vierte el café molido (~${ba.beansDoseG || ba.targetDoseG}g) en el método.`);
      }
    }
    const calcEl = card.querySelector('[data-ba="calc"]');
    if (calcEl && ba.step === 'beans') {
      const c = liveCalc || calcularAguaDesdeDosisBrewAssist(
        liveW >= 4 ? liveW : ba.targetDoseG,
        ba.ratio,
        ba.iced,
        ba.icePct,
        null
      );
      calcEl.innerHTML =
        `<span>${liveCalc ? 'Agua estimada en vivo' : 'Objetivo de referencia'} (1:${c.ratio})</span>` +
        `<strong>${c.totalWaterG}g agua total${ba.iced ? ` (hielo ~${c.icePct}%)` : ''}</strong>`;
    } else if (calcEl && ba.step === 'ice') {
      const baseDose = ba.beansDoseG >= BA_COFFEE_MIN_G ? ba.beansDoseG : ba.targetDoseG;
      const c = liveCalc || calcularAguaDesdeDosisBrewAssist(baseDose, ba.ratio, true, ba.icePct || 40, null);
      calcEl.innerHTML =
        `<span>${liveCalc ? `Hielo real: ${c.iceWaterG}g (${c.icePct}%)` : `Meta de hielo: ${ba.targetIceG}g`}</span>` +
        `<strong>Agua caliente: ${c.pourWaterG}g (Total ${c.totalWaterG}g)</strong>`;
    } else if (calcEl && ba.step === 'grounds') {
      const fixedIce = (ba.iced && ba.actualIceG > 0) ? ba.actualIceG : null;
      const c = liveCalc || calcularAguaDesdeDosisBrewAssist(
        liveW >= 4 ? liveW : (ba.beansDoseG || ba.targetDoseG),
        ba.ratio,
        ba.iced,
        ba.icePct,
        fixedIce
      );
      const retDiff = (ba.beansDoseG >= BA_COFFEE_MIN_G && liveW >= 4)
        ? ` · Retención ${(ba.beansDoseG - liveW).toFixed(1)}g`
        : '';
      calcEl.innerHTML =
        `<span>${liveCalc ? 'Recálculo final' : 'Objetivo'} (1:${c.ratio})${retDiff}</span>` +
        `<strong>${c.iced ? `${c.pourWaterG}g cal. + ${c.iceWaterG}g hielo` : `${c.totalWaterG}g agua total`}</strong>`;
    }
    return;
  }

  const totalStepsTxt = ba.iced ? '5' : '4';
  const headControls = `
    <div class="po-ba-head-actions">
      <button type="button" class="ikape-mini-btn" onclick="alternarAutoBrewAssistPourover()">${ba.autoAdvance ? '🤖 Auto ON' : '✋ Manual'}</button>
      <button type="button" class="ikape-mini-btn" style="color:#fca5a5;" onclick="cancelarBrewAssistPourover(false)">✖</button>
    </div>
  `;

  let bodyHtml = '';
  if (ba.step === 'beans') {
    const c = liveCalc || calcularAguaDesdeDosisBrewAssist(
      liveW >= 4 ? liveW : ba.targetDoseG, ba.ratio, ba.iced, ba.icePct, null
    );
    bodyHtml = `
      <div class="po-ba-head">
        <div>
          <div class="po-ba-eyebrow">🧭 BREW ASSIST · PASO 1 DE ${totalStepsTxt}</div>
          <h3 class="po-ba-title">Pesa el café en grano y confirma la bolsa</h3>
        </div>
        ${headControls}
      </div>
      ${_baStepperHtml(ba.step, ba.iced)}
      ${_baBuildVaultSelectHtml()}
      <div class="po-ba-body">
        <div class="po-ba-weight-wrap">
          <div class="po-ba-weight-big" data-ba="weight">${liveW.toFixed(1)} g</div>
          <div class="po-ba-stable-track" aria-hidden="true"><div class="po-ba-stable-fill" data-ba="stable-fill" style="inline-size:${progressPct}%;"></div></div>
          <div class="po-ba-hint" data-ba="hint">${src.connected ? (!ba.seenZeroAfterTare ? '⏳ Esperando 0.0g (o pulsa «Tarar vasito»).' : `Agrega ~${ba.targetDoseG}g de café en grano (auto-confirma al estabilizar 1.8 s).`) : `⚠️ Balanza no conectada (${_baEscape(src.label)}).`}</div>
        </div>
        <div class="po-ba-calc-box" data-ba="calc">
          <span>${liveCalc ? 'Agua estimada en vivo' : 'Objetivo de referencia'} (1:${c.ratio})</span>
          <strong>${c.totalWaterG}g agua total${ba.iced ? ` (hielo ~${c.icePct}%)` : ''}</strong>
        </div>
      </div>
      <div class="po-ba-actions">
        <button type="button" class="btn btn-hero-pump" style="padding:8px 12px; font-size:12px;" onclick="confirmarGranosBrewAssistPourover()">✔ Confirmar grano y pasar a jarra</button>
        <button type="button" class="btn" style="padding:8px 12px; font-size:12px;" onclick="tararVasitoBrewAssistPourover()">⚖️ Tarar vasito 0.0g</button>
        <button type="button" class="btn" style="padding:8px 12px; font-size:12px;" onclick="confirmarGranosBrewAssistPourover(${ba.targetDoseG})">Usar ${ba.targetDoseG}g</button>
      </div>
    `;
  } else if (ba.step === 'vessel') {
    const grinderHint = _baGetGrinderReminder();
    bodyHtml = `
      <div class="po-ba-head">
        <div>
          <div class="po-ba-eyebrow">🧭 BREW ASSIST · PASO 2 DE ${totalStepsTxt} · Grano ${ba.beansDoseG}g ${ba.vaultDeducted ? '✔ descontado' : ''}</div>
          <h3 class="po-ba-title">Muele el café y coloca la jarra + método</h3>
        </div>
        ${headControls}
      </div>
      ${_baStepperHtml(ba.step, ba.iced)}
      <div class="po-ba-body">
        <div class="po-ba-weight-wrap">
          <div class="po-ba-weight-big" data-ba="weight">${liveW.toFixed(1)} g</div>
          <div class="po-ba-stable-track" aria-hidden="true"><div class="po-ba-stable-fill" data-ba="stable-fill" style="inline-size:${progressPct}%;"></div></div>
          <div class="po-ba-hint" data-ba="hint">${src.connected ? 'Retira el vasito (≤ 2.0g), coloca jarra + método y espera 1.2 s para auto-tara.' : `⚠️ Balanza no conectada (${_baEscape(src.label)}).`}</div>
        </div>
        <div class="po-ba-calc-box">
          <span>⚙️ Ajuste de molienda activo</span>
          <strong>${_baEscape(grinderHint)}</strong>
        </div>
      </div>
      <div class="po-ba-actions">
        <button type="button" class="btn btn-hero-pump" style="padding:8px 12px; font-size:12px;" onclick="tararJarraBrewAssistPourover()">⚖️ Tarar jarra ahora</button>
        <button type="button" class="btn" style="padding:8px 12px; font-size:12px;" onclick="omitirJarraBrewAssistPourover()">Ya está en 0.0g ›</button>
      </div>
    `;
  } else if (ba.step === 'temp_mode') {
    const recIcePct = ba.icePct || 40;
    const baseDose = ba.beansDoseG >= BA_COFFEE_MIN_G ? ba.beansDoseG : ba.targetDoseG;
    const hotCalc = calcularAguaDesdeDosisBrewAssist(baseDose, ba.ratio, false, 0, null);
    const iceCalc = calcularAguaDesdeDosisBrewAssist(baseDose, ba.ratio, true, recIcePct, null);
    bodyHtml = `
      <div class="po-ba-head">
        <div>
          <div class="po-ba-eyebrow">🧭 BREW ASSIST · PASO 3 · Grano ${baseDose}g · Jarra ${ba.vesselWeightG > 0 ? `${ba.vesselWeightG}g tarada` : 'lista'}</div>
          <h3 class="po-ba-title">¿Prepararás café Caliente o Con Hielo?</h3>
        </div>
        ${headControls}
      </div>
      ${_baStepperHtml(ba.step, ba.iced)}
      <div class="po-ba-mode-grid">
        <button type="button" class="po-ba-mode-btn${!ba.iced ? ' is-recommended' : ''}" onclick="elegirModalidadBrewAssistPourover(false)">
          <strong>🔥 Caliente</strong>
          <span>${hotCalc.totalWaterG}g agua total (1:${ba.ratio})</span>
          <small>Salta directo a pesar café molido</small>
        </button>
        <button type="button" class="po-ba-mode-btn is-ice${ba.iced ? ' is-recommended' : ''}" onclick="elegirModalidadBrewAssistPourover(true)">
          <strong>🧊 Con Hielo (Flash Brew)</strong>
          <span>${iceCalc.iceWaterG}g hielo + ${iceCalc.pourWaterG}g cal.</span>
          <small>Siguiente paso: pesar el hielo en la jarra</small>
        </button>
      </div>
      <div class="po-ba-actions" style="align-items:center;">
        <label for="poBaIcePctSel" style="font-size:11.5px; color:#cbd5e1;">% hielo si eliges frío:</label>
        <select id="poBaIcePctSel" class="report-select" style="width:auto;">
          <option value="30"${recIcePct === 30 ? ' selected' : ''}>30% Hielo</option>
          <option value="35"${recIcePct === 35 ? ' selected' : ''}>35% Hielo</option>
          <option value="40"${recIcePct === 40 ? ' selected' : ''}>40% Hielo</option>
          <option value="45"${recIcePct === 45 ? ' selected' : ''}>45% Hielo</option>
          <option value="50"${recIcePct === 50 ? ' selected' : ''}>50% Hielo</option>
        </select>
      </div>
    `;
  } else if (ba.step === 'ice') {
    const baseDose = ba.beansDoseG >= BA_COFFEE_MIN_G ? ba.beansDoseG : ba.targetDoseG;
    const c = liveCalc || calcularAguaDesdeDosisBrewAssist(baseDose, ba.ratio, true, ba.icePct || 40, null);
    bodyHtml = `
      <div class="po-ba-head">
        <div>
          <div class="po-ba-eyebrow">🧭 BREW ASSIST · PASO 4 DE 5 · 🧊 FLASH BREW</div>
          <h3 class="po-ba-title">Agrega ~${ba.targetIceG}g de hielo a la jarra</h3>
        </div>
        ${headControls}
      </div>
      ${_baStepperHtml(ba.step, true)}
      <div class="po-ba-body">
        <div class="po-ba-weight-wrap">
          <div class="po-ba-weight-big" data-ba="weight">${liveW.toFixed(1)} g</div>
          <div class="po-ba-stable-track" aria-hidden="true"><div class="po-ba-stable-fill" data-ba="stable-fill" style="inline-size:${progressPct}%;"></div></div>
          <div class="po-ba-hint" data-ba="hint">${src.connected ? (!ba.seenZeroAfterTare ? '⏳ Esperando lectura 0.0g tras la tara…' : `Agrega ~${ba.targetIceG}g de hielo (auto-confirma y tara al estabilizar 1.8 s).`) : `⚠️ Balanza no conectada (${_baEscape(src.label)}).`}</div>
        </div>
        <div class="po-ba-calc-box" data-ba="calc">
          <span>${liveCalc ? `Hielo real: ${c.iceWaterG}g (${c.icePct}%)` : `Meta de hielo: ${ba.targetIceG}g`}</span>
          <strong>Agua caliente: ${c.pourWaterG}g (Total ${c.totalWaterG}g)</strong>
        </div>
      </div>
      <div class="po-ba-actions">
        <button type="button" class="btn btn-hero-pump" style="padding:8px 12px; font-size:12px;" onclick="confirmarHieloBrewAssistPourover()">✔ Fijar hielo y tarar</button>
        <button type="button" class="btn" style="padding:8px 12px; font-size:12px;" onclick="confirmarHieloBrewAssistPourover(${ba.targetIceG})">Usar ${ba.targetIceG}g</button>
      </div>
    `;
  } else if (ba.step === 'grounds') {
    const fixedIce = (ba.iced && ba.actualIceG > 0) ? ba.actualIceG : null;
    const baseDose = ba.beansDoseG >= BA_COFFEE_MIN_G ? ba.beansDoseG : ba.targetDoseG;
    const c = liveCalc || calcularAguaDesdeDosisBrewAssist(baseDose, ba.ratio, ba.iced, ba.icePct, fixedIce);
    const stepNum = ba.iced ? '5 DE 5' : '4 DE 4';
    bodyHtml = `
      <div class="po-ba-head">
        <div>
          <div class="po-ba-eyebrow">🧭 BREW ASSIST · PASO ${stepNum}${ba.iced ? ` · 🧊 ${ba.actualIceG}g hielo tarado` : ''}</div>
          <h3 class="po-ba-title">Agrega el café molido en el método</h3>
        </div>
        ${headControls}
      </div>
      ${_baStepperHtml(ba.step, ba.iced)}
      <div class="po-ba-body">
        <div class="po-ba-weight-wrap">
          <div class="po-ba-weight-big" data-ba="weight">${liveW.toFixed(1)} g</div>
          <div class="po-ba-stable-track" aria-hidden="true"><div class="po-ba-stable-fill" data-ba="stable-fill" style="inline-size:${progressPct}%;"></div></div>
          <div class="po-ba-hint" data-ba="hint">${src.connected ? (!ba.seenZeroAfterTare ? '⏳ Esperando lectura 0.0g tras la tara…' : `Vierte el café molido (~${baseDose}g). Auto-confirma y arma al estabilizar 1.8 s.`) : `⚠️ Balanza no conectada (${_baEscape(src.label)}).`}</div>
        </div>
        <div class="po-ba-calc-box" data-ba="calc">
          <span>${liveCalc ? 'Recálculo final' : 'Objetivo'} (1:${c.ratio})</span>
          <strong>${c.iced ? `${c.pourWaterG}g cal. + ${c.iceWaterG}g hielo` : `${c.totalWaterG}g agua total`}</strong>
        </div>
      </div>
      <div class="po-ba-actions">
        <button type="button" class="btn btn-hero-pump" style="padding:8px 12px; font-size:12px;" onclick="confirmarMolidoBrewAssistPourover()">✔ Fijar molido, tarar y armar</button>
        <button type="button" class="btn" style="padding:8px 12px; font-size:12px;" onclick="confirmarMolidoBrewAssistPourover(${baseDose})">Usar ${baseDose}g</button>
      </div>
    `;
  } else {
    const waterSummary = ba.iced
      ? `${ba.pourWaterG}g cal. + ${ba.actualIceG || ba.targetIceG}g hielo`
      : `${ba.calculatedWaterG}g agua`;
    const badgeTxt = ba.step === 'armed'
      ? '🎯 0.0g ARMADO · Esperando 1er chorro de agua'
      : (ba.step === 'brewing' ? '● EXTRACCIÓN EN CURSO' : '✔ EXTRACCIÓN FINALIZADA');
    const beanTxt = ba.vaultDeducted ? ' · Bóveda ✔' : '';
    const retTxt = (ba.beansDoseG > 0 && ba.measuredGroundsG > 0 && Math.abs(ba.beansDoseG - ba.measuredGroundsG) >= 0.1)
      ? ` (ret. ${(ba.beansDoseG - ba.measuredGroundsG).toFixed(1)}g)`
      : '';
    bodyHtml = `
      <div class="po-ba-ribbon">
        <div class="po-ba-ribbon-info">
          <strong>${badgeTxt}</strong>
          <span>${ba.vesselWeightG > 0 ? `Jarra ${ba.vesselWeightG}g · ` : ''}Café <b>${ba.measuredGroundsG || ba.beansDoseG}g</b>${retTxt} · 1:${ba.ratio} → <b>${waterSummary}</b>${beanTxt}</span>
        </div>
        <div class="po-ba-head-actions">
          <button type="button" class="ikape-mini-btn" onclick="iniciarBrewAssistPourover()">↺ Repetir</button>
          <button type="button" class="ikape-mini-btn" style="color:#fca5a5;" onclick="cancelarBrewAssistPourover(true)">✖</button>
        </div>
      </div>
    `;
  }

  card.innerHTML = bodyHtml;
  poBrewAssistRenderedStep = ba.step;
}

function actualizarBrewAssistPourover(payload, split) {
  if (!poBrewAssist.active || poBrewAssist.step === 'idle') {
    const card = typeof document !== 'undefined' ? document.getElementById('poBrewAssistCard') : null;
    if (card && !card.hidden) {
      card.hidden = true;
      card.innerHTML = '';
      poBrewAssistRenderedStep = null;
    }
    return;
  }

  // Sincroniza si el usuario cambió hielo/porcentaje antes de elegir modalidad
  if (split && (poBrewAssist.step === 'beans' || poBrewAssist.step === 'vessel')) {
    poBrewAssist.iced = Boolean(split.iced);
    poBrewAssist.icePct = split.iced ? (split.icePct || 40) : 0;
  }

  const src = (typeof obtenerEstadoBalanzaPourover === 'function')
    ? obtenerEstadoBalanzaPourover()
    : { connected: false };
  const liveW = Math.max(0, Number(payload?.currentWeight ?? (typeof poLocal !== 'undefined' ? poLocal.currentWeight : 0) ?? 0));
  const st = Number(payload?.state ?? (typeof poLocal !== 'undefined' ? poLocal.state : 0) ?? 0);

  const res = procesarTickBrewAssist(poBrewAssist, {
    nowMs: Date.now(),
    weightG: liveW,
    connected: Boolean(src.connected),
    brewState: st
  });
  poBrewAssist = res.nextState;

  if (res.action === 'confirm_beans') {
    confirmarGranosBrewAssistPourover(poBrewAssist.beansDoseG);
    return;
  }
  if (res.action === 'tare_vessel') {
    if (typeof tararBalanzaPourover === 'function') tararBalanzaPourover();
    _baToast(`⚖️ Jarra detectada (${poBrewAssist.vesselWeightG}g) · Tarada a 0.0g — ¿Caliente o Con Hielo?`, '#38bdf8');
    renderizarBrewAssistPourover(0, null, true);
    return;
  }
  if (res.action === 'confirm_ice') {
    confirmarHieloBrewAssistPourover(poBrewAssist.actualIceG);
    return;
  }
  if (res.action === 'confirm_grounds') {
    confirmarMolidoBrewAssistPourover(poBrewAssist.measuredGroundsG);
    return;
  }
  renderizarBrewAssistPourover(res.progressPct, res.liveCalc, false);
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    crearEstadoBrewAssist,
    calcularAguaDesdeDosisBrewAssist,
    aplicarModalidadBrewAssist,
    procesarTickBrewAssist
  };
}
