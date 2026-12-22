// Política de envío: decide QUÉ va en el mail de hoy (si es que hay mail).
// Es una función pura: no manda nada ni toca disco. Así se puede testear fácil.
//
// Reglas (máximo un mail por día):
//  - Domingo: resumen de la semana que viene (todos los eventos).
//  - Todos los días: aviso de los eventos de impacto ALTO de mañana.
//  - Cambios: si un evento que tu vieja ya conocía cambió y es de hoy a pasado mañana.
//  - Suspensiones: si un evento que tu vieja ya conocía se suspendió o desapareció.
//  - Todo junto en un solo mail. Si no hay nada, no hay mail.

import { calcularImpactos, type Impacto } from "../dominio/impacto.js";
import { LUGARES } from "../dominio/lugares.js";
import {
  type Cambio,
  clave,
  type Estado,
  type EventoGuardado,
  estaProgramado,
  fueMencionado,
  type MotivoBaja,
  yaEnviado,
} from "../estado/estado.js";
import { diaDeSemana, diaLocal, diaOperativo, horaDeEvento, sumarDias } from "../util/fechas.js";

export type CambioMail = {
  evento: EventoGuardado;
  antes: { inicio: string; lugar: string; horaConfirmada?: boolean };
};

export type BajaMail = { evento: EventoGuardado; motivo: MotivoBaja };

export type ContenidoMail = {
  asunto: string;
  bajas: BajaMail[];
  cambios: CambioMail[];
  manana: EventoGuardado[];
  semana: EventoGuardado[];
  semanaTranquila: boolean; // domingo sin nada en la semana
  proximo?: EventoGuardado; // en una semana tranquila, lo próximo que viene
  impactos: Record<string, Impacto>; // clave -> nivel, para mostrar en el mail
  lluvia: Record<string, number>; // clave -> probabilidad, si es alta
  hoy: string; // día real de la corrida, para decir "Hoy" o "Mañana"
  idsAviso: string[]; // se registran en el estado DESPUÉS de enviar
  eventosMencionados: string[];
};

const DOMINGO = 0;
const DIAS_AVISO_BAJA = 7; // solo avisamos suspensiones de la próxima semana

export function idPrevio(e: EventoGuardado): string {
  return `previo:${clave(e)}:${diaLocal(new Date(e.inicio))}`;
}
export function idSemanal(dia: string): string {
  return `semanal:${dia}`;
}
export function idCambio(e: EventoGuardado): string {
  return `cambio:${clave(e)}:${e.inicio}`;
}
export function idBaja(e: EventoGuardado, motivo: MotivoBaja): string {
  return `baja:${clave(e)}:${motivo}`;
}

export function nombreLugar(id: string): string {
  return LUGARES.find((l) => l.id === id)?.nombre ?? id;
}

// Eventos futuros y vigentes, ordenados por fecha
export function eventosFuturos(estado: Estado, ahora: Date): EventoGuardado[] {
  return Object.values(estado.eventos)
    .filter((e) => new Date(e.inicio) > ahora && estaProgramado(e))
    .sort((a, b) => a.inicio.localeCompare(b.inicio));
}

