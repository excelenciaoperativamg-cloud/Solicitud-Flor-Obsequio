import fs from 'fs';
import path from 'path';

export const DEFAULT_CONFIG = {
  webhookUrl:
    process.env.GOOGLE_APPS_SCRIPT_WEBHOOK_URL ||
    process.env.VITE_GOOGLE_APPS_SCRIPT_WEBHOOK_URL ||
    'https://script.google.com/macros/s/AKfycbyombeZp7panywXAoIq8Q0cSjliwnOoPt3lUlH4R-h8YAoOvsCZNZrW7shziRJl92E7/exec',
  spreadsheetUrl:
    process.env.SPREADSHEET_URL ||
    process.env.VITE_SPREADSHEET_URL ||
    'https://docs.google.com/spreadsheets/d/1ecAKLTKJ-qrIWMGI5Rk1SpxhlTpfY6k5Gkyl4b5efzA/edit?gid=1512106769#gid=1512106769',
  syncEnabled: true,
};

let cacheSolicitudes = null;
let cacheSolicitudesIntExt = null;
let cacheEspecialesPersonal = null;
let cacheSolicitudComunidad = null;
let cacheObsequioVisitantes = null;
let cacheMaestro = null;
let cacheConfig = null;
let cachePermisosFormularios = null;
let cacheCorreosAutorizados = null;
let cacheBloqueosTemporada = null;

function resolvePath(filename) {
  const tmpPath = path.join('/tmp', filename);
  if (fs.existsSync(tmpPath)) return tmpPath;
  return path.join(process.cwd(), 'data', filename);
}

export function safeRead(filename, fallback) {
  try {
    const p = resolvePath(filename);
    if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, 'utf-8'));
  } catch (err) {
    console.warn(`[Storage] Aviso leyendo ${filename}:`, err);
  }
  return fallback;
}

export function safeWrite(filename, data) {
  const content = JSON.stringify(data);
  try {
    fs.writeFileSync(path.join('/tmp', filename), content, 'utf-8');
  } catch (e) {
    console.warn(`[Storage] Aviso escribiendo en /tmp/${filename}:`, e);
  }
  if (!process.env.VERCEL) {
    try {
      const localDir = path.join(process.cwd(), 'data');
      if (!fs.existsSync(localDir)) fs.mkdirSync(localDir, { recursive: true });
      fs.writeFileSync(path.join(localDir, filename), content, 'utf-8');
    } catch {
      // filesystem de solo lectura
    }
  }
}

export function getSolicitudesStorage() {
  if (cacheSolicitudes) return cacheSolicitudes;
  cacheSolicitudes = safeRead('solicitudes.json', []);
  return cacheSolicitudes;
}

export function saveSolicitudesStorage(data) {
  cacheSolicitudes = data;
  safeWrite('solicitudes.json', data);
}

export function getSolicitudesIntExtStorage() {
  if (cacheSolicitudesIntExt) return cacheSolicitudesIntExt;
  cacheSolicitudesIntExt = safeRead('solicitudes-int-ext.json', []);
  return cacheSolicitudesIntExt;
}

export function saveSolicitudesIntExtStorage(data) {
  cacheSolicitudesIntExt = data;
  safeWrite('solicitudes-int-ext.json', data);
}

export function getEspecialesPersonalStorage() {
  if (cacheEspecialesPersonal) return cacheEspecialesPersonal;
  cacheEspecialesPersonal = safeRead('especiales-personal.json', []);
  return cacheEspecialesPersonal;
}

export function saveEspecialesPersonalStorage(data) {
  cacheEspecialesPersonal = data;
  safeWrite('especiales-personal.json', data);
}

export function getSolicitudComunidadStorage() {
  if (cacheSolicitudComunidad) return cacheSolicitudComunidad;
  cacheSolicitudComunidad = safeRead('solicitud-comunidad.json', []);
  return cacheSolicitudComunidad;
}

export function saveSolicitudComunidadStorage(data) {
  cacheSolicitudComunidad = data;
  safeWrite('solicitud-comunidad.json', data);
}

