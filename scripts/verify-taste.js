'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const rootDir = path.resolve(__dirname, '..');
const jsDir = path.join(rootDir, 'js');

console.log('1) Verificando sintaxis de todos los archivos js/*.js...');
const jsFiles = fs.readdirSync(jsDir).filter((f) => f.endsWith('.js')).sort();
assert(jsFiles.length > 0, 'No se encontraron archivos JS en js/');
for (const file of jsFiles) {
  const fullPath = path.join(jsDir, file);
  execFileSync(process.execPath, ['--check', fullPath], { stdio: 'pipe' });
  console.log(`   ✔ ${file}`);
}

console.log('2) Verificando referencias en index.html...');
const html = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
for (const file of jsFiles) {
  assert(
    html.includes(`js/${file}`),
    `index.html no referencia js/${file}`
  );
}
const requiredIds = [
  'btnPreFlushWeb',
  'groupWarmBadge',
  'chartTastePanel',
  'chartTasteTunerGrid',
  'btnUndoTasteAdjust',
  'wTasteAssist',
  'btnAnalyzeShotGemini',
  'chartGeminiPanel',
  'btnRunGeminiApi',
  'btnOpenGeminiProWeb',
  'poGrinderSel',
  'poRoastOverrideSel',
  'poActiveGrindVal',
  'poGrindersTableBody',
  'quickGrindCard',
  'quickGrindInp',
  'btnQuickGrindDec',
  'btnQuickGrindInc',
  'btnQuickGrindApply',
  'quickGrindSyncHint'
];
for (const id of requiredIds) {
  assert(html.includes(`id="${id}"`), `Falta id="${id}" en index.html`);
}
console.log('   ✔ index.html contiene scripts e IDs requeridos');

console.log('3) Ejecutando pruebas unitarias de js/taste-assistant.js...');
const taste = require(path.join(jsDir, 'taste-assistant.js'));

const baseRecipe = {
  temp: 93,
  ratio: 2.0,
  pre: 3,
  pausa: 3,
  bPreM: 0,
  bPreP: 3.0,
  bMaxP: 9.0,
  pLim: 9.5,
  b1Drop: 1,
  bTailP: 9.0,
  bTailG: 0,
  bFlowL: 0,
  grind: 2.5,
  expTime: 30
};

// Test invariant: pressure is always locked at 9.0b target / 9.5b OPV / no tail decline
for (const key of ['sour_high', 'sour_low', 'chan_mixed', 'balanced', 'bitter_low', 'bitter_high']) {
  const plan = taste.calcularAjustePorSabor(key, {
    recipe: { ...baseRecipe, bMaxP: 7.5, pLim: 11.0, bTailG: 6, bTailP: 6.0 },
    telemetry: { dur: 29, expTime: 30, peakP: 9.1, avgTemp: 92.6, targetTemp: 93, firstDropSec: 7.5, dosis: 18, peso: 36 },
    beanMeta: { name: 'Test Medium', roastLevel: 'Medio' },
    physics: { startTempDrop: 0.8, puckResistance: 2.2, flowSpikeRatio: 1.15, flowSurge: false, slowFirstDrop: false, channellingLikely: false },
    beanHistory: []
  });
  assert.equal(plan.nextRecipe.bMaxP, 9.0, `${key}: bMaxP debe quedar en 9.0 bar`);
  assert.equal(plan.nextRecipe.pLim, 9.5, `${key}: pLim debe quedar en 9.5 bar`);
  assert.equal(plan.nextRecipe.bTailG, 0, `${key}: bTailG debe quedar desactivado en 0`);
  assert.equal(plan.nextRecipe.bTailP, 9.0, `${key}: bTailP debe quedar en 9.0 bar`);
}
console.log('   ✔ Invariante de presión fija 9.0b / OPV 9.5b verificada');

// Test balanced preserves main recipe params
{
  const bal = taste.calcularAjustePorSabor('balanced', {
    recipe: baseRecipe,
    telemetry: { dur: 30, expTime: 30, peakP: 9.0, avgTemp: 93.0, targetTemp: 93, firstDropSec: 7.0, dosis: 18, peso: 36 },
    beanMeta: { name: 'Equilibrado', roastLevel: 'Medio' },
    physics: { startTempDrop: 0.4, puckResistance: 2.3, flowSpikeRatio: 1.1 },
    beanHistory: []
  });
  assert.equal(bal.nextRecipe.temp, baseRecipe.temp);
  assert.equal(bal.nextRecipe.ratio, baseRecipe.ratio);
  assert.equal(bal.nextRecipe.grind, baseRecipe.grind);
  assert.equal(bal.changes.length, 0);
}

