import { theSportsDb } from "./fuentes/thesportsdb.js";
import { LUGARES } from "./dominio/lugares.js";
import type { Evento } from "./dominio/evento.js";
import { aplicarEventos, cargarEstado, guardarEstado, limpiarViejos } from "./estado/estado.js";

const fuentes = [theSportsDb];

function describir(e: Evento): string {
  const lugar = LUGARES.find((l) => l.id === e.lugar);
  const fecha = e.inicio.toLocaleString("es-AR", {
    timeZone: "America/Argentina/Buenos_Aires",
    hourCycle: "h23",
  });
  return `${e.titulo} — ${fecha} — ${lugar?.nombre ?? e.lugar}`;
}

const ahora = new Date();
const estado = await cargarEstado();

// 1. Traer eventos de todas las fuentes
const eventos: Evento[] = [];
for (const fuente of fuentes) {
  eventos.push(...(await fuente.obtenerEventos()));
}

// 2. Comparar contra lo guardado
const cambios = aplicarEventos(estado, eventos, ahora);
const borrados = limpiarViejos(estado, ahora);

// 3. Mostrar qué pasó
if (cambios.length === 0) console.log("Sin novedades.");
for (const c of cambios) {
  if (c.tipo === "nuevo") console.log(`🆕 ${describir(c.evento)}`);
  else console.log(`✏️  ${describir(c.evento)}  (cambió: ${c.campos.join(", ")})`);
}
if (borrados > 0) console.log(`🧹 ${borrados} evento(s) viejo(s) borrado(s)`);

// 4. Guardar
await guardarEstado(estado);