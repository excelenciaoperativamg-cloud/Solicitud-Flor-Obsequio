import React, { useState, useEffect, useMemo } from 'react';
import {
  Flower,
  Sparkles,
  Calendar,
  UserCheck,
  AlertTriangle,
  CheckCircle2,
  Send,
  Printer,
  Copy,
  Clock,
  Lock,
  LogOut,
} from 'lucide-react';
import confetti from 'canvas-confetti';
import {
  Sede,
  FlowerType,
  ProductType,
  SolicitudFlor,
  TrabajadorMaestro,
  BloqueoTemporadaProducto,
} from '../types';
import { CUPOS_POR_PRODUCTO } from '../data/initialData';
import {
  getTodayString,
  formatDateSpanish,
  formatShortDate,
  verificarRegla15Dias,
  verificarReglaNoReclamoMes,
  MENSAJE_POLITICA_NO_RECLAMO_MES,
  evaluarBloqueoTemporadaProducto,
  EvaluacionBloqueoTemporada,
  getISOWeekNumber,
  getVentanaSolicitud,
} from '../utils/dateUtils';
import { tieneFormularioTodosLosDias } from '../utils/roles';

interface SolicitudFormProps {
  maestro: TrabajadorMaestro[];
  solicitudes: SolicitudFlor[];
  bloqueosTemporada?: BloqueoTemporadaProducto[];
  onGuardarSolicitud: (nueva: SolicitudFlor) => Promise<{ success: boolean; error?: string; solicitud?: SolicitudFlor }>;
  isDriveConnected: boolean;
  spreadsheetLink: string | null;
  onRecargarMaestroDeDrive?: () => Promise<void>;
  sesion?: TrabajadorMaestro | null;
  onCerrarSesion?: () => void;
}

