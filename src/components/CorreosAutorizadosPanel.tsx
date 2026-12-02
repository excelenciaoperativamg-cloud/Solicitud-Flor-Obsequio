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
  Flower2,
  CopyCheck,
  Building2,
} from 'lucide-react';
import {
  CorreoAutorizadoConfig,
  CorreoAutorizadoFormKey,
  CorreosAutorizadosMap,
  CorreosPorProductoMap,
  GrupoProductoCorreoKey,
} from '../types';
import {
  FORMULARIOS_CORREOS_META,
  GRUPOS_PRODUCTO_CORREO_META,
  DEFAULT_CORREOS_AUTORIZADOS,
  clonarCorreosAutorizados,
  parsearCorreosTexto,
  unirCopiaGerenciaPorProducto,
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

type InputKey =
  | `to:${GrupoProductoCorreoKey}`
  | `cc:${GrupoProductoCorreoKey}`;

const EMPTY_INPUTS: Record<InputKey, string> = {
  'to:alstroemeria': '',
  'to:clavel': '',
  'to:rosa-bouquet-gypso': '',
  'cc:alstroemeria': '',
  'cc:clavel': '',
  'cc:rosa-bouquet-gypso': '',
};

function contarTotalCorreosConfig(cfg: CorreoAutorizadoConfig): number {
  const unicos = new Set<string>();
  for (const g of GRUPOS_PRODUCTO_CORREO_META) {
    for (const c of cfg.porProducto?.[g.key] || []) {
      unicos.add(c.toLowerCase());
    }
  }
  return unicos.size;
}

function contarGruposConfigurados(cfg: CorreoAutorizadoConfig): number {
  return GRUPOS_PRODUCTO_CORREO_META.filter((g) => (cfg.porProducto?.[g.key] || []).length > 0).length;
}

function contarGerenciasConfiguradas(cfg: CorreoAutorizadoConfig): number {
  return GRUPOS_PRODUCTO_CORREO_META.filter(
    (g) => (cfg.copiaGerenciaPorProducto?.[g.key] || []).length > 0
  ).length;
}

function resumenGerenciasTexto(cfg: CorreoAutorizadoConfig): string {
  const partes: string[] = [];
  for (const g of GRUPOS_PRODUCTO_CORREO_META) {
    const lista = cfg.copiaGerenciaPorProducto?.[g.key] || [];
    if (lista.length > 0) {
      partes.push(`${g.gerenciaLabel}: ${lista.join(', ')}`);
    }
  }
  return partes.join(' | ');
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
  const [inputsCorreo, setInputsCorreo] = useState<Record<InputKey, string>>(EMPTY_INPUTS);
  const [erroresInput, setErroresInput] = useState<Partial<Record<InputKey, string>>>({});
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
    setInputsCorreo(EMPTY_INPUTS);
    setErroresInput({});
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

  const actualizarForm = (updater: (prev: CorreoAutorizadoConfig) => CorreoAutorizadoConfig) => {
    setBorrador((prev) => ({
      ...prev,
      [formActivo]: updater(prev[formActivo] || DEFAULT_CORREOS_AUTORIZADOS[formActivo]),
    }));
    setMensaje(null);
  };

  const handleToggleSoloFijos = () => {
    actualizarForm((prev) => ({
      ...prev,
      soloFijos: !prev.soloFijos,
    }));
  };

  const handleAgregarCorreos = (target: InputKey) => {
    const raw = (inputsCorreo[target] || '').trim();
    if (!raw) {
      setErroresInput((prev) => ({
        ...prev,
        [target]: 'Escriba al menos un correo electrónico válido.',
      }));
      return;
    }

    const parsed = parsearCorreosTexto(raw);
    if (parsed.invalidos.length > 0) {
      setErroresInput((prev) => ({
        ...prev,
        [target]: `Correo(s) con formato inválido: ${parsed.invalidos.join(', ')}`,
      }));
      return;
    }
    if (parsed.correos.length === 0) {
      setErroresInput((prev) => ({
        ...prev,
        [target]: 'Escriba al menos un correo electrónico válido.',
      }));
      return;
    }

    const [tipo, grupoKey] = target.split(':') as ['to' | 'cc', GrupoProductoCorreoKey];

    actualizarForm((prev) => {
      if (tipo === 'cc') {
        const actuales = prev.copiaGerenciaPorProducto?.[grupoKey] || [];
        const setLower = new Set(actuales.map((c) => c.toLowerCase()));
        const agregados = parsed.correos.filter((c) => !setLower.has(c.toLowerCase()));
        const siguienteCcPorProducto: CorreosPorProductoMap = {
          ...prev.copiaGerenciaPorProducto,
          [grupoKey]: [...actuales, ...agregados],
        };
        return {
          ...prev,
          copiaGerenciaPorProducto: siguienteCcPorProducto,
          copiaGerencia: unirCopiaGerenciaPorProducto(siguienteCcPorProducto),
        };
      }

      const actuales = prev.porProducto?.[grupoKey] || [];
      const setLower = new Set(actuales.map((c) => c.toLowerCase()));
      const agregados = parsed.correos.filter((c) => !setLower.has(c.toLowerCase()));
      return {
        ...prev,
        porProducto: {
          ...prev.porProducto,
          [grupoKey]: [...actuales, ...agregados],
        },
      };
    });

    setInputsCorreo((prev) => ({ ...prev, [target]: '' }));
    setErroresInput((prev) => {
      const next = { ...prev };
      delete next[target];
      return next;
    });
  };

  const handleQuitarCorreo = (target: InputKey, correoTarget: string) => {
    const [tipo, grupoKey] = target.split(':') as ['to' | 'cc', GrupoProductoCorreoKey];

    actualizarForm((prev) => {
      if (tipo === 'cc') {
        const actuales = prev.copiaGerenciaPorProducto?.[grupoKey] || [];
        const siguienteCcPorProducto: CorreosPorProductoMap = {
          ...prev.copiaGerenciaPorProducto,
          [grupoKey]: actuales.filter((c) => c.toLowerCase() !== correoTarget.toLowerCase()),
        };
        return {
          ...prev,
          copiaGerenciaPorProducto: siguienteCcPorProducto,
          copiaGerencia: unirCopiaGerenciaPorProducto(siguienteCcPorProducto),
        };
      }
      const actuales = prev.porProducto?.[grupoKey] || [];
      return {
        ...prev,
        porProducto: {
          ...prev.porProducto,
          [grupoKey]: actuales.filter((c) => c.toLowerCase() !== correoTarget.toLowerCase()),
        },
      };
    });
  };

  const handleAplicarGerenciasATodos = () => {
    const ccActiva: CorreosPorProductoMap = {
      alstroemeria: [...(cfgActiva.copiaGerenciaPorProducto?.alstroemeria || [])],
      clavel: [...(cfgActiva.copiaGerenciaPorProducto?.clavel || [])],
      'rosa-bouquet-gypso': [...(cfgActiva.copiaGerenciaPorProducto?.['rosa-bouquet-gypso'] || [])],
    };
    const ccUnificada = unirCopiaGerenciaPorProducto(ccActiva);

    setBorrador((prev) => {
      const next = { ...prev };
      for (const meta of FORMULARIOS_CORREOS_META) {
        const cur = next[meta.key] || DEFAULT_CORREOS_AUTORIZADOS[meta.key];
        next[meta.key] = {
          ...cur,
          copiaGerenciaPorProducto: {
            alstroemeria: [...ccActiva.alstroemeria],
            clavel: [...ccActiva.clavel],
            'rosa-bouquet-gypso': [...ccActiva['rosa-bouquet-gypso']],
          },
          copiaGerencia: [...ccUnificada],
        };
      }
      return next;
    });

    setMensaje({
      tipo: 'success',
      texto:
        ccUnificada.length > 0
          ? 'Se aplicaron las copias de Gerencia (HA, SC y MG) a los 4 formularios. Recuerde guardar los cambios.'
          : 'Se limpiaron las copias de Gerencia en los 4 formularios. Recuerde guardar los cambios.',
    });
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
              'Correos autorizados guardados en respaldo local. Para sincronizar las columnas por producto y copia a cada Gerencia (HA, SC, MG) en Google Sheets, actualice Google Apps Script e implemente una Nueva versión.',
          });
        } else {
          setMensaje({
            tipo: 'success',
            texto:
              'Correos autorizados por producto y copias por Gerencia (HA, SC, MG) guardados y sincronizados correctamente en Google Drive.',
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

  const totalGruposActivos = contarGruposConfigurados(cfgActiva);
  const totalCorreosProductos = contarTotalCorreosConfig(cfgActiva);
  const totalGerenciasActivas = contarGerenciasConfiguradas(cfgActiva);
  const resumenGerencias = resumenGerenciasTexto(cfgActiva);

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
                Correos Autorizados por Producto y Gerencia
              </h2>
              <p className="text-xs text-slate-600 mt-0.5 max-w-2xl">
                Defina los destinatarios (<strong>Para</strong>) y la copia a Gerencia (<strong>CC</strong>) independiente para cada producto: Gerencia HA (Alstroemeria y copia de Gypso), Gerencia SC (Clavel) y Gerencia MG (Rosa, Rosa Color, Rosa Roja, Bouquet y Gypso).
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
                  El webhook actual de Google Apps Script aún no tiene sincronización con las columnas de copia por Gerencia (HA / SC / MG) en la hoja{' '}
                  <strong>Correos Autorizados</strong>. Copie el script actualizado desde <strong>Google Drive</strong> e implemente una <strong>Nueva versión</strong>.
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
            const gruposCfg = contarGruposConfigurados(cfg);
            const gerenciasCfg = contarGerenciasConfiguradas(cfg);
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
                    {gruposCfg === 0 ? 'Sin correos' : `${gruposCfg}/3 productos`}
                    {gerenciasCfg > 0 ? ` · ${gerenciasCfg}/3 CC Gerencia` : ''}
                  </p>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold shrink-0 ${
                    gruposCfg === 0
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
                  {gruposCfg === 0 ? 'Manual' : cfg.soloFijos ? 'Solo fijos' : 'Editable'}
                </span>
              </button>
            );
          })}
        </div>

        {/* Columna derecha: Detalle por producto y Gerencia */}
        <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-5">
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

          {/* Banner explicativo */}
          <div
            className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
              totalCorreosProductos === 0
                ? 'bg-slate-50 border-slate-200 text-slate-700'
                : cfgActiva.soloFijos
                ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                : 'bg-amber-50/70 border-amber-200 text-amber-900'
            }`}
          >
            <Info className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="leading-relaxed">
              {totalGruposActivos === 0 ? (
                <span>
                  No hay destinatarios por producto configurados. Los usuarios deberán escribir manualmente los destinatarios en el campo <strong>Notificado</strong>
                  {totalGerenciasActivas > 0 ? ` (${resumenGerencias}).` : '.'}
                </span>
              ) : cfgActiva.soloFijos ? (
                <span>
                  El formulario enviará automáticamente a los destinatarios del producto (<strong>{totalGruposActivos}/3 grupos configurados</strong>) en modo solo lectura
                  {totalGerenciasActivas > 0
                    ? `, con copia automática (CC) a la Gerencia de cada producto (${totalGerenciasActivas}/3 configuradas).`
                    : '.'}
                </span>
              ) : (
                <span>
                  El formulario precargará los correos del producto como sugerencia editable en el campo <strong>Notificado</strong>
                  {totalGerenciasActivas > 0
                    ? ` y enviará copia (CC) a la Gerencia del producto (${totalGerenciasActivas}/3 configuradas).`
                    : '.'}
                </span>
              )}
            </div>
          </div>

          {/* Regla Gypso */}
          <div className="p-3 rounded-xl border border-blue-200 bg-blue-50/60 text-[#0a2958] text-xs flex items-start gap-2.5">
            <Building2 className="w-4 h-4 shrink-0 mt-0.5 text-[#0a2958]" />
            <span className="leading-relaxed">
              <strong>Regla Gypso:</strong> Cuando se solicite <strong>Gypso</strong>, se notificará (Para / TO) únicamente a <strong>Destinatarios (Sede MG — Para / TO)</strong>, enviando copia automática (CC) a <strong>Gerencia MG</strong> y <strong>Gerencia HA</strong> sin duplicados.
            </span>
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
                  Si está activo y el producto seleccionado tiene destinatarios agregados, quedan fijos y en solo lectura para quien diligencia la solicitud.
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

          {/* Tarjetas por Producto y Gerencia */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-extrabold text-[#0a2958] uppercase tracking-wider flex items-center gap-1.5">
                  <Flower2 className="w-3.5 h-3.5 text-[#E60000]" />
                  <span>Destinatarios (Para) y Copia a Gerencia (CC) por Producto</span>
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Agregue uno o varios correos separados por coma (<code>,</code>) o punto y coma (<code>;</code>).
                </p>
              </div>

              <button
                type="button"
                onClick={handleAplicarGerenciasATodos}
                className="px-2.5 py-1.5 rounded-lg border border-[#0a2958]/25 bg-white hover:bg-[#0a2958] hover:text-white text-[#0a2958] text-[11px] font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
              >
                <CopyCheck className="w-3.5 h-3.5" />
                <span>Aplicar estas Gerencias (HA/SC/MG) a los 4 formularios</span>
              </button>
            </div>

            {GRUPOS_PRODUCTO_CORREO_META.map((grupoMeta) => {
              const toKey: InputKey = `to:${grupoMeta.key}`;
              const ccKey: InputKey = `cc:${grupoMeta.key}`;
              const listaTo = cfgActiva.porProducto?.[grupoMeta.key] || [];
              const listaCc = cfgActiva.copiaGerenciaPorProducto?.[grupoMeta.key] || [];
              const errTo = erroresInput[toKey];
              const errCc = erroresInput[ccKey];

              return (
                <div
                  key={grupoMeta.key}
                  className="p-4 rounded-xl border border-slate-200 bg-slate-50/40 space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-200/80">
                    <div>
                      <p className="text-xs font-extrabold text-[#0a2958] flex flex-wrap items-center gap-2">
                        <span>{grupoMeta.nombre}</span>
                        <span className="px-2 py-0.5 rounded-md bg-slate-200/80 text-slate-700 text-[10px] font-bold">
                          {grupoMeta.sedeLabel} · {grupoMeta.gerenciaLabel}
                        </span>
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">{grupoMeta.subtitulo}</p>
                    </div>
                    <span className="text-[11px] font-bold text-slate-500">
                      {listaTo.length} Para · {listaCc.length} CC
                    </span>
                  </div>

                  {/* Destinatarios (Para / TO) */}
                  <div className="space-y-2">
                    <label className="block text-[11px] font-extrabold text-[#0a2958] uppercase tracking-wide">
                      Destinatarios ({grupoMeta.sedeLabel} — Para / TO)
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        inputMode="email"
                        value={inputsCorreo[toKey]}
                        onChange={(e) => {
                          const val = e.target.value;
                          setInputsCorreo((prev) => ({ ...prev, [toKey]: val }));
                          if (errTo) {
                            setErroresInput((prev) => {
                              const next = { ...prev };
                              delete next[toKey];
                              return next;
                            });
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAgregarCorreos(toKey);
                          }
                        }}
                        placeholder={`Destinatarios para ${grupoMeta.nombre}...`}
                        className={`flex-1 min-w-0 px-3 py-2 text-xs rounded-xl border font-medium bg-white outline-hidden ${
                          errTo
                            ? 'border-rose-400 bg-rose-50/40 text-slate-900'
                            : 'border-slate-300 focus:border-[#0a2958] text-slate-800'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => handleAgregarCorreos(toKey)}
                        className="px-3.5 py-2 rounded-xl bg-[#0a2958] hover:bg-[#0d346e] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Agregar</span>
                      </button>
                    </div>

                    {errTo && <p className="text-[11px] font-semibold text-[#E60000]">{errTo}</p>}

                    <div className="flex flex-wrap gap-2">
                      {listaTo.length === 0 ? (
                        <span className="text-[11px] text-slate-400 italic">
                          Sin destinatarios asignados para este grupo.
                        </span>
                      ) : (
                        listaTo.map((correo) => (
                          <span
                            key={correo}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#0a2958]/10 text-[#0a2958] text-xs font-bold border border-[#0a2958]/20"
                          >
                            <Mail className="w-3 h-3 shrink-0 text-[#0a2958]" />
                            <span className="break-all">{correo}</span>
                            <button
                              type="button"
                              onClick={() => handleQuitarCorreo(toKey, correo)}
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

                  {/* Copia a Gerencia (CC) */}
                  <div className="pt-3 border-t border-slate-200/70 space-y-2">
                    <label className="block text-[11px] font-extrabold text-[#0a2958] uppercase tracking-wide">
                      Copia a {grupoMeta.gerenciaLabel} (CC)
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        inputMode="email"
                        value={inputsCorreo[ccKey]}
                        onChange={(e) => {
                          const val = e.target.value;
                          setInputsCorreo((prev) => ({ ...prev, [ccKey]: val }));
                          if (errCc) {
                            setErroresInput((prev) => {
                              const next = { ...prev };
                              delete next[ccKey];
                              return next;
                            });
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAgregarCorreos(ccKey);
                          }
                        }}
                        placeholder={`Correo(s) en copia para ${grupoMeta.gerenciaLabel}...`}
                        className={`flex-1 min-w-0 px-3 py-2 text-xs rounded-xl border font-medium bg-white outline-hidden ${
                          errCc
                            ? 'border-rose-400 bg-rose-50/40 text-slate-900'
                            : 'border-slate-300 focus:border-[#0a2958] text-slate-800'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => handleAgregarCorreos(ccKey)}
                        className="px-3.5 py-2 rounded-xl border border-[#0a2958] bg-white hover:bg-[#0a2958] hover:text-white text-[#0a2958] text-xs font-bold inline-flex items-center gap-1 cursor-pointer shrink-0 transition"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Agregar CC</span>
                      </button>
                    </div>

                    {errCc && <p className="text-[11px] font-semibold text-[#E60000]">{errCc}</p>}

                    <div className="flex flex-wrap gap-2">
                      {listaCc.length === 0 ? (
                        <span className="text-[11px] text-slate-400 italic">
                          Sin copia configurada para {grupoMeta.gerenciaLabel}.
                        </span>
                      ) : (
                        listaCc.map((correo) => (
                          <span
                            key={correo}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white text-[#0a2958] text-xs font-bold border border-[#0a2958]/25 shadow-2xs"
                          >
                            <span className="text-[10px] font-extrabold text-[#E60000]">CC</span>
                            <span className="break-all">{correo}</span>
                            <button
                              type="button"
                              onClick={() => handleQuitarCorreo(ccKey, correo)}
                              className="p-0.5 rounded hover:text-[#E60000] cursor-pointer"
                              aria-label={`Quitar copia ${correo}`}
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </span>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
