// ==========================================
// BREW ASSIST POUR-OVER (ESTILO BALANZA INTELIGENTE)
// Flujo: Jarra + Dripper -> Auto-Tara -> Pesar Café -> Ratio -> Armado -> 1er Chorro
// ==========================================

const BA_VESSEL_MIN_G = 20.0;
const BA_VESSEL_TOL_G = 0.6;
const BA_VESSEL_STABLE_MS = 1200;

const BA_COFFEE_MIN_G = 5.0;
const BA_COFFEE_MAX_G = 75.0;
const BA_COFFEE_TOL_G = 0.3;
const BA_COFFEE_STABLE_MS = 1800;

const BA_TARE_WAIT_MS = 1000;

let poBrewAssistInternalReset = false;
let poBrewAssistRenderedStep = null;

function crearEstadoBrewAssist(opts = {}) {
  const ratioRaw = Number(opts.ratio || 16);
  const ratio = Number.isFinite(ratioRaw) ? Math.max(5, Math.min(25, Number(ratioRaw.toFixed(2)))) : 16;
  const targetDoseG = Number.isFinite(Number(opts.targetDoseG)) ? Math.max(5, Math.min(75, Number(opts.targetDoseG))) : 15;
  const iced = Boolean(opts.iced);
  const icePct = iced ? Math.max(20, Math.min(60, Math.round(Number(opts.icePct || 40)))) : 0;
  return {
    active: Boolean(opts.active),
    step: opts.step || (opts.active ? 'vessel' : 'idle'), // 'idle' | 'vessel' | 'coffee' | 'armed' | 'brewing' | 'done'
    ratio,
    targetDoseG,
    iced,
    icePct,
    autoAdvance: opts.autoAdvance !== false,
    vesselWeightG: 0,
    measuredDoseG: 0,
    calculatedWaterG: 0,
    iceWaterG: 0,
    pourWaterG: 0,
    seenZeroAfterTare: false,
    tareWaitUntilMs: 0,
    stableAnchorW: 0,
    stableSinceMs: 0
  };
}

let poBrewAssist = crearEstadoBrewAssist();

