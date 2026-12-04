import {
  getSolicitudesIntExtStorage,
  saveSolicitudesIntExtStorage,
  getDriveConfigStorage,
  getMaestroStorage,
  callAppsScript,
  verificarAutorizacionEditorEstado,
} from '../_lib/storage.js';
import {
  resolverCorreosFijosForm,
  resolverCorreosPorProductoForm,
  resolverDestinatariosDesdeConfig,
  agruparItemsPorCorreoProducto,
} from './correos-autorizados.js';

const PRODUCTOS_PERMITIDOS_INT_EXT = new Set(['Rosa', 'Clavel', 'Alstroemeria', 'Gypso']);
const ESTADO_INICIAL_GENERAL = 'Pendiente Aprobación';
const ESTADOS_PERMITIDOS_GENERAL = ['Pendiente Aprobación', 'Aprobado', 'No Aprobado', 'Cancelado'];
const ENTREGADO_INICIAL_GENERAL = 'En Espera';
const ENTREGADOS_PERMITIDOS_GENERAL = ['En Espera', 'Entregado', 'Cancelado'];

function esDiaDeshabilitadoEspecialesEmpresaBogota(now = new Date()) {
  try {
    const weekday = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Bogota',
      weekday: 'short',
    }).format(now);
    return weekday === 'Fri' || weekday === 'Sat' || weekday === 'Sun';
  } catch {
    const day = now.getDay();
    return day === 5 || day === 6 || day === 0;
  }
}

function normalizarTextoComp(raw) {
  return String(raw || '')
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function esCargoAdministrador(cargoRaw) {
  const cargo = normalizarTextoComp(cargoRaw);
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

function normalizarEstadoGeneral(estadoRaw) {
  const comp = normalizarTextoComp(estadoRaw);
  if (comp === 'APROBADO' || comp === 'APROBADA') return 'Aprobado';
  if (comp === 'NO APROBADO' || comp === 'NO APROBADA') return 'No Aprobado';
  if (comp === 'CANCELADO' || comp === 'CANCELADA') return 'Cancelado';
  if (comp === 'PENDIENTE APROBACION') return 'Pendiente Aprobación';
  return null;
}

function normalizarEntregadoGeneral(raw) {
  const comp = normalizarTextoComp(raw);
  if (comp === 'SI' || comp === 'ENTREGADO' || comp === 'ENTREGADA') return 'Entregado';
  if (comp === 'CANCELADO' || comp === 'CANCELADA') return 'Cancelado';
  return ENTREGADO_INICIAL_GENERAL;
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

function inferirSedePorProducto(producto) {
  const p = String(producto || '').trim().toLowerCase();
  if (p.includes('gypso')) return 'MG, HA';
  if (p === 'alstroemeria') return 'HA';
  if (p === 'clavel') return 'SC';
  if (p.includes('rosa') || p === 'bouquet') return 'MG';
  return '';
}

function parseCantidadAprobada(raw) {
  if (raw === undefined || raw === null || raw === '') return undefined;
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) return undefined;
  return Math.floor(num);
}

function normalizarIntExt(s) {
  const cantidadNum = Number(s?.cantidad);
  const cantidadAprobada = parseCantidadAprobada(s?.cantidadAprobada);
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
    area: String(s?.area || '').trim(),
    producto: prod,
    cantidad: cantidadNum && !Number.isNaN(cantidadNum) && cantidadNum > 0 ? cantidadNum : 1,
    ...(cantidadAprobada !== undefined ? { cantidadAprobada } : {}),
    motivo: String(s?.motivo || '').trim(),
    semana: semanaStr,
    fechaEntrega: String(s?.fechaEntrega || '').trim(),
    horaEntrega: normalizarHoraEntrega(s?.horaEntrega),
    observacion: String(s?.observacion || '').trim(),
    correoConfirmacion: String(s?.correoConfirmacion || '').trim(),
    notificado: notificadoVal,
    estado: estadoVal,
    entregado: normalizarEntregadoGeneral(s?.entregado),
    syncedToDrive: s?.syncedToDrive !== false,
    creadoEn: s?.creadoEn || Date.now(),
  };
}

function generarIdIntExtUnico(existentes, idSugerido) {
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
    const m = String(s?.id || '').match(/^(?:SIE|SE)-(\d{4})-(\d+)$/i);
    if (m && Number(m[1]) === year) {
      maxNum = Math.max(maxNum, Number(m[2]));
    }
  }
  let nextNum = Math.max(maxNum + 1, existentes.length + 1);
  let candidate = `SIE-${year}-${String(nextNum).padStart(3, '0')}`;
  while (usados.has(candidate)) {
    nextNum += 1;
    candidate = `SIE-${year}-${String(nextNum).padStart(3, '0')}`;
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
    return 'Falta autorizar el envío de correos (MailApp) en Google Apps Script. En Google Sheets abra Extensiones → Apps Script, seleccione la función autorizarEnvioCorreos (o doGet), haga clic en ▶ Ejecutar → Revisar permisos → Permitir, y luego implemente una Nueva versión.';
  }
  return txt;
}

