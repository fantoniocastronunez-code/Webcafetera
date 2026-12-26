// ==========================================
// IMPORTADOR TEMPORAL DE RECETAS POUR-OVER (.JSON)
// Esquema: esp-resso-pourover-recipe/v1
// Solo en memoria (NO persiste en localStorage)
// ==========================================

const PO_RECIPE_SCHEMA_ID = 'esp-resso-pourover-recipe/v1';

const PO_VALID_METHODS = [
  'v60', 'v60_hoff', 'v60_46',
  'origami', 'ori_wave', 'ori_clar',
  'sw_god', 'sw_imm', 'sw_hyb', 'sw_cc',
  'b75_fast', 'b75_4p', 'b75_mel',
  'aeropress', 'ap_hoff', 'ap_inv', 'ap_ice',
  'custom'
];

let poImportedRecipe = null;
let poImportingSyncLock = false;
let poImportedInstanceSeq = 0;
let poImportedRenderedInstanceId = null;
let poImportedChecklistState = {};

function _poImpEscapeHtml(str) {
  if (typeof escapeHtmlSafe === 'function') return escapeHtmlSafe(str);
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function _poImpToast(msg, color) {
  if (typeof mostrarToastIkape === 'function') mostrarToastIkape(msg, color);
  else if (typeof mostrarToast === 'function') mostrarToast(msg, color, 2800);
}

function _poImpFmtSec(sec) {
  const total = Math.max(0, Math.round(Number(sec || 0)));
  const m = Math.floor(total / 60);
  const s = String(total % 60).padStart(2, '0');
  return `${m}:${s}`;
}

function _poImpNum(val, fallback = null) {
  if (val === null || val === undefined || val === '') return fallback;
  const n = Number(String(val).replace(',', '.').trim());
  return Number.isFinite(n) ? n : fallback;
}

function _poImpStr(val, fallback = '') {
  if (val === null || val === undefined) return fallback;
  return String(val).trim();
}

function _poImpInferBaseMethod(rawBase, rawDripper, rawStyle) {
  const b = _poImpStr(rawBase).toLowerCase();
  if (PO_VALID_METHODS.includes(b)) return b;
  const probe = `${b} ${_poImpStr(rawDripper)} ${_poImpStr(rawStyle)}`.toLowerCase();
  if (/switch/.test(probe)) {
    if (/god|dios|kasuya/.test(probe)) return 'sw_god';
    if (/inmer|immer/.test(probe)) return 'sw_imm';
    if (/chronicler|cc/.test(probe)) return 'sw_cc';
    return 'sw_hyb';
  }
  if (/b75|cama\s*plana|flat/.test(probe)) {
    if (/4\s*pulso|claridad/.test(probe)) return 'b75_4p';
    if (/2\s*vert|dulzura|mel/.test(probe)) return 'b75_mel';
    return 'b75_fast';
  }
  if (/origami/.test(probe)) {
    if (/wave|kalita/.test(probe)) return 'ori_wave';
    if (/claridad|clar/.test(probe)) return 'ori_clar';
    return 'origami';
  }
  if (/aeropress|aero\s*press/.test(probe)) {
    if (/ice|hielo|flash/.test(probe)) return 'ap_ice';
    if (/inv/.test(probe)) return 'ap_inv';
    if (/hoff/.test(probe)) return 'ap_hoff';
    return 'aeropress';
  }
  if (/v60/.test(probe)) {
    if (/4:?6|kasuya/.test(probe)) return 'v60_46';
    if (/hoff/.test(probe)) return 'v60_hoff';
    return 'v60';
  }
  return 'custom';
}

function _poImpStripJsonFences(text) {
  let clean = String(text ?? '').trim();
  const fenceMatch = clean.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenceMatch && fenceMatch[1]) {
    clean = fenceMatch[1].trim();
  }
  return clean;
}

function _poImpNormGrinderEntry(entry) {
  if (entry === null || entry === undefined || entry === '') return null;
  if (typeof entry === 'number' || typeof entry === 'string') {
    const val = _poImpNum(entry, null);
    if (val === null || val <= 0) return null;
    return { value: Math.round(val), range: null, note: '' };
  }
  if (typeof entry === 'object') {
    const val = _poImpNum(entry.value ?? entry.setting ?? entry.clicks ?? entry.dial, null);
    if (val === null || val <= 0) return null;
    let range = null;
    if (Array.isArray(entry.range) && entry.range.length >= 2) {
      const r0 = _poImpNum(entry.range[0], null);
      const r1 = _poImpNum(entry.range[1], null);
      if (r0 !== null && r1 !== null) {
        const lo = Math.round(Math.min(r0, r1));
        const hi = Math.round(Math.max(r0, r1));
        range = [lo, hi];
      }
    }
    return {
      value: Math.round(val),
      range,
      note: _poImpStr(entry.note)
    };
  }
  return null;
}

