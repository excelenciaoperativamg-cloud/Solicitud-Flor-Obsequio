import {
  getEspecialesPersonalStorage,
  saveEspecialesPersonalStorage,
  saveCartaLocalFile,
  readCartaLocalFile,
  getDriveConfigStorage,
  callAppsScript,
  verificarAutorizacionEditorEstado,
} from '../_lib/storage.js';
import {
  agruparItemsPorCorreoProducto,
  resolverCorreosFijosForm,
  resolverCorreosPorProductoForm,
  resolverDestinatariosDesdeConfig,
} from './correos-autorizados.js';

const CORREO_NOTIFICADO_FIJO_EP = 'angela.garcia@mg-consultores.com';
const ESTADO_INICIAL_EP = 'Pendiente Aprobación';
const ESTADOS_PERMITIDOS_EP = ['Pendiente Aprobación', 'Aprobado', 'No Aprobado', 'Cancelado'];
const ENTREGADO_INICIAL_EP = 'En Espera';
const ENTREGADOS_PERMITIDOS_EP = ['En Espera', 'Entregado', 'Cancelado'];

const MAX_SOLICITUDES_POR_ANO_EP = 2;
const MAX_RAMOS_POR_PRODUCTO_EP = 10;

function normalizarTextoComp(raw) {
  return String(raw || '')
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizarDigitosComp(raw) {
  return String(raw || '').replace(/\D/g, '');
}

function limpiarPalabraSede(raw) {
  return String(raw || '')
    .replace(/\bsede\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function esEstadoPendienteAprobacion(estado) {
  return normalizarTextoComp(estado) === 'PENDIENTE APROBACION';
}

function esEstadoNoAprobado(estado) {
  return normalizarTextoComp(estado) === 'NO APROBADO';
}

function esEstadoCancelado(estado) {
  const c = normalizarTextoComp(estado);
  return c === 'CANCELADO' || c === 'CANCELADA';
}

function normalizarEntregadoEP(raw) {
  const comp = normalizarTextoComp(raw);
  if (comp === 'SI' || comp === 'ENTREGADO' || comp === 'ENTREGADA') return 'Entregado';
  if (comp === 'CANCELADO' || comp === 'CANCELADA') return 'Cancelado';
  return ENTREGADO_INICIAL_EP;
}

function obtenerAnoSolicitudEP(s) {
  const fSol = String(s?.fechaSolicitud || '').trim();
  if (/^\d{4}/.test(fSol)) return fSol.slice(0, 4);
  const fEnt = String(s?.fechaEntrega || '').trim();
  if (/^\d{4}/.test(fEnt)) return fEnt.slice(0, 4);
  if (s?.creadoEn && Number.isFinite(Number(s.creadoEn))) {
    return String(new Date(Number(s.creadoEn)).getFullYear());
  }
  return String(new Date().getFullYear());
}

function claveOcasionSolicitudEP(s) {
  const fSol = String(s?.fechaSolicitud || '').trim();
  const fEnt = String(s?.fechaEntrega || '').trim();
  const mot = normalizarTextoComp(s?.motivo);
  const corr = String(s?.correoConfirmacion || '').trim().toLowerCase();
  const compuesto = [fSol, fEnt, mot, corr].join('|');
  return compuesto.replace(/\|/g, '') ? compuesto : String(s?.id || Math.random());
}

function esSolicitudDelUsuario(solicitud, usuarioNombre, cedula) {
  const cedSol = normalizarDigitosComp(solicitud?.cedula);
  const cedUser = normalizarDigitosComp(cedula);
  if (cedSol && cedUser && cedSol === cedUser) return true;

  const nomUser = normalizarTextoComp(usuarioNombre);
  if (!nomUser) return false;
  const usuSol = normalizarTextoComp(solicitud?.usuario);
  const nomSol = normalizarTextoComp(solicitud?.nombre);
  return (usuSol && usuSol === nomUser) || (nomSol && nomSol === nomUser);
}

function parseCantidadAprobada(raw) {
  if (raw === undefined || raw === null || raw === '') return undefined;
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) return undefined;
  return Math.floor(num);
}

function normalizarEspecialPersonal(s) {
  const cantidadNum = Number(s?.cantidad);
  const cantidadAprobada = parseCantidadAprobada(s?.cantidadAprobada);
  const semanaStr = String(s?.semana || '').match(/(\d+)/)?.[1] || String(s?.semana || '').trim();
  const correoConfirmacionVal = String(s?.correoConfirmacion || '').trim();
  const notificadoVal = String(s?.notificado || '').trim();
  const estadoVal = String(s?.estado || ESTADO_INICIAL_EP).trim() || ESTADO_INICIAL_EP;
  return {
    id: String(s?.id || '').trim(),
    fechaSolicitud: String(s?.fechaSolicitud || s?.fecha || '').trim(),
    usuario: String(s?.usuario || '').trim(),
    cedula: String(s?.cedula || '').trim(),
    nombre: String(s?.nombre || '').trim(),
    sede: String(s?.sede || '').trim(),
    producto: String(s?.producto || '').trim(),
    color: String(s?.color || '').trim(),
    cantidad: cantidadNum && !Number.isNaN(cantidadNum) && cantidadNum > 0 ? cantidadNum : 1,
    ...(cantidadAprobada !== undefined ? { cantidadAprobada } : {}),
    motivo: String(s?.motivo || '').trim(),
    semana: semanaStr,
    fechaEntrega: String(s?.fechaEntrega || '').trim(),
    correoConfirmacion: correoConfirmacionVal,
    observacion: String(s?.observacion || '').trim(),
    fotoCarta: String(s?.fotoCarta || '').trim(),
    notificado: notificadoVal || CORREO_NOTIFICADO_FIJO_EP,
    estado: estadoVal,
    entregado: esEstadoCancelado(estadoVal)
      ? 'Cancelado'
      : normalizarEntregadoEP(s?.entregado),
    syncedToDrive: s?.syncedToDrive !== false,
    creadoEn: s?.creadoEn || Date.now(),
  };
}

function generarIdEspecialPersonalUnico(existentes, idSugerido) {
  const usados = new Set(existentes.map((s) => String(s?.id || '').trim()).filter(Boolean));
  const sugerido = String(idSugerido || '').trim();
  if (sugerido && !usados.has(sugerido)) return sugerido;

  const year = new Date().getFullYear();
  let maxNum = 0;
  for (const s of existentes) {
    const m = String(s?.id || '').match(/^SEP-(\d{4})-(\d+)$/i);
    if (m && Number(m[1]) === year) {
      maxNum = Math.max(maxNum, Number(m[2]));
    }
  }
  let nextNum = Math.max(maxNum + 1, existentes.length + 1);
  let candidate = `SEP-${year}-${String(nextNum).padStart(3, '0')}`;
  while (usados.has(candidate)) {
    nextNum += 1;
    candidate = `SEP-${year}-${String(nextNum).padStart(3, '0')}`;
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
    return 'Falta autorizar los permisos en Google Apps Script. En Google Sheets abra Extensiones → Apps Script, seleccione la función autorizarEnvioCorreos, haga clic en ▶ Ejecutar → Revisar permisos → Permitir, y luego implemente una Nueva versión.';
  }
  return txt;
}

function mimeDesdeNombre(filename) {
  const lower = String(filename || '').toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.pdf')) return 'application/pdf';
  return 'image/jpeg';
}

function extensionDesdeMime(mime) {
  const m = String(mime || '').toLowerCase();
  if (m.includes('png')) return 'png';
  if (m.includes('webp')) return 'webp';
  if (m.includes('pdf')) return 'pdf';
  return 'jpg';
}

export default async function handler(req, res) {
  try {
    // Servir carta guardada localmente (/api/especiales-personal/carta/:file o ?carta=...)
    const cartaParam = req.params?.file || req.query?.carta;
    if (req.method === 'GET' && cartaParam) {
      const buf = readCartaLocalFile(cartaParam);
      if (!buf) {
        return res.status(404).json({ success: false, error: 'Carta no encontrada' });
      }
      res.setHeader('Content-Type', mimeDesdeNombre(cartaParam));
      res.setHeader('Cache-Control', 'public, max-age=86400');
      return res.status(200).send(buf);
    }

    const driveCfg = getDriveConfigStorage();

    if (req.method === 'POST') {
      const body = req.body;

      // Reintento de correo sin duplicar filas en Sheets
      if (body?.action === 'notificar') {
        const itemsRetry = Array.isArray(body?.items) ? body.items : [];
        const correoConfRetry = String(
          itemsRetry[0]?.correoConfirmacion || body?.correoConfirmacion || ''
        ).trim();
        const cfgCorreosEp = await resolverCorreosFijosForm('especiales-personal');
        const candRetry = String(
          body?.correoNotificacion || itemsRetry[0]?.notificado || ''
        ).trim();
        const parsedRetryCand = candRetry ? parsearCorreos(candRetry) : null;
        const fallbackRetry =
          parsedRetryCand && parsedRetryCand.esValido
            ? parsedRetryCand.normalizado
            : CORREO_NOTIFICADO_FIJO_EP;
        const gruposRetry = agruparItemsPorCorreoProducto(
          itemsRetry,
          cfgCorreosEp,
          fallbackRetry
        ).filter((g) => g.to);
        const toSummary = Array.from(
          new Set(
            gruposRetry
              .flatMap((g) => parsearCorreos(g.to).correos)
              .filter(Boolean)
          )
        ).join(', ') || fallbackRetry;
        const ccSummary = Array.from(
          new Set(
            gruposRetry
              .flatMap((g) => parsearCorreos(g.cc).correos)
              .filter(Boolean)
          )
        ).join(', ');

        if (!driveCfg.webhookUrl) {
          return res.status(200).json({
            success: true,
            emailNotification: {
              requested: true,
              sent: false,
              to: toSummary,
              cc: ccSummary,
              error: 'No hay URL de webhook de Google Apps Script configurada.',
            },
          });
        }
        try {
          let allSent = gruposRetry.length > 0;
          let lastSender = '';
          let lastQuota;
          const errors = [];
          for (const grp of gruposRetry) {
            const mailRes = await callAppsScript(driveCfg.webhookUrl, {
              action: 'notificar_especial_personal',
              correoDestino: grp.to,
              cc: grp.cc,
              correoConfirmacion: correoConfRetry,
              items: grp.items,
            });
            if (mailRes?.senderEmail) lastSender = mailRes.senderEmail;
            if (typeof mailRes?.quotaRemaining === 'number') lastQuota = mailRes.quotaRemaining;
            if (!mailRes?.emailSent) {
              allSent = false;
              errors.push(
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
              sent: allSent,
              to: toSummary,
              cc: ccSummary,
              senderEmail: lastSender,
              quotaRemaining: lastQuota,
              error: allSent ? '' : errors[0] || '',
            },
          });
        } catch (mailErr) {
          return res.status(200).json({
            success: true,
            emailNotification: {
              requested: true,
              sent: false,
              to: toSummary,
              cc: ccSummary,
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
        if (hasEstado && !ESTADOS_PERMITIDOS_EP.includes(nuevoEstado)) {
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
        if (hasEntregado && !ENTREGADOS_PERMITIDOS_EP.includes(nuevoEntregado)) {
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

        let existentes = getEspecialesPersonalStorage();
        let pendingAppsScriptUpdate = false;
        let emailNotification = null;

        if (driveCfg.webhookUrl) {
          try {
            const sheetData = await callAppsScript(driveCfg.webhookUrl);
            if (sheetData?.supportsEspecialesPersonalEstado === true) {
              const listaSheetEp = Array.isArray(sheetData?.solicitudesEspecialesPersonal)
                ? sheetData.solicitudesEspecialesPersonal
                : existentes;
              const itemTargetEp = listaSheetEp.find(
                (r) => String(r?.id || '').trim().toUpperCase() === idTarget.toUpperCase()
              );
              const destResp = await resolverCorreosPorProductoForm(
                'especiales-personal',
                itemTargetEp?.producto || '',
                sheetData
              );
              const correoCcResp =
                Array.from(
                  new Set(
                    [...destResp.to, ...destResp.cc].map((c) => c.trim()).filter(Boolean)
                  )
                ).join(', ') || CORREO_NOTIFICADO_FIJO_EP;
              const updRes = await callAppsScript(driveCfg.webhookUrl, {
                action: 'actualizar_estado_especial_personal',
                id: idTarget,
                ...(hasEstado ? { estado: nuevoEstado } : {}),
                ...(hasEntregado ? { entregado: nuevoEntregado } : {}),
                ...(cantidadAprobadaParsed !== undefined ? { cantidadAprobada: cantidadAprobadaParsed } : {}),
                actualizadoPor: String(body?.usuarioNombre || body?.usuarioCodigo || '').trim(),
                notificarCorreo: deberiaNotificar,
                cc: correoCcResp,
                replyTo: destResp.to[0] || correoCcResp.split(',')[0]?.trim() || CORREO_NOTIFICADO_FIJO_EP,
              });
              if (Array.isArray(updRes?.solicitudesEspecialesPersonal)) {
                existentes = updRes.solicitudesEspecialesPersonal.map((r) =>
                  normalizarEspecialPersonal({ ...r, syncedToDrive: true })
                );
              }
              if (updRes?.emailResult) {
                emailNotification = updRes.emailResult;
              }
              if (hasCantidadAprobada && sheetData?.supportsCantidadAprobadaEstado !== true) {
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
            console.warn('[especiales-personal] aviso actualizando estado en Apps Script:', updErr?.message || updErr);
          }
        }

        let encontradoLocal = false;
        let itemActualizado = null;
        const actualizadas = existentes.map((r) => {
          if (String(r?.id || '').trim().toUpperCase() === idTarget.toUpperCase()) {
            encontradoLocal = true;
            itemActualizado = normalizarEspecialPersonal({
              ...r,
              ...(hasEstado ? { estado: nuevoEstado } : {}),
              ...(hasEntregado ? { entregado: nuevoEntregado } : {}),
              ...(cantidadAprobadaParsed !== undefined ? { cantidadAprobada: cantidadAprobadaParsed } : {}),
            });
            return itemActualizado;
          }
          return r;
        });

        if (encontradoLocal) {
          saveEspecialesPersonalStorage(actualizadas);
        }

        if (deberiaNotificar && !emailNotification && driveCfg.webhookUrl && !pendingAppsScriptUpdate && itemActualizado && EMAIL_REGEX.test(String(itemActualizado.correoConfirmacion || '').trim())) {
          try {
            const destResp = await resolverCorreosPorProductoForm(
              'especiales-personal',
              itemActualizado.producto || ''
            );
            const correoCcResp =
              Array.from(
                new Set(
                  [...destResp.to, ...destResp.cc].map((c) => c.trim()).filter(Boolean)
                )
              ).join(', ') || CORREO_NOTIFICADO_FIJO_EP;
            const mailRes = await callAppsScript(driveCfg.webhookUrl, {
              action: 'notificar_respuesta_especial_personal',
              item: itemActualizado,
              cc: correoCcResp,
              replyTo: destResp.to[0] || correoCcResp.split(',')[0]?.trim() || CORREO_NOTIFICADO_FIJO_EP,
            });
            emailNotification = {
              requested: true,
              sent: !!mailRes?.emailSent,
              to: mailRes?.to || itemActualizado.correoConfirmacion,
              senderEmail: mailRes?.senderEmail || '',
              error: mailRes?.emailSent
                ? ''
                : formatearErrorCorreo(
                    mailRes?.emailError ||
                      mailRes?.message ||
                      'No se pudo enviar el correo de respuesta.'
                  ),
            };
          } catch (mailErr) {
            emailNotification = {
              requested: true,
              sent: false,
              to: itemActualizado.correoConfirmacion,
              error: formatearErrorCorreo(mailErr?.message || mailErr),
            };
          }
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
          if (sheetData?.supportsEspecialesPersonalEstado !== true) {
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
            'especiales-personal',
            itemResp?.producto || '',
            sheetData
          );
          const correoCcResp =
            Array.from(
              new Set(
                [...destResp.to, ...destResp.cc].map((c) => c.trim()).filter(Boolean)
              )
            ).join(', ') || CORREO_NOTIFICADO_FIJO_EP;
          const mailRes = await callAppsScript(driveCfg.webhookUrl, {
            action: 'notificar_respuesta_especial_personal',
            item: itemResp,
            cc: correoCcResp,
            replyTo: destResp.to[0] || correoCcResp.split(',')[0]?.trim() || CORREO_NOTIFICADO_FIJO_EP,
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

      if (itemsInput.length === 0) {
        return res.status(400).json({
          success: false,
          error: 'Debe enviar al menos un producto para registrar en Solicitud Especial.',
        });
      }

      const correoConfirmacionRaw = String(
        itemsInput[0]?.correoConfirmacion || body?.correoNotificacion || ''
      ).trim();

      let correoConfirmacionValido = '';
      if (correoConfirmacionRaw) {
        const parsedPersonal = parsearCorreos(correoConfirmacionRaw);
        if (!parsedPersonal.esValido || parsedPersonal.correos.length !== 1) {
          return res.status(400).json({
            success: false,
            error: 'Ingrese un Correo de confirmación válido.',
          });
        }
        correoConfirmacionValido = parsedPersonal.correos[0];
      } else {
        return res.status(400).json({
          success: false,
          error: 'Ingrese un Correo de confirmación para recibir la respuesta de Solicitud.',
        });
      }

      const candNotifManual = String(
        itemsInput[0]?.notificado || body?.correoNotificacionManual || ''
      ).trim();

      const MAX_COLORES_POR_PRODUCTO_EP = 2;

      for (const item of itemsInput) {
        if (
          !item ||
          !item.cedula ||
          !item.nombre ||
          !item.sede ||
          !item.producto ||
          !item.motivo ||
          !item.fechaEntrega
        ) {
          return res.status(400).json({
            success: false,
            error: 'Faltan campos obligatorios para registrar en Solicitud Especial.',
          });
        }

        const cantItem = Number(item.cantidad);
        if (
          !Number.isFinite(cantItem) ||
          !Number.isInteger(cantItem) ||
          cantItem < 1 ||
          cantItem > MAX_RAMOS_POR_PRODUCTO_EP
        ) {
          return res.status(400).json({
            success: false,
            error: `La cantidad por producto en Solicitud Especial debe ser entre 1 y ${MAX_RAMOS_POR_PRODUCTO_EP} ramos.`,
          });
        }

        const prodNorm = normalizarTextoComp(item.producto);
        const sinColor = prodNorm === 'BOUQUET' || prodNorm === 'GYPSO';
        const coloresParseados = [];
        const vistosCol = new Set();
        for (const parte of String(item.color || '').split(/[,;]+/)) {
          const limpio = parte.trim();
          if (!limpio) continue;
          const k = limpio.toLowerCase();
          if (!vistosCol.has(k)) {
            vistosCol.add(k);
            coloresParseados.push(limpio);
          }
        }

        if (!sinColor && coloresParseados.length === 0) {
          return res.status(400).json({
            success: false,
            error: `Especifique el color que requiere para ${item.producto}.`,
          });
        }
        if (!sinColor && coloresParseados.length > MAX_COLORES_POR_PRODUCTO_EP) {
          return res.status(400).json({
            success: false,
            error: `Solo se permiten máximo ${MAX_COLORES_POR_PRODUCTO_EP} opciones de color para ${item.producto}.`,
          });
        }

        const fechaSolStr = String(item.fechaSolicitud || '').trim();
        const fechaEntStr = String(item.fechaEntrega || '').trim();
        if (/^\d{4}-\d{2}-\d{2}$/.test(fechaSolStr) && /^\d{4}-\d{2}-\d{2}$/.test(fechaEntStr)) {
          const [sy, sm, sd] = fechaSolStr.split('-').map(Number);
          const minDate = new Date(sy, sm - 1, sd);
          minDate.setDate(minDate.getDate() + 7);
          const minStr = `${minDate.getFullYear()}-${String(minDate.getMonth() + 1).padStart(
            2,
            '0'
          )}-${String(minDate.getDate()).padStart(2, '0')}`;
          if (fechaEntStr < minStr) {
            return res.status(400).json({
              success: false,
              error: `La fecha de entrega debe solicitarse con 8 días de anticipación (a partir del ${minStr}).`,
            });
          }
        }
      }

      let existentes = getEspecialesPersonalStorage();
      let supportsEspecialesPersonal = false;
      let supportsEmailNotification = false;
      let sheetName = '';

      let sheetDataActual = null;

      if (driveCfg.webhookUrl) {
        try {
          const sheetData = await callAppsScript(driveCfg.webhookUrl);
          sheetDataActual = sheetData;
          if (
            sheetData?.supportsEspecialesPersonal === true ||
            Array.isArray(sheetData?.solicitudesEspecialesPersonal)
          ) {
            supportsEspecialesPersonal = true;
            supportsEmailNotification = !!sheetData?.supportsEmailNotification;
            sheetName = String(sheetData?.especialesPersonalSheetName || '').trim();
            if (Array.isArray(sheetData.solicitudesEspecialesPersonal)) {
              const deHoja = sheetData.solicitudesEspecialesPersonal.map((r) =>
                normalizarEspecialPersonal({ ...r, syncedToDrive: true })
              );
              const idsHoja = new Set(deHoja.map((r) => r.id));
              const pendientesLocales = existentes.filter(
                (r) => !idsHoja.has(r.id) && r.syncedToDrive === false
              );
              existentes = [...pendientesLocales, ...deHoja];
              saveEspecialesPersonalStorage(existentes);
            }
          }
        } catch (e) {
          console.warn('[especiales-personal] verificación Apps Script:', e?.message || e);
        }
      }

      const cfgCorreosEp = await resolverCorreosFijosForm('especiales-personal', sheetDataActual);
      let manualCorreoValidado = '';
      if (candNotifManual) {
        const parsedNotif = parsearCorreos(candNotifManual);
        if (!parsedNotif.esValido) {
          return res.status(400).json({
            success: false,
            error: 'Uno o más correos electrónicos de notificación no tienen un formato válido.',
          });
        }
        manualCorreoValidado = parsedNotif.normalizado;
      }

      const VALID_EP_SHEET_NAMES = new Set(['especiales personal', 'solicitud especial']);
      const targetSheetOk =
        supportsEspecialesPersonal && VALID_EP_SHEET_NAMES.has(sheetName.toLowerCase());

      // Bloquear si el solicitante ya tiene una solicitud en estado Pendiente Aprobación
      const primerSolicitante = itemsInput[0];
      const solicitudPendiente = existentes.find(
        (r) =>
          esEstadoPendienteAprobacion(r?.estado) &&
          (esSolicitudDelUsuario(r, primerSolicitante?.usuario, primerSolicitante?.cedula) ||
            esSolicitudDelUsuario(r, primerSolicitante?.nombre, primerSolicitante?.cedula))
      );
      if (solicitudPendiente) {
        return res.status(409).json({
          success: false,
          error: `Ya tiene una solicitud en estado Pendiente Aprobación (${solicitudPendiente.id}). No puede realizar una solicitud adicional hasta que sea aprobada o gestionada.`,
        });
      }

      // Limitar la solicitud por persona máximo 2 veces al año
      const anoObjetivo = obtenerAnoSolicitudEP(primerSolicitante);
      const ocasionesAno = new Set();
      for (const r of existentes) {
        if (esEstadoNoAprobado(r?.estado) || esEstadoCancelado(r?.estado)) continue;
        if (obtenerAnoSolicitudEP(r) !== anoObjetivo) continue;
        const esMismoUsuario =
          esSolicitudDelUsuario(r, primerSolicitante?.usuario, primerSolicitante?.cedula) ||
          esSolicitudDelUsuario(r, primerSolicitante?.nombre, primerSolicitante?.cedula);
        if (esMismoUsuario) {
          ocasionesAno.add(claveOcasionSolicitudEP(r));
        }
      }
      if (ocasionesAno.size >= MAX_SOLICITUDES_POR_ANO_EP) {
        return res.status(409).json({
          success: false,
          error: `Ha alcanzado el límite máximo de ${MAX_SOLICITUDES_POR_ANO_EP} solicitudes al año (${anoObjetivo}) en Solicitud Especial.`,
        });
      }

      // Procesar foto de carta autorizada (una sola subida para todos los ítems de la solicitud)
      let fotoCartaFinal = String(itemsInput[0]?.fotoCarta || '').trim();
      let fotoCartaDriveError = '';
      const rawDataUrlOrB64 = String(body?.fotoCartaBase64 || '').trim();
      const fotoMime = String(body?.fotoCartaMime || 'image/jpeg').trim();
      const fotoNombreOrig = String(body?.fotoCartaNombre || '').trim();

      let cleanB64 = '';
      let detectedMime = fotoMime;
      if (rawDataUrlOrB64) {
        const dataUrlMatch = rawDataUrlOrB64.match(/^data:([^;]+);base64,(.+)$/s);
        if (dataUrlMatch) {
          detectedMime = dataUrlMatch[1];
          cleanB64 = dataUrlMatch[2];
        } else {
          cleanB64 = rawDataUrlOrB64;
        }
      }

      const existentesAcumulados = [...existentes];
      const primerIdPreview = generarIdEspecialPersonalUnico(
        existentesAcumulados,
        itemsInput[0]?.id
      );

      if (cleanB64) {
        const ext = extensionDesdeMime(detectedMime);
        const archivoNombre =
          fotoNombreOrig || `Carta_${primerIdPreview}_${itemsInput[0].cedula}.${ext}`;

        // Guardar respaldo local para previsualización
        const localSavedName = `${primerIdPreview}_${Date.now()}.${ext}`;
        try {
          const buf = Buffer.from(cleanB64, 'base64');
          saveCartaLocalFile(localSavedName, buf);
        } catch (fileErr) {
          console.warn('[especiales-personal] aviso guardando carta local:', fileErr);
        }

        const localCartaPath = `/api/especiales-personal/carta/${localSavedName}`;
        fotoCartaFinal = localCartaPath;

        // Intentar subir a Google Drive vía Apps Script para obtener enlace oficial
        if (driveCfg.webhookUrl && targetSheetOk) {
          try {
            const uploadRes = await callAppsScript(driveCfg.webhookUrl, {
              action: 'subir_foto_carta',
              base64: cleanB64,
              mimeType: detectedMime,
              fileName: archivoNombre,
            });
            if (uploadRes?.fileUrl) {
              fotoCartaFinal = String(uploadRes.fileUrl).trim();
            } else if (uploadRes?.driveError) {
              fotoCartaDriveError = String(uploadRes.driveError);
            }
          } catch (driveErr) {
            fotoCartaDriveError = String(driveErr?.message || driveErr);
            console.warn('[especiales-personal] aviso subiendo carta a Drive:', fotoCartaDriveError);
          }
        }
      }

      const creadas = [];
      let pendingAppsScriptUpdate = false;

      for (const item of itemsInput) {
        const cantidadNum = Math.max(1, Math.floor(Number(item.cantidad) || 1));
        const idFinal = generarIdEspecialPersonalUnico(existentesAcumulados, item.id);
        const destItem = resolverDestinatariosDesdeConfig(cfgCorreosEp, item.producto);
        let notificadoFinal = '';
        if (cfgCorreosEp.soloFijos && destItem.toTexto) {
          notificadoFinal = destItem.toTexto;
        } else {
          const candItem = String(item.notificado || '').trim();
          const parsedCandItem = candItem ? parsearCorreos(candItem) : null;
          notificadoFinal =
            manualCorreoValidado ||
            (parsedCandItem && parsedCandItem.esValido ? parsedCandItem.normalizado : '') ||
            destItem.toTexto ||
            CORREO_NOTIFICADO_FIJO_EP;
        }
        const estadoFinal = String(item.estado || ESTADO_INICIAL_EP).trim() || ESTADO_INICIAL_EP;

        const prodNormItem = normalizarTextoComp(item.producto);
        const sinColorItem = prodNormItem === 'BOUQUET' || prodNormItem === 'GYPSO';
        const coloresItemList = [];
        const vistosItemCol = new Set();
        if (!sinColorItem) {
          for (const parte of String(item.color || '').split(/[,;]+/)) {
            const limpio = parte.trim();
            if (!limpio) continue;
            const k = limpio.toLowerCase();
            if (!vistosItemCol.has(k)) {
              vistosItemCol.add(k);
              coloresItemList.push(limpio);
            }
          }
        }
        const colorNormalizadoItem = sinColorItem
          ? ''
          : coloresItemList.slice(0, MAX_COLORES_POR_PRODUCTO_EP).join(', ');

        const payload = {
          action: 'registrar_especial_personal',
          hoja: 'Especiales Personal',
          id: idFinal,
          fechaSolicitud: String(item.fechaSolicitud || '').trim(),
          cedula: String(item.cedula).trim(),
          nombre: String(item.nombre).trim(),
          sede: limpiarPalabraSede(item.sede) || String(item.sede).trim(),
          producto: String(item.producto).trim(),
          color: colorNormalizadoItem,
          cantidad: cantidadNum,
          motivo: String(item.motivo).trim(),
          semana: String(item.semana || '').match(/(\d+)/)?.[1] || String(item.semana || '').trim(),
          fechaEntrega: String(item.fechaEntrega).trim(),
          correoConfirmacion: correoConfirmacionValido,
          observacion: String(item.observacion || '').trim(),
          fotoCarta: fotoCartaFinal,
          notificado: notificadoFinal,
          estado: estadoFinal,
          entregado: ENTREGADO_INICIAL_EP,
        };

        let syncedToDrive = false;
        if (driveCfg.webhookUrl && targetSheetOk) {
          await callAppsScript(driveCfg.webhookUrl, payload);
          syncedToDrive = true;
        } else if (driveCfg.webhookUrl) {
          pendingAppsScriptUpdate = true;
        }

        const finalNueva = normalizarEspecialPersonal({
          ...payload,
          syncedToDrive,
          creadoEn: Date.now(),
        });

        creadas.push(finalNueva);
        existentesAcumulados.unshift(finalNueva);
      }

      const idsNuevos = new Set(creadas.map((c) => c.id));
      const actualizadas = [...creadas, ...existentes.filter((s) => !idsNuevos.has(s.id))];
      saveEspecialesPersonalStorage(actualizadas);

      const needsAppsScriptUpdate =
        !supportsEspecialesPersonal || !VALID_EP_SHEET_NAMES.has(sheetName.toLowerCase());

      const gruposEnvioEp = agruparItemsPorCorreoProducto(
        creadas,
        cfgCorreosEp,
        manualCorreoValidado || CORREO_NOTIFICADO_FIJO_EP
      ).filter((g) => g.to);

      const toSummaryEp =
        Array.from(
          new Set(gruposEnvioEp.flatMap((g) => parsearCorreos(g.to).correos).filter(Boolean))
        ).join(', ') || CORREO_NOTIFICADO_FIJO_EP;
      const ccSummaryEp = Array.from(
        new Set(gruposEnvioEp.flatMap((g) => parsearCorreos(g.cc).correos).filter(Boolean))
      ).join(', ');

      let emailNotification = {
        requested: gruposEnvioEp.length > 0,
        sent: false,
        to: toSummaryEp,
        cc: ccSummaryEp,
        error: '',
        needsAppsScriptUpdate: false,
      };

      if (gruposEnvioEp.length > 0) {
        if (driveCfg.webhookUrl && targetSheetOk && supportsEmailNotification) {
          try {
            let allSent = true;
            let lastSender = '';
            let lastQuota;
            const errors = [];
            for (const grp of gruposEnvioEp) {
              const mailRes = await callAppsScript(driveCfg.webhookUrl, {
                action: 'notificar_especial_personal',
                correoDestino: grp.to,
                cc: grp.cc,
                correoConfirmacion: correoConfirmacionValido,
                items: grp.items,
                fotoCartaBase64: cleanB64 && cleanB64.length < 2500000 ? cleanB64 : '',
                fotoCartaMime: detectedMime,
                fotoCartaNombre: fotoNombreOrig || `Carta_${primerIdPreview}.jpg`,
              });
              if (mailRes?.senderEmail) lastSender = mailRes.senderEmail;
              if (typeof mailRes?.quotaRemaining === 'number') lastQuota = mailRes.quotaRemaining;
              if (!mailRes?.emailSent) {
                allSent = false;
                errors.push(
                  formatearErrorCorreo(
                    mailRes?.emailError ||
                      mailRes?.message ||
                      'No se recibió confirmación del envío de correo desde Apps Script.'
                  )
                );
              }
            }
            emailNotification = {
              requested: true,
              sent: allSent,
              to: toSummaryEp,
              cc: ccSummaryEp,
              senderEmail: lastSender,
              quotaRemaining: lastQuota,
              error: allSent ? '' : errors[0] || '',
              needsAppsScriptUpdate: false,
            };
          } catch (mailErr) {
            emailNotification = {
              requested: true,
              sent: false,
              to: toSummaryEp,
              cc: ccSummaryEp,
              error: formatearErrorCorreo(mailErr?.message || mailErr),
              needsAppsScriptUpdate: false,
            };
          }
        } else if (driveCfg.webhookUrl) {
          emailNotification = {
            requested: true,
            sent: false,
            to: toSummaryEp,
            cc: ccSummaryEp,
            error:
              'La versión activa de Google Apps Script aún no incluye Solicitud Especial. Actualice el código desde Administración → Google Drive e implemente una Nueva versión.',
            needsAppsScriptUpdate: true,
          };
        } else {
          emailNotification = {
            requested: true,
            sent: false,
            to: toSummaryEp,
            cc: ccSummaryEp,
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
        supportsEspecialesPersonal,
        supportsEmailNotification,
        especialesPersonalSheetName: sheetName,
        needsAppsScriptUpdate,
        fotoCartaDriveError,
        emailNotification,
      });
    }

    // GET
    const locales = getEspecialesPersonalStorage();
    if (driveCfg.webhookUrl) {
      try {
        const data = await callAppsScript(driveCfg.webhookUrl);
        if (
          data?.supportsEspecialesPersonal === true ||
          Array.isArray(data?.solicitudesEspecialesPersonal)
        ) {
          const sheetName = String(data?.especialesPersonalSheetName || '').trim();
          const VALID_EP_SHEET_NAMES = new Set(['especiales personal', 'solicitud especial']);
          const needsAppsScriptUpdate = !VALID_EP_SHEET_NAMES.has(sheetName.toLowerCase());
          const supportsEmailNotification = !!data?.supportsEmailNotification;
          const deHoja = (data.solicitudesEspecialesPersonal || []).map((r) =>
            normalizarEspecialPersonal({ ...r, syncedToDrive: true })
          );
          const idsHoja = new Set(deHoja.map((r) => r.id));
          const pendientes = locales.filter((r) => !idsHoja.has(r.id) && r.syncedToDrive === false);
          const combinadas = [...pendientes, ...deHoja];
          saveEspecialesPersonalStorage(combinadas);
          return res.status(200).json({
            success: true,
            solicitudes: combinadas,
            source: 'sheets',
            sheetsSupported: true,
            supportsEmailNotification,
            especialesPersonalSheetName: sheetName,
            needsAppsScriptUpdate,
          });
        }
      } catch (e) {
        console.warn('[especiales-personal] lectura hoja:', e?.message || e);
      }
    }

    return res.status(200).json({
      success: true,
      solicitudes: locales,
      source: 'local',
      sheetsSupported: false,
      supportsEmailNotification: false,
      especialesPersonalSheetName: '',
      needsAppsScriptUpdate: true,
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: err.message || 'Error en Solicitud Especial',
    });
  }
}
