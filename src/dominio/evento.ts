// El tipo común que devuelven TODAS las fuentes.
export type TipoEvento = "futbol" | "recital" | "otro";

// "no-figura": desapareció del listado de la fuente (probablemente suspendido)
export type EstadoEvento = "programado" | "suspendido" | "cancelado" | "no-figura";

export type Evento = {
  fuente: string;     // "thesportsdb", "indiehoy", ...
  idExterno: string;  // id que da la fuente
  titulo: string;     // "River Plate vs Boca Juniors"
  lugar: string;      // id de un lugar de lugares.ts: "monumental", "obras", ...
  inicio: Date;
  tipo: TipoEvento;
  // false = se sabe el día pero no la hora (inicio tiene una hora provisoria).
  // Si no viene, se asume true.
  horaConfirmada?: boolean;
  // Si no viene, se asume "programado"
  estado?: EstadoEvento;
};