function validarYNormalizarRecetaPourover(raw) {
  let obj = raw;
  if (typeof raw === 'string') {
    const cleaned = _poImpStripJsonFences(raw);
    if (!cleaned) {
      return { ok: false, error: 'El contenido JSON está vacío.' };
    }
    try {
      obj = JSON.parse(cleaned);
    } catch (err) {
      return { ok: false, error: `JSON inválido: ${(err && err.message) || 'error de sintaxis'}` };
    }
  }

  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return { ok: false, error: 'El archivo debe contener un objeto JSON de receta.' };
  }

  if (obj.schema && String(obj.schema).trim() !== PO_RECIPE_SCHEMA_ID) {
    return { ok: false, error: `Esquema no compatible (${obj.schema}). Se esperaba ${PO_RECIPE_SCHEMA_ID}.` };
  }

  const rawCoffee = (obj.coffee && typeof obj.coffee === 'object') ? obj.coffee : {};
  const rawMethod = (obj.method && typeof obj.method === 'object') ? obj.method : {};
  const rawBrew = (obj.brew && typeof obj.brew === 'object') ? obj.brew : {};
  const rawWater = (obj.water && typeof obj.water === 'object') ? obj.water : null;
  const rawGrinders = (obj.grinders && typeof obj.grinders === 'object') ? obj.grinders : {};
  const rawDial = (obj.dialIn && typeof obj.dialIn === 'object') ? obj.dialIn : {};

  // Dosis y agua
  const doseG = _poImpNum(rawBrew.doseG ?? obj.doseG ?? obj.dose, null);
  if (doseG === null || doseG < 5 || doseG > 60) {
    return { ok: false, error: 'La dosis de café (brew.doseG) debe estar entre 5g y 60g.' };
  }

  let totalWaterG = _poImpNum(rawBrew.totalWaterG ?? obj.totalWaterG ?? obj.waterG, null);
  const rawPourW = _poImpNum(rawBrew.pourWaterG, null);
  const rawIceW = _poImpNum(rawBrew.iceWaterG, null);
  const rawRatio = _poImpNum(rawBrew.ratio, null);

  if (totalWaterG === null) {
    if (rawPourW !== null && rawIceW !== null) totalWaterG = rawPourW + rawIceW;
    else if (rawPourW !== null) totalWaterG = rawPourW;
    else if (rawRatio !== null && rawRatio >= 5 && rawRatio <= 25) totalWaterG = Math.round(doseG * rawRatio);
  }
  if (totalWaterG === null || totalWaterG < 50 || totalWaterG > 1000) {
    return { ok: false, error: 'El agua total (brew.totalWaterG) debe estar entre 50g y 1000g.' };
  }
  totalWaterG = Math.round(totalWaterG);

  const iced = Boolean(rawBrew.iced || (rawIceW !== null && rawIceW > 0));
  let icePct = 0;
  let iceWaterG = 0;
  let pourWaterG = totalWaterG;
  if (iced) {
    const reqPct = _poImpNum(rawBrew.icePct, null);
    if (reqPct !== null && reqPct >= 20 && reqPct <= 60) {
      icePct = Math.round(reqPct);
      iceWaterG = (rawIceW !== null && rawIceW > 0) ? Math.round(rawIceW) : Math.round(totalWaterG * (icePct / 100));
    } else if (rawIceW !== null && rawIceW > 0) {
      iceWaterG = Math.round(rawIceW);
      icePct = Math.max(20, Math.min(60, Math.round((iceWaterG / totalWaterG) * 100)));
    } else {
      icePct = 40;
      iceWaterG = Math.round(totalWaterG * 0.4);
    }
    pourWaterG = (rawPourW !== null && rawPourW >= 40) ? Math.round(rawPourW) : Math.max(40, totalWaterG - iceWaterG);
    totalWaterG = pourWaterG + iceWaterG;
  }

  const ratio = Number((totalWaterG / doseG).toFixed(2));
  const tempC = _poImpNum(rawBrew.tempC, null);

  let flowRangeGs = null;
  if (Array.isArray(rawBrew.flowRangeGs) && rawBrew.flowRangeGs.length >= 2) {
    const f0 = _poImpNum(rawBrew.flowRangeGs[0], null);
    const f1 = _poImpNum(rawBrew.flowRangeGs[1], null);
    if (f0 !== null && f1 !== null && f1 > 0) {
      flowRangeGs = [
        Number(Math.max(0.5, Math.min(f0, f1)).toFixed(1)),
        Number(Math.min(10.0, Math.max(f0, f1)).toFixed(1))
      ];
    }
  }

  // Etapas (obligatorio >= 1)
  if (!Array.isArray(obj.stages) || obj.stages.length === 0) {
    return { ok: false, error: 'La receta debe incluir al menos una etapa en "stages".' };
  }

  let prevEnd = 0;
  let prevTargetW = 0;
  const stages = [];
  for (let i = 0; i < obj.stages.length; i++) {
    const s = obj.stages[i];
    if (!s || typeof s !== 'object') {
      return { ok: false, error: `La etapa #${i + 1} no es un objeto válido.` };
    }
    const startRaw = _poImpNum(s.startSec, prevEnd);
    const startSec = Math.max(0, Math.round(startRaw));
    const endRaw = _poImpNum(s.endSec, null);
    const endSec = (endRaw !== null && Math.round(endRaw) > startSec)
      ? Math.round(endRaw)
      : (startSec + 30);

    const rawTargetW = _poImpNum(s.targetW, null);
    const rawPourG = _poImpNum(s.pourG, null);
    let targetW;
    if (rawTargetW !== null) {
      targetW = Math.round(rawTargetW);
    } else if (rawPourG !== null) {
      targetW = Math.round(prevTargetW + Math.max(0, rawPourG));
    } else {
      targetW = prevTargetW;
    }
    if (targetW < prevTargetW) targetW = prevTargetW;
    const pourG = (rawPourG !== null && rawPourG >= 0)
      ? Math.round(rawPourG)
      : Math.max(0, targetW - prevTargetW);

    let pourEndSec = _poImpNum(s.pourEndSec, null);
    if (pourEndSec !== null) {
      pourEndSec = Math.max(startSec, Math.min(endSec, Math.round(pourEndSec)));
    } else if (pourG > 0) {
      const midFlow = flowRangeGs ? ((flowRangeGs[0] + flowRangeGs[1]) / 2) : 4.5;
      const estPourSec = Math.max(4, Math.round(pourG / Math.max(1.5, midFlow)));
      pourEndSec = Math.min(endSec, startSec + estPourSec);
    } else {
      pourEndSec = startSec;
    }

    const rawValve = _poImpStr(s.valve).toLowerCase();
    let valve = '';
    if (/abiert|open/.test(rawValve)) valve = 'open';
    else if (/cerrad|close/.test(rawValve)) valve = 'closed';

    stages.push({
      name: _poImpStr(s.name, `Etapa ${i + 1}`),
      startSec,
      pourEndSec,
      endSec,
      pourG,
      targetW,
      tempC: _poImpNum(s.tempC, null),
      flowGs: _poImpStr(s.flowGs),
      valve,
      technique: _poImpStr(s.technique),
      tip: _poImpStr(s.tip)
    });
    prevEnd = endSec;
    prevTargetW = targetW;
  }

  // Asegura coherencia de la meta de la última etapa si venía vacía
  if (stages[stages.length - 1].targetW <= 0) {
    stages[stages.length - 1].targetW = pourWaterG;
    stages[stages.length - 1].pourG = pourWaterG;
  }

  const targetTimeSec = Math.max(
    stages[stages.length - 1].endSec,
    Math.round(_poImpNum(rawBrew.targetTimeSec, stages[stages.length - 1].endSec))
  );

  // Agua RO opcional
  let water = null;
  if (rawWater && (_poImpNum(rawWater.khPpm, null) !== null || _poImpNum(rawWater.ghPpm, null) !== null || _poImpStr(rawWater.label))) {
    const khVal = _poImpNum(rawWater.khPpm, null);
    const ghVal = _poImpNum(rawWater.ghPpm, null);
    water = {
      profileId: _poImpStr(rawWater.profileId),
      label: _poImpStr(rawWater.label),
      khPpm: khVal !== null ? Math.max(0, Math.min(150, Math.round(khVal))) : null,
      ghPpm: ghVal !== null ? Math.max(0, Math.min(250, Math.round(ghVal))) : null,
      kettleVolMl: _poImpNum(rawWater.kettleVolMl, null) !== null
        ? Math.max(100, Math.min(5000, Math.round(_poImpNum(rawWater.kettleVolMl, 800))))
        : null,
      note: _poImpStr(rawWater.note)
    };
  }

  // Molinillos
  const recGrinderRaw = _poImpStr(rawGrinders.recommended).toLowerCase();
  const validGrinders = ['df54', 'm40', 'r3', 'whirly'];
  const grinders = {
    recommended: validGrinders.includes(recGrinderRaw) ? recGrinderRaw : '',
    texture: _poImpStr(rawGrinders.texture),
    df54: _poImpNormGrinderEntry(rawGrinders.df54),
    m40: _poImpNormGrinderEntry(rawGrinders.m40),
    r3: _poImpNormGrinderEntry(rawGrinders.r3),
    whirly: _poImpNormGrinderEntry(rawGrinders.whirly)
  };

  // Checklist
  const prepChecklist = Array.isArray(obj.prepChecklist)
    ? obj.prepChecklist.map((x) => _poImpStr(x)).filter(Boolean)
    : [];

  const baseMethod = _poImpInferBaseMethod(rawMethod.baseMethod, rawMethod.dripper, rawMethod.style);
  const coffeeName = _poImpStr(rawCoffee.name);
  const title = _poImpStr(obj.title) || (coffeeName ? `Receta · ${coffeeName}` : `Receta Pour-Over (${baseMethod.toUpperCase()})`);

  const recipe = {
    schema: PO_RECIPE_SCHEMA_ID,
    id: _poImpStr(obj.id, `po_${Date.now()}`),
    title,
    createdAt: _poImpStr(obj.createdAt),
    coffee: {
      name: coffeeName,
      roaster: _poImpStr(rawCoffee.roaster),
      origin: _poImpStr(rawCoffee.origin),
      variety: _poImpStr(rawCoffee.variety),
      altitude: _poImpStr(rawCoffee.altitude),
      process: _poImpStr(rawCoffee.process),
      roastLevel: _poImpStr(rawCoffee.roastLevel),
      roastDate: _poImpStr(rawCoffee.roastDate),
      tastingNotes: _poImpStr(rawCoffee.tastingNotes)
    },
    method: {
      baseMethod,
      dripper: _poImpStr(rawMethod.dripper),
      filter: _poImpStr(rawMethod.filter),
      style: _poImpStr(rawMethod.style),
      rationale: _poImpStr(rawMethod.rationale)
    },
    brew: {
      doseG: Number(doseG.toFixed(1)),
      totalWaterG,
      ratio,
      iced,
      icePct,
      iceWaterG,
      pourWaterG,
      tempC: tempC !== null ? Number(Math.max(60, Math.min(100, tempC)).toFixed(1)) : null,
      targetTimeSec,
      flowRangeGs
    },
    water,
    grinders,
    prepChecklist,
    stages,
    dialIn: {
      ifSour: _poImpStr(rawDial.ifSour),
      ifBitter: _poImpStr(rawDial.ifBitter),
      ifSlowDrawdown: _poImpStr(rawDial.ifSlowDrawdown),
      ifFastDrawdown: _poImpStr(rawDial.ifFastDrawdown)
    },
    notes: _poImpStr(obj.notes)
  };

  return { ok: true, recipe };
}

