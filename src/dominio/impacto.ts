// Impacto en la zona: qué tanto se complica el barrio por un evento.
//
// Es un sistema de puntos con reglas simples y explicables. Cada regla que aplica
// suma puntos y deja un "motivo", que sirve para entender por qué un evento quedó
// en el nivel que quedó (y para ajustar las reglas si no estás de acuerdo).

import type { TipoEvento } from "./evento.js";
import { LUGARES } from "./lugares.js";
import { diaLocal, ZONA } from "../util/fechas.js";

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

// Lo que se sabe del resto de los eventos (para reglas que dependen de otros)
export type ContextoImpacto = {
  otrosEventosMismoDia?: number; // otros eventos en la zona el mismo día
  probabilidadLluvia?: number;   // 0-100, del pronóstico de ese día
};

// Desde qué probabilidad de lluvia se considera que "llueve"
const UMBRAL_LLUVIA = 60;

export function calcularImpacto(e: DatosImpacto, contexto: ContextoImpacto = {}): ResultadoImpacto {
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

    // La Selección: operativo enorme aunque el estadio sea el mismo
    if (e.titulo.toLowerCase().startsWith("argentina vs")) {
      puntos += 1;
      motivos.push("partido de la Selección (+1)");
    }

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

  // 5. Dos eventos el mismo día en la zona se potencian (más gente, más cortes)
  if ((contexto.otrosEventosMismoDia ?? 0) > 0) {
    puntos += 1;
    motivos.push("otro evento el mismo día en la zona (+1)");
  }

  // 6. Lluvia: todos en auto, gente amontonada, más caos a la salida
  const lluvia = contexto.probabilidadLluvia;
  if (lluvia !== undefined && lluvia >= UMBRAL_LLUVIA) {
    puntos += 1;
    motivos.push(`pronóstico de lluvia ${lluvia}% (+1)`);
  }

  const nivel: Impacto = puntos >= UMBRAL_ALTO ? "alto" : puntos >= UMBRAL_MEDIO ? "medio" : "bajo";
  return { nivel, puntos, motivos };
}

export const EMOJI_IMPACTO: Record<Impacto, string> = {
  alto: "🔴",
  medio: "🟡",
  bajo: "🟢",
};


// Calcula el impacto de cada evento teniendo en cuenta los demás de la lista.
// Devuelve un mapa clave -> resultado.
export function calcularImpactos<T extends DatosImpacto>(
  eventos: T[],
  claveDe: (e: T) => string,
  clima: Map<string, number> = new Map(),
): Map<string, ResultadoImpacto> {
  const porDia = new Map<string, number>();
  const dia = (e: T) => diaLocal(new Date(e.inicio));
  for (const e of eventos) porDia.set(dia(e), (porDia.get(dia(e)) ?? 0) + 1);

  const res = new Map<string, ResultadoImpacto>();
  for (const e of eventos) {
    res.set(
      claveDe(e),
      calcularImpacto(e, {
        otrosEventosMismoDia: (porDia.get(dia(e)) ?? 1) - 1,
        probabilidadLluvia: clima.get(dia(e)),
      }),
    );
  }
  return res;
}
