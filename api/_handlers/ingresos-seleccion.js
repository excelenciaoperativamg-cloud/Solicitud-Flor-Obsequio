import {
  getIngresosSeleccionStorage,
  saveIngresosSeleccionStorage,
  getDriveConfigStorage,
  callAppsScript,
  verificarAutorizacionEditorEstado,
} from '../_lib/storage.js';
import { resolverCorreosFijosForm } from './correos-autorizados.js';

const SEDES_VALIDAS = new Set(['MG', 'HA', 'SC']);
const PRODUCTOS_POR_SEDE = {
  MG: new Set(['Rosa', 'Rosa (Color)', 'Rosa (Roja)', 'Bouquet', 'Gypso']),
  HA: new Set(['Alstroemeria']),
  SC: new Set(['Clavel']),
};
const MOTIVO_FIJO_IS = 'Ingresos';
const ESTADO_INICIAL_GENERAL = 'Pendiente Aprobación';
const ESTADOS_PERMITIDOS_GENERAL = ['Pendiente Aprobación', 'Aprobado', 'No Aprobado'];

function inferirSedePorProducto(producto) {
  const p = String(producto || '').trim().toLowerCase();
  if (p === 'alstroemeria') return 'HA';
  if (p === 'clavel') return 'SC';
  if (p.includes('rosa') || p === 'bouquet' || p.includes('gypso')) return 'MG';
  return '';
}

