import type { Evento } from "../dominio/evento.js";
import { LUGARES } from "../dominio/lugares.js";
import type { Fuente } from "./fuente.js";

const BASE = "https://www.thesportsdb.com/api/v1/json/123";

// Equipos a seguir (idTeam de TheSportsDB). Solo importan sus partidos de local
// en alguno de nuestros LUGARES (se filtra por idVenue).
// Para sumar uno: buscalo en /searchteams.php?t=<nombre> y copiá su idTeam.
const EQUIPOS: Record<string, string> = {
  river: "135171",
  platense: "137775",
  // seleccion: "",     // TODO: Selección Argentina (cuando juega en el Monumental)
  // defensores: "",    // TODO: Defensores de Belgrano (y su idVenue en lugares.ts)
};

// Solo los campos que usamos del JSON de la API
type PartidoApi = {
  idEvent: string;
  strEvent: string;
  dateEvent: string;     // "2026-12-06"  (UTC)
  strTime: string;       // "21:00:00"    (UTC)
  idVenue: string | null;
};

// La API manda la fecha/hora en UTC pero SIN la "Z".
// Se la agregamos para que se interprete igual en cualquier máquina.
function aFechaUtc(fecha: string, hora: string): Date {
  return new Date(`${fecha}T${hora}Z`);
}

function lugarPorVenue(idVenue: string | null) {
  return LUGARES.find((l) => l.idsExternos?.thesportsdb === idVenue);
}

async function proximosDeEquipo(idTeam: string): Promise<PartidoApi[]> {
  const res = await fetch(`${BASE}/eventsnext.php?id=${idTeam}`);
  if (!res.ok) {
    throw new Error(`TheSportsDB respondió ${res.status} para el equipo ${idTeam}`);
  }
  const json = (await res.json()) as { events: PartidoApi[] | null };
  return json.events ?? []; // sin partidos programados viene null
}

export const theSportsDb: Fuente = {
  nombre: "thesportsdb",

  async obtenerEventos() {
    // Map por idEvent: si River juega contra Platense, el partido aparece
    // en las dos consultas pero queda una sola vez.
    const porId = new Map<string, Evento>();

    for (const idTeam of Object.values(EQUIPOS)) {
      const partidos = await proximosDeEquipo(idTeam);

      for (const p of partidos) {
        const lugar = lugarPorVenue(p.idVenue);
        if (!lugar) continue; // de visitante o en otro estadio: no nos importa

        porId.set(p.idEvent, {
          fuente: "thesportsdb",
          idExterno: p.idEvent,
          titulo: p.strEvent,
          lugar: lugar.id,
          inicio: aFechaUtc(p.dateEvent, p.strTime),
          tipo: "futbol",
        });
      }
    }

    return [...porId.values()];
  },
};

// TODO: el plan gratis devuelve pocos partidos por equipo. Si en plena temporada
// un equipo juega dos veces en la semana, el resumen semanal puede no ver el segundo.