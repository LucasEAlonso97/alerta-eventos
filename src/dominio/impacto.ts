import type { Evento } from "./evento.js";

export type Impacto = "bajo" | "medio" | "alto";

// Reglas para calcular el impacto en la zona.
// TODO: por ahora todo es "alto" (se avisa todo). Afinar con capacidad del lugar,
// tipo de evento, rival, día y horario.
export function calcularImpacto(_evento: Pick<Evento, "tipo" | "lugar">): Impacto {
  return "alto";
}
