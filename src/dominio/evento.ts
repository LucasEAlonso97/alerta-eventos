// El tipo común que devuelven TODAS las fuentes.
export type TipoEvento = "futbol" | "recital" | "otro";

export type Evento = {
  fuente: string;     // "thesportsdb", "indiehoy", ...
  idExterno: string;  // id que da la fuente
  titulo: string;     // "River Plate vs Boca Juniors"
  lugar: string;      // id de un lugar de lugares.ts: "monumental", "obras", ...
  inicio: Date;
  tipo: TipoEvento;
};
