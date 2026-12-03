// Fuente de recitales: agenda de Indie Hoy (https://indiehoy.com).
//
// Scraping en dos niveles:
//  1. Página del lugar (/lugares/<slug>/) -> lista de eventos con día y mes (sin año ni hora).
//  2. Página de cada evento (/agenda/<slug>/) -> fecha con año (JSON-LD) y, a veces,
//     la hora dentro del texto ("a las 19 h").
//
// Para no pegarle de más al sitio, la página de detalle solo se pide para los eventos
// de los próximos DIAS_DETALLE días, que es cuando la hora importa para el mail.

import * as cheerio from "cheerio";
import type { EstadoEvento, Evento } from "../dominio/evento.js";
import { LUGARES } from "../dominio/lugares.js";
import { diaDeSemana, diaLocal, fechaLocal, sumarDias } from "../util/fechas.js";
import type { Fuente, ResultadoFuente } from "./fuente.js";

const BASE = "https://indiehoy.com";
const DIAS_DETALLE = 8;
const HORA_PROVISORIA = "20:00"; // si no hay hora: se usa para ordenar, pero se muestra "a confirmar"
const PAUSA_MS = 1000; // entre pedidos, para ser amables con el sitio

// El sitio bloquea pedidos que no parecen de un navegador
const HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
  "Accept-Language": "es-AR,es;q=0.9",
};

const MESES: Record<string, number> = {
  enero: 1,
  febrero: 2,
  marzo: 3,
  abril: 4,
  mayo: 5,
  junio: 6,
  julio: 7,
  agosto: 8,
  septiembre: 9,
  setiembre: 9,
  octubre: 10,
  noviembre: 11,
  diciembre: 12,
};
const DIAS_SEMANA: Record<string, number> = {
  domingo: 0,
  lunes: 1,
  martes: 2,
  miercoles: 3,
  jueves: 4,
  viernes: 5,
  sabado: 6,
};

