import {
  getCorreosAutorizadosStorage,
  saveCorreosAutorizadosStorage,
  getDriveConfigStorage,
  getMaestroStorage,
  callAppsScript,
} from '../_lib/storage.js';

export const DEFAULT_CORREOS_AUTORIZADOS = {
  'especiales-personal': {
    correos: ['angela.garcia@mg-consultores.com'],
    soloFijos: true,
  },
  'int-ext': {
    correos: [],
    soloFijos: true,
  },
  'ingresos-seleccion': {
    correos: [],
    soloFijos: true,
  },
  'obsequio-visitantes': {
    correos: [],
    soloFijos: true,
  },
  'solicitud-comunidad': {
    correos: [],
    soloFijos: true,
  },
};

const FORM_KEYS = Object.keys(DEFAULT_CORREOS_AUTORIZADOS);
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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

export function validarYLimpiarCorreos(rawInput) {
  const arr = Array.isArray(rawInput)
    ? rawInput
    : String(rawInput || '').split(/[,;|\n]+/);
  const correos = [];
  const invalidos = [];
  const vistos = new Set();

  for (const item of arr) {
    const limpio = String(item || '').trim().toLowerCase();
    if (!limpio) continue;
    if (!EMAIL_REGEX.test(limpio)) {
      invalidos.push(limpio);
      continue;
    }
    if (!vistos.has(limpio)) {
      vistos.add(limpio);
      correos.push(limpio);
    }
  }

  return { correos, invalidos };
}

export function normalizarConfigCorreoForm(raw, fallback) {
  const base = fallback || { correos: [], soloFijos: true };
  if (!raw || typeof raw !== 'object') {
    return {
      correos: [...base.correos],
      soloFijos: Boolean(base.soloFijos),
    };
  }

  const hasArray = Array.isArray(raw.correos);
  const { correos } = hasArray ? validarYLimpiarCorreos(raw.correos) : { correos: [...base.correos] };

  return {
    correos,
    soloFijos: typeof raw.soloFijos === 'boolean' ? raw.soloFijos : Boolean(base.soloFijos),
  };
}

export function mergeCorreosAutorizadosConDefaults(rawMap) {
  const out = {};
  for (const key of FORM_KEYS) {
    const custom = rawMap && typeof rawMap === 'object' && rawMap[key] ? rawMap[key] : null;
    out[key] = normalizarConfigCorreoForm(custom, DEFAULT_CORREOS_AUTORIZADOS[key]);
  }
  return out;
}

export function obtenerCorreosFijosFormDesdeMapa(formKey, rawMap) {
  const mapa = mergeCorreosAutorizadosConDefaults(rawMap);
  const cfg = mapa[formKey] || { correos: [], soloFijos: true };
  return {
    correos: cfg.correos || [],
    soloFijos: Boolean(cfg.soloFijos),
    correosTexto: (cfg.correos || []).join(', '),
  };
}

export function obtenerCorreosFijosForm(formKey) {
  return obtenerCorreosFijosFormDesdeMapa(formKey, getCorreosAutorizadosStorage());
}

export async function resolverCorreosFijosForm(formKey, sheetDataOpcional = null) {
  let data = sheetDataOpcional;
  if (!data) {
    const driveCfg = getDriveConfigStorage();
    if (driveCfg?.webhookUrl) {
      try {
        data = await callAppsScript(driveCfg.webhookUrl);
      } catch (e) {
        console.warn(`[correos-autorizados] aviso leyendo desde Sheets para ${formKey}:`, e?.message || e);
      }
    }
  }

  if (
    data &&
    data.correosAutorizados &&
    typeof data.correosAutorizados === 'object' &&
    Object.keys(data.correosAutorizados).length > 0 &&
    data.supportsCorreosAutorizados !== false
  ) {
    const mapaActualizado = mergeCorreosAutorizadosConDefaults(data.correosAutorizados);
    saveCorreosAutorizadosStorage(mapaActualizado);
    return obtenerCorreosFijosFormDesdeMapa(formKey, mapaActualizado);
  }

  return obtenerCorreosFijosForm(formKey);
}

