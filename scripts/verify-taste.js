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
const apiRecipeFile = path.join(rootDir, 'api', 'pourover-recipes.js');
if (fs.existsSync(apiRecipeFile)) {
  execFileSync(process.execPath, ['--check', apiRecipeFile], { stdio: 'pipe' });
  console.log('   ✔ api/pourover-recipes.js');
}
const apiEcoFile = path.join(rootDir, 'api', 'ecosystem-sync.js');
if (fs.existsSync(apiEcoFile)) {
  execFileSync(process.execPath, ['--check', apiEcoFile], { stdio: 'pipe' });
  console.log('   ✔ api/ecosystem-sync.js');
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
  'poRecipeFileInp',
  'poRecipeDropZone',
  'poRecipePasteInp',
  'btnPoLoadPastedJson',
  'poImportedRecipePanel',
  'poBrewAssistCard',
  'btnPoBrewAssist',
  'poSavedRecipesWrap',
  'poSavedRecipesList',
  'poSavedRecipesSyncBadge',
  'btnRefreshSavedRecipes',
  'btnSyncRecipesHmi',
  'quickGrindCard',
  'quickGrindInp',
  'btnQuickGrindDec',
  'btnQuickGrindInc',
  'btnQuickGrindApply',
  'quickGrindSyncHint',
  'headerHwPill',
  'btnEcoHealth',
  'ecoHealthDialog',
  'ecoMaintBanner',
  'vaultStatsStrip',
  'ikapeDegassingBox',
  'poHistoryPanel',
  'poHistoryList',
  'btnToggleGoldShot',
  'poGeminiResultBox',
  'geminiQaTasteGroup',
  'geminiQaBodySel',
  'geminiQaFinishSel',
  'geminiQaFlowSel',
  'geminiQaPrepGroup',
  'geminiResSensoryBox',
  'poGeminiTasteSel',
  'poGeminiNoteInp',
  'geminiLibBadge',
  'geminiLibraryDetails',
  'geminiUseLibraryChk',
  'geminiLibFileInp',
  'btnUploadGeminiLib',
  'btnRefreshGeminiLib',
  'geminiLibProgress',
  'geminiLibDocList',
  'geminiResSourcesBox',
  'geminiResSourcesList',
  'geminiPlaybookMeta',
  'btnStudyGeminiLibrary',
  'btnClearGeminiPlaybook',
  'geminiUsePlaybookChk',
  'geminiLibPlaybookInp'
];
for (const id of requiredIds) {
  assert(html.includes(`id="${id}"`), `Falta id="${id}" en index.html`);
}
for (const banned of ['hmi7-preview.js', 'hmi7.css', 'hmiPreviewDialog', 'btnPreviewHmi']) {
  assert(!html.includes(banned), `index.html no debe contener simulador HMI (${banned})`);
}
console.log('   ✔ index.html contiene scripts/IDs requeridos y no contiene simulador HMI');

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
  assert.equal(umCoarse, 17);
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
    log: {
      duration: 28.5, maxP: 9.1, maxT: 93.4,
      temp: [93.0, 91.8, 92.0, 92.5, 92.9, 93.2, 93.4, 93.5],
      pres: [2.5, 2.8, 1.8, 4.5, 8.9, 9.1, 8.9, 8.2],
      weight: [0.0, 0.0, 0.1, 0.5, 4.2, 12.0, 24.5, 36.2]
    },
    stats: {
      n: 8,
      temps: [93.0, 91.8, 92.0, 92.5, 92.9, 93.2, 93.4, 93.5],
      press: [2.5, 2.8, 1.8, 4.5, 8.9, 9.1, 8.9, 8.2],
      weights: [0.0, 0.0, 0.1, 0.5, 4.2, 12.0, 24.5, 36.2],
      flowArr: [0, 0, 0.1, 0.8, 1.4, 2.0, 2.4, 2.9],
      maxW: 36.2, endW: 36.2, finalRatio: 2.01, ebfPct: 49.7,
      avgTVal: 92.8, minTVal: 91.8, maxTVal: 93.5, deltaTVal: 1.7,
      peakPVal: 9.1, avgPMain: 8.9, mainPresSec: 20, avgFlow: 1.7, peakFlow: 2.9, firstDropSec: 1.5
    },
    meta: { extMode: 1, bbwProf: 2, grind: 2.4, sTemp: 94, sPres: 92, ffGain: 7.5, fTgtEn: 1, fTgt: 1.8, groupWarm: 1, preFlush: 1 },
    dosis: 18.0,
    recipe: { temp: 93, ratio: 2.0, expTime: 30, pre: 3, pausa: 3, bPreP: 3.0, bMaxP: 9.0, pLim: 9.5, grind: 2.4 },
    beanCtx: { name: 'Colombia Huila', roaster: 'Origen', roastLevel: 'Medio-Claro', origin: 'Huila', freshDays: '4', roastDate: '2026-12-12' },
    waterChem: { profileLabel: 'Espresso RO', baseKh: 0, baseGh: 0, actualKh: 45, actualGh: 65, approxTds: 110, dropsA: 12, dropsB: 18, volMl: 800 },
    sensoryQa: {
      taste: 'sour_bitter',
      body: 'medium',
      finish: 'dry_astringent',
      flowVisual: 'early_blonding',
      prep: ['wdt', 'milk_drink']
    },
    userNote: 'Ligero sabor astringente al final'
  });
  assert(prompt.includes('Molino DF54: 2,4 en escala web (equivale a 24 en dial físico 0–90)'), 'Prompt debe incluir DF54 en ambas escalas');
  assert(prompt.includes('Canasta ALIKISS'), 'Prompt debe reflejar canasta bbwProf=2');
  assert(prompt.includes('Feed-Forward térmico=7.5') && prompt.includes('lazo caudal=ACTIVO (1.8 g/s)'), 'Prompt debe incluir ffGain y lazo de caudal');
  assert(prompt.includes('EVALUACIÓN SENSORIAL Y PREPARACIÓN REPORTADA'), 'Prompt debe incluir cuestionario sensorial');
  assert(prompt.includes('Mixto ácido + amargo seco') && prompt.includes('Seco / astringente') && prompt.includes('bebida con leche'), 'Prompt debe incluir respuestas del cuestionario');
  assert(prompt.includes('MUY FRESCO: CO2 alto'), 'Prompt debe interpretar ventana de desgasificación');
  assert(prompt.includes('Dinámica cabeza→cola y térmica'), 'Prompt debe incluir dinámica de fases de la curva');
  assert(prompt.includes('CURVA TEMPORAL COMPLETA'), 'Prompt debe incluir curva temporal');
  assert(prompt.includes('Colombia Huila'), 'Prompt debe incluir datos del grano');

  const phaseM = gem.calcularMetricasFasesCurva(
    { duration: 4.0, temp: [93.0, 91.5, 92.5, 94.0], pres: [2.5, 1.8, 5.2, 9.1], weight: [0, 0.1, 1.5, 8.0] },
    { firstDropSec: 1.0, flowArr: [0, 0.2, 1.4, 2.2] },
    { target: 93, pre: 1, pausa: 1 },
    { temp: 93, pre: 1, pausa: 1 }
  );
  assert.equal(phaseM.rampTo4BarSec, 1.0);
  assert.equal(phaseM.earlyThermalDrop, 1.5);
  assert.equal(phaseM.maxThermalOvershoot, 1.0);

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

  const extractedOutputs = gem.extractInteractionOutputText({
    outputs: [{ type: 'text', text: '{"verdict_title":"OK outputs","score_overall":88}' }]
  });
  assert.equal(gem.parseGeminiAnalysisPayload(extractedOutputs).data.score_overall, 88);

  const diffs = gem.calcularCambiosSugeridosGemini(
    { temp: 93, ratio: 2.0, expTime: 30, pre: 3, pausa: 3, bPreP: 3.0, bMaxP: 9.0, pLim: 9.5, grind: 2.5 },
    { temp: 95, ratio: 2.1, expTime: 32, pre: 4, pausa: 3, bPreP: 3.0, bMaxP: 9.0, pLim: 9.5, grind: 2.3 }
  );
  assert(diffs.changes.some((c) => c.label === 'Temp' && c.to === '95°C'));
  assert(diffs.changes.some((c) => c.label.includes('DF54') && c.to.includes('2,3 (23)')));

  const poPrompt = gem.construirPromptAnalisisPourOver({
    method: 'v60',
    bean: 'Etiopia Sidamo',
    dose: 15,
    targetWater: 240,
    finalWeight: 238.5,
    elapsed: 165,
    peakFlow: 5.8,
    avgFlow: 1.45,
    weight: [0, 45, 90, 140, 195, 220, 232, 236, 238, 238.5],
    flow: [0, 4.2, 2.5, 5.8, 3.2, 1.5, 0.8, 0.3, 0.1, 0]
  }, {
    sensory: { taste: 'bitter_dry', note: 'Cama fangosa al final' },
    beanCtx: { name: 'Etiopia Sidamo', origin: 'Sidamo', roastLevel: 'Claro', freshDays: '12' },
    waterChem: { profileLabel: 'Filtro SCA', actualKh: 28, actualGh: 55, approxTds: 83 }
  });
  assert(poPrompt.includes('Etiopia Sidamo') && poPrompt.includes('238.5g') && poPrompt.includes('5.8 g/s'), 'Prompt Pour-Over incompleto');
  assert(poPrompt.includes('Cama fangosa al final') && poPrompt.includes('Cinética de vertido') && poPrompt.includes('Filtro SCA'), 'Prompt Pour-Over debe incluir sensorial, cinética y agua RO');

  const calMem = gem.construirMemoriaCalibracionEspresso({
    idx: 0,
    currentLog: { duration: 29.0, maxP: 9.0, maxT: 94.0 },
    currentMeta: { bean: 'Colombia Huila', target: 94, grind: 2.3, tRatio: 2.0, pre: 4, pausa: 3, sensoryQa: { taste: 'sour_bitter' } },
    currentStats: { avgTVal: 93.6, avgFlow: 1.45, firstDropSec: 7.2, finalRatio: 2.02, maxW: 36.4 },
    currentDose: 18.0,
    currentRecipe: { temp: 94, ratio: 2.0, grind: 2.3, pre: 4, pausa: 3 },
    history: [
      { duration: 29.0, maxP: 9.0, maxT: 94.0, bean: 'Colombia Huila' },
      { duration: 24.0, maxP: 8.4, maxT: 92.5, bean: 'Colombia Huila', savedDose: 18.0, weight: [0, 2, 18, 36], temp: [92, 92, 92, 92], pres: [3, 8.4, 8.2, 8.0] },
      { isGolden: true, duration: 28.0, maxP: 9.0, maxT: 93.2, bean: 'Colombia Huila', savedDose: 18.0, weight: [0, 0.5, 16, 36], temp: [93, 93, 93, 93], pres: [3, 9.0, 9.0, 8.8] }
    ],
    metaList: [
      { bean: 'Colombia Huila', target: 94, grind: 2.3, sensoryQa: { taste: 'sour_bitter' } },
      { bean: 'Colombia Huila', target: 92, grind: 2.5, bbwProf: 1, tasteFeedback: { taste: 'sour_high', applied: true }, geminiAnalysis: { appliedToHardware: true } },
      { isGolden: true, bean: 'Colombia Huila', target: 93, grind: 2.4, bbwProf: 1, sensoryQa: { taste: 'balanced' } }
    ],
    doseList: [18.0, 18.0, 18.0],
    beanNameHint: 'Colombia Huila'
  });
  assert(calMem.goldShotRef && calMem.goldShotRef.sameBean, 'Debe encontrar Gold Shot del mismo grano');
  assert(calMem.goldShotRef.deltasText.includes('Δduración +1.0s') && calMem.goldShotRef.summary.includes('Gold #1'), 'Debe calcular deltas vs Gold Shot');
  assert(calMem.calibrationChain.some((line) => line.includes('DF54 2,5→2,3') && line.includes('[vía Gemini]') && line.includes('sour_high → sour_bitter')),
    'Debe trazar cadena de ajustes y cambio de sabor');

  const promptWithMem = gem.construirPromptAnalisisExtraccion({
    shotLabel: '#3',
    log: { duration: 29.0, maxP: 9.0, maxT: 94.0, temp: [93.5], pres: [9.0], weight: [36.4] },
    stats: { n: 1, temps: [93.5], press: [9.0], weights: [36.4], flowArr: [1.4], maxW: 36.4, endW: 36.4, finalRatio: 2.02 },
    meta: { bean: 'Colombia Huila', grind: 2.3 },
    recipe: { temp: 94, ratio: 2.0, grind: 2.3 },
    goldShotRef: calMem.goldShotRef,
    calibrationChain: calMem.calibrationChain
  });
  assert(promptWithMem.includes('REFERENCIA GOLD SHOT DE TU MÁQUINA (MISMO GRANO)') && promptWithMem.includes('MEMORIA DE CALIBRACIÓN'),
    'Prompt debe inyectar memoria de calibración y referencia Gold Shot');

  const poMem = gem.construirMemoriaCalibracionPourOver(
    { method: 'v60', bean: 'Etiopia Sidamo', dose: 15, finalWeight: 240, elapsed: 165, peakFlow: 5.5 },
    [
      { method: 'v60', bean: 'Etiopia Sidamo', dose: 15, finalWeight: 240, elapsed: 165, peakFlow: 5.5 },
      { method: 'v60', bean: 'Etiopia Sidamo', dose: 15, finalWeight: 238, elapsed: 170, peakFlow: 5.0, sensory: { taste: 'balanced' }, geminiAnalysis: { data: { score_overall: 92 } } }
    ],
    0
  );
  assert(poMem.length === 1 && poMem[0].includes('Referencia dulce previa'), 'Debe detectar referencia dulce previa en Pour-Over');

  const cites = gem.extractInteractionCitations({
    outputs: [{
      type: 'text',
      text: 'ok',
      annotations: [
        { type: 'file_citation', file_name: 'Physics of Filter Coffee.pdf', source: 'Cap. 4 Extracción' },
        { type: 'file_citation', file_name: 'Physics of Filter Coffee.pdf', source: 'Cap. 4 Extracción' }
      ]
    }],
    steps: [{
      type: 'model_output',
      content: [{
        type: 'text',
        text: 'ok',
        annotations: [{ type: 'file_citation', file_name: 'Espresso Guide.md', source: 'Channeling' }]
      }]
    }]
  });
  assert.equal(cites.length, 2, 'Debe extraer y deduplicar citas file_citation de outputs y steps');
  assert.equal(gem.resolverMimeTypeBiblioteca({ name: 'libro.pdf', type: '' }), 'application/pdf');
  assert.equal(gem.resolverMimeTypeBiblioteca({ name: 'apuntes.md', type: '' }), 'text/markdown');
  assert.equal(gem.resolverMimeTypeBiblioteca({ name: 'notas.txt', type: 'application/octet-stream' }), 'text/plain');

  const compiledPb = gem.compilarPlaybookDesdePasadas([
    { title: 'ESPRESSO', text: '- Mantener headspace 2mm en canasta IKAPE\n- Si cola >1.45x corregir WDT', citations: [{ fileName: 'EspressoGuide.pdf' }] },
    { title: 'AGUA', text: 'SIN CONTENIDO' },
    { title: 'POUR-OVER', text: '- Bloom 3x dosis por 45s', citations: [] }
  ], [{ displayName: 'ManualBarista.pdf' }]);
  assert.equal(compiledPb.activeSections, 2, 'Debe descartar secciones SIN CONTENIDO');
  assert(compiledPb.text.includes('Fuentes estudiadas: ManualBarista.pdf, EspressoGuide.pdf'));
  assert(compiledPb.text.includes('[ESPRESSO]') && compiledPb.text.includes('[POUR-OVER]') && !compiledPb.text.includes('[AGUA]'));

  const promptPb = gem.construirPromptAnalisisExtraccion({
    shotLabel: '#8',
    log: { duration: 28, maxP: 9.0, maxT: 93, temp: [93], pres: [9.0], weight: [36] },
    stats: { n: 1, temps: [93], press: [9.0], weights: [36], flowArr: [1.5], maxW: 36, endW: 36, finalRatio: 2.0 },
    meta: { grind: 2.4 },
    recipe: { temp: 93, ratio: 2.0, grind: 2.4 },
    playbookText: compiledPb.text
  });
  assert(promptPb.includes('REGLAS ESTUDIADAS DE TU BIBLIOTECA (PLAYBOOK DEL BARISTA)') && promptPb.includes('headspace 2mm'),
    'Prompt Espresso debe inyectar Playbook destilado');

  const poPromptPb = gem.construirPromptAnalisisPourOver({
    method: 'v60', bean: 'Kenya AA', dose: 15, targetWater: 240, finalWeight: 238, elapsed: 170, peakFlow: 5.0, avgFlow: 1.4
  }, { playbookText: compiledPb.text });
  assert(poPromptPb.includes('REGLAS ESTUDIADAS DE TU BIBLIOTECA (PLAYBOOK)') && poPromptPb.includes('Bloom 3x dosis'),
    'Prompt Pour-Over debe inyectar Playbook destilado');
}
console.log('   ✔ Prompt, parseo Interactions API y diff de receta Gemini verificados (Espresso + Pour-Over)');

