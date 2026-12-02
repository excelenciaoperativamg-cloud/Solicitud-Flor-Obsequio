import {
  getCorreosAutorizadosStorage,
  saveCorreosAutorizadosStorage,
  getDriveConfigStorage,
  getMaestroStorage,
  callAppsScript,
} from '../_lib/storage.js';

export const PRODUCTO_CORREO_GRUPOS = ['alstroemeria', 'clavel', 'rosa-bouquet-gypso'];

function crearPorProductoVacio(seed = []) {
  return {
    alstroemeria: [...seed],
    clavel: [...seed],
    'rosa-bouquet-gypso': [...seed],
  };
}

export const DEFAULT_CORREOS_AUTORIZADOS = {
  'especiales-personal': {
    correos: ['angela.garcia@mg-consultores.com'],
    porProducto: crearPorProductoVacio(['angela.garcia@mg-consultores.com']),
    copiaGerenciaPorProducto: crearPorProductoVacio(),
    copiaGerencia: [],
    soloFijos: true,
  },
  'int-ext': {
    correos: [],
    porProducto: crearPorProductoVacio(),
    copiaGerenciaPorProducto: crearPorProductoVacio(),
    copiaGerencia: [],
    soloFijos: true,
  },
  'obsequio-visitantes': {
    correos: [],
    porProducto: crearPorProductoVacio(),
    copiaGerenciaPorProducto: crearPorProductoVacio(),
    copiaGerencia: [],
    soloFijos: true,
  },
  'solicitud-comunidad': {
    correos: [],
    porProducto: crearPorProductoVacio(),
    copiaGerenciaPorProducto: crearPorProductoVacio(),
    copiaGerencia: [],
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

export function obtenerGruposToProductoCorreo(producto) {
  const norm = normalizarTextoComp(producto);
  if (!norm) return [];
  const grupos = [];
  const add = (g) => {
    if (!grupos.includes(g)) grupos.push(g);
  };
  if (norm.includes('ALSTROEMERIA')) add('alstroemeria');
  if (norm.includes('CLAVEL')) add('clavel');
  // Para Gypso, notificar (Para / TO) solo a Destinatarios (Sede MG)
  if (norm.includes('ROSA') || norm.includes('BOUQUET') || norm.includes('GYPSO')) {
    add('rosa-bouquet-gypso');
  }
  return grupos;
}

export function obtenerGruposCcProductoCorreo(producto) {
  const norm = normalizarTextoComp(producto);
  if (!norm) return [];
  const grupos = [];
  const add = (g) => {
    if (!grupos.includes(g)) grupos.push(g);
  };
  if (norm.includes('ALSTROEMERIA')) add('alstroemeria');
  if (norm.includes('CLAVEL')) add('clavel');
  if (norm.includes('ROSA') || norm.includes('BOUQUET')) add('rosa-bouquet-gypso');
  if (norm.includes('GYPSO')) {
    // Gypso reporta copia a Gerencia de las dos sedes: HA y MG
    add('alstroemeria');
    add('rosa-bouquet-gypso');
  }
  return grupos;
}

export function obtenerGruposProductoCorreo(producto) {
  return obtenerGruposToProductoCorreo(producto);
}

export function obtenerGrupoProductoCorreo(producto) {
  const grupos = obtenerGruposToProductoCorreo(producto);
  return grupos.length > 0 ? grupos[0] : null;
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

export function unirCopiaGerenciaPorProducto(mapa) {
  const todos = [
    ...(mapa?.alstroemeria || []),
    ...(mapa?.clavel || []),
    ...(mapa?.['rosa-bouquet-gypso'] || []),
  ];
  return validarYLimpiarCorreos(todos).correos;
}

export function normalizarConfigCorreoForm(raw, fallback) {
  const base = fallback || {
    correos: [],
    porProducto: crearPorProductoVacio(),
    copiaGerenciaPorProducto: crearPorProductoVacio(),
    copiaGerencia: [],
    soloFijos: true,
  };
  if (!raw || typeof raw !== 'object') {
    return {
      correos: [...(base.correos || [])],
      porProducto: {
        alstroemeria: [...(base.porProducto?.alstroemeria || [])],
        clavel: [...(base.porProducto?.clavel || [])],
        'rosa-bouquet-gypso': [...(base.porProducto?.['rosa-bouquet-gypso'] || [])],
      },
      copiaGerenciaPorProducto: {
        alstroemeria: [...(base.copiaGerenciaPorProducto?.alstroemeria || [])],
        clavel: [...(base.copiaGerenciaPorProducto?.clavel || [])],
        'rosa-bouquet-gypso': [...(base.copiaGerenciaPorProducto?.['rosa-bouquet-gypso'] || [])],
      },
      copiaGerencia: [...(base.copiaGerencia || [])],
      soloFijos: Boolean(base.soloFijos),
    };
  }

  const hasCorreos = Array.isArray(raw.correos);
  const legacyCorreos = hasCorreos
    ? validarYLimpiarCorreos(raw.correos).correos
    : [...(base.correos || [])];

  const tienePorProducto = Boolean(raw.porProducto && typeof raw.porProducto === 'object');
  const seedLegacy = tienePorProducto ? [] : legacyCorreos;
  const srcProd = tienePorProducto ? raw.porProducto : {};

  const porProducto = {
    alstroemeria: tienePorProducto
      ? validarYLimpiarCorreos(srcProd.alstroemeria || []).correos
      : [...seedLegacy],
    clavel: tienePorProducto
      ? validarYLimpiarCorreos(srcProd.clavel || []).correos
      : [...seedLegacy],
    'rosa-bouquet-gypso': tienePorProducto
      ? validarYLimpiarCorreos(srcProd['rosa-bouquet-gypso'] || []).correos
      : [...seedLegacy],
  };

  const legacyCopiaGerencia = Array.isArray(raw.copiaGerencia)
    ? validarYLimpiarCorreos(raw.copiaGerencia).correos
    : [...(base.copiaGerencia || [])];

  const tieneCopiaPorProd = Boolean(
    raw.copiaGerenciaPorProducto && typeof raw.copiaGerenciaPorProducto === 'object'
  );
  const srcCcProd = tieneCopiaPorProd ? raw.copiaGerenciaPorProducto : {};

  const copiaGerenciaPorProducto = {
    alstroemeria: tieneCopiaPorProd
      ? validarYLimpiarCorreos(srcCcProd.alstroemeria || []).correos
      : [...legacyCopiaGerencia],
    clavel: tieneCopiaPorProd
      ? validarYLimpiarCorreos(srcCcProd.clavel || []).correos
      : [...legacyCopiaGerencia],
    'rosa-bouquet-gypso': tieneCopiaPorProd
      ? validarYLimpiarCorreos(srcCcProd['rosa-bouquet-gypso'] || []).correos
      : [...legacyCopiaGerencia],
  };

  const copiaGerencia = tieneCopiaPorProd
    ? unirCopiaGerenciaPorProducto(copiaGerenciaPorProducto)
    : legacyCopiaGerencia;

  return {
    correos: legacyCorreos,
    porProducto,
    copiaGerenciaPorProducto,
    copiaGerencia,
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
  const cfg = mapa[formKey] || normalizarConfigCorreoForm(null, DEFAULT_CORREOS_AUTORIZADOS[formKey]);
  return {
    correos: cfg.correos || [],
    porProducto: cfg.porProducto || crearPorProductoVacio(),
    copiaGerenciaPorProducto: cfg.copiaGerenciaPorProducto || crearPorProductoVacio(),
    copiaGerencia: cfg.copiaGerencia || [],
    soloFijos: Boolean(cfg.soloFijos),
    correosTexto: (cfg.correos || []).join(', '),
    ccTexto: (cfg.copiaGerencia || []).join(', '),
  };
}

function deduplicarCorreosLista(lista) {
  const out = [];
  const vistos = new Set();
  for (const raw of lista || []) {
    const c = String(raw || '').trim();
    if (!c) continue;
    const low = c.toLowerCase();
    if (!vistos.has(low)) {
      vistos.add(low);
      out.push(c);
    }
  }
  return out;
}

function obtenerCcCrudosPorGrupos(cfg, grupos) {
  const tieneCopiaPorProd = Boolean(
    cfg?.copiaGerenciaPorProducto && typeof cfg.copiaGerenciaPorProducto === 'object'
  );
  if (grupos.length > 0 && tieneCopiaPorProd) {
    return deduplicarCorreosLista(grupos.flatMap((g) => cfg.copiaGerenciaPorProducto[g] || []));
  }
  return deduplicarCorreosLista(cfg?.copiaGerencia || []);
}

export function resolverDestinatariosDesdeConfig(cfg, producto) {
  const gruposTo = obtenerGruposToProductoCorreo(producto);
  const gruposCc = obtenerGruposCcProductoCorreo(producto);
  const to = deduplicarCorreosLista(gruposTo.flatMap((g) => cfg?.porProducto?.[g] || []));
  const toSet = new Set(to.map((c) => c.toLowerCase()));
  const ccCrudos = obtenerCcCrudosPorGrupos(cfg, gruposCc);
  const cc = ccCrudos.filter((c) => !toSet.has(c.toLowerCase()));
  return {
    grupo: gruposTo[0] || null,
    grupos: gruposTo,
    gruposCc,
    to,
    cc,
    toTexto: to.join(', '),
    ccTexto: cc.join(', '),
    soloFijos: Boolean(cfg?.soloFijos),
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
    data.supportsCorreosPorProducto === true &&
    data.supportsCopiaGerenciaPorProducto === true &&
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

export async function resolverCorreosPorProductoForm(formKey, producto, sheetDataOpcional = null) {
  const cfg = await resolverCorreosFijosForm(formKey, sheetDataOpcional);
  return {
    ...resolverDestinatariosDesdeConfig(cfg, producto),
    cfg,
  };
}

export function agruparItemsPorCorreoProducto(items, cfgForm, fallbackManual = '') {
  const gruposMap = new Map();
  for (const item of items || []) {
    const dest = resolverDestinatariosDesdeConfig(cfgForm, item?.producto);
    let toTexto = '';
    if (cfgForm?.soloFijos && dest.toTexto) {
      toTexto = dest.toTexto;
    } else {
      const notifItem = String(item?.notificado || '').trim();
      const validItem = notifItem && notifItem.includes('@') ? validarYLimpiarCorreos(notifItem).correos.join(', ') : '';
      toTexto = validItem || fallbackManual || dest.toTexto || '';
    }
    const toSet = new Set(validarYLimpiarCorreos(toTexto).correos);
    const ccCrudos = obtenerCcCrudosPorGrupos(cfgForm, dest.gruposCc || []);
    const ccLista = ccCrudos.filter((c) => !toSet.has(c.toLowerCase()));
    const ccTexto = ccLista.join(', ');
    const key = `${toTexto}|||${ccTexto}`;
    if (!gruposMap.has(key)) {
      gruposMap.set(key, {
        to: toTexto,
        cc: ccTexto,
        items: [],
      });
    }
    gruposMap.get(key).items.push(item);
  }
  return Array.from(gruposMap.values());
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
          if (!item || typeof item !== 'object') continue;
          if (Array.isArray(item.correos)) {
            const { invalidos } = validarYLimpiarCorreos(item.correos);
            if (invalidos.length > 0) {
              return res.status(400).json({
                success: false,
                error: `Correo(s) inválido(s) en "${key}": ${invalidos.join(', ')}`,
              });
            }
          }
          if (item.porProducto && typeof item.porProducto === 'object') {
            for (const grupo of PRODUCTO_CORREO_GRUPOS) {
              if (Array.isArray(item.porProducto[grupo])) {
                const { invalidos } = validarYLimpiarCorreos(item.porProducto[grupo]);
                if (invalidos.length > 0) {
                  return res.status(400).json({
                    success: false,
                    error: `Correo(s) inválido(s) en "${key} → ${grupo}": ${invalidos.join(', ')}`,
                  });
                }
              }
            }
          }
          if (item.copiaGerenciaPorProducto && typeof item.copiaGerenciaPorProducto === 'object') {
            for (const grupo of PRODUCTO_CORREO_GRUPOS) {
              if (Array.isArray(item.copiaGerenciaPorProducto[grupo])) {
                const { invalidos } = validarYLimpiarCorreos(item.copiaGerenciaPorProducto[grupo]);
                if (invalidos.length > 0) {
                  return res.status(400).json({
                    success: false,
                    error: `Correo(s) inválido(s) en "Copia Gerencia (${key} → ${grupo})": ${invalidos.join(', ')}`,
                  });
                }
              }
            }
          }
          if (Array.isArray(item.copiaGerencia)) {
            const { invalidos } = validarYLimpiarCorreos(item.copiaGerencia);
            if (invalidos.length > 0) {
              return res.status(400).json({
                success: false,
                error: `Correo(s) inválido(s) en "Copia Gerencia (${key})": ${invalidos.join(', ')}`,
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
          if (
            sheetData?.supportsCorreosPorProducto === true &&
            sheetData?.supportsCopiaGerenciaPorProducto === true
          ) {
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
        if (
          data?.supportsCorreosPorProducto === true &&
          data?.supportsCopiaGerenciaPorProducto === true
        ) {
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
