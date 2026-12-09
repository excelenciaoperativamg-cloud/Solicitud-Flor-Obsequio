import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Gift,
  UserCheck,
  Sparkles,
  Calendar,
  MessageSquare,
  Send,
  CheckCircle2,
  AlertTriangle,
  Copy,
  LogOut,
  Search,
  Download,
  RefreshCw,
  Check,
  X,
  ChevronDown,
  Mail,
  Plus,
  Building2,
  Clock,
  Users,
} from 'lucide-react';
import confetti from 'canvas-confetti';
import * as XLSX from 'xlsx';
import {
  CorreoAutorizadoConfig,
  EstadoSolicitudGeneral,
  ObsequioVisitante,
  TrabajadorMaestro,
} from '../types';
import { EmailNotificationResult, retryEmailObsequioVisitantesApi } from '../services/apiClient';
import {
  getTodayString,
  toDateString,
  formatDateSpanish,
  formatShortDate,
  getISOWeekNumber,
  addDaysToDateString,
} from '../utils/dateUtils';
import {
  GRUPOS_PRODUCTO_CORREO_META,
  resolverDestinatariosPorProductos,
} from '../utils/correosAutorizados';

interface ObsequioVisitantesFormProps {
  sesion: TrabajadorMaestro;
  obsequioVisitantes: ObsequioVisitante[];
  sheetsSupported: boolean;
  emailSupported?: boolean;
  obsequioVisitantesSheetActual?: string;
  needsAppsScriptUpdate?: boolean;
  onGuardarObsequioVisitante: (
    nueva: ObsequioVisitante | ObsequioVisitante[],
    correoNotificacion?: string
  ) => Promise<{
    success: boolean;
    error?: string;
    solicitud?: ObsequioVisitante;
    solicitudes?: ObsequioVisitante[];
    pendingAppsScriptUpdate?: boolean;
    obsequioVisitantesSheetName?: string;
    needsAppsScriptUpdate?: boolean;
    emailNotification?: EmailNotificationResult;
  }>;
  onRecargarObsequioVisitantes?: () => Promise<void>;
  onCerrarSesion?: () => void;
  correosFijosConfig?: CorreoAutorizadoConfig;
}

