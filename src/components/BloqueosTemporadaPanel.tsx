import React, { useMemo, useState } from 'react';
import {
  CalendarOff,
  Flower,
  Plus,
  Trash2,
  Pencil,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Power,
  Calendar,
  Info,
  X,
  Save,
} from 'lucide-react';
import { BloqueoTemporadaProducto, FlowerType } from '../types';
import {
  PRODUCTOS_TEMPORADA,
  evaluarBloqueoTemporadaProducto,
  formatearMensajeBloqueoTemporada,
  formatShortDate,
  getISOWeekNumber,
  getTodayString,
  getVentanaSolicitud,
  obtenerEtiquetaSemanasRango,
} from '../utils/dateUtils';

interface BloqueosTemporadaPanelProps {
  bloqueos: BloqueoTemporadaProducto[];
  sheetsSupported?: boolean;
  needsAppsScriptUpdate?: boolean;
  onGuardarBloqueos: (nuevos: BloqueoTemporadaProducto[]) => Promise<{
    success: boolean;
    error?: string;
    syncedToDrive?: boolean;
    pendingAppsScriptUpdate?: boolean;
  }>;
  onRecargar?: () => Promise<void>;
}

const DESCRIPCION_PRODUCTOS: Record<FlowerType, string> = {
  Rosa: 'Incluye Rosa (Color), Rosa (Rojo) y Bouquet.',
  Clavel: 'Ramo de Clavel (Sede SC).',
  Alstroemeria: 'Ramo de Alstroemeria (Sede HA).',
  Gypso: 'Ramo de Gypso (Sede MG).',
};