export default async function handler(req, res) {
  try {
    const driveCfg = getDriveConfigStorage();

    if (req.method === 'POST') {
      const body = req.body;

      // Reintento de envío de correo para solicitudes ya registradas (sin duplicar filas)
      if (body?.action === 'notificar') {
        const itemsRetry = Array.isArray(body?.items) ? body.items : [];
        const cfgRetry = await resolverCorreosFijosForm('int-ext');
        const candNotifItem =
          itemsRetry[0]?.notificado && !normalizarEstadoGeneral(itemsRetry[0]?.notificado)
            ? itemsRetry[0]?.notificado
            : '';
        const manualRetryRaw = String(body?.correoNotificacion || candNotifItem || '').trim();
        let fallbackManual = '';
        if (!cfgRetry.soloFijos && manualRetryRaw) {
          const parsedRetry = parsearCorreos(manualRetryRaw);
          if (!parsedRetry.esValido) {
            return res.status(400).json({
              success: false,
              error:
                'Uno o más correos electrónicos de notificación no tienen un formato válido (sepárelos por coma).',
            });
          }
          fallbackManual = parsedRetry.normalizado;
        }
        const gruposRetry = agruparItemsPorCorreoProducto(
          itemsRetry,
          cfgRetry,
          fallbackManual
        ).filter((g) => Boolean(g.to));
        if (gruposRetry.length === 0) {
          return res.status(400).json({
            success: false,
            error:
              'Uno o más correos electrónicos de notificación no tienen un formato válido (sepárelos por coma).',
          });
        }
        const correoRetry = Array.from(
          new Set(gruposRetry.flatMap((g) => g.to.split(',').map((c) => c.trim()).filter(Boolean)))
        ).join(', ');
        const ccRetry = Array.from(
          new Set(gruposRetry.flatMap((g) => (g.cc || '').split(',').map((c) => c.trim()).filter(Boolean)))
        ).join(', ');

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
          let enviadosOk = 0;
          const erroresEnvio = [];
          let senderEmail = '';
          let quotaRemaining;
          for (const g of gruposRetry) {
            const mailRes = await callAppsScript(driveCfg.webhookUrl, {
              action: 'notificar_int_ext',
              correoDestino: g.to,
              cc: g.cc,
              items: g.items,
            });
            if (mailRes?.senderEmail && !senderEmail) senderEmail = mailRes.senderEmail;
            if (typeof mailRes?.quotaRemaining === 'number') quotaRemaining = mailRes.quotaRemaining;
            if (mailRes?.emailSent) {
              enviadosOk += 1;
            } else {
              erroresEnvio.push(
                formatearErrorCorreo(
                  mailRes?.emailError ||
                    mailRes?.message ||
                    'No se recibió confirmación del envío de correo desde Apps Script.'
                )
              );
            }
          }
          return res.status(200).json({
            success: true,
            emailNotification: {
              requested: true,
              sent: enviadosOk > 0 && erroresEnvio.length === 0,
              to: correoRetry,
              cc: ccRetry,
              senderEmail,
              quotaRemaining,
              error: erroresEnvio.join(' | '),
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

        const nuevoEntregado = String(body?.entregado ?? '').trim();
        const hasEntregado = nuevoEntregado !== '';
        if (hasEntregado && !ENTREGADOS_PERMITIDOS_GENERAL.includes(nuevoEntregado)) {
          return res.status(400).json({
            success: false,
            error:
              'Valor de Entregado no permitido. Use En Espera, Entregado o Cancelado.',
          });
        }

        const hasCantidadAprobada =
          body?.cantidadAprobada !== undefined &&
          body?.cantidadAprobada !== null &&
          body?.cantidadAprobada !== '';
        const cantidadAprobadaParsed = parseCantidadAprobada(body?.cantidadAprobada);
        if (hasCantidadAprobada && cantidadAprobadaParsed === undefined) {
          return res.status(400).json({
            success: false,
            error: 'La Cantidad Aprobada debe ser un número entero mayor o igual a 0.',
          });
        }

        if (!idTarget || (!hasEstado && !hasEntregado && !hasCantidadAprobada)) {
          return res.status(400).json({
            success: false,
            error: 'Debe indicar un Id válido y al menos un campo a actualizar.',
          });
        }

        const deberiaNotificar =
          hasEstado &&
          (nuevoEstado === 'Aprobado' || nuevoEstado === 'No Aprobado') &&
          body?.notificarCorreo !== false;

        let existentes = getSolicitudesIntExtStorage();
        let pendingAppsScriptUpdate = false;
        let emailNotification = null;

        if (driveCfg.webhookUrl) {
          try {
            const sheetData = await callAppsScript(driveCfg.webhookUrl);
            if (sheetData?.supportsIntExtEstado === true) {
              const listaSheetIe = Array.isArray(sheetData?.solicitudesIntExt)
                ? sheetData.solicitudesIntExt
                : existentes;
              const itemTargetIe = listaSheetIe.find(
                (r) => String(r?.id || '').trim().toUpperCase() === idTarget.toUpperCase()
              );
              const destResp = await resolverCorreosPorProductoForm(
                'int-ext',
                itemTargetIe?.producto || '',
                sheetData
              );
              const correoCcResp = Array.from(
                new Set(
                  [...destResp.to, ...destResp.cc].map((c) => c.trim()).filter(Boolean)
                )
              ).join(', ');
              const updRes = await callAppsScript(driveCfg.webhookUrl, {
                action: 'actualizar_estado_int_ext',
                id: idTarget,
                ...(hasEstado ? { estado: nuevoEstado } : {}),
                ...(hasEntregado ? { entregado: nuevoEntregado } : {}),
                ...(cantidadAprobadaParsed !== undefined ? { cantidadAprobada: cantidadAprobadaParsed } : {}),
                actualizadoPor: String(body?.usuarioNombre || body?.usuarioCodigo || '').trim(),
                notificarCorreo: deberiaNotificar,
                cc: correoCcResp,
                replyTo: destResp.to[0] || correoCcResp.split(',')[0]?.trim() || '',
              });
              if (Array.isArray(updRes?.solicitudesIntExt)) {
                existentes = updRes.solicitudesIntExt.map((r) =>
                  normalizarIntExt({ ...r, syncedToDrive: true })
                );
              }
              if (updRes?.emailResult) {
                emailNotification = updRes.emailResult;
              }
              if (
                (hasCantidadAprobada || deberiaNotificar) &&
                sheetData?.supportsCantidadAprobadaEstado !== true
              ) {
                pendingAppsScriptUpdate = true;
              }
              if (hasEntregado && sheetData?.supportsEntregadoConsolidado !== true) {
                pendingAppsScriptUpdate = true;
              }
            } else {
              pendingAppsScriptUpdate = true;
            }
          } catch (updErr) {
            pendingAppsScriptUpdate = true;
            console.warn('[solicitudes-int-ext] aviso actualizando estado:', updErr?.message || updErr);
          }
        }

        let encontradoLocal = false;
        let itemActualizado = null;
        const actualizadas = existentes.map((r) => {
          if (String(r?.id || '').trim().toUpperCase() === idTarget.toUpperCase()) {
            encontradoLocal = true;
            itemActualizado = normalizarIntExt({
              ...r,
              ...(hasEstado ? { estado: nuevoEstado } : {}),
              ...(hasEntregado ? { entregado: nuevoEntregado } : {}),
              ...(cantidadAprobadaParsed !== undefined ? { cantidadAprobada: cantidadAprobadaParsed } : {}),
            });
            return itemActualizado;
          }
          return normalizarIntExt(r);
        });

        if (encontradoLocal) {
          saveSolicitudesIntExtStorage(actualizadas);
        }

        if (deberiaNotificar && !emailNotification && driveCfg.webhookUrl && pendingAppsScriptUpdate && itemActualizado && EMAIL_REGEX.test(String(itemActualizado.correoConfirmacion || '').trim())) {
          emailNotification = {
            requested: true,
            sent: false,
            to: itemActualizado.correoConfirmacion,
            error:
              'Actualice el código de Google Apps Script desde Administración → Google Drive (Nueva versión) para enviar respuestas automáticas y guardar Cantidad Aprobada en Sheets.',
            needsAppsScriptUpdate: true,
          };
        }

        return res.status(200).json({
          success: true,
          id: idTarget,
          estado: hasEstado ? nuevoEstado : itemActualizado?.estado,
          entregado: hasEntregado ? nuevoEntregado : itemActualizado?.entregado,
          ...(cantidadAprobadaParsed !== undefined ? { cantidadAprobada: cantidadAprobadaParsed } : {}),
          solicitudes: actualizadas,
          pendingAppsScriptUpdate,
          emailNotification,
        });
      }

      // Enviar correo de respuesta al solicitante según el estado actual (Aprobado / No Aprobado)
      if (body?.action === 'notificar_respuesta') {
        if (!verificarAutorizacionEditorEstado(body?.usuarioCodigo, body?.usuarioCargo)) {
          return res.status(403).json({
            success: false,
            error:
              'Solo administradores y ANALISTA GESTIÓN HUMANA están autorizados para enviar la respuesta de estado.',
          });
        }

        const itemResp = body?.item || {};
        const correoResp = String(itemResp?.correoConfirmacion || '').trim();
        if (!EMAIL_REGEX.test(correoResp)) {
          return res.status(400).json({
            success: false,
            error: 'La solicitud no tiene un Correo de confirmación válido.',
          });
        }

        if (!driveCfg.webhookUrl) {
          return res.status(200).json({
            success: true,
            emailNotification: {
              requested: true,
              sent: false,
              to: correoResp,
              error: 'No hay URL de webhook de Google Apps Script configurada.',
            },
          });
        }

        try {
          const sheetData = await callAppsScript(driveCfg.webhookUrl);
          if (sheetData?.supportsCantidadAprobadaEstado !== true) {
            return res.status(200).json({
              success: true,
              pendingAppsScriptUpdate: true,
              emailNotification: {
                requested: true,
                sent: false,
                to: correoResp,
                error:
                  'Actualice el código de Google Apps Script desde Administración → Google Drive (Nueva versión) para enviar respuestas desde el sistema.',
              },
            });
          }

          const destResp = await resolverCorreosPorProductoForm(
            'int-ext',
            itemResp?.producto || '',
            sheetData
          );
          const correoCcResp = Array.from(
            new Set([...destResp.to, ...destResp.cc].map((c) => c.trim()).filter(Boolean))
          ).join(', ');
          const mailRes = await callAppsScript(driveCfg.webhookUrl, {
            action: 'notificar_respuesta_int_ext',
            item: itemResp,
            cc: correoCcResp,
            replyTo: destResp.to[0] || correoCcResp.split(',')[0]?.trim() || '',
          });
          return res.status(200).json({
            success: true,
            emailNotification: {
              requested: true,
              sent: !!mailRes?.emailSent,
              to: mailRes?.to || correoResp,
              senderEmail: mailRes?.senderEmail || '',
              error: mailRes?.emailSent
                ? ''
                : formatearErrorCorreo(
                    mailRes?.emailError ||
                      mailRes?.message ||
                      'No se pudo enviar el correo de respuesta.'
                  ),
            },
          });
        } catch (errResp) {
          return res.status(200).json({
            success: true,
            emailNotification: {
              requested: true,
              sent: false,
              to: correoResp,
              error: formatearErrorCorreo(errResp?.message || errResp),
            },
          });
        }
      }

      const itemsInput = Array.isArray(body?.items)
        ? body.items
        : Array.isArray(body)
        ? body
        : [body];

      const codigoSolicitante = String(body?.usuarioCodigo || itemsInput[0]?.codigo || '').trim();
      const cargoSolicitante = String(body?.usuarioCargo || '').trim();
      const esAdminAutorizado = verificarEsAdministrador(codigoSolicitante, cargoSolicitante);

      if (esDiaDeshabilitadoEspecialesEmpresaBogota() && !esAdminAutorizado) {
        return res.status(403).json({
          success: false,
          error:
            'El formulario de Solicitud Empresa está deshabilitado los días viernes, sábado y domingo.',
        });
      }

      if (itemsInput.length === 0) {
        return res.status(400).json({
          success: false,
          error: 'Debe seleccionar al menos un producto y motivo para registrar en Solicitud Empresa.',
        });
      }

      const candidatoEstado = String(
        itemsInput[0]?.notificado && !normalizarEstadoGeneral(itemsInput[0]?.notificado)
          ? itemsInput[0]?.notificado
          : ''
      ).trim();
      const parsedEstado = parsearCorreos(candidatoEstado);
      const inputCorreoManualRaw = String(
        body?.correoNotificacion || (parsedEstado.esValido ? parsedEstado.normalizado : '')
      ).trim();

      for (const item of itemsInput) {
        const cantCheck = Number(item?.cantidad);
        if (
          !item ||
          !item.codigo ||
          !item.nombre ||
          !item.producto ||
          !item.motivo ||
          !item.fechaEntrega ||
          !normalizarHoraEntrega(item.horaEntrega) ||
          !Number.isFinite(cantCheck) ||
          cantCheck < 1
        ) {
          return res.status(400).json({
            success: false,
            error: 'Faltan campos obligatorios (producto, motivo, cantidad, fecha y hora de entrega) en una de las solicitudes.',
          });
        }
        if (!PRODUCTOS_PERMITIDOS_INT_EXT.has(String(item.producto).trim())) {
          return res.status(400).json({
            success: false,
            error:
              'Producto no permitido en Solicitud Empresa. Seleccione Rosa, Clavel, Alstroemeria o Gypso.',
          });
        }
        const correoConfirmacionVal = String(item.correoConfirmacion || '').trim();
        if (!correoConfirmacionVal) {
          return res.status(400).json({
            success: false,
            error: 'Ingrese un Correo de confirmación para recibir la respuesta de Solicitud.',
          });
        }
        if (!EMAIL_REGEX.test(correoConfirmacionVal)) {
          return res.status(400).json({
            success: false,
            error: 'Ingrese un Correo de confirmación válido.',
          });
        }
      }

      let existentes = getSolicitudesIntExtStorage();
      let sheetsSupported = false;
      let supportsEmailNotification = false;
      let intExtSheetName = '';

      let sheetDataActual = null;

      if (driveCfg.webhookUrl) {
        try {
          const sheetData = await callAppsScript(driveCfg.webhookUrl);
          sheetDataActual = sheetData;
          if (sheetData?.supportsIntExt === true || Array.isArray(sheetData?.solicitudesIntExt)) {
            sheetsSupported = true;
            supportsEmailNotification = !!sheetData?.supportsEmailNotification;
            intExtSheetName = String(sheetData?.intExtSheetName || '').trim();
            if (Array.isArray(sheetData.solicitudesIntExt)) {
              const deHoja = sheetData.solicitudesIntExt.map((r) =>
                normalizarIntExt({ ...r, syncedToDrive: true })
              );
              const idsHoja = new Set(deHoja.map((r) => r.id));
              const pendientesLocales = existentes.filter((r) => !idsHoja.has(r.id) && r.syncedToDrive === false);
              existentes = [...pendientesLocales, ...deHoja];
              saveSolicitudesIntExtStorage(existentes);
            }
          }
        } catch (e) {
          console.warn('[solicitudes-int-ext] verificación Apps Script:', e?.message || e);
        }
      }

      const cfgCorreos = await resolverCorreosFijosForm('int-ext', sheetDataActual);

      let rawCorreoFallback = '';
      if (!cfgCorreos.soloFijos && inputCorreoManualRaw) {
        const parsedCorreo = parsearCorreos(inputCorreoManualRaw);
        if (!parsedCorreo.esValido) {
          return res.status(400).json({
            success: false,
            error:
              'Uno o más correos electrónicos de notificación no tienen un formato válido (sepárelos por coma).',
          });
        }
        rawCorreoFallback = parsedCorreo.normalizado;
      }

      const VALID_INT_EXT_SHEET_NAMES = new Set(['especiales empresa', 'solicitud empresa']);
      const targetSheetIsEspeciales =
        sheetsSupported && VALID_INT_EXT_SHEET_NAMES.has(intExtSheetName.toLowerCase());

      const existentesAcumulados = [...existentes];
      const creadas = [];
      let pendingAppsScriptUpdate = false;

      for (const item of itemsInput) {
        const cantidadNum = Math.max(1, Math.floor(Number(item.cantidad) || 1));
        const idFinal = generarIdIntExtUnico(existentesAcumulados, item.id);
        const destItem = resolverDestinatariosDesdeConfig(cfgCorreos, item.producto);
        const notificadoItem =
          (cfgCorreos.soloFijos && destItem.toTexto) ||
          rawCorreoFallback ||
          destItem.toTexto ||
          String(item.notificado || 'Registrada').trim() ||
          'Registrada';
        const estadoFinal = ESTADO_INICIAL_GENERAL;

        const payload = {
          action: 'registrar_int_ext',
          hoja: 'Especiales Empresa',
          id: idFinal,
          fechaSolicitud: String(item.fechaSolicitud || '').trim(),
          codigo: String(item.codigo).trim(),
          nombre: String(item.nombre).trim(),
          sede: inferirSedePorProducto(item.producto) || String(item.sede || '').trim().toUpperCase(),
          producto: String(item.producto).trim(),
          cantidad: cantidadNum,
          motivo: String(item.motivo).trim(),
          semana: String(item.semana || '').match(/(\d+)/)?.[1] || String(item.semana || '').trim(),
          fechaEntrega: String(item.fechaEntrega).trim(),
          horaEntrega: normalizarHoraEntrega(item.horaEntrega),
          observacion: String(item.observacion || '').trim(),
          correoConfirmacion: String(item.correoConfirmacion || '').trim(),
          notificado: notificadoItem,
          estado: estadoFinal,
          entregado: ENTREGADO_INICIAL_GENERAL,
        };

        let syncedToDrive = false;

        if (driveCfg.webhookUrl && targetSheetIsEspeciales) {
          await callAppsScript(driveCfg.webhookUrl, payload);
          syncedToDrive = true;
        } else if (driveCfg.webhookUrl) {
          // Evitamos enviar POST a una versión anterior del Apps Script que recrearía la hoja "Solicitud Extra"
          pendingAppsScriptUpdate = true;
        }

        const finalNueva = normalizarIntExt({
          ...payload,
          syncedToDrive,
          creadoEn: Date.now(),
        });

        creadas.push(finalNueva);
        existentesAcumulados.unshift(finalNueva);
      }

      const idsNuevos = new Set(creadas.map((c) => c.id));
      const actualizadas = [...creadas, ...existentes.filter((s) => !idsNuevos.has(s.id))];
      saveSolicitudesIntExtStorage(actualizadas);

      const needsAppsScriptSheetUpdate =
        sheetsSupported && !VALID_INT_EXT_SHEET_NAMES.has(intExtSheetName.toLowerCase());

      // Agrupar notificaciones por destinatario (Para / CC) según el producto
      const gruposEnvio = agruparItemsPorCorreoProducto(
        creadas,
        cfgCorreos,
        rawCorreoFallback
      ).filter((g) => Boolean(g.to));

      const toTodosTexto = Array.from(
        new Set(gruposEnvio.flatMap((g) => g.to.split(',').map((c) => c.trim()).filter(Boolean)))
      ).join(', ');
      const ccTodosTexto = Array.from(
        new Set(gruposEnvio.flatMap((g) => (g.cc || '').split(',').map((c) => c.trim()).filter(Boolean)))
      ).join(', ');

      let emailNotification = {
        requested: gruposEnvio.length > 0,
        sent: false,
        to: toTodosTexto,
        cc: ccTodosTexto,
        error: '',
        needsAppsScriptUpdate: false,
      };

      if (gruposEnvio.length > 0) {
        if (driveCfg.webhookUrl && targetSheetIsEspeciales && supportsEmailNotification) {
          let enviadosOk = 0;
          const erroresEnvio = [];
          let senderEmail = '';
          let quotaRemaining;
          const toEnviados = [];
          const ccEnviados = [];

          for (const grupo of gruposEnvio) {
            try {
              const mailRes = await callAppsScript(driveCfg.webhookUrl, {
                action: 'notificar_int_ext',
                correoDestino: grupo.to,
                cc: grupo.cc,
                items: grupo.items,
              });
              if (mailRes?.senderEmail && !senderEmail) senderEmail = mailRes.senderEmail;
              if (typeof mailRes?.quotaRemaining === 'number') quotaRemaining = mailRes.quotaRemaining;
              if (mailRes?.emailSent) {
                enviadosOk += 1;
                if (mailRes?.to || grupo.to) toEnviados.push(mailRes?.to || grupo.to);
                if (mailRes?.cc || grupo.cc) ccEnviados.push(mailRes?.cc || grupo.cc);
              } else {
                erroresEnvio.push(
                  formatearErrorCorreo(
                    mailRes?.emailError ||
                      mailRes?.message ||
                      'No se recibió confirmación del envío de correo desde Apps Script.'
                  )
                );
              }
            } catch (mailErr) {
              erroresEnvio.push(formatearErrorCorreo(mailErr?.message || mailErr));
            }
          }

          emailNotification = {
            requested: true,
            sent: enviadosOk > 0 && erroresEnvio.length === 0,
            to: Array.from(new Set(toEnviados.join(', ').split(',').map((c) => c.trim()).filter(Boolean))).join(', ') || toTodosTexto,
            cc: Array.from(new Set(ccEnviados.join(', ').split(',').map((c) => c.trim()).filter(Boolean))).join(', ') || ccTodosTexto,
            senderEmail,
            quotaRemaining,
            error: erroresEnvio.join(' | '),
            needsAppsScriptUpdate: false,
          };
        } else if (driveCfg.webhookUrl) {
          emailNotification = {
            requested: true,
            sent: false,
            to: toTodosTexto,
            cc: ccTodosTexto,
            error:
              'La versión activa de Google Apps Script aún no incluye el envío de correos (MailApp). Actualice el código desde Administración → Google Drive e implemente una Nueva versión.',
            needsAppsScriptUpdate: true,
          };
        } else {
          emailNotification = {
            requested: true,
            sent: false,
            to: toTodosTexto,
            cc: ccTodosTexto,
            error: 'No hay URL de webhook de Google Apps Script configurada para enviar el correo.',
            needsAppsScriptUpdate: false,
          };
        }
      }

      return res.status(200).json({
        success: true,
        solicitud: creadas[0],
        solicitudes: creadas,
        pendingAppsScriptUpdate,
        sheetsSupported,
        supportsEmailNotification,
        intExtSheetName,
        needsAppsScriptSheetUpdate,
        emailNotification,
      });
    }

    // GET
    const locales = getSolicitudesIntExtStorage();
    if (driveCfg.webhookUrl) {
      try {
        const data = await callAppsScript(driveCfg.webhookUrl);
        if (data?.supportsIntExt === true || Array.isArray(data?.solicitudesIntExt)) {
          const intExtSheetName = String(data?.intExtSheetName || '').trim();
          const VALID_INT_EXT_SHEET_NAMES = new Set(['especiales empresa', 'solicitud empresa']);
          const needsAppsScriptSheetUpdate = !VALID_INT_EXT_SHEET_NAMES.has(intExtSheetName.toLowerCase());
          const supportsEmailNotification = !!data?.supportsEmailNotification;
          const deHoja = (data.solicitudesIntExt || []).map((r) =>
            normalizarIntExt({ ...r, syncedToDrive: true })
          );
          const idsHoja = new Set(deHoja.map((r) => r.id));
          const pendientes = locales.filter((r) => !idsHoja.has(r.id) && r.syncedToDrive === false);
          const combinadas = [...pendientes, ...deHoja];
          saveSolicitudesIntExtStorage(combinadas);
          return res.status(200).json({
            success: true,
            solicitudes: combinadas,
            source: 'sheets',
            sheetsSupported: true,
            supportsEmailNotification,
            intExtSheetName,
            needsAppsScriptSheetUpdate,
          });
        }
      } catch (e) {
        console.warn('[solicitudes-int-ext] lectura hoja:', e?.message || e);
      }
    }

    return res.status(200).json({
      success: true,
      solicitudes: locales,
      source: 'local',
      sheetsSupported: false,
      supportsEmailNotification: false,
      intExtSheetName: '',
      needsAppsScriptSheetUpdate: false,
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: err.message || 'Error en Solicitud Empresa',
    });
  }
}