function escalarEtapasRecetaImportada(recipe, targetPourW, icedSplit = null) {
  if (!recipe || !Array.isArray(recipe.stages) || recipe.stages.length === 0) return [];
  const baseFinalW = Math.max(
    1,
    Number(recipe.stages[recipe.stages.length - 1].targetW || recipe.brew?.pourWaterG || 240)
  );
  const tgt = Math.max(40, Number(targetPourW || baseFinalW));
  const scale = tgt / baseFinalW;
  const keepExact = Math.abs(scale - 1) < 0.01;

  let prevW = 0;
  const out = recipe.stages.map((s, idx) => {
    const isLast = (idx === recipe.stages.length - 1);
    const scaledTarget = keepExact
      ? Math.round(s.targetW)
      : (isLast ? Math.round(tgt) : Math.max(prevW, Math.round(s.targetW * scale)));
    const scaledPour = keepExact
      ? Math.round(s.pourG)
      : Math.max(0, scaledTarget - prevW);
    prevW = scaledTarget;
    return {
      name: s.name,
      startSec: s.startSec,
      pourEndSec: s.pourEndSec,
      endSec: s.endSec,
      pourG: scaledPour,
      targetW: scaledTarget,
      tempC: s.tempC,
      flowGs: s.flowGs,
      valve: s.valve,
      technique: s.technique,
      tip: s.tip || (s.technique ? `${s.technique} hasta ${scaledTarget}g` : `Lleva el peso a ${scaledTarget}g`)
    };
  });

  if (icedSplit && icedSplit.iced && out.length > 0 && !/hielo/i.test(out[0].tip)) {
    out[0] = {
      ...out[0],
      tip: `🧊 Hielo ${icedSplit.iceWater}g en jarra (tara a 0.0g) · ${out[0].tip}`
    };
  }
  return out;
}