export function getObsequioVisitantesStorage() {
  if (cacheObsequioVisitantes) return cacheObsequioVisitantes;
  cacheObsequioVisitantes = safeRead('obsequio-visitantes.json', []);
  return cacheObsequioVisitantes;
}

export function saveObsequioVisitantesStorage(data) {
  cacheObsequioVisitantes = data;
  safeWrite('obsequio-visitantes.json', data);
}

export function getPermisosFormulariosStorage() {
  if (cachePermisosFormularios) return cachePermisosFormularios;
  const saved = safeRead('permisos-formularios.json', null);
  if (saved && typeof saved === 'object') {
    cachePermisosFormularios = saved;
    return cachePermisosFormularios;
  }
  return null;
}

export function savePermisosFormulariosStorage(data) {
  cachePermisosFormularios = data;
  safeWrite('permisos-formularios.json', data);
}

export function getCorreosAutorizadosStorage() {
  if (cacheCorreosAutorizados) return cacheCorreosAutorizados;
  const saved = safeRead('correos-autorizados.json', null);
  if (saved && typeof saved === 'object') {
    cacheCorreosAutorizados = saved;
    return cacheCorreosAutorizados;
  }
  return null;
}

export function saveCorreosAutorizadosStorage(data) {
  cacheCorreosAutorizados = data;
  safeWrite('correos-autorizados.json', data);
}

export function getBloqueosTemporadaStorage() {
  if (cacheBloqueosTemporada) return cacheBloqueosTemporada;
  const saved = safeRead('bloqueos-temporada.json', []);
  cacheBloqueosTemporada = Array.isArray(saved) ? saved : [];
  return cacheBloqueosTemporada;
}

export function saveBloqueosTemporadaStorage(data) {
  const arr = Array.isArray(data) ? data : [];
  cacheBloqueosTemporada = arr;
  safeWrite('bloqueos-temporada.json', arr);
}

export function saveCartaLocalFile(filename, buffer) {
  const safeName = path.basename(String(filename || 'carta.jpg')).replace(/[^a-zA-Z0-9._-]/g, '_');
  const paths = [];
  try {
    const tmpDir = path.join('/tmp', 'cartas');
    if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });
    fs.writeFileSync(path.join(tmpDir, safeName), buffer);
    paths.push(path.join(tmpDir, safeName));
  } catch {}
  if (!process.env.VERCEL) {
    try {
      const localDir = path.join(process.cwd(), 'data', 'cartas');
      if (!fs.existsSync(localDir)) fs.mkdirSync(localDir, { recursive: true });
      fs.writeFileSync(path.join(localDir, safeName), buffer);
      paths.push(path.join(localDir, safeName));
    } catch {}
  }
  return { filename: safeName, saved: paths.length > 0 };
}

export function readCartaLocalFile(filename) {
  const safeName = path.basename(String(filename || '')).replace(/[^a-zA-Z0-9._-]/g, '_');
  if (!safeName) return null;
  const candidates = [
    path.join('/tmp', 'cartas', safeName),
    path.join(process.cwd(), 'data', 'cartas', safeName),
  ];
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) return fs.readFileSync(p);
    } catch {}
  }
  return null;
}

export function normalizarSedeMaestro(raw) {
  const t = String(raw || '').toUpperCase();
  if (t.includes('HA')) return 'Sede HA';
  if (t.includes('SC')) return 'Sede SC';
  return 'Sede MG';
}

export function isValidWorker(w) {
  if (!w || typeof w !== 'object') return false;
  const codigo = String(w.codigo || '').trim();
  const nombre = String(w.nombre || '').trim();
  if (!codigo || !nombre) return false;
  // Evitar IDs de solicitudes (SFO, SIE, SE, SEP, SC, IS, OV)
  if (/^(SFO|SIE|SE|SEP|SC|IS|OV)-\d{4}-/i.test(codigo)) return false;
  // Evitar fechas convertidas a string como nombre (ej. "Wed Nov 18 2026 ...")
  if (/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\s+[A-Z][a-z]{2}\s+\d{1,2}\s+\d{4}/i.test(nombre)) return false;
  if (/^\d{4}-\d{2}-\d{2}/.test(nombre)) return false;
  return true;
}

