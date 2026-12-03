// Monitoreo: detectar cuándo una fuente se rompe y avisarte a VOS (no a tu vieja).
//
// Una fuente "falla" si tira error o devuelve advertencias. Si falla varias corridas
// seguidas, o trae cero eventos varios días cuando no debería, hay un problema.
// Se avisa una sola vez por problema, y otra vez cuando se recupera.

import type { Estado, SaludFuente } from "../estado/estado.js";
import type { ResultadoFuente } from "../fuentes/fuente.js";

const FALLAS_PARA_ALERTAR = 2;  // corridas seguidas con error
const VACIAS_PARA_ALERTAR = 3;  // corridas seguidas sin eventos

export type Alerta =
  | { tipo: "problema"; fuente: string; detalle: string }
  | { tipo: "recuperada"; fuente: string };

export function actualizarSalud(
  estado: Estado,
  fuente: { nombre: string; puedeEstarVacia: boolean },
  resultado: ResultadoFuente | Error,
  ahora: Date,
): Alerta | null {
  const s: SaludFuente = estado.salud[fuente.nombre] ?? { fallasSeguidas: 0, vaciasSeguidas: 0 };
  const ahoraIso = ahora.toISOString();

  if (resultado instanceof Error) {
    s.fallasSeguidas++;
    s.ultimoProblema = resultado.message;
  } else if (resultado.advertencias.length > 0) {
    s.fallasSeguidas++;
    s.ultimoProblema = resultado.advertencias.join(" | ");
  } else {
    s.fallasSeguidas = 0;
    s.ultimoOk = ahoraIso;
  }

  const vacia = !(resultado instanceof Error) && resultado.eventos.length === 0;
  s.vaciasSeguidas = vacia && !fuente.puedeEstarVacia ? s.vaciasSeguidas + 1 : 0;

  estado.salud[fuente.nombre] = s;

  let problema: string | null = null;
  if (s.fallasSeguidas >= FALLAS_PARA_ALERTAR) {
    problema = `falló ${s.fallasSeguidas} corridas seguidas. Último error: ${s.ultimoProblema}`;
  } else if (s.vaciasSeguidas >= VACIAS_PARA_ALERTAR) {
    problema = `no trae eventos hace ${s.vaciasSeguidas} corridas. ¿Cambió el sitio?`;
  }

  if (problema && !s.alertado) {
    s.alertado = ahoraIso;
    return { tipo: "problema", fuente: fuente.nombre, detalle: problema };
  }
  if (!problema && s.alertado) {
    delete s.alertado;
    return { tipo: "recuperada", fuente: fuente.nombre };
  }
  return null;
}
