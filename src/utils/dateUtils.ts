/**
 * Utilidades de fecha para el sistema de Solicitud de Flor de Obsequio
 */

export const formatDateSpanish = (dateString: string): string => {
  if (!dateString) return '';
  try {
    const [year, month, day] = dateString.split('-').map(Number);
    const date = new Date(year, month - 1, day);
    return date.toLocaleDateString('es-ES', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  } catch {
    return dateString;
  }
};

export const formatShortDate = (dateString: string): string => {
  if (!dateString) return '';
  try {
    const [year, month, day] = dateString.split('-').map(Number);
    const date = new Date(year, month - 1, day);
    return date.toLocaleDateString('es-ES', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return dateString;
  }
};

export const getISOWeekNumber = (dateString: string): number => {
  if (!dateString) return 1;
  try {
    const [year, month, day] = dateString.split('-').map(Number);
    // Calendario laboral Domingo a Sábado: desplazar +1 día alinea Dom–Sáb con Lun–Dom ISO
    // Ej. 2026-12-06 (Dom) a 2026-12-12 (Sáb) → Semana 50
    const date = new Date(Date.UTC(year, month - 1, day));
    date.setUTCDate(date.getUTCDate() + 1);
    date.setUTCDate(date.getUTCDate() + 4 - (date.getUTCDay() || 7));
    const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
    const weekNo = Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
    return weekNo;
  } catch {
    return 1;
  }
};

export const getWeekLabel = (dateString: string): string => {
  const week = getISOWeekNumber(dateString);
  return `Semana ${week}`;
};

export const getTodayString = (): string => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

/** Viernes de la misma semana laboral (domingo–sábado) a partir de una fecha. */
export const getFridayOfSameWeek = (fromDate?: Date): Date => {
  const d = fromDate ? new Date(fromDate) : new Date();
  d.setHours(0, 0, 0, 0);
  const day = d.getDay(); // 0=dom … 5=vie … 6=sáb
  // Llevar al domingo de esa semana (Dom–Sáb) y sumar 5 → viernes
  const sunday = new Date(d);
  sunday.setDate(d.getDate() - day);
  const friday = new Date(sunday);
  friday.setDate(sunday.getDate() + 5);
  friday.setHours(0, 0, 0, 0);
  return friday;
};

export const toDateString = (d: Date): string => {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const addDaysToDateString = (dateString: string, days: number): string => {
  const [year, month, day] = String(dateString || '').split('-').map(Number);
  if (!year || !month || !day) return getTodayString();
  const d = new Date(year, month - 1, day);
  d.setDate(d.getDate() + days);
  return toDateString(d);
};

/**
 * El formulario solo se habilita los dos primeros días hábiles de la semana (lunes y martes).
 * La entrega es el viernes de esa misma semana.
 */
export interface VentanaSolicitud {
  abierto: boolean;
  diaSemana: number; // 0=dom … 6=sáb
  nombreDia: string;
  fechaEntrega: string; // YYYY-MM-DD viernes de la semana
  labelEntrega: string;
  mensajeCerrado: string;
}

export const getVentanaSolicitud = (now = new Date()): VentanaSolicitud => {
  const day = now.getDay();
  const nombres = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  const friday = getFridayOfSameWeek(now);
  // En semana Domingo–Sábado, el sábado (6) ya pasó el viernes de esa semana → siguiente viernes
  if (day === 6) {
    friday.setDate(friday.getDate() + 7);
  }
  const fechaEntrega = toDateString(friday);
  const labelEntrega = friday.toLocaleDateString('es-ES', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  // Lunes (1) y martes (2)
  const abierto = day === 1 || day === 2;

  let mensajeCerrado = '';
  if (!abierto) {
    if (day === 0 || day === 6) {
      mensajeCerrado =
        'El formulario solo está habilitado los lunes y martes. Vuelva el próximo lunes para solicitar el obsequio.';
    } else {
      mensajeCerrado =
        'El formulario solo está habilitado los dos primeros días hábiles (lunes y martes). La ventana de solicitud ya cerró.';
    }
  }

  return {
    abierto,
    diaSemana: day,
    nombreDia: nombres[day],
    fechaEntrega,
    labelEntrega: `Viernes, ${labelEntrega}`,
    mensajeCerrado,
  };
};

export interface VentanaEspecialesEmpresa {
  abierto: boolean;
  diaSemana: number; // 0=dom … 6=sáb
  nombreDia: string;
  mensajeNota: string;
  mensajeCerrado: string;
}

/**
 * Especiales Empresa: habilitado de lunes a jueves; deshabilitado viernes, sábado y domingo.
 */
export const getVentanaEspecialesEmpresa = (
  now = new Date()
): VentanaEspecialesEmpresa => {
  const day = now.getDay();
  const nombres = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  const abierto = day >= 1 && day <= 4; // Lunes (1) a Jueves (4)
  const mensajeNota = '';
  const mensajeCerrado = abierto
    ? ''
    : 'Este formulario se encuentra deshabilitado los días viernes, sábado y domingo.';

  return {
    abierto,
    diaSemana: day,
    nombreDia: nombres[day],
    mensajeNota,
    mensajeCerrado,
  };
};

// Compatibilidad con código existente
export const getNextFriday = (fromDate?: Date): Date => getFridayOfSameWeek(fromDate);

export const getUpcomingFridays = (count = 6): Array<{ dateString: string; label: string; isNext: boolean }> => {
  const fridays: Array<{ dateString: string; label: string; isNext: boolean }> = [];
  let currentFriday = getFridayOfSameWeek();
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  // Si ya pasó el viernes de esta semana, empezar en el siguiente
  if (currentFriday.getTime() < today.getTime()) {
    currentFriday = new Date(currentFriday.getTime() + 7 * 24 * 60 * 60 * 1000);
  }

  for (let i = 0; i < count; i++) {
    const dateString = toDateString(currentFriday);
    const label = currentFriday.toLocaleDateString('es-ES', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
    fridays.push({
      dateString,
      label: `Viernes, ${label}`,
      isNext: i === 0,
    });
    currentFriday = new Date(currentFriday.getTime() + 7 * 24 * 60 * 60 * 1000);
  }
  return fridays;
};

export const daysDifference = (dateStringA: string, dateStringB: string): number => {
  const [y1, m1, d1] = dateStringA.split('-').map(Number);
  const [y2, m2, d2] = dateStringB.split('-').map(Number);
  const dateA = new Date(y1, m1 - 1, d1);
  const dateB = new Date(y2, m2 - 1, d2);
  const diffTime = Math.abs(dateB.getTime() - dateA.getTime());
  return Math.floor(diffTime / (1000 * 60 * 60 * 24));
};

export interface Regla15DiasResultado {
  puedeSolicitar: boolean;
  diasTranscurridos: number;
  diasFaltantes: number;
  ultimaFecha?: string;
  fechaProximaPermitida?: string;
}

export const verificarRegla15Dias = (
  historialSolicitudesTrabajador: Array<{ fecha: string }>,
  fechaActual = getTodayString()
): Regla15DiasResultado => {
  if (!historialSolicitudesTrabajador || historialSolicitudesTrabajador.length === 0) {
    return {
      puedeSolicitar: true,
      diasTranscurridos: 999,
      diasFaltantes: 0,
    };
  }

  const ordenadas = [...historialSolicitudesTrabajador].sort((a, b) => b.fecha.localeCompare(a.fecha));
  const ultima = ordenadas[0];
  const dias = daysDifference(ultima.fecha, fechaActual);

  if (dias < 15) {
    const diasFaltantes = 15 - dias;
    const [y, m, d] = ultima.fecha.split('-').map(Number);
    const fechaUltimaDate = new Date(y, m - 1, d);
    const fechaPermitidaDate = new Date(fechaUltimaDate.getTime() + 15 * 24 * 60 * 60 * 1000);
    const py = fechaPermitidaDate.getFullYear();
    const pm = String(fechaPermitidaDate.getMonth() + 1).padStart(2, '0');
    const pd = String(fechaPermitidaDate.getDate()).padStart(2, '0');
    return {
      puedeSolicitar: false,
      diasTranscurridos: dias,
      diasFaltantes,
      ultimaFecha: ultima.fecha,
      fechaProximaPermitida: `${py}-${pm}-${pd}`,
    };
  }

  return {
    puedeSolicitar: true,
    diasTranscurridos: dias,
    diasFaltantes: 0,
    ultimaFecha: ultima.fecha,
  };
};

export const MENSAJE_POLITICA_NO_RECLAMO_MES =
  'De acuerdo a la política de obsequio de flor, el trabajador que no reclame el ramo en la fecha correspondiente no podrá solicitar otro ramo durante el mismo mes';

export const normalizarReclamoRamo = (valor?: string | null): 'Si' | 'No' => {
  const norm = String(valor || '').trim().toUpperCase();
  if (norm === 'NO') return 'No';
  return 'Si';
};

export const extraerMesClaveFecha = (valor?: string | null): string => {
  const txt = String(valor || '').trim();
  if (!txt) return '';
  const iso = txt.match(/^(\d{4})[-/](\d{1,2})/);
  if (iso) {
    return `${iso[1]}-${String(Number(iso[2])).padStart(2, '0')}`;
  }
  const latam = txt.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (latam) {
    return `${latam[3]}-${String(Number(latam[2])).padStart(2, '0')}`;
  }
  return '';
};

export interface ReglaNoReclamoMesResultado {
  bloqueado: boolean;
  mesClave: string;
  mesNombre: string;
  solicitudIncumplidaId?: string;
  fechaIncumplida?: string;
}

export const verificarReglaNoReclamoMes = (
  historialSolicitudesTrabajador: Array<{
    id?: string;
    fecha?: string;
    fechaEntrega?: string;
    estado?: string;
    reclamoRamo?: string;
  }>,
  fechaActual = getTodayString(),
  fechaEntregaSolicitada?: string
): ReglaNoReclamoMesResultado => {
  const mesActual = extraerMesClaveFecha(fechaActual) || String(fechaActual || getTodayString()).slice(0, 7);
  const mesEntregaObj = extraerMesClaveFecha(fechaEntregaSolicitada);
  const mesesEvaluar = new Set([mesActual, mesEntregaObj].filter(Boolean));
  let mesNombre = mesActual;
  try {
    const [y, m] = mesActual.split('-').map(Number);
    if (y && m) {
      mesNombre = new Date(y, m - 1, 1).toLocaleDateString('es-ES', {
        month: 'long',
        year: 'numeric',
      });
    }
  } catch {}

  if (!historialSolicitudesTrabajador || historialSolicitudesTrabajador.length === 0) {
    return { bloqueado: false, mesClave: mesActual, mesNombre };
  }

  for (const s of historialSolicitudesTrabajador) {
    const estadoReclamo = normalizarReclamoRamo(s.reclamoRamo ?? s.estado);
    if (estadoReclamo !== 'No') continue;
    const mesFecha = extraerMesClaveFecha(s.fecha);
    const mesEntrega = extraerMesClaveFecha(s.fechaEntrega);
    if ((mesFecha && mesesEvaluar.has(mesFecha)) || (mesEntrega && mesesEvaluar.has(mesEntrega))) {
      return {
        bloqueado: true,
        mesClave: mesActual,
        mesNombre,
        solicitudIncumplidaId: s.id,
        fechaIncumplida: s.fechaEntrega || s.fecha,
      };
    }
  }

  return { bloqueado: false, mesClave: mesActual, mesNombre };
};

export const PRODUCTOS_TEMPORADA = ['Rosa', 'Clavel', 'Alstroemeria', 'Gypso'] as const;
export type ProductoTemporada = (typeof PRODUCTOS_TEMPORADA)[number];

export const normalizarProductoTemporada = (valor?: string | null): ProductoTemporada | null => {
  const norm = String(valor || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
  if (!norm) return null;
  if (norm.includes('clavel')) return 'Clavel';
  if (norm.includes('alstroemeria')) return 'Alstroemeria';
  if (norm.includes('gypso')) return 'Gypso';
  if (norm.includes('rosa') || norm.includes('bouquet')) return 'Rosa';
  return null;
};

export const formatearMensajeBloqueoTemporada = (
  semana: string | number,
  motivo: string,
  producto?: string
): string => {
  const sem = String(semana || '').replace(/[^\d]/g, '') || String(semana || '').trim();
  let mot = String(motivo || '').trim() || 'temporada';
  mot = mot.replace(/^por\s+motivos?\s+de\s+/i, '').replace(/^motivos?\s+de\s+/i, '').trim();
  const prodTxt = String(producto || '').trim();
  return `Durante la semana ${sem}, por motivos de ${mot} no hay disponibilidad del producto${
    prodTxt ? ` ${prodTxt}` : ''
  }.`;
};

export const obtenerEtiquetaSemanasRango = (fechaInicio: string, fechaFin: string): string => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fechaInicio) || !/^\d{4}-\d{2}-\d{2}$/.test(fechaFin)) {
    return '';
  }
  const s1 = getISOWeekNumber(fechaInicio);
  const s2 = getISOWeekNumber(fechaFin);
  if (s1 === s2) return `Semana ${s1}`;
  return `Semana ${s1} - Semana ${s2}`;
};

export interface EvaluacionBloqueoTemporada {
  bloqueado: boolean;
  motivo?: string;
  mensaje?: string;
  bloqueoId?: string;
  fechaInicio?: string;
  fechaFin?: string;
}

export const evaluarBloqueoTemporadaProducto = (
  bloqueos: Array<{
    id?: string;
    producto?: string;
    fechaInicio?: string;
    fechaFin?: string;
    motivo?: string;
    activo?: boolean;
  }>,
  producto: string | null | undefined,
  fechaEntrega: string,
  semanaNumero?: string | number
): EvaluacionBloqueoTemporada => {
  const prodNorm = normalizarProductoTemporada(producto);
  if (!prodNorm || !Array.isArray(bloqueos) || bloqueos.length === 0) {
    return { bloqueado: false };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(fechaEntrega || '').trim())) {
    return { bloqueado: false };
  }

  const viernesSemana = String(fechaEntrega).trim();
  const domingoSemana = addDaysToDateString(viernesSemana, -5);
  const sabadoSemana = addDaysToDateString(viernesSemana, 1);
  const sem = semanaNumero ?? getISOWeekNumber(viernesSemana);

  for (const b of bloqueos) {
    if (!b || b.activo === false) continue;
    const bProd = normalizarProductoTemporada(b.producto);
    if (bProd !== prodNorm) continue;
    const inicio = String(b.fechaInicio || '').trim();
    const fin = String(b.fechaFin || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(inicio) || !/^\d{4}-\d{2}-\d{2}$/.test(fin)) continue;

    if (inicio <= sabadoSemana && fin >= domingoSemana) {
      const motivo = String(b.motivo || '').trim() || 'temporada';
      return {
        bloqueado: true,
        motivo,
        mensaje: formatearMensajeBloqueoTemporada(sem, motivo, prodNorm),
        bloqueoId: b.id,
        fechaInicio: inicio,
        fechaFin: fin,
      };
    }
  }

  return { bloqueado: false };
};
