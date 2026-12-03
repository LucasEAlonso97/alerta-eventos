import type { Evento } from "./evento.js";

export type Impacto = "bajo" | "medio" | "alto";

// Paso 5: reglas para calcular el impacto en la zona.
export function calcularImpacto(_evento: Evento): Impacto {
  throw new Error("TODO");
}
