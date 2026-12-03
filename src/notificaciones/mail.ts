// Arma el mail (texto, HTML y .ics) y lo envía por Gmail SMTP.

import nodemailer from "nodemailer";
import { clave, type EventoGuardado } from "../estado/estado.js";
import { calcularImpacto, EMOJI_IMPACTO } from "../dominio/impacto.js";
import { diaLocal, fechaHoraDeEvento, formatearDia, formatearHora, horaDeEvento, sumarDias } from "../util/fechas.js";
import { nombreLugar, type ContenidoMail } from "./politica.js";

// Cuántas horas antes del evento estimamos que se complica la zona
const HORAS_ANTES_COMPLICADO = 3;
// Duración estimada de un evento (para el calendario)
const DURACION_HORAS = 3;

export type ConfigMail = {
  usuario: string;      // tu cuenta de Gmail
  contrasena: string;   // contraseña de aplicación (NO la de tu cuenta)
  destinos: string[];
};

export function leerConfigMail(env = process.env): ConfigMail | null {
  const usuario = env.GMAIL_USER?.trim();
  const contrasena = env.GMAIL_APP_PASSWORD?.replace(/\s/g, "");
  const destinos = (env.MAIL_DESTINO ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (!usuario || !contrasena || destinos.length === 0) return null;
  return { usuario, contrasena, destinos };
}

// ---------- contenido ----------

function desdeCuando(e: EventoGuardado): string | null {
  if (e.horaConfirmada === false) return null;
  const inicio = new Date(e.inicio);
  const complicado = new Date(inicio.getTime() - HORAS_ANTES_COMPLICADO * 3600_000);
  return formatearHora(complicado);
}

function lineaEvento(e: EventoGuardado, conDia: boolean): string {
  const cuando = conDia ? fechaHoraDeEvento(e) : horaDeEvento(e);
  return `${e.titulo} — ${cuando} — ${nombreLugar(e.lugar)}`;
}

function textoComplicado(e: EventoGuardado): string {
  const desde = desdeCuando(e);
  return desde
    ? `La zona se complica desde las ${desde} aprox.`
    : "Todavía no confirmaron la hora: ojo durante la tarde y la noche.";
}

export function renderTexto(m: ContenidoMail): string {
  const partes: string[] = [];

  if (m.cambios.length > 0) {
    partes.push("⚠️ CAMBIOS");
    for (const c of m.cambios) {
      partes.push(`• ${lineaEvento(c.evento, true)}`);
      partes.push(`  Antes: ${fechaHoraDeEvento(c.antes)} — ${nombreLugar(c.antes.lugar)}`);
    }
    partes.push("");
  }

  if (m.manana.length > 0) {
    partes.push("🔴 MAÑANA");
    for (const e of m.manana) {
      partes.push(`• ${lineaEvento(e, false)}`);
      partes.push(`  ${textoComplicado(e)}`);
    }
    partes.push("");
  }

  if (m.semana.length > 0) {
    partes.push("📅 ESTA SEMANA  (🔴 se complica mucho · 🟡 se nota · 🟢 tranquilo)");
    for (const e of m.semana) partes.push(`${EMOJI_IMPACTO[calcularImpacto(e).nivel]} ${lineaEvento(e, true)}`);
    partes.push("");
  }

  partes.push("—");
  partes.push("Aviso automático de eventos cerca de casa.");
  return partes.join("\n");
}

function esc(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
}

export function renderHtml(m: ContenidoMail): string {
  const seccion = (titulo: string, color: string, filas: string[]) =>
    filas.length === 0
      ? ""
      : `<h2 style="font-size:18px;margin:24px 0 8px;color:${color}">${titulo}</h2>
         <table role="presentation" style="width:100%;border-collapse:collapse">${filas.join("")}</table>`;

  const fila = (principal: string, secundario: string, detalle = "") =>
    `<tr><td style="padding:10px 12px;border-bottom:1px solid #eee">
       <div style="font-size:16px;font-weight:600">${principal}</div>
       <div style="font-size:14px;color:#555">${secundario}</div>
       ${detalle ? `<div style="font-size:14px;color:#b45309;margin-top:2px">${detalle}</div>` : ""}
     </td></tr>`;

  const cambios = m.cambios.map((c) =>
    fila(
      esc(c.evento.titulo),
      `Ahora: <b>${esc(fechaHoraDeEvento(c.evento))}</b> — ${esc(nombreLugar(c.evento.lugar))}`,
      `Antes: ${esc(fechaHoraDeEvento(c.antes))} — ${esc(nombreLugar(c.antes.lugar))}`,
    ),
  );
  const manana = m.manana.map((e) =>
    fila(
      esc(e.titulo),
      `${esc(formatearDia(new Date(e.inicio)))}, <b>${esc(horaDeEvento(e))}</b> — ${esc(nombreLugar(e.lugar))}`,
      esc(textoComplicado(e)),
    ),
  );
  const semana = m.semana.map((e) =>
    fila(
      `${EMOJI_IMPACTO[calcularImpacto(e).nivel]} ${esc(e.titulo)}`,
      `${esc(fechaHoraDeEvento(e))} — ${esc(nombreLugar(e.lugar))}`,
    ),
  );

  return `<!doctype html><html><body style="margin:0;padding:16px;font-family:Arial,Helvetica,sans-serif;color:#222;max-width:560px">
${seccion("⚠️ Cambios", "#b91c1c", cambios)}
${seccion("🔴 Mañana", "#b91c1c", manana)}
${seccion("📅 Esta semana", "#1d4ed8", semana)}
${m.semana.length > 0 ? `<p style="font-size:13px;color:#555;margin-top:16px">🔴 se complica mucho · 🟡 se nota · 🟢 tranquilo</p>` : ""}
<p style="font-size:12px;color:#888;margin-top:32px">Aviso automático de eventos cerca de casa.${
    m.manana.length + m.cambios.length > 0 ? " Abrí el adjunto para agregarlos al calendario." : ""
  }</p>
</body></html>`;
}

// ---------- calendario (.ics) ----------

function fechaIcs(d: Date): string {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, ""); // 20261206T210000Z
}
function textoIcs(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
}

