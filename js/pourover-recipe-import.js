// ==========================================
// IMPORTADOR TEMPORAL DE RECETAS POUR-OVER (.JSON)
// Esquema: esp-resso-pourover-recipe/v1
// Solo en memoria (NO persiste en localStorage)
// ==========================================

const PO_RECIPE_SCHEMA_ID = 'esp-resso-pourover-recipe/v1';
const PO_RECIPES_API_URL = '/api/pourover-recipes';
const PO_SAVED_RECIPES_CACHE_KEY = 'po_saved_recipes_v1';
const PO_ACTIVE_RECIPE_ID_KEY = 'po_active_recipe_id_v1';
const PO_MAX_SAVED_RECIPES = 48;

const PO_VALID_METHODS = [
  'v60', 'v60_hoff', 'v60_46',
  'origami', 'ori_wave', 'ori_clar',
  'sw_god', 'sw_imm', 'sw_hyb', 'sw_cc',
  'b75_fast', 'b75_4p', 'b75_mel',
  'aeropress', 'ap_hoff', 'ap_inv', 'ap_ice',
  'custom'
];

const PO_IMP_GRINDER_BOUNDS = {
  df54: [10, 90],
  m40: [12, 90],
  r3: [30, 170],
  whirly: [18, 84]
};
const PO_IMP_GRINDER_CUP_STEP = {
  df54: 8,
  m40: 8,
  r3: 11,
  whirly: 7
};
const PO_IMP_CUP_FACTOR = { 1: 0, 2: 1.0, 3: 1.7 };
const PO_IMP_ICE_GRIND_FACTOR = 0.85;

let poImportedRecipeBase = null;
let poImportedVariantState = null;
let poImportedRecipe = null;
let poSavedRecipesCache = [];
let poSavedRecipesLoadedLocal = false;
let poSavedRecipesSyncMode = 'idle'; // 'cloud' | 'local' | 'syncing' | 'idle'
let poSavedRecipesSyncInFlight = false;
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
  if (doseG === null || doseG < 5 || doseG > 75) {
    return { ok: false, error: 'La dosis de café (brew.doseG) debe estar entre 5g y 75g.' };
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
  if (totalWaterG === null || totalWaterG < 50 || totalWaterG > 1500) {
    return { ok: false, error: 'El agua total (brew.totalWaterG) debe estar entre 50g y 1500g.' };
  }
  totalWaterG = Math.round(totalWaterG);
  const rawServings = _poImpNum(rawBrew.servings, null);
  const servings = (rawServings !== null && rawServings >= 1 && rawServings <= 3)
    ? Math.round(rawServings)
    : null;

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
      servings,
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

function detectarTazasBaseRecetaPourover(recipe) {
  const srv = _poImpNum(recipe?.brew?.servings, null);
  if (srv !== null && srv >= 1 && srv <= 3) return Math.round(srv);
  const doseG = Number(recipe?.brew?.doseG || 15);
  if (doseG <= 22) return 1;
  if (doseG <= 38) return 2;
  return 3;
}

function _poImpClamp(val, lo, hi) {
  return Math.max(lo, Math.min(hi, val));
}

function _poImpScaleFlowText(flowText, factor) {
  const txt = _poImpStr(flowText);
  if (!txt || txt === '—' || Math.abs(factor - 1) < 0.03) return txt;
  return txt.replace(/\d+(?:[.,]\d+)?/g, (m) => {
    const n = Number(m.replace(',', '.'));
    if (!Number.isFinite(n)) return m;
    return _poImpClamp(n * factor, 0.5, 9.5).toFixed(1);
  });
}

function _poImpReplaceWeightTokens(text, mapPairs) {
  const src = String(text ?? '');
  if (!src || !Array.isArray(mapPairs) || mapPairs.length === 0) return src;
  const replMap = new Map();
  mapPairs.forEach(([fromW, toW]) => {
    const k = Math.round(Number(fromW));
    const v = Math.round(Number(toW));
    if (Number.isFinite(k) && k > 0 && Number.isFinite(v) && v >= 0 && k !== v && !replMap.has(String(k))) {
      replMap.set(String(k), `${v}g`);
    }
  });
  if (replMap.size === 0) return src;
  const keys = Array.from(replMap.keys()).sort((a, b) => b.length - a.length);
  const rx = new RegExp(`\\b(${keys.join('|')})\\s*g\\b`, 'gi');
  return src.replace(rx, (full, numStr) => {
    const rep = replMap.get(numStr);
    return rep !== undefined ? rep : full;
  });
}

function _poImpAdaptStageTip(origTip, origStage, newStage, idx, totalStages, ctx) {
  let tip = _poImpStr(origTip);
  const pairs = [];
  if (origStage.pourG > 0 && newStage.pourG !== origStage.pourG) {
    pairs.push([origStage.pourG, newStage.pourG]);
  }
  if (origStage.targetW > 0 && newStage.targetW !== origStage.targetW) {
    pairs.push([origStage.targetW, newStage.targetW]);
  }
  if (ctx.baseIced && ctx.iced && ctx.baseIceW > 0 && ctx.iceW !== ctx.baseIceW) {
    pairs.push([ctx.baseIceW, ctx.iceW]);
  }
  if (pairs.length > 0) {
    tip = _poImpReplaceWeightTokens(tip, pairs);
  }
  if (idx === 0) {
    if (ctx.baseIced && !ctx.iced) {
      tip = tip.replace(/^(?:🧊\s*)?[^.\n]*?\b(?:hielo|tara(?:da)?\s+(?:a|en)\s+0(?:[.,]0)?g)[^.\n]*?(?:\.\s*|\s*·\s*)/i, '').trim();
      tip = `🔥 Modo Caliente (${ctx.totalW}g totales, sin hielo en jarra)${tip ? ` · ${tip}` : ''}`;
    } else if (!ctx.baseIced && ctx.iced && !/hielo/i.test(tip)) {
      tip = `🧊 Hielo ${ctx.iceW}g en jarra (tara a 0.0g)${tip ? ` · ${tip}` : ''}`;
    }
  }
  if (idx === totalStages - 1) {
    if (!ctx.baseIced && ctx.iced && !/hielo|enfriar/i.test(tip)) {
      tip = `${tip}${tip ? ' · ' : ''}Al terminar, retira el dripper y agita la jarra 10–15 s para enfriar de golpe.`;
    } else if (ctx.baseIced && !ctx.iced) {
      tip = tip.replace(/[^.\n]*?(?:hielo|enfriar de golpe)[^.\n]*\.?/gi, '').replace(/\s{2,}/g, ' ').trim();
      tip = `${tip}${tip ? ' ' : ''}Sin hielo en jarra: sirve caliente y evalúa al bajar a 60–50 °C.`.trim();
    }
  }
  return tip;
}

function _poImpBuildAdaptedChecklist(baseRecipe, effBrew, effWater, effGrinders, variant) {
  if (!variant || !variant.isModified) {
    return Array.isArray(baseRecipe.prepChecklist) ? [...baseRecipe.prepChecklist] : [];
  }
  const items = [];
  const tempTxt = effBrew.tempC !== null ? `${effBrew.tempC}°C` : 'la temperatura objetivo';
  if (effWater) {
    let dropsTxt = '';
    if (typeof calcularGotasAguaHervidor === 'function') {
      const wCalc = calcularGotasAguaHervidor({
        targetKh: effWater.khPpm ?? 39,
        targetGh: effWater.ghPpm ?? 69,
        volMl: effWater.kettleVolMl ?? 500
      });
      dropsTxt = `: ${wCalc.dropsA} gotas A + ${wCalc.dropsB} gotas B en ${wCalc.volMl} ml`;
    } else if (effWater.kettleVolMl) {
      dropsTxt = ` (${effWater.kettleVolMl} ml)`;
    }
    const wLabel = effWater.label || 'Agua RO';
    items.push(`Preparar agua RO ${wLabel} (${effWater.khPpm ?? '-'} KH / ${effWater.ghPpm ?? '-'} GH${dropsTxt}) y calentar a ${tempTxt}.`);
  } else {
    items.push(`Calentar agua filtrada/RO a ${tempTxt}.`);
  }

  const filterName = baseRecipe.method?.filter || 'papel';
  const dripperName = baseRecipe.method?.dripper || 'el dripper';
  items.push(`Enjuagar abundantemente el filtro (${filterName}) en ${dripperName} y descartar el agua${effBrew.iced ? '.' : ' (precalentando la jarra).'}`);

  if (effBrew.iced) {
    items.push(`Pesar ${effBrew.iceWaterG}g de hielo (${effBrew.icePct}%, idealmente agua filtrada/RO) dentro de la jarra fría.`);
  }

  const gNames = { df54: 'DF54', m40: 'M40 RedClix', r3: 'Blade R3', whirly: 'Whirly 01S' };
  const preferredG = (typeof obtenerMolinilloActivoPo === 'function' ? obtenerMolinilloActivoPo() : '') ||
    effGrinders.recommended || 'df54';
  const gId = (effGrinders[preferredG] && Number(effGrinders[preferredG].value) > 0)
    ? preferredG
    : (['df54', 'm40', 'r3', 'whirly'].find((k) => effGrinders[k] && Number(effGrinders[k].value) > 0) || 'df54');
  const gEntry = effGrinders[gId];
  let gValTxt = '';
  if (gEntry) {
    if (typeof formatearValorMolinilloPo === 'function') {
      gValTxt = formatearValorMolinilloPo(gId, gEntry.value).primary;
    } else {
      gValTxt = String(gEntry.value);
    }
    if (Array.isArray(gEntry.range) && gEntry.range.length >= 2) {
      gValTxt += `, rango ${gEntry.range[0]}–${gEntry.range[1]}`;
    }
  }
  const rdtTxt = gId === 'df54' ? ', aplicar RDT (1–2 gotas/spray)' : '';
  items.push(`Pesar ${effBrew.doseG}g de café${rdtTxt}${gValTxt ? ` y moler en ${gNames[gId] || gId} (${gValTxt})` : ''}.`);

  const hasWdt = (baseRecipe.prepChecklist || []).some((x) => /wdt/i.test(x)) || /wdt/i.test(baseRecipe.notes || '');
  if (hasWdt) {
    items.push(`Colocar el dripper sobre la jarra, agregar los ${effBrew.doseG}g de café y hacer WDT Ikape en seco hasta el fondo para nivelar la cama.`);
  } else {
    items.push(`Colocar el dripper sobre la jarra, agregar el café y nivelar la cama.`);
  }

  items.push(`Tarar la balanza en 0.0g${effBrew.iced ? ` (con los ${effBrew.iceWaterG}g de hielo ya dentro)` : ''} y armar auto-inicio para verter ${effBrew.pourWaterG}g de agua caliente.`);
  return items;
}

function construirVariacionRecetaImportada(baseRecipe, opts = {}) {
  const baseCups = detectarTazasBaseRecetaPourover(baseRecipe);
  const cups = _poImpClamp(Math.round(Number(opts.cups ?? baseCups) || baseCups), 1, 3);
  const baseIced = Boolean(baseRecipe.brew.iced);
  const iced = (opts.iced !== undefined && opts.iced !== null) ? Boolean(opts.iced) : baseIced;
  const baseIcePct = baseIced
    ? _poImpClamp(Math.round(Number(baseRecipe.brew.icePct || 40)), 20, 60)
    : 40;
  const icePct = iced
    ? _poImpClamp(Math.round(Number(opts.icePct ?? (baseIced ? baseIcePct : 40)) || 40), 20, 60)
    : 0;
  const isModified = (cups !== baseCups) || (iced !== baseIced) || (iced && icePct !== baseIcePct);

  const probe = `${baseRecipe.method?.dripper || ''} ${baseRecipe.method?.baseMethod || ''}`.toLowerCase();
  const estDose = Number((Math.round(baseRecipe.brew.doseG * (cups / baseCups) * 2) / 2).toFixed(1));
  let capacityWarning = '';
  if (estDose >= 28 && /b75|timemore/.test(probe)) {
    capacityWarning = `Dosis de ${estDose}g al límite de capacidad del Timemore B75 — considera usar Hario Suiren, Origami o Drip Decanter.`;
  } else if (estDose >= 24 && /aeropress|ap_/.test(probe)) {
    capacityWarning = `Dosis de ${estDose}g supera la capacidad estándar de AeroPress Go — considera extracción concentrada + bypass.`;
  } else if (estDose >= 42 && /v60|suiren|origami|switch/.test(probe)) {
    capacityWarning = `Lote grande (${estDose}g) en filtro 02 — vierte en pulsos controlados sin llenar al borde; Hario Suiren o Drip Decanter drenan mejor.`;
  }

  if (!isModified) {
    return {
      ...baseRecipe,
      brew: { ...baseRecipe.brew },
      water: baseRecipe.water ? { ...baseRecipe.water } : null,
      grinders: {
        ...baseRecipe.grinders,
        df54: baseRecipe.grinders.df54 ? { ...baseRecipe.grinders.df54, range: baseRecipe.grinders.df54.range ? [...baseRecipe.grinders.df54.range] : null } : null,
        m40: baseRecipe.grinders.m40 ? { ...baseRecipe.grinders.m40, range: baseRecipe.grinders.m40.range ? [...baseRecipe.grinders.m40.range] : null } : null,
        r3: baseRecipe.grinders.r3 ? { ...baseRecipe.grinders.r3, range: baseRecipe.grinders.r3.range ? [...baseRecipe.grinders.r3.range] : null } : null,
        whirly: baseRecipe.grinders.whirly ? { ...baseRecipe.grinders.whirly, range: baseRecipe.grinders.whirly.range ? [...baseRecipe.grinders.whirly.range] : null } : null
      },
      prepChecklist: Array.isArray(baseRecipe.prepChecklist) ? [...baseRecipe.prepChecklist] : [],
      stages: baseRecipe.stages.map((s) => ({ ...s })),
      _variant: {
        baseCups,
        cups,
        baseIced,
        iced,
        baseIcePct,
        icePct,
        isModified: false,
        tempDelta: 0,
        flowFactor: 1,
        grindDeltas: {},
        capacityWarning
      }
    };
  }

  // Dosis / Agua / Hielo
  const cupsRatio = cups / baseCups;
  const doseG = estDose;
  const totalWaterRaw = Math.round(baseRecipe.brew.totalWaterG * cupsRatio);
  const iceWaterG = iced ? Math.round(totalWaterRaw * (icePct / 100)) : 0;
  const pourWaterG = iced ? Math.max(40, totalWaterRaw - iceWaterG) : totalWaterRaw;
  const totalWaterG = pourWaterG + iceWaterG;
  const ratio = Number((totalWaterG / Math.max(1, doseG)).toFixed(2));

  // Temperatura
  let tempDelta = 0;
  if (!baseIced && iced) tempDelta += 1;
  else if (baseIced && !iced) tempDelta -= 1;
  if (cups >= 3 && baseCups === 1) tempDelta -= 1;
  else if (cups === 1 && baseCups >= 3) tempDelta += 1;
  const tempC = baseRecipe.brew.tempC !== null
    ? Number(_poImpClamp(baseRecipe.brew.tempC + tempDelta, 70, 98).toFixed(1))
    : null;

  // Molinillos (DF54, M40 RedClix, Blade R3, Whirly 01S)
  let iceMult = 1.0;
  if (!baseIced && iced) {
    iceMult = PO_IMP_ICE_GRIND_FACTOR * (1 - ((icePct - 40) / 100) * 0.3);
  } else if (baseIced && !iced) {
    iceMult = 1 / (PO_IMP_ICE_GRIND_FACTOR * (1 - ((baseIcePct - 40) / 100) * 0.3));
  } else if (baseIced && iced && icePct !== baseIcePct) {
    iceMult = 1 - ((icePct - baseIcePct) / 100) * 0.3;
  }
  const stepDelta = (PO_IMP_CUP_FACTOR[cups] ?? 0) - (PO_IMP_CUP_FACTOR[baseCups] ?? 0);
  const grindDeltas = {};
  const effGrinders = {
    recommended: baseRecipe.grinders.recommended,
    texture: baseRecipe.grinders.texture,
    df54: null,
    m40: null,
    r3: null,
    whirly: null
  };
  ['df54', 'm40', 'r3', 'whirly'].forEach((gId) => {
    const orig = baseRecipe.grinders[gId];
    if (!orig) return;
    const [loB, hiB] = PO_IMP_GRINDER_BOUNDS[gId];
    const cupAdd = Math.round(stepDelta * PO_IMP_GRINDER_CUP_STEP[gId]);
    const calcVal = (v) => _poImpClamp(Math.round(Number(v) * iceMult) + cupAdd, loB, hiB);
    const newVal = calcVal(orig.value);
    const newRange = Array.isArray(orig.range) && orig.range.length >= 2
      ? [calcVal(orig.range[0]), calcVal(orig.range[1])]
      : null;
    if (newRange && newRange[0] > newRange[1]) newRange.reverse();
    grindDeltas[gId] = newVal - orig.value;
    effGrinders[gId] = {
      value: newVal,
      range: newRange,
      note: orig.note
    };
  });

  // Caudal y etapas (pesos + tiempos + drawdown)
  const basePourW = Math.max(
    40,
    Number(baseRecipe.brew.pourWaterG || baseRecipe.stages[baseRecipe.stages.length - 1].targetW || 240)
  );
  const pourRatio = pourWaterG / basePourW;
  const flowFactor = _poImpClamp(Math.pow(pourRatio, 0.45), 0.75, 1.65);
  const flowRangeGs = Array.isArray(baseRecipe.brew.flowRangeGs) && baseRecipe.brew.flowRangeGs.length >= 2
    ? [
        Number(_poImpClamp(baseRecipe.brew.flowRangeGs[0] * flowFactor, 0.8, 9.5).toFixed(1)),
        Number(_poImpClamp(baseRecipe.brew.flowRangeGs[1] * flowFactor, 0.8, 9.5).toFixed(1))
      ]
    : null;

  const baseIceW = Number(baseRecipe.brew.iceWaterG || 0);
  const tipCtx = {
    baseIced,
    iced,
    baseIceW,
    iceW: iceWaterG,
    baseTotalW: baseRecipe.brew.totalWaterG,
    totalW: totalWaterG,
    basePourW,
    pourW: pourWaterG
  };

  let prevW = 0;
  let curSec = 0;
  const nStages = baseRecipe.stages.length;
  const stages = baseRecipe.stages.map((s, idx) => {
    const isLast = (idx === nStages - 1);
    const targetW = isLast ? pourWaterG : Math.max(prevW, Math.round(s.targetW * pourRatio));
    const pourG = Math.max(0, targetW - prevW);
    prevW = targetW;

    const origPourDur = Math.max(0, Number(s.pourEndSec || s.startSec) - Number(s.startSec || 0));
    const origRestDur = Math.max(0, Number(s.endSec || s.startSec) - Number(s.pourEndSec || s.startSec));
    const newPourDur = (pourG > 0 && origPourDur > 0)
      ? Math.max(4, Math.round(origPourDur * (pourRatio / flowFactor)))
      : 0;
    let newRestDur;
    if (idx === 0) {
      newRestDur = Math.max(12, Math.min(origRestDur + 8, Math.max(origRestDur - 5, Math.round(origRestDur * (1 + 0.08 * (pourRatio - 1))))));
    } else if (isLast) {
      newRestDur = Math.max(10, Math.round(origRestDur * _poImpClamp(1 + 0.32 * (pourRatio - 1), 0.78, 1.85)));
    } else {
      newRestDur = Math.max(0, Math.round(origRestDur * _poImpClamp(1 + 0.20 * (pourRatio - 1), 0.82, 1.50)));
    }

    const startSec = curSec;
    const pourEndSec = startSec + newPourDur;
    const endSec = startSec + Math.max(5, newPourDur + newRestDur);
    curSec = endSec;

    const stageTemp = s.tempC !== null
      ? Number(_poImpClamp(s.tempC + tempDelta, 60, 98).toFixed(1))
      : null;

    const nextStage = {
      name: s.name,
      startSec,
      pourEndSec,
      endSec,
      pourG,
      targetW,
      tempC: stageTemp,
      flowGs: _poImpScaleFlowText(s.flowGs, flowFactor),
      valve: s.valve,
      technique: s.technique,
      tip: ''
    };
    nextStage.tip = _poImpAdaptStageTip(s.tip, s, nextStage, idx, nStages, tipCtx);
    return nextStage;
  });

  const targetTimeSec = stages[stages.length - 1].endSec;

  // Agua RO (kettleVolMl)
  let effWater = null;
  if (baseRecipe.water) {
    const neededKettle = _poImpClamp(Math.ceil((pourWaterG + 250) / 100) * 100, 300, 2000);
    const kettleVolMl = (pourWaterG >= basePourW && baseRecipe.water.kettleVolMl)
      ? Math.max(baseRecipe.water.kettleVolMl, neededKettle)
      : neededKettle;
    effWater = { ...baseRecipe.water, kettleVolMl };
  }

  const effBrew = {
    ...baseRecipe.brew,
    doseG,
    totalWaterG,
    ratio,
    iced,
    icePct,
    iceWaterG,
    pourWaterG,
    tempC,
    targetTimeSec,
    flowRangeGs
  };

  const variantMeta = {
    baseCups,
    cups,
    baseIced,
    iced,
    baseIcePct,
    icePct,
    isModified: true,
    tempDelta,
    flowFactor: Number(flowFactor.toFixed(2)),
    grindDeltas,
    capacityWarning
  };

  return {
    ...baseRecipe,
    brew: effBrew,
    water: effWater,
    grinders: effGrinders,
    prepChecklist: _poImpBuildAdaptedChecklist(baseRecipe, effBrew, effWater, effGrinders, variantMeta),
    stages,
    _variant: variantMeta
  };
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

function _poImpSanitizeId(raw) {
  const cleaned = String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80);
  return cleaned || `po_${Date.now()}`;
}

function prepararEntradaRecetaGuardada(recipe, existingEntry = null, opts = {}) {
  const clean = { ...(recipe || {}) };
  delete clean._instanceId;
  delete clean._variant;
  const rawId = clean.id || (clean.coffee && clean.coffee.name) || clean.title || '';
  const id = _poImpSanitizeId(rawId);
  clean.id = id;
  clean.schema = PO_RECIPE_SCHEMA_ID;
  const now = Date.now();
  const savedAt = (existingEntry && Number(existingEntry.savedAt) > 0)
    ? Number(existingEntry.savedAt)
    : now;
  const updatedAt = (opts.updatedAt && Number(opts.updatedAt) > 0)
    ? Number(opts.updatedAt)
    : now;
  return {
    id,
    savedAt,
    updatedAt,
    pendingSync: Boolean(opts.pendingSync),
    recipe: clean
  };
}

function fusionarBibliotecaRecetas(localList, remoteList) {
  const _ts = (v, fallback) => (v !== undefined && v !== null && v !== '' && Number.isFinite(Number(v))) ? Number(v) : fallback;
  const map = new Map();
  const rArr = Array.isArray(remoteList) ? remoteList : [];
  rArr.forEach((entry) => {
    if (!entry || !entry.id || !entry.recipe) return;
    const id = _poImpSanitizeId(entry.id);
    const upd = _ts(entry.updatedAt, _ts(entry.savedAt, Date.now()));
    const sav = _ts(entry.savedAt, upd);
    map.set(id, {
      id,
      savedAt: sav,
      updatedAt: upd,
      pendingSync: false,
      recipe: { ...entry.recipe, id }
    });
  });

  const lArr = Array.isArray(localList) ? localList : [];
  lArr.forEach((entry) => {
    if (!entry || !entry.id || !entry.recipe) return;
    if (!entry.pendingSync) return;
    const id = _poImpSanitizeId(entry.id);
    const existing = map.get(id);
    const localUpd = _ts(entry.updatedAt, _ts(entry.savedAt, 0));
    if (!existing || localUpd > Number(existing.updatedAt || 0)) {
      map.set(id, {
        id,
        savedAt: _ts(entry.savedAt, localUpd || Date.now()),
        updatedAt: localUpd,
        pendingSync: true,
        recipe: { ...entry.recipe, id }
      });
    }
  });

  return Array.from(map.values())
    .sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0))
    .slice(0, PO_MAX_SAVED_RECIPES);
}