export const BloqueosTemporadaPanel: React.FC<BloqueosTemporadaPanelProps> = ({
  bloqueos,
  sheetsSupported = true,
  needsAppsScriptUpdate = false,
  onGuardarBloqueos,
  onRecargar,
}) => {
  const ventanaActual = useMemo(() => getVentanaSolicitud(), []);
  const semanaActualNum = useMemo(
    () => getISOWeekNumber(ventanaActual.fechaEntrega),
    [ventanaActual.fechaEntrega]
  );

  const [productoActivo, setProductoActivo] = useState<FlowerType>('Clavel');
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [fechaInicio, setFechaInicio] = useState<string>('');
  const [fechaFin, setFechaFin] = useState<string>('');
  const [motivo, setMotivo] = useState<string>('');
  const [activo, setActivo] = useState<boolean>(true);

  const [confirmandoEliminarId, setConfirmandoEliminarId] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [recargando, setRecargando] = useState(false);
  const [mensaje, setMensaje] = useState<{
    tipo: 'success' | 'error' | 'warning';
    texto: string;
  } | null>(null);

  const hoyStr = useMemo(() => getTodayString(), []);

  const estadoActualPorProducto = useMemo(() => {
    const mapa = {} as Record<FlowerType, ReturnType<typeof evaluarBloqueoTemporadaProducto>>;
    for (const prod of PRODUCTOS_TEMPORADA) {
      mapa[prod] = evaluarBloqueoTemporadaProducto(
        bloqueos,
        prod,
        ventanaActual.fechaEntrega,
        semanaActualNum
      );
    }
    return mapa;
  }, [bloqueos, ventanaActual.fechaEntrega, semanaActualNum]);

  const bloqueosDelProducto = useMemo(() => {
    return bloqueos
      .filter((b) => b.producto === productoActivo)
      .sort((a, b) => a.fechaInicio.localeCompare(b.fechaInicio));
  }, [bloqueos, productoActivo]);

  const todosOrdenados = useMemo(() => {
    return [...bloqueos].sort((a, b) => {
      if (a.producto !== b.producto) return a.producto.localeCompare(b.producto);
      return a.fechaInicio.localeCompare(b.fechaInicio);
    });
  }, [bloqueos]);

  const limpiarFormulario = () => {
    setEditandoId(null);
    setFechaInicio('');
    setFechaFin('');
    setMotivo('');
    setActivo(true);
  };

  const etiquetasSemanasPreview = useMemo(() => {
    if (!fechaInicio || !fechaFin || fechaInicio > fechaFin) return '';
    return obtenerEtiquetaSemanasRango(fechaInicio, fechaFin);
  }, [fechaInicio, fechaFin]);

  const semanaPreviewNumero = useMemo(() => {
    if (fechaInicio && /^\d{4}-\d{2}-\d{2}$/.test(fechaInicio)) {
      return getISOWeekNumber(fechaInicio);
    }
    return semanaActualNum;
  }, [fechaInicio, semanaActualNum]);

  const mensajePreview = useMemo(() => {
    return formatearMensajeBloqueoTemporada(
      semanaPreviewNumero,
      motivo || 'temporada',
      productoActivo
    );
  }, [semanaPreviewNumero, motivo, productoActivo]);

  const persistirLista = async (nuevaLista: BloqueoTemporadaProducto[], textoExito: string) => {
    setGuardando(true);
    setMensaje(null);
    try {
      const res = await onGuardarBloqueos(nuevaLista);
      if (!res.success) {
        setMensaje({
          tipo: 'error',
          texto: res.error || 'No se pudieron guardar los bloqueos de temporada.',
        });
        return false;
      }
      if (res.pendingAppsScriptUpdate) {
        setMensaje({
          tipo: 'warning',
          texto: `${textoExito} en el servidor local. Para sincronizar con Google Sheets, actualice e implemente una nueva versión del Apps Script.`,
        });
      } else {
        setMensaje({
          tipo: 'success',
          texto: res.syncedToDrive
            ? `${textoExito} y sincronizado con Google Sheets.`
            : textoExito,
        });
      }
      return true;
    } finally {
      setGuardando(false);
    }
  };

  const handleSubmitRegla = async (e: React.FormEvent) => {
    e.preventDefault();
    setMensaje(null);

    if (!fechaInicio || !fechaFin) {
      setMensaje({
        tipo: 'error',
        texto: 'Debe seleccionar la fecha de inicio y la fecha fin del bloqueo.',
      });
      return;
    }
    if (fechaInicio > fechaFin) {
      setMensaje({
        tipo: 'error',
        texto: 'La fecha de inicio no puede ser posterior a la fecha fin.',
      });
      return;
    }
    const motivoLimpio = motivo.trim();
    if (!motivoLimpio) {
      setMensaje({
        tipo: 'error',
        texto: 'Debe escribir el motivo por el cual no habrá disponibilidad del producto.',
      });
      return;
    }

    let nuevaLista: BloqueoTemporadaProducto[];
    if (editandoId) {
      nuevaLista = bloqueos.map((b) =>
        b.id === editandoId
          ? {
              ...b,
              producto: productoActivo,
              fechaInicio,
              fechaFin,
              motivo: motivoLimpio,
              activo,
            }
          : b
      );
      const ok = await persistirLista(
        nuevaLista,
        `Bloqueo de ${productoActivo} actualizado`
      );
      if (ok) limpiarFormulario();
    } else {
      const nuevo: BloqueoTemporadaProducto = {
        id: `BLK-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        producto: productoActivo,
        fechaInicio,
        fechaFin,
        motivo: motivoLimpio,
        activo,
      };
      nuevaLista = [...bloqueos, nuevo];
      const ok = await persistirLista(
        nuevaLista,
        `Bloqueo agregado para ${productoActivo}`
      );
      if (ok) limpiarFormulario();
    }
  };

  const handleEditar = (item: BloqueoTemporadaProducto) => {
    setProductoActivo(item.producto);
    setEditandoId(item.id);
    setFechaInicio(item.fechaInicio);
    setFechaFin(item.fechaFin);
    setMotivo(item.motivo);
    setActivo(item.activo !== false);
    setConfirmandoEliminarId(null);
    setMensaje(null);
  };

  const handleToggleActivo = async (item: BloqueoTemporadaProducto) => {
    const nuevoEstado = !(item.activo !== false);
    const nuevaLista = bloqueos.map((b) =>
      b.id === item.id ? { ...b, activo: nuevoEstado } : b
    );
    await persistirLista(
      nuevaLista,
      `Bloqueo de ${item.producto} ${nuevoEstado ? 'activado' : 'desactivado'}`
    );
  };

  const handleEliminar = async (item: BloqueoTemporadaProducto) => {
    const nuevaLista = bloqueos.filter((b) => b.id !== item.id);
    setConfirmandoEliminarId(null);
    if (editandoId === item.id) limpiarFormulario();
    await persistirLista(nuevaLista, `Bloqueo de ${item.producto} eliminado`);
  };

  const handleRecargar = async () => {
    if (!onRecargar) return;
    setRecargando(true);
    setMensaje(null);
    try {
      await onRecargar();
      setMensaje({
        tipo: 'success',
        texto: 'Bloqueos de temporada actualizados.',
      });
    } catch (err: any) {
      setMensaje({
        tipo: 'error',
        texto: err?.message || 'No se pudieron recargar los bloqueos.',
      });
    } finally {
      setRecargando(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto py-6 px-4 sm:px-6 space-y-6">
      {/* Encabezado principal */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-[#0a2958] text-white flex items-center justify-center shrink-0 shadow-xs">
              <CalendarOff className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-[#0a2958]">
                Bloqueos de Temporada por Producto
              </h2>
              <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                Configure rangos de fechas y motivos independientes por producto para bloquear su
                solicitud en <strong>Solicitud Ramo</strong> durante temporadas o semanas sin
                disponibilidad.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onRecargar && (
              <button
                type="button"
                onClick={handleRecargar}
                disabled={recargando || guardando}
                className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-2 transition cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${recargando ? 'animate-spin' : ''}`} />
                <span>Recargar</span>
              </button>
            )}
          </div>
        </div>

        {(needsAppsScriptUpdate || !sheetsSupported) && (
          <div className="mt-4 p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold">Sincronización con Google Sheets pendiente:</span> Los
              bloqueos se están guardando y aplicando desde el servidor de la aplicación. Para
              almacenarlos también en la hoja <strong>Bloqueos Temporada</strong> de Google Drive,
              actualice el código de Apps Script e implemente una nueva versión desde{' '}
              <strong>Google Drive</strong>.
            </div>
          </div>
        )}

        {mensaje && (
          <div
            className={`mt-4 p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
              mensaje.tipo === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : mensaje.tipo === 'warning'
                ? 'bg-amber-50 border-amber-200 text-amber-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}
          >
            {mensaje.tipo === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle
                className={`w-4 h-4 shrink-0 mt-0.5 ${
                  mensaje.tipo === 'warning' ? 'text-amber-600' : 'text-[#E60000]'
                }`}
              />
            )}
            <span className="font-medium leading-relaxed">{mensaje.texto}</span>
          </div>
        )}
      </div>

      {/* Selector de producto (4 tarjetas independientes) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {PRODUCTOS_TEMPORADA.map((prod) => {
          const reglasProd = bloqueos.filter((b) => b.producto === prod);
          const activasProd = reglasProd.filter((b) => b.activo !== false);
          const estadoHoy = estadoActualPorProducto[prod];
          const seleccionado = productoActivo === prod;

          return (
            <button
              key={prod}
              type="button"
              onClick={() => {
                if (productoActivo !== prod) {
                  setProductoActivo(prod);
                  limpiarFormulario();
                  setConfirmandoEliminarId(null);
                  setMensaje(null);
                }
              }}
              className={`text-left p-4 rounded-2xl border transition cursor-pointer flex flex-col justify-between gap-3 ${
                seleccionado
                  ? 'bg-[#0a2958] text-white border-[#0a2958] shadow-md ring-2 ring-[#0a2958]/20'
                  : 'bg-white text-slate-800 border-slate-200 hover:border-[#0a2958]/40 shadow-xs'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                      seleccionado ? 'bg-white/15 text-white' : 'bg-[#0a2958]/10 text-[#E60000]'
                    }`}
                  >
                    <Flower className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-extrabold">{prod}</h3>
                    <p
                      className={`text-[11px] ${
                        seleccionado ? 'text-slate-300' : 'text-slate-500'
                      }`}
                    >
                      {reglasProd.length === 0
                        ? 'Sin bloqueos'
                        : `${activasProd.length} activa${activasProd.length === 1 ? '' : 's'} / ${reglasProd.length} total`}
                    </p>
                  </div>
                </div>
              </div>

              <div>
                {estadoHoy?.bloqueado ? (
                  <span
                    className={`inline-block px-2 py-0.5 rounded-md text-[10px] font-extrabold ${
                      seleccionado
                        ? 'bg-[#E60000] text-white'
                        : 'bg-rose-100 text-[#E60000] border border-rose-200'
                    }`}
                  >
                    Bloqueado Semana {semanaActualNum}
                  </span>
                ) : (
                  <span
                    className={`inline-block px-2 py-0.5 rounded-md text-[10px] font-bold ${
                      seleccionado
                        ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/30'
                        : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    }`}
                  >
                    Disponible Semana {semanaActualNum}
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Formulario + Tabla del producto seleccionado */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Formulario agregar / editar rango */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 mb-4">
            <div>
              <h3 className="text-sm font-extrabold text-[#0a2958] uppercase tracking-wider">
                {editandoId
                  ? `Editar bloqueo — ${productoActivo}`
                  : `Nuevo bloqueo — ${productoActivo}`}
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {DESCRIPCION_PRODUCTOS[productoActivo]}
              </p>
            </div>
            {editandoId && (
              <button
                type="button"
                onClick={limpiarFormulario}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                title="Cancelar edición"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <form onSubmit={handleSubmitRegla} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Fecha inicio <span className="text-[#E60000]">*</span>
                </label>
                <input
                  type="date"
                  value={fechaInicio}
                  onChange={(e) => {
                    const val = e.target.value;
                    setFechaInicio(val);
                    if (fechaFin && val > fechaFin) setFechaFin(val);
                  }}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:border-[#0a2958] focus:ring-2 focus:ring-[#0a2958]/15 outline-hidden font-medium"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Fecha fin <span className="text-[#E60000]">*</span>
                </label>
                <input
                  type="date"
                  min={fechaInicio || undefined}
                  value={fechaFin}
                  onChange={(e) => setFechaFin(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:border-[#0a2958] focus:ring-2 focus:ring-[#0a2958]/15 outline-hidden font-medium"
                />
              </div>
            </div>

            {etiquetasSemanasPreview && (
              <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                <span className="text-slate-600 flex items-center gap-1.5 font-medium">
                  <Calendar className="w-3.5 h-3.5 text-[#0a2958]" />
                  Semanas incluidas:
                </span>
                <span className="font-extrabold text-[#0a2958]">{etiquetasSemanasPreview}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Motivo del bloqueo <span className="text-[#E60000]">*</span>
              </label>
              <input
                type="text"
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                placeholder="Ej: Temporada San Valentín, Madres, Navidad, Sin disponibilidad"
                maxLength={140}
                className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-slate-300 focus:border-[#0a2958] focus:ring-2 focus:ring-[#0a2958]/15 outline-hidden font-medium"
              />
            </div>

            <label className="flex items-center gap-2.5 cursor-pointer select-none pt-1">
              <input
                type="checkbox"
                checked={activo}
                onChange={(e) => setActivo(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-[#0a2958] focus:ring-[#0a2958]"
              />
              <span className="text-xs font-semibold text-slate-700">
                Regla activa (bloquear inmediatamente dentro de este rango)
              </span>
            </label>

            {/* Vista previa exacta del mensaje que verá el trabajador */}
            <div className="p-3.5 rounded-xl bg-amber-50/80 border border-amber-200 text-xs text-amber-950 space-y-1">
              <div className="flex items-center gap-1.5 font-bold text-amber-900">
                <Info className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                <span>Vista previa del mensaje en Solicitud Ramo:</span>
              </div>
              <p className="text-[11px] leading-relaxed italic text-amber-900">
                “{mensajePreview}”
              </p>
            </div>

            <div className="flex items-center gap-2 pt-2">
              <button
                type="submit"
                disabled={guardando}
                className="flex-1 py-2.5 px-4 rounded-xl bg-[#0a2958] hover:bg-[#0d346e] text-white text-xs font-extrabold flex items-center justify-center gap-2 shadow-xs transition cursor-pointer disabled:opacity-50"
              >
                {editandoId ? <Save className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                <span>
                  {guardando
                    ? 'Guardando…'
                    : editandoId
                    ? 'Guardar cambios'
                    : `Agregar bloqueo a ${productoActivo}`}
                </span>
              </button>
              {editandoId && (
                <button
                  type="button"
                  onClick={limpiarFormulario}
                  disabled={guardando}
                  className="py-2.5 px-4 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-bold cursor-pointer"
                >
                  Cancelar
                </button>
              )}
            </div>
          </form>
        </div>

        {/* Lista de bloqueos del producto seleccionado */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-sm p-6 flex flex-col">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 mb-4">
            <div>
              <h3 className="text-sm font-extrabold text-[#0a2958] uppercase tracking-wider">
                Rangos configurados para {productoActivo}
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Entrega evaluada actualmente: {ventanaActual.labelEntrega} (Semana {semanaActualNum})
              </p>
            </div>
            <span className="font-mono text-xs font-bold px-2.5 py-1 rounded-lg bg-slate-100 text-[#0a2958]">
              {bloqueosDelProducto.length}
            </span>
          </div>

          {bloqueosDelProducto.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-12 text-center px-4">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mb-3">
                <CalendarOff className="w-6 h-6" />
              </div>
              <p className="text-sm font-bold text-slate-700">
                No hay rangos de bloqueo para {productoActivo}
              </p>
              <p className="text-xs text-slate-500 mt-1 max-w-md">
                Use el formulario de la izquierda para ingresar las fechas y el motivo cuando este
                producto no deba habilitarse por temporada o disponibilidad.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {bloqueosDelProducto.map((item) => {
                const esActivo = item.activo !== false;
                const rangoSemanas = obtenerEtiquetaSemanasRango(item.fechaInicio, item.fechaFin);
                const vigenteHoy =
                  esActivo && item.fechaInicio <= hoyStr && item.fechaFin >= hoyStr;

                return (
                  <div
                    key={item.id}
                    className={`p-4 rounded-xl border transition ${
                      editandoId === item.id
                        ? 'border-[#0a2958] bg-[#0a2958]/[0.03]'
                        : esActivo
                        ? 'border-slate-200 bg-white'
                        : 'border-slate-200 bg-slate-50/70 opacity-75'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-extrabold text-[#0a2958]">
                            {formatShortDate(item.fechaInicio)} — {formatShortDate(item.fechaFin)}
                          </span>
                          {rangoSemanas && (
                            <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-bold">
                              {rangoSemanas}
                            </span>
                          )}
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold ${
                              esActivo
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-slate-200 text-slate-600'
                            }`}
                          >
                            {esActivo ? 'Activo' : 'Inactivo'}
                          </span>
                          {vigenteHoy && (
                            <span className="px-2 py-0.5 rounded-md bg-rose-100 text-[#E60000] text-[10px] font-extrabold">
                              Vigente hoy
                            </span>
                          )}
                        </div>

                        <p className="text-xs text-slate-800 font-semibold">
                          Motivo: <span className="font-normal">{item.motivo}</span>
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Mensaje en formulario:{' '}
                          <span className="italic">
                            {formatearMensajeBloqueoTemporada(
                              getISOWeekNumber(item.fechaInicio),
                              item.motivo,
                              item.producto
                            )}
                          </span>
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleToggleActivo(item)}
                          disabled={guardando}
                          title={esActivo ? 'Desactivar bloqueo' : 'Activar bloqueo'}
                          className={`p-2 rounded-lg border text-xs transition cursor-pointer disabled:opacity-50 ${
                            esActivo
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                              : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-100'
                          }`}
                        >
                          <Power className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleEditar(item)}
                          disabled={guardando}
                          title="Editar rango o motivo"
                          className="p-2 rounded-lg border border-slate-200 bg-white text-[#0a2958] hover:bg-slate-100 transition cursor-pointer disabled:opacity-50"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        {confirmandoEliminarId === item.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleEliminar(item)}
                              disabled={guardando}
                              className="px-2.5 py-1.5 rounded-lg bg-[#E60000] text-white text-[11px] font-bold cursor-pointer"
                            >
                              Confirmar
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmandoEliminarId(null)}
                              className="px-2 py-1.5 rounded-lg border border-slate-200 text-slate-600 text-[11px] font-bold cursor-pointer"
                            >
                              No
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmandoEliminarId(item.id)}
                            disabled={guardando}
                            title="Eliminar bloqueo"
                            className="p-2 rounded-lg border border-rose-200 bg-rose-50 text-[#E60000] hover:bg-rose-100 transition cursor-pointer disabled:opacity-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Resumen general de todos los productos */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-extrabold text-[#0a2958] uppercase tracking-wider">
              Resumen de todos los bloqueos por producto
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Vista consolidada de Rosa, Clavel, Alstroemeria y Gypso.
            </p>
          </div>
          <span className="text-xs font-bold text-slate-500">
            Total: {todosOrdenados.length}
          </span>
        </div>

        {todosOrdenados.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            Aún no se han registrado bloqueos de temporada en ningún producto.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <th className="py-3 px-4 font-bold uppercase tracking-wider text-[11px]">
                    Producto
                  </th>
                  <th className="py-3 px-4 font-bold uppercase tracking-wider text-[11px]">
                    Fecha Inicio
                  </th>
                  <th className="py-3 px-4 font-bold uppercase tracking-wider text-[11px]">
                    Fecha Fin
                  </th>
                  <th className="py-3 px-4 font-bold uppercase tracking-wider text-[11px]">
                    Semanas
                  </th>
                  <th className="py-3 px-4 font-bold uppercase tracking-wider text-[11px]">
                    Motivo
                  </th>
                  <th className="py-3 px-4 font-bold uppercase tracking-wider text-[11px]">
                    Estado
                  </th>
                  <th className="py-3 px-4 font-bold uppercase tracking-wider text-[11px] text-right">
                    Acciones
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {todosOrdenados.map((item) => {
                  const esActivo = item.activo !== false;
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-extrabold text-[#0a2958]">{item.producto}</td>
                      <td className="py-3 px-4 font-mono text-slate-700">{item.fechaInicio}</td>
                      <td className="py-3 px-4 font-mono text-slate-700">{item.fechaFin}</td>
                      <td className="py-3 px-4 font-semibold text-slate-700">
                        {obtenerEtiquetaSemanasRango(item.fechaInicio, item.fechaFin) || '—'}
                      </td>
                      <td className="py-3 px-4 text-slate-700 max-w-xs truncate" title={item.motivo}>
                        {item.motivo}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-md text-[10px] font-extrabold ${
                            esActivo
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {esActivo ? 'Activo' : 'Inactivo'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                        <button
                          type="button"
                          onClick={() => handleEditar(item)}
                          className="text-[#0a2958] hover:underline font-bold cursor-pointer"
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleActivo(item)}
                          disabled={guardando}
                          className="text-amber-700 hover:underline font-bold cursor-pointer disabled:opacity-50"
                        >
                          {esActivo ? 'Desactivar' : 'Activar'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
