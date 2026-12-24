// Impacto en la zona: qué tanto se complica el barrio por un evento.
//
// Es un sistema de puntos con reglas simples y explicables. Cada regla que aplica
// suma puntos y deja un "motivo", que sirve para entender por qué un evento quedó
// en el nivel que quedó (y para ajustar las reglas si no estás de acuerdo).

import { diaLocal, sumarDias, ZONA } from "../util/fechas.js";
import type { TipoEvento } from "./evento.js";
import { LUGARES } from "./lugares.js";

export type Impacto = "bajo" | "medio" | "alto";

export type ResultadoImpacto = {
  nivel: Impacto;
  puntos: number;
  motivos: string[]; // técnicos, con los puntos: "rival convocante (+1)"
  etiquetas: string[]; // para tu señora madre: "rival con mucha hinchada"
};

// Lo mínimo que hace falta saber de un evento para calcular su impacto
export type DatosImpacto = {
  tipo: TipoEvento;
  lugar: string;
  titulo: string;
  inicio: string; // ISO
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
  probabilidadLluvia?: number; // 0-100, del pronóstico de ese día
  feriado?: "feriado" | "vispera"; // el día del evento es feriado, o el anterior a uno
};

// Datos externos que afectan el impacto: pronóstico y feriados
export type Entorno = {
  clima: Map<string, number>; // día -> probabilidad de lluvia
  feriados: Set<string>; // días "YYYY-MM-DD"
};
export const ENTORNO_VACIO: Entorno = { clima: new Map(), feriados: new Set() };

// Desde qué probabilidad de lluvia se considera que "llueve"
const UMBRAL_LLUVIA = 60;

export function calcularImpacto(e: DatosImpacto, contexto: ContextoImpacto = {}): ResultadoImpacto {
  const motivos: string[] = [];
  const etiquetas: string[] = [];
  let puntos = 0;
  const sumar = (n: number, motivo: string, etiqueta?: string) => {
    puntos += n;
    motivos.push(`${motivo} (+${n})`);
    if (etiqueta) etiquetas.push(etiqueta);
  };

  // 1. El lugar es lo que más pesa
  const lugar = LUGARES.find((l) => l.id === e.lugar);
  const base = lugar?.pesoBase ?? 1;
  sumar(
    base,
    lugar?.nombre ?? e.lugar,
    base >= 4 ? "estadio enorme" : base >= 2 ? "lugar grande" : undefined,
  );

  // 2. El fútbol trae operativo policial, cortes de calle y trapitos
  if (e.tipo === "futbol") {
    sumar(1, "partido de fútbol", "operativo policial");

    // La Selección: operativo enorme aunque el estadio sea el mismo
    if (e.titulo.toLowerCase().startsWith("argentina vs")) {
      sumar(1, "partido de la Selección", "juega la Selección");
    }

    // 3. Rival convocante (el título es "Local vs Visitante")
    const visitante = e.titulo.toLowerCase().split(" vs ")[1] ?? "";
    if (RIVALES_CONVOCANTES.some((r) => visitante.includes(r))) {
      sumar(1, "rival convocante", "rival con mucha hinchada");
    }
  }

  // 4. Día de semana en hora pico: se suma al tránsito normal
  if (e.horaConfirmada !== false) {
    const inicio = new Date(e.inicio);
    const hora = Number(
      inicio.toLocaleString("en-US", { timeZone: ZONA, hour: "numeric", hourCycle: "h23" }),
    );
    const diaSemana = inicio.toLocaleString("en-US", { timeZone: ZONA, weekday: "short" });
    // En un feriado no hay vuelta del trabajo
    const esDiaHabil = !["Sat", "Sun"].includes(diaSemana) && contexto.feriado !== "feriado";
    // La gente llega ~2 h antes: un evento a las 20 se cruza con la vuelta del trabajo
    if (esDiaHabil && hora >= 17 && hora <= 21) {
      sumar(1, "día de semana en hora pico", "hora pico");
    }
  }

  // 5. Dos eventos el mismo día en la zona se potencian (más gente, más cortes)
  if ((contexto.otrosEventosMismoDia ?? 0) > 0) {
    sumar(1, "otro evento el mismo día en la zona", "otro evento el mismo día");
  }

  // 6. Lluvia: todos en auto, gente amontonada, más caos a la salida
  const lluvia = contexto.probabilidadLluvia;
  if (lluvia !== undefined && lluvia >= UMBRAL_LLUVIA) {
    sumar(1, `pronóstico de lluvia ${lluvia}%`, `${lluvia}% de lluvia`);
  }

  // 7. Feriado o víspera: más gente con tiempo libre y que viene de lejos
  if (contexto.feriado) {
    sumar(
      1,
      contexto.feriado === "feriado" ? "feriado" : "víspera de feriado",
      contexto.feriado === "feriado" ? "feriado" : "víspera de feriado",
    );
  }

  const nivel: Impacto = puntos >= UMBRAL_ALTO ? "alto" : puntos >= UMBRAL_MEDIO ? "medio" : "bajo";
  return { nivel, puntos, motivos, etiquetas };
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
  entorno: Entorno = ENTORNO_VACIO,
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
        probabilidadLluvia: entorno.clima.get(dia(e)),
        feriado: entorno.feriados.has(dia(e))
          ? "feriado"
          : entorno.feriados.has(sumarDias(dia(e), 1))
            ? "vispera"
            : undefined,
      }),
    );
  }
  return res;
}