function _poImpLoadLocalLibrary() {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = JSON.parse(localStorage.getItem(PO_SAVED_RECIPES_CACHE_KEY) || '[]');
    if (!Array.isArray(raw)) return [];
    return raw.filter((e) => e && e.id && e.recipe).slice(0, PO_MAX_SAVED_RECIPES);
  } catch {
    return [];
  }
}

function _poImpSaveLocalLibrary() {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(PO_SAVED_RECIPES_CACHE_KEY, JSON.stringify(poSavedRecipesCache.slice(0, PO_MAX_SAVED_RECIPES)));
  } catch { }
}

function _poImpCanUseCloudApi() {
  return typeof fetch === 'function' &&
    typeof location !== 'undefined' &&
    /^https?:$/i.test(String(location.protocol || ''));
}

function _poImpGetActiveId() {
  if (poImportedRecipeBase && poImportedRecipeBase.id) return _poImpSanitizeId(poImportedRecipeBase.id);
  if (typeof localStorage !== 'undefined') {
    try { return localStorage.getItem(PO_ACTIVE_RECIPE_ID_KEY) || ''; } catch { }
  }
  return '';
}

function _poImpSetActiveId(id) {
  if (typeof localStorage === 'undefined') return;
  try {
    if (id) localStorage.setItem(PO_ACTIVE_RECIPE_ID_KEY, _poImpSanitizeId(id));
    else localStorage.removeItem(PO_ACTIVE_RECIPE_ID_KEY);
  } catch { }
}

