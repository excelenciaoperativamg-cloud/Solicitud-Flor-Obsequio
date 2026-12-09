import {
  getSolicitudComunidadStorage,
  saveSolicitudComunidadStorage,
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

const ESTADO_INICIAL_SC = 'Pendiente Aprobación';
const ESTADOS_PERMITIDOS_SC = ['Pendiente Aprobación', 'Aprobado', 'No Aprobado', 'Cancelado'];
const ENTREGADO_INICIAL_SC = 'En Espera';
const ENTREGADOS_PERMITIDOS_SC = ['En Espera', 'Entregado', 'Cancelado'];

function normalizarEstadoGeneralSC(estadoRaw) {
  const comp = String(estadoRaw || '')
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (comp === 'APROBADO' || comp === 'APROBADA') return 'Aprobado';
  if (comp === 'NO APROBADO' || comp === 'NO APROBADA') return 'No Aprobado';
  if (comp === 'CANCELADO' || comp === 'CANCELADA') return 'Cancelado';
  if (comp === 'PENDIENTE APROBACION') return 'Pendiente Aprobación';
  return null;
}

function normalizarEntregadoSC(raw) {
  const comp = String(raw || '')
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (comp === 'SI' || comp === 'ENTREGADO' || comp === 'ENTREGADA') return 'Entregado';
  if (comp === 'CANCELADO' || comp === 'CANCELADA') return 'Cancelado';
  return ENTREGADO_INICIAL_SC;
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

function normalizarSolicitudComunidad(s) {
  const cantidadNum = Number(s?.cantidad);
  const cantidadAprobada = parseCantidadAprobada(s?.cantidadAprobada);
  const semanaStr = String(s?.semana || '').match(/(\d+)/)?.[1] || String(s?.semana || '').trim();
  const correoConfirmacionVal = String(s?.correoConfirmacion || '').trim();
  const rawNotif = String(s?.notificado || '').trim();
  const legacyEstado = String(s?.estado || '').trim();
  const estadoVal = normalizarEstadoGeneralSC(s?.estado) || ESTADO_INICIAL_SC;
  const notificadoVal =
    rawNotif && !normalizarEstadoGeneralSC(rawNotif)
      ? rawNotif
      : legacyEstado && !normalizarEstadoGeneralSC(legacyEstado)
      ? legacyEstado
      : 'Registrada';
  const prod = String(s?.producto || '').trim();
  const sede = String(s?.sede || inferirSedePorProducto(prod)).trim().toUpperCase();
  return {
    id: String(s?.id || '').trim(),
    fechaSolicitud: String(s?.fechaSolicitud || s?.fecha || '').trim(),
    usuario: String(s?.usuario || '').trim(),
    entidad: String(s?.entidad || '').trim(),
    motivo: String(s?.motivo || '').trim(),
    lugar: String(s?.lugar || '').trim(),
    sede,
    producto: prod,
    cantidad: cantidadNum && !Number.isNaN(cantidadNum) && cantidadNum > 0 ? cantidadNum : 1,
    ...(cantidadAprobada !== undefined ? { cantidadAprobada } : {}),
    semana: semanaStr,
    fechaEntrega: String(s?.fechaEntrega || '').trim(),
    correoConfirmacion: correoConfirmacionVal,
    observacion: String(s?.observacion || '').trim(),
    fotoCarta: String(s?.fotoCarta || '').trim(),
    notificado: notificadoVal,
    estado: estadoVal,
    entregado:
      estadoVal === 'Cancelado' ? 'Cancelado' : normalizarEntregadoSC(s?.entregado),
    syncedToDrive: s?.syncedToDrive !== false,
    creadoEn: s?.creadoEn || Date.now(),
  };
}

function generarIdSolicitudComunidadUnico(existentes, idSugerido) {
  const usados = new Set(existentes.map((s) => String(s?.id || '').trim()).filter(Boolean));
  const sugerido = String(idSugerido || '').trim();
  if (sugerido && !usados.has(sugerido)) return sugerido;

  const year = new Date().getFullYear();
  let maxNum = 0;
  for (const s of existentes) {
    const m = String(s?.id || '').match(/^SC-(\d{4})-(\d+)$/i);
    if (m && Number(m[1]) === year) {
      maxNum = Math.max(maxNum, Number(m[2]));
    }
  }
  let nextNum = Math.max(maxNum + 1, existentes.length + 1);
  let candidate = `SC-${year}-${String(nextNum).padStart(3, '0')}`;
  while (usados.has(candidate)) {
    nextNum += 1;
    candidate = `SC-${year}-${String(nextNum).padStart(3, '0')}`;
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
    // Servir carta guardada localmente (/api/solicitud-comunidad/carta/:file o ?carta=...)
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

    if (req.method === 'POST' || req.method === 'PUT') {
      const body = req.body;

      // Actualizar estado (desde Consolidado por roles autorizados)
      if (req.method === 'PUT' || body?.action === 'actualizar_estado') {
        if (!verificarAutorizacionEditorEstado(body?.usuarioCodigo, body?.usuarioCargo)) {
          return res.status(403).json({
            success: false,
            error:
              'Solo administradores y usuarios autorizados de Consolidado o Gestión Humana están autorizados para cambiar el estado.',
          });
        }

        const idTarget = String(body?.id || '').trim();
        const nuevoEstado = String(body?.estado ?? '').trim();
        const hasEstado = nuevoEstado !== '';
        if (hasEstado && !ESTADOS_PERMITIDOS_SC.includes(nuevoEstado)) {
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
        if (hasEntregado && !ENTREGADOS_PERMITIDOS_SC.includes(nuevoEntregado)) {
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

        let existentes = getSolicitudComunidadStorage();
        let pendingAppsScriptUpdate = false;
        let emailNotification = null;

        if (driveCfg.webhookUrl) {
          try {
            const sheetData = await callAppsScript(driveCfg.webhookUrl);
            if (sheetData?.supportsSolicitudComunidadEstado === true) {
              const listaSheetSc = Array.isArray(sheetData?.solicitudesComunidad)
                ? sheetData.solicitudesComunidad
                : existentes;
              const itemTargetSc = listaSheetSc.find(
                (r) => String(r?.id || '').trim().toUpperCase() === idTarget.toUpperCase()
              );
              const destResp = await resolverCorreosPorProductoForm(
                'solicitud-comunidad',
                itemTargetSc?.producto || '',
                sheetData
              );
              const correoCcResp = Array.from(
                new Set(
                  [...destResp.to, ...destResp.cc].map((c) => c.trim()).filter(Boolean)
                )
              ).join(', ');
              const updRes = await callAppsScript(driveCfg.webhookUrl, {
                action: 'actualizar_estado_solicitud_comunidad',
                id: idTarget,
                ...(hasEstado ? { estado: nuevoEstado } : {}),
                ...(hasEntregado ? { entregado: nuevoEntregado } : {}),
                ...(cantidadAprobadaParsed !== undefined ? { cantidadAprobada: cantidadAprobadaParsed } : {}),
                actualizadoPor: String(body?.usuarioNombre || body?.usuarioCodigo || '').trim(),
                notificarCorreo: deberiaNotificar,
                cc: correoCcResp,
                replyTo: destResp.to[0] || correoCcResp.split(',')[0]?.trim() || '',
              });
              if (Array.isArray(updRes?.solicitudesComunidad)) {
                existentes = updRes.solicitudesComunidad.map((r) =>
                  normalizarSolicitudComunidad({ ...r, syncedToDrive: true })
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
            console.warn('[solicitud-comunidad] aviso actualizando estado:', updErr?.message || updErr);
          }
        }

        let encontradoLocal = false;
        let itemActualizado = null;
        const actualizadas = existentes.map((r) => {
          if (String(r?.id || '').trim().toUpperCase() === idTarget.toUpperCase()) {
            encontradoLocal = true;
            itemActualizado = normalizarSolicitudComunidad({
              ...r,
              ...(hasEstado ? { estado: nuevoEstado } : {}),
              ...(hasEntregado ? { entregado: nuevoEntregado } : {}),
              ...(cantidadAprobadaParsed !== undefined ? { cantidadAprobada: cantidadAprobadaParsed } : {}),
            });
            return itemActualizado;
          }
          return normalizarSolicitudComunidad(r);
        });

        if (encontradoLocal) {
          saveSolicitudComunidadStorage(actualizadas);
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
            'solicitud-comunidad',
            itemResp?.producto || '',
            sheetData
          );
          const correoCcResp = Array.from(
            new Set([...destResp.to, ...destResp.cc].map((c) => c.trim()).filter(Boolean))
          ).join(', ');
          const mailRes = await callAppsScript(driveCfg.webhookUrl, {
            action: 'notificar_respuesta_solicitud_comunidad',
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

      // Reintento de correo sin duplicar filas en Sheets
      if (body?.action === 'notificar') {
        const itemsRetry = Array.isArray(body?.items) ? body.items : [];
        const cfgCorreos = await resolverCorreosFijosForm('solicitud-comunidad');
        const candManual = String(
          body?.correoNotificacion || itemsRetry[0]?.notificado || ''
        ).trim();
        const parsedCand = candManual ? parsearCorreos(candManual) : null;
        const fallbackManual = parsedCand && parsedCand.esValido ? parsedCand.normalizado : '';
        const gruposRetry = agruparItemsPorCorreoProducto(
          itemsRetry,
          cfgCorreos,
          fallbackManual
        ).filter((g) => g.to);

        if (gruposRetry.length === 0) {
          return res.status(400).json({
            success: false,
            error:
              'Uno o más correos electrónicos de notificación no tienen un formato válido (sepárelos por coma).',
          });
        }

        const toSummary = Array.from(
          new Set(gruposRetry.flatMap((g) => parsearCorreos(g.to).correos).filter(Boolean))
        ).join(', ');
        const ccSummary = Array.from(
          new Set(gruposRetry.flatMap((g) => parsearCorreos(g.cc).correos).filter(Boolean))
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
          let allSent = true;
          let lastSender = '';
          let lastQuota;
          const errors = [];
          for (const grp of gruposRetry) {
            const mailRes = await callAppsScript(driveCfg.webhookUrl, {
              action: 'notificar_solicitud_comunidad',
              correoDestino: grp.to,
              cc: grp.cc,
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

      const itemsInput = Array.isArray(body?.items)
        ? body.items
        : Array.isArray(body)
        ? body
        : [body];

      if (itemsInput.length === 0) {
        return res.status(400).json({
          success: false,
          error: 'Debe enviar al menos un producto para registrar en Solicitud Comunidad.',
        });
      }

      const candidatoNotificado = String(itemsInput[0]?.notificado || '').trim();
      const parsedEstado = parsearCorreos(candidatoNotificado);
      const inputCorreoManualRaw = String(
        body?.correoNotificacion || (parsedEstado.esValido ? parsedEstado.normalizado : '')
      ).trim();

      const correoConfirmacionRaw = String(itemsInput[0]?.correoConfirmacion || '').trim();
      if (!EMAIL_REGEX.test(correoConfirmacionRaw)) {
        return res.status(400).json({
          success: false,
          error: 'Ingrese un Correo de confirmación válido para recibir la respuesta de Solicitud.',
        });
      }

      for (const item of itemsInput) {
        if (
          !item ||
          !item.usuario ||
          !item.entidad ||
          !item.motivo ||
          !item.producto ||
          !item.fechaEntrega
        ) {
          return res.status(400).json({
            success: false,
            error: 'Faltan campos obligatorios para registrar en Solicitud Comunidad.',
          });
        }
        const sedeDerivada =
          inferirSedePorProducto(item.producto) || String(item.sede || '').trim().toUpperCase();
        if (!sedeDerivada) {
          return res.status(400).json({
            success: false,
            error: 'Producto no válido para asignar sede automáticamente en Solicitud Comunidad.',
          });
        }
      }

      const tieneCartaAdjunta =
        String(body?.fotoCartaBase64 || '').trim().length > 0 ||
        String(itemsInput[0]?.fotoCarta || '').trim().length > 0;
      if (!tieneCartaAdjunta) {
        return res.status(400).json({
          success: false,
          error: 'Debe adjuntar la foto o PDF de la carta para registrar en Solicitud Comunidad.',
        });
      }

      let existentes = getSolicitudComunidadStorage();
      let supportsSolicitudComunidad = false;
      let supportsEmailNotification = false;
      let sheetName = '';

      let sheetDataActual = null;

      if (driveCfg.webhookUrl) {
        try {
          const sheetData = await callAppsScript(driveCfg.webhookUrl);
          sheetDataActual = sheetData;
          if (
            sheetData?.supportsSolicitudComunidad === true ||
            Array.isArray(sheetData?.solicitudesComunidad)
          ) {
            supportsSolicitudComunidad = true;
            supportsEmailNotification = !!sheetData?.supportsEmailNotification;
            sheetName = String(sheetData?.solicitudComunidadSheetName || '').trim();
            if (Array.isArray(sheetData.solicitudesComunidad)) {
              const deHoja = sheetData.solicitudesComunidad.map((r) =>
                normalizarSolicitudComunidad({ ...r, syncedToDrive: true })
              );
              const idsHoja = new Set(deHoja.map((r) => r.id));
              const pendientesLocales = existentes.filter(
                (r) => !idsHoja.has(r.id) && r.syncedToDrive === false
              );
              existentes = [...pendientesLocales, ...deHoja];
              saveSolicitudComunidadStorage(existentes);
            }
          }
        } catch (e) {
          console.warn('[solicitud-comunidad] verificación Apps Script:', e?.message || e);
        }
      }

      const cfgCorreos = await resolverCorreosFijosForm('solicitud-comunidad', sheetDataActual);
      let manualCorreoValidado = '';
      if (inputCorreoManualRaw) {
        const parsedCorreo = parsearCorreos(inputCorreoManualRaw);
        if (!parsedCorreo.esValido) {
          return res.status(400).json({
            success: false,
            error:
              'Uno o más correos electrónicos de notificación no tienen un formato válido (sepárelos por coma).',
          });
        }
        manualCorreoValidado = parsedCorreo.normalizado;
      }

      const targetSheetOk =
        supportsSolicitudComunidad && sheetName.toLowerCase() === 'solicitud comunidad';

      // Procesar foto de carta autorizada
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
      const primerIdPreview = generarIdSolicitudComunidadUnico(
        existentesAcumulados,
        itemsInput[0]?.id
      );

      if (cleanB64) {
        const ext = extensionDesdeMime(detectedMime);
        const archivoNombre =
          fotoNombreOrig || `Carta_${primerIdPreview}_${itemsInput[0].entidad}.${ext}`;

        const localSavedName = `${primerIdPreview}_${Date.now()}.${ext}`;
        try {
          const buf = Buffer.from(cleanB64, 'base64');
          saveCartaLocalFile(localSavedName, buf);
        } catch (fileErr) {
          console.warn('[solicitud-comunidad] aviso guardando carta local:', fileErr);
        }

        const localCartaPath = `/api/solicitud-comunidad/carta/${localSavedName}`;
        fotoCartaFinal = localCartaPath;

        if (driveCfg.webhookUrl && targetSheetOk) {
          try {
            const uploadRes = await callAppsScript(driveCfg.webhookUrl, {
              action: 'subir_foto_carta',
              base64: cleanB64,
              mimeType: detectedMime,
              fileName: archivoNombre,
              folderName: 'Cartas Autorizadas - Solicitud Comunidad',
            });
            if (uploadRes?.fileUrl) {
              fotoCartaFinal = String(uploadRes.fileUrl).trim();
            } else if (uploadRes?.driveError) {
              fotoCartaDriveError = String(uploadRes.driveError);
            }
          } catch (driveErr) {
            fotoCartaDriveError = String(driveErr?.message || driveErr);
            console.warn('[solicitud-comunidad] aviso subiendo carta a Drive:', fotoCartaDriveError);
          }
        }
      }

      const creadas = [];
      let pendingAppsScriptUpdate = false;

      for (const item of itemsInput) {
        const cantidadNum = Math.max(1, Math.floor(Number(item.cantidad) || 1));
        const idFinal = generarIdSolicitudComunidadUnico(existentesAcumulados, item.id);
        const destItem = resolverDestinatariosDesdeConfig(cfgCorreos, item.producto);
        let notificadoFinal = '';
        if (cfgCorreos.soloFijos && destItem.toTexto) {
          notificadoFinal = destItem.toTexto;
        } else {
          const candItem = String(item.notificado || '').trim();
          const parsedCandItem = candItem ? parsearCorreos(candItem) : null;
          notificadoFinal =
            manualCorreoValidado ||
            (parsedCandItem && parsedCandItem.esValido ? parsedCandItem.normalizado : '') ||
            destItem.toTexto ||
            'Registrada';
        }
        const estadoFinal = String(item.estado || ESTADO_INICIAL_SC).trim() || ESTADO_INICIAL_SC;

        const sedeFinal =
          inferirSedePorProducto(item.producto) || String(item.sede || '').trim().toUpperCase();

        const payload = {
          action: 'registrar_solicitud_comunidad',
          hoja: 'Solicitud Comunidad',
          id: idFinal,
          fechaSolicitud: String(item.fechaSolicitud || '').trim(),
          usuario: String(item.usuario).trim(),
          entidad: String(item.entidad).trim(),
          motivo: String(item.motivo).trim(),
          lugar: String(item.lugar || '').trim(),
          sede: sedeFinal,
          producto: String(item.producto).trim(),
          cantidad: cantidadNum,
          semana: String(item.semana || '').match(/(\d+)/)?.[1] || String(item.semana || '').trim(),
          fechaEntrega: String(item.fechaEntrega).trim(),
          correoConfirmacion: String(item.correoConfirmacion || correoConfirmacionRaw).trim(),
          fotoCarta: fotoCartaFinal,
          notificado: notificadoFinal,
          estado: estadoFinal,
          entregado: ENTREGADO_INICIAL_SC,
        };

        let syncedToDrive = false;
        if (driveCfg.webhookUrl && targetSheetOk) {
          await callAppsScript(driveCfg.webhookUrl, payload);
          syncedToDrive = true;
        } else if (driveCfg.webhookUrl) {
          pendingAppsScriptUpdate = true;
        }

        const finalNueva = normalizarSolicitudComunidad({
          ...payload,
          syncedToDrive,
          creadoEn: Date.now(),
        });

        creadas.push(finalNueva);
        existentesAcumulados.unshift(finalNueva);
      }

      const idsNuevos = new Set(creadas.map((c) => c.id));
      const actualizadas = [...creadas, ...existentes.filter((s) => !idsNuevos.has(s.id))];
      saveSolicitudComunidadStorage(actualizadas);

      const needsAppsScriptUpdate =
        !supportsSolicitudComunidad || sheetName.toLowerCase() !== 'solicitud comunidad';

      const gruposEnvioSc = agruparItemsPorCorreoProducto(
        creadas,
        cfgCorreos,
        manualCorreoValidado
      ).filter((g) => g.to);

      const toSummarySc = Array.from(
        new Set(gruposEnvioSc.flatMap((g) => parsearCorreos(g.to).correos).filter(Boolean))
      ).join(', ');
      const ccSummarySc = Array.from(
        new Set(gruposEnvioSc.flatMap((g) => parsearCorreos(g.cc).correos).filter(Boolean))
      ).join(', ');

      let emailNotification = {
        requested: gruposEnvioSc.length > 0,
        sent: false,
        to: toSummarySc,
        cc: ccSummarySc,
        error: '',
        needsAppsScriptUpdate: false,
      };

      if (gruposEnvioSc.length > 0) {
        if (driveCfg.webhookUrl && targetSheetOk && supportsEmailNotification) {
          try {
            let allSent = true;
            let lastSender = '';
            let lastQuota;
            const errors = [];
            for (const grp of gruposEnvioSc) {
              const mailRes = await callAppsScript(driveCfg.webhookUrl, {
                action: 'notificar_solicitud_comunidad',
                correoDestino: grp.to,
                cc: grp.cc,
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
              to: toSummarySc,
              cc: ccSummarySc,
              senderEmail: lastSender,
              quotaRemaining: lastQuota,
              error: allSent ? '' : errors[0] || '',
              needsAppsScriptUpdate: false,
            };
          } catch (mailErr) {
            emailNotification = {
              requested: true,
              sent: false,
              to: toSummarySc,
              cc: ccSummarySc,
              error: formatearErrorCorreo(mailErr?.message || mailErr),
              needsAppsScriptUpdate: false,
            };
          }
        } else if (driveCfg.webhookUrl) {
          emailNotification = {
            requested: true,
            sent: false,
            to: toSummarySc,
            cc: ccSummarySc,
            error:
              'La versión activa de Google Apps Script aún no incluye Solicitud Comunidad. Actualice el código desde Administración → Google Drive e implemente una Nueva versión.',
            needsAppsScriptUpdate: true,
          };
        } else {
          emailNotification = {
            requested: true,
            sent: false,
            to: toSummarySc,
            cc: ccSummarySc,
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
        supportsSolicitudComunidad,
        supportsEmailNotification,
        solicitudComunidadSheetName: sheetName,
        needsAppsScriptUpdate,
        fotoCartaDriveError,
        emailNotification,
      });
    }

    // GET
    const locales = getSolicitudComunidadStorage();
    if (driveCfg.webhookUrl) {
      try {
        const data = await callAppsScript(driveCfg.webhookUrl);
        if (
          data?.supportsSolicitudComunidad === true ||
          Array.isArray(data?.solicitudesComunidad)
        ) {
          const sheetName = String(data?.solicitudComunidadSheetName || '').trim();
          const needsAppsScriptUpdate = sheetName.toLowerCase() !== 'solicitud comunidad';
          const supportsEmailNotification = !!data?.supportsEmailNotification;
          const deHoja = (data.solicitudesComunidad || []).map((r) =>
            normalizarSolicitudComunidad({ ...r, syncedToDrive: true })
          );
          const idsHoja = new Set(deHoja.map((r) => r.id));
          const pendientes = locales.filter((r) => !idsHoja.has(r.id) && r.syncedToDrive === false);
          const combinadas = [...pendientes, ...deHoja];
          saveSolicitudComunidadStorage(combinadas);
          return res.status(200).json({
            success: true,
            solicitudes: combinadas,
            source: 'sheets',
            sheetsSupported: true,
            supportsEmailNotification,
            solicitudComunidadSheetName: sheetName,
            needsAppsScriptUpdate,
          });
        }
      } catch (e) {
        console.warn('[solicitud-comunidad] lectura hoja:', e?.message || e);
      }
    }

    return res.status(200).json({
      success: true,
      solicitudes: locales,
      source: 'local',
      sheetsSupported: false,
      supportsEmailNotification: false,
      solicitudComunidadSheetName: '',
      needsAppsScriptUpdate: true,
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: err.message || 'Error en Solicitud Comunidad',
    });
  }
}
