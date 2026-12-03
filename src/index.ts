import { theSportsDb } from "./fuentes/thesportsdb.js";

const fuentes = [theSportsDb];

for (const fuente of fuentes) {
  const eventos = await fuente.obtenerEventos();
  for (const e of eventos) {
    console.log(`${e.titulo} — ${e.inicio.toLocaleString("es-AR", { timeZone: "America/Argentina/Buenos_Aires" })} — ${e.lugar}`);
  }
}