function _poImpUpdateEyebrow() {
  const eb = document.querySelector('#poImportedRecipePanel .po-imported-eyebrow');
  if (!eb) return;
  eb.textContent = poSavedRecipesSyncMode === 'local'
    ? '💾 RECETA GUARDADA LOCAL (SIN CONEXIÓN A LA NUBE)'
    : '☁️ RECETA GUARDADA EN LA WEB · PC, TABLET Y TELÉFONO';
}

function renderizarBibliotecaRecetasPourover() {
  if (typeof document === 'undefined') return;
  const titleEl = document.getElementById('poSavedRecipesTitle');
  const badgeEl = document.getElementById('poSavedRecipesSyncBadge');
  const listEl = document.getElementById('poSavedRecipesList');

  if (titleEl) {
    titleEl.textContent = `📚 Recetas guardadas (${poSavedRecipesCache.length})`;
  }
  if (badgeEl) {
    badgeEl.classList.remove('is-cloud', 'is-local', 'is-syncing');
    if (poSavedRecipesSyncMode === 'cloud') {
      badgeEl.classList.add('is-cloud');
      badgeEl.textContent = '☁️ Nube OK';
    } else if (poSavedRecipesSyncMode === 'syncing') {
      badgeEl.classList.add('is-syncing');
      badgeEl.textContent = '⏳ Sync...';
    } else if (poSavedRecipesSyncMode === 'local') {
      badgeEl.classList.add('is-local');
      badgeEl.textContent = '💾 Local';
    } else {
      badgeEl.textContent = '☁️ Nube';
    }
  }
  _poImpUpdateEyebrow();

  if (!listEl) return;
  if (poSavedRecipesCache.length === 0) {
    listEl.innerHTML = `<div class="po-saved-recipes-empty">Aún no hay recetas guardadas. Al subir o pegar un .json quedará sincronizado para tu teléfono, tablet y PC.</div>`;
    return;
  }

  const activeId = (poImportedRecipeBase && poImportedRecipeBase.id)
    ? _poImpSanitizeId(poImportedRecipeBase.id)
    : '';
  listEl.innerHTML = '';
  poSavedRecipesCache.forEach((entry) => {
    const r = entry.recipe || {};
    const brew = r.brew || {};
    const row = document.createElement('div');
    row.className = 'po-saved-recipe-item' + (entry.id === activeId ? ' is-active' : '');
    row.setAttribute('role', 'listitem');

    const openBtn = document.createElement('button');
    openBtn.type = 'button';
    openBtn.className = 'po-saved-recipe-open';
    openBtn.setAttribute('aria-pressed', entry.id === activeId ? 'true' : 'false');
    const nameStr = r.title || (r.coffee && r.coffee.name) || entry.id;
    const modeStr = brew.iced ? '🧊 Hielo' : '🔥 Cal.';
    const metaParts = [
      modeStr,
      brew.doseG ? `${brew.doseG}g` : '',
      brew.totalWaterG ? `${brew.totalWaterG}g` : '',
      brew.tempC ? `${brew.tempC}°C` : '',
      entry.pendingSync ? '⏳ Local' : ''
    ].filter(Boolean).join(' · ');
    const strongEl = document.createElement('strong');
    strongEl.textContent = nameStr;
    const smallEl = document.createElement('small');
    smallEl.textContent = metaParts;
    openBtn.appendChild(strongEl);
    openBtn.appendChild(smallEl);
    openBtn.addEventListener('click', () => abrirRecetaGuardadaPourover(entry.id));

    const actions = document.createElement('div');
    actions.className = 'po-saved-recipe-actions';

    const dlBtn = document.createElement('button');
    dlBtn.type = 'button';
    dlBtn.className = 'ikape-mini-btn';
    dlBtn.textContent = '⬇️';
    dlBtn.title = 'Descargar .json';
    dlBtn.setAttribute('aria-label', `Descargar receta ${nameStr}`);
    dlBtn.addEventListener('click', () => descargarRecetaGuardadaPourover(entry.id));

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'ikape-mini-btn';
    delBtn.style.color = '#fca5a5';
    delBtn.textContent = '🗑️';
    delBtn.title = 'Eliminar receta guardada';
    delBtn.setAttribute('aria-label', `Eliminar receta ${nameStr}`);
    delBtn.addEventListener('click', () => eliminarRecetaGuardadaPourover(entry.id));

    actions.appendChild(dlBtn);
    actions.appendChild(delBtn);
    row.appendChild(openBtn);
    row.appendChild(actions);
    listEl.appendChild(row);
  });
}