// Test roast temperature bounds and directional changes
{
  const sourLight = taste.calcularAjustePorSabor('sour_high', {
    recipe: { ...baseRecipe, temp: 96, grind: 2.8 },
    telemetry: { dur: 20, expTime: 30, peakP: 7.4, avgTemp: 95.1, targetTemp: 96, firstDropSec: 3.5, dosis: 18, peso: 36 },
    beanMeta: { name: 'Etiopia Lavado', roastLevel: 'Claro' },
    physics: { startTempDrop: 1.2, puckResistance: 1.2, flowSpikeRatio: 1.3 },
    beanHistory: []
  });
  assert(sourLight.nextRecipe.temp <= 97 && sourLight.nextRecipe.temp >= 91, 'Temp fuera de rango tueste claro');
  assert(
    sourLight.nextRecipe.temp >= 96 || sourLight.nextRecipe.ratio > 2.0 || sourLight.nextRecipe.grind < 2.8,
    'sour_high rápido debe incrementar extracción o afinar molienda'
  );

  const bitterDark = taste.calcularAjustePorSabor('bitter_high', {
    recipe: { ...baseRecipe, temp: 87, grind: 2.1 },
    telemetry: { dur: 41, expTime: 30, peakP: 9.4, avgTemp: 87.2, targetTemp: 87, firstDropSec: 12.0, dosis: 18, peso: 39 },
    beanMeta: { name: 'Brasil Oscuro', roastLevel: 'Oscuro' },
    physics: { startTempDrop: 0.3, puckResistance: 4.1, flowSpikeRatio: 1.1 },
    beanHistory: []
  });
  assert(bitterDark.nextRecipe.temp >= 86 && bitterDark.nextRecipe.temp <= 93, 'Temp fuera de rango tueste oscuro');
  assert(
    bitterDark.nextRecipe.temp <= 87 && (bitterDark.nextRecipe.ratio <= 2.0 || bitterDark.nextRecipe.grind > 2.1),
    'bitter_high sobre-extraído debe bajar extracción o engrosar molienda'
  );
}
console.log('   ✔ Límites de tueste y dirección de ajustes Ácido/Amargo verificados');

// Test multi-shot bisection convergence
{
  const history = [
    {
      taste: 'sour_high',
      recipe: { ...baseRecipe, temp: 91, ratio: 2.0, grind: 2.7 },
      dur: 27
    }
  ];
  const oscPlan = taste.calcularAjustePorSabor('bitter_high', {
    recipe: { ...baseRecipe, temp: 95, ratio: 2.2, grind: 2.3 },
    telemetry: { dur: 31, expTime: 30, peakP: 9.1, avgTemp: 94.8, targetTemp: 95, firstDropSec: 7.5, dosis: 18, peso: 39.6 },
    beanMeta: { name: 'Blend Especial', roastLevel: 'Medio' },
    physics: { startTempDrop: 0.4, puckResistance: 2.4, flowSpikeRatio: 1.15 },
    beanHistory: history
  });
  assert.equal(oscPlan.usedBisection, true, 'Debe activar bisección cuando oscila de Ácido a Amargo');
  assert(oscPlan.nextRecipe.temp > 91 && oscPlan.nextRecipe.temp < 95, 'Temperatura debe converger dentro del intervalo');
  assert(oscPlan.nextRecipe.grind >= 2.3 && oscPlan.nextRecipe.grind <= 2.7, 'Molienda debe converger dentro del intervalo');

  const slowChokePlan = taste.calcularAjustePorSabor('bitter_high', {
    recipe: { ...baseRecipe, temp: 95, ratio: 2.2, grind: 2.3 },
    telemetry: { dur: 36, expTime: 30, peakP: 9.2, avgTemp: 94.8, targetTemp: 95, firstDropSec: 12.0, dosis: 18, peso: 39.6 },
    beanMeta: { name: 'Blend Especial', roastLevel: 'Medio' },
    physics: { startTempDrop: 0.4, puckResistance: 3.9, flowSpikeRatio: 1.1 },
    beanHistory: history
  });
  assert.equal(slowChokePlan.usedBisection, false, 'Si el shot salió lento/sobrepresionado, debe corregir fluidez en lugar de bisectar');
  assert(slowChokePlan.nextRecipe.grind > 2.3, 'Shot lento y amargo debe sugerir molienda más gruesa');
}
console.log('   ✔ Convergencia multi-shot por bisección verificada');

// Test physics & DF54 microns
{
  const ph = taste.analizarFisicaShotParaSabor(
    { temp: [93.0, 91.2, 91.5, 92.4], weight: [0, 0, 0, 0.4, 2.0] },
    { avgPMain: 8.8, avgFlow: 1.5, peakFlow: 2.4, firstDropSec: null },
    { target: 93, sMinT: 91.0 },
    93
  );
  assert.equal(ph.startTempDrop, 2.0);
  assert.equal(ph.firstDropSec, 1.5);
  assert.equal(ph.flowSpikeRatio, 1.6);
  assert(ph.puckResistance > 3.5);

  const umFine = taste.calcularMicrasDf54Js(2.5, 2.3);
  const umCoarse = taste.calcularMicrasDf54Js(2.3, 2.5);
  assert.equal(umFine, -umCoarse);
  assert.equal(umCoarse, 19);
}
console.log('   ✔ Física de shot y cálculo de micras DF54 verificados');

console.log('4) Ejecutando pruebas unitarias de js/gemini-analyzer.js...');
const gem = require(path.join(jsDir, 'gemini-analyzer.js'));
{
  assert.equal(gem.GEMINI_DEFAULT_MODEL, 'gemini-4-hydrogen');
  assert.equal(gem.sanitizeGeminiModel('gemini-4-carbon'), 'gemini-4-carbon');
  assert.equal(gem.sanitizeGeminiModel('gemini-1.5-pro'), 'gemini-4-hydrogen');

  const prompt = gem.construirPromptAnalisisExtraccion({
    shotLabel: '#7',
    dateTimeStr: '07/12/2026 10:15:00',
    log: { duration: 28.5, maxP: 9.1, maxT: 93.4, temp: [93.0, 92.2, 93.1], pres: [2.5, 8.9, 9.1], weight: [0.0, 4.2, 36.2] },
    stats: { n: 3, temps: [93.0, 92.2, 93.1], press: [2.5, 8.9, 9.1], weights: [0.0, 4.2, 36.2], flowArr: [0, 1.4, 2.1], maxW: 36.2, endW: 36.2, finalRatio: 2.01, ebfPct: 49.7, avgTVal: 92.8, minTVal: 92.2, maxTVal: 93.1, deltaTVal: 0.9, peakPVal: 9.1, avgPMain: 9.0, mainPresSec: 20, avgFlow: 1.7, peakFlow: 2.1, firstDropSec: 6.5 },
    meta: { extMode: 1, grind: 2.4, sTemp: 94, sPres: 92 },
    dosis: 18.0,
    recipe: { temp: 93, ratio: 2.0, expTime: 30, pre: 3, pausa: 3, bPreP: 3.0, bMaxP: 9.0, pLim: 9.5, grind: 2.4 },
    beanCtx: { name: 'Colombia Huila', roaster: 'Origen', roastLevel: 'Medio-Claro', origin: 'Huila' },
    waterChem: { profileLabel: 'Espresso RO', baseKh: 0, baseGh: 0, actualKh: 45, actualGh: 65, approxTds: 110, dropsA: 12, dropsB: 18, volMl: 800 }
  });
  assert(prompt.includes('Molino DF54: 2,4 en escala web (equivale a 24 en dial físico 0–90)'), 'Prompt debe incluir DF54 en ambas escalas');
  assert(prompt.includes('CURVA TEMPORAL COMPLETA'), 'Prompt debe incluir curva temporal');
  assert(prompt.includes('Colombia Huila'), 'Prompt debe incluir datos del grano');

  const extracted = gem.extractInteractionOutputText({
    status: 'completed',
    steps: [
      { type: 'thought', summary: 'reasoning' },
      { type: 'model_output', content: [{ type: 'text', text: '{"verdict_title":"Shot equilibrado","score_overall":91}' }] }
    ]
  });
  const parsed = gem.parseGeminiAnalysisPayload(extracted);
  assert.equal(parsed.structured, true);
  assert.equal(parsed.data.score_overall, 91);

  const diffs = gem.calcularCambiosSugeridosGemini(
    { temp: 93, ratio: 2.0, expTime: 30, pre: 3, pausa: 3, bPreP: 3.0, bMaxP: 9.0, pLim: 9.5, grind: 2.5 },
    { temp: 95, ratio: 2.1, expTime: 32, pre: 4, pausa: 3, bPreP: 3.0, bMaxP: 9.0, pLim: 9.5, grind: 2.3 }
  );
  assert(diffs.changes.some((c) => c.label === 'Temp' && c.to === '95°C'));
  assert(diffs.changes.some((c) => c.label.includes('DF54') && c.to.includes('2,3 (23)')));
}
console.log('   ✔ Prompt, parseo Interactions API y diff de receta Gemini verificados');

