import {
  getSolicitudesStorage,
  saveSolicitudesStorage,
  getBloqueosTemporadaStorage,
  saveBloqueosTemporadaStorage,
  getDriveConfigStorage,
  callAppsScript,
  verificarAutorizacionEditorReclamoRamo,
} from '../_lib/storage.js';
import {
  normalizarListaBloqueosTemporada,
  evaluarBloqueoTemporadaServer,
} from './bloqueos-temporada.js';

function soloSemana(valor) {
  const m = String(valor || '').match(/(\d+)/);
  return m ? m[1] : String(valor || '');
}

function soloSede(valor) {
  return String(valor || '').replace(/^sede\s+/i, '').trim();
}

function normalizarReclamoRamo(valor) {
  const norm = String(valor || '').trim().toUpperCase();
  if (norm === 'NO') return 'No';
  return 'Si';
}

function extraerMesClaveFecha(valor) {
  const txt = String(valor || '').trim();
  if (!txt) return '';
  const iso = txt.match(/^(\d{4})[-/](\d{1,2})/);
  if (iso) {
    return `${iso[1]}-${String(Number(iso[2])).padStart(2, '0')}`;
  }
  const latam = txt.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (latam) {
    return `${latam[3]}-${String(Number(latam[2])).padStart(2, '0')}`;
  }
  return '';
}

function obtenerMesBogota(now = new Date()) {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Bogota',
      year: 'numeric',
      month: '2-digit',
    }).formatToParts(now);
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    if (y && m) return `${y}-${m}`;
  } catch {}
  return now.toISOString().slice(0, 7);
}

function soloProducto(valor) {
  const raw = String(valor || '').trim();
  const low = raw.toLowerCase();
  if (low.includes('bouquet')) return 'Bouquet';
  if (low.includes('clavel')) return 'Clavel';
  if (low.includes('alstroemeria')) return 'Alstroemeria';
  if (low.includes('gypso')) return 'Gypso';
  if (low.includes('rosa')) {
    if (low.includes('color')) return 'Rosa (Color)';
    return 'Rosa (Rojo)';
  }
  return raw
    .replace(/^ramo de\s+/i, '')
    .replace(/\s*\(seg[uú]n color disponible\)/gi, '')
    .replace(/\s*\(\d+\s+unidad(?:es)?\)\s*$/i, '')
    .trim();
}

const CUPOS_PRODUCTO = {
  rosa: 20, // Rosa (Color) + Rosa (Rojo) total entre las 3 sedes
  bouquet: 5, // Bouquet total entre las 3 sedes
  clavel: 20, // Clavel total entre las 3 sedes
  alstroemeria: 30, // Alstroemeria total entre las 3 sedes
  gypso: 10, // Gypso total entre las 3 sedes (Sede MG)
};

function categoriaCuotaProducto(producto, tipoProducto) {
  const low = String(producto || '').toLowerCase();
  if (tipoProducto === 'bouquet' || low.includes('bouquet')) return 'bouquet';
  if (low.includes('clavel')) return 'clavel';
  if (low.includes('alstroemeria')) return 'alstroemeria';
  if (low.includes('gypso')) return 'gypso';
  return 'rosa';
}

function normalizarSede(valor) {
  const s = String(valor || '').toUpperCase();
  if (s.includes('HA')) return 'Sede HA';
  if (s.includes('SC')) return 'Sede SC';
  return 'Sede MG';
}

function normalizarSolicitudDesdeSheet(s) {
  const cantidadNum = Number(s?.cantidad);
  const fechaEntregaOk = /^\d{4}-\d{2}-\d{2}$/.test(String(s?.fechaEntrega || '').trim())
    ? String(s.fechaEntrega).trim()
    : '';
  const prod = soloProducto(s?.producto);
  const reclamo = normalizarReclamoRamo(s?.reclamoRamo ?? s?.estado);
  return {
    ...s,
    semana: soloSemana(s?.semana),
    sede: normalizarSede(s?.sede),
    producto: prod,
    tipoProducto: s?.tipoProducto === 'bouquet' || prod.toLowerCase().includes('bouquet') ? 'bouquet' : 'ramo',
    cantidad: cantidadNum && !Number.isNaN(cantidadNum) ? cantidadNum : 1,
    fechaEntrega: fechaEntregaOk,
    reclamoRamo: reclamo,
    estado: reclamo,
    syncedToDrive: true,
  };
}

