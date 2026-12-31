// ==========================================
// SINCRONIZACIÓN CLOUD DEL ECOSISTEMA (VERCEL BLOB)
// Mantiene alineados metadatos de granos, cafés pasados,
// calibraciones de molinillos, agua RO y perfiles BBW
// entre PC, teléfono y tablet.
// ==========================================

const ECO_SYNC_TS_KEY = 'esp_eco_sync_ts_v1';
const ECO_SYNC_ENDPOINT = '/api/ecosystem-sync';

let ecoSyncAvailable = (typeof location !== 'undefined' && /^https?:$/i.test(location.protocol));
let ecoSyncTimer = null;
const ecoPendingSections = new Set();

function _ecoReadTimestamps() {
  try {
    const raw = JSON.parse(localStorage.getItem(ECO_SYNC_TS_KEY) || '{}');
    return (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
  } catch {
    return {};
  }
}

function _ecoWriteTimestamps(map) {
  try {
    localStorage.setItem(ECO_SYNC_TS_KEY, JSON.stringify(map || {}));
  } catch { }
}

function _ecoReadLocalSection(key) {
  try {
    switch (key) {
      case 'beanExtMeta': {
        const d = JSON.parse(localStorage.getItem('ikape_bean_ext_meta') || '{}');
        return (d && typeof d === 'object' && !Array.isArray(d)) ? d : {};
      }
      case 'pastBeansArchive': {
        const d = JSON.parse(localStorage.getItem('ikape_past_beans_archive') || '[]');
        return Array.isArray(d) ? d : [];
      }
      case 'poGrinderOffsets': {
        const d = JSON.parse(localStorage.getItem('po_grinder_offsets_v1') || '{}');
        return (d && typeof d === 'object' && !Array.isArray(d)) ? d : {};
      }
      case 'poGrinderPrefs':
        return {
          grinder: localStorage.getItem('po_selected_grinder') || 'df54',
          roastOverride: localStorage.getItem('po_roast_override') || 'auto'
        };
      case 'poWaterChem': {
        const d = JSON.parse(localStorage.getItem('po_water_chem') || 'null');
        return (d && typeof d === 'object' && !Array.isArray(d)) ? d : null;
      }
      case 'bbwProfiles': {
        const d = JSON.parse(localStorage.getItem('bbw_profiles') || 'null');
        return (d && typeof d === 'object' && !Array.isArray(d)) ? d : null;
      }
      default:
        return null;
    }
  } catch {
    return null;
  }
}

function _ecoApplyRemoteSections(remoteSections) {
  if (!remoteSections || typeof remoteSections !== 'object') return false;
  const localTs = _ecoReadTimestamps();
  let updatedAny = false;
  let needVaultRender = false;
  let needGrinderRender = false;
  let needWaterRender = false;

  const applyEntry = (key, fn) => {
    const entry = remoteSections[key];
    if (!entry || entry.data === undefined || entry.data === null) return;
    const rTs = Number(entry.updatedAt || 0);
    const lTs = Number(localTs[key] || 0);
    if (fn(entry.data, rTs, lTs)) {
      localTs[key] = Math.max(lTs, rTs);
      updatedAny = true;
    }
  };

  applyEntry('beanExtMeta', (data, rTs, lTs) => {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
    const localObj = _ecoReadLocalSection('beanExtMeta') || {};
    const merged = rTs >= lTs ? { ...localObj, ...data } : { ...data, ...localObj };
    localStorage.setItem('ikape_bean_ext_meta', JSON.stringify(merged));
    if (typeof beanExtMetaMap !== 'undefined') beanExtMetaMap = merged;
    needVaultRender = true;
    return rTs > lTs;
  });

  applyEntry('pastBeansArchive', (data, rTs, lTs) => {
    if (!Array.isArray(data) || rTs <= lTs) return false;
    localStorage.setItem('ikape_past_beans_archive', JSON.stringify(data));
    if (typeof pastBeansArchive !== 'undefined') pastBeansArchive = data;
    needVaultRender = true;
    return true;
  });

  applyEntry('poGrinderOffsets', (data, rTs, lTs) => {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
    const localObj = _ecoReadLocalSection('poGrinderOffsets') || {};
    const merged = rTs >= lTs ? { ...localObj, ...data } : { ...data, ...localObj };
    localStorage.setItem('po_grinder_offsets_v1', JSON.stringify(merged));
    needGrinderRender = true;
    return rTs > lTs;
  });

  applyEntry('poGrinderPrefs', (data, rTs, lTs) => {
    if (!data || typeof data !== 'object' || rTs <= lTs) return false;
    if (data.grinder) localStorage.setItem('po_selected_grinder', String(data.grinder));
    if (data.roastOverride) localStorage.setItem('po_roast_override', String(data.roastOverride));
    needGrinderRender = true;
    return true;
  });

  applyEntry('poWaterChem', (data, rTs, lTs) => {
    if (!data || typeof data !== 'object' || rTs <= lTs) return false;
    localStorage.setItem('po_water_chem', JSON.stringify(data));
    needWaterRender = true;
    return true;
  });

  applyEntry('bbwProfiles', (data, rTs, lTs) => {
    if (!data || typeof data !== 'object' || rTs <= lTs) return false;
    localStorage.setItem('bbw_profiles', JSON.stringify(data));
    if (typeof perfilesBbw !== 'undefined' && data[1] && data[2]) {
      perfilesBbw[1] = { ...perfilesBbw[1], ...data[1] };
      perfilesBbw[2] = { ...perfilesBbw[2], ...data[2] };
    }
    return true;
  });

  if (updatedAny) {
    _ecoWriteTimestamps(localTs);
    if (needVaultRender) {
      if (typeof renderizarTarjetasBoveda === 'function') renderizarTarjetasBoveda();
      if (typeof actualizarResumenGranoActivoDashboard === 'function') actualizarResumenGranoActivoDashboard();
    }
    if (needGrinderRender && typeof renderizarMoliendaPourover === 'function') {
      renderizarMoliendaPourover();
    }
    if (needWaterRender && typeof cargarConfigAguaPourover === 'function') {
      cargarConfigAguaPourover();
    }
  }
  return updatedAny;
}

function programarSyncEcosistema(sectionKey) {
  if (!ecoSyncAvailable || !sectionKey || typeof fetch !== 'function') return;
  const tsMap = _ecoReadTimestamps();
  tsMap[sectionKey] = Date.now();
  _ecoWriteTimestamps(tsMap);
  ecoPendingSections.add(sectionKey);

  if (ecoSyncTimer) clearTimeout(ecoSyncTimer);
  ecoSyncTimer = setTimeout(async () => {
    ecoSyncTimer = null;
    if (!ecoSyncAvailable || ecoPendingSections.size === 0) return;
    const keys = Array.from(ecoPendingSections);
    ecoPendingSections.clear();
    const curTs = _ecoReadTimestamps();
    const sections = {};
    for (const k of keys) {
      const data = _ecoReadLocalSection(k);
      if (data === null) continue;
      sections[k] = { updatedAt: Number(curTs[k] || Date.now()), data };
    }
    if (Object.keys(sections).length === 0) return;
    try {
      const resp = await fetch(ECO_SYNC_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sections })
      });
      if (resp.status === 404 || resp.status === 503) {
        ecoSyncAvailable = false;
        return;
      }
      if (!resp.ok) return;
      const json = await resp.json().catch(() => null);
      if (json && json.ok && json.sections) {
        _ecoApplyRemoteSections(json.sections);
      }
    } catch { }
  }, 1200);
}

async function sincronizarEcosistemaDesdeNube() {
  if (!ecoSyncAvailable || typeof fetch !== 'function') return false;
  try {
    const resp = await fetch(ECO_SYNC_ENDPOINT, { cache: 'no-store' });
    if (resp.status === 404 || resp.status === 503) {
      ecoSyncAvailable = false;
      return false;
    }
    if (!resp.ok) return false;
    const json = await resp.json().catch(() => null);
    if (!json || !json.ok || !json.sections) return false;
    _ecoApplyRemoteSections(json.sections);
    return true;
  } catch {
    return false;
  }
}

if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => { sincronizarEcosistemaDesdeNube(); }, 800);
  });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    programarSyncEcosistema,
    sincronizarEcosistemaDesdeNube
  };
}