export function sanitizeMaestroWorkers(workers) {
  if (!Array.isArray(workers)) return [];
  const mapa = new Map();
  for (const w of workers) {
    if (!isValidWorker(w)) continue;
    const codigo = String(w.codigo).trim();
    const cedula = w.cedula !== undefined && w.cedula !== null
      ? String(w.cedula).replace(/\s+/g, '').trim()
      : '';
    const key = codigo.toUpperCase();
    mapa.set(key, {
      ...w,
      codigo,
      cedula,
      nombre: String(w.nombre).trim(),
      sede: normalizarSedeMaestro(w.sede),
      cargo: w.cargo ? String(w.cargo).trim() : 'Operario',
      area: w.area ? String(w.area).trim() : 'Poscosecha',
      activo: w.activo !== false,
    });
  }
  return Array.from(mapa.values());
}

export function getMaestroStorage() {
  if (cacheMaestro && cacheMaestro.length > 0) {
    const valid = sanitizeMaestroWorkers(cacheMaestro);
    if (valid.length > 0) return valid;
  }
  const raw = safeRead('maestro.json', []);
  let valid = sanitizeMaestroWorkers(raw);
  if (valid.length === 0) {
    try {
      const bundledPath = path.join(process.cwd(), 'data', 'maestro.json');
      if (fs.existsSync(bundledPath)) {
        const bundledRaw = JSON.parse(fs.readFileSync(bundledPath, 'utf-8'));
        valid = sanitizeMaestroWorkers(bundledRaw);
      }
    } catch {}
  }
  cacheMaestro = valid;
  return cacheMaestro;
}

export function saveMaestroStorage(data) {
  const valid = sanitizeMaestroWorkers(data);
  if (valid.length === 0) {
    console.warn('[Storage] Se omitió guardar Maestro vacío o inválido.');
    return;
  }
  cacheMaestro = valid;
  safeWrite('maestro.json', valid);
}

export function getDriveConfigStorage() {
  if (cacheConfig) return cacheConfig;
  const saved = safeRead('drive-config.json', DEFAULT_CONFIG);
  cacheConfig = {
    ...DEFAULT_CONFIG,
    ...saved,
    webhookUrl: process.env.GOOGLE_APPS_SCRIPT_WEBHOOK_URL || saved.webhookUrl || DEFAULT_CONFIG.webhookUrl,
    spreadsheetUrl: saved.spreadsheetUrl || DEFAULT_CONFIG.spreadsheetUrl,
  };
  return cacheConfig;
}

export function saveDriveConfigStorage(data) {
  cacheConfig = data;
  safeWrite('drive-config.json', data);
}

async function fetchAppsScriptJson(url, payload) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 18000);
  let res;
  try {
    res = await fetch(
      url,
      payload
        ? {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify(payload),
            redirect: 'follow',
            signal: controller.signal,
          }
        : { method: 'GET', redirect: 'follow', signal: controller.signal }
    );
  } finally {
    clearTimeout(timeoutId);
  }
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    const limpio = text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    throw new Error(limpio.slice(0, 220) || `Google respondió HTTP ${res.status} sin JSON`);
  }
  if (data.status && data.status !== 'success') {
    throw new Error(data.message || data.emailError || 'Google Sheets rechazó la operación');
  }
  return data;
}

export async function callAppsScript(webhookUrl, payload) {
  const url = (webhookUrl || '').trim();
  if (!url) throw new Error('No hay URL de Apps Script configurada.');

  if (payload) {
    return fetchAppsScriptJson(url, payload);
  }

  try {
    const postData = await fetchAppsScriptJson(url, { action: 'listar' });
    if (postData && typeof postData === 'object' && Array.isArray(postData.workers)) {
      return postData;
    }
  } catch {
    // Fallback a GET si una implementación antigua no responde al action listar por POST
  }

  return fetchAppsScriptJson(url, undefined);
}

