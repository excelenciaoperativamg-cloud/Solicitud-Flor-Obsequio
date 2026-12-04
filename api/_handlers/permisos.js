import {
  getPermisosFormulariosStorage,
  savePermisosFormulariosStorage,
  getDriveConfigStorage,
  getMaestroStorage,
  saveMaestroStorage,
  callAppsScript,
  ADMIN_CONFIG_STORAGE_KEY,
  normalizarAdminConfigServer,
  getAdminConfigServer,
  contarAdministradoresActivosServer,
  verificarEsAdministradorServer,
} from '../_lib/storage.js';

export const DEFAULT_PERMISOS_FORMULARIOS = {
  formulario: {
    todos: true,
    cargos: [],
    palabrasClaveCargo: [],
    codigos: [],
    codigosExcluidos: [],
  },
  'especiales-personal': {
    todos: true,
    cargos: [],
    palabrasClaveCargo: [],
    codigos: [],
    codigosExcluidos: [],
  },
  'int-ext': {
    todos: false,
    cargos: [],
    palabrasClaveCargo: ['AUXILIAR GESTIÓN HUMANA', 'ANALISTA GESTIÓN HUMANA'],
    codigos: [],
    codigosExcluidos: [],
  },
  'obsequio-visitantes': {
    todos: false,
    cargos: [],
    palabrasClaveCargo: ['DIRECTOR', 'ANALISTA GESTIÓN HUMANA'],
    codigos: [],
    codigosExcluidos: [],
  },
  'solicitud-comunidad': {
    todos: false,
    cargos: [],
    palabrasClaveCargo: ['ANALISTA GESTIÓN HUMANA', 'AUXILIAR TÉCNICO POSCOSECHA'],
    codigos: [],
    codigosExcluidos: [],
  },
  solicitudes: {
    todos: false,
    cargos: [],
    palabrasClaveCargo: ['AUXILIAR GESTIÓN HUMANA', 'AUXILIAR TÉCNICO POSCOSECHA'],
    codigos: [],
    codigosExcluidos: [],
  },
  consolidado: {
    todos: false,
    cargos: [],
    palabrasClaveCargo: [
      'AUXILIAR TÉCNICO POSCOSECHA',
      'JEFE POSCOSECHA',
      'DIRECTOR POSCOSECHA',
    ],
    codigos: [],
    codigosExcluidos: [],
  },
};

const FORM_KEYS = Object.keys(DEFAULT_PERMISOS_FORMULARIOS);
const ADMIN_CEDULA_ATTEMPTS = new Map();
const MAX_FAILED_CEDULA_ATTEMPTS = 5;
const CEDULA_COOLDOWN_MS = 60 * 1000;