export const SolicitudForm: React.FC<SolicitudFormProps> = ({
  maestro,
  solicitudes,
  bloqueosTemporada = [],
  onGuardarSolicitud,
  isDriveConnected,
  spreadsheetLink,
  sesion,
  onCerrarSesion,
}) => {
  const ventana = useMemo(() => getVentanaSolicitud(), []);
  const habilitadoTodosLosDias = useMemo(() => tieneFormularioTodosLosDias(sesion), [sesion]);
  const formularioHabilitado = ventana.abierto || habilitadoTodosLosDias;
  const cantidad = 1;
  const fechaEntrega = ventana.fechaEntrega;
  const motivoFijo = 'Obsequio';

  const [codigo, setCodigo] = useState('');
  const [nombre, setNombre] = useState('');
  const [sede, setSede] = useState<Sede>('Sede MG');
  const [trabajadorEncontrado, setTrabajadorEncontrado] = useState<TrabajadorMaestro | null>(null);
  const [tipoProducto, setTipoProducto] = useState<ProductType>('ramo');
  const [florRamo, setFlorRamo] = useState<FlowerType | null>(null);
  const [opcionRosa, setOpcionRosa] = useState<'Color' | 'Rojo' | 'Bouquet' | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [solicitudExitosa, setSolicitudExitosa] = useState<SolicitudFlor | null>(null);
  const [copiadoId, setCopiadoId] = useState(false);

  const hoyStr = useMemo(() => getTodayString(), []);
  const semanaNumero = useMemo(() => String(getISOWeekNumber(fechaEntrega)), [fechaEntrega]);

  const proximoId = useMemo(() => {
    const year = new Date().getFullYear();
    let maxNum = 0;
    for (const s of solicitudes) {
      const m = String(s.id || '').match(/^SFO-(\d{4})-(\d+)$/i);
      if (m && Number(m[1]) === year) {
        maxNum = Math.max(maxNum, Number(m[2]));
      }
    }
    const nextNum = Math.max(maxNum + 1, solicitudes.length + 1);
    return `SFO-${year}-${String(nextNum).padStart(3, '0')}`;
  }, [solicitudes]);

  const aplicarTrabajador = (trabajador: TrabajadorMaestro) => {
    setCodigo(trabajador.codigo);
    setNombre(trabajador.nombre);
    setSede(trabajador.sede);
    setTrabajadorEncontrado(trabajador);
    setErrores((prev) => {
      const next = { ...prev };
      delete next.codigo;
      delete next.nombre;
      delete next.sede;
      return next;
    });
  };

  useEffect(() => {
    if (sesion) aplicarTrabajador(sesion);
  }, [sesion]);

  const historialTrabajador = useMemo(() => {
    if (!codigo) return [];
    const codNorm = codigo.trim().toUpperCase();
    return solicitudes.filter((s) => String(s.codigo || '').trim().toUpperCase() === codNorm);
  }, [codigo, solicitudes]);

  const validacion15Dias = useMemo(() => {
    if (!codigo) return { puedeSolicitar: true, diasTranscurridos: 999, diasFaltantes: 0 };
    return verificarRegla15Dias(historialTrabajador, hoyStr);
  }, [codigo, historialTrabajador, hoyStr]);

  const validacionNoReclamoMes = useMemo(() => {
    if (!codigo) return { bloqueado: false, mesClave: hoyStr.slice(0, 7), mesNombre: '' };
    return verificarReglaNoReclamoMes(historialTrabajador, hoyStr, fechaEntrega);
  }, [codigo, historialTrabajador, hoyStr, fechaEntrega]);

  const cuposSemana = useMemo(() => {
    // Conteo global por producto entre las tres sedes para esta semana de entrega
    const solicitudesEnSemana = solicitudes.filter(
      (s) => s.fechaEntrega === fechaEntrega && s.estado !== 'Cancelada'
    );

    let rosaUsados = 0;
    let bouquetUsados = 0;
    let clavelUsados = 0;
    let alstroemeriaUsados = 0;
    let gypsoUsados = 0;

    for (const s of solicitudesEnSemana) {
      const cant = Number(s.cantidad) || 1;
      const prodLow = String(s.producto || '').toLowerCase();
      if (s.tipoProducto === 'bouquet' || prodLow.includes('bouquet')) {
        bouquetUsados += cant;
      } else if (prodLow.includes('clavel') || s.florPrincipal === 'Clavel') {
        clavelUsados += cant;
      } else if (prodLow.includes('alstroemeria') || s.florPrincipal === 'Alstroemeria') {
        alstroemeriaUsados += cant;
      } else if (prodLow.includes('gypso') || s.florPrincipal === 'Gypso') {
        gypsoUsados += cant;
      } else {
        rosaUsados += cant;
      }
    }

    const rosaMax = CUPOS_POR_PRODUCTO.rosaMax;
    const bouquetMax = CUPOS_POR_PRODUCTO.bouquetMax;
    const clavelMax = CUPOS_POR_PRODUCTO.clavelMax;
    const alstroemeriaMax = CUPOS_POR_PRODUCTO.alstroemeriaMax;
    const gypsoMax = CUPOS_POR_PRODUCTO.gypsoMax;

    const rosaDisponibles = Math.max(0, rosaMax - rosaUsados);
    const bouquetDisponibles = Math.max(0, bouquetMax - bouquetUsados);
    const clavelDisponibles = Math.max(0, clavelMax - clavelUsados);
    const alstroemeriaDisponibles = Math.max(0, alstroemeriaMax - alstroemeriaUsados);
    const gypsoDisponibles = Math.max(0, gypsoMax - gypsoUsados);

    const rosaAgotado = rosaUsados >= rosaMax;
    const bouquetAgotado = bouquetUsados >= bouquetMax;
    const clavelAgotado = clavelUsados >= clavelMax;
    const alstroemeriaAgotado = alstroemeriaUsados >= alstroemeriaMax;
    const gypsoAgotado = gypsoUsados >= gypsoMax;
    const todosAgotados =
      rosaAgotado && bouquetAgotado && clavelAgotado && alstroemeriaAgotado && gypsoAgotado;

    let estaAgotado = false;
    if (florRamo === 'Rosa' && opcionRosa === 'Bouquet') estaAgotado = bouquetAgotado;
    else if (florRamo === 'Rosa' && opcionRosa !== null) estaAgotado = rosaAgotado;
    else if (florRamo === 'Rosa') estaAgotado = rosaAgotado && bouquetAgotado;
    else if (florRamo === 'Clavel') estaAgotado = clavelAgotado;
    else if (florRamo === 'Alstroemeria') estaAgotado = alstroemeriaAgotado;
    else if (florRamo === 'Gypso') estaAgotado = gypsoAgotado;

    return {
      rosaUsados,
      rosaMax,
      rosaDisponibles,
      rosaAgotado,
      bouquetUsados,
      bouquetMax,
      bouquetDisponibles,
      bouquetAgotado,
      clavelUsados,
      clavelMax,
      clavelDisponibles,
      clavelAgotado,
      alstroemeriaUsados,
      alstroemeriaMax,
      alstroemeriaDisponibles,
      alstroemeriaAgotado,
      gypsoUsados,
      gypsoMax,
      gypsoDisponibles,
      gypsoAgotado,
      todosAgotados,
      estaAgotado,
    };
  }, [fechaEntrega, solicitudes, florRamo, opcionRosa]);

  useEffect(() => {
    if (florRamo === 'Rosa' && opcionRosa === 'Bouquet') setTipoProducto('bouquet');
    else setTipoProducto('ramo');
  }, [florRamo, opcionRosa]);

  const bloqueosTemporadaSemana = useMemo(() => {
    const mapa = {} as Record<FlowerType, EvaluacionBloqueoTemporada>;
    for (const f of ['Rosa', 'Clavel', 'Alstroemeria', 'Gypso'] as FlowerType[]) {
      mapa[f] = evaluarBloqueoTemporadaProducto(
        bloqueosTemporada,
        f,
        fechaEntrega,
        semanaNumero
      );
    }
    return mapa;
  }, [bloqueosTemporada, fechaEntrega, semanaNumero]);

  const productosBloqueadosLista = useMemo(() => {
    return (['Rosa', 'Clavel', 'Alstroemeria', 'Gypso'] as FlowerType[])
      .map((f) => ({
        flor: f,
        eval: bloqueosTemporadaSemana[f],
      }))
      .filter((x) => x.eval?.bloqueado && x.eval.mensaje);
  }, [bloqueosTemporadaSemana]);

  const bloqueoProductoSeleccionado = florRamo ? bloqueosTemporadaSemana[florRamo] : undefined;

  const todosNoDisponibles = useMemo(() => {
    const rosaNoDisp =
      (cuposSemana.rosaAgotado && cuposSemana.bouquetAgotado) ||
      bloqueosTemporadaSemana.Rosa.bloqueado;
    const clavelNoDisp = cuposSemana.clavelAgotado || bloqueosTemporadaSemana.Clavel.bloqueado;
    const alstroNoDisp =
      cuposSemana.alstroemeriaAgotado || bloqueosTemporadaSemana.Alstroemeria.bloqueado;
    const gypsoNoDisp = cuposSemana.gypsoAgotado || bloqueosTemporadaSemana.Gypso.bloqueado;
    return rosaNoDisp && clavelNoDisp && alstroNoDisp && gypsoNoDisp;
  }, [cuposSemana, bloqueosTemporadaSemana]);

  // Si la selección actual se agotó o quedó bloqueada por temporada, limpiar selección
  useEffect(() => {
    if (florRamo && bloqueosTemporadaSemana[florRamo]?.bloqueado) {
      setFlorRamo(null);
      setOpcionRosa(null);
      return;
    }
    if (florRamo === 'Rosa') {
      if (cuposSemana.rosaAgotado && cuposSemana.bouquetAgotado) {
        setFlorRamo(null);
        setOpcionRosa(null);
      } else if (opcionRosa === 'Bouquet' && cuposSemana.bouquetAgotado) {
        setOpcionRosa(null);
      } else if ((opcionRosa === 'Rojo' || opcionRosa === 'Color') && cuposSemana.rosaAgotado) {
        setOpcionRosa(null);
      }
    } else if (florRamo === 'Clavel' && cuposSemana.clavelAgotado) {
      setFlorRamo(null);
    } else if (florRamo === 'Alstroemeria' && cuposSemana.alstroemeriaAgotado) {
      setFlorRamo(null);
    } else if (florRamo === 'Gypso' && cuposSemana.gypsoAgotado) {
      setFlorRamo(null);
    }
  }, [
    florRamo,
    opcionRosa,
    bloqueosTemporadaSemana,
    cuposSemana.rosaAgotado,
    cuposSemana.bouquetAgotado,
    cuposSemana.clavelAgotado,
    cuposSemana.alstroemeriaAgotado,
    cuposSemana.gypsoAgotado,
  ]);

  const productoCompleto =
    florRamo === 'Clavel' ||
    florRamo === 'Alstroemeria' ||
    florRamo === 'Gypso' ||
    (florRamo === 'Rosa' && opcionRosa !== null);

  const descripcionProducto = useMemo(() => {
    if (!florRamo) return '';
    if (florRamo === 'Rosa') {
      if (!opcionRosa) return '';
      if (opcionRosa === 'Bouquet') return 'Bouquet';
      return `Rosa (${opcionRosa})`;
    }
    if (florRamo === 'Clavel') return 'Clavel';
    if (florRamo === 'Gypso') return 'Gypso';
    return 'Alstroemeria';
  }, [florRamo, opcionRosa]);

  const validarFormulario = (): boolean => {
    const nuevosErrores: Record<string, string> = {};
    if (!formularioHabilitado) nuevosErrores.ventana = ventana.mensajeCerrado;
    if (!codigo.trim()) nuevosErrores.codigo = 'El código del trabajador es obligatorio';
    if (!nombre.trim()) nuevosErrores.nombre = 'El nombre del trabajador es obligatorio';
    if (!sede) nuevosErrores.sede = 'No se ha determinado la sede del trabajador';
    if (!fechaEntrega) nuevosErrores.fechaEntrega = 'No hay fecha de entrega configurada';
    if (!productoCompleto) {
      nuevosErrores.producto = 'Debe seleccionar el tipo de flor / producto que desea solicitar.';
    } else if (florRamo && bloqueosTemporadaSemana[florRamo]?.bloqueado) {
      nuevosErrores.producto =
        bloqueosTemporadaSemana[florRamo].mensaje ||
        `Durante la semana ${semanaNumero}, por motivos de temporada no hay disponibilidad del producto ${florRamo}.`;
    }
    if (validacionNoReclamoMes.bloqueado) {
      nuevosErrores.noReclamoMes = MENSAJE_POLITICA_NO_RECLAMO_MES;
    }
    if (!validacion15Dias.puedeSolicitar) {
      nuevosErrores.regla15 = `El trabajador ya solicitó flor hace ${validacion15Dias.diasTranscurridos} días. Debe esperar 15 días entre solicitudes (1 ramo cada 15 días).`;
    }
    if (cuposSemana.todosAgotados) {
      nuevosErrores.cupo = `Se han agotado las disponibilidades para todos los productos (entrega el ${formatShortDate(fechaEntrega)}).`;
    } else if (todosNoDisponibles) {
      nuevosErrores.cupo = `No hay productos disponibles para solicitar (entrega el ${formatShortDate(fechaEntrega)}).`;
    } else if (cuposSemana.estaAgotado) {
      nuevosErrores.cupo = `Producto sin existencia / agotado: ${descripcionProducto} alcanzó su límite disponible entre las tres sedes.`;
    }
    if (!trabajadorEncontrado) {
      nuevosErrores.codigo = 'Debe iniciar sesión ingresando un código de trabajador válido';
    }
    setErrores(nuevosErrores);
    return Object.keys(nuevosErrores).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validarFormulario() || !florRamo) return;
    setIsSubmitting(true);
    const nuevaSolicitud: SolicitudFlor = {
      id: proximoId,
      fecha: hoyStr,
      semana: semanaNumero,
      codigo: codigo.trim(),
      nombre: nombre.trim(),
      cargo: trabajadorEncontrado?.cargo || '',
      cantidad,
      producto: descripcionProducto,
      tipoProducto,
      florPrincipal: florRamo,
      opcionFlor: florRamo === 'Rosa' && opcionRosa ? opcionRosa : undefined,
      sede,
      motivo: motivoFijo,
      fechaEntrega,
      remitente: '',
      estado: 'Si',
      reclamoRamo: 'Si',
      requiereAutorizacion: false,
      creadoEn: Date.now(),
    };
    try {
      const res = await onGuardarSolicitud(nuevaSolicitud);
      if (res.success) {
        setSolicitudExitosa(res.solicitud || nuevaSolicitud);
        try {
          confetti({
            particleCount: 85,
            spread: 70,
            origin: { y: 0.6 },
            colors: ['#0a2958', '#E60000', '#ffffff', '#10b981', '#f59e0b'],
          });
        } catch {}
      } else {
        setErrores({ general: res.error || 'Error al guardar la solicitud' });
      }
    } catch (err: any) {
      setErrores({ general: err.message || 'Error inesperado al registrar' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const copiarIdComprobante = () => {
    if (solicitudExitosa?.id) {
      navigator.clipboard.writeText(solicitudExitosa.id);
      setCopiadoId(true);
      setTimeout(() => setCopiadoId(false), 2000);
    }
  };

  if (!formularioHabilitado) {
    return (
      <div className="max-w-xl mx-auto py-16 px-4">
        <div className="bg-white rounded-2xl border border-amber-200 shadow-sm p-8 text-center">
          <div className="w-14 h-14 rounded-2xl bg-amber-50 text-amber-700 flex items-center justify-center mx-auto mb-4">
            <Lock className="w-7 h-7" />
          </div>
          <h2 className="text-lg font-extrabold text-[#0a2958] mb-2">Formulario cerrado</h2>
          <p className="text-sm text-slate-600 leading-relaxed">{ventana.mensajeCerrado}</p>
          <p className="text-xs text-slate-500 mt-4">
            Hoy es <strong className="capitalize">{ventana.nombreDia}</strong>. Las solicitudes se
            reciben solo lunes y martes; la entrega es el viernes.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto py-6 px-4 sm:px-6">
      {solicitudExitosa && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200">
            <div className="w-14 h-14 rounded-2xl bg-[#0a2958]/10 text-[#0a2958] flex items-center justify-center mx-auto mb-4 ring-8 ring-[#0a2958]/5">
              <CheckCircle2 className="w-8 h-8 text-[#0a2958]" />
            </div>
            <div className="text-center mb-5">
              <h3 className="text-xl font-extrabold text-[#0a2958] mb-2">¡Registro Exitoso!</h3>
              <div className="p-4 rounded-xl bg-slate-50 border-l-4 border-[#0a2958] text-slate-800 font-medium text-sm text-left">
                <p className="mb-2 text-base font-bold text-[#0a2958]">Su solicitud ha sido registrada con éxito.</p>
                <p className="text-xs text-slate-600">
                  {(() => {
                    const prod = (solicitudExitosa.producto || '').toLowerCase();
                    const flor = (solicitudExitosa.florPrincipal || '').toLowerCase();
                    const lugar =
                      prod.includes('alstroemeria') || flor === 'alstroemeria'
                        ? 'Poscosecha de Charrascal'
                        : prod.includes('clavel') || flor === 'clavel'
                          ? 'Poscosecha de Scarlett'
                          : 'Poscosecha de MG';
                    return `La entrega de flor se realizará en ${lugar} el viernes, al finalizar la jornada laboral.`;
                  })()}
                </p>
                <p className="mt-2 text-xs font-semibold text-amber-800">Tenga presente que, si no reclama el ramo solicitado, no podrá pedir en el resto del mes.</p>
              </div>
            </div>
            <div className="bg-slate-50 rounded-xl p-4 border border-slate-200 text-xs text-slate-700 space-y-2 mb-6">
              <div className="flex justify-between items-center pb-2 border-b border-slate-200">
                <span className="text-slate-500">Número de Radicado (ID):</span>
                <div className="flex items-center gap-1.5 font-mono font-bold text-[#0a2958] text-sm">
                  <span>{solicitudExitosa.id}</span>
                  <button type="button" onClick={copiarIdComprobante} className="p-1 hover:bg-slate-200 rounded">
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  {copiadoId && <span className="text-[10px] text-[#E60000] font-sans font-bold">¡Copiado!</span>}
                </div>
              </div>
              <div className="flex justify-between"><span className="text-slate-500">Trabajador:</span><span className="font-bold text-slate-900">{solicitudExitosa.nombre} ({solicitudExitosa.codigo})</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Producto:</span><span className="font-bold text-slate-900">{solicitudExitosa.producto}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Cantidad:</span><span className="font-bold text-slate-900">{solicitudExitosa.cantidad}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Fecha de Entrega:</span><span className="font-semibold text-slate-900">{formatDateSpanish(solicitudExitosa.fechaEntrega)}</span></div>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <button type="button" onClick={() => window.print()} className="flex-1 py-2.5 px-4 rounded-xl border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-bold flex items-center justify-center gap-2">
                <Printer className="w-4 h-4" /> Imprimir Comprobante
              </button>
              <button
                type="button"
                onClick={() => {
                  setSolicitudExitosa(null);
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

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-gradient-to-r from-slate-50 to-white">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#0a2958]/10 flex items-center justify-center">
              <Flower className="w-5 h-5 text-[#E60000]" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-[#0a2958]">Solicitud Ramo</h2>
            </div>
          </div>
        </div>

        {(cuposSemana.todosAgotados || todosNoDisponibles) && (
          <div className="mx-6 mt-6 p-4 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 text-xs flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-[#E60000] shrink-0 mt-0.5" />
            <div>
              <h4 className="font-extrabold text-[#E60000]">
                {cuposSemana.todosAgotados
                  ? 'Disponibilidad agotada para todos los productos'
                  : 'No hay productos disponibles para la entrega'}
              </h4>
              <p className="mt-0.5 leading-relaxed">
                {cuposSemana.todosAgotados ? (
                  <>
                    Se han agotado todas las disponibilidades para todos los productos (Rosa, Bouquet, Clavel, Alstroemeria y Gypso) para la entrega del <strong>{formatShortDate(fechaEntrega)}</strong>. No es posible registrar más solicitudes.
                  </>
                ) : (
                  <>
                    No hay disponibilidad de productos para la entrega del{' '}
                    <strong>{formatShortDate(fechaEntrega)}</strong> por restricciones de temporada y/o cupo.
                  </>
                )}
              </p>
            </div>
          </div>
        )}

        {errores.general && (
          <div className="m-6 p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-3">
            <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
            <span>{errores.general}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="p-6 space-y-7">
          <div className="space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-[#0a2958]" />
                <h3 className="text-sm font-extrabold text-[#0a2958] uppercase tracking-wider">1. Datos del Trabajador</h3>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Código <span className="text-[#E60000]">*</span></label>
                <input type="text" value={codigo} readOnly={!!sesion} onChange={(e) => setCodigo(e.target.value)}
                  className={`w-full px-3.5 py-2.5 text-xs rounded-xl border font-mono font-bold uppercase ${errores.codigo ? 'border-rose-400 bg-rose-50/40' : 'border-slate-300'} ${sesion ? 'bg-slate-50' : ''} outline-hidden`} />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1">Nombre</label>
                <input type="text" value={nombre} readOnly className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-slate-200 bg-slate-50 font-semibold" />
              </div>
            </div>
            <p className="text-[11px] text-slate-500">Máximo 1 solicitud cada 15 días</p>
            {validacionNoReclamoMes.bloqueado && (
              <div className="p-4 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 text-xs flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-[#E60000] shrink-0 mt-0.5" />
                <div>
                  <h4 className="font-extrabold text-[#E60000]">Política de obsequio de flor</h4>
                  <p className="mt-0.5 leading-relaxed font-medium">
                    {MENSAJE_POLITICA_NO_RECLAMO_MES}
                  </p>
                </div>
              </div>
            )}
            {!validacion15Dias.puedeSolicitar && (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-3">
                <Clock className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <h4 className="font-bold">Regla de 15 días</h4>
                  <p className="mt-0.5">
                    El trabajador ya solicitó flor hace {validacion15Dias.diasTranscurridos} días. Debe esperar 15 días entre solicitudes (1 ramo cada 15 días).
                  </p>
                </div>
              </div>
            )}
          </div>

          <div className="space-y-4">
            <div className="pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#0a2958]" />
                <h3 className="text-sm font-extrabold text-[#0a2958] uppercase tracking-wider">2. PRODUCTO</h3>
              </div>
              <p className="text-xs text-slate-600 mt-1">Seleccione el producto de su interés.</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {(['Rosa', 'Clavel', 'Alstroemeria', 'Gypso'] as FlowerType[]).map((f) => {
                const agotadoPorCupo =
                  f === 'Rosa'
                    ? cuposSemana.rosaAgotado && cuposSemana.bouquetAgotado
                    : f === 'Clavel'
                    ? cuposSemana.clavelAgotado
                    : f === 'Alstroemeria'
                    ? cuposSemana.alstroemeriaAgotado
                    : cuposSemana.gypsoAgotado;
                const bloqueoTemp = bloqueosTemporadaSemana[f];
                const deshabilitado = agotadoPorCupo || bloqueoTemp.bloqueado;
                return (
                  <div key={f} className="space-y-2">
                    <button
                      type="button"
                      disabled={deshabilitado}
                      title={bloqueoTemp.bloqueado ? bloqueoTemp.mensaje : undefined}
                      onClick={() => {
                        if (f !== florRamo) {
                          setFlorRamo(f);
                          setOpcionRosa(null);
                        }
                        setErrores((prev) => {
                          const next = { ...prev };
                          delete next.producto;
                          return next;
                        });
                      }}
                      className={`w-full px-4 py-3 rounded-xl border text-xs font-bold transition flex items-center justify-center ${
                        deshabilitado
                          ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                          : florRamo === f
                          ? 'bg-[#0a2958] text-white border-[#0a2958] cursor-pointer'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-[#0a2958]/40 cursor-pointer'
                      }`}
                    >
                      <span>
                        {f}
                        {bloqueoTemp.bloqueado ? (
                          <span className="ml-1.5 text-[10px] text-amber-700 font-bold">(No disponible)</span>
                        ) : (
                          agotadoPorCupo && (
                            <span className="ml-1.5 text-[10px] text-[#E60000] font-bold">(Agotado)</span>
                          )
                        )}
                      </span>
                    </button>

                    {/* Sub-opciones de Rosa desplegadas directamente debajo de Rosa en móvil */}
                    {f === 'Rosa' && florRamo === 'Rosa' && (
                      <div className="sm:hidden pl-3 ml-1 border-l-2 border-[#0a2958]/25 space-y-2 py-1">
                        {(['Color', 'Rojo', 'Bouquet'] as const).map((o) => {
                          const opcionAgotada =
                            o === 'Bouquet' ? cuposSemana.bouquetAgotado : cuposSemana.rosaAgotado;
                          return (
                            <button
                              key={o}
                              type="button"
                              disabled={opcionAgotada}
                              onClick={() => {
                                setOpcionRosa(o);
                                setErrores((prev) => {
                                  const next = { ...prev };
                                  delete next.producto;
                                  return next;
                                });
                              }}
                              className={`w-full text-left px-3.5 py-2.5 rounded-xl border text-xs font-bold transition ${
                                opcionAgotada
                                  ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                                  : opcionRosa === o
                                  ? 'bg-[#E60000]/10 text-[#E60000] border-[#E60000]/40 cursor-pointer'
                                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-[#0a2958]/30 cursor-pointer'
                              }`}
                            >
                              {o === 'Bouquet' ? 'Bouquet' : `Rosa (${o})`}
                              {opcionAgotada && ' (Sin existencia / Agotado)'}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            {florRamo === 'Rosa' && (
              <div className="hidden sm:flex flex-wrap gap-2">
                {(['Color', 'Rojo', 'Bouquet'] as const).map((o) => {
                  const opcionAgotada =
                    o === 'Bouquet' ? cuposSemana.bouquetAgotado : cuposSemana.rosaAgotado;
                  return (
                    <button
                      key={o}
                      type="button"
                      disabled={opcionAgotada}
                      onClick={() => {
                        setOpcionRosa(o);
                        setErrores((prev) => {
                          const next = { ...prev };
                          delete next.producto;
                          return next;
                        });
                      }}
                      className={`px-3 py-2 rounded-lg border text-[11px] font-bold transition ${
                        opcionAgotada
                          ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                          : opcionRosa === o
                          ? 'bg-[#E60000]/10 text-[#E60000] border-[#E60000]/30 cursor-pointer'
                          : 'bg-slate-50 text-slate-600 border-slate-200 cursor-pointer'
                      }`}
                    >
                      {o === 'Bouquet' ? 'Bouquet' : `Rosa (${o})`}
                      {opcionAgotada && ' (Sin existencia / Agotado)'}
                    </button>
                  );
                })}
              </div>
            )}
            {florRamo === 'Rosa' && !opcionRosa && (
              <p className="text-xs text-[#0a2958] font-semibold">
                Seleccione una opción de Rosa: Rosa (Color), Rosa (Rojo) o Bouquet.
              </p>
            )}
            {productosBloqueadosLista.length > 0 && (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <h4 className="font-extrabold text-amber-950">
                    Restricción por temporada / disponibilidad
                  </h4>
                  <ul className="space-y-1 list-disc list-inside text-amber-900 font-medium">
                    {productosBloqueadosLista.map((item) => (
                      <li key={item.flor}>{item.eval.mensaje}</li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
            {productoCompleto && (
              <p className="text-xs text-slate-600 font-medium">
                Producto: <span className="text-[#0a2958] font-bold">{descripcionProducto}</span>
              </p>
            )}
            {errores.producto && (
              <p className="text-xs text-[#E60000] font-semibold">{errores.producto}</p>
            )}
          </div>

          <div className="space-y-4">
            <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
              <Calendar className="w-4 h-4 text-[#0a2958]" />
              <h3 className="text-sm font-extrabold text-[#0a2958] uppercase tracking-wider">3. Fecha de Entrega</h3>
            </div>
            <div className="max-w-md">
              <label className="block text-xs font-bold text-slate-700 mb-1">Fecha de entrega</label>
              <div className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-slate-200 bg-slate-50 font-semibold text-slate-900">{ventana.labelEntrega}</div>
            </div>
            {(cuposSemana.todosAgotados || cuposSemana.estaAgotado) && (
              <div className="p-4 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 text-xs flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-[#E60000] shrink-0 mt-0.5" />
                <div>
                  <h4 className="font-bold">
                    {cuposSemana.todosAgotados
                      ? 'Se han agotado las disponibilidades para todos los productos'
                      : `Producto sin existencia / agotado: ${descripcionProducto}`}
                  </h4>
                  <p className="mt-0.5">
                    {cuposSemana.todosAgotados
                      ? `No hay más disponibilidad para ningún producto para la entrega del ${formatShortDate(fechaEntrega)}.`
                      : `Se alcanzó el límite disponible entre las tres sedes para este producto (entrega el ${formatShortDate(fechaEntrega)}).`}
                  </p>
                </div>
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="text-xs text-slate-500">Campos con <span className="text-[#E60000] font-bold">*</span> son obligatorios.</div>
            <button type="submit" disabled={isSubmitting || validacionNoReclamoMes.bloqueado || !validacion15Dias.puedeSolicitar || !productoCompleto || !!bloqueoProductoSeleccionado?.bloqueado || cuposSemana.estaAgotado || cuposSemana.todosAgotados || todosNoDisponibles}
              className={`w-full sm:w-auto px-8 py-3 rounded-xl text-white text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 shadow-md transition ${isSubmitting || validacionNoReclamoMes.bloqueado || !validacion15Dias.puedeSolicitar || !productoCompleto || !!bloqueoProductoSeleccionado?.bloqueado || cuposSemana.estaAgotado || cuposSemana.todosAgotados || todosNoDisponibles ? 'bg-slate-400 cursor-not-allowed opacity-60' : 'bg-[#0a2958] hover:bg-[#0d346e]'}`}>
              {isSubmitting ? (<><div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /><span>Registrando…</span></>) : (<><Send className="w-4 h-4 text-[#E60000]" /><span>Registrar Solicitud de Flor</span></>)}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
