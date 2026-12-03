import type { Evento } from "../dominio/evento.js";

// Contrato que cumple cada adaptador de fuente.
export interface Fuente {
  nombre: string;
  obtenerEventos(): Promise<Evento[]>;
}