function normalizarTextoRolServer(raw) {
  return String(raw || '')
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export const ADMIN_CONFIG_STORAGE_KEY = '__administradores__';

export function esCargoAdministradorServer(cargoRaw) {
  const cargo = normalizarTextoRolServer(cargoRaw);
  if (!cargo) return false;
  if (cargo.includes('ANALISTA') && cargo.includes('GESTION') && cargo.includes('INFORMACION')) {
    return true;
  }
  return cargo === 'ADMINISTRADOR' || cargo.startsWith('ADMINISTRADOR ');
}

function limpiarCodigosServer(lista) {
  if (!Array.isArray(lista)) return [];
  const vistos = new Set();
  const out = [];
  for (const item of lista) {
    const cod = String(item || '').trim().toUpperCase();
    if (!cod || vistos.has(cod)) continue;
    vistos.add(cod);
    out.push(cod);
  }
  return out;
}

export function normalizarAdminConfigServer(raw) {
  if (!raw || typeof raw !== 'object') {
    return {
      codigosAdicionales: [],
      codigosDesactivados: [],
      requerirCedula: true,
    };
  }
  const codigosAdicionales = limpiarCodigosServer(
    Array.isArray(raw.codigosAdicionales) ? raw.codigosAdicionales : raw.codigos
  );
  const codigosDesactivados = limpiarCodigosServer(
    Array.isArray(raw.codigosDesactivados) ? raw.codigosDesactivados : raw.codigosExcluidos
  );
  const requerirCedula =
    typeof raw.requerirCedula === 'boolean'
      ? raw.requerirCedula
      : typeof raw.todos === 'boolean'
      ? raw.todos
      : true;
  return {
    codigosAdicionales,
    codigosDesactivados,
    requerirCedula,
  };
}

export function getAdminConfigServer() {
  const permisos = getPermisosFormulariosStorage();
  if (permisos && typeof permisos === 'object') {
    if (permisos[ADMIN_CONFIG_STORAGE_KEY]) {
      return normalizarAdminConfigServer(permisos[ADMIN_CONFIG_STORAGE_KEY]);
    }
    if (permisos.adminConfig) {
      return normalizarAdminConfigServer(permisos.adminConfig);
    }
  }
  return normalizarAdminConfigServer(null);
}

export function contarAdministradoresActivosServer(adminConfigInput) {
  const cfg = normalizarAdminConfigServer(adminConfigInput);
  const desactSet = new Set(cfg.codigosDesactivados);
  const adicSet = new Set(cfg.codigosAdicionales);
  const maestro = getMaestroStorage();
  let activos = 0;
  if (Array.isArray(maestro) && maestro.length > 0) {
    for (const w of maestro) {
      if (!w || w.activo === false) continue;
      const cod = String(w.codigo || '').trim().toUpperCase();
      if (!cod || desactSet.has(cod)) continue;
      if (esCargoAdministradorServer(w.cargo) || adicSet.has(cod)) {
        activos += 1;
      }
    }
  }
  return activos;
}

export function verificarEsAdministradorServer(usuarioCodigo, usuarioCargo, adminConfigOverride = null) {
  const cfg = adminConfigOverride ? normalizarAdminConfigServer(adminConfigOverride) : getAdminConfigServer();
  const cod = String(usuarioCodigo || '').trim().toUpperCase();

  if (cod && cfg.codigosDesactivados.includes(cod)) {
    return false;
  }

  if (cod) {
    const maestro = getMaestroStorage();
    if (Array.isArray(maestro) && maestro.length > 0) {
      const encontrado = maestro.find(
        (w) => String(w?.codigo || '').trim().toUpperCase() === cod
      );
      if (encontrado) {
        if (encontrado.activo === false) return false;
        if (esCargoAdministradorServer(encontrado.cargo)) return true;
        return cfg.codigosAdicionales.includes(cod);
      }
    }
    if (cfg.codigosAdicionales.includes(cod)) return true;
  }

  return esCargoAdministradorServer(usuarioCargo);
}

function esCargoAutorizadoEstadoNoAdminServer(cargoRaw) {
  const cargo = normalizarTextoRolServer(cargoRaw);
  if (!cargo) return false;
  if (cargo.includes('ANALISTA') && cargo.includes('GESTION') && cargo.includes('HUMANA')) {
    return true;
  }
  if (
    cargo.includes('POSCOSECHA') &&
    ((cargo.includes('AUXILIAR') && cargo.includes('TECNICO')) ||
      cargo.includes('JEFE') ||
      cargo.includes('DIRECTOR'))
  ) {
    return true;
  }
  return false;
}

function cumpleReglaPermisoConsolidadoServer(regla, codigoNorm, cargoNorm) {
  if (!regla || typeof regla !== 'object') return false;
  const excluidos = Array.isArray(regla.codigosExcluidos)
    ? regla.codigosExcluidos.map((c) => String(c || '').trim().toUpperCase())
    : [];
  if (codigoNorm && excluidos.includes(codigoNorm)) return false;
  if (regla.todos) return true;
  const codigos = Array.isArray(regla.codigos)
    ? regla.codigos.map((c) => String(c || '').trim().toUpperCase())
    : [];
  if (codigoNorm && codigos.includes(codigoNorm)) return true;
  const cargos = Array.isArray(regla.cargos)
    ? regla.cargos.map((c) => normalizarTextoRolServer(c))
    : [];
  if (cargoNorm && cargos.includes(cargoNorm)) return true;
  const palabras = Array.isArray(regla.palabrasClaveCargo)
    ? regla.palabrasClaveCargo.map((p) => normalizarTextoRolServer(p)).filter(Boolean)
    : [];
  if (cargoNorm && palabras.some((p) => cargoNorm.includes(p))) return true;
  return false;
}

export function verificarAutorizacionEditorEstado(usuarioCodigo, usuarioCargo) {
  if (verificarEsAdministradorServer(usuarioCodigo, usuarioCargo)) return true;
  const cod = String(usuarioCodigo || '').trim().toUpperCase();
  let cargoEfectivo = String(usuarioCargo || '').trim();
  if (cod) {
    const maestro = getMaestroStorage();
    if (Array.isArray(maestro) && maestro.length > 0) {
      const encontrado = maestro.find(
        (w) => String(w?.codigo || '').trim().toUpperCase() === cod
      );
      if (encontrado) {
        cargoEfectivo = encontrado.cargo || cargoEfectivo;
      }
    }
  }
  if (esCargoAutorizadoEstadoNoAdminServer(cargoEfectivo)) return true;
  const permisos = getPermisosFormulariosStorage();
  if (permisos?.consolidado) {
    return cumpleReglaPermisoConsolidadoServer(
      permisos.consolidado,
      cod,
      normalizarTextoRolServer(cargoEfectivo)
    );
  }
  return false;
}

export function verificarAutorizacionEditorReclamoRamo(usuarioCodigo, usuarioCargo) {
  if (verificarEsAdministradorServer(usuarioCodigo, usuarioCargo)) return true;
  const cod = String(usuarioCodigo || '').trim().toUpperCase();
  let cargoEfectivo = String(usuarioCargo || '').trim();
  if (cod) {
    const maestro = getMaestroStorage();
    if (Array.isArray(maestro) && maestro.length > 0) {
      const encontrado = maestro.find(
        (w) => String(w?.codigo || '').trim().toUpperCase() === cod
      );
      if (encontrado) {
        cargoEfectivo = encontrado.cargo || cargoEfectivo;
      }
    }
  }
  const cargo = normalizarTextoRolServer(cargoEfectivo);
  if (!cargo) return false;
  return (
    cargo.includes('POSCOSECHA') &&
    (cargo.includes('AUXILIAR') || cargo.includes('JEFE') || cargo.includes('DIRECTOR'))
  );
}


