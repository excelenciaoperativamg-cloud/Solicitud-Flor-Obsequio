import {
  CorreoAutorizadoConfig,
  CorreoAutorizadoFormKey,
  CorreosAutorizadosMap,
  CorreosPorProductoMap,
  EstadoEntregaSolicitud,
  EstadoSolicitudGeneral,
  GrupoProductoCorreoKey,
} from '../types';

export const ESTADOS_SOLICITUD_GENERAL: EstadoSolicitudGeneral[] = [
  'Pendiente Aprobación',
  'Aprobado',
  'No Aprobado',
  'Cancelado',
];

export const ESTADOS_ENTREGA_SOLICITUD: EstadoEntregaSolicitud[] = [
  'En Espera',
  'Entregado',
  'Cancelado',
];

export const EMAIL_CORREO_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const GRUPOS_PRODUCTO_CORREO_META: Array<{
  key: GrupoProductoCorreoKey;
  nombre: string;
  subtitulo: string;
  sedeLabel: string;
  gerenciaLabel: string;
}> = [
  {
    key: 'alstroemeria',
    nombre: 'Alstroemeria',
    subtitulo:
      'Destinatarios (Para / TO) para Alstroemeria; copia a Gerencia HA (CC) cuando la solicitud incluye Alstroemeria o Gypso.',
    sedeLabel: 'Sede HA',
    gerenciaLabel: 'Gerencia HA',
  },
  {
    key: 'clavel',
    nombre: 'Clavel',
    subtitulo:
      'Destinatarios (Para / TO) y copia a Gerencia SC (CC) cuando la solicitud incluye Clavel.',
    sedeLabel: 'Sede SC',
    gerenciaLabel: 'Gerencia SC',
  },
  {
    key: 'rosa-bouquet-gypso',
    nombre: 'Rosa, Rosa Color, Rosa Roja, Bouquet y Gypso',
    subtitulo:
      'Destinatarios (Para / TO) y copia a Gerencia MG (CC) para Rosa, Rosa (Color), Rosa (Roja), Bouquet o Gypso.',
    sedeLabel: 'Sede MG',
    gerenciaLabel: 'Gerencia MG',
  },
];

export const FORMULARIOS_CORREOS_META: Array<{
  key: CorreoAutorizadoFormKey;
  nombre: string;
  descripcion: string;
  defaultCorreos: string[];
}> = [
  {
    key: 'especiales-personal',
    nombre: 'Solicitud Especial',
    descripcion:
      'Correos fijos por producto para notificación inicial y copia de respuesta de autorización, con copia independiente a cada Gerencia (HA, SC, MG).',
    defaultCorreos: ['angela.garcia@mg-consultores.com'],
  },
  {
    key: 'int-ext',
    nombre: 'Solicitud Empresa',
    descripcion:
      'Correos fijos por producto para recibir notificaciones de Solicitud Empresa, con copia independiente a cada Gerencia (HA, SC, MG).',
    defaultCorreos: [],
  },
  {
    key: 'obsequio-visitantes',
    nombre: 'Obsequio Visitantes',
    descripcion:
      'Correos fijos por producto para notificar solicitudes de obsequio para visitantes, con copia independiente a cada Gerencia (HA, SC, MG).',
    defaultCorreos: [],
  },
  {
    key: 'solicitud-comunidad',
    nombre: 'Solicitud Comunidad',
    descripcion:
      'Correos fijos por producto para notificar solicitudes de apoyo a la comunidad, con copia independiente a cada Gerencia (HA, SC, MG).',
    defaultCorreos: [],
  },
];

function crearPorProductoVacio(seed: string[] = []): CorreosPorProductoMap {
  return {
    alstroemeria: [...seed],
    clavel: [...seed],
    'rosa-bouquet-gypso': [...seed],
  };
}

