import { theSportsDb } from "./fuentes/thesportsdb.js";
import { LUGARES } from "./dominio/lugares.js";

const fuentes = [theSportsDb];

for (const fuente of fuentes) {
  const eventos = await fuente.obtenerEventos();
  for (const e of eventos) {
    const lugar = LUGARES.find((l) => l.id === e.lugar);
    const fecha = e.inicio.toLocaleString("es-AR", {
      timeZone: "America/Argentina/Buenos_Aires",
      hourCycle: "h23",
    });
    console.log(`${e.titulo} — ${fecha} — ${lugar?.nombre ?? e.lugar}`);
  }
}