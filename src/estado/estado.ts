import { readFile, writeFile } from "node:fs/promises";
import type { Evento } from "../dominio/evento.js";
import { diaLocal } from "../util/fechas.js";

const RUTA = "data/estado.json";

// Cuántos días guardamos un evento después de que pasó (para no crecer infinito)
const DIAS_RETENCION = 7;
// Los avisos se guardan más tiempo: sirven para saber si un evento ya se mencionó
const DIAS_RETENCION_AVISOS = 30;

// Cómo se guarda un evento en el JSON (las fechas como texto ISO)
export type EventoGuardado = {
  fuente: string;
  idExterno: string;
  titulo: string;
  lugar: string;
  inicio: string;        // ISO, ej: "2026-12-06T21:00:00.000Z"
  tipo: Evento["tipo"];
  horaConfirmada?: boolean; // ausente = true (compatibilidad con estados viejos)
  vistoPrimeraVez: string;
  vistoUltimaVez: string;
};

// Registro de cada aviso enviado. Es lo que garantiza que nunca se mande dos veces
// lo mismo, aunque el script corra más de una vez el mismo día.
export type Aviso = {
  id: string;         // ej: "previo:thesportsdb:2635157:2026-12-06", "semanal:2026-12-06"
  enviado: string;    // ISO
  eventos: string[];  // claves de los eventos que se mencionaron
};

export type Estado = {
  eventos: Record<string, EventoGuardado>; // clave -> evento
  avisos: Aviso[];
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
    const estado = JSON.parse(texto) as Partial<Estado>;
    return { eventos: estado.eventos ?? {}, avisos: estado.avisos ?? [] };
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
      const seConfirmoLaHora =
        antes.horaConfirmada === false &&
        e.horaConfirmada !== false &&
        diaLocal(new Date(antes.inicio)) === diaLocal(e.inicio);
      // Pasar de "hora a confirmar" a una hora concreta el mismo día no es un cambio:
      // es información nueva, no una reprogramación.
      if (antes.inicio !== e.inicio.toISOString() && !seConfirmoLaHora) campos.push("inicio");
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
      ...(e.horaConfirmada === false ? { horaConfirmada: false } : {}),
      vistoPrimeraVez: antes?.vistoPrimeraVez ?? ahoraIso,
      vistoUltimaVez: ahoraIso,
    };
  }

  return cambios;
}

export function yaEnviado(estado: Estado, idAviso: string): boolean {
  return estado.avisos.some((a) => a.id === idAviso);
}

// ¿Tu vieja ya recibió algún mail que mencionara este evento?
export function fueMencionado(estado: Estado, claveEvento: string): boolean {
  return estado.avisos.some((a) => a.eventos.includes(claveEvento));
}

export function registrarAvisos(
  estado: Estado,
  ids: string[],
  eventos: string[],
  ahora: Date,
): void {
  const enviado = ahora.toISOString();
  for (const id of ids) {
    estado.avisos.push({ id, enviado, eventos });
  }
}

// Borra eventos que pasaron hace más de DIAS_RETENCION días,
// y avisos de hace más de DIAS_RETENCION_AVISOS días.
export function limpiarViejos(estado: Estado, ahora: Date): number {
  const dia = 24 * 60 * 60 * 1000;
  const limiteEventos = ahora.getTime() - DIAS_RETENCION * dia;
  const limiteAvisos = ahora.getTime() - DIAS_RETENCION_AVISOS * dia;

  let borrados = 0;
  for (const [k, e] of Object.entries(estado.eventos)) {
    if (new Date(e.inicio).getTime() < limiteEventos) {
      delete estado.eventos[k];
      borrados++;
    }
  }
  estado.avisos = estado.avisos.filter((a) => new Date(a.enviado).getTime() >= limiteAvisos);
  return borrados;
}