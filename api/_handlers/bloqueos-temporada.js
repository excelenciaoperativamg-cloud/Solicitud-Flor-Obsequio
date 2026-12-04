import {
  getBloqueosTemporadaStorage,
  saveBloqueosTemporadaStorage,
  getDriveConfigStorage,
  getMaestroStorage,
  callAppsScript,
} from '../_lib/storage.js';

export const PRODUCTOS_TEMPORADA_VALIDOS = ['Rosa', 'Clavel', 'Alstroemeria', 'Gypso'];

function normalizarTexto(raw) {
  return String(raw || '')
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizarProductoTemporadaServer(raw) {
  const norm = normalizarTexto(raw);
  if (!norm) return null;
  if (norm.includes('CLAVEL')) return 'Clavel';
  if (norm.includes('ALSTROEMERIA')) return 'Alstroemeria';
  if (norm.includes('GYPSO')) return 'Gypso';
  if (norm.includes('ROSA') || norm.includes('BOUQUET')) return 'Rosa';
  return null;
}

function esCargoAdministrador(cargoRaw) {
  const cargo = normalizarTexto(cargoRaw);
  if (!cargo) return false;
  if (cargo.includes('ANALISTA') && cargo.includes('GESTION') && cargo.includes('INFORMACION')) {
    return true;
  }
  return cargo === 'ADMINISTRADOR' || cargo.startsWith('ADMINISTRADOR ');
}

function verificarEsAdministrador(usuarioCodigo, usuarioCargo) {
  const cod = String(usuarioCodigo || '').trim().toUpperCase();
  if (cod) {
    const maestro = getMaestroStorage();
    if (Array.isArray(maestro) && maestro.length > 0) {
      const encontrado = maestro.find(
        (w) => String(w?.codigo || '').trim().toUpperCase() === cod
      );
      if (encontrado) {
        return esCargoAdministrador(encontrado.cargo);
      }
    }
  }
  return esCargoAdministrador(usuarioCargo);
}

function esFechaISOValida(fecha) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(fecha || '').trim())) return false;
  const [y, m, d] = String(fecha).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

