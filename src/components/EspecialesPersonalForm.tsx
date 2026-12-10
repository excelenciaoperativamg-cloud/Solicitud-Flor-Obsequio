import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  FilePlus2,
  UserCheck,
  Sparkles,
  Calendar,
  Send,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Plus,
  Copy,
  LogOut,
  Search,
  Download,
  RefreshCw,
  Check,
  X,
  ChevronDown,
  Mail,
  Clock,
} from 'lucide-react';
import confetti from 'canvas-confetti';
import * as XLSX from 'xlsx';
import { CorreoAutorizadoConfig, EspecialPersonal, TrabajadorMaestro } from '../types';
import {
  EmailNotificationResult,
  EstadoEspecialPersonal,
  retryEmailEspecialesPersonalApi,
  notifyRespuestaEspecialPersonalApi,
} from '../services/apiClient';
import {
  GRUPOS_PRODUCTO_CORREO_META,
  parsearCorreosTexto,
  resolverDestinatariosPorProductos,
} from '../utils/correosAutorizados';
import {
  getTodayString,
  formatDateSpanish,
  formatShortDate,
  getISOWeekNumber,
  addDaysToDateString,
} from '../utils/dateUtils';
import {
  puedeVerRegistrosEspecialesPersonal,
  puedeVerTodosRegistrosEspecialesPersonal,
  puedeEditarEstadoEspecialesPersonal,
} from '../utils/roles';

export interface FotoCartaUpload {
  base64: string;
  mimeType: string;
  fileName: string;
  previewUrl: string;
  sizeKB: number;
}

interface EspecialesPersonalFormProps {
  sesion: TrabajadorMaestro;
  maestro: TrabajadorMaestro[];
  solicitudesEspecialesPersonal: EspecialPersonal[];
  sheetsSupported: boolean;
  emailSupported?: boolean;
  especialesPersonalSheetActual?: string;
  needsAppsScriptUpdate?: boolean;
  onGuardarEspecialPersonal: (
    nueva: EspecialPersonal | EspecialPersonal[],
    correoNotificacion?: string,
    fotoCarta?: { base64: string; mimeType: string; fileName: string } | null
  ) => Promise<{
    success: boolean;
    error?: string;
    solicitud?: EspecialPersonal;
    solicitudes?: EspecialPersonal[];
    pendingAppsScriptUpdate?: boolean;
    especialesPersonalSheetName?: string;
    needsAppsScriptUpdate?: boolean;
    fotoCartaDriveError?: string;
    emailNotification?: EmailNotificationResult;
  }>;
  onRecargarEspecialPersonal?: () => Promise<void>;
  onRecargarMaestro?: () => Promise<void>;
  onCerrarSesion?: () => void;
  correosFijosConfig?: CorreoAutorizadoConfig;
}

const ROSA_OPCIONES_EP = ['Rosa', 'Bouquet'] as const;
const PRODUCTOS_RESTO_EP = ['Clavel', 'Alstroemeria', 'Gypso'] as const;
const PRODUCTOS_EP = [
  'Rosa',
  'Bouquet',
  'Clavel',
  'Alstroemeria',
  'Gypso',
] as const;
const COLORES_BASE_EP = ['Rojo', 'Rosado', 'Blanco', 'Amarillo', 'Naranja'] as const;
const MAX_COLORES_POR_PRODUCTO_EP = 2;
const MAX_SOLICITUDES_POR_ANO_EP = 2;
const MAX_RAMOS_POR_PRODUCTO_EP = 10;
const MOTIVOS_BASE_EP = [
  'Matrimonio',
  '15 años',
  'Bautismo',
  'Celebración Religiosa',
] as const;
const DIAS_ANTICIPACION_OFFSET_EP = 7; // Día 8 contando desde la fecha de solicitud (Mín. 8 días de anticipación)
const CORREO_NOTIFICADO_FIJO_EP = 'angela.garcia@mg-consultores.com';
const ESTADO_INICIAL_EP = 'Pendiente Aprobación';

const EMAIL_ITEM_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizarCorreoIndividual(raw: string): {
  correo: string;
  valido: boolean;
  tieneMultiples: boolean;
} {
  const limpio = String(raw || '').trim();
  if (!limpio) {
    return { correo: '', valido: false, tieneMultiples: false };
  }
  const tieneMultiples = /[,;\s]/.test(limpio);
  return {
    correo: limpio,
    valido: !tieneMultiples && EMAIL_ITEM_REGEX.test(limpio),
    tieneMultiples,
  };
}

function normalizarDigitos(raw?: string): string {
  return String(raw || '').replace(/\D/g, '');
}