async function guardarRecetaEnBibliotecaWeb(baseRecipe) {
  if (!poSavedRecipesLoadedLocal) {
    poSavedRecipesCache = _poImpLoadLocalLibrary();
    poSavedRecipesLoadedLocal = true;
  }
  const idHint = _poImpSanitizeId(baseRecipe.id || (baseRecipe.coffee && baseRecipe.coffee.name) || baseRecipe.title || '');
  const existing = poSavedRecipesCache.find((x) => x && _poImpSanitizeId(x.id) === idHint) || null;
  const entry = prepararEntradaRecetaGuardada(baseRecipe, existing, { pendingSync: true });
  poSavedRecipesCache = [entry, ...poSavedRecipesCache.filter((x) => x && _poImpSanitizeId(x.id) !== entry.id)]
    .slice(0, PO_MAX_SAVED_RECIPES);
  _poImpSaveLocalLibrary();
  _poImpSetActiveId(entry.id);
  renderizarBibliotecaRecetasPourover();

  if (!_poImpCanUseCloudApi()) {
    poSavedRecipesSyncMode = 'local';
    renderizarBibliotecaRecetasPourover();
    _poImpToast('💾 Guardada local (se sincronizará cuando la web esté en línea)', '#f59e0b');
    return false;
  }

  poSavedRecipesSyncMode = 'syncing';
  renderizarBibliotecaRecetasPourover();
  try {
    const resp = await fetch(PO_RECIPES_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify({ recipe: entry.recipe })
    });
    const data = await resp.json().catch(() => null);
    if (!resp.ok || !data || !data.ok) {
      throw new Error((data && data.error) || `HTTP_${resp.status}`);
    }
    const localAfter = poSavedRecipesCache.map((x) =>
      (x && x.id === entry.id) ? { ...x, pendingSync: false } : x
    );
    poSavedRecipesCache = fusionarBibliotecaRecetas(localAfter, data.recipes);
    poSavedRecipesSyncMode = 'cloud';
    _poImpSaveLocalLibrary();
    renderizarBibliotecaRecetasPourover();
    _poImpToast('☁️ Receta guardada en la web (PC, tablet y teléfono)', '#10b981');
    return true;
  } catch {
    poSavedRecipesSyncMode = 'local';
    renderizarBibliotecaRecetasPourover();
    _poImpToast('💾 Guardada local (se sincronizará cuando la web esté en línea)', '#f59e0b');
    return false;
  }
}

async function sincronizarRecetasGuardadasWeb(manual = false, opts = {}) {
  if (!poSavedRecipesLoadedLocal) {
    poSavedRecipesCache = _poImpLoadLocalLibrary();
    poSavedRecipesLoadedLocal = true;
    renderizarBibliotecaRecetasPourover();
  }
  if (!_poImpCanUseCloudApi()) {
    poSavedRecipesSyncMode = 'local';
    renderizarBibliotecaRecetasPourover();
    return false;
  }
  if (poSavedRecipesSyncInFlight) return false;
  poSavedRecipesSyncInFlight = true;
  poSavedRecipesSyncMode = 'syncing';
  renderizarBibliotecaRecetasPourover();
  try {
    const resp = await fetch(PO_RECIPES_API_URL, { cache: 'no-store' });
    const data = await resp.json().catch(() => null);
    if (!resp.ok || !data || !data.ok || !Array.isArray(data.recipes)) {
      throw new Error((data && data.error) || `HTTP_${resp.status}`);
    }

    const remoteIds = new Map(data.recipes.map((r) => [String(r.id), Number(r.updatedAt || 0)]));
    const pendingToPush = poSavedRecipesCache.filter((x) => {
      if (!x || !x.pendingSync || !x.recipe) return false;
      const rUpd = remoteIds.get(String(x.id));
      return rUpd === undefined || Number(x.updatedAt || 0) > rUpd;
    });

    let latestRemote = data.recipes;
    for (const pEntry of pendingToPush) {
      try {
        const upResp = await fetch(PO_RECIPES_API_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          cache: 'no-store',
          body: JSON.stringify({ recipe: pEntry.recipe })
        });
        const upData = await upResp.json().catch(() => null);
        if (upResp.ok && upData && upData.ok && Array.isArray(upData.recipes)) {
          latestRemote = upData.recipes;
          pEntry.pendingSync = false;
        }
      } catch { }
    }

    poSavedRecipesCache = fusionarBibliotecaRecetas(poSavedRecipesCache, latestRemote);
    poSavedRecipesSyncMode = 'cloud';
    _poImpSaveLocalLibrary();
    renderizarBibliotecaRecetasPourover();

    if (opts.restoreActive && !poImportedRecipe) {
      const savedActiveId = _poImpGetActiveId();
      const match = savedActiveId
        ? poSavedRecipesCache.find((x) => x && x.id === savedActiveId)
        : null;
      if (match) {
        aplicarRecetaImportadaPourover(match.recipe, {
          saveToCloud: false,
          silentToast: true,
          skipScroll: true
        });
      }
    }
    if (manual) {
      _poImpToast(`☁️ Recetas sincronizadas (${poSavedRecipesCache.length})`, '#10b981');
    }
    return true;
  } catch {
    poSavedRecipesSyncMode = 'local';
    renderizarBibliotecaRecetasPourover();
    if (manual) {
      _poImpToast('Sin conexión con la nube — mostrando caché local', '#f59e0b');
    }
    return false;
  } finally {
    poSavedRecipesSyncInFlight = false;
  }
}