function sinAcentos(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

// ---------- nivel 1: listado del lugar ----------

export type ItemListado = {
  url: string;
  slug: string; // id estable del evento
  titulo: string;
  dia: string; // "YYYY-MM-DD" (año deducido)
};

// "viernes, 4  diciembre" -> "2026-12-04".
// El listado no trae año: se elige el primer año (este o el siguiente) en que esa
// fecha no ya pasó y cae en ese día de la semana.
export function deducirDia(texto: string, ahora: Date): string | null {
  const m = sinAcentos(texto).match(/([a-z]+),?\s+(\d{1,2})\s+(?:de\s+)?([a-z]+)/);
  if (!m) return null;
  const [, nombreDia, numero, nombreMes] = m;
  const mes = MESES[nombreMes!];
  const diaSemana = DIAS_SEMANA[nombreDia!];
  if (!mes) return null;

  const hoy = diaLocal(ahora);
  const anio = Number(hoy.slice(0, 4));
  for (const a of [anio, anio + 1, anio + 2]) {
    const candidato = `${a}-${String(mes).padStart(2, "0")}-${numero!.padStart(2, "0")}`;
    if (candidato < hoy) continue;
    if (diaSemana === undefined || diaDeSemana(candidato) === diaSemana) return candidato;
  }
  return null;
}

export function parsearListado(html: string, ahora: Date): ItemListado[] {
  const $ = cheerio.load(html);
  const items: ItemListado[] = [];
  $(".em-location-events li").each((_, li) => {
    const link = $(li).find(".post-title a").first();
    const url = link.attr("href");
    const titulo = link.text().trim();
    const fechaTexto = $(li).find(".date-link").first().text();
    const dia = deducirDia(fechaTexto, ahora);
    const slug = url?.match(/\/agenda\/([^/]+)/)?.[1];
    if (!url || !slug || !titulo || !dia) return;
    items.push({ url, slug, titulo, dia });
  });
  return items;
}

// ---------- nivel 2: detalle del evento ----------

export type Detalle = {
  dia?: string; // "YYYY-MM-DD"
  hora?: string; // "HH:MM"
  estado?: EstadoEvento;
};

// Busca "a las 19 h", "a las 21:30", "a las 20.30 hs", "a las 21 horas"
export function extraerHora(texto: string): string | undefined {
  const m =
    texto.match(/a\s+las\s+(\d{1,2})(?:[:.](\d{2}))?\s*(?:h\b|hs\b|horas\b)/i) ??
    texto.match(/a\s+las\s+(\d{1,2})[:.](\d{2})/i);
  if (!m) return undefined;
  const h = Number(m[1]);
  const min = Number(m[2] ?? "0");
  if (h > 23 || min > 59) return undefined;
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

type JsonLdEvent = { "@type"?: string; startDate?: string; description?: string; eventStatus?: string };

function eventosJsonLd($: cheerio.CheerioAPI): JsonLdEvent[] {
  const res: JsonLdEvent[] = [];
  $('script[type="application/ld+json"]').each((_, s) => {
    try {
      const data = JSON.parse($(s).text()) as JsonLdEvent & { "@graph"?: JsonLdEvent[] };
      for (const nodo of data["@graph"] ?? [data]) {
        if (nodo["@type"] === "Event") res.push(nodo);
      }
    } catch {
      // JSON-LD roto: lo ignoramos
    }
  });
  return res;
}

export function parsearDetalle(html: string): Detalle {
  const $ = cheerio.load(html);
  const eventos = eventosJsonLd($);
  const detalle: Detalle = {};

  for (const e of eventos) {
    const m = e.startDate?.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m && !detalle.dia) {
      detalle.dia = `${m[1]}-${m[2]!.padStart(2, "0")}-${m[3]!.padStart(2, "0")}`;
    }
    // Si algún día startDate trae hora ("2026-12-05T19:00"), la usamos
    const hora = e.startDate?.match(/T(\d{2}):(\d{2})/);
    if (hora && !detalle.hora) detalle.hora = `${hora[1]}:${hora[2]}`;
    if (e.eventStatus?.includes("EventCancelled")) detalle.estado = "cancelado";
    else if (e.eventStatus?.includes("EventPostponed")) detalle.estado = "suspendido";
  }

  // La hora casi siempre está solo en el texto
  detalle.hora ??=
    extraerHora($(".em-event-content").first().text()) ??
    eventos.map((e) => extraerHora(e.description ?? "")).find(Boolean);

  return detalle;
}

// ---------- adaptador ----------

async function pedir(url: string): Promise<string> {
  const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`Indie Hoy respondió ${res.status} en ${url}`);
  return res.text();
}

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function crearIndieHoy(
  opciones: { pedir?: (url: string) => Promise<string>; pausaMs?: number; ahora?: () => Date } = {},
): Fuente {
  const traer = opciones.pedir ?? pedir;
  const pausa = opciones.pausaMs ?? PAUSA_MS;
  const reloj = opciones.ahora ?? (() => new Date());

  return {
    nombre: "indiehoy",
    puedeEstarVacia: false, // entre todos los lugares siempre hay algo; si no, se rompió el scraper

    async obtenerEventos(): Promise<ResultadoFuente> {
      const ahora = reloj();
      const limiteDetalle = sumarDias(diaLocal(ahora), DIAS_DETALLE);
      const eventos: Evento[] = [];
      const advertencias: string[] = [];
      const lugaresCompletos: string[] = [];

      for (const lugar of LUGARES) {
        const slugLugar = lugar.idsExternos?.indiehoy;
        if (!slugLugar) continue;

        // Si falla un lugar (404, sitio caído), seguimos con los demás
        let listado: ItemListado[];
        try {
          listado = parsearListado(await traer(`${BASE}/lugares/${slugLugar}/`), ahora);
        } catch (err) {
          advertencias.push(`no se pudo leer el lugar ${slugLugar}: ${(err as Error).message}`);
          continue;
        }
        lugaresCompletos.push(lugar.id);

        for (const item of listado) {
          let dia = item.dia;
          let hora: string | undefined;
          let estado: EstadoEvento = "programado";

          if (item.dia <= limiteDetalle) {
            await esperar(pausa);
            try {
              const detalle = parsearDetalle(await traer(item.url));
              dia = detalle.dia ?? dia;
              hora = detalle.hora;
              estado = detalle.estado ?? estado;
            } catch (err) {
              // Si falla el detalle, seguimos con lo del listado
              advertencias.push(`no se pudo leer ${item.url}: ${(err as Error).message}`);
            }
          }

          eventos.push({
            fuente: "indiehoy",
            idExterno: item.slug,
            titulo: item.titulo,
            lugar: lugar.id,
            inicio: fechaLocal(dia, hora ?? HORA_PROVISORIA),
            tipo: "recital",
            horaConfirmada: hora !== undefined,
            estado,
          });
        }
        await esperar(pausa);
      }

      return { eventos, advertencias, lugaresCompletos };
    },
  };
}

export const indieHoy = crearIndieHoy();

// TODO: Indie Hoy no tiene página de Platense ni de Defensores: sus recitales no se ven.
