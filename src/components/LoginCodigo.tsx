import React, { useState } from 'react';
import { RefreshCw, ShieldCheck, ArrowLeft, Eye, EyeOff } from 'lucide-react';
import { AdminPermisosConfig, TrabajadorMaestro } from '../types';
import {
  DEFAULT_ADMIN_PERMISOS_CONFIG,
  esAdministradorSistema,
  getAdminPermisosConfigCache,
} from '../utils/roles';
import { verifyAdminCedulaApi } from '../services/apiClient';

interface LoginCodigoProps {
  maestro: TrabajadorMaestro[];
  adminConfig?: AdminPermisosConfig;
  permisosSincronizados?: boolean;
  cargando: boolean;
  sincronizando?: boolean;
  maestroSincronizado?: boolean;
  onRefrescarMaestro?: () => Promise<TrabajadorMaestro[]>;
  onRefrescarPermisos?: () => Promise<AdminPermisosConfig>;
  onIngresar: (trabajador: TrabajadorMaestro) => void;
}

export const LoginCodigo: React.FC<LoginCodigoProps> = ({
  maestro,
  adminConfig,
  permisosSincronizados = false,
  cargando,
  sincronizando = false,
  maestroSincronizado = false,
  onRefrescarMaestro,
  onRefrescarPermisos,
  onIngresar,
}) => {
  const [codigo, setCodigo] = useState('');
  const [adminPendiente, setAdminPendiente] = useState<TrabajadorMaestro | null>(null);
  const [cedula, setCedula] = useState('');
  const [mostrarCedula, setMostrarCedula] = useState(false);
  const [error, setError] = useState('');
  const [validandoIngreso, setValidandoIngreso] = useState(false);

  const volverACodigo = () => {
    setAdminPendiente(null);
    setCedula('');
    setMostrarCedula(false);
    setError('');
  };

  const ingresar = async (e: React.FormEvent) => {
    e.preventDefault();

    if (adminPendiente) {
      const cedulaLimpia = cedula.replace(/\D/g, '').trim();
      if (!cedulaLimpia) {
        setError('Digite su número de cédula para continuar.');
        return;
      }

      setValidandoIngreso(true);
      setError('');
      try {
        const res = await verifyAdminCedulaApi({
          codigo: adminPendiente.codigo,
          cedula: cedulaLimpia,
        });
        if (!res.success || (!res.verified && res.requiresCedula !== false)) {
          setError(res.error || 'El número de cédula no coincide con el registro del administrador.');
          return;
        }
        onIngresar(adminPendiente);
      } finally {
        setValidandoIngreso(false);
      }
      return;
    }

    const limpio = codigo.trim().toLowerCase();
    if (!limpio) {
      setError('Escriba su código');
      return;
    }

    let listaActual = maestro;
    let adminConfigVigente =
      adminConfig || getAdminPermisosConfigCache() || DEFAULT_ADMIN_PERMISOS_CONFIG;

    // Si aún no termina de sincronizar con Google Sheets o no encontró el código, refrescar primero
    const existeEnLista = listaActual.some(
      (t) => String(t.codigo).trim().toLowerCase() === limpio && t.activo !== false
    );

    const necesitaRefrescarMaestro = (!maestroSincronizado || !existeEnLista) && onRefrescarMaestro;
    const necesitaRefrescarPermisos = !permisosSincronizados && onRefrescarPermisos;

    if (necesitaRefrescarMaestro || necesitaRefrescarPermisos) {
      setValidandoIngreso(true);
      try {
        const [fresca, configFresca] = await Promise.all([
          necesitaRefrescarMaestro ? onRefrescarMaestro!().catch(() => []) : Promise.resolve([]),
          necesitaRefrescarPermisos
            ? onRefrescarPermisos!().catch(() => adminConfigVigente)
            : Promise.resolve(adminConfigVigente),
        ]);
        if (fresca && fresca.length > 0) {
          listaActual = fresca;
        }
        if (configFresca) {
          adminConfigVigente = configFresca;
        }
      } finally {
        setValidandoIngreso(false);
      }
    }

    const encontrado = listaActual.find(
      (t) => String(t.codigo).trim().toLowerCase() === limpio && t.activo !== false
    );
    if (!encontrado) {
      setError('Ese código no está en el maestro. Verifique e intente de nuevo.');
      return;
    }

    const esAdmin = esAdministradorSistema(encontrado, adminConfigVigente);
    const requiereCedula = esAdmin && adminConfigVigente.requerirCedula !== false;

    if (requiereCedula) {
      setAdminPendiente(encontrado);
      setCedula('');
      setMostrarCedula(false);
      setError('');
      return;
    }

    onIngresar(encontrado);
  };

  return (
    <div className="min-h-[70vh] flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-lg">
        {/* Banner ilustración Flor de Obsequio */}
        <div className="relative mb-4 rounded-2xl overflow-hidden border border-slate-200 shadow-sm bg-white">
          <img
            src="/assets/aistudio/login-banner-sm.jpg"
            alt="Flor de Obsequio — equipo MG Poscosecha"
            className="w-full h-auto block"
          />
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#061a3a] via-[#0a2958]/92 to-transparent pt-7 pb-3 px-4">
            <p className="text-sm text-white text-center leading-snug font-medium drop-shadow-xs">
              Solicitudes solo <strong className="font-bold text-amber-300">lunes y martes</strong>; entrega el{' '}
              <strong className="font-bold text-amber-300">viernes</strong>. Un ramo por persona cada 15 días.
            </p>
          </div>
        </div>

        <form
          onSubmit={ingresar}
          className="w-full bg-white border border-slate-200 rounded-2xl shadow-sm p-6"
        >
          {!adminPendiente ? (
            <>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">Código</label>
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                autoFocus
                value={codigo}
                onChange={(e) => {
                  const soloNumeros = e.target.value.replace(/\D/g, '');
                  setCodigo(soloNumeros);
                  setError('');
                }}
                placeholder="Digite su código de nómina"
                className="w-full px-3.5 py-3 text-sm rounded-xl border border-slate-300 font-mono font-bold focus:border-[#0a2958] focus:ring-2 focus:ring-[#0a2958]/20 outline-hidden"
              />
            </>
          ) : (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-[#0a2958]/[0.04] border border-[#0a2958]/15 flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-[#0a2958] text-white flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#E60000]">
                      Verificación de Administrador
                    </div>
                    <div className="text-xs font-extrabold text-[#0a2958] truncate">
                      <span className="font-mono mr-1.5">{adminPendiente.codigo}</span>
                      {adminPendiente.nombre}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {adminPendiente.cargo || 'Administrador del Sistema'}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={volverACodigo}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0a2958] hover:underline shrink-0 cursor-pointer"
                >
                  <ArrowLeft className="w-3 h-3" />
                  <span>Cambiar</span>
                </button>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Número de Cédula
                </label>
                <div className="relative">
                  <input
                    type={mostrarCedula ? 'text' : 'password'}
                    inputMode="numeric"
                    pattern="[0-9]*"
                    autoFocus
                    autoComplete="off"
                    value={cedula}
                    onChange={(e) => {
                      const soloNumeros = e.target.value.replace(/\D/g, '');
                      setCedula(soloNumeros);
                      setError('');
                    }}
                    placeholder="Digite su número de cédula"
                    className="w-full pl-3.5 pr-10 py-3 text-sm rounded-xl border border-slate-300 font-mono font-bold focus:border-[#0a2958] focus:ring-2 focus:ring-[#0a2958]/20 outline-hidden"
                  />
                  <button
                    type="button"
                    onClick={() => setMostrarCedula((prev) => !prev)}
                    aria-label={mostrarCedula ? 'Ocultar cédula' : 'Mostrar cédula'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#0a2958] cursor-pointer"
                  >
                    {mostrarCedula ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 mt-1.5">
                  Por seguridad, los administradores deben confirmar su cédula registrada en el Maestro.
                </p>
              </div>
            </div>
          )}

          {error && <p className="text-[11px] text-[#E60000] font-semibold mt-2">{error}</p>}

          <button
            type="submit"
            disabled={cargando || validandoIngreso}
            className="mt-4 w-full py-3 rounded-xl bg-[#0a2958] hover:bg-[#0d346e] text-white text-sm font-bold disabled:opacity-60 cursor-pointer flex items-center justify-center gap-2 transition-colors"
          >
            {validandoIngreso ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>
                  {adminPendiente ? 'Verificando cédula…' : 'Sincronizando maestro…'}
                </span>
              </>
            ) : cargando ? (
              'Cargando maestro…'
            ) : adminPendiente ? (
              'Verificar e ingresar'
            ) : (
              'Entrar al formulario'
            )}
          </button>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
            {sincronizando ? (
              <span className="inline-flex items-center gap-1.5 text-[#0a2958] font-semibold">
                <RefreshCw className="w-3 h-3 animate-spin" />
                Sincronizando maestro con Google Drive…
              </span>
            ) : (
              <span>
                {maestro.length} trabajadores en el maestro
                {maestroSincronizado ? ' · Actualizado' : ''}
              </span>
            )}

            {!adminPendiente && !sincronizando && !maestroSincronizado && onRefrescarMaestro && (
              <button
                type="button"
                onClick={() => {
                  onRefrescarMaestro().catch(() => {});
                }}
                className="inline-flex items-center gap-1 text-[#0a2958] font-bold hover:underline cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Sincronizar ahora</span>
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};
