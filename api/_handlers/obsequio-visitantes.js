import {
  getObsequioVisitantesStorage,
  saveObsequioVisitantesStorage,
  getDriveConfigStorage,
  callAppsScript,
  verificarAutorizacionEditorEstado,
} from '../_lib/storage.js';
import {
  resolverCorreosFijosForm,
  resolverCorreosPorProductoForm,
  resolverDestinatariosDesdeConfig,
} from './correos-autorizados.js';

const SEDES_VALIDAS = new Set(['MG', 'HA', 'SC', 'MG, HA']);
const PRODUCTOS_POR_SEDE = {
  MG: new Set(['Rosa', 'Rosa (Color)', 'Rosa (Roja)', 'Bouquet', 'Gypso']),
  HA: new Set(['Alstroemeria', 'Gypso']),
  SC: new Set(['Clavel']),
  'MG, HA': new Set(['Gypso']),
};
const MOTIVO_FIJO_OV = 'Visitante';
const ESTADO_INICIAL_GENERAL = 'Pendiente Aprobación';
const ESTADOS_PERMITIDOS_GENERAL = ['Pendiente Aprobación', 'Aprobado', 'No Aprobado', 'Cancelado'];
const ENTREGADO_INICIAL_OV = 'En Espera';
const ENTREGADOS_PERMITIDOS_OV = ['En Espera', 'Entregado', 'Cancelado'];

function inferirSedePorProducto(producto) {
  const p = String(producto || '').trim().toLowerCase();
  if (p.includes('gypso')) return 'MG, HA';
  if (p === 'alstroemeria') return 'HA';
  if (p === 'clavel') return 'SC';
  if (p.includes('rosa') || p === 'bouquet') return 'MG';
  return '';
}

function getTodayStr() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getColombiaNowParts() {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Bogota',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(new Date());
    const map = {};
    for (const p of parts) {
      if (p.type !== 'literal') map[p.type] = p.value;
    }
    const hour = Number(map.hour === '24' ? '0' : map.hour || 0);
    const minute = Number(map.minute || 0);
    const dateStr = `${map.year}-${map.month}-${map.day}`;
    return { dateStr, hour, minute };
  } catch {
    const now = new Date();
    return {
      dateStr: getTodayStr(),
      hour: now.getHours(),
      minute: now.getMinutes(),
    };
  }
}

function addDaysToDateStr(dateString, days) {
  const [y, m, d] = String(dateString || '').split('-').map(Number);
  if (!y || !m || !d) return getTodayStr();
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  const ry = dt.getFullYear();
  const rm = String(dt.getMonth() + 1).padStart(2, '0');
  const rd = String(dt.getDate()).padStart(2, '0');
  return `${ry}-${rm}-${rd}`;
}

