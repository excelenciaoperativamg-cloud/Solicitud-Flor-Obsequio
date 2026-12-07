import {
  TrabajadorMaestro,
  FormularioPermisoKey,
  PermisoFormulario,
  PermisosFormulariosMap,
  AdminPermisosConfig,
} from '../types';

export function normalizarTextoRol(s: string): string {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface FormularioMeta {
  key: FormularioPermisoKey;
  nombre: string;
  modulo: string;
  descripcion: string;
}

export const FORMULARIOS_PERMISOS_META: FormularioMeta[] = [
  {
    key: 'formulario',
    nombre: 'Solicitud Ramo',
    modulo: 'Solicitud Ramo',
    descripcion: 'Formulario principal de solicitud semanal de flor para colaboradores.',
  },
  {
    key: 'especiales-personal',
    nombre: 'Solicitud Especial',
    modulo: 'Solicitud Especial',
    descripcion: 'Solicitudes especiales de trabajadores con carta de solicitud adjunta.',
  },
  {
    key: 'int-ext',
    nombre: 'Solicitud Empresa',
    modulo: 'Solicitud Empresa',
    descripcion: 'Solicitudes internas o especiales registradas a nombre de la empresa.',
  },
  {
    key: 'obsequio-visitantes',
    nombre: 'Obsequio Visitantes',
    modulo: 'Obsequio Visitantes',
    descripcion: 'Solicitudes de obsequio de flor para visitantes externos o institucionales.',
  },
  {
    key: 'solicitud-comunidad',
    nombre: 'Solicitud Comunidad',
    modulo: 'Solicitud Comunidad',
    descripcion: 'Solicitudes de obsequio de flor dirigidas a entidades y comunidad.',
  },
  {
    key: 'solicitudes',
    nombre: 'Resumen Solicitud',
    modulo: 'Solicitud Ramo',
    descripcion: 'Tabla consolidada con el resumen de solicitudes personales registradas.',
  },
  {
    key: 'consolidado',
    nombre: 'Consolidado',
    modulo: 'Consolidado',
    descripcion:
      'Módulo consolidado de Solicitud Especial, Solicitud Empresa, Obsequio Visitantes y Solicitud Comunidad.',
  },
];

export const DEFAULT_PERMISOS_FORMULARIOS: PermisosFormulariosMap = {
  formulario: {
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
  'especiales-personal': {
    todos: true,
    cargos: [],
    palabrasClaveCargo: [],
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
  'obsequio-visitantes': {
    todos: false,
    cargos: [],
    palabrasClaveCargo: ['DIRECTOR', 'ANALISTA GESTIÓN HUMANA'],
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

export const DEFAULT_ADMIN_PERMISOS_CONFIG: AdminPermisosConfig = {
  codigosAdicionales: [],
  codigosDesactivados: [],
  requerirCedula: true,
};

function limpiarListaCodigos(lista?: unknown): string[] {
  if (!Array.isArray(lista)) return [];
  const vistos = new Set<string>();
  const salida: string[] = [];
  for (const item of lista) {
    const cod = String(item || '').trim().toUpperCase();
    if (!cod || vistos.has(cod)) continue;
    vistos.add(cod);
    salida.push(cod);
  }
  return salida;
}

export function clonarAdminPermisosConfig(
  origen?: Partial<AdminPermisosConfig> | null
): AdminPermisosConfig {
  return {
    codigosAdicionales: limpiarListaCodigos(origen?.codigosAdicionales),
    codigosDesactivados: limpiarListaCodigos(origen?.codigosDesactivados),
    requerirCedula:
      typeof origen?.requerirCedula === 'boolean'
        ? origen.requerirCedula
        : DEFAULT_ADMIN_PERMISOS_CONFIG.requerirCedula,
  };
}

let adminPermisosConfigCache: AdminPermisosConfig = clonarAdminPermisosConfig(
  DEFAULT_ADMIN_PERMISOS_CONFIG
);

export function setAdminPermisosConfigCache(
  config?: Partial<AdminPermisosConfig> | null
): AdminPermisosConfig {
  adminPermisosConfigCache = clonarAdminPermisosConfig(config);
  return adminPermisosConfigCache;
}

export function getAdminPermisosConfigCache(): AdminPermisosConfig {
  return adminPermisosConfigCache;
}

function clonarReglaPermiso(regla?: Partial<PermisoFormulario>): PermisoFormulario {
  return {
    todos: Boolean(regla?.todos),
    cargos: Array.isArray(regla?.cargos) ? [...regla.cargos] : [],
    palabrasClaveCargo: Array.isArray(regla?.palabrasClaveCargo)
      ? [...regla.palabrasClaveCargo]
      : [],
    codigos: Array.isArray(regla?.codigos) ? [...regla.codigos] : [],
    codigosExcluidos: Array.isArray(regla?.codigosExcluidos)
      ? [...regla.codigosExcluidos]
      : [],
  };
}

export function clonarPermisosFormularios(
  origen?: Partial<Record<FormularioPermisoKey, Partial<PermisoFormulario>>> | null
): PermisosFormulariosMap {
  const resultado = {} as PermisosFormulariosMap;
  for (const meta of FORMULARIOS_PERMISOS_META) {
    const k = meta.key;
    const custom = origen && origen[k] ? origen[k] : undefined;
    resultado[k] = clonarReglaPermiso(custom || DEFAULT_PERMISOS_FORMULARIOS[k]);
  }
  return resultado;
}

let permisosFormulariosCache: PermisosFormulariosMap = clonarPermisosFormularios(
  DEFAULT_PERMISOS_FORMULARIOS
);

export function setPermisosFormulariosCache(
  permisos?: Partial<Record<FormularioPermisoKey, Partial<PermisoFormulario>>> | null
): PermisosFormulariosMap {
  permisosFormulariosCache = clonarPermisosFormularios(permisos);
  return permisosFormulariosCache;
}

export function getPermisosFormulariosCache(): PermisosFormulariosMap {
  return permisosFormulariosCache;
}

/**
 * Indica si el cargo corresponde por defecto a un administrador del sistema.
 */
export function esCargoAdministradorPorDefecto(trabajador?: TrabajadorMaestro | null): boolean {
  if (!trabajador) return false;
  const cargo = normalizarTextoRol(trabajador.cargo || '');
  if (
    cargo.includes('analista') &&
    cargo.includes('gestion') &&
    cargo.includes('informacion')
  ) {
    return true;
  }
  return cargo === 'administrador' || cargo.startsWith('administrador ');
}

/**
 * Administradores del sistema activos:
 * Incluye cargos administrativos por defecto (ANALISTA GESTIÓN DE INFORMACIÓN EAI / Administrador)
 * y colaboradores asignados manualmente, excluyendo aquellos desactivados en Permisos Formularios.
 */
export function esAdministradorSistema(
  trabajador?: TrabajadorMaestro | null,
  adminConfig?: AdminPermisosConfig | null
): boolean {
  if (!trabajador || trabajador.activo === false) return false;

  const cfg = adminConfig || adminPermisosConfigCache || DEFAULT_ADMIN_PERMISOS_CONFIG;
  const codigo = String(trabajador.codigo || '').trim().toUpperCase();

  if (
    codigo &&
    Array.isArray(cfg.codigosDesactivados) &&
    cfg.codigosDesactivados.some((c) => String(c || '').trim().toUpperCase() === codigo)
  ) {
    return false;
  }

  if (esCargoAdministradorPorDefecto(trabajador)) {
    return true;
  }

  if (
    codigo &&
    Array.isArray(cfg.codigosAdicionales) &&
    cfg.codigosAdicionales.some((c) => String(c || '').trim().toUpperCase() === codigo)
  ) {
    return true;
  }

  return false;
}

/**
 * Roles con acceso a pestañas administrativas y a la hoja de Drive:
 * - Administradores del sistema activos
 * - Auxiliar de Gestión humana (o área Gestión Humana)
 * - Cargos administrativos de Poscosecha (Auxiliar, Líder, Supervisor, Director)
 * No incluye operarios de línea aunque digan "Poscosecha" en el cargo.
 */
export function esRolAdmin(
  trabajador?: TrabajadorMaestro | null,
  adminConfig?: AdminPermisosConfig | null
): boolean {
  if (!trabajador || trabajador.activo === false) return false;
  if (esAdministradorSistema(trabajador, adminConfig)) return true;

  const cargo = normalizarTextoRol(trabajador.cargo || '');
  const area = normalizarTextoRol(trabajador.area || '');
  const full = `${cargo} ${area}`;

  if (full.includes('gestion humana') || full.includes('auxiliar de gestion')) {
    return true;
  }

  if (cargo === 'poscosecha') {
    return true;
  }

  if (full.includes('poscosecha')) {
    const esAdminPoscosecha =
      full.includes('auxiliar') ||
      full.includes('lider') ||
      full.includes('supervisor') ||
      full.includes('director') ||
      full.includes('coordinador');
    if (esAdminPoscosecha) return true;
  }

  return false;
}

/**
 * Controla si el usuario puede visualizar la sección "Actualizar Maestro" (Hoja Maestro).
 * Exclusivo para administradores del sistema activos.
 */
export function puedeVerHojaMaestro(
  trabajador?: TrabajadorMaestro | null,
  adminConfig?: AdminPermisosConfig | null
): boolean {
  return esAdministradorSistema(trabajador, adminConfig);
}

/**
 * Verifica si el trabajador tiene el cargo de DIRECTOR POSCOSECHA,
 * quien tiene habilitado el formulario todos los días de la semana.
 */
export function esDirectorPoscosecha(trabajador?: TrabajadorMaestro | null): boolean {
  if (!trabajador) return false;
  const cargo = normalizarTextoRol(trabajador.cargo || '');
  return cargo.includes('director') && cargo.includes('poscosecha');
}

/**
 * Verifica si el trabajador tiene habilitado el formulario todos los días de la semana:
 * - DIRECTOR POSCOSECHA
 * - ANALISTA GESTIÓN DE INFORMACIÓN EAI
 * - Usuario de prueba (1234)
 */
export function tieneFormularioTodosLosDias(trabajador?: TrabajadorMaestro | null): boolean {
  if (!trabajador) return false;
  const codigo = String(trabajador.codigo || '').trim().toUpperCase();
  if (codigo === '1234') return true;
  if (esDirectorPoscosecha(trabajador)) return true;

  const cargo = normalizarTextoRol(trabajador.cargo || '');
  return (
    cargo.includes('analista') &&
    cargo.includes('gestion') &&
    cargo.includes('informacion')
  );
}

/**
 * Verifica si el trabajador tiene el cargo ANALISTA GESTIÓN HUMANA (incluye variantes como 1 EAI, 2 EAI, 3 EAI).
 */
export function esAnalistaGestionHumana(trabajador?: TrabajadorMaestro | null): boolean {
  if (!trabajador) return false;
  const cargo = normalizarTextoRol(trabajador.cargo || '');
  return (
    cargo.includes('analista') &&
    cargo.includes('gestion') &&
    cargo.includes('humana')
  );
}

/**
 * Evalúa si un colaborador tiene permiso para acceder a un formulario específico
 * según la configuración editable por el administrador.
 * Los administradores del sistema siempre conservan acceso.
 */
export function evaluarPermisoFormulario(
  trabajador: TrabajadorMaestro | null | undefined,
  formKey: FormularioPermisoKey,
  permisosMap?: PermisosFormulariosMap | null,
  adminConfig?: AdminPermisosConfig | null
): boolean {
  if (!trabajador) return false;
  if (esAdministradorSistema(trabajador, adminConfig)) return true;

  const codigoTrab = String(trabajador.codigo || '').trim().toUpperCase();
  if ((formKey === 'formulario' || formKey === 'int-ext') && codigoTrab === '1234') return true;

  const mapa = permisosMap || permisosFormulariosCache || DEFAULT_PERMISOS_FORMULARIOS;
  const regla = mapa[formKey] || DEFAULT_PERMISOS_FORMULARIOS[formKey];
  if (!regla) return false;

  if (
    Array.isArray(regla.codigosExcluidos) &&
    regla.codigosExcluidos.some((c) => String(c || '').trim().toUpperCase() === codigoTrab)
  ) {
    return false;
  }

  if (regla.todos) return true;

  if (
    codigoTrab &&
    Array.isArray(regla.codigos) &&
    regla.codigos.some((c) => String(c || '').trim().toUpperCase() === codigoTrab)
  ) {
    return true;
  }

  const cargoTrab = normalizarTextoRol(trabajador.cargo || '');
  if (!cargoTrab) return false;

  if (
    Array.isArray(regla.cargos) &&
    regla.cargos.some((c) => normalizarTextoRol(c) === cargoTrab)
  ) {
    return true;
  }

  if (
    Array.isArray(regla.palabrasClaveCargo) &&
    regla.palabrasClaveCargo.some((kw) => {
      const kwNorm = normalizarTextoRol(kw);
      return kwNorm.length > 0 && cargoTrab.includes(kwNorm);
    })
  ) {
    return true;
  }

  return false;
}

export function puedeVerSolicitudPersonal(
  trabajador?: TrabajadorMaestro | null,
  permisosMap?: PermisosFormulariosMap | null
): boolean {
  return evaluarPermisoFormulario(trabajador, 'formulario', permisosMap);
}

export function puedeVerSolicitudIntExt(
  trabajador?: TrabajadorMaestro | null,
  permisosMap?: PermisosFormulariosMap | null
): boolean {
  return evaluarPermisoFormulario(trabajador, 'int-ext', permisosMap);
}

export function puedeVerMenuLateral(trabajador?: TrabajadorMaestro | null): boolean {
  return Boolean(trabajador);
}

export function puedeVerResumenSolicitud(
  trabajador?: TrabajadorMaestro | null,
  permisosMap?: PermisosFormulariosMap | null
): boolean {
  return evaluarPermisoFormulario(trabajador, 'solicitudes', permisosMap);
}

export function puedeVerEspecialesPersonal(
  trabajador?: TrabajadorMaestro | null,
  permisosMap?: PermisosFormulariosMap | null
): boolean {
  return evaluarPermisoFormulario(trabajador, 'especiales-personal', permisosMap);
}

export function puedeVerRegistrosEspecialesPersonal(
  trabajador?: TrabajadorMaestro | null
): boolean {
  return Boolean(trabajador);
}

export function puedeVerTodosRegistrosEspecialesPersonal(
  trabajador?: TrabajadorMaestro | null
): boolean {
  if (!trabajador) return false;
  return esAdministradorSistema(trabajador) || esAnalistaGestionHumana(trabajador);
}

export function puedeEditarEstadoEspecialesPersonal(
  trabajador?: TrabajadorMaestro | null
): boolean {
  if (!trabajador) return false;
  return esAdministradorSistema(trabajador) || esAnalistaGestionHumana(trabajador);
}

export function puedeVerSolicitudComunidad(
  trabajador?: TrabajadorMaestro | null,
  permisosMap?: PermisosFormulariosMap | null
): boolean {
  return evaluarPermisoFormulario(trabajador, 'solicitud-comunidad', permisosMap);
}

export function puedeVerObsequioVisitantes(
  trabajador?: TrabajadorMaestro | null,
  permisosMap?: PermisosFormulariosMap | null
): boolean {
  return evaluarPermisoFormulario(trabajador, 'obsequio-visitantes', permisosMap);
}

export function puedeVerConsolidado(
  trabajador?: TrabajadorMaestro | null,
  permisosMap?: PermisosFormulariosMap | null
): boolean {
  return evaluarPermisoFormulario(trabajador, 'consolidado', permisosMap);
}

export function puedeEditarEstadoConsolidado(
  trabajador?: TrabajadorMaestro | null,
  permisosMap?: PermisosFormulariosMap | null
): boolean {
  if (!trabajador) return false;
  return (
    esAdministradorSistema(trabajador) ||
    esAnalistaGestionHumana(trabajador) ||
    puedeVerConsolidado(trabajador, permisosMap)
  );
}

/**
 * Permite cambiar Si / No en Reclamo Ramo (Registro Histórico de Flores de Obsequio):
 * - Auxiliares de Poscosecha
 * - Jefes de Poscosecha
 * - Directores de Poscosecha
 * - Administradores del sistema
 */
export function puedeEditarReclamoRamo(trabajador?: TrabajadorMaestro | null): boolean {
  if (!trabajador) return false;
  if (esAdministradorSistema(trabajador)) return true;

  const cargo = normalizarTextoRol(trabajador.cargo || '');
  if (!cargo) return false;

  return (
    cargo.includes('poscosecha') &&
    (cargo.includes('auxiliar') || cargo.includes('jefe') || cargo.includes('director'))
  );
}