export function decidirMail(
  estado: Estado,
  cambios: Cambio[],
  ahora: Date,
  clima: Map<string, number> = new Map(),
): ContenidoMail | null {
  const hoy = diaOperativo(ahora); // tolera corridas atrasadas (ver fechas.ts)
  const manana = sumarDias(hoy, 1);
  const pasadoManana = sumarDias(hoy, 2);
  const diaDe = (e: { inicio: string }) => diaLocal(new Date(e.inicio));

  const futuros = eventosFuturos(estado, ahora);
  const impactos = calcularImpactos(futuros, clave, clima);
  const nivel = (e: EventoGuardado): Impacto => impactos.get(clave(e))?.nivel ?? "bajo";

  const idsAviso: string[] = [];

  // 1. Suspensiones de eventos que tu vieja ya conocía
  const bajas: BajaMail[] = [];
  for (const c of cambios) {
    if (c.tipo !== "baja") continue;
    if (diaDe(c.evento) > sumarDias(hoy, DIAS_AVISO_BAJA)) continue;
    if (!fueMencionado(estado, clave(c.evento))) continue;
    const id = idBaja(c.evento, c.motivo);
    if (yaEnviado(estado, id)) continue;
    bajas.push({ evento: c.evento, motivo: c.motivo });
    idsAviso.push(id);
  }

  // 2. Cambios en eventos que tu vieja ya conocía, de hoy a pasado mañana
  const cambiosMail: CambioMail[] = [];
  for (const c of cambios) {
    if (c.tipo !== "modificado") continue;
    const ahoraGuardado = estado.eventos[clave(c.evento)];
    if (!ahoraGuardado) continue;
    const cercano = (d: string) => d >= hoy && d <= pasadoManana;
    if (!cercano(diaDe(ahoraGuardado)) && !cercano(diaDe(c.antes))) continue;
    if (!fueMencionado(estado, clave(ahoraGuardado))) continue; // si no lo conocía, no es "cambio" para ella
    const id = idCambio(ahoraGuardado);
    if (yaEnviado(estado, id)) continue;
    cambiosMail.push({
      evento: ahoraGuardado,
      antes: { inicio: c.antes.inicio, lugar: c.antes.lugar, horaConfirmada: c.antes.horaConfirmada },
    });
    idsAviso.push(id);
  }
  const conCambio = new Set(cambiosMail.map((c) => clave(c.evento)));

  // 3. Eventos de impacto alto de hoy o mañana que todavía no se avisaron.
  //    Se usa el día REAL (no el operativo): si GitHub largó la corrida a la mañana,
  //    igual se avisa lo de hoy a la noche en vez de perderlo.
  const hoyReal = diaLocal(ahora);
  const mananaReal = sumarDias(hoyReal, 1);
  const mananaEventos: EventoGuardado[] = [];
  for (const e of futuros) {
    if (diaDe(e) !== manana && diaDe(e) !== hoyReal && diaDe(e) !== mananaReal) continue;
    if (nivel(e) !== "alto") continue;
    const id = idPrevio(e);
    if (yaEnviado(estado, id)) continue;
    idsAviso.push(id);
    // si ya aparece en "cambios" no lo repetimos, pero sí registramos el aviso
    if (!conCambio.has(clave(e))) mananaEventos.push(e);
  }

  // 4. Domingo: resumen de la semana (lunes a domingo próximo).
  //    Si la semana viene vacía, igual se manda un "semana tranquila": así el silencio
  //    no se confunde con que el sistema dejó de andar.
  let semana: EventoGuardado[] = [];
  let semanaTranquila = false;
  if (diaDeSemana(hoy) === DOMINGO && !yaEnviado(estado, idSemanal(hoy))) {
    const hasta = sumarDias(hoy, 7);
    const yaEnMail = new Set([...conCambio, ...mananaEventos.map(clave)]);
    semana = futuros.filter((e) => {
      const d = diaDe(e);
      return d >= manana && d <= hasta && !yaEnMail.has(clave(e));
    });
    idsAviso.push(idSemanal(hoy));
    semanaTranquila =
      semana.length === 0 && mananaEventos.length === 0 && bajas.length === 0 && cambiosMail.length === 0;
  }

  if (!semanaTranquila && bajas.length + cambiosMail.length + mananaEventos.length + semana.length === 0) {
    return null;
  }

  // Para la semana tranquila: qué es lo próximo que viene (para que sepa hasta cuándo)
  const proximo = semanaTranquila ? futuros[0] : undefined;

  const eventosMencionados = [
    ...bajas.map((b) => clave(b.evento)),
    ...cambiosMail.map((c) => clave(c.evento)),
    ...mananaEventos.map(clave),
    ...semana.map(clave),
  ];

  const lluvia: Record<string, number> = {};
  for (const k of eventosMencionados) {
    const motivo = impactos.get(k)?.motivos.find((m) => m.startsWith("pronóstico de lluvia"));
    const prob = motivo?.match(/(\d+)%/)?.[1];
    if (prob) lluvia[k] = Number(prob);
  }

  return {
    asunto: semanaTranquila
      ? "😌 Semana tranquila: no hay eventos cerca de casa"
      : armarAsunto(bajas, cambiosMail, mananaEventos, semana, hoyReal),
    bajas,
    cambios: cambiosMail,
    manana: mananaEventos,
    semana,
    semanaTranquila,
    ...(proximo ? { proximo } : {}),
    impactos: Object.fromEntries(eventosMencionados.map((k) => [k, impactos.get(k)?.nivel ?? "bajo"])),
    lluvia,
    hoy: hoyReal,
    idsAviso,
    eventosMencionados,
  };
}

// "Hoy", "Mañana" o "Próximamente" (si hay de los dos)
export function cuandoEs(eventos: { inicio: string }[], hoyReal: string): string {
  const dias = new Set(eventos.map((e) => diaLocal(new Date(e.inicio))));
  if (dias.size === 1 && dias.has(hoyReal)) return "Hoy";
  if (dias.size === 1) return "Mañana";
  return "Hoy y mañana";
}

export const TEXTO_BAJA: Record<MotivoBaja, string> = {
  suspendido: "Se suspendió",
  cancelado: "Se canceló",
  "no-figura": "Ya no figura en la agenda (probablemente se suspendió)",
};

// El asunto tiene que alcanzar para entender el mail sin abrirlo
function armarAsunto(
  bajas: BajaMail[],
  cambios: CambioMail[],
  manana: EventoGuardado[],
  semana: EventoGuardado[],
  hoyReal: string,
): string {
  const corto = (e: EventoGuardado) =>
    e.horaConfirmada === false
      ? `${e.titulo} (${nombreLugar(e.lugar)})`
      : `${e.titulo} a las ${horaDeEvento(e)} (${nombreLugar(e.lugar)})`;

  const primeraBaja = bajas[0];
  if (primeraBaja && bajas.length + cambios.length === 1) {
    const verbo = primeraBaja.motivo === "no-figura" ? "Ya no figura" : TEXTO_BAJA[primeraBaja.motivo];
    return `⚠️ ${verbo}: ${primeraBaja.evento.titulo} (${nombreLugar(primeraBaja.evento.lugar)})`;
  }
  const primerCambio = cambios[0];
  if (primerCambio && bajas.length + cambios.length === 1) {
    return `⚠️ Cambio: ${corto(primerCambio.evento)}`;
  }
  if (bajas.length + cambios.length > 1) {
    return `⚠️ Cambios en ${bajas.length + cambios.length} eventos cerca de casa`;
  }
  const primeroManana = manana[0];
  if (primeroManana) {
    const cuando = cuandoEs(manana, hoyReal);
    return manana.length === 1
      ? `🔴 ${cuando}: ${corto(primeroManana)}`
      : `🔴 ${cuando} hay ${manana.length} eventos cerca de casa`;
  }
  return semana.length === 1
    ? "📅 Esta semana hay 1 evento cerca de casa"
    : `📅 Esta semana hay ${semana.length} eventos cerca de casa`;
}
