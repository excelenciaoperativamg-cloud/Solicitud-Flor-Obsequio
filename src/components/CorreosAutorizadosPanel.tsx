import React, { useEffect, useMemo, useState } from 'react';
import {
  MailCheck,
  Mail,
  Save,
  RotateCcw,
  Plus,
  X,
  CheckCircle2,
  AlertTriangle,
  Lock,
  Unlock,
  Info,
} from 'lucide-react';
import { CorreoAutorizadoFormKey, CorreosAutorizadosMap } from '../types';
import {
  FORMULARIOS_CORREOS_META,
  DEFAULT_CORREOS_AUTORIZADOS,
  clonarCorreosAutorizados,
  parsearCorreosTexto,
} from '../utils/correosAutorizados';

interface CorreosAutorizadosPanelProps {
  correosAutorizados: CorreosAutorizadosMap;
  sheetsSupported?: boolean;
  needsAppsScriptUpdate?: boolean;
  onGuardarCorreos: (nuevos: CorreosAutorizadosMap) => Promise<{
    success: boolean;
    error?: string;
    syncedToDrive?: boolean;
    pendingAppsScriptUpdate?: boolean;
  }>;
  onRestaurarDefecto: (formKey?: CorreoAutorizadoFormKey) => Promise<{
    success: boolean;
    error?: string;
  }>;
}

