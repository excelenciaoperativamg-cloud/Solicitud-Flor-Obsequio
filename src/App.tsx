/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { User } from 'firebase/auth';
import { Navbar } from './components/Navbar';
import { SolicitudForm } from './components/SolicitudForm';
import { SolicitudIntExtForm } from './components/SolicitudIntExtForm';
import { EspecialesPersonalForm } from './components/EspecialesPersonalForm';
import { SolicitudComunidadForm } from './components/SolicitudComunidadForm';
import { ObsequioVisitantesForm } from './components/ObsequioVisitantesForm';
import { ConsolidadoModule, ModuloConsolidadoKey } from './components/ConsolidadoModule';
import { SolicitudesTable } from './components/SolicitudesTable';
import { MaestroTrabajadores } from './components/MaestroTrabajadores';
import { PermisosFormulariosPanel } from './components/PermisosFormulariosPanel';
import { CorreosAutorizadosPanel } from './components/CorreosAutorizadosPanel';
import { BloqueosTemporadaPanel } from './components/BloqueosTemporadaPanel';
import { LoginCodigo } from './components/LoginCodigo';
import { DriveConfigModal } from './components/DriveConfigModal';
import { SidebarNavegacion, TabNavegacion } from './components/SidebarNavegacion';
import {
  SolicitudFlor,
  SolicitudIntExt,
  EspecialPersonal,
  SolicitudComunidad,
  ObsequioVisitante,
  TrabajadorMaestro,
  FormularioPermisoKey,
  PermisosFormulariosMap,
  AdminPermisosConfig,
  CorreoAutorizadoFormKey,
  CorreosAutorizadosMap,
  EstadoEntregaSolicitud,
  EstadoSolicitudGeneral,
  BloqueoTemporadaProducto,
} from './types';
import {
  TRABAJADORES_INICIALES,
} from './data/initialData';
import {
  initAuth,
  getAccessToken,
} from './services/firebaseAuth';
import {
  fetchSolicitudesApi,
  createSolicitudApi,
  updateReclamoRamoApi,
  fetchSolicitudesIntExtApi,
  createSolicitudIntExtApi,
  updateEstadoIntExtApi,
  fetchEspecialesPersonalApi,
  createEspecialesPersonalApi,
  updateEstadoEspecialPersonalApi,
  EstadoEspecialPersonal,
  fetchSolicitudComunidadApi,
  createSolicitudComunidadApi,
  updateEstadoSolicitudComunidadApi,
  fetchObsequioVisitantesApi,
  createObsequioVisitantesApi,
  updateEstadoObsequioVisitantesApi,
  fetchPermisosFormulariosApi,
  savePermisosFormulariosApi,
  restoreDefaultPermisosApi,
  getPermisosLocalCache,
  getAdminPermisosConfigLocalCache,
  fetchCorreosAutorizadosApi,
  saveCorreosAutorizadosApi,
  restoreDefaultCorreosAutorizadosApi,
  getCorreosAutorizadosLocalCache,
  fetchBloqueosTemporadaApi,
  saveBloqueosTemporadaApi,
  getBloqueosTemporadaLocalCache,
  fetchMaestroApi,
  fetchMaestroConEstadoApi,
  getMaestroLocalCache,
  addTrabajadorApi,
  importMaestroBulkApi,
  getDriveConfigApi,
  updateDriveConfigApi,
  testDriveWebhookApi,
  syncMaestroFromDriveApi,
  DriveConfig,
  EmailNotificationResult,
} from './services/apiClient';
import {
  getOrCreateSpreadsheet,
  fetchMaestroFromDrive,
} from './services/googleDriveSheets';
import {
  esAdministradorSistema,
  puedeVerHojaMaestro,
  puedeVerSolicitudPersonal,
  puedeVerResumenSolicitud,
  puedeVerSolicitudIntExt,
  puedeVerEspecialesPersonal,
  puedeVerSolicitudComunidad,
  puedeVerObsequioVisitantes,
  puedeVerConsolidado,
  setPermisosFormulariosCache,
  setAdminPermisosConfigCache,
} from './utils/roles';

function combinarMaestroLista(
  base: TrabajadorMaestro[],
  actualizados: TrabajadorMaestro[]
): TrabajadorMaestro[] {
  const mapa = new Map<string, TrabajadorMaestro>();
  for (const t of base) {
    mapa.set(t.codigo.trim().toUpperCase(), t);
  }
  for (const t of actualizados) {
    mapa.set(t.codigo.trim().toUpperCase(), t);
  }
  return Array.from(mapa.values());
}

