import type { Fuente } from "./fuente.js";

// Paso 1: tu primera fuente.
const BASE = "https://www.thesportsdb.com/api/v1/json/123";

export const theSportsDb: Fuente = {
  nombre: "thesportsdb",
  async obtenerEventos() {
    // TODO: pedir próximos partidos, quedarse con los de local, mapear a Evento
    return [];
  },
};
