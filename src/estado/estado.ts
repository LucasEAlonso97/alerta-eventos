import { readFile, writeFile } from "node:fs/promises";
import { z } from "zod";
import type { Evento } from "../dominio/evento.js";
import { diaLocal } from "../util/fechas.js";

const RUTA = "data/estado.json";

// Cuántos días guardamos un evento después de que pasó (para el historial de la página)
const DIAS_RETENCION = 35;
// Los avisos se guardan más tiempo: sirven para saber si un evento ya se mencionó
const DIAS_RETENCION_AVISOS = 30;

// ---------- esquema ----------
// El estado se valida al leerlo: si alguien lo edita a mano y lo rompe,
// preferimos un error claro a mandar mails con datos corruptos.

const EventoGuardadoSchema = z.object({
  fuente: z.string(),
  idExterno: z.string(),
  titulo: z.string(),
  lugar: z.string(),
  inicio: z.iso.datetime(),
  tipo: z.enum(["futbol", "recital", "otro"]),
  horaConfirmada: z.boolean().optional(), // ausente = true
  estado: z.enum(["programado", "suspendido", "cancelado", "no-figura"]).optional(), // ausente = programado
  vistoPrimeraVez: z.string(),
  vistoUltimaVez: z.string(),
});

const AvisoSchema = z.object({
  id: z.string(),
  enviado: z.string(),
  eventos: z.array(z.string()),
});

const SaludSchema = z.object({
  fallasSeguidas: z.number(),
  vaciasSeguidas: z.number(),
  ultimoOk: z.string().optional(),
  ultimoProblema: z.string().optional(),
  alertado: z.string().optional(), // cuándo se te avisó del problema actual
});

const EstadoSchema = z.object({
  eventos: z.record(z.string(), EventoGuardadoSchema).default({}),
  avisos: z.array(AvisoSchema).default([]),
  salud: z.record(z.string(), SaludSchema).default({}),
});

export type EventoGuardado = z.infer<typeof EventoGuardadoSchema>;
export type Aviso = z.infer<typeof AvisoSchema>;
export type SaludFuente = z.infer<typeof SaludSchema>;
export type Estado = z.infer<typeof EstadoSchema>;

export type MotivoBaja = "suspendido" | "cancelado" | "no-figura";

export type Cambio =
  | { tipo: "nuevo"; evento: Evento }
  | { tipo: "modificado"; evento: Evento; antes: EventoGuardado; campos: string[] }
  | { tipo: "baja"; evento: EventoGuardado; motivo: MotivoBaja };

// Identidad de un evento: misma fuente + mismo id externo = mismo evento
export function clave(e: Pick<Evento, "fuente" | "idExterno">): string {
  return `${e.fuente}:${e.idExterno}`;
}

export function estaProgramado(e: { estado?: string }): boolean {
  return (e.estado ?? "programado") === "programado";
}

export function estadoVacio(): Estado {
  return { eventos: {}, avisos: [], salud: {} };
}

export async function cargarEstado(ruta = RUTA): Promise<Estado> {
  let texto: string;
  try {
    texto = await readFile(ruta, "utf8");
  } catch (err) {
    // Si el archivo no existe todavía, arrancamos vacío
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return estadoVacio();
    throw err;
  }
  const r = EstadoSchema.safeParse(JSON.parse(texto));
  if (!r.success) {
    throw new Error(`${ruta} no tiene el formato esperado:\n${z.prettifyError(r.error)}`);
  }
  return r.data;
}

export async function guardarEstado(estado: Estado, ruta = RUTA): Promise<void> {
  // JSON con indentación y claves en orden estable => diffs de git legibles
  const ordenado: Estado = {
    ...estado,
    eventos: Object.fromEntries(Object.entries(estado.eventos).sort(([a], [b]) => a.localeCompare(b))),
  };
  await writeFile(ruta, `${JSON.stringify(ordenado, null, 2)}\n`, "utf8");
}

function aGuardado(e: Evento, antes: EventoGuardado | undefined, ahoraIso: string): EventoGuardado {
  return {
    fuente: e.fuente,
    idExterno: e.idExterno,
    titulo: e.titulo,
    lugar: e.lugar,
    inicio: e.inicio.toISOString(),
    tipo: e.tipo,
    ...(e.horaConfirmada === false ? { horaConfirmada: false } : {}),
    ...(e.estado && e.estado !== "programado" ? { estado: e.estado } : {}),
    vistoPrimeraVez: antes?.vistoPrimeraVez ?? ahoraIso,
    vistoUltimaVez: ahoraIso,
  };
}

