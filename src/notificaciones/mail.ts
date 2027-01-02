// Arma el mail (texto, HTML y .ics) y lo envía por Gmail SMTP.

import nodemailer from "nodemailer";
import { EMOJI_IMPACTO } from "../dominio/impacto.js";
import { clave, type EventoGuardado } from "../estado/estado.js";
import type { Alerta } from "../monitoreo/salud.js";
import { urlDelSitio } from "../publicar/sitio.js";
import { fechaHoraDeEvento, formatearDia, formatearHora, horaDeEvento } from "../util/fechas.js";
import { HORAS_ANTES_COMPLICADO, horaDeSalida, renderIcs } from "./calendario.js";
import {
  type Anuncio,
  type ContenidoMail,
  cuandoEs,
  fechasCortas,
  nombreLugar,
  TEXTO_BAJA,
} from "./politica.js";

export type ConfigMail = {
  usuario: string; // tu cuenta de Gmail
  contrasena: string; // contraseña de aplicación (NO la de tu cuenta)
  destinos: string[];
  admin: string; // a quién le llegan las alertas técnicas (por defecto, tu Gmail)
};

export function leerConfigMail(env = process.env): ConfigMail | null {
  const usuario = env.GMAIL_USER?.trim();
  const contrasena = env.GMAIL_APP_PASSWORD?.replace(/\s/g, "");
  const destinos = (env.MAIL_DESTINO ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (!usuario || !contrasena || destinos.length === 0) return null;
  return { usuario, contrasena, destinos, admin: env.MAIL_ADMIN?.trim() || usuario };
}

// ---------- contenido ----------

function desdeCuando(e: EventoGuardado): string | null {
  if (e.horaConfirmada === false) return null;
  const inicio = new Date(e.inicio);
  return formatearHora(new Date(inicio.getTime() - HORAS_ANTES_COMPLICADO * 3600_000));
}

function lineaEvento(e: EventoGuardado, conDia: boolean): string {
  const cuando = conDia ? fechaHoraDeEvento(e) : horaDeEvento(e);
  return `${e.titulo} — ${cuando} — ${nombreLugar(e.lugar)}`;
}

// "Por qué: estadio enorme · operativo policial · 70% de lluvia"
function textoPorque(m: ContenidoMail, e: EventoGuardado): string | null {
  const etiquetas = m.porque[clave(e)] ?? [];
  return etiquetas.length > 0 ? `Por qué: ${etiquetas.join(" · ")}` : null;
}

function textoComplicado(_m: ContenidoMail, e: EventoGuardado): string {
  const desde = desdeCuando(e);
  // A la salida se complica de nuevo (a veces peor que a la entrada)
  const base = desde
    ? `La zona se complica desde las ${desde} y de nuevo a la salida, tipo ${formatearHora(horaDeSalida(e))}.`
    : "Todavía no confirmaron la hora: ojo durante la tarde y la noche.";
  return base;
}

const emoji = (m: ContenidoMail, e: EventoGuardado) => EMOJI_IMPACTO[m.impactos[clave(e)] ?? "bajo"];

// "U2 en Argentina — 23, 25, 27 y 29/3 — Estadio Monumental"
function lineaAnuncio(a: Anuncio): string {
  const una = a.fechas.length === 1 && a.fechas[0];
  const cuando = una ? fechaHoraDeEvento(una) : fechasCortas(a.fechas);
  return `${a.titulo} — ${cuando} — ${nombreLugar(a.lugar)}`;
}
function emojiAnuncio(m: ContenidoMail, a: Anuncio): string {
  const niveles = a.fechas.map((e) => m.impactos[clave(e)] ?? "bajo");
  return EMOJI_IMPACTO[niveles.includes("alto") ? "alto" : niveles.includes("medio") ? "medio" : "bajo"];
}

export function renderTexto(m: ContenidoMail): string {
  const partes: string[] = [];

  if (m.bajas.length > 0) {
    partes.push("❌ SUSPENDIDOS");
    for (const b of m.bajas) {
      partes.push(`• ${lineaEvento(b.evento, true)}`);
      partes.push(`  ${TEXTO_BAJA[b.motivo]}.`);
    }
    partes.push("");
  }

  if (m.cambios.length > 0) {
    partes.push("⚠️ CAMBIOS");
    for (const c of m.cambios) {
      partes.push(`• ${lineaEvento(c.evento, true)}`);
      partes.push(`  Antes: ${fechaHoraDeEvento(c.antes)} — ${nombreLugar(c.antes.lugar)}`);
    }
    partes.push("");
  }

  if (m.manana.length > 0) {
    partes.push(`🔴 ${cuandoEs(m.manana, m.hoy).toUpperCase()}`);
    for (const e of m.manana) {
      partes.push(`• ${lineaEvento(e, false)}`);
      partes.push(`  ${textoComplicado(m, e)}`);
      const porque = textoPorque(m, e);
      if (porque) partes.push(`  ${porque}`);
    }
    partes.push("");
  }

  if (m.anunciados.length > 0) {
    partes.push("🆕 RECIÉN ANUNCIADOS");
    for (const a of m.anunciados) partes.push(`${emojiAnuncio(m, a)} ${lineaAnuncio(a)}`);
    partes.push("");
  }

  if (m.semanaTranquila) {
    partes.push("😌 SEMANA TRANQUILA");
    partes.push("No hay partidos ni recitales cerca de casa en los próximos 7 días.");
    if (m.proximo) partes.push(`Lo próximo: ${lineaEvento(m.proximo, true)}`);
    partes.push("");
  }

  if (m.semana.length > 0) {
    partes.push("📅 ESTA SEMANA  (🔴 se complica mucho · 🟡 se nota · 🟢 tranquilo)");
    for (const e of m.semana) {
      partes.push(`${emoji(m, e)} ${lineaEvento(e, true)}`);
      const porque = m.impactos[clave(e)] !== "bajo" ? textoPorque(m, e) : null;
      if (porque) partes.push(`   ${porque}`);
    }
    partes.push("");
  }

  partes.push("—");
  partes.push("Aviso automático de eventos cerca de casa. ¿Cómo estuvo? Respondé este mail y me llega.");
  partes.push(`Todos los próximos eventos: ${urlDelSitio()}`);
  return partes.join("\n");
}

function esc(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);
}