export default async function handler(req, res) {
  try {
    const driveCfg = getDriveConfigStorage();

    if (req.method === 'POST') {
      const body = req.body || {};

      if (!verificarEsAdministrador(body.usuarioCodigo, body.usuarioCargo)) {
        return res.status(403).json({
          success: false,
          error: 'Solo los administradores del sistema pueden editar los correos autorizados.',
        });
      }

      let siguienteMapa;
      if (body.action === 'restaurar_defecto') {
        const actuales = mergeCorreosAutorizadosConDefaults(getCorreosAutorizadosStorage());
        const targetKey = String(body.formKey || '').trim();
        if (targetKey && FORM_KEYS.includes(targetKey)) {
          siguienteMapa = {
            ...actuales,
            [targetKey]: normalizarConfigCorreoForm(null, DEFAULT_CORREOS_AUTORIZADOS[targetKey]),
          };
        } else {
          siguienteMapa = mergeCorreosAutorizadosConDefaults(DEFAULT_CORREOS_AUTORIZADOS);
        }
      } else {
        if (!body.correosAutorizados || typeof body.correosAutorizados !== 'object') {
          return res.status(400).json({
            success: false,
            error: 'Debe enviar una configuración válida de correos autorizados.',
          });
        }

        // Validar explícitamente cada lista enviada para reportar correos inválidos
        for (const key of FORM_KEYS) {
          const item = body.correosAutorizados[key];
          if (item && Array.isArray(item.correos)) {
            const { invalidos } = validarYLimpiarCorreos(item.correos);
            if (invalidos.length > 0) {
              return res.status(400).json({
                success: false,
                error: `Correo(s) inválido(s) en "${key}": ${invalidos.join(', ')}`,
              });
            }
          }
        }

        siguienteMapa = mergeCorreosAutorizadosConDefaults(body.correosAutorizados);
      }

      saveCorreosAutorizadosStorage(siguienteMapa);

      let syncedToDrive = false;
      let pendingAppsScriptUpdate = false;

      if (driveCfg.webhookUrl) {
        try {
          const sheetData = await callAppsScript(driveCfg.webhookUrl);
          if (sheetData?.supportsCorreosAutorizados === true) {
            await callAppsScript(driveCfg.webhookUrl, {
              action: 'guardar_correos_autorizados',
              correosAutorizados: siguienteMapa,
              actualizadoPor: String(body.usuarioNombre || body.usuarioCodigo || 'Administrador').trim(),
            });
            syncedToDrive = true;
          } else {
            pendingAppsScriptUpdate = true;
          }
        } catch (err) {
          pendingAppsScriptUpdate = true;
          console.warn('[correos-autorizados] aviso sincronizando con Drive:', err?.message || err);
        }
      }

      return res.status(200).json({
        success: true,
        correosAutorizados: siguienteMapa,
        syncedToDrive,
        pendingAppsScriptUpdate,
      });
    }

    // GET
    const locales = getCorreosAutorizadosStorage();
    let mapaFinal = mergeCorreosAutorizadosConDefaults(locales);
    let source = locales ? 'local' : 'default';
    let sheetsSupported = false;
    let needsAppsScriptUpdate = true;

    if (driveCfg.webhookUrl) {
      try {
        const data = await callAppsScript(driveCfg.webhookUrl);
        if (data?.supportsCorreosAutorizados === true) {
          sheetsSupported = true;
          needsAppsScriptUpdate = false;
          if (
            data.correosAutorizados &&
            typeof data.correosAutorizados === 'object' &&
            Object.keys(data.correosAutorizados).length > 0
          ) {
            mapaFinal = mergeCorreosAutorizadosConDefaults(data.correosAutorizados);
            saveCorreosAutorizadosStorage(mapaFinal);
            source = 'sheets';
          }
        }
      } catch (e) {
        console.warn('[correos-autorizados] lectura desde Apps Script:', e?.message || e);
      }
    }

    return res.status(200).json({
      success: true,
      correosAutorizados: mapaFinal,
      source,
      sheetsSupported,
      needsAppsScriptUpdate,
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: err.message || 'Error al procesar correos autorizados',
    });
  }
}
