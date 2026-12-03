import { readFile, writeFile } from "node:fs/promises";
import type { Evento } from "../dominio/evento.js";

const RUTA = "data/estado.json";

// Cuántos días guardamos un evento después de que pasó (para no crecer infinito)
const DIAS_RETENCION = 7;

// Cómo se guarda un evento en el JSON (las fechas como texto ISO)
export type EventoGuardado = {
  fuente: string;
  idExterno: string;
  titulo: string;
  lugar: string;
  inicio: string;        // ISO, ej: "2026-12-06T21:00:00.000Z"
  tipo: Evento["tipo"];
  vistoPrimeraVez: string;
  vistoUltimaVez: string;
};

export type Estado = {
  eventos: Record<string, EventoGuardado>; // clave -> evento
  avisos: unknown[];                         // Paso 3
};

export type Cambio =
  | { tipo: "nuevo"; evento: Evento }
  | { tipo: "modificado"; evento: Evento; antes: EventoGuardado; campos: string[] };

// Identidad de un evento: misma fuente + mismo id externo = mismo evento
export function clave(e: Pick<Evento, "fuente" | "idExterno">): string {
  return `${e.fuente}:${e.idExterno}`;
}

export async function cargarEstado(): Promise<Estado> {
  try {
    const texto = await readFile(RUTA, "utf8");
    return JSON.parse(texto) as Estado;
  } catch (err) {
    // Si el archivo no existe todavía, arrancamos vacío
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      return { eventos: {}, avisos: [] };
    }
    throw err;
  }
}

export async function guardarEstado(estado: Estado): Promise<void> {
  // JSON con indentación y claves en orden estable => diffs de git legibles
  const ordenado: Estado = {
    ...estado,
    eventos: Object.fromEntries(
      Object.entries(estado.eventos).sort(([a], [b]) => a.localeCompare(b)),
    ),
  };
  await writeFile(RUTA, JSON.stringify(ordenado, null, 2) + "\n", "utf8");
}

// Compara lo que trajeron las fuentes contra lo guardado.
// Devuelve los cambios y actualiza el estado (lo muta).
export function aplicarEventos(estado: Estado, eventos: Evento[], ahora: Date): Cambio[] {
  const cambios: Cambio[] = [];
  const ahoraIso = ahora.toISOString();

  for (const e of eventos) {
    const k = clave(e);
    const antes = estado.eventos[k];

    if (!antes) {
      cambios.push({ tipo: "nuevo", evento: e });
    } else {
      const campos: string[] = [];
      if (antes.inicio !== e.inicio.toISOString()) campos.push("inicio");
      if (antes.lugar !== e.lugar) campos.push("lugar");
      if (antes.titulo !== e.titulo) campos.push("titulo");
      if (campos.length > 0) {
        cambios.push({ tipo: "modificado", evento: e, antes, campos });
      }
    }

    estado.eventos[k] = {
      fuente: e.fuente,
      idExterno: e.idExterno,
      titulo: e.titulo,
      lugar: e.lugar,
      inicio: e.inicio.toISOString(),
      tipo: e.tipo,
      vistoPrimeraVez: antes?.vistoPrimeraVez ?? ahoraIso,
      vistoUltimaVez: ahoraIso,
    };
  }

  return cambios;
}

// Borra los eventos que terminaron hace más de DIAS_RETENCION días
export function limpiarViejos(estado: Estado, ahora: Date): number {
  const limite = ahora.getTime() - DIAS_RETENCION * 24 * 60 * 60 * 1000;
  let borrados = 0;
  for (const [k, e] of Object.entries(estado.eventos)) {
    if (new Date(e.inicio).getTime() < limite) {
      delete estado.eventos[k];
      borrados++;
    }
  }
  return borrados;
}