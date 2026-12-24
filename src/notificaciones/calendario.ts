// Genera archivos de calendario (.ics), tanto para adjuntar al mail como para
// el calendario suscripto que se publica en GitHub Pages.

import type { Impacto } from "../dominio/impacto.js";
import { EMOJI_IMPACTO } from "../dominio/impacto.js";
import { clave, type EventoGuardado, estaProgramado } from "../estado/estado.js";
import { diaLocal, sumarDias } from "../util/fechas.js";
import { nombreLugar } from "./politica.js";

// Cuántas horas antes del evento estimamos que se complica la zona
export const HORAS_ANTES_COMPLICADO = 3;
// Duración estimada de cada tipo de evento, hasta que la gente empieza a salir
const DURACION_HORAS: Record<EventoGuardado["tipo"], number> = {
  futbol: 2, // 90 minutos + entretiempo + adicionales
  recital: 3, // soporte + show principal
  otro: 3,
};

// Hora aproximada de salida, redondeada a la media hora más cercana
export function horaDeSalida(e: Pick<EventoGuardado, "inicio" | "tipo">): Date {
  const media = 30 * 60_000;
  const fin = new Date(e.inicio).getTime() + DURACION_HORAS[e.tipo] * 3600_000;
  return new Date(Math.round(fin / media) * media);
}

function fechaIcs(d: Date): string {
  return d
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, ""); // 20261206T210000Z
}
function textoIcs(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/;/g, ";").replace(/,/g, "\\,").replace(/\n/g, "\\n");
}

// Las líneas de un .ics no deben superar 75 bytes: se cortan y siguen con un espacio
function plegar(linea: string): string {
  const bytes = new TextEncoder().encode(linea);
  if (bytes.length <= 75) return linea;
  const partes: string[] = [];
  let actual = "";
  for (const ch of linea) {
    if (new TextEncoder().encode(actual + ch).length > (partes.length === 0 ? 75 : 74)) {
      partes.push(actual);
      actual = "";
    }
    actual += ch;
  }
  partes.push(actual);
  return partes.join("\r\n ");
}

export type OpcionesCalendario = {
  nombre?: string; // para calendarios suscriptos
  impactos?: Record<string, Impacto>; // si viene, se agrega el emoji y la alarma solo para "alto"
};

export function renderIcs(eventos: EventoGuardado[], ahora: Date, opciones: OpcionesCalendario = {}): string {
  const lineas = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//alerta-eventos//ES",
    "METHOD:PUBLISH",
    "CALSCALE:GREGORIAN",
  ];
  if (opciones.nombre) {
    lineas.push(
      `X-WR-CALNAME:${textoIcs(opciones.nombre)}`,
      "X-WR-TIMEZONE:America/Argentina/Buenos_Aires",
      // Sugerencia a los clientes para que se actualicen seguido
      "REFRESH-INTERVAL;VALUE=DURATION:PT6H",
      "X-PUBLISHED-TTL:PT6H",
    );
  }

  for (const e of eventos) {
    const inicio = new Date(e.inicio);
    const nivel = opciones.impactos?.[clave(e)];
    const vigente = estaProgramado(e);
    const prefijo = !vigente ? "❌ " : nivel ? `${EMOJI_IMPACTO[nivel]} ` : "";
    // La alarma: siempre en el mail; en el calendario suscripto, solo para impacto alto
    const conAlarma = vigente && e.horaConfirmada !== false && (!opciones.impactos || nivel === "alto");

    lineas.push(
      "BEGIN:VEVENT",
      `UID:${clave(e)}@alerta-eventos`,
      `DTSTAMP:${fechaIcs(ahora)}`,
      `SUMMARY:${textoIcs(prefijo + e.titulo)}`,
      `LOCATION:${textoIcs(nombreLugar(e.lugar))}`,
      `STATUS:${vigente ? "CONFIRMED" : "CANCELLED"}`,
    );
    if (e.horaConfirmada === false) {
      // Sin hora: evento de día completo
      const dia = diaLocal(inicio);
      lineas.push(
        `DTSTART;VALUE=DATE:${dia.replace(/-/g, "")}`,
        `DTEND;VALUE=DATE:${sumarDias(dia, 1).replace(/-/g, "")}`,
        "DESCRIPTION:Hora a confirmar",
      );
    } else {
      lineas.push(`DTSTART:${fechaIcs(inicio)}`, `DTEND:${fechaIcs(horaDeSalida(e))}`);
    }
    if (conAlarma) {
      lineas.push(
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
  return `${lineas.map(plegar).join("\r\n")}\r\n`;
}