// Compara lo que trajeron las fuentes contra lo guardado.
// Devuelve los cambios y actualiza el estado (lo muta).
//
// `lugaresCompletos` son pares fuente/lugar cuyo listado se leyó entero: si un evento
// futuro de ahí no vino, se marca "no-figura".
export function aplicarEventos(
  estado: Estado,
  eventos: Evento[],
  ahora: Date,
  lugaresCompletos: { fuente: string; lugar: string }[] = [],
): Cambio[] {
  const cambios: Cambio[] = [];
  const ahoraIso = ahora.toISOString();
  const vistos = new Set<string>();

  eventos = reconciliarIds(estado, eventos);

  for (const e of eventos) {
    const k = clave(e);
    vistos.add(k);
    const antes = estado.eventos[k];
    const ahoraGuardado = aGuardado(e, antes, ahoraIso);
    estado.eventos[k] = ahoraGuardado;

    if (!antes) {
      // Un evento que aparece ya suspendido no es novedad para nadie
      if (estaProgramado(ahoraGuardado)) cambios.push({ tipo: "nuevo", evento: e });
      continue;
    }

    // Se suspendió o canceló
    if (estaProgramado(antes) && !estaProgramado(ahoraGuardado)) {
      cambios.push({ tipo: "baja", evento: ahoraGuardado, motivo: ahoraGuardado.estado as MotivoBaja });
      continue;
    }
    if (!estaProgramado(ahoraGuardado)) continue; // sigue suspendido: nada nuevo

    const campos: string[] = [];
    if (!estaProgramado(antes)) campos.push("estado"); // volvió a la agenda
    const seConfirmoLaHora =
      antes.horaConfirmada === false &&
      e.horaConfirmada !== false &&
      diaLocal(new Date(antes.inicio)) === diaLocal(e.inicio);
    // Pasar de "hora a confirmar" a una hora concreta el mismo día no es un cambio:
    // es información nueva, no una reprogramación.
    if (antes.inicio !== ahoraGuardado.inicio && !seConfirmoLaHora) campos.push("inicio");
    if (antes.lugar !== e.lugar) campos.push("lugar");
    if (antes.titulo !== e.titulo) campos.push("titulo");
    if (campos.length > 0) cambios.push({ tipo: "modificado", evento: e, antes, campos });
  }

  // Eventos que desaparecieron de un listado completo
  const completos = new Set(lugaresCompletos.map((l) => `${l.fuente}|${l.lugar}`));
  const hoy = diaLocal(ahora);
  for (const [k, e] of Object.entries(estado.eventos)) {
    if (vistos.has(k) || !estaProgramado(e)) continue;
    if (!completos.has(`${e.fuente}|${e.lugar}`)) continue;
    // Solo eventos de días futuros: el mismo día algunos sitios ya lo sacan del listado
    if (diaLocal(new Date(e.inicio)) <= hoy) continue;
    const baja: EventoGuardado = { ...e, estado: "no-figura" };
    estado.eventos[k] = baja;
    cambios.push({ tipo: "baja", evento: baja, motivo: "no-figura" });
  }

  return cambios;
}

// Mismo lugar, misma fuente y mismo día = mismo evento, aunque cambie el id.
// (Pasó de verdad: Indie Hoy cambió el slug de Airbag dos veces en dos días y llegó
// a listarlo dos veces a la vez.)
function grupo(e: { fuente: string; lugar: string; inicio: Date | string }): string {
  return `${e.fuente}|${e.lugar}|${diaLocal(new Date(e.inicio))}`;
}

// 1. Si una fuente trae el mismo evento dos veces, queda uno (el que ya conocíamos, si hay).
// 2. Si un evento llega con un id nuevo pero ya teníamos uno igual (mismo grupo) que no
//    vino en esta corrida, es el mismo con otro nombre: se le cambia el id en el estado
//    y en los avisos, así no se avisa "ya no figura" ni se repiten mails.
function reconciliarIds(estado: Estado, eventos: Evento[]): Evento[] {
  const porGrupo = new Map<string, Evento>();
  for (const e of eventos) {
    const g = grupo(e);
    const previo = porGrupo.get(g);
    if (!previo || (!estado.eventos[clave(previo)] && estado.eventos[clave(e)])) porGrupo.set(g, e);
  }
  const unicos = [...porGrupo.values()];
  const clavesEntrantes = new Set(unicos.map(clave));

  for (const e of unicos) {
    const nueva = clave(e);
    if (estado.eventos[nueva]) continue;
    const viejo = Object.entries(estado.eventos).find(
      ([k, g]) => !clavesEntrantes.has(k) && grupo(g) === grupo(e),
    );
    if (!viejo) continue;
    const [anterior, guardado] = viejo;
    delete estado.eventos[anterior];
    estado.eventos[nueva] = { ...guardado, idExterno: e.idExterno };
    for (const a of estado.avisos) {
      a.id = a.id.replace(anterior, nueva);
      a.eventos = a.eventos.map((k) => (k === anterior ? nueva : k));
    }
  }
  return unicos;
}

export function yaEnviado(estado: Estado, idAviso: string): boolean {
  return estado.avisos.some((a) => a.id === idAviso);
}

// ¿Tu vieja ya recibió algún mail que mencionara este evento?
export function fueMencionado(estado: Estado, claveEvento: string): boolean {
  return estado.avisos.some((a) => a.eventos.includes(claveEvento));
}

export function registrarAvisos(estado: Estado, ids: string[], eventos: string[], ahora: Date): void {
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