export function renderHtml(m: ContenidoMail): string {
  const seccion = (titulo: string, color: string, filas: string[]) =>
    filas.length === 0
      ? ""
      : `<h2 style="font-size:18px;margin:24px 0 8px;color:${color}">${titulo}</h2>
         <table role="presentation" style="width:100%;border-collapse:collapse">${filas.join("")}</table>`;

  const fila = (principal: string, secundario: string, detalle = "", nota: string | null = null) =>
    `<tr><td style="padding:10px 12px;border-bottom:1px solid #eee">
       <div style="font-size:16px;font-weight:600">${principal}</div>
       <div style="font-size:14px;color:#555">${secundario}</div>
       ${detalle ? `<div style="font-size:14px;color:#b45309;margin-top:2px">${detalle}</div>` : ""}
       ${nota ? `<div style="font-size:13px;color:#777;margin-top:4px">${esc(nota)}</div>` : ""}
     </td></tr>`;

  const bajas = m.bajas.map((b) =>
    fila(
      `<s>${esc(b.evento.titulo)}</s>`,
      `${esc(fechaHoraDeEvento(b.evento))} — ${esc(nombreLugar(b.evento.lugar))}`,
      esc(`${TEXTO_BAJA[b.motivo]}.`),
    ),
  );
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
      esc(textoComplicado(m, e)),
      textoPorque(m, e),
    ),
  );
  const semana = m.semana.map((e) =>
    fila(
      `${emoji(m, e)} ${esc(e.titulo)}`,
      `${esc(fechaHoraDeEvento(e))} — ${esc(nombreLugar(e.lugar))}`,
      "",
      m.impactos[clave(e)] !== "bajo" ? textoPorque(m, e) : null,
    ),
  );

  return `<!doctype html><html><body style="margin:0;padding:16px;font-family:Arial,Helvetica,sans-serif;color:#222;max-width:560px">
${seccion("❌ Suspendidos", "#b91c1c", bajas)}
${seccion("⚠️ Cambios", "#b91c1c", cambios)}
${seccion(`🔴 ${cuandoEs(m.manana, m.hoy)}`, "#b91c1c", manana)}
${seccion("📅 Esta semana", "#1d4ed8", semana)}
${seccion(
  "🆕 Recién anunciados",
  "#7c3aed",
  m.anunciados.map((a) => {
    const [titulo, cuando, lugar] = lineaAnuncio(a).split(" — ");
    return fila(`${emojiAnuncio(m, a)} ${esc(titulo ?? "")}`, `${esc(cuando ?? "")} — ${esc(lugar ?? "")}`);
  }),
)}
${
  m.semanaTranquila
    ? `<h2 style="font-size:18px;margin:24px 0 8px;color:#15803d">😌 Semana tranquila</h2>