function obtenerRecetaImportadaPourover() {
  return poImportedRecipe;
}

function _poImpSyncIceOption(iceSel, icePct) {
  if (!iceSel) return;
  const pctStr = String(Math.round(Number(icePct || 40)));
  const existing = Array.from(iceSel.options).find((o) => o.value === pctStr);
  Array.from(iceSel.querySelectorAll('option[data-custom-ice="1"]')).forEach((o) => {
    if (o.value !== pctStr) o.remove();
  });
  if (!existing) {
    const opt = document.createElement('option');
    opt.value = pctStr;
    opt.dataset.customIce = '1';
    opt.textContent = `${pctStr}% Hielo · ${100 - Number(pctStr)}% Cal.`;
    iceSel.appendChild(opt);
  }
  iceSel.value = pctStr;
}

function aplicarRecetaImportadaPourover(rawOrObj) {
  const res = validarYNormalizarRecetaPourover(rawOrObj);
  if (!res.ok) {
    _poImpToast(`⚠️ ${res.error}`, '#ef4444');
    return false;
  }

  const recipe = res.recipe;
  recipe._instanceId = ++poImportedInstanceSeq;
  poImportedRecipe = recipe;
  poImportedRenderedInstanceId = null;
  poImportedChecklistState = {};

  poImportingSyncLock = true;
  try {
    const methEl = document.getElementById('poMethodSel');
    if (methEl) {
      const hasOpt = Array.from(methEl.options).some((o) => o.value === recipe.method.baseMethod);
      methEl.value = hasOpt ? recipe.method.baseMethod : 'custom';
    }
    const doseEl = document.getElementById('poDoseInp');
    if (doseEl) doseEl.value = String(recipe.brew.doseG);

    const waterEl = document.getElementById('poWaterInp');
    if (waterEl) waterEl.value = String(recipe.brew.totalWaterG);

    const icedSw = document.getElementById('poIcedSwitch');
    const iceSel = document.getElementById('poIcePctSel');
    if (icedSw) icedSw.checked = Boolean(recipe.brew.iced);
    if (recipe.brew.iced && iceSel) {
      _poImpSyncIceOption(iceSel, recipe.brew.icePct);
    }

    // Agua RO (KH / GH)
    if (recipe.water && (recipe.water.khPpm !== null || recipe.water.ghPpm !== null)) {
      const khEl = document.getElementById('poTargetKhInp');
      const ghEl = document.getElementById('poTargetGhInp');
      const profEl = document.getElementById('poWaterProfileSel');
      const volEl = document.getElementById('poKettleVolInp');
      if (recipe.water.khPpm !== null && khEl) khEl.value = String(recipe.water.khPpm);
      if (recipe.water.ghPpm !== null && ghEl) ghEl.value = String(recipe.water.ghPpm);
      if (recipe.water.kettleVolMl !== null && volEl) volEl.value = String(recipe.water.kettleVolMl);
      if (profEl && typeof PO_WATER_PROFILES !== 'undefined') {
        const matchKey = Object.keys(PO_WATER_PROFILES).find((k) => {
          const p = PO_WATER_PROFILES[k];
          return p.kh !== null && p.gh !== null && p.kh === recipe.water.khPpm && p.gh === recipe.water.ghPpm;
        });
        if (recipe.water.profileId && PO_WATER_PROFILES[recipe.water.profileId] &&
            PO_WATER_PROFILES[recipe.water.profileId].kh === recipe.water.khPpm &&
            PO_WATER_PROFILES[recipe.water.profileId].gh === recipe.water.ghPpm) {
          profEl.value = recipe.water.profileId;
        } else {
          profEl.value = matchKey || 'custom';
        }
      }
      if (typeof actualizarCalculadoraAguaPourover === 'function') {
        actualizarCalculadoraAguaPourover();
      }
    }

    // Molinillo recomendado
    if (recipe.grinders && recipe.grinders.recommended &&
        typeof PO_GRINDERS !== 'undefined' && PO_GRINDERS[recipe.grinders.recommended]) {
      const gSel = document.getElementById('poGrinderSel');
      if (gSel) gSel.value = recipe.grinders.recommended;
      try {
        if (typeof PO_GRINDER_SELECTED_KEY !== 'undefined') {
          localStorage.setItem(PO_GRINDER_SELECTED_KEY, recipe.grinders.recommended);
        }
      } catch { }
    }

    // Tueste sugerido (solo si el usuario tenía 'auto' o si coincide)
    if (recipe.coffee.roastLevel && typeof normalizarTuestePourover === 'function') {
      const roastNorm = normalizarTuestePourover(recipe.coffee.roastLevel);
      const roastSel = document.getElementById('poRoastOverrideSel');
      if (roastSel) {
        const mapVal = roastNorm === 'claro' ? 'Claro' : (roastNorm === 'oscuro' ? 'Oscuro' : 'Medio');
        roastSel.value = mapVal;
      }
    }

    const detailsEl = document.getElementById('poRecipePasteDetails');
    if (detailsEl && detailsEl.open) detailsEl.open = false;

    const statusBadge = document.getElementById('poRecipeLoadedStatus');
    if (statusBadge) {
      statusBadge.hidden = false;
      statusBadge.textContent = `Activa: ${recipe.title}`;
    }

    renderizarFichaRecetaImportada(0, 0);
    if (typeof enviarConfigPourover === 'function') {
      enviarConfigPourover(false);
    }
    if (typeof actualizarPreviewDescuentoPourover === 'function') {
      actualizarPreviewDescuentoPourover();
    }
  } finally {
    poImportingSyncLock = false;
  }

  _poImpToast(`📄 Receta cargada: ${recipe.title}`, '#10b981');
  const panel = document.getElementById('poImportedRecipePanel');
  if (panel && typeof panel.scrollIntoView === 'function') {
    panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  return true;
}

function limpiarRecetaImportadaPourover(silent = false) {
  poImportedRecipe = null;
  poImportedRenderedInstanceId = null;
  poImportedChecklistState = {};
  const panel = document.getElementById('poImportedRecipePanel');
  if (panel) {
    panel.hidden = true;
    panel.innerHTML = '';
  }
  const pasteEl = document.getElementById('poRecipePasteInp');
  if (pasteEl) pasteEl.value = '';
  const statusBadge = document.getElementById('poRecipeLoadedStatus');
  if (statusBadge) {
    statusBadge.hidden = true;
    statusBadge.textContent = '';
  }
  if (!poImportingSyncLock && typeof enviarConfigPourover === 'function') {
    enviarConfigPourover(true);
  }
  if (!silent) {
    _poImpToast('Receta JSON retirada — volviste a los presets integrados', '#94a3b8');
  }
}

function manejarArchivoRecetaPourover(fileList) {
  const file = fileList && fileList[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    aplicarRecetaImportadaPourover(String(reader.result || ''));
  };
  reader.onerror = () => {
    _poImpToast('No se pudo leer el archivo seleccionado.', '#ef4444');
  };
  reader.readAsText(file, 'utf-8');
}

function cargarRecetaPouroverDesdeTexto() {
  const inp = document.getElementById('poRecipePasteInp');
  const txt = inp ? inp.value : '';
  if (!txt || !txt.trim()) {
    _poImpToast('Pega primero el JSON de tu receta.', '#f59e0b');
    return;
  }
  aplicarRecetaImportadaPourover(txt);
}

function aplicarCaudalRecetaAEntrenador() {
  const rng = poImportedRecipe?.brew?.flowRangeGs;
  if (!Array.isArray(rng) || rng.length < 2) {
    _poImpToast('Esta receta no define rango de caudal.', '#f59e0b');
    return;
  }
  if (typeof aplicarPresetEntrenador === 'function') {
    aplicarPresetEntrenador(rng[0], rng[1]);
    _poImpToast(`🎯 Entrenador ajustado a ${rng[0].toFixed(1)}–${rng[1].toFixed(1)} g/s`, '#10b981');
  }
}

function actualizarEstadoVivoFichaRecetaImportada(elapsedSec = 0, brewState = 0, scaledStages = null) {
  if (!poImportedRecipe) return;
  const panel = document.getElementById('poImportedRecipePanel');
  if (!panel || panel.hidden) return;
  if (poImportedRenderedInstanceId !== poImportedRecipe._instanceId) {
    renderizarFichaRecetaImportada(elapsedSec, brewState, scaledStages);
    return;
  }

  const rows = panel.querySelectorAll('tr[data-stage-idx]');
  const st = Number(brewState || 0);
  const el = Number(elapsedSec || 0);
  rows.forEach((tr) => {
    const idx = Number(tr.getAttribute('data-stage-idx'));
    const s = (Array.isArray(scaledStages) && scaledStages[idx]) || poImportedRecipe.stages[idx];
    if (!s) return;
    const isCurrent = st === 2 && el >= s.startSec && el < s.endSec;
    const isDone = (st === 2 && el >= s.endSec) || st === 3;
    tr.classList.toggle('is-current', isCurrent);
    tr.classList.toggle('is-done', isDone && !isCurrent);

    if (Array.isArray(scaledStages) && scaledStages[idx]) {
      const pourCell = tr.querySelector('[data-cell="pour"]');
      const tgtCell = tr.querySelector('[data-cell="target"]');
      if (pourCell) pourCell.textContent = scaledStages[idx].pourG > 0 ? `+${scaledStages[idx].pourG}g` : '—';
      if (tgtCell) tgtCell.textContent = `${scaledStages[idx].targetW}g`;
    }
  });
}

function renderizarFichaRecetaImportada(elapsedSec = 0, brewState = 0, scaledStagesOverride = null) {
  const panel = document.getElementById('poImportedRecipePanel');
  if (!panel) return;
  if (!poImportedRecipe) {
    panel.hidden = true;
    panel.innerHTML = '';
    return;
  }

  const r = poImportedRecipe;
  const split = (typeof obtenerBalanceHieloPourover === 'function')
    ? obtenerBalanceHieloPourover(r.method.baseMethod, r.brew.doseG, r.brew.totalWaterG)
    : { iced: r.brew.iced, icePct: r.brew.icePct, iceWater: r.brew.iceWaterG, pourWater: r.brew.pourWaterG, totalWater: r.brew.totalWaterG };
  const stages = Array.isArray(scaledStagesOverride)
    ? scaledStagesOverride
    : escalarEtapasRecetaImportada(r, split.pourWater, split);

  // Pills superiores
  const pills = [];
  if (r.method.dripper) pills.push(`🫖 ${r.method.dripper}`);
  if (r.method.filter) pills.push(`📄 Filtro: ${r.method.filter}`);
  if (r.method.style) pills.push(`🎛️ ${r.method.style}`);
  if (r.brew.tempC !== null) pills.push(`🌡️ ${r.brew.tempC}°C`);
  pills.push(split.iced
    ? `🧊 ${r.brew.doseG}g → ${split.pourWater}g cal. + ${split.iceWater}g hielo (1:${r.brew.ratio})`
    : `⚖️ ${r.brew.doseG}g → ${split.totalWater}g (1:${r.brew.ratio})`);
  pills.push(`⏱️ Meta ~${_poImpFmtSec(r.brew.targetTimeSec)}`);

  // Agua RO y gotas actuales
  let waterPillHtml = '';
  if (r.water && (r.water.khPpm !== null || r.water.ghPpm !== null)) {
    let dropsTxt = '';
    if (typeof calcularGotasAguaHervidor === 'function') {
      const wCalc = calcularGotasAguaHervidor({
        targetKh: r.water.khPpm ?? 39,
        targetGh: r.water.ghPpm ?? 69,
        volMl: r.water.kettleVolMl ?? undefined
      });
      dropsTxt = ` · ${wCalc.dropsA}g A / ${wCalc.dropsB}g B (${wCalc.volMl}ml)`;
    }
    const lbl = r.water.label ? `${r.water.label} · ` : '';
    waterPillHtml = `<span class="po-imported-pill is-water">💧 ${_poImpEscapeHtml(`${lbl}${r.water.khPpm ?? '-'} KH / ${r.water.ghPpm ?? '-'} GH ppm${dropsTxt}`)}</span>`;
  }

  let flowPillHtml = '';
  if (Array.isArray(r.brew.flowRangeGs) && r.brew.flowRangeGs.length >= 2) {
    flowPillHtml = `<span class="po-imported-pill is-flow">🌊 Caudal ideal: ${r.brew.flowRangeGs[0].toFixed(1)}–${r.brew.flowRangeGs[1].toFixed(1)} g/s ` +
      `<button type="button" class="po-inline-action-btn" onclick="aplicarCaudalRecetaAEntrenador()">🎯 Aplicar al Entrenador</button></span>`;
  }

  // Metadatos del café
  const coffeeMeta = [];
  if (r.coffee.roaster) coffeeMeta.push(['Tostador', r.coffee.roaster]);
  if (r.coffee.origin) coffeeMeta.push(['Origen', r.coffee.origin]);
  if (r.coffee.variety) coffeeMeta.push(['Variedad', r.coffee.variety]);
  if (r.coffee.altitude) coffeeMeta.push(['Altura', /msnm/i.test(r.coffee.altitude) ? r.coffee.altitude : `${r.coffee.altitude} msnm`]);
  if (r.coffee.process) coffeeMeta.push(['Proceso', r.coffee.process]);
  if (r.coffee.roastLevel) coffeeMeta.push(['Tueste', r.coffee.roastLevel]);
  if (r.coffee.roastDate) coffeeMeta.push(['Fecha tueste', r.coffee.roastDate]);
  if (r.coffee.tastingNotes) coffeeMeta.push(['Notas', r.coffee.tastingNotes]);

  const coffeeMetaHtml = coffeeMeta.length > 0
    ? `<div class="po-imported-meta-grid">${coffeeMeta.map(([k, v]) =>
        `<div class="po-imported-meta-item"><span>${_poImpEscapeHtml(k)}</span><strong>${_poImpEscapeHtml(v)}</strong></div>`
      ).join('')}</div>`
    : '';

  // Checklist interactivo
  const checklistHtml = r.prepChecklist.length > 0
    ? `<div class="po-imported-checklist-wrap">
        <div class="po-imported-subhead">✅ Checklist de preparación</div>
        <ul class="po-imported-checklist">
          ${r.prepChecklist.map((item, idx) => {
            const checked = Boolean(poImportedChecklistState[idx]);
            return `<li><label class="${checked ? 'is-checked' : ''}">
              <input type="checkbox" data-check-idx="${idx}" ${checked ? 'checked' : ''}>
              <span>${_poImpEscapeHtml(item)}</span>
            </label></li>`;
          }).join('')}
        </ul>
      </div>`
    : '';

  // Tabla de etapas
  const st = Number(brewState || 0);
  const el = Number(elapsedSec || 0);
  const rowsHtml = stages.map((s, idx) => {
    const isCurrent = st === 2 && el >= s.startSec && el < s.endSec;
    const isDone = (st === 2 && el >= s.endSec) || st === 3;
    const rowCls = isCurrent ? 'is-current' : (isDone ? 'is-done' : '');
    const pourWin = (s.pourG > 0 && s.pourEndSec && s.pourEndSec > s.startSec)
      ? `<small class="po-step-sub">Vertido ${_poImpFmtSec(s.startSec)}–${_poImpFmtSec(s.pourEndSec)}</small>`
      : '';
    const valveHtml = s.valve === 'open'
      ? `<span class="po-valve-badge is-open">Válvula abierta</span>`
      : (s.valve === 'closed' ? `<span class="po-valve-badge is-closed">Válvula cerrada</span>` : '');
    const metaBadges = [];
    if (s.tempC !== null) metaBadges.push(`🌡️ ${s.tempC}°C`);
    if (s.flowGs) metaBadges.push(`🌊 ${s.flowGs}`);
    const condHtml = `${metaBadges.map((m) => `<span>${_poImpEscapeHtml(m)}</span>`).join(' · ')}${valveHtml ? (metaBadges.length ? ' ' : '') + valveHtml : ''}` || '—';

    return `<tr data-stage-idx="${idx}" class="${rowCls}">
      <th scope="row"><strong>${_poImpEscapeHtml(s.name)}</strong></th>
      <td><span>${_poImpFmtSec(s.startSec)} → ${_poImpFmtSec(s.endSec)}</span>${pourWin}</td>
      <td><span data-cell="pour" class="po-step-pour">${s.pourG > 0 ? `+${s.pourG}g` : '—'}</span> <span class="po-step-arrow">→</span> <strong data-cell="target">${s.targetW}g</strong></td>
      <td>${condHtml}</td>
      <td>${s.technique ? `<strong>${_poImpEscapeHtml(s.technique)}</strong><br>` : ''}<span class="po-step-tip">${_poImpEscapeHtml(s.tip)}</span></td>
    </tr>`;
  }).join('');

  // Dial-in
  const dialEntries = [
    ['🍋 Si sale ácido / sub-extraído', r.dialIn.ifSour],
    ['🪵 Si sale amargo / seco / astringente', r.dialIn.ifBitter],
    ['🐢 Si el drawdown se alarga / atasca', r.dialIn.ifSlowDrawdown],
    ['🐇 Si drena demasiado rápido', r.dialIn.ifFastDrawdown]
  ].filter(([, v]) => Boolean(v));

  const dialHtml = (dialEntries.length > 0 || r.notes)
    ? `<details class="po-dialin-details">
        <summary>🎛️ Guía de ajuste en taza (Dial-In)${r.notes ? ' y notas' : ''}</summary>
        ${dialEntries.length > 0 ? `<div class="po-dialin-grid">${dialEntries.map(([k, v]) =>
          `<div class="po-dialin-card"><b>${_poImpEscapeHtml(k)}</b><p>${_poImpEscapeHtml(v)}</p></div>`
        ).join('')}</div>` : ''}
        ${r.notes ? `<div class="po-imported-notes"><b>📝 Notas:</b> ${_poImpEscapeHtml(r.notes)}</div>` : ''}
      </details>`
    : '';

  const waterNoteHtml = (r.water && r.water.note)
    ? `<div class="po-imported-rationale" style="border-color:rgba(56,189,248,0.3); color:#bae6fd;"><b>💧 Agua:</b> ${_poImpEscapeHtml(r.water.note)}</div>`
    : '';

  panel.innerHTML = `
    <div class="po-imported-head">
      <div style="min-inline-size:0;">
        <div class="po-imported-eyebrow">📄 RECETA JSON TEMPORAL · NO GUARDADA AL RECARGAR</div>
        <h2 class="po-imported-title">${_poImpEscapeHtml(r.title)}</h2>
      </div>
      <div style="display:flex; gap:6px; flex-wrap:wrap;">
        <button type="button" class="ikape-mini-btn" style="color:#fca5a5; border-color:rgba(248,113,113,0.45);"
          onclick="limpiarRecetaImportadaPourover(false)">✖ Quitar receta</button>
      </div>
    </div>
    <div class="po-imported-pills">
      ${pills.map((p) => `<span class="po-imported-pill">${_poImpEscapeHtml(p)}</span>`).join('')}
      ${waterPillHtml}
      ${flowPillHtml}
    </div>
    ${coffeeMetaHtml}
    ${r.method.rationale ? `<div class="po-imported-rationale"><b>💡 Por qué este método:</b> ${_poImpEscapeHtml(r.method.rationale)}</div>` : ''}
    ${waterNoteHtml}
    ${checklistHtml}
    <div class="po-imported-subhead">📋 Instrucciones paso a paso (sincronizadas con el cronómetro)</div>
    <div tabindex="0" role="region" aria-label="Pasos de la receta Pour-Over" class="table-wrapper">
      <table class="po-recipe-steps-table">
        <thead>
          <tr>
            <th scope="col">Etapa</th>
            <th scope="col">Tiempo</th>
            <th scope="col">Peso</th>
            <th scope="col">Temp / Caudal / Válvula</th>
            <th scope="col">Técnica e instrucción</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>
    ${dialHtml}
  `;

  panel.querySelectorAll('input[data-check-idx]').forEach((chk) => {
    chk.addEventListener('change', (e) => {
      const i = Number(e.target.getAttribute('data-check-idx'));
      poImportedChecklistState[i] = Boolean(e.target.checked);
      const lbl = e.target.closest('label');
      if (lbl) lbl.classList.toggle('is-checked', Boolean(e.target.checked));
    });
  });

  panel.hidden = false;
  poImportedRenderedInstanceId = r._instanceId;
}

(function initPouroverRecipeImportUi() {
  if (typeof document === 'undefined') return;
  const fileInp = document.getElementById('poRecipeFileInp');
  if (fileInp) {
    fileInp.addEventListener('change', (e) => {
      manejarArchivoRecetaPourover(e.target.files);
      e.target.value = '';
    });
  }
  const dropZone = document.getElementById('poRecipeDropZone');
  if (dropZone) {
    dropZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropZone.classList.add('is-dragover');
    });
    dropZone.addEventListener('dragleave', () => {
      dropZone.classList.remove('is-dragover');
    });
    dropZone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropZone.classList.remove('is-dragover');
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        manejarArchivoRecetaPourover(e.dataTransfer.files);
      }
    });
  }
  const pasteBtn = document.getElementById('btnPoLoadPastedJson');
  if (pasteBtn) {
    pasteBtn.addEventListener('click', cargarRecetaPouroverDesdeTexto);
  }
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    PO_RECIPE_SCHEMA_ID,
    validarYNormalizarRecetaPourover,
    escalarEtapasRecetaImportada
  };
}
