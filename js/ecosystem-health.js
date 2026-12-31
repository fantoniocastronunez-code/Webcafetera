// ==========================================
// PANEL DE SALUD DEL ECOSISTEMA (4 NODOS) + MANTENIMIENTO AUTOMÁTICO
// Monitorea Oster (.189), IKAPE (.190), Waveshare HMI 7B (.122) y Vercel Cloud,
// y lleva control automático de backflush, ducha y descalcificación.
// ==========================================

const ECO_MAINT_STORAGE_KEY = 'esp_maintenance_v1';
const ECO_MAINT_TASKS = [
  { key: 'backflush', icon: '🫧', label: 'Backflush (pastilla / ciego)', interval: 30, desc: 'Retrolavado de electroválvula y grupo' },
  { key: 'groupClean', icon: '🧽', label: 'Ducha y empaquetadura', interval: 100, desc: 'Desmontar ducha, limpiar y revisar goma' },
  { key: 'descale', icon: '💧', label: 'Revisión / descalcificación', interval: 250, desc: 'Ciclo suave si no usas agua RO o revisión preventiva' }
];

let ecoHealthRefreshing = false;
let ecoHealthLastOsterShotId = 0;

function _ecoFmtUptime(sec) {
  const s = Math.max(0, Math.floor(Number(sec || 0)));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s % 60}s`;
  return `${s}s`;
}

function _ecoRssiQuality(rssi) {
  const r = Number(rssi || 0);
  if (r === 0) return { label: 'N/A', cls: 'is-muted' };
  if (r >= -55) return { label: 'Excelente', cls: 'is-ok' };
  if (r >= -67) return { label: 'Buena', cls: 'is-ok' };
  if (r >= -75) return { label: 'Media', cls: 'is-warn' };
  return { label: 'Débil', cls: 'is-bad' };
}

function _ecoEsc(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function _ecoFmtBytesKb(bytes) {
  const b = Number(bytes || 0);
  if (!Number.isFinite(b) || b <= 0) return '--';
  if (b >= 1048576) return `${(b / 1048576).toFixed(2)} MB`;
  return `${Math.round(b / 1024)} KB`;
}

function _leerMantenimientoLocal() {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = JSON.parse(localStorage.getItem(ECO_MAINT_STORAGE_KEY) || 'null');
    return (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : null;
  } catch {
    return null;
  }
}

function _guardarMantenimientoLocal(state, syncCloud = true) {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(ECO_MAINT_STORAGE_KEY, JSON.stringify(state));
  } catch { }
  if (syncCloud && typeof programarSyncEcosistema === 'function') {
    programarSyncEcosistema('maintenance');
  }
}

function calcularEstadoMantenimiento(totalShots, maintState) {
  const curTotal = Math.max(0, Math.floor(Number(totalShots || 0)));
  const hasState = Boolean(maintState && typeof maintState === 'object' && maintState.tasks && typeof maintState.tasks === 'object');
  const prevHigh = hasState ? Math.max(0, Math.floor(Number(maintState.highWaterShots || 0))) : 0;
  const effectiveTotal = Math.max(curTotal, prevHigh);
  const seeded = !hasState;
  const nextTasksState = {};
  const items = [];
  let dueCount = 0;

  for (const task of ECO_MAINT_TASKS) {
    const prev = hasState && maintState.tasks[task.key] ? maintState.tasks[task.key] : null;
    const baseShot = prev && Number.isFinite(Number(prev.lastShot))
      ? Math.max(0, Math.floor(Number(prev.lastShot)))
      : effectiveTotal;
    const lastDate = (prev && prev.lastDate) ? String(prev.lastDate) : '';
    const doneSince = Math.max(0, effectiveTotal - baseShot);
    const pct = Math.min(100, Math.round((doneSince / task.interval) * 100));
    const remaining = Math.max(0, task.interval - doneSince);
    const isDue = doneSince >= task.interval;
    const isSoon = !isDue && pct >= 80;
    if (isDue) dueCount++;
    nextTasksState[task.key] = { lastShot: baseShot, lastDate };
    items.push({
      ...task,
      baseShot,
      lastDate,
      doneSince,
      remaining,
      pct,
      isDue,
      isSoon,
      statusLabel: isDue ? 'Pendiente' : (isSoon ? 'Próximo' : 'Al día'),
      statusCls: isDue ? 'is-bad' : (isSoon ? 'is-warn' : 'is-ok')
    });
  }

  return {
    totalShots: effectiveTotal,
    dueCount,
    seeded,
    state: { highWaterShots: effectiveTotal, tasks: nextTasksState },
    items
  };
}

function obtenerConteoShotsAcumulado() {
  let maxShot = Math.max(0, Number(ecoHealthLastOsterShotId || 0));
  if (typeof lastStatusData !== 'undefined' && lastStatusData) {
    if (Number(lastStatusData.latestShotId) > maxShot) maxShot = Number(lastStatusData.latestShotId);
    if (Number(lastStatusData.lastShotId) > maxShot) maxShot = Number(lastStatusData.lastShotId);
  }
  if (typeof globalHistory !== 'undefined' && Array.isArray(globalHistory)) {
    globalHistory.forEach((s) => {
      if (s && !s.isSteam && Number(s.id) > maxShot) maxShot = Number(s.id);
    });
    const espressoCount = globalHistory.filter((s) => s && !s.isSteam).length;
    if (espressoCount > maxShot) maxShot = espressoCount;
  }
  const saved = _leerMantenimientoLocal();
  if (saved && Number(saved.highWaterShots) > maxShot) maxShot = Number(saved.highWaterShots);
  return maxShot;
}

function marcarMantenimientoRealizado(taskKey) {
  const valid = ECO_MAINT_TASKS.some((t) => t.key === taskKey);
  if (!valid) return;
  const total = obtenerConteoShotsAcumulado();
  const prev = _leerMantenimientoLocal();
  const calc = calcularEstadoMantenimiento(total, prev);
  const todayIso = new Date().toISOString().slice(0, 10);
  calc.state.tasks[taskKey] = { lastShot: calc.totalShots, lastDate: todayIso };
  _guardarMantenimientoLocal(calc.state, true);
  actualizarUiMantenimiento();
  const tInfo = ECO_MAINT_TASKS.find((t) => t.key === taskKey);
  if (typeof mostrarToast === 'function') {
    mostrarToast(`✔ ${tInfo ? tInfo.label : taskKey} registrado (${todayIso})`, '#10b981', 2600);
  }
}

function actualizarUiMantenimiento(totalOverride = null) {
  const total = totalOverride !== null ? Number(totalOverride) : obtenerConteoShotsAcumulado();
  const prev = _leerMantenimientoLocal();
  const calc = calcularEstadoMantenimiento(total, prev);
  if (calc.seeded || !prev || calc.totalShots > Number(prev.highWaterShots || 0)) {
    _guardarMantenimientoLocal(calc.state, false);
  }

  // Badge en el botón superior "Nodos"
  const hdrBtn = document.getElementById('btnEcoHealth');
  if (hdrBtn) {
    hdrBtn.innerHTML = calc.dueCount > 0
      ? `📡 Nodos <span class="eco-hdr-badge">${calc.dueCount}</span>`
      : '📡 Nodos';
    hdrBtn.classList.toggle('has-maint-due', calc.dueCount > 0);
  }

  // Banner discreto en vista principal de Espresso
  const banner = document.getElementById('ecoMaintBanner');
  if (banner) {
    const dueItems = calc.items.filter((x) => x.isDue);
    if (dueItems.length === 0) {
      banner.hidden = true;
      banner.innerHTML = '';
    } else {
      const names = dueItems.map((x) => `${x.icon} ${x.label} (${x.doneSince}/${x.interval})`).join(' · ');
      banner.innerHTML = `
        <span class="eco-maint-banner-txt"><strong>Mantenimiento sugerido:</strong> ${_ecoEsc(names)}</span>
        <button type="button" class="eco-maint-banner-btn" onclick="abrirSaludEcosistema()">Ver / Marcar</button>
      `;
      banner.hidden = false;
    }
  }

  // Lista dentro del modal de salud
  const listEl = document.getElementById('ecoMaintList');
  const shotEl = document.getElementById('ecoMaintTotalShots');
  if (shotEl) shotEl.textContent = `Contador acumulado: #${calc.totalShots} extracciones`;
  if (listEl) {
    listEl.innerHTML = calc.items.map((item) => `
      <div class="eco-maint-row ${item.statusCls}">
        <div class="eco-maint-row-head">
          <div>
            <span class="eco-maint-name">${item.icon} ${_ecoEsc(item.label)}</span>
            <span class="eco-maint-desc">${_ecoEsc(item.desc)}</span>
          </div>
          <span class="eco-status-pill ${item.statusCls}">${item.statusLabel}</span>
        </div>
        <div class="eco-maint-progress-row">
          <div class="eco-maint-track"><div class="eco-maint-fill ${item.statusCls}" style="inline-size:${item.pct}%;"></div></div>
          <span class="eco-maint-count">${item.doneSince} / ${item.interval}</span>
        </div>
        <div class="eco-maint-row-foot">
          <span class="eco-maint-last">${item.lastDate ? `Último: ${_ecoEsc(item.lastDate)} (#${item.baseShot})` : `Base inicial: #${item.baseShot}`}</span>
          <button type="button" class="eco-mini-btn" onclick="marcarMantenimientoRealizado('${item.key}')">✔ Marcar realizado</button>
        </div>
      </div>
    `).join('');
  }
  return calc;
}

async function _ecoFetchJsonTimeout(url, timeoutMs = 3500) {
  const ctrl = new AbortController();
  const tid = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const resp = await fetch(url, { cache: 'no-store', signal: ctrl.signal });
    if (!resp.ok) throw new Error(`HTTP_${resp.status}`);
    return await resp.json();
  } finally {
    clearTimeout(tid);
  }
}

async function reiniciarNodoEsp(name, ip) {
  if (!ip) return;
  if (typeof confirm === 'function' && !confirm(`¿Reiniciar ${name} (${ip})?\nTardará unos 8–10 segundos en volver a estar en línea.`)) {
    return;
  }
  try {
    await fetch(`http://${ip}/reboot`, { cache: 'no-store' });
  } catch { }
  if (typeof mostrarToast === 'function') {
    mostrarToast(`↻ Reiniciando ${name} (${ip})...`, '#f59e0b', 3200);
  }
  setTimeout(() => { refrescarSaludEcosistema(); }, 10000);
}

function _renderEspNodeCard({ key, title, subtitle, defaultIp, res, extraFlags }) {
  if (!res || !res.ok || !res.data) {
    return `
      <article class="eco-node-card is-offline">
        <div class="eco-node-head">
          <div>
            <div class="eco-node-title"><span class="eco-dot is-offline"></span>${_ecoEsc(title)}</div>
            <div class="eco-node-sub">${_ecoEsc(subtitle)}</div>
          </div>
          <span class="eco-status-pill is-bad">Sin conexión</span>
        </div>
        <div class="eco-node-offline-msg">${_ecoEsc((res && res.err) || 'No responde en /sysInfo (verifica red local o mDNS).')}</div>
        <div class="eco-node-actions">
          <a class="eco-mini-btn" href="http://${_ecoEsc(defaultIp)}/update" target="_blank" rel="noopener">⚡ OTA</a>
        </div>
      </article>
    `;
  }
  const d = res.data;
  const ip = d.ip || defaultIp;
  const rssiQ = _ecoRssiQuality(d.rssi);
  const fault = d.hwFault || d.hwWarn || 'OK';
  const faultCls = fault === 'OK' ? 'is-ok' : 'is-bad';
  const metrics = [
    ['FW', `v${d.fw || '?'}`],
    ['IP', ip],
    ['Wi-Fi', `${d.rssi ?? '--'} dBm (${rssiQ.label})`],
    ['Heap libre', _ecoFmtBytesKb(d.heap)],
    ['Uptime', _ecoFmtUptime(d.uptime)],
    ['Salud', fault]
  ];
  if (d.psram) metrics.splice(4, 0, ['PSRAM', _ecoFmtBytesKb(d.psram)]);
  if (d.minHeap) metrics.splice(4, 0, ['Min Heap', _ecoFmtBytesKb(d.minHeap)]);

  const flagsHtml = (extraFlags || []).map((f) => {
    const ok = Boolean(f.ok);
    return `<span class="eco-flag-chip ${ok ? 'is-ok' : 'is-warn'}">${_ecoEsc(f.label)}</span>`;
  }).join('');

  return `
    <article class="eco-node-card ${fault === 'OK' ? 'is-online' : 'is-warn'}">
      <div class="eco-node-head">
        <div>
          <div class="eco-node-title"><span class="eco-dot is-online"></span>${_ecoEsc(title)}</div>
          <div class="eco-node-sub">${_ecoEsc(d.host || subtitle)}</div>
        </div>
        <span class="eco-status-pill ${faultCls}">${fault === 'OK' ? 'En línea' : _ecoEsc(fault)}</span>
      </div>
      <div class="eco-metrics-grid">
        ${metrics.map(([k, v]) => `<div class="eco-metric"><span>${_ecoEsc(k)}</span><b>${_ecoEsc(v)}</b></div>`).join('')}
      </div>
      ${flagsHtml ? `<div class="eco-flags-row">${flagsHtml}</div>` : ''}
      <div class="eco-node-actions">
        <a class="eco-mini-btn" href="http://${_ecoEsc(ip)}/update" target="_blank" rel="noopener">⚡ OTA</a>
        <button type="button" class="eco-mini-btn is-danger" onclick="reiniciarNodoEsp('${_ecoEsc(title)}','${_ecoEsc(ip)}')">↻ Reiniciar</button>
      </div>
    </article>
  `;
}

async function refrescarSaludEcosistema() {
  if (ecoHealthRefreshing) return;
  ecoHealthRefreshing = true;
  const grid = document.getElementById('ecoHealthGrid');
  const updatedEl = document.getElementById('ecoHealthUpdated');
  const refreshBtn = document.getElementById('btnEcoHealthRefresh');
  if (refreshBtn) {
    refreshBtn.disabled = true;
    refreshBtn.textContent = '⏳ Revisando...';
  }

  const probe = async (url) => {
    try {
      const data = await _ecoFetchJsonTimeout(url, 3200);
      return { ok: true, data };
    } catch (err) {
      return { ok: false, err: err && err.name === 'AbortError' ? 'Tiempo agotado (timeout)' : (err && err.message) || 'Error' };
    }
  };

  const probeHmi = async () => {
    const r1 = await probe('http://OSTER-HMI-7B.local/sysInfo');
    if (r1.ok) return r1;
    return probe('http://192.168.1.122/sysInfo');
  };

  const probeCloud = async () => {
    if (typeof location === 'undefined' || !/^https?:$/i.test(location.protocol)) {
      return { ok: false, err: 'Abre desde Vercel HTTPS para sincronizar la nube.' };
    }
    return probe('/api/ecosystem-sync');
  };

  const [osterRes, ikapeRes, hmiRes, cloudRes] = await Promise.all([
    probe('http://192.168.1.189/sysInfo'),
    probe('http://192.168.1.190/sysInfo'),
    probeHmi(),
    probeCloud()
  ]);

  if (osterRes.ok && osterRes.data && Number(osterRes.data.latestShotId) > 0) {
    ecoHealthLastOsterShotId = Number(osterRes.data.latestShotId);
  }

  if (grid) {
    const oFlags = osterRes.ok && osterRes.data ? [
      { label: osterRes.data.dimmerOk ? 'Dimmer OK' : 'Dimmer FAIL', ok: osterRes.data.dimmerOk == 1 },
      { label: osterRes.data.ble ? 'Timemore BLE' : `BLE ${osterRes.data.bleDiag || 'OFF'}`, ok: osterRes.data.ble == 1 },
      { label: `WS ${osterRes.data.wsClients ?? 0}`, ok: Number(osterRes.data.wsClients || 0) > 0 },
      { label: osterRes.data.ntpOk ? 'NTP OK' : 'Sin NTP', ok: osterRes.data.ntpOk == 1 }
    ] : [];

    const iFlags = ikapeRes.ok && ikapeRes.data ? [
      { label: ikapeRes.data.ble ? 'IKAPE BLE' : 'Sin balanza', ok: ikapeRes.data.ble == 1 },
      { label: ikapeRes.data.osterOk ? 'Link Oster' : 'Sin Oster', ok: ikapeRes.data.osterOk == 1 },
      { label: ikapeRes.data.vaultFs ? `FFat OK (${ikapeRes.data.maxBeans || 48})` : 'FFat ERR', ok: ikapeRes.data.vaultFs == 1 },
      { label: ikapeRes.data.ntpOk ? 'NTP OK' : 'Sin NTP', ok: ikapeRes.data.ntpOk == 1 }
    ] : [];

    const hFlags = hmiRes.ok && hmiRes.data ? [
      { label: hmiRes.data.osterWs ? 'WS Oster' : 'WS OFF', ok: hmiRes.data.osterWs == 1 },
      { label: hmiRes.data.ikapeOk ? 'Link IKAPE' : 'IKAPE OFF', ok: hmiRes.data.ikapeOk == 1 },
      { label: hmiRes.data.dimmerOk ? 'Dimmer OK' : 'Dimmer ERR', ok: hmiRes.data.dimmerOk == 1 },
      { label: hmiRes.data.weatherOk ? `Clima ${Number(hmiRes.data.santiagoTempC || 0).toFixed(0)}°C` : 'Clima OFF', ok: hmiRes.data.weatherOk == 1 }
    ] : [];

    let cloudHtml = '';
    if (cloudRes.ok && cloudRes.data && cloudRes.data.ok) {
      const secCount = cloudRes.data.sections ? Object.keys(cloudRes.data.sections).length : 0;
      const updStr = cloudRes.data.updatedAt ? new Date(cloudRes.data.updatedAt).toLocaleString('es-CL') : 'Sin escrituras aún';
      cloudHtml = `
        <article class="eco-node-card is-online">
          <div class="eco-node-head">
            <div>
              <div class="eco-node-title"><span class="eco-dot is-online"></span>Vercel Cloud Sync</div>
              <div class="eco-node-sub">vercel-blob · ecosystem/state.json</div>
            </div>
            <span class="eco-status-pill is-ok">Conectada</span>
          </div>
          <div class="eco-metrics-grid">
            <div class="eco-metric"><span>Secciones</span><b>${secCount} activas</b></div>
            <div class="eco-metric"><span>Último sync</span><b>${_ecoEsc(updStr)}</b></div>
          </div>
          <div class="eco-flags-row">
            <span class="eco-flag-chip is-ok">Metadatos Bóveda</span>
            <span class="eco-flag-chip is-ok">Shots &amp; Gemini</span>
            <span class="eco-flag-chip is-ok">Molinillos &amp; Agua</span>
            <span class="eco-flag-chip is-ok">Sprofiler</span>
          </div>
          <div class="eco-node-actions">
            <button type="button" class="eco-mini-btn" onclick="if(typeof sincronizarEcosistemaDesdeNube==='function'){sincronizarEcosistemaDesdeNube().then(()=>{mostrarToast('☁️ Nube sincronizada','#10b981',2200);refrescarSaludEcosistema();});}">☁️ Sincronizar ahora</button>
          </div>
        </article>
      `;
    } else {
      cloudHtml = `
        <article class="eco-node-card is-offline">
          <div class="eco-node-head">
            <div>
              <div class="eco-node-title"><span class="eco-dot is-offline"></span>Vercel Cloud Sync</div>
              <div class="eco-node-sub">/api/ecosystem-sync</div>
            </div>
            <span class="eco-status-pill is-warn">Local</span>
          </div>
          <div class="eco-node-offline-msg">${_ecoEsc((cloudRes && cloudRes.err) || 'API no disponible en este entorno.')}</div>
        </article>
      `;
    }

    grid.innerHTML =
      _renderEspNodeCard({ key: 'oster', title: 'ESP-RESSO (Oster)', subtitle: 'oster.local', defaultIp: '192.168.1.189', res: osterRes, extraFlags: oFlags }) +
      _renderEspNodeCard({ key: 'ikape', title: 'ESP32 IKAPE', subtitle: 'ikape.local', defaultIp: '192.168.1.190', res: ikapeRes, extraFlags: iFlags }) +
      _renderEspNodeCard({ key: 'hmi', title: 'Waveshare HMI 7B', subtitle: 'OSTER-HMI-7B.local', defaultIp: '192.168.1.122', res: hmiRes, extraFlags: hFlags }) +
      cloudHtml;
  }

  if (updatedEl) {
    updatedEl.textContent = `Actualizado ${new Date().toLocaleTimeString('es-CL')}`;
  }
  actualizarUiMantenimiento();
  if (refreshBtn) {
    refreshBtn.disabled = false;
    refreshBtn.textContent = '🔄 Actualizar';
  }
  ecoHealthRefreshing = false;
}

function abrirSaludEcosistema() {
  const dlg = document.getElementById('ecoHealthDialog');
  if (!dlg) return;
  actualizarUiMantenimiento();
  if (!dlg.open) dlg.showModal();
  refrescarSaludEcosistema();
}

function cerrarSaludEcosistema() {
  const dlg = document.getElementById('ecoHealthDialog');
  if (dlg && dlg.open) dlg.close();
}

if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => { actualizarUiMantenimiento(); }, 1800);
  });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    ECO_MAINT_TASKS,
    calcularEstadoMantenimiento
  };
}
