import React, { useMemo, useState, useRef, useEffect } from 'react';
import {
  Search,
  Download,
  RefreshCw,
  Calendar,
  ChevronDown,
  Check,
  Eye,
  X,
  FileText,
  Layers,
  Filter,
  Mail,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import {
  EspecialPersonal,
  SolicitudIntExt,
  ObsequioVisitante,
  SolicitudComunidad,
  TrabajadorMaestro,
  PermisosFormulariosMap,
  EstadoEntregaSolicitud,
  EstadoSolicitudGeneral,
} from '../types';
import {
  EmailNotificationResult,
  notifyRespuestaEspecialPersonalApi,
  notifyRespuestaIntExtApi,
  notifyRespuestaSolicitudComunidadApi,
} from '../services/apiClient';
import { formatShortDate, getISOWeekNumber } from '../utils/dateUtils';
import { puedeEditarEstadoConsolidado } from '../utils/roles';
import {
  ESTADOS_ENTREGA_SOLICITUD,
  ESTADOS_SOLICITUD_GENERAL,
} from '../utils/correosAutorizados';

export type ModuloConsolidadoKey =
  | 'especiales-personal'
  | 'int-ext'
  | 'obsequio-visitantes'
  | 'solicitud-comunidad';

interface ModuloMeta {
  key: ModuloConsolidadoKey;
  label: string;
  shortLabel: string;
}

const MODULOS_CONSOLIDADO: ModuloMeta[] = [
  { key: 'especiales-personal', label: 'Solicitud Especial', shortLabel: 'Sol. Especial' },
  { key: 'int-ext', label: 'Solicitud Empresa', shortLabel: 'Sol. Empresa' },
  { key: 'obsequio-visitantes', label: 'Obsequio Visitantes', shortLabel: 'Visitantes' },
  { key: 'solicitud-comunidad', label: 'Solicitud Comunidad', shortLabel: 'Comunidad' },
];

const PRODUCTOS_BASE = [
  'Rosa',
  'Rosa (Roja)',
  'Rosa (Color)',
  'Bouquet',
  'Alstroemeria',
  'Clavel',
  'Gypso',
] as const;

interface ConsolidadoItem {
  uid: string;
  id: string;
  moduloKey: ModuloConsolidadoKey;
  moduloLabel: string;
  fechaSolicitud: string;
  fechaEntrega: string;
  horaEntrega: string;
  semanaNum: number;
  semanaLabel: string;
  sede: string;
  solicitante: string;
  codigoOCedula: string;
  detalle: string;
  productoRaw: string;
  productoNorm: string;
  cantidad: number;
  cantidadAprobada?: number;
  motivo: string;
  observacion: string;
  estado: EstadoSolicitudGeneral;
  entregado: EstadoEntregaSolicitud;
  notificado: string;
  correoConfirmacion: string;
  fotoCarta: string;
  ordenTimestamp: number;
  rawEspecialPersonal?: EspecialPersonal;
  rawIntExt?: SolicitudIntExt;
  rawSolicitudComunidad?: SolicitudComunidad;
}

type TabVistaConsolidado = 'activas' | 'entregadas' | 'canceladas' | 'todas';

function soportaAprobacionYCorreo(moduloKey: ModuloConsolidadoKey): boolean {
  return (
    moduloKey === 'especiales-personal' ||
    moduloKey === 'int-ext' ||
    moduloKey === 'solicitud-comunidad'
  );
}

interface ConsolidadoModuleProps {
  sesion?: TrabajadorMaestro | null;
  permisosFormularios?: PermisosFormulariosMap;
  solicitudesEspecialesPersonal: EspecialPersonal[];
  solicitudesIntExt: SolicitudIntExt[];
  obsequioVisitantes: ObsequioVisitante[];
  solicitudesComunidad: SolicitudComunidad[];
  onRecargarConsolidado?: () => Promise<void>;
  onActualizarEstado?: (
    moduloKey: ModuloConsolidadoKey,
    id: string,
    estado?: EstadoSolicitudGeneral,
    cantidadAprobada?: number,
    notificarCorreo?: boolean,
    entregado?: EstadoEntregaSolicitud
  ) => Promise<{
    success: boolean;
    error?: string;
    pendingAppsScriptUpdate?: boolean;
    emailNotification?: EmailNotificationResult;
  }>;
}

function normalizarProductoConsolidado(raw: string): string {
  const limpio = String(raw || '').trim();
  if (!limpio) return 'Sin especificar';
  const lower = limpio.toLowerCase();
  if (lower.includes('bouquet')) return 'Bouquet';
  if (lower.includes('alstroemeria')) return 'Alstroemeria';
  if (lower.includes('clavel')) return 'Clavel';
  if (lower.includes('gypso')) return 'Gypso';
  if (lower.includes('rosa')) {
    if (lower.includes('color')) return 'Rosa (Color)';
    if (lower.includes('roja') || lower.includes('rojo')) return 'Rosa (Roja)';
    return 'Rosa';
  }
  return limpio;
}

function extraerSemana(semanaRaw?: string, fechaFallback?: string): { num: number; label: string } {
  const m = String(semanaRaw || '').match(/(\d+)/);
  if (m) {
    const n = Number(m[1]);
    if (n > 0) return { num: n, label: `Semana ${n}` };
  }
  if (fechaFallback && /^\d{4}-\d{2}-\d{2}/.test(fechaFallback)) {
    const n = getISOWeekNumber(fechaFallback.slice(0, 10));
    if (n > 0) return { num: n, label: `Semana ${n}` };
  }
  return { num: 0, label: 'Sin semana' };
}

function normalizarSedeCorta(raw?: string): string {
  const s = String(raw || '').trim().toUpperCase();
  if (!s) return '—';
  if (s.includes('MG')) return 'MG';
  if (s.includes('HA')) return 'HA';
  if (s.includes('SC')) return 'SC';
  return String(raw || '').trim();
}

function parseTimestampOrden(fechaSolicitud: string, creadoEn?: number): number {
  if (typeof creadoEn === 'number' && Number.isFinite(creadoEn) && creadoEn > 0) {
    return creadoEn;
  }
  if (fechaSolicitud && /^\d{4}-\d{2}-\d{2}/.test(fechaSolicitud)) {
    const t = Date.parse(fechaSolicitud.slice(0, 10));
    if (!Number.isNaN(t)) return t;
  }
  return 0;
}

function normalizarTextoCompEstado(raw?: string): string {
  return String(raw || '')
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizarEstadoConsolidado(rawEstado?: string): EstadoSolicitudGeneral {
  const norm = normalizarTextoCompEstado(rawEstado);
  if (norm === 'APROBADO' || norm === 'APROBADA') return 'Aprobado';
  if (norm === 'NO APROBADO' || norm === 'NO APROBADA') return 'No Aprobado';
  if (norm === 'CANCELADO' || norm === 'CANCELADA') return 'Cancelado';
  return 'Pendiente Aprobación';
}

function normalizarEntregadoConsolidado(rawEntregado?: string): EstadoEntregaSolicitud {
  const norm = normalizarTextoCompEstado(rawEntregado);
  if (norm === 'SI' || norm === 'ENTREGADO' || norm === 'ENTREGADA') return 'Entregado';
  if (norm === 'CANCELADO' || norm === 'CANCELADA') return 'Cancelado';
  return 'En Espera';
}

function obtenerNotificadoConsolidado(rawEstado?: string, rawNotificado?: string): string {
  const notif = String(rawNotificado || '').trim();
  const est = String(rawEstado || '').trim();
  const notifNorm = normalizarTextoCompEstado(notif);
  const notifEsEstado =
    notifNorm === 'APROBADO' ||
    notifNorm === 'NO APROBADO' ||
    notifNorm === 'CANCELADO' ||
    notifNorm === 'PENDIENTE APROBACION';
  if (notif && !notifEsEstado) return notif;
  if (est && est.includes('@')) return est;
  return 'Registrada';
}

function esEstadoPendienteAprobacion(estado?: string): boolean {
  return normalizarTextoCompEstado(estado) === 'PENDIENTE APROBACION';
}

function esEstadoNoAprobado(estado?: string): boolean {
  return normalizarTextoCompEstado(estado) === 'NO APROBADO';
}

function esEstadoCancelado(estado?: string): boolean {
  const norm = normalizarTextoCompEstado(estado);
  return norm === 'CANCELADO' || norm === 'CANCELADA';
}

function esRegistroCanceladoConsolidado(r: ConsolidadoItem): boolean {
  return r.estado === 'Cancelado' || r.entregado === 'Cancelado';
}

function esRegistroEntregadoConsolidado(r: ConsolidadoItem): boolean {
  return !esRegistroCanceladoConsolidado(r) && r.entregado === 'Entregado';
}

function esRegistroActivoConsolidado(r: ConsolidadoItem): boolean {
  return !esRegistroCanceladoConsolidado(r) && !esRegistroEntregadoConsolidado(r);
}

function claseSelectEstado(estado: string): string {
  if (esEstadoPendienteAprobacion(estado)) {
    return 'bg-amber-50 border-amber-300 text-amber-800';
  }
  if (esEstadoNoAprobado(estado)) {
    return 'bg-rose-50 border-rose-300 text-rose-800';
  }
  if (esEstadoCancelado(estado)) {
    return 'bg-slate-100 border-slate-300 text-slate-700';
  }
  return 'bg-emerald-50 border-emerald-300 text-emerald-800';
}

function claseSelectEntregado(entregado: EstadoEntregaSolicitud): string {
  if (entregado === 'Entregado') {
    return 'bg-emerald-50 border-emerald-300 text-emerald-800';
  }
  if (entregado === 'Cancelado') {
    return 'bg-slate-100 border-slate-300 text-slate-700';
  }
  return 'bg-amber-50 border-amber-300 text-amber-800';
}

function colorEstadoTexto(estado: string): string {
  const lower = String(estado || '').toLowerCase();
  if (lower.includes('no aprob') || lower.includes('rechaz')) {
    return 'text-[#DC2626]';
  }
  if (lower.includes('cancel')) {
    return 'text-slate-600';
  }
  if (lower.includes('pendiente') || lower.includes('espera')) {
    return 'text-[#D97706]';
  }
  if (lower.includes('aprob') || lower.includes('entreg') || lower === 'si' || lower.includes('@')) {
    return 'text-[#16A34A]';
  }
  return 'text-slate-700';
}

function colorDotEstado(estado: string): string {
  const lower = String(estado || '').toLowerCase();
  if (lower.includes('no aprob') || lower.includes('rechaz')) {
    return 'bg-[#DC2626]';
  }
  if (lower.includes('cancel')) {
    return 'bg-slate-500';
  }
  if (lower.includes('pendiente') || lower.includes('espera')) {
    return 'bg-[#D97706]';
  }
  if (lower.includes('aprob') || lower.includes('entreg') || lower === 'si' || lower.includes('@')) {
    return 'bg-[#16A34A]';
  }
  return 'bg-slate-400';
}

export const ConsolidadoModule: React.FC<ConsolidadoModuleProps> = ({
  sesion,
  permisosFormularios,
  solicitudesEspecialesPersonal,
  solicitudesIntExt,
  obsequioVisitantes,
  solicitudesComunidad,
  onRecargarConsolidado,
  onActualizarEstado,
}) => {
  const puedeEditarEstado = useMemo(
    () => puedeEditarEstadoConsolidado(sesion, permisosFormularios),
    [sesion, permisosFormularios]
  );

  const [filtroSemana, setFiltroSemana] = useState<string>('todas');
  const [productosSeleccionados, setProductosSeleccionados] = useState<string[]>([]);
  const [filtroEstado, setFiltroEstado] = useState<string>('todos');
  const [tabVista, setTabVista] = useState<TabVistaConsolidado>('activas');
  const [busqueda, setBusqueda] = useState('');
  const [dropdownProductoAbierto, setDropdownProductoAbierto] = useState(false);
  const [actualizando, setActualizando] = useState(false);
  const [detalleUidSeleccionado, setDetalleUidSeleccionado] = useState<string | null>(null);
  const [actualizandoEstadoUid, setActualizandoEstadoUid] = useState<string | null>(null);
  const [enviandoRespuestaUid, setEnviandoRespuestaUid] = useState<string | null>(null);
  const [feedbackEstado, setFeedbackEstado] = useState<{
    type: 'success' | 'error' | 'warning';
    text: string;
  } | null>(null);
  const [cantidadesAprobadasDraft, setCantidadesAprobadasDraft] = useState<Record<string, string>>(
    {}
  );
  const dropdownProductoRef = useRef<HTMLDivElement | null>(null);
  const cantidadAprobadaInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        dropdownProductoRef.current &&
        !dropdownProductoRef.current.contains(e.target as Node)
      ) {
        setDropdownProductoAbierto(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Unificar los 4 formularios en una estructura común
  const registrosConsolidados = useMemo<ConsolidadoItem[]>(() => {
    const lista: ConsolidadoItem[] = [];

    for (const r of solicitudesEspecialesPersonal) {
      const sem = extraerSemana(r.semana, r.fechaEntrega || r.fechaSolicitud);
      const prodNorm = normalizarProductoConsolidado(r.producto);
      lista.push({
        uid: `ep-${r.id}`,
        id: r.id,
        moduloKey: 'especiales-personal',
        moduloLabel: 'Solicitud Especial',
        fechaSolicitud: r.fechaSolicitud || '',
        fechaEntrega: r.fechaEntrega || '',
        horaEntrega: '',
        semanaNum: sem.num,
        semanaLabel: sem.label,
        sede: normalizarSedeCorta(r.sede),
        solicitante: r.nombre || '—',
        codigoOCedula: r.cedula || '—',
        detalle: [
          r.color ? `Color: ${r.color}` : '',
          r.usuario ? `Registrado por: ${r.usuario}` : '',
        ]
          .filter(Boolean)
          .join(' · '),
        productoRaw: r.producto || '',
        productoNorm: prodNorm,
        cantidad: Math.max(0, Number(r.cantidad) || 0),
        cantidadAprobada:
          typeof r.cantidadAprobada === 'number' ? r.cantidadAprobada : undefined,
        motivo: r.motivo || '—',
        observacion: r.observacion || '',
        estado: normalizarEstadoConsolidado(r.estado),
        entregado: normalizarEntregadoConsolidado(r.entregado),
        notificado: obtenerNotificadoConsolidado(r.estado, r.notificado),
        correoConfirmacion: r.correoConfirmacion || '',
        fotoCarta: r.fotoCarta || '',
        ordenTimestamp: parseTimestampOrden(r.fechaSolicitud, r.creadoEn),
        rawEspecialPersonal: r,
      });
    }

    for (const r of solicitudesIntExt) {
      const sem = extraerSemana(r.semana, r.fechaEntrega || r.fechaSolicitud);
      const prodNorm = normalizarProductoConsolidado(r.producto);
      lista.push({
        uid: `ie-${r.id}`,
        id: r.id,
        moduloKey: 'int-ext',
        moduloLabel: 'Solicitud Empresa',
        fechaSolicitud: r.fechaSolicitud || '',
        fechaEntrega: r.fechaEntrega || '',
        horaEntrega: r.horaEntrega || '',
        semanaNum: sem.num,
        semanaLabel: sem.label,
        sede: normalizarSedeCorta(r.sede),
        solicitante: r.nombre || '—',
        codigoOCedula: r.codigo || '—',
        detalle: r.area ? `Área: ${r.area}` : '',
        productoRaw: r.producto || '',
        productoNorm: prodNorm,
        cantidad: Math.max(0, Number(r.cantidad) || 0),
        cantidadAprobada:
          typeof r.cantidadAprobada === 'number' ? r.cantidadAprobada : undefined,
        motivo: r.motivo || '—',
        observacion: r.observacion || '',
        estado: normalizarEstadoConsolidado(r.estado),
        entregado: normalizarEntregadoConsolidado(r.entregado),
        notificado: obtenerNotificadoConsolidado(r.estado, r.notificado),
        correoConfirmacion: r.correoConfirmacion || '',
        fotoCarta: '',
        ordenTimestamp: parseTimestampOrden(r.fechaSolicitud, r.creadoEn),
        rawIntExt: r,
      });
    }

    for (const r of obsequioVisitantes) {
      const sem = extraerSemana(r.semana, r.fechaEntrega || r.fechaSolicitud);
      const prodNorm = normalizarProductoConsolidado(r.producto);
      const detalleVisitante = [
        r.nombreVisitante ? `Visitante: ${r.nombreVisitante}` : '',
        typeof r.cantidadAcompanantes === 'number' && r.cantidadAcompanantes > 0
          ? `Personas visita: ${r.cantidadAcompanantes}`
          : '',
        r.empresa ? `Empresa: ${r.empresa}` : '',
      ]
        .filter(Boolean)
        .join(' · ');
      lista.push({
        uid: `ov-${r.id}`,
        id: r.id,
        moduloKey: 'obsequio-visitantes',
        moduloLabel: 'Obsequio Visitantes',
        fechaSolicitud: r.fechaSolicitud || '',
        fechaEntrega: r.fechaEntrega || '',
        horaEntrega: r.horaEntrega || '',
        semanaNum: sem.num,
        semanaLabel: sem.label,
        sede: normalizarSedeCorta(r.sede),
        solicitante: r.nombre || '—',
        codigoOCedula: r.codigo || '—',
        detalle: detalleVisitante,
        productoRaw: r.producto || '',
        productoNorm: prodNorm,
        cantidad: Math.max(0, Number(r.cantidad) || 0),
        cantidadAprobada: undefined,
        motivo: r.motivo || 'Visitante',
        observacion: r.observacion || '',
        estado: normalizarEstadoConsolidado(r.estado),
        entregado: normalizarEntregadoConsolidado(r.entregado),
        notificado: obtenerNotificadoConsolidado(r.estado, r.notificado),
        correoConfirmacion: '',
        fotoCarta: '',
        ordenTimestamp: parseTimestampOrden(r.fechaSolicitud, r.creadoEn),
      });
    }

    for (const r of solicitudesComunidad) {
      const sem = extraerSemana(r.semana, r.fechaEntrega || r.fechaSolicitud);
      const prodNorm = normalizarProductoConsolidado(r.producto);
      const detalleComunidad = r.lugar ? String(r.lugar).trim() : '';
      lista.push({
        uid: `sc-${r.id}`,
        id: r.id,
        moduloKey: 'solicitud-comunidad',
        moduloLabel: 'Solicitud Comunidad',
        fechaSolicitud: r.fechaSolicitud || '',
        fechaEntrega: r.fechaEntrega || '',
        horaEntrega: '',
        semanaNum: sem.num,
        semanaLabel: sem.label,
        sede: normalizarSedeCorta(r.sede),
        solicitante: r.usuario || '—',
        codigoOCedula: r.entidad || '—',
        detalle: detalleComunidad,
        productoRaw: r.producto || '',
        productoNorm: prodNorm,
        cantidad: Math.max(0, Number(r.cantidad) || 0),
        cantidadAprobada:
          typeof r.cantidadAprobada === 'number' ? r.cantidadAprobada : undefined,
        motivo: r.motivo || '—',
        observacion: r.observacion || '',
        estado: normalizarEstadoConsolidado(r.estado),
        entregado: normalizarEntregadoConsolidado(r.entregado),
        notificado: obtenerNotificadoConsolidado(r.estado, r.notificado),
        correoConfirmacion: r.correoConfirmacion || '',
        fotoCarta: r.fotoCarta || '',
        ordenTimestamp: parseTimestampOrden(r.fechaSolicitud, r.creadoEn),
        rawSolicitudComunidad: r,
      });
    }

    return lista.sort((a, b) => {
      if (b.semanaNum !== a.semanaNum) return b.semanaNum - a.semanaNum;
      if (b.ordenTimestamp !== a.ordenTimestamp) return b.ordenTimestamp - a.ordenTimestamp;
      return b.id.localeCompare(a.id, 'es');
    });
  }, [
    solicitudesEspecialesPersonal,
    solicitudesIntExt,
    obsequioVisitantes,
    solicitudesComunidad,
  ]);

  useEffect(() => {
    setCantidadesAprobadasDraft((prev) => {
      const next: Record<string, string> = {};
      for (const item of registrosConsolidados) {
        if (!soportaAprobacionYCorreo(item.moduloKey)) continue;
        if (actualizandoEstadoUid === item.uid && prev[item.uid] !== undefined) {
          next[item.uid] = prev[item.uid];
        } else if (typeof item.cantidadAprobada === 'number') {
          next[item.uid] = String(item.cantidadAprobada);
        } else if (prev[item.uid] !== undefined) {
          next[item.uid] = prev[item.uid];
        }
      }
      return next;
    });
  }, [registrosConsolidados, actualizandoEstadoUid]);

  // Opciones disponibles de Semana (ordenadas descendente)
  const semanasDisponibles = useMemo(() => {
    const set = new Set<number>();
    let tieneSinSemana = false;
    for (const item of registrosConsolidados) {
      if (item.semanaNum > 0) set.add(item.semanaNum);
      else tieneSinSemana = true;
    }
    return {
      numeros: Array.from(set).sort((a, b) => b - a),
      tieneSinSemana,
    };
  }, [registrosConsolidados]);

  // Opciones disponibles de Producto (base + productos adicionales presentes en registros)
  const productosDisponibles = useMemo(() => {
    const ordenados: string[] = [...PRODUCTOS_BASE];
    const extras = new Set<string>();
    for (const item of registrosConsolidados) {
      if (item.productoNorm && !ordenados.includes(item.productoNorm)) {
        extras.add(item.productoNorm);
      }
    }
    return [...ordenados, ...Array.from(extras).sort((a, b) => a.localeCompare(b, 'es'))];
  }, [registrosConsolidados]);

  // Registros filtrados solo por Semana (para mostrar conteo por producto y formulario dentro de esa semana)
  const registrosPorSemana = useMemo(() => {
    if (filtroSemana === 'todas') return registrosConsolidados;
    if (filtroSemana === 'sin') {
      return registrosConsolidados.filter((r) => r.semanaNum === 0);
    }
    const target = Number(filtroSemana);
    return registrosConsolidados.filter((r) => r.semanaNum === target);
  }, [registrosConsolidados, filtroSemana]);

  const conteoPorProductoSemana = useMemo(() => {
    const mapa: Record<string, { solicitudes: number; unidades: number }> = {};
    for (const r of registrosPorSemana) {
      if (!mapa[r.productoNorm]) {
        mapa[r.productoNorm] = { solicitudes: 0, unidades: 0 };
      }
      mapa[r.productoNorm].solicitudes += 1;
      mapa[r.productoNorm].unidades += r.cantidad;
    }
    return mapa;
  }, [registrosPorSemana]);

  // Registros filtrados por Semana + Producto + Estado + Búsqueda (antes del tab de formulario)
  const registrosSemanaProductoBusqueda = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return registrosPorSemana.filter((r) => {
      if (
        productosSeleccionados.length > 0 &&
        !productosSeleccionados.includes(r.productoNorm)
      ) {
        return false;
      }
      if (filtroEstado !== 'todos' && r.estado !== filtroEstado) {
        return false;
      }
      if (q) {
        const hay =
          r.id.toLowerCase().includes(q) ||
          r.moduloLabel.toLowerCase().includes(q) ||
          r.solicitante.toLowerCase().includes(q) ||
          r.codigoOCedula.toLowerCase().includes(q) ||
          r.detalle.toLowerCase().includes(q) ||
          r.sede.toLowerCase().includes(q) ||
          r.productoRaw.toLowerCase().includes(q) ||
          r.productoNorm.toLowerCase().includes(q) ||
          r.motivo.toLowerCase().includes(q) ||
          r.observacion.toLowerCase().includes(q) ||
          r.correoConfirmacion.toLowerCase().includes(q);
        if (!hay) return false;
      }
      return true;
    });
  }, [registrosPorSemana, productosSeleccionados, filtroEstado, busqueda]);

  // Conteos por pestaña (sobre los filtros actuales de Semana + Producto + Estado + Búsqueda)
  const conteosTabs = useMemo(() => {
    let activas = 0;
    let entregadas = 0;
    let canceladas = 0;
    for (const r of registrosSemanaProductoBusqueda) {
      if (esRegistroCanceladoConsolidado(r)) canceladas += 1;
      else if (esRegistroEntregadoConsolidado(r)) entregadas += 1;
      else activas += 1;
    }
    return {
      activas,
      entregadas,
      canceladas,
      todas: registrosSemanaProductoBusqueda.length,
    };
  }, [registrosSemanaProductoBusqueda]);

  // Registros finales mostrados según la pestaña activa
  const registrosFiltrados = useMemo(() => {
    if (tabVista === 'todas') return registrosSemanaProductoBusqueda;
    if (tabVista === 'entregadas') {
      return registrosSemanaProductoBusqueda.filter(esRegistroEntregadoConsolidado);
    }
    if (tabVista === 'canceladas') {
      return registrosSemanaProductoBusqueda.filter(esRegistroCanceladoConsolidado);
    }
    return registrosSemanaProductoBusqueda.filter(esRegistroActivoConsolidado);
  }, [registrosSemanaProductoBusqueda, tabVista]);

  // Métricas consolidadas de la vista filtrada actual
  const resumenGeneral = useMemo(() => {
    let totalSolicitudes = 0;
    let totalUnidades = 0;
    const porSede: Record<'MG' | 'HA' | 'SC' | 'Otra', number> = {
      MG: 0,
      HA: 0,
      SC: 0,
      Otra: 0,
    };
    const porProducto = new Map<
      string,
      { producto: string; solicitudes: number; unidades: number; mg: number; ha: number; sc: number }
    >();

    for (const r of registrosFiltrados) {
      totalSolicitudes += 1;
      totalUnidades += r.cantidad;
      if (r.sede === 'MG' || r.sede === 'HA' || r.sede === 'SC') {
        porSede[r.sede] += r.cantidad;
      } else {
        porSede.Otra += r.cantidad;
      }

      const prev = porProducto.get(r.productoNorm) || {
        producto: r.productoNorm,
        solicitudes: 0,
        unidades: 0,
        mg: 0,
        ha: 0,
        sc: 0,
      };
      prev.solicitudes += 1;
      prev.unidades += r.cantidad;
      if (r.sede === 'MG') prev.mg += r.cantidad;
      else if (r.sede === 'HA') prev.ha += r.cantidad;
      else if (r.sede === 'SC') prev.sc += r.cantidad;
      porProducto.set(r.productoNorm, prev);
    }

    const listaProductos = Array.from(porProducto.values()).sort(
      (a, b) => b.unidades - a.unidades || b.solicitudes - a.solicitudes
    );

    return {
      totalSolicitudes,
      totalUnidades,
      porSede,
      listaProductos,
    };
  }, [registrosFiltrados]);

  // Resumen por cada uno de los 4 formularios (usando la pestaña y filtros actuales)
  const resumenPorModulo = useMemo(() => {
    const mapa: Record<ModuloConsolidadoKey, { solicitudes: number; unidades: number }> = {
      'especiales-personal': { solicitudes: 0, unidades: 0 },
      'int-ext': { solicitudes: 0, unidades: 0 },
      'obsequio-visitantes': { solicitudes: 0, unidades: 0 },
      'solicitud-comunidad': { solicitudes: 0, unidades: 0 },
    };
    for (const r of registrosFiltrados) {
      mapa[r.moduloKey].solicitudes += 1;
      mapa[r.moduloKey].unidades += r.cantidad;
    }
    return mapa;
  }, [registrosFiltrados]);

  const toggleProductoFiltro = (producto: string) => {
    setProductosSeleccionados((prev) =>
      prev.includes(producto) ? prev.filter((p) => p !== producto) : [...prev, producto]
    );
  };

  const hayFiltrosActivos =
    filtroSemana !== 'todas' ||
    productosSeleccionados.length > 0 ||
    filtroEstado !== 'todos' ||
    busqueda.trim().length > 0;

  const limpiarFiltros = () => {
    setFiltroSemana('todas');
    setProductosSeleccionados([]);
    setFiltroEstado('todos');
    setBusqueda('');
  };

  const detalleSeleccionado = useMemo(() => {
    if (!detalleUidSeleccionado) return null;
    return registrosConsolidados.find((r) => r.uid === detalleUidSeleccionado) || null;
  }, [detalleUidSeleccionado, registrosConsolidados]);

  const obtenerValorCantidadDraft = (item: ConsolidadoItem): string => {
    if (cantidadesAprobadasDraft[item.uid] !== undefined) {
      return cantidadesAprobadasDraft[item.uid];
    }
    return typeof item.cantidadAprobada === 'number' ? String(item.cantidadAprobada) : '';
  };

  const handleCantidadAprobadaInputChange = (uid: string, rawValue: string) => {
    const soloDigitos = rawValue.replace(/[^\d]/g, '');
    setCantidadesAprobadasDraft((prev) => ({
      ...prev,
      [uid]: soloDigitos,
    }));
  };

  const handleCambiarEstado = async (
    item: ConsolidadoItem,
    nuevoEstado: EstadoSolicitudGeneral
  ) => {
    if (!onActualizarEstado) return;
    if (nuevoEstado === item.estado) return;

    const soportaAprobacion = soportaAprobacionYCorreo(item.moduloKey);
    let cantidadAprobadaParaEnviar: number | undefined;

    if (soportaAprobacion) {
      const rawDraft = obtenerValorCantidadDraft(item).trim();
      if (nuevoEstado === 'Aprobado' && rawDraft === '') {
        setFeedbackEstado({
          type: 'warning',
          text: `Digite primero la Cantidad Aprobada antes de aprobar la solicitud ${item.id}.`,
        });
        cantidadAprobadaInputRefs.current[item.uid]?.focus();
        return;
      }
      if (nuevoEstado === 'No Aprobado' && rawDraft === '') {
        cantidadAprobadaParaEnviar = 0;
        setCantidadesAprobadasDraft((prev) => ({ ...prev, [item.uid]: '0' }));
      } else if (rawDraft !== '') {
        const parsed = Math.floor(Number(rawDraft));
        if (!Number.isFinite(parsed) || parsed < 0) {
          setFeedbackEstado({
            type: 'warning',
            text: `La Cantidad Aprobada de ${item.id} debe ser un número entero mayor o igual a 0.`,
          });
          cantidadAprobadaInputRefs.current[item.uid]?.focus();
          return;
        }
        cantidadAprobadaParaEnviar = parsed;
      }
    }

    const notificarCorreo =
      soportaAprobacion && (nuevoEstado === 'Aprobado' || nuevoEstado === 'No Aprobado');

    setActualizandoEstadoUid(item.uid);
    setFeedbackEstado(null);
    try {
      const res = await onActualizarEstado(
        item.moduloKey,
        item.id,
        nuevoEstado,
        cantidadAprobadaParaEnviar,
        notificarCorreo
      );
      if (res.success) {
        if (res.pendingAppsScriptUpdate) {
          setFeedbackEstado({
            type: 'warning',
            text: `Estado de ${item.id} (${item.moduloLabel}) cambiado a "${nuevoEstado}" en respaldo local. Actualice Google Apps Script e implemente una Nueva versión para reflejarlo en Google Sheets y enviar el correo automático.`,
          });
        } else if (notificarCorreo && res.emailNotification?.sent) {
          setFeedbackEstado({
            type: 'success',
            text: `Estado${
              typeof cantidadAprobadaParaEnviar === 'number'
                ? ` y Cantidad Aprobada (${cantidadAprobadaParaEnviar})`
                : ''
            } de ${item.id} (${item.moduloLabel}) actualizado a "${nuevoEstado}" y correo enviado automáticamente a ${
              res.emailNotification.to || item.correoConfirmacion
            }.`,
          });
        } else if (notificarCorreo && res.emailNotification && !res.emailNotification.sent) {
          setFeedbackEstado({
            type: 'warning',
            text: `Estado${
              typeof cantidadAprobadaParaEnviar === 'number'
                ? ` y Cantidad Aprobada (${cantidadAprobadaParaEnviar})`
                : ''
            } de ${item.id} guardado en Google Sheets, pero no se pudo enviar el correo automático: ${
              res.emailNotification.error || 'verifique el Correo de confirmación.'
            }`,
          });
        } else if (nuevoEstado === 'Cancelado') {
          setFeedbackEstado({
            type: 'success',
            text:
              tabVista === 'activas'
                ? `Solicitud ${item.id} (${item.moduloLabel}) marcada como "Cancelado" y movida a la pestaña Canceladas.`
                : `Estado de ${item.id} (${item.moduloLabel}) actualizado a "Cancelado" en Google Sheets.`,
          });
        } else {
          setFeedbackEstado({
            type: 'success',
            text: `Estado de ${item.id} (${item.moduloLabel}) actualizado a "${nuevoEstado}" en Google Sheets.`,
          });
        }
      } else {
        setFeedbackEstado({
          type: 'error',
          text: res.error || `No se pudo actualizar el estado de ${item.id}.`,
        });
      }
    } finally {
      setActualizandoEstadoUid(null);
    }
  };

  const handleCambiarEntregado = async (
    item: ConsolidadoItem,
    nuevoEntregado: EstadoEntregaSolicitud
  ) => {
    if (!onActualizarEstado) return;
    if (nuevoEntregado === item.entregado) return;

    setActualizandoEstadoUid(item.uid);
    setFeedbackEstado(null);
    try {
      const res = await onActualizarEstado(
        item.moduloKey,
        item.id,
        undefined,
        undefined,
        false,
        nuevoEntregado
      );
      if (res.success) {
        if (res.pendingAppsScriptUpdate) {
          setFeedbackEstado({
            type: 'warning',
            text: `Campo Entregado de ${item.id} (${item.moduloLabel}) cambiado a "${nuevoEntregado}" en respaldo local. Actualice Google Apps Script e implemente una Nueva versión para sincronizar la columna Entregado con Google Sheets.`,
          });
        } else if (nuevoEntregado === 'Entregado' && tabVista === 'activas') {
          setFeedbackEstado({
            type: 'success',
            text: `Entrega registrada para ${item.id} (${item.moduloLabel}). La solicitud ya no se muestra en Activas y puede consultarse en la pestaña Entregadas.`,
          });
        } else if (nuevoEntregado === 'Cancelado' && tabVista === 'activas') {
          setFeedbackEstado({
            type: 'success',
            text: `Entregado de ${item.id} (${item.moduloLabel}) actualizado a "Cancelado" y movido a la pestaña Canceladas.`,
          });
        } else {
          setFeedbackEstado({
            type: 'success',
            text: `Campo Entregado de ${item.id} (${item.moduloLabel}) actualizado a "${nuevoEntregado}" en Google Sheets.`,
          });
        }
      } else {
        setFeedbackEstado({
          type: 'error',
          text: res.error || `No se pudo actualizar el campo Entregado de ${item.id}.`,
        });
      }
    } finally {
      setActualizandoEstadoUid(null);
    }
  };

  const handleGuardarSoloCantidadYNotificar = async (item: ConsolidadoItem) => {
    if (!onActualizarEstado || !soportaAprobacionYCorreo(item.moduloKey)) return;
    const rawDraft = obtenerValorCantidadDraft(item).trim();
    if (rawDraft === '') {
      setFeedbackEstado({
        type: 'warning',
        text: `Digite primero la Cantidad Aprobada para ${item.id}.`,
      });
      cantidadAprobadaInputRefs.current[item.uid]?.focus();
      return;
    }
    const parsed = Math.floor(Number(rawDraft));
    if (!Number.isFinite(parsed) || parsed < 0) {
      setFeedbackEstado({
        type: 'warning',
        text: `La Cantidad Aprobada de ${item.id} debe ser un número entero mayor o igual a 0.`,
      });
      return;
    }

    const notificarCorreo = item.estado === 'Aprobado' || item.estado === 'No Aprobado';
    setActualizandoEstadoUid(item.uid);
    setFeedbackEstado(null);
    try {
      const res = await onActualizarEstado(
        item.moduloKey,
        item.id,
        item.estado,
        parsed,
        notificarCorreo
      );
      if (res.success) {
        if (res.pendingAppsScriptUpdate) {
          setFeedbackEstado({
            type: 'warning',
            text: `Cantidad Aprobada (${parsed}) de ${item.id} guardada en respaldo local. Actualice Google Apps Script para sincronizar y enviar el correo.`,
          });
        } else if (notificarCorreo && res.emailNotification?.sent) {
          setFeedbackEstado({
            type: 'success',
            text: `Cantidad Aprobada (${parsed}) de ${item.id} guardada y correo enviado automáticamente a ${
              res.emailNotification.to || item.correoConfirmacion
            }.`,
          });
        } else if (notificarCorreo && res.emailNotification && !res.emailNotification.sent) {
          setFeedbackEstado({
            type: 'warning',
            text: `Cantidad Aprobada (${parsed}) guardada para ${item.id}, pero no se pudo enviar el correo: ${
              res.emailNotification.error || 'verifique el Correo de confirmación.'
            }`,
          });
        } else {
          setFeedbackEstado({
            type: 'success',
            text: `Cantidad Aprobada (${parsed}) de ${item.id} guardada en Google Sheets.`,
          });
        }
      } else {
        setFeedbackEstado({
          type: 'error',
          text: res.error || `No se pudo guardar la Cantidad Aprobada de ${item.id}.`,
        });
      }
    } finally {
      setActualizandoEstadoUid(null);
    }
  };

  const handleEnviarRespuestaCorreo = async (item: ConsolidadoItem) => {
    if (!soportaAprobacionYCorreo(item.moduloKey) || !item.correoConfirmacion) return;
    const rawDraft = obtenerValorCantidadDraft(item).trim();
    const cantAprobada =
      rawDraft !== '' && Number.isFinite(Number(rawDraft))
        ? Math.max(0, Math.floor(Number(rawDraft)))
        : item.cantidadAprobada;

    setEnviandoRespuestaUid(item.uid);
    setFeedbackEstado(null);
    try {
      let res: EmailNotificationResult & { pendingAppsScriptUpdate?: boolean };
      if (item.moduloKey === 'especiales-personal' && item.rawEspecialPersonal) {
        res = await notifyRespuestaEspecialPersonalApi({
          item: {
            ...item.rawEspecialPersonal,
            estado: item.estado,
            ...(typeof cantAprobada === 'number' ? { cantidadAprobada: cantAprobada } : {}),
          },
          usuarioCodigo: sesion?.codigo || '',
          usuarioCargo: sesion?.cargo || '',
        });
      } else if (item.moduloKey === 'int-ext' && item.rawIntExt) {
        res = await notifyRespuestaIntExtApi({
          item: {
            ...item.rawIntExt,
            estado: item.estado,
            ...(typeof cantAprobada === 'number' ? { cantidadAprobada: cantAprobada } : {}),
          },
          usuarioCodigo: sesion?.codigo || '',
          usuarioCargo: sesion?.cargo || '',
        });
      } else if (item.moduloKey === 'solicitud-comunidad' && item.rawSolicitudComunidad) {
        res = await notifyRespuestaSolicitudComunidadApi({
          item: {
            ...item.rawSolicitudComunidad,
            estado: item.estado,
            ...(typeof cantAprobada === 'number' ? { cantidadAprobada: cantAprobada } : {}),
          },
          usuarioCodigo: sesion?.codigo || '',
          usuarioCargo: sesion?.cargo || '',
        });
      } else {
        return;
      }

      if (res.sent) {
        setFeedbackEstado({
          type: 'success',
          text: `Respuesta enviada a ${res.to || item.correoConfirmacion} para ${item.id}.`,
        });
      } else {
        setFeedbackEstado({
          type: res.pendingAppsScriptUpdate ? 'warning' : 'error',
          text:
            res.error ||
            `No se pudo enviar la respuesta al correo ${item.correoConfirmacion}.`,
        });
      }
    } finally {
      setEnviandoRespuestaUid(null);
    }
  };

  const handleRecargar = async () => {
    if (!onRecargarConsolidado || actualizando) return;
    setActualizando(true);
    try {
      await onRecargarConsolidado();
    } finally {
      setActualizando(false);
    }
  };

  const handleExportarExcel = () => {
    const wb = XLSX.utils.book_new();

    const rowsDetalle = registrosFiltrados.map((r) => ({
      Formulario: r.moduloLabel,
      ID: r.id,
      Semana: r.semanaLabel,
      'Fecha Solicitud': r.fechaSolicitud,
      'Solicitante / Responsable': r.solicitante,
      'Código / Cédula / Entidad': r.codigoOCedula,
      'Detalle Adicional': r.detalle || '—',
      Sede: r.sede,
      Producto: r.productoRaw || r.productoNorm,
      'Producto Normalizado': r.productoNorm,
      Cantidad: r.cantidad,
      Motivo: r.motivo,
      'Fecha Entrega': r.fechaEntrega,
      'Hora Entrega': r.horaEntrega || '—',
      'Cantidad Aprobada':
        soportaAprobacionYCorreo(r.moduloKey) && typeof r.cantidadAprobada === 'number'
          ? r.cantidadAprobada
          : '',
      Estado: r.estado,
      Entregado: r.entregado,
      Notificado: r.notificado,
      'Correo de confirmación': r.correoConfirmacion || '',
      Observación: r.observacion || '—',
    }));
    const wsDetalle = XLSX.utils.json_to_sheet(rowsDetalle);
    XLSX.utils.book_append_sheet(wb, wsDetalle, 'Consolidado');

    const rowsFormularios = MODULOS_CONSOLIDADO.map((m) => ({
      Formulario: m.label,
      Solicitudes: resumenPorModulo[m.key].solicitudes,
      'Ramos / Unidades': resumenPorModulo[m.key].unidades,
    }));
    rowsFormularios.push({
      Formulario: 'TOTAL GENERAL',
      Solicitudes: registrosFiltrados.length,
      'Ramos / Unidades': registrosFiltrados.reduce((acc, r) => acc + r.cantidad, 0),
    });
    const wsFormularios = XLSX.utils.json_to_sheet(rowsFormularios);
    XLSX.utils.book_append_sheet(wb, wsFormularios, 'Por Formulario');

    const rowsProductos = resumenGeneral.listaProductos.map((p) => ({
      Producto: p.producto,
      Solicitudes: p.solicitudes,
      'Total Ramos / Unidades': p.unidades,
      'Sede MG': p.mg,
      'Sede HA': p.ha,
      'Sede SC': p.sc,
    }));
    const wsProductos = XLSX.utils.json_to_sheet(rowsProductos);
    XLSX.utils.book_append_sheet(wb, wsProductos, 'Por Producto');

    const suffixSem = filtroSemana === 'todas' ? 'todas-semanas' : `sem-${filtroSemana}`;
    XLSX.writeFile(wb, `Consolidado_Flor_Obsequio_${suffixSem}.xlsx`);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5">
      {/* Encabezado del módulo */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <Layers className="w-5 h-5 text-[#0a2958] shrink-0" />
            <h1 className="text-lg sm:text-xl font-extrabold text-[#0a2958] tracking-tight">
              Consolidado de Solicitudes
            </h1>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Solicitud Especial · Solicitud Empresa · Obsequio Visitantes · Solicitud Comunidad
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {onRecargarConsolidado && (
            <button
              type="button"
              onClick={handleRecargar}
              disabled={actualizando}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${actualizando ? 'animate-spin' : ''}`} />
              <span>{actualizando ? 'Actualizando...' : 'Actualizar'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleExportarExcel}
            disabled={registrosFiltrados.length === 0}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#0a2958] hover:bg-[#0d3470] text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Exportar Excel</span>
          </button>
        </div>
      </div>

      {/* Banda consolidada de métricas y desglose (single-elevation con divisores 1px) */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-slate-200">
          <div className="p-4">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Solicitudes Filtradas
            </p>
            <p className="text-2xl font-extrabold text-[#0a2958] font-mono tabular-nums mt-1">
              {resumenGeneral.totalSolicitudes}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {filtroSemana === 'todas'
                ? 'Todas las semanas'
                : filtroSemana === 'sin'
                ? 'Sin semana asignada'
                : `Semana ${filtroSemana}`}
            </p>
          </div>

          <div className="p-4">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Total Ramos / Unidades
            </p>
            <p className="text-2xl font-extrabold text-[#E60000] font-mono tabular-nums mt-1">
              {resumenGeneral.totalUnidades}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
              MG {resumenGeneral.porSede.MG} · HA {resumenGeneral.porSede.HA} · SC {resumenGeneral.porSede.SC}
            </p>
          </div>

          <div className="p-4 col-span-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
              Desglose por Producto (Filtro Actual)
            </p>
            {resumenGeneral.listaProductos.length === 0 ? (
              <p className="text-xs text-slate-400">Sin unidades registradas para este filtro.</p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-1.5 text-xs">
                {resumenGeneral.listaProductos.map((item) => (
                  <div
                    key={item.producto}
                    className="flex items-center justify-between gap-2 border-b border-slate-100 pb-1"
                  >
                    <span className="font-semibold text-slate-700 truncate">{item.producto}</span>
                    <span className="font-mono tabular-nums font-bold text-[#0a2958] shrink-0">
                      {item.unidades}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Resumen numérico por formulario */}
        <div className="border-t border-slate-200 bg-slate-50/70 grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-slate-200">
          {MODULOS_CONSOLIDADO.map((m) => {
            const st = resumenPorModulo[m.key];
            return (
              <div
                key={m.key}
                className="px-4 py-2.5 text-left"
              >
                <p className="text-[11px] font-bold text-slate-600 truncate">{m.label}</p>
                <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                  <span className="font-extrabold text-[#0a2958]">{st.solicitudes}</span> reg. ·{' '}
                  <span className="font-extrabold text-slate-800">{st.unidades}</span> unid.
                </p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Barra de filtros principales: Semana, Producto, Estado y Búsqueda */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          {/* Filtro 1: Semana */}
          <div className="md:col-span-2">
            <label
              htmlFor="consolidado-filtro-semana"
              className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5"
            >
              Semana
            </label>
            <div className="relative">
              <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                id="consolidado-filtro-semana"
                value={filtroSemana}
                onChange={(e) => setFiltroSemana(e.target.value)}
                className="w-full pl-9 pr-8 py-2 text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0a2958]/20 focus:border-[#0a2958] cursor-pointer"
              >
                <option value="todas">Todas las semanas</option>
                {semanasDisponibles.numeros.map((num) => (
                  <option key={num} value={String(num)}>
                    Semana {num}
                  </option>
                ))}
                {semanasDisponibles.tieneSinSemana && (
                  <option value="sin">Sin semana asignada</option>
                )}
              </select>
            </div>
          </div>

          {/* Filtro 2: Producto (multi-selección) */}
          <div className="md:col-span-3 relative" ref={dropdownProductoRef}>
            <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
              Producto
            </span>
            <button
              type="button"
              onClick={() => setDropdownProductoAbierto((prev) => !prev)}
              aria-expanded={dropdownProductoAbierto}
              className="w-full flex items-center justify-between gap-2 px-3 py-2 text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100/70 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2 truncate">
                <Filter className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span className="truncate">
                  {productosSeleccionados.length === 0
                    ? 'Todos los productos'
                    : productosSeleccionados.length === 1
                    ? productosSeleccionados[0]
                    : `${productosSeleccionados.length} productos seleccionados`}
                </span>
              </span>
              <ChevronDown
                className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                  dropdownProductoAbierto ? 'rotate-180' : ''
                }`}
              />
            </button>

            {dropdownProductoAbierto && (
              <div className="absolute left-0 right-0 mt-1.5 bg-white border border-slate-200 rounded-xl shadow-lg z-30 p-2 space-y-1">
                <div className="flex items-center justify-between px-2 py-1 border-b border-slate-100">
                  <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    Filtrar por producto
                  </span>
                  {productosSeleccionados.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setProductosSeleccionados([])}
                      className="text-[11px] font-bold text-[#E60000] hover:underline cursor-pointer"
                    >
                      Ver todos
                    </button>
                  )}
                </div>

                <div className="max-h-60 overflow-y-auto divide-y divide-slate-50">
                  {productosDisponibles.map((prod) => {
                    const checked = productosSeleccionados.includes(prod);
                    const stats = conteoPorProductoSemana[prod];
                    return (
                      <button
                        key={prod}
                        type="button"
                        onClick={() => toggleProductoFiltro(prod)}
                        className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs transition-colors cursor-pointer ${
                          checked
                            ? 'bg-[#0a2958]/5 text-[#0a2958] font-bold'
                            : 'text-slate-700 hover:bg-slate-50 font-medium'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span
                            className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                              checked
                                ? 'bg-[#0a2958] border-[#0a2958] text-white'
                                : 'border-slate-300 bg-white'
                            }`}
                          >
                            {checked && <Check className="w-3 h-3" />}
                          </span>
                          <span className="truncate">{prod}</span>
                        </span>
                        <span className="font-mono tabular-nums text-[11px] text-slate-500 shrink-0">
                          {stats ? `${stats.solicitudes} (${stats.unidades})` : '0'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Filtro 3: Estado */}
          <div className="md:col-span-3">
            <label
              htmlFor="consolidado-filtro-estado"
              className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5"
            >
              Estado
            </label>
            <div className="relative">
              <Filter className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                id="consolidado-filtro-estado"
                value={filtroEstado}
                onChange={(e) => setFiltroEstado(e.target.value)}
                className="w-full pl-8 pr-8 py-2 text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0a2958]/20 focus:border-[#0a2958] cursor-pointer"
              >
                <option value="todos">Todos los estados</option>
                {ESTADOS_SOLICITUD_GENERAL.map((est) => (
                  <option key={est} value={est}>
                    {est}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Búsqueda rápida */}
          <div className="md:col-span-4">
            <label
              htmlFor="consolidado-busqueda"
              className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5"
            >
              Buscar en registros
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="consolidado-busqueda"
                type="text"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="ID, nombre, código, sede, visitante, empresa, entidad..."
                className="w-full pl-9 pr-8 py-2 text-xs text-slate-800 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0a2958]/20 focus:border-[#0a2958]"
              />
              {busqueda && (
                <button
                  type="button"
                  onClick={() => setBusqueda('')}
                  aria-label="Limpiar búsqueda"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Pestañas de control de entrega / archivo */}
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Vista consolidada">
            {(
              [
                { key: 'activas', label: 'Activas', count: conteosTabs.activas },
                { key: 'entregadas', label: 'Entregadas', count: conteosTabs.entregadas },
                { key: 'canceladas', label: 'Canceladas', count: conteosTabs.canceladas },
                { key: 'todas', label: 'Todas', count: conteosTabs.todas },
              ] as Array<{ key: TabVistaConsolidado; label: string; count: number }>
            ).map((tab) => {
              const selected = tabVista === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setTabVista(tab.key)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap inline-flex items-center transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[#0a2958] text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                  }`}
                >
                  {tab.label}{' '}
                  <span className="font-mono tabular-nums ml-1 opacity-85">
                    ({tab.count})
                  </span>
                </button>
              );
            })}
          </div>

          {hayFiltrosActivos && (
            <button
              type="button"
              onClick={limpiarFiltros}
              className="text-xs font-bold text-[#E60000] hover:underline cursor-pointer whitespace-nowrap"
            >
              Limpiar filtros
            </button>
          )}
        </div>
      </div>

      {/* Aviso al actualizar estado */}
      {feedbackEstado && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-2 ${
            feedbackEstado.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : feedbackEstado.type === 'warning'
              ? 'bg-amber-50 border-amber-200 text-amber-900'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2 font-medium">
            {feedbackEstado.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedbackEstado.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedbackEstado(null)}
            className="p-1 rounded-md hover:bg-black/5 cursor-pointer shrink-0"
            aria-label="Cerrar aviso"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Tabla principal de consolidado */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {actualizando && registrosConsolidados.length === 0 ? (
          <div className="p-4 space-y-2.5">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="h-10 bg-slate-100 rounded-lg animate-pulse"
              />
            ))}
          </div>
        ) : registrosFiltrados.length === 0 ? (
          <div className="py-12 px-6 text-center space-y-3">
            <FileText className="w-8 h-8 text-slate-300 mx-auto" />
            <div className="space-y-1">
              <p className="text-sm font-bold text-slate-700">
                No hay registros para mostrar
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                {registrosConsolidados.length === 0
                  ? 'Aún no se han registrado solicitudes en Solicitud Especial, Solicitud Empresa, Obsequio Visitantes o Solicitud Comunidad.'
                  : 'Ninguna solicitud coincide con la combinación actual de Semana, Producto, Estado o búsqueda.'}
              </p>
            </div>
            {hayFiltrosActivos && (
              <button
                type="button"
                onClick={limpiarFiltros}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0a2958] text-white text-xs font-bold hover:bg-[#0d3470] transition-colors cursor-pointer"
              >
                Restablecer filtros
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 px-3.5 whitespace-nowrap">Formulario</th>
                  <th className="py-2.5 px-3.5 whitespace-nowrap">ID / Semana</th>
                  <th className="py-2.5 px-3.5 whitespace-nowrap">Solicitante / Detalle</th>
                  <th className="py-2.5 px-3.5 whitespace-nowrap">Producto</th>
                  <th className="py-2.5 px-3.5 text-right whitespace-nowrap">Cant.</th>
                  <th className="py-2.5 px-3.5 whitespace-nowrap">Motivo</th>
                  <th className="py-2.5 px-3.5 whitespace-nowrap">Entrega</th>
                  <th className="py-2.5 px-3.5 text-right whitespace-nowrap">Cant. Aprobada</th>
                  <th className="py-2.5 px-3.5 whitespace-nowrap">Estado</th>
                  <th className="py-2.5 px-3.5 whitespace-nowrap">Entregado</th>
                  <th className="py-2.5 px-3.5 whitespace-nowrap">Notificado</th>
                  <th className="py-2.5 px-3.5 whitespace-nowrap">Correo de confirmación</th>
                  <th className="py-2.5 px-3.5 text-right whitespace-nowrap">Detalle</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {registrosFiltrados.map((item) => (
                  <tr
                    key={item.uid}
                    className="hover:bg-slate-50/90 transition-colors"
                  >
                    <td className="py-2.5 px-3.5 whitespace-nowrap font-bold text-[#0a2958]">
                      {item.moduloLabel}
                    </td>

                    <td className="py-2.5 px-3.5 whitespace-nowrap">
                      <div className="font-mono tabular-nums font-bold text-slate-800">
                        {item.id}
                      </div>
                      <div className="font-mono tabular-nums text-[11px] text-slate-500">
                        {item.semanaLabel}
                      </div>
                    </td>

                    <td className="py-2.5 px-3.5 max-w-[260px]">
                      <div className="font-semibold text-slate-800 truncate" title={item.solicitante}>
                        {item.solicitante}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        <span className="font-mono tabular-nums">{item.codigoOCedula}</span>
                        {item.detalle ? ` · ${item.detalle}` : ''}
                      </div>
                    </td>

                    <td className="py-2.5 px-3.5 whitespace-nowrap">
                      <div className="font-semibold text-slate-800">{item.productoNorm}</div>
                      {item.productoRaw &&
                        item.productoRaw.trim().toLowerCase() !== item.productoNorm.toLowerCase() && (
                          <div className="text-[11px] text-slate-400">{item.productoRaw}</div>
                        )}
                    </td>

                    <td className="py-2.5 px-3.5 whitespace-nowrap text-right font-mono tabular-nums font-extrabold text-[#0a2958]">
                      {item.cantidad}
                    </td>

                    <td
                      className="py-2.5 px-3.5 max-w-[180px] text-slate-700 font-semibold truncate"
                      title={item.motivo}
                    >
                      {item.motivo || '—'}
                    </td>

                    <td className="py-2.5 px-3.5 whitespace-nowrap">
                      <div className="font-mono tabular-nums text-slate-700">
                        {item.fechaEntrega ? formatShortDate(item.fechaEntrega) : '—'}
                      </div>
                      {item.horaEntrega && (
                        <div className="font-mono tabular-nums text-[11px] text-slate-500">
                          {item.horaEntrega}
                        </div>
                      )}
                    </td>

                    <td className="py-2.5 px-3.5 whitespace-nowrap text-right">
                      {soportaAprobacionYCorreo(item.moduloKey) ? (
                        puedeEditarEstado && onActualizarEstado ? (
                          <div className="inline-flex items-center justify-end gap-1">
                            <input
                              ref={(el) => {
                                cantidadAprobadaInputRefs.current[item.uid] = el;
                              }}
                              type="text"
                              inputMode="numeric"
                              aria-label={`Cantidad aprobada para ${item.id}`}
                              value={obtenerValorCantidadDraft(item)}
                              disabled={actualizandoEstadoUid === item.uid}
                              onChange={(e) =>
                                handleCantidadAprobadaInputChange(item.uid, e.target.value)
                              }
                              placeholder="Cant."
                              className="w-16 px-2 py-1 text-right text-xs font-mono tabular-nums font-bold text-[#0a2958] bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0a2958]/20 focus:border-[#0a2958] disabled:opacity-60"
                            />
                            {(item.estado === 'Aprobado' || item.estado === 'No Aprobado') &&
                              obtenerValorCantidadDraft(item).trim() !== '' &&
                              Number(obtenerValorCantidadDraft(item).trim()) !==
                                item.cantidadAprobada && (
                                <button
                                  type="button"
                                  disabled={actualizandoEstadoUid === item.uid}
                                  onClick={() => handleGuardarSoloCantidadYNotificar(item)}
                                  title="Guardar Cantidad Aprobada y enviar correo"
                                  className="p-1.5 rounded-lg bg-[#0a2958] hover:bg-[#0d3470] text-white transition cursor-pointer disabled:opacity-50"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                </button>
                              )}
                          </div>
                        ) : (
                          <span className="font-mono tabular-nums font-bold text-[#0a2958]">
                            {typeof item.cantidadAprobada === 'number'
                              ? item.cantidadAprobada
                              : '—'}
                          </span>
                        )
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>

                    <td className="py-2.5 px-3.5 whitespace-nowrap">
                      {puedeEditarEstado && onActualizarEstado ? (
                        <div className="flex items-center gap-1.5">
                          <select
                            aria-label={`Estado de solicitud ${item.id}`}
                            value={item.estado}
                            disabled={actualizandoEstadoUid === item.uid}
                            onChange={(e) =>
                              handleCambiarEstado(
                                item,
                                e.target.value as EstadoSolicitudGeneral
                              )
                            }
                            className={`text-xs font-bold px-2.5 py-1 rounded-lg border outline-hidden cursor-pointer disabled:opacity-60 ${claseSelectEstado(
                              item.estado
                            )}`}
                          >
                            {ESTADOS_SOLICITUD_GENERAL.map((est) => (
                              <option key={est} value={est}>
                                {est}
                              </option>
                            ))}
                          </select>
                          {actualizandoEstadoUid === item.uid && (
                            <RefreshCw className="w-3.5 h-3.5 text-[#0a2958] animate-spin shrink-0" />
                          )}
                          {soportaAprobacionYCorreo(item.moduloKey) &&
                            (item.estado === 'Aprobado' || item.estado === 'No Aprobado') &&
                            item.correoConfirmacion && (
                              <button
                                type="button"
                                disabled={
                                  enviandoRespuestaUid === item.uid ||
                                  actualizandoEstadoUid === item.uid
                                }
                                onClick={() => handleEnviarRespuestaCorreo(item)}
                                title={`Reenviar respuesta a ${item.correoConfirmacion}`}
                                className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-[#0a2958]/10 text-[#0a2958] transition cursor-pointer disabled:opacity-50"
                              >
                                {enviandoRespuestaUid === item.uid ? (
                                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Mail className="w-3.5 h-3.5" />
                                )}
                              </button>
                            )}
                        </div>
                      ) : (
                        <div
                          className={`flex items-center gap-1.5 font-semibold ${colorEstadoTexto(
                            item.estado
                          )}`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full shrink-0 ${colorDotEstado(
                              item.estado
                            )}`}
                          />
                          <span>{item.estado}</span>
                        </div>
                      )}
                    </td>

                    <td className="py-2.5 px-3.5 whitespace-nowrap">
                      {puedeEditarEstado && onActualizarEstado ? (
                        <select
                          aria-label={`Estado de entrega de ${item.id}`}
                          value={item.entregado}
                          disabled={actualizandoEstadoUid === item.uid}
                          onChange={(e) =>
                            handleCambiarEntregado(
                              item,
                              e.target.value as EstadoEntregaSolicitud
                            )
                          }
                          className={`text-xs font-bold px-2.5 py-1 rounded-lg border outline-hidden cursor-pointer disabled:opacity-60 ${claseSelectEntregado(
                            item.entregado
                          )}`}
                        >
                          {ESTADOS_ENTREGA_SOLICITUD.map((ent) => (
                            <option key={ent} value={ent}>
                              {ent}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <div
                          className={`flex items-center gap-1.5 font-semibold ${colorEstadoTexto(
                            item.entregado
                          )}`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full shrink-0 ${colorDotEstado(
                              item.entregado
                            )}`}
                          />
                          <span>{item.entregado}</span>
                        </div>
                      )}
                    </td>

                    <td
                      className="py-2.5 px-3.5 max-w-[180px] text-emerald-700 font-medium truncate"
                      title={item.notificado}
                    >
                      {item.notificado}
                    </td>

                    <td
                      className="py-2.5 px-3.5 max-w-[200px] text-[#0a2958] font-medium truncate"
                      title={item.correoConfirmacion || ''}
                    >
                      {item.correoConfirmacion || '—'}
                    </td>

                    <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setDetalleUidSeleccionado(item.uid)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 text-[11px] font-bold text-[#0a2958] hover:bg-slate-100 transition-colors cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Ver</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal de detalle del registro */}
      {detalleSeleccionado && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Detalle de solicitud consolidada"
        >
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-lg w-full overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  {detalleSeleccionado.moduloLabel}
                </p>
                <h2 className="text-base font-extrabold text-[#0a2958] font-mono tabular-nums">
                  {detalleSeleccionado.id} · {detalleSeleccionado.semanaLabel}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setDetalleUidSeleccionado(null)}
                aria-label="Cerrar detalle"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <span className="text-slate-500 block">Solicitante / Usuario</span>
                  <span className="font-bold text-slate-800">{detalleSeleccionado.solicitante}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Código / Cédula / Entidad</span>
                  <span className="font-mono tabular-nums font-bold text-slate-800">
                    {detalleSeleccionado.codigoOCedula}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Producto</span>
                  <span className="font-bold text-slate-800">
                    {detalleSeleccionado.productoRaw || detalleSeleccionado.productoNorm}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Cantidad</span>
                  <span className="font-mono tabular-nums font-extrabold text-[#E60000]">
                    {detalleSeleccionado.cantidad}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Sede</span>
                  <span className="font-bold text-slate-800">{detalleSeleccionado.sede}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Fecha Solicitud</span>
                  <span className="font-mono tabular-nums text-slate-800">
                    {detalleSeleccionado.fechaSolicitud || '—'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Fecha Entrega</span>
                  <span className="font-mono tabular-nums text-slate-800">
                    {detalleSeleccionado.fechaEntrega || '—'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Hora Entrega</span>
                  <span className="font-mono tabular-nums text-slate-800">
                    {detalleSeleccionado.horaEntrega || '—'}
                  </span>
                </div>
              </div>

              {detalleSeleccionado.detalle && (
                <div className="pt-2 border-t border-slate-100">
                  <span className="text-slate-500 block">Información Específica</span>
                  <span className="font-semibold text-slate-800">{detalleSeleccionado.detalle}</span>
                </div>
              )}

              <div className="pt-2 border-t border-slate-100">
                <span className="text-slate-500 block">Motivo</span>
                <span className="font-semibold text-slate-800">{detalleSeleccionado.motivo}</span>
              </div>

              {soportaAprobacionYCorreo(detalleSeleccionado.moduloKey) && (
                <div className="pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                  <div>
                    <span className="text-slate-500 block mb-1">Cantidad Aprobada</span>
                    {puedeEditarEstado && onActualizarEstado ? (
                      <div className="inline-flex items-center gap-1.5">
                        <input
                          type="text"
                          inputMode="numeric"
                          aria-label={`Cantidad aprobada en detalle para ${detalleSeleccionado.id}`}
                          value={obtenerValorCantidadDraft(detalleSeleccionado)}
                          disabled={actualizandoEstadoUid === detalleSeleccionado.uid}
                          onChange={(e) =>
                            handleCantidadAprobadaInputChange(
                              detalleSeleccionado.uid,
                              e.target.value
                            )
                          }
                          placeholder="Cant."
                          className="w-24 px-2.5 py-1.5 text-right text-xs font-mono tabular-nums font-bold text-[#0a2958] bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0a2958]/20 focus:border-[#0a2958] disabled:opacity-60"
                        />
                        {(detalleSeleccionado.estado === 'Aprobado' ||
                          detalleSeleccionado.estado === 'No Aprobado') &&
                          obtenerValorCantidadDraft(detalleSeleccionado).trim() !== '' &&
                          Number(obtenerValorCantidadDraft(detalleSeleccionado).trim()) !==
                            detalleSeleccionado.cantidadAprobada && (
                            <button
                              type="button"
                              disabled={actualizandoEstadoUid === detalleSeleccionado.uid}
                              onClick={() =>
                                handleGuardarSoloCantidadYNotificar(detalleSeleccionado)
                              }
                              title="Guardar Cantidad Aprobada y enviar correo"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0a2958] hover:bg-[#0d3470] text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>Guardar</span>
                            </button>
                          )}
                      </div>
                    ) : (
                      <span className="font-mono tabular-nums font-bold text-[#0a2958]">
                        {typeof detalleSeleccionado.cantidadAprobada === 'number'
                          ? detalleSeleccionado.cantidadAprobada
                          : '—'}
                      </span>
                    )}
                  </div>
                  <div>
                    <span className="text-slate-500 block mb-1">Correo de confirmación</span>
                    <span className="font-semibold text-[#0a2958] break-all">
                      {detalleSeleccionado.correoConfirmacion || '—'}
                    </span>
                  </div>
                </div>
              )}

              <div className="pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                <div>
                  <span className="text-slate-500 block mb-1">Estado</span>
                  {puedeEditarEstado && onActualizarEstado ? (
                    <div className="flex items-center gap-1.5">
                      <select
                        aria-label={`Cambiar estado de ${detalleSeleccionado.id}`}
                        value={detalleSeleccionado.estado}
                        disabled={actualizandoEstadoUid === detalleSeleccionado.uid}
                        onChange={(e) =>
                          handleCambiarEstado(
                            detalleSeleccionado,
                            e.target.value as EstadoSolicitudGeneral
                          )
                        }
                        className={`text-xs font-bold px-2.5 py-1.5 rounded-lg border outline-hidden cursor-pointer disabled:opacity-60 ${claseSelectEstado(
                          detalleSeleccionado.estado
                        )}`}
                      >
                        {ESTADOS_SOLICITUD_GENERAL.map((est) => (
                          <option key={est} value={est}>
                            {est}
                          </option>
                        ))}
                      </select>
                      {soportaAprobacionYCorreo(detalleSeleccionado.moduloKey) &&
                        (detalleSeleccionado.estado === 'Aprobado' ||
                          detalleSeleccionado.estado === 'No Aprobado') &&
                        detalleSeleccionado.correoConfirmacion && (
                          <button
                            type="button"
                            disabled={
                              enviandoRespuestaUid === detalleSeleccionado.uid ||
                              actualizandoEstadoUid === detalleSeleccionado.uid
                            }
                            onClick={() => handleEnviarRespuestaCorreo(detalleSeleccionado)}
                            title={`Reenviar respuesta a ${detalleSeleccionado.correoConfirmacion}`}
                            className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-[#0a2958]/10 text-[#0a2958] transition cursor-pointer disabled:opacity-50"
                          >
                            {enviandoRespuestaUid === detalleSeleccionado.uid ? (
                              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Mail className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                    </div>
                  ) : (
                    <span className={`font-bold ${colorEstadoTexto(detalleSeleccionado.estado)}`}>
                      {detalleSeleccionado.estado}
                    </span>
                  )}
                </div>
                <div>
                  <span className="text-slate-500 block mb-1">Entregado</span>
                  {puedeEditarEstado && onActualizarEstado ? (
                    <select
                      aria-label={`Cambiar entregado de ${detalleSeleccionado.id}`}
                      value={detalleSeleccionado.entregado}
                      disabled={actualizandoEstadoUid === detalleSeleccionado.uid}
                      onChange={(e) =>
                        handleCambiarEntregado(
                          detalleSeleccionado,
                          e.target.value as EstadoEntregaSolicitud
                        )
                      }
                      className={`text-xs font-bold px-2.5 py-1.5 rounded-lg border outline-hidden cursor-pointer disabled:opacity-60 ${claseSelectEntregado(
                        detalleSeleccionado.entregado
                      )}`}
                    >
                      {ESTADOS_ENTREGA_SOLICITUD.map((ent) => (
                        <option key={ent} value={ent}>
                          {ent}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className={`font-bold ${colorEstadoTexto(detalleSeleccionado.entregado)}`}>
                      {detalleSeleccionado.entregado}
                    </span>
                  )}
                </div>
                <div className="sm:col-span-2">
                  <span className="text-slate-500 block mb-1">Notificado</span>
                  <span className="font-semibold text-emerald-700 break-all">
                    {detalleSeleccionado.notificado}
                  </span>
                </div>
              </div>

              {detalleSeleccionado.observacion && (
                <div className="pt-2 border-t border-slate-100">
                  <span className="text-slate-500 block">Observación</span>
                  <p className="text-slate-700 mt-0.5">{detalleSeleccionado.observacion}</p>
                </div>
              )}

              {detalleSeleccionado.fotoCarta &&
                /^https?:\/\//i.test(detalleSeleccionado.fotoCarta) && (
                  <div className="pt-2 border-t border-slate-100">
                    <a
                      href={detalleSeleccionado.fotoCarta}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0a2958] hover:underline"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>Abrir carta adjunta en Drive</span>
                    </a>
                  </div>
                )}
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setDetalleUidSeleccionado(null)}
                className="px-4 py-1.5 rounded-lg bg-[#0a2958] text-white text-xs font-bold hover:bg-[#0d3470] cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