function normalizarTextoComp(raw?: string): string {
  return String(raw || '')
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function limpiarPalabraSede(raw?: string): string {
  return String(raw || '')
    .replace(/\bsede\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function esEstadoPendienteAprobacion(estado?: string): boolean {
  return normalizarTextoComp(estado) === 'PENDIENTE APROBACION';
}

function esEstadoNoAprobado(estado?: string): boolean {
  return normalizarTextoComp(estado) === 'NO APROBADO';
}

function esEstadoCancelado(estado?: string): boolean {
  const c = normalizarTextoComp(estado);
  return c === 'CANCELADO' || c === 'CANCELADA';
}

function esSolicitudDelUsuario(
  s: EspecialPersonal,
  usuarioNombre?: string,
  cedulaUsuario?: string
): boolean {
  const cedSol = normalizarDigitos(s.cedula);
  const cedUser = normalizarDigitos(cedulaUsuario);
  if (cedSol && cedUser && cedSol === cedUser) return true;

  const nomUser = normalizarTextoComp(usuarioNombre);
  if (!nomUser) return false;
  const usuSol = normalizarTextoComp(s.usuario);
  const nomSol = normalizarTextoComp(s.nombre);
  return (Boolean(usuSol) && usuSol === nomUser) || (Boolean(nomSol) && nomSol === nomUser);
}

function obtenerNumSemanaEP(s: EspecialPersonal): number {
  const m = String(s.semana || '').match(/(\d+)/);
  if (m) return Number(m[1]);
  if (s.fechaEntrega) return getISOWeekNumber(s.fechaEntrega);
  return 0;
}

function obtenerAnoSolicitudEP(s: EspecialPersonal): string {
  const fSol = String(s.fechaSolicitud || '').trim();
  if (/^\d{4}/.test(fSol)) return fSol.slice(0, 4);
  const fEnt = String(s.fechaEntrega || '').trim();
  if (/^\d{4}/.test(fEnt)) return fEnt.slice(0, 4);
  if (s.creadoEn && Number.isFinite(s.creadoEn)) {
    return String(new Date(s.creadoEn).getFullYear());
  }
  return String(new Date().getFullYear());
}

function productoRequiereColorEP(producto: string): boolean {
  const norm = normalizarTextoComp(producto);
  return norm !== 'BOUQUET' && norm !== 'GYPSO';
}

function claveOcasionSolicitudEP(s: EspecialPersonal): string {
  const fSol = String(s.fechaSolicitud || '').trim();
  const fEnt = String(s.fechaEntrega || '').trim();
  const mot = normalizarTextoComp(s.motivo);
  const corr = String(s.correoConfirmacion || '').trim().toLowerCase();
  const compuesto = [fSol, fEnt, mot, corr].join('|');
  return compuesto.replace(/\|/g, '') ? compuesto : String(s.id || Math.random());
}

export const EspecialesPersonalForm: React.FC<EspecialesPersonalFormProps> = ({
  sesion,
  maestro,
  solicitudesEspecialesPersonal,
  sheetsSupported,
  emailSupported = true,
  especialesPersonalSheetActual = '',
  needsAppsScriptUpdate = false,
  onGuardarEspecialPersonal,
  onRecargarEspecialPersonal,
  onRecargarMaestro,
  onCerrarSesion,
  correosFijosConfig,
}) => {
  const fechaSolicitud = getTodayString();
  const fechaMinimaEntrega = useMemo(
    () => addDaysToDateString(fechaSolicitud, DIAS_ANTICIPACION_OFFSET_EP),
    [fechaSolicitud]
  );
  const verRegistros = puedeVerRegistrosEspecialesPersonal(sesion);
  const verTodosRegistros = puedeVerTodosRegistrosEspecialesPersonal(sesion);
  const puedeEditarEstado = puedeEditarEstadoEspecialesPersonal(sesion);

  const algunGrupoCorreosConfigurado = useMemo(
    () =>
      GRUPOS_PRODUCTO_CORREO_META.some(
        (g) => (correosFijosConfig?.porProducto?.[g.key] || []).length > 0
      ),
    [correosFijosConfig]
  );
  const [correoNotificadoManual, setCorreoNotificadoManual] = useState('');
  const editadoNotificadoManualRef = useRef(false);

  // Cédula manual de respaldo solo si el Maestro aún no tiene cédula cargada para la sesión
  const [cedulaManual, setCedulaManual] = useState('');
  const [sincronizandoMaestro, setSincronizandoMaestro] = useState(false);

  // Productos y cantidades
  const [productosCantidades, setProductosCantidades] = useState<Record<string, string>>({});

  // Color con persistencia para opciones agregadas
  const [coloresPersonalizados, setColoresPersonalizados] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('sfo_colores_especiales_personal_custom');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [coloresPorProducto, setColoresPorProducto] = useState<Record<string, string[]>>({});
  const [mostrandoInputColorPorProducto, setMostrandoInputColorPorProducto] = useState<
    Record<string, boolean>
  >({});
  const [nuevoColorInputPorProducto, setNuevoColorInputPorProducto] = useState<
    Record<string, string>
  >({});

  // Motivos con persistencia para opciones agregadas
  const [motivosPersonalizados, setMotivosPersonalizados] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('sfo_motivos_especiales_personal_custom');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [motivoSeleccionado, setMotivoSeleccionado] = useState('');
  const [mostrandoInputMotivo, setMostrandoInputMotivo] = useState(false);
  const [nuevoMotivoInput, setNuevoMotivoInput] = useState('');

  // Fecha entrega (mínimo 8 días desde la solicitud), semana calculada, correo confirmación
  const [fechaEntrega, setFechaEntrega] = useState(() =>
    addDaysToDateString(getTodayString(), DIAS_ANTICIPACION_OFFSET_EP)
  );
  const [correoConfirmacion, setCorreoConfirmacion] = useState('');

  // Envío y modal confirmación
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [solicitudesExitosas, setSolicitudesExitosas] = useState<EspecialPersonal[]>([]);
  const [emailResultado, setEmailResultado] = useState<EmailNotificationResult | null>(null);
  const [reintentandoCorreo, setReintentandoCorreo] = useState(false);
  const [avisoPendienteScript, setAvisoPendienteScript] = useState(false);
  const [copiadoId, setCopiadoId] = useState(false);

  // Filtros tabla historial
  const [busquedaTabla, setBusquedaTabla] = useState('');
  const [filtroSemana, setFiltroSemana] = useState<string>('todas');
  const [productosFiltro, setProductosFiltro] = useState<string[]>([]);
  const [dropdownProductoAbierto, setDropdownProductoAbierto] = useState(false);
  const dropdownProductoRef = useRef<HTMLDivElement | null>(null);
  const [recargandoTabla, setRecargandoTabla] = useState(false);

  // Edición de Estado (Administrador y ANALISTA GESTIÓN HUMANA)
  const [enviandoRespuestaId, setEnviandoRespuestaId] = useState<string | null>(null);
  const [feedbackEstado, setFeedbackEstado] = useState<{
    type: 'success' | 'error' | 'warning';
    text: string;
  } | null>(null);

  const handleEnviarRespuestaCorreo = async (
    s: EspecialPersonal,
    estadoActual: EstadoEspecialPersonal
  ) => {
    if (!s.correoConfirmacion) return;
    setEnviandoRespuestaId(s.id);
    setFeedbackEstado(null);
    try {
      const res = await notifyRespuestaEspecialPersonalApi({
        item: { ...s, estado: estadoActual },
        usuarioCodigo: sesion.codigo || '',
        usuarioCargo: sesion.cargo || '',
      });
      if (res.sent) {
        const destResp = resolverDestinatariosPorProductos(correosFijosConfig, [s.producto]);
        const ccShown = [s.notificado || destResp.toTexto, destResp.ccTexto]
          .filter(Boolean)
          .join(', ');
        setFeedbackEstado({
          type: 'success',
          text: `Respuesta enviada a ${s.correoConfirmacion}${ccShown ? ` (CC: ${ccShown})` : ''} para ${s.id}.`,
        });
      } else {
        setFeedbackEstado({
          type: res.pendingAppsScriptUpdate ? 'warning' : 'error',
          text:
            res.error ||
            `No se pudo enviar la respuesta al correo ${s.correoConfirmacion}.`,
        });
      }
    } finally {
      setEnviandoRespuestaId(null);
    }
  };

  useEffect(() => {
    try {
      localStorage.setItem(
        'sfo_colores_especiales_personal_custom',
        JSON.stringify(coloresPersonalizados)
      );
    } catch {}
  }, [coloresPersonalizados]);

  useEffect(() => {
    try {
      localStorage.setItem(
        'sfo_motivos_especiales_personal_custom',
        JSON.stringify(motivosPersonalizados)
      );
    } catch {}
  }, [motivosPersonalizados]);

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

  // Datos del colaborador tomados de la hoja Maestro para la persona que inicia sesión
  const colaboradorSesion = useMemo(() => {
    const cod = String(sesion?.codigo || '').trim().toUpperCase();
    const encontrado = maestro.find(
      (t) => String(t.codigo || '').trim().toUpperCase() === cod
    );
    return {
      codigo: encontrado?.codigo || sesion.codigo,
      cedula: normalizarDigitos(encontrado?.cedula || sesion.cedula),
      nombre: encontrado?.nombre || sesion.nombre,
      sede: encontrado?.sede || sesion.sede,
      cargo: encontrado?.cargo || sesion.cargo,
    };
  }, [maestro, sesion]);

  const cedulaEfectiva = colaboradorSesion.cedula || normalizarDigitos(cedulaManual);
  const nombreBeneficiario = colaboradorSesion.nombre || '';
  const sedeBeneficiario =
    limpiarPalabraSede(colaboradorSesion.sede) || String(colaboradorSesion.sede || '').trim();

  const solicitudesVisiblesUsuario = useMemo(() => {
    if (verTodosRegistros) return solicitudesEspecialesPersonal;
    return solicitudesEspecialesPersonal.filter((s) =>
      esSolicitudDelUsuario(s, colaboradorSesion.nombre || sesion.nombre, cedulaEfectiva)
    );
  }, [
    verTodosRegistros,
    solicitudesEspecialesPersonal,
    colaboradorSesion.nombre,
    sesion.nombre,
    cedulaEfectiva,
  ]);

  const solicitudesPendientesUsuario = useMemo(() => {
    return solicitudesEspecialesPersonal.filter(
      (s) =>
        esEstadoPendienteAprobacion(s.estado) &&
        esSolicitudDelUsuario(s, colaboradorSesion.nombre || sesion.nombre, cedulaEfectiva)
    );
  }, [solicitudesEspecialesPersonal, colaboradorSesion.nombre, sesion.nombre, cedulaEfectiva]);

  const tieneSolicitudPendiente = solicitudesPendientesUsuario.length > 0;

  const anoActual = useMemo(() => fechaSolicitud.slice(0, 4), [fechaSolicitud]);

  const solicitudesAnoActualUsuario = useMemo(() => {
    const claves = new Set<string>();
    for (const s of solicitudesEspecialesPersonal) {
      if (esEstadoNoAprobado(s.estado) || esEstadoCancelado(s.estado)) continue;
      if (obtenerAnoSolicitudEP(s) !== anoActual) continue;
      if (!esSolicitudDelUsuario(s, colaboradorSesion.nombre || sesion.nombre, cedulaEfectiva)) {
        continue;
      }
      claves.add(claveOcasionSolicitudEP(s));
    }
    return claves.size;
  }, [
    solicitudesEspecialesPersonal,
    anoActual,
    colaboradorSesion.nombre,
    sesion.nombre,
    cedulaEfectiva,
  ]);

  const excedioLimiteAnual = solicitudesAnoActualUsuario >= MAX_SOLICITUDES_POR_ANO_EP;

  const semanaCalculada = useMemo(() => {
    return fechaEntrega ? getISOWeekNumber(fechaEntrega) : getISOWeekNumber(fechaMinimaEntrega);
  }, [fechaEntrega, fechaMinimaEntrega]);

  const siguienteNumeroId = useMemo(() => {
    const year = new Date().getFullYear();
    let maxNum = 0;
    for (const s of solicitudesEspecialesPersonal) {
      const m = String(s.id || '').match(/^SEP-(\d{4})-(\d+)$/i);
      if (m && Number(m[1]) === year) {
        maxNum = Math.max(maxNum, Number(m[2]));
      }
    }
    return Math.max(maxNum + 1, solicitudesEspecialesPersonal.length + 1);
  }, [solicitudesEspecialesPersonal]);

  const productosSeleccionadosOrdenados = useMemo(
    () => PRODUCTOS_EP.filter((p) => Object.prototype.hasOwnProperty.call(productosCantidades, p)),
    [productosCantidades]
  );

  const destinosPorProducto = useMemo(
    () => resolverDestinatariosPorProductos(correosFijosConfig, productosSeleccionadosOrdenados),
    [correosFijosConfig, productosSeleccionadosOrdenados]
  );
  const correoNotificadoDefecto = destinosPorProducto.toTexto;
  const correosGerenciaCcTexto = destinosPorProducto.ccTexto;
  const correosSonFijos =
    destinosPorProducto.todosTienenDestinatario && correosFijosConfig?.soloFijos !== false;

  useEffect(() => {
    if (correosSonFijos) {
      editadoNotificadoManualRef.current = false;
      setCorreoNotificadoManual(correoNotificadoDefecto);
    } else if (!editadoNotificadoManualRef.current) {
      setCorreoNotificadoManual(correoNotificadoDefecto);
    }
  }, [correosSonFijos, correoNotificadoDefecto]);

  const productosConColorSeleccionados = useMemo(
    () => productosSeleccionadosOrdenados.filter((p) => productoRequiereColorEP(p)),
    [productosSeleccionadosOrdenados]
  );

  const totalRamosSeleccionados = useMemo(() => {
    return productosSeleccionadosOrdenados.reduce((acc, prod) => {
      const n = Number(productosCantidades[prod]);
      return acc + (!Number.isNaN(n) && n > 0 ? Math.floor(n) : 0);
    }, 0);
  }, [productosSeleccionadosOrdenados, productosCantidades]);

  const opcionesColorVisibles = useMemo(() => {
    const mapa = new Map<string, string>();
    const agregar = (val?: string) => {
      const partes = String(val || '').split(/[,;]+/);
      for (const parte of partes) {
        const limpio = parte.trim();
        if (!limpio) continue;
        const clave = limpio.toLowerCase();
        if (!mapa.has(clave)) mapa.set(clave, limpio);
      }
    };
    COLORES_BASE_EP.forEach(agregar);
    coloresPersonalizados.forEach(agregar);
    solicitudesEspecialesPersonal.forEach((s) => agregar(s.color));
    return Array.from(mapa.values());
  }, [coloresPersonalizados, solicitudesEspecialesPersonal]);

  const getColoresFinalesProducto = (prod: string): string[] => {
    if (!productoRequiereColorEP(prod)) return [];
    const mapa = new Map<string, string>();
    const agregar = (val?: string) => {
      const partes = String(val || '').split(/[,;]+/);
      for (const parte of partes) {
        const limpio = parte.trim();
        if (!limpio) continue;
        const clave = limpio.toLowerCase();
        if (!mapa.has(clave)) mapa.set(clave, limpio);
      }
    };
    (coloresPorProducto[prod] || []).forEach(agregar);
    const inputPendiente = String(nuevoColorInputPorProducto[prod] || '').trim();
    if (mostrandoInputColorPorProducto[prod] && inputPendiente) {
      agregar(inputPendiente);
    }
    return Array.from(mapa.values());
  };

  const opcionesMotivoVisibles = useMemo(() => {
    const set = new Set<string>([...MOTIVOS_BASE_EP, ...motivosPersonalizados]);
    return Array.from(set);
  }, [motivosPersonalizados]);

  const motivoFinal =
    mostrandoInputMotivo && nuevoMotivoInput.trim()
      ? nuevoMotivoInput.trim()
      : motivoSeleccionado.trim();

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
    const estabaActivo = rosaGrupoActivo;
    setProductosCantidades((prev): Record<string, string> => {
      const next = { ...prev };
      if (
        Object.prototype.hasOwnProperty.call(next, 'Rosa') ||
        Object.prototype.hasOwnProperty.call(next, 'Bouquet')
      ) {
        delete next.Rosa;
        delete next.Bouquet;
      } else {
        next.Rosa = '1';
      }
      return next;
    });
    if (estabaActivo) {
      setColoresPorProducto((prev) => {
        const next = { ...prev };
        delete next.Rosa;
        delete next.Bouquet;
        return next;
      });
      setMostrandoInputColorPorProducto((prev) => {
        const next = { ...prev };
        delete next.Rosa;
        delete next.Bouquet;
        return next;
      });
      setNuevoColorInputPorProducto((prev) => {
        const next = { ...prev };
        delete next.Rosa;
        delete next.Bouquet;
        return next;
      });
    }
    setErrores((prev) => {
      const next = { ...prev };
      delete next.producto;
      delete next.cantidad;
      delete next.cant_Rosa;
      delete next.cant_Bouquet;
      delete next.color_Rosa;
      delete next.color_Bouquet;
      return next;
    });
  };

  const seleccionarSubOpcionRosa = (opcion: 'Rosa' | 'Bouquet') => {
    setProductosCantidades((prev): Record<string, string> => {
      const cantActual = prev['Rosa'] ?? prev['Bouquet'] ?? '1';
      const next = { ...prev };
      delete next.Rosa;
      delete next.Bouquet;
      next[opcion] = cantActual;
      return next;
    });
    if (opcion === 'Bouquet') {
      setColoresPorProducto((prev) => {
        const next = { ...prev };
        delete next.Rosa;
        return next;
      });
      setMostrandoInputColorPorProducto((prev) => {
        const next = { ...prev };
        delete next.Rosa;
        return next;
      });
      setNuevoColorInputPorProducto((prev) => {
        const next = { ...prev };
        delete next.Rosa;
        return next;
      });
    }
    setErrores((prev) => {
      const next = { ...prev };
      delete next.producto;
      delete next.cantidad;
      delete next.cant_Rosa;
      delete next.cant_Bouquet;
      delete next.color_Rosa;
      delete next.color_Bouquet;
      return next;
    });
  };

  const toggleProducto = (prod: string) => {
    const estabaActivo = Object.prototype.hasOwnProperty.call(productosCantidades, prod);
    setProductosCantidades((prev) => {
      const next = { ...prev };
      if (Object.prototype.hasOwnProperty.call(next, prod)) {
        delete next[prod];
      } else {
        next[prod] = '1';
      }
      return next;
    });
    if (estabaActivo) {
      setColoresPorProducto((prev) => {
        const next = { ...prev };
        delete next[prod];
        return next;
      });
      setMostrandoInputColorPorProducto((prev) => {
        const next = { ...prev };
        delete next[prod];
        return next;
      });
      setNuevoColorInputPorProducto((prev) => {
        const next = { ...prev };
        delete next[prod];
        return next;
      });
    }
    setErrores((prev) => {
      const next = { ...prev };
      delete next.producto;
      delete next.cantidad;
      delete next[`cant_${prod}`];
      delete next[`color_${prod}`];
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

  const toggleColorProducto = (prod: string, color: string) => {
    if (!productoRequiereColorEP(prod)) return;
    const clave = color.trim().toLowerCase();
    const actuales = coloresPorProducto[prod] || [];
    const existe = actuales.some((c) => c.trim().toLowerCase() === clave);

    if (!existe && actuales.length >= MAX_COLORES_POR_PRODUCTO_EP) {
      setErrores((prev) => ({
        ...prev,
        [`color_${prod}`]: `Solo puede seleccionar máximo ${MAX_COLORES_POR_PRODUCTO_EP} opciones de color para ${prod}.`,
      }));
      return;
    }

    setColoresPorProducto((prev) => {
      const list = prev[prod] || [];
      const yaExiste = list.some((c) => c.trim().toLowerCase() === clave);
      const updated = yaExiste
        ? list.filter((c) => c.trim().toLowerCase() !== clave)
        : list.length >= MAX_COLORES_POR_PRODUCTO_EP
        ? list
        : [...list, color];
      return { ...prev, [prod]: updated };
    });

    setErrores((prev) => {
      const next = { ...prev };
      delete next[`color_${prod}`];
      return next;
    });
  };

  const handleAgregarColorPersonalizado = (prod: string) => {
    if (!productoRequiereColorEP(prod)) return;
    const raw = String(nuevoColorInputPorProducto[prod] || '');
    const partes = raw
      .split(/[,;]+/)
      .map((p) => p.trim())
      .filter(Boolean);
    if (partes.length === 0) return;

    const nuevosPersonalizados: string[] = [];
    for (const limpio of partes) {
      const existeEnOpciones =
        opcionesColorVisibles.some((c) => c.toLowerCase() === limpio.toLowerCase()) ||
        nuevosPersonalizados.some((c) => c.toLowerCase() === limpio.toLowerCase());
      if (!existeEnOpciones) {
        nuevosPersonalizados.push(limpio);
      }
    }
    if (nuevosPersonalizados.length > 0) {
      setColoresPersonalizados((prev) => [...prev, ...nuevosPersonalizados]);
    }

    const actuales = coloresPorProducto[prod] || [];
    const nextList = [...actuales];
    let excedioLimite = false;
    for (const limpio of partes) {
      if (nextList.some((c) => c.trim().toLowerCase() === limpio.toLowerCase())) continue;
      if (nextList.length >= MAX_COLORES_POR_PRODUCTO_EP) {
        excedioLimite = true;
        break;
      }
      nextList.push(limpio);
    }

    setColoresPorProducto((prev) => ({ ...prev, [prod]: nextList }));
    setNuevoColorInputPorProducto((prev) => ({ ...prev, [prod]: '' }));
    setMostrandoInputColorPorProducto((prev) => ({ ...prev, [prod]: false }));
    setErrores((prev) => {
      const next = { ...prev };
      if (excedioLimite) {
        next[`color_${prod}`] = `El color se agregó a la lista, pero solo puede seleccionar máximo ${MAX_COLORES_POR_PRODUCTO_EP} colores por producto.`;
      } else {
        delete next[`color_${prod}`];
      }
      return next;
    });
  };

  const handleAgregarMotivoPersonalizado = () => {
    const limpio = nuevoMotivoInput.trim();
    if (!limpio) return;
    if (!opcionesMotivoVisibles.some((m) => m.toLowerCase() === limpio.toLowerCase())) {
      setMotivosPersonalizados((prev) => [...prev, limpio]);
    }
    setMotivoSeleccionado(limpio);
    setNuevoMotivoInput('');
    setMostrandoInputMotivo(false);
    setErrores((prev) => {
      const next = { ...prev };
      delete next.motivo;
      return next;
    });
  };

  const validarFormulario = (): boolean => {
    const errs: Record<string, string> = {};

    if (!cedulaEfectiva) {
      errs.cedula =
        'No se encontró su cédula en el Maestro. Presione "Sincronizar Maestro" o digite su cédula.';
    }

    if (productosSeleccionadosOrdenados.length === 0) {
      errs.producto =
        'Seleccione al menos un producto (Rosa, Bouquet, Clavel, Alstroemeria o Gypso).';
    } else {
      for (const prod of productosSeleccionadosOrdenados) {
        const cantNum = Number(productosCantidades[prod]);
        if (!productosCantidades[prod] || Number.isNaN(cantNum) || cantNum < 1) {
          errs[`cant_${prod}`] = `Ingrese una cantidad válida (mínimo 1) para ${prod}.`;
          errs.cantidad = 'Revise las cantidades ingresadas por producto.';
        } else if (cantNum > MAX_RAMOS_POR_PRODUCTO_EP) {
          errs[`cant_${prod}`] = `La cantidad máxima permitida por producto es de ${MAX_RAMOS_POR_PRODUCTO_EP} ramos.`;
          errs.cantidad = `La cantidad máxima permitida por producto es de ${MAX_RAMOS_POR_PRODUCTO_EP} ramos.`;
        }

        if (productoRequiereColorEP(prod)) {
          const colsProd = getColoresFinalesProducto(prod);
          if (colsProd.length === 0) {
            errs[`color_${prod}`] = `Especifique al menos un color para ${prod} (máximo ${MAX_COLORES_POR_PRODUCTO_EP}).`;
          } else if (colsProd.length > MAX_COLORES_POR_PRODUCTO_EP) {
            errs[`color_${prod}`] = `Solo puede seleccionar máximo ${MAX_COLORES_POR_PRODUCTO_EP} opciones de color para ${prod}.`;
          }
        }
      }
    }

    if (!motivoFinal) {
      errs.motivo = 'Seleccione o agregue el motivo de la solicitud.';
    }

    if (!fechaEntrega) {
      errs.fechaEntrega = 'Ingrese la fecha en la que requiere la flor.';
    } else if (fechaEntrega < fechaMinimaEntrega) {
      errs.fechaEntrega = `La entrega debe solicitarse con 8 días de anticipación (a partir del ${formatShortDate(
        fechaMinimaEntrega
      )}).`;
    }

    const parsedCorreo = normalizarCorreoIndividual(correoConfirmacion);
    if (!parsedCorreo.correo) {
      errs.correoConfirmacion =
        'Ingrese un Correo de confirmación para recibir la respuesta de Solicitud.';
    } else if (!parsedCorreo.valido) {
      errs.correoConfirmacion = parsedCorreo.tieneMultiples
        ? 'Ingrese un único correo electrónico personal válido.'
        : 'El correo electrónico ingresado no tiene un formato válido.';
    }

    if (!correosSonFijos) {
      const parsedManual = parsearCorreosTexto(correoNotificadoManual);
      if (!correoNotificadoManual.trim() || parsedManual.correos.length === 0) {
        errs.correoNotificadoManual =
          'Ingrese al menos un correo electrónico válido para Notificado.';
      } else if (parsedManual.invalidos.length > 0) {
        errs.correoNotificadoManual = `Correo(s) con formato inválido: ${parsedManual.invalidos.join(', ')}`;
      }
    }

    setErrores(errs);
    return Object.keys(errs).length === 0;
  };

  const limpiarFormulario = () => {
    setCedulaManual('');
    setProductosCantidades({});
    setColoresPorProducto({});
    setMostrandoInputColorPorProducto({});
    setNuevoColorInputPorProducto({});
    setMotivoSeleccionado('');
    setMostrandoInputMotivo(false);
    setNuevoMotivoInput('');
    setFechaEntrega(fechaMinimaEntrega);
    setCorreoConfirmacion('');
    editadoNotificadoManualRef.current = false;
    setCorreoNotificadoManual('');
    setErrores({});
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (tieneSolicitudPendiente) {
      setErrores({
        general:
          'Ya tiene una solicitud en estado Pendiente Aprobación. No puede realizar una solicitud adicional hasta que sea aprobada o gestionada.',
      });
      return;
    }
    if (excedioLimiteAnual) {
      setErrores({
        general: `Ha alcanzado el límite máximo de ${MAX_SOLICITUDES_POR_ANO_EP} solicitudes al año (${anoActual}) en Solicitud Especial.`,
      });
      return;
    }
    if (!validarFormulario() || !nombreBeneficiario || !sedeBeneficiario) return;

    setIsSubmitting(true);
    setErrores({});

    try {
      // Si había colores nuevos escritos por producto sin haber presionado "Agregar", guardarlos
      const nuevosColoresGlobal: string[] = [];
      for (const prod of productosConColorSeleccionados) {
        const inputVal = String(nuevoColorInputPorProducto[prod] || '').trim();
        if (mostrandoInputColorPorProducto[prod] && inputVal) {
          const partes = inputVal
            .split(/[,;]+/)
            .map((p) => p.trim())
            .filter(Boolean);
          for (const cLimpio of partes) {
            const yaEnOpciones =
              opcionesColorVisibles.some((c) => c.toLowerCase() === cLimpio.toLowerCase()) ||
              nuevosColoresGlobal.some((c) => c.toLowerCase() === cLimpio.toLowerCase());
            if (!yaEnOpciones) {
              nuevosColoresGlobal.push(cLimpio);
            }
          }
        }
      }
      if (nuevosColoresGlobal.length > 0) {
        setColoresPersonalizados((prev) => [...prev, ...nuevosColoresGlobal]);
      }

      // Si había un motivo nuevo escrito sin haber presionado "Agregar", guardarlo
      if (mostrandoInputMotivo && nuevoMotivoInput.trim()) {
        const mLimpio = nuevoMotivoInput.trim();
        if (!opcionesMotivoVisibles.some((m) => m.toLowerCase() === mLimpio.toLowerCase())) {
          setMotivosPersonalizados((prev) => [...prev, mLimpio]);
        }
      }

      const correoPersonal = normalizarCorreoIndividual(correoConfirmacion).correo;
      const correoNotificadoFinal = correosSonFijos
        ? correoNotificadoDefecto
        : parsearCorreosTexto(correoNotificadoManual).normalizado || correoNotificadoDefecto;
      const year = new Date().getFullYear();
      const semanaStr = String(semanaCalculada);

      const listaSolicitudes: EspecialPersonal[] = productosSeleccionadosOrdenados.map((prod, idx) => {
        const destProd = resolverDestinatariosPorProductos(correosFijosConfig, [prod]);
        const notificadoItem =
          destProd.toTexto && correosFijosConfig?.soloFijos !== false
            ? destProd.toTexto
            : correoNotificadoFinal || destProd.toTexto || CORREO_NOTIFICADO_FIJO_EP;
        const colorProd = productoRequiereColorEP(prod)
          ? getColoresFinalesProducto(prod).slice(0, MAX_COLORES_POR_PRODUCTO_EP).join(', ')
          : '';
        return {
          id: `SEP-${year}-${String(siguienteNumeroId + idx).padStart(3, '0')}`,
          fechaSolicitud,
          cedula: cedulaEfectiva,
          nombre: nombreBeneficiario,
          sede: sedeBeneficiario,
          producto: prod,
          color: colorProd,
          cantidad: Math.min(
            MAX_RAMOS_POR_PRODUCTO_EP,
            Math.max(1, Math.floor(Number(productosCantidades[prod]) || 1))
          ),
          motivo: motivoFinal,
          semana: semanaStr,
          fechaEntrega,
          correoConfirmacion: correoPersonal,
          observacion: '',
          fotoCarta: '',
          notificado: notificadoItem,
          estado: ESTADO_INICIAL_EP,
          creadoEn: Date.now() + idx,
        };
      });

      const res = await onGuardarEspecialPersonal(
        listaSolicitudes,
        correoNotificadoFinal,
        null
      );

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
          general: res.error || 'No se pudo guardar en la hoja Solicitud Especial.',
        });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReintentarCorreo = async () => {
    if (solicitudesExitosas.length === 0) return;
    setReintentandoCorreo(true);
    try {
      const correoDestino =
        emailResultado?.to ||
        solicitudesExitosas[0]?.notificado ||
        CORREO_NOTIFICADO_FIJO_EP;
      const resMail = await retryEmailEspecialesPersonalApi(
        solicitudesExitosas,
        correoDestino
      );
      setEmailResultado(resMail);
    } finally {
      setReintentandoCorreo(false);
    }
  };

  // Opciones dinámicas de filtros tabla
  const semanasDisponiblesTabla = useMemo(() => {
    const set = new Set<number>();
    for (const s of solicitudesVisiblesUsuario) {
      const num = obtenerNumSemanaEP(s);
      if (num > 0) set.add(num);
    }
    return Array.from(set).sort((a, b) => a - b);
  }, [solicitudesVisiblesUsuario]);

  const productosDisponiblesTabla = useMemo(() => {
    const set = new Set<string>(PRODUCTOS_EP);
    for (const s of solicitudesVisiblesUsuario) {
      const p = String(s.producto || '').trim();
      if (p) set.add(p);
    }
    return Array.from(set);
  }, [solicitudesVisiblesUsuario]);

  const toggleProductoFiltro = (prod: string) => {
    setProductosFiltro((prev) =>
      prev.includes(prod) ? prev.filter((p) => p !== prod) : [...prev, prod]
    );
  };

  const solicitudesFiltradas = useMemo(() => {
    const q = busquedaTabla.toLowerCase().trim();
    return solicitudesVisiblesUsuario.filter((s) => {
      if (filtroSemana !== 'todas') {
        const sem = obtenerNumSemanaEP(s);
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
        (s.usuario || '').toLowerCase().includes(q) ||
        (s.cedula || '').toLowerCase().includes(q) ||
        s.nombre.toLowerCase().includes(q) ||
        s.sede.toLowerCase().includes(q) ||
        s.producto.toLowerCase().includes(q) ||
        (s.color || '').toLowerCase().includes(q) ||
        s.motivo.toLowerCase().includes(q) ||
        (s.correoConfirmacion || '').toLowerCase().includes(q) ||
        (s.estado || '').toLowerCase().includes(q) ||
        (s.notificado || '').toLowerCase().includes(q)
      );
    });
  }, [solicitudesVisiblesUsuario, busquedaTabla, filtroSemana, productosFiltro]);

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
      Cédula: s.cedula,
      Nombre: s.nombre,
      Sede: s.sede,
      Producto: s.producto,
      Color: s.color || '',
      Cantidad: s.cantidad,
      Motivo: s.motivo,
      Semana: s.semana,
      'Fecha Entrega': s.fechaEntrega,
      'Cantidad Aprobada': typeof s.cantidadAprobada === 'number' ? s.cantidadAprobada : '',
      Estado: s.estado || ESTADO_INICIAL_EP,
      Notificado: s.notificado || '',
      'Correo de confirmación': s.correoConfirmacion || '',
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Solicitud Especial');
    XLSX.writeFile(wb, `Solicitud_Especial_${getTodayString()}.xlsx`);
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
                <strong>Solicitud Especial</strong>.
              </p>
            </div>

            {avisoPendienteScript && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs text-left flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
                <span>
                  Guardado en respaldo local. Para escribir en la hoja <strong>Solicitud Especial</strong>, el administrador debe actualizar el Apps Script e implementar una <strong>Nueva versión</strong>.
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
                        Notificación enviada a <strong className="break-all">{emailResultado.to}</strong>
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
                    <RefreshCw className={`w-3.5 h-3.5 ${reintentandoCorreo ? 'animate-spin' : ''}`} />
                    <span>{reintentandoCorreo ? 'Reintentando envío…' : 'Reintentar envío de correo'}</span>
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
                <span className="font-semibold text-slate-900">{primeraExitosa.fechaSolicitud}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Cédula Beneficiario:</span>
                <span className="font-mono font-bold text-[#0a2958]">{primeraExitosa.cedula}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Nombre:</span>
                <span className="font-bold text-slate-900 text-right">{primeraExitosa.nombre}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Sede:</span>
                <span className="font-bold text-slate-900">{primeraExitosa.sede}</span>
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
                  <div className="flex justify-between gap-3">
                    <span className="text-slate-500 shrink-0">Color:</span>
                    <span className="font-bold text-[#0a2958] text-right">
                      {primeraExitosa.color || '—'}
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
                          <th className="py-1.5 px-2">Id</th>
                          <th className="py-1.5 px-2">Producto</th>
                          <th className="py-1.5 px-2">Color</th>
                          <th className="py-1.5 px-2 text-right">Cant.</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {solicitudesExitosas.map((item) => (
                          <tr key={item.id}>
                            <td className="py-1.5 px-2 font-mono font-bold text-[#0a2958] whitespace-nowrap">
                              {item.id}
                            </td>
                            <td className="py-1.5 px-2 font-semibold text-slate-800">
                              {item.producto}
                            </td>
                            <td className="py-1.5 px-2 font-semibold text-[#0a2958]">
                              {item.color || '—'}
                            </td>
                            <td className="py-1.5 px-2 text-right font-mono tabular-nums font-bold text-[#0a2958]">
                              {item.cantidad}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot className="bg-slate-50 border-t border-slate-200 font-extrabold text-[#0a2958]">
                        <tr>
                          <td colSpan={3} className="py-1.5 px-2">
                            Total ramos ({solicitudesExitosas.length} registros)
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                            {totalExitosaRamos}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-slate-500">Motivo:</span>
                <span className="font-bold text-slate-900">{primeraExitosa.motivo}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Fecha Entrega:</span>
                <span className="font-semibold text-slate-900">
                  {formatDateSpanish(primeraExitosa.fechaEntrega)}
                </span>
              </div>
              <div className="flex justify-between items-center gap-3">
                <span className="text-slate-500 shrink-0">Estado:</span>
                <span className="font-extrabold text-amber-700 text-right">
                  {primeraExitosa.estado || ESTADO_INICIAL_EP}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-500 shrink-0">Notificado:</span>
                <span className="font-bold text-emerald-700 break-all text-right">
                  {primeraExitosa.notificado || correoNotificadoDefecto}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-500 shrink-0">Correo de confirmación:</span>
                <span className="font-semibold text-[#0a2958] break-all text-right">
                  {primeraExitosa.correoConfirmacion || '—'}
                </span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                onClick={() => {
                  setSolicitudesExitosas([]);
                  setEmailResultado(null);
                }}
                className="flex-1 py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Nueva Solicitud
              </button>
              <button
                type="button"
                onClick={() => {
                  setSolicitudesExitosas([]);
                  setEmailResultado(null);
                  onCerrarSesion?.();
                }}
                className="flex-1 py-2.5 px-4 rounded-xl bg-[#0a2958] hover:bg-[#0d346e] text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogOut className="w-4 h-4 text-[#E60000]" /> Salir
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Formulario Principal SOLICITUD ESPECIAL */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-gradient-to-r from-slate-50 to-white">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#0a2958]/10 flex items-center justify-center">
              <FilePlus2 className="w-5 h-5 text-[#E60000]" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-[#0a2958] uppercase tracking-wide">
                SOLICITUD ESPECIAL
              </h2>
              <p className="text-[11px] text-slate-500">
                Solicitudes especiales por trabajador (máximo {MAX_SOLICITUDES_POR_ANO_EP} solicitudes al año)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2">
            <Calendar className="w-4 h-4 text-[#0a2958] shrink-0" />
            <span className="text-xs font-bold text-slate-600 whitespace-nowrap">
              Fecha Solicitud:
            </span>
            <input
              type="date"
              value={fechaSolicitud}
              readOnly
              tabIndex={-1}
              className="text-xs font-extrabold text-[#0a2958] bg-transparent outline-hidden pointer-events-none select-none"
            />
          </div>
        </div>

        {!sheetsSupported || needsAppsScriptUpdate ? (
          <div className="mx-6 mt-5 p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              La hoja <strong>Solicitud Especial</strong> aún no está activa en el webhook de Google Apps Script
              {especialesPersonalSheetActual ? ` (${especialesPersonalSheetActual})` : ''}. Para sincronizar directamente con Google Drive, el administrador debe copiar el código actualizado desde <strong>Administración → Google Drive</strong>, ejecutar <code>autorizarEnvioCorreos</code> e implementar una <strong>Nueva versión</strong>.
            </div>
          </div>
        ) : !emailSupported ? (
          <div className="mx-6 mt-5 p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2.5">
            <Mail className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              Para activar el envío automático de correos desde Google Sheets, el administrador debe implementar la versión actualizada del script y autorizar permisos.
            </div>
          </div>
        ) : null}

        {!tieneSolicitudPendiente && !excedioLimiteAnual && errores.general && (
          <div className="mx-6 mt-5 p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-3">
            <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
            <span>{errores.general}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="p-6 space-y-6">
          {tieneSolicitudPendiente ? (
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-[#E60000] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-extrabold text-[#E60000]">
                  Solicitud en curso en estado Pendiente Aprobación
                </p>
                <p className="font-medium text-rose-900">
                  Ya tiene{' '}
                  {solicitudesPendientesUsuario.length === 1
                    ? 'una solicitud registrada'
                    : `${solicitudesPendientesUsuario.length} registros en curso`}{' '}
                  (
                  <strong className="font-mono">
                    {solicitudesPendientesUsuario.map((s) => s.id).join(', ')}
                  </strong>
                  ). No podrá realizar ninguna solicitud adicional en este formulario mientras se encuentre en estado{' '}
                  <strong>Pendiente Aprobación</strong>. Puede consultar el estado de su solicitud abajo en{' '}
                  <strong>Registros en Solicitud Especial</strong>.
                </p>
              </div>
            </div>
          ) : excedioLimiteAnual ? (
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-[#E60000] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-extrabold text-[#E60000]">
                  Límite anual alcanzado (máximo {MAX_SOLICITUDES_POR_ANO_EP} veces al año)
                </p>
                <p className="font-medium text-rose-900">
                  Ya realizó{' '}
                  <strong>
                    {solicitudesAnoActualUsuario} de {MAX_SOLICITUDES_POR_ANO_EP}
                  </strong>{' '}
                  solicitudes permitidas en el año <strong>{anoActual}</strong> en Solicitud Especial. No es posible registrar más solicitudes este año.
                </p>
              </div>
            </div>
          ) : (
            <>
              {/* Nota de verificación, autorización y límite anual */}
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 font-medium">
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    Al realizar esta solicitud, queda sujeta a verificación, disponibilidad y autorización por parte de la dirección de Poscosecha. Máximo {MAX_SOLICITUDES_POR_ANO_EP} solicitudes al año por persona.
                  </span>
                </div>
                <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-[11px] font-extrabold text-[#0a2958] whitespace-nowrap shrink-0">
                  Año {anoActual}: {solicitudesAnoActualUsuario} de {MAX_SOLICITUDES_POR_ANO_EP} usadas
                </span>
              </div>

              {/* 1. DATOS DEL TRABAJADOR (DESDE HOJA MAESTRO DE LA SESIÓN) */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-[#0a2958]" />
                <h3 className="text-sm font-extrabold text-[#0a2958] uppercase tracking-wider">
                  1. DATOS DEL TRABAJADOR
                </h3>
              </div>

              {onRecargarMaestro && !colaboradorSesion.cedula && (
                <button
                  type="button"
                  disabled={sincronizandoMaestro}
                  onClick={async () => {
                    setSincronizandoMaestro(true);
                    try {
                      await onRecargarMaestro();
                    } finally {
                      setSincronizandoMaestro(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#0a2958]/20 bg-[#0a2958]/5 hover:bg-[#0a2958]/10 text-[#0a2958] text-[11px] font-bold cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`w-3 h-3 ${sincronizandoMaestro ? 'animate-spin' : ''}`} />
                  <span>Sincronizar Maestro</span>
                </button>
              )}
            </div>

            {!colaboradorSesion.cedula && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  Aún no aparece su número de <strong>Cédula</strong> en el Maestro local. Puede presionar <strong>Sincronizar Maestro</strong> o digitar su cédula manualmente.
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label
                  htmlFor="ep-cedula"
                  className="block text-xs font-bold text-slate-700 mb-1.5"
                >
                  Cédula <span className="text-[#E60000]">*</span>
                </label>
                {colaboradorSesion.cedula ? (
                  <input
                    id="ep-cedula"
                    type="text"
                    value={colaboradorSesion.cedula}
                    readOnly
                    tabIndex={-1}
                    className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-slate-200 bg-slate-50 font-mono font-bold text-[#0a2958] outline-hidden"
                  />
                ) : (
                  <input
                    id="ep-cedula"
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    value={cedulaManual}
                    onChange={(e) => {
                      const soloDigitos = e.target.value.replace(/\D/g, '');
                      setCedulaManual(soloDigitos);
                      setErrores((prev) => {
                        const next = { ...prev };
                        delete next.cedula;
                        return next;
                      });
                    }}
                    placeholder="Digite su número de cédula"
                    className={`w-full px-3.5 py-2.5 text-xs rounded-xl border font-mono font-bold outline-hidden ${
                      errores.cedula
                        ? 'border-rose-400 bg-rose-50/40 text-slate-900'
                        : 'border-slate-300 focus:border-[#0a2958] text-slate-900'
                    }`}
                  />
                )}
                {errores.cedula && (
                  <p className="text-[11px] text-[#E60000] font-semibold mt-1">{errores.cedula}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="ep-nombre"
                  className="block text-xs font-bold text-slate-700 mb-1.5"
                >
                  Nombre
                </label>
                <input
                  id="ep-nombre"
                  type="text"
                  value={nombreBeneficiario}
                  readOnly
                  tabIndex={-1}
                  className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-slate-200 bg-slate-50 font-bold text-slate-800 outline-hidden"
                />
              </div>

              <div>
                <label
                  htmlFor="ep-sede"
                  className="block text-xs font-bold text-slate-700 mb-1.5"
                >
                  Sede
                </label>
                <input
                  id="ep-sede"
                  type="text"
                  value={sedeBeneficiario}
                  readOnly
                  tabIndex={-1}
                  className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-slate-200 bg-slate-50 font-bold text-[#0a2958] outline-hidden"
                />
              </div>
            </div>
          </div>

          {/* 2. PRODUCTO Y CANTIDAD */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#0a2958]" />
                <h3 className="text-sm font-extrabold text-[#0a2958] uppercase tracking-wider">
                  2. PRODUCTO Y CANTIDAD (Ramos)
                </h3>
              </div>
              {productosSeleccionadosOrdenados.length > 0 && (
                <span className="text-[11px] font-bold text-[#0a2958] bg-[#0a2958]/10 px-2.5 py-1 rounded-lg">
                  {productosSeleccionadosOrdenados.length}{' '}
                  {productosSeleccionadosOrdenados.length === 1
                    ? 'producto (1 registro)'
                    : 'productos (se guardan por separado)'}{' '}
                  · Total: <strong className="font-mono tabular-nums">{totalRamosSeleccionados}</strong>
                </span>
              )}
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-2">
                Producto <span className="text-[#E60000]">*</span>{' '}
                <span className="text-[11px] font-normal text-slate-500">
                  (Puede seleccionar varios productos; cada uno se guarda por separado)
                </span>
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-start">
                {/* Tarjeta Rosa con subopción Rosa / Bouquet */}
                <div
                  className={`rounded-xl border p-3 transition ${
                    rosaGrupoActivo
                      ? 'border-[#0a2958] bg-[#0a2958]/[0.04] shadow-xs'
                      : 'border-slate-200 bg-white hover:border-[#0a2958]/40'
                  }`}
                >
                  <button
                    type="button"
                    onClick={toggleRosaGrupo}
                    aria-pressed={rosaGrupoActivo}
                    className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
                  >
                    <span
                      className={`text-xs font-extrabold ${
                        rosaGrupoActivo ? 'text-[#0a2958]' : 'text-slate-700'
                      }`}
                    >
                      Rosa
                    </span>
                    <span
                      className={`w-5 h-5 rounded-md flex items-center justify-center border transition ${
                        rosaGrupoActivo
                          ? 'bg-[#0a2958] border-[#0a2958] text-white'
                          : 'border-slate-300 bg-white'
                      }`}
                    >
                      {rosaGrupoActivo && <Check className="w-3.5 h-3.5" />}
                    </span>
                  </button>

                  {rosaGrupoActivo && rosaOpcionSeleccionada && (
                    <div className="mt-3 pt-2.5 border-t border-slate-200/80 space-y-2.5">
                      <div>
                        <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                          Opción de Rosa
                        </span>
                        <div className="grid grid-cols-2 gap-1.5">
                          {ROSA_OPCIONES_EP.map((subOpc) => {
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
                        <label
                          htmlFor={`ep-cantidad-${rosaOpcionSeleccionada}`}
                          className="block text-[11px] font-bold text-slate-600 mb-1"
                        >
                          Cantidad ({rosaOpcionSeleccionada}){' '}
                          <span className="text-[#E60000]">*</span>
                        </label>
                        <input
                          id={`ep-cantidad-${rosaOpcionSeleccionada}`}
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          maxLength={2}
                          value={productosCantidades[rosaOpcionSeleccionada] ?? ''}
                          onChange={(e) =>
                            cambiarCantidadProducto(rosaOpcionSeleccionada, e.target.value)
                          }
                          placeholder={`Máx. ${MAX_RAMOS_POR_PRODUCTO_EP}`}
                          className={`w-full px-3 py-1.5 text-xs rounded-lg border font-mono font-bold text-[#0a2958] bg-white outline-hidden ${
                            errores[`cant_${rosaOpcionSeleccionada}`]
                              ? 'border-rose-400 bg-rose-50/40'
                              : 'border-slate-300 focus:border-[#0a2958]'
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

                {/* Clavel, Alstroemeria, Gypso */}
                {PRODUCTOS_RESTO_EP.map((prod) => {
                  const activo = Object.prototype.hasOwnProperty.call(productosCantidades, prod);
                  const cantValor = productosCantidades[prod] ?? '';
                  const errCant = errores[`cant_${prod}`];

                  return (
                    <div
                      key={prod}
                      className={`rounded-xl border p-3 transition ${
                        activo
                          ? 'border-[#0a2958] bg-[#0a2958]/[0.04] shadow-xs'
                          : 'border-slate-200 bg-white hover:border-[#0a2958]/40'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => toggleProducto(prod)}
                        aria-pressed={activo}
                        className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
                      >
                        <span
                          className={`text-xs font-extrabold ${
                            activo ? 'text-[#0a2958]' : 'text-slate-700'
                          }`}
                        >
                          {prod}
                        </span>
                        <span
                          className={`w-5 h-5 rounded-md flex items-center justify-center border transition ${
                            activo
                              ? 'bg-[#0a2958] border-[#0a2958] text-white'
                              : 'border-slate-300 bg-white'
                          }`}
                        >
                          {activo && <Check className="w-3.5 h-3.5" />}
                        </span>
                      </button>

                      {activo && (
                        <div className="mt-3 pt-2.5 border-t border-slate-200/80">
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">
                            Cantidad (máx. {MAX_RAMOS_POR_PRODUCTO_EP}){' '}
                            <span className="text-[#E60000]">*</span>
                          </label>
                          <input
                            type="text"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            maxLength={2}
                            value={cantValor}
                            onChange={(e) => cambiarCantidadProducto(prod, e.target.value)}
                            placeholder="Ej: 1"
                            className={`w-full px-3 py-1.5 text-xs rounded-lg border font-mono font-bold text-[#0a2958] bg-white outline-hidden ${
                              errCant
                                ? 'border-rose-400 bg-rose-50/40'
                                : 'border-slate-300 focus:border-[#0a2958]'
                            }`}
                          />
                          {errCant && (
                            <p className="text-[10px] text-[#E60000] font-semibold mt-1">
                              {errCant}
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
              {errores.cantidad && !errores.producto && (
                <p className="text-[11px] text-[#E60000] font-semibold mt-1.5">
                  {errores.cantidad}
                </p>
              )}
            </div>

            {/* Color por producto (oculto si no hay productos seleccionados o si solo selecciona Bouquet y/o Gypso) */}
            {productosConColorSeleccionados.length > 0 && (
              <div className="pt-1 space-y-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700">
                    Color por producto <span className="text-[#E60000]">*</span>
                  </label>
                  <p className="text-[11px] text-slate-600 font-medium">
                    Seleccione hasta dos colores por producto: uno como preferencia principal y otro como alternativa, sujetos a la disponibilidad de Poscosecha. Si no hay disponibilidad del primero, se tendrá en cuenta el segundo.
                  </p>
                </div>

                <div className="space-y-3">
                  {productosConColorSeleccionados.map((prod) => {
                    const coloresSeleccionadosProd = coloresPorProducto[prod] || [];
                    const coloresFinalesProd = getColoresFinalesProducto(prod);
                    const limiteAlcanzado =
                      coloresSeleccionadosProd.length >= MAX_COLORES_POR_PRODUCTO_EP;
                    const errColorProd = errores[`color_${prod}`];
                    const mostrandoInputProd = !!mostrandoInputColorPorProducto[prod];
                    const nuevoInputProd = nuevoColorInputPorProducto[prod] || '';

                    return (
                      <div
                        key={`color-block-${prod}`}
                        className={`rounded-xl border p-4 transition ${
                          errColorProd
                            ? 'border-rose-300 bg-rose-50/30'
                            : 'border-slate-200 bg-slate-50/60'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-extrabold text-[#0a2958]">
                              Color · {prod} <span className="text-[#E60000]">*</span>
                            </span>
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                                limiteAlcanzado
                                  ? 'bg-[#0a2958]/10 text-[#0a2958] border-[#0a2958]/20'
                                  : 'bg-white text-slate-600 border-slate-200'
                              }`}
                            >
                              {coloresSeleccionadosProd.length}/{MAX_COLORES_POR_PRODUCTO_EP} máx.
                            </span>
                          </div>
                          {coloresFinalesProd.length > 0 && (
                            <span className="text-[11px] font-bold text-[#0a2958]">
                              Seleccionado: {coloresFinalesProd.join(', ')}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {opcionesColorVisibles.map((col) => {
                            const activo = coloresSeleccionadosProd.some(
                              (c) => c.trim().toLowerCase() === col.trim().toLowerCase()
                            );
                            const deshabilitado = !activo && limiteAlcanzado;
                            return (
                              <button
                                key={`${prod}-${col}`}
                                type="button"
                                disabled={deshabilitado}
                                onClick={() => toggleColorProducto(prod, col)}
                                aria-pressed={activo}
                                className={`px-3 py-2 rounded-xl border text-xs font-bold inline-flex items-center gap-2 transition ${
                                  activo
                                    ? 'border-[#0a2958] bg-[#0a2958]/5 text-[#0a2958] ring-2 ring-[#0a2958]/10 cursor-pointer'
                                    : deshabilitado
                                    ? 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed'
                                    : errColorProd
                                    ? 'border-rose-300 bg-white text-slate-700 hover:border-[#0a2958]/50 cursor-pointer'
                                    : 'border-slate-200 bg-white text-slate-700 hover:border-[#0a2958]/50 hover:bg-slate-50 cursor-pointer'
                                }`}
                              >
                                <span
                                  className={`w-4 h-4 rounded flex items-center justify-center border transition shrink-0 ${
                                    activo
                                      ? 'bg-[#0a2958] border-[#0a2958] text-white'
                                      : deshabilitado
                                      ? 'border-slate-300 bg-slate-100'
                                      : 'border-slate-300 bg-white'
                                  }`}
                                >
                                  {activo && <Check className="w-3 h-3" />}
                                </span>
                                <span>{col}</span>
                              </button>
                            );
                          })}

                          <button
                            type="button"
                            onClick={() => {
                              setMostrandoInputColorPorProducto((prev) => ({
                                ...prev,
                                [prod]: !prev[prod],
                              }));
                              setErrores((prev) => {
                                const next = { ...prev };
                                delete next[`color_${prod}`];
                                return next;
                              });
                            }}
                            aria-expanded={mostrandoInputProd}
                            className={`px-3 py-2 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
                              mostrandoInputProd
                                ? 'bg-[#E60000]/10 text-[#E60000] border-[#E60000]/40'
                                : 'bg-white text-slate-700 border-slate-300 border-dashed hover:border-[#0a2958] hover:text-[#0a2958]'
                            }`}
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Agregar otro</span>
                          </button>
                        </div>

                        {mostrandoInputProd && (
                          <div className="flex gap-2 pt-2.5 max-w-md">
                            <input
                              type="text"
                              value={nuevoInputProd}
                              onChange={(e) => {
                                const val = e.target.value;
                                setNuevoColorInputPorProducto((prev) => ({
                                  ...prev,
                                  [prod]: val,
                                }));
                                setErrores((prev) => {
                                  const next = { ...prev };
                                  delete next[`color_${prod}`];
                                  return next;
                                });
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleAgregarColorPersonalizado(prod);
                                }
                              }}
                              placeholder={`Escriba el color para ${prod}…`}
                              className="flex-1 min-w-0 px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white focus:border-[#0a2958] outline-hidden font-medium"
                            />
                            <button
                              type="button"
                              onClick={() => handleAgregarColorPersonalizado(prod)}
                              className="px-3.5 py-2 rounded-xl bg-[#0a2958] text-white text-xs font-bold hover:bg-[#0d346e] cursor-pointer shrink-0"
                            >
                              Agregar
                            </button>
                          </div>
                        )}

                        {errColorProd && (
                          <p className="text-[11px] text-[#E60000] font-semibold mt-1.5">
                            {errColorProd}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* 3. MOTIVO, ENTREGA Y NOTIFICACIÓN */}
          <div className="space-y-5">
            <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
              <Calendar className="w-4 h-4 text-[#0a2958]" />
              <h3 className="text-sm font-extrabold text-[#0a2958] uppercase tracking-wider">
                3. MOTIVO, ENTREGA Y NOTIFICACIÓN
              </h3>
            </div>

            {/* Motivo (lista desplegable) y Fecha de Entrega (mínimo 8 días) */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
              <div>
                <label
                  htmlFor="select-motivo-ep"
                  className="block text-xs font-bold text-slate-700 mb-1.5"
                >
                  Motivo <span className="text-[#E60000]">*</span>
                </label>
                <div className="flex items-center gap-2">
                  <div className="relative flex-1 min-w-0">
                    <select
                      id="select-motivo-ep"
                      value={mostrandoInputMotivo ? '__AGREGAR__' : motivoSeleccionado}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === '__AGREGAR__') {
                          setMostrandoInputMotivo(true);
                        } else {
                          setMotivoSeleccionado(val);
                          setMostrandoInputMotivo(false);
                        }
                        setErrores((prev) => {
                          const next = { ...prev };
                          delete next.motivo;
                          return next;
                        });
                      }}
                      className={`w-full appearance-none pl-3.5 pr-9 py-2.5 text-xs rounded-xl border font-bold bg-white outline-hidden cursor-pointer truncate ${
                        errores.motivo
                          ? 'border-rose-400 bg-rose-50/40 text-slate-900'
                          : 'border-slate-300 focus:border-[#0a2958] text-slate-800'
                      }`}
                    >
                      <option value="">Seleccione un motivo…</option>
                      {opcionesMotivoVisibles.map((mot) => (
                        <option key={mot} value={mot}>
                          {mot}
                        </option>
                      ))}
                      <option value="__AGREGAR__">+ Agregar otro motivo…</option>
                    </select>
                    <ChevronDown className="w-4 h-4 text-slate-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setMostrandoInputMotivo((prev) => !prev);
                      setErrores((prev) => {
                        const next = { ...prev };
                        delete next.motivo;
                        return next;
                      });
                    }}
                    title="Agregar otro motivo"
                    aria-label="Agregar otro motivo"
                    className={`p-2.5 rounded-xl border transition cursor-pointer shrink-0 ${
                      mostrandoInputMotivo
                        ? 'bg-[#E60000]/10 text-[#E60000] border-[#E60000]/40'
                        : 'bg-slate-50 text-slate-700 border-slate-300 hover:border-[#0a2958] hover:text-[#0a2958]'
                    }`}
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>

                {mostrandoInputMotivo && (
                  <div className="flex gap-2 pt-2">
                    <input
                      type="text"
                      value={nuevoMotivoInput}
                      onChange={(e) => {
                        setNuevoMotivoInput(e.target.value);
                        setErrores((prev) => {
                          const next = { ...prev };
                          delete next.motivo;
                          return next;
                        });
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAgregarMotivoPersonalizado();
                        }
                      }}
                      placeholder="Escriba el nuevo motivo…"
                      className="flex-1 min-w-0 px-3 py-2 text-xs rounded-xl border border-slate-300 focus:border-[#0a2958] outline-hidden font-medium"
                    />
                    <button
                      type="button"
                      onClick={handleAgregarMotivoPersonalizado}
                      className="px-3.5 py-2 rounded-xl bg-[#0a2958] text-white text-xs font-bold hover:bg-[#0d346e] cursor-pointer shrink-0"
                    >
                      Agregar
                    </button>
                  </div>
                )}

                {errores.motivo && (
                  <p className="text-[11px] text-[#E60000] font-semibold mt-1">{errores.motivo}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="ep-fecha-entrega"
                  className="block text-xs font-bold text-slate-700 mb-1.5"
                >
                  Fecha Entrega <span className="text-[#E60000]">*</span>
                </label>
                <input
                  id="ep-fecha-entrega"
                  type="date"
                  min={fechaMinimaEntrega}
                  value={fechaEntrega}
                  onChange={(e) => {
                    setFechaEntrega(e.target.value);
                    setErrores((prev) => {
                      const next = { ...prev };
                      delete next.fechaEntrega;
                      return next;
                    });
                  }}
                  className={`w-full px-3.5 py-2.5 text-xs rounded-xl border font-semibold outline-hidden ${
                    errores.fechaEntrega
                      ? 'border-rose-400 bg-rose-50/40'
                      : 'border-slate-300 focus:border-[#0a2958]'
                  }`}
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Ingrese la fecha en la que requiere la flor.{' '}
                  <span className="text-[#0a2958] font-semibold">
                    (Mín. 8 días de anticipación).
                  </span>
                </p>
                {errores.fechaEntrega && (
                  <p className="text-[11px] text-[#E60000] font-semibold mt-1">
                    {errores.fechaEntrega}
                  </p>
                )}
              </div>
            </div>

            {/* Correo de confirmación y Estado */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
              <div>
                <label
                  htmlFor="ep-correo-confirmacion"
                  className="flex items-center gap-1.5 text-xs font-bold text-slate-700 mb-1.5"
                >
                  <Mail className="w-3.5 h-3.5 text-[#0a2958]" />
                  <span>Correo de confirmación</span>
                  <span className="text-[#E60000]">*</span>
                </label>
                <input
                  id="ep-correo-confirmacion"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  value={correoConfirmacion}
                  onChange={(e) => {
                    setCorreoConfirmacion(e.target.value);
                    setErrores((prev) => {
                      const next = { ...prev };
                      delete next.correoConfirmacion;
                      return next;
                    });
                  }}
                  placeholder="Ej. micorreo@gmail.com"
                  className={`w-full px-3.5 py-2.5 text-xs rounded-xl border font-semibold outline-hidden ${
                    errores.correoConfirmacion
                      ? 'border-rose-400 bg-rose-50/40 text-slate-900'
                      : 'border-slate-300 focus:border-[#0a2958] text-slate-800'
                  }`}
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Ingrese un Correo de confirmación para recibir la respuesta de Solicitud.
                </p>
                {errores.correoConfirmacion && (
                  <p className="text-[11px] text-[#E60000] font-semibold mt-1">
                    {errores.correoConfirmacion}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="ep-estado"
                  className="flex items-center gap-1.5 text-xs font-bold text-slate-700 mb-1.5"
                >
                  <Clock className="w-3.5 h-3.5 text-amber-600" />
                  <span>Estado</span>
                </label>
                <input
                  id="ep-estado"
                  type="text"
                  value={ESTADO_INICIAL_EP}
                  readOnly
                  tabIndex={-1}
                  className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-amber-200 bg-amber-50/70 font-extrabold text-amber-800 outline-hidden"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Toda solicitud registrada inicia en estado <strong>{ESTADO_INICIAL_EP}</strong>.
                </p>
              </div>
            </div>

            {/* Notificado (configurado en Correos Autorizados) */}
            <div className="space-y-2">
              <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                <Mail className="w-3.5 h-3.5 text-[#0a2958]" />
                <span>Notificado (correo electrónico)</span>
                {!correosSonFijos && <span className="text-[#E60000]">*</span>}
              </label>

              {correosSonFijos ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 space-y-1.5">
                  {destinosPorProducto.grupos.length > 1 ? (
                    <div className="space-y-1">
                      {destinosPorProducto.grupos.map((g) => (
                        <div key={g.grupo} className="text-xs text-[#0a2958] break-all">
                          <span className="font-bold">
                            {g.productos.join(', ')}
                            {g.sedeLabel ? ` (${g.sedeLabel})` : ''}:
                          </span>{' '}
                          <span className="font-extrabold">{g.to.join(', ')}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <span className="block text-xs font-extrabold text-[#0a2958] break-all">
                      Para: {correoNotificadoDefecto}
                    </span>
                  )}
                  {correosGerenciaCcTexto && (
                    <span className="block text-[11px] font-bold text-slate-700 break-all">
                      CC (Gerencia): {correosGerenciaCcTexto}
                    </span>
                  )}
                  <span className="block text-[11px] text-slate-500 font-medium">
                    Destinatarios fijos según el producto seleccionado para aprobación y respuesta.
                  </span>
                </div>
              ) : correosFijosConfig?.soloFijos !== false &&
                productosSeleccionadosOrdenados.length === 0 &&
                algunGrupoCorreosConfigurado ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 space-y-1">
                  <span className="block text-xs font-semibold text-slate-600">
                    Seleccione uno o más productos para asignar automáticamente sus destinatarios autorizados.
                  </span>
                  {correosGerenciaCcTexto && (
                    <span className="block text-[11px] font-bold text-[#0a2958] break-all">
                      CC (Gerencia): {correosGerenciaCcTexto}
                    </span>
                  )}
                </div>
              ) : (
                <div>
                  <input
                    type="text"
                    inputMode="email"
                    value={correoNotificadoManual}
                    onChange={(e) => {
                      editadoNotificadoManualRef.current = true;
                      setCorreoNotificadoManual(e.target.value);
                      setErrores((prev) => {
                        const next = { ...prev };
                        delete next.correoNotificadoManual;
                        return next;
                      });
                    }}
                    placeholder="Ej. angela.garcia@mg-consultores.com"
                    className={`w-full px-3.5 py-2.5 text-xs rounded-xl border font-semibold outline-hidden ${
                      errores.correoNotificadoManual
                        ? 'border-rose-400 bg-rose-50/40 text-slate-900'
                        : 'border-slate-300 focus:border-[#0a2958] text-slate-800'
                    }`}
                  />
                  {correosGerenciaCcTexto && (
                    <p className="text-[11px] font-bold text-[#0a2958] mt-1">
                      Copia (CC) automática a Gerencia: {correosGerenciaCcTexto}
                    </p>
                  )}
                  <p className="text-[11px] text-slate-500 mt-1">
                    Puede ingresar uno o varios correos separados por coma (,).
                  </p>
                  {errores.correoNotificadoManual && (
                    <p className="text-[11px] text-[#E60000] font-semibold mt-1">
                      {errores.correoNotificadoManual}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="text-xs text-slate-500">
              Campos con <span className="text-[#E60000] font-bold">*</span> son obligatorios.
            </div>
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full sm:w-auto px-8 py-3 rounded-xl bg-[#0a2958] hover:bg-[#0d346e] text-white text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 shadow-md transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSubmitting ? (
                <>
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  <span>Registrando…</span>
                </>
              ) : (
                <>
                  <Send className="w-4 h-4 text-[#E60000]" />
                  <span>
                    {productosSeleccionadosOrdenados.length > 1
                      ? `Registrar ${productosSeleccionadosOrdenados.length} productos`
                      : 'Registrar Solicitud Especial'}
                  </span>
                </>
              )}
            </button>
          </div>
            </>
          )}
        </form>
      </div>

      {/* Historial: Registros en Solicitud Especial */}
      {verRegistros && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm">
        <div className="px-6 py-4 border-b border-slate-100 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-extrabold text-[#0a2958]">
                Registros en Solicitud Especial ({solicitudesFiltradas.length})
              </h3>
              <p className="text-xs text-slate-500">
                {verTodosRegistros ? 'Mostrando ' : 'Sus solicitudes registradas: '}
                <strong className="text-slate-700">{solicitudesFiltradas.length}</strong> de{' '}
                <strong className="text-slate-700">{solicitudesVisiblesUsuario.length}</strong> registros · Total:{' '}
                <strong className="font-mono tabular-nums text-[#0a2958]">
                  {totalRamosFiltrados} ramos
                </strong>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {onRecargarEspecialPersonal && (
                <button
                  type="button"
                  disabled={recargandoTabla}
                  onClick={async () => {
                    setRecargandoTabla(true);
                    try {
                      await onRecargarEspecialPersonal();
                    } finally {
                      setRecargandoTabla(false);
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${recargandoTabla ? 'animate-spin' : ''}`} />
                  <span>Actualizar</span>
                </button>
              )}
              <button
                type="button"
                onClick={exportarExcel}
                disabled={solicitudesFiltradas.length === 0}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Exportar Excel</span>
              </button>
            </div>
          </div>

          {/* Filtros: Búsqueda, Semana y Producto */}
          <div className="flex flex-col md:flex-row md:items-center gap-2.5 pt-2 border-t border-slate-100">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={busquedaTabla}
                onChange={(e) => setBusquedaTabla(e.target.value)}
                placeholder="Buscar por ID, cédula, nombre, sede, motivo o correo…"
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 focus:border-[#0a2958] outline-hidden font-medium"
              />
            </div>

            <div className="flex items-center gap-2">
              <label
                htmlFor="filtro-semana-ep"
                className="text-xs font-bold text-slate-500 shrink-0"
              >
                Semana:
              </label>
              <select
                id="filtro-semana-ep"
                value={filtroSemana}
                onChange={(e) => setFiltroSemana(e.target.value)}
                className="text-xs px-3 py-1.5 rounded-lg border border-slate-200 bg-white focus:border-[#0a2958] outline-hidden font-semibold text-slate-800 cursor-pointer"
              >
                <option value="todas">Todas las semanas</option>
                {semanasDisponiblesTabla.map((sem) => (
                  <option key={sem} value={String(sem)}>
                    Semana {sem}
                  </option>
                ))}
              </select>
            </div>

            <div ref={dropdownProductoRef} className="relative flex items-center gap-2">
              <span className="text-xs font-bold text-slate-500 shrink-0">Producto:</span>
              <button
                type="button"
                onClick={() => setDropdownProductoAbierto((prev) => !prev)}
                aria-expanded={dropdownProductoAbierto}
                className="flex-1 md:flex-initial min-w-[175px] flex items-center justify-between gap-2 text-xs px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:border-[#0a2958]/40 focus:border-[#0a2958] outline-hidden font-semibold text-slate-800 cursor-pointer"
              >
                <span className="truncate">
                  {productosFiltro.length === 0
                    ? 'Todos los productos'
                    : productosFiltro.length <= 2
                    ? productosFiltro.join(', ')
                    : `${productosFiltro.length} productos`}
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-slate-500 shrink-0 transition-transform ${
                    dropdownProductoAbierto ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {dropdownProductoAbierto && (
                <div className="absolute right-0 top-full mt-1.5 w-56 bg-white rounded-xl border border-slate-200 shadow-xl z-30 p-2 space-y-1">
                  <div className="flex items-center justify-between px-2 py-1 border-b border-slate-100 mb-1">
                    <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                      Filtrar productos
                    </span>
                    {productosFiltro.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setProductosFiltro([])}
                        className="text-[11px] font-bold text-[#E60000] hover:underline cursor-pointer"
                      >
                        Todos
                      </button>
                    )}
                  </div>
                  {productosDisponiblesTabla.map((prod) => {
                    const seleccionado = productosFiltro.includes(prod);
                    return (
                      <button
                        key={prod}
                        type="button"
                        onClick={() => toggleProductoFiltro(prod)}
                        className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                          seleccionado
                            ? 'bg-[#0a2958]/10 text-[#0a2958]'
                            : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <span>{prod}</span>
                        <span
                          className={`w-4 h-4 rounded border flex items-center justify-center ${
                            seleccionado
                              ? 'bg-[#0a2958] border-[#0a2958] text-white'
                              : 'border-slate-300 bg-white'
                          }`}
                        >
                          {seleccionado && <Check className="w-3 h-3" />}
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
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-bold text-[#E60000] hover:bg-rose-50 inline-flex items-center gap-1 cursor-pointer shrink-0"
                title="Limpiar filtros"
              >
                <X className="w-3.5 h-3.5" />
                <span>Limpiar</span>
              </button>
            )}
          </div>

          {feedbackEstado && (
            <div
              className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-2 ${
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
        </div>

        <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50 sticky top-0 z-10 border-b border-slate-200 text-[11px] uppercase text-slate-600 font-bold">
              <tr>
                <th className="py-2.5 px-3">Id</th>
                <th className="py-2.5 px-3">Fecha Solicitud</th>
                <th className="py-2.5 px-3">Cédula</th>
                <th className="py-2.5 px-3">Nombre</th>
                <th className="py-2.5 px-3">Producto</th>
                <th className="py-2.5 px-3">Color</th>
                <th className="py-2.5 px-3 text-right">Cantidad</th>
                <th className="py-2.5 px-3">Motivo</th>
                <th className="py-2.5 px-3">Semana</th>
                <th className="py-2.5 px-3">Fecha Entrega</th>
                <th className="py-2.5 px-3 text-right">Cantidad Aprobada</th>
                <th className="py-2.5 px-3">Estado</th>
                <th className="py-2.5 px-3">Notificado</th>
                <th className="py-2.5 px-3">Correo de confirmación</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {solicitudesFiltradas.length === 0 ? (
                <tr>
                  <td colSpan={14} className="py-8 text-center text-slate-400">
                    {solicitudesVisiblesUsuario.length === 0
                      ? 'No hay registros en Solicitud Especial todavía.'
                      : 'No hay registros que coincidan con los filtros seleccionados.'}
                  </td>
                </tr>
              ) : (
                solicitudesFiltradas.map((s, idx) => {
                  const estadoMostrar = s.estado || ESTADO_INICIAL_EP;
                  const notificadoMostrar = s.notificado || CORREO_NOTIFICADO_FIJO_EP;
                  return (
                    <tr key={`${s.id}-${s.cedula}-${idx}`} className="hover:bg-slate-50/80">
                      <td className="py-2.5 px-3 font-mono font-bold text-[#0a2958] whitespace-nowrap">
                        {s.id}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">{s.fechaSolicitud}</td>
                      <td className="py-2.5 px-3 font-mono font-bold text-[#0a2958]">
                        {s.cedula}
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-slate-800">{s.nombre}</td>
                      <td className="py-2.5 px-3 font-semibold">{s.producto}</td>
                      <td
                        className="py-2.5 px-3 font-semibold text-[#0a2958] min-w-[120px] max-w-[220px]"
                        title={s.color || ''}
                      >
                        {s.color || '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-[#0a2958]">
                        {s.cantidad}
                      </td>
                      <td className="py-2.5 px-3">{s.motivo}</td>
                      <td className="py-2.5 px-3 font-bold text-[#E60000]">
                        {s.semana ||
                          (s.fechaEntrega ? String(getISOWeekNumber(s.fechaEntrega)) : '—')}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">{s.fechaEntrega}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-[#0a2958]">
                        {typeof s.cantidadAprobada === 'number' ? s.cantidadAprobada : '—'}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`font-bold ${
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
                          </span>
                          {puedeEditarEstado &&
                            (estadoMostrar === 'Aprobado' || estadoMostrar === 'No Aprobado') &&
                            s.correoConfirmacion && (
                              <button
                                type="button"
                                disabled={enviandoRespuestaId === s.id}
                                onClick={() =>
                                  handleEnviarRespuestaCorreo(
                                    s,
                                    estadoMostrar as EstadoEspecialPersonal
                                  )
                                }
                                title={`Enviar respuesta al Correo de confirmación (${s.correoConfirmacion})`}
                                className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-[#0a2958]/10 text-[#0a2958] transition cursor-pointer disabled:opacity-50"
                              >
                                {enviandoRespuestaId === s.id ? (
                                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Mail className="w-3.5 h-3.5" />
                                )}
                              </button>
                            )}
                        </div>
                      </td>
                      <td
                        className="py-2.5 px-3 font-semibold text-emerald-700 max-w-[220px] truncate"
                        title={notificadoMostrar}
                      >
                        {notificadoMostrar}
                      </td>
                      <td
                        className="py-2.5 px-3 font-semibold text-[#0a2958] max-w-[200px] truncate"
                        title={s.correoConfirmacion || ''}
                      >
                        {s.correoConfirmacion || '—'}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        </div>
      )}
    </div>
  );
};
