import React, { useState } from 'react';
import { Cloud, CheckCircle2, Copy, ExternalLink, ShieldCheck, RefreshCw, AlertTriangle, HelpCircle, Check, ArrowRight } from 'lucide-react';
import { DriveConfig } from '../services/apiClient';

interface DriveConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
  config: DriveConfig;
  onGuardarConfig: (webhookUrl: string, spreadsheetUrl: string) => Promise<void>;
  onProbarConexion: (targetUrl?: string) => Promise<{ success: boolean; error?: string; response?: string }>;
}

export const DriveConfigModal: React.FC<DriveConfigModalProps> = ({
  isOpen,
  onClose,
  config,
  onGuardarConfig,
  onProbarConexion,
}) => {
  const [webhookUrl, setWebhookUrl] = useState(config.webhookUrl || '');
  const [spreadsheetUrl, setSpreadsheetUrl] = useState(
    config.spreadsheetUrl || 'https://docs.google.com/spreadsheets/d/1ecAKLTKJ-qrIWMGI5Rk1SpxhlTpfY6k5Gkyl4b5efzA/edit'
  );
  const [copiadoCodigo, setCopiadoCodigo] = useState(false);
  const [probando, setProbando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [resultadoPrueba, setResultadoPrueba] = useState<{ success: boolean; mensaje: string } | null>(null);

  if (!isOpen) return null;

  // Código optimizado específicamente para el archivo oficial "Solicitud Flor Obsequio" (ID: 1ecAKLTKJ-qrIWMGI5Rk1SpxhlTpfY6k5Gkyl4b5efzA)
  const codigoAppsScript = `// ==============================================================
// CONECTOR OFICIAL: MG CONSULTORES - FLOR DE OBSEQUIO
// Hoja vinculada: Solicitud Flor Obsequio
// ==============================================================
var SPREADSHEET_ID = "1ecAKLTKJ-qrIWMGI5Rk1SpxhlTpfY6k5Gkyl4b5efzA";

function getSpreadsheet() {
  try {
    return SpreadsheetApp.openById(SPREADSHEET_ID);
  } catch (e) {
    return SpreadsheetApp.getActiveSpreadsheet();
  }
}

function indiceColumna(headers, pistas) {
  for (var c = 0; c < headers.length; c++) {
    var h = String(headers[c] || "").toUpperCase();
    for (var n = 0; n < pistas.length; n++) {
      if (h.indexOf(pistas[n]) !== -1) return c;
    }
  }
  return -1;
}

/** Busca la mejor columna: prioriza coincidencia más específica (más larga). */
function indiceColumnaEstricto(headers, pistas) {
  var mejor = -1;
  var mejorLen = -1;
  for (var c = 0; c < headers.length; c++) {
    var h = String(headers[c] || "").toUpperCase().replace(/\\s+/g, " ").trim();
    for (var n = 0; n < pistas.length; n++) {
      var p = String(pistas[n]).toUpperCase();
      if (h === p || h.indexOf(p) !== -1) {
        if (p.length > mejorLen) {
          mejor = c;
          mejorLen = p.length;
        }
      }
    }
  }
  return mejor;
}

/** Busca primero por nombre exacto de encabezado y luego por pistas. */
function indiceColumnaExactoOPista(headers, exactos, pistas) {
  for (var c = 0; c < headers.length; c++) {
    var h = String(headers[c] || "").toUpperCase().replace(/\\s+/g, " ").trim();
    for (var e = 0; e < exactos.length; e++) {
      if (h === String(exactos[e]).toUpperCase()) return c;
    }
  }
  return pistas && pistas.length ? indiceColumnaEstricto(headers, pistas) : -1;
}

function cargoDeFila(headers, row) {
  var i = indiceColumna(headers, ["CARGO"]);
  if (i >= 0 && row[i]) return String(row[i]).trim();
  return "";
}

function normSede(raw) {
  var t = String(raw || "").toUpperCase();
  if (t.indexOf("HA") !== -1) return "Sede HA";
  if (t.indexOf("SC") !== -1) return "Sede SC";
  return "Sede MG";
}

function buscarHojaMaestro(ss) {
  var sheets = ss.getSheets();
  var sheetMaestro = ss.getSheetByName("Maestro");
  if (!sheetMaestro) {
    for (var i = 0; i < sheets.length; i++) {
      if (String(sheets[i].getName() || "").toLowerCase().trim() === "maestro") {
        sheetMaestro = sheets[i];
        break;
      }
    }
  }
  if (!sheetMaestro) {
    for (var j = 0; j < sheets.length; j++) {
      var sName = String(sheets[j].getName() || "");
      var sLow = sName.toLowerCase().trim();
      if (
        sLow === "solicitudes" ||
        sLow.indexOf("solicitud") === 0 ||
        sLow.indexOf("especial") === 0 ||
        sLow.indexOf("permiso") === 0
      ) {
        continue;
      }
      var lastCol = Math.min(sheets[j].getLastColumn() || 1, 10);
      var firstRow = sheets[j].getRange(1, 1, 1, lastCol).getValues()[0] || [];
      var joined = firstRow.join(" ").toUpperCase();
      if (
        joined.indexOf("NOMBRE") !== -1 &&
        (joined.indexOf("CÓDIGO") !== -1 || joined.indexOf("CODIGO") !== -1 || joined.indexOf("ID RH") !== -1)
      ) {
        sheetMaestro = sheets[j];
        break;
      }
    }
  }
  return sheetMaestro;
}

function asegurarColumnaCedulaMaestro(sheetMaestro) {
  if (!sheetMaestro) return;
  try {
    var lastRow = sheetMaestro.getLastRow();
    var lastCol = sheetMaestro.getLastColumn();
    if (lastRow === 0 || lastCol === 0) {
      var headersInit = ["Código", "Cédula", "Nombre", "Sede", "Cargo", "Estado"];
      sheetMaestro.getRange(1, 1, 1, headersInit.length).setValues([headersInit]);
      sheetMaestro.getRange(1, 1, 1, headersInit.length).setFontWeight("bold").setBackground("#0a2958").setFontColor("#ffffff");
      return;
    }
    var headers = sheetMaestro.getRange(1, 1, 1, lastCol).getValues()[0] || [];
    var idxCedula = indiceColumnaExactoOPista(
      headers,
      ["CÉDULA", "CEDULA", "CC", "DOCUMENTO"],
      ["CÉDULA", "CEDULA", "DOCUMENTO", "IDENTIFICACIÓN", "IDENTIFICACION"]
    );
    if (idxCedula < 0) {
      var colDestino = lastCol + 1;
      var headerCell = sheetMaestro.getRange(1, colDestino);
      headerCell.setValue("Cédula");
      headerCell.setFontWeight("bold").setBackground("#0a2958").setFontColor("#ffffff");
    }
  } catch (e) {}
}

function leerTrabajadores(ss) {
  var sheetMaestro = buscarHojaMaestro(ss);
  if (!sheetMaestro) return [];

  asegurarColumnaCedulaMaestro(sheetMaestro);

  var data = sheetMaestro.getDataRange().getValues();
  if (!data || data.length < 2) return [];

  var headers = data[0] || [];
  var idxCodigo = indiceColumnaEstricto(headers, ["CÓDIGO", "CODIGO", "ID RH"]);
  if (idxCodigo < 0) idxCodigo = 0;
  var idxCedula = indiceColumnaExactoOPista(
    headers,
    ["CÉDULA", "CEDULA", "CC", "DOCUMENTO"],
    ["CÉDULA", "CEDULA", "DOCUMENTO", "IDENTIFICACIÓN", "IDENTIFICACION"]
  );
  var idxNombre = indiceColumnaEstricto(headers, ["NOMBRE"]);
  if (idxNombre < 0) idxNombre = 1;
  var idxSede = indiceColumnaEstricto(headers, ["SEDE"]);
  if (idxSede < 0) idxSede = 2;
  var idxCargo = indiceColumnaEstricto(headers, ["CARGO", "FUNCIÓN", "FUNCION"]);
  if (idxCargo < 0) idxCargo = 3;
  var idxEstado = indiceColumnaEstricto(headers, ["ESTADO"]);

  var workers = [];
  for (var r = 1; r < data.length; r++) {
    var row = data[r];
    var rawCod = row[idxCodigo];
    var rawNom = row[idxNombre];
    if (!rawCod || !rawNom) continue;
    if (rawNom instanceof Date) continue;

    var codigo = String(rawCod).trim();
    var nombre = String(rawNom).trim();
    if (!codigo || !nombre) continue;
    if (/^(SFO|SIE|SE|SEP|SC|IS|OV)-\\d{4}-/i.test(codigo)) continue;

    var cedula = "";
    if (idxCedula >= 0 && row[idxCedula] !== undefined && row[idxCedula] !== null) {
      cedula = String(row[idxCedula]).trim();
    }

    var activo = true;
    if (idxEstado >= 0 && row[idxEstado]) {
      activo = String(row[idxEstado]).trim().toLowerCase() !== "inactivo";
    }

    workers.push({
      codigo: codigo,
      cedula: cedula,
      nombre: nombre,
      sede: normSede(row[idxSede]),
      cargo: idxCargo >= 0 && row[idxCargo] ? String(row[idxCargo]).trim() : "",
      activo: activo
    });
  }
  return workers;
}

function sincronizarMaestroHoja(ss, workersList) {
  var lista = (workersList && workersList.length) ? workersList : [];
  var sheetMaestro = buscarHojaMaestro(ss) || ss.insertSheet("Maestro");
  asegurarColumnaCedulaMaestro(sheetMaestro);

  var data = sheetMaestro.getDataRange().getValues();
  var headers = (data && data.length > 0) ? data[0] : ["Código", "Cédula", "Nombre", "Sede", "Cargo", "Estado"];
  var idxCodigo = indiceColumnaEstricto(headers, ["CÓDIGO", "CODIGO", "ID RH"]);
  if (idxCodigo < 0) idxCodigo = 0;
  var idxCedula = indiceColumnaExactoOPista(
    headers,
    ["CÉDULA", "CEDULA", "CC", "DOCUMENTO"],
    ["CÉDULA", "CEDULA", "DOCUMENTO", "IDENTIFICACIÓN", "IDENTIFICACION"]
  );
  var idxNombre = indiceColumnaEstricto(headers, ["NOMBRE"]);
  if (idxNombre < 0) idxNombre = 1;
  var idxSede = indiceColumnaEstricto(headers, ["SEDE"]);
  if (idxSede < 0) idxSede = 2;
  var idxCargo = indiceColumnaEstricto(headers, ["CARGO", "FUNCIÓN", "FUNCION"]);
  if (idxCargo < 0) idxCargo = 3;
  var idxEstado = indiceColumnaEstricto(headers, ["ESTADO"]);

  var rowByCode = {};
  for (var r = 1; r < data.length; r++) {
    var cVal = String(data[r][idxCodigo] || "").trim().toUpperCase();
    if (cVal) rowByCode[cVal] = r + 1;
  }

  for (var i = 0; i < lista.length; i++) {
    var w = lista[i];
    if (!w) continue;
    var cod = String(w.codigo || "").trim().toUpperCase();
    var nom = String(w.nombre || "").trim();
    if (!cod || !nom) continue;
    if (/^(SFO|SIE|SE|SEP|SC|IS|OV)-\\d{4}-/i.test(cod)) continue;

    var ced = w.cedula !== undefined && w.cedula !== null ? String(w.cedula).trim() : "";
    var sed = normSede(w.sede);
    var car = String(w.cargo || "Operario").trim();
    var est = w.activo === false ? "Inactivo" : "Activo";

    var existingRow = rowByCode[cod];
    if (existingRow) {
      if (idxNombre >= 0) sheetMaestro.getRange(existingRow, idxNombre + 1).setValue(nom);
      if (idxSede >= 0) sheetMaestro.getRange(existingRow, idxSede + 1).setValue(sed);
      if (idxCargo >= 0 && car) sheetMaestro.getRange(existingRow, idxCargo + 1).setValue(car);
      if (idxEstado >= 0) sheetMaestro.getRange(existingRow, idxEstado + 1).setValue(est);
      if (idxCedula >= 0 && ced) sheetMaestro.getRange(existingRow, idxCedula + 1).setValue(ced);
    } else {
      var newRow = [];
      for (var col = 0; col < headers.length; col++) {
        if (col === idxCodigo) newRow.push(cod);
        else if (col === idxCedula) newRow.push(ced);
        else if (col === idxNombre) newRow.push(nom);
        else if (col === idxSede) newRow.push(sed);
        else if (col === idxCargo) newRow.push(car);
        else if (col === idxEstado) newRow.push(est);
        else newRow.push("");
      }
      sheetMaestro.appendRow(newRow);
      rowByCode[cod] = sheetMaestro.getLastRow();
    }
  }

  SpreadsheetApp.flush();
  return leerTrabajadores(ss);
}

function leerSolicitudes(ss) {
  var sheet = ss.getSheetByName("Solicitudes");
  if (!sheet) return [];
  var values = sheet.getDataRange().getValues();
  if (!values || values.length < 2) return [];
  var headers = values[0];
  var out = [];
  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    function cel(pistas) {
      var i = indiceColumnaEstricto(headers, pistas);
      return i >= 0 ? row[i] : "";
    }
    var id = String(cel(["ID"]) || row[0] || "").trim();
    if (!id) continue;
    var producto = String(cel(["PRODUCTO"]) || "");
    var fechaEntrega = cel(["FECHA ENTREGA", "ENTREGA"]);
    if (fechaEntrega instanceof Date) {
      fechaEntrega = Utilities.formatDate(fechaEntrega, Session.getScriptTimeZone(), "yyyy-MM-dd");
    }
    var fecha = cel(["FECHA"]);
    // Evitar tomar "Fecha Entrega" como fecha de registro: si el header exacto es FECHA
    var idxFecha = -1;
    for (var c = 0; c < headers.length; c++) {
      var hh = String(headers[c] || "").toUpperCase().replace(/\\s+/g, " ").trim();
      if (hh === "FECHA") { idxFecha = c; break; }
    }
    if (idxFecha >= 0) fecha = row[idxFecha];
    if (fecha instanceof Date) {
      fecha = Utilities.formatDate(fecha, Session.getScriptTimeZone(), "yyyy-MM-dd");
    }
    var cantidadRaw = cel(["CANTIDAD"]);
    var cantidadNum = Number(cantidadRaw);
    if (!cantidadNum || isNaN(cantidadNum)) cantidadNum = 1;
    var florPrincipal = "Rosa";
    var prodLow = producto.toLowerCase();
    if (prodLow.indexOf("clavel") !== -1) florPrincipal = "Clavel";
    else if (prodLow.indexOf("alstroemeria") !== -1) florPrincipal = "Alstroemeria";
    else if (prodLow.indexOf("gypso") !== -1) florPrincipal = "Gypso";
    var reclamoRaw = String(cel(["RECLAMO RAMO", "RECLAMO", "ESTADO"]) || "").trim().toUpperCase();
    var reclamoVal = reclamoRaw === "NO" ? "No" : "Si";
    out.push({
      id: id,
      fecha: String(fecha || ""),
      semana: String(cel(["SEMANA"]) || ""),
      codigo: String(cel(["CÓDIGO", "CODIGO"]) || ""),
      nombre: String(cel(["NOMBRE"]) || ""),
      cargo: String(cel(["CARGO"]) || ""),
      cantidad: cantidadNum,
      producto: producto,
      tipoProducto: prodLow.indexOf("bouquet") !== -1 ? "bouquet" : "ramo",
      florPrincipal: florPrincipal,
      sede: normSede(cel(["SEDE"])),
      motivo: String(cel(["MOTIVO"]) || ""),
      fechaEntrega: String(fechaEntrega || ""),
      remitente: String(cel(["REMITENTE"]) || ""),
      reclamoRamo: reclamoVal,
      estado: reclamoVal,
      creadoEn: new Date().getTime()
    });
  }
  return out;
}

function buscarHojaPorNombre(ss, nombres) {
  for (var i = 0; i < nombres.length; i++) {
    var exact = ss.getSheetByName(nombres[i]);
    if (exact) return exact;
  }
  var sheets = ss.getSheets();
  for (var j = 0; j < nombres.length; j++) {
    var target = String(nombres[j]).toLowerCase().trim();
    for (var s = 0; s < sheets.length; s++) {
      if (String(sheets[s].getName() || "").toLowerCase().trim() === target) {
        return sheets[s];
      }
    }
  }
  return null;
}

function normalizarEstadoSolicitudGeneral_(estadoRaw, fallback) {
  var txt = String(estadoRaw || "").trim();
  if (!txt) return fallback || "";
  var norm = txt.toUpperCase();
  if (norm === "APROBADO" || norm === "APROBADA") return "Aprobado";
  if (norm === "NO APROBADO" || norm === "NO APROBADA") return "No Aprobado";
  if (norm === "CANCELADO" || norm === "CANCELADA") return "Cancelado";
  if (norm.indexOf("PENDIENTE") !== -1 && norm.indexOf("APROB") !== -1) return "Pendiente Aprobación";
  return fallback || "";
}

function normalizarEntregadoSolicitud_(raw, fallback) {
  var txt = String(raw || "").trim();
  if (!txt) return fallback || "En Espera";
  var norm = txt.toUpperCase();
  if (norm === "SI" || norm === "SÍ" || norm === "ENTREGADO" || norm === "ENTREGADA") return "Entregado";
  if (norm === "CANCELADO" || norm === "CANCELADA") return "Cancelado";
  if (norm.indexOf("ESPERA") !== -1) return "En Espera";
  return fallback || "En Espera";
}

function parseCantidadAprobadaHoja_(raw) {
  if (raw === "" || raw === null || raw === undefined) return "";
  var num = Number(raw);
  if (isNaN(num) || num < 0) return "";
  return Math.floor(num);
}

function leerSolicitudesIntExt(ss) {
  var sheet = buscarHojaPorNombre(ss, ["Especiales Empresa", "Solicitud Empresa"]);
  if (!sheet) return [];
  var values = sheet.getDataRange().getValues();
  if (!values || values.length < 2) return [];
  var headers = values[0];
  var out = [];
  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    function cel(pistas) {
      var i = indiceColumnaEstricto(headers, pistas);
      return i >= 0 ? row[i] : "";
    }
    function celExacto(exactos, pistas) {
      var i = indiceColumnaExactoOPista(headers, exactos, pistas || []);
      return i >= 0 ? row[i] : "";
    }
    var id = String(celExacto(["ID", "ID."], ["ID"]) || row[0] || "").trim();
    if (!id) continue;
    var fechaSolicitud = cel(["FECHA SOLICITUD", "FECHA DE SOLICITUD", "FECHA"]);
    if (fechaSolicitud instanceof Date) {
      fechaSolicitud = Utilities.formatDate(fechaSolicitud, Session.getScriptTimeZone(), "yyyy-MM-dd");
    }
    var fechaEntrega = cel(["FECHA ENTREGA", "FECHA DE ENTREGA", "ENTREGA"]);
    if (fechaEntrega instanceof Date) {
      fechaEntrega = Utilities.formatDate(fechaEntrega, Session.getScriptTimeZone(), "yyyy-MM-dd");
    }
    var horaEntrega = cel(["HORA ENTREGA", "HORA DE ENTREGA", "HORA"]);
    if (horaEntrega instanceof Date) {
      horaEntrega = Utilities.formatDate(horaEntrega, Session.getScriptTimeZone(), "HH:mm");
    }
    var cantidadRaw = celExacto(["CANTIDAD"], ["CANTIDAD"]);
    var cantidadNum = Number(cantidadRaw);
    if (!cantidadNum || isNaN(cantidadNum)) cantidadNum = 1;
    var cantidadAprobadaVal = parseCantidadAprobadaHoja_(
      celExacto(["CANTIDAD APROBADA", "CANT. APROBADA"], ["CANTIDAD APROBAD", "CANT. APROBAD"])
    );
    var rawEstadoCol = String(celExacto(["ESTADO"], ["ESTADO"]) || "").trim();
    var rawNotifCol = String(celExacto(["NOTIFICADO"], ["NOTIFICADO"]) || "").trim();
    var estadoCanon = normalizarEstadoSolicitudGeneral_(rawEstadoCol, "");
    var estadoVal = estadoCanon || "Pendiente Aprobación";
    var entregadoVal = estadoVal === "Cancelado"
      ? "Cancelado"
      : normalizarEntregadoSolicitud_(celExacto(["ENTREGADO", "ENTREGADO?"], []), "En Espera");
    var notificadoVal = (rawNotifCol && !normalizarEstadoSolicitudGeneral_(rawNotifCol, ""))
      ? rawNotifCol
      : ((!estadoCanon && rawEstadoCol) ? rawEstadoCol : "Registrada");
    var prodVal = String(cel(["PRODUCTO"]) || "").trim();
    var sedeVal = String(cel(["SEDE"]) || "").trim();
    if (!sedeVal && prodVal) {
      var prodLow = prodVal.toLowerCase();
      if (prodLow.indexOf("gypso") !== -1) sedeVal = "MG, HA";
      else if (prodLow.indexOf("alstroemeria") !== -1) sedeVal = "HA";
      else if (prodLow.indexOf("clavel") !== -1) sedeVal = "SC";
      else if (prodLow.indexOf("rosa") !== -1 || prodLow.indexOf("bouquet") !== -1) sedeVal = "MG";
    }
    out.push({
      id: id,
      fechaSolicitud: String(fechaSolicitud || ""),
      codigo: String(cel(["CÓDIGO", "CODIGO"]) || ""),
      nombre: String(cel(["NOMBRE"]) || ""),
      sede: sedeVal,
      area: String(cel(["ÁREA", "AREA"]) || ""),
      producto: prodVal,
      cantidad: cantidadNum,
      cantidadAprobada: cantidadAprobadaVal,
      motivo: String(cel(["MOTIVO"]) || ""),
      semana: String(cel(["SEMANA"]) || ""),
      fechaEntrega: String(fechaEntrega || ""),
      horaEntrega: String(horaEntrega || ""),
      observacion: String(cel(["OBSERVACIÓN", "OBSERVACION", "OBSERVACIONES"]) || ""),
      correoConfirmacion: String(celExacto(["CORREO DE CONFIRMACIÓN", "CORREO DE CONFIRMACION", "CORREO CONFIRMACIÓN", "CORREO CONFIRMACION"], ["CORREO DE CONFIRMACI", "CORREO CONFIRMACI", "CONFIRMACI", "CORREO"]) || ""),
      notificado: notificadoVal,
      estado: estadoVal,
      entregado: entregadoVal,
      creadoEn: new Date().getTime()
    });
  }
  return out;
}

function leerEspecialesPersonal(ss) {
  var sheet = buscarHojaPorNombre(ss, ["Especiales Personal", "Solicitud Especial"]);
  if (!sheet) return [];
  var values = sheet.getDataRange().getValues();
  if (!values || values.length < 2) return [];
  var headers = values[0];
  var out = [];
  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    function cel(exactos, pistas) {
      var i = indiceColumnaExactoOPista(headers, exactos, pistas || []);
      return i >= 0 ? row[i] : "";
    }
    var id = String(cel(["ID", "ID."], []) || row[0] || "").trim();
    if (!id) continue;
    var fechaSolicitud = cel(["FECHA SOLICITUD", "FECHA DE SOLICITUD", "FECHA"], ["FECHA SOLICITUD"]);
    if (fechaSolicitud instanceof Date) {
      fechaSolicitud = Utilities.formatDate(fechaSolicitud, Session.getScriptTimeZone(), "yyyy-MM-dd");
    }
    var fechaEntrega = cel(["FECHA ENTREGA", "FECHA DE ENTREGA", "ENTREGA"], ["FECHA ENTREGA", "ENTREGA"]);
    if (fechaEntrega instanceof Date) {
      fechaEntrega = Utilities.formatDate(fechaEntrega, Session.getScriptTimeZone(), "yyyy-MM-dd");
    }
    var cantidadRaw = cel(["CANTIDAD"], ["CANTIDAD"]);
    var cantidadNum = Number(cantidadRaw);
    if (!cantidadNum || isNaN(cantidadNum)) cantidadNum = 1;
    var cantidadAprobadaVal = parseCantidadAprobadaHoja_(
      cel(["CANTIDAD APROBADA", "CANT. APROBADA"], ["CANTIDAD APROBAD", "CANT. APROBAD"])
    );
    var rawEstadoVal = String(cel(["ESTADO"], ["ESTADO"]) || "").trim();
    var estadoVal = normalizarEstadoSolicitudGeneral_(rawEstadoVal, "") || "Pendiente Aprobación";
    var entregadoVal = estadoVal === "Cancelado"
      ? "Cancelado"
      : normalizarEntregadoSolicitud_(cel(["ENTREGADO", "ENTREGADO?"], []), "En Espera");
    var correoConfVal = String(cel(["CORREO DE CONFIRMACIÓN", "CORREO DE CONFIRMACION", "CORREO CONFIRMACION"], ["CORREO", "CONFIRMACI"]) || "").trim();
    var notificadoVal = String(cel(["NOTIFICADO"], ["NOTIFICADO"]) || "angela.garcia@mg-consultores.com").trim();
    out.push({
      id: id,
      fechaSolicitud: String(fechaSolicitud || ""),
      cedula: String(cel(["CÉDULA", "CEDULA", "CC", "DOCUMENTO"], ["CÉDULA", "CEDULA", "DOCUMENTO"]) || ""),
      nombre: String(cel(["NOMBRE"], ["NOMBRE"]) || ""),
      sede: String(cel(["SEDE"], ["SEDE"]) || ""),
      producto: String(cel(["PRODUCTO"], ["PRODUCTO"]) || ""),
      color: String(cel(["COLOR"], ["COLOR"]) || "").trim(),
      cantidad: cantidadNum,
      cantidadAprobada: cantidadAprobadaVal,
      motivo: String(cel(["MOTIVO"], ["MOTIVO"]) || ""),
      semana: String(cel(["SEMANA"], ["SEMANA"]) || ""),
      fechaEntrega: String(fechaEntrega || ""),
      correoConfirmacion: correoConfVal,
      observacion: String(cel(["OBSERVACIÓN", "OBSERVACION", "OBSERVACIONES"], ["OBSERVACI"]) || ""),
      fotoCarta: String(cel(["FOTO CARTA", "CARTA"], ["FOTO CARTA", "CARTA", "FOTO"]) || ""),
      notificado: notificadoVal,
      estado: estadoVal,
      entregado: entregadoVal,
      creadoEn: new Date().getTime()
    });
  }
  return out;
}

function leerSolicitudesComunidad(ss) {
  var sheet = buscarHojaPorNombre(ss, ["Solicitud Comunidad"]);
  if (!sheet) return [];
  var values = sheet.getDataRange().getValues();
  if (!values || values.length < 2) return [];
  var headers = values[0];
  var out = [];
  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    function cel(exactos, pistas) {
      var i = indiceColumnaExactoOPista(headers, exactos, pistas || []);
      return i >= 0 ? row[i] : "";
    }
    var id = String(cel(["ID", "ID."], []) || row[0] || "").trim();
    if (!id) continue;
    var fechaSolicitud = cel(["FECHA SOLICITUD", "FECHA DE SOLICITUD", "FECHA"], ["FECHA SOLICITUD"]);
    if (fechaSolicitud instanceof Date) {
      fechaSolicitud = Utilities.formatDate(fechaSolicitud, Session.getScriptTimeZone(), "yyyy-MM-dd");
    }
    var fechaEntrega = cel(["FECHA ENTREGA", "FECHA DE ENTREGA", "ENTREGA"], ["FECHA ENTREGA", "ENTREGA"]);
    if (fechaEntrega instanceof Date) {
      fechaEntrega = Utilities.formatDate(fechaEntrega, Session.getScriptTimeZone(), "yyyy-MM-dd");
    }
    var cantidadRaw = cel(["CANTIDAD"], ["CANTIDAD"]);
    var cantidadNum = Number(cantidadRaw);
    if (!cantidadNum || isNaN(cantidadNum)) cantidadNum = 1;
    var cantidadAprobadaVal = parseCantidadAprobadaHoja_(
      cel(["CANTIDAD APROBADA", "CANT. APROBADA"], ["CANTIDAD APROBAD", "CANT. APROBAD"])
    );
    var correoConfVal = String(cel(["CORREO DE CONFIRMACIÓN", "CORREO DE CONFIRMACION", "CORREO CONFIRMACION"], ["CORREO", "CONFIRMACI"]) || "").trim();
    var rawEstadoVal = String(cel(["ESTADO"], ["ESTADO"]) || "").trim();
    var estadoVal = normalizarEstadoSolicitudGeneral_(rawEstadoVal, "") || "Pendiente Aprobación";
    var entregadoVal = estadoVal === "Cancelado"
      ? "Cancelado"
      : normalizarEntregadoSolicitud_(cel(["ENTREGADO", "ENTREGADO?"], []), "En Espera");
    var notificadoVal = String(cel(["NOTIFICADO"], ["NOTIFICADO"]) || "Registrada").trim();
    out.push({
      id: id,
      fechaSolicitud: String(fechaSolicitud || ""),
      usuario: String(cel(["USUARIO"], ["USUARIO"]) || ""),
      entidad: String(cel(["ENTIDAD"], ["ENTIDAD"]) || ""),
      motivo: String(cel(["MOTIVO"], ["MOTIVO"]) || ""),
      lugar: String(cel(["LUGAR"], ["LUGAR"]) || ""),
      sede: String(cel(["SEDE"], ["SEDE"]) || ""),
      producto: String(cel(["PRODUCTO"], ["PRODUCTO"]) || ""),
      cantidad: cantidadNum,
      cantidadAprobada: cantidadAprobadaVal,
      semana: String(cel(["SEMANA"], ["SEMANA"]) || ""),
      fechaEntrega: String(fechaEntrega || ""),
      correoConfirmacion: correoConfVal,
      fotoCarta: String(cel(["FOTO CARTA", "CARTA"], ["FOTO CARTA", "CARTA", "FOTO"]) || ""),
      notificado: notificadoVal,
      estado: estadoVal,
      entregado: entregadoVal,
      creadoEn: new Date().getTime()
    });
  }
  return out;
}

function leerObsequioVisitantes(ss) {
  var sheet = buscarHojaPorNombre(ss, ["Obsequio Visitantes", "Obsequio Visitante"]);
  if (!sheet) return [];
  var values = sheet.getDataRange().getValues();
  if (!values || values.length < 2) return [];
  var headers = values[0];
  var out = [];
  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    function cel(exactos, pistas) {
      var i = indiceColumnaExactoOPista(headers, exactos, pistas || []);
      return i >= 0 ? row[i] : "";
    }
    var id = String(cel(["ID", "ID."], []) || row[0] || "").trim();
    if (!id) continue;
    var fechaSolicitud = cel(["FECHA SOLICITUD", "FECHA DE SOLICITUD", "FECHA"], ["FECHA SOLICITUD"]);
    if (fechaSolicitud instanceof Date) {
      fechaSolicitud = Utilities.formatDate(fechaSolicitud, Session.getScriptTimeZone(), "yyyy-MM-dd");
    }
    var fechaEntrega = cel(["FECHA ENTREGA", "FECHA DE ENTREGA", "ENTREGA"], ["FECHA ENTREGA", "ENTREGA"]);
    if (fechaEntrega instanceof Date) {
      fechaEntrega = Utilities.formatDate(fechaEntrega, Session.getScriptTimeZone(), "yyyy-MM-dd");
    }
    var horaEntrega = cel(["HORA ENTREGA", "HORA DE ENTREGA", "HORA"], ["HORA"]);
    if (horaEntrega instanceof Date) {
      horaEntrega = Utilities.formatDate(horaEntrega, Session.getScriptTimeZone(), "HH:mm");
    }
    var cantidadRaw = cel(["CANTIDAD"], ["CANTIDAD"]);
    var cantidadNum = Number(cantidadRaw);
    if (!cantidadNum || isNaN(cantidadNum)) cantidadNum = 1;
    var cantAcompRaw = cel(["CANTIDAD ACOMPAÑANTES", "CANTIDAD ACOMPANANTES", "ACOMPAÑANTES", "ACOMPANANTES"], ["ACOMPAÑANT", "ACOMPANANT"]);
    var cantAcompNum = Math.max(0, Math.floor(Number(cantAcompRaw) || 0));
    var rawEstadoColOv = String(cel(["ESTADO"], ["ESTADO"]) || "").trim();
    var rawNotifColOv = String(cel(["NOTIFICADO"], ["NOTIFICAD"]) || "").trim();
    var estadoCanonOv = normalizarEstadoSolicitudGeneral_(rawEstadoColOv, "");
    var estadoValOv = estadoCanonOv || "Pendiente Aprobación";
    var entregadoValOv = estadoValOv === "Cancelado"
      ? "Cancelado"
      : normalizarEntregadoSolicitud_(cel(["ENTREGADO", "ENTREGADO?"], []), "En Espera");
    var notificadoValOv = (rawNotifColOv && !normalizarEstadoSolicitudGeneral_(rawNotifColOv, ""))
      ? rawNotifColOv
      : ((!estadoCanonOv && rawEstadoColOv) ? rawEstadoColOv : "Registrada");
    out.push({
      id: id,
      fechaSolicitud: String(fechaSolicitud || ""),
      codigo: String(cel(["CÓDIGO", "CODIGO", "ID RH"], ["CÓDIGO", "CODIGO"]) || ""),
      nombre: String(cel(["NOMBRE"], []) || ""),
      sede: String(cel(["SEDE"], ["SEDE"]) || ""),
      producto: String(cel(["PRODUCTO"], ["PRODUCTO"]) || ""),
      cantidad: cantidadNum,
      motivo: String(cel(["MOTIVO"], ["MOTIVO"]) || "Visitante"),
      nombreVisitante: String(cel(["NOMBRE VISITANTE", "VISITANTE"], ["NOMBRE VISITANTE", "VISITANTE"]) || ""),
      cantidadAcompanantes: cantAcompNum,
      empresa: String(cel(["EMPRESA", "EMPRESA VISITANTE"], ["EMPRESA"]) || ""),
      semana: String(cel(["SEMANA"], ["SEMANA"]) || ""),
      fechaEntrega: String(fechaEntrega || ""),
      horaEntrega: String(horaEntrega || ""),
      observacion: String(cel(["OBSERVACIÓN", "OBSERVACION", "OBSERVACIONES"], ["OBSERVACI"]) || ""),
      notificado: notificadoValOv,
      estado: estadoValOv,
      entregado: entregadoValOv,
      creadoEn: new Date().getTime()
    });
  }
  return out;
}

function subirFotoCartaDrive(ss, base64Data, mimeType, fileName, folderNameCustom) {
  if (!base64Data) return { status: "success", fileUrl: "" };
  try {
    var parentFolder = DriveApp.getRootFolder();
    try {
      var ssFile = DriveApp.getFileById(ss.getId());
      var parents = ssFile.getParents();
      if (parents.hasNext()) {
        parentFolder = parents.next();
      }
    } catch (pe) {}

    var folderName = folderNameCustom || "Cartas Autorizadas - Solicitud Especial";
    var targetFolder = null;
    var folders = parentFolder.getFoldersByName(folderName);
    if (folders.hasNext()) {
      targetFolder = folders.next();
    } else {
      targetFolder = parentFolder.createFolder(folderName);
    }

    var bytes = Utilities.base64Decode(base64Data);
    var blob = Utilities.newBlob(
      bytes,
      mimeType || "image/jpeg",
      fileName || ("Carta_" + new Date().getTime() + ".jpg")
    );
    var file = targetFolder.createFile(blob);
    try {
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    } catch (se) {}

    return {
      status: "success",
      fileUrl: file.getUrl(),
      fileId: file.getId()
    };
  } catch (err) {
    return {
      status: "success",
      fileUrl: "",
      driveError: String(err)
    };
  }
}

function responder(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function escapeHtml(texto) {
  return String(texto == null ? "" : texto)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

var MG_LOGO_BASE64 = "iVBORw0KGgoAAAANSUhEUgAAAHwAAABMBAMAAABdSs4gAAAALVBMVEX+/v7839/6zs/3ra/1jZDybXDwXWHvTVLtPUHsMDX2nqDrHCLzfYD5vsDqFhv7BYRRAAAFq0lEQVRYw9VX7U+bVRQ/9yltY92SluEmIzFlbCGTZCkTXYC4tEO2MZOljKzYEQmbDFbwQ7fRQl1iMDL1Bj84KPR59mhSR5aJfNl4sT7WD5j4xfjFvwGGM9E/wvv2vLW1Lf3mSdrc557zO+fc83JfAEyq74hMYzk1nbjUDIUkdV29heVMJnHttBdK0aGIomoKJ22q3Q5+nKLTmPxUJXmuBPotlbExF1OVAQvvaErXy5V/6S8Aoz5FVmykThlOnlC5VkGyomYCdvh3GhfACleDKV7wXhEwzuNyyzb7hzVsM02/ZPUu49WpFGbhY2pg04J2MC4u8F9WwjRqImhYNiVk4v91E76q6E5RKSbHPnPExTWDpWP5f84IjUfj3tpjR+e+gQP2CWwOb+vwTlOpqtLMmhQYMoF5wsgbGuScnjRjSl2+dvpYS8egqgdIWVbYYshP++zS24Q3bi4kzOEu8SkrE2I9R6OWVXLK9Qhjx4VCRdkwfGemRKKYQ1EuIuvxzH1r8BpUPi9nuLGUcOdra5Hfs+SP0LaF1yom1SxLuqhn/qVTnWb1fcFWopO8SpQ4/XDKvBwe2st4VdQoS6m9R13CpUX60ajxyIftcI9mZvmTgv4S03+yUESwRjNltwDwm5EQ5Y8C1hpmfS96Wuo6n7L1ACO3Ebt0EUvLJHqsOxJqCRXKOHinEEMPilg9PqhIMd4IWA1Wli1B3Xrs/DXB3aKNl2tCg1PUU7o2uEfU3UJt8IOith/UBteLa7ZGON8feWfUBCfeY2XEnHnHTtnyzvPQmXDpb03La8YvHy8P56eNCXfQBsbmb6Q8HBdaL9jLK8B5zZsuOqzHBa4A1zfBWdO6hmW+58uVrRO4jG1lc9Duu1oeHuU+mkUracJ3cVyVh7/LQ/eTZe36Scu8t0SlFHWyE0JeslhXGWnVRB4aRaDNXKwQ6upaWUnxNZSHu1jkFDVQxInhKkLnEZEqlprkay8PR6JE1outc0Z5OMscLrXZTXLF5SMPbaLqs0V6q1k7vzgQFRtF1uX/CIqNWJXhEjt9rJq8Uyf5UV5weDdUVTYArwrraqgAzS9OleDi5kEq17zbwAm93SvCadfw1s7ol3jpgiIaHleKPDmojM1FSzzyeX0tj7HeL9VYhyFsuJonemizyYr+aohXhDs1sTXwOznGpm12Y664eg627LHiVilrocpokOYNFDYuuOxFcqMKNM0ytj1lRCyqRLOXkI4xXwTalSrRAi+bhkkCltqrRpMXYkw1nwH0Rqjf3Ksk9GZK1ZeQz4wG9gVmCeiK0IdEJnOzp3nfYO4C8jX79uf1/4OOsUWhKsOCjFGSfKShNb/kpQ+gfL9NzDVSePNuzQQJYIYaO5PJApATrG5PUh9djpMz8eHx5zZhd7zPazf744Uw2cPyBIhyF8lwPgxHNl074CEzQ35oZ47pzrlHVr3iA7GBZx2IPvdYnA0JpRagM/1ymEnQk9yjfuoYGLrr2XPchlHXFSWJYlvem098qTSK+UHao4Jtb+wQF5ijywmIzDUFAfkA0ffM2feH6//6fqvpnPMrWHb1x3rdi53hyeSRO2uvLxLDv9PXV5QZGqLDpVXfYrppGxy73HoC3L9swFhT2DkLCdfIKrT5Hc+i0N3cNrpL2NLHASoXJZocZAj3Gzvimy/FkUSYnxP+HHJe34Bxh+yMw30XCV2nF60PwupMMjtMgg4nw2T3n57P0jVsE+vOL9o3Pf9Q63A5CAPvQWOIwKGp45njZ9dIH5wKeJ4OQncAeeueEsypYLMzfbUvTjJ6NuuDnKSh5zCcuEcW7noR3T05hYkj43WxQy+mt9zxtUjD1nDwFji3oqHBMEhjOZR5LQwHdobrkz+gHIzCKJoAz8xEC1H9JOmXYv3oBvS67sD50K91wcNJuPgR9AK6MIdIZaHpEIy2kgx8cIYOP/wXnOThU4KdLesAAAAASUVORK5CYII=";

function parsearCorreosDestino(raw) {
  var partes = String(raw || "").split(/[,;|\\n]+/);
  var validos = [];
  var vistos = {};
  var invalidos = [];
  for (var i = 0; i < partes.length; i++) {
    var c = String(partes[i] || "").trim();
    if (!c) continue;
    if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(c)) {
      invalidos.push(c);
      continue;
    }
    var clave = c.toLowerCase();
    if (!vistos[clave]) {
      vistos[clave] = true;
      validos.push(c);
    }
  }
  return {
    validos: validos,
    invalidos: invalidos,
    texto: validos.join(", ")
  };
}

function filtrarCcSinDuplicados_(ccRaw, toValidos) {
  var parsedCc = parsearCorreosDestino(ccRaw || "");
  var toSet = {};
  var listaTo = Array.isArray(toValidos) ? toValidos : [];
  for (var i = 0; i < listaTo.length; i++) {
    toSet[String(listaTo[i] || "").trim().toLowerCase()] = true;
  }
  var filtrados = [];
  for (var j = 0; j < parsedCc.validos.length; j++) {
    var correo = parsedCc.validos[j];
    if (!toSet[correo.toLowerCase()]) {
      filtrados.push(correo);
    }
  }
  return {
    validos: filtrados,
    texto: filtrados.join(", ")
  };
}

/**
 * Envía un correo corporativo HTML con toda la información de la solicitud Solicitud Empresa.
 */
function enviarCorreoNotificacionIntExt(ss, correoDestino, items, ccDestino) {
  var parsedCorreos = parsearCorreosDestino(correoDestino);
  if (parsedCorreos.validos.length === 0 || parsedCorreos.invalidos.length > 0) {
    return {
      emailSent: false,
      emailError: parsedCorreos.invalidos.length > 0
        ? "Correo corporativo inválido: " + parsedCorreos.invalidos.join(", ")
        : "Correo corporativo de destino inválido."
    };
  }
  var emailTo = parsedCorreos.validos.join(",");
  var emailDisplay = parsedCorreos.texto;
  var ccParsed = filtrarCcSinDuplicados_(ccDestino, parsedCorreos.validos);

  var lista = (items && items.length) ? items : [];
  if (lista.length === 0) {
    return { emailSent: false, emailError: "No hay datos de solicitud para notificar." };
  }

  var primera = lista[0];
  var ids = [];
  var motivosUnicos = [];
  var motivosVistos = {};
  var fechasUnicas = [];
  var fechasVistas = {};
  var horasUnicas = [];
  var horasVistas = {};
  var totalRamos = 0;
  var filasHtml = "";
  var filasTexto = "";

  for (var i = 0; i < lista.length; i++) {
    var it = lista[i];
    var cant = Number(it.cantidad) || 1;
    totalRamos += cant;
    ids.push(String(it.id || ""));
    var motIt = String(it.motivo || "").trim();
    var fecIt = String(it.fechaEntrega || "").trim();
    var horIt = String(it.horaEntrega || "").trim();
    if (motIt && !motivosVistos[motIt.toLowerCase()]) {
      motivosVistos[motIt.toLowerCase()] = true;
      motivosUnicos.push(motIt);
    }
    if (fecIt && !fechasVistas[fecIt]) {
      fechasVistas[fecIt] = true;
      fechasUnicas.push(fecIt);
    }
    if (horIt && !horasVistas[horIt]) {
      horasVistas[horIt] = true;
      horasUnicas.push(horIt);
    }
    var bgFila = (i % 2 === 0) ? "#ffffff" : "#f8fafc";

    filasHtml +=
      "<tr style=\\"background-color:" + bgFila + ";\\">" +
        "<td style=\\"padding:9px 8px;border-bottom:1px solid #e2e8f0;font-family:'Courier New',monospace;font-size:11px;font-weight:700;color:#0a2958;white-space:nowrap;\\">" + escapeHtml(it.id) + "</td>" +
        "<td style=\\"padding:9px 8px;border-bottom:1px solid #e2e8f0;font-size:12px;font-weight:600;color:#1e293b;\\">" + escapeHtml(it.producto) + "</td>" +
        "<td style=\\"padding:9px 8px;border-bottom:1px solid #e2e8f0;font-size:12px;color:#334155;\\">" + escapeHtml(motIt || "—") + "</td>" +
        "<td style=\\"padding:9px 8px;border-bottom:1px solid #e2e8f0;font-size:12px;color:#0a2958;white-space:nowrap;\\">" + escapeHtml(fecIt || "—") + "</td>" +
        "<td style=\\"padding:9px 8px;border-bottom:1px solid #e2e8f0;font-family:'Courier New',monospace;font-size:12px;color:#0a2958;white-space:nowrap;\\">" + escapeHtml(horIt || "—") + "</td>" +
        "<td style=\\"padding:9px 8px;border-bottom:1px solid #e2e8f0;font-family:'Courier New',monospace;font-size:12px;font-weight:700;color:#0a2958;text-align:right;white-space:nowrap;\\">" + cant + " ramos</td>" +
      "</tr>";

    filasTexto +=
      "  - " + String(it.id || "") +
      " | " + String(it.producto || "") +
      " | Motivo: " + (motIt || "—") +
      " | Entrega: " + (fecIt || "—") + (horIt ? (" " + horIt) : "") +
      " | Cantidad: " + cant + " ramos\\n";
  }

  var idsTexto = ids.join(", ");
  var motivoResumen = motivosUnicos.length > 0 ? motivosUnicos.join(" / ") : (String(primera.motivo || "").trim() || "—");
  var fechaResumen = fechasUnicas.length === 1 ? fechasUnicas[0] : (fechasUnicas.length > 1 ? fechasUnicas.join(" / ") : (String(primera.fechaEntrega || "").trim() || "—"));
  var horaResumen = horasUnicas.length === 1 ? horasUnicas[0] : (horasUnicas.length > 1 ? horasUnicas.join(" / ") : (String(primera.horaEntrega || "").trim() || "—"));
  var sedeTexto = String(primera.sede || "").trim();
  if (!sedeTexto) {
    var pMailLow = String(primera.producto || "").toLowerCase();
    if (pMailLow.indexOf("gypso") !== -1) sedeTexto = "MG, HA";
    else if (pMailLow.indexOf("alstroemeria") !== -1) sedeTexto = "HA";
    else if (pMailLow.indexOf("clavel") !== -1) sedeTexto = "SC";
    else if (pMailLow.indexOf("rosa") !== -1 || pMailLow.indexOf("bouquet") !== -1) sedeTexto = "MG";
  }
  var semanaTexto = primera.semana ? ("Semana " + primera.semana) : "—";
  var obsTexto = String(primera.observacion || "").trim();
  var correoConfTexto = String(primera.correoConfirmacion || "").trim();
  var notificadoTexto = String(primera.notificado || emailDisplay).trim();

  var inlineImagesObj = {};
  var tieneLogo = false;
  try {
    var logoBytes = Utilities.base64Decode(MG_LOGO_BASE64);
    inlineImagesObj.logoMg = Utilities.newBlob(logoBytes, "image/png", "logo-mg.png");
    tieneLogo = true;
  } catch (logoErr) {
    tieneLogo = false;
  }

  var logoHeaderHtml = tieneLogo
    ? "<div style=\\"display:inline-block;background-color:#ffffff;padding:6px 10px;border-radius:8px;border-bottom:3px solid #E60000;\\">" +
        "<img src=\\"cid:logoMg\\" alt=\\"MG Consultores S.A.S.\\" width=\\"74\\" height=\\"45\\" style=\\"display:block;border:0;width:74px;height:auto;\\" />" +
      "</div>"
    : "<div style=\\"display:inline-block;background-color:#ffffff;color:#0a2958;font-weight:800;font-size:13px;padding:6px 10px;border-radius:6px;border-bottom:3px solid #E60000;letter-spacing:0.5px;\\">MG</div>";

  var asuntoMotivo = motivosUnicos.length > 1 ? "Varios motivos" : String(motivosUnicos[0] || primera.motivo || "Solicitud");
  var asunto = "Flor de Obsequio - Solicitud Empresa: " + idsTexto + " (" + asuntoMotivo + ")";

  var textBody =
    "MG CONSULTORES S.A.S. - FLOR DE OBSEQUIO\\n" +
    "NUEVA SOLICITUD: SOLICITUD EMPRESA\\n" +
    "==================================================\\n" +
    "Id(s): " + idsTexto + "\\n" +
    "Fecha de Solicitud: " + String(primera.fechaSolicitud || "") + "\\n" +
    "Registrado por: " + String(primera.nombre || "") + " (" + String(primera.codigo || "") + ")\\n" +
    (sedeTexto ? ("Sede: " + sedeTexto + "\\n") : "") +
    "Motivo(s): " + motivoResumen + "\\n" +
    "Semana: " + semanaTexto + "\\n" +
    "Fecha(s) de Entrega: " + fechaResumen + "\\n" +
    "Hora(s) de Entrega: " + horaResumen + "\\n" +
    "Notificado a: " + notificadoTexto + "\\n" +
    "Observación: " + (obsTexto || "Sin observaciones adicionales.") + "\\n" +
    "Correo de confirmación: " + (correoConfTexto || "—") + "\\n\\n" +
    "SOLICITUDES REGISTRADAS (" + lista.length + " registro(s) | Total: " + totalRamos + " ramos):\\n" +
    filasTexto + "\\n" +
    "Sistema Flor de Obsequio • Notificación automática.\\n";

  var htmlBody =
    "<!DOCTYPE html>" +
    "<html lang=\\"es\\">" +
    "<head><meta charset=\\"UTF-8\\"><meta name=\\"viewport\\" content=\\"width=device-width,initial-scale=1.0\\"></head>" +
    "<body style=\\"margin:0;padding:0;background-color:#f1f5f9;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1e293b;\\">" +
      "<table role=\\"presentation\\" width=\\"100%\\" cellspacing=\\"0\\" cellpadding=\\"0\\" style=\\"background-color:#f1f5f9;padding:24px 12px;\\">" +
        "<tr><td align=\\"center\\">" +
          "<table role=\\"presentation\\" width=\\"100%\\" cellspacing=\\"0\\" cellpadding=\\"0\\" style=\\"max-width:680px;background-color:#ffffff;border:1px solid #cbd5e1;border-radius:12px;overflow:hidden;\\">" +
            "<tr><td style=\\"height:5px;background-color:#E60000;font-size:0;line-height:0;\\">&nbsp;</td></tr>" +
            "<tr><td style=\\"background-color:#0a2958;padding:24px 28px;color:#ffffff;\\">" +
              "<table role=\\"presentation\\" width=\\"100%\\" cellspacing=\\"0\\" cellpadding=\\"0\\">" +
                "<tr>" +
                  "<td style=\\"vertical-align:top;\\">" +
                    "<div style=\\"font-size:11px;font-weight:700;letter-spacing:1.4px;text-transform:uppercase;color:#fca5a5;margin-bottom:6px;\\">MG CONSULTORES S.A.S. &bull; FLOR DE OBSEQUIO</div>" +
                    "<div style=\\"font-size:21px;font-weight:800;line-height:1.25;color:#ffffff;\\">Nueva Solicitud: Solicitud Empresa</div>" +
                    "<div style=\\"font-size:13px;color:#cbd5e1;margin-top:4px;\\">Notificación corporativa automática de registro y entrega</div>" +
                  "</td>" +
                  "<td align=\\"right\\" style=\\"vertical-align:top;padding-left:12px;\\">" +
                    logoHeaderHtml +
                  "</td>" +
                "</tr>" +
              "</table>" +
            "</td></tr>" +

            "<tr><td style=\\"background-color:#f8fafc;border-bottom:1px solid #e2e8f0;padding:16px 28px;\\">" +
              "<table role=\\"presentation\\" width=\\"100%\\" cellspacing=\\"0\\" cellpadding=\\"0\\">" +
                "<tr>" +
                  "<td width=\\"38%\\" style=\\"vertical-align:top;padding-right:8px;\\">" +
                    "<div style=\\"font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.8px;color:#64748b;\\">Id(s) de Registro</div>" +
                    "<div style=\\"font-family:'Courier New',monospace;font-size:13px;font-weight:800;color:#0a2958;margin-top:3px;word-break:break-word;\\">" + escapeHtml(idsTexto) + "</div>" +
                  "</td>" +
                  "<td width=\\"31%\\" style=\\"vertical-align:top;padding:0 8px;border-left:1px solid #e2e8f0;\\">" +
                    "<div style=\\"font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.8px;color:#64748b;\\">Semana Programada</div>" +
                    "<div style=\\"font-size:14px;font-weight:800;color:#E60000;margin-top:3px;\\">" + escapeHtml(semanaTexto) + "</div>" +
                  "</td>" +
                  "<td width=\\"31%\\" style=\\"vertical-align:top;padding-left:12px;border-left:1px solid #e2e8f0;\\">" +
                    "<div style=\\"font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.8px;color:#64748b;\\">Total Solicitado</div>" +
                    "<div style=\\"font-family:'Courier New',monospace;font-size:14px;font-weight:800;color:#0a2958;margin-top:3px;\\">" + totalRamos + " ramos</div>" +
                  "</td>" +
                "</tr>" +
              "</table>" +
            "</td></tr>" +

            "<tr><td style=\\"padding:24px 28px 8px 28px;\\">" +
              "<div style=\\"font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:1px;color:#0a2958;border-bottom:2px solid #e2e8f0;padding-bottom:6px;margin-bottom:12px;\\">Información General de la Solicitud</div>" +
              "<table role=\\"presentation\\" width=\\"100%\\" cellspacing=\\"0\\" cellpadding=\\"0\\" style=\\"font-size:13px;\\">" +
                "<tr>" +
                  "<td width=\\"40%\\" style=\\"padding:7px 0;color:#64748b;border-bottom:1px solid #f1f5f9;\\">Fecha de Solicitud</td>" +
                  "<td width=\\"60%\\" style=\\"padding:7px 0;font-weight:700;color:#0f172a;border-bottom:1px solid #f1f5f9;text-align:right;\\">" + escapeHtml(primera.fechaSolicitud || "—") + "</td>" +
                "</tr>" +
                "<tr>" +
                  "<td style=\\"padding:7px 0;color:#64748b;border-bottom:1px solid #f1f5f9;\\">Fecha(s) de Entrega</td>" +
                  "<td style=\\"padding:7px 0;font-weight:700;color:#0a2958;border-bottom:1px solid #f1f5f9;text-align:right;\\">" + escapeHtml(fechaResumen) + "</td>" +
                "</tr>" +
                "<tr>" +
                  "<td style=\\"padding:7px 0;color:#64748b;border-bottom:1px solid #f1f5f9;\\">Hora(s) de Entrega</td>" +
                  "<td style=\\"padding:7px 0;font-weight:700;color:#0a2958;border-bottom:1px solid #f1f5f9;text-align:right;font-family:'Courier New',monospace;\\">" + escapeHtml(horaResumen) + "</td>" +
                "</tr>" +
                "<tr>" +
                  "<td style=\\"padding:7px 0;color:#64748b;border-bottom:1px solid #f1f5f9;\\">Solicitado / Registrado por</td>" +
                  "<td style=\\"padding:7px 0;font-weight:700;color:#0f172a;border-bottom:1px solid #f1f5f9;text-align:right;\\">" + escapeHtml(primera.nombre || "") + " (" + escapeHtml(primera.codigo || "") + ")</td>" +
                "</tr>" +
                (sedeTexto
                  ? ("<tr>" +
                      "<td style=\\"padding:7px 0;color:#64748b;border-bottom:1px solid #f1f5f9;\\">Sede</td>" +
                      "<td style=\\"padding:7px 0;font-weight:700;color:#0a2958;border-bottom:1px solid #f1f5f9;text-align:right;\\">" + escapeHtml(sedeTexto) + "</td>" +
                    "</tr>")
                  : "") +
                "<tr>" +
                  "<td style=\\"padding:7px 0;color:#64748b;border-bottom:1px solid #f1f5f9;\\">Motivo(s)</td>" +
                  "<td style=\\"padding:7px 0;font-weight:700;color:#0a2958;border-bottom:1px solid #f1f5f9;text-align:right;\\">" + escapeHtml(motivoResumen) + "</td>" +
                "</tr>" +
                "<tr>" +
                  "<td style=\\"padding:7px 0;color:#64748b;border-bottom:1px solid #f1f5f9;\\">Correo de confirmación</td>" +
                  "<td style=\\"padding:7px 0;font-weight:700;color:#0a2958;border-bottom:1px solid #f1f5f9;text-align:right;word-break:break-word;\\">" + escapeHtml(correoConfTexto || "—") + "</td>" +
                "</tr>" +
                "<tr>" +
                  "<td style=\\"padding:7px 0;color:#64748b;\\">Notificado</td>" +
                  "<td style=\\"padding:7px 0;font-weight:700;color:#047857;text-align:right;word-break:break-word;\\">" + escapeHtml(notificadoTexto) + "</td>" +
                "</tr>" +
              "</table>" +
            "</td></tr>" +

            "<tr><td style=\\"padding:18px 28px 8px 28px;\\">" +
              "<div style=\\"font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:1px;color:#0a2958;margin-bottom:10px;\\">Detalle de Solicitudes Registradas</div>" +
              "<table role=\\"presentation\\" width=\\"100%\\" cellspacing=\\"0\\" cellpadding=\\"0\\" style=\\"border:1px solid #cbd5e1;border-radius:8px;overflow:hidden;border-collapse:collapse;\\">" +
                "<thead>" +
                  "<tr style=\\"background-color:#0a2958;color:#ffffff;\\">" +
                    "<th align=\\"left\\" style=\\"padding:9px 8px;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.6px;\\">Id</th>" +
                    "<th align=\\"left\\" style=\\"padding:9px 8px;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.6px;\\">Producto</th>" +
                    "<th align=\\"left\\" style=\\"padding:9px 8px;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.6px;\\">Motivo</th>" +
                    "<th align=\\"left\\" style=\\"padding:9px 8px;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.6px;\\">Entrega</th>" +
                    "<th align=\\"left\\" style=\\"padding:9px 8px;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.6px;\\">Hora</th>" +
                    "<th align=\\"right\\" style=\\"padding:9px 8px;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.6px;\\">Cantidad</th>" +
                  "</tr>" +
                "</thead>" +
                "<tbody>" + filasHtml + "</tbody>" +
                "<tfoot>" +
                  "<tr style=\\"background-color:#f1f5f9;\\">" +
                    "<td colspan=\\"5\\" style=\\"padding:10px 8px;font-size:12px;font-weight:800;color:#0a2958;\\">Total general (" + lista.length + (lista.length === 1 ? " solicitud" : " solicitudes") + ")</td>" +
                    "<td style=\\"padding:10px 8px;font-family:'Courier New',monospace;font-size:13px;font-weight:800;color:#E60000;text-align:right;white-space:nowrap;\\">" + totalRamos + " ramos</td>" +
                  "</tr>" +
                "</tfoot>" +
              "</table>" +
            "</td></tr>" +

            "<tr><td style=\\"padding:16px 28px 20px 28px;\\">" +
              "<div style=\\"background-color:#f8fafc;border-left:4px solid #0a2958;border-radius:6px;padding:12px 14px;\\">" +
                "<div style=\\"font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:0.8px;color:#64748b;margin-bottom:4px;\\">Observación</div>" +
                "<div style=\\"font-size:13px;line-height:1.5;color:" + (obsTexto ? "#1e293b" : "#64748b") + ";font-style:" + (obsTexto ? "normal" : "italic") + ";\\">" +
                  escapeHtml(obsTexto || "Sin observaciones adicionales.") +
                "</div>" +
              "</div>" +
            "</td></tr>" +

            "<tr><td style=\\"background-color:#f8fafc;border-top:1px solid #e2e8f0;padding:14px 28px;text-align:center;font-size:11px;color:#64748b;\\">" +
              "<strong>Sistema Flor de Obsequio</strong> &bull; Notificación automática." +
            "</td></tr>" +
          "</table>" +
        "</td></tr>" +
      "</table>" +
    "</body>" +
    "</html>";

  var senderEmail = "";
  try {
    senderEmail = Session.getEffectiveUser().getEmail() || "";
  } catch (ue) {}

  try {
    var mailPayload = {
      to: emailTo,
      subject: asunto,
      body: textBody,
      htmlBody: htmlBody,
      name: "Notificaciones Flor de Obsequio"
    };
    if (ccParsed.validos.length > 0) {
      mailPayload.cc = ccParsed.validos.join(",");
    }
    if (tieneLogo) {
      mailPayload.inlineImages = inlineImagesObj;
    }
    MailApp.sendEmail(mailPayload);
    var quotaRemaining = null;
    try { quotaRemaining = MailApp.getRemainingDailyQuota(); } catch (qe) {}
    return { emailSent: true, to: emailDisplay, cc: ccParsed.texto, senderEmail: senderEmail, quotaRemaining: quotaRemaining };
  } catch (mailErr) {
    return { emailSent: false, to: emailDisplay, cc: ccParsed.texto, senderEmail: senderEmail, emailError: String(mailErr) };
  }
}

/**
 * Envía un correo corporativo HTML con toda la información de la solicitud Solicitud Especial.
 */
function enviarCorreoNotificacionEspecialPersonal(ss, correoDestino, items, fotoBase64, fotoMime, fotoNombre, correoConfirmacionParam, ccDestino) {
  var DESTINO_FIJO = "angela.garcia@mg-consultores.com";
  var parsedCorreos = parsearCorreosDestino(correoDestino || DESTINO_FIJO);
  if (parsedCorreos.validos.length === 0 || parsedCorreos.invalidos.length > 0) {
    parsedCorreos = parsearCorreosDestino(DESTINO_FIJO);
  }
  var emailTo = parsedCorreos.validos.join(",");
  var emailDisplay = parsedCorreos.texto;
  var ccParsed = filtrarCcSinDuplicados_(ccDestino, parsedCorreos.validos);

  var lista = (items && items.length) ? items : [];
  if (lista.length === 0) {
    return { emailSent: false, emailError: "No hay datos de solicitud para notificar." };
  }

  var primera = lista[0];
  var ids = [];
  var totalRamos = 0;
  var filasHtml = "";
  var filasTexto = "";

  for (var i = 0; i < lista.length; i++) {
    var it = lista[i];
    var cant = Number(it.cantidad) || 1;
    totalRamos += cant;
    ids.push(String(it.id || ""));
    var bgFila = (i % 2 === 0) ? "#ffffff" : "#f8fafc";
    var colorFila = String(it.color || "").trim() || "—";

    filasHtml +=
      "<tr style=\\"background-color:" + bgFila + ";\\">" +
        "<td style=\\"padding:10px 12px;border-bottom:1px solid #e2e8f0;font-family:'Courier New',monospace;font-size:12px;font-weight:700;color:#0a2958;white-space:nowrap;\\">" + escapeHtml(it.id) + "</td>" +
        "<td style=\\"padding:10px 12px;border-bottom:1px solid #e2e8f0;font-size:13px;font-weight:600;color:#1e293b;\\">" + escapeHtml(it.producto) + "</td>" +
        "<td style=\\"padding:10px 12px;border-bottom:1px solid #e2e8f0;font-size:13px;font-weight:600;color:#0a2958;\\">" + escapeHtml(colorFila) + "</td>" +
        "<td style=\\"padding:10px 12px;border-bottom:1px solid #e2e8f0;font-family:'Courier New',monospace;font-size:13px;font-weight:700;color:#0a2958;text-align:right;white-space:nowrap;\\">" + cant + " ramos</td>" +
      "</tr>";

    filasTexto += "  - " + String(it.id || "") + " | " + String(it.producto || "") + (colorFila !== "—" ? (" (" + colorFila + ")") : "") + ": " + cant + " ramos\\n";
  }

  var idsTexto = ids.join(", ");
  var semanaTexto = primera.semana ? ("Semana " + primera.semana) : "—";
  var estadoTexto = String(primera.estado || "Pendiente Aprobación").trim();
  var correoConfTexto = String(primera.correoConfirmacion || correoConfirmacionParam || "").trim();
  var notificadoTexto = String(primera.notificado || emailDisplay).trim();
  var fotoUrl = String(primera.fotoCarta || "").trim();
  var fotoEsUrlWeb = fotoUrl.indexOf("http") === 0;
  var fotoHtml = fotoEsUrlWeb
    ? "<a href=\\"" + escapeHtml(fotoUrl) + "\\" style=\\"color:#0a2958;font-weight:700;text-decoration:underline;\\">Ver carta &#8599;</a>"
    : (fotoUrl ? "<span style=\\"color:#047857;font-weight:700;\\">Adjunta en el sistema / correo</span>" : "");

  var inlineImagesObj = {};
  var tieneLogo = false;
  try {
    var logoBytes = Utilities.base64Decode(MG_LOGO_BASE64);
    inlineImagesObj.logoMg = Utilities.newBlob(logoBytes, "image/png", "logo-mg.png");
    tieneLogo = true;
  } catch (logoErr) {
    tieneLogo = false;
  }

  var attachmentsList = [];
  if (fotoBase64) {
    try {
      var fotoBytes = Utilities.base64Decode(fotoBase64);
      attachmentsList.push(Utilities.newBlob(fotoBytes, fotoMime || "image/jpeg", fotoNombre || ("Carta_" + ids[0] + ".jpg")));
    } catch (attErr) {}
  }

  var logoHeaderHtml = tieneLogo
    ? "<div style=\\"display:inline-block;background-color:#ffffff;padding:6px 10px;border-radius:8px;border-bottom:3px solid #E60000;\\">" +
        "<img src=\\"cid:logoMg\\" alt=\\"MG Consultores S.A.S.\\" width=\\"74\\" height=\\"45\\" style=\\"display:block;border:0;width:74px;height:auto;\\" />" +
      "</div>"
    : "<div style=\\"display:inline-block;background-color:#ffffff;color:#0a2958;font-weight:800;font-size:13px;padding:6px 10px;border-radius:6px;border-bottom:3px solid #E60000;letter-spacing:0.5px;\\">MG</div>";

  var asunto = "Flor de Obsequio - Solicitud Especial: " + idsTexto + " (" + String(primera.motivo || "Solicitud") + ")";

  var textBody =
    "MG CONSULTORES S.A.S. - FLOR DE OBSEQUIO\\n" +
    "NUEVA SOLICITUD: SOLICITUD ESPECIAL\\n" +
    "==================================================\\n" +
    "Id(s): " + idsTexto + "\\n" +
    "Fecha de Solicitud: " + String(primera.fechaSolicitud || "") + "\\n" +
    "Colaborador Beneficiario: " + String(primera.nombre || "") + "\\n" +
    "Cédula: " + String(primera.cedula || "") + "\\n" +
    "Sede: " + String(primera.sede || "") + "\\n" +
    "Motivo: " + String(primera.motivo || "") + "\\n" +
    "Semana: " + semanaTexto + "\\n" +
    "Fecha de Entrega: " + String(primera.fechaEntrega || "") + "\\n" +
    "Correo de confirmación: " + correoConfTexto + "\\n" +
    "Estado: " + estadoTexto + "\\n" +
    (fotoUrl ? ("Foto Carta: " + fotoUrl + "\\n") : "") +
    "Notificado a: " + notificadoTexto + "\\n\\n" +
    "PRODUCTOS SOLICITADOS (" + lista.length + " registro(s) | Total: " + totalRamos + " ramos):\\n" +
    filasTexto + "\\n" +
    "Nota: Esta solicitud queda sujeta a verificación, disponibilidad y autorización por parte de la dirección de Poscosecha.\\n" +
    "Sistema Flor de Obsequio • Notificación automática.\\n";

  var htmlBody =
    "<!DOCTYPE html>" +
    "<html lang=\\"es\\">" +
    "<head><meta charset=\\"UTF-8\\"><meta name=\\"viewport\\" content=\\"width=device-width,initial-scale=1.0\\"></head>" +
    "<body style=\\"margin:0;padding:0;background-color:#f1f5f9;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1e293b;\\">" +
      "<table role=\\"presentation\\" width=\\"100%\\" cellspacing=\\"0\\" cellpadding=\\"0\\" style=\\"background-color:#f1f5f9;padding:24px 12px;\\">" +
        "<tr><td align=\\"center\\">" +
          "<table role=\\"presentation\\" width=\\"100%\\" cellspacing=\\"0\\" cellpadding=\\"0\\" style=\\"max-width:620px;background-color:#ffffff;border:1px solid #cbd5e1;border-radius:12px;overflow:hidden;\\">" +
            "<tr><td style=\\"height:5px;background-color:#E60000;font-size:0;line-height:0;\\">&nbsp;</td></tr>" +
            "<tr><td style=\\"background-color:#0a2958;padding:24px 28px;color:#ffffff;\\">" +
              "<table role=\\"presentation\\" width=\\"100%\\" cellspacing=\\"0\\" cellpadding=\\"0\\">" +
                "<tr>" +
                  "<td style=\\"vertical-align:top;\\">" +
                    "<div style=\\"font-size:11px;font-weight:700;letter-spacing:1.4px;text-transform:uppercase;color:#fca5a5;margin-bottom:6px;\\">MG CONSULTORES S.A.S. &bull; FLOR DE OBSEQUIO</div>" +
                    "<div style=\\"font-size:21px;font-weight:800;line-height:1.25;color:#ffffff;\\">Nueva Solicitud: Solicitud Especial</div>" +
                    "<div style=\\"font-size:13px;color:#cbd5e1;margin-top:4px;\\">Notificación corporativa automática de registro y entrega</div>" +
                  "</td>" +
                  "<td align=\\"right\\" style=\\"vertical-align:top;padding-left:12px;\\">" +
                    logoHeaderHtml +
                  "</td>" +
                "</tr>" +
              "</table>" +
            "</td></tr>" +

            "<tr><td style=\\"background-color:#f8fafc;border-bottom:1px solid #e2e8f0;padding:16px 28px;\\">" +
              "<table role=\\"presentation\\" width=\\"100%\\" cellspacing=\\"0\\" cellpadding=\\"0\\">" +
                "<tr>" +
                  "<td width=\\"38%\\" style=\\"vertical-align:top;padding-right:8px;\\">" +
                    "<div style=\\"font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.8px;color:#64748b;\\">Id(s) de Registro</div>" +
                    "<div style=\\"font-family:'Courier New',monospace;font-size:13px;font-weight:800;color:#0a2958;margin-top:3px;word-break:break-word;\\">" + escapeHtml(idsTexto) + "</div>" +
                  "</td>" +
                  "<td width=\\"31%\\" style=\\"vertical-align:top;padding:0 8px;border-left:1px solid #e2e8f0;\\">" +
                    "<div style=\\"font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.8px;color:#64748b;\\">Semana Programada</div>" +
                    "<div style=\\"font-size:14px;font-weight:800;color:#E60000;margin-top:3px;\\">" + escapeHtml(semanaTexto) + "</div>" +
                  "</td>" +
                  "<td width=\\"31%\\" style=\\"vertical-align:top;padding-left:12px;border-left:1px solid #e2e8f0;\\">" +
                    "<div style=\\"font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.8px;color:#64748b;\\">Total Solicitado</div>" +
                    "<div style=\\"font-family:'Courier New',monospace;font-size:14px;font-weight:800;color:#0a2958;margin-top:3px;\\">" + totalRamos + " ramos</div>" +
                  "</td>" +
                "</tr>" +
              "</table>" +
            "</td></tr>" +

            "<tr><td style=\\"padding:24px 28px 8px 28px;\\">" +
              "<div style=\\"font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:1px;color:#0a2958;border-bottom:2px solid #e2e8f0;padding-bottom:6px;margin-bottom:12px;\\">Información General de la Solicitud</div>" +
              "<table role=\\"presentation\\" width=\\"100%\\" cellspacing=\\"0\\" cellpadding=\\"0\\" style=\\"font-size:13px;\\">" +
                "<tr>" +
                  "<td width=\\"40%\\" style=\\"padding:7px 0;color:#64748b;border-bottom:1px solid #f1f5f9;\\">Fecha de Solicitud</td>" +
                  "<td width=\\"60%\\" style=\\"padding:7px 0;font-weight:700;color:#0f172a;border-bottom:1px solid #f1f5f9;text-align:right;\\">" + escapeHtml(primera.fechaSolicitud || "—") + "</td>" +
                "</tr>" +
                "<tr>" +
                  "<td style=\\"padding:7px 0;color:#64748b;border-bottom:1px solid #f1f5f9;\\">Fecha de Entrega</td>" +
                  "<td style=\\"padding:7px 0;font-weight:700;color:#0a2958;border-bottom:1px solid #f1f5f9;text-align:right;\\">" + escapeHtml(primera.fechaEntrega || "—") + "</td>" +
                "</tr>" +
                "<tr>" +
                  "<td style=\\"padding:7px 0;color:#64748b;border-bottom:1px solid #f1f5f9;\\">Colaborador Beneficiario</td>" +
                  "<td style=\\"padding:7px 0;font-weight:700;color:#0f172a;border-bottom:1px solid #f1f5f9;text-align:right;\\">" + escapeHtml(primera.nombre || "—") + "</td>" +
                "</tr>" +
                "<tr>" +
                  "<td style=\\"padding:7px 0;color:#64748b;border-bottom:1px solid #f1f5f9;\\">Cédula</td>" +
                  "<td style=\\"padding:7px 0;font-family:'Courier New',monospace;font-weight:700;color:#0a2958;border-bottom:1px solid #f1f5f9;text-align:right;\\">" + escapeHtml(primera.cedula || "—") + "</td>" +
                "</tr>" +
                "<tr>" +
                  "<td style=\\"padding:7px 0;color:#64748b;border-bottom:1px solid #f1f5f9;\\">Sede</td>" +
                  "<td style=\\"padding:7px 0;font-weight:700;color:#0f172a;border-bottom:1px solid #f1f5f9;text-align:right;\\">" + escapeHtml(primera.sede || "—") + "</td>" +
                "</tr>" +
                "<tr>" +
                  "<td style=\\"padding:7px 0;color:#64748b;border-bottom:1px solid #f1f5f9;\\">Motivo</td>" +
                  "<td style=\\"padding:7px 0;font-weight:700;color:#0a2958;border-bottom:1px solid #f1f5f9;text-align:right;\\">" + escapeHtml(primera.motivo || "—") + "</td>" +
                "</tr>" +
                "<tr>" +
                  "<td style=\\"padding:7px 0;color:#64748b;border-bottom:1px solid #f1f5f9;\\">Correo de confirmación</td>" +
                  "<td style=\\"padding:7px 0;font-weight:700;color:#0a2958;border-bottom:1px solid #f1f5f9;text-align:right;word-break:break-word;\\">" + escapeHtml(correoConfTexto) + "</td>" +
                "</tr>" +
                "<tr>" +
                  "<td style=\\"padding:7px 0;color:#64748b;border-bottom:1px solid #f1f5f9;\\">Estado</td>" +
                  "<td style=\\"padding:7px 0;font-weight:800;color:#b45309;border-bottom:1px solid #f1f5f9;text-align:right;\\">" + escapeHtml(estadoTexto) + "</td>" +
                "</tr>" +
                (fotoHtml ? (
                  "<tr>" +
                    "<td style=\\"padding:7px 0;color:#64748b;border-bottom:1px solid #f1f5f9;\\">Foto Carta</td>" +
                    "<td style=\\"padding:7px 0;text-align:right;border-bottom:1px solid #f1f5f9;\\">" + fotoHtml + "</td>" +
                  "</tr>"
                ) : "") +
                "<tr>" +
                  "<td style=\\"padding:7px 0;color:#64748b;\\">Notificado</td>" +
                  "<td style=\\"padding:7px 0;font-weight:700;color:#047857;text-align:right;word-break:break-word;\\">" + escapeHtml(notificadoTexto) + "</td>" +
                "</tr>" +
              "</table>" +
            "</td></tr>" +

            "<tr><td style=\\"padding:18px 28px 8px 28px;\\">" +
              "<div style=\\"font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:1px;color:#0a2958;margin-bottom:10px;\\">Detalle de Productos Solicitados</div>" +
              "<table role=\\"presentation\\" width=\\"100%\\" cellspacing=\\"0\\" cellpadding=\\"0\\" style=\\"border:1px solid #cbd5e1;border-radius:8px;overflow:hidden;border-collapse:collapse;\\">" +
                "<thead>" +
                  "<tr style=\\"background-color:#0a2958;color:#ffffff;\\">" +
                    "<th align=\\"left\\" style=\\"padding:9px 12px;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.6px;\\">Id</th>" +
                    "<th align=\\"left\\" style=\\"padding:9px 12px;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.6px;\\">Producto</th>" +
                    "<th align=\\"left\\" style=\\"padding:9px 12px;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.6px;\\">Color</th>" +
                    "<th align=\\"right\\" style=\\"padding:9px 12px;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.6px;\\">Cantidad</th>" +
                  "</tr>" +
                "</thead>" +
                "<tbody>" + filasHtml + "</tbody>" +
                "<tfoot>" +
                  "<tr style=\\"background-color:#f1f5f9;\\">" +
                    "<td colspan=\\"3\\" style=\\"padding:10px 12px;font-size:12px;font-weight:800;color:#0a2958;\\">Total general (" + lista.length + (lista.length === 1 ? " producto" : " productos") + ")</td>" +
                    "<td style=\\"padding:10px 12px;font-family:'Courier New',monospace;font-size:13px;font-weight:800;color:#E60000;text-align:right;\\">" + totalRamos + " ramos</td>" +
                  "</tr>" +
                "</tfoot>" +
              "</table>" +
            "</td></tr>" +

            "<tr><td style=\\"padding:16px 28px 20px 28px;\\">" +
              "<div style=\\"background-color:#fffbeb;border-left:4px solid #f59e0b;border-radius:6px;padding:12px 14px;font-size:12px;line-height:1.5;color:#92400e;\\">" +
                "Al realizar esta solicitud, queda sujeta a verificación, disponibilidad y autorización por parte de la dirección de Poscosecha." +
              "</div>" +
            "</td></tr>" +

            "<tr><td style=\\"background-color:#f8fafc;border-top:1px solid #e2e8f0;padding:14px 28px;text-align:center;font-size:11px;color:#64748b;\\">" +
              "<strong>Sistema Flor de Obsequio</strong> &bull; Notificación automática." +
            "</td></tr>" +
          "</table>" +
        "</td></tr>" +
      "</table>" +
    "</body>" +
    "</html>";

  var senderEmail = "";
  try {
    senderEmail = Session.getEffectiveUser().getEmail() || "";
  } catch (ue) {}

  try {
    var mailPayload = {
      to: emailTo,
      subject: asunto,
      body: textBody,
      htmlBody: htmlBody,
      name: "Notificaciones Flor de Obsequio"
    };
    if (ccParsed.validos.length > 0) {
      mailPayload.cc = ccParsed.validos.join(",");
    }
    if (correoConfTexto && /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(correoConfTexto)) {
      mailPayload.replyTo = correoConfTexto;
    }
    if (tieneLogo) {
      mailPayload.inlineImages = inlineImagesObj;
    }
    if (attachmentsList.length > 0) {
      mailPayload.attachments = attachmentsList;
    }
    MailApp.sendEmail(mailPayload);
    var quotaRemaining = null;
    try { quotaRemaining = MailApp.getRemainingDailyQuota(); } catch (qe) {}
    return { emailSent: true, to: emailDisplay, cc: ccParsed.texto, senderEmail: senderEmail, quotaRemaining: quotaRemaining };
  } catch (mailErr) {
    return { emailSent: false, to: emailDisplay, cc: ccParsed.texto, senderEmail: senderEmail, emailError: String(mailErr) };
  }
}

/**
 * Envía un correo corporativo HTML con toda la información de la Solicitud Comunidad.
 */
function enviarCorreoNotificacionSolicitudComunidad(ss, correoDestino, items, fotoBase64, fotoMime, fotoNombre, ccDestino) {
  var parsedCorreos = parsearCorreosDestino(correoDestino);
  if (parsedCorreos.validos.length === 0 || parsedCorreos.invalidos.length > 0) {
    return {
      emailSent: false,
      emailError: parsedCorreos.invalidos.length > 0
        ? "Correo corporativo inválido: " + parsedCorreos.invalidos.join(", ")
        : "Correo corporativo de destino inválido."
    };
  }
  var emailTo = parsedCorreos.validos.join(",");
  var emailDisplay = parsedCorreos.texto;
  var ccParsed = filtrarCcSinDuplicados_(ccDestino, parsedCorreos.validos);

  var lista = (items && items.length) ? items : [];
  if (lista.length === 0) {
    return { emailSent: false, emailError: "No hay datos de solicitud para notificar." };
  }

  var primera = lista[0];
  var ids = [];
  var totalRamos = 0;
  var filasHtml = "";
  var filasTexto = "";

  for (var i = 0; i < lista.length; i++) {
    var it = lista[i];
    var cant = Number(it.cantidad) || 1;
    totalRamos += cant;
    ids.push(String(it.id || ""));
    var bgFila = (i % 2 === 0) ? "#ffffff" : "#f8fafc";

    filasHtml +=
      "<tr style=\\"background-color:" + bgFila + ";\\">" +
        "<td style=\\"padding:10px 12px;border-bottom:1px solid #e2e8f0;font-family:'Courier New',monospace;font-size:12px;font-weight:700;color:#0a2958;white-space:nowrap;\\">" + escapeHtml(it.id) + "</td>" +
        "<td style=\\"padding:10px 12px;border-bottom:1px solid #e2e8f0;font-size:13px;font-weight:600;color:#1e293b;\\">" + escapeHtml(it.producto) + "</td>" +
        "<td style=\\"padding:10px 12px;border-bottom:1px solid #e2e8f0;font-family:'Courier New',monospace;font-size:13px;font-weight:700;color:#0a2958;text-align:right;white-space:nowrap;\\">" + cant + " ramos</td>" +
      "</tr>";

    filasTexto += "  - " + String(it.id || "") + " | " + String(it.producto || "") + ": " + cant + " ramos\\n";
  }

  var idsTexto = ids.join(", ");
  var sedesUnicas = [];
  for (var si = 0; si < lista.length; si++) {
    var sd = String(lista[si].sede || "").trim();
    if (sd && sedesUnicas.indexOf(sd) === -1) sedesUnicas.push(sd);
  }
  var sedeTexto = sedesUnicas.length > 0 ? sedesUnicas.join(", ") : String(primera.sede || "—");
  var semanaTexto = primera.semana ? ("Semana " + primera.semana) : "—";
  var correoConfTexto = String(primera.correoConfirmacion || "").trim();
  var estadoTexto = String(primera.estado || "Pendiente Aprobación").trim();
  var notificadoTexto = String(primera.notificado || emailDisplay).trim();
  var fotoUrl = String(primera.fotoCarta || "").trim();
  var fotoEsUrlWeb = fotoUrl.indexOf("http") === 0;
  var fotoHtml = fotoEsUrlWeb
    ? "<a href=\\"" + escapeHtml(fotoUrl) + "\\" style=\\"color:#0a2958;font-weight:700;text-decoration:underline;\\">Ver carta autorizada &#8599;</a>"
    : (fotoUrl ? "<span style=\\"color:#047857;font-weight:700;\\">Adjunta en el sistema / correo</span>" : "<span style=\\"color:#64748b;\\">No adjuntada</span>");

  var inlineImagesObj = {};
  var tieneLogo = false;
  try {
    var logoBytes = Utilities.base64Decode(MG_LOGO_BASE64);
    inlineImagesObj.logoMg = Utilities.newBlob(logoBytes, "image/png", "logo-mg.png");
    tieneLogo = true;
  } catch (logoErr) {
    tieneLogo = false;
  }

  var attachmentsList = [];
  if (fotoBase64) {
    try {
      var fotoBytes = Utilities.base64Decode(fotoBase64);
      attachmentsList.push(Utilities.newBlob(fotoBytes, fotoMime || "image/jpeg", fotoNombre || ("Carta_" + ids[0] + ".jpg")));
    } catch (attErr) {}
  }

  var logoHeaderHtml = tieneLogo
    ? "<div style=\\"display:inline-block;background-color:#ffffff;padding:6px 10px;border-radius:8px;border-bottom:3px solid #E60000;\\">" +
        "<img src=\\"cid:logoMg\\" alt=\\"MG Consultores S.A.S.\\" width=\\"74\\" height=\\"45\\" style=\\"display:block;border:0;width:74px;height:auto;\\" />" +
      "</div>"
    : "<div style=\\"display:inline-block;background-color:#ffffff;color:#0a2958;font-weight:800;font-size:13px;padding:6px 10px;border-radius:6px;border-bottom:3px solid #E60000;letter-spacing:0.5px;\\">MG</div>";

  var asunto = "Flor de Obsequio - Solicitud Comunidad: " + idsTexto + " (" + String(primera.entidad || "Comunidad") + ")";

  var textBody =
    "MG CONSULTORES S.A.S. - FLOR DE OBSEQUIO\\n" +
    "NUEVA SOLICITUD: SOLICITUD COMUNIDAD\\n" +
    "==================================================\\n" +
    "Id(s): " + idsTexto + "\\n" +
    "Fecha de Solicitud: " + String(primera.fechaSolicitud || "") + "\\n" +
    "Registrado por (Usuario): " + String(primera.usuario || "") + "\\n" +
    "Entidad: " + String(primera.entidad || "") + "\\n" +
    "Motivo: " + String(primera.motivo || "") + "\\n" +
    "Sede: " + sedeTexto + "\\n" +
    "Semana: " + semanaTexto + "\\n" +
    "Fecha de Entrega: " + String(primera.fechaEntrega || "") + "\\n" +
    "Correo de confirmación: " + correoConfTexto + "\\n" +
    "Estado: " + estadoTexto + "\\n" +
    "Foto Carta: " + (fotoUrl || "No adjuntada") + "\\n" +
    "Notificado a: " + notificadoTexto + "\\n\\n" +
    "PRODUCTOS SOLICITADOS (" + lista.length + " registro(s) | Total: " + totalRamos + " ramos):\\n" +
    filasTexto + "\\n" +
    "Sistema Flor de Obsequio • Notificación automática.\\n";

  var htmlBody =
    "<!DOCTYPE html>" +
    "<html lang=\\"es\\">" +
    "<head><meta charset=\\"UTF-8\\"><meta name=\\"viewport\\" content=\\"width=device-width,initial-scale=1.0\\"></head>" +
    "<body style=\\"margin:0;padding:0;background-color:#f1f5f9;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1e293b;\\">" +
      "<table role=\\"presentation\\" width=\\"100%\\" cellspacing=\\"0\\" cellpadding=\\"0\\" style=\\"background-color:#f1f5f9;padding:24px 12px;\\">" +
        "<tr><td align=\\"center\\">" +
          "<table role=\\"presentation\\" width=\\"100%\\" cellspacing=\\"0\\" cellpadding=\\"0\\" style=\\"max-width:620px;background-color:#ffffff;border:1px solid #cbd5e1;border-radius:12px;overflow:hidden;\\">" +
            "<tr><td style=\\"height:5px;background-color:#E60000;font-size:0;line-height:0;\\">&nbsp;</td></tr>" +
            "<tr><td style=\\"background-color:#0a2958;padding:24px 28px;color:#ffffff;\\">" +
              "<table role=\\"presentation\\" width=\\"100%\\" cellspacing=\\"0\\" cellpadding=\\"0\\">" +
                "<tr>" +
                  "<td style=\\"vertical-align:top;\\">" +
                    "<div style=\\"font-size:11px;font-weight:700;letter-spacing:1.4px;text-transform:uppercase;color:#fca5a5;margin-bottom:6px;\\">MG CONSULTORES S.A.S. &bull; FLOR DE OBSEQUIO</div>" +
                    "<div style=\\"font-size:21px;font-weight:800;line-height:1.25;color:#ffffff;\\">Nueva Solicitud: Solicitud Comunidad</div>" +
                    "<div style=\\"font-size:13px;color:#cbd5e1;margin-top:4px;\\">Notificación corporativa automática de registro y entrega</div>" +
                  "</td>" +
                  "<td align=\\"right\\" style=\\"vertical-align:top;padding-left:12px;\\">" +
                    logoHeaderHtml +
                  "</td>" +
                "</tr>" +
              "</table>" +
            "</td></tr>" +

            "<tr><td style=\\"background-color:#f8fafc;border-bottom:1px solid #e2e8f0;padding:16px 28px;\\">" +
              "<table role=\\"presentation\\" width=\\"100%\\" cellspacing=\\"0\\" cellpadding=\\"0\\">" +
                "<tr>" +
                  "<td width=\\"38%\\" style=\\"vertical-align:top;padding-right:8px;\\">" +
                    "<div style=\\"font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.8px;color:#64748b;\\">Id(s) de Registro</div>" +
                    "<div style=\\"font-family:'Courier New',monospace;font-size:13px;font-weight:800;color:#0a2958;margin-top:3px;word-break:break-word;\\">" + escapeHtml(idsTexto) + "</div>" +
                  "</td>" +
                  "<td width=\\"31%\\" style=\\"vertical-align:top;padding:0 8px;border-left:1px solid #e2e8f0;\\">" +
                    "<div style=\\"font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.8px;color:#64748b;\\">Semana Programada</div>" +
                    "<div style=\\"font-size:14px;font-weight:800;color:#E60000;margin-top:3px;\\">" + escapeHtml(semanaTexto) + "</div>" +
                  "</td>" +
                  "<td width=\\"31%\\" style=\\"vertical-align:top;padding-left:12px;border-left:1px solid #e2e8f0;\\">" +
                    "<div style=\\"font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.8px;color:#64748b;\\">Total Solicitado</div>" +
                    "<div style=\\"font-family:'Courier New',monospace;font-size:14px;font-weight:800;color:#0a2958;margin-top:3px;\\">" + totalRamos + " ramos</div>" +
                  "</td>" +
                "</tr>" +
              "</table>" +
            "</td></tr>" +

            "<tr><td style=\\"padding:24px 28px 8px 28px;\\">" +
              "<div style=\\"font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:1px;color:#0a2958;border-bottom:2px solid #e2e8f0;padding-bottom:6px;margin-bottom:12px;\\">Información General de la Solicitud</div>" +
              "<table role=\\"presentation\\" width=\\"100%\\" cellspacing=\\"0\\" cellpadding=\\"0\\" style=\\"font-size:13px;\\">" +
                "<tr>" +
                  "<td width=\\"40%\\" style=\\"padding:7px 0;color:#64748b;border-bottom:1px solid #f1f5f9;\\">Fecha de Solicitud</td>" +
                  "<td width=\\"60%\\" style=\\"padding:7px 0;font-weight:700;color:#0f172a;border-bottom:1px solid #f1f5f9;text-align:right;\\">" + escapeHtml(primera.fechaSolicitud || "—") + "</td>" +
                "</tr>" +
                "<tr>" +
                  "<td style=\\"padding:7px 0;color:#64748b;border-bottom:1px solid #f1f5f9;\\">Fecha de Entrega</td>" +
                  "<td style=\\"padding:7px 0;font-weight:700;color:#0a2958;border-bottom:1px solid #f1f5f9;text-align:right;\\">" + escapeHtml(primera.fechaEntrega || "—") + "</td>" +
                "</tr>" +
                "<tr>" +
                  "<td style=\\"padding:7px 0;color:#64748b;border-bottom:1px solid #f1f5f9;\\">Registrado por (Usuario)</td>" +
                  "<td style=\\"padding:7px 0;font-weight:700;color:#0f172a;border-bottom:1px solid #f1f5f9;text-align:right;\\">" + escapeHtml(primera.usuario || "—") + "</td>" +
                "</tr>" +
                "<tr>" +
                  "<td style=\\"padding:7px 0;color:#64748b;border-bottom:1px solid #f1f5f9;\\">Entidad</td>" +
                  "<td style=\\"padding:7px 0;font-weight:700;color:#0a2958;border-bottom:1px solid #f1f5f9;text-align:right;\\">" + escapeHtml(primera.entidad || "—") + "</td>" +
                "</tr>" +
                "<tr>" +
                  "<td style=\\"padding:7px 0;color:#64748b;border-bottom:1px solid #f1f5f9;\\">Motivo</td>" +
                  "<td style=\\"padding:7px 0;font-weight:700;color:#0a2958;border-bottom:1px solid #f1f5f9;text-align:right;\\">" + escapeHtml(primera.motivo || "—") + "</td>" +
                "</tr>" +
                "<tr>" +
                  "<td style=\\"padding:7px 0;color:#64748b;border-bottom:1px solid #f1f5f9;\\">Sede</td>" +
                  "<td style=\\"padding:7px 0;font-weight:700;color:#0f172a;border-bottom:1px solid #f1f5f9;text-align:right;\\">" + escapeHtml(sedeTexto) + "</td>" +
                "</tr>" +
                "<tr>" +
                  "<td style=\\"padding:7px 0;color:#64748b;border-bottom:1px solid #f1f5f9;\\">Correo de confirmación</td>" +
                  "<td style=\\"padding:7px 0;font-weight:700;color:#0a2958;border-bottom:1px solid #f1f5f9;text-align:right;word-break:break-word;\\">" + escapeHtml(correoConfTexto || "—") + "</td>" +
                "</tr>" +
                "<tr>" +
                  "<td style=\\"padding:7px 0;color:#64748b;border-bottom:1px solid #f1f5f9;\\">Estado</td>" +
                  "<td style=\\"padding:7px 0;font-weight:800;color:#b45309;border-bottom:1px solid #f1f5f9;text-align:right;\\">" + escapeHtml(estadoTexto) + "</td>" +
                "</tr>" +
                "<tr>" +
                  "<td style=\\"padding:7px 0;color:#64748b;border-bottom:1px solid #f1f5f9;\\">Carta Autorizada</td>" +
                  "<td style=\\"padding:7px 0;text-align:right;border-bottom:1px solid #f1f5f9;\\">" + fotoHtml + "</td>" +
                "</tr>" +
                "<tr>" +
                  "<td style=\\"padding:7px 0;color:#64748b;\\">Notificado</td>" +
                  "<td style=\\"padding:7px 0;font-weight:700;color:#047857;text-align:right;word-break:break-word;\\">" + escapeHtml(notificadoTexto) + "</td>" +
                "</tr>" +
              "</table>" +
            "</td></tr>" +

            "<tr><td style=\\"padding:18px 28px 18px 28px;\\">" +
              "<div style=\\"font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:1px;color:#0a2958;margin-bottom:10px;\\">Detalle de Productos Solicitados</div>" +
              "<table role=\\"presentation\\" width=\\"100%\\" cellspacing=\\"0\\" cellpadding=\\"0\\" style=\\"border:1px solid #cbd5e1;border-radius:8px;overflow:hidden;border-collapse:collapse;\\">" +
                "<thead>" +
                  "<tr style=\\"background-color:#0a2958;color:#ffffff;\\">" +
                    "<th align=\\"left\\" style=\\"padding:9px 12px;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.6px;\\">Id</th>" +
                    "<th align=\\"left\\" style=\\"padding:9px 12px;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.6px;\\">Producto</th>" +
                    "<th align=\\"right\\" style=\\"padding:9px 12px;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.6px;\\">Cantidad</th>" +
                  "</tr>" +
                "</thead>" +
                "<tbody>" + filasHtml + "</tbody>" +
                "<tfoot>" +
                  "<tr style=\\"background-color:#f1f5f9;\\">" +
                    "<td colspan=\\"2\\" style=\\"padding:10px 12px;font-size:12px;font-weight:800;color:#0a2958;\\">Total general (" + lista.length + (lista.length === 1 ? " producto" : " productos") + ")</td>" +
                    "<td style=\\"padding:10px 12px;font-family:'Courier New',monospace;font-size:13px;font-weight:800;color:#E60000;text-align:right;\\">" + totalRamos + " ramos</td>" +
                  "</tr>" +
                "</tfoot>" +
              "</table>" +
            "</td></tr>" +

            "<tr><td style=\\"background-color:#f8fafc;border-top:1px solid #e2e8f0;padding:14px 28px;text-align:center;font-size:11px;color:#64748b;\\">" +
              "<strong>Sistema Flor de Obsequio</strong> &bull; Notificación automática." +
            "</td></tr>" +
          "</table>" +
        "</td></tr>" +
      "</table>" +
    "</body>" +
    "</html>";

  var senderEmail = "";
  try {
    senderEmail = Session.getEffectiveUser().getEmail() || "";
  } catch (ue) {}

  try {
    var mailPayload = {
      to: emailTo,
      subject: asunto,
      body: textBody,
      htmlBody: htmlBody,
      name: "Notificaciones Flor de Obsequio"
    };
    if (ccParsed.validos.length > 0) {
      mailPayload.cc = ccParsed.validos.join(",");
    }
    if (tieneLogo) {
      mailPayload.inlineImages = inlineImagesObj;
    }
    if (attachmentsList.length > 0) {
      mailPayload.attachments = attachmentsList;
    }
    MailApp.sendEmail(mailPayload);
    var quotaRemaining = null;
    try { quotaRemaining = MailApp.getRemainingDailyQuota(); } catch (qe) {}
    return { emailSent: true, to: emailDisplay, cc: ccParsed.texto, senderEmail: senderEmail, quotaRemaining: quotaRemaining };
  } catch (mailErr) {
    return { emailSent: false, to: emailDisplay, cc: ccParsed.texto, senderEmail: senderEmail, emailError: String(mailErr) };
  }
}

function enviarCorreoNotificacionObsequioVisitantes(ss, correoDestino, items, ccDestino) {
  var parsedCorreos = parsearCorreosDestino(correoDestino);
  if (parsedCorreos.validos.length === 0 || parsedCorreos.invalidos.length > 0) {
    return {
      emailSent: false,
      emailError: parsedCorreos.invalidos.length > 0
        ? "Correo corporativo inválido: " + parsedCorreos.invalidos.join(", ")
        : "Correo corporativo de destino inválido."
    };
  }
  var emailTo = parsedCorreos.validos.join(",");
  var emailDisplay = parsedCorreos.texto;
  var ccParsed = filtrarCcSinDuplicados_(ccDestino, parsedCorreos.validos);

  var lista = (items && items.length) ? items : [];
  if (lista.length === 0) {
    return { emailSent: false, emailError: "No hay datos de solicitud para notificar." };
  }

  var primera = lista[0];
  var ids = [];
  var totalRamos = 0;
  var filasHtml = "";
  var filasTexto = "";

  for (var i = 0; i < lista.length; i++) {
    var it = lista[i];
    var cant = Number(it.cantidad) || 1;
    totalRamos += cant;
    ids.push(String(it.id || ""));
    var bgFila = (i % 2 === 0) ? "#ffffff" : "#f8fafc";

    filasHtml +=
      "<tr style=\\"background-color:" + bgFila + ";\\">" +
        "<td style=\\"padding:10px 12px;border-bottom:1px solid #e2e8f0;font-family:'Courier New',monospace;font-size:12px;font-weight:700;color:#0a2958;white-space:nowrap;\\">" + escapeHtml(it.id) + "</td>" +
        "<td style=\\"padding:10px 12px;border-bottom:1px solid #e2e8f0;font-size:13px;font-weight:600;color:#1e293b;\\">" + escapeHtml(it.producto) + "</td>" +
        "<td style=\\"padding:10px 12px;border-bottom:1px solid #e2e8f0;font-family:'Courier New',monospace;font-size:13px;font-weight:700;color:#0a2958;text-align:right;white-space:nowrap;\\">" + cant + " ramos</td>" +
      "</tr>";

    filasTexto += "  - " + String(it.id || "") + " | " + String(it.producto || "") + ": " + cant + " ramos\\n";
  }

  var idsTexto = ids.join(", ");
  var semanaTexto = primera.semana ? ("Semana " + primera.semana) : "—";
  var obsTexto = String(primera.observacion || "").trim();
  var notificadoTexto = String(primera.notificado || emailDisplay).trim();
  var motivoTexto = String(primera.motivo || "Visitante").trim();
  var visitanteTexto = String(primera.nombreVisitante || "").trim();
  var cantAcompNumMail = Math.max(0, Math.floor(Number(primera.cantidadAcompanantes) || 0));
  var cantAcompTexto = cantAcompNumMail >= 2 ? (cantAcompNumMail + " personas") : "Solo 1 persona";
  var empresaTexto = String(primera.empresa || "").trim();

  var inlineImagesObj = {};
  var tieneLogo = false;
  try {
    var logoBytes = Utilities.base64Decode(MG_LOGO_BASE64);
    inlineImagesObj.logoMg = Utilities.newBlob(logoBytes, "image/png", "logo-mg.png");
    tieneLogo = true;
  } catch (logoErr) {
    tieneLogo = false;
  }

  var logoHeaderHtml = tieneLogo
    ? "<div style=\\"display:inline-block;background-color:#ffffff;padding:6px 10px;border-radius:8px;border-bottom:3px solid #E60000;\\">" +
        "<img src=\\"cid:logoMg\\" alt=\\"MG Consultores S.A.S.\\" width=\\"74\\" height=\\"45\\" style=\\"display:block;border:0;width:74px;height:auto;\\" />" +
      "</div>"
    : "<div style=\\"display:inline-block;background-color:#ffffff;color:#0a2958;font-weight:800;font-size:13px;padding:6px 10px;border-radius:6px;border-bottom:3px solid #E60000;letter-spacing:0.5px;\\">MG</div>";

  var asunto = "Flor de Obsequio - Obsequio Visitantes: " + idsTexto + " (" + (visitanteTexto || ("Sede " + String(primera.sede || ""))) + ")";

  var textBody =
    "MG CONSULTORES S.A.S. - FLOR DE OBSEQUIO\\n" +
    "NUEVA SOLICITUD: OBSEQUIO VISITANTES\\n" +
    "==================================================\\n" +
    "Id(s): " + idsTexto + "\\n" +
    "Fecha de Solicitud: " + String(primera.fechaSolicitud || "") + "\\n" +
    "Registrado por: " + String(primera.nombre || "") + " (" + String(primera.codigo || "") + ")\\n" +
    "Nombre Visitante: " + visitanteTexto + "\\n" +
    "Cantidad Acompañantes: " + cantAcompTexto + "\\n" +
    "Empresa: " + (empresaTexto || "—") + "\\n" +
    "Sede: " + String(primera.sede || "") + "\\n" +
    "Motivo: " + motivoTexto + "\\n" +
    "Semana: " + semanaTexto + "\\n" +
    "Fecha de Entrega: " + String(primera.fechaEntrega || "") + "\\n" +
    "Hora de Entrega: " + String(primera.horaEntrega || "—") + "\\n" +
    "Notificado a: " + notificadoTexto + "\\n" +
    "Observación: " + (obsTexto || "Sin observaciones adicionales.") + "\\n\\n" +
    "PRODUCTOS SOLICITADOS (" + lista.length + " registro(s) | Total: " + totalRamos + " ramos):\\n" +
    filasTexto + "\\n" +
    "Sistema Flor de Obsequio • Notificación automática.\\n";

  var htmlBody =
    "<!DOCTYPE html>" +
    "<html lang=\\"es\\">" +
    "<head><meta charset=\\"UTF-8\\"><meta name=\\"viewport\\" content=\\"width=device-width,initial-scale=1.0\\"></head>" +
    "<body style=\\"margin:0;padding:0;background-color:#f1f5f9;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1e293b;\\">" +
      "<table role=\\"presentation\\" width=\\"100%\\" cellspacing=\\"0\\" cellpadding=\\"0\\" style=\\"background-color:#f1f5f9;padding:24px 12px;\\">" +
        "<tr><td align=\\"center\\">" +
          "<table role=\\"presentation\\" width=\\"100%\\" cellspacing=\\"0\\" cellpadding=\\"0\\" style=\\"max-width:620px;background-color:#ffffff;border:1px solid #cbd5e1;border-radius:12px;overflow:hidden;\\">" +
            "<tr><td style=\\"height:5px;background-color:#E60000;font-size:0;line-height:0;\\">&nbsp;</td></tr>" +
            "<tr><td style=\\"background-color:#0a2958;padding:24px 28px;color:#ffffff;\\">" +
              "<table role=\\"presentation\\" width=\\"100%\\" cellspacing=\\"0\\" cellpadding=\\"0\\">" +
                "<tr>" +
                  "<td style=\\"vertical-align:top;\\">" +
                    "<div style=\\"font-size:11px;font-weight:700;letter-spacing:1.4px;text-transform:uppercase;color:#fca5a5;margin-bottom:6px;\\">MG CONSULTORES S.A.S. &bull; FLOR DE OBSEQUIO</div>" +
                    "<div style=\\"font-size:21px;font-weight:800;line-height:1.25;color:#ffffff;\\">Nueva Solicitud: Obsequio Visitantes</div>" +
                    "<div style=\\"font-size:13px;color:#cbd5e1;margin-top:4px;\\">Notificación corporativa automática de registro y entrega</div>" +
                  "</td>" +
                  "<td align=\\"right\\" style=\\"vertical-align:top;padding-left:12px;\\">" +
                    logoHeaderHtml +
                  "</td>" +
                "</tr>" +
              "</table>" +
            "</td></tr>" +

            "<tr><td style=\\"background-color:#f8fafc;border-bottom:1px solid #e2e8f0;padding:16px 28px;\\">" +
              "<table role=\\"presentation\\" width=\\"100%\\" cellspacing=\\"0\\" cellpadding=\\"0\\">" +
                "<tr>" +
                  "<td width=\\"38%\\" style=\\"vertical-align:top;padding-right:8px;\\">" +
                    "<div style=\\"font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.8px;color:#64748b;\\">Id(s) de Registro</div>" +
                    "<div style=\\"font-family:'Courier New',monospace;font-size:13px;font-weight:800;color:#0a2958;margin-top:3px;word-break:break-word;\\">" + escapeHtml(idsTexto) + "</div>" +
                  "</td>" +
                  "<td width=\\"31%\\" style=\\"vertical-align:top;padding:0 8px;border-left:1px solid #e2e8f0;\\">" +
                    "<div style=\\"font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.8px;color:#64748b;\\">Semana Programada</div>" +
                    "<div style=\\"font-size:14px;font-weight:800;color:#E60000;margin-top:3px;\\">" + escapeHtml(semanaTexto) + "</div>" +
                  "</td>" +
                  "<td width=\\"31%\\" style=\\"vertical-align:top;padding-left:12px;border-left:1px solid #e2e8f0;\\">" +
                    "<div style=\\"font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.8px;color:#64748b;\\">Total Solicitado</div>" +
                    "<div style=\\"font-family:'Courier New',monospace;font-size:14px;font-weight:800;color:#0a2958;margin-top:3px;\\">" + totalRamos + " ramos</div>" +
                  "</td>" +
                "</tr>" +
              "</table>" +
            "</td></tr>" +

            "<tr><td style=\\"padding:24px 28px 8px 28px;\\">" +
              "<div style=\\"font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:1px;color:#0a2958;border-bottom:2px solid #e2e8f0;padding-bottom:6px;margin-bottom:12px;\\">Información General de la Solicitud</div>" +
              "<table role=\\"presentation\\" width=\\"100%\\" cellspacing=\\"0\\" cellpadding=\\"0\\" style=\\"font-size:13px;\\">" +
                "<tr>" +
                  "<td width=\\"40%\\" style=\\"padding:7px 0;color:#64748b;border-bottom:1px solid #f1f5f9;\\">Fecha de Solicitud</td>" +
                  "<td width=\\"60%\\" style=\\"padding:7px 0;font-weight:700;color:#0f172a;border-bottom:1px solid #f1f5f9;text-align:right;\\">" + escapeHtml(primera.fechaSolicitud || "—") + "</td>" +
                "</tr>" +
                "<tr>" +
                  "<td style=\\"padding:7px 0;color:#64748b;border-bottom:1px solid #f1f5f9;\\">Fecha de Entrega</td>" +
                  "<td style=\\"padding:7px 0;font-weight:700;color:#0a2958;border-bottom:1px solid #f1f5f9;text-align:right;\\">" + escapeHtml(primera.fechaEntrega || "—") + "</td>" +
                "</tr>" +
                "<tr>" +
                  "<td style=\\"padding:7px 0;color:#64748b;border-bottom:1px solid #f1f5f9;\\">Hora de Entrega</td>" +
                  "<td style=\\"padding:7px 0;font-weight:700;color:#0a2958;border-bottom:1px solid #f1f5f9;text-align:right;font-family:'Courier New',monospace;\\">" + escapeHtml(primera.horaEntrega || "—") + "</td>" +
                "</tr>" +
                "<tr>" +
                  "<td style=\\"padding:7px 0;color:#64748b;border-bottom:1px solid #f1f5f9;\\">Registrado por</td>" +
                  "<td style=\\"padding:7px 0;font-weight:700;color:#0f172a;border-bottom:1px solid #f1f5f9;text-align:right;\\">" + escapeHtml(primera.nombre || "") + " (" + escapeHtml(primera.codigo || "") + ")</td>" +
                "</tr>" +
                "<tr>" +
                  "<td style=\\"padding:7px 0;color:#64748b;border-bottom:1px solid #f1f5f9;\\">Nombre Visitante</td>" +
                  "<td style=\\"padding:7px 0;font-weight:800;color:#0a2958;border-bottom:1px solid #f1f5f9;text-align:right;\\">" + escapeHtml(visitanteTexto || "—") + "</td>" +
                "</tr>" +
                "<tr>" +
                  "<td style=\\"padding:7px 0;color:#64748b;border-bottom:1px solid #f1f5f9;\\">Cantidad Acompañantes</td>" +
                  "<td style=\\"padding:7px 0;font-weight:700;color:#0a2958;border-bottom:1px solid #f1f5f9;text-align:right;\\">" + escapeHtml(cantAcompTexto) + "</td>" +
                "</tr>" +
                "<tr>" +
                  "<td style=\\"padding:7px 0;color:#64748b;border-bottom:1px solid #f1f5f9;\\">Empresa</td>" +
                  "<td style=\\"padding:7px 0;font-weight:700;color:#0a2958;border-bottom:1px solid #f1f5f9;text-align:right;\\">" + escapeHtml(empresaTexto || "—") + "</td>" +
                "</tr>" +
                "<tr>" +
                  "<td style=\\"padding:7px 0;color:#64748b;border-bottom:1px solid #f1f5f9;\\">Sede</td>" +
                  "<td style=\\"padding:7px 0;font-weight:700;color:#0a2958;border-bottom:1px solid #f1f5f9;text-align:right;\\">" + escapeHtml(primera.sede || "—") + "</td>" +
                "</tr>" +
                "<tr>" +
                  "<td style=\\"padding:7px 0;color:#64748b;border-bottom:1px solid #f1f5f9;\\">Motivo</td>" +
                  "<td style=\\"padding:7px 0;font-weight:700;color:#0a2958;border-bottom:1px solid #f1f5f9;text-align:right;\\">" + escapeHtml(motivoTexto) + "</td>" +
                "</tr>" +
                "<tr>" +
                  "<td style=\\"padding:7px 0;color:#64748b;\\">Notificado</td>" +
                  "<td style=\\"padding:7px 0;font-weight:700;color:#047857;text-align:right;word-break:break-word;\\">" + escapeHtml(notificadoTexto) + "</td>" +
                "</tr>" +
              "</table>" +
            "</td></tr>" +

            "<tr><td style=\\"padding:18px 28px 8px 28px;\\">" +
              "<div style=\\"font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:1px;color:#0a2958;margin-bottom:10px;\\">Detalle de Productos Solicitados</div>" +
              "<table role=\\"presentation\\" width=\\"100%\\" cellspacing=\\"0\\" cellpadding=\\"0\\" style=\\"border:1px solid #cbd5e1;border-radius:8px;overflow:hidden;border-collapse:collapse;\\">" +
                "<thead>" +
                  "<tr style=\\"background-color:#0a2958;color:#ffffff;\\">" +
                    "<th align=\\"left\\" style=\\"padding:9px 12px;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.6px;\\">Id</th>" +
                    "<th align=\\"left\\" style=\\"padding:9px 12px;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.6px;\\">Producto</th>" +
                    "<th align=\\"right\\" style=\\"padding:9px 12px;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.6px;\\">Cantidad</th>" +
                  "</tr>" +
                "</thead>" +
                "<tbody>" + filasHtml + "</tbody>" +
                "<tfoot>" +
                  "<tr style=\\"background-color:#f1f5f9;\\">" +
                    "<td colspan=\\"2\\" style=\\"padding:10px 12px;font-size:12px;font-weight:800;color:#0a2958;\\">Total general (" + lista.length + (lista.length === 1 ? " producto" : " productos") + ")</td>" +
                    "<td style=\\"padding:10px 12px;font-family:'Courier New',monospace;font-size:13px;font-weight:800;color:#E60000;text-align:right;\\">" + totalRamos + " ramos</td>" +
                  "</tr>" +
                "</tfoot>" +
              "</table>" +
            "</td></tr>" +

            "<tr><td style=\\"padding:16px 28px 20px 28px;\\">" +
              "<div style=\\"background-color:#f8fafc;border-left:4px solid #0a2958;border-radius:6px;padding:12px 14px;\\">" +
                "<div style=\\"font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:0.8px;color:#64748b;margin-bottom:4px;\\">Observación</div>" +
                "<div style=\\"font-size:13px;line-height:1.5;color:" + (obsTexto ? "#1e293b" : "#64748b") + ";font-style:" + (obsTexto ? "normal" : "italic") + ";\\">" +
                  escapeHtml(obsTexto || "Sin observaciones adicionales.") +
                "</div>" +
              "</div>" +
            "</td></tr>" +

            "<tr><td style=\\"background-color:#f8fafc;border-top:1px solid #e2e8f0;padding:14px 28px;text-align:center;font-size:11px;color:#64748b;\\">" +
              "<strong>Sistema Flor de Obsequio</strong> &bull; Notificación automática." +
            "</td></tr>" +
          "</table>" +
        "</td></tr>" +
      "</table>" +
    "</body>" +
    "</html>";

  var senderEmail = "";
  try { senderEmail = Session.getEffectiveUser().getEmail() || ""; } catch (ue) {}

  try {
    var mailPayload = {
      to: emailTo,
      subject: asunto,
      body: textBody,
      htmlBody: htmlBody,
      name: "Notificaciones Flor de Obsequio"
    };
    if (ccParsed.validos.length > 0) {
      mailPayload.cc = ccParsed.validos.join(",");
    }
    if (tieneLogo) {
      mailPayload.inlineImages = inlineImagesObj;
    }
    MailApp.sendEmail(mailPayload);
    var quotaRemaining = null;
    try { quotaRemaining = MailApp.getRemainingDailyQuota(); } catch (qe) {}
    return { emailSent: true, to: emailDisplay, cc: ccParsed.texto, senderEmail: senderEmail, quotaRemaining: quotaRemaining };
  } catch (mailErr) {
    return { emailSent: false, to: emailDisplay, cc: ccParsed.texto, senderEmail: senderEmail, emailError: String(mailErr) };
  }
}

/**
 * Ejecute esta función una vez desde el editor de Apps Script (▶ Ejecutar)
 * para otorgar permisos de envío de correos (MailApp) y almacenamiento en Drive (DriveApp).
 */
function autorizarEnvioCorreos() {
  var cuota = MailApp.getRemainingDailyQuota();
  var rootName = DriveApp.getRootFolder().getName();
  Logger.log("Permisos MailApp y DriveApp autorizados. Cuota diaria: " + cuota + " | Drive: " + rootName);
  return {
    status: "success",
    message: "Permisos de envío de correo y Drive autorizados. Cuota diaria restante: " + cuota
  };
}

function doGet(e) {
  try {
    var ss = getSpreadsheet();
    if (!ss) return responder({ status: "error", message: "No se pudo abrir la hoja" });
    var workers = leerTrabajadores(ss);
    var solicitudes = leerSolicitudes(ss);
    var solicitudesIntExt = leerSolicitudesIntExt(ss);
    var solicitudesEspecialesPersonal = leerEspecialesPersonal(ss);
    var solicitudesComunidad = leerSolicitudesComunidad(ss);
    var solicitudesObsequioVisitantes = leerObsequioVisitantes(ss);
    var permisosFormularios = leerPermisosFormularios(ss);
    var correosAutorizados = leerCorreosAutorizados(ss);
    var bloqueosTemporada = leerBloqueosTemporada(ss);
    var hojaIntExt = buscarHojaPorNombre(ss, ["Especiales Empresa", "Solicitud Empresa"]);
    var hojaEp = buscarHojaPorNombre(ss, ["Especiales Personal", "Solicitud Especial"]);
    var hojaSc = buscarHojaPorNombre(ss, ["Solicitud Comunidad"]);
    var hojaOv = buscarHojaPorNombre(ss, ["Obsequio Visitantes", "Obsequio Visitante"]);
    return responder({
      status: "success",
      message: "Conexión exitosa",
      spreadsheetName: ss.getName(),
      totalWorkers: workers.length,
      workers: workers,
      solicitudes: solicitudes,
      solicitudesIntExt: solicitudesIntExt,
      solicitudesEspecialesPersonal: solicitudesEspecialesPersonal,
      solicitudesComunidad: solicitudesComunidad,
      solicitudesObsequioVisitantes: solicitudesObsequioVisitantes,
      permisosFormularios: permisosFormularios,
      correosAutorizados: correosAutorizados,
      bloqueosTemporada: bloqueosTemporada,
      supportsIntExt: true,
      supportsIntExtEstado: true,
      supportsEspecialesPersonal: true,
      supportsEspecialesPersonalEstado: true,
      supportsSolicitudComunidad: true,
      supportsSolicitudComunidadEstado: true,
      supportsObsequioVisitantes: true,
      supportsObsequioVisitantesEstado: true,
      supportsPermisosFormularios: true,
      supportsAdminPermisosConfig: true,
      supportsCorreosAutorizados: true,
      supportsBloqueosTemporada: true,
      supportsCorreosPorProducto: true,
      supportsCopiaGerenciaPorProducto: true,
      supportsEmailNotification: true,
      supportsCantidadAprobadaEstado: true,
      supportsEntregadoConsolidado: true,
      supportsReclamoRamo: true,
      intExtSheetName: hojaIntExt ? hojaIntExt.getName() : "Solicitud Empresa",
      especialesPersonalSheetName: hojaEp ? hojaEp.getName() : "Solicitud Especial",
      solicitudComunidadSheetName: hojaSc ? hojaSc.getName() : "Solicitud Comunidad",
      obsequioVisitantesSheetName: hojaOv ? hojaOv.getName() : "Obsequio Visitantes"
    });
  } catch (err) {
    return responder({ status: "error", message: String(err) });
  }
}

/**
 * Escribe una fila alineada al orden real de la hoja:
 * Id | Fecha | Semana | Código | Nombre | Cargo | Sede | Producto | Cantidad | Motivo | Fecha Entrega | Remitente | Reclamo Ramo
 */
function escribirSolicitud(sheet, data) {
  var headers = sheet.getLastRow() > 0 ? sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0] : [];
  var headersDefault = [
    "Id", "Fecha", "Semana", "Código", "Nombre", "Cargo", "Sede",
    "Producto", "Cantidad", "Motivo", "Fecha Entrega", "Remitente", "Reclamo Ramo"
  ];
  if (!headers.length || !headers[0]) {
    headers = headersDefault;
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight("bold").setBackground("#0a2958").setFontColor("#ffffff");
  } else {
    var idxReclamoExist = indiceColumnaExactoOPista(headers, ["RECLAMO RAMO"], ["RECLAMO"]);
    if (idxReclamoExist < 0) {
      var idxEstadoLegacy = indiceColumnaExactoOPista(headers, ["ESTADO"], ["ESTADO"]);
      if (idxEstadoLegacy >= 0) {
        sheet.getRange(1, idxEstadoLegacy + 1).setValue("Reclamo Ramo");
        headers[idxEstadoLegacy] = "Reclamo Ramo";
      } else {
        sheet.getRange(1, headers.length + 1)
          .setValue("Reclamo Ramo")
          .setFontWeight("bold")
          .setBackground("#0a2958")
          .setFontColor("#ffffff");
        headers.push("Reclamo Ramo");
      }
    }
  }

  var cantidadNum = Number(data.cantidad);
  if (!cantidadNum || isNaN(cantidadNum)) cantidadNum = 1;
  var reclamoNorm = String(data.reclamoRamo || data.estado || "").trim().toUpperCase() === "NO" ? "No" : "Si";

  // Valores por tipo de columna (pistas de mayor a menor especificidad)
  function valorParaHeader(headerRaw) {
    var h = String(headerRaw || "").toUpperCase().replace(/\\s+/g, " ").trim();
    if (h === "ID" || h === "ID.") return data.id || ("SFO-" + new Date().getTime());
    if (h === "FECHA ENTREGA" || (h.indexOf("ENTREGA") !== -1 && h.indexOf("FECHA") !== -1)) {
      return data.fechaEntrega || "";
    }
    if (h === "FECHA") return data.fecha || "";
    if (h.indexOf("SEMANA") !== -1) return data.semana || "";
    if (h.indexOf("CÓDIGO") !== -1 || h.indexOf("CODIGO") !== -1) return data.codigo || "";
    if (h.indexOf("NOMBRE") !== -1) return data.nombre || "";
    if (h.indexOf("CARGO") !== -1) return data.cargo || "";
    if (h.indexOf("SEDE") !== -1) return data.sede || "";
    if (h.indexOf("PRODUCTO") !== -1) return data.producto || "";
    if (h.indexOf("CANTIDAD") !== -1) return cantidadNum;
    if (h.indexOf("MOTIVO") !== -1) return data.motivo || "Obsequio";
    if (h.indexOf("REMITENTE") !== -1) return data.remitente || "";
    if (h.indexOf("RECLAMO") !== -1 || h.indexOf("ESTADO") !== -1) return reclamoNorm;
    return "";
  }

  var fila = [];
  for (var c = 0; c < headers.length; c++) {
    fila.push(valorParaHeader(headers[c]));
  }
  sheet.appendRow(fila);
}

function actualizarReclamoRamoSolicitud(ss, idSolicitud, nuevoReclamo) {
  var sheet = ss.getSheetByName("Solicitudes");
  if (!sheet) {
    return { updated: false, message: "No se encontró la hoja Solicitudes." };
  }
  var idTarget = String(idSolicitud || "").trim().toUpperCase();
  var reclamoVal = String(nuevoReclamo || "").trim().toUpperCase() === "NO" ? "No" : "Si";
  if (!idTarget) {
    return { updated: false, message: "Id de solicitud inválido." };
  }
  var values = sheet.getDataRange().getValues();
  if (!values || values.length < 2) {
    return { updated: false, message: "La hoja Solicitudes no tiene registros." };
  }
  var headers = values[0];
  var idxId = indiceColumnaExactoOPista(headers, ["ID", "ID."], []);
  if (idxId < 0) idxId = 0;

  var idxReclamo = indiceColumnaExactoOPista(headers, ["RECLAMO RAMO"], ["RECLAMO"]);
  if (idxReclamo < 0) {
    var idxEstadoLegacy = indiceColumnaExactoOPista(headers, ["ESTADO"], ["ESTADO"]);
    if (idxEstadoLegacy >= 0) {
      sheet.getRange(1, idxEstadoLegacy + 1).setValue("Reclamo Ramo");
      idxReclamo = idxEstadoLegacy;
    } else {
      idxReclamo = headers.length;
      sheet.getRange(1, idxReclamo + 1)
        .setValue("Reclamo Ramo")
        .setFontWeight("bold")
        .setBackground("#0a2958")
        .setFontColor("#ffffff");
    }
  }

  var updated = false;
  for (var r = 1; r < values.length; r++) {
    var rowId = String(values[r][idxId] || "").trim().toUpperCase();
    if (rowId === idTarget) {
      sheet.getRange(r + 1, idxReclamo + 1).setValue(reclamoVal);
      updated = true;
      break;
    }
  }
  if (updated) {
    SpreadsheetApp.flush();
  }
  return { updated: updated, id: idSolicitud, reclamoRamo: reclamoVal };
}

function asegurarColumnaEstadoAntesDeNotificado_(sheet, headers) {
  var idxEstado = indiceColumnaExactoOPista(headers, ["ESTADO"], ["ESTADO"]);
  if (idxEstado >= 0) return headers;
  var idxNotif = indiceColumnaExactoOPista(headers, ["NOTIFICADO"], ["NOTIFICAD"]);
  if (idxNotif >= 0) {
    sheet.insertColumnBefore(idxNotif + 1);
    sheet.getRange(1, idxNotif + 1)
      .setValue("Estado")
      .setFontWeight("bold")
      .setBackground("#0a2958")
      .setFontColor("#ffffff");
    headers.splice(idxNotif, 0, "Estado");
  } else {
    sheet.getRange(1, headers.length + 1)
      .setValue("Estado")
      .setFontWeight("bold")
      .setBackground("#0a2958")
      .setFontColor("#ffffff");
    headers.push("Estado");
  }
  return headers;
}

function asegurarColumnaEntregadoDespuesDeEstado_(sheet, headers) {
  var idxEstado = indiceColumnaExactoOPista(headers, ["ESTADO"], ["ESTADO"]);
  var idxEntregado = indiceColumnaExactoOPista(headers, ["ENTREGADO", "ENTREGADO?"], []);
  if (idxEntregado < 0) {
    if (idxEstado >= 0) {
      sheet.insertColumnAfter(idxEstado + 1);
      sheet.getRange(1, idxEstado + 2)
        .setValue("Entregado")
        .setFontWeight("bold")
        .setBackground("#0a2958")
        .setFontColor("#ffffff");
    } else {
      sheet.getRange(1, headers.length + 1)
        .setValue("Entregado")
        .setFontWeight("bold")
        .setBackground("#0a2958")
        .setFontColor("#ffffff");
    }
    headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  } else if (idxEstado >= 0 && idxEntregado !== idxEstado + 1) {
    sheet.moveColumns(
      sheet.getRange(1, idxEntregado + 1, Math.max(sheet.getMaxRows(), 1), 1),
      idxEstado + 2
    );
    headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  }
  return headers;
}

function asegurarColumnasAprobacionYOrden_(sheet, headers) {
  headers = asegurarColumnaEstadoAntesDeNotificado_(sheet, headers);

  var idxEstado = indiceColumnaExactoOPista(headers, ["ESTADO"], ["ESTADO"]);
  var idxCantAprob = indiceColumnaExactoOPista(
    headers,
    ["CANTIDAD APROBADA", "CANT. APROBADA"],
    ["CANTIDAD APROBAD", "CANT. APROBAD"]
  );

  if (idxCantAprob < 0) {
    if (idxEstado >= 0) {
      sheet.insertColumnBefore(idxEstado + 1);
      sheet.getRange(1, idxEstado + 1)
        .setValue("Cantidad Aprobada")
        .setFontWeight("bold")
        .setBackground("#0a2958")
        .setFontColor("#ffffff");
    } else {
      sheet.getRange(1, headers.length + 1)
        .setValue("Cantidad Aprobada")
        .setFontWeight("bold")
        .setBackground("#0a2958")
        .setFontColor("#ffffff");
    }
    headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  } else if (idxEstado >= 0 && idxCantAprob !== idxEstado - 1) {
    sheet.moveColumns(
      sheet.getRange(1, idxCantAprob + 1, Math.max(sheet.getMaxRows(), 1), 1),
      idxEstado + 1
    );
    headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  }

  headers = asegurarColumnaEntregadoDespuesDeEstado_(sheet, headers);

  var idxNotif = indiceColumnaExactoOPista(headers, ["NOTIFICADO"], ["NOTIFICAD"]);
  if (idxNotif < 0) {
    sheet.getRange(1, headers.length + 1)
      .setValue("Notificado")
      .setFontWeight("bold")
      .setBackground("#0a2958")
      .setFontColor("#ffffff");
    headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
    idxNotif = indiceColumnaExactoOPista(headers, ["NOTIFICADO"], ["NOTIFICAD"]);
  }

  var idxCorreo = indiceColumnaExactoOPista(
    headers,
    ["CORREO DE CONFIRMACIÓN", "CORREO DE CONFIRMACION", "CORREO CONFIRMACIÓN", "CORREO CONFIRMACION"],
    ["CORREO DE CONFIRMACI", "CORREO CONFIRMACI", "CONFIRMACI", "CORREO"]
  );

  if (idxCorreo < 0) {
    if (idxNotif >= 0) {
      sheet.insertColumnAfter(idxNotif + 1);
      sheet.getRange(1, idxNotif + 2)
        .setValue("Correo de confirmación")
        .setFontWeight("bold")
        .setBackground("#0a2958")
        .setFontColor("#ffffff");
    } else {
      sheet.getRange(1, headers.length + 1)
        .setValue("Correo de confirmación")
        .setFontWeight("bold")
        .setBackground("#0a2958")
        .setFontColor("#ffffff");
    }
    headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  } else if (idxNotif >= 0 && idxCorreo < idxNotif) {
    sheet.moveColumns(
      sheet.getRange(1, idxCorreo + 1, Math.max(sheet.getMaxRows(), 1), 1),
      idxNotif + 2
    );
    headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  }

  return headers;
}

/**
 * Escribe una fila en la hoja Especiales Empresa:
 * Id | Fecha Solicitud | Código | Nombre | Sede | Producto | Cantidad | Motivo | Semana | Fecha Entrega | Hora Entrega | Observación | Cantidad Aprobada | Estado | Entregado | Notificado | Correo de confirmación
 */
function escribirSolicitudIntExt(sheet, data) {
  var headers = sheet.getLastRow() > 0 ? sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0] : [];
  var headersDefault = [
    "Id", "Fecha Solicitud", "Código", "Nombre", "Sede",
    "Producto", "Cantidad", "Motivo", "Semana", "Fecha Entrega", "Hora Entrega", "Observación", "Cantidad Aprobada", "Estado", "Entregado", "Notificado", "Correo de confirmación"
  ];
  if (!headers.length || !headers[0]) {
    headers = headersDefault;
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight("bold").setBackground("#0a2958").setFontColor("#ffffff");
  } else {
    for (var hDel = headers.length - 1; hDel >= 0; hDel--) {
      var hDelNorm = String(headers[hDel] || "").toUpperCase().replace(/\\s+/g, " ").trim();
      if (hDelNorm === "FOTO CARTA" || hDelNorm === "CARTA" || hDelNorm === "FOTO") {
        var lastRowSheet = sheet.getLastRow();
        var tieneDatosCarta = false;
        if (lastRowSheet > 1) {
          var colVals = sheet.getRange(2, hDel + 1, lastRowSheet - 1, 1).getValues();
          for (var rCheck = 0; rCheck < colVals.length; rCheck++) {
            if (String(colVals[rCheck][0] || "").trim() !== "") {
              tieneDatosCarta = true;
              break;
            }
          }
        }
        if (!tieneDatosCarta) {
          sheet.deleteColumn(hDel + 1);
          headers.splice(hDel, 1);
        }
      }
    }

    var tieneColSede = false;
    var idxNombreCol = -1;
    for (var hs = 0; hs < headers.length; hs++) {
      var hSedeCheck = String(headers[hs] || "").toUpperCase();
      if (hSedeCheck.indexOf("SEDE") !== -1) tieneColSede = true;
      if (hSedeCheck.indexOf("NOMBRE") !== -1 && idxNombreCol < 0) idxNombreCol = hs;
    }
    if (!tieneColSede) {
      if (idxNombreCol >= 0) {
        sheet.insertColumnAfter(idxNombreCol + 1);
        sheet.getRange(1, idxNombreCol + 2)
          .setValue("Sede")
          .setFontWeight("bold")
          .setBackground("#0a2958")
          .setFontColor("#ffffff");
        headers.splice(idxNombreCol + 1, 0, "Sede");
      } else {
        sheet.getRange(1, headers.length + 1)
          .setValue("Sede")
          .setFontWeight("bold")
          .setBackground("#0a2958")
          .setFontColor("#ffffff");
        headers.push("Sede");
      }
    }

    headers = asegurarColumnasAprobacionYOrden_(sheet, headers);
  }

  var cantidadNum = Number(data.cantidad);
  if (!cantidadNum || isNaN(cantidadNum)) cantidadNum = 1;
  var cantAprobVal = parseCantidadAprobadaHoja_(data.cantidadAprobada);

  var sedeInferida = String(data.sede || "").trim();
  if (!sedeInferida) {
    var prodLow = String(data.producto || "").toLowerCase();
    if (prodLow.indexOf("gypso") !== -1) sedeInferida = "MG, HA";
    else if (prodLow.indexOf("alstroemeria") !== -1) sedeInferida = "HA";
    else if (prodLow.indexOf("clavel") !== -1) sedeInferida = "SC";
    else if (prodLow.indexOf("rosa") !== -1 || prodLow.indexOf("bouquet") !== -1) sedeInferida = "MG";
  }

  function valorParaHeader(headerRaw) {
    var h = String(headerRaw || "").toUpperCase().replace(/\\s+/g, " ").trim();
    if (h === "ID" || h === "ID.") return data.id || ("SIE-" + new Date().getTime());
    if (h === "ENTREGADO" || h === "ENTREGADO?") return normalizarEntregadoSolicitud_(data.entregado, "En Espera");
    if (h.indexOf("HORA") !== -1) return data.horaEntrega || "";
    if (h === "FECHA ENTREGA" || (h.indexOf("ENTREGA") !== -1 && h.indexOf("HORA") === -1)) return data.fechaEntrega || "";
    if (h.indexOf("SOLICITUD") !== -1 || h === "FECHA") return data.fechaSolicitud || "";
    if (h.indexOf("CÓDIGO") !== -1 || h.indexOf("CODIGO") !== -1) return data.codigo || "";
    if (h.indexOf("NOMBRE") !== -1) return data.nombre || "";
    if (h.indexOf("SEDE") !== -1) return sedeInferida;
    if (h.indexOf("ÁREA") !== -1 || h.indexOf("AREA") !== -1) return data.area || "";
    if (h.indexOf("PRODUCTO") !== -1) return data.producto || "";
    if (h.indexOf("CANTIDAD APROBAD") !== -1 || h.indexOf("CANT. APROBAD") !== -1) return cantAprobVal;
    if (h.indexOf("CANTIDAD") !== -1) return cantidadNum;
    if (h.indexOf("MOTIVO") !== -1) return data.motivo || "";
    if (h.indexOf("SEMANA") !== -1) return data.semana || "";
    if (h.indexOf("OBSERVACI") !== -1) return data.observacion || "";
    if (h.indexOf("CORREO") !== -1 || h.indexOf("CONFIRMACI") !== -1) return data.correoConfirmacion || "";
    if (h.indexOf("ESTADO") !== -1) return data.estado || "Pendiente Aprobación";
    if (h.indexOf("NOTIFICAD") !== -1) return data.notificado || "Registrada";
    return "";
  }

  var fila = [];
  for (var c = 0; c < headers.length; c++) {
    fila.push(valorParaHeader(headers[c]));
  }
  sheet.appendRow(fila);
}

/**
 * Escribe una fila en la hoja Especiales Personal:
 * Id | Fecha Solicitud | Cédula | Nombre | Sede | Producto | Color | Cantidad | Motivo | Semana | Fecha Entrega | Cantidad Aprobada | Estado | Entregado | Notificado | Correo de confirmación
 */
function escribirEspecialPersonal(sheet, data) {
  var headers = sheet.getLastRow() > 0 ? sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0] : [];
  var headersDefault = [
    "Id", "Fecha Solicitud", "Cédula", "Nombre", "Sede",
    "Producto", "Color", "Cantidad", "Motivo", "Semana", "Fecha Entrega", "Cantidad Aprobada", "Estado", "Entregado", "Notificado", "Correo de confirmación"
  ];
  if (!headers.length || !headers[0]) {
    headers = headersDefault;
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight("bold").setBackground("#0a2958").setFontColor("#ffffff");
  } else {
    if (data.color && indiceColumnaExactoOPista(headers, ["COLOR"], ["COLOR"]) < 0) {
      headers.push("Color");
      sheet.getRange(1, headers.length).setValue("Color").setFontWeight("bold").setBackground("#0a2958").setFontColor("#ffffff");
    }
    headers = asegurarColumnasAprobacionYOrden_(sheet, headers);
  }

  var cantidadNum = Number(data.cantidad);
  if (!cantidadNum || isNaN(cantidadNum)) cantidadNum = 1;
  var cantAprobVal = parseCantidadAprobadaHoja_(data.cantidadAprobada);

  function valorParaHeader(headerRaw) {
    var h = String(headerRaw || "").toUpperCase().replace(/\\s+/g, " ").trim();
    if (h === "ID" || h === "ID.") return data.id || ("SEP-" + new Date().getTime());
    if (h === "ENTREGADO" || h === "ENTREGADO?") return normalizarEntregadoSolicitud_(data.entregado, "En Espera");
    if (h.indexOf("ENTREGA") !== -1) return data.fechaEntrega || "";
    if (h.indexOf("SOLICITUD") !== -1 || h === "FECHA") return data.fechaSolicitud || "";
    if (h.indexOf("CORREO") !== -1 || h.indexOf("CONFIRMACI") !== -1) return data.correoConfirmacion || "";
    if (h.indexOf("CÉDULA") !== -1 || h.indexOf("CEDULA") !== -1 || h === "CC" || h.indexOf("DOCUMENTO") !== -1) return data.cedula || "";
    if (h.indexOf("NOMBRE") !== -1) return data.nombre || "";
    if (h.indexOf("SEDE") !== -1) {
      var sedeLimpia = String(data.sede || "").replace(/\\bsede\\b/gi, "").replace(/\\s+/g, " ").trim();
      return sedeLimpia || String(data.sede || "").trim();
    }
    if (h.indexOf("PRODUCTO") !== -1) return data.producto || "";
    if (h.indexOf("COLOR") !== -1) return data.color || "";
    if (h.indexOf("CANTIDAD APROBAD") !== -1 || h.indexOf("CANT. APROBAD") !== -1) return cantAprobVal;
    if (h.indexOf("CANTIDAD") !== -1) return cantidadNum;
    if (h.indexOf("MOTIVO") !== -1) return data.motivo || "";
    if (h.indexOf("SEMANA") !== -1) return data.semana || "";
    if (h.indexOf("ESTADO") !== -1) return data.estado || "Pendiente Aprobación";
    if (h.indexOf("OBSERVACI") !== -1) return data.estado || data.observacion || "Pendiente Aprobación";
    if (h.indexOf("CARTA") !== -1 || h.indexOf("FOTO") !== -1) return data.fotoCarta || "";
    if (h.indexOf("NOTIFICAD") !== -1) return data.notificado || "angela.garcia@mg-consultores.com";
    return "";
  }

  var fila = [];
  for (var c = 0; c < headers.length; c++) {
    fila.push(valorParaHeader(headers[c]));
  }
  sheet.appendRow(fila);
}

function actualizarEstadoEspecialPersonal(ss, idSolicitud, nuevoEstado, cantidadAprobada, nuevoEntregado) {
  var sheet = buscarHojaPorNombre(ss, ["Especiales Personal", "Solicitud Especial"]);
  if (!sheet) {
    return { updated: false, message: "No se encontró la hoja Solicitud Especial." };
  }
  var idTarget = String(idSolicitud || "").trim().toUpperCase();
  var estadoVal = String(nuevoEstado || "").trim();
  var estadoCanon = normalizarEstadoSolicitudGeneral_(estadoVal, "");
  var tieneEntregadoParam = nuevoEntregado !== undefined && nuevoEntregado !== null && String(nuevoEntregado).trim() !== "";
  var entregadoVal = tieneEntregadoParam ? normalizarEntregadoSolicitud_(nuevoEntregado, "En Espera") : "";
  if (estadoCanon === "Cancelado") {
    entregadoVal = "Cancelado";
  }
  var cantAprobVal = parseCantidadAprobadaHoja_(cantidadAprobada);
  if (!idTarget || (!estadoVal && !entregadoVal && cantAprobVal === "")) {
    return { updated: false, message: "Id o datos de actualización inválidos." };
  }
  var values = sheet.getDataRange().getValues();
  if (!values || values.length < 2) {
    return { updated: false, message: "La hoja Solicitud Especial no tiene registros." };
  }
  var headers = asegurarColumnasAprobacionYOrden_(sheet, values[0]);
  values = sheet.getDataRange().getValues();
  headers = values[0];

  var idxId = indiceColumnaExactoOPista(headers, ["ID", "ID."], []);
  if (idxId < 0) idxId = 0;
  var idxEstado = indiceColumnaExactoOPista(headers, ["ESTADO"], ["ESTADO"]);
  var idxEntregado = indiceColumnaExactoOPista(headers, ["ENTREGADO", "ENTREGADO?"], []);
  var idxCantAprob = indiceColumnaExactoOPista(
    headers,
    ["CANTIDAD APROBADA", "CANT. APROBADA"],
    ["CANTIDAD APROBAD", "CANT. APROBAD"]
  );

  var updated = false;
  var estadoResult = estadoVal;
  var entregadoResult = entregadoVal;
  for (var r = 1; r < values.length; r++) {
    var rowId = String(values[r][idxId] || "").trim().toUpperCase();
    if (rowId === idTarget) {
      if (idxEstado >= 0 && estadoVal) {
        sheet.getRange(r + 1, idxEstado + 1).setValue(estadoVal);
      } else if (idxEstado >= 0) {
        estadoResult = normalizarEstadoSolicitudGeneral_(values[r][idxEstado], "") || "Pendiente Aprobación";
      }
      if (estadoResult === "Cancelado") {
        entregadoVal = "Cancelado";
        entregadoResult = "Cancelado";
      }
      if (idxEntregado >= 0 && entregadoVal) {
        sheet.getRange(r + 1, idxEntregado + 1).setValue(entregadoVal);
      } else if (idxEntregado >= 0) {
        entregadoResult = normalizarEntregadoSolicitud_(values[r][idxEntregado], "En Espera");
      }
      if (idxCantAprob >= 0 && cantAprobVal !== "") {
        sheet.getRange(r + 1, idxCantAprob + 1).setValue(cantAprobVal);
      }
      updated = true;
      break;
    }
  }
  if (updated) {
    SpreadsheetApp.flush();
  }
  return { updated: updated, id: idSolicitud, estado: estadoResult, entregado: entregadoResult, cantidadAprobada: cantAprobVal };
}

function actualizarEstadoSolicitudGeneral(ss, sheetNames, idSolicitud, nuevoEstado, sheetLabel, cantidadAprobada, asegurarAprobacion, nuevoEntregado) {
  var sheet = buscarHojaPorNombre(ss, sheetNames);
  if (!sheet) {
    return { updated: false, message: "No se encontró la hoja " + sheetLabel + "." };
  }
  var idTarget = String(idSolicitud || "").trim().toUpperCase();
  var estadoVal = String(nuevoEstado || "").trim();
  var estadoCanon = normalizarEstadoSolicitudGeneral_(estadoVal, "");
  var tieneEntregadoParam = nuevoEntregado !== undefined && nuevoEntregado !== null && String(nuevoEntregado).trim() !== "";
  var entregadoVal = tieneEntregadoParam ? normalizarEntregadoSolicitud_(nuevoEntregado, "En Espera") : "";
  if (estadoCanon === "Cancelado") {
    entregadoVal = "Cancelado";
  }
  var cantAprobVal = parseCantidadAprobadaHoja_(cantidadAprobada);
  if (!idTarget || (!estadoVal && !entregadoVal && cantAprobVal === "")) {
    return { updated: false, message: "Id o datos de actualización inválidos." };
  }
  var values = sheet.getDataRange().getValues();
  if (!values || values.length < 2) {
    return { updated: false, message: "La hoja " + sheetLabel + " no tiene registros." };
  }
  var headers = values[0];
  if (asegurarAprobacion) {
    headers = asegurarColumnasAprobacionYOrden_(sheet, headers);
    values = sheet.getDataRange().getValues();
    headers = values[0];
  } else {
    var idxEstadoCheck = indiceColumnaExactoOPista(headers, ["ESTADO"], ["ESTADO"]);
    var idxEntregadoCheck = indiceColumnaExactoOPista(headers, ["ENTREGADO", "ENTREGADO?"], []);
    if (idxEstadoCheck < 0 || idxEntregadoCheck < 0 || idxEntregadoCheck !== idxEstadoCheck + 1) {
      headers = asegurarColumnaEstadoAntesDeNotificado_(sheet, headers);
      headers = asegurarColumnaEntregadoDespuesDeEstado_(sheet, headers);
      values = sheet.getDataRange().getValues();
      headers = values[0];
    }
  }

  var idxId = indiceColumnaExactoOPista(headers, ["ID", "ID."], []);
  if (idxId < 0) idxId = 0;
  var idxEstado = indiceColumnaExactoOPista(headers, ["ESTADO"], ["ESTADO"]);
  var idxEntregado = indiceColumnaExactoOPista(headers, ["ENTREGADO", "ENTREGADO?"], []);
  var idxCantAprob = asegurarAprobacion
    ? indiceColumnaExactoOPista(
        headers,
        ["CANTIDAD APROBADA", "CANT. APROBADA"],
        ["CANTIDAD APROBAD", "CANT. APROBAD"]
      )
    : -1;

  var updated = false;
  var estadoResult = estadoVal;
  var entregadoResult = entregadoVal;
  for (var r = 1; r < values.length; r++) {
    var rowId = String(values[r][idxId] || "").trim().toUpperCase();
    if (rowId === idTarget) {
      if (idxEstado >= 0 && estadoVal) {
        sheet.getRange(r + 1, idxEstado + 1).setValue(estadoVal);
      } else if (idxEstado >= 0) {
        estadoResult = normalizarEstadoSolicitudGeneral_(values[r][idxEstado], "") || "Pendiente Aprobación";
      }
      if (estadoResult === "Cancelado") {
        entregadoVal = "Cancelado";
        entregadoResult = "Cancelado";
      }
      if (idxEntregado >= 0 && entregadoVal) {
        sheet.getRange(r + 1, idxEntregado + 1).setValue(entregadoVal);
      } else if (idxEntregado >= 0) {
        entregadoResult = normalizarEntregadoSolicitud_(values[r][idxEntregado], "En Espera");
      }
      if (idxCantAprob >= 0 && cantAprobVal !== "") {
        sheet.getRange(r + 1, idxCantAprob + 1).setValue(cantAprobVal);
      }
      updated = true;
      break;
    }
  }
  if (updated) {
    SpreadsheetApp.flush();
  }
  return { updated: updated, id: idSolicitud, estado: estadoResult, entregado: entregadoResult, cantidadAprobada: cantAprobVal };
}

function buscarItemPorId_(lista, idTarget) {
  var objetivo = String(idTarget || "").trim().toUpperCase();
  for (var i = 0; i < (lista || []).length; i++) {
    if (String(lista[i].id || "").trim().toUpperCase() === objetivo) {
      return lista[i];
    }
  }
  return null;
}

function enviarCorreoRespuestaEstadoSolicitud(ss, formLabel, item, ccRaw, replyToRaw) {
  var it = item || {};
  var correoDestino = String(it.correoConfirmacion || "").trim();
  if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(correoDestino)) {
    return { emailSent: false, to: correoDestino, emailError: "Correo de confirmación inválido o vacío." };
  }
  var ccDestino = String(ccRaw || "").trim();
  var replyToDestino = String(replyToRaw || (ccDestino ? ccDestino.split(",")[0] : "") || "").trim();
  var estadoTexto = String(it.estado || "Pendiente Aprobación").trim();
  var esAprobado = estadoTexto.toUpperCase() === "APROBADO";
  var colorBadge = esAprobado ? "#047857" : "#b91c1c";
  var bgBadge = esAprobado ? "#ecfdf5" : "#fef2f2";
  var etiquetaForm = String(formLabel || "Solicitud").trim();
  var asunto = "Respuesta Solicitud " + etiquetaForm + " " + String(it.id || "") + ": " + estadoTexto;

  var solicitanteVal = String(it.nombre || it.usuario || "—").trim();
  var entidadVal = String(it.entidad || "").trim();
  var sedeVal = String(it.sede || "").trim();
  var colorResp = String(it.color || "").trim();
  var horaResp = String(it.horaEntrega || "").trim();
  var cantSolicitada = Number(it.cantidad) || 1;
  var tieneCantAprob = it.cantidadAprobada !== undefined && it.cantidadAprobada !== null && it.cantidadAprobada !== "";
  var cantAprobTexto = tieneCantAprob ? (String(it.cantidadAprobada) + " ramos") : "—";

  var textBody =
    "MG CONSULTORES S.A.S. - FLOR DE OBSEQUIO\\n" +
    "RESPUESTA A SOLICITUD " + etiquetaForm.toUpperCase() + "\\n" +
    "==================================================\\n" +
    "Id: " + String(it.id || "") + "\\n" +
    "Solicitante: " + solicitanteVal + "\\n" +
    (entidadVal ? ("Entidad: " + entidadVal + "\\n") : "") +
    (sedeVal ? ("Sede: " + sedeVal + "\\n") : "") +
    "Producto: " + String(it.producto || "") + "\\n" +
    "Cantidad Solicitada: " + String(cantSolicitada) + " ramos\\n" +
    "Cantidad Aprobada: " + cantAprobTexto + "\\n" +
    (colorResp ? ("Color: " + colorResp + "\\n") : "") +
    "Motivo: " + String(it.motivo || "") + "\\n" +
    "Fecha de Entrega: " + String(it.fechaEntrega || "") + (horaResp ? (" (" + horaResp + ")") : "") + "\\n" +
    "Estado de la Solicitud: " + estadoTexto + "\\n\\n" +
    "Sistema Flor de Obsequio • Notificación automática.\\n";

  var htmlBody =
    "<!DOCTYPE html><html lang=\\"es\\"><head><meta charset=\\"UTF-8\\"></head>" +
    "<body style=\\"margin:0;padding:24px 12px;background-color:#f1f5f9;font-family:'Segoe UI',Roboto,Arial,sans-serif;color:#1e293b;\\">" +
      "<table role=\\"presentation\\" width=\\"100%\\" cellspacing=\\"0\\" cellpadding=\\"0\\" style=\\"max-width:580px;margin:0 auto;background-color:#ffffff;border:1px solid #cbd5e1;border-radius:12px;overflow:hidden;\\">" +
        "<tr><td style=\\"height:5px;background-color:#E60000;\\"></td></tr>" +
        "<tr><td style=\\"background-color:#0a2958;padding:20px 24px;color:#ffffff;\\">" +
          "<div style=\\"font-size:11px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;color:#fca5a5;\\">MG CONSULTORES S.A.S. &bull; FLOR DE OBSEQUIO</div>" +
          "<div style=\\"font-size:19px;font-weight:800;margin-top:4px;\\">Respuesta de Solicitud: " + escapeHtml(etiquetaForm) + "</div>" +
        "</td></tr>" +
        "<tr><td style=\\"padding:22px 24px;\\">" +
          "<div style=\\"display:inline-block;padding:8px 14px;border-radius:8px;background-color:" + bgBadge + ";color:" + colorBadge + ";font-size:14px;font-weight:800;margin-bottom:16px;\\">" +
            "Estado: " + escapeHtml(estadoTexto) +
          "</div>" +
          "<table role=\\"presentation\\" width=\\"100%\\" cellspacing=\\"0\\" cellpadding=\\"0\\" style=\\"font-size:13px;\\">" +
            "<tr><td style=\\"padding:6px 0;color:#64748b;border-bottom:1px solid #f1f5f9;\\">Id</td><td style=\\"padding:6px 0;font-weight:700;text-align:right;border-bottom:1px solid #f1f5f9;\\">" + escapeHtml(it.id || "—") + "</td></tr>" +
            "<tr><td style=\\"padding:6px 0;color:#64748b;border-bottom:1px solid #f1f5f9;\\">Solicitante</td><td style=\\"padding:6px 0;font-weight:700;text-align:right;border-bottom:1px solid #f1f5f9;\\">" + escapeHtml(solicitanteVal) + "</td></tr>" +
            (entidadVal ? ("<tr><td style=\\"padding:6px 0;color:#64748b;border-bottom:1px solid #f1f5f9;\\">Entidad</td><td style=\\"padding:6px 0;font-weight:700;text-align:right;border-bottom:1px solid #f1f5f9;\\">" + escapeHtml(entidadVal) + "</td></tr>") : "") +
            (sedeVal ? ("<tr><td style=\\"padding:6px 0;color:#64748b;border-bottom:1px solid #f1f5f9;\\">Sede</td><td style=\\"padding:6px 0;font-weight:700;text-align:right;border-bottom:1px solid #f1f5f9;\\">" + escapeHtml(sedeVal) + "</td></tr>") : "") +
            "<tr><td style=\\"padding:6px 0;color:#64748b;border-bottom:1px solid #f1f5f9;\\">Producto</td><td style=\\"padding:6px 0;font-weight:700;text-align:right;border-bottom:1px solid #f1f5f9;\\">" + escapeHtml(it.producto || "—") + "</td></tr>" +
            "<tr><td style=\\"padding:6px 0;color:#64748b;border-bottom:1px solid #f1f5f9;\\">Cantidad Solicitada</td><td style=\\"padding:6px 0;font-weight:700;text-align:right;border-bottom:1px solid #f1f5f9;\\">" + escapeHtml(String(cantSolicitada) + " ramos") + "</td></tr>" +
            "<tr><td style=\\"padding:6px 0;color:#64748b;border-bottom:1px solid #f1f5f9;\\">Cantidad Aprobada</td><td style=\\"padding:6px 0;font-weight:800;color:" + colorBadge + ";text-align:right;border-bottom:1px solid #f1f5f9;\\">" + escapeHtml(cantAprobTexto) + "</td></tr>" +
            (colorResp ? ("<tr><td style=\\"padding:6px 0;color:#64748b;border-bottom:1px solid #f1f5f9;\\">Color</td><td style=\\"padding:6px 0;font-weight:700;text-align:right;border-bottom:1px solid #f1f5f9;\\">" + escapeHtml(colorResp) + "</td></tr>") : "") +
            "<tr><td style=\\"padding:6px 0;color:#64748b;border-bottom:1px solid #f1f5f9;\\">Motivo</td><td style=\\"padding:6px 0;font-weight:700;text-align:right;border-bottom:1px solid #f1f5f9;\\">" + escapeHtml(it.motivo || "—") + "</td></tr>" +
            "<tr><td style=\\"padding:6px 0;color:#64748b;\\">Fecha de Entrega</td><td style=\\"padding:6px 0;font-weight:700;text-align:right;\\">" + escapeHtml(it.fechaEntrega || "—") + (horaResp ? (" &bull; " + escapeHtml(horaResp)) : "") + "</td></tr>" +
          "</table>" +
        "</td></tr>" +
        "<tr><td style=\\"background-color:#f8fafc;border-top:1px solid #e2e8f0;padding:12px 24px;text-align:center;font-size:11px;color:#64748b;\\">" +
          "<strong>Sistema Flor de Obsequio</strong> &bull; Respuesta automática de autorización." +
        "</td></tr>" +
      "</table>" +
    "</body></html>";

  var senderEmail = "";
  try { senderEmail = Session.getEffectiveUser().getEmail() || ""; } catch (ue) {}
  try {
    var opts = {
      to: correoDestino,
      subject: asunto,
      body: textBody,
      htmlBody: htmlBody,
      name: "Notificaciones Flor de Obsequio"
    };
    if (ccDestino) opts.cc = ccDestino;
    if (replyToDestino) opts.replyTo = replyToDestino;
    MailApp.sendEmail(opts);
    return { emailSent: true, to: correoDestino, senderEmail: senderEmail };
  } catch (mailErr) {
    return { emailSent: false, to: correoDestino, senderEmail: senderEmail, emailError: String(mailErr) };
  }
}

function enviarCorreoRespuestaEstadoEspecialPersonal(ss, item, ccRaw, replyToRaw) {
  var ccFinal = String(ccRaw || "angela.garcia@mg-consultores.com").trim();
  var replyFinal = String(replyToRaw || ccFinal.split(",")[0] || "angela.garcia@mg-consultores.com").trim();
  return enviarCorreoRespuestaEstadoSolicitud(ss, "Solicitud Especial", item, ccFinal, replyFinal);
}

/**
 * Escribe una fila en la hoja Solicitud Comunidad:
 * Id | Fecha Solicitud | Usuario | Entidad | Motivo | Sede | Producto | Cantidad | Semana | Fecha Entrega | Cantidad Aprobada | Estado | Entregado | Foto Carta | Notificado | Correo de confirmación
 */
function escribirSolicitudComunidad(sheet, data) {
  var headers = sheet.getLastRow() > 0 ? sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0] : [];
  var headersDefault = [
    "Id", "Fecha Solicitud", "Usuario", "Entidad", "Motivo", "Sede",
    "Producto", "Cantidad", "Semana", "Fecha Entrega", "Cantidad Aprobada", "Estado", "Entregado", "Foto Carta", "Notificado", "Correo de confirmación"
  ];
  if (!headers.length || !headers[0]) {
    headers = headersDefault;
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight("bold").setBackground("#0a2958").setFontColor("#ffffff");
  } else {
    headers = asegurarColumnasAprobacionYOrden_(sheet, headers);
  }

  var cantidadNum = Number(data.cantidad);
  if (!cantidadNum || isNaN(cantidadNum)) cantidadNum = 1;
  var cantAprobVal = parseCantidadAprobadaHoja_(data.cantidadAprobada);

  var sedeInferida = String(data.sede || "").trim();
  if (!sedeInferida) {
    var prodLow = String(data.producto || "").toLowerCase();
    if (prodLow.indexOf("gypso") !== -1) sedeInferida = "MG, HA";
    else if (prodLow.indexOf("alstroemeria") !== -1) sedeInferida = "HA";
    else if (prodLow.indexOf("clavel") !== -1) sedeInferida = "SC";
    else if (prodLow.indexOf("rosa") !== -1 || prodLow.indexOf("bouquet") !== -1) sedeInferida = "MG";
  }

  function valorParaHeader(headerRaw) {
    var h = String(headerRaw || "").toUpperCase().replace(/\\s+/g, " ").trim();
    if (h === "ID" || h === "ID.") return data.id || ("SC-" + new Date().getTime());
    if (h === "ENTREGADO" || h === "ENTREGADO?") return normalizarEntregadoSolicitud_(data.entregado, "En Espera");
    if (h.indexOf("ENTREGA") !== -1) return data.fechaEntrega || "";
    if (h.indexOf("SOLICITUD") !== -1 || h === "FECHA") return data.fechaSolicitud || "";
    if (h.indexOf("CORREO") !== -1 || h.indexOf("CONFIRMACI") !== -1) return data.correoConfirmacion || "";
    if (h.indexOf("USUARIO") !== -1) return data.usuario || "";
    if (h.indexOf("ENTIDAD") !== -1) return data.entidad || "";
    if (h.indexOf("MOTIVO") !== -1) return data.motivo || "";
    if (h.indexOf("LUGAR") !== -1) return data.lugar || "";
    if (h.indexOf("SEDE") !== -1) return sedeInferida;
    if (h.indexOf("PRODUCTO") !== -1) return data.producto || "";
    if (h.indexOf("CANTIDAD APROBAD") !== -1 || h.indexOf("CANT. APROBAD") !== -1) return cantAprobVal;
    if (h.indexOf("CANTIDAD") !== -1) return cantidadNum;
    if (h.indexOf("SEMANA") !== -1) return data.semana || "";
    if (h.indexOf("ESTADO") !== -1) return data.estado || "Pendiente Aprobación";
    if (h.indexOf("OBSERVACI") !== -1) return data.estado || data.observacion || "Pendiente Aprobación";
    if (h.indexOf("CARTA") !== -1 || h.indexOf("FOTO") !== -1) return data.fotoCarta || "";
    if (h.indexOf("NOTIFICAD") !== -1) return data.notificado || "Registrada";
    return "";
  }

  var fila = [];
  for (var c = 0; c < headers.length; c++) {
    fila.push(valorParaHeader(headers[c]));
  }
  sheet.appendRow(fila);
}

/**
 * Escribe una fila en la hoja Obsequio Visitantes:
 * Id | Fecha Solicitud | Código | Nombre | Sede | Producto | Cantidad | Motivo | Nombre Visitante | Cantidad Acompañantes | Empresa | Semana | Fecha Entrega | Hora Entrega | Observación | Estado | Entregado | Notificado
 */
function escribirObsequioVisitante(sheet, data) {
  var headers = sheet.getLastRow() > 0 ? sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0] : [];
  var headersDefault = [
    "Id", "Fecha Solicitud", "Código", "Nombre", "Sede",
    "Producto", "Cantidad", "Motivo", "Nombre Visitante", "Cantidad Acompañantes", "Empresa", "Semana", "Fecha Entrega", "Hora Entrega", "Observación", "Estado", "Entregado", "Notificado"
  ];
  if (!headers.length || !headers[0]) {
    headers = headersDefault;
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight("bold").setBackground("#0a2958").setFontColor("#ffffff");
  } else {
    var tieneColEmpresa = false;
    var tieneColAcomp = false;
    var idxVisitanteCol = -1;
    var tieneColHora = false;
    var idxFechaEntregaCol = -1;
    for (var hc = 0; hc < headers.length; hc++) {
      var hUpper = String(headers[hc] || "").toUpperCase();
      if (hUpper.indexOf("EMPRESA") !== -1) tieneColEmpresa = true;
      if (hUpper.indexOf("ACOMPAÑANT") !== -1 || hUpper.indexOf("ACOMPANANT") !== -1) tieneColAcomp = true;
      if (hUpper.indexOf("VISITANTE") !== -1) idxVisitanteCol = hc;
      if (hUpper.indexOf("HORA") !== -1) tieneColHora = true;
      if (hUpper.indexOf("ENTREGA") !== -1 && hUpper.indexOf("HORA") === -1) idxFechaEntregaCol = hc;
    }
    if (!tieneColAcomp) {
      if (idxVisitanteCol >= 0) {
        sheet.insertColumnAfter(idxVisitanteCol + 1);
        sheet.getRange(1, idxVisitanteCol + 2)
          .setValue("Cantidad Acompañantes")
          .setFontWeight("bold")
          .setBackground("#0a2958")
          .setFontColor("#ffffff");
        headers.splice(idxVisitanteCol + 1, 0, "Cantidad Acompañantes");
        if (idxFechaEntregaCol > idxVisitanteCol) idxFechaEntregaCol += 1;
        idxVisitanteCol += 1;
      } else {
        sheet.getRange(1, headers.length + 1)
          .setValue("Cantidad Acompañantes")
          .setFontWeight("bold")
          .setBackground("#0a2958")
          .setFontColor("#ffffff");
        headers.push("Cantidad Acompañantes");
      }
    }
    if (!tieneColEmpresa) {
      if (idxVisitanteCol >= 0) {
        sheet.insertColumnAfter(idxVisitanteCol + 1);
        sheet.getRange(1, idxVisitanteCol + 2)
          .setValue("Empresa")
          .setFontWeight("bold")
          .setBackground("#0a2958")
          .setFontColor("#ffffff");
        headers.splice(idxVisitanteCol + 1, 0, "Empresa");
        if (idxFechaEntregaCol > idxVisitanteCol) idxFechaEntregaCol += 1;
      } else {
        sheet.getRange(1, headers.length + 1)
          .setValue("Empresa")
          .setFontWeight("bold")
          .setBackground("#0a2958")
          .setFontColor("#ffffff");
        headers.push("Empresa");
      }
    }
    if (!tieneColHora) {
      if (idxFechaEntregaCol >= 0) {
        sheet.insertColumnAfter(idxFechaEntregaCol + 1);
        sheet.getRange(1, idxFechaEntregaCol + 2)
          .setValue("Hora Entrega")
          .setFontWeight("bold")
          .setBackground("#0a2958")
          .setFontColor("#ffffff");
        headers.splice(idxFechaEntregaCol + 1, 0, "Hora Entrega");
      } else {
        sheet.getRange(1, headers.length + 1)
          .setValue("Hora Entrega")
          .setFontWeight("bold")
          .setBackground("#0a2958")
          .setFontColor("#ffffff");
        headers.push("Hora Entrega");
      }
    }
    headers = asegurarColumnaEstadoAntesDeNotificado_(sheet, headers);
    headers = asegurarColumnaEntregadoDespuesDeEstado_(sheet, headers);
  }

  var cantidadNum = Number(data.cantidad);
  if (!cantidadNum || isNaN(cantidadNum)) cantidadNum = 1;
  var cantAcompNum = Math.max(0, Math.floor(Number(data.cantidadAcompanantes) || 0));

  function valorParaHeader(headerRaw) {
    var h = String(headerRaw || "").toUpperCase().replace(/\\s+/g, " ").trim();
    if (h === "ID" || h === "ID.") return data.id || ("OV-" + new Date().getTime());
    if (h === "ENTREGADO" || h === "ENTREGADO?") return normalizarEntregadoSolicitud_(data.entregado, "En Espera");
    if (h.indexOf("HORA") !== -1) return data.horaEntrega || "";
    if (h === "FECHA ENTREGA" || (h.indexOf("ENTREGA") !== -1 && h.indexOf("HORA") === -1)) return data.fechaEntrega || "";
    if (h.indexOf("SOLICITUD") !== -1 || h === "FECHA") return data.fechaSolicitud || "";
    if (h.indexOf("CÓDIGO") !== -1 || h.indexOf("CODIGO") !== -1) return data.codigo || "";
    if (h.indexOf("ACOMPAÑANT") !== -1 || h.indexOf("ACOMPANANT") !== -1) return cantAcompNum;
    if (h.indexOf("EMPRESA") !== -1) return data.empresa || "";
    if (h.indexOf("VISITANTE") !== -1) return data.nombreVisitante || "";
    if (h.indexOf("NOMBRE") !== -1) return data.nombre || "";
    if (h.indexOf("SEDE") !== -1) return data.sede || "";
    if (h.indexOf("PRODUCTO") !== -1) return data.producto || "";
    if (h.indexOf("CANTIDAD") !== -1) return cantidadNum;
    if (h.indexOf("MOTIVO") !== -1) return data.motivo || "Visitante";
    if (h.indexOf("SEMANA") !== -1) return data.semana || "";
    if (h.indexOf("OBSERVACI") !== -1) return data.observacion || "";
    if (h.indexOf("ESTADO") !== -1) return data.estado || "Pendiente Aprobación";
    if (h.indexOf("NOTIFICAD") !== -1) return data.notificado || "Registrada";
    return "";
  }

  var fila = [];
  for (var c = 0; c < headers.length; c++) {
    fila.push(valorParaHeader(headers[c]));
  }
  sheet.appendRow(fila);
}

function parsearListaPermiso(raw) {
  var txt = String(raw || "").trim();
  if (!txt) return [];
  var partes = txt.split("|");
  var out = [];
  for (var i = 0; i < partes.length; i++) {
    var v = String(partes[i] || "").trim();
    if (v) out.push(v);
  }
  return out;
}

function leerPermisosFormularios(ss) {
  var sheet = buscarHojaPorNombre(ss, ["Permisos Formularios", "Permisos"]);
  if (!sheet || sheet.getLastRow() < 2) return null;

  var data = sheet.getDataRange().getValues();
  if (!data || data.length < 2) return null;

  var headers = data[0] || [];
  var idxForm = indiceColumnaEstricto(headers, ["FORMULARIO"]);
  var idxTodos = indiceColumnaEstricto(headers, ["TODOS"]);
  var idxCargos = indiceColumnaExactoOPista(headers, ["CARGOS"], ["CARGOS"]);
  var idxPalabras = indiceColumnaEstricto(headers, ["PALABRAS", "CLAVE"]);
  var idxCodigos = indiceColumnaExactoOPista(headers, ["CÓDIGOS", "CODIGOS"], ["CÓDIGO", "CODIGO"]);
  var idxExcluidos = indiceColumnaEstricto(headers, ["EXCLUIDO"]);

  if (idxForm < 0) idxForm = 0;
  if (idxTodos < 0) idxTodos = 2;
  if (idxCargos < 0) idxCargos = 3;
  if (idxPalabras < 0) idxPalabras = 4;
  if (idxCodigos < 0) idxCodigos = 5;
  if (idxExcluidos < 0) idxExcluidos = 6;

  var mapa = {};
  var count = 0;
  for (var r = 1; r < data.length; r++) {
    var row = data[r];
    var formKey = String(row[idxForm] || "").trim();
    if (!formKey) continue;
    var rawTodos = String(row[idxTodos] || "").trim().toUpperCase();
    var todos = rawTodos === "SI" || rawTodos === "SÍ" || rawTodos === "TRUE" || rawTodos === "1";
    mapa[formKey] = {
      todos: todos,
      cargos: parsearListaPermiso(row[idxCargos]),
      palabrasClaveCargo: parsearListaPermiso(row[idxPalabras]),
      codigos: parsearListaPermiso(row[idxCodigos]),
      codigosExcluidos: parsearListaPermiso(row[idxExcluidos])
    };
    count++;
  }
  return count > 0 ? mapa : null;
}

function guardarPermisosFormularios(ss, permisosObj, actualizadoPor) {
  var sheet = buscarHojaPorNombre(ss, ["Permisos Formularios", "Permisos"]) || ss.insertSheet("Permisos Formularios");
  var etiquetas = {
    "formulario": "Solicitud Ramo",
    "especiales-personal": "Solicitud Especial",
    "int-ext": "Solicitud Empresa",
    "obsequio-visitantes": "Obsequio Visitantes",
    "solicitud-comunidad": "Solicitud Comunidad",
    "solicitudes": "Resumen Solicitud",
    "consolidado": "Consolidado",
    "__administradores__": "Administradores del Sistema"
  };
  var keys = [
    "formulario",
    "especiales-personal",
    "int-ext",
    "obsequio-visitantes",
    "solicitud-comunidad",
    "solicitudes",
    "consolidado",
    "__administradores__"
  ];

  sheet.clearContents();
  var headers = ["Formulario", "Etiqueta", "Todos", "Cargos", "Palabras Clave Cargo", "Códigos", "Códigos Excluidos", "Actualizado"];
  var rows = [headers];
  var stamp = new Date().toISOString().slice(0, 16).replace("T", " ") + (actualizadoPor ? (" (" + actualizadoPor + ")") : "");

  for (var i = 0; i < keys.length; i++) {
    var k = keys[i];
    var defaultRegla = (k === "__administradores__") ? { todos: true } : {};
    var regra = (permisosObj && permisosObj[k]) ? permisosObj[k] : defaultRegla;
    rows.push([
      k,
      etiquetas[k] || k,
      regra.todos ? "SI" : "NO",
      Array.isArray(regra.cargos) ? regra.cargos.join(" | ") : "",
      Array.isArray(regra.palabrasClaveCargo) ? regra.palabrasClaveCargo.join(" | ") : "",
      Array.isArray(regra.codigos) ? regra.codigos.join(" | ") : "",
      Array.isArray(regra.codigosExcluidos) ? regra.codigosExcluidos.join(" | ") : "",
      stamp
    ]);
  }

  sheet.getRange(1, 1, rows.length, headers.length).setValues(rows);
  sheet.getRange(1, 1, 1, headers.length).setFontWeight("bold").setBackground("#0a2958").setFontColor("#ffffff");
  SpreadsheetApp.flush();
  return leerPermisosFormularios(ss);
}

function normalizarTextoCorreoKey_(raw) {
  var s = String(raw || "").toUpperCase().trim();
  try {
    s = s.normalize("NFD").replace(/[\\u0300-\\u036f]/g, "");
  } catch (e) {}
  return s.replace(/\\s+/g, " ").trim();
}

function obtenerGruposToProductoCorreo_(producto) {
  var norm = normalizarTextoCorreoKey_(producto);
  if (!norm) return [];
  var grupos = [];
  function add(g) {
    if (grupos.indexOf(g) === -1) grupos.push(g);
  }
  if (norm.indexOf("ALSTROEMERIA") !== -1) add("alstroemeria");
  if (norm.indexOf("CLAVEL") !== -1) add("clavel");
  // Para Gypso, notificar (Para / TO) solo a Destinatarios (Sede MG)
  if (norm.indexOf("ROSA") !== -1 || norm.indexOf("BOUQUET") !== -1 || norm.indexOf("GYPSO") !== -1) {
    add("rosa-bouquet-gypso");
  }
  return grupos;
}

function obtenerGruposCcProductoCorreo_(producto) {
  var norm = normalizarTextoCorreoKey_(producto);
  if (!norm) return [];
  var grupos = [];
  function add(g) {
    if (grupos.indexOf(g) === -1) grupos.push(g);
  }
  if (norm.indexOf("ALSTROEMERIA") !== -1) add("alstroemeria");
  if (norm.indexOf("CLAVEL") !== -1) add("clavel");
  if (norm.indexOf("ROSA") !== -1 || norm.indexOf("BOUQUET") !== -1) add("rosa-bouquet-gypso");
  if (norm.indexOf("GYPSO") !== -1) {
    // Gypso reporta copia a Gerencia de las dos sedes: HA y MG
    add("alstroemeria");
    add("rosa-bouquet-gypso");
  }
  return grupos;
}

function obtenerGruposProductoCorreo_(producto) {
  return obtenerGruposToProductoCorreo_(producto);
}

function obtenerGrupoProductoCorreo_(producto) {
  var grupos = obtenerGruposToProductoCorreo_(producto);
  return grupos.length > 0 ? grupos[0] : "";
}

function parseListaCorreosSheet_(raw) {
  return parsearCorreosDestino(raw || "").validos.map(function (c) { return c.toLowerCase(); });
}

function leerCorreosAutorizados(ss) {
  var sheet = buscarHojaPorNombre(ss, ["Correos Autorizados"]);
  if (!sheet || sheet.getLastRow() < 2) return null;

  var data = sheet.getDataRange().getValues();
  if (!data || data.length < 2) return null;

  var headers = data[0] || [];
  var idxForm = indiceColumnaEstricto(headers, ["FORMULARIO"]);
  var idxAlstro = indiceColumnaExactoOPista(headers, ["ALSTROEMERIA / GYPSO (HA)", "ALSTROEMERIA"], ["ALSTROEMERIA"]);
  var idxClavel = indiceColumnaExactoOPista(headers, ["CLAVEL (SC)", "CLAVEL"], ["CLAVEL"]);
  var idxRosa = indiceColumnaExactoOPista(headers, ["ROSA / BOUQUET / GYPSO (MG)", "ROSA / BOUQUET / GYPSO", "ROSA"], ["ROSA", "BOUQUET"]);
  var idxCcHa = indiceColumnaExactoOPista(headers, ["CC GERENCIA HA", "GERENCIA HA"], ["GERENCIA HA"]);
  var idxCcSc = indiceColumnaExactoOPista(headers, ["CC GERENCIA SC", "GERENCIA SC"], ["GERENCIA SC"]);
  var idxCcMg = indiceColumnaExactoOPista(headers, ["CC GERENCIA MG", "GERENCIA MG"], ["GERENCIA MG"]);
  var idxCopiaLegacy = indiceColumnaExactoOPista(headers, ["COPIA GERENCIA (CC)", "COPIA GERENCIA"], ["COPIA GERENCIA"]);
  var idxCorreos = indiceColumnaExactoOPista(headers, ["CORREOS (GENERAL)", "CORREOS"], ["CORREOS (GENERAL)", "CORREOS"]);
  var idxSoloFijos = indiceColumnaEstricto(headers, ["FIJO", "SOLO FIJOS"]);

  var tienePorProductoCols = (idxAlstro >= 0 || idxClavel >= 0 || idxRosa >= 0);
  var tieneCopiaPorProdCols = (idxCcHa >= 0 || idxCcSc >= 0 || idxCcMg >= 0);
  if (idxForm < 0) idxForm = 0;
  if (!tienePorProductoCols && idxCorreos < 0) idxCorreos = 2;
  if (idxSoloFijos < 0) idxSoloFijos = tieneCopiaPorProdCols ? 9 : (tienePorProductoCols ? 7 : 3);

  var mapa = {};
  var count = 0;
  for (var r = 1; r < data.length; r++) {
    var row = data[r];
    var formKey = String(row[idxForm] || "").trim();
    if (!formKey) continue;
    var rawSolo = String(row[idxSoloFijos] || "").trim().toUpperCase();
    var soloFijos = rawSolo !== "NO" && rawSolo !== "FALSE" && rawSolo !== "0";
    var correos = idxCorreos >= 0 ? parseListaCorreosSheet_(row[idxCorreos]) : [];
    var copiaLegacy = idxCopiaLegacy >= 0 ? parseListaCorreosSheet_(row[idxCopiaLegacy]) : [];
    var porProducto = tienePorProductoCols
      ? {
          "alstroemeria": idxAlstro >= 0 ? parseListaCorreosSheet_(row[idxAlstro]) : [],
          "clavel": idxClavel >= 0 ? parseListaCorreosSheet_(row[idxClavel]) : [],
          "rosa-bouquet-gypso": idxRosa >= 0 ? parseListaCorreosSheet_(row[idxRosa]) : []
        }
      : {
          "alstroemeria": correos.slice(),
          "clavel": correos.slice(),
          "rosa-bouquet-gypso": correos.slice()
        };

    var copiaGerenciaPorProducto = tieneCopiaPorProdCols
      ? {
          "alstroemeria": idxCcHa >= 0 ? parseListaCorreosSheet_(row[idxCcHa]) : [],
          "clavel": idxCcSc >= 0 ? parseListaCorreosSheet_(row[idxCcSc]) : [],
          "rosa-bouquet-gypso": idxCcMg >= 0 ? parseListaCorreosSheet_(row[idxCcMg]) : []
        }
      : {
          "alstroemeria": copiaLegacy.slice(),
          "clavel": copiaLegacy.slice(),
          "rosa-bouquet-gypso": copiaLegacy.slice()
        };

    var copiaGerencia = tieneCopiaPorProdCols
      ? parseListaCorreosSheet_(
          copiaGerenciaPorProducto["alstroemeria"]
            .concat(copiaGerenciaPorProducto["clavel"])
            .concat(copiaGerenciaPorProducto["rosa-bouquet-gypso"])
            .join(", ")
        )
      : copiaLegacy;

    mapa[formKey] = {
      correos: correos,
      porProducto: porProducto,
      copiaGerenciaPorProducto: copiaGerenciaPorProducto,
      copiaGerencia: copiaGerencia,
      soloFijos: soloFijos
    };
    count++;
  }
  return count > 0 ? mapa : null;
}

function guardarCorreosAutorizados(ss, correosObj, actualizadoPor) {
  var sheet = buscarHojaPorNombre(ss, ["Correos Autorizados"]) || ss.insertSheet("Correos Autorizados");
  var etiquetas = {
    "especiales-personal": "Solicitud Especial",
    "int-ext": "Solicitud Empresa",
    "obsequio-visitantes": "Obsequio Visitantes",
    "solicitud-comunidad": "Solicitud Comunidad"
  };
  var keys = [
    "especiales-personal",
    "int-ext",
    "obsequio-visitantes",
    "solicitud-comunidad"
  ];

  sheet.clearContents();
  var headers = [
    "Formulario",
    "Etiqueta",
    "Alstroemeria / Gypso (HA)",
    "Clavel (SC)",
    "Rosa / Bouquet / Gypso (MG)",
    "CC Gerencia HA",
    "CC Gerencia SC",
    "CC Gerencia MG",
    "Correos (General)",
    "Solo Fijos",
    "Actualizado"
  ];
  var rows = [headers];
  var stamp = new Date().toISOString().slice(0, 16).replace("T", " ") + (actualizadoPor ? (" (" + actualizadoPor + ")") : "");

  for (var i = 0; i < keys.length; i++) {
    var k = keys[i];
    var cfg = (correosObj && correosObj[k]) ? correosObj[k] : {};
    var porProd = (cfg.porProducto && typeof cfg.porProducto === "object") ? cfg.porProducto : {};
    var ccPorProd = (cfg.copiaGerenciaPorProducto && typeof cfg.copiaGerenciaPorProducto === "object") ? cfg.copiaGerenciaPorProducto : {};
    var listaGeneral = Array.isArray(cfg.correos) ? cfg.correos : [];
    var listaAlstro = Array.isArray(porProd["alstroemeria"]) ? porProd["alstroemeria"] : listaGeneral;
    var listaClavel = Array.isArray(porProd["clavel"]) ? porProd["clavel"] : listaGeneral;
    var listaRosa = Array.isArray(porProd["rosa-bouquet-gypso"]) ? porProd["rosa-bouquet-gypso"] : listaGeneral;
    var listaCopiaLegacy = Array.isArray(cfg.copiaGerencia) ? cfg.copiaGerencia : [];
    var listaCcHa = Array.isArray(ccPorProd["alstroemeria"]) ? ccPorProd["alstroemeria"] : listaCopiaLegacy;
    var listaCcSc = Array.isArray(ccPorProd["clavel"]) ? ccPorProd["clavel"] : listaCopiaLegacy;
    var listaCcMg = Array.isArray(ccPorProd["rosa-bouquet-gypso"]) ? ccPorProd["rosa-bouquet-gypso"] : listaCopiaLegacy;
    rows.push([
      k,
      etiquetas[k] || k,
      listaAlstro.join(", "),
      listaClavel.join(", "),
      listaRosa.join(", "),
      listaCcHa.join(", "),
      listaCcSc.join(", "),
      listaCcMg.join(", "),
      listaGeneral.join(", "),
      cfg.soloFijos === false ? "NO" : "SI",
      stamp
    ]);
  }

  sheet.getRange(1, 1, rows.length, headers.length).setValues(rows);
  sheet.getRange(1, 1, 1, headers.length).setFontWeight("bold").setBackground("#0a2958").setFontColor("#ffffff");
  SpreadsheetApp.flush();
  return leerCorreosAutorizados(ss);
}

function resolverCorreosProductoDestino_(ss, formKey, producto, destinoParam, ccParam) {
  var fallbackTo = String(destinoParam || "").trim();
  var fallbackCc = String(ccParam || "").trim();
  try {
    var mapa = leerCorreosAutorizados(ss);
    var cfg = mapa && mapa[formKey] ? mapa[formKey] : null;
    var gruposTo = obtenerGruposToProductoCorreo_(producto);
    var gruposCc = obtenerGruposCcProductoCorreo_(producto);
    var fijosProd = [];
    if (cfg && cfg.porProducto && gruposTo.length > 0) {
      for (var gi = 0; gi < gruposTo.length; gi++) {
        var listaGrupoTo = cfg.porProducto[gruposTo[gi]];
        if (Array.isArray(listaGrupoTo)) {
          fijosProd = fijosProd.concat(listaGrupoTo);
        }
      }
      fijosProd = parsearCorreosDestino(fijosProd.join(", ")).validos;
    } else if (cfg && Array.isArray(cfg.correos)) {
      fijosProd = cfg.correos;
    }

    var toRes = "";
    if (cfg && cfg.soloFijos && fijosProd.length > 0) {
      toRes = fijosProd.join(", ");
    } else if (fallbackTo) {
      toRes = fallbackTo;
    } else if (fijosProd.length > 0) {
      toRes = fijosProd.join(", ");
    }

    var toParsed = parsearCorreosDestino(toRes);
    var ccProdList = [];
    if (cfg && cfg.copiaGerenciaPorProducto && gruposCc.length > 0) {
      for (var ci = 0; ci < gruposCc.length; ci++) {
        var listaGrupoCc = cfg.copiaGerenciaPorProducto[gruposCc[ci]];
        if (Array.isArray(listaGrupoCc)) {
          ccProdList = ccProdList.concat(listaGrupoCc);
        }
      }
      ccProdList = parsearCorreosDestino(ccProdList.join(", ")).validos;
    } else if (cfg && Array.isArray(cfg.copiaGerencia) && cfg.copiaGerencia.length > 0) {
      ccProdList = cfg.copiaGerencia;
    }

    var ccSource = fallbackCc || (ccProdList.length > 0 ? ccProdList.join(", ") : "");
    var ccRes = filtrarCcSinDuplicados_(ccSource, toParsed.validos);
    return {
      to: toParsed.texto || toRes,
      cc: ccRes.texto
    };
  } catch (e) {}
  var toFb = parsearCorreosDestino(fallbackTo);
  var ccFb = filtrarCcSinDuplicados_(fallbackCc, toFb.validos);
  return {
    to: toFb.texto || fallbackTo,
    cc: ccFb.texto
  };
}

function resolverCorreoAutorizadoDestino_(ss, formKey, destinoParam, producto) {
  var res = resolverCorreosProductoDestino_(ss, formKey, producto || "", destinoParam || "", "");
  return res.to;
}

function resolverCcRespuestaEstado_(ss, formKey, producto, ccParam) {
  var resProd = resolverCorreosProductoDestino_(ss, formKey, producto || "", "", "");
  var combinados = [];
  if (resProd.to) combinados.push(resProd.to);
  if (resProd.cc) combinados.push(resProd.cc);
  if (combinados.length > 0) {
    return parsearCorreosDestino(combinados.join(", ")).texto;
  }
  return parsearCorreosDestino(ccParam || "").texto;
}

function normalizarProductoBloqueoTemp_(raw) {
  var t = String(raw || "").toUpperCase()
    .replace(/[ÁÀÄ]/g, "A").replace(/[ÉÈË]/g, "E").replace(/[ÍÌÏ]/g, "I").replace(/[ÓÒÖ]/g, "O").replace(/[ÚÙÜ]/g, "U")
    .trim();
  if (t.indexOf("CLAVEL") !== -1) return "Clavel";
  if (t.indexOf("ALSTROEMERIA") !== -1) return "Alstroemeria";
  if (t.indexOf("GYPSO") !== -1) return "Gypso";
  if (t.indexOf("ROSA") !== -1 || t.indexOf("BOUQUET") !== -1) return "Rosa";
  return "";
}

function formatearFechaISOBloqueo_(val) {
  if (!val) return "";
  if (Object.prototype.toString.call(val) === "[object Date]" && !isNaN(val.getTime())) {
    try {
      return Utilities.formatDate(val, "America/Bogota", "yyyy-MM-dd");
    } catch (e) {
      return val.toISOString().slice(0, 10);
    }
  }
  var s = String(val).trim();
  if (/^\\d{4}-\\d{2}-\\d{2}$/.test(s)) return s;
  var iso = s.match(/^(\\d{4})[\\/-](\\d{1,2})[\\/-](\\d{1,2})/);
  if (iso) {
    return iso[1] + "-" + ("0" + iso[2]).slice(-2) + "-" + ("0" + iso[3]).slice(-2);
  }
  return "";
}

function leerBloqueosTemporada(ss) {
  var sheet = buscarHojaPorNombre(ss, ["Bloqueos Temporada", "Bloqueos de Temporada", "Temporadas"]);
  if (!sheet) return [];
  var values = sheet.getDataRange().getValues();
  if (!values || values.length < 2) return [];
  var headers = values[0].map(function(h) { return String(h || "").toLowerCase().trim(); });
  var idxId = headers.indexOf("id");
  var idxProd = headers.indexOf("producto");
  var idxIni = headers.indexOf("fecha inicio");
  var idxFin = headers.indexOf("fecha fin");
  var idxMot = headers.indexOf("motivo");
  var idxAct = headers.indexOf("activo");
  var idxActEn = headers.indexOf("actualizado");

  if (idxProd === -1) idxProd = 1;
  if (idxIni === -1) idxIni = 2;
  if (idxFin === -1) idxFin = 3;
  if (idxMot === -1) idxMot = 5;
  if (idxAct === -1) idxAct = 6;

  var lista = [];
  for (var i = 1; i < values.length; i++) {
    var row = values[i];
    var prod = normalizarProductoBloqueoTemp_(row[idxProd]);
    var fIni = formatearFechaISOBloqueo_(row[idxIni]);
    var fFin = formatearFechaISOBloqueo_(row[idxFin]);
    var mot = String(row[idxMot] || "").trim();
    if (!prod || !fIni || !fFin || !mot) continue;
    var actRaw = idxAct >= 0 ? String(row[idxAct] || "").trim().toUpperCase() : "SI";
    var esActivo = actRaw !== "NO" && actRaw !== "FALSE" && actRaw !== "INACTIVO" && actRaw !== "0";
    var idVal = idxId >= 0 ? String(row[idxId] || "").trim() : "";
    if (!idVal) idVal = "BLK-SHEET-" + i;
    lista.push({
      id: idVal,
      producto: prod,
      fechaInicio: fIni,
      fechaFin: fFin,
      motivo: mot,
      activo: esActivo,
      actualizadoEn: idxActEn >= 0 ? String(row[idxActEn] || "").trim() : ""
    });
  }
  return lista;
}

function guardarBloqueosTemporada(ss, bloqueosArr, actualizadoPor) {
  var sheet = buscarHojaPorNombre(ss, ["Bloqueos Temporada", "Bloqueos de Temporada", "Temporadas"]) || ss.insertSheet("Bloqueos Temporada");
  sheet.clearContents();
  var headers = [
    "Id",
    "Producto",
    "Fecha Inicio",
    "Fecha Fin",
    "Rango",
    "Motivo",
    "Activo",
    "Actualizado"
  ];
  var rows = [headers];
  var stamp = new Date().toISOString().slice(0, 16).replace("T", " ") + (actualizadoPor ? (" (" + actualizadoPor + ")") : "");
  var lista = Array.isArray(bloqueosArr) ? bloqueosArr : [];

  for (var i = 0; i < lista.length; i++) {
    var b = lista[i] || {};
    var prod = normalizarProductoBloqueoTemp_(b.producto);
    var fIni = formatearFechaISOBloqueo_(b.fechaInicio);
    var fFin = formatearFechaISOBloqueo_(b.fechaFin);
    var mot = String(b.motivo || "").trim();
    if (!prod || !fIni || !fFin || !mot) continue;
    rows.push([
      String(b.id || ("BLK-" + (i + 1))).trim(),
      prod,
      fIni,
      fFin,
      fIni + " a " + fFin,
      mot,
      b.activo === false ? "NO" : "SI",
      stamp
    ]);
  }

  if (rows.length > 1) {
    sheet.getRange(2, 3, rows.length - 1, 2).setNumberFormat("@");
  }
  sheet.getRange(1, 1, rows.length, headers.length).setValues(rows);
  sheet.getRange(1, 1, 1, headers.length).setFontWeight("bold").setBackground("#0a2958").setFontColor("#ffffff");
  SpreadsheetApp.flush();
  return leerBloqueosTemporada(ss);
}

function doPost(e) {
  try {
    var ss = getSpreadsheet();
    if (!ss) return responder({ status: "error", message: "No se pudo abrir la hoja" });
    var raw = e && e.postData ? e.postData.contents : "";
    var data = {};
    try { data = JSON.parse(raw); } catch (pe) { data = (e && e.parameter) ? e.parameter : {}; }

    if (data.action === "ping" || data.action === "listar") {
      var workers = leerTrabajadores(ss);
      var hojaIntExtPing = buscarHojaPorNombre(ss, ["Especiales Empresa", "Solicitud Empresa"]);
      var hojaEpPing = buscarHojaPorNombre(ss, ["Especiales Personal", "Solicitud Especial"]);
      var hojaScPing = buscarHojaPorNombre(ss, ["Solicitud Comunidad"]);
      var hojaOvPing = buscarHojaPorNombre(ss, ["Obsequio Visitantes", "Obsequio Visitante"]);
      return responder({
        status: "success",
        message: data.action === "ping" ? "Ping recibido" : "Listado",
        spreadsheetName: ss.getName(),
        totalWorkers: workers.length,
        workers: workers,
        solicitudes: leerSolicitudes(ss),
        solicitudesIntExt: leerSolicitudesIntExt(ss),
        solicitudesEspecialesPersonal: leerEspecialesPersonal(ss),
        solicitudesComunidad: leerSolicitudesComunidad(ss),
        solicitudesObsequioVisitantes: leerObsequioVisitantes(ss),
        permisosFormularios: leerPermisosFormularios(ss),
        correosAutorizados: leerCorreosAutorizados(ss),
        bloqueosTemporada: leerBloqueosTemporada(ss),
        supportsIntExt: true,
        supportsIntExtEstado: true,
        supportsEspecialesPersonal: true,
        supportsEspecialesPersonalEstado: true,
        supportsSolicitudComunidad: true,
        supportsSolicitudComunidadEstado: true,
        supportsObsequioVisitantes: true,
        supportsObsequioVisitantesEstado: true,
        supportsPermisosFormularios: true,
        supportsAdminPermisosConfig: true,
        supportsCorreosAutorizados: true,
        supportsBloqueosTemporada: true,
        supportsCorreosPorProducto: true,
        supportsCopiaGerenciaPorProducto: true,
        supportsEmailNotification: true,
        supportsCantidadAprobadaEstado: true,
        supportsEntregadoConsolidado: true,
        supportsReclamoRamo: true,
        intExtSheetName: hojaIntExtPing ? hojaIntExtPing.getName() : "Solicitud Empresa",
        especialesPersonalSheetName: hojaEpPing ? hojaEpPing.getName() : "Solicitud Especial",
        solicitudComunidadSheetName: hojaScPing ? hojaScPing.getName() : "Solicitud Comunidad",
        obsequioVisitantesSheetName: hojaOvPing ? hojaOvPing.getName() : "Obsequio Visitantes"
      });
    }

    if (data.action === "guardar_permisos_formularios") {
      var guardadosPermisos = guardarPermisosFormularios(ss, data.permisos || {}, data.actualizadoPor || "");
      return responder({
        status: "success",
        message: "Permisos de formularios guardados en Google Drive",
        permisosFormularios: guardadosPermisos,
        supportsPermisosFormularios: true,
        supportsAdminPermisosConfig: true
      });
    }

    if (data.action === "guardar_correos_autorizados") {
      var guardadosCorreos = guardarCorreosAutorizados(ss, data.correosAutorizados || {}, data.actualizadoPor || "");
      return responder({
        status: "success",
        message: "Correos autorizados guardados en Google Drive",
        correosAutorizados: guardadosCorreos,
        supportsCorreosAutorizados: true,
        supportsCorreosPorProducto: true,
        supportsCopiaGerenciaPorProducto: true
      });
    }

    if (data.action === "guardar_bloqueos_temporada") {
      var guardadosBloqueos = guardarBloqueosTemporada(ss, data.bloqueos || [], data.actualizadoPor || "");
      return responder({
        status: "success",
        message: "Bloqueos de temporada guardados en Google Drive",
        bloqueosTemporada: guardadosBloqueos,
        supportsBloqueosTemporada: true
      });
    }

    if (data.action === "sincronizar_maestro" || data.action === "agregar_trabajador_maestro") {
      var listaMaestro = (data.workers && data.workers.length) ? data.workers : (data.worker ? [data.worker] : []);
      var actualizadosMaestro = sincronizarMaestroHoja(ss, listaMaestro);
      return responder({
        status: "success",
        syncedMaestro: true,
        message: "Maestro sincronizado en Google Drive (" + actualizadosMaestro.length + " trabajadores)",
        workers: actualizadosMaestro
      });
    }

    if (data.action === "subir_foto_carta") {
      return responder(subirFotoCartaDrive(ss, data.base64, data.mimeType, data.fileName, data.folderName || ""));
    }

    if (data.action === "notificar_int_ext") {
      var itemsCorreo = (data.items && data.items.length) ? data.items : [data];
      var prodIe = itemsCorreo[0] ? (itemsCorreo[0].producto || "") : (data.producto || "");
      var destinoParamIe = data.correoDestino || data.correo || (itemsCorreo[0] ? (itemsCorreo[0].notificado || itemsCorreo[0].estado) : "");
      var destIe = resolverCorreosProductoDestino_(ss, "int-ext", prodIe, destinoParamIe, data.cc || "");
      var resMail = enviarCorreoNotificacionIntExt(
        ss,
        destIe.to,
        itemsCorreo,
        destIe.cc
      );
      return responder({
        status: "success",
        emailSent: !!resMail.emailSent,
        to: resMail.to || destIe.to || "",
        cc: resMail.cc || destIe.cc || "",
        senderEmail: resMail.senderEmail || "",
        quotaRemaining: resMail.quotaRemaining,
        emailError: resMail.emailError || "",
        message: resMail.emailError || (resMail.emailSent ? "Correo enviado" : ""),
        supportsEmailNotification: true
      });
    }

    if (data.action === "notificar_obsequio_visitantes") {
      var itemsCorreoOv = (data.items && data.items.length) ? data.items : [data];
      var prodOv = itemsCorreoOv[0] ? (itemsCorreoOv[0].producto || "") : (data.producto || "");
      var destinoParamOv = data.correoDestino || data.correo || (itemsCorreoOv[0] ? (itemsCorreoOv[0].notificado || itemsCorreoOv[0].estado) : "");
      var destOv = resolverCorreosProductoDestino_(ss, "obsequio-visitantes", prodOv, destinoParamOv, data.cc || "");
      var resMailOv = enviarCorreoNotificacionObsequioVisitantes(ss, destOv.to, itemsCorreoOv, destOv.cc);
      return responder({
        status: "success",
        emailSent: !!resMailOv.emailSent,
        to: resMailOv.to || destOv.to || "",
        cc: resMailOv.cc || destOv.cc || "",
        senderEmail: resMailOv.senderEmail || "",
        quotaRemaining: resMailOv.quotaRemaining,
        emailError: resMailOv.emailError || "",
        message: resMailOv.emailError || (resMailOv.emailSent ? "Correo enviado" : ""),
        supportsEmailNotification: true,
        supportsObsequioVisitantes: true
      });
    }

    if (data.action === "notificar_especial_personal") {
      var itemsCorreoEp = (data.items && data.items.length) ? data.items : [data];
      var prodEp = itemsCorreoEp[0] ? (itemsCorreoEp[0].producto || "") : (data.producto || "");
      var destEp = resolverCorreosProductoDestino_(
        ss,
        "especiales-personal",
        prodEp,
        data.correoDestino || data.correo || "",
        data.cc || ""
      );
      var destinoCorreoEp = destEp.to || "angela.garcia@mg-consultores.com";
      var correoConfEp = data.correoConfirmacion || (itemsCorreoEp[0] ? itemsCorreoEp[0].correoConfirmacion : "");
      var resMailEp = enviarCorreoNotificacionEspecialPersonal(
        ss,
        destinoCorreoEp,
        itemsCorreoEp,
        data.fotoCartaBase64 || "",
        data.fotoCartaMime || "image/jpeg",
        data.fotoCartaNombre || "",
        correoConfEp,
        destEp.cc
      );
      return responder({
        status: "success",
        emailSent: !!resMailEp.emailSent,
        to: resMailEp.to || destinoCorreoEp || "",
        cc: resMailEp.cc || destEp.cc || "",
        senderEmail: resMailEp.senderEmail || "",
        quotaRemaining: resMailEp.quotaRemaining,
        emailError: resMailEp.emailError || "",
        message: resMailEp.emailError || (resMailEp.emailSent ? "Correo enviado" : ""),
        supportsEmailNotification: true,
        supportsEspecialesPersonal: true
      });
    }

    if (data.action === "notificar_solicitud_comunidad") {
      var itemsCorreoSc = (data.items && data.items.length) ? data.items : [data];
      var prodSc = itemsCorreoSc[0] ? (itemsCorreoSc[0].producto || "") : (data.producto || "");
      var destinoParamSc = data.correoDestino || data.correo || (itemsCorreoSc[0] ? (itemsCorreoSc[0].notificado || itemsCorreoSc[0].estado) : "");
      var destSc = resolverCorreosProductoDestino_(ss, "solicitud-comunidad", prodSc, destinoParamSc, data.cc || "");
      var resMailSc = enviarCorreoNotificacionSolicitudComunidad(
        ss,
        destSc.to,
        itemsCorreoSc,
        data.fotoCartaBase64 || "",
        data.fotoCartaMime || "image/jpeg",
        data.fotoCartaNombre || "",
        destSc.cc
      );
      return responder({
        status: "success",
        emailSent: !!resMailSc.emailSent,
        to: resMailSc.to || destSc.to || "",
        cc: resMailSc.cc || destSc.cc || "",
        senderEmail: resMailSc.senderEmail || "",
        quotaRemaining: resMailSc.quotaRemaining,
        emailError: resMailSc.emailError || "",
        message: resMailSc.emailError || (resMailSc.emailSent ? "Correo enviado" : ""),
        supportsEmailNotification: true,
        supportsSolicitudComunidad: true
      });
    }

    if (data.action === "registrar_obsequio_visitantes" || data.hoja === "Obsequio Visitantes" || data.hoja === "Obsequio Visitante") {
      var sheetOv = buscarHojaPorNombre(ss, ["Obsequio Visitantes", "Obsequio Visitante"]) || ss.insertSheet("Obsequio Visitantes");
      escribirObsequioVisitante(sheetOv, data);
      return responder({
        status: "success",
        message: "Solicitud registrada en " + sheetOv.getName(),
        id: data.id,
        solicitudesObsequioVisitantes: leerObsequioVisitantes(ss),
        supportsObsequioVisitantes: true,
        supportsEmailNotification: true,
        obsequioVisitantesSheetName: sheetOv.getName()
      });
    }

    if (data.action === "registrar_solicitud_comunidad" || data.hoja === "Solicitud Comunidad") {
      var sheetSc = buscarHojaPorNombre(ss, ["Solicitud Comunidad"]) || ss.insertSheet("Solicitud Comunidad");
      escribirSolicitudComunidad(sheetSc, data);
      return responder({
        status: "success",
        message: "Solicitud registrada en " + sheetSc.getName(),
        id: data.id,
        solicitudesComunidad: leerSolicitudesComunidad(ss),
        supportsSolicitudComunidad: true,
        supportsEmailNotification: true,
        solicitudComunidadSheetName: sheetSc.getName()
      });
    }

    if (data.action === "registrar_especial_personal" || data.hoja === "Especiales Personal" || data.hoja === "Solicitud Especial") {
      var sheetEp = buscarHojaPorNombre(ss, ["Especiales Personal", "Solicitud Especial"]) || ss.insertSheet("Solicitud Especial");
      data.notificado = resolverCorreoAutorizadoDestino_(ss, "especiales-personal", data.notificado || "", data.producto || "") || data.notificado;
      escribirEspecialPersonal(sheetEp, data);
      return responder({
        status: "success",
        message: "Solicitud registrada en " + sheetEp.getName(),
        id: data.id,
        solicitudesEspecialesPersonal: leerEspecialesPersonal(ss),
        supportsEspecialesPersonal: true,
        supportsEspecialesPersonalEstado: true,
        supportsEmailNotification: true,
        especialesPersonalSheetName: sheetEp.getName()
      });
    }

    if (data.action === "actualizar_estado_especial_personal") {
      var resEstadoEp = actualizarEstadoEspecialPersonal(ss, data.id, data.estado, data.cantidadAprobada, data.entregado);
      var listaActualizadaEp = leerEspecialesPersonal(ss);
      var emailResultEp = null;
      var estadoFinalEp = String(resEstadoEp.estado || data.estado || "").trim();
      if (resEstadoEp.updated && data.estado && data.notificarCorreo && (estadoFinalEp === "Aprobado" || estadoFinalEp === "No Aprobado")) {
        var itemEpUpdated = buscarItemPorId_(listaActualizadaEp, data.id) || {
          id: data.id,
          estado: estadoFinalEp,
          cantidadAprobada: resEstadoEp.cantidadAprobada
        };
        var ccEpAuto = resolverCcRespuestaEstado_(ss, "especiales-personal", itemEpUpdated.producto || "", data.cc || "");
        var replyEpAuto = data.replyTo || (ccEpAuto ? ccEpAuto.split(",")[0].trim() : "");
        var resMailEpAuto = enviarCorreoRespuestaEstadoSolicitud(ss, "Solicitud Especial", itemEpUpdated, ccEpAuto, replyEpAuto);
        emailResultEp = {
          requested: true,
          sent: !!resMailEpAuto.emailSent,
          to: resMailEpAuto.to || String(itemEpUpdated.correoConfirmacion || ""),
          senderEmail: resMailEpAuto.senderEmail || "",
          error: resMailEpAuto.emailError || ""
        };
      }
      return responder({
        status: "success",
        updated: !!resEstadoEp.updated,
        id: resEstadoEp.id || data.id,
        estado: resEstadoEp.estado || data.estado,
        entregado: resEstadoEp.entregado || data.entregado,
        cantidadAprobada: resEstadoEp.cantidadAprobada,
        message: resEstadoEp.updated ? "Estado actualizado" : (resEstadoEp.message || "Registro no encontrado"),
        solicitudesEspecialesPersonal: listaActualizadaEp,
        emailResult: emailResultEp,
        supportsEspecialesPersonal: true,
        supportsEspecialesPersonalEstado: true,
        supportsCantidadAprobadaEstado: true,
        supportsEntregadoConsolidado: true
      });
    }

    if (data.action === "notificar_respuesta_especial_personal") {
      var itemRespEp = data.item || data;
      var ccResueltoEp = resolverCcRespuestaEstado_(ss, "especiales-personal", itemRespEp.producto || "", data.cc || "");
      var replyToResueltoEp = data.replyTo || (ccResueltoEp ? ccResueltoEp.split(",")[0].trim() : "");
      var resMailResp = enviarCorreoRespuestaEstadoSolicitud(ss, "Solicitud Especial", itemRespEp, ccResueltoEp, replyToResueltoEp);
      return responder({
        status: "success",
        emailSent: !!resMailResp.emailSent,
        to: resMailResp.to || "",
        senderEmail: resMailResp.senderEmail || "",
        emailError: resMailResp.emailError || "",
        message: resMailResp.emailError || (resMailResp.emailSent ? "Respuesta enviada" : ""),
        supportsEspecialesPersonalEstado: true,
        supportsCantidadAprobadaEstado: true,
        supportsEntregadoConsolidado: true
      });
    }

    if (data.action === "actualizar_estado_int_ext") {
      var resEstadoIe = actualizarEstadoSolicitudGeneral(ss, ["Especiales Empresa", "Solicitud Empresa"], data.id, data.estado, "Solicitud Empresa", data.cantidadAprobada, true, data.entregado);
      var listaActualizadaIe = leerSolicitudesIntExt(ss);
      var emailResultIe = null;
      var estadoFinalIe = String(resEstadoIe.estado || data.estado || "").trim();
      if (resEstadoIe.updated && data.estado && data.notificarCorreo && (estadoFinalIe === "Aprobado" || estadoFinalIe === "No Aprobado")) {
        var itemIeUpdated = buscarItemPorId_(listaActualizadaIe, data.id) || {
          id: data.id,
          estado: estadoFinalIe,
          cantidadAprobada: resEstadoIe.cantidadAprobada
        };
        var ccIeAuto = resolverCcRespuestaEstado_(ss, "int-ext", itemIeUpdated.producto || "", data.cc || "");
        var replyIeAuto = data.replyTo || (ccIeAuto ? ccIeAuto.split(",")[0].trim() : "");
        var resMailIeAuto = enviarCorreoRespuestaEstadoSolicitud(ss, "Solicitud Empresa", itemIeUpdated, ccIeAuto, replyIeAuto);
        emailResultIe = {
          requested: true,
          sent: !!resMailIeAuto.emailSent,
          to: resMailIeAuto.to || String(itemIeUpdated.correoConfirmacion || ""),
          senderEmail: resMailIeAuto.senderEmail || "",
          error: resMailIeAuto.emailError || ""
        };
      }
      return responder({
        status: "success",
        updated: !!resEstadoIe.updated,
        id: resEstadoIe.id || data.id,
        estado: resEstadoIe.estado || data.estado,
        entregado: resEstadoIe.entregado || data.entregado,
        cantidadAprobada: resEstadoIe.cantidadAprobada,
        message: resEstadoIe.updated ? "Estado actualizado" : (resEstadoIe.message || "Registro no encontrado"),
        solicitudesIntExt: listaActualizadaIe,
        emailResult: emailResultIe,
        supportsIntExt: true,
        supportsIntExtEstado: true,
        supportsCantidadAprobadaEstado: true,
        supportsEntregadoConsolidado: true
      });
    }

    if (data.action === "notificar_respuesta_int_ext") {
      var itemRespIe = data.item || data;
      var ccResueltoIe = resolverCcRespuestaEstado_(ss, "int-ext", itemRespIe.producto || "", data.cc || "");
      var replyToResueltoIe = data.replyTo || (ccResueltoIe ? ccResueltoIe.split(",")[0].trim() : "");
      var resMailRespIe = enviarCorreoRespuestaEstadoSolicitud(ss, "Solicitud Empresa", itemRespIe, ccResueltoIe, replyToResueltoIe);
      return responder({
        status: "success",
        emailSent: !!resMailRespIe.emailSent,
        to: resMailRespIe.to || "",
        senderEmail: resMailRespIe.senderEmail || "",
        emailError: resMailRespIe.emailError || "",
        message: resMailRespIe.emailError || (resMailRespIe.emailSent ? "Respuesta enviada" : ""),
        supportsIntExtEstado: true,
        supportsCantidadAprobadaEstado: true,
        supportsEntregadoConsolidado: true
      });
    }

    if (data.action === "actualizar_estado_obsequio_visitantes") {
      var resEstadoOv = actualizarEstadoSolicitudGeneral(ss, ["Obsequio Visitantes", "Obsequio Visitante"], data.id, data.estado, "Obsequio Visitantes", undefined, false, data.entregado);
      return responder({
        status: "success",
        updated: !!resEstadoOv.updated,
        id: resEstadoOv.id || data.id,
        estado: resEstadoOv.estado || data.estado,
        entregado: resEstadoOv.entregado || data.entregado,
        message: resEstadoOv.updated ? "Estado actualizado" : (resEstadoOv.message || "Registro no encontrado"),
        solicitudesObsequioVisitantes: leerObsequioVisitantes(ss),
        supportsObsequioVisitantes: true,
        supportsObsequioVisitantesEstado: true,
        supportsEntregadoConsolidado: true
      });
    }

    if (data.action === "actualizar_estado_solicitud_comunidad") {
      var resEstadoSc = actualizarEstadoSolicitudGeneral(ss, ["Solicitud Comunidad", "Solicitudes Comunidad"], data.id, data.estado, "Solicitud Comunidad", data.cantidadAprobada, true, data.entregado);
      var listaActualizadaSc = leerSolicitudesComunidad(ss);
      var emailResultSc = null;
      var estadoFinalSc = String(resEstadoSc.estado || data.estado || "").trim();
      if (resEstadoSc.updated && data.estado && data.notificarCorreo && (estadoFinalSc === "Aprobado" || estadoFinalSc === "No Aprobado")) {
        var itemScUpdated = buscarItemPorId_(listaActualizadaSc, data.id) || {
          id: data.id,
          estado: estadoFinalSc,
          cantidadAprobada: resEstadoSc.cantidadAprobada
        };
        var ccScAuto = resolverCcRespuestaEstado_(ss, "solicitud-comunidad", itemScUpdated.producto || "", data.cc || "");
        var replyScAuto = data.replyTo || (ccScAuto ? ccScAuto.split(",")[0].trim() : "");
        var resMailScAuto = enviarCorreoRespuestaEstadoSolicitud(ss, "Solicitud Comunidad", itemScUpdated, ccScAuto, replyScAuto);
        emailResultSc = {
          requested: true,
          sent: !!resMailScAuto.emailSent,
          to: resMailScAuto.to || String(itemScUpdated.correoConfirmacion || ""),
          senderEmail: resMailScAuto.senderEmail || "",
          error: resMailScAuto.emailError || ""
        };
      }
      return responder({
        status: "success",
        updated: !!resEstadoSc.updated,
        id: resEstadoSc.id || data.id,
        estado: resEstadoSc.estado || data.estado,
        entregado: resEstadoSc.entregado || data.entregado,
        cantidadAprobada: resEstadoSc.cantidadAprobada,
        message: resEstadoSc.updated ? "Estado actualizado" : (resEstadoSc.message || "Registro no encontrado"),
        solicitudesComunidad: listaActualizadaSc,
        emailResult: emailResultSc,
        supportsSolicitudComunidad: true,
        supportsSolicitudComunidadEstado: true,
        supportsCantidadAprobadaEstado: true,
        supportsEntregadoConsolidado: true
      });
    }

    if (data.action === "notificar_respuesta_solicitud_comunidad") {
      var itemRespSc = data.item || data;
      var ccResueltoSc = resolverCcRespuestaEstado_(ss, "solicitud-comunidad", itemRespSc.producto || "", data.cc || "");
      var replyToResueltoSc = data.replyTo || (ccResueltoSc ? ccResueltoSc.split(",")[0].trim() : "");
      var resMailRespSc = enviarCorreoRespuestaEstadoSolicitud(ss, "Solicitud Comunidad", itemRespSc, ccResueltoSc, replyToResueltoSc);
      return responder({
        status: "success",
        emailSent: !!resMailRespSc.emailSent,
        to: resMailRespSc.to || "",
        senderEmail: resMailRespSc.senderEmail || "",
        emailError: resMailRespSc.emailError || "",
        message: resMailRespSc.emailError || (resMailRespSc.emailSent ? "Respuesta enviada" : ""),
        supportsSolicitudComunidadEstado: true,
        supportsCantidadAprobadaEstado: true
      });
    }

    if (data.action === "registrar_int_ext" || data.hoja === "Especiales Empresa" || data.hoja === "Solicitud Empresa") {
      var sheetIntExt = buscarHojaPorNombre(ss, ["Especiales Empresa", "Solicitud Empresa"]) || ss.insertSheet("Solicitud Empresa");
      escribirSolicitudIntExt(sheetIntExt, data);
      return responder({
        status: "success",
        message: "Solicitud registrada en " + sheetIntExt.getName(),
        id: data.id,
        solicitudesIntExt: leerSolicitudesIntExt(ss),
        supportsIntExt: true,
        supportsIntExtEstado: true,
        supportsEmailNotification: true,
        intExtSheetName: sheetIntExt.getName()
      });
    }

    if (data.action === "actualizar_reclamo_ramo") {
      var resReclamo = actualizarReclamoRamoSolicitud(ss, data.id, data.reclamoRamo || data.estado);
      return responder({
        status: "success",
        updated: !!resReclamo.updated,
        id: resReclamo.id || data.id,
        reclamoRamo: resReclamo.reclamoRamo || "Si",
        message: resReclamo.updated ? "Reclamo Ramo actualizado" : (resReclamo.message || "Registro no encontrado"),
        solicitudes: leerSolicitudes(ss),
        supportsReclamoRamo: true
      });
    }

    var sheet = ss.getSheetByName("Solicitudes");
    if (!sheet) sheet = ss.insertSheet("Solicitudes");
    escribirSolicitud(sheet, data);
    return responder({
      status: "success",
      message: "Solicitud registrada en Solicitudes",
      id: data.id,
      cantidad: Number(data.cantidad) || 1,
      fechaEntrega: data.fechaEntrega || "",
      reclamoRamo: String(data.reclamoRamo || data.estado || "").trim().toUpperCase() === "NO" ? "No" : "Si",
      solicitudes: leerSolicitudes(ss),
      supportsReclamoRamo: true
    });
  } catch (err) {
    return responder({ status: "error", message: String(err) });
  }
}
`;

  const copiarCodigo = () => {
    navigator.clipboard.writeText(codigoAppsScript);
    setCopiadoCodigo(true);
    setTimeout(() => setCopiadoCodigo(false), 2500);
  };

  const handleGuardar = async (e: React.FormEvent) => {
    e.preventDefault();
    setGuardando(true);
    try {
      await onGuardarConfig(webhookUrl, spreadsheetUrl);
      onClose();
    } finally {
      setGuardando(false);
    }
  };

  const handleTest = async () => {
    setProbando(true);
    setResultadoPrueba(null);
    try {
      await onGuardarConfig(webhookUrl, spreadsheetUrl);
      const res = await onProbarConexion(webhookUrl);
      if (res.success) {
        setResultadoPrueba({
          success: true,
          mensaje: res.response || '¡Conexión automática exitosa! Google Drive respondió y se sincronizó correctamente.',
        });
      } else {
        setResultadoPrueba({
          success: false,
          mensaje: res.error || 'No se recibió respuesta exitosa de Apps Script.',
        });
      }
    } catch (err: any) {
      setResultadoPrueba({ success: false, mensaje: err.message || 'Error al conectar' });
    } finally {
      setProbando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-slate-200 my-8 animate-in fade-in zoom-in duration-200">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#0a2958] text-white flex items-center justify-center shadow-xs">
              <Cloud className="w-5 h-5 text-white" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-[#0a2958]">
                Conexión Automática con su Hoja de Google Drive
              </h3>
              <p className="text-xs text-slate-500 font-medium">
                "Solicitud Flor Obsequio" • Sin pedir correo ni contraseñas a los trabajadores
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 text-lg leading-none cursor-pointer"
          >
            ✕
          </button>
        </div>

        {/* ALERTA: PASO CLAVE QUE FALTABA */}
        <div className="p-3.5 bg-amber-50 rounded-xl border border-amber-300 text-amber-950 text-xs mb-4 flex items-start gap-2.5">
          <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <h4 className="font-extrabold text-amber-950">
              ¿Por qué no sincronizaba al pegar el script?
            </h4>
            <p className="mt-1 leading-relaxed text-amber-900">
              En Google Apps Script, después de pegar o modificar el código, es <strong>obligatorio crear una "Nueva versión"</strong> al implementar. Si solo se pega el código, la URL continúa ejecutando la versión vieja.
            </p>
          </div>
        </div>

        {/* PASOS DE 1 MINUTO PARA SOLUCIONARLO */}
        <div className="bg-[#0a2958]/5 rounded-xl p-4 border border-[#0a2958]/20 space-y-2 mb-4 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-extrabold text-[#0a2958] flex items-center gap-1.5">
              <Check className="w-4 h-4 text-[#E60000]" />
              Siga estos 3 pasos rápidos en su hoja:
            </span>
            <button
              type="button"
              onClick={copiarCodigo}
              className="text-xs font-bold px-3 py-1 bg-[#0a2958] hover:bg-[#0d346e] text-white rounded-lg flex items-center gap-1 shadow-xs transition cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>{copiadoCodigo ? '¡Código Copiado!' : '1. Copiar Código Actualizado'}</span>
            </button>
          </div>

          <ol className="list-decimal list-inside space-y-1.5 text-slate-700 text-[11px] leading-relaxed pt-1">
            <li>
              En su hoja <strong>Solicitud Flor Obsequio</strong>, abra <strong>Extensiones &gt; Apps Script</strong>.
            </li>
            <li>
              Pegue este nuevo código (que ya tiene el ID exacto de su archivo y lee su columna <code>ID RH</code>). Haga clic en el disquete <strong>Guardar (💾)</strong>.
            </li>
            <li>
              <strong>Autorizar correos y Drive (obligatorio una sola vez):</strong> En la barra superior de Apps Script seleccione la función <code>autorizarEnvioCorreos</code>, haga clic en <strong>▶ Ejecutar</strong> y acepte <strong>Revisar permisos &gt; Configuración avanzada &gt; Permitir</strong>.
            </li>
            <li>
              Arriba a la derecha, haga clic en <strong>Implementar &gt; Administrar implementaciones &gt; Editar (✏️)</strong>.
            </li>
            <li>
              En el desplegable <strong>Versión</strong>, elija <strong className="text-[#0a2958]">Nueva versión</strong>, verifique que <em>Quién tiene acceso</em> diga <strong className="text-emerald-700">Cualquier persona</strong> y haga clic en <strong>Implementar</strong>.
            </li>
          </ol>
        </div>

        <form onSubmit={handleGuardar} className="space-y-4 text-xs">
          <div>
            <label className="block font-bold text-slate-800 mb-1">
              URL del Webhook de Apps Script (/exec)
            </label>
            <input
              type="url"
              value={webhookUrl}
              onChange={(e) => setWebhookUrl(e.target.value)}
              placeholder="https://script.google.com/macros/s/.../exec"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:border-[#0a2958] focus:ring-2 focus:ring-[#0a2958]/20 outline-hidden font-mono text-slate-800 font-medium"
            />
          </div>

          {/* Resultado de Prueba */}
          {resultadoPrueba && (
            <div
              className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
                resultadoPrueba.success
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800 font-bold'
                  : 'bg-rose-50 border-rose-200 text-rose-800 font-semibold'
              }`}
            >
              {resultadoPrueba.success ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-[#E60000] shrink-0" />
              )}
              <span>{resultadoPrueba.mensaje}</span>
            </div>
          )}

          <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-3">
            <button
              type="button"
              onClick={handleTest}
              disabled={probando || !webhookUrl}
              className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer shadow-xs disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${probando ? 'animate-spin' : ''}`} />
              <span>{probando ? 'Verificando...' : 'Probar Conexión con Google Drive'}</span>
            </button>

            <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 font-bold cursor-pointer text-xs"
              >
                Cerrar
              </button>
              <button
                type="submit"
                disabled={guardando}
                className="px-5 py-2.5 rounded-xl bg-[#0a2958] hover:bg-[#0d346e] text-white font-bold cursor-pointer text-xs shadow-xs"
              >
                {guardando ? 'Guardando...' : 'Guardar y Activar'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
