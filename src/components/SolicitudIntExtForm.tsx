import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  FilePlus2,
  Sparkles,
  Calendar,
  MessageSquare,
  Send,
  CheckCircle2,
  AlertTriangle,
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
  Lock,
  AlertCircle,
  Clock,
  Trash2,
} from 'lucide-react';
import confetti from 'canvas-confetti';
import * as XLSX from 'xlsx';
import {
  CorreoAutorizadoConfig,
  EstadoSolicitudGeneral,
  SolicitudIntExt,
  TrabajadorMaestro,
} from '../types';
import { EmailNotificationResult, retryEmailIntExtApi } from '../services/apiClient';
import { esAdministradorSistema } from '../utils/roles';
import {
  GRUPOS_PRODUCTO_CORREO_META,
  resolverDestinatariosPorProductos,
} from '../utils/correosAutorizados';
import {
  getTodayString,
  formatDateSpanish,
  getISOWeekNumber,
  getVentanaEspecialesEmpresa,
} from '../utils/dateUtils';

interface SolicitudIntExtFormProps {
  sesion: TrabajadorMaestro;
  solicitudesIntExt: SolicitudIntExt[];
  sheetsSupported: boolean;
  emailSupported?: boolean;
  intExtSheetActual?: string;
  needsAppsScriptSheetUpdate?: boolean;
  onGuardarSolicitudIntExt: (
    nueva: SolicitudIntExt | SolicitudIntExt[],
    correoNotificacion?: string
  ) => Promise<{
    success: boolean;
    error?: string;
    solicitud?: SolicitudIntExt;
    solicitudes?: SolicitudIntExt[];
    pendingAppsScriptUpdate?: boolean;
    intExtSheetName?: string;
    needsAppsScriptSheetUpdate?: boolean;
    emailNotification?: EmailNotificationResult;
  }>;
  onRecargarIntExt?: () => Promise<void>;
  onCerrarSesion?: () => void;
  correosFijosConfig?: CorreoAutorizadoConfig;
}

const PRODUCTOS_INT_EXT = ['Rosa', 'Bouquet', 'Clavel', 'Alstroemeria', 'Gypso'] as const;
const ROSA_OPCIONES_INT_EXT = ['Rosa', 'Bouquet'] as const;
const PRODUCTOS_RESTO_INT_EXT = ['Clavel', 'Alstroemeria', 'Gypso'] as const;
const MOTIVOS_BASE_INT_EXT = [
  'Cumpleaños',
  'Grados',
  'Día de la Mujer',
  'San Valentín',
  'Día Madre',
  'Día del Padre',
  'Festival de Talentos',
  'Homenaje a Pensionados',
  'Floreros',
] as const;

const ESTADO_INICIAL_INT_EXT: EstadoSolicitudGeneral = 'Pendiente Aprobación';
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

