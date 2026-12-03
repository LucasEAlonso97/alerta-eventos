import type { Evento } from "../dominio/evento.js";

export type ResultadoFuente = {
  eventos: Evento[];
  // Problemas parciales (un lugar que no cargó, una respuesta inválida...).
  // La fuente sigue andando, pero el monitoreo los cuenta.
  advertencias: string[];
  // Lugares cuyo listado se leyó COMPLETO en esta corrida. Si un evento futuro de
  // uno de estos lugares no aparece, es que lo sacaron de la agenda.
  lugaresCompletos: string[];
};

// Contrato que cumple cada adaptador de fuente.
export interface Fuente {
  nombre: string;
  // true si es normal que no traiga nada (ej: fútbol en el receso de verano)
  puedeEstarVacia: boolean;
  obtenerEventos(): Promise<ResultadoFuente>;
}