function getISOWeekNumberServer(dateString) {
  const m = String(dateString || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return 1;
  const date = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  date.setUTCDate(date.getUTCDate() + 1);
  date.setUTCDate(date.getUTCDate() + 4 - (date.getUTCDay() || 7));
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  return Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}

function addDaysISOServer(dateString, days) {
  const m = String(dateString || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function formatearMensajeBloqueoTemporadaServer(semana, motivo, producto) {
  const sem = String(semana || '').replace(/[^\d]/g, '') || String(semana || '').trim();
  let mot = String(motivo || '').trim() || 'temporada';
  mot = mot.replace(/^por\s+motivos?\s+de\s+/i, '').replace(/^motivos?\s+de\s+/i, '').trim();
  const prodTxt = String(producto || '').trim();
  return `Durante la semana ${sem}, por motivos de ${mot} no hay disponibilidad del producto${
    prodTxt ? ` ${prodTxt}` : ''
  }.`;
}

export function normalizarListaBloqueosTemporada(lista, fallbackUser = '') {
  if (!Array.isArray(lista)) return [];
  const limpios = [];
  const idsVistos = new Set();

  for (let i = 0; i < lista.length; i++) {
    const item = lista[i];
    if (!item || typeof item !== 'object') continue;
    const producto = normalizarProductoTemporadaServer(item.producto);
    const fechaInicio = String(item.fechaInicio || '').trim();
    const fechaFin = String(item.fechaFin || '').trim();
    const motivo = String(item.motivo || '').trim();
    if (!producto || !esFechaISOValida(fechaInicio) || !esFechaISOValida(fechaFin)) continue;
    if (fechaInicio > fechaFin || !motivo) continue;

    let id = String(item.id || '').trim();
    if (!id || idsVistos.has(id)) {
      id = `BLK-${Date.now()}-${i + 1}`;
    }
    idsVistos.add(id);

    limpios.push({
      id,
      producto,
      fechaInicio,
      fechaFin,
      motivo,
      activo: item.activo !== false,
      actualizadoPor: String(item.actualizadoPor || fallbackUser || '').trim(),
      actualizadoEn: String(item.actualizadoEn || new Date().toISOString().slice(0, 16).replace('T', ' ')).trim(),
    });
  }

  return limpios;
}

export function evaluarBloqueoTemporadaServer(bloqueos, productoRaw, fechaEntrega) {
  const prodNorm = normalizarProductoTemporadaServer(productoRaw);
  const viernes = String(fechaEntrega || '').trim();
  if (!prodNorm || !esFechaISOValida(viernes) || !Array.isArray(bloqueos) || bloqueos.length === 0) {
    return { bloqueado: false };
  }

  const domingo = addDaysISOServer(viernes, -5);
  const sabado = addDaysISOServer(viernes, 1);
  const semana = getISOWeekNumberServer(viernes);

  for (const b of bloqueos) {
    if (!b || b.activo === false) continue;
    const bProd = normalizarProductoTemporadaServer(b.producto);
    if (bProd !== prodNorm) continue;
    const inicio = String(b.fechaInicio || '').trim();
    const fin = String(b.fechaFin || '').trim();
    if (!esFechaISOValida(inicio) || !esFechaISOValida(fin)) continue;

    if (inicio <= sabado && fin >= domingo) {
      const motivo = String(b.motivo || '').trim() || 'temporada';
      return {
        bloqueado: true,
        producto: prodNorm,
        motivo,
        semana,
        mensaje: formatearMensajeBloqueoTemporadaServer(semana, motivo, prodNorm),
      };
    }
  }

  return { bloqueado: false };
}

export default async function handler(req, res) {
  try {
    const driveCfg = getDriveConfigStorage();

    if (req.method === 'POST') {
      const body = req.body || {};

      if (!verificarEsAdministrador(body.usuarioCodigo, body.usuarioCargo)) {
        return res.status(403).json({
          success: false,
          error: 'Solo los administradores del sistema pueden configurar los bloqueos de temporada.',
        });
      }

      if (!Array.isArray(body.bloqueos)) {
        return res.status(400).json({
          success: false,
          error: 'Debe enviar una lista válida de bloqueos de temporada.',
        });
      }

      const usuarioLabel = String(body.usuarioNombre || body.usuarioCodigo || 'Administrador').trim();

      for (let i = 0; i < body.bloqueos.length; i++) {
        const b = body.bloqueos[i];
        const prod = normalizarProductoTemporadaServer(b?.producto);
        const fIni = String(b?.fechaInicio || '').trim();
        const fFin = String(b?.fechaFin || '').trim();
        const mot = String(b?.motivo || '').trim();
        if (!prod) {
          return res.status(400).json({
            success: false,
            error: `El registro #${i + 1} no tiene un producto válido (Rosa, Clavel, Alstroemeria o Gypso).`,
          });
        }
        if (!esFechaISOValida(fIni) || !esFechaISOValida(fFin)) {
          return res.status(400).json({
            success: false,
            error: `El bloqueo de ${prod} debe tener fechas de inicio y fin válidas.`,
          });
        }
        if (fIni > fFin) {
          return res.status(400).json({
            success: false,
            error: `En ${prod}, la fecha de inicio (${fIni}) no puede ser posterior a la fecha fin (${fFin}).`,
          });
        }
        if (!mot) {
          return res.status(400).json({
            success: false,
            error: `Debe escribir un motivo para el bloqueo de ${prod} (${fIni} a ${fFin}).`,
          });
        }
      }

      const limpios = normalizarListaBloqueosTemporada(body.bloqueos, usuarioLabel);
      saveBloqueosTemporadaStorage(limpios);

      let syncedToDrive = false;
      let pendingAppsScriptUpdate = false;

      if (driveCfg.webhookUrl) {
        try {
          const sheetData = await callAppsScript(driveCfg.webhookUrl);
          if (sheetData?.supportsBloqueosTemporada === true) {
            await callAppsScript(driveCfg.webhookUrl, {
              action: 'guardar_bloqueos_temporada',
              bloqueos: limpios,
              actualizadoPor: usuarioLabel,
            });
            syncedToDrive = true;
          } else {
            pendingAppsScriptUpdate = true;
          }
        } catch (err) {
          pendingAppsScriptUpdate = true;
          console.warn('[bloqueos-temporada] aviso sincronizando con Drive:', err?.message || err);
        }
      }

      return res.status(200).json({
        success: true,
        bloqueos: limpios,
        syncedToDrive,
        pendingAppsScriptUpdate,
      });
    }

    // GET
    let bloqueosFinal = normalizarListaBloqueosTemporada(getBloqueosTemporadaStorage());
    let source = 'local';
    let sheetsSupported = false;
    let needsAppsScriptUpdate = true;

    if (driveCfg.webhookUrl) {
      try {
        const data = await callAppsScript(driveCfg.webhookUrl);
        if (data?.supportsBloqueosTemporada === true) {
          sheetsSupported = true;
          needsAppsScriptUpdate = false;
          if (Array.isArray(data.bloqueosTemporada)) {
            bloqueosFinal = normalizarListaBloqueosTemporada(data.bloqueosTemporada);
            saveBloqueosTemporadaStorage(bloqueosFinal);
            source = 'sheets';
          }
        }
      } catch (e) {
        console.warn('[bloqueos-temporada] lectura desde Apps Script:', e?.message || e);
      }
    }

    return res.status(200).json({
      success: true,
      bloqueos: bloqueosFinal,
      source,
      sheetsSupported,
      needsAppsScriptUpdate,
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: err.message || 'Error al procesar los bloqueos de temporada',
    });
  }
}