export default function App() {
  const [activeTab, setActiveTab] = useState<TabNavegacion>('formulario');
  const [menuMovilAbierto, setMenuMovilAbierto] = useState(false);

  // Estados de autenticación Google (opcional para administrador)
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [spreadsheetId, setSpreadsheetId] = useState<string | null>(null);
  const [spreadsheetLink, setSpreadsheetLink] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncToast, setSyncToast] = useState<string | null>(null);
  const [isDriveModalOpen, setIsDriveModalOpen] = useState(false);

  // Configuración de Google Drive automática (Webhook sin pedir correo)
  const [driveConfig, setDriveConfig] = useState<DriveConfig>({
    webhookUrl: 'https://script.google.com/macros/s/AKfycbyombeZp7panywXAoIq8Q0cSjliwnOoPt3lUlH4R-h8YAoOvsCZNZrW7shziRJl92E7/exec',
    spreadsheetUrl: 'https://docs.google.com/spreadsheets/d/1ecAKLTKJ-qrIWMGI5Rk1SpxhlTpfY6k5Gkyl4b5efzA/edit',
    syncEnabled: true,
  });
  const [sesion, setSesion] = useState<TrabajadorMaestro | null>(null);

  // Datos principales (siembra inmediata con caché local del último maestro sincronizado)
  const [maestro, setMaestro] = useState<TrabajadorMaestro[]>(() =>
    combinarMaestroLista(TRABAJADORES_INICIALES, getMaestroLocalCache())
  );
  const [sincronizandoMaestroInicial, setSincronizandoMaestroInicial] = useState<boolean>(true);
  const [maestroSincronizadoDrive, setMaestroSincronizadoDrive] = useState<boolean>(false);
  const maestroSyncInFlightRef = React.useRef<Promise<TrabajadorMaestro[]> | null>(null);

  const [solicitudes, setSolicitudes] = useState<SolicitudFlor[]>([]);
  const [solicitudesIntExt, setSolicitudesIntExt] = useState<SolicitudIntExt[]>([]);
  const [intExtSheetsSupported, setIntExtSheetsSupported] = useState<boolean>(true);
  const [intExtEmailSupported, setIntExtEmailSupported] = useState<boolean>(true);
  const [intExtSheetActual, setIntExtSheetActual] = useState<string>('');
  const [intExtSheetMismatch, setIntExtSheetMismatch] = useState<boolean>(false);

  const [solicitudesEspecialesPersonal, setSolicitudesEspecialesPersonal] = useState<EspecialPersonal[]>([]);
  const [epSheetsSupported, setEpSheetsSupported] = useState<boolean>(true);
  const [epEmailSupported, setEpEmailSupported] = useState<boolean>(true);
  const [epSheetActual, setEpSheetActual] = useState<string>('');
  const [epNeedsAppsScriptUpdate, setEpNeedsAppsScriptUpdate] = useState<boolean>(false);

  const [solicitudesComunidad, setSolicitudesComunidad] = useState<SolicitudComunidad[]>([]);
  const [scSheetsSupported, setScSheetsSupported] = useState<boolean>(true);
  const [scEmailSupported, setScEmailSupported] = useState<boolean>(true);
  const [scSheetActual, setScSheetActual] = useState<string>('');
  const [scNeedsAppsScriptUpdate, setScNeedsAppsScriptUpdate] = useState<boolean>(false);

  const [obsequioVisitantes, setObsequioVisitantes] = useState<ObsequioVisitante[]>([]);
  const [ovSheetsSupported, setOvSheetsSupported] = useState<boolean>(true);
  const [ovEmailSupported, setOvEmailSupported] = useState<boolean>(true);
  const [ovSheetActual, setOvSheetActual] = useState<string>('');
  const [ovNeedsAppsScriptUpdate, setOvNeedsAppsScriptUpdate] = useState<boolean>(false);

  const [permisosFormularios, setPermisosFormularios] = useState<PermisosFormulariosMap>(() => {
    const inicial = getPermisosLocalCache();
    setPermisosFormulariosCache(inicial);
    return inicial;
  });
  const [adminPermisosConfig, setAdminPermisosConfig] = useState<AdminPermisosConfig>(() => {
    const inicial = getAdminPermisosConfigLocalCache();
    setAdminPermisosConfigCache(inicial);
    return inicial;
  });
  const [permisosSincronizados, setPermisosSincronizados] = useState<boolean>(false);
  const [permisosSheetsSupported, setPermisosSheetsSupported] = useState<boolean>(false);
  const [permisosNeedsAppsScriptUpdate, setPermisosNeedsAppsScriptUpdate] = useState<boolean>(false);

  const [correosAutorizados, setCorreosAutorizados] = useState<CorreosAutorizadosMap>(() =>
    getCorreosAutorizadosLocalCache()
  );
  const [correosSheetsSupported, setCorreosSheetsSupported] = useState<boolean>(false);
  const [correosNeedsAppsScriptUpdate, setCorreosNeedsAppsScriptUpdate] = useState<boolean>(false);

  const [bloqueosTemporada, setBloqueosTemporada] = useState<BloqueoTemporadaProducto[]>(() =>
    getBloqueosTemporadaLocalCache()
  );
  const [bloqueosSheetsSupported, setBloqueosSheetsSupported] = useState<boolean>(false);
  const [bloqueosNeedsAppsScriptUpdate, setBloqueosNeedsAppsScriptUpdate] = useState<boolean>(false);

  const esAdminSistema = esAdministradorSistema(sesion, adminPermisosConfig);
  const puedeVerMaestro = puedeVerHojaMaestro(sesion, adminPermisosConfig);
  const puedeVerPersonal = puedeVerSolicitudPersonal(sesion, permisosFormularios);
  const puedeVerResumen = puedeVerResumenSolicitud(sesion, permisosFormularios);
  const puedeVerIntExt = puedeVerSolicitudIntExt(sesion, permisosFormularios);
  const puedeVerEp = puedeVerEspecialesPersonal(sesion, permisosFormularios);
  const puedeVerComunidad = puedeVerSolicitudComunidad(sesion, permisosFormularios);
  const puedeVerVisitantes = puedeVerObsequioVisitantes(sesion, permisosFormularios);
  const puedeVerConsolidadoTab = puedeVerConsolidado(sesion, permisosFormularios);

  const obtenerPrimeraTabPermitida = React.useCallback((): TabNavegacion => {
    if (puedeVerPersonal) return 'formulario';
    if (puedeVerEp) return 'especiales-personal';
    if (puedeVerIntExt) return 'int-ext';
    if (puedeVerVisitantes) return 'obsequio-visitantes';
    if (puedeVerComunidad) return 'solicitud-comunidad';
    if (puedeVerConsolidadoTab) return 'consolidado';
    if (puedeVerResumen) return 'solicitudes';
    return 'formulario';
  }, [
    puedeVerPersonal,
    puedeVerEp,
    puedeVerIntExt,
    puedeVerComunidad,
    puedeVerVisitantes,
    puedeVerConsolidadoTab,
    puedeVerResumen,
  ]);

  // Mantener actualizada la sesión activa (cargo/sede/cédula) cada vez que se sincroniza el Maestro
  useEffect(() => {
    if (!sesion || maestro.length === 0) return;
    const codigoSesion = sesion.codigo.trim().toUpperCase();
    const actualizado = maestro.find(
      (t) => t.codigo.trim().toUpperCase() === codigoSesion
    );
    if (!actualizado) return;
    if (
      actualizado.nombre !== sesion.nombre ||
      (actualizado.cargo || '') !== (sesion.cargo || '') ||
      actualizado.sede !== sesion.sede ||
      (actualizado.area || '') !== (sesion.area || '') ||
      (actualizado.cedula || '') !== (sesion.cedula || '')
    ) {
      setSesion(actualizado);
    }
  }, [maestro, sesion]);

  // Redirigir a la primera pestaña permitida si el usuario no tiene permiso para la pestaña actual
  useEffect(() => {
    if (!sesion) return;
    const tienePermisoActual =
      (activeTab === 'formulario' && puedeVerPersonal) ||
      (activeTab === 'int-ext' && puedeVerIntExt) ||
      (activeTab === 'especiales-personal' && puedeVerEp) ||
      (activeTab === 'solicitud-comunidad' && puedeVerComunidad) ||
      (activeTab === 'obsequio-visitantes' && puedeVerVisitantes) ||
      (activeTab === 'consolidado' && puedeVerConsolidadoTab) ||
      (activeTab === 'solicitudes' && puedeVerResumen) ||
      (activeTab === 'maestro' && puedeVerMaestro) ||
      (activeTab === 'permisos' && esAdminSistema) ||
      (activeTab === 'correos-autorizados' && esAdminSistema) ||
      (activeTab === 'bloqueos-temporada' && esAdminSistema);

    if (!tienePermisoActual) {
      const destino = obtenerPrimeraTabPermitida();
      if (destino !== activeTab) {
        setActiveTab(destino);
      }
    }
  }, [
    sesion,
    esAdminSistema,
    puedeVerPersonal,
    puedeVerResumen,
    puedeVerMaestro,
    puedeVerIntExt,
    puedeVerEp,
    puedeVerComunidad,
    puedeVerVisitantes,
    puedeVerConsolidadoTab,
    activeTab,
    obtenerPrimeraTabPermitida,
  ]);

  // Mostrar toast temporal
  const mostrarToast = (mensaje: string) => {
    setSyncToast(mensaje);
    setTimeout(() => {
      setSyncToast(null);
    }, 4500);
  };

  // Sincronización deduplicada y prioritaria del Maestro
  const sincronizarMaestroPrioritario = React.useCallback(async (): Promise<TrabajadorMaestro[]> => {
    if (maestroSyncInFlightRef.current) {
      return maestroSyncInFlightRef.current;
    }

    const promesa = (async () => {
      setSincronizandoMaestroInicial(true);
      try {
        const res = await fetchMaestroConEstadoApi();
        if (res.maestro && res.maestro.length > 0) {
          const combinado = combinarMaestroLista(TRABAJADORES_INICIALES, res.maestro);
          setMaestro(combinado);
          if (res.source === 'sheets') {
            setMaestroSincronizadoDrive(true);
          }
          return combinado;
        }
        return combinarMaestroLista(TRABAJADORES_INICIALES, getMaestroLocalCache());
      } catch {
        return combinarMaestroLista(TRABAJADORES_INICIALES, getMaestroLocalCache());
      } finally {
        setSincronizandoMaestroInicial(false);
        maestroSyncInFlightRef.current = null;
      }
    })();

    maestroSyncInFlightRef.current = promesa;
    return promesa;
  }, []);

  // Cargar Maestro primero (evita saturar Apps Script) y luego cargar las hojas operativas
  useEffect(() => {
    let cancelado = false;

    const cargarDatosIniciales = async () => {
      try {
        await Promise.all([
          sincronizarMaestroPrioritario(),
          fetchPermisosFormulariosApi().then((permRes) => {
            if (!cancelado && permRes?.permisos) {
              setPermisosFormulariosCache(permRes.permisos);
              setPermisosFormularios(permRes.permisos);
              if (permRes.adminConfig) {
                setAdminPermisosConfigCache(permRes.adminConfig);
                setAdminPermisosConfig(permRes.adminConfig);
              }
              setPermisosSincronizados(true);
              setPermisosSheetsSupported(!!permRes.sheetsSupported);
              setPermisosNeedsAppsScriptUpdate(!!permRes.needsAppsScriptUpdate);
            }
          }),
          fetchCorreosAutorizadosApi().then((correosRes) => {
            if (!cancelado && correosRes?.correosAutorizados) {
              setCorreosAutorizados(correosRes.correosAutorizados);
              setCorreosSheetsSupported(!!correosRes.sheetsSupported);
              setCorreosNeedsAppsScriptUpdate(!!correosRes.needsAppsScriptUpdate);
            }
          }),
          fetchBloqueosTemporadaApi().then((blqRes) => {
            if (!cancelado && Array.isArray(blqRes?.bloqueos)) {
              setBloqueosTemporada(blqRes.bloqueos);
              setBloqueosSheetsSupported(!!blqRes.sheetsSupported);
              setBloqueosNeedsAppsScriptUpdate(!!blqRes.needsAppsScriptUpdate);
            }
          }),
          getDriveConfigApi().then((cfg) => {
            if (!cancelado && cfg) {
              setDriveConfig(cfg);
              if (cfg.spreadsheetUrl) {
                setSpreadsheetLink(cfg.spreadsheetUrl);
              }
            }
          }),
        ]);

        if (cancelado) return;

        const [solis, intExtRes, epRes, scRes, ovRes] = await Promise.all([
          fetchSolicitudesApi(),
          fetchSolicitudesIntExtApi(),
          fetchEspecialesPersonalApi(),
          fetchSolicitudComunidadApi(),
          fetchObsequioVisitantesApi(),
        ]);

        if (cancelado) return;

        if (Array.isArray(solis)) {
          setSolicitudes(solis);
        }
        if (intExtRes && Array.isArray(intExtRes.solicitudes)) {
          setSolicitudesIntExt(intExtRes.solicitudes);
          setIntExtSheetsSupported(intExtRes.sheetsSupported || intExtRes.source === 'sheets');
          setIntExtEmailSupported(!!intExtRes.supportsEmailNotification);
          setIntExtSheetActual(intExtRes.intExtSheetName || '');
          setIntExtSheetMismatch(!!intExtRes.needsAppsScriptSheetUpdate);
        }
        if (epRes && Array.isArray(epRes.solicitudes)) {
          setSolicitudesEspecialesPersonal(epRes.solicitudes);
          setEpSheetsSupported(epRes.sheetsSupported || epRes.source === 'sheets');
          setEpEmailSupported(!!epRes.supportsEmailNotification);
          setEpSheetActual(epRes.especialesPersonalSheetName || '');
          setEpNeedsAppsScriptUpdate(!!epRes.needsAppsScriptUpdate);
        }
        if (scRes && Array.isArray(scRes.solicitudes)) {
          setSolicitudesComunidad(scRes.solicitudes);
          setScSheetsSupported(scRes.sheetsSupported || scRes.source === 'sheets');
          setScEmailSupported(!!scRes.supportsEmailNotification);
          setScSheetActual(scRes.solicitudComunidadSheetName || '');
          setScNeedsAppsScriptUpdate(!!scRes.needsAppsScriptUpdate);
        }
        if (ovRes && Array.isArray(ovRes.solicitudes)) {
          setObsequioVisitantes(ovRes.solicitudes);
          setOvSheetsSupported(ovRes.sheetsSupported || ovRes.source === 'sheets');
          setOvEmailSupported(!!ovRes.supportsEmailNotification);
          setOvSheetActual(ovRes.obsequioVisitantesSheetName || '');
          setOvNeedsAppsScriptUpdate(!!ovRes.needsAppsScriptUpdate);
        }
      } catch (e) {
        console.warn('Carga inicial desde servidor:', e);
      }
    };

    cargarDatosIniciales();
    return () => {
      cancelado = true;
    };
  }, [sincronizarMaestroPrioritario]);

  // Sincronización automática del Maestro al ingresar a Especiales Personal o Maestro
  useEffect(() => {
    if (!sesion) return;
    if (activeTab !== 'especiales-personal' && activeTab !== 'maestro') return;
    let cancelado = false;
    fetchMaestroApi()
      .then((maest) => {
        if (cancelado || !maest || maest.length === 0) return;
        setMaestro(combinarMaestroLista(TRABAJADORES_INICIALES, maest));
      })
      .catch(() => {});
    return () => {
      cancelado = true;
    };
  }, [sesion, activeTab]);

  // Refrescar Correos Autorizados desde Google Sheets al cambiar a cualquier formulario o a su panel
  useEffect(() => {
    if (!sesion) return;
    const tabsConCorreos = new Set([
      'int-ext',
      'especiales-personal',
      'solicitud-comunidad',
      'obsequio-visitantes',
      'correos-autorizados',
    ]);
    if (!tabsConCorreos.has(activeTab)) return;
    let cancelado = false;
    fetchCorreosAutorizadosApi()
      .then((correosRes) => {
        if (!cancelado && correosRes?.correosAutorizados) {
          setCorreosAutorizados(correosRes.correosAutorizados);
          setCorreosSheetsSupported(!!correosRes.sheetsSupported);
          setCorreosNeedsAppsScriptUpdate(!!correosRes.needsAppsScriptUpdate);
        }
      })
      .catch(() => {});
    return () => {
      cancelado = true;
    };
  }, [sesion, activeTab]);

  // Refrescar bloqueos de temporada al abrir Solicitud Ramo o el módulo de Bloqueos de Temporada
  useEffect(() => {
    if (!sesion) return;
    if (activeTab !== 'formulario' && activeTab !== 'bloqueos-temporada') return;
    let cancelado = false;
    fetchBloqueosTemporadaApi()
      .then((blqRes) => {
        if (!cancelado && Array.isArray(blqRes?.bloqueos)) {
          setBloqueosTemporada(blqRes.bloqueos);
          setBloqueosSheetsSupported(!!blqRes.sheetsSupported);
          setBloqueosNeedsAppsScriptUpdate(!!blqRes.needsAppsScriptUpdate);
        }
      })
      .catch(() => {});
    return () => {
      cancelado = true;
    };
  }, [sesion, activeTab]);

  // Escuchar estado de auth Google si el administrador se autenticó
  useEffect(() => {
    const unsubscribe = initAuth(
      async (currentUser, currentToken) => {
        setUser(currentUser);
        setToken(currentToken);
        if (currentToken) {
          try {
            const fileInfo = await getOrCreateSpreadsheet(currentToken, maestro);
            setSpreadsheetId(fileInfo.id);
            setSpreadsheetLink(fileInfo.webViewLink || `https://docs.google.com/spreadsheets/d/${fileInfo.id}/edit`);
          } catch (e) {
            console.warn('OAuth sync check:', e);
          }
        }
      },
      () => {
        setUser(null);
        setToken(null);
      }
    );
    return () => {
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  }, [maestro]);

  const handleGuardarSolicitud = async (
    nueva: SolicitudFlor
  ): Promise<{ success: boolean; error?: string; solicitud?: SolicitudFlor }> => {
    try {
      const guardada = await createSolicitudApi(nueva);
      setSolicitudes((prev) => [guardada, ...prev.filter((s) => s.id !== guardada.id)]);
      mostrarToast('Solicitud registrada en la hoja Solicitudes');
      return { success: true, solicitud: guardada };
    } catch (err: any) {
      try {
        const frescas = await fetchSolicitudesApi();
        if (Array.isArray(frescas)) {
          setSolicitudes(frescas);
        }
      } catch {}
      return { success: false, error: err.message || 'Error al guardar la solicitud' };
    }
  };

  const handleActualizarReclamoRamo = async (
    id: string,
    reclamoRamo: 'Si' | 'No'
  ): Promise<{ success: boolean; error?: string }> => {
    if (!sesion) {
      return { success: false, error: 'No hay sesión activa.' };
    }
    try {
      const res = await updateReclamoRamoApi({
        id,
        reclamoRamo,
        usuarioCodigo: sesion.codigo || '',
        usuarioCargo: sesion.cargo || '',
        usuarioNombre: sesion.nombre || '',
      });
      if (res.solicitudes && res.solicitudes.length > 0) {
        setSolicitudes(res.solicitudes);
      } else {
        setSolicitudes((prev) =>
          prev.map((item) =>
            String(item.id || '').trim().toUpperCase() === id.trim().toUpperCase()
              ? { ...item, reclamoRamo, estado: reclamoRamo }
              : item
          )
        );
      }
      mostrarToast(
        res.pendingAppsScriptUpdate
          ? `Reclamo Ramo de ${id} actualizado a ${reclamoRamo} en respaldo local (actualice Apps Script para sincronizar con Sheets).`
          : `Reclamo Ramo de ${id} actualizado a ${reclamoRamo}.`
      );
      return { success: true };
    } catch (err: any) {
      const errorMsg = err?.message || 'No se pudo actualizar Reclamo Ramo.';
      mostrarToast(errorMsg);
      return { success: false, error: errorMsg };
    }
  };

  const handleGuardarSolicitudIntExt = async (
    nuevaOLista: SolicitudIntExt | SolicitudIntExt[],
    correoNotificacion?: string
  ): Promise<{
    success: boolean;
    error?: string;
    solicitud?: SolicitudIntExt;
    solicitudes?: SolicitudIntExt[];
    pendingAppsScriptUpdate?: boolean;
    intExtSheetName?: string;
    needsAppsScriptSheetUpdate?: boolean;
    emailNotification?: EmailNotificationResult;
  }> => {
    try {
      const res = await createSolicitudIntExtApi(
        nuevaOLista,
        correoNotificacion,
        undefined,
        {
          codigo: sesion?.codigo || '',
          cargo: sesion?.cargo || '',
        }
      );
      const guardadas = res.solicitudes.length > 0 ? res.solicitudes : [res.solicitud];
      const idsGuardados = new Set(guardadas.map((g) => g.id));
      setSolicitudesIntExt((prev) => [
        ...guardadas,
        ...prev.filter((s) => !idsGuardados.has(s.id)),
      ]);
      const total = guardadas.length;
      setIntExtSheetActual(res.intExtSheetName || '');
      setIntExtSheetMismatch(!!res.needsAppsScriptSheetUpdate);
      if (typeof res.supportsEmailNotification === 'boolean') {
        setIntExtEmailSupported(res.supportsEmailNotification);
      }

      if (res.pendingAppsScriptUpdate) {
        setIntExtSheetsSupported(false);
        mostrarToast(
          total > 1
            ? `${total} registros guardados en respaldo local (requiere actualizar Apps Script)`
            : 'Guardado en respaldo local (requiere actualizar Apps Script)'
        );
      } else if (res.needsAppsScriptSheetUpdate) {
        setIntExtSheetsSupported(true);
        mostrarToast(
          'Actualice el script en Google Drive (Nueva versión) para escribir directamente en Solicitud Empresa'
        );
      } else if (res.emailNotification?.requested && res.emailNotification.sent) {
        setIntExtSheetsSupported(true);
        mostrarToast(
          total > 1
            ? `${total} registros guardados y notificación enviada a ${res.emailNotification.to}`
            : `Solicitud registrada y notificación enviada a ${res.emailNotification.to}`
        );
      } else if (res.emailNotification?.requested && !res.emailNotification.sent) {
        setIntExtSheetsSupported(true);
        mostrarToast(
          total > 1
            ? `${total} registros guardados en Solicitud Empresa (notificación por correo pendiente)`
            : 'Solicitud registrada en Solicitud Empresa (notificación por correo pendiente)'
        );
      } else {
        setIntExtSheetsSupported(true);
        mostrarToast(
          total > 1
            ? `${total} registros guardados en la hoja Solicitud Empresa`
            : 'Solicitud registrada en la hoja Solicitud Empresa'
        );
      }
      return {
        success: true,
        solicitud: guardadas[0],
        solicitudes: guardadas,
        pendingAppsScriptUpdate: res.pendingAppsScriptUpdate,
        intExtSheetName: res.intExtSheetName,
        needsAppsScriptSheetUpdate: res.needsAppsScriptSheetUpdate,
        emailNotification: res.emailNotification,
      };
    } catch (err: any) {
      return { success: false, error: err.message || 'Error al guardar en Solicitud Empresa' };
    }
  };

  const handleRecargarIntExt = async () => {
    const res = await fetchSolicitudesIntExtApi();
    setSolicitudesIntExt(res.solicitudes || []);
    setIntExtSheetsSupported(res.sheetsSupported || res.source === 'sheets');
    setIntExtEmailSupported(!!res.supportsEmailNotification);
    setIntExtSheetActual(res.intExtSheetName || '');
    setIntExtSheetMismatch(!!res.needsAppsScriptSheetUpdate);
  };

  const handleActualizarEstadoIntExt = async (
    id: string,
    estado?: EstadoSolicitudGeneral,
    cantidadAprobada?: number,
    notificarCorreo?: boolean,
    entregado?: EstadoEntregaSolicitud
  ): Promise<{
    success: boolean;
    error?: string;
    pendingAppsScriptUpdate?: boolean;
    emailNotification?: EmailNotificationResult;
  }> => {
    if (!sesion) {
      return { success: false, error: 'No hay sesión activa.' };
    }
    try {
      const entregadoEfectivo = estado === 'Cancelado' ? 'Cancelado' : entregado;
      const res = await updateEstadoIntExtApi({
        id,
        estado,
        entregado: entregadoEfectivo,
        cantidadAprobada,
        notificarCorreo,
        usuarioCodigo: sesion.codigo || '',
        usuarioCargo: sesion.cargo || '',
        usuarioNombre: sesion.nombre || '',
      });
      if (res.solicitudes && res.solicitudes.length > 0) {
        setSolicitudesIntExt(res.solicitudes);
      } else {
        setSolicitudesIntExt((prev) =>
          prev.map((item) =>
            String(item.id || '').trim().toUpperCase() === id.trim().toUpperCase()
              ? {
                  ...item,
                  ...(estado ? { estado } : {}),
                  ...(entregadoEfectivo ? { entregado: entregadoEfectivo } : {}),
                  ...(typeof res.cantidadAprobada === 'number'
                    ? { cantidadAprobada: res.cantidadAprobada }
                    : typeof cantidadAprobada === 'number'
                    ? { cantidadAprobada }
                    : {}),
                }
              : item
          )
        );
      }
      const descCambio =
        entregado && !estado
          ? `Entregado de ${id} actualizado a ${entregado}`
          : `Estado de ${id} actualizado a ${estado || res.estado || ''}`;
      mostrarToast(
        res.pendingAppsScriptUpdate
          ? `${descCambio} en respaldo local (actualice Apps Script para sincronizar con Sheets).`
          : res.emailNotification?.sent
          ? `${descCambio} y notificación enviada a ${res.emailNotification.to}.`
          : `${descCambio}.`
      );
      return {
        success: true,
        pendingAppsScriptUpdate: res.pendingAppsScriptUpdate,
        emailNotification: res.emailNotification,
      };
    } catch (err: any) {
      return {
        success: false,
        error: err.message || 'No se pudo actualizar la solicitud.',
      };
    }
  };

  const handleGuardarEspecialPersonal = async (
    nuevaOLista: EspecialPersonal | EspecialPersonal[],
    correoNotificacion?: string,
    fotoCarta?: { base64: string; mimeType: string; fileName: string } | null
  ): Promise<{
    success: boolean;
    error?: string;
    solicitud?: EspecialPersonal;
    solicitudes?: EspecialPersonal[];
    pendingAppsScriptUpdate?: boolean;
    especialesPersonalSheetName?: string;
    needsAppsScriptUpdate?: boolean;
    fotoCartaDriveError?: string;
    emailNotification?: EmailNotificationResult;
  }> => {
    try {
      const res = await createEspecialesPersonalApi(nuevaOLista, correoNotificacion, fotoCarta);
      const guardadas = res.solicitudes.length > 0 ? res.solicitudes : [res.solicitud];
      const idsGuardados = new Set(guardadas.map((g) => g.id));
      setSolicitudesEspecialesPersonal((prev) => [
        ...guardadas,
        ...prev.filter((s) => !idsGuardados.has(s.id)),
      ]);
      const total = guardadas.length;
      setEpSheetActual(res.especialesPersonalSheetName || '');
      setEpNeedsAppsScriptUpdate(!!res.needsAppsScriptUpdate);
      if (typeof res.supportsEmailNotification === 'boolean') {
        setEpEmailSupported(res.supportsEmailNotification);
      }

      if (res.pendingAppsScriptUpdate || res.needsAppsScriptUpdate) {
        setEpSheetsSupported(!res.pendingAppsScriptUpdate);
        mostrarToast(
          total > 1
            ? `${total} registros guardados en respaldo local (actualice Apps Script para Solicitud Especial)`
            : 'Guardado en respaldo local (actualice Apps Script para Solicitud Especial)'
        );
      } else if (res.emailNotification?.requested && res.emailNotification.sent) {
        setEpSheetsSupported(true);
        mostrarToast(
          total > 1
            ? `${total} registros guardados en Solicitud Especial y notificación enviada a ${res.emailNotification.to}`
            : `Solicitud guardada en Solicitud Especial y notificación enviada a ${res.emailNotification.to}`
        );
      } else if (res.emailNotification?.requested && !res.emailNotification.sent) {
        setEpSheetsSupported(true);
        mostrarToast(
          total > 1
            ? `${total} registros guardados en Solicitud Especial (notificación por correo pendiente)`
            : 'Solicitud guardada en Solicitud Especial (notificación por correo pendiente)'
        );
      } else {
        setEpSheetsSupported(true);
        mostrarToast(
          total > 1
            ? `${total} registros guardados en la hoja Solicitud Especial`
            : 'Solicitud registrada en la hoja Solicitud Especial'
        );
      }

      return {
        success: true,
        solicitud: guardadas[0],
        solicitudes: guardadas,
        pendingAppsScriptUpdate: res.pendingAppsScriptUpdate,
        especialesPersonalSheetName: res.especialesPersonalSheetName,
        needsAppsScriptUpdate: res.needsAppsScriptUpdate,
        fotoCartaDriveError: res.fotoCartaDriveError,
        emailNotification: res.emailNotification,
      };
    } catch (err: any) {
      return {
        success: false,
        error: err.message || 'Error al guardar en Solicitud Especial',
      };
    }
  };

  const handleRecargarEspecialPersonal = async () => {
    const res = await fetchEspecialesPersonalApi();
    setSolicitudesEspecialesPersonal(res.solicitudes || []);
    setEpSheetsSupported(res.sheetsSupported || res.source === 'sheets');
    setEpEmailSupported(!!res.supportsEmailNotification);
    setEpSheetActual(res.especialesPersonalSheetName || '');
    setEpNeedsAppsScriptUpdate(!!res.needsAppsScriptUpdate);
  };

  const handleActualizarEstadoEspecialPersonal = async (
    id: string,
    estado?: EstadoEspecialPersonal,
    cantidadAprobada?: number,
    notificarCorreo?: boolean,
    entregado?: EstadoEntregaSolicitud
  ): Promise<{
    success: boolean;
    error?: string;
    pendingAppsScriptUpdate?: boolean;
    emailNotification?: EmailNotificationResult;
  }> => {
    if (!sesion) {
      return { success: false, error: 'No hay sesión activa.' };
    }
    try {
      const entregadoEfectivo = estado === 'Cancelado' ? 'Cancelado' : entregado;
      const res = await updateEstadoEspecialPersonalApi({
        id,
        estado,
        entregado: entregadoEfectivo,
        cantidadAprobada,
        notificarCorreo,
        usuarioCodigo: sesion.codigo || '',
        usuarioCargo: sesion.cargo || '',
        usuarioNombre: sesion.nombre || '',
      });
      if (res.solicitudes && res.solicitudes.length > 0) {
        setSolicitudesEspecialesPersonal(res.solicitudes);
      } else {
        setSolicitudesEspecialesPersonal((prev) =>
          prev.map((item) =>
            String(item.id || '').trim().toUpperCase() === id.trim().toUpperCase()
              ? {
                  ...item,
                  ...(estado ? { estado } : {}),
                  ...(entregadoEfectivo ? { entregado: entregadoEfectivo } : {}),
                  ...(typeof res.cantidadAprobada === 'number'
                    ? { cantidadAprobada: res.cantidadAprobada }
                    : typeof cantidadAprobada === 'number'
                    ? { cantidadAprobada }
                    : {}),
                }
              : item
          )
        );
      }
      const descCambio =
        entregado && !estado
          ? `Entregado de ${id} actualizado a ${entregado}`
          : `Estado de ${id} actualizado a ${estado || res.estado || ''}`;
      mostrarToast(
        res.pendingAppsScriptUpdate
          ? `${descCambio} en respaldo local (actualice Apps Script para sincronizar con Sheets).`
          : res.emailNotification?.sent
          ? `${descCambio} y notificación enviada a ${res.emailNotification.to}.`
          : `${descCambio}.`
      );
      return {
        success: true,
        pendingAppsScriptUpdate: res.pendingAppsScriptUpdate,
        emailNotification: res.emailNotification,
      };
    } catch (err: any) {
      return {
        success: false,
        error: err.message || 'No se pudo actualizar la solicitud.',
      };
    }
  };

  const handleGuardarSolicitudComunidad = async (
    nuevaOLista: SolicitudComunidad | SolicitudComunidad[],
    correoNotificacion?: string,
    fotoCarta?: { base64: string; mimeType: string; fileName: string } | null
  ): Promise<{
    success: boolean;
    error?: string;
    solicitud?: SolicitudComunidad;
    solicitudes?: SolicitudComunidad[];
    pendingAppsScriptUpdate?: boolean;
    solicitudComunidadSheetName?: string;
    needsAppsScriptUpdate?: boolean;
    fotoCartaDriveError?: string;
    emailNotification?: EmailNotificationResult;
  }> => {
    try {
      const res = await createSolicitudComunidadApi(nuevaOLista, correoNotificacion, fotoCarta);
      const guardadas = res.solicitudes.length > 0 ? res.solicitudes : [res.solicitud];
      const idsGuardados = new Set(guardadas.map((g) => g.id));
      setSolicitudesComunidad((prev) => [
        ...guardadas,
        ...prev.filter((s) => !idsGuardados.has(s.id)),
      ]);
      const total = guardadas.length;
      setScSheetActual(res.solicitudComunidadSheetName || '');
      setScNeedsAppsScriptUpdate(!!res.needsAppsScriptUpdate);
      if (typeof res.supportsEmailNotification === 'boolean') {
        setScEmailSupported(res.supportsEmailNotification);
      }

      if (res.pendingAppsScriptUpdate || res.needsAppsScriptUpdate) {
        setScSheetsSupported(!res.pendingAppsScriptUpdate);
        mostrarToast(
          total > 1
            ? `${total} registros guardados en respaldo local (actualice Apps Script para Solicitud Comunidad)`
            : 'Guardado en respaldo local (actualice Apps Script para Solicitud Comunidad)'
        );
      } else if (res.emailNotification?.requested && res.emailNotification.sent) {
        setScSheetsSupported(true);
        mostrarToast(
          total > 1
            ? `${total} registros guardados en Solicitud Comunidad y notificación enviada a ${res.emailNotification.to}`
            : `Solicitud guardada en Solicitud Comunidad y notificación enviada a ${res.emailNotification.to}`
        );
      } else if (res.emailNotification?.requested && !res.emailNotification.sent) {
        setScSheetsSupported(true);
        mostrarToast(
          total > 1
            ? `${total} registros guardados en Solicitud Comunidad (notificación por correo pendiente)`
            : 'Solicitud guardada en Solicitud Comunidad (notificación por correo pendiente)'
        );
      } else {
        setScSheetsSupported(true);
        mostrarToast(
          total > 1
            ? `${total} registros guardados en la hoja Solicitud Comunidad`
            : 'Solicitud registrada en la hoja Solicitud Comunidad'
        );
      }

      return {
        success: true,
        solicitud: guardadas[0],
        solicitudes: guardadas,
        pendingAppsScriptUpdate: res.pendingAppsScriptUpdate,
        solicitudComunidadSheetName: res.solicitudComunidadSheetName,
        needsAppsScriptUpdate: res.needsAppsScriptUpdate,
        fotoCartaDriveError: res.fotoCartaDriveError,
        emailNotification: res.emailNotification,
      };
    } catch (err: any) {
      return {
        success: false,
        error: err.message || 'Error al guardar en Solicitud Comunidad',
      };
    }
  };

  const handleRecargarSolicitudComunidad = async () => {
    const res = await fetchSolicitudComunidadApi();
    setSolicitudesComunidad(res.solicitudes || []);
    setScSheetsSupported(res.sheetsSupported || res.source === 'sheets');
    setScEmailSupported(!!res.supportsEmailNotification);
    setScSheetActual(res.solicitudComunidadSheetName || '');
    setScNeedsAppsScriptUpdate(!!res.needsAppsScriptUpdate);
  };

  const handleActualizarEstadoSolicitudComunidad = async (
    id: string,
    estado?: EstadoSolicitudGeneral,
    cantidadAprobada?: number,
    notificarCorreo?: boolean,
    entregado?: EstadoEntregaSolicitud
  ): Promise<{
    success: boolean;
    error?: string;
    pendingAppsScriptUpdate?: boolean;
    emailNotification?: EmailNotificationResult;
  }> => {
    if (!sesion) {
      return { success: false, error: 'No hay sesión activa.' };
    }
    try {
      const entregadoEfectivo = estado === 'Cancelado' ? 'Cancelado' : entregado;
      const res = await updateEstadoSolicitudComunidadApi({
        id,
        estado,
        entregado: entregadoEfectivo,
        cantidadAprobada,
        notificarCorreo,
        usuarioCodigo: sesion.codigo || '',
        usuarioCargo: sesion.cargo || '',
        usuarioNombre: sesion.nombre || '',
      });
      if (res.solicitudes && res.solicitudes.length > 0) {
        setSolicitudesComunidad(res.solicitudes);
      } else {
        setSolicitudesComunidad((prev) =>
          prev.map((item) =>
            String(item.id || '').trim().toUpperCase() === id.trim().toUpperCase()
              ? {
                  ...item,
                  ...(estado ? { estado } : {}),
                  ...(entregadoEfectivo ? { entregado: entregadoEfectivo } : {}),
                  ...(typeof res.cantidadAprobada === 'number'
                    ? { cantidadAprobada: res.cantidadAprobada }
                    : typeof cantidadAprobada === 'number'
                    ? { cantidadAprobada }
                    : {}),
                }
              : item
          )
        );
      }
      const descCambio =
        entregado && !estado
          ? `Entregado de ${id} actualizado a ${entregado}`
          : `Estado de ${id} actualizado a ${estado || res.estado || ''}`;
      mostrarToast(
        res.pendingAppsScriptUpdate
          ? `${descCambio} en respaldo local (actualice Apps Script para sincronizar con Sheets).`
          : res.emailNotification?.sent
          ? `${descCambio} y notificación enviada a ${res.emailNotification.to}.`
          : `${descCambio}.`
      );
      return {
        success: true,
        pendingAppsScriptUpdate: res.pendingAppsScriptUpdate,
        emailNotification: res.emailNotification,
      };
    } catch (err: any) {
      return {
        success: false,
        error: err.message || 'No se pudo actualizar la solicitud.',
      };
    }
  };

  const handleGuardarObsequioVisitante = async (
    nuevaOLista: ObsequioVisitante | ObsequioVisitante[],
    correoNotificacion?: string
  ): Promise<{
    success: boolean;
    error?: string;
    solicitud?: ObsequioVisitante;
    solicitudes?: ObsequioVisitante[];
    pendingAppsScriptUpdate?: boolean;
    obsequioVisitantesSheetName?: string;
    needsAppsScriptUpdate?: boolean;
    emailNotification?: EmailNotificationResult;
  }> => {
    try {
      const res = await createObsequioVisitantesApi(nuevaOLista, correoNotificacion);
      const guardadas = res.solicitudes.length > 0 ? res.solicitudes : [res.solicitud];
      const idsGuardados = new Set(guardadas.map((g) => g.id));
      setObsequioVisitantes((prev) => [
        ...guardadas,
        ...prev.filter((s) => !idsGuardados.has(s.id)),
      ]);
      const total = guardadas.length;
      setOvSheetActual(res.obsequioVisitantesSheetName || '');
      setOvNeedsAppsScriptUpdate(!!res.needsAppsScriptUpdate);
      if (typeof res.supportsEmailNotification === 'boolean') {
        setOvEmailSupported(res.supportsEmailNotification);
      }

      if (res.pendingAppsScriptUpdate || res.needsAppsScriptUpdate) {
        setOvSheetsSupported(!res.pendingAppsScriptUpdate);
        mostrarToast(
          total > 1
            ? `${total} registros guardados en respaldo local (actualice Apps Script para Obsequio Visitantes)`
            : 'Guardado en respaldo local (actualice Apps Script para Obsequio Visitantes)'
        );
      } else if (res.emailNotification?.requested && res.emailNotification.sent) {
        setOvSheetsSupported(true);
        mostrarToast(
          total > 1
            ? `${total} registros guardados en Obsequio Visitantes y notificación enviada a ${res.emailNotification.to}`
            : `Solicitud guardada en Obsequio Visitantes y notificación enviada a ${res.emailNotification.to}`
        );
      } else if (res.emailNotification?.requested && !res.emailNotification.sent) {
        setOvSheetsSupported(true);
        mostrarToast(
          total > 1
            ? `${total} registros guardados en Obsequio Visitantes (notificación por correo pendiente)`
            : 'Solicitud guardada en Obsequio Visitantes (notificación por correo pendiente)'
        );
      } else {
        setOvSheetsSupported(true);
        mostrarToast(
          total > 1
            ? `${total} registros guardados en la hoja Obsequio Visitantes`
            : 'Solicitud registrada en la hoja Obsequio Visitantes'
        );
      }

      return {
        success: true,
        solicitud: guardadas[0],
        solicitudes: guardadas,
        pendingAppsScriptUpdate: res.pendingAppsScriptUpdate,
        obsequioVisitantesSheetName: res.obsequioVisitantesSheetName,
        needsAppsScriptUpdate: res.needsAppsScriptUpdate,
        emailNotification: res.emailNotification,
      };
    } catch (err: any) {
      return {
        success: false,
        error: err.message || 'Error al guardar en Obsequio Visitantes',
      };
    }
  };

  const handleRecargarObsequioVisitantes = async () => {
    const res = await fetchObsequioVisitantesApi();
    setObsequioVisitantes(res.solicitudes || []);
    setOvSheetsSupported(res.sheetsSupported || res.source === 'sheets');
    setOvEmailSupported(!!res.supportsEmailNotification);
    setOvSheetActual(res.obsequioVisitantesSheetName || '');
    setOvNeedsAppsScriptUpdate(!!res.needsAppsScriptUpdate);
  };

  const handleActualizarEstadoObsequioVisitantes = async (
    id: string,
    estado?: EstadoSolicitudGeneral,
    entregado?: EstadoEntregaSolicitud
  ): Promise<{
    success: boolean;
    error?: string;
    pendingAppsScriptUpdate?: boolean;
  }> => {
    if (!sesion) {
      return { success: false, error: 'No hay sesión activa.' };
    }
    try {
      const entregadoEfectivo = estado === 'Cancelado' ? 'Cancelado' : entregado;
      const res = await updateEstadoObsequioVisitantesApi({
        id,
        estado,
        entregado: entregadoEfectivo,
        usuarioCodigo: sesion.codigo || '',
        usuarioCargo: sesion.cargo || '',
        usuarioNombre: sesion.nombre || '',
      });
      if (res.solicitudes && res.solicitudes.length > 0) {
        setObsequioVisitantes(res.solicitudes);
      } else {
        setObsequioVisitantes((prev) =>
          prev.map((item) =>
            String(item.id || '').trim().toUpperCase() === id.trim().toUpperCase()
              ? {
                  ...item,
                  ...(estado ? { estado } : {}),
                  ...(entregadoEfectivo ? { entregado: entregadoEfectivo } : {}),
                }
              : item
          )
        );
      }
      const descCambio =
        entregado && !estado
          ? `Entregado de ${id} actualizado a ${entregado}`
          : `Estado de ${id} actualizado a ${estado || res.estado || ''}`;
      mostrarToast(
        res.pendingAppsScriptUpdate
          ? `${descCambio} en respaldo local (actualice Apps Script para sincronizar con Sheets).`
          : `${descCambio}.`
      );
      return {
        success: true,
        pendingAppsScriptUpdate: res.pendingAppsScriptUpdate,
      };
    } catch (err: any) {
      return {
        success: false,
        error: err.message || 'No se pudo actualizar la solicitud.',
      };
    }
  };

  const handleRecargarConsolidado = async () => {
    await Promise.allSettled([
      handleRecargarEspecialPersonal(),
      handleRecargarIntExt(),
      handleRecargarObsequioVisitantes(),
      handleRecargarSolicitudComunidad(),
    ]);
    mostrarToast('Consolidado actualizado con los registros más recientes');
  };

  const handleActualizarEstadoConsolidado = async (
    moduloKey: ModuloConsolidadoKey,
    id: string,
    estado?: EstadoSolicitudGeneral,
    cantidadAprobada?: number,
    notificarCorreo?: boolean,
    entregado?: EstadoEntregaSolicitud
  ): Promise<{
    success: boolean;
    error?: string;
    pendingAppsScriptUpdate?: boolean;
    emailNotification?: EmailNotificationResult;
  }> => {
    switch (moduloKey) {
      case 'especiales-personal':
        return handleActualizarEstadoEspecialPersonal(
          id,
          estado as EstadoEspecialPersonal | undefined,
          cantidadAprobada,
          notificarCorreo,
          entregado
        );
      case 'int-ext':
        return handleActualizarEstadoIntExt(
          id,
          estado,
          cantidadAprobada,
          notificarCorreo,
          entregado
        );
      case 'obsequio-visitantes':
        return handleActualizarEstadoObsequioVisitantes(id, estado, entregado);
      case 'solicitud-comunidad':
        return handleActualizarEstadoSolicitudComunidad(
          id,
          estado,
          cantidadAprobada,
          notificarCorreo,
          entregado
        );
      default:
        return { success: false, error: 'Módulo no soportado para cambio de estado.' };
    }
  };

  const handleGuardarPermisos = async (
    nuevosPermisos: PermisosFormulariosMap,
    nuevoAdminConfig?: AdminPermisosConfig
  ): Promise<{
    success: boolean;
    error?: string;
    syncedToDrive?: boolean;
    pendingAppsScriptUpdate?: boolean;
  }> => {
    if (!sesion) {
      return { success: false, error: 'No hay sesión activa.' };
    }
    try {
      const res = await savePermisosFormulariosApi({
        permisos: nuevosPermisos,
        ...(nuevoAdminConfig ? { adminConfig: nuevoAdminConfig } : {}),
        usuarioCodigo: sesion.codigo,
        usuarioCargo: sesion.cargo || '',
        usuarioNombre: sesion.nombre,
      });
      setPermisosFormulariosCache(res.permisos);
      setPermisosFormularios(res.permisos);
      setAdminPermisosConfigCache(res.adminConfig);
      setAdminPermisosConfig(res.adminConfig);
      setPermisosSincronizados(true);
      setPermisosNeedsAppsScriptUpdate(res.pendingAppsScriptUpdate);
      setPermisosSheetsSupported(!res.pendingAppsScriptUpdate);
      mostrarToast(
        res.syncedToDrive
          ? 'Permisos de formularios guardados y sincronizados con Google Drive'
          : 'Permisos de formularios actualizados correctamente'
      );
      return {
        success: true,
        syncedToDrive: res.syncedToDrive,
        pendingAppsScriptUpdate: res.pendingAppsScriptUpdate,
      };
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || 'Error al guardar los permisos',
      };
    }
  };

  const handleRestaurarPermisosDefecto = async (
    formKey?: FormularioPermisoKey
  ): Promise<{ success: boolean; error?: string }> => {
    if (!sesion) {
      return { success: false, error: 'No hay sesión activa.' };
    }
    try {
      const res = await restoreDefaultPermisosApi({
        formKey,
        usuarioCodigo: sesion.codigo,
        usuarioCargo: sesion.cargo || '',
        usuarioNombre: sesion.nombre,
      });
      setPermisosFormulariosCache(res.permisos);
      setPermisosFormularios(res.permisos);
      setAdminPermisosConfigCache(res.adminConfig);
      setAdminPermisosConfig(res.adminConfig);
      setPermisosNeedsAppsScriptUpdate(res.pendingAppsScriptUpdate);
      setPermisosSheetsSupported(!res.pendingAppsScriptUpdate);
      mostrarToast('Permisos restaurados a su configuración por defecto');
      return { success: true };
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || 'No se pudieron restaurar los permisos',
      };
    }
  };

  const handleRefrescarPermisosIngreso = React.useCallback(async (): Promise<AdminPermisosConfig> => {
    const permRes = await fetchPermisosFormulariosApi();
    if (permRes?.permisos) {
      setPermisosFormulariosCache(permRes.permisos);
      setPermisosFormularios(permRes.permisos);
    }
    if (permRes?.adminConfig) {
      setAdminPermisosConfigCache(permRes.adminConfig);
      setAdminPermisosConfig(permRes.adminConfig);
    }
    setPermisosSincronizados(true);
    return permRes.adminConfig;
  }, []);

  const handleGuardarCorreosAutorizados = async (
    nuevosCorreos: CorreosAutorizadosMap
  ): Promise<{
    success: boolean;
    error?: string;
    syncedToDrive?: boolean;
    pendingAppsScriptUpdate?: boolean;
  }> => {
    if (!sesion) {
      return { success: false, error: 'No hay sesión activa.' };
    }
    try {
      const res = await saveCorreosAutorizadosApi({
        correosAutorizados: nuevosCorreos,
        usuarioCodigo: sesion.codigo,
        usuarioCargo: sesion.cargo || '',
        usuarioNombre: sesion.nombre,
      });
      setCorreosAutorizados(res.correosAutorizados);
      setCorreosNeedsAppsScriptUpdate(res.pendingAppsScriptUpdate);
      setCorreosSheetsSupported(!res.pendingAppsScriptUpdate);
      mostrarToast(
        res.syncedToDrive
          ? 'Correos autorizados guardados y sincronizados con Google Drive'
          : 'Correos autorizados actualizados correctamente'
      );
      return {
        success: true,
        syncedToDrive: res.syncedToDrive,
        pendingAppsScriptUpdate: res.pendingAppsScriptUpdate,
      };
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || 'Error al guardar los correos autorizados',
      };
    }
  };

  const handleRestaurarCorreosDefecto = async (
    formKey?: CorreoAutorizadoFormKey
  ): Promise<{ success: boolean; error?: string }> => {
    if (!sesion) {
      return { success: false, error: 'No hay sesión activa.' };
    }
    try {
      const res = await restoreDefaultCorreosAutorizadosApi({
        formKey,
        usuarioCodigo: sesion.codigo,
        usuarioCargo: sesion.cargo || '',
        usuarioNombre: sesion.nombre,
      });
      setCorreosAutorizados(res.correosAutorizados);
      setCorreosNeedsAppsScriptUpdate(res.pendingAppsScriptUpdate);
      setCorreosSheetsSupported(!res.pendingAppsScriptUpdate);
      mostrarToast('Correos autorizados restaurados a su configuración por defecto');
      return { success: true };
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || 'No se pudieron restaurar los correos autorizados',
      };
    }
  };

  const handleGuardarBloqueosTemporada = async (
    nuevosBloqueos: BloqueoTemporadaProducto[]
  ): Promise<{
    success: boolean;
    error?: string;
    syncedToDrive?: boolean;
    pendingAppsScriptUpdate?: boolean;
  }> => {
    if (!sesion) {
      return { success: false, error: 'No hay sesión activa.' };
    }
    try {
      const res = await saveBloqueosTemporadaApi({
        bloqueos: nuevosBloqueos,
        usuarioCodigo: sesion.codigo,
        usuarioCargo: sesion.cargo || '',
        usuarioNombre: sesion.nombre,
      });
      setBloqueosTemporada(res.bloqueos);
      setBloqueosNeedsAppsScriptUpdate(res.pendingAppsScriptUpdate);
      setBloqueosSheetsSupported(!res.pendingAppsScriptUpdate);
      mostrarToast(
        res.syncedToDrive
          ? 'Bloqueos de temporada guardados y sincronizados con Google Drive'
          : 'Bloqueos de temporada actualizados correctamente'
      );
      return {
        success: true,
        syncedToDrive: res.syncedToDrive,
        pendingAppsScriptUpdate: res.pendingAppsScriptUpdate,
      };
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || 'Error al guardar los bloqueos de temporada',
      };
    }
  };

  const handleRecargarBloqueosTemporada = async () => {
    const res = await fetchBloqueosTemporadaApi();
    setBloqueosTemporada(res.bloqueos || []);
    setBloqueosSheetsSupported(!!res.sheetsSupported);
    setBloqueosNeedsAppsScriptUpdate(!!res.needsAppsScriptUpdate);
  };

  const handleRecargarMaestroSilencioso = async () => {
    const maest = await fetchMaestroApi();
    if (maest && maest.length > 0) {
      const mapa = new Map<string, TrabajadorMaestro>();
      for (const t of TRABAJADORES_INICIALES) {
        mapa.set(t.codigo.trim().toUpperCase(), t);
      }
      for (const t of maest) {
        mapa.set(t.codigo.trim().toUpperCase(), t);
      }
      setMaestro(Array.from(mapa.values()));
      mostrarToast(`Maestro sincronizado (${maest.length} registros)`);
    }
  };

  const handleAgregarTrabajador = async (nuevo: TrabajadorMaestro) => {
    try {
      const updated = await addTrabajadorApi(nuevo);
      if (updated && updated.length > 0) {
        setMaestro(updated);
      } else {
        setMaestro((prev) => [nuevo, ...prev]);
      }
      mostrarToast(`Trabajador ${nuevo.nombre} agregado al Maestro de forma segura`);
    } catch {
      setMaestro((prev) => [nuevo, ...prev]);
      mostrarToast(`Trabajador ${nuevo.nombre} agregado`);
    }
  };

  const handleImportarCSV = async (nuevos: TrabajadorMaestro[]) => {
    setMaestro((prev) => {
      const mapa = new Map<string, TrabajadorMaestro>();
      for (const p of prev) mapa.set(p.codigo.trim().toUpperCase(), p);
      for (const n of nuevos) mapa.set(n.codigo.trim().toUpperCase(), n);
      return Array.from(mapa.values());
    });

    const updated = await importMaestroBulkApi(nuevos);
    if (updated && updated.length > 0) {
      setMaestro(updated);
    }

    mostrarToast(`Se importaron ${nuevos.length} trabajadores a la Hoja Maestro`);
  };

  const handleGuardarDriveConfig = async (webhookUrl: string, spreadsheetUrl: string) => {
    const updated = await updateDriveConfigApi({ webhookUrl, spreadsheetUrl });
    setDriveConfig(updated);
    if (spreadsheetUrl) {
      setSpreadsheetLink(spreadsheetUrl);
    }
    mostrarToast('Configuración de Google Drive actualizada');
  };

  const handleProbarConexionDrive = async (targetUrl?: string) => {
    return await testDriveWebhookApi(targetUrl);
  };

  const handleRecargarDeDrive = async () => {
    setIsSyncing(true);
    try {
      const resWebhook = await syncMaestroFromDriveApi();
      if (resWebhook.success && resWebhook.maestro && resWebhook.maestro.length > 0) {
        setMaestro(resWebhook.maestro);
        mostrarToast(`¡Sincronizado! Se cargaron ${resWebhook.maestro.length} trabajadores de Google Drive`);
        return;
      }

      const activeToken = token || (await getAccessToken());
      if (activeToken && spreadsheetId) {
        const trabajadoresDrive = await fetchMaestroFromDrive(activeToken, spreadsheetId);
        if (trabajadoresDrive.length > 0) {
          setMaestro((prev) => {
            const mapa = new Map<string, TrabajadorMaestro>();
            prev.forEach((t) => mapa.set(t.codigo.trim().toUpperCase(), t));
            trabajadoresDrive.forEach((t) => mapa.set(t.codigo.trim().toUpperCase(), t));
            return Array.from(mapa.values());
          });
          await importMaestroBulkApi(trabajadoresDrive);
          mostrarToast(`Se cargaron ${trabajadoresDrive.length} trabajadores desde la hoja de Drive`);
          return;
        }
      }

      if (resWebhook.error) {
        mostrarToast(resWebhook.error);
      }
      setIsDriveModalOpen(true);
    } catch {
      setIsDriveModalOpen(true);
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSetActiveTab = (tab: TabNavegacion) => {
    if (tab === 'formulario' && !puedeVerPersonal) {
      setActiveTab(obtenerPrimeraTabPermitida());
      return;
    }
    if (tab === 'int-ext' && !puedeVerIntExt) {
      setActiveTab(obtenerPrimeraTabPermitida());
      return;
    }
    if (tab === 'especiales-personal' && !puedeVerEp) {
      setActiveTab(obtenerPrimeraTabPermitida());
      return;
    }
    if (tab === 'solicitud-comunidad' && !puedeVerComunidad) {
      setActiveTab(obtenerPrimeraTabPermitida());
      return;
    }
    if (tab === 'obsequio-visitantes' && !puedeVerVisitantes) {
      setActiveTab(obtenerPrimeraTabPermitida());
      return;
    }
    if (tab === 'consolidado' && !puedeVerConsolidadoTab) {
      setActiveTab(obtenerPrimeraTabPermitida());
      return;
    }
    if (tab === 'solicitudes' && !puedeVerResumen) {
      setActiveTab(obtenerPrimeraTabPermitida());
      return;
    }
    if (tab === 'maestro' && !puedeVerMaestro) {
      setActiveTab(obtenerPrimeraTabPermitida());
      return;
    }
    if (tab === 'permisos' && !esAdminSistema) {
      setActiveTab(obtenerPrimeraTabPermitida());
      return;
    }
    if (tab === 'correos-autorizados' && !esAdminSistema) {
      setActiveTab(obtenerPrimeraTabPermitida());
      return;
    }
    if (tab === 'bloqueos-temporada' && !esAdminSistema) {
      setActiveTab(obtenerPrimeraTabPermitida());
      return;
    }
    setActiveTab(tab);
  };

  const handleCerrarSesion = () => {
    setSesion(null);
    setMenuMovilAbierto(false);
    setActiveTab('formulario');
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 flex font-sans">
      {syncToast && (
        <div className="fixed bottom-4 right-4 z-50 bg-[#0a2958] text-white text-xs font-bold py-2.5 px-4 rounded-xl shadow-xl border border-white/20 animate-in fade-in slide-in-from-bottom-2 duration-200">
          {syncToast}
        </div>
      )}

      <DriveConfigModal
        isOpen={isDriveModalOpen && esAdminSistema}
        onClose={() => setIsDriveModalOpen(false)}
        config={driveConfig}
        onGuardarConfig={handleGuardarDriveConfig}
        onProbarConexion={handleProbarConexionDrive}
      />

      {/* Menú lateral izquierdo fijo (visible al iniciar sesión) */}
      {sesion && (
        <SidebarNavegacion
          activeTab={activeTab}
          onSelectTab={handleSetActiveTab}
          sesion={sesion}
          onCerrarSesion={handleCerrarSesion}
          totalSolicitudes={solicitudes.length}
          totalConsolidado={
            solicitudesEspecialesPersonal.length +
            solicitudesIntExt.length +
            obsequioVisitantes.length +
            solicitudesComunidad.length
          }
          permisosFormularios={permisosFormularios}
          driveConfig={driveConfig}
          userGoogleConnected={!!user}
          onOpenDriveModal={() => {
            if (esAdminSistema) setIsDriveModalOpen(true);
          }}
          abiertoMovil={menuMovilAbierto}
          onCerrarMovil={() => setMenuMovilAbierto(false)}
        />
      )}

      {/* Área principal a la derecha del menú lateral */}
      <div className="flex-1 min-w-0 flex flex-col min-h-screen">
        <Navbar
          activeTab={activeTab}
          user={user}
          driveConfig={driveConfig}
          onOpenDriveModal={() => {
            if (esAdminSistema) setIsDriveModalOpen(true);
          }}
          sesion={sesion}
          onToggleMenuMovil={() => setMenuMovilAbierto((prev) => !prev)}
        />

        <main className="flex-1 min-w-0">
          {!sesion ? (
            <LoginCodigo
              maestro={maestro}
              adminConfig={adminPermisosConfig}
              permisosSincronizados={permisosSincronizados}
              cargando={maestro.length === 0}
              sincronizando={sincronizandoMaestroInicial}
              maestroSincronizado={maestroSincronizadoDrive}
              onRefrescarMaestro={sincronizarMaestroPrioritario}
              onRefrescarPermisos={handleRefrescarPermisosIngreso}
              onIngresar={(t) => {
                setSesion(t);
                setMenuMovilAbierto(typeof window !== 'undefined' ? window.innerWidth < 1024 : false);
                setActiveTab('formulario');
                if (!maestroSincronizadoDrive) {
                  sincronizarMaestroPrioritario().catch(() => {});
                }
              }}
            />
          ) : (
            <>
              {puedeVerPersonal && activeTab === 'formulario' && (
                <SolicitudForm
                  maestro={maestro}
                  solicitudes={solicitudes}
                  bloqueosTemporada={bloqueosTemporada}
                  onGuardarSolicitud={handleGuardarSolicitud}
                  isDriveConnected={esAdminSistema && !!driveConfig.webhookUrl}
                  spreadsheetLink={esAdminSistema ? spreadsheetLink || driveConfig.spreadsheetUrl : null}
                  onRecargarMaestroDeDrive={esAdminSistema ? handleRecargarDeDrive : undefined}
                  sesion={sesion}
                  onCerrarSesion={handleCerrarSesion}
                />
              )}

              {puedeVerIntExt && activeTab === 'int-ext' && (
                <SolicitudIntExtForm
                  sesion={sesion}
                  solicitudesIntExt={solicitudesIntExt}
                  sheetsSupported={intExtSheetsSupported}
                  emailSupported={intExtEmailSupported}
                  intExtSheetActual={intExtSheetActual}
                  needsAppsScriptSheetUpdate={intExtSheetMismatch}
                  onGuardarSolicitudIntExt={handleGuardarSolicitudIntExt}
                  onRecargarIntExt={handleRecargarIntExt}
                  onCerrarSesion={handleCerrarSesion}
                  correosFijosConfig={correosAutorizados['int-ext']}
                />
              )}

              {puedeVerEp && activeTab === 'especiales-personal' && (
                <EspecialesPersonalForm
                  sesion={sesion}
                  maestro={maestro}
                  solicitudesEspecialesPersonal={solicitudesEspecialesPersonal}
                  sheetsSupported={epSheetsSupported}
                  emailSupported={epEmailSupported}
                  especialesPersonalSheetActual={epSheetActual}
                  needsAppsScriptUpdate={epNeedsAppsScriptUpdate}
                  onGuardarEspecialPersonal={handleGuardarEspecialPersonal}
                  onRecargarEspecialPersonal={handleRecargarEspecialPersonal}
                  onRecargarMaestro={handleRecargarMaestroSilencioso}
                  onCerrarSesion={handleCerrarSesion}
                  correosFijosConfig={correosAutorizados['especiales-personal']}
                />
              )}

              {puedeVerComunidad && activeTab === 'solicitud-comunidad' && (
                <SolicitudComunidadForm
                  sesion={sesion}
                  solicitudesComunidad={solicitudesComunidad}
                  sheetsSupported={scSheetsSupported}
                  emailSupported={scEmailSupported}
                  solicitudComunidadSheetActual={scSheetActual}
                  needsAppsScriptUpdate={scNeedsAppsScriptUpdate}
                  onGuardarSolicitudComunidad={handleGuardarSolicitudComunidad}
                  onRecargarSolicitudComunidad={handleRecargarSolicitudComunidad}
                  onCerrarSesion={handleCerrarSesion}
                  correosFijosConfig={correosAutorizados['solicitud-comunidad']}
                />
              )}

              {puedeVerVisitantes && activeTab === 'obsequio-visitantes' && (
                <ObsequioVisitantesForm
                  sesion={sesion}
                  obsequioVisitantes={obsequioVisitantes}
                  sheetsSupported={ovSheetsSupported}
                  emailSupported={ovEmailSupported}
                  obsequioVisitantesSheetActual={ovSheetActual}
                  needsAppsScriptUpdate={ovNeedsAppsScriptUpdate}
                  onGuardarObsequioVisitante={handleGuardarObsequioVisitante}
                  onRecargarObsequioVisitantes={handleRecargarObsequioVisitantes}
                  onCerrarSesion={handleCerrarSesion}
                  correosFijosConfig={correosAutorizados['obsequio-visitantes']}
                />
              )}

              {puedeVerConsolidadoTab && activeTab === 'consolidado' && (
                <ConsolidadoModule
                  sesion={sesion}
                  permisosFormularios={permisosFormularios}
                  solicitudesEspecialesPersonal={solicitudesEspecialesPersonal}
                  solicitudesIntExt={solicitudesIntExt}
                  obsequioVisitantes={obsequioVisitantes}
                  solicitudesComunidad={solicitudesComunidad}
                  onRecargarConsolidado={handleRecargarConsolidado}
                  onActualizarEstado={handleActualizarEstadoConsolidado}
                />
              )}

              {puedeVerResumen && activeTab === 'solicitudes' && (
                <SolicitudesTable
                  solicitudes={solicitudes}
                  isDriveConnected={esAdminSistema && !!(driveConfig.webhookUrl || user)}
                  spreadsheetLink={esAdminSistema ? spreadsheetLink || driveConfig.spreadsheetUrl : null}
                  onSincronizarConDrive={async () => {
                    if (esAdminSistema) setIsDriveModalOpen(true);
                  }}
                  isSyncing={isSyncing}
                  sesion={sesion}
                  onActualizarReclamoRamo={handleActualizarReclamoRamo}
                />
              )}

              {puedeVerMaestro && activeTab === 'maestro' && (
                <MaestroTrabajadores
                  maestro={maestro}
                  onAgregarTrabajador={handleAgregarTrabajador}
                  onImportarCSV={handleImportarCSV}
                  isDriveConnected={!!(driveConfig.webhookUrl || user)}
                  onRecargarDeDrive={handleRecargarDeDrive}
                  isSyncing={isSyncing}
                />
              )}

              {esAdminSistema && activeTab === 'permisos' && (
                <PermisosFormulariosPanel
                  sesion={sesion}
                  maestro={maestro}
                  permisos={permisosFormularios}
                  adminConfig={adminPermisosConfig}
                  sheetsSupported={permisosSheetsSupported}
                  needsAppsScriptUpdate={permisosNeedsAppsScriptUpdate}
                  onGuardarPermisos={handleGuardarPermisos}
                  onRestaurarDefecto={handleRestaurarPermisosDefecto}
                />
              )}

              {esAdminSistema && activeTab === 'correos-autorizados' && (
                <CorreosAutorizadosPanel
                  correosAutorizados={correosAutorizados}
                  sheetsSupported={correosSheetsSupported}
                  needsAppsScriptUpdate={correosNeedsAppsScriptUpdate}
                  onGuardarCorreos={handleGuardarCorreosAutorizados}
                  onRestaurarDefecto={handleRestaurarCorreosDefecto}
                />
              )}

              {esAdminSistema && activeTab === 'bloqueos-temporada' && (
                <BloqueosTemporadaPanel
                  bloqueos={bloqueosTemporada}
                  sheetsSupported={bloqueosSheetsSupported}
                  needsAppsScriptUpdate={bloqueosNeedsAppsScriptUpdate}
                  onGuardarBloqueos={handleGuardarBloqueosTemporada}
                  onRecargar={handleRecargarBloqueosTemporada}
                />
              )}
            </>
          )}
        </main>

        <footer className="bg-white border-t border-slate-200 py-3.5 px-4 sm:px-6 text-xs text-slate-500">
          <div className="flex items-center justify-center text-center">
            <div className="flex flex-wrap items-center justify-center gap-2">
              <span className="font-bold text-[#0a2958]">© 2026 MG Consultores S.A.S</span>
              <span>•</span>
              <span>Sistema de Flor de Obsequio (Sedes MG, HA, SC)</span>
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
}
