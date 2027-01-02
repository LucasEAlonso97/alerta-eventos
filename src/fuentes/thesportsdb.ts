// Fuente de fútbol: API gratuita de TheSportsDB (https://www.thesportsdb.com).

import { z } from "zod";
import type { EstadoEvento, Evento } from "../dominio/evento.js";
import { LUGARES } from "../dominio/lugares.js";
import { fechaLocal } from "../util/fechas.js";
import type { Fuente, ResultadoFuente } from "./fuente.js";

const BASE = "https://www.thesportsdb.com/api/v1/json/123";
const HORA_PROVISORIA = "20:00";

// Equipos a seguir (idTeam de TheSportsDB). Solo importan sus partidos de local
// en alguno de nuestros LUGARES (se filtra por idVenue).
// Para sumar uno: buscalo en /searchteams.php?t=<nombre> y copiá su idTeam.
const EQUIPOS: Record<string, string> = {
  river: "135171",
  platense: "137775",
  seleccion: "134509", // Selección Argentina: solo cuenta cuando juega en el Monumental
  defensores: "137779", // Defensores de Belgrano (Primera Nacional)
};

// Solo validamos los campos que usamos. Si la API cambia la forma, nos enteramos
// con un error claro en vez de meter datos rotos.
const PartidoSchema = z.object({
  idEvent: z.string(),
  strEvent: z.string(),
  dateEvent: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), // UTC
  strTime: z.string().nullish(), // "21:00:00" UTC
  dateEventLocal: z.string().nullish(),
  strTimeLocal: z.string().nullish(),
  idVenue: z.string().nullish(),
  strStatus: z.string().nullish(),
  strPostponed: z.string().nullish(),
});
const RespuestaSchema = z.object({ events: z.array(z.unknown()).nullable() });

export type PartidoApi = z.infer<typeof PartidoSchema>;

function esMedianoche(hora: string | null | undefined): boolean {
  return !hora || hora.startsWith("00:00");
}

// Cuando la AFA todavía no confirmó el horario, la API deja la hora en 00:00.
// Pero un partido real a las 21:00 de Buenos Aires TAMBIÉN es 00:00 UTC.
// Se distinguen por la hora local: si es 21:00, el partido es real.
// Si no hay hora local para desempatar, preferimos "hora a confirmar" antes que una hora inventada.
export function horaConfirmada(p: PartidoApi): boolean {
  return !(esMedianoche(p.strTime) && esMedianoche(p.strTimeLocal));
}

export function estadoDePartido(p: PartidoApi): EstadoEvento {
  const status = p.strStatus ?? "";
  if (/cancel|canc|abandon|awarded/i.test(status)) return "cancelado";
  if (p.strPostponed === "yes" || /postpon|pst|suspend|delay/i.test(status)) return "suspendido";
  return "programado";
}

export function aEvento(p: PartidoApi): Evento | null {
  const lugar = LUGARES.find((l) => l.idsExternos?.thesportsdb === p.idVenue);
  if (!lugar) return null; // de visitante o en otro estadio: no nos importa

  const confirmada = horaConfirmada(p);
  // La API manda la fecha/hora en UTC pero SIN la "Z": se la agregamos para que se
  // interprete igual en cualquier máquina.
  const inicio = confirmada
    ? new Date(`${p.dateEvent}T${p.strTime}Z`)
    : fechaLocal(p.dateEventLocal ?? p.dateEvent, HORA_PROVISORIA);

  return {
    fuente: "thesportsdb",
    idExterno: p.idEvent,
    titulo: p.strEvent,
    lugar: lugar.id,
    inicio,
    tipo: "futbol",
    ...(confirmada ? {} : { horaConfirmada: false }),
    estado: estadoDePartido(p),
  };
}

// Valida una respuesta de eventsnext. Los partidos inválidos se descartan con advertencia.
export function parsearRespuesta(json: unknown): { partidos: PartidoApi[]; advertencias: string[] } {
  const r = RespuestaSchema.safeParse(json);
  if (!r.success)
    return { partidos: [], advertencias: [`respuesta inesperada: ${z.prettifyError(r.error)}`] };

  const partidos: PartidoApi[] = [];
  const advertencias: string[] = [];
  for (const crudo of r.data.events ?? []) {
    const p = PartidoSchema.safeParse(crudo);
    if (p.success) partidos.push(p.data);
    else advertencias.push(`partido con formato inesperado: ${z.prettifyError(p.error)}`);
  }
  return { partidos, advertencias };
}

// Pausa entre equipos: el plan gratis limita los pedidos por minuto, y con los
// cuatro pedidos seguidos a veces respondía 429 para todos.
const PAUSA_ENTRE_EQUIPOS_MS = 2_000;

export function crearTheSportsDb(
  opciones: { pedir?: (url: string) => Promise<unknown>; pausaMs?: number } = {},
): Fuente {
  const pausa = opciones.pausaMs ?? PAUSA_ENTRE_EQUIPOS_MS;
  const pedir =
    opciones.pedir ??
    (async (url: string) => {
      // El plan gratis tiene límite de pedidos por minuto (429): un reintento con espera alcanza
      for (let intento = 1; ; intento++) {
        const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
        if (res.status === 429 && intento < 3) {
          await new Promise((r) => setTimeout(r, 5_000 * intento));
          continue;
        }
        if (!res.ok) throw new Error(`respondió ${res.status}`);
        return res.json();
      }
    });

  return {
    nombre: "thesportsdb",
    puedeEstarVacia: true, // en el receso no hay partidos, y está bien

    async obtenerEventos(): Promise<ResultadoFuente> {
      // Map por idEvent: si River juega contra Platense, el partido aparece
      // en las dos consultas pero queda una sola vez.
      const porId = new Map<string, Evento>();
      const advertencias: string[] = [];

      let primero = true;
      for (const [nombre, idTeam] of Object.entries(EQUIPOS)) {
        if (!primero) await new Promise((r) => setTimeout(r, pausa));
        primero = false;
        try {
          const r = parsearRespuesta(await pedir(`${BASE}/eventsnext.php?id=${idTeam}`));
          advertencias.push(...r.advertencias.map((a) => `${nombre}: ${a}`));
          for (const p of r.partidos) {
            const e = aEvento(p);
            if (e) porId.set(p.idEvent, e);
          }
        } catch (err) {
          advertencias.push(`${nombre}: ${(err as Error).message}`);
        }
      }

      // eventsnext devuelve solo los próximos partidos (y el plan gratis recorta):
      // nunca es un listado completo, así que no marcamos lugares completos.
      return { eventos: [...porId.values()], advertencias, lugaresCompletos: [] };
    },
  };
}

export const theSportsDb = crearTheSportsDb();