const EMPRESAS_BASE_OV = ['GHT'] as const;
const STORAGE_EMPRESAS_OV_KEY = 'sfo_empresas_obsequio_visitantes_custom';
const PRODUCTOS_OV = ['Rosa', 'Bouquet', 'Alstroemeria', 'Clavel', 'Gypso'] as const;
const ROSA_OPCIONES_OV = ['Rosa', 'Bouquet'] as const;
const PRODUCTOS_RESTO_OV = ['Alstroemeria', 'Clavel', 'Gypso'] as const;
const MOTIVO_FIJO_OV = 'Visitante';
const ESTADO_INICIAL_OV: EstadoSolicitudGeneral = 'Pendiente Aprobación';
const EMAIL_ITEM_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizarTextoEstadoOV(raw?: string): string {
  return String(raw || '')
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function esEstadoPendienteAprobacion(estado?: string): boolean {
  return normalizarTextoEstadoOV(estado) === 'PENDIENTE APROBACION';
}

function esEstadoNoAprobado(estado?: string): boolean {
  return normalizarTextoEstadoOV(estado) === 'NO APROBADO';
}

function esEstadoCancelado(estado?: string): boolean {
  const norm = normalizarTextoEstadoOV(estado);
  return norm === 'CANCELADO' || norm === 'CANCELADA';
}

function obtenerEstadoRealOV(s: ObsequioVisitante): EstadoSolicitudGeneral {
  const raw = String(s.estado || '').trim();
  if (!raw || raw.includes('@')) return ESTADO_INICIAL_OV;
  const norm = normalizarTextoEstadoOV(raw);
  if (norm === 'APROBADO' || norm === 'APROBADA') return 'Aprobado';
  if (norm === 'NO APROBADO' || norm === 'NO APROBADA') return 'No Aprobado';
  if (norm === 'CANCELADO' || norm === 'CANCELADA') return 'Cancelado';
  if (norm === 'PENDIENTE APROBACION') return 'Pendiente Aprobación';
  return ESTADO_INICIAL_OV;
}

function obtenerNotificadoRealOV(s: ObsequioVisitante): string {
  if (s.notificado && String(s.notificado).trim()) return String(s.notificado).trim();
  if (s.estado && String(s.estado).includes('@')) return String(s.estado).trim();
  return 'Registrada';
}

function inferirSedePorProducto(producto: string): string {
  const p = String(producto || '').trim().toLowerCase();
  if (p.includes('gypso')) return 'MG, HA';
  if (p === 'alstroemeria') return 'HA';
  if (p === 'clavel') return 'SC';
  if (p.includes('rosa') || p === 'bouquet') return 'MG';
  return '';
}

function parsearListaCorreos(raw: string): {
  correos: string[];
  invalidos: string[];
  normalizado: string;
} {
  const partes = String(raw || '')
    .split(/[,;]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  const correos: string[] = [];
  const vistos = new Set<string>();
  const invalidos: string[] = [];

  for (const correo of partes) {
    if (!EMAIL_ITEM_REGEX.test(correo)) {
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
  };
}

function obtenerNumSemanaOV(s: ObsequioVisitante): number {
  const m = String(s.semana || '').match(/(\d+)/);
  if (m) return Number(m[1]);
  if (s.fechaEntrega) return getISOWeekNumber(s.fechaEntrega);
  return 0;
}

function obtenerFechaMinimaOV(ahora: Date = new Date()): {
  fechaHoy: string;
  esDespuesDeLas7: boolean;
  fechaMinima: string;
} {
  const fechaHoy = toDateString(ahora);
  const minutosDelDia = ahora.getHours() * 60 + ahora.getMinutes();
  const esDespuesDeLas7 = minutosDelDia >= 7 * 60;
  const fechaMinima = esDespuesDeLas7 ? addDaysToDateString(fechaHoy, 1) : fechaHoy;
  return { fechaHoy, esDespuesDeLas7, fechaMinima };
}

export const ObsequioVisitantesForm: React.FC<ObsequioVisitantesFormProps> = ({
  sesion,
  obsequioVisitantes,
  sheetsSupported,
  emailSupported = true,
  obsequioVisitantesSheetActual = '',
  needsAppsScriptUpdate = false,
  onGuardarObsequioVisitante,
  onRecargarObsequioVisitantes,
  onCerrarSesion,
  correosFijosConfig,
}) => {
  const [ahoraCorte, setAhoraCorte] = useState<Date>(() => new Date());
  const {
    fechaHoy: fechaSolicitud,
    esDespuesDeLas7,
    fechaMinima: fechaMinimaEntrega,
  } = useMemo(() => obtenerFechaMinimaOV(ahoraCorte), [ahoraCorte]);

  const algunGrupoCorreosConfigurado = useMemo(
    () =>
      GRUPOS_PRODUCTO_CORREO_META.some(
        (g) => (correosFijosConfig?.porProducto?.[g.key] || []).length > 0
      ),
    [correosFijosConfig]
  );

  const [nombreVisitante, setNombreVisitante] = useState('');
  const [hayMasPersonas, setHayMasPersonas] = useState(false);
  const [cantidadAcompanantes, setCantidadAcompanantes] = useState('');
  const [empresasPersonalizadas, setEmpresasPersonalizadas] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_EMPRESAS_OV_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [empresaSeleccionada, setEmpresaSeleccionada] = useState<string>('GHT');
  const [mostrandoInputEmpresa, setMostrandoInputEmpresa] = useState(false);
  const [nuevaEmpresaInput, setNuevaEmpresaInput] = useState('');
  const [productosCantidades, setProductosCantidades] = useState<Record<string, string>>({});

  const [fechaEntrega, setFechaEntrega] = useState(() => obtenerFechaMinimaOV(new Date()).fechaMinima);
  const [horaEntrega, setHoraEntrega] = useState('');
  const [observacion, setObservacion] = useState('');
  const [correoNotificacion, setCorreoNotificacion] = useState('');

  const [errores, setErrores] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [solicitudesExitosas, setSolicitudesExitosas] = useState<ObsequioVisitante[]>([]);
  const [emailResultado, setEmailResultado] = useState<EmailNotificationResult | null>(null);
  const [reintentandoCorreo, setReintentandoCorreo] = useState(false);
  const [avisoPendienteScript, setAvisoPendienteScript] = useState(false);
  const [copiadoId, setCopiadoId] = useState(false);

  const [busquedaTabla, setBusquedaTabla] = useState('');
  const [filtroSemana, setFiltroSemana] = useState<string>('todas');
  const [productosFiltro, setProductosFiltro] = useState<string[]>([]);
  const [dropdownProductoAbierto, setDropdownProductoAbierto] = useState(false);
  const dropdownProductoRef = useRef<HTMLDivElement | null>(null);
  const [recargandoTabla, setRecargandoTabla] = useState(false);

  const productosSeleccionadosOrdenados = useMemo(
    () => PRODUCTOS_OV.filter((p) => Object.prototype.hasOwnProperty.call(productosCantidades, p)),
    [productosCantidades]
  );

  const destinosPorProducto = useMemo(
    () => resolverDestinatariosPorProductos(correosFijosConfig, productosSeleccionadosOrdenados),
    [correosFijosConfig, productosSeleccionadosOrdenados]
  );
  const correosFijosTexto = destinosPorProducto.toTexto;
  const correosGerenciaCcTexto = destinosPorProducto.ccTexto;
  const tieneCorreosFijosActivos =
    destinosPorProducto.todosTienenDestinatario && correosFijosConfig?.soloFijos !== false;

  useEffect(() => {
    if (!tieneCorreosFijosActivos && correosFijosTexto) {
      setCorreoNotificacion(correosFijosTexto);
    } else if (tieneCorreosFijosActivos) {
      setCorreoNotificacion('');
    }
  }, [tieneCorreosFijosActivos, correosFijosTexto]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_EMPRESAS_OV_KEY, JSON.stringify(empresasPersonalizadas));
    } catch {}
  }, [empresasPersonalizadas]);

  useEffect(() => {
    const id = setInterval(() => {
      setAhoraCorte(new Date());
    }, 15000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    setFechaEntrega((prev) => (!prev || prev < fechaMinimaEntrega ? fechaMinimaEntrega : prev));
  }, [fechaMinimaEntrega]);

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

  const semanaCalculada = useMemo(() => {
    return fechaEntrega ? getISOWeekNumber(fechaEntrega) : getISOWeekNumber(fechaSolicitud);
  }, [fechaEntrega, fechaSolicitud]);

  const siguienteNumeroId = useMemo(() => {
    const year = new Date().getFullYear();
    let maxNum = 0;
    for (const s of obsequioVisitantes) {
      const m = String(s.id || '').match(/^OV-(\d{4})-(\d+)$/i);
      if (m && Number(m[1]) === year) {
        maxNum = Math.max(maxNum, Number(m[2]));
      }
    }
    return Math.max(maxNum + 1, obsequioVisitantes.length + 1);
  }, [obsequioVisitantes]);

  // productosSeleccionadosOrdenados calculado arriba junto con destinosPorProducto

  const acompanantesNum = useMemo(() => {
    if (!hayMasPersonas) return 0;
    const n = Math.floor(Number(cantidadAcompanantes) || 0);
    return n >= 1 ? n : 0;
  }, [hayMasPersonas, cantidadAcompanantes]);

  const personasVisita = 1 + acompanantesNum;

  const maxRamosPermitidos = personasVisita * 2;

  const totalRamosSeleccionados = useMemo(() => {
    return productosSeleccionadosOrdenados.reduce((acc, prod) => {
      const n = Number(productosCantidades[prod]);
      return acc + (!Number.isNaN(n) && n > 0 ? Math.floor(n) : 0);
    }, 0);
  }, [productosSeleccionadosOrdenados, productosCantidades]);

  const opcionesEmpresaVisibles = useMemo(() => {
    const mapa = new Map<string, string>();
    const agregar = (val?: string) => {
      const limpio = String(val || '').trim();
      if (!limpio) return;
      const clave = limpio.toLowerCase();
      if (!mapa.has(clave)) mapa.set(clave, limpio);
    };
    EMPRESAS_BASE_OV.forEach(agregar);
    empresasPersonalizadas.forEach(agregar);
    obsequioVisitantes.forEach((s) => agregar(s.empresa));
    return Array.from(mapa.values());
  }, [empresasPersonalizadas, obsequioVisitantes]);

  const empresaFinal =
    mostrandoInputEmpresa && nuevaEmpresaInput.trim()
      ? nuevaEmpresaInput.trim()
      : empresaSeleccionada.trim();

  const handleAgregarEmpresaPersonalizada = () => {
    const limpio = nuevaEmpresaInput.trim();
    if (!limpio) return;
    if (!opcionesEmpresaVisibles.some((emp) => emp.toLowerCase() === limpio.toLowerCase())) {
      setEmpresasPersonalizadas((prev) => [...prev, limpio]);
    }
    setEmpresaSeleccionada(limpio);
    setNuevaEmpresaInput('');
    setMostrandoInputEmpresa(false);
    setErrores((prev) => {
      const next = { ...prev };
      delete next.empresa;
      return next;
    });
  };

  const toggleProducto = (prod: string) => {
    setProductosCantidades((prev) => {
      if (Object.prototype.hasOwnProperty.call(prev, prod)) {
        return {};
      }
      return { [prod]: '1' };
    });
    setErrores((prev) => {
      const next = { ...prev };
      delete next.producto;
      delete next.cantidad;
      for (const key of Object.keys(next)) {
        if (key.startsWith('cant_')) {
          delete next[key];
        }
      }
      return next;
    });
  };

  const rosaGrupoActivo =
    Object.prototype.hasOwnProperty.call(productosCantidades, 'Rosa') ||
    Object.prototype.hasOwnProperty.call(productosCantidades, 'Bouquet');

  const rosaOpcionSeleccionada: 'Rosa' | 'Bouquet' | null =
    Object.prototype.hasOwnProperty.call(productosCantidades, 'Bouquet')
      ? 'Bouquet'
      : Object.prototype.hasOwnProperty.call(productosCantidades, 'Rosa')
      ? 'Rosa'
      : null;

  const toggleRosaGrupo = () => {
    setProductosCantidades((prev): Record<string, string> => {
      if (
        Object.prototype.hasOwnProperty.call(prev, 'Rosa') ||
        Object.prototype.hasOwnProperty.call(prev, 'Bouquet')
      ) {
        return {};
      }
      return { Rosa: '1' };
    });
    setErrores((prev) => {
      const next = { ...prev };
      delete next.producto;
      delete next.cantidad;
      for (const key of Object.keys(next)) {
        if (key.startsWith('cant_')) {
          delete next[key];
        }
      }
      return next;
    });
  };

  const seleccionarSubOpcionRosa = (opcion: 'Rosa' | 'Bouquet') => {
    setProductosCantidades((prev) => {
      const cantActual = prev['Rosa'] ?? prev['Bouquet'] ?? '1';
      return { [opcion]: cantActual };
    });
    setErrores((prev) => {
      const next = { ...prev };
      delete next.producto;
      delete next.cantidad;
      for (const key of Object.keys(next)) {
        if (key.startsWith('cant_')) {
          delete next[key];
        }
      }
      return next;
    });
  };

  const cambiarCantidadProducto = (prod: string, valor: string) => {
    setProductosCantidades((prev) => ({
      ...prev,
      [prod]: valor.replace(/\D/g, ''),
    }));
    setErrores((prev) => {
      const next = { ...prev };
      delete next.cantidad;
      delete next[`cant_${prod}`];
      return next;
    });
  };

  const validarFormulario = (): boolean => {
    const errs: Record<string, string> = {};

    if (!nombreVisitante.trim()) {
      errs.nombreVisitante = 'Digite el nombre del visitante.';
    }

    const cantAcompNum = Math.floor(Number(cantidadAcompanantes) || 0);
    if (hayMasPersonas) {
      if (!cantidadAcompanantes.trim() || Number.isNaN(cantAcompNum) || cantAcompNum < 1) {
        errs.cantidadAcompanantes =
          'Ingrese la cantidad de acompañantes adicionales (mínimo 1).';
      }
    }
    const acompValidos = hayMasPersonas && cantAcompNum >= 1 ? cantAcompNum : 0;
    const personasValidas = 1 + acompValidos;
    const maxRamosVal = personasValidas * 2;

    if (!empresaFinal) {
      errs.empresa = 'Seleccione o agregue la empresa del visitante.';
    }

    if (productosSeleccionadosOrdenados.length === 0) {
      errs.producto =
        'Seleccione un producto (Rosa, Bouquet, Alstroemeria, Clavel o Gypso) e ingrese la cantidad.';
    } else if (productosSeleccionadosOrdenados.length > 1) {
      errs.producto = 'Solo se permite seleccionar un producto por solicitud.';
    } else {
      const prod = productosSeleccionadosOrdenados[0];
      const cantNum = Number(productosCantidades[prod]);
      if (!productosCantidades[prod] || Number.isNaN(cantNum) || cantNum < 1) {
        errs[`cant_${prod}`] = `Ingrese una cantidad válida (mínimo 1) para ${prod}.`;
        errs.cantidad = 'Revise la cantidad ingresada para el producto.';
      } else if (cantNum > maxRamosVal) {
        errs[`cant_${prod}`] = `Máximo 2 ramos por persona (${maxRamosVal} ramos para ${personasValidas} ${
          personasValidas === 1 ? 'persona' : 'personas'
        }${
          acompValidos > 0
            ? `: 1 visitante + ${acompValidos} ${
                acompValidos === 1 ? 'acompañante' : 'acompañantes'
              }`
            : ''
        }).`;
        errs.cantidad = `La cantidad supera el máximo permitido de ${maxRamosVal} ramos (2 por persona, contando al visitante${
          acompValidos > 0 ? ` y ${acompValidos} acompañante(s)` : ''
        }).`;
      }
    }

    const ahoraActual = new Date();
    setAhoraCorte(ahoraActual);
    const {
      esDespuesDeLas7: despuesDeLas7Actual,
      fechaMinima: fechaMinimaActual,
    } = obtenerFechaMinimaOV(ahoraActual);

    if (!fechaEntrega) {
      errs.fechaEntrega = 'Seleccione la fecha de entrega.';
    } else if (fechaEntrega < fechaMinimaActual) {
      errs.fechaEntrega = despuesDeLas7Actual
        ? `Solicitar los ramos antes de la 7:00 am. Después de las 7:00 am se habilita a partir del ${formatShortDate(
            fechaMinimaActual
          )}.`
        : `La fecha de entrega no puede ser anterior a hoy (${formatShortDate(
            fechaMinimaActual
          )}).`;
    }

    if (!horaEntrega) {
      errs.horaEntrega = 'Seleccione la hora de entrega.';
    }

    if (!tieneCorreosFijosActivos) {
      const parsedCorreos = parsearListaCorreos(correoNotificacion);
      if (!correoNotificacion.trim()) {
        errs.correoNotificacion = 'Ingrese el correo electrónico para enviar la notificación.';
      } else if (parsedCorreos.invalidos.length > 0 || parsedCorreos.correos.length === 0) {
        errs.correoNotificacion =
          parsedCorreos.invalidos.length > 0
            ? `Correo(s) con formato inválido: ${parsedCorreos.invalidos.join(', ')}`
            : 'Ingrese un correo electrónico válido.';
      }
    }

    setErrores(errs);
    return Object.keys(errs).length === 0;
  };

  const limpiarFormulario = () => {
    const ahoraReset = new Date();
    setAhoraCorte(ahoraReset);
    const { fechaMinima: fechaMinimaReset } = obtenerFechaMinimaOV(ahoraReset);
    setNombreVisitante('');
    setHayMasPersonas(false);
    setCantidadAcompanantes('');
    setEmpresaSeleccionada('GHT');
    setMostrandoInputEmpresa(false);
    setNuevaEmpresaInput('');
    setProductosCantidades({});
    setFechaEntrega(fechaMinimaReset);
    setHoraEntrega('');
    setObservacion('');
    setCorreoNotificacion('');
    setErrores({});
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validarFormulario()) return;

    if (
      mostrandoInputEmpresa &&
      nuevaEmpresaInput.trim() &&
      !opcionesEmpresaVisibles.some((emp) => emp.toLowerCase() === empresaFinal.toLowerCase())
    ) {
      setEmpresasPersonalizadas((prev) => [...prev, empresaFinal]);
    }

    setIsSubmitting(true);
    setErrores({});

    try {
      const correoLimpio = tieneCorreosFijosActivos
        ? correosFijosTexto
        : parsearListaCorreos(correoNotificacion).normalizado;
      const year = new Date().getFullYear();
      const semanaStr = String(semanaCalculada);
      const cantAcompFinal = hayMasPersonas
        ? Math.max(1, Math.floor(Number(cantidadAcompanantes) || 1))
        : 0;

      const listaSolicitudes: ObsequioVisitante[] = productosSeleccionadosOrdenados
        .slice(0, 1)
        .map((prod, idx) => ({
          id: `OV-${year}-${String(siguienteNumeroId + idx).padStart(3, '0')}`,
          fechaSolicitud,
          codigo: sesion.codigo.trim(),
          nombre: sesion.nombre.trim(),
          sede: inferirSedePorProducto(prod),
          producto: prod,
          cantidad: Math.max(1, Math.floor(Number(productosCantidades[prod]) || 1)),
          motivo: MOTIVO_FIJO_OV,
          nombreVisitante: nombreVisitante.trim(),
          cantidadAcompanantes: cantAcompFinal,
          empresa: empresaFinal,
          semana: semanaStr,
          fechaEntrega,
          horaEntrega,
          observacion: observacion.trim(),
          notificado: correoLimpio || 'Registrada',
          estado: ESTADO_INICIAL_OV,
          creadoEn: Date.now() + idx,
        })
      );

      const res = await onGuardarObsequioVisitante(listaSolicitudes, correoLimpio);

      if (res.success && (res.solicitudes?.length || res.solicitud)) {
        const guardadas =
          res.solicitudes && res.solicitudes.length > 0
            ? res.solicitudes
            : res.solicitud
            ? [res.solicitud]
            : listaSolicitudes;
        setSolicitudesExitosas(guardadas);
        setEmailResultado(res.emailNotification || null);
        setAvisoPendienteScript(
          !!res.pendingAppsScriptUpdate || !!res.needsAppsScriptUpdate
        );
        limpiarFormulario();
        try {
          confetti({
            particleCount: 70,
            spread: 60,
            origin: { y: 0.65 },
            colors: ['#0a2958', '#E60000', '#10b981'],
          });
        } catch {}
      } else {
        setErrores({
          general: res.error || 'No se pudo guardar en la hoja Obsequio Visitantes.',
        });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReintentarCorreo = async () => {
    if (solicitudesExitosas.length === 0) return;
    const correoDestino =
      emailResultado?.to || solicitudesExitosas[0]?.notificado || correosFijosTexto || '';
    if (!correoDestino || !correoDestino.includes('@')) return;

    setReintentandoCorreo(true);
    try {
      const resMail = await retryEmailObsequioVisitantesApi(
        solicitudesExitosas,
        correoDestino
      );
      setEmailResultado(resMail);
    } finally {
      setReintentandoCorreo(false);
    }
  };

  const semanasDisponiblesTabla = useMemo(() => {
    const set = new Set<number>();
    for (const s of obsequioVisitantes) {
      const num = obtenerNumSemanaOV(s);
      if (num > 0) set.add(num);
    }
    return Array.from(set).sort((a, b) => b - a);
  }, [obsequioVisitantes]);

  const productosDisponiblesTabla = useMemo(() => {
    const set = new Set<string>(PRODUCTOS_OV);
    for (const s of obsequioVisitantes) {
      const p = String(s.producto || '').trim();
      if (p) set.add(p);
    }
    return Array.from(set);
  }, [obsequioVisitantes]);

  const toggleProductoFiltro = (prod: string) => {
    setProductosFiltro((prev) =>
      prev.includes(prod) ? prev.filter((p) => p !== prod) : [...prev, prod]
    );
  };

  const solicitudesFiltradas = useMemo(() => {
    const q = busquedaTabla.toLowerCase().trim();
    return obsequioVisitantes.filter((s) => {
      if (filtroSemana !== 'todas') {
        const sem = obtenerNumSemanaOV(s);
        if (String(sem) !== filtroSemana) return false;
      }
      if (productosFiltro.length > 0) {
        const prod = String(s.producto || '').trim().toLowerCase();
        const coincideProd = productosFiltro.some((p) => p.toLowerCase() === prod);
        if (!coincideProd) return false;
      }
      if (!q) return true;
      return (
        s.id.toLowerCase().includes(q) ||
        s.codigo.toLowerCase().includes(q) ||
        s.nombre.toLowerCase().includes(q) ||
        (s.nombreVisitante || '').toLowerCase().includes(q) ||
        (s.empresa || '').toLowerCase().includes(q) ||
        s.sede.toLowerCase().includes(q) ||
        s.producto.toLowerCase().includes(q) ||
        (s.motivo || '').toLowerCase().includes(q) ||
        (s.horaEntrega || '').toLowerCase().includes(q) ||
        (s.observacion || '').toLowerCase().includes(q) ||
        obtenerEstadoRealOV(s).toLowerCase().includes(q) ||
        obtenerNotificadoRealOV(s).toLowerCase().includes(q)
      );
    });
  }, [obsequioVisitantes, busquedaTabla, filtroSemana, productosFiltro]);

  const totalRamosFiltrados = useMemo(
    () => solicitudesFiltradas.reduce((acc, s) => acc + (Number(s.cantidad) || 0), 0),
    [solicitudesFiltradas]
  );

  const hayFiltrosTablaActivos =
    Boolean(busquedaTabla.trim()) || filtroSemana !== 'todas' || productosFiltro.length > 0;

  const limpiarFiltrosTabla = () => {
    setBusquedaTabla('');
    setFiltroSemana('todas');
    setProductosFiltro([]);
  };

  const exportarExcel = () => {
    const rows = solicitudesFiltradas.map((s) => ({
      Id: s.id,
      'Fecha Solicitud': s.fechaSolicitud,
      Código: s.codigo,
      Nombre: s.nombre,
      Sede: s.sede,
      Producto: s.producto,
      Cantidad: s.cantidad,
      Motivo: s.motivo || MOTIVO_FIJO_OV,
      'Nombre Visitante': s.nombreVisitante,
      'Cantidad Acompañantes':
        s.cantidadAcompanantes && s.cantidadAcompanantes > 0 ? s.cantidadAcompanantes : 0,
      Empresa: s.empresa || '',
      Semana: s.semana,
      'Fecha Entrega': s.fechaEntrega,
      'Hora Entrega': s.horaEntrega || '',
      Observación: s.observacion || '',
      Estado: obtenerEstadoRealOV(s),
      Notificado: obtenerNotificadoRealOV(s),
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Obsequio Visitantes');
    XLSX.writeFile(wb, `Obsequio_Visitantes_${getTodayString()}.xlsx`);
  };

  const primeraExitosa = solicitudesExitosas[0];
  const idsExitososTexto = solicitudesExitosas.map((s) => s.id).join(', ');
  const totalExitosaRamos = solicitudesExitosas.reduce(
    (acc, s) => acc + (Number(s.cantidad) || 1),
    0
  );

  return (
    <div className="max-w-5xl mx-auto py-6 px-4 sm:px-6 space-y-6">
      {/* Modal de Confirmación */}
      {primeraExitosa && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 sm:p-7 shadow-2xl border border-slate-200 text-center space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="w-14 h-14 bg-[#0a2958]/10 text-[#0a2958] rounded-full flex items-center justify-center mx-auto ring-8 ring-[#0a2958]/5">
              <CheckCircle2 className="w-8 h-8" />
            </div>

            <div>
              <h3 className="text-xl font-extrabold text-[#0a2958]">¡Registro Exitoso!</h3>
              <p className="text-xs text-slate-500 mt-1">
                {solicitudesExitosas.length > 1
                  ? `Se registraron ${solicitudesExitosas.length} productos por separado en `
                  : 'La solicitud fue registrada en '}
                <strong>Obsequio Visitantes</strong>.
              </p>
            </div>

            {avisoPendienteScript && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs text-left flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
                <span>
                  Guardado en respaldo local. Para escribir en la hoja{' '}
                  <strong>Obsequio Visitantes</strong>, el administrador debe actualizar el Apps Script e implementar una <strong>Nueva versión</strong>.
                </span>
              </div>
            )}

            {emailResultado?.requested && (
              <div
                className={`p-3 rounded-xl border text-xs text-left space-y-2 ${
                  emailResultado.sent
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-amber-50 border-amber-200 text-amber-900'
                }`}
              >
                <div className="flex items-start gap-2">
                  {emailResultado.sent ? (
                    <Mail className="w-4 h-4 shrink-0 text-emerald-600 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
                  )}
                  <div className="min-w-0 flex-1">
                    {emailResultado.sent ? (
                      <span>
                        Notificación enviada a{' '}
                        <strong className="break-all">{emailResultado.to}</strong>
                        {emailResultado.cc ? (
                          <>
                            {' '}(CC Gerencia: <strong className="break-all">{emailResultado.cc}</strong>)
                          </>
                        ) : null}
                        .
                      </span>
                    ) : (
                      <span>
                        <strong>Notificación pendiente para {emailResultado.to}:</strong>{' '}
                        {emailResultado.error || 'No se pudo enviar el correo automáticamente.'}
                      </span>
                    )}
                  </div>
                </div>
                {!emailResultado.sent && (
                  <button
                    type="button"
                    onClick={handleReintentarCorreo}
                    disabled={reintentandoCorreo}
                    className="w-full py-1.5 px-3 rounded-lg bg-[#0a2958] hover:bg-[#0d346e] text-white font-bold text-[11px] flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${reintentandoCorreo ? 'animate-spin' : ''}`}
                    />
                    <span>
                      {reintentandoCorreo ? 'Reintentando envío…' : 'Reintentar envío de correo'}
                    </span>
                  </button>
                )}
              </div>
            )}

            <div className="bg-slate-50 rounded-2xl p-4 text-left border border-slate-200 text-xs space-y-2">
              <div className="flex justify-between items-start gap-2 pb-2 border-b border-slate-200">
                <span className="text-slate-500 font-semibold shrink-0">
                  {solicitudesExitosas.length > 1 ? 'Ids:' : 'Id:'}
                </span>
                <div className="flex items-center gap-1.5 justify-end flex-wrap">
                  <span className="font-mono font-extrabold text-[#0a2958] text-sm text-right">
                    {idsExitososTexto}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(idsExitososTexto);
                      setCopiadoId(true);
                      setTimeout(() => setCopiadoId(false), 1800);
                    }}
                    className="p-1 hover:bg-slate-200 rounded text-slate-500 cursor-pointer"
                    title="Copiar Id(s)"
                  >
                    {copiadoId ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Fecha Solicitud:</span>
                <span className="font-semibold text-slate-900">
                  {primeraExitosa.fechaSolicitud}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Código:</span>
                <span className="font-mono font-bold text-slate-900">
                  {primeraExitosa.codigo}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Nombre:</span>
                <span className="font-semibold text-slate-900 text-right">
                  {primeraExitosa.nombre}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Nombre Visitante:</span>
                <span className="font-bold text-[#0a2958] text-right">
                  {primeraExitosa.nombreVisitante}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Cantidad Acompañantes:</span>
                <span className="font-bold text-[#0a2958] text-right">
                  {primeraExitosa.cantidadAcompanantes && primeraExitosa.cantidadAcompanantes >= 1
                    ? `${primeraExitosa.cantidadAcompanantes} ${
                        primeraExitosa.cantidadAcompanantes === 1 ? 'acompañante' : 'acompañantes'
                      } (${1 + primeraExitosa.cantidadAcompanantes} personas en total)`
                    : '0 (solo el visitante · 1 persona)'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Empresa:</span>
                <span className="font-bold text-[#0a2958] text-right">
                  {primeraExitosa.empresa || '—'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Sede:</span>
                <span className="font-bold text-[#0a2958]">
                  {Array.from(
                    new Set(solicitudesExitosas.map((s) => s.sede).filter(Boolean))
                  ).join(', ') || primeraExitosa.sede}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Motivo:</span>
                <span className="font-bold text-slate-900">
                  {primeraExitosa.motivo || MOTIVO_FIJO_OV}
                </span>
              </div>

              {solicitudesExitosas.length === 1 ? (
                <>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Producto:</span>
                    <span className="font-bold text-slate-900">{primeraExitosa.producto}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Cantidad:</span>
                    <span className="font-bold font-mono tabular-nums text-[#0a2958]">
                      {primeraExitosa.cantidad} ramos
                    </span>
                  </div>
                </>
              ) : (
                <div className="pt-1 pb-1">
                  <span className="text-slate-500 block mb-1.5 font-semibold">
                    Detalle por producto (un registro por producto):
                  </span>
                  <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
                    <table className="w-full text-[11px] text-left">
                      <thead className="bg-slate-100 text-slate-600 font-bold">
                        <tr>
                          <th className="py-1.5 px-2.5">Id</th>
                          <th className="py-1.5 px-2.5">Producto</th>
                          <th className="py-1.5 px-2.5 text-right">Cantidad</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {solicitudesExitosas.map((item) => (
                          <tr key={item.id}>
                            <td className="py-1.5 px-2.5 font-mono font-bold text-[#0a2958]">
                              {item.id}
                            </td>
                            <td className="py-1.5 px-2.5 font-semibold text-slate-800">
                              {item.producto}
                            </td>
                            <td className="py-1.5 px-2.5 text-right font-mono tabular-nums font-bold text-[#0a2958]">
                              {item.cantidad}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot className="bg-slate-50 border-t border-slate-200 font-extrabold text-[#0a2958]">
                        <tr>
                          <td colSpan={2} className="py-1.5 px-2.5">
                            Total ramos ({solicitudesExitosas.length} registros)
                          </td>
                          <td className="py-1.5 px-2.5 text-right font-mono tabular-nums">
                            {totalExitosaRamos}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              )}

              <div className="flex justify-between">
                <span className="text-slate-500">Fecha Entrega:</span>
                <span className="font-semibold text-slate-900">
                  {formatDateSpanish(primeraExitosa.fechaEntrega)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Hora Entrega:</span>
                <span className="font-semibold font-mono text-[#0a2958]">
                  {primeraExitosa.horaEntrega || '—'}
                </span>
              </div>
              <div className="flex justify-between items-center gap-3">
                <span className="text-slate-500 shrink-0">Estado:</span>
                <span className="font-extrabold text-amber-700 text-right">
                  {obtenerEstadoRealOV(primeraExitosa)}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-500 shrink-0">Notificado:</span>
                <span className="font-bold text-emerald-700 break-all text-right">
                  {obtenerNotificadoRealOV(primeraExitosa)}
                </span>
              </div>
              {primeraExitosa.observacion && (
                <div className="pt-1 border-t border-slate-200">
                  <span className="text-slate-500 block">Observación:</span>
                  <span className="font-medium text-slate-800">{primeraExitosa.observacion}</span>
                </div>
              )}
            </div>

            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setSolicitudesExitosas([]);
                  setEmailResultado(null);
                }}
                className="flex-1 py-2.5 px-3 rounded-xl bg-[#0a2958] hover:bg-[#0d346e] text-white font-bold text-xs transition cursor-pointer"
              >
                Nueva Solicitud
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tarjeta Principal del Formulario */}
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden"
      >
        {/* Cabecera */}
        <div className="px-6 py-5 border-b border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#E60000]/10 text-[#E60000] flex items-center justify-center shrink-0">
              <Gift className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-[#0a2958] tracking-tight">
                OBSEQUIO VISITANTES
              </h2>
              <p className="text-xs text-slate-500 font-medium">
                Registro de flor para obsequio a visitantes
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs shadow-2xs">
              <Calendar className="w-4 h-4 text-[#0a2958]" />
              <span className="text-slate-500 font-medium">Fecha Solicitud:</span>
              <span className="font-mono font-extrabold text-[#0a2958]">
                {fechaSolicitud.split('-').reverse().join('/')}
              </span>
            </div>
            {onCerrarSesion && (
              <button
                type="button"
                onClick={onCerrarSesion}
                className="lg:hidden p-2 rounded-xl border border-slate-200 bg-white text-slate-600 hover:text-[#E60000] cursor-pointer"
                title="Cerrar sesión"
              >
                <LogOut className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Aviso si el Apps Script requiere actualización */}
        {(!sheetsSupported || needsAppsScriptUpdate) && (
          <div className="mx-6 mt-5 p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-extrabold">
                Sincronización con la hoja "Obsequio Visitantes" pendiente de actualizar en Drive
              </p>
              <p className="text-amber-800 leading-relaxed">
                {obsequioVisitantesSheetActual &&
                obsequioVisitantesSheetActual.toLowerCase() !== 'obsequio visitantes' &&
                obsequioVisitantesSheetActual.toLowerCase() !== 'obsequio visitante'
                  ? `El script activo devolvió la hoja "${obsequioVisitantesSheetActual}". `
                  : ''}
                {!emailSupported ? 'El envío de notificaciones por correo tampoco está activo en la versión desplegada. ' : ''}
                Para registrar directamente en la pestaña <strong>Obsequio Visitantes</strong>, actualice el código en{' '}
                <strong>Administración → Google Drive</strong> e implemente una{' '}
                <strong>Nueva versión</strong>.
              </p>
            </div>
          </div>
        )}

        {errores.general && (
          <div className="mx-6 mt-5 p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 text-[#E60000]" />
            <span>{errores.general}</span>
          </div>
        )}

        <div className="p-6 space-y-7">
          {/* SECCIÓN 1: DATOS DEL SOLICITANTE Y VISITANTE */}
          <section className="space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-2">
              <UserCheck className="w-4 h-4 text-[#0a2958]" />
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#0a2958]">
                1. Datos del Solicitante y Visitante
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Código
                </label>
                <input
                  type="text"
                  value={sesion.codigo}
                  readOnly
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 font-mono text-sm font-bold text-[#0a2958] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Nombre
                </label>
                <input
                  type="text"
                  value={sesion.nombre}
                  readOnly
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm font-semibold text-slate-800 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Nombre Visitante <span className="text-[#E60000]">*</span>
                </label>
                <input
                  type="text"
                  value={nombreVisitante}
                  onChange={(e) => {
                    setNombreVisitante(e.target.value);
                    setErrores((prev) => ({ ...prev, nombreVisitante: '' }));
                  }}
                  placeholder="Digite el nombre completo del visitante"
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-medium focus:outline-none focus:ring-2 ${
                    errores.nombreVisitante
                      ? 'border-[#E60000] focus:ring-red-100'
                      : 'border-slate-200 focus:border-[#0a2958] focus:ring-[#0a2958]/10'
                  }`}
                />
                {errores.nombreVisitante && (
                  <p className="text-[11px] text-[#E60000] font-semibold mt-1">
                    {errores.nombreVisitante}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-[#0a2958]" />
                  <span>¿El visitante viene con acompañantes?</span>
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setHayMasPersonas(false);
                      setCantidadAcompanantes('');
                      setErrores((prev) => {
                        const next = { ...prev };
                        delete next.cantidadAcompanantes;
                        delete next.cantidad;
                        for (const k of Object.keys(next)) {
                          if (k.startsWith('cant_')) delete next[k];
                        }
                        return next;
                      });
                    }}
                    className={`px-3 py-2.5 rounded-xl border text-xs font-bold transition cursor-pointer ${
                      !hayMasPersonas
                        ? 'bg-[#0a2958] border-[#0a2958] text-white shadow-2xs'
                        : 'bg-white border-slate-200 text-slate-700 hover:border-[#0a2958]/40'
                    }`}
                  >
                    No, solo el visitante
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setHayMasPersonas(true);
                      setErrores((prev) => {
                        const next = { ...prev };
                        delete next.cantidadAcompanantes;
                        delete next.cantidad;
                        for (const k of Object.keys(next)) {
                          if (k.startsWith('cant_')) delete next[k];
                        }
                        return next;
                      });
                    }}
                    className={`px-3 py-2.5 rounded-xl border text-xs font-bold transition cursor-pointer ${
                      hayMasPersonas
                        ? 'bg-[#0a2958] border-[#0a2958] text-white shadow-2xs'
                        : 'bg-white border-slate-200 text-slate-700 hover:border-[#0a2958]/40'
                    }`}
                  >
                    Sí, vienen acompañantes
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 mt-1">
                  {hayMasPersonas && acompanantesNum >= 1 ? (
                    <>
                      1 visitante + {acompanantesNum}{' '}
                      {acompanantesNum === 1 ? 'acompañante' : 'acompañantes'} ={' '}
                      <strong className="text-[#0a2958]">{personasVisita} personas en total</strong>{' '}
                      (máx. {maxRamosPermitidos} ramos · 2 por persona).
                    </>
                  ) : hayMasPersonas ? (
                    <>
                      Se incluye al visitante registrado más los acompañantes que ingrese (máx. 2 ramos por persona).
                    </>
                  ) : (
                    <>
                      Solo 1 persona (el visitante registrado) · máx. {maxRamosPermitidos} ramos.
                    </>
                  )}
                </p>
              </div>

              {hayMasPersonas && (
                <div className="sm:col-span-2 rounded-2xl border border-[#0a2958]/20 bg-slate-50/80 p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="input-cantidad-acompanantes-ov"
                      className="text-xs font-bold text-[#0a2958] flex items-center gap-1.5"
                    >
                      <Users className="w-3.5 h-3.5 text-[#0a2958]" />
                      <span>
                        Cantidad Acompañantes <span className="text-[#E60000]">*</span>
                      </span>
                    </label>
                    <span className="text-[11px] font-bold text-[#0a2958] bg-white px-2.5 py-0.5 rounded-md border border-slate-200">
                      {acompanantesNum >= 1
                        ? `1 visitante + ${acompanantesNum} acomp. = ${personasVisita} personas · Máx. ${maxRamosPermitidos} ramos`
                        : 'Mínimo 1 acompañante (total 2+ personas)'}
                    </span>
                  </div>
                  <input
                    id="input-cantidad-acompanantes-ov"
                    type="number"
                    min={1}
                    step={1}
                    inputMode="numeric"
                    value={cantidadAcompanantes}
                    onChange={(e) => {
                      const val = e.target.value.replace(/\D/g, '');
                      setCantidadAcompanantes(val);
                      setErrores((prev) => {
                        const next = { ...prev };
                        delete next.cantidadAcompanantes;
                        delete next.cantidad;
                        for (const k of Object.keys(next)) {
                          if (k.startsWith('cant_')) delete next[k];
                        }
                        return next;
                      });
                    }}
                    placeholder="Ej. 2"
                    className={`w-full sm:max-w-xs px-3.5 py-2.5 rounded-xl border bg-white text-sm font-mono font-bold text-[#0a2958] focus:outline-none focus:ring-2 ${
                      errores.cantidadAcompanantes
                        ? 'border-[#E60000] focus:ring-red-100'
                        : 'border-slate-200 focus:border-[#0a2958] focus:ring-[#0a2958]/10'
                    }`}
                  />
                  <p className="text-[11px] text-slate-700 leading-relaxed">
                    Ingrese <strong>solo la cantidad de acompañantes</strong> adicionales al visitante registrado en{' '}
                    <strong>Nombre Visitante</strong>. El visitante se suma automáticamente al total (ejemplo: si vienen{' '}
                    <strong>2 acompañantes</strong>, se cuentan <strong>3 personas</strong> en total = hasta{' '}
                    <strong>6 ramos</strong>, máximo 2 ramos por persona).
                  </p>
                  {errores.cantidadAcompanantes && (
                    <p className="text-[11px] text-[#E60000] font-semibold">
                      {errores.cantidadAcompanantes}
                    </p>
                  )}
                </div>
              )}

              <div>
                <label
                  htmlFor="select-empresa-ov"
                  className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-1.5"
                >
                  <Building2 className="w-3.5 h-3.5 text-[#0a2958]" />
                  <span>
                    Empresa <span className="text-[#E60000]">*</span>
                  </span>
                </label>
                <div className="flex items-center gap-2">
                  <div className="relative flex-1 min-w-0">
                    <select
                      id="select-empresa-ov"
                      value={mostrandoInputEmpresa ? '__AGREGAR__' : empresaSeleccionada}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === '__AGREGAR__') {
                          setMostrandoInputEmpresa(true);
                        } else {
                          setEmpresaSeleccionada(val);
                          setMostrandoInputEmpresa(false);
                        }
                        setErrores((prev) => {
                          const next = { ...prev };
                          delete next.empresa;
                          return next;
                        });
                      }}
                      className={`w-full appearance-none pl-3.5 pr-9 py-2.5 text-sm rounded-xl border font-bold bg-white outline-hidden cursor-pointer truncate ${
                        errores.empresa
                          ? 'border-[#E60000] bg-red-50/40 text-slate-900'
                          : 'border-slate-200 focus:border-[#0a2958] text-[#0a2958]'
                      }`}
                    >
                      {opcionesEmpresaVisibles.map((emp) => (
                        <option key={emp} value={emp}>
                          {emp}
                        </option>
                      ))}
                      <option value="__AGREGAR__">+ Agregar otra empresa…</option>
                    </select>
                    <ChevronDown className="w-4 h-4 text-slate-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setMostrandoInputEmpresa((prev) => !prev);
                      setErrores((prev) => {
                        const next = { ...prev };
                        delete next.empresa;
                        return next;
                      });
                    }}
                    title="Agregar otra empresa"
                    aria-label="Agregar otra empresa"
                    className={`p-2.5 rounded-xl border transition cursor-pointer shrink-0 ${
                      mostrandoInputEmpresa
                        ? 'bg-[#E60000]/10 text-[#E60000] border-[#E60000]/40'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-[#0a2958] hover:text-[#0a2958]'
                    }`}
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>

                {mostrandoInputEmpresa && (
                  <div className="flex items-center gap-2 mt-2">
                    <input
                      type="text"
                      value={nuevaEmpresaInput}
                      onChange={(e) => {
                        setNuevaEmpresaInput(e.target.value);
                        setErrores((prev) => {
                          const next = { ...prev };
                          delete next.empresa;
                          return next;
                        });
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAgregarEmpresaPersonalizada();
                        }
                      }}
                      placeholder="Escriba el nombre de la empresa…"
                      className="flex-1 min-w-0 px-3 py-2 text-xs rounded-xl border border-slate-300 focus:border-[#0a2958] outline-hidden font-medium"
                    />
                    <button
                      type="button"
                      onClick={handleAgregarEmpresaPersonalizada}
                      className="px-3.5 py-2 rounded-xl bg-[#0a2958] text-white text-xs font-bold hover:bg-[#0d346e] cursor-pointer shrink-0"
                    >
                      Agregar
                    </button>
                  </div>
                )}

                {errores.empresa && (
                  <p className="text-[11px] text-[#E60000] font-semibold mt-1">
                    {errores.empresa}
                  </p>
                )}
              </div>
            </div>
          </section>

          {/* SECCIÓN 2: PRODUCTO Y CANTIDAD */}
          <section className="space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-2">
              <Sparkles className="w-4 h-4 text-[#0a2958]" />
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#0a2958]">
                2. Producto y Cantidad
              </h3>
            </div>

            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <label className="block text-xs font-bold text-slate-700">
                  Producto y Cantidad <span className="text-[#E60000]">*</span>{' '}
                  <span className="text-[11px] font-normal text-slate-400">
                    (Seleccione un solo producto · {personasVisita}{' '}
                    {personasVisita === 1 ? 'persona' : 'personas'}
                    {acompanantesNum > 0
                      ? `: 1 visitante + ${acompanantesNum} acomp.`
                      : ' (solo visitante)'}{' '}
                    · Máx. {maxRamosPermitidos} ramos)
                  </span>
                </label>
                {productosSeleccionadosOrdenados.length > 0 && (
                  <span className="text-[11px] font-extrabold text-[#0a2958] bg-[#0a2958]/10 px-2.5 py-0.5 rounded-full">
                    {productosSeleccionadosOrdenados[0]} · {totalRamosSeleccionados}{' '}
                    {totalRamosSeleccionados === 1 ? 'ramo' : 'ramos'}
                  </span>
                )}
              </div>

              {/* Rosa (con opción Bouquet), Alstroemeria, Clavel y Gypso */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-start">
                {/* Tarjeta Rosa con subopción Bouquet */}
                <div
                  className={`rounded-xl border transition flex flex-col justify-between ${
                    rosaGrupoActivo
                      ? 'border-[#0a2958] bg-[#0a2958]/5 shadow-2xs'
                      : 'border-slate-200 bg-white hover:border-[#0a2958]/40'
                  }`}
                >
                  <button
                    type="button"
                    onClick={toggleRosaGrupo}
                    className="w-full px-3.5 py-2.5 text-xs font-bold flex items-center justify-between gap-2 text-[#0a2958] cursor-pointer"
                  >
                    <span>Rosa</span>
                    <span
                      className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                        rosaGrupoActivo
                          ? 'bg-[#0a2958] border-[#0a2958] text-white'
                          : 'border-slate-300 bg-white'
                      }`}
                    >
                      {rosaGrupoActivo && <Check className="w-3 h-3 stroke-[3]" />}
                    </span>
                  </button>

                  {rosaGrupoActivo && rosaOpcionSeleccionada && (
                    <div className="px-3.5 pb-3 pt-2 border-t border-slate-200/70 space-y-2.5">
                      <div>
                        <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                          Opción de Rosa
                        </span>
                        <div className="grid grid-cols-2 gap-1.5">
                          {ROSA_OPCIONES_OV.map((subOpc) => {
                            const subActiva = rosaOpcionSeleccionada === subOpc;
                            return (
                              <button
                                key={subOpc}
                                type="button"
                                onClick={() => seleccionarSubOpcionRosa(subOpc)}
                                aria-pressed={subActiva}
                                className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold flex items-center justify-between gap-1 transition cursor-pointer ${
                                  subActiva
                                    ? 'border-[#0a2958] bg-[#0a2958] text-white shadow-2xs'
                                    : 'border-slate-200 bg-white text-slate-700 hover:border-[#0a2958]/40'
                                }`}
                              >
                                <span>{subOpc}</span>
                                {subActiva && <Check className="w-3 h-3 shrink-0" />}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 mb-1">
                          Cantidad ({rosaOpcionSeleccionada}) <span className="text-[#E60000]">*</span>
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={maxRamosPermitidos}
                          step={1}
                          inputMode="numeric"
                          value={productosCantidades[rosaOpcionSeleccionada] ?? ''}
                          onChange={(e) =>
                            cambiarCantidadProducto(rosaOpcionSeleccionada, e.target.value)
                          }
                          placeholder={`Máx. ${maxRamosPermitidos}`}
                          className={`w-full px-3 py-2 rounded-lg border text-xs font-mono font-bold text-[#0a2958] bg-white focus:outline-none focus:ring-2 ${
                            errores[`cant_${rosaOpcionSeleccionada}`]
                              ? 'border-[#E60000] focus:ring-red-100'
                              : 'border-slate-200 focus:border-[#0a2958] focus:ring-[#0a2958]/10'
                          }`}
                        />
                        {errores[`cant_${rosaOpcionSeleccionada}`] && (
                          <p className="text-[10px] text-[#E60000] font-semibold mt-1">
                            {errores[`cant_${rosaOpcionSeleccionada}`]}
                          </p>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Alstroemeria, Clavel y Gypso */}
                {PRODUCTOS_RESTO_OV.map((prod) => {
                  const seleccionado = Object.prototype.hasOwnProperty.call(
                    productosCantidades,
                    prod
                  );
                  const cantValor = productosCantidades[prod] ?? '';
                  const errorCant = errores[`cant_${prod}`];

                  return (
                    <div
                      key={prod}
                      className={`rounded-xl border transition flex flex-col justify-between ${
                        seleccionado
                          ? 'border-[#0a2958] bg-[#0a2958]/5 shadow-2xs'
                          : 'border-slate-200 bg-white hover:border-[#0a2958]/40'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => toggleProducto(prod)}
                        className="w-full px-3.5 py-2.5 text-xs font-bold flex items-center justify-between gap-2 text-[#0a2958] cursor-pointer"
                      >
                        <span>{prod}</span>
                        <span
                          className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                            seleccionado
                              ? 'bg-[#0a2958] border-[#0a2958] text-white'
                              : 'border-slate-300 bg-white'
                          }`}
                        >
                          {seleccionado && <Check className="w-3 h-3 stroke-[3]" />}
                        </span>
                      </button>

                      {seleccionado && (
                        <div className="px-3.5 pb-3 pt-2 border-t border-slate-200/70">
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">
                            Cantidad <span className="text-[#E60000]">*</span>
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={maxRamosPermitidos}
                            step={1}
                            inputMode="numeric"
                            value={cantValor}
                            onChange={(e) =>
                              cambiarCantidadProducto(prod, e.target.value)
                            }
                            placeholder={`Máx. ${maxRamosPermitidos}`}
                            className={`w-full px-3 py-2 rounded-lg border text-xs font-mono font-bold text-[#0a2958] bg-white focus:outline-none focus:ring-2 ${
                              errorCant
                                ? 'border-[#E60000] focus:ring-red-100'
                                : 'border-slate-200 focus:border-[#0a2958] focus:ring-[#0a2958]/10'
                            }`}
                          />
                          {errorCant && (
                            <p className="text-[10px] text-[#E60000] font-semibold mt-1">
                              {errorCant}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {errores.producto && (
                <p className="text-[11px] text-[#E60000] font-semibold mt-1.5">
                  {errores.producto}
                </p>
              )}
              {errores.cantidad && (
                <p className="text-[11px] text-[#E60000] font-semibold mt-1">
                  {errores.cantidad}
                </p>
              )}
            </div>
          </section>

          {/* SECCIÓN 3: ENTREGA, NOTIFICACIÓN Y OBSERVACIÓN */}
          <section className="space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-2">
              <Calendar className="w-4 h-4 text-[#0a2958]" />
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#0a2958]">
                3. Entrega, Notificación y Observación
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Fecha Entrega */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Fecha Entrega <span className="text-[#E60000]">*</span>
                </label>
                <input
                  type="date"
                  min={fechaMinimaEntrega}
                  value={fechaEntrega}
                  onChange={(e) => {
                    setFechaEntrega(e.target.value);
                    setErrores((prev) => ({ ...prev, fechaEntrega: '' }));
                  }}
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-medium focus:outline-none focus:ring-2 ${
                    errores.fechaEntrega
                      ? 'border-[#E60000] focus:ring-red-100'
                      : 'border-slate-200 focus:border-[#0a2958] focus:ring-[#0a2958]/10'
                  }`}
                />
                <p className="text-[11px] text-[#0a2958] font-medium mt-1">
                  Solicitar los ramos antes de la 7:00 am.
                </p>
                {esDespuesDeLas7 && (
                  <p className="text-[11px] text-amber-700 font-semibold mt-0.5">
                    Después de las 7:00 am se habilita la entrega a partir del {formatShortDate(fechaMinimaEntrega)}.
                  </p>
                )}
                {errores.fechaEntrega && (
                  <p className="text-[11px] text-[#E60000] font-semibold mt-1">
                    {errores.fechaEntrega}
                  </p>
                )}
              </div>

              {/* Hora Entrega */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-[#0a2958]" />
                  <span>
                    Hora Entrega <span className="text-[#E60000]">*</span>
                  </span>
                </label>
                <input
                  type="time"
                  value={horaEntrega}
                  onChange={(e) => {
                    setHoraEntrega(e.target.value);
                    setErrores((prev) => ({ ...prev, horaEntrega: '' }));
                  }}
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-medium focus:outline-none focus:ring-2 ${
                    errores.horaEntrega
                      ? 'border-[#E60000] focus:ring-red-100'
                      : 'border-slate-200 focus:border-[#0a2958] focus:ring-[#0a2958]/10'
                  }`}
                />
                {errores.horaEntrega && (
                  <p className="text-[11px] text-[#E60000] font-semibold mt-1">
                    {errores.horaEntrega}
                  </p>
                )}
              </div>
            </div>

            {/* Notificado y Estado */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-[#0a2958]" />
                  <span>
                    Notificado (correo electrónico){' '}
                    {!tieneCorreosFijosActivos && <span className="text-[#E60000]">*</span>}
                  </span>
                </label>

                {tieneCorreosFijosActivos ? (
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 space-y-1">
                    <span className="block text-xs font-extrabold text-[#0a2958] break-all">
                      Para: {correosFijosTexto}
                    </span>
                    {correosGerenciaCcTexto && (
                      <span className="block text-[11px] font-bold text-slate-700 break-all">
                        CC (Gerencia): {correosGerenciaCcTexto}
                      </span>
                    )}
                    <span className="block text-[11px] text-slate-500 font-medium">
                      Destinatarios fijos según el producto seleccionado.
                    </span>
                  </div>
                ) : correosFijosConfig?.soloFijos !== false &&
                  productosSeleccionadosOrdenados.length === 0 &&
                  algunGrupoCorreosConfigurado ? (
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 space-y-1">
                    <span className="block text-xs font-semibold text-slate-600">
                      Seleccione un producto para asignar automáticamente sus destinatarios autorizados.
                    </span>
                    {correosGerenciaCcTexto && (
                      <span className="block text-[11px] font-bold text-[#0a2958] break-all">
                        CC (Gerencia): {correosGerenciaCcTexto}
                      </span>
                    )}
                  </div>
                ) : (
                  <>
                    <input
                      type="text"
                      value={correoNotificacion}
                      onChange={(e) => {
                        setCorreoNotificacion(e.target.value);
                        setErrores((prev) => ({ ...prev, correoNotificacion: '' }));
                      }}
                      placeholder="Ej. correo1@mg-consultores.com, correo2@mg-consultores.com"
                      className={`w-full px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 ${
                        errores.correoNotificacion
                          ? 'border-[#E60000] focus:ring-red-100'
                          : 'border-slate-200 focus:border-[#0a2958] focus:ring-[#0a2958]/10'
                      }`}
                    />
                    {correosGerenciaCcTexto && (
                      <p className="text-[11px] font-bold text-[#0a2958] mt-1">
                        Copia (CC) automática a Gerencia: {correosGerenciaCcTexto}
                      </p>
                    )}
                    <p className="text-[11px] text-slate-400 mt-1">
                      Puede ingresar uno o varios correos separados por coma (,) para enviar la notificación completa.
                    </p>
                    {errores.correoNotificacion && (
                      <p className="text-[11px] text-[#E60000] font-semibold mt-1">
                        {errores.correoNotificacion}
                      </p>
                    )}
                  </>
                )}
              </div>

              <div>
                <label
                  htmlFor="ov-estado"
                  className="flex items-center gap-1.5 text-xs font-bold text-slate-700 mb-1.5"
                >
                  <Clock className="w-3.5 h-3.5 text-amber-600" />
                  <span>Estado</span>
                </label>
                <input
                  id="ov-estado"
                  type="text"
                  value={ESTADO_INICIAL_OV}
                  readOnly
                  tabIndex={-1}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-amber-200 bg-amber-50/70 font-extrabold text-amber-800 focus:outline-none"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Toda solicitud registrada inicia en estado <strong>{ESTADO_INICIAL_OV}</strong>.
                </p>
              </div>
            </div>

            {/* Observación */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-1.5">
                <MessageSquare className="w-3.5 h-3.5 text-[#0a2958]" />
                <span>Observación</span>
                <span className="text-[11px] font-normal text-slate-400">(opcional)</span>
              </label>
              <textarea
                rows={3}
                value={observacion}
                onChange={(e) => setObservacion(e.target.value)}
                placeholder="Escriba aquí observaciones o detalles adicionales para la entrega al visitante..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#0a2958] focus:ring-2 focus:ring-[#0a2958]/10 resize-y"
              />
            </div>
          </section>
        </div>

        {/* Pie del formulario */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-slate-500">
            Campos con <span className="text-[#E60000] font-bold">*</span> son obligatorios.
          </span>
          <button
            type="submit"
            disabled={isSubmitting}
            className="px-6 py-2.5 rounded-xl bg-[#0a2958] hover:bg-[#0d346e] disabled:opacity-60 text-white font-bold text-sm flex items-center gap-2 shadow-sm transition cursor-pointer"
          >
            <Send className="w-4 h-4" />
            <span>
              {isSubmitting ? 'Registrando…' : 'Registrar Obsequio Visitantes'}
            </span>
          </button>
        </div>
      </form>

      {/* Tabla de Historial */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-extrabold text-[#0a2958]">
                Registros en Obsequio Visitantes ({obsequioVisitantes.length})
              </h3>
              <p className="text-xs text-slate-500">
                Mostrando {solicitudesFiltradas.length} registro(s) ·{' '}
                <strong className="text-[#0a2958] font-mono tabular-nums">
                  {totalRamosFiltrados}
                </strong>{' '}
                ramos en vista actual
              </p>
            </div>

            <div className="flex items-center gap-2">
              {onRecargarObsequioVisitantes && (
                <button
                  type="button"
                  onClick={async () => {
                    setRecargandoTabla(true);
                    try {
                      await onRecargarObsequioVisitantes();
                    } finally {
                      setRecargandoTabla(false);
                    }
                  }}
                  disabled={recargandoTabla}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-700 flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${recargandoTabla ? 'animate-spin' : ''}`} />
                  <span>Actualizar</span>
                </button>
              )}

              <button
                type="button"
                onClick={exportarExcel}
                disabled={solicitudesFiltradas.length === 0}
                className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Excel</span>
              </button>
            </div>
          </div>

          {/* Barra de búsqueda y filtros */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={busquedaTabla}
                onChange={(e) => setBusquedaTabla(e.target.value)}
                placeholder="Buscar Id, código, nombre, visitante, empresa…"
                className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-[#0a2958]"
              />
            </div>

            <select
              value={filtroSemana}
              onChange={(e) => setFiltroSemana(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs bg-white focus:outline-none focus:border-[#0a2958]"
            >
              <option value="todas">Todas las semanas</option>
              {semanasDisponiblesTabla.map((sem) => (
                <option key={sem} value={String(sem)}>
                  Semana {sem}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-2">
              <div ref={dropdownProductoRef} className="relative flex-1">
                <button
                  type="button"
                  onClick={() => setDropdownProductoAbierto((prev) => !prev)}
                  className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs bg-white flex items-center justify-between gap-2 text-slate-700 cursor-pointer"
                >
                  <span className="truncate">
                    {productosFiltro.length === 0
                      ? 'Todos los productos'
                      : `${productosFiltro.length} producto(s)`}
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </button>
                {dropdownProductoAbierto && (
                  <div className="absolute right-0 mt-1 w-56 bg-white rounded-xl border border-slate-200 shadow-lg z-20 p-2 space-y-1">
                    {productosDisponiblesTabla.map((prod) => {
                      const marcado = productosFiltro.includes(prod);
                      return (
                        <button
                          key={prod}
                          type="button"
                          onClick={() => toggleProductoFiltro(prod)}
                          className="w-full px-2.5 py-1.5 rounded-lg hover:bg-slate-50 text-xs text-left flex items-center justify-between cursor-pointer"
                        >
                          <span className={marcado ? 'font-bold text-[#0a2958]' : 'text-slate-700'}>
                            {prod}
                          </span>
                          <span
                            className={`w-4 h-4 rounded border flex items-center justify-center ${
                              marcado
                                ? 'bg-[#0a2958] border-[#0a2958] text-white'
                                : 'border-slate-300'
                            }`}
                          >
                            {marcado && <Check className="w-3 h-3 stroke-[3]" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {hayFiltrosTablaActivos && (
                <button
                  type="button"
                  onClick={limpiarFiltrosTabla}
                  className="p-1.5 rounded-xl border border-slate-200 text-slate-500 hover:text-[#E60000] cursor-pointer"
                  title="Limpiar filtros"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600 font-bold uppercase text-[10px] tracking-wider border-b border-slate-200">
              <tr>
                <th className="py-3 px-3.5 whitespace-nowrap">Id</th>
                <th className="py-3 px-3.5 whitespace-nowrap">Fecha Sol.</th>
                <th className="py-3 px-3.5 whitespace-nowrap">Código</th>
                <th className="py-3 px-3.5">Nombre</th>
                <th className="py-3 px-3.5">Nombre Visitante</th>
                <th className="py-3 px-3.5 text-center whitespace-nowrap">Cant. Acompañantes</th>
                <th className="py-3 px-3.5">Empresa</th>
                <th className="py-3 px-3.5">Producto</th>
                <th className="py-3 px-3.5 text-right">Cant.</th>
                <th className="py-3 px-3.5">Motivo</th>
                <th className="py-3 px-3.5 whitespace-nowrap">Semana</th>
                <th className="py-3 px-3.5 whitespace-nowrap">Fecha Ent.</th>
                <th className="py-3 px-3.5 whitespace-nowrap">Hora Ent.</th>
                <th className="py-3 px-3.5">Observación</th>
                <th className="py-3 px-3.5">Estado</th>
                <th className="py-3 px-3.5">Notificado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {solicitudesFiltradas.length === 0 ? (
                <tr>
                  <td colSpan={16} className="py-10 text-center text-slate-400 text-xs">
                    No hay registros en Obsequio Visitantes que coincidan con los filtros.
                  </td>
                </tr>
              ) : (
                solicitudesFiltradas.map((s) => {
                  const estadoMostrar = obtenerEstadoRealOV(s);
                  const notificadoMostrar = obtenerNotificadoRealOV(s);
                  return (
                    <tr key={s.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-2.5 px-3.5 font-mono font-bold text-[#0a2958] whitespace-nowrap">
                        {s.id}
                      </td>
                      <td className="py-2.5 px-3.5 whitespace-nowrap text-slate-600">
                        {s.fechaSolicitud}
                      </td>
                      <td className="py-2.5 px-3.5 font-mono font-semibold text-slate-700 whitespace-nowrap">
                        {s.codigo}
                      </td>
                      <td className="py-2.5 px-3.5 font-semibold text-slate-800 max-w-[160px] truncate" title={s.nombre}>
                        {s.nombre}
                      </td>
                      <td className="py-2.5 px-3.5 font-bold text-[#0a2958] max-w-[160px] truncate" title={s.nombreVisitante}>
                        {s.nombreVisitante}
                      </td>
                      <td className="py-2.5 px-3.5 text-center font-mono font-bold text-[#0a2958] whitespace-nowrap">
                        {s.cantidadAcompanantes && s.cantidadAcompanantes > 0 ? s.cantidadAcompanantes : '—'}
                      </td>
                      <td className="py-2.5 px-3.5 font-semibold text-slate-700 max-w-[140px] truncate" title={s.empresa || ''}>
                        {s.empresa || '—'}
                      </td>
                      <td className="py-2.5 px-3.5 font-semibold text-slate-800 whitespace-nowrap">
                        {s.producto}
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-mono tabular-nums font-bold text-[#0a2958]">
                        {s.cantidad}
                      </td>
                      <td className="py-2.5 px-3.5 font-semibold text-slate-700 whitespace-nowrap">
                        {s.motivo || MOTIVO_FIJO_OV}
                      </td>
                      <td className="py-2.5 px-3.5 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded-full bg-red-50 text-[#E60000] font-bold text-[11px]">
                          Sem. {s.semana || getISOWeekNumber(s.fechaEntrega)}
                        </span>
                      </td>
                      <td className="py-2.5 px-3.5 whitespace-nowrap text-slate-700 font-medium">
                        {s.fechaEntrega}
                      </td>
                      <td className="py-2.5 px-3.5 whitespace-nowrap font-mono text-slate-700 font-medium">
                        {s.horaEntrega || '—'}
                      </td>
                      <td className="py-2.5 px-3.5 text-slate-600 max-w-[160px] truncate" title={s.observacion}>
                        {s.observacion || '—'}
                      </td>
                      <td
                        className={`py-2.5 px-3.5 whitespace-nowrap font-bold ${
                          esEstadoPendienteAprobacion(estadoMostrar)
                            ? 'text-amber-700'
                            : esEstadoNoAprobado(estadoMostrar)
                            ? 'text-rose-700'
                            : esEstadoCancelado(estadoMostrar)
                            ? 'text-slate-600'
                            : 'text-emerald-700'
                        }`}
                      >
                        {estadoMostrar}
                      </td>
                      <td className="py-2.5 px-3.5 text-emerald-700 font-medium max-w-[160px] truncate" title={notificadoMostrar}>
                        {notificadoMostrar}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