console.log('5) Ejecutando pruebas unitarias de js/pourover-grinders.js...');
const poGr = require(path.join(jsDir, 'pourover-grinders.js'));
{
  assert.deepEqual(poGr.PO_GRINDER_ORDER, ['df54', 'm40', 'r3', 'whirly']);
  const fDf = poGr.formatearValorMolinilloPo('df54', 58);
  assert.equal(fDf.primary, '58');
  assert(fDf.secondary.includes('5,8'));

  const fM40 = poGr.formatearValorMolinilloPo('m40', 48);
  assert.equal(fM40.primary, '48 clicks');
  assert(fM40.secondary.includes('4v+0'));

  const fM40b = poGr.formatearValorMolinilloPo('m40', 40);
  assert.equal(fM40b.primary, '40 clicks');
  assert(fM40b.secondary.includes('3v+4'));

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

  assert.equal(core.inferirPerfilBbwPorTexto('Canasta ALIKISS'), 2);
  assert.equal(core.inferirPerfilBbwPorTexto('Canasta IKAPE 19g'), 1);
  assert.equal(core.inferirPerfilBbwPorTexto('Colombia Geisha'), null);

  assert.equal(core.resolverTargetPerfilPolling({ bean: 'Canasta IKAPE 19g', bbwProf: 1 }, 2), 1);
  assert.equal(core.resolverTargetPerfilPolling({ bean: 'Canasta ALIKISS', bbwProf: 1 }, 1), 2);
  assert.equal(core.resolverTargetPerfilPolling({ bean: 'Geisha', bbwProf: 2 }, 1), 2);
  assert.equal(core.resolverTargetPerfilPolling({ bean: '' }, 2), 2);

  // Test completo de aislamiento IKAPE (1) vs ALIKISS (2) en cargarPerfil() y saveBbw()
  const storageMap = new Map([
    ['bbw_active_profile', '1'],
    ['bbw_profiles', JSON.stringify({
      1: { bean: 'Canasta IKAPE 19g', pre: '3', pausa: '3', expTime: '30', tWeight: '38.0', tRatio: '2.0', useRatio: true, grind: '1.5', _saved: true },
      2: { bean: 'Canasta IKAPE 19g', pre: '3', pausa: '3', expTime: '30', tWeight: '38.0', tRatio: '2.0', useRatio: true, grind: '1.5', _saved: true }
    })]
  ]);
  const makeEl = () => ({
    value: '', textContent: '', innerText: '', innerHTML: '', checked: false, hidden: false, disabled: false, style: {}, _attrs: {},
    setAttribute(k, v) { this._attrs[k] = String(v); },
    getAttribute(k) { return this._attrs[k]; },
    classList: { toggle() {}, add() {}, remove() {} },
    addEventListener() {}, appendChild() {}, querySelectorAll() { return []; }, querySelector() { return null; }
  });
  const elMap = new Map();
  const getEl = (id) => {
    if (!elMap.has(id)) {
      const el = makeEl();
      if (id === 'graphCanvas') el.getContext = () => ({});
      elMap.set(id, el);
    }
    return elMap.get(id);
  };
  const fetchedUrls = [];
  const ctx2 = {
    console, Math, Date, JSON, Number, String, Boolean, Array, Object, encodeURIComponent,
    setTimeout, clearTimeout,
    AbortController: typeof AbortController !== 'undefined' ? AbortController : function () { this.signal = {}; this.abort = () => {}; },
    location: { protocol: 'http:' },
    window: {},
    fetch: async (url) => {
      fetchedUrls.push(String(url));
      return { ok: true, json: async () => ({ ok: 1 }), text: async () => 'OK' };
    },
    performance: { now: () => 0 },
    requestAnimationFrame: () => 0,
    localStorage: {
      getItem: (k) => (storageMap.has(k) ? storageMap.get(k) : null),
      setItem: (k, v) => { storageMap.set(k, String(v)); },
      removeItem: (k) => { storageMap.delete(k); }
    },
    document: { activeElement: null, getElementById: getEl, querySelector: makeEl, createElement: makeEl },
    lastStatusData: { extMode: 1, bbwProf: 1, bean: 'Canasta IKAPE 19g', pre: 3, pausa: 3, expTime: 30, tWeight: 38.0, tRatio: 2.0, useRatio: 1, grind: 1.5 },
    pressureCfg: { bPreM: 0, bPreP: 3.0, bMaxP: 9.0, b1Drop: 1, bTailP: 9.0, bTailG: 0.0, bFlowL: 0.0, pLim: 9.5, dMin: 60 },
    vaultBeansCache: [
      { id: 0, name: 'Canasta IKAPE 19g', doseGrams: 19, targetRatio: 2.0, targetTemp: 93, grindDf54: 1.5, preSec: 3, pauseSec: 3, expSec: 30 },
      { id: 1, name: 'Canasta ALIKISS', doseGrams: 18, targetRatio: 2.1, targetTemp: 92, grindDf54: 2.5, preSec: 4, pauseSec: 2, expSec: 28 }
    ],
    vaultActiveBeanId: 0,
    lockInputsUntil: 0,
    lockPresSliderUntil: 0,
    lockExtModeUntil: 0,
    pendingExtModeVal: null,
    fallbackExtModeVal: 1,
    ultimaDosisPesada: 18.0,
    mostrarToast() {},
    actualizarResumenPresionBbw() {},
    actualizarResumenGranoActivoDashboard() {},
    renderizarTarjetasBoveda() {},
    syncPresSlider() {},
    module: { exports: {} }
  };
  ctx2.window.fetch = ctx2.fetch;
  vm.createContext(ctx2);
  vm.runInContext(fs.readFileSync(path.join(jsDir, 'espresso-core.js'), 'utf8'), ctx2);

  // Al cambiar al tab 2 (ALIKISS), debe reparar el perfil contaminado y aplicar ALIKISS (id=1), nunca IKAPE
  (async () => {
    vm.runInContext('cargarPerfil(2, true);', ctx2);
    assert.equal(getEl('wBean').value, 'Canasta ALIKISS');
    assert.equal(String(getEl('wGrind').value), '2.5');
    assert.equal(String(getEl('wPre').value), '4');
    assert.equal(ctx2.vaultActiveBeanId, 1);

    await new Promise((r) => setTimeout(r, 20));
    assert(fetchedUrls.some((u) => u.includes('192.168.1.189/setSettings?') && u.includes('bbwProf=2') && u.includes('extMode=1') && u.includes('Canasta%20ALIKISS')),
      'saveBbw tras seleccionar ALIKISS debe enviar bbwProf=2 y Canasta ALIKISS a .189');
    assert(fetchedUrls.some((u) => u.includes('192.168.1.190/selectBean?id=1&apply=0')),
      'Debe seleccionar Canasta ALIKISS (id=1) en IKAPE sin sobrescribir .189');
    assert(fetchedUrls.some((u) => u.includes('192.168.1.190/saveBean?id=1&skipOster=1')),
      'Debe guardar cambios de ALIKISS en bean id=1 con skipOster=1');
    assert(!fetchedUrls.some((u) => u.includes('/saveBean?id=0') || u.includes('Canasta%20IKAPE')),
      'No debe aplicar ni sobreescribir Canasta IKAPE al seleccionar ALIKISS');

    // Guardar ajuste en ALIKISS y verificar que IKAPE (tab 1) sigue intacto
    fetchedUrls.length = 0;
    getEl('wGrind').value = '2.3';
    vm.runInContext('saveBbw(false, true);', ctx2);
    await new Promise((r) => setTimeout(r, 20));
    assert(fetchedUrls.some((u) => u.includes('192.168.1.189/setSettings?') && u.includes('bbwProf=2') && u.includes('grind=2.3') && u.includes('Canasta%20ALIKISS')));
    assert(fetchedUrls.some((u) => u.includes('192.168.1.190/saveBean?id=1&skipOster=1') && u.includes('grindDf54=2.3')));
    const storedProfiles = JSON.parse(storageMap.get('bbw_profiles'));
    assert.equal(storedProfiles[1].bean, 'Canasta IKAPE 19g');
    assert.equal(storedProfiles[1].grind, '1.5');
    assert.equal(storedProfiles[2].bean, 'Canasta ALIKISS');
    assert.equal(storedProfiles[2].grind, '2.3');

    // Verificar selector externo de canasta en modo Flow Profiling vs Brew By Weight
    vm.runInContext('aplicarEstadoModoVisual(false);', ctx2);
    assert.equal(getEl('quickBbwBasketBar').hidden, true);
    vm.runInContext('aplicarEstadoModoVisual(true);', ctx2);
    assert.equal(getEl('quickBbwBasketBar').hidden, false);
    assert.equal(getEl('btnQuickBasket2').getAttribute('aria-pressed'), 'true');
    assert.equal(getEl('btnQuickBasket1').getAttribute('aria-pressed'), 'false');

    fetchedUrls.length = 0;
    vm.runInContext('seleccionarCanastaBbw(1);', ctx2);
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(getEl('btnQuickBasket1').getAttribute('aria-pressed'), 'true');
    assert.equal(getEl('btnQuickBasket2').getAttribute('aria-pressed'), 'false');
    assert.equal(ctx2.vaultActiveBeanId, 0);
    assert(fetchedUrls.some((u) => u.includes('192.168.1.189/setSettings?') && u.includes('bbwProf=1') && u.includes('Canasta%20IKAPE')),
      'seleccionarCanastaBbw(1) debe enviar bbwProf=1 y Canasta IKAPE a .189');
    console.log('   ✔ Normalización DF54, aislamiento IKAPE/ALIKISS y selector BBW externo verificados');

    console.log('7) Ejecutando pruebas unitarias de js/pourover-recipe-import.js...');
    const poImp = require(path.join(jsDir, 'pourover-recipe-import.js'));
    assert.equal(poImp.PO_RECIPE_SCHEMA_ID, 'esp-resso-pourover-recipe/v1');

    const sampleJsonText = '```json\n' + JSON.stringify({
      schema: 'esp-resso-pourover-recipe/v1',
      id: 'test_etiopia_v60',
      title: 'Etiopía Gedeb Floral (V60)',
      coffee: {
        name: 'Etiopía Gedeb Worka',
        roaster: 'Test Roaster',
        origin: 'Yirgacheffe, Etiopía',
        variety: 'Heirloom',
        altitude: '2100 msnm',
        process: 'Lavado',
        roastLevel: 'Claro',
        tastingNotes: 'Jazmín, bergamota, durazno'
      },
      method: {
        baseMethod: 'Hario V60',
        dripper: 'Hario V60 02',
        filter: 'Cafec Abaca',
        style: '3 vertidos claridad',
        rationale: 'Maximiza notas florales y dulzor limpio.'
      },
      brew: {
        doseG: 15,
        totalWaterG: 250,
        tempC: 94,
        targetTimeSec: 175,
        flowRangeGs: [3.5, 5.0]
      },
      water: {
        profileId: 'floral',
        label: 'Ligera / Floral RO',
        khPpm: 30,
        ghPpm: 55,
        kettleVolMl: 800
      },
      grinders: {
        recommended: 'm40',
        texture: 'Media-fina',
        df54: { value: 52, range: [48, 56], note: 'Planas claras' },
        m40: { value: 44, range: [41, 47], note: '1v+20 RedClix' },
        r3: { value: 92, range: [86, 98], note: '' },
        whirly: { value: 45, range: [42, 48], note: '1.5' }
      },
      prepChecklist: ['Enjuagar filtro Cafec Abaca', 'Calentar agua a 94°C'],
      stages: [
        { name: 'Bloom', startSec: 0, pourEndSec: 10, endSec: 45, pourG: 45, targetW: 45, tip: 'Swirl suave' },
        { name: 'Vertido 1', startSec: 45, pourEndSec: 65, endSec: 85, targetW: 150, flowGs: '4–5 g/s', technique: 'Espiral lenta', tip: 'Sin tocar paredes' },
        { name: 'Vertido 2 + Drawdown', startSec: 85, pourEndSec: 110, endSec: 175, targetW: 250, tip: 'Swirl final suave' }
      ],
      dialIn: {
        ifSour: 'Aumentar temp +1°C o afinar 2 clicks',
        ifBitter: 'Engrosar 2 clicks o bajar temp -2°C'
      }
    }) + '\n```';

    const parsedRec = poImp.validarYNormalizarRecetaPourover(sampleJsonText);
    assert.equal(parsedRec.ok, true, 'Debe validar JSON válido envuelto en fences markdown');
    assert.equal(parsedRec.recipe.method.baseMethod, 'v60');
    assert.equal(parsedRec.recipe.brew.pourWaterG, 250);
    assert.equal(parsedRec.recipe.stages[1].pourG, 105, 'Debe calcular pourG delta automáticamente');
    assert.equal(parsedRec.recipe.stages[2].pourG, 100, 'Debe calcular pourG delta etapa 3');
    assert.equal(parsedRec.recipe.grinders.recommended, 'm40');

    // Rechazos claros
    assert.equal(poImp.validarYNormalizarRecetaPourover('{malformed').ok, false);
    assert.equal(poImp.validarYNormalizarRecetaPourover({ brew: { doseG: 15, totalWaterG: 240 }, stages: [] }).ok, false);
    assert.equal(poImp.validarYNormalizarRecetaPourover({ brew: { doseG: 2, totalWaterG: 240 }, stages: [{ startSec: 0, endSec: 60, targetW: 240 }] }).ok, false);
    assert.equal(poImp.validarYNormalizarRecetaPourover({ schema: 'otro-schema/v9', brew: { doseG: 15, totalWaterG: 240 }, stages: [{ startSec: 0, endSec: 60, targetW: 240 }] }).ok, false);

    // Escalamiento proporcional e iced
    const exactStages = poImp.escalarEtapasRecetaImportada(parsedRec.recipe, 250, { iced: false, iceWater: 0 });
    assert.equal(exactStages[0].targetW, 45);
    assert.equal(exactStages[2].targetW, 250);

    const icedStages = poImp.escalarEtapasRecetaImportada(parsedRec.recipe, 150, { iced: true, iceWater: 100 });
    assert.equal(icedStages[2].targetW, 150);
    assert(icedStages[0].targetW > 0 && icedStages[0].targetW < icedStages[1].targetW);
    assert(icedStages[0].tip.includes('100g') && icedStages[0].tip.toLowerCase().includes('hielo'), 'Debe anteponer tip de hielo cuando se activa Flash Brew');

    // Integración con pourover-grinders: no doble-multiplicar por tueste/hielo y preservar offset manual
    const gWithRec = poGr.calcularAjustesMolinillosPourover({
      method: 'v60',
      iced: true,
      roastLevel: 'Claro',
      importedRecipe: parsedRec.recipe
    });
    assert.equal(gWithRec.fromImportedRecipe, true);
    assert.equal(gWithRec.grinders.df54.adjBase, 52, 'DF54 debe usar valor exacto del JSON sin doble factor');
    assert.equal(gWithRec.grinders.m40.adjBase, 44, 'M40 debe usar valor exacto del JSON sin doble factor');
    assert.equal(gWithRec.grinders.r3.adjBase, 92, 'R3 debe usar valor exacto del JSON sin doble factor');
    assert.equal(gWithRec.grinders.whirly.adjBase, 45, 'Whirly debe usar valor exacto del JSON sin doble factor');
    assert.equal(gWithRec.grinders.m40.adjMin, 41);
    assert.equal(gWithRec.grinders.m40.adjMax, 47);

    const gWithOffset = poGr.calcularAjustesMolinillosPourover({
      method: 'v60',
      iced: false,
      roastLevel: 'Claro',
      importedRecipe: parsedRec.recipe,
      offsetsMap: { 'v60::m40': 2 }
    });
    assert.equal(gWithOffset.grinders.m40.adjBase, 46, 'Debe respetar el offset manual del usuario sobre la receta JSON');
    console.log('   ✔ Importador JSON, escalamiento e integración con 4 molinillos verificados');

    console.log('8) Ejecutando pruebas unitarias de variaciones (1/2/3 tazas + Caliente/Hielo)...');
    assert.equal(poImp.detectarTazasBaseRecetaPourover({ brew: { doseG: 16 } }), 1);
    assert.equal(poImp.detectarTazasBaseRecetaPourover({ brew: { doseG: 30 } }), 2);
    assert.equal(poImp.detectarTazasBaseRecetaPourover({ brew: { doseG: 48 } }), 3);
    assert.equal(poImp.detectarTazasBaseRecetaPourover({ brew: { doseG: 18, servings: 2 } }), 2);

    const flashBaseRes = poImp.validarYNormalizarRecetaPourover({
      schema: 'esp-resso-pourover-recipe/v1',
      id: 'test_flash_suiren',
      title: 'Test Flash Brew Suiren',
      method: { baseMethod: 'v60', dripper: 'Hario Suiren (filtro V60 02)', filter: 'V60 02 blanco' },
      brew: {
        doseG: 16,
        totalWaterG: 240,
        iced: true,
        icePct: 40,
        iceWaterG: 96,
        pourWaterG: 144,
        tempC: 90,
        targetTimeSec: 140,
        flowRangeGs: [2.5, 4.0]
      },
      water: { profileId: 'clarity', label: 'Alta Claridad RO', khPpm: 39, ghPpm: 69, kettleVolMl: 500 },
      grinders: {
        recommended: 'df54',
        df54: { value: 62, range: [59, 65], note: 'RDT' },
        m40: { value: 42, range: [40, 44], note: '' },
        r3: { value: 70, range: [66, 74], note: '' },
        whirly: { value: 42, range: [39, 45], note: '' }
      },
      prepChecklist: [
        'Pesar 96g de hielo dentro de la jarra fría.',
        'Hacer WDT Ikape en seco antes de verter.'
      ],
      stages: [
        { name: '1. Bloom', startSec: 0, pourEndSec: 12, endSec: 40, pourG: 48, targetW: 48, flowGs: '3.5–4.5 g/s', tip: '🧊 96g de hielo ya en la jarra y balanza tarada en 0.0g. Vierte 48g parejos hasta 0:40.' },
        { name: '2. Cuerpo', startSec: 40, pourEndSec: 56, endSec: 75, pourG: 52, targetW: 100, flowGs: '3.0–3.5 g/s', tip: 'Vierte 52g hasta 100g.' },
        { name: '3. Final', startSec: 75, pourEndSec: 91, endSec: 95, pourG: 44, targetW: 144, flowGs: '2.5–3.0 g/s', tip: 'Completa con 44g hasta 144g.' },
        { name: '4. Drawdown', startSec: 95, pourEndSec: 95, endSec: 140, pourG: 0, targetW: 144, flowGs: '—', tip: 'Al terminar retira el Suiren y agita la jarra para enfriar de golpe sobre hielo.' }
      ]
    });
    assert.equal(flashBaseRes.ok, true);
    const flashBase = flashBaseRes.recipe;

    // Sin modificación: identidad exacta
    const sameVar = poImp.construirVariacionRecetaImportada(flashBase, { cups: 1, iced: true, icePct: 40 });
    assert.equal(sameVar._variant.isModified, false);
    assert.equal(sameVar.brew.doseG, 16);
    assert.equal(sameVar.grinders.df54.value, 62);
    assert.equal(sameVar.brew.targetTimeSec, 140);

    // 2 tazas Hielo
    const v2Ice = poImp.construirVariacionRecetaImportada(flashBase, { cups: 2, iced: true, icePct: 40 });
    assert.equal(v2Ice._variant.isModified, true);
    assert.equal(v2Ice.brew.doseG, 32);
    assert.equal(v2Ice.brew.totalWaterG, 480);
    assert.equal(v2Ice.brew.iceWaterG, 192);
    assert.equal(v2Ice.brew.pourWaterG, 288);
    assert.equal(v2Ice.grinders.df54.value, 70);
    assert.equal(v2Ice.grinders.m40.value, 50);
    assert.equal(v2Ice.grinders.r3.value, 81);
    assert.equal(v2Ice.grinders.whirly.value, 49);
    assert(v2Ice.brew.targetTimeSec >= 165 && v2Ice.brew.targetTimeSec <= 185, `targetTimeSec 2T fuera de rango: ${v2Ice.brew.targetTimeSec}`);
    assert(v2Ice.stages[0].tip.includes('192g') && v2Ice.stages[0].tip.includes('96g'), `Tip 2T no reemplazó tokens correctamente: ${v2Ice.stages[0].tip}`);
    assert(v2Ice.water.kettleVolMl >= 600, `kettleVolMl 2T esperado >= 600, fue ${v2Ice.water.kettleVolMl}`);

    // Integración con pourover-grinders
    const gV2 = poGr.calcularAjustesMolinillosPourover({
      method: 'v60',
      iced: true,
      roastLevel: 'Medio',
      importedRecipe: v2Ice
    });
    assert.equal(gV2.grinders.df54.adjBase, 70);
    assert(gV2.activeTags.includes('☕ 2 tazas'), `activeTags debe incluir "☕ 2 tazas": ${JSON.stringify(gV2.activeTags)}`);

    // 3 tazas Hielo
    const v3Ice = poImp.construirVariacionRecetaImportada(flashBase, { cups: 3, iced: true, icePct: 40 });
    assert.equal(v3Ice.brew.doseG, 48);
    assert.equal(v3Ice.brew.totalWaterG, 720);
    assert.equal(v3Ice.brew.iceWaterG, 288);
    assert.equal(v3Ice.brew.pourWaterG, 432);
    assert.equal(v3Ice.grinders.df54.value, 76);
    assert.equal(v3Ice.grinders.m40.value, 56);
    assert(v3Ice.brew.targetTimeSec >= 195, `targetTimeSec 3T esperado >= 195, fue ${v3Ice.brew.targetTimeSec}`);
    assert(v3Ice._variant.capacityWarning.length > 0, 'Debe advertir sobre lote grande en filtro 02 para 48g');

    // 1 taza Caliente (desde Flash Brew)
    const v1Hot = poImp.construirVariacionRecetaImportada(flashBase, { cups: 1, iced: false });
    assert.equal(v1Hot.brew.iced, false);
    assert.equal(v1Hot.brew.iceWaterG, 0);
    assert.equal(v1Hot.brew.pourWaterG, 240);
    assert.equal(v1Hot.grinders.df54.value, 73);
    assert.equal(v1Hot.grinders.m40.value, 49);
    assert.equal(v1Hot.grinders.r3.value, 82);
    assert.equal(v1Hot.grinders.whirly.value, 49);
    assert(v1Hot.brew.targetTimeSec >= 155, `targetTimeSec 1T Caliente esperado >= 155, fue ${v1Hot.brew.targetTimeSec}`);
    assert(v1Hot.stages[0].tip.includes('Modo Caliente') && !v1Hot.stages[0].tip.includes('96g de hielo'), `Tip 1T Caliente inesperado: ${v1Hot.stages[0].tip}`);
    assert(!v1Hot.prepChecklist.some((x) => /pesar.*hielo/i.test(x)), 'Checklist caliente no debe pedir pesar hielo');

    // Variación inversa: desde 1T Caliente (parsedRec.recipe) a 1T Hielo 40%
    const vHotToIce = poImp.construirVariacionRecetaImportada(parsedRec.recipe, { cups: 1, iced: true, icePct: 40 });
    assert.equal(vHotToIce.brew.iced, true);
    assert.equal(vHotToIce.brew.iceWaterG, 100);
    assert.equal(vHotToIce.brew.pourWaterG, 150);
    assert.equal(vHotToIce.brew.tempC, 95);
    assert.equal(vHotToIce.grinders.df54.value, 44);
    assert.equal(vHotToIce.grinders.m40.value, 37);
    assert(vHotToIce.stages[0].tip.includes('100g') && vHotToIce.stages[0].tip.toLowerCase().includes('hielo'));

    // Alerta de capacidad en Timemore B75
    const b75Res = poImp.validarYNormalizarRecetaPourover({
      schema: 'esp-resso-pourover-recipe/v1',
      method: { baseMethod: 'b75_fast', dripper: 'Timemore B75' },
      brew: { doseG: 16, totalWaterG: 248 },
      stages: [{ name: 'Bloom', startSec: 0, endSec: 40, targetW: 248 }]
    });
    const b75v2 = poImp.construirVariacionRecetaImportada(b75Res.recipe, { cups: 2, iced: false });
    assert(/b75/i.test(b75v2._variant.capacityWarning), `Debe advertir límite B75 en 32g: ${b75v2._variant.capacityWarning}`);
    console.log('   ✔ Variaciones 1/2/3 tazas, Caliente/Hielo, checklist, tips y alertas de capacidad verificados');

    console.log('9) Ejecutando pruebas unitarias de biblioteca persistente (nube/caché local)...');
    const dirtyEntry = poImp.prepararEntradaRecetaGuardada(
      { ...v2Ice, id: 'Bolivia Taipiplaya #1!', _instanceId: 99 },
      { savedAt: 1000, updatedAt: 2000 },
      { pendingSync: true, updatedAt: 5000 }
    );
    assert.equal(dirtyEntry.id, 'bolivia_taipiplaya_1');
    assert.equal(dirtyEntry.savedAt, 1000, 'Debe preservar savedAt original al actualizar');
    assert.equal(dirtyEntry.updatedAt, 5000);
    assert.equal(dirtyEntry.pendingSync, true);
    assert.equal(dirtyEntry.recipe._instanceId, undefined, 'No debe persistir _instanceId');
    assert.equal(dirtyEntry.recipe._variant, undefined, 'No debe persistir _variant');

    const remoteMock = [
      { id: 'rec_a', savedAt: 100, updatedAt: 300, recipe: { id: 'rec_a', title: 'Remota A' } },
      { id: 'rec_b', savedAt: 200, updatedAt: 400, recipe: { id: 'rec_b', title: 'Remota B' } }
    ];
    const localMock = [
      { id: 'rec_a', savedAt: 100, updatedAt: 200, pendingSync: false, recipe: { id: 'rec_a', title: 'Local Vieja' } },
      { id: 'rec_c', savedAt: 500, updatedAt: 600, pendingSync: true, recipe: { id: 'rec_c', title: 'Local Pendiente' } },
      { id: 'rec_b', savedAt: 200, updatedAt: 700, pendingSync: true, recipe: { id: 'rec_b', title: 'Local B Nueva' } }
    ];
    const mergedLib = poImp.fusionarBibliotecaRecetas(localMock, remoteMock);
    assert.equal(mergedLib.length, 3);
    assert.equal(mergedLib[0].id, 'rec_b');
    assert.equal(mergedLib[0].recipe.title, 'Local B Nueva', 'Debe preservar pendingSync local más reciente');
    assert.equal(mergedLib[1].id, 'rec_c');
    assert.equal(mergedLib[1].pendingSync, true);
    assert.equal(mergedLib[2].id, 'rec_a');
    assert.equal(mergedLib[2].recipe.title, 'Remota A', 'Nube gana cuando local no está pendingSync');

    const overflowRemote = Array.from({ length: 60 }, (_, idx) => ({
      id: `r_${idx}`,
      savedAt: idx,
      updatedAt: idx,
      recipe: { id: `r_${idx}`, title: `R${idx}` }
    }));
    const cappedLib = poImp.fusionarBibliotecaRecetas([], overflowRemote);
    assert.equal(cappedLib.length, 48, 'Debe limitar la biblioteca a 48 recetas');
    assert.equal(cappedLib[0].id, 'r_59');
    console.log('   ✔ Biblioteca persistente: limpieza de efímeros, fusión nube/local y tope de 48 verificados');

    console.log('10) Ejecutando pruebas unitarias del coach interactivo por peso/tiempo...');
    const switchStages = [
      { name: '1. Bloom', startSec: 0, pourEndSec: 12, endSec: 45, pourG: 48, targetW: 48, valve: 'open', tip: 'Bloom' },
      { name: '2. Percolación', startSec: 45, pourEndSec: 63, endSec: 75, pourG: 72, targetW: 120, valve: 'open', tip: '50%' },
      { name: '3. Inmersión', startSec: 75, pourEndSec: 100, endSec: 135, pourG: 120, targetW: 240, valve: 'closed', tip: 'Cerrar' },
      { name: '4. Drawdown', startSec: 135, pourEndSec: 135, endSec: 180, pourG: 0, targetW: 240, valve: 'open', tip: 'Abrir' }
    ];
    const cZero = poImp.calcularPasoInteractivoPourover(switchStages, 0.0, 0, 0, null);
    assert.equal(cZero.idx, 0);
    assert.equal(cZero.phase, 'ready');
    assert.equal(cZero.isZeroWeight, true);

    const cArmed = poImp.calcularPasoInteractivoPourover(switchStages, 0.2, 0, 1, null);
    assert.equal(cArmed.idx, 0);
    assert.equal(cArmed.phase, 'armed');

    const cPour1 = poImp.calcularPasoInteractivoPourover(switchStages, 25, 6, 2, null);
    assert.equal(cPour1.idx, 0);
    assert.equal(cPour1.phase, 'pouring');
    assert.equal(cPour1.remG, 23);
    assert.equal(cPour1.stepPct, 52);

    const cWait1 = poImp.calcularPasoInteractivoPourover(switchStages, 48, 14, 2, null);
    assert.equal(cWait1.idx, 0);
    assert.equal(cWait1.phase, 'waiting');
    assert.equal(cWait1.remSec, 31);
    assert.equal(cWait1.nextStage.name, '2. Percolación');

    const cEarlyAdv = poImp.calcularPasoInteractivoPourover(switchStages, 55, 20, 2, null);
    assert.equal(cEarlyAdv.idx, 1);
    assert.equal(cEarlyAdv.phase, 'pouring');
    assert.equal(cEarlyAdv.remG, 65);

    // Solo balanza (st=0): avanza automáticamente por peso
    assert.equal(poImp.calcularPasoInteractivoPourover(switchStages, 0, 0, 0, null).idx, 0);
    assert.equal(poImp.calcularPasoInteractivoPourover(switchStages, 48, 0, 0, null).idx, 1);
    assert.equal(poImp.calcularPasoInteractivoPourover(switchStages, 120, 0, 0, null).idx, 2);
    const cScaleDraw = poImp.calcularPasoInteractivoPourover(switchStages, 240, 0, 0, null);
    assert.equal(cScaleDraw.idx, 3);
    assert.equal(cScaleDraw.phase, 'drawdown');

    // Inmersión con cronómetro activo
    const cWaitImm = poImp.calcularPasoInteractivoPourover(switchStages, 240, 100, 2, null);
    assert.equal(cWaitImm.idx, 2);
    assert.equal(cWaitImm.phase, 'waiting');
    const cOpenDraw = poImp.calcularPasoInteractivoPourover(switchStages, 240, 136, 2, null);
    assert.equal(cOpenDraw.idx, 3);
    assert.equal(cOpenDraw.phase, 'drawdown');

    // Terminado
    const cDone = poImp.calcularPasoInteractivoPourover(switchStages, 240, 180, 3, null);
    assert.equal(cDone.phase, 'done');
    assert.equal(cDone.stepPct, 100);

    // Vista previa manual antes de verter
    const cPrev = poImp.calcularPasoInteractivoPourover(switchStages, 0, 0, 0, 2);
    assert.equal(cPrev.idx, 2);
    assert.equal(cPrev.phase, 'preview');
    assert.equal(cPrev.isManual, true);
    console.log('   ✔ Coach interactivo por peso/tiempo, avance automático y vista previa verificados');

    console.log('11) Ejecutando pruebas unitarias de Brew Assist v2 (Granos -> Jarra -> Modo -> [Hielo] -> Molido -> Auto)...');
    const ba = require(path.join(jsDir, 'pourover-brew-assist.js'));
    // Cálculo caliente, hielo porcentual e hielo fijo real
    const baHot = ba.calcularAguaDesdeDosisBrewAssist(15.6, 15, false, 0);
    assert.equal(baHot.doseG, 15.6);
    assert.equal(baHot.totalWaterG, 234);
    assert.equal(baHot.pourWaterG, 234);
    assert.equal(baHot.iceWaterG, 0);

    const baIce = ba.calcularAguaDesdeDosisBrewAssist(16.0, 15, true, 40);
    assert.equal(baIce.totalWaterG, 240);
    assert.equal(baIce.iceWaterG, 96);
    assert.equal(baIce.pourWaterG, 144);

    const baFixedIce = ba.calcularAguaDesdeDosisBrewAssist(16.0, 15, true, 40, 98);
    assert.equal(baFixedIce.iceWaterG, 98);
    assert.equal(baFixedIce.pourWaterG, 142);
    assert.equal(baFixedIce.totalWaterG, 240);

    // Flujo completo CON HIELO: beans (16.0g) -> vessel (340g) -> temp_mode -> ice (98g) -> grounds (15.8g) -> armed -> brewing -> done
    let stBa = ba.crearEstadoBrewAssist({ active: true, step: 'beans', ratio: 15, targetDoseG: 16, iced: true, icePct: 40 });
    // Guarda < 0.6g antes de confirmar grano
    let tk = ba.procesarTickBrewAssist(stBa, { nowMs: 100, weightG: 16.0, connected: true, brewState: 0 });
    assert.equal(tk.nextState.seenZeroAfterTare, false);
    assert.equal(tk.action, null);
    stBa = tk.nextState;

    tk = ba.procesarTickBrewAssist(stBa, { nowMs: 300, weightG: 0.0, connected: true, brewState: 0 });
    assert.equal(tk.nextState.seenZeroAfterTare, true);
    stBa = tk.nextState;

    // Pesa 3g (bajo mínimo de 5g) -> NO debe auto-confirmar
    tk = ba.procesarTickBrewAssist(stBa, { nowMs: 500, weightG: 3.0, connected: true, brewState: 0 });
    tk = ba.procesarTickBrewAssist(tk.nextState, { nowMs: 3000, weightG: 3.0, connected: true, brewState: 0 });
    assert.equal(tk.action, null);
    stBa = tk.nextState;

    // Pesa 16.0g estable 1.8s -> confirm_beans -> vessel
    tk = ba.procesarTickBrewAssist(stBa, { nowMs: 3500, weightG: 16.0, connected: true, brewState: 0 });
    assert.equal(tk.action, null);
    assert.equal(tk.liveCalc.totalWaterG, 240);
    stBa = tk.nextState;

    tk = ba.procesarTickBrewAssist(stBa, { nowMs: 5400, weightG: 16.0, connected: true, brewState: 0 });
    assert.equal(tk.action, 'confirm_beans');
    assert.equal(tk.nextState.step, 'vessel');
    assert.equal(tk.nextState.beansDoseG, 16.0);
    assert.equal(tk.nextState.seenZeroAfterTare, false);
    stBa = tk.nextState;

    // Ignora jarra antes de retirar vasito (<= 2.0g)
    tk = ba.procesarTickBrewAssist(stBa, { nowMs: 7000, weightG: 340.0, connected: true, brewState: 0 });
    assert.equal(tk.action, null);
    stBa = tk.nextState;

    // Retira vasito -> 0.5g
    tk = ba.procesarTickBrewAssist(stBa, { nowMs: 7200, weightG: 0.5, connected: true, brewState: 0 });
    assert.equal(tk.nextState.seenZeroAfterTare, true);
    stBa = tk.nextState;

    // Jarra + método (340g) estable 1.2s -> tare_vessel -> temp_mode
    tk = ba.procesarTickBrewAssist(stBa, { nowMs: 7500, weightG: 340.0, connected: true, brewState: 0 });
    assert.equal(tk.action, null);
    stBa = tk.nextState;
    tk = ba.procesarTickBrewAssist(stBa, { nowMs: 8800, weightG: 340.2, connected: true, brewState: 0 });
    assert.equal(tk.action, 'tare_vessel');
    assert.equal(tk.nextState.step, 'temp_mode');
    assert.equal(tk.nextState.vesselWeightG, 340.2);
    stBa = tk.nextState;

    // temp_mode espera decisión explícita
    tk = ba.procesarTickBrewAssist(stBa, { nowMs: 12000, weightG: 0.0, connected: true, brewState: 0 });
    assert.equal(tk.nextState.step, 'temp_mode');
    assert.equal(tk.action, null);

    // Elige CON HIELO (40%) -> step = 'ice', targetIceG = 96
    const stIce = ba.aplicarModalidadBrewAssist(stBa, true, 40);
    assert.equal(stIce.step, 'ice');
    assert.equal(stIce.targetIceG, 96);
    assert.equal(stIce.pourWaterG, 144);

    // Gate 0.0g en hielo
    tk = ba.procesarTickBrewAssist(stIce, { nowMs: 13000, weightG: 0.0, connected: true, brewState: 0 });
    assert.equal(tk.nextState.seenZeroAfterTare, true);
    let curIce = tk.nextState;

    // Rechaza 20g (bajo minIceG = 53g)
    tk = ba.procesarTickBrewAssist(curIce, { nowMs: 13200, weightG: 20.0, connected: true, brewState: 0 });
    tk = ba.procesarTickBrewAssist(tk.nextState, { nowMs: 16000, weightG: 20.0, connected: true, brewState: 0 });
    assert.equal(tk.action, null);
    curIce = tk.nextState;

    // Acepta 98g estable 1.8s -> actualIceG = 98, pourWaterG = 142 -> grounds
    tk = ba.procesarTickBrewAssist(curIce, { nowMs: 16500, weightG: 98.0, connected: true, brewState: 0 });
    assert.equal(tk.liveCalc.pourWaterG, 142);
    tk = ba.procesarTickBrewAssist(tk.nextState, { nowMs: 18400, weightG: 98.0, connected: true, brewState: 0 });
    assert.equal(tk.action, 'confirm_ice');
    assert.equal(tk.nextState.step, 'grounds');
    assert.equal(tk.nextState.actualIceG, 98);
    assert.equal(tk.nextState.pourWaterG, 142);
    let curGr = tk.nextState;

    // Café molido (retención 0.2g -> 15.8g): preserva hielo real 98g -> total 237g (139g cal. + 98g hielo)
    tk = ba.procesarTickBrewAssist(curGr, { nowMs: 20000, weightG: 0.0, connected: true, brewState: 0 });
    tk = ba.procesarTickBrewAssist(tk.nextState, { nowMs: 20500, weightG: 15.8, connected: true, brewState: 0 });
    tk = ba.procesarTickBrewAssist(tk.nextState, { nowMs: 22400, weightG: 15.8, connected: true, brewState: 0 });
    assert.equal(tk.action, 'confirm_grounds');
    assert.equal(tk.nextState.step, 'armed');
    assert.equal(tk.nextState.measuredGroundsG, 15.8);
    assert.equal(tk.nextState.calculatedWaterG, 237);
    assert.equal(tk.nextState.pourWaterG, 139);
    assert.equal(tk.nextState.actualIceG, 98);

    // Arranca 1er chorro (brewState=2) -> brewing -> termina (brewState=3) -> done
    tk = ba.procesarTickBrewAssist(tk.nextState, { nowMs: 24000, weightG: 5.0, connected: true, brewState: 2 });
    assert.equal(tk.nextState.step, 'brewing');
    tk = ba.procesarTickBrewAssist(tk.nextState, { nowMs: 180000, weightG: 237.0, connected: true, brewState: 3 });
    assert.equal(tk.nextState.step, 'done');

    // Flujo CALIENTE: salta hielo y va directo a grounds (15.8g -> 237g)
    const stHotMode = ba.aplicarModalidadBrewAssist(stBa, false);
    assert.equal(stHotMode.step, 'grounds');
    assert.equal(stHotMode.iced, false);
    tk = ba.procesarTickBrewAssist(stHotMode, { nowMs: 30000, weightG: 0.0, connected: true, brewState: 0 });
    tk = ba.procesarTickBrewAssist(tk.nextState, { nowMs: 30500, weightG: 15.8, connected: true, brewState: 0 });
    tk = ba.procesarTickBrewAssist(tk.nextState, { nowMs: 32400, weightG: 15.8, connected: true, brewState: 0 });
    assert.equal(tk.action, 'confirm_grounds');
    assert.equal(tk.nextState.calculatedWaterG, 237);
    assert.equal(tk.nextState.pourWaterG, 237);

    // Guarda > 75g no auto-confirma ni en beans ni en grounds
    const overBeans = ba.crearEstadoBrewAssist({ active: true, step: 'beans', ratio: 16, seenZeroAfterTare: true });
    let ob1 = ba.procesarTickBrewAssist(overBeans, { nowMs: 1000, weightG: 90, connected: true, brewState: 0 });
    let ob2 = ba.procesarTickBrewAssist(ob1.nextState, { nowMs: 4000, weightG: 90, connected: true, brewState: 0 });
    assert.equal(ob2.action, null);
    console.log('   ✔ Brew Assist v2 verificado (granos, jarra, caliente/hielo, hielo real, molido, retención y guardas)');

    console.log('12) Ejecutando pruebas unitarias de tombstones Pour-Over y mantenimiento...');
    const poRecMod = require(path.join(jsDir, 'pourover-recipe-import.js'));
    const remoteRecs = [
      { id: 'rec_a', updatedAt: 1000 },
      { id: 'rec_b', updatedAt: 2000 },
      { id: 'rec_c', updatedAt: 5000 }
    ];
    const tombstones = {
      rec_a: { deletedAt: 1500, pendingDelete: false },
      rec_b: { deletedAt: 1800, pendingDelete: true },
      rec_c: { deletedAt: 4000, pendingDelete: false }
    };
    const filteredRecs = poRecMod.aplicarTombstonesBibliotecaRecetas(remoteRecs, tombstones);
    assert.deepEqual(filteredRecs.map((x) => x.id), ['rec_c']);

    const ecoHealth = require(path.join(jsDir, 'ecosystem-health.js'));
    const mSeed = ecoHealth.calcularEstadoMantenimiento(42, null);
    assert.equal(mSeed.seeded, true);
    assert.equal(mSeed.dueCount, 0);
    assert.equal(mSeed.totalShots, 42);
    assert.equal(mSeed.items[0].doneSince, 0);
    const mDue = ecoHealth.calcularEstadoMantenimiento(75, mSeed.state);
    assert.equal(mDue.seeded, false);
    assert.equal(mDue.dueCount, 1);
    assert.equal(mDue.items[0].key, 'backflush');
    assert.equal(mDue.items[0].doneSince, 33);
    assert.equal(mDue.items[0].isDue, true);
    assert.equal(mDue.items[1].isDue, false);

    // Payload Pour-Over -> HMI 7B
    const hmiSample = poRecMod.validarYNormalizarRecetaPourover({
      schema: poRecMod.PO_RECIPE_SCHEMA_ID,
      title: 'Switch Prueba HMI',
      coffee: { name: 'Ybaiá' },
      method: { id: 'sw_hyb', dripper: 'Hario Switch' },
      brew: { doseG: 15, totalWaterG: 240, iced: true, icePct: 40, pourWaterG: 144, iceWaterG: 96, tempC: 93, flowRangeGs: [3.0, 4.5] },
      water: { khPpm: 39, ghPpm: 69 },
      stages: [
        { name: 'Bloom', startSec: 0, pourEndSec: 10, endSec: 40, pourG: 45, targetW: 45, valve: 'open', tip: 'Abrir válvula' },
        { name: 'Inmersión', startSec: 40, pourEndSec: 65, endSec: 120, pourG: 99, targetW: 144, valve: 'closed', tip: 'Cerrar válvula' }
      ]
    });
    assert.equal(hmiSample.ok, true);
    const hmiPayload = poRecMod.construirPayloadRecetaHmi(hmiSample.recipe);
    assert.equal(hmiPayload.iced, 1);
    assert.equal(hmiPayload.pourWaterG, 144);
    assert.equal(hmiPayload.iceWaterG, 96);
    assert.equal(hmiPayload.stages.length, 2);
    assert.equal(hmiPayload.stages[0].valve, 1);
    assert.equal(hmiPayload.stages[1].valve, 2);
    assert.equal(hmiPayload.waterHint, '39 KH / 69 GH');
    const fakeLib = Array.from({ length: 18 }, (_, i) => ({
      id: `r_${i}`,
      recipe: { ...hmiSample.recipe, id: `r_${i}`, title: `Receta ${i}` }
    }));
    const hmiLibPayload = poRecMod.construirPayloadBibliotecaHmi(fakeLib, 'r_2');
    assert.equal(hmiLibPayload.activeId, 'r_2');
    assert.equal(hmiLibPayload.recipes.length, 16);
    assert.equal(hmiLibPayload.recipes[0].id, 'r_0');
    console.log('   ✔ Tombstones Pour-Over, mantenimiento y biblioteca HMI 7B verificados');

    console.log('\n✅ TODAS LAS VERIFICACIONES WEB PASARON CORRECTAMENTE.');
  })().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
