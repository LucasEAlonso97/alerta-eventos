// Pronóstico de lluvia por día para la zona, desde Open-Meteo (gratis, sin API key).
// Un evento con lluvia complica más: la gente se amontona, hay más autos y menos lugar.

import { z } from "zod";
import { ZONA } from "../util/fechas.js";

// Núñez (aproximado: alcanza para el pronóstico)
const LATITUD = -34.545;
const LONGITUD = -58.46;

const RespuestaSchema = z.object({
  daily: z.object({
    time: z.array(z.string()),
    precipitation_probability_max: z.array(z.number().nullable()),
  }),
});

// día "YYYY-MM-DD" -> probabilidad máxima de lluvia (0-100)
export type Clima = Map<string, number>;

export function parsearClima(json: unknown): Clima {
  const { daily } = RespuestaSchema.parse(json);
  const clima: Clima = new Map();
  daily.time.forEach((dia, i) => {
    const prob = daily.precipitation_probability_max[i];
    if (prob !== null && prob !== undefined) clima.set(dia, prob);
  });
  return clima;
}

export async function obtenerClima(): Promise<Clima> {
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.searchParams.set("latitude", String(LATITUD));
  url.searchParams.set("longitude", String(LONGITUD));
  url.searchParams.set("daily", "precipitation_probability_max");
  url.searchParams.set("timezone", ZONA);
  url.searchParams.set("forecast_days", "16");
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`Open-Meteo respondió ${res.status}`);
  return parsearClima(await res.json());
}