function normalizarTextoComp(raw) {
  return String(raw || '')
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizarEstadoGeneral(estadoRaw) {
  const comp = normalizarTextoComp(estadoRaw);
  if (comp === 'APROBADO' || comp === 'APROBADA') return 'Aprobado';
  if (comp === 'NO APROBADO' || comp === 'NO APROBADA') return 'No Aprobado';
  if (comp === 'CANCELADO' || comp === 'CANCELADA') return 'Cancelado';
  if (comp === 'PENDIENTE APROBACION') return 'Pendiente Aprobación';
  return null;
}

function normalizarEntregadoOV(raw) {
  const comp = normalizarTextoComp(raw);
  if (comp === 'SI' || comp === 'ENTREGADO' || comp === 'ENTREGADA') return 'Entregado';
  if (comp === 'CANCELADO' || comp === 'CANCELADA') return 'Cancelado';
  return ENTREGADO_INICIAL_OV;
}

function normalizarHoraEntrega(raw) {
  const txt = String(raw || '').trim();
  if (!txt) return '';
  const hhmm = txt.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (hhmm) {
    return `${String(hhmm[1]).padStart(2, '0')}:${hhmm[2]}`;
  }
  return txt;
}

function normalizarObsequioVisitante(s) {
  const cantidadNum = Number(s?.cantidad);
  const semanaStr = String(s?.semana || '').match(/(\d+)/)?.[1] || String(s?.semana || '').trim();
  const estadoCanon = normalizarEstadoGeneral(s?.estado);
  const estadoVal = estadoCanon || ESTADO_INICIAL_GENERAL;
  const rawNotif = String(s?.notificado || '').trim();
  const legacyEstado = String(s?.estado || '').trim();
  const notificadoVal =
    rawNotif && !normalizarEstadoGeneral(rawNotif)
      ? rawNotif
      : !estadoCanon && legacyEstado
      ? legacyEstado
      : 'Registrada';
  const cantAcompNum = Math.max(0, Math.floor(Number(s?.cantidadAcompanantes) || 0));
  return {
    id: String(s?.id || '').trim(),
    fechaSolicitud: String(s?.fechaSolicitud || s?.fecha || '').trim(),
    codigo: String(s?.codigo || '').trim(),
    nombre: String(s?.nombre || '').trim(),
    sede: String(s?.sede || '').trim(),
    producto: String(s?.producto || '').trim(),
    cantidad: cantidadNum && !Number.isNaN(cantidadNum) && cantidadNum > 0 ? cantidadNum : 1,
    motivo: String(s?.motivo || MOTIVO_FIJO_OV).trim() || MOTIVO_FIJO_OV,
    nombreVisitante: String(s?.nombreVisitante || '').trim(),
    cantidadAcompanantes: cantAcompNum,
    empresa: String(s?.empresa || '').trim(),
    semana: semanaStr,
    fechaEntrega: String(s?.fechaEntrega || '').trim(),
    horaEntrega: normalizarHoraEntrega(s?.horaEntrega),
    observacion: String(s?.observacion || '').trim(),
    notificado: notificadoVal,
    estado: estadoVal,
    entregado:
      estadoVal === 'Cancelado' ? 'Cancelado' : normalizarEntregadoOV(s?.entregado),
    syncedToDrive: s?.syncedToDrive !== false,
    creadoEn: s?.creadoEn || Date.now(),
  };
}

function generarIdObsequioVisitanteUnico(existentes, idSugerido) {
  const usados = new Set(existentes.map((s) => String(s?.id || '').trim()).filter(Boolean));
  const sugerido = String(idSugerido || '').trim();
  if (sugerido && !usados.has(sugerido)) {
    return sugerido;
  }
  const year = new Date().getFullYear();
  let maxNum = 0;
  for (const s of existentes) {
    const m = String(s?.id || '').match(/^OV-(\d{4})-(\d+)$/i);
    if (m && Number(m[1]) === year) {
      maxNum = Math.max(maxNum, Number(m[2]));
    }
  }
  let nextNum = Math.max(maxNum + 1, existentes.length + 1);
  let candidate = `OV-${year}-${String(nextNum).padStart(3, '0')}`;
  while (usados.has(candidate)) {
    nextNum += 1;
    candidate = `OV-${year}-${String(nextNum).padStart(3, '0')}`;
  }
  return candidate;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function parsearCorreos(raw) {
  const partes = String(raw || '')
    .split(/[,;]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  const correos = [];
  const vistos = new Set();
  const invalidos = [];

  for (const correo of partes) {
    if (!EMAIL_REGEX.test(correo)) {
      invalidos.push(correo);
      continue;
    }
    const clave = correo.toLowerCase();
    if (!vistos.has(clave)) {
      vistos.add(clave);
      correos.push(correo);
    }
  }

  return {
    correos,
    invalidos,
    normalizado: correos.join(', '),
    esValido: correos.length > 0 && invalidos.length === 0,
  };
}

function formatearErrorCorreo(rawErr) {
  const txt = String(rawErr || '').trim();
  if (
    !txt ||
    /permis|authoriz|autoriz|mailapp|scope|specified permissions|rechazó la operación/i.test(txt)
  ) {
    return 'Falta autorizar el envío de correos (MailApp) en Google Apps Script. En Google Sheets abra Extensiones → Apps Script, seleccione la función autorizarEnvioCorreos, haga clic en ▶ Ejecutar → Revisar permisos → Permitir, y luego implemente una Nueva versión.';
  }
  return txt;
}

export default async function handler(req, res) {
  try {
    const driveCfg = getDriveConfigStorage();

    if (req.method === 'POST') {
      const body = req.body;

      // Reintento de envío de correo
      if (body?.action === 'notificar') {
        const itemsRetry = Array.isArray(body?.items) ? body.items : [];
        const prodRetry = String(itemsRetry[0]?.producto || body?.producto || '').trim();
        const destProdRetry = await resolverCorreosPorProductoForm('obsequio-visitantes', prodRetry);
        const candNotifItem =
          itemsRetry[0]?.notificado && !normalizarEstadoGeneral(itemsRetry[0]?.notificado)
            ? itemsRetry[0]?.notificado
            : '';
        const rawRetry =
          destProdRetry.soloFijos && destProdRetry.toTexto
            ? destProdRetry.toTexto
            : String(body?.correoNotificacion || candNotifItem || destProdRetry.toTexto || '').trim();
        const parsedRetry = parsearCorreos(rawRetry);
        if (!parsedRetry.esValido) {
          return res.status(400).json({
            success: false,
            error:
              'Uno o más correos electrónicos de notificación no tienen un formato válido (sepárelos por coma).',
          });
        }
        const correoRetry = parsedRetry.normalizado;
        const ccRetry = destProdRetry.ccTexto || '';
        if (!driveCfg.webhookUrl) {
          return res.status(200).json({
            success: true,
            emailNotification: {
              requested: true,
              sent: false,
              to: correoRetry,
              cc: ccRetry,
              error: 'No hay URL de webhook de Google Apps Script configurada.',
            },
          });
        }
        try {
          const mailRes = await callAppsScript(driveCfg.webhookUrl, {
            action: 'notificar_obsequio_visitantes',
            correoDestino: correoRetry,
            cc: ccRetry,
            items: itemsRetry,
          });
          return res.status(200).json({
            success: true,
            emailNotification: {
              requested: true,
              sent: !!mailRes?.emailSent,
              to: mailRes?.to || correoRetry,
              cc: mailRes?.cc || ccRetry,
              senderEmail: mailRes?.senderEmail || '',
              quotaRemaining:
                typeof mailRes?.quotaRemaining === 'number' ? mailRes.quotaRemaining : undefined,
              error: mailRes?.emailSent
                ? ''
                : formatearErrorCorreo(
                    mailRes?.emailError ||
                      mailRes?.message ||
                      'No se recibió confirmación del envío de correo desde Apps Script.'
                  ),
            },
          });
        } catch (mailErr) {
          return res.status(200).json({
            success: true,
            emailNotification: {
              requested: true,
              sent: false,
              to: correoRetry,
              cc: ccRetry,
              error: formatearErrorCorreo(mailErr?.message || mailErr),
            },
          });
        }
      }

      // Actualizar estado (solo Administrador y ANALISTA GESTIÓN HUMANA)
      if (body?.action === 'actualizar_estado') {
        if (!verificarAutorizacionEditorEstado(body?.usuarioCodigo, body?.usuarioCargo)) {
          return res.status(403).json({
            success: false,
            error:
              'Solo administradores y ANALISTA GESTIÓN HUMANA están autorizados para cambiar el estado.',
          });
        }

        const idTarget = String(body?.id || '').trim();
        const nuevoEstado = String(body?.estado ?? '').trim();
        const hasEstado = nuevoEstado !== '';
        if (hasEstado && !ESTADOS_PERMITIDOS_GENERAL.includes(nuevoEstado)) {
          return res.status(400).json({
            success: false,
            error:
              'Estado no permitido. Use Pendiente Aprobación, Aprobado, No Aprobado o Cancelado.',
          });
        }

        let nuevoEntregado = String(body?.entregado ?? '').trim();
        if (hasEstado && nuevoEstado === 'Cancelado') {
          nuevoEntregado = 'Cancelado';
        }
        const hasEntregado = nuevoEntregado !== '';
        if (hasEntregado && !ENTREGADOS_PERMITIDOS_OV.includes(nuevoEntregado)) {
          return res.status(400).json({
            success: false,
            error:
              'Valor de Entregado no permitido. Use En Espera, Entregado o Cancelado.',
          });
        }

        if (!idTarget || (!hasEstado && !hasEntregado)) {
          return res.status(400).json({
            success: false,
            error: 'Debe indicar un Id válido y al menos un campo a actualizar.',
          });
        }

        let existentes = getObsequioVisitantesStorage();
        let pendingAppsScriptUpdate = false;

        if (driveCfg.webhookUrl) {
          try {
            const sheetData = await callAppsScript(driveCfg.webhookUrl);
            if (sheetData?.supportsObsequioVisitantesEstado === true) {
              const updRes = await callAppsScript(driveCfg.webhookUrl, {
                action: 'actualizar_estado_obsequio_visitantes',
                id: idTarget,
                ...(hasEstado ? { estado: nuevoEstado } : {}),
                ...(hasEntregado ? { entregado: nuevoEntregado } : {}),
                actualizadoPor: String(body?.usuarioNombre || body?.usuarioCodigo || '').trim(),
              });
              if (Array.isArray(updRes?.solicitudesObsequioVisitantes)) {
                existentes = updRes.solicitudesObsequioVisitantes.map((r) =>
                  normalizarObsequioVisitante({ ...r, syncedToDrive: true })
                );
              }
              if (hasEntregado && sheetData?.supportsEntregadoConsolidado !== true) {
                pendingAppsScriptUpdate = true;
              }
            } else {
              pendingAppsScriptUpdate = true;
            }
          } catch (updErr) {
            pendingAppsScriptUpdate = true;
            console.warn('[obsequio-visitantes] aviso actualizando estado:', updErr?.message || updErr);
          }
        }

        let encontradoLocal = false;
        let itemActualizado = null;
        const actualizadas = existentes.map((r) => {
          if (String(r?.id || '').trim().toUpperCase() === idTarget.toUpperCase()) {
            encontradoLocal = true;
            itemActualizado = normalizarObsequioVisitante({
              ...r,
              ...(hasEstado ? { estado: nuevoEstado } : {}),
              ...(hasEntregado ? { entregado: nuevoEntregado } : {}),
            });
            return itemActualizado;
          }
          return normalizarObsequioVisitante(r);
        });

        if (encontradoLocal) {
          saveObsequioVisitantesStorage(actualizadas);
        }

        return res.status(200).json({
          success: true,
          id: idTarget,
          estado: hasEstado ? nuevoEstado : itemActualizado?.estado,
          entregado: hasEntregado ? nuevoEntregado : itemActualizado?.entregado,
          solicitudes: actualizadas,
          pendingAppsScriptUpdate,
        });
      }

      const itemsInput = Array.isArray(body?.items)
        ? body.items
        : Array.isArray(body)
        ? body
        : [body];

      if (itemsInput.length === 0) {
        return res.status(400).json({
          success: false,
          error: 'Debe seleccionar un producto para registrar en Obsequio Visitantes.',
        });
      }

      if (itemsInput.length > 1) {
        return res.status(400).json({
          success: false,
          error: 'En este formulario solo se permite seleccionar un producto por solicitud.',
        });
      }

      const candidatoNotificado = String(
        itemsInput[0]?.notificado && !normalizarEstadoGeneral(itemsInput[0]?.notificado)
          ? itemsInput[0]?.notificado
          : ''
      ).trim();
      const parsedEstado = parsearCorreos(candidatoNotificado);
      const inputCorreoManualRaw = String(
        body?.correoNotificacion || (parsedEstado.esValido ? parsedEstado.normalizado : '')
      ).trim();

      for (const item of itemsInput) {
        const prodItem = String(item?.producto || '').trim();
        const sedeItem = String(item?.sede || inferirSedePorProducto(prodItem))
          .trim()
          .toUpperCase();
        const visitanteItem = String(item?.nombreVisitante || '').trim();
        const empresaItem = String(item?.empresa || '').trim();
        const cantItemNum = Math.floor(Number(item?.cantidad) || 0);
        const rawAcomp = item?.cantidadAcompanantes;
        const cantAcompItem =
          rawAcomp === undefined || rawAcomp === null || rawAcomp === ''
            ? 0
            : Math.floor(Number(rawAcomp));
        const fechaSolItem = String(item?.fechaSolicitud || '').trim() || getTodayStr();
        const fechaEntItem = String(item?.fechaEntrega || '').trim();
        const horaEntItem = normalizarHoraEntrega(item?.horaEntrega);
        if (
          !item ||
          !item.codigo ||
          !item.nombre ||
          !SEDES_VALIDAS.has(sedeItem) ||
          !prodItem ||
          !visitanteItem ||
          !empresaItem ||
          !fechaEntItem ||
          !horaEntItem ||
          cantItemNum < 1
        ) {
          return res.status(400).json({
            success: false,
            error: 'Faltan campos obligatorios para registrar en Obsequio Visitantes.',
          });
        }
        if (Number.isNaN(cantAcompItem) || cantAcompItem < 0) {
          return res.status(400).json({
            success: false,
            error: 'La Cantidad Acompañantes no es válida.',
          });
        }
        const personasVisita = 1 + (cantAcompItem > 0 ? cantAcompItem : 0);
        const maxRamosVisita = personasVisita * 2;
        if (cantItemNum > maxRamosVisita) {
          return res.status(400).json({
            success: false,
            error: `La cantidad máxima permitida es de 2 ramos por persona (${maxRamosVisita} ramos para ${personasVisita} ${
              personasVisita === 1 ? 'persona' : 'personas'
            }${
              cantAcompItem > 0
                ? `: 1 visitante + ${cantAcompItem} ${
                    cantAcompItem === 1 ? 'acompañante' : 'acompañantes'
                  }`
                : ''
            }).`,
          });
        }
        const permitidos = PRODUCTOS_POR_SEDE[sedeItem];
        if (!permitidos || !permitidos.has(prodItem)) {
          return res.status(400).json({
            success: false,
            error: `El producto "${prodItem}" no corresponde a la sede ${sedeItem}.`,
          });
        }
        const { dateStr: hoyCo, hour: horaCo, minute: minCo } = getColombiaNowParts();
        const fechaBase = /^\d{4}-\d{2}-\d{2}$/.test(fechaSolItem) ? fechaSolItem : hoyCo;
        const esDespuesDeLas7 = horaCo * 60 + minCo >= 7 * 60;
        const fechaMin = esDespuesDeLas7 ? addDaysToDateStr(fechaBase, 1) : fechaBase;
        if (fechaEntItem < fechaMin) {
          return res.status(400).json({
            success: false,
            error: esDespuesDeLas7
              ? `Solicitar los ramos antes de la 7:00 am. Después de las 7:00 am la entrega queda habilitada a partir del ${fechaMin}.`
              : `La Fecha Entrega no puede ser anterior al ${fechaMin}.`,
          });
        }
      }

      let existentes = getObsequioVisitantesStorage();
      let supportsObsequioVisitantes = false;
      let supportsEmailNotification = false;
      let sheetName = '';

      let sheetDataActual = null;

      if (driveCfg.webhookUrl) {
        try {
          const sheetData = await callAppsScript(driveCfg.webhookUrl);
          sheetDataActual = sheetData;
          if (
            sheetData?.supportsObsequioVisitantes === true ||
            Array.isArray(sheetData?.solicitudesObsequioVisitantes)
          ) {
            supportsObsequioVisitantes = true;
            supportsEmailNotification = !!sheetData?.supportsEmailNotification;
            sheetName = String(sheetData?.obsequioVisitantesSheetName || '').trim();
            if (Array.isArray(sheetData.solicitudesObsequioVisitantes)) {
              const deHoja = sheetData.solicitudesObsequioVisitantes.map((r) =>
                normalizarObsequioVisitante({ ...r, syncedToDrive: true })
              );
              const idsHoja = new Set(deHoja.map((r) => r.id));
              const pendientesLocales = existentes.filter(
                (r) => !idsHoja.has(r.id) && r.syncedToDrive === false
              );
              existentes = [...pendientesLocales, ...deHoja];
              saveObsequioVisitantesStorage(existentes);
            }
          }
        } catch (e) {
          console.warn('[obsequio-visitantes] verificación Apps Script:', e?.message || e);
        }
      }

      const cfgCorreos = await resolverCorreosFijosForm('obsequio-visitantes', sheetDataActual);
      const destProducto = resolverDestinatariosDesdeConfig(cfgCorreos, itemsInput[0]?.producto);
      let rawCorreo = '';
      if (cfgCorreos.soloFijos && destProducto.toTexto) {
        rawCorreo = destProducto.toTexto;
      } else {
        const inputCorreoRaw = inputCorreoManualRaw || destProducto.toTexto;
        if (inputCorreoRaw) {
          const parsedCorreo = parsearCorreos(inputCorreoRaw);
          if (!parsedCorreo.esValido) {
            return res.status(400).json({
              success: false,
              error:
                'Uno o más correos electrónicos de notificación no tienen un formato válido (sepárelos por coma).',
            });
          }
          rawCorreo = parsedCorreo.normalizado;
        }
      }
      const rawToSet = new Set(parsearCorreos(rawCorreo).correos.map((c) => c.toLowerCase()));
      const rawCc = (destProducto.cc || [])
        .filter((c) => !rawToSet.has(c.toLowerCase()))
        .join(', ');

      const targetSheetOk =
        supportsObsequioVisitantes &&
        (sheetName.toLowerCase() === 'obsequio visitantes' ||
          sheetName.toLowerCase() === 'obsequio visitante');

      const existentesAcumulados = [...existentes];
      const creadas = [];
      let pendingAppsScriptUpdate = false;

      for (const item of itemsInput) {
        const cantidadNum = Math.max(1, Math.floor(Number(item.cantidad) || 1));
        const cantAcompNum = Math.max(0, Math.floor(Number(item.cantidadAcompanantes) || 0));
        const idFinal = generarIdObsequioVisitanteUnico(existentesAcumulados, item.id);
        const notificadoFinal =
          rawCorreo || String(item.notificado || 'Registrada').trim() || 'Registrada';
        const estadoFinal = ESTADO_INICIAL_GENERAL;

        const payload = {
          action: 'registrar_obsequio_visitantes',
          hoja: 'Obsequio Visitantes',
          id: idFinal,
          fechaSolicitud: String(item.fechaSolicitud || '').trim(),
          codigo: String(item.codigo).trim(),
          nombre: String(item.nombre).trim(),
          sede: String(item.sede || inferirSedePorProducto(item.producto)).trim().toUpperCase(),
          producto: String(item.producto).trim(),
          cantidad: cantidadNum,
          motivo: MOTIVO_FIJO_OV,
          nombreVisitante: String(item.nombreVisitante).trim(),
          cantidadAcompanantes: cantAcompNum,
          empresa: String(item.empresa).trim(),
          semana: String(item.semana || '').match(/(\d+)/)?.[1] || String(item.semana || '').trim(),
          fechaEntrega: String(item.fechaEntrega).trim(),
          horaEntrega: normalizarHoraEntrega(item.horaEntrega),
          observacion: String(item.observacion || '').trim(),
          notificado: notificadoFinal,
          estado: estadoFinal,
          entregado: ENTREGADO_INICIAL_OV,
        };

        let syncedToDrive = false;
        if (driveCfg.webhookUrl && targetSheetOk) {
          await callAppsScript(driveCfg.webhookUrl, payload);
          syncedToDrive = true;
        } else if (driveCfg.webhookUrl) {
          pendingAppsScriptUpdate = true;
        }

        const finalNueva = normalizarObsequioVisitante({
          ...payload,
          syncedToDrive,
          creadoEn: Date.now(),
        });

        creadas.push(finalNueva);
        existentesAcumulados.unshift(finalNueva);
      }

      const idsNuevos = new Set(creadas.map((c) => c.id));
      const actualizadas = [...creadas, ...existentes.filter((s) => !idsNuevos.has(s.id))];
      saveObsequioVisitantesStorage(actualizadas);

      const needsAppsScriptUpdate = !targetSheetOk;

      let emailNotification = {
        requested: !!rawCorreo,
        sent: false,
        to: rawCorreo,
        cc: rawCc,
        error: '',
        needsAppsScriptUpdate: false,
      };

      if (rawCorreo) {
        if (driveCfg.webhookUrl && targetSheetOk && supportsEmailNotification) {
          try {
            const mailRes = await callAppsScript(driveCfg.webhookUrl, {
              action: 'notificar_obsequio_visitantes',
              correoDestino: rawCorreo,
              cc: rawCc,
              items: creadas,
            });
            emailNotification = {
              requested: true,
              sent: !!mailRes?.emailSent,
              to: mailRes?.to || rawCorreo,
              cc: mailRes?.cc || rawCc,
              senderEmail: mailRes?.senderEmail || '',
              quotaRemaining:
                typeof mailRes?.quotaRemaining === 'number' ? mailRes.quotaRemaining : undefined,
              error: mailRes?.emailSent
                ? ''
                : formatearErrorCorreo(
                    mailRes?.emailError ||
                      mailRes?.message ||
                      'No se recibió confirmación del envío de correo desde Apps Script.'
                  ),
              needsAppsScriptUpdate: false,
            };
          } catch (mailErr) {
            emailNotification = {
              requested: true,
              sent: false,
              to: rawCorreo,
              cc: rawCc,
              error: formatearErrorCorreo(mailErr?.message || mailErr),
              needsAppsScriptUpdate: false,
            };
          }
        } else if (driveCfg.webhookUrl) {
          emailNotification = {
            requested: true,
            sent: false,
            to: rawCorreo,
            cc: rawCc,
            error:
              'La versión activa de Google Apps Script aún no incluye la hoja "Obsequio Visitantes". Actualice el código desde Administración → Google Drive e implemente una Nueva versión.',
            needsAppsScriptUpdate: true,
          };
        } else {
          emailNotification = {
            requested: true,
            sent: false,
            to: rawCorreo,
            cc: rawCc,
            error: 'No hay URL de webhook de Google Apps Script configurada.',
            needsAppsScriptUpdate: false,
          };
        }
      }

      return res.status(200).json({
        success: true,
        solicitud: creadas[0],
        solicitudes: creadas,
        pendingAppsScriptUpdate,
        sheetsSupported: targetSheetOk,
        supportsEmailNotification,
        obsequioVisitantesSheetName: sheetName,
        needsAppsScriptUpdate,
        emailNotification,
      });
    }

    // GET
    const locales = getObsequioVisitantesStorage();
    if (driveCfg.webhookUrl) {
      try {
        const data = await callAppsScript(driveCfg.webhookUrl);
        if (
          data?.supportsObsequioVisitantes === true ||
          Array.isArray(data?.solicitudesObsequioVisitantes)
        ) {
          const sheetName = String(data?.obsequioVisitantesSheetName || '').trim();
          const sheetOk =
            sheetName.toLowerCase() === 'obsequio visitantes' ||
            sheetName.toLowerCase() === 'obsequio visitante';
          const deHoja = (data.solicitudesObsequioVisitantes || []).map((r) =>
            normalizarObsequioVisitante({ ...r, syncedToDrive: true })
          );
          const idsHoja = new Set(deHoja.map((r) => r.id));
          const pendientes = locales.filter((r) => !idsHoja.has(r.id) && r.syncedToDrive === false);
          const combinadas = [...pendientes, ...deHoja];
          saveObsequioVisitantesStorage(combinadas);
          return res.status(200).json({
            success: true,
            solicitudes: combinadas,
            source: 'sheets',
            sheetsSupported: sheetOk,
            supportsEmailNotification: !!data?.supportsEmailNotification,
            obsequioVisitantesSheetName: sheetName,
            needsAppsScriptUpdate: !sheetOk,
          });
        }
      } catch (e) {
        console.warn('[obsequio-visitantes] lectura hoja:', e?.message || e);
      }
    }

    return res.status(200).json({
      success: true,
      solicitudes: locales,
      source: 'local',
      sheetsSupported: false,
      supportsEmailNotification: false,
      obsequioVisitantesSheetName: '',
      needsAppsScriptUpdate: true,
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: err.message || 'Error en Obsequio Visitantes',
    });
  }
}