export function renderIcs(eventos: EventoGuardado[], ahora: Date): string | null {
  if (eventos.length === 0) return null;
  const lineas = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//alerta-eventos//ES", "METHOD:PUBLISH"];
  for (const e of eventos) {
    const inicio = new Date(e.inicio);
    lineas.push(
      "BEGIN:VEVENT",
      `UID:${clave(e)}@alerta-eventos`,
      `DTSTAMP:${fechaIcs(ahora)}`,
      `SUMMARY:${textoIcs(e.titulo)}`,
      `LOCATION:${textoIcs(nombreLugar(e.lugar))}`,
    );
    if (e.horaConfirmada === false) {
      // Sin hora: evento de día completo, sin alarma
      const dia = diaLocal(inicio).replace(/-/g, "");
      const siguiente = sumarDias(diaLocal(inicio), 1).replace(/-/g, "");
      lineas.push(`DTSTART;VALUE=DATE:${dia}`, `DTEND;VALUE=DATE:${siguiente}`);
    } else {
      lineas.push(
        `DTSTART:${fechaIcs(inicio)}`,
        `DTEND:${fechaIcs(new Date(inicio.getTime() + DURACION_HORAS * 3600_000))}`,
        "BEGIN:VALARM",
        `TRIGGER:-PT${HORAS_ANTES_COMPLICADO}H`,
        "ACTION:DISPLAY",
        `DESCRIPTION:${textoIcs(`Se complica la zona: ${e.titulo}`)}`,
        "END:VALARM",
      );
    }
    lineas.push("END:VEVENT");
  }
  lineas.push("END:VCALENDAR");
  return lineas.join("\r\n") + "\r\n";
}

// ---------- envío ----------

export async function enviarMail(m: ContenidoMail, config: ConfigMail, ahora: Date): Promise<void> {
  const transporte = nodemailer.createTransport({
    service: "gmail",
    auth: { user: config.usuario, pass: config.contrasena },
  });

  const ics = renderIcs([...m.cambios.map((c) => c.evento), ...m.manana], ahora);

  await transporte.sendMail({
    from: `"Alerta Eventos" <${config.usuario}>`,
    to: config.destinos,
    subject: m.asunto,
    text: renderTexto(m),
    html: renderHtml(m),
    attachments: ics
      ? [{ filename: "eventos.ics", content: ics, contentType: "text/calendar; charset=utf-8; method=PUBLISH" }]
      : [],
  });
}
