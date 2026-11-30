import {
  CorreoAutorizadoConfig,
  CorreoAutorizadoFormKey,
  CorreosAutorizadosMap,
  EstadoSolicitudGeneral,
} from '../types';

export const ESTADOS_SOLICITUD_GENERAL: EstadoSolicitudGeneral[] = [
  'Pendiente Aprobación',
  'Aprobado',
  'No Aprobado',
];

export const EMAIL_CORREO_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const FORMULARIOS_CORREOS_META: Array<{
  key: CorreoAutorizadoFormKey;
  nombre: string;
  descripcion: string;
  defaultCorreos: string[];
}> = [
  {
    key: 'especiales-personal',
    nombre: 'Especiales Personal',
    descripcion:
      'Correos fijos para notificación inicial y copia de respuesta de autorización (por defecto angela.garcia@mg-consultores.com).',
    defaultCorreos: ['angela.garcia@mg-consultores.com'],
  },
  {
    key: 'int-ext',
    nombre: 'Especiales Empresa',
    descripcion:
      'Correos fijos para recibir la notificación de solicitudes registradas en Especiales Empresa.',
    defaultCorreos: [],
  },
  {
    key: 'ingresos-seleccion',
    nombre: 'Ingresos Personal',
    descripcion:
      'Correos fijos para notificar entregas de flor correspondientes a ingresos de personal.',
    defaultCorreos: [],
  },
  {
    key: 'obsequio-visitantes',
    nombre: 'Obsequio Visitantes',
    descripcion:
      'Correos fijos para notificar solicitudes de obsequio para visitantes.',
    defaultCorreos: [],
  },
  {
    key: 'solicitud-comunidad',
    nombre: 'Solicitud Comunidad',
    descripcion:
      'Correos fijos para notificar solicitudes de apoyo y entregas a la comunidad.',
    defaultCorreos: [],
  },
];

export const DEFAULT_CORREOS_AUTORIZADOS: CorreosAutorizadosMap = {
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

export function clonarCorreosAutorizados(
  raw?: Partial<Record<CorreoAutorizadoFormKey, Partial<CorreoAutorizadoConfig>>> | null
): CorreosAutorizadosMap {
  const out = {} as CorreosAutorizadosMap;
  for (const meta of FORMULARIOS_CORREOS_META) {
    const def = DEFAULT_CORREOS_AUTORIZADOS[meta.key];
    const src = raw && typeof raw === 'object' ? raw[meta.key] : undefined;
    if (src && typeof src === 'object') {
      out[meta.key] = {
        correos: Array.isArray(src.correos)
          ? sanitizarListaCorreos(src.correos, def.correos)
          : [...def.correos],
        soloFijos: typeof src.soloFijos === 'boolean' ? src.soloFijos : def.soloFijos,
      };
    } else {
      out[meta.key] = {
        correos: [...def.correos],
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
