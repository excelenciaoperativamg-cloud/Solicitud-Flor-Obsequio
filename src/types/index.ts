export type Sede = 'Sede MG' | 'Sede HA' | 'Sede SC';

export type FlowerType = 'Rosa' | 'Clavel' | 'Alstroemeria' | 'Gypso';

export type ProductType = 'ramo' | 'bouquet';

export type SolicitudEstado =
  | 'Si'
  | 'No'
  | 'Registrada'
  | 'Aprobada'
  | 'Entregada'
  | 'Cancelada';

export interface SolicitudFlor {
  id: string; // e.g. SFO-2026-001
  fecha: string; // YYYY-MM-DD (fecha de registro)
  semana: string; // e.g. "Semana 46"
  codigo: string; // Código de trabajador
  nombre: string; // Nombre del trabajador
  cargo?: string; // Cargo del trabajador (desde Maestro)
  cantidad: number; // 1 o 2 según cargo / autorización
  producto: string; // e.g. "Ramo de Rosa (Rojo) (1 unidad)" o "Bouquet de Rosas (1 unidad)"
  tipoProducto: ProductType; // 'ramo' | 'bouquet'
  florPrincipal: FlowerType; // 'Rosa' | 'Clavel' | 'Alstroemeria' | 'Gypso'
  opcionFlor?: string; // 'Rojo' | 'Color' | 'Bouquet' | 'Según color disponible'
  sede: Sede; // 'Sede MG' | 'Sede HA' | 'Sede SC' (proveniente del Maestro)
  motivo: string;
  fechaEntrega: string; // YYYY-MM-DD (fecha del viernes de entrega)
  remitente?: string;
  estado: SolicitudEstado;
  reclamoRamo?: 'Si' | 'No';
  requiereAutorizacion?: boolean; // true si cantidad > límite por cargo
  autorizacionPoscosecha?: string; // nombre o código de quien autoriza
  syncedToDrive?: boolean;
  driveSpreadsheetId?: string;
  driveRowIndex?: number;
  creadoEn: number;
}

export interface SolicitudIntExt {
  id: string;
  fechaSolicitud: string;
  codigo: string;
  nombre: string;
  sede?: string;
  area?: string;
  producto: string;
  cantidad: number;
  motivo: string;
  semana?: string;
  fechaEntrega: string;
  horaEntrega?: string;
  observacion: string;
  correoConfirmacion?: string;
  fotoCarta?: string;
  cantidadAprobada?: number;
  notificado?: string;
  estado?: string;
  entregado?: EstadoEntregaSolicitud | string;
  syncedToDrive?: boolean;
  creadoEn?: number;
}

export interface EspecialPersonal {
  id: string;
  fechaSolicitud: string;
  usuario?: string;
  cedula: string;
  nombre: string;
  sede: string;
  producto: string;
  color?: string;
  cantidad: number;
  motivo: string;
  semana?: string;
  fechaEntrega: string;
  correoConfirmacion?: string;
  observacion?: string;
  fotoCarta?: string;
  cantidadAprobada?: number;
  notificado?: string;
  estado?: string;
  entregado?: EstadoEntregaSolicitud | string;
  syncedToDrive?: boolean;
  creadoEn?: number;
}

export interface SolicitudComunidad {
  id: string;
  fechaSolicitud: string;
  usuario: string;
  entidad: string;
  motivo: string;
  lugar?: string;
  sede: string;
  producto: string;
  cantidad: number;
  semana?: string;
  fechaEntrega: string;
  correoConfirmacion?: string;
  observacion?: string;
  fotoCarta?: string;
  cantidadAprobada?: number;
  notificado?: string;
  estado?: string;
  entregado?: EstadoEntregaSolicitud | string;
  syncedToDrive?: boolean;
  creadoEn?: number;
}

export interface ObsequioVisitante {
  id: string;
  fechaSolicitud: string;
  codigo: string;
  nombre: string;
  sede: string;
  producto: string;
  cantidad: number;
  motivo: string;
  nombreVisitante: string;
  cantidadAcompanantes?: number;
  empresa?: string;
  semana?: string;
  fechaEntrega: string;
  horaEntrega?: string;
  observacion: string;
  notificado?: string;
  estado?: string;
  entregado?: EstadoEntregaSolicitud | string;
  syncedToDrive?: boolean;
  creadoEn?: number;
}

export interface TrabajadorMaestro {
  codigo: string;
  cedula?: string;
  nombre: string;
  sede: Sede;
  cargo?: string;
  area?: string;
  activo: boolean;
}

export interface CupoConfig {
  sede: Sede;
  ramosMax: number;
  bouquetsMax?: number; // Para Sede MG es 5
}

export interface ResumenCuposSede {
  sede: Sede;
  fechaViernes: string;
  ramosMax: number;
  ramosUsados: number;
  ramosDisponibles: number;
  bouquetsMax?: number;
  bouquetsUsados?: number;
  bouquetsDisponibles?: number;
}

export type FormularioPermisoKey =
  | 'formulario'
  | 'especiales-personal'
  | 'int-ext'
  | 'obsequio-visitantes'
  | 'solicitud-comunidad'
  | 'solicitudes'
  | 'consolidado';

export interface PermisoFormulario {
  todos: boolean;
  cargos: string[];
  palabrasClaveCargo: string[];
  codigos: string[];
  codigosExcluidos: string[];
}

export type PermisosFormulariosMap = Record<FormularioPermisoKey, PermisoFormulario>;

export interface AdminPermisosConfig {
  codigosAdicionales: string[];
  codigosDesactivados: string[];
  requerirCedula: boolean;
}

export type EstadoSolicitudGeneral =
  | 'Pendiente Aprobación'
  | 'Aprobado'
  | 'No Aprobado'
  | 'Cancelado';

export type EstadoEntregaSolicitud = 'En Espera' | 'Entregado' | 'Cancelado';

export type CorreoAutorizadoFormKey =
  | 'especiales-personal'
  | 'int-ext'
  | 'obsequio-visitantes'
  | 'solicitud-comunidad';

export type GrupoProductoCorreoKey = 'alstroemeria' | 'clavel' | 'rosa-bouquet-gypso';

export type CorreosPorProductoMap = Record<GrupoProductoCorreoKey, string[]>;

export interface CorreoAutorizadoConfig {
  correos: string[];
  porProducto: CorreosPorProductoMap;
  copiaGerenciaPorProducto: CorreosPorProductoMap;
  copiaGerencia: string[];
  soloFijos: boolean;
}

export type CorreosAutorizadosMap = Record<CorreoAutorizadoFormKey, CorreoAutorizadoConfig>;

export interface BloqueoTemporadaProducto {
  id: string;
  producto: FlowerType; // 'Rosa' | 'Clavel' | 'Alstroemeria' | 'Gypso'
  fechaInicio: string; // YYYY-MM-DD
  fechaFin: string; // YYYY-MM-DD
  motivo: string;
  activo: boolean;
  actualizadoPor?: string;
  actualizadoEn?: string;
}