<p style="font-size:16px;margin:0 0 8px">No hay partidos ni recitales cerca de casa en los próximos 7 días.</p>${
        m.proximo
          ? `<p style="font-size:14px;color:#555;margin:0">Lo próximo: <b>${esc(m.proximo.titulo)}</b> — ${esc(fechaHoraDeEvento(m.proximo))} — ${esc(nombreLugar(m.proximo.lugar))}</p>`
          : ""
      }`
    : ""
}
${m.semana.length > 0 ? `<p style="font-size:13px;color:#555;margin-top:16px">🔴 se complica mucho · 🟡 se nota · 🟢 tranquilo</p>` : ""}
<p style="margin:28px 0 0"><a href="${esc(urlDelSitio())}" style="display:inline-block;background:#1d4ed8;color:#fff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 16px;border-radius:10px">Ver todos los próximos eventos →</a></p>
<p style="font-size:12px;color:#888;margin-top:20px">Aviso automático de eventos cerca de casa. ¿Cómo estuvo? Respondé este mail y me llega.${
    m.manana.length + m.cambios.length > 0 ? " Abrí el adjunto para agregarlos al calendario." : ""
  }</p>
</body></html>`;
}

// ---------- envío ----------

function transporte(config: ConfigMail) {
  return nodemailer.createTransport({
    service: "gmail",
    auth: { user: config.usuario, pass: config.contrasena },
  });
}

export async function enviarMail(m: ContenidoMail, config: ConfigMail, ahora: Date): Promise<void> {
  const paraCalendario = [...m.cambios.map((c) => c.evento), ...m.manana];
  await transporte(config).sendMail({
    from: `"Alerta Eventos" <${config.usuario}>`,
    to: config.destinos,
    // Si responden el mail ("estuvo terrible", "no fue para tanto"), te llega a vos
    replyTo: config.admin,
    subject: m.asunto,
    text: renderTexto(m),
    html: renderHtml(m),
    attachments:
      paraCalendario.length > 0
        ? [
            {
              filename: "eventos.ics",
              content: renderIcs(paraCalendario, ahora),
              contentType: "text/calendar; charset=utf-8; method=PUBLISH",
            },
          ]
        : [],
  });
}

export function textoAlerta(a: Alerta): { asunto: string; texto: string } {
  if (a.tipo === "recuperada") {
    return {
      asunto: `✅ alerta-eventos: la fuente ${a.fuente} volvió a funcionar`,
      texto: `La fuente ${a.fuente} se recuperó. No hace falta hacer nada.`,
    };
  }
  return {
    asunto: `🛠️ alerta-eventos: problema con la fuente ${a.fuente}`,
    texto: [
      `La fuente ${a.fuente} ${a.detalle}`,
      "",
      "El resto del sistema sigue andando, pero los avisos de esta fuente pueden faltar.",
      "Revisá el log del workflow en GitHub Actions. Si cambió el sitio, actualizá el",
      "fixture en tests/fixtures/ y ajustá el parser.",
    ].join("\n"),
  };
}

// Alertas técnicas: van solo al admin (vos), nunca a tu vieja
export async function enviarAlerta(a: Alerta, config: ConfigMail): Promise<void> {
  const { asunto, texto } = textoAlerta(a);
  await transporte(config).sendMail({
    from: `"Alerta Eventos" <${config.usuario}>`,
    to: config.admin,
    subject: asunto,
    text: texto,
  });
}
