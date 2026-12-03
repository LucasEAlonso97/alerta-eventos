// Impacto en la zona: qué tanto se complica el barrio por un evento.
//
// Es un sistema de puntos con reglas simples y explicables. Cada regla que aplica
// suma puntos y deja un "motivo", que sirve para entender por qué un evento quedó
// en el nivel que quedó (y para ajustar las reglas si no estás de acuerdo).

import type { TipoEvento } from "./evento.js";
import { LUGARES } from "./lugares.js";
import { ZONA } from "../util/fechas.js";

export type Impacto = "bajo" | "medio" | "alto";

export type ResultadoImpacto = {
  nivel: Impacto;
  puntos: number;
  motivos: string[];
};

// Lo mínimo que hace falta saber de un evento para calcular su impacto
export type DatosImpacto = {
  tipo: TipoEvento;
  lugar: string;
  titulo: string;
  inicio: string;           // ISO
  horaConfirmada?: boolean;
};

// Umbrales: desde cuántos puntos es cada nivel
const UMBRAL_ALTO = 4;
const UMBRAL_MEDIO = 2;

// Equipos que llevan mucha gente (hinchada visitante grande, más operativo policial)
const RIVALES_CONVOCANTES = ["boca", "racing", "independiente", "san lorenzo", "river"];

export function calcularImpacto(e: DatosImpacto): ResultadoImpacto {
  const motivos: string[] = [];
  let puntos = 0;

  // 1. El lugar es lo que más pesa
  const lugar = LUGARES.find((l) => l.id === e.lugar);
  const base = lugar?.pesoBase ?? 1;
  puntos += base;
  motivos.push(`${lugar?.nombre ?? e.lugar} (+${base})`);

  // 2. El fútbol trae operativo policial, cortes de calle y trapitos
  if (e.tipo === "futbol") {
    puntos += 1;
    motivos.push("partido de fútbol (+1)");

    // 3. Rival convocante (el título es "Local vs Visitante")
    const visitante = e.titulo.toLowerCase().split(" vs ")[1] ?? "";
    if (RIVALES_CONVOCANTES.some((r) => visitante.includes(r))) {
      puntos += 1;
      motivos.push("rival convocante (+1)");
    }
  }

  // 4. Día de semana en hora pico: se suma al tránsito normal
  if (e.horaConfirmada !== false) {
    const inicio = new Date(e.inicio);
    const hora = Number(
      inicio.toLocaleString("en-US", { timeZone: ZONA, hour: "numeric", hourCycle: "h23" }),
    );
    const diaSemana = inicio.toLocaleString("en-US", { timeZone: ZONA, weekday: "short" });
    const esDiaHabil = !["Sat", "Sun"].includes(diaSemana);
    // La gente llega ~2 h antes: un evento a las 20 se cruza con la vuelta del trabajo
    if (esDiaHabil && hora >= 17 && hora <= 21) {
      puntos += 1;
      motivos.push("día de semana en hora pico (+1)");
    }
  }

  const nivel: Impacto = puntos >= UMBRAL_ALTO ? "alto" : puntos >= UMBRAL_MEDIO ? "medio" : "bajo";
  return { nivel, puntos, motivos };
}

export const EMOJI_IMPACTO: Record<Impacto, string> = {
  alto: "🔴",
  medio: "🟡",
  bajo: "🟢",
};

// TODO: partidos de la Selección en el Monumental (otra fuente).
// TODO: si hay dos eventos el mismo día en la zona, sumar puntos.