export const DEFAULT_CORREOS_AUTORIZADOS: CorreosAutorizadosMap = {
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

function normalizarProductoClave(producto?: string): string {
  return String(producto || '')
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function obtenerGruposToProductoCorreo(producto?: string): GrupoProductoCorreoKey[] {
  const norm = normalizarProductoClave(producto);
  if (!norm) return [];

  const grupos: GrupoProductoCorreoKey[] = [];
  const add = (key: GrupoProductoCorreoKey) => {
    if (!grupos.includes(key)) grupos.push(key);
  };

  if (norm.includes('ALSTROEMERIA')) add('alstroemeria');
  if (norm.includes('CLAVEL')) add('clavel');
  // Para Gypso, notificar (Para / TO) solo a Destinatarios (Sede MG)
  if (norm.includes('ROSA') || norm.includes('BOUQUET') || norm.includes('GYPSO')) {
    add('rosa-bouquet-gypso');
  }
  return grupos;
}

export function obtenerGruposCcProductoCorreo(producto?: string): GrupoProductoCorreoKey[] {
  const norm = normalizarProductoClave(producto);
  if (!norm) return [];

  const grupos: GrupoProductoCorreoKey[] = [];
  const add = (key: GrupoProductoCorreoKey) => {
    if (!grupos.includes(key)) grupos.push(key);
  };

  if (norm.includes('ALSTROEMERIA')) add('alstroemeria');
  if (norm.includes('CLAVEL')) add('clavel');
  if (norm.includes('ROSA') || norm.includes('BOUQUET')) add('rosa-bouquet-gypso');
  if (norm.includes('GYPSO')) {
    // Gypso reporta copia a Gerencia de ambas sedes: HA y MG
    add('alstroemeria');
    add('rosa-bouquet-gypso');
  }
  return grupos;
}

export function obtenerGruposProductoCorreo(producto?: string): GrupoProductoCorreoKey[] {
  return obtenerGruposToProductoCorreo(producto);
}

export function obtenerGrupoProductoCorreo(producto?: string): GrupoProductoCorreoKey | null {
  const grupos = obtenerGruposToProductoCorreo(producto);
  return grupos.length > 0 ? grupos[0] : null;
}

export function parsearCorreosTexto(raw: string): {
  correos: string[];
  invalidos: string[];
  normalizado: string;
} {
  const partes = String(raw || '')
    .split(/[,;|\n]+/)
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean);
  const correos: string[] = [];
  const invalidos: string[] = [];
  const vistos = new Set<string>();

  for (const item of partes) {
    if (!EMAIL_CORREO_REGEX.test(item)) {
      invalidos.push(item);
      continue;
    }
    if (!vistos.has(item)) {
      vistos.add(item);
      correos.push(item);
    }
  }

  return {
    correos,
    invalidos,
    normalizado: correos.join(', '),
  };
}

function sanitizarListaCorreos(arr: unknown, fallback: string[]): string[] {
  if (!Array.isArray(arr)) return [...fallback];
  const { correos } = parsearCorreosTexto(arr.map((x) => String(x || '')).join(','));
  return correos;
}

export function unirCopiaGerenciaPorProducto(mapa: CorreosPorProductoMap): string[] {
  const todos = [
    ...(mapa.alstroemeria || []),
    ...(mapa.clavel || []),
    ...(mapa['rosa-bouquet-gypso'] || []),
  ];
  return parsearCorreosTexto(todos.join(',')).correos;
}

export function clonarCorreosAutorizados(
  raw?: Partial<Record<CorreoAutorizadoFormKey, Partial<CorreoAutorizadoConfig>>> | null
): CorreosAutorizadosMap {
  const out = {} as CorreosAutorizadosMap;
  for (const meta of FORMULARIOS_CORREOS_META) {
    const def = DEFAULT_CORREOS_AUTORIZADOS[meta.key];
    const src = raw && typeof raw === 'object' ? raw[meta.key] : undefined;
    if (src && typeof src === 'object') {
      const legacyCorreos = Array.isArray(src.correos)
        ? sanitizarListaCorreos(src.correos, def.correos)
        : [...def.correos];
      const tienePorProducto = Boolean(src.porProducto && typeof src.porProducto === 'object');
      const srcProd = tienePorProducto ? (src.porProducto as Partial<CorreosPorProductoMap>) : {};
      const seedSiLegacy = tienePorProducto ? [] : legacyCorreos;

      const porProducto: CorreosPorProductoMap = {
        alstroemeria: tienePorProducto
          ? sanitizarListaCorreos(srcProd.alstroemeria, [])
          : [...seedSiLegacy],
        clavel: tienePorProducto ? sanitizarListaCorreos(srcProd.clavel, []) : [...seedSiLegacy],
        'rosa-bouquet-gypso': tienePorProducto
          ? sanitizarListaCorreos(srcProd['rosa-bouquet-gypso'], [])
          : [...seedSiLegacy],
      };

      const legacyCopiaGerencia = Array.isArray(src.copiaGerencia)
        ? sanitizarListaCorreos(src.copiaGerencia, [])
        : [...def.copiaGerencia];
      const tieneCopiaPorProd = Boolean(
        src.copiaGerenciaPorProducto && typeof src.copiaGerenciaPorProducto === 'object'
      );
      const srcCcProd = tieneCopiaPorProd
        ? (src.copiaGerenciaPorProducto as Partial<CorreosPorProductoMap>)
        : {};
      const copiaGerenciaPorProducto: CorreosPorProductoMap = {
        alstroemeria: tieneCopiaPorProd
          ? sanitizarListaCorreos(srcCcProd.alstroemeria, [])
          : [...legacyCopiaGerencia],
        clavel: tieneCopiaPorProd
          ? sanitizarListaCorreos(srcCcProd.clavel, [])
          : [...legacyCopiaGerencia],
        'rosa-bouquet-gypso': tieneCopiaPorProd
          ? sanitizarListaCorreos(srcCcProd['rosa-bouquet-gypso'], [])
          : [...legacyCopiaGerencia],
      };

      const copiaGerenciaUnificada = tieneCopiaPorProd
        ? unirCopiaGerenciaPorProducto(copiaGerenciaPorProducto)
        : legacyCopiaGerencia;

      out[meta.key] = {
        correos: legacyCorreos,
        porProducto,
        copiaGerenciaPorProducto,
        copiaGerencia: copiaGerenciaUnificada,
        soloFijos: typeof src.soloFijos === 'boolean' ? src.soloFijos : def.soloFijos,
      };
    } else {
      out[meta.key] = {
        correos: [...def.correos],
        porProducto: {
          alstroemeria: [...def.porProducto.alstroemeria],
          clavel: [...def.porProducto.clavel],
          'rosa-bouquet-gypso': [...def.porProducto['rosa-bouquet-gypso']],
        },
        copiaGerenciaPorProducto: {
          alstroemeria: [...def.copiaGerenciaPorProducto.alstroemeria],
          clavel: [...def.copiaGerenciaPorProducto.clavel],
          'rosa-bouquet-gypso': [...def.copiaGerenciaPorProducto['rosa-bouquet-gypso']],
        },
        copiaGerencia: [...def.copiaGerencia],
        soloFijos: def.soloFijos,
      };
    }
  }
  return out;
}

export function formatearCorreosFijos(config?: CorreoAutorizadoConfig | null): string {
  if (!config || !Array.isArray(config.correos) || config.correos.length === 0) return '';
  return config.correos
    .map((c) => String(c || '').trim())
    .filter(Boolean)
    .join(', ');
}

export interface DestinatariosProductoDetalle {
  grupo: GrupoProductoCorreoKey;
  nombreGrupo: string;
  sedeLabel: string;
  gerenciaLabel: string;
  productos: string[];
  to: string[];
  cc: string[];
}

export interface DestinatariosPorProductosResueltos {
  to: string[];
  cc: string[];
  toTexto: string;
  ccTexto: string;
  grupos: DestinatariosProductoDetalle[];
  todosTienenDestinatario: boolean;
  algunoTieneDestinatario: boolean;
}

export function resolverDestinatariosPorProductos(
  config: CorreoAutorizadoConfig | undefined | null,
  productos: string[]
): DestinatariosPorProductosResueltos {
  const tieneCopiaPorProd = Boolean(
    config?.copiaGerenciaPorProducto && typeof config.copiaGerenciaPorProducto === 'object'
  );
  const ccLegacy = Array.isArray(config?.copiaGerencia)
    ? config!.copiaGerencia.map((c) => String(c || '').trim()).filter(Boolean)
    : [];

  const gruposMap = new Map<GrupoProductoCorreoKey, DestinatariosProductoDetalle>();
  const ccGruposSet = new Set<GrupoProductoCorreoKey>();

  for (const prod of productos) {
    const gruposToProd = obtenerGruposToProductoCorreo(prod);
    for (const grupo of gruposToProd) {
      let entry = gruposMap.get(grupo);
      if (!entry) {
        const meta = GRUPOS_PRODUCTO_CORREO_META.find((g) => g.key === grupo);
        const listaTo =
          config?.porProducto && Array.isArray(config.porProducto[grupo])
            ? config.porProducto[grupo].map((c) => String(c || '').trim()).filter(Boolean)
            : [];
        const listaCc = tieneCopiaPorProd
          ? (config!.copiaGerenciaPorProducto[grupo] || [])
              .map((c) => String(c || '').trim())
              .filter(Boolean)
          : ccLegacy;
        entry = {
          grupo,
          nombreGrupo: meta?.nombre || grupo,
          sedeLabel: meta?.sedeLabel || '',
          gerenciaLabel: meta?.gerenciaLabel || 'Gerencia',
          productos: [],
          to: listaTo,
          cc: listaCc,
        };
        gruposMap.set(grupo, entry);
      }
      if (!entry.productos.includes(prod)) {
        entry.productos.push(prod);
      }
    }

    for (const ccGrupo of obtenerGruposCcProductoCorreo(prod)) {
      ccGruposSet.add(ccGrupo);
    }
  }

  const grupos = Array.from(gruposMap.values());
  const toSet = new Set<string>();
  const toList: string[] = [];
  for (const g of grupos) {
    for (const correo of g.to) {
      const low = correo.toLowerCase();
      if (!toSet.has(low)) {
        toSet.add(low);
        toList.push(correo);
      }
    }
  }

  const ccSource =
    ccGruposSet.size > 0
      ? tieneCopiaPorProd
        ? Array.from(ccGruposSet).flatMap((g) =>
            (config!.copiaGerenciaPorProducto[g] || [])
              .map((c) => String(c || '').trim())
              .filter(Boolean)
          )
        : ccLegacy
      : ccLegacy;
  const ccSet = new Set<string>();
  const ccList: string[] = [];
  for (const correo of ccSource) {
    const low = correo.toLowerCase();
    if (!ccSet.has(low) && !toSet.has(low)) {
      ccSet.add(low);
      ccList.push(correo);
    }
  }

  const todosTienenDestinatario = grupos.length > 0 && grupos.every((g) => g.to.length > 0);
  const algunoTieneDestinatario = grupos.some((g) => g.to.length > 0);

  return {
    to: toList,
    cc: ccList,
    toTexto: toList.join(', '),
    ccTexto: ccList.join(', '),
    grupos,
    todosTienenDestinatario,
    algunoTieneDestinatario,
  };
}