function normalizarHoraEntrega(raw) {
  const val = String(raw || '').trim();
  if (!val) return '';
  const m = val.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (m) {
    const hh = Number(m[1]);
    const mm = Number(m[2]);
    if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
      return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    }
  }
  const dt = new Date(val);
  if (!Number.isNaN(dt.getTime())) {
    return `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
  }
  return val;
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
  if (comp === 'PENDIENTE APROBACION') return 'Pendiente Aprobación';
  return null;
}

function normalizarIngresoSeleccion(s) {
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
  const prod = String(s?.producto || '').trim();
  const sede = String(s?.sede || inferirSedePorProducto(prod)).trim().toUpperCase();
  return {
    id: String(s?.id || '').trim(),
    fechaSolicitud: String(s?.fechaSolicitud || s?.fecha || '').trim(),
    codigo: String(s?.codigo || '').trim(),
    nombre: String(s?.nombre || '').trim(),
    sede,
    producto: prod,
    cantidad: cantidadNum && !Number.isNaN(cantidadNum) && cantidadNum > 0 ? cantidadNum : 1,
    motivo: String(s?.motivo || MOTIVO_FIJO_IS).trim() || MOTIVO_FIJO_IS,
    semana: semanaStr,
    fechaEntrega: String(s?.fechaEntrega || '').trim(),
    horaEntrega: normalizarHoraEntrega(s?.horaEntrega),
    observacion: String(s?.observacion || '').trim(),
    notificado: notificadoVal,
    estado: estadoVal,
    syncedToDrive: s?.syncedToDrive !== false,
    creadoEn: s?.creadoEn || Date.now(),
  };
}

function generarIdIngresoSeleccionUnico(existentes, idSugerido) {
  const usados = new Set(existentes.map((s) => String(s?.id || '').trim()).filter(Boolean));
  const sugerido = String(idSugerido || '').trim();
  if (sugerido && !usados.has(sugerido)) {
    return sugerido;
  }
  const year = new Date().getFullYear();
  let maxNum = 0;
  for (const s of existentes) {
    const m = String(s?.id || '').match(/^IS-(\d{4})-(\d+)$/i);
    if (m && Number(m[1]) === year) {
      maxNum = Math.max(maxNum, Number(m[2]));
    }
  }
  let nextNum = Math.max(maxNum + 1, existentes.length + 1);
  let candidate = `IS-${year}-${String(nextNum).padStart(3, '0')}`;
  while (usados.has(candidate)) {
    nextNum += 1;
    candidate = `IS-${year}-${String(nextNum).padStart(3, '0')}`;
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
        const cfgCorreos = await resolverCorreosFijosForm('ingresos-seleccion');
        const candNotifItem =
          itemsRetry[0]?.notificado && !normalizarEstadoGeneral(itemsRetry[0]?.notificado)
            ? itemsRetry[0]?.notificado
            : '';
        const rawRetry =
          cfgCorreos.soloFijos && cfgCorreos.correosTexto
            ? cfgCorreos.correosTexto
            : String(body?.correoNotificacion || candNotifItem || cfgCorreos.correosTexto || '').trim();
        const parsedRetry = parsearCorreos(rawRetry);
        if (!parsedRetry.esValido) {
          return res.status(400).json({
            success: false,
            error:
              'Uno o más correos electrónicos de notificación no tienen un formato válido (sepárelos por coma).',
          });
        }
        const correoRetry = parsedRetry.normalizado;
        if (!driveCfg.webhookUrl) {
          return res.status(200).json({
            success: true,
            emailNotification: {
              requested: true,
              sent: false,
              to: correoRetry,
              error: 'No hay URL de webhook de Google Apps Script configurada.',
            },
          });
        }
        try {
          const mailRes = await callAppsScript(driveCfg.webhookUrl, {
            action: 'notificar_ingresos_seleccion',
            correoDestino: correoRetry,
            items: itemsRetry,
          });
          return res.status(200).json({
            success: true,
            emailNotification: {
              requested: true,
              sent: !!mailRes?.emailSent,
              to: mailRes?.to || correoRetry,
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
        const nuevoEstado = String(body?.estado || '').trim();
        if (!idTarget || !ESTADOS_PERMITIDOS_GENERAL.includes(nuevoEstado)) {
          return res.status(400).json({
            success: false,
            error:
              'Debe indicar un Id válido y un estado permitido (Pendiente Aprobación, Aprobado o No Aprobado).',
          });
        }

        let existentes = getIngresosSeleccionStorage();
        let pendingAppsScriptUpdate = false;

        if (driveCfg.webhookUrl) {
          try {
            const sheetData = await callAppsScript(driveCfg.webhookUrl);
            if (sheetData?.supportsIngresosSeleccionEstado === true) {
              const updRes = await callAppsScript(driveCfg.webhookUrl, {
                action: 'actualizar_estado_ingresos_seleccion',
                id: idTarget,
                estado: nuevoEstado,
                actualizadoPor: String(body?.usuarioNombre || body?.usuarioCodigo || '').trim(),
              });
              if (Array.isArray(updRes?.solicitudesIngresosSeleccion)) {
                existentes = updRes.solicitudesIngresosSeleccion.map((r) =>
                  normalizarIngresoSeleccion({ ...r, syncedToDrive: true })
                );
              }
            } else {
              pendingAppsScriptUpdate = true;
            }
          } catch (updErr) {
            pendingAppsScriptUpdate = true;
            console.warn('[ingresos-seleccion] aviso actualizando estado:', updErr?.message || updErr);
          }
        }

        let encontradoLocal = false;
        const actualizadas = existentes.map((r) => {
          if (String(r?.id || '').trim().toUpperCase() === idTarget.toUpperCase()) {
            encontradoLocal = true;
            return normalizarIngresoSeleccion({ ...r, estado: nuevoEstado });
          }
          return normalizarIngresoSeleccion(r);
        });

        if (encontradoLocal) {
          saveIngresosSeleccionStorage(actualizadas);
        }

        return res.status(200).json({
          success: true,
          id: idTarget,
          estado: nuevoEstado,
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
          error: 'Debe seleccionar un producto para registrar en Ingresos Personal.',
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
        const horaEntItem = normalizarHoraEntrega(item?.horaEntrega);
        if (
          !item ||
          !item.codigo ||
          !item.nombre ||
          !SEDES_VALIDAS.has(sedeItem) ||
          !prodItem ||
          !item.fechaEntrega ||
          !horaEntItem
        ) {
          return res.status(400).json({
            success: false,
            error:
              'Faltan campos obligatorios (incluyendo producto, fecha y hora de entrega) para registrar en Ingresos Personal.',
          });
        }
        const permitidos = PRODUCTOS_POR_SEDE[sedeItem];
        if (!permitidos || !permitidos.has(prodItem)) {
          return res.status(400).json({
            success: false,
            error: `El producto "${prodItem}" no corresponde a la sede ${sedeItem}.`,
          });
        }
      }

      let existentes = getIngresosSeleccionStorage();
      let supportsIngresosSeleccion = false;
      let supportsEmailNotification = false;
      let sheetName = '';

      let sheetDataActual = null;

      if (driveCfg.webhookUrl) {
        try {
          const sheetData = await callAppsScript(driveCfg.webhookUrl);
          sheetDataActual = sheetData;
          if (
            sheetData?.supportsIngresosSeleccion === true ||
            Array.isArray(sheetData?.solicitudesIngresosSeleccion)
          ) {
            supportsIngresosSeleccion = true;
            supportsEmailNotification = !!sheetData?.supportsEmailNotification;
            sheetName = String(sheetData?.ingresosSeleccionSheetName || '').trim();
            if (Array.isArray(sheetData.solicitudesIngresosSeleccion)) {
              const deHoja = sheetData.solicitudesIngresosSeleccion.map((r) =>
                normalizarIngresoSeleccion({ ...r, syncedToDrive: true })
              );
              const idsHoja = new Set(deHoja.map((r) => r.id));
              const pendientesLocales = existentes.filter(
                (r) => !idsHoja.has(r.id) && r.syncedToDrive === false
              );
              existentes = [...pendientesLocales, ...deHoja];
              saveIngresosSeleccionStorage(existentes);
            }
          }
        } catch (e) {
          console.warn('[ingresos-seleccion] verificación Apps Script:', e?.message || e);
        }
      }

      const cfgCorreos = await resolverCorreosFijosForm('ingresos-seleccion', sheetDataActual);
      let rawCorreo = '';
      if (cfgCorreos.soloFijos && cfgCorreos.correosTexto) {
        rawCorreo = cfgCorreos.correosTexto;
      } else {
        const inputCorreoRaw = inputCorreoManualRaw || cfgCorreos.correosTexto;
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

      const targetSheetOk =
        supportsIngresosSeleccion && sheetName.toLowerCase() === 'ingresos personal';

      const existentesAcumulados = [...existentes];
      const creadas = [];
      let pendingAppsScriptUpdate = false;

      for (const item of itemsInput) {
        const cantidadNum = Math.max(1, Math.floor(Number(item.cantidad) || 1));
        const idFinal = generarIdIngresoSeleccionUnico(existentesAcumulados, item.id);
        const notificadoFinal =
          rawCorreo || String(item.notificado || 'Registrada').trim() || 'Registrada';
        const estadoFinal = ESTADO_INICIAL_GENERAL;
        const prodFinal = String(item.producto).trim();
        const sedeFinal = String(item.sede || inferirSedePorProducto(prodFinal))
          .trim()
          .toUpperCase();

        const payload = {
          action: 'registrar_ingresos_seleccion',
          hoja: 'Ingresos Personal',
          id: idFinal,
          fechaSolicitud: String(item.fechaSolicitud || '').trim(),
          codigo: String(item.codigo).trim(),
          nombre: String(item.nombre).trim(),
          sede: sedeFinal,
          producto: prodFinal,
          cantidad: cantidadNum,
          motivo: MOTIVO_FIJO_IS,
          semana: String(item.semana || '').match(/(\d+)/)?.[1] || String(item.semana || '').trim(),
          fechaEntrega: String(item.fechaEntrega).trim(),
          horaEntrega: normalizarHoraEntrega(item.horaEntrega),
          observacion: String(item.observacion || '').trim(),
          notificado: notificadoFinal,
          estado: estadoFinal,
        };

        let syncedToDrive = false;
        if (driveCfg.webhookUrl && targetSheetOk) {
          await callAppsScript(driveCfg.webhookUrl, payload);
          syncedToDrive = true;
        } else if (driveCfg.webhookUrl) {
          pendingAppsScriptUpdate = true;
        }

        const finalNueva = normalizarIngresoSeleccion({
          ...payload,
          syncedToDrive,
          creadoEn: Date.now(),
        });

        creadas.push(finalNueva);
        existentesAcumulados.unshift(finalNueva);
      }

      const idsNuevos = new Set(creadas.map((c) => c.id));
      const actualizadas = [...creadas, ...existentes.filter((s) => !idsNuevos.has(s.id))];
      saveIngresosSeleccionStorage(actualizadas);

      const needsAppsScriptUpdate = !targetSheetOk;

      let emailNotification = {
        requested: !!rawCorreo,
        sent: false,
        to: rawCorreo,
        error: '',
        needsAppsScriptUpdate: false,
      };

      if (rawCorreo) {
        if (driveCfg.webhookUrl && targetSheetOk && supportsEmailNotification) {
          try {
            const mailRes = await callAppsScript(driveCfg.webhookUrl, {
              action: 'notificar_ingresos_seleccion',
              correoDestino: rawCorreo,
              items: creadas,
            });
            emailNotification = {
              requested: true,
              sent: !!mailRes?.emailSent,
              to: mailRes?.to || rawCorreo,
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
              error: formatearErrorCorreo(mailErr?.message || mailErr),
              needsAppsScriptUpdate: false,
            };
          }
        } else if (driveCfg.webhookUrl) {
          emailNotification = {
            requested: true,
            sent: false,
            to: rawCorreo,
            error:
              'La versión activa de Google Apps Script aún no incluye la hoja "Ingresos Personal". Actualice el código desde Administración → Google Drive e implemente una Nueva versión.',
            needsAppsScriptUpdate: true,
          };
        } else {
          emailNotification = {
            requested: true,
            sent: false,
            to: rawCorreo,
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
        ingresosSeleccionSheetName: sheetName,
        needsAppsScriptUpdate,
        emailNotification,
      });
    }

    // GET
    const locales = getIngresosSeleccionStorage();
    if (driveCfg.webhookUrl) {
      try {
        const data = await callAppsScript(driveCfg.webhookUrl);
        if (
          data?.supportsIngresosSeleccion === true ||
          Array.isArray(data?.solicitudesIngresosSeleccion)
        ) {
          const sheetName = String(data?.ingresosSeleccionSheetName || '').trim();
          const sheetOk = sheetName.toLowerCase() === 'ingresos personal';
          const deHoja = (data.solicitudesIngresosSeleccion || []).map((r) =>
            normalizarIngresoSeleccion({ ...r, syncedToDrive: true })
          );
          const idsHoja = new Set(deHoja.map((r) => r.id));
          const pendientes = locales.filter((r) => !idsHoja.has(r.id) && r.syncedToDrive === false);
          const combinadas = [...pendientes, ...deHoja];
          saveIngresosSeleccionStorage(combinadas);
          return res.status(200).json({
            success: true,
            solicitudes: combinadas,
            source: 'sheets',
            sheetsSupported: sheetOk,
            supportsEmailNotification: !!data?.supportsEmailNotification,
            ingresosSeleccionSheetName: sheetName,
            needsAppsScriptUpdate: !sheetOk,
          });
        }
      } catch (e) {
        console.warn('[ingresos-seleccion] lectura hoja:', e?.message || e);
      }
    }

    return res.status(200).json({
      success: true,
      solicitudes: locales,
      source: 'local',
      sheetsSupported: false,
      supportsEmailNotification: false,
      ingresosSeleccionSheetName: '',
      needsAppsScriptUpdate: true,
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: err.message || 'Error en Ingresos Personal',
    });
  }
}