function generarIdUnico(existentes, idSugerido) {
  const usados = new Set(
    existentes.map((s) => String(s?.id || '').trim()).filter(Boolean)
  );
  const sugerido = String(idSugerido || '').trim();
  if (sugerido && !usados.has(sugerido)) {
    return sugerido;
  }
  const year = new Date().getFullYear();
  let maxNum = 0;
  for (const s of existentes) {
    const m = String(s?.id || '').match(/^SFO-(\d{4})-(\d+)$/i);
    if (m && Number(m[1]) === year) {
      maxNum = Math.max(maxNum, Number(m[2]));
    }
  }
  let nextNum = Math.max(maxNum + 1, existentes.length + 1);
  let candidate = `SFO-${year}-${String(nextNum).padStart(3, '0')}`;
  while (usados.has(candidate)) {
    nextNum += 1;
    candidate = `SFO-${year}-${String(nextNum).padStart(3, '0')}`;
  }
  return candidate;
}

export default async function handler(req, res) {
  try {
    const driveCfg = getDriveConfigStorage();

    if (req.method === 'POST') {
      const nueva = req.body;

      if (nueva?.action === 'actualizar_reclamo_ramo') {
        if (!verificarAutorizacionEditorReclamoRamo(nueva?.usuarioCodigo, nueva?.usuarioCargo)) {
          return res.status(403).json({
            success: false,
            error:
              'Solo Auxiliares, Jefes, Directores de Poscosecha y Administradores pueden modificar Reclamo Ramo.',
          });
        }

        const idTarget = String(nueva?.id || '').trim();
        const rawReclamo = String(nueva?.reclamoRamo || nueva?.estado || '').trim();
        if (!idTarget || !/^(si|sí|no)$/i.test(rawReclamo)) {
          return res.status(400).json({
            success: false,
            error: 'Debe indicar un Id válido y seleccionar Si o No en Reclamo Ramo.',
          });
        }
        const reclamoFinal = normalizarReclamoRamo(rawReclamo);

        let existentes = getSolicitudesStorage();
        let pendingAppsScriptUpdate = false;

        if (driveCfg.webhookUrl) {
          try {
            const sheetData = await callAppsScript(driveCfg.webhookUrl);
            if (
              sheetData?.supportsReclamoRamo === true ||
              sheetData?.supportsBloqueosTemporada === true ||
              sheetData?.supportsAdminPermisosConfig === true
            ) {
              const updRes = await callAppsScript(driveCfg.webhookUrl, {
                action: 'actualizar_reclamo_ramo',
                id: idTarget,
                reclamoRamo: reclamoFinal,
                actualizadoPor: String(nueva?.usuarioNombre || nueva?.usuarioCodigo || '').trim(),
              });
              if (Array.isArray(updRes?.solicitudes)) {
                existentes = updRes.solicitudes.map(normalizarSolicitudDesdeSheet);
              }
            } else {
              pendingAppsScriptUpdate = true;
            }
          } catch (updErr) {
            pendingAppsScriptUpdate = true;
            console.warn('[solicitudes] aviso actualizando Reclamo Ramo:', updErr?.message || updErr);
          }
        }

        const actualizadas = existentes.map((s) => {
          if (String(s?.id || '').trim().toUpperCase() === idTarget.toUpperCase()) {
            return {
              ...s,
              reclamoRamo: reclamoFinal,
              estado: reclamoFinal,
            };
          }
          return {
            ...s,
            reclamoRamo: normalizarReclamoRamo(s?.reclamoRamo ?? s?.estado),
            estado: normalizarReclamoRamo(s?.reclamoRamo ?? s?.estado),
          };
        });
        saveSolicitudesStorage(actualizadas);

        return res.status(200).json({
          success: true,
          id: idTarget,
          reclamoRamo: reclamoFinal,
          solicitudes: actualizadas,
          pendingAppsScriptUpdate,
        });
      }

      if (!nueva || !nueva.codigo || !nueva.nombre) {
        return res.status(400).json({ success: false, error: 'Faltan datos obligatorios' });
      }
      if (!driveCfg.webhookUrl) {
        return res.status(400).json({
          success: false,
          error: 'No hay webhook de Google Sheets. Abra Conexión con Drive y guarde la URL /exec.',
        });
      }

      const cantidadNum = Math.max(1, Number(nueva.cantidad) || 1);
      const prodLimpio = soloProducto(nueva.producto);
      const tipoProd =
        nueva.tipoProducto === 'bouquet' || prodLimpio.toLowerCase().includes('bouquet')
          ? 'bouquet'
          : 'ramo';
      const categoriaNueva = categoriaCuotaProducto(prodLimpio, tipoProd);
      const fechaEntregaNueva = String(nueva.fechaEntrega || '').trim();

      // Verificar disponibilidad real global por producto entre las 3 sedes, bloqueos de temporada y regla mensual de Reclamo Ramo
      let existentes = getSolicitudesStorage();
      let bloqueosTemporada = getBloqueosTemporadaStorage();
      try {
        const sheetData = await callAppsScript(driveCfg.webhookUrl);
        if (Array.isArray(sheetData.solicitudes)) {
          existentes = sheetData.solicitudes.map(normalizarSolicitudDesdeSheet);
          saveSolicitudesStorage(existentes);
        }
        if (sheetData?.supportsBloqueosTemporada === true && Array.isArray(sheetData.bloqueosTemporada)) {
          bloqueosTemporada = normalizarListaBloqueosTemporada(sheetData.bloqueosTemporada);
          saveBloqueosTemporadaStorage(bloqueosTemporada);
        }
      } catch (e) {
        console.warn('[solicitudes] validación usando caché local:', e?.message || e);
      }

      const codigoNorm = String(nueva.codigo || '').trim().toUpperCase();
      const mesActual = extraerMesClaveFecha(nueva.fecha) || obtenerMesBogota();
      const mesEntregaNueva = extraerMesClaveFecha(fechaEntregaNueva);
      const mesesEvaluar = new Set([mesActual, mesEntregaNueva].filter(Boolean));
      const incumplimientoMes = existentes.find((s) => {
        if (String(s?.codigo || '').trim().toUpperCase() !== codigoNorm) return false;
        const recl = normalizarReclamoRamo(s?.reclamoRamo ?? s?.estado);
        if (recl !== 'No') return false;
        const mesFecha = extraerMesClaveFecha(s?.fecha);
        const mesEntrega = extraerMesClaveFecha(s?.fechaEntrega);
        return (
          (mesFecha && mesesEvaluar.has(mesFecha)) ||
          (mesEntrega && mesesEvaluar.has(mesEntrega))
        );
      });

      if (incumplimientoMes) {
        return res.status(400).json({
          success: false,
          error:
            'De acuerdo a la política de obsequio de flor, el trabajador que no reclame el ramo en la fecha correspondiente no podrá solicitar otro ramo durante el mismo mes',
        });
      }

      if (fechaEntregaNueva) {
        const bloqueoTemp = evaluarBloqueoTemporadaServer(
          bloqueosTemporada,
          prodLimpio || nueva.florPrincipal || categoriaNueva,
          fechaEntregaNueva
        );
        if (bloqueoTemp.bloqueado) {
          return res.status(400).json({
            success: false,
            error: bloqueoTemp.mensaje,
          });
        }

        const enSemana = existentes.filter(
          (s) =>
            String(s.fechaEntrega || '').trim() === fechaEntregaNueva &&
            s.estado !== 'Cancelada'
        );
        const usados = { rosa: 0, bouquet: 0, clavel: 0, alstroemeria: 0, gypso: 0 };
        for (const s of enSemana) {
          const cat = categoriaCuotaProducto(s.producto, s.tipoProducto);
          usados[cat] += Number(s.cantidad) || 1;
        }

        const todosAgotados =
          usados.rosa >= CUPOS_PRODUCTO.rosa &&
          usados.bouquet >= CUPOS_PRODUCTO.bouquet &&
          usados.clavel >= CUPOS_PRODUCTO.clavel &&
          usados.alstroemeria >= CUPOS_PRODUCTO.alstroemeria &&
          usados.gypso >= CUPOS_PRODUCTO.gypso;

        if (todosAgotados) {
          return res.status(400).json({
            success: false,
            error: 'Se han agotado las disponibilidades para todos los productos.',
          });
        }

        const maxCat = CUPOS_PRODUCTO[categoriaNueva];
        if (usados[categoriaNueva] + cantidadNum > maxCat) {
          const nombresCat = {
            rosa: 'Rosa (Color y Rojo)',
            bouquet: 'Bouquet',
            clavel: 'Clavel',
            alstroemeria: 'Alstroemeria',
            gypso: 'Gypso',
          };
          return res.status(400).json({
            success: false,
            error: `Producto sin existencia / agotado: ${nombresCat[categoriaNueva]} alcanzó el límite disponible de ${maxCat} unidades entre las tres sedes (${usados[categoriaNueva]}/${maxCat}).`,
          });
        }
      }

      const idFinal = generarIdUnico(existentes, nueva.id);
      const reclamoInicial = normalizarReclamoRamo(nueva.reclamoRamo ?? nueva.estado ?? 'Si');

      const payload = {
        id: idFinal,
        fecha: nueva.fecha,
        semana: soloSemana(nueva.semana),
        codigo: nueva.codigo,
        nombre: nueva.nombre,
        cargo: nueva.cargo || '',
        cantidad: cantidadNum,
        producto: soloProducto(nueva.producto),
        sede: soloSede(nueva.sede),
        motivo: nueva.motivo || 'Obsequio',
        fechaEntrega: fechaEntregaNueva,
        remitente: nueva.remitente || '',
        reclamoRamo: reclamoInicial,
        estado: reclamoInicial,
      };

      await callAppsScript(driveCfg.webhookUrl, payload);

      const finalNueva = {
        ...nueva,
        id: idFinal,
        cantidad: cantidadNum,
        motivo: payload.motivo,
        fechaEntrega: payload.fechaEntrega,
        reclamoRamo: reclamoInicial,
        estado: reclamoInicial,
        syncedToDrive: true,
        guardadoEnServidor: true,
      };
      const solicitudes = existentes.filter((s) => s.id !== idFinal);
      solicitudes.unshift(finalNueva);
      saveSolicitudesStorage(solicitudes);
      return res.status(200).json({ success: true, solicitud: finalNueva });
    }
    if (driveCfg.webhookUrl) {
      try {
        const data = await callAppsScript(driveCfg.webhookUrl);
        if (Array.isArray(data.solicitudes)) {
          const limpias = data.solicitudes.map(normalizarSolicitudDesdeSheet);
          saveSolicitudesStorage(limpias);
          return res.status(200).json({ success: true, solicitudes: limpias, source: 'sheets' });
        }
      } catch (e) {
        console.warn('[solicitudes] lectura hoja:', e?.message || e);
      }
    }
    return res.status(200).json({
      success: true,
      solicitudes: getSolicitudesStorage().map((s) => ({
        ...s,
        reclamoRamo: normalizarReclamoRamo(s?.reclamoRamo ?? s?.estado),
        estado: normalizarReclamoRamo(s?.reclamoRamo ?? s?.estado),
      })),
      source: 'cache',
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message || 'Error en solicitudes' });
  }
}