console.log('5) Ejecutando pruebas unitarias de js/pourover-grinders.js...');
const poGr = require(path.join(jsDir, 'pourover-grinders.js'));
{
  assert.deepEqual(poGr.PO_GRINDER_ORDER, ['df54', 'm40', 'r3', 'whirly']);
  const fDf = poGr.formatearValorMolinilloPo('df54', 58);
  assert.equal(fDf.primary, '58');
  assert(fDf.secondary.includes('5,8'));

  const fM40 = poGr.formatearValorMolinilloPo('m40', 48);
  assert.equal(fM40.primary, '48 clicks');
  assert(fM40.secondary.includes('2v+0'));

  const fR3 = poGr.formatearValorMolinilloPo('r3', 95);
  assert.equal(fR3.primary, '95 clicks');
  assert(fR3.secondary.includes('1v + 35') && fR3.secondary.includes('#7'));

  const fWh = poGr.formatearValorMolinilloPo('whirly', 48);
  assert.equal(fWh.primary, '1.6');
  assert(fWh.secondary.includes('48 clicks'));

  const med = poGr.calcularAjustesMolinillosPourover({ method: 'v60', iced: false, roastLevel: 'Medio' });
  const light = poGr.calcularAjustesMolinillosPourover({ method: 'v60', iced: false, roastLevel: 'Claro' });
  const dark = poGr.calcularAjustesMolinillosPourover({ method: 'v60', iced: false, roastLevel: 'Oscuro' });
  const iced = poGr.calcularAjustesMolinillosPourover({ method: 'v60', iced: true, roastLevel: 'Medio' });
  for (const gId of poGr.PO_GRINDER_ORDER) {
    assert(light.grinders[gId].adjBase < med.grinders[gId].adjBase, `${gId} claro debe ser más fino que medio`);
    assert(dark.grinders[gId].adjBase > med.grinders[gId].adjBase, `${gId} oscuro debe ser más grueso que medio`);
    assert(iced.grinders[gId].adjBase < med.grinders[gId].adjBase, `${gId} flash brew hielo debe ser más fino`);
  }
  const apIce = poGr.calcularAjustesMolinillosPourover({ method: 'ap_ice', iced: true, roastLevel: 'Medio' });
  assert.equal(apIce.icedApplied, false, 'ap_ice ya viene calibrado para hielo');
}
console.log('   ✔ 4 molinillos Pour-Over y ajustes por tueste/hielo verificados');

console.log('6) Ejecutando pruebas unitarias de js/espresso-core.js...');
{
  const vm = require('vm');
  const noopEl = () => ({
    value: '', textContent: '', innerText: '', innerHTML: '', checked: false, hidden: false, style: {},
    classList: { toggle() {}, add() {}, remove() {} },
    addEventListener() {}, appendChild() {}, querySelectorAll() { return []; }, querySelector() { return null; }
  });
  const ctx = {
    console, Math, Date, JSON, Number, String, Boolean, Array, Object, encodeURIComponent,
    location: { protocol: 'http:' },
    window: { fetch: async () => ({ ok: true }) },
    fetch: async () => ({ ok: true }),
    performance: { now: () => 0 },
    requestAnimationFrame: () => 0,
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    document: { activeElement: null, getElementById: noopEl, querySelector: noopEl, createElement: noopEl },
    module: { exports: {} }
  };
  ctx.document.getElementById = (id) => {
    if (id === 'graphCanvas') return { getContext: () => ({}) };
    return noopEl();
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(jsDir, 'espresso-core.js'), 'utf8'), ctx);
  const core = ctx.module.exports;
  assert.equal(core.normalizarMoliendaDf54('1,84'), 1.8);
  assert.equal(core.normalizarMoliendaDf54(2.46), 2.5);
  assert.equal(core.normalizarMoliendaDf54(-1), 0.0);
  assert.equal(core.normalizarMoliendaDf54(12.3), 9.0);
  assert.equal(core.normalizarMoliendaDf54('abc'), null);
}
console.log('   ✔ Normalización manual de molienda DF54 verificada');
console.log('\n✅ TODAS LAS VERIFICACIONES WEB PASARON CORRECTAMENTE.');
