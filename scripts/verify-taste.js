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
  'wTasteAssist'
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
console.log('\n✅ TODAS LAS VERIFICACIONES WEB PASARON CORRECTAMENTE.');
