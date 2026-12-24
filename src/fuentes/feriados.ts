// Feriados nacionales de Argentina, desde ArgentinaDatos (gratis, sin API key).

import { z } from "zod";

const RespuestaSchema = z.array(z.object({ fecha: z.string(), nombre: z.string() }));

export function parsearFeriados(json: unknown): Set<string> {
  return new Set(RespuestaSchema.parse(json).map((f) => f.fecha));
}

// Este año y el que viene (para eventos de enero vistos en diciembre)
export async function obtenerFeriados(ahora: Date): Promise<Set<string>> {
  const anio = ahora.getUTCFullYear();
  const feriados = new Set<string>();
  for (const a of [anio, anio + 1]) {
    const res = await fetch(`https://api.argentinadatos.com/v1/feriados/${a}`, {
      signal: AbortSignal.timeout(20_000),
    });
    // El año que viene puede no estar publicado todavía: no es un error
    if (res.status === 404 && a !== anio) continue;
    if (!res.ok) throw new Error(`ArgentinaDatos respondió ${res.status}`);
    for (const f of parsearFeriados(await res.json())) feriados.add(f);
  }
  return feriados;
}