function calcularAguaDesdeDosisBrewAssist(doseG, ratio, iced = false, icePct = 40) {
  const d = Number(Math.max(5, Math.min(75, Number(doseG || 15))).toFixed(1));
  const r = Number(Math.max(5, Math.min(25, Number(ratio || 16))).toFixed(2));
  let totalWaterG = Math.max(50, Math.min(1500, Math.round(d * r)));
  const isIced = Boolean(iced);
  let pct = 0;
  let iceWaterG = 0;
  let pourWaterG = totalWaterG;
  if (isIced) {
    pct = Math.max(20, Math.min(60, Math.round(Number(icePct || 40))));
    iceWaterG = Math.round(totalWaterG * (pct / 100));
    pourWaterG = Math.max(40, totalWaterG - iceWaterG);
    totalWaterG = pourWaterG + iceWaterG;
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

  if (next.step === 'vessel') {
    if (next.autoAdvance && connected && nowMs >= next.tareWaitUntilMs && weightG >= BA_VESSEL_MIN_G) {
      if (next.stableSinceMs > 0 && Math.abs(weightG - next.stableAnchorW) <= BA_VESSEL_TOL_G) {
        const elapsed = Math.max(0, nowMs - next.stableSinceMs);
        progressPct = Math.min(100, Math.round((elapsed / BA_VESSEL_STABLE_MS) * 100));
        if (elapsed >= BA_VESSEL_STABLE_MS) {
          next.vesselWeightG = Number(weightG.toFixed(1));
          next.step = 'coffee';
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
  } else if (next.step === 'coffee') {
    if (weightG <= 0.6) {
      next.seenZeroAfterTare = true;
    }
    if (next.seenZeroAfterTare && weightG >= 4.0 && weightG <= BA_COFFEE_MAX_G) {
      liveCalc = calcularAguaDesdeDosisBrewAssist(weightG, next.ratio, next.iced, next.icePct);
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
          const calc = calcularAguaDesdeDosisBrewAssist(weightG, next.ratio, next.iced, next.icePct);
          liveCalc = calc;
          next.measuredDoseG = calc.doseG;
          next.calculatedWaterG = calc.totalWaterG;
          next.iceWaterG = calc.iceWaterG;
          next.pourWaterG = calc.pourWaterG;
          next.step = 'armed';
          next.stableSinceMs = 0;
          next.stableAnchorW = 0;
          action = 'confirm_coffee';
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

function _baSyncLaunchBtn() {
  if (typeof document === 'undefined') return;
  const btn = document.getElementById('btnPoBrewAssist');
  if (!btn) return;
  btn.classList.toggle('is-active', Boolean(poBrewAssist.active));
  btn.setAttribute('aria-pressed', poBrewAssist.active ? 'true' : 'false');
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

  poBrewAssist = crearEstadoBrewAssist({
    active: true,
    step: 'vessel',
    ratio,
    targetDoseG,
    iced: Boolean(split.iced),
    icePct: split.iced ? (split.icePct || 40) : 0,
    autoAdvance: true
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
  _baToast('🧭 Brew Assist iniciado: coloca la jarra + dripper', '#38bdf8');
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

function tararJarraBrewAssistPourover() {
  if (!poBrewAssist.active) return;
  const curW = (typeof poLocal !== 'undefined' && poLocal) ? Number(poLocal.currentWeight || 0) : 0;
  poBrewAssist.vesselWeightG = Number(Math.max(0, curW).toFixed(1));
  poBrewAssist.step = 'coffee';
  poBrewAssist.seenZeroAfterTare = false;
  poBrewAssist.tareWaitUntilMs = Date.now() + BA_TARE_WAIT_MS;
  poBrewAssist.stableSinceMs = 0;
  poBrewAssist.stableAnchorW = 0;
  if (typeof tararBalanzaPourover === 'function') {
    tararBalanzaPourover();
  }
  renderizarBrewAssistPourover(0, null, true);
  _baToast('⚖️ Jarra tarada (0.0g) — agrega el café molido', '#10b981');
}

function omitirJarraBrewAssistPourover() {
  if (!poBrewAssist.active) return;
  poBrewAssist.step = 'coffee';
  poBrewAssist.seenZeroAfterTare = true;
  poBrewAssist.tareWaitUntilMs = 0;
  poBrewAssist.stableSinceMs = 0;
  poBrewAssist.stableAnchorW = 0;
  renderizarBrewAssistPourover(0, null, true);
  _baToast('Paso 2: agrega el café molido sobre la balanza en 0.0g', '#38bdf8');
}

function confirmarDosisBrewAssistPourover(manualWeightOpt = null) {
  if (!poBrewAssist.active) return;
  const liveW = (typeof poLocal !== 'undefined' && poLocal) ? Number(poLocal.currentWeight || 0) : 0;
  const rawDose = (manualWeightOpt !== null && Number(manualWeightOpt) > 0)
    ? Number(manualWeightOpt)
    : (liveW >= BA_COFFEE_MIN_G ? liveW : poBrewAssist.targetDoseG);

  const calc = calcularAguaDesdeDosisBrewAssist(rawDose, poBrewAssist.ratio, poBrewAssist.iced, poBrewAssist.icePct);
  poBrewAssist.measuredDoseG = calc.doseG;
  poBrewAssist.calculatedWaterG = calc.totalWaterG;
  poBrewAssist.iceWaterG = calc.iceWaterG;
  poBrewAssist.pourWaterG = calc.pourWaterG;
  poBrewAssist.step = 'armed';
  poBrewAssist.stableSinceMs = 0;
  poBrewAssist.stableAnchorW = 0;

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
  if (typeof comandoPourover === 'function') {
    comandoPourover('arm', true);
  }
  renderizarBrewAssistPourover(100, calc, true);
  const splitMsg = calc.iced
    ? `${calc.pourWaterG}g cal. + ${calc.iceWaterG}g hielo`
    : `${calc.totalWaterG}g`;
  _baToast(`🎯 ${calc.doseG}g · 1:${calc.ratio} → ${splitMsg} · Tarado y esperando 1er chorro`, '#10b981');
}

function alternarAutoBrewAssistPourover() {
  poBrewAssist.autoAdvance = !poBrewAssist.autoAdvance;
  poBrewAssist.stableSinceMs = 0;
  renderizarBrewAssistPourover(0, null, true);
}

function _baStepperHtml(step) {
  const order = ['vessel', 'coffee', 'armed', 'brewing'];
  const curIdx = step === 'done' ? 4 : order.indexOf(step);
  const labels = ['Jarra + Tara', 'Café + Ratio', '0.0g Armado', 'Extracción'];
  return `<div class="po-ba-stepper" role="list" aria-label="Progreso Brew Assist">${labels.map((lbl, i) => {
    const cls = i < curIdx ? 'is-done' : (i === curIdx ? 'is-current' : '');
    return `<div class="po-ba-step ${cls}" role="listitem"><span>${i + 1}</span><b>${lbl}</b></div>`;
  }).join('')}</div>`;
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
  card.classList.remove('is-step-vessel', 'is-step-coffee', 'is-step-armed', 'is-step-brewing', 'is-step-done');
  card.classList.add(`is-step-${ba.step}`);

  if (!forceRebuild && poBrewAssistRenderedStep === ba.step) {
    const wEl = card.querySelector('[data-ba="weight"]');
    if (wEl) wEl.textContent = `${liveW.toFixed(1)} g`;
    const fillEl = card.querySelector('[data-ba="stable-fill"]');
    if (fillEl) fillEl.style.inlineSize = `${progressPct}%`;
    const hintEl = card.querySelector('[data-ba="hint"]');
    if (hintEl) {
      if (!src.connected && !isCompact) {
        hintEl.textContent = `⚠️ Balanza no conectada (${src.label}). Conéctala o avanza con el botón.`;
      } else if (ba.step === 'vessel') {
        hintEl.textContent = progressPct > 0
          ? `Estabilizando jarra… ${progressPct}% (auto-tara en breve)`
          : (ba.autoAdvance ? 'Coloca la jarra + dripper y espera 1.2 s para auto-tara.' : 'Auto-avance pausado: pulsa «Tarar jarra».');
      } else if (ba.step === 'coffee') {
        hintEl.textContent = !ba.seenZeroAfterTare
          ? '⏳ Esperando lectura 0.0g tras la tara…'
          : (progressPct > 0
            ? `Fijando dosis real… ${progressPct}%`
            : `Agrega ~${ba.targetDoseG}g de café molido (se auto-confirma al estabilizar 1.8 s).`);
      }
    }
    const calcEl = card.querySelector('[data-ba="calc"]');
    if (calcEl && ba.step === 'coffee') {
      const c = liveCalc || calcularAguaDesdeDosisBrewAssist(
        liveW >= 4 ? liveW : ba.targetDoseG,
        ba.ratio,
        ba.iced,
        ba.icePct
      );
      const isLive = Boolean(liveCalc);
      calcEl.innerHTML =
        `<span>${isLive ? 'Agua calculada en vivo' : 'Objetivo de referencia'} (1:${c.ratio})</span>` +
        `<strong>${c.iced ? `${c.pourWaterG}g cal. + ${c.iceWaterG}g hielo = ${c.totalWaterG}g` : `${c.totalWaterG}g agua total`}</strong>`;
    }
    return;
  }

  let bodyHtml = '';
  if (ba.step === 'vessel') {
    bodyHtml = `
      <div class="po-ba-head">
        <div>
          <div class="po-ba-eyebrow">🧭 BREW ASSIST · PASO 1 DE 3</div>
          <h3 class="po-ba-title">Coloca la jarra y el método${ba.iced ? ' (con hielo)' : ''}</h3>
        </div>
        <div class="po-ba-head-actions">
          <button type="button" class="ikape-mini-btn" onclick="alternarAutoBrewAssistPourover()">${ba.autoAdvance ? '🤖 Auto ON' : '✋ Manual'}</button>
          <button type="button" class="ikape-mini-btn" style="color:#fca5a5;" onclick="cancelarBrewAssistPourover(false)">✖</button>
        </div>
      </div>
      ${_baStepperHtml(ba.step)}
      <div class="po-ba-body">
        <div class="po-ba-weight-wrap">
          <div class="po-ba-weight-big" data-ba="weight">${liveW.toFixed(1)} g</div>
          <div class="po-ba-stable-track" aria-hidden="true"><div class="po-ba-stable-fill" data-ba="stable-fill" style="inline-size:${progressPct}%;"></div></div>
          <div class="po-ba-hint" data-ba="hint">${src.connected ? 'Coloca la jarra + dripper y espera 1.2 s para auto-tara.' : `⚠️ Balanza no conectada (${_baEscape(src.label)}). Conéctala o avanza con el botón.`}</div>
        </div>
        <div class="po-ba-calc-box">
          <span>Receta / Ratio base</span>
          <strong>1:${ba.ratio} · meta ~${ba.targetDoseG}g${ba.iced ? ` · 🧊 ${ba.icePct}% hielo` : ''}</strong>
        </div>
      </div>
      <div class="po-ba-actions">
        <button type="button" class="btn btn-hero-pump" style="padding:8px 12px; font-size:12px;" onclick="tararJarraBrewAssistPourover()">⚖️ Tarar jarra ahora</button>
        <button type="button" class="btn" style="padding:8px 12px; font-size:12px;" onclick="omitirJarraBrewAssistPourover()">Ya está en 0.0g ›</button>
      </div>
    `;
  } else if (ba.step === 'coffee') {
    const c = liveCalc || calcularAguaDesdeDosisBrewAssist(
      liveW >= 4 ? liveW : ba.targetDoseG,
      ba.ratio,
      ba.iced,
      ba.icePct
    );
    bodyHtml = `
      <div class="po-ba-head">
        <div>
          <div class="po-ba-eyebrow">🧭 BREW ASSIST · PASO 2 DE 3${ba.vesselWeightG > 0 ? ` · Jarra ${ba.vesselWeightG}g tarada` : ''}</div>
          <h3 class="po-ba-title">Agrega el café molido</h3>
        </div>
        <div class="po-ba-head-actions">
          <button type="button" class="ikape-mini-btn" onclick="alternarAutoBrewAssistPourover()">${ba.autoAdvance ? '🤖 Auto ON' : '✋ Manual'}</button>
          <button type="button" class="ikape-mini-btn" style="color:#fca5a5;" onclick="cancelarBrewAssistPourover(false)">✖</button>
        </div>
      </div>
      ${_baStepperHtml(ba.step)}
      <div class="po-ba-body">
        <div class="po-ba-weight-wrap">
          <div class="po-ba-weight-big" data-ba="weight">${liveW.toFixed(1)} g</div>
          <div class="po-ba-stable-track" aria-hidden="true"><div class="po-ba-stable-fill" data-ba="stable-fill" style="inline-size:${progressPct}%;"></div></div>
          <div class="po-ba-hint" data-ba="hint">${!ba.seenZeroAfterTare ? '⏳ Esperando lectura 0.0g tras la tara…' : `Agrega ~${ba.targetDoseG}g de café molido (se auto-confirma al estabilizar 1.8 s).`}</div>
        </div>
        <div class="po-ba-calc-box" data-ba="calc">
          <span>${liveCalc ? 'Agua calculada en vivo' : 'Objetivo de referencia'} (1:${c.ratio})</span>
          <strong>${c.iced ? `${c.pourWaterG}g cal. + ${c.iceWaterG}g hielo = ${c.totalWaterG}g` : `${c.totalWaterG}g agua total`}</strong>
        </div>
      </div>
      <div class="po-ba-actions">
        <button type="button" class="btn btn-hero-pump" style="padding:8px 12px; font-size:12px;" onclick="confirmarDosisBrewAssistPourover()">✔ Fijar dosis, tarar y armar</button>
        <button type="button" class="btn" style="padding:8px 12px; font-size:12px;" onclick="confirmarDosisBrewAssistPourover(${ba.targetDoseG})">Usar ${ba.targetDoseG}g</button>
      </div>
    `;
  } else {
    const waterSummary = ba.iced
      ? `${ba.pourWaterG}g cal. + ${ba.iceWaterG}g hielo`
      : `${ba.calculatedWaterG}g agua`;
    const badgeTxt = ba.step === 'armed'
      ? '🎯 0.0g ARMADO · Esperando 1er chorro de agua'
      : (ba.step === 'brewing' ? '● EXTRACCIÓN EN CURSO' : '✔ EXTRACCIÓN FINALIZADA');
    bodyHtml = `
      <div class="po-ba-ribbon">
        <div class="po-ba-ribbon-info">
          <strong>${badgeTxt}</strong>
          <span>${ba.vesselWeightG > 0 ? `Jarra ${ba.vesselWeightG}g · ` : ''}Café <b>${ba.measuredDoseG}g</b> · 1:${ba.ratio} → <b>${waterSummary}</b></span>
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

  // Sincroniza si el usuario cambió hielo/porcentaje mientras pesa jarra o café
  if (split && (poBrewAssist.step === 'vessel' || poBrewAssist.step === 'coffee')) {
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

  if (res.action === 'tare_vessel') {
    if (typeof tararBalanzaPourover === 'function') tararBalanzaPourover();
    _baToast(`⚖️ Jarra detectada (${poBrewAssist.vesselWeightG}g) · Tarada a 0.0g — agrega el café`, '#10b981');
    renderizarBrewAssistPourover(0, null, true);
    return;
  }
  if (res.action === 'confirm_coffee') {
    confirmarDosisBrewAssistPourover(poBrewAssist.measuredDoseG);
    return;
  }
  renderizarBrewAssistPourover(res.progressPct, res.liveCalc, false);
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    crearEstadoBrewAssist,
    calcularAguaDesdeDosisBrewAssist,
    procesarTickBrewAssist
  };
}