export const CorreosAutorizadosPanel: React.FC<CorreosAutorizadosPanelProps> = ({
  correosAutorizados,
  sheetsSupported = true,
  needsAppsScriptUpdate = false,
  onGuardarCorreos,
  onRestaurarDefecto,
}) => {
  const [borrador, setBorrador] = useState<CorreosAutorizadosMap>(() =>
    clonarCorreosAutorizados(correosAutorizados)
  );
  const [formActivo, setFormActivo] = useState<CorreoAutorizadoFormKey>('especiales-personal');
  const [nuevoCorreo, setNuevoCorreo] = useState('');
  const [errorInputCorreo, setErrorInputCorreo] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [restaurando, setRestaurando] = useState(false);
  const [mensaje, setMensaje] = useState<{
    tipo: 'success' | 'error' | 'warning';
    texto: string;
  } | null>(null);

  useEffect(() => {
    setBorrador(clonarCorreosAutorizados(correosAutorizados));
  }, [correosAutorizados]);

  useEffect(() => {
    setNuevoCorreo('');
    setErrorInputCorreo('');
  }, [formActivo]);

  const metaActivo = useMemo(
    () =>
      FORMULARIOS_CORREOS_META.find((m) => m.key === formActivo) || FORMULARIOS_CORREOS_META[0],
    [formActivo]
  );
  const cfgActiva = borrador[formActivo] || DEFAULT_CORREOS_AUTORIZADOS[formActivo];

  const hayCambios = useMemo(
    () => JSON.stringify(borrador) !== JSON.stringify(clonarCorreosAutorizados(correosAutorizados)),
    [borrador, correosAutorizados]
  );

  const actualizarForm = (
    updater: (
      prev: CorreosAutorizadosMap[CorreoAutorizadoFormKey]
    ) => CorreosAutorizadosMap[CorreoAutorizadoFormKey]
  ) => {
    setBorrador((prev) => ({
      ...prev,
      [formActivo]: updater(prev[formActivo] || { correos: [], soloFijos: true }),
    }));
    setMensaje(null);
  };

  const handleToggleSoloFijos = () => {
    actualizarForm((prev) => ({
      ...prev,
      soloFijos: !prev.soloFijos,
    }));
  };

  const handleAgregarCorreos = () => {
    const raw = nuevoCorreo.trim();
    if (!raw) {
      setErrorInputCorreo('Escriba al menos un correo electrónico válido.');
      return;
    }

    const parsed = parsearCorreosTexto(raw);
    if (parsed.invalidos.length > 0) {
      setErrorInputCorreo(
        `Correo(s) con formato inválido: ${parsed.invalidos.join(', ')}`
      );
      return;
    }
    if (parsed.correos.length === 0) {
      setErrorInputCorreo('Escriba al menos un correo electrónico válido.');
      return;
    }

    actualizarForm((prev) => {
      const actuales = prev.correos || [];
      const setLower = new Set(actuales.map((c) => c.toLowerCase()));
      const agregados = parsed.correos.filter((c) => !setLower.has(c.toLowerCase()));
      return {
        ...prev,
        correos: [...actuales, ...agregados],
      };
    });
    setNuevoCorreo('');
    setErrorInputCorreo('');
  };

  const handleQuitarCorreo = (correoTarget: string) => {
    actualizarForm((prev) => ({
      ...prev,
      correos: (prev.correos || []).filter(
        (c) => c.toLowerCase() !== correoTarget.toLowerCase()
      ),
    }));
  };

  const handleGuardarTodo = async () => {
    setGuardando(true);
    setMensaje(null);
    try {
      const res = await onGuardarCorreos(borrador);
      if (res.success) {
        if (res.pendingAppsScriptUpdate) {
          setMensaje({
            tipo: 'warning',
            texto:
              'Correos autorizados guardados en respaldo local. Para sincronizarlos en Google Sheets ("Correos Autorizados"), actualice Google Apps Script e implemente una Nueva versión.',
          });
        } else {
          setMensaje({
            tipo: 'success',
            texto:
              'Correos autorizados guardados y sincronizados correctamente en Google Drive y en la aplicación.',
          });
        }
      } else {
        setMensaje({
          tipo: 'error',
          texto: res.error || 'No se pudieron guardar los correos autorizados.',
        });
      }
    } finally {
      setGuardando(false);
    }
  };

  const handleRestaurar = async (soloActual: boolean) => {
    setRestaurando(true);
    setMensaje(null);
    try {
      const res = await onRestaurarDefecto(soloActual ? formActivo : undefined);
      if (res.success) {
        setMensaje({
          tipo: 'success',
          texto: soloActual
            ? `Se restauraron los correos por defecto para "${metaActivo.nombre}".`
            : 'Se restauraron los correos autorizados por defecto en todos los formularios.',
        });
      } else {
        setMensaje({
          tipo: 'error',
          texto: res.error || 'No se pudieron restaurar los correos por defecto.',
        });
      }
    } finally {
      setRestaurando(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto py-6 px-4 sm:px-6 space-y-6">
      {/* Encabezado */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="h-1.5 bg-[#E60000]" />
        <div className="p-5 sm:p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-[#0a2958] text-white flex items-center justify-center shrink-0 shadow-xs">
              <MailCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-extrabold text-[#0a2958]">
                Correos Autorizados para Notificaciones
              </h2>
              <p className="text-xs text-slate-600 mt-0.5 max-w-2xl">
                Defina los correos electrónicos fijos o predeterminados para el envío de notificaciones y respuestas de cada formulario.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => handleRestaurar(false)}
              disabled={restaurando || guardando}
              className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className={`w-3.5 h-3.5 ${restaurando ? 'animate-spin' : ''}`} />
              <span>Restaurar todos</span>
            </button>
            <button
              type="button"
              onClick={handleGuardarTodo}
              disabled={guardando || restaurando || !hayCambios}
              className="px-4 py-2 rounded-xl bg-[#0a2958] hover:bg-[#0d346e] text-white text-xs font-extrabold inline-flex items-center gap-2 shadow-xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Save className="w-3.5 h-3.5 text-[#E60000]" />
              <span>{guardando ? 'Guardando…' : 'Guardar Cambios'}</span>
            </button>
          </div>
        </div>

        {(mensaje || (!sheetsSupported && needsAppsScriptUpdate)) && (
          <div className="px-5 sm:px-6 pb-5 space-y-2.5">
            {mensaje && (
              <div
                className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
                  mensaje.tipo === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : mensaje.tipo === 'warning'
                    ? 'bg-amber-50 border-amber-200 text-amber-900'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}
              >
                {mensaje.tipo === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                )}
                <span className="font-semibold">{mensaje.texto}</span>
              </div>
            )}

            {!sheetsSupported && needsAppsScriptUpdate && (
              <div className="p-3 rounded-xl border border-amber-200 bg-amber-50 text-amber-900 text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
                <span>
                  El webhook actual de Google Apps Script aún no tiene sincronización con la hoja{' '}
                  <strong>Correos Autorizados</strong>. Los cambios se aplican inmediatamente desde el servidor y se sincronizarán al actualizar el script en Drive.
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Layout de 2 columnas: Lista de formularios + Configurador */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Columna izquierda: Formularios */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 shadow-xs p-3 space-y-1.5">
          <div className="px-2.5 py-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
            Formularios ({FORMULARIOS_CORREOS_META.length})
          </div>
          {FORMULARIOS_CORREOS_META.map((meta) => {
            const cfg = borrador[meta.key] || DEFAULT_CORREOS_AUTORIZADOS[meta.key];
            const activo = formActivo === meta.key;
            const totalCorreos = cfg.correos.length;
            return (
              <button
                key={meta.key}
                type="button"
                onClick={() => setFormActivo(meta.key)}
                className={`w-full text-left px-3.5 py-3 rounded-xl border transition cursor-pointer flex items-center justify-between gap-2 ${
                  activo
                    ? 'bg-[#0a2958] text-white border-[#0a2958] shadow-xs'
                    : 'bg-white text-slate-800 border-slate-200 hover:border-[#0a2958]/40 hover:bg-slate-50'
                }`}
              >
                <div className="min-w-0">
                  <p className="text-xs font-extrabold truncate">{meta.nombre}</p>
                  <p
                    className={`text-[11px] truncate mt-0.5 ${
                      activo ? 'text-slate-200' : 'text-slate-500'
                    }`}
                  >
                    {totalCorreos === 0
                      ? 'Sin correos fijos configurados'
                      : `${totalCorreos} correo${totalCorreos === 1 ? '' : 's'} configurado${
                          totalCorreos === 1 ? '' : 's'
                        }`}
                  </p>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold shrink-0 ${
                    totalCorreos === 0
                      ? activo
                        ? 'bg-white/15 text-slate-200'
                        : 'bg-slate-100 text-slate-500'
                      : cfg.soloFijos
                      ? activo
                        ? 'bg-emerald-400/25 text-emerald-100'
                        : 'bg-emerald-100 text-emerald-800'
                      : activo
                      ? 'bg-amber-400/25 text-amber-100'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {totalCorreos === 0 ? 'Manual' : cfg.soloFijos ? 'Solo fijos' : 'Editable'}
                </span>
              </button>
            );
          })}
        </div>

        {/* Columna derecha: Detalle de correos */}
        <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100">
            <div>
              <h3 className="text-base font-extrabold text-[#0a2958]">{metaActivo.nombre}</h3>
              <p className="text-xs text-slate-500 mt-0.5">{metaActivo.descripcion}</p>
            </div>
            <button
              type="button"
              onClick={() => handleRestaurar(true)}
              disabled={restaurando || guardando}
              className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Restaurar por defecto</span>
            </button>
          </div>

          {/* Banner explicativo según configuración */}
          <div
            className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
              cfgActiva.correos.length === 0
                ? 'bg-slate-50 border-slate-200 text-slate-700'
                : cfgActiva.soloFijos
                ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                : 'bg-amber-50/70 border-amber-200 text-amber-900'
            }`}
          >
            <Info className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="leading-relaxed">
              {cfgActiva.correos.length === 0 ? (
                <span>
                  No hay correos configurados para este formulario. Los usuarios deberán escribir manualmente los destinatarios en el campo <strong>Notificado</strong>.
                </span>
              ) : cfgActiva.soloFijos ? (
                <span>
                  El formulario usará automáticamente estos{' '}
                  <strong>{cfgActiva.correos.length} correo(s) fijo(s)</strong> en modo solo lectura; los usuarios no podrán modificar los destinatarios.
                </span>
              ) : (
                <span>
                  El formulario precargará estos{' '}
                  <strong>{cfgActiva.correos.length} correo(s)</strong> como sugerencia inicial en el campo <strong>Notificado</strong>, permitiendo editarlos antes de enviar.
                </span>
              )}
            </div>
          </div>

          {/* Interruptor: Solo correos fijos */}
          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 flex items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              {cfgActiva.soloFijos ? (
                <Lock className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <Unlock className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              )}
              <div>
                <p className="text-xs font-extrabold text-slate-800">
                  Bloquear como correos fijos en el formulario
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Si está activo y hay al menos un correo agregado, el destinatario queda fijo y en solo lectura para quien diligencia la solicitud.
                </p>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={cfgActiva.soloFijos}
              onClick={handleToggleSoloFijos}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                cfgActiva.soloFijos ? 'bg-emerald-600' : 'bg-slate-300'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition ${
                  cfgActiva.soloFijos ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* Agregar correos */}
          <div className="space-y-3">
            <div>
              <label className="text-xs font-extrabold text-slate-800 flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-[#0a2958]" />
                <span>Correos destinatarios ({cfgActiva.correos.length})</span>
              </label>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Agregue uno o varios correos electrónicos separados por coma (<code>,</code>) o punto y coma (<code>;</code>).
              </p>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                inputMode="email"
                value={nuevoCorreo}
                onChange={(e) => {
                  setNuevoCorreo(e.target.value);
                  if (errorInputCorreo) setErrorInputCorreo('');
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAgregarCorreos();
                  }
                }}
                placeholder="Ej. responsable@mg-consultores.com, copia@mg-consultores.com"
                className={`flex-1 min-w-0 px-3.5 py-2.5 text-xs rounded-xl border font-medium outline-hidden ${
                  errorInputCorreo
                    ? 'border-rose-400 bg-rose-50/40 text-slate-900'
                    : 'border-slate-300 focus:border-[#0a2958] text-slate-800'
                }`}
              />
              <button
                type="button"
                onClick={handleAgregarCorreos}
                className="px-4 py-2.5 rounded-xl bg-[#0a2958] hover:bg-[#0d346e] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Agregar</span>
              </button>
            </div>

            {errorInputCorreo && (
              <p className="text-[11px] font-semibold text-[#E60000]">{errorInputCorreo}</p>
            )}

            <div className="flex flex-wrap gap-2 pt-1">
              {cfgActiva.correos.length === 0 ? (
                <span className="text-xs text-slate-400 italic">
                  Sin correos configurados para este formulario.
                </span>
              ) : (
                cfgActiva.correos.map((correo) => (
                  <span
                    key={correo}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0a2958]/10 text-[#0a2958] text-xs font-bold border border-[#0a2958]/20"
                  >
                    <Mail className="w-3 h-3 shrink-0 text-[#0a2958]" />
                    <span className="break-all">{correo}</span>
                    <button
                      type="button"
                      onClick={() => handleQuitarCorreo(correo)}
                      className="p-0.5 rounded hover:text-[#E60000] cursor-pointer"
                      aria-label={`Quitar correo ${correo}`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </span>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