function normalizarTextoEstado(raw?: string): string {
  return String(raw || '')
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function esEstadoPendienteAprobacion(estado?: string): boolean {
  return normalizarTextoEstado(estado) === 'PENDIENTE APROBACION';
}

function esEstadoNoAprobado(estado?: string): boolean {
  return normalizarTextoEstado(estado) === 'NO APROBADO';
}

function esEstadoCancelado(estado?: string): boolean {
  const norm = normalizarTextoEstado(estado);
  return norm === 'CANCELADO' || norm === 'CANCELADA';
}

function obtenerEstadoRealIntExt(s: SolicitudIntExt): EstadoSolicitudGeneral {
  const raw = String(s.estado || '').trim();
  if (!raw || raw.includes('@')) return ESTADO_INICIAL_INT_EXT;
  const norm = normalizarTextoEstado(raw);
  if (norm === 'APROBADO' || norm === 'APROBADA') return 'Aprobado';
  if (norm === 'NO APROBADO' || norm === 'NO APROBADA') return 'No Aprobado';
  if (norm === 'CANCELADO' || norm === 'CANCELADA') return 'Cancelado';
  if (norm === 'PENDIENTE APROBACION') return 'Pendiente Aprobación';
  return ESTADO_INICIAL_INT_EXT;
}

function obtenerNotificadoRealIntExt(s: SolicitudIntExt): string {
  if (s.notificado && String(s.notificado).trim()) return String(s.notificado).trim();
  if (s.estado && String(s.estado).includes('@')) return String(s.estado).trim();
  return 'Registrada';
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

function obtenerNumSemanaIntExt(s: SolicitudIntExt): number {
  const m = String(s.semana || '').match(/(\d+)/);
  if (m) return Number(m[1]);
  if (s.fechaEntrega) return getISOWeekNumber(s.fechaEntrega);
  return 0;
}

function inferirSedePorProducto(producto: string): string {
  const p = String(producto || '').trim().toLowerCase();
  if (p.includes('gypso')) return 'MG, HA';
  if (p === 'alstroemeria') return 'HA';
  if (p === 'clavel') return 'SC';
  if (p.includes('rosa') || p === 'bouquet') return 'MG';
  return '';
}

export const SolicitudIntExtForm: React.FC<SolicitudIntExtFormProps> = ({
  sesion,
  solicitudesIntExt,
  sheetsSupported,
  emailSupported = true,
  intExtSheetActual = '',
  needsAppsScriptSheetUpdate = false,
  onGuardarSolicitudIntExt,
  onRecargarIntExt,
  onCerrarSesion,
  correosFijosConfig,
}) => {
  const fechaSolicitud = getTodayString();
  const ventanaEmpresa = useMemo(() => getVentanaEspecialesEmpresa(), []);
  const esAdminSistema = useMemo(() => esAdministradorSistema(sesion), [sesion]);
  const esUsuarioPrueba1234 = useMemo(
    () => String(sesion?.codigo || '').trim().toUpperCase() === '1234',
    [sesion?.codigo]
  );
  const formularioHabilitado = ventanaEmpresa.abierto || esAdminSistema || esUsuarioPrueba1234;

  const algunGrupoCorreosConfigurado = useMemo(
    () =>
      GRUPOS_PRODUCTO_CORREO_META.some(
        (g) => (correosFijosConfig?.porProducto?.[g.key] || []).length > 0
      ),
    [correosFijosConfig]
  );

  // Mapa con máximo 1 producto seleccionado -> cantidad ingresada como string
  const [productosCantidades, setProductosCantidades] = useState<Record<string, string>>({});

  const [motivosPersonalizados, setMotivosPersonalizados] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('sfo_motivos_int_ext_custom');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [motivoSeleccionado, setMotivoSeleccionado] = useState('');
  const [mostrandoInputMotivo, setMostrandoInputMotivo] = useState(false);
  const [nuevoMotivoInput, setNuevoMotivoInput] = useState('');

  const [fechaEntrega, setFechaEntrega] = useState(getTodayString());
  const [horaEntrega, setHoraEntrega] = useState('');
  const [requiereOtraSolicitud, setRequiereOtraSolicitud] = useState(false);
  const [solicitudesAdicionales, setSolicitudesAdicionales] = useState<
    Array<{
      uid: string;
      producto: string;
      cantidad: string;
      motivoSeleccionado: string;
      mostrandoInputMotivo: boolean;
      nuevoMotivoInput: string;
      fechaEntrega: string;
      horaEntrega: string;
    }>
  >([]);
  const [correoNotificacion, setCorreoNotificacion] = useState('');
  const [observacion, setObservacion] = useState('');
  const [correoConfirmacion, setCorreoConfirmacion] = useState('');

  const [errores, setErrores] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [solicitudesExitosas, setSolicitudesExitosas] = useState<SolicitudIntExt[]>([]);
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
    () => PRODUCTOS_INT_EXT.filter((p) => Object.prototype.hasOwnProperty.call(productosCantidades, p)),
    [productosCantidades]
  );

  const todosProductosSeleccionados = useMemo(() => {
    const lista: string[] = [...productosSeleccionadosOrdenados];
    if (requiereOtraSolicitud) {
      for (const ad of solicitudesAdicionales) {
        if (ad.producto && !lista.includes(ad.producto)) {
          lista.push(ad.producto);
        }
      }
    }
    return lista;
  }, [productosSeleccionadosOrdenados, requiereOtraSolicitud, solicitudesAdicionales]);

  const destinosPorProducto = useMemo(
    () => resolverDestinatariosPorProductos(correosFijosConfig, todosProductosSeleccionados),
    [correosFijosConfig, todosProductosSeleccionados]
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
      localStorage.setItem('sfo_motivos_int_ext_custom', JSON.stringify(motivosPersonalizados));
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

  const siguienteNumeroId = useMemo(() => {
    const year = new Date().getFullYear();
    let maxNum = 0;
    for (const s of solicitudesIntExt) {
      const m = String(s.id || '').match(/^(?:SIE|SE)-(\d{4})-(\d+)$/i);
      if (m && Number(m[1]) === year) {
        maxNum = Math.max(maxNum, Number(m[2]));
      }
    }
    return Math.max(maxNum + 1, solicitudesIntExt.length + 1);
  }, [solicitudesIntExt]);

  // productosSeleccionadosOrdenados calculado arriba junto con destinosPorProducto

  const totalRamosSeleccionados = useMemo(() => {
    const totalPrincipal = productosSeleccionadosOrdenados.reduce((acc, prod) => {
      const n = Number(productosCantidades[prod]);
      return acc + (!Number.isNaN(n) && n > 0 ? Math.floor(n) : 0);
    }, 0);
    const totalAdicionales = requiereOtraSolicitud
      ? solicitudesAdicionales.reduce((acc, ad) => {
          const n = Number(ad.cantidad);
          return acc + (!Number.isNaN(n) && n > 0 ? Math.floor(n) : 0);
        }, 0)
      : 0;
    return totalPrincipal + totalAdicionales;
  }, [productosSeleccionadosOrdenados, productosCantidades, requiereOtraSolicitud, solicitudesAdicionales]);

  const totalSolicitudesAEnviar =
    (productosSeleccionadosOrdenados.length > 0 ? 1 : 0) +
    (requiereOtraSolicitud ? solicitudesAdicionales.length : 0);

  const motivoFinal = mostrandoInputMotivo && nuevoMotivoInput.trim()
    ? nuevoMotivoInput.trim()
    : motivoSeleccionado.trim();

  const opcionesMotivoVisibles = useMemo(() => {
    const set = new Set<string>([...MOTIVOS_BASE_INT_EXT, ...motivosPersonalizados]);
    return Array.from(set);
  }, [motivosPersonalizados]);

  const crearSolicitudAdicionalVacia = (productoPreseleccionado = '') => ({
    uid: `ad-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    producto: productoPreseleccionado,
    cantidad: '1',
    motivoSeleccionado: '',
    mostrandoInputMotivo: false,
    nuevoMotivoInput: '',
    fechaEntrega: getTodayString(),
    horaEntrega: '',
  });

  const activarOtraSolicitud = () => {
    setRequiereOtraSolicitud(true);
    setSolicitudesAdicionales((prev) =>
      prev.length > 0 ? prev : [crearSolicitudAdicionalVacia(productosSeleccionadosOrdenados[0] || '')]
    );
  };

  const desactivarOtraSolicitud = () => {
    setRequiereOtraSolicitud(false);
    setSolicitudesAdicionales([]);
    setErrores((prev) => {
      const next: Record<string, string> = {};
      for (const k of Object.keys(prev)) {
        if (!k.startsWith('ad_')) next[k] = prev[k];
      }
      return next;
    });
  };

  const agregarFilaSolicitudAdicional = () => {
    setRequiereOtraSolicitud(true);
    setSolicitudesAdicionales((prev) => [
      ...prev,
      crearSolicitudAdicionalVacia(productosSeleccionadosOrdenados[0] || prev[prev.length - 1]?.producto || ''),
    ]);
  };

  const eliminarFilaSolicitudAdicional = (uid: string) => {
    setSolicitudesAdicionales((prev) => {
      const restantes = prev.filter((item) => item.uid !== uid);
      if (restantes.length === 0) {
        setRequiereOtraSolicitud(false);
      }
      return restantes;
    });
    setErrores((prev) => {
      const next: Record<string, string> = {};
      for (const k of Object.keys(prev)) {
        if (!k.startsWith('ad_')) next[k] = prev[k];
      }
      return next;
    });
  };

  const actualizarCampoAdicional = (
    uid: string,
    campo: string,
    valor: string | boolean
  ) => {
    setSolicitudesAdicionales((prev) =>
      prev.map((item) => (item.uid === uid ? { ...item, [campo]: valor } : item))
    );
    setErrores((prev) => {
      const next = { ...prev };
      delete next[`ad_${uid}_${campo}`];
      if (campo === 'motivoSeleccionado' || campo === 'nuevoMotivoInput') {
        delete next[`ad_${uid}_motivo`];
      }
      return next;
    });
  };

  const handleAgregarMotivoAdicional = (uid: string, nuevoTexto: string) => {
    const limpio = nuevoTexto.trim();
    if (!limpio) return;
    if (!opcionesMotivoVisibles.some((m) => m.toLowerCase() === limpio.toLowerCase())) {
      setMotivosPersonalizados((prev) => [...prev, limpio]);
    }
    setSolicitudesAdicionales((prev) =>
      prev.map((item) =>
        item.uid === uid
          ? {
              ...item,
              motivoSeleccionado: limpio,
              mostrandoInputMotivo: false,
              nuevoMotivoInput: '',
            }
          : item
      )
    );
    setErrores((prev) => {
      const next = { ...prev };
      delete next[`ad_${uid}_motivo`];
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
      const next: Record<string, string> = {};
      for (const k of Object.keys(prev)) {
        if (k !== 'producto' && k !== 'cantidad' && !k.startsWith('cant_')) {
          next[k] = prev[k];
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
      const next: Record<string, string> = {};
      for (const k of Object.keys(prev)) {
        if (k !== 'producto' && k !== 'cantidad' && !k.startsWith('cant_')) {
          next[k] = prev[k];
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
      const next: Record<string, string> = {};
      for (const k of Object.keys(prev)) {
        if (k !== 'producto' && k !== 'cantidad' && !k.startsWith('cant_')) {
          next[k] = prev[k];
        }
      }
      return next;
    });
  };

  const cambiarCantidadProducto = (prod: string, valor: string) => {
    setProductosCantidades((prev) => ({
      ...prev,
      [prod]: valor,
    }));
    setErrores((prev) => {
      const next = { ...prev };
      delete next.cantidad;
      delete next[`cant_${prod}`];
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

  const limpiarFormulario = () => {
    setProductosCantidades({});
    setMotivoSeleccionado('');
    setMostrandoInputMotivo(false);
    setNuevoMotivoInput('');
    setFechaEntrega(getTodayString());
    setHoraEntrega('');
    setRequiereOtraSolicitud(false);
    setSolicitudesAdicionales([]);
    setCorreoNotificacion('');
    setObservacion('');
    setCorreoConfirmacion('');
    setErrores({});
  };

  const validar = (): boolean => {
    const nuevos: Record<string, string> = {};
    if (!formularioHabilitado) {
      nuevos.general = `${ventanaEmpresa.mensajeNota} ${ventanaEmpresa.mensajeCerrado}`;
    }
    if (!fechaSolicitud) nuevos.fechaSolicitud = 'La fecha de solicitud es obligatoria.';

    if (productosSeleccionadosOrdenados.length === 0) {
      nuevos.producto = 'Seleccione un producto.';
    } else if (productosSeleccionadosOrdenados.length > 1) {
      nuevos.producto = 'Solo se permite seleccionar un producto por solicitud.';
    } else {
      const prod = productosSeleccionadosOrdenados[0];
      const rawCant = productosCantidades[prod];
      const cantNum = Number(rawCant);
      if (!rawCant || Number.isNaN(cantNum) || cantNum < 1 || !Number.isInteger(cantNum)) {
        nuevos[`cant_${prod}`] = `Ingrese una cantidad válida (mínimo 1) para ${prod}.`;
        nuevos.cantidad = 'Verifique la cantidad ingresada en el producto seleccionado.';
      }
    }

    if (!motivoFinal) nuevos.motivo = 'Seleccione o agregue un motivo.';
    if (!fechaEntrega) nuevos.fechaEntrega = 'Seleccione la fecha de entrega.';
    if (!horaEntrega) nuevos.horaEntrega = 'Seleccione la hora de entrega.';

    if (requiereOtraSolicitud) {
      for (const ad of solicitudesAdicionales) {
        if (!ad.producto) {
          nuevos[`ad_${ad.uid}_producto`] = 'Seleccione el producto.';
        }
        const cantAd = Number(ad.cantidad);
        if (!ad.cantidad || Number.isNaN(cantAd) || cantAd < 1 || !Number.isInteger(cantAd)) {
          nuevos[`ad_${ad.uid}_cantidad`] = 'Ingrese una cantidad válida (mín. 1).';
        }
        const motivoAd =
          ad.mostrandoInputMotivo && ad.nuevoMotivoInput.trim()
            ? ad.nuevoMotivoInput.trim()
            : ad.motivoSeleccionado.trim();
        if (!motivoAd) {
          nuevos[`ad_${ad.uid}_motivo`] = 'Seleccione o agregue un motivo.';
        }
        if (!ad.fechaEntrega) {
          nuevos[`ad_${ad.uid}_fechaEntrega`] = 'Seleccione la fecha de entrega.';
        }
        if (!ad.horaEntrega) {
          nuevos[`ad_${ad.uid}_horaEntrega`] = 'Seleccione la hora de entrega.';
        }
      }
    }

    if (!tieneCorreosFijosActivos) {
      const { correos: correosValidos, invalidos: correosInvalidos } = parsearListaCorreos(
        correoNotificacion
      );
      if (correosValidos.length === 0 && correosInvalidos.length === 0) {
        nuevos.correoNotificacion =
          'Ingrese al menos un correo electrónico corporativo para notificar.';
      } else if (correosInvalidos.length > 0) {
        nuevos.correoNotificacion = `Correo inválido: "${correosInvalidos[0]}". Si ingresa varios, sepárelos por coma (ej. correo1@mg-consultores.com, correo2@mg-consultores.com).`;
      }
    }

    const parsedCorreoConfirmacion = normalizarCorreoIndividual(correoConfirmacion);
    if (!parsedCorreoConfirmacion.correo) {
      nuevos.correoConfirmacion =
        'Ingrese un Correo de confirmación para recibir la respuesta de Solicitud.';
    } else if (!parsedCorreoConfirmacion.valido) {
      nuevos.correoConfirmacion = parsedCorreoConfirmacion.tieneMultiples
        ? 'Ingrese únicamente un correo electrónico en Correo de confirmación (sin comas ni espacios).'
        : 'Ingrese un Correo de confirmación válido (ej. micorreo@gmail.com).';
    }

    setErrores(nuevos);
    return Object.keys(nuevos).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formularioHabilitado) {
      setErrores({
        general: `${ventanaEmpresa.mensajeNota} ${ventanaEmpresa.mensajeCerrado}`,
      });
      return;
    }
    if (!validar()) return;

    const nuevosMotivosPorGuardar: string[] = [];
    if (mostrandoInputMotivo && nuevoMotivoInput.trim()) {
      nuevosMotivosPorGuardar.push(nuevoMotivoInput.trim());
    }
    if (requiereOtraSolicitud) {
      for (const ad of solicitudesAdicionales) {
        if (ad.mostrandoInputMotivo && ad.nuevoMotivoInput.trim()) {
          nuevosMotivosPorGuardar.push(ad.nuevoMotivoInput.trim());
        }
      }
    }
    if (nuevosMotivosPorGuardar.length > 0) {
      setMotivosPersonalizados((prev) => {
        const next = [...prev];
        for (const nm of nuevosMotivosPorGuardar) {
          if (![...MOTIVOS_BASE_INT_EXT, ...next].some((m) => m.toLowerCase() === nm.toLowerCase())) {
            next.push(nm);
          }
        }
        return next;
      });
    }

    setIsSubmitting(true);
    const year = new Date().getFullYear();
    const ahora = Date.now();
    const correoManualLimpio = parsearListaCorreos(correoNotificacion).normalizado;
    const correoConfirmacionLimpio = normalizarCorreoIndividual(correoConfirmacion).correo;

    const productoUnico = productosSeleccionadosOrdenados[0];
    const solicitudesBorrador = [
      {
        producto: productoUnico,
        cantidad: Math.max(1, Math.floor(Number(productosCantidades[productoUnico]) || 1)),
        motivo: motivoFinal,
        fechaEntrega,
        horaEntrega,
      },
      ...(requiereOtraSolicitud
        ? solicitudesAdicionales.map((ad) => ({
            producto: ad.producto,
            cantidad: Math.max(1, Math.floor(Number(ad.cantidad) || 1)),
            motivo:
              ad.mostrandoInputMotivo && ad.nuevoMotivoInput.trim()
                ? ad.nuevoMotivoInput.trim()
                : ad.motivoSeleccionado.trim(),
            fechaEntrega: ad.fechaEntrega,
            horaEntrega: ad.horaEntrega,
          }))
        : []),
    ];

    const registrosAEnviar: SolicitudIntExt[] = solicitudesBorrador.map((item, idx) => {
      const destItem = resolverDestinatariosPorProductos(correosFijosConfig, [item.producto]);
      const notificadoItem =
        (correosFijosConfig?.soloFijos !== false && destItem.toTexto) ||
        correoManualLimpio ||
        correosFijosTexto ||
        'Registrada';
      return {
        id: `SIE-${year}-${String(siguienteNumeroId + idx).padStart(3, '0')}`,
        fechaSolicitud,
        codigo: sesion.codigo.trim(),
        nombre: sesion.nombre.trim(),
        sede: inferirSedePorProducto(item.producto),
        producto: item.producto,
        cantidad: item.cantidad,
        motivo: item.motivo,
        semana: item.fechaEntrega ? String(getISOWeekNumber(item.fechaEntrega)) : '',
        fechaEntrega: item.fechaEntrega,
        horaEntrega: item.horaEntrega,
        observacion: observacion.trim(),
        correoConfirmacion: correoConfirmacionLimpio,
        notificado: notificadoItem,
        estado: ESTADO_INICIAL_INT_EXT,
        creadoEn: ahora + idx,
      };
    });

    const correoDestino = tieneCorreosFijosActivos
      ? correosFijosTexto
      : correoManualLimpio;

    try {
      const res = await onGuardarSolicitudIntExt(registrosAEnviar, correoDestino);
      const guardadas =
        res.solicitudes && res.solicitudes.length > 0
          ? res.solicitudes
          : res.solicitud
          ? [res.solicitud]
          : [];
      if (res.success && guardadas.length > 0) {
        setSolicitudesExitosas(guardadas);
        setEmailResultado(res.emailNotification || null);
        setAvisoPendienteScript(!!res.pendingAppsScriptUpdate);
        limpiarFormulario();
        try {
          confetti({
            particleCount: 75,
            spread: 65,
            origin: { y: 0.6 },
            colors: ['#0a2958', '#E60000', '#ffffff', '#10b981'],
          });
        } catch {}
      } else {
        setErrores({ general: res.error || 'No se pudo registrar la solicitud en Solicitud Empresa.' });
      }
    } catch (err: any) {
      setErrores({ general: err.message || 'Error inesperado al registrar.' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const copiarIdsComprobante = () => {
    if (solicitudesExitosas.length > 0) {
      const idsTexto = solicitudesExitosas.map((s) => s.id).join(', ');
      navigator.clipboard.writeText(idsTexto);
      setCopiadoId(true);
      setTimeout(() => setCopiadoId(false), 2000);
    }
  };

  const semanasDisponiblesTabla = useMemo(() => {
    const set = new Set<number>();
    for (const s of solicitudesIntExt) {
      const num = obtenerNumSemanaIntExt(s);
      if (num > 0) set.add(num);
    }
    return Array.from(set).sort((a, b) => b - a);
  }, [solicitudesIntExt]);

  const productosDisponiblesTabla = useMemo(() => {
    const lista: string[] = [...PRODUCTOS_INT_EXT];
    const vistos = new Set(lista.map((p) => p.toLowerCase()));
    for (const s of solicitudesIntExt) {
      const prod = String(s.producto || '').trim();
      if (prod && !vistos.has(prod.toLowerCase())) {
        vistos.add(prod.toLowerCase());
        lista.push(prod);
      }
    }
    return lista;
  }, [solicitudesIntExt]);

  const toggleProductoFiltro = (prod: string) => {
    setProductosFiltro((prev) =>
      prev.includes(prod) ? prev.filter((p) => p !== prod) : [...prev, prod]
    );
  };

  const hayFiltrosTablaActivos =
    busquedaTabla.trim() !== '' || filtroSemana !== 'todas' || productosFiltro.length > 0;

  const limpiarFiltrosTabla = () => {
    setBusquedaTabla('');
    setFiltroSemana('todas');
    setProductosFiltro([]);
  };

  const solicitudesFiltradas = useMemo(() => {
    const q = busquedaTabla.trim().toLowerCase();
    return solicitudesIntExt.filter((s) => {
      const semNum = obtenerNumSemanaIntExt(s);
      const matchBusqueda =
        !q ||
        s.id.toLowerCase().includes(q) ||
        s.nombre.toLowerCase().includes(q) ||
        (s.sede || inferirSedePorProducto(s.producto)).toLowerCase().includes(q) ||
        s.codigo.toLowerCase().includes(q) ||
        s.producto.toLowerCase().includes(q) ||
        s.motivo.toLowerCase().includes(q) ||
        (s.horaEntrega || '').toLowerCase().includes(q) ||
        s.observacion.toLowerCase().includes(q) ||
        (s.correoConfirmacion || '').toLowerCase().includes(q) ||
        (semNum > 0 && `semana ${semNum}`.includes(q)) ||
        obtenerEstadoRealIntExt(s).toLowerCase().includes(q) ||
        obtenerNotificadoRealIntExt(s).toLowerCase().includes(q);

      const matchSemana = filtroSemana === 'todas' || String(semNum) === filtroSemana;

      const prodNorm = String(s.producto || '').trim().toLowerCase();
      const matchProducto =
        productosFiltro.length === 0 ||
        productosFiltro.some((p) => p.toLowerCase() === prodNorm);

      return matchBusqueda && matchSemana && matchProducto;
    });
  }, [solicitudesIntExt, busquedaTabla, filtroSemana, productosFiltro]);

  const totalRamosFiltrados = useMemo(
    () => solicitudesFiltradas.reduce((acc, s) => acc + (Number(s.cantidad) || 0), 0),
    [solicitudesFiltradas]
  );

  const exportarExcel = () => {
    const rows = solicitudesFiltradas.map((s) => ({
      Id: s.id,
      'Fecha Solicitud': s.fechaSolicitud,
      Código: s.codigo,
      Nombre: s.nombre,
      Sede: s.sede || inferirSedePorProducto(s.producto),
      Producto: s.producto,
      Cantidad: s.cantidad,
      Motivo: s.motivo,
      Semana: s.semana || (s.fechaEntrega ? String(getISOWeekNumber(s.fechaEntrega)) : ''),
      'Fecha Entrega': s.fechaEntrega,
      'Hora Entrega': s.horaEntrega || '',
      Observación: s.observacion,
      'Cantidad Aprobada': typeof s.cantidadAprobada === 'number' ? s.cantidadAprobada : '',
      Estado: obtenerEstadoRealIntExt(s),
      Notificado: obtenerNotificadoRealIntExt(s),
      'Correo de confirmación': s.correoConfirmacion || '',
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Solicitud Empresa');
    XLSX.writeFile(wb, `Solicitud_Empresa_${getTodayString()}.xlsx`);
  };

  const primeraExitosa = solicitudesExitosas[0];
  const totalExitosaRamos = solicitudesExitosas.reduce((sum, s) => sum + (Number(s.cantidad) || 0), 0);

  return (
    <div className="max-w-5xl mx-auto py-6 px-4 sm:px-6 space-y-6">
      {solicitudesExitosas.length > 0 && primeraExitosa && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 max-h-[90vh] overflow-y-auto">
            <div className="w-14 h-14 rounded-2xl bg-[#0a2958]/10 text-[#0a2958] flex items-center justify-center mx-auto mb-4 ring-8 ring-[#0a2958]/5">
              <CheckCircle2 className="w-8 h-8 text-[#0a2958]" />
            </div>
            <div className="text-center mb-4">
              <h3 className="text-xl font-extrabold text-[#0a2958] mb-1">¡Registro Exitoso!</h3>
              <p className="text-xs text-slate-600">
                {solicitudesExitosas.length > 1 ? (
                  <>
                    Se registraron <strong>{solicitudesExitosas.length} solicitudes</strong> por separado en{' '}
                    <strong>Solicitud Empresa</strong>.
                  </>
                ) : (
                  <>
                    La solicitud fue registrada en <strong>Solicitud Empresa</strong>.
                  </>
                )}
              </p>
              {avisoPendienteScript ? (
                <div className="mt-3 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px] text-left">
                  Se guardó en el respaldo del servidor. Para que escriba directamente en la pestaña{' '}
                  <strong>Solicitud Empresa</strong> de Google Sheets, el administrador debe actualizar la versión del código en{' '}
                  <strong>Administración → Google Drive</strong>.
                </div>
              ) : needsAppsScriptSheetUpdate ? (
                <div className="mt-3 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px] text-left">
                  El script publicado en Google Apps Script aún corresponde a la versión anterior. Para guardar directamente en{' '}
                  <strong>Solicitud Empresa</strong>, el administrador debe copiar el código actualizado desde{' '}
                  <strong>Administración → Google Drive</strong> e implementar una <strong>Nueva versión</strong>.
                </div>
              ) : null}

              {emailResultado?.requested && emailResultado.sent && (
                <div className="mt-3 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-[11px] text-left flex items-start gap-2">
                  <Mail className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <div>
                      <strong>Notificación enviada por correo:</strong> Se envió el detalle completo de la solicitud a{' '}
                      <span className="font-mono font-bold">{emailResultado.to}</span>
                      {emailResultado.cc ? (
                        <>
                          {' '}(CC Gerencia: <span className="font-mono font-bold">{emailResultado.cc}</span>)
                        </>
                      ) : null}
                      {emailResultado.senderEmail ? (
                        <>
                          {' '}desde <span className="font-mono font-semibold">{emailResultado.senderEmail}</span>
                        </>
                      ) : null}
                      .
                    </div>
                    <p className="text-[10px] text-emerald-800/90">
                      Si no aparece en la bandeja principal, revise <strong>Correo no deseado (Spam)</strong> o <strong>Otros</strong> (los correos corporativos pueden filtrar mensajes automáticos externos).
                    </p>
                  </div>
                </div>
              )}

              {emailResultado?.requested && !emailResultado.sent && (
                <div className="mt-3 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px] text-left flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div className="flex-1 space-y-2">
                    <div>
                      <strong>Notificación pendiente para {emailResultado.to}:</strong>{' '}
                      {emailResultado.error ||
                        'El administrador debe autorizar el permiso de envío de correos en Google Apps Script e implementar una Nueva versión.'}
                    </div>
                    <button
                      type="button"
                      disabled={reintentandoCorreo}
                      onClick={async () => {
                        if (!emailResultado.to || solicitudesExitosas.length === 0) return;
                        setReintentandoCorreo(true);
                        try {
                          const resRetry = await retryEmailIntExtApi(
                            solicitudesExitosas,
                            emailResultado.to
                          );
                          setEmailResultado(resRetry);
                        } finally {
                          setReintentandoCorreo(false);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-900 hover:bg-amber-950 text-white font-bold text-[11px] cursor-pointer disabled:opacity-60 transition"
                    >
                      <RefreshCw className={`w-3 h-3 ${reintentandoCorreo ? 'animate-spin' : ''}`} />
                      <span>{reintentandoCorreo ? 'Reintentando envío…' : 'Reintentar envío de correo'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="bg-slate-50 rounded-xl p-4 border border-slate-200 text-xs text-slate-700 space-y-2 mb-5">
              <div className="flex justify-between items-center pb-2 border-b border-slate-200 gap-2">
                <span className="text-slate-500">
                  {solicitudesExitosas.length > 1 ? 'Ids generados:' : 'Id:'}
                </span>
                <div className="flex items-center gap-1.5 font-mono font-bold text-[#0a2958] text-xs sm:text-sm flex-wrap justify-end">
                  <span>{solicitudesExitosas.map((s) => s.id).join(', ')}</span>
                  <button
                    type="button"
                    onClick={copiarIdsComprobante}
                    className="p-1 hover:bg-slate-200 rounded cursor-pointer"
                    title="Copiar Id(s)"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  {copiadoId && <span className="text-[10px] text-[#E60000] font-sans font-bold">¡Copiado!</span>}
                </div>
              </div>

              <div className="flex justify-between">
                <span className="text-slate-500">Fecha Solicitud:</span>
                <span className="font-semibold text-slate-900">{primeraExitosa.fechaSolicitud}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Registrado por:</span>
                <span className="font-bold text-slate-900">
                  {primeraExitosa.nombre} ({primeraExitosa.codigo})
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
                  <div className="flex justify-between">
                    <span className="text-slate-500">Hora Entrega:</span>
                    <span className="font-semibold font-mono text-[#0a2958]">
                      {primeraExitosa.horaEntrega || '—'}
                    </span>
                  </div>
                </>
              ) : (
                <div className="pt-1 pb-1">
                  <span className="text-slate-500 block mb-1.5 font-semibold">
                    Detalle por solicitud (guardadas por separado):
                  </span>
                  <div className="rounded-lg border border-slate-200 bg-white overflow-x-auto">
                    <table className="w-full text-[11px] text-left">
                      <thead className="bg-slate-100 text-slate-600 font-bold">
                        <tr>
                          <th className="py-1.5 px-2">Id</th>
                          <th className="py-1.5 px-2">Producto</th>
                          <th className="py-1.5 px-2">Motivo</th>
                          <th className="py-1.5 px-2">Entrega</th>
                          <th className="py-1.5 px-2">Hora</th>
                          <th className="py-1.5 px-2 text-right">Cant.</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {solicitudesExitosas.map((item) => (
                          <tr key={item.id}>
                            <td className="py-1.5 px-2 font-mono font-bold text-[#0a2958] whitespace-nowrap">{item.id}</td>
                            <td className="py-1.5 px-2 font-semibold text-slate-800 whitespace-nowrap">{item.producto}</td>
                            <td className="py-1.5 px-2 text-slate-700">{item.motivo}</td>
                            <td className="py-1.5 px-2 whitespace-nowrap text-slate-700">{item.fechaEntrega}</td>
                            <td className="py-1.5 px-2 font-mono whitespace-nowrap text-[#0a2958]">{item.horaEntrega || '—'}</td>
                            <td className="py-1.5 px-2 text-right font-mono tabular-nums font-bold text-[#0a2958]">
                              {item.cantidad}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot className="bg-slate-50 border-t border-slate-200 font-extrabold text-[#0a2958]">
                        <tr>
                          <td colSpan={5} className="py-1.5 px-2">
                            Total ramos ({solicitudesExitosas.length} solicitudes)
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

              <div className="flex justify-between items-center gap-3">
                <span className="text-slate-500 shrink-0">Estado:</span>
                <span className="font-extrabold text-amber-700 text-right">
                  {obtenerEstadoRealIntExt(primeraExitosa)}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-500 shrink-0">Notificado:</span>
                <span className="font-bold text-emerald-700 break-all text-right">
                  {obtenerNotificadoRealIntExt(primeraExitosa)}
                </span>
              </div>
              {primeraExitosa.correoConfirmacion && (
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500 shrink-0">Correo de confirmación:</span>
                  <span className="font-bold text-[#0a2958] break-all text-right">
                    {primeraExitosa.correoConfirmacion}
                  </span>
                </div>
              )}
              {primeraExitosa.observacion && (
                <div className="pt-2 border-t border-slate-200">
                  <span className="text-slate-500 block mb-0.5">Observación:</span>
                  <p className="text-slate-800 font-medium">{primeraExitosa.observacion}</p>
                </div>
              )}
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

      {/* Formulario principal SOLICITUD EMPRESA */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-gradient-to-r from-slate-50 to-white">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#0a2958]/10 flex items-center justify-center">
              <FilePlus2 className="w-5 h-5 text-[#E60000]" />
            </div>
            <h2 className="text-base font-extrabold text-[#0a2958] uppercase tracking-wide">
              SOLICITUD EMPRESA
            </h2>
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

        {!sheetsSupported ? (
          <div className="mx-6 mt-5 p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              La hoja <strong>Solicitud Empresa</strong> aún no responde desde el webhook activo de Apps Script. Para sincronizar en tiempo real con Google Sheets, el administrador debe copiar el código actualizado desde <strong>Administración → Google Drive</strong> e implementar una <strong>Nueva versión</strong>.
            </div>
          </div>
        ) : needsAppsScriptSheetUpdate ? (
          <div className="mx-6 mt-5 p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              El webhook actual de Google Apps Script aún no está actualizado para usar la pestaña <strong>Solicitud Empresa</strong>{intExtSheetActual ? ` (apuntando actualmente a ${intExtSheetActual})` : ''}. Para que los registros se guarden correctamente, el administrador debe copiar el código ajustado desde <em>Administración → Google Drive → Copiar código</em> e implementar una <strong>Nueva versión</strong> en Google Sheets.
            </div>
          </div>
        ) : !emailSupported ? (
          <div className="mx-6 mt-5 p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2.5">
            <Mail className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              Para activar el <strong>envío automático de notificaciones por correo electrónico</strong> desde Google Sheets, el administrador debe copiar el código actualizado desde <em>Administración → Google Drive → Copiar código</em>, implementar una <strong>Nueva versión</strong> y autorizar el permiso de envío de correos.
            </div>
          </div>
        ) : null}

        {errores.general && (
          <div className="mx-6 mt-5 p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-3">
            <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
            <span>{errores.general}</span>
          </div>
        )}

        {!formularioHabilitado ? (
          <div className="p-6">
            <div className="p-5 sm:p-6 rounded-2xl border border-rose-200 bg-rose-50/80 flex flex-col sm:flex-row items-start gap-4">
              <div className="w-11 h-11 rounded-xl bg-[#E60000]/10 text-[#E60000] flex items-center justify-center shrink-0">
                <Lock className="w-6 h-6" />
              </div>
              <div className="space-y-1.5">
                <h3 className="text-sm font-extrabold text-[#0a2958]">
                  Formulario deshabilitado ({ventanaEmpresa.nombreDia})
                </h3>
                <p className="text-xs text-rose-800 font-medium">
                  {ventanaEmpresa.mensajeCerrado} Puede consultar las solicitudes registradas en la tabla inferior.
                </p>
              </div>
            </div>
          </div>
        ) : (
        <form onSubmit={handleSubmit} className="p-6 space-y-6">
          {!ventanaEmpresa.abierto && (esAdminSistema || esUsuarioPrueba1234) && (
            <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-[#0a2958] text-xs flex items-center gap-2.5">
              <Sparkles className="w-4 h-4 text-[#0a2958] shrink-0" />
              <p className="font-bold">
                {esAdminSistema
                  ? `Acceso de administrador (${ventanaEmpresa.nombreDia}): este formulario está habilitado todos los días para su perfil.`
                  : `Acceso habilitado (${ventanaEmpresa.nombreDia}): este formulario está activo todos los días para el usuario 1234.`}
              </p>
            </div>
          )}

          {/* 1. PRODUCTO Y CANTIDAD */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#0a2958]" />
                <h3 className="text-sm font-extrabold text-[#0a2958] uppercase tracking-wider">
                  1. PRODUCTO Y CANTIDAD
                </h3>
              </div>
              {productosSeleccionadosOrdenados.length > 0 && (
                <span className="text-[11px] font-bold text-[#0a2958] bg-[#0a2958]/10 px-2.5 py-1 rounded-lg">
                  {totalSolicitudesAEnviar}{' '}
                  {totalSolicitudesAEnviar === 1 ? 'solicitud' : 'solicitudes'} · Total:{' '}
                  <strong className="font-mono tabular-nums">
                    {totalRamosSeleccionados} ramos
                  </strong>
                </span>
              )}
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-2">
                Producto <span className="text-[#E60000]">*</span>{' '}
                <span className="text-[11px] font-normal text-slate-500">
                  (Seleccione un producto)
                </span>
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-start">
                {/* Tarjeta Rosa con subopción Bouquet */}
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
                          {ROSA_OPCIONES_INT_EXT.map((subOpc) => {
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
                          htmlFor={`cantidad-${rosaOpcionSeleccionada}`}
                          className="block text-[11px] font-bold text-slate-600 mb-1"
                        >
                          Cantidad ({rosaOpcionSeleccionada}) <span className="text-[#E60000]">*</span>
                        </label>
                        <input
                          id={`cantidad-${rosaOpcionSeleccionada}`}
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          value={productosCantidades[rosaOpcionSeleccionada] ?? ''}
                          onChange={(e) =>
                            cambiarCantidadProducto(
                              rosaOpcionSeleccionada,
                              e.target.value.replace(/\D/g, '')
                            )
                          }
                          placeholder="Ej: 1"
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
                {PRODUCTOS_RESTO_INT_EXT.map((prod) => {
                  const activo = Object.prototype.hasOwnProperty.call(
                    productosCantidades,
                    prod
                  );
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
                          <label
                            htmlFor={`cantidad-${prod}`}
                            className="block text-[11px] font-bold text-slate-600 mb-1"
                          >
                            Cantidad <span className="text-[#E60000]">*</span>
                          </label>
                          <input
                            id={`cantidad-${prod}`}
                            type="text"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            value={cantValor}
                            onChange={(e) =>
                              cambiarCantidadProducto(prod, e.target.value.replace(/\D/g, ''))
                            }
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
          </div>

          {/* 2. Motivo, Entrega y Observación */}
          <div className="space-y-4">
            <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
              <Calendar className="w-4 h-4 text-[#0a2958]" />
              <h3 className="text-sm font-extrabold text-[#0a2958] uppercase tracking-wider">
                2. Motivo, Entrega y Observación
              </h3>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
              <div>
                <label
                  htmlFor="select-motivo-especiales"
                  className="block text-xs font-bold text-slate-700 mb-1.5"
                >
                  Motivo <span className="text-[#E60000]">*</span>
                </label>
                <div className="flex items-center gap-2">
                  <div className="relative flex-1 min-w-0">
                    <select
                      id="select-motivo-especiales"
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
                  <div className="flex items-center gap-2 mt-2">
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
                  htmlFor="fecha-entrega-especiales"
                  className="block text-xs font-bold text-slate-700 mb-1.5"
                >
                  Fecha Entrega <span className="text-[#E60000]">*</span>
                </label>
                <input
                  id="fecha-entrega-especiales"
                  type="date"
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
                    errores.fechaEntrega ? 'border-rose-400 bg-rose-50/40' : 'border-slate-300 focus:border-[#0a2958]'
                  }`}
                />
                {errores.fechaEntrega && (
                  <p className="text-[11px] text-[#E60000] font-semibold mt-1">{errores.fechaEntrega}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="hora-entrega-especiales"
                  className="block text-xs font-bold text-slate-700 mb-1.5"
                >
                  Hora Entrega <span className="text-[#E60000]">*</span>
                </label>
                <input
                  id="hora-entrega-especiales"
                  type="time"
                  value={horaEntrega}
                  onChange={(e) => {
                    setHoraEntrega(e.target.value);
                    setErrores((prev) => {
                      const next = { ...prev };
                      delete next.horaEntrega;
                      return next;
                    });
                  }}
                  className={`w-full px-3.5 py-2.5 text-xs rounded-xl border font-semibold outline-hidden ${
                    errores.horaEntrega ? 'border-rose-400 bg-rose-50/40' : 'border-slate-300 focus:border-[#0a2958]'
                  }`}
                />
                {errores.horaEntrega && (
                  <p className="text-[11px] text-[#E60000] font-semibold mt-1">{errores.horaEntrega}</p>
                )}
              </div>
            </div>

            {/* Adición: ¿Requiere otra solicitud? */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h4 className="text-xs font-extrabold text-[#0a2958]">
                    ¿Requiere otra solicitud?
                  </h4>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    Si necesita solicitar flor para otros motivos, fechas, horas o cantidades, agréguelas aquí y se guardarán por separado.
                  </p>
                </div>
                <div className="inline-flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={desactivarOtraSolicitud}
                    aria-pressed={!requiereOtraSolicitud}
                    className={`px-3.5 py-1.5 rounded-lg border text-xs font-bold transition cursor-pointer ${
                      !requiereOtraSolicitud
                        ? 'bg-[#0a2958] text-white border-[#0a2958]'
                        : 'bg-white text-slate-700 border-slate-300 hover:border-[#0a2958]/40'
                    }`}
                  >
                    No
                  </button>
                  <button
                    type="button"
                    onClick={activarOtraSolicitud}
                    aria-pressed={requiereOtraSolicitud}
                    className={`px-3.5 py-1.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
                      requiereOtraSolicitud
                        ? 'bg-[#0a2958] text-white border-[#0a2958]'
                        : 'bg-white text-[#0a2958] border-[#0a2958]/40 hover:bg-[#0a2958]/5'
                    }`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Sí, agregar otra solicitud</span>
                  </button>
                </div>
              </div>

              {requiereOtraSolicitud && (
                <div className="space-y-3 pt-2 border-t border-slate-200/80">
                  {solicitudesAdicionales.map((ad, idx) => {
                    const errProd = errores[`ad_${ad.uid}_producto`];
                    const errCant = errores[`ad_${ad.uid}_cantidad`];
                    const errMot = errores[`ad_${ad.uid}_motivo`];
                    const errFecha = errores[`ad_${ad.uid}_fechaEntrega`];
                    const errHora = errores[`ad_${ad.uid}_horaEntrega`];
                    return (
                      <div
                        key={ad.uid}
                        className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 shadow-xs"
                      >
                        <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                          <span className="text-xs font-extrabold text-[#0a2958]">
                            Solicitud adicional #{idx + 1}
                          </span>
                          <button
                            type="button"
                            onClick={() => eliminarFilaSolicitudAdicional(ad.uid)}
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-700 hover:text-rose-900 hover:bg-rose-50 px-2.5 py-1 rounded-lg transition cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Quitar</span>
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-start">
                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">
                              Producto <span className="text-[#E60000]">*</span>
                            </label>
                            <div className="relative">
                              <select
                                value={ad.producto}
                                onChange={(e) =>
                                  actualizarCampoAdicional(ad.uid, 'producto', e.target.value)
                                }
                                className={`w-full appearance-none pl-3 pr-8 py-2 text-xs rounded-xl border font-bold bg-white outline-hidden cursor-pointer ${
                                  errProd
                                    ? 'border-rose-400 bg-rose-50/40 text-slate-900'
                                    : 'border-slate-300 focus:border-[#0a2958] text-slate-800'
                                }`}
                              >
                                <option value="">Seleccione producto…</option>
                                {PRODUCTOS_INT_EXT.map((prod) => (
                                  <option key={prod} value={prod}>
                                    {prod === 'Bouquet' ? 'Rosa — Bouquet' : prod}
                                  </option>
                                ))}
                              </select>
                              <ChevronDown className="w-3.5 h-3.5 text-slate-500 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                            </div>
                            {errProd && (
                              <p className="text-[10px] text-[#E60000] font-semibold mt-1">{errProd}</p>
                            )}
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">
                              Cantidad <span className="text-[#E60000]">*</span>
                            </label>
                            <input
                              type="text"
                              inputMode="numeric"
                              pattern="[0-9]*"
                              value={ad.cantidad}
                              onChange={(e) =>
                                actualizarCampoAdicional(
                                  ad.uid,
                                  'cantidad',
                                  e.target.value.replace(/\D/g, '')
                                )
                              }
                              placeholder="Ej: 10"
                              className={`w-full px-3 py-2 text-xs rounded-xl border font-mono font-bold text-[#0a2958] bg-white outline-hidden ${
                                errCant
                                  ? 'border-rose-400 bg-rose-50/40'
                                  : 'border-slate-300 focus:border-[#0a2958]'
                              }`}
                            />
                            {errCant && (
                              <p className="text-[10px] text-[#E60000] font-semibold mt-1">{errCant}</p>
                            )}
                          </div>

                          <div className="lg:col-span-1">
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">
                              Motivo <span className="text-[#E60000]">*</span>
                            </label>
                            <div className="flex items-center gap-1.5">
                              <div className="relative flex-1 min-w-0">
                                <select
                                  value={
                                    ad.mostrandoInputMotivo ? '__AGREGAR__' : ad.motivoSeleccionado
                                  }
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    if (val === '__AGREGAR__') {
                                      actualizarCampoAdicional(ad.uid, 'mostrandoInputMotivo', true);
                                    } else {
                                      setSolicitudesAdicionales((prev) =>
                                        prev.map((item) =>
                                          item.uid === ad.uid
                                            ? {
                                                ...item,
                                                motivoSeleccionado: val,
                                                mostrandoInputMotivo: false,
                                              }
                                            : item
                                        )
                                      );
                                      setErrores((prev) => {
                                        const next = { ...prev };
                                        delete next[`ad_${ad.uid}_motivo`];
                                        return next;
                                      });
                                    }
                                  }}
                                  className={`w-full appearance-none pl-3 pr-7 py-2 text-xs rounded-xl border font-bold bg-white outline-hidden cursor-pointer truncate ${
                                    errMot
                                      ? 'border-rose-400 bg-rose-50/40 text-slate-900'
                                      : 'border-slate-300 focus:border-[#0a2958] text-slate-800'
                                  }`}
                                >
                                  <option value="">Seleccione motivo…</option>
                                  {opcionesMotivoVisibles.map((mot) => (
                                    <option key={mot} value={mot}>
                                      {mot}
                                    </option>
                                  ))}
                                  <option value="__AGREGAR__">+ Agregar otro…</option>
                                </select>
                                <ChevronDown className="w-3.5 h-3.5 text-slate-500 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  actualizarCampoAdicional(
                                    ad.uid,
                                    'mostrandoInputMotivo',
                                    !ad.mostrandoInputMotivo
                                  )
                                }
                                title="Agregar otro motivo"
                                className={`p-2 rounded-xl border transition cursor-pointer shrink-0 ${
                                  ad.mostrandoInputMotivo
                                    ? 'bg-[#E60000]/10 text-[#E60000] border-[#E60000]/40'
                                    : 'bg-slate-50 text-slate-700 border-slate-300 hover:border-[#0a2958]'
                                }`}
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            {ad.mostrandoInputMotivo && (
                              <div className="flex items-center gap-1.5 mt-1.5">
                                <input
                                  type="text"
                                  value={ad.nuevoMotivoInput}
                                  onChange={(e) =>
                                    actualizarCampoAdicional(
                                      ad.uid,
                                      'nuevoMotivoInput',
                                      e.target.value
                                    )
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      handleAgregarMotivoAdicional(ad.uid, ad.nuevoMotivoInput);
                                    }
                                  }}
                                  placeholder="Nuevo motivo…"
                                  className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 focus:border-[#0a2958] outline-hidden font-medium"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleAgregarMotivoAdicional(ad.uid, ad.nuevoMotivoInput)
                                  }
                                  className="px-2.5 py-1.5 rounded-lg bg-[#0a2958] text-white text-[11px] font-bold hover:bg-[#0d346e] cursor-pointer shrink-0"
                                >
                                  OK
                                </button>
                              </div>
                            )}
                            {errMot && (
                              <p className="text-[10px] text-[#E60000] font-semibold mt-1">{errMot}</p>
                            )}
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">
                              Fecha Entrega <span className="text-[#E60000]">*</span>
                            </label>
                            <input
                              type="date"
                              value={ad.fechaEntrega}
                              onChange={(e) =>
                                actualizarCampoAdicional(ad.uid, 'fechaEntrega', e.target.value)
                              }
                              className={`w-full px-2.5 py-2 text-xs rounded-xl border font-semibold outline-hidden ${
                                errFecha
                                  ? 'border-rose-400 bg-rose-50/40'
                                  : 'border-slate-300 focus:border-[#0a2958]'
                              }`}
                            />
                            {errFecha && (
                              <p className="text-[10px] text-[#E60000] font-semibold mt-1">{errFecha}</p>
                            )}
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">
                              Hora Entrega <span className="text-[#E60000]">*</span>
                            </label>
                            <input
                              type="time"
                              value={ad.horaEntrega}
                              onChange={(e) =>
                                actualizarCampoAdicional(ad.uid, 'horaEntrega', e.target.value)
                              }
                              className={`w-full px-2.5 py-2 text-xs rounded-xl border font-semibold outline-hidden ${
                                errHora
                                  ? 'border-rose-400 bg-rose-50/40'
                                  : 'border-slate-300 focus:border-[#0a2958]'
                              }`}
                            />
                            {errHora && (
                              <p className="text-[10px] text-[#E60000] font-semibold mt-1">{errHora}</p>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}

                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={agregarFilaSolicitudAdicional}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#0a2958]/30 bg-white hover:bg-[#0a2958]/5 text-[#0a2958] text-xs font-bold transition cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Agregar otra solicitud</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
              <div>
                <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700 mb-1.5">
                  <Mail className="w-3.5 h-3.5 text-[#0a2958]" />
                  <span>Notificar al correo electrónico</span>
                  {!tieneCorreosFijosActivos && <span className="text-[#E60000]">*</span>}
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
                  todosProductosSeleccionados.length === 0 &&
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
                      id="correo-notificacion-especiales"
                      type="text"
                      inputMode="email"
                      autoComplete="email"
                      value={correoNotificacion}
                      onChange={(e) => {
                        setCorreoNotificacion(e.target.value);
                        setErrores((prev) => {
                          const next = { ...prev };
                          delete next.correoNotificacion;
                          return next;
                        });
                      }}
                      placeholder="Ej. correo1@mg-consultores.com, correo2@mg-consultores.com"
                      className={`w-full px-3.5 py-2.5 text-xs rounded-xl border font-semibold outline-hidden ${
                        errores.correoNotificacion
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
                      Puede ingresar uno o varios correos separados por coma (<code className="font-mono font-bold text-slate-700">,</code>). Todos recibirán el detalle completo y quedarán registrados en la columna <strong>Notificado</strong>.
                    </p>
                    {errores.correoNotificacion && (
                      <p className="text-[11px] text-[#E60000] font-semibold mt-1">{errores.correoNotificacion}</p>
                    )}
                  </>
                )}
              </div>

              <div>
                <label
                  htmlFor="int-ext-estado"
                  className="flex items-center gap-1.5 text-xs font-bold text-slate-700 mb-1.5"
                >
                  <Clock className="w-3.5 h-3.5 text-amber-600" />
                  <span>Estado</span>
                </label>
                <input
                  id="int-ext-estado"
                  type="text"
                  value={ESTADO_INICIAL_INT_EXT}
                  readOnly
                  tabIndex={-1}
                  className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-amber-200 bg-amber-50/70 font-extrabold text-amber-800 outline-hidden"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Toda solicitud registrada inicia en estado <strong>{ESTADO_INICIAL_INT_EXT}</strong>.
                </p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-1.5">
                <MessageSquare className="w-3.5 h-3.5 text-slate-400" />
                <span>Observación</span>
              </label>
              <textarea
                rows={2}
                value={observacion}
                onChange={(e) => setObservacion(e.target.value)}
                placeholder="Escriba observaciones o detalles adicionales…"
                className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-slate-300 focus:border-[#0a2958] outline-hidden font-medium resize-y"
              />
            </div>

            <div>
              <label
                htmlFor="int-ext-correo-confirmacion"
                className="flex items-center gap-1.5 text-xs font-bold text-slate-700 mb-1.5"
              >
                <Mail className="w-3.5 h-3.5 text-[#0a2958]" />
                <span>Correo de confirmación</span>
                <span className="text-[#E60000]">*</span>
              </label>
              <input
                id="int-ext-correo-confirmacion"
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
          </div>

          <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="text-xs text-slate-500">
              Campos con <span className="text-[#E60000] font-bold">*</span> son obligatorios.
            </div>
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full sm:w-auto px-8 py-3 rounded-xl bg-[#0a2958] hover:bg-[#0d346e] text-white text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 shadow-md transition cursor-pointer disabled:opacity-60"
            >
              {isSubmitting ? (
                <>
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  <span>Registrando…</span>
                </>
              ) : (
                <>
                  <Send className="w-4 h-4 text-[#E60000]" />
                  <span>Registrar Solicitud Empresa</span>
                </>
              )}
            </button>
          </div>
        </form>
        )}
      </div>

      {/* Historial de registros en hoja Solicitud Empresa */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm">
        <div className="px-6 py-4 border-b border-slate-100 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-extrabold text-[#0a2958]">
                Registros en Solicitud Empresa ({solicitudesFiltradas.length})
              </h3>
              <p className="text-xs text-slate-500">
                Mostrando <strong className="text-slate-700">{solicitudesFiltradas.length}</strong> de{' '}
                <strong className="text-slate-700">{solicitudesIntExt.length}</strong> registros · Total:{' '}
                <strong className="font-mono tabular-nums text-[#0a2958]">{totalRamosFiltrados} ramos</strong>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {onRecargarIntExt && (
                <button
                  type="button"
                  disabled={recargandoTabla}
                  onClick={async () => {
                    setRecargandoTabla(true);
                    try {
                      await onRecargarIntExt();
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

          {/* Barra de filtros: Buscar, Semana y Producto */}
          <div className="flex flex-col md:flex-row md:items-center gap-2.5 pt-2 border-t border-slate-100">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={busquedaTabla}
                onChange={(e) => setBusquedaTabla(e.target.value)}
                placeholder="Buscar por ID, nombre, sede, producto, motivo o correo…"
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 focus:border-[#0a2958] outline-hidden font-medium"
              />
            </div>

            <div className="flex items-center gap-2">
              <label
                htmlFor="filtro-semana-especiales"
                className="text-xs font-bold text-slate-500 shrink-0"
              >
                Semana:
              </label>
              <select
                id="filtro-semana-especiales"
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
        </div>

        <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50 sticky top-0 z-10 border-b border-slate-200 text-[11px] uppercase text-slate-600 font-bold">
              <tr>
                <th className="py-2.5 px-3">Id</th>
                <th className="py-2.5 px-3">Fecha Solicitud</th>
                <th className="py-2.5 px-3">Código</th>
                <th className="py-2.5 px-3">Nombre</th>
                <th className="py-2.5 px-3">Producto</th>
                <th className="py-2.5 px-3 text-right">Cantidad</th>
                <th className="py-2.5 px-3">Motivo</th>
                <th className="py-2.5 px-3">Semana</th>
                <th className="py-2.5 px-3">Fecha Entrega</th>
                <th className="py-2.5 px-3">Hora Entrega</th>
                <th className="py-2.5 px-3">Observación</th>
                <th className="py-2.5 px-3 text-right">Cantidad Aprobada</th>
                <th className="py-2.5 px-3">Estado</th>
                <th className="py-2.5 px-3">Notificado</th>
                <th className="py-2.5 px-3">Correo de confirmación</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {solicitudesFiltradas.length === 0 ? (
                <tr>
                  <td colSpan={15} className="py-8 text-center text-slate-400">
                    {solicitudesIntExt.length === 0
                      ? 'No hay registros en Solicitud Empresa todavía.'
                      : 'No hay registros que coincidan con los filtros seleccionados.'}
                  </td>
                </tr>
              ) : (
                solicitudesFiltradas.map((s, idx) => {
                  const estadoMostrar = obtenerEstadoRealIntExt(s);
                  const notificadoMostrar = obtenerNotificadoRealIntExt(s);
                  return (
                    <tr key={`${s.id}-${s.codigo}-${idx}`} className="hover:bg-slate-50/80">
                      <td className="py-2.5 px-3 font-mono font-bold text-[#0a2958] whitespace-nowrap">{s.id}</td>
                      <td className="py-2.5 px-3 whitespace-nowrap">{s.fechaSolicitud}</td>
                      <td className="py-2.5 px-3 font-mono">{s.codigo}</td>
                      <td className="py-2.5 px-3 font-semibold text-slate-800">{s.nombre}</td>
                      <td className="py-2.5 px-3 font-semibold">{s.producto}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-[#0a2958]">{s.cantidad}</td>
                      <td className="py-2.5 px-3">{s.motivo}</td>
                      <td className="py-2.5 px-3 font-bold text-[#E60000]">
                        {s.semana || (s.fechaEntrega ? String(getISOWeekNumber(s.fechaEntrega)) : '—')}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">{s.fechaEntrega}</td>
                      <td className="py-2.5 px-3 font-mono whitespace-nowrap">{s.horaEntrega || '—'}</td>
                      <td className="py-2.5 px-3 max-w-xs truncate" title={s.observacion}>
                        {s.observacion || '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-[#0a2958]">
                        {typeof s.cantidadAprobada === 'number' ? s.cantidadAprobada : '—'}
                      </td>
                      <td
                        className={`py-2.5 px-3 whitespace-nowrap font-bold ${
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
                      <td
                        className="py-2.5 px-3 font-semibold text-emerald-700 max-w-[220px] truncate"
                        title={notificadoMostrar}
                      >
                        {notificadoMostrar}
                      </td>
                      <td className="py-2.5 px-3 font-medium text-[#0a2958] max-w-[200px] truncate" title={s.correoConfirmacion || ''}>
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
    </div>
  );
};