function abrirRecetaGuardadaPourover(id) {
  const cleanId = _poImpSanitizeId(id);
  const entry = poSavedRecipesCache.find((x) => x && _poImpSanitizeId(x.id) === cleanId);
  if (!entry || !entry.recipe) {
    _poImpToast('No se encontró la receta seleccionada.', '#ef4444');
    return false;
  }
  _poImpSetActiveId(entry.id);
  const ok = aplicarRecetaImportadaPourover(entry.recipe, { saveToCloud: false });
  renderizarBibliotecaRecetasPourover();
  return ok;
}

function descargarRecetaGuardadaPourover(id) {
  const cleanId = _poImpSanitizeId(id);
  const entry = poSavedRecipesCache.find((x) => x && _poImpSanitizeId(x.id) === cleanId);
  if (!entry || !entry.recipe) return;
  const blob = new Blob([JSON.stringify(entry.recipe, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${entry.id}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function eliminarRecetaGuardadaPourover(id) {
  const cleanId = _poImpSanitizeId(id);
  const entry = poSavedRecipesCache.find((x) => x && _poImpSanitizeId(x.id) === cleanId);
  if (!entry) return;
  const label = (entry.recipe && (entry.recipe.title || (entry.recipe.coffee && entry.recipe.coffee.name))) || cleanId;
  if (typeof confirm === 'function' && !confirm(`¿Eliminar "${label}" de tus recetas guardadas en la web?`)) {
    return;
  }

  poSavedRecipesCache = poSavedRecipesCache.filter((x) => x && _poImpSanitizeId(x.id) !== cleanId);
  _poImpSaveLocalLibrary();
  if (poImportedRecipeBase && _poImpSanitizeId(poImportedRecipeBase.id) === cleanId) {
    limpiarRecetaImportadaPourover(true);
  }
  renderizarBibliotecaRecetasPourover();

  if (!_poImpCanUseCloudApi()) {
    _poImpToast('🗑️ Receta eliminada de la caché local', '#94a3b8');
    return;
  }
  try {
    const resp = await fetch(`${PO_RECIPES_API_URL}?id=${encodeURIComponent(cleanId)}`, {
      method: 'DELETE',
      cache: 'no-store'
    });
    const data = await resp.json().catch(() => null);
    if (resp.ok && data && data.ok && Array.isArray(data.recipes)) {
      poSavedRecipesCache = fusionarBibliotecaRecetas(poSavedRecipesCache, data.recipes);
      poSavedRecipesSyncMode = 'cloud';
      _poImpSaveLocalLibrary();
      renderizarBibliotecaRecetasPourover();
    }
    _poImpToast('🗑️ Receta eliminada de la web', '#94a3b8');
  } catch {
    _poImpToast('Eliminada localmente — no se pudo conectar con la nube', '#f59e0b');
  }
}

function aplicarRecetaImportadaPourover(rawOrObj, opts = {}) {
  const res = validarYNormalizarRecetaPourover(rawOrObj);
  if (!res.ok) {
    _poImpToast(`⚠️ ${res.error}`, '#ef4444');
    return false;
  }

  const baseRecipe = res.recipe;
  baseRecipe.id = _poImpSanitizeId(baseRecipe.id || (baseRecipe.coffee && baseRecipe.coffee.name) || baseRecipe.title || '');
  const baseCups = detectarTazasBaseRecetaPourover(baseRecipe);
  const baseIced = Boolean(baseRecipe.brew.iced);
  const baseIcePct = baseIced ? _poImpClamp(Math.round(Number(baseRecipe.brew.icePct || 40)), 20, 60) : 40;
  poImportedRecipeBase = baseRecipe;
  poImportedVariantState = {
    baseCups,
    cups: baseCups,
    baseIced,
    iced: baseIced,
    baseIcePct,
    icePct: baseIcePct
  };
  const recipe = construirVariacionRecetaImportada(poImportedRecipeBase, poImportedVariantState);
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

  _poImpSetActiveId(baseRecipe.id);
  if (opts.saveToCloud !== false) {
    guardarRecetaEnBibliotecaWeb(baseRecipe);
  } else {
    renderizarBibliotecaRecetasPourover();
  }

  if (!opts.silentToast) {
    _poImpToast(`📄 Receta cargada: ${recipe.title}`, '#10b981');
  }
  const panel = document.getElementById('poImportedRecipePanel');
  if (!opts.skipScroll && panel && typeof panel.scrollIntoView === 'function') {
    panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  return true;
}

function aplicarVariacionRecetaImportada(patch = {}, opts = {}) {
  if (!poImportedRecipeBase || !poImportedVariantState) return false;
  const next = { ...poImportedVariantState };
  if (patch.cups !== undefined && patch.cups !== null) {
    next.cups = _poImpClamp(Math.round(Number(patch.cups) || next.baseCups), 1, 3);
  }
  if (patch.iced !== undefined && patch.iced !== null) {
    next.iced = Boolean(patch.iced);
    if (next.iced && (patch.icePct === undefined || patch.icePct === null)) {
      next.icePct = next.icePct || next.baseIcePct || 40;
    }
  }
  if (patch.icePct !== undefined && patch.icePct !== null) {
    next.icePct = _poImpClamp(Math.round(Number(patch.icePct) || 40), 20, 60);
  }
  poImportedVariantState = next;

  const recipe = construirVariacionRecetaImportada(poImportedRecipeBase, poImportedVariantState);
  recipe._instanceId = ++poImportedInstanceSeq;
  poImportedRecipe = recipe;
  poImportedRenderedInstanceId = null;
  poImportedChecklistState = {};

  poImportingSyncLock = true;
  try {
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
    try {
      localStorage.setItem('po_iced_enabled', recipe.brew.iced ? '1' : '0');
      if (recipe.brew.iced) localStorage.setItem('po_ice_pct', String(recipe.brew.icePct));
    } catch { }

    if (recipe.water && recipe.water.kettleVolMl !== null) {
      const volEl = document.getElementById('poKettleVolInp');
      if (volEl) volEl.value = String(recipe.water.kettleVolMl);
      if (typeof actualizarCalculadoraAguaPourover === 'function') {
        actualizarCalculadoraAguaPourover();
      }
    }

    const statusBadge = document.getElementById('poRecipeLoadedStatus');
    if (statusBadge) {
      const vTag = recipe._variant && recipe._variant.isModified
        ? ` · ${recipe._variant.cups}T ${recipe._variant.iced ? `Hielo ${recipe._variant.icePct}%` : 'Caliente'}`
        : '';
      statusBadge.hidden = false;
      statusBadge.textContent = `Activa: ${recipe.title}${vTag}`;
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

  if (opts.focusSelector) {
    const focusEl = document.querySelector(`#poImportedRecipePanel ${opts.focusSelector}`);
    if (focusEl && typeof focusEl.focus === 'function') {
      focusEl.focus();
    }
  }

  const liveEl = document.getElementById('poVariantStatusLive');
  if (liveEl) {
    const v = recipe._variant;
    const modeTxt = v.iced ? `con hielo ${v.icePct}%` : 'caliente';
    liveEl.textContent = `Variación aplicada: ${v.cups} ${v.cups === 1 ? 'taza' : 'tazas'}, ${modeTxt}, ${recipe.brew.doseG}g café, meta ${_poImpFmtSec(recipe.brew.targetTimeSec)}`;
  }
  return true;
}

function sincronizarHieloDesdeSidebarRecetaImportada(iced, icePct) {
  return aplicarVariacionRecetaImportada({
    iced: Boolean(iced),
    icePct: iced ? (Number(icePct) || 40) : undefined
  });
}

function resetearVariacionRecetaImportada() {
  if (!poImportedRecipeBase || !poImportedVariantState) return false;
  return aplicarVariacionRecetaImportada({
    cups: poImportedVariantState.baseCups,
    iced: poImportedVariantState.baseIced,
    icePct: poImportedVariantState.baseIcePct
  }, { focusSelector: `[data-variant-cups="${poImportedVariantState.baseCups}"]` });
}

function _poImpBindToolbarKeyboard(bar) {
  if (!bar || (typeof HTMLElement !== 'undefined' && 'focusGroup' in HTMLElement.prototype)) return;
  const items = Array.from(bar.querySelectorAll('button, select')).filter((el) => !el.hidden);
  if (items.length === 0) return;
  items.forEach((el, i) => { el.tabIndex = i === 0 ? 0 : -1; });
  bar.addEventListener('focusin', (e) => {
    const idx = items.indexOf(e.target);
    if (idx >= 0) items.forEach((el, i) => { el.tabIndex = i === idx ? 0 : -1; });
  });
  bar.addEventListener('keydown', (e) => {
    const idx = items.indexOf(document.activeElement);
    if (idx < 0) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      const rtl = getComputedStyle(bar).direction === 'rtl';
      const step = (e.key === 'ArrowRight') ? (rtl ? -1 : 1) : (rtl ? 1 : -1);
      const next = (idx + step + items.length) % items.length;
      e.preventDefault();
      items[next].focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      items[0].focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      items[items.length - 1].focus();
    }
  });
}

function limpiarRecetaImportadaPourover(silent = false) {
  poImportedRecipeBase = null;
  poImportedVariantState = null;
  poImportedRecipe = null;
  poImportedRenderedInstanceId = null;
  poImportedChecklistState = {};
  _poImpSetActiveId('');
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
  renderizarBibliotecaRecetasPourover();
  if (!poImportingSyncLock && typeof enviarConfigPourover === 'function') {
    enviarConfigPourover(true);
  }
  if (!silent) {
    _poImpToast('Vista de receta cerrada — sigue guardada en tu biblioteca', '#94a3b8');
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

  // Pill de molienda activa
  const gNamesShort = { df54: 'DF54', m40: 'M40', r3: 'R3', whirly: 'Whirly' };
  const activeGId = (typeof obtenerMolinilloActivoPo === 'function' ? obtenerMolinilloActivoPo() : '') ||
    (r.grinders && r.grinders.recommended) || 'df54';
  const gIdForPill = (r.grinders && r.grinders[activeGId])
    ? activeGId
    : (['df54', 'm40', 'r3', 'whirly'].find((k) => r.grinders && r.grinders[k]) || '');
  let grindPillHtml = '';
  if (gIdForPill && r.grinders[gIdForPill]) {
    const gEntry = r.grinders[gIdForPill];
    const gValStr = (typeof formatearValorMolinilloPo === 'function')
      ? formatearValorMolinilloPo(gIdForPill, gEntry.value).primary
      : String(gEntry.value);
    const gDelta = (r._variant && r._variant.grindDeltas && r._variant.grindDeltas[gIdForPill]) || 0;
    const deltaTxt = gDelta !== 0 ? ` (${gDelta > 0 ? '+' : ''}${gDelta})` : '';
    grindPillHtml = `<span class="po-imported-pill is-grind">⚙️ ${_poImpEscapeHtml(`${gNamesShort[gIdForPill]}: ${gValStr}${deltaTxt}`)}</span>`;
  }

  // Barra de variaciones (1/2/3 tazas + Caliente/Con Hielo)
  const v = r._variant || {
    baseCups: detectarTazasBaseRecetaPourover(r),
    cups: detectarTazasBaseRecetaPourover(r),
    baseIced: Boolean(r.brew.iced),
    iced: Boolean(r.brew.iced),
    baseIcePct: r.brew.iced ? (r.brew.icePct || 40) : 40,
    icePct: r.brew.iced ? (r.brew.icePct || 40) : 0,
    isModified: false,
    tempDelta: 0,
    flowFactor: 1,
    grindDeltas: {},
    capacityWarning: ''
  };
  const stdIcePcts = [35, 40, 45, 50];
  if (v.baseIced && v.baseIcePct && !stdIcePcts.includes(v.baseIcePct)) stdIcePcts.push(v.baseIcePct);
  if (v.iced && v.icePct && !stdIcePcts.includes(v.icePct)) stdIcePcts.push(v.icePct);
  stdIcePcts.sort((a, b) => a - b);
  const iceSelOptsHtml = stdIcePcts.map((pct) =>
    `<option value="${pct}" ${v.icePct === pct ? 'selected' : ''}>${pct}% hielo · ${100 - pct}% cal.</option>`
  ).join('');

  const variantBarHtml = `
    <div class="po-variant-bar" role="toolbar" focusgroup="toolbar wrap"
      aria-label="Variaciones de la receta JSON" aria-controls="poImportedRecipePanel">
      <div class="po-variant-group" role="group" aria-label="Cantidad de tazas">
        ${[1, 2, 3].map((c) =>
          `<button type="button" class="po-seg-btn" data-variant-cups="${c}" aria-pressed="${v.cups === c ? 'true' : 'false'}">☕ ${c} ${c === 1 ? 'Taza' : 'Tazas'}</button>`
        ).join('')}
      </div>
      <span class="po-variant-sep" role="separator" aria-orientation="vertical"></span>
      <div class="po-variant-group" role="group" aria-label="Modalidad térmica">
        <button type="button" class="po-seg-btn" data-variant-iced="0" aria-pressed="${!v.iced ? 'true' : 'false'}">🔥 Caliente</button>
        <button type="button" class="po-seg-btn is-ice-btn" data-variant-iced="1" aria-pressed="${v.iced ? 'true' : 'false'}">🧊 Con Hielo</button>
      </div>
      <label class="visually-hidden" for="poVariantIcePctSel">Porcentaje de hielo</label>
      <select id="poVariantIcePctSel" class="po-variant-ice-sel" ${!v.iced ? 'hidden' : ''}>
        ${iceSelOptsHtml}
      </select>
      ${v.isModified ? `<button type="button" class="po-variant-reset-btn" data-variant-reset="1">↺ Original</button>` : ''}
    </div>
    <p id="poVariantStatusLive" class="visually-hidden" role="status"></p>
  `;

  let variantSummaryHtml = '';
  if (v.isModified || v.capacityWarning) {
    const itemsHtml = [];
    if (v.isModified && poImportedRecipeBase) {
      const base = poImportedRecipeBase;
      const gParts = ['df54', 'm40', 'r3', 'whirly']
        .filter((k) => r.grinders && r.grinders[k])
        .map((k) => {
          const d = (v.grindDeltas && v.grindDeltas[k]) || 0;
          const valTxt = (k === 'whirly' && typeof formatearValorMolinilloPo === 'function')
            ? formatearValorMolinilloPo(k, r.grinders[k].value).primary
            : String(r.grinders[k].value);
          return `${gNamesShort[k]} ${valTxt}${d !== 0 ? ` (${d > 0 ? '+' : ''}${d})` : ''}`;
        }).join(' · ');

      itemsHtml.push(
        `<div class="po-variant-summary-item"><span>Dosis y agua</span><strong>${base.brew.doseG}g → ${r.brew.doseG}g · ${r.brew.iced ? `${r.brew.pourWaterG}g cal. + ${r.brew.iceWaterG}g hielo` : `${r.brew.totalWaterG}g caliente`}</strong></div>`
      );
      if (gParts) {
        itemsHtml.push(
          `<div class="po-variant-summary-item"><span>Molienda ajustada</span><strong>${_poImpEscapeHtml(gParts)}</strong></div>`
        );
      }
      const tDelta = v.tempDelta ? ` (${v.tempDelta > 0 ? '+' : ''}${v.tempDelta}°C)` : '';
      const flowTxt = Array.isArray(r.brew.flowRangeGs) ? `${r.brew.flowRangeGs[0].toFixed(1)}–${r.brew.flowRangeGs[1].toFixed(1)} g/s` : '—';
      itemsHtml.push(
        `<div class="po-variant-summary-item"><span>Temp · Tiempo · Caudal</span><strong>${r.brew.tempC !== null ? `${r.brew.tempC}°C${tDelta}` : '—'} · ~${_poImpFmtSec(r.brew.targetTimeSec)} · ${flowTxt}</strong></div>`
      );
      if (r.water && r.water.kettleVolMl) {
        itemsHtml.push(
          `<div class="po-variant-summary-item"><span>Agua RO sugerida</span><strong>${r.water.kettleVolMl} ml (${r.water.khPpm ?? '-'} KH / ${r.water.ghPpm ?? '-'} GH)</strong></div>`
        );
      }
    }
    const modeDesc = v.iced ? `Hielo ${v.icePct}%` : 'Caliente';
    const baseDesc = `${v.baseCups}T ${v.baseIced ? `Hielo ${v.baseIcePct}%` : 'Caliente'}`;
    variantSummaryHtml = `
      <div class="po-variant-summary">
        ${v.isModified ? `<div class="po-variant-summary-head">✨ Variación activa: ${v.cups} ${v.cups === 1 ? 'Taza' : 'Tazas'} · ${modeDesc} <span style="font-weight:500; color:#cbd5e1;">(original: ${baseDesc})</span></div>` : ''}
        ${itemsHtml.length > 0 ? `<div class="po-variant-summary-grid">${itemsHtml.join('')}</div>` : ''}
        ${v.capacityWarning ? `<div class="po-variant-warn">⚠️ ${_poImpEscapeHtml(v.capacityWarning)}</div>` : ''}
      </div>
    `;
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

  const eyebrowTxt = poSavedRecipesSyncMode === 'local'
    ? '💾 RECETA GUARDADA LOCAL (SIN CONEXIÓN A LA NUBE)'
    : '☁️ RECETA GUARDADA EN LA WEB · PC, TABLET Y TELÉFONO';

  panel.innerHTML = `
    <div class="po-imported-head">
      <div style="min-inline-size:0;">
        <div class="po-imported-eyebrow">${eyebrowTxt}</div>
        <h2 class="po-imported-title">${_poImpEscapeHtml(r.title)}</h2>
      </div>
      <div style="display:flex; gap:6px; flex-wrap:wrap;">
        <button type="button" class="ikape-mini-btn" style="color:#fca5a5; border-color:rgba(248,113,113,0.45);"
          onclick="limpiarRecetaImportadaPourover(false)">✖ Cerrar vista</button>
      </div>
    </div>
    ${variantBarHtml}
    ${variantSummaryHtml}
    <div class="po-imported-pills">
      ${pills.map((p) => `<span class="po-imported-pill">${_poImpEscapeHtml(p)}</span>`).join('')}
      ${grindPillHtml}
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

  panel.querySelectorAll('[data-variant-cups]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const c = Number(btn.getAttribute('data-variant-cups'));
      aplicarVariacionRecetaImportada({ cups: c }, { focusSelector: `[data-variant-cups="${c}"]` });
    });
  });
  panel.querySelectorAll('[data-variant-iced]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const isIce = btn.getAttribute('data-variant-iced') === '1';
      aplicarVariacionRecetaImportada({ iced: isIce }, { focusSelector: `[data-variant-iced="${isIce ? '1' : '0'}"]` });
    });
  });
  const varIceSel = panel.querySelector('#poVariantIcePctSel');
  if (varIceSel) {
    varIceSel.addEventListener('change', (e) => {
      aplicarVariacionRecetaImportada({ iced: true, icePct: Number(e.target.value) }, { focusSelector: '#poVariantIcePctSel' });
    });
  }
  const varResetBtn = panel.querySelector('[data-variant-reset]');
  if (varResetBtn) {
    varResetBtn.addEventListener('click', () => resetearVariacionRecetaImportada());
  }
  _poImpBindToolbarKeyboard(panel.querySelector('.po-variant-bar'));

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
  const refreshBtn = document.getElementById('btnRefreshSavedRecipes');
  if (refreshBtn) {
    refreshBtn.addEventListener('click', () => sincronizarRecetasGuardadasWeb(true));
  }
  poSavedRecipesCache = _poImpLoadLocalLibrary();
  poSavedRecipesLoadedLocal = true;
  renderizarBibliotecaRecetasPourover();
  const initialActiveId = _poImpGetActiveId();
  if (initialActiveId && !poImportedRecipe) {
    const cachedMatch = poSavedRecipesCache.find((x) => x && _poImpSanitizeId(x.id) === _poImpSanitizeId(initialActiveId));
    if (cachedMatch && cachedMatch.recipe) {
      aplicarRecetaImportadaPourover(cachedMatch.recipe, {
        saveToCloud: false,
        silentToast: true,
        skipScroll: true
      });
    }
  }
  sincronizarRecetasGuardadasWeb(false, { restoreActive: true });
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    PO_RECIPE_SCHEMA_ID,
    validarYNormalizarRecetaPourover,
    detectarTazasBaseRecetaPourover,
    construirVariacionRecetaImportada,
    escalarEtapasRecetaImportada,
    prepararEntradaRecetaGuardada,
    fusionarBibliotecaRecetas
  };
}