function normalizarTextoComp(raw) {
  return String(raw || '')
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizarDigitos(raw) {
  return String(raw || '').replace(/\D/g, '');
}

function limpiarListaTextos(arr, uppercase = false) {
  if (!Array.isArray(arr)) return [];
  const vistos = new Set();
  const res = [];
  for (const item of arr) {
    const val = String(item || '').trim();
    if (!val) continue;
    const norm = uppercase ? val.toUpperCase() : normalizarTextoComp(val);
    if (!norm || vistos.has(norm)) continue;
    vistos.add(norm);
    res.push(uppercase ? val.toUpperCase() : val);
  }
  return res;
}

export function normalizarReglaPermiso(raw, fallback) {
  const base = fallback || {
    todos: false,
    cargos: [],
    palabrasClaveCargo: [],
    codigos: [],
    codigosExcluidos: [],
  };
  if (!raw || typeof raw !== 'object') {
    return {
      todos: Boolean(base.todos),
      cargos: [...base.cargos],
      palabrasClaveCargo: [...base.palabrasClaveCargo],
      codigos: [...base.codigos],
      codigosExcluidos: [...base.codigosExcluidos],
    };
  }
  return {
    todos: Boolean(raw.todos),
    cargos: limpiarListaTextos(raw.cargos, false),
    palabrasClaveCargo: limpiarListaTextos(raw.palabrasClaveCargo, false),
    codigos: limpiarListaTextos(raw.codigos, true),
    codigosExcluidos: limpiarListaTextos(raw.codigosExcluidos, true),
  };
}

export function mergePermisosConDefaults(rawMap) {
  const out = {};
  for (const key of FORM_KEYS) {
    const custom = rawMap && typeof rawMap === 'object' && rawMap[key] ? rawMap[key] : null;
    out[key] = normalizarReglaPermiso(custom, DEFAULT_PERMISOS_FORMULARIOS[key]);
  }
  return out;
}

function buildStoragePayload(permisosMap, adminConfig) {
  const cleanPermisos = mergePermisosConDefaults(permisosMap);
  const cleanAdmin = normalizarAdminConfigServer(adminConfig);
  return {
    ...cleanPermisos,
    [ADMIN_CONFIG_STORAGE_KEY]: {
      todos: Boolean(cleanAdmin.requerirCedula),
      cargos: [],
      palabrasClaveCargo: [],
      codigos: [...cleanAdmin.codigosAdicionales],
      codigosExcluidos: [...cleanAdmin.codigosDesactivados],
    },
  };
}

function checkCedulaCooldown(codigoNorm) {
  const entry = ADMIN_CEDULA_ATTEMPTS.get(codigoNorm);
  if (!entry) return null;
  if (entry.blockedUntil && Date.now() < entry.blockedUntil) {
    const segs = Math.max(1, Math.ceil((entry.blockedUntil - Date.now()) / 1000));
    return segs;
  }
  if (entry.blockedUntil && Date.now() >= entry.blockedUntil) {
    ADMIN_CEDULA_ATTEMPTS.delete(codigoNorm);
  }
  return null;
}

function registerCedulaFailure(codigoNorm) {
  const prev = ADMIN_CEDULA_ATTEMPTS.get(codigoNorm) || { count: 0, blockedUntil: 0 };
  const nextCount = prev.count + 1;
  const blockedUntil = nextCount >= MAX_FAILED_CEDULA_ATTEMPTS ? Date.now() + CEDULA_COOLDOWN_MS : 0;
  ADMIN_CEDULA_ATTEMPTS.set(codigoNorm, { count: nextCount, blockedUntil });
}

export default async function handler(req, res) {
  try {
    const driveCfg = getDriveConfigStorage();

    if (req.method === 'POST') {
      const body = req.body || {};

      // Verificación de cédula para inicio de sesión de administradores
      if (body.action === 'verificar_admin_cedula') {
        const codigoInput = String(body.codigo || '').trim().toUpperCase();
        const cedulaInput = normalizarDigitos(body.cedula);
        if (!codigoInput) {
          return res.status(400).json({
            success: false,
            error: 'Debe indicar su código de trabajador.',
          });
        }

        const cooldownSegs = checkCedulaCooldown(codigoInput);
        if (cooldownSegs) {
          return res.status(429).json({
            success: false,
            error: `Demasiados intentos fallidos. Espere ${cooldownSegs} segundos antes de intentar nuevamente.`,
          });
        }

        let maestro = getMaestroStorage();
        let trabajador = Array.isArray(maestro)
          ? maestro.find((w) => String(w?.codigo || '').trim().toUpperCase() === codigoInput && w?.activo !== false)
          : null;

        if ((!trabajador || !normalizarDigitos(trabajador.cedula)) && driveCfg.webhookUrl) {
          try {
            const sheetData = await callAppsScript(driveCfg.webhookUrl);
            if (Array.isArray(sheetData?.workers) && sheetData.workers.length > 0) {
              saveMaestroStorage(sheetData.workers);
              maestro = getMaestroStorage();
              trabajador = maestro.find(
                (w) => String(w?.codigo || '').trim().toUpperCase() === codigoInput && w?.activo !== false
              );
            }
          } catch (syncErr) {
            console.warn('[permisos] aviso refrescando maestro para verificar cédula:', syncErr?.message || syncErr);
          }
        }

        if (!trabajador) {
          return res.status(404).json({
            success: false,
            error: 'Ese código no está activo en el maestro. Verifique e intente de nuevo.',
          });
        }

        const adminConfigActual = getAdminConfigServer();
        const esAdminActivo = verificarEsAdministradorServer(
          trabajador.codigo,
          trabajador.cargo,
          adminConfigActual
        );

        if (!esAdminActivo || adminConfigActual.requerirCedula === false) {
          ADMIN_CEDULA_ATTEMPTS.delete(codigoInput);
          return res.status(200).json({
            success: true,
            verified: true,
            isAdmin: esAdminActivo,
            requiresCedula: false,
          });
        }

        const cedulaRegistrada = normalizarDigitos(trabajador.cedula);
        if (!cedulaRegistrada) {
          return res.status(400).json({
            success: false,
            code: 'MISSING_CEDULA',
            error:
              'Su usuario administrador no tiene número de cédula registrado en el Maestro. Verifique la columna Cédula en Google Sheets y sincronice el Maestro.',
          });
        }

        if (!cedulaInput) {
          return res.status(400).json({
            success: false,
            error: 'Ingrese su número de cédula para confirmar su identidad de administrador.',
          });
        }

        if (cedulaInput !== cedulaRegistrada) {
          registerCedulaFailure(codigoInput);
          return res.status(401).json({
            success: false,
            error: 'Número de cédula incorrecto. Verifique e intente de nuevo.',
          });
        }

        ADMIN_CEDULA_ATTEMPTS.delete(codigoInput);
        return res.status(200).json({
          success: true,
          verified: true,
          isAdmin: true,
          requiresCedula: true,
        });
      }

      if (!verificarEsAdministradorServer(body.usuarioCodigo, body.usuarioCargo)) {
        return res.status(403).json({
          success: false,
          error: 'Solo los administradores del sistema activos pueden editar los permisos.',
        });
      }

      const adminConfigActual = getAdminConfigServer();
      let siguienteAdminConfig = adminConfigActual;
      let siguienteMapa;

      if (body.action === 'restaurar_defecto') {
        const actuales = mergePermisosConDefaults(getPermisosFormulariosStorage());
        const targetKey = String(body.formKey || '').trim();
        if (targetKey && FORM_KEYS.includes(targetKey)) {
          siguienteMapa = {
            ...actuales,
            [targetKey]: normalizarReglaPermiso(null, DEFAULT_PERMISOS_FORMULARIOS[targetKey]),
          };
        } else {
          siguienteMapa = mergePermisosConDefaults(DEFAULT_PERMISOS_FORMULARIOS);
        }
      } else {
        if (!body.permisos || typeof body.permisos !== 'object') {
          return res.status(400).json({
            success: false,
            error: 'Debe enviar una configuración válida de permisos.',
          });
        }
        siguienteMapa = mergePermisosConDefaults(body.permisos);

        if (body.adminConfig && typeof body.adminConfig === 'object') {
          siguienteAdminConfig = normalizarAdminConfigServer(body.adminConfig);
          const callerCod = String(body.usuarioCodigo || '').trim().toUpperCase();
          if (callerCod && siguienteAdminConfig.codigosDesactivados.includes(callerCod)) {
            return res.status(400).json({
              success: false,
              error: 'No puede desactivar su propio acceso de administrador mientras tiene la sesión activa.',
            });
          }
          const maestroActual = getMaestroStorage();
          if (Array.isArray(maestroActual) && maestroActual.length > 0) {
            const activosRestantes = contarAdministradoresActivosServer(siguienteAdminConfig);
            if (activosRestantes < 1) {
              return res.status(400).json({
                success: false,
                error: 'Debe permanecer al menos un administrador activo en el sistema.',
              });
            }
          }
        }
      }

      const payloadStorage = buildStoragePayload(siguienteMapa, siguienteAdminConfig);
      savePermisosFormulariosStorage(payloadStorage);

      let syncedToDrive = false;
      let pendingAppsScriptUpdate = false;

      if (driveCfg.webhookUrl) {
        try {
          const sheetData = await callAppsScript(driveCfg.webhookUrl);
          if (sheetData?.supportsPermisosFormularios === true) {
            await callAppsScript(driveCfg.webhookUrl, {
              action: 'guardar_permisos_formularios',
              permisos: payloadStorage,
              actualizadoPor: String(body.usuarioNombre || body.usuarioCodigo || 'Administrador').trim(),
            });
            if (sheetData?.supportsAdminPermisosConfig === true || !body.adminConfig) {
              syncedToDrive = true;
            } else {
              pendingAppsScriptUpdate = true;
            }
          } else {
            pendingAppsScriptUpdate = true;
          }
        } catch (err) {
          pendingAppsScriptUpdate = true;
          console.warn('[permisos] aviso sincronizando con Drive:', err?.message || err);
        }
      }

      return res.status(200).json({
        success: true,
        permisos: siguienteMapa,
        adminConfig: siguienteAdminConfig,
        syncedToDrive,
        pendingAppsScriptUpdate,
      });
    }

    // GET
    const locales = getPermisosFormulariosStorage();
    let permisosFinales = mergePermisosConDefaults(locales);
    let adminConfigFinal = getAdminConfigServer();
    let source = locales ? 'local' : 'default';
    let sheetsSupported = false;
    let needsAppsScriptUpdate = true;

    if (driveCfg.webhookUrl) {
      try {
        const data = await callAppsScript(driveCfg.webhookUrl);
        if (data?.supportsPermisosFormularios === true) {
          sheetsSupported = true;
          needsAppsScriptUpdate = data?.supportsAdminPermisosConfig !== true;
          if (
            data.permisosFormularios &&
            typeof data.permisosFormularios === 'object' &&
            Object.keys(data.permisosFormularios).length > 0
          ) {
            permisosFinales = mergePermisosConDefaults(data.permisosFormularios);
            if (data.permisosFormularios[ADMIN_CONFIG_STORAGE_KEY]) {
              adminConfigFinal = normalizarAdminConfigServer(
                data.permisosFormularios[ADMIN_CONFIG_STORAGE_KEY]
              );
            }
            savePermisosFormulariosStorage(buildStoragePayload(permisosFinales, adminConfigFinal));
            source = 'sheets';
          }
        }
      } catch (e) {
        console.warn('[permisos] lectura desde Apps Script:', e?.message || e);
      }
    }

    return res.status(200).json({
      success: true,
      permisos: permisosFinales,
      adminConfig: adminConfigFinal,
      source,
      sheetsSupported,
      needsAppsScriptUpdate,
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: err.message || 'Error al procesar permisos de formularios',
    });
  }
}

