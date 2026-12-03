// Política de envío: decide QUÉ va en el mail de hoy (si es que hay mail).
// Es una función pura: no manda nada ni toca disco. Así se puede testear fácil.
//
// Reglas (máximo un mail por día):
//  - Domingo: resumen de la semana que viene (todos los eventos).
//  - Todos los días: aviso de los eventos de impacto ALTO de mañana.
//  - Cambios: si un evento que tu vieja ya conocía cambió y es de hoy a pasado mañana.
//  - Todo junto en un solo mail. Si no hay nada, no hay mail.

import { calcularImpactos, type Impacto } from "../dominio/impacto.js";
import {
  clave,
  fueMencionado,
  yaEnviado,
  type Cambio,
  type Estado,
  type EventoGuardado,
} from "../estado/estado.js";
import { LUGARES } from "../dominio/lugares.js";
import { diaDeSemana, diaLocal, horaDeEvento, sumarDias } from "../util/fechas.js";

export type CambioMail = {
  evento: EventoGuardado;
  antes: { inicio: string; lugar: string; horaConfirmada?: boolean };
};

export type ContenidoMail = {
  asunto: string;
  cambios: CambioMail[];
  manana: EventoGuardado[];
  semana: EventoGuardado[];
  impactos: Record<string, Impacto>; // clave -> nivel, para mostrar en el mail
  idsAviso: string[];       // se registran en el estado DESPUÉS de enviar
  eventosMencionados: string[];
};

const DOMINGO = 0;

export function idPrevio(e: EventoGuardado): string {
  return `previo:${clave(e)}:${diaLocal(new Date(e.inicio))}`;
}
export function idSemanal(dia: string): string {
  return `semanal:${dia}`;
}
export function idCambio(e: EventoGuardado): string {
  return `cambio:${clave(e)}:${e.inicio}`;
}

export function nombreLugar(id: string): string {
  return LUGARES.find((l) => l.id === id)?.nombre ?? id;
}

export function decidirMail(estado: Estado, cambios: Cambio[], ahora: Date): ContenidoMail | null {
  const hoy = diaLocal(ahora);
  const manana = sumarDias(hoy, 1);
  const pasadoManana = sumarDias(hoy, 2);
  const diaDe = (e: { inicio: string }) => diaLocal(new Date(e.inicio));

  const futuros = Object.values(estado.eventos)
    .filter((e) => new Date(e.inicio) > ahora)
    .sort((a, b) => a.inicio.localeCompare(b.inicio));

  const impactos = calcularImpactos(futuros, clave);
  const nivel = (e: EventoGuardado): Impacto => impactos.get(clave(e))?.nivel ?? "bajo";

  const idsAviso: string[] = [];

  // 1. Cambios en eventos que tu vieja ya conocía, de hoy a pasado mañana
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
    cambiosMail.push({ evento: ahoraGuardado, antes: { inicio: c.antes.inicio, lugar: c.antes.lugar, horaConfirmada: c.antes.horaConfirmada } });
    idsAviso.push(id);
  }
  const conCambio = new Set(cambiosMail.map((c) => clave(c.evento)));

  // 2. Eventos de impacto alto de mañana que todavía no se avisaron
  const mananaEventos: EventoGuardado[] = [];
  for (const e of futuros) {
    if (diaDe(e) !== manana) continue;
    if (nivel(e) !== "alto") continue;
    const id = idPrevio(e);
    if (yaEnviado(estado, id)) continue;
    idsAviso.push(id);
    // si ya aparece en "cambios" no lo repetimos, pero sí registramos el aviso
    if (!conCambio.has(clave(e))) mananaEventos.push(e);
  }

  // 3. Domingo: resumen de la semana (lunes a domingo próximo)
  let semana: EventoGuardado[] = [];
  if (diaDeSemana(hoy) === DOMINGO && !yaEnviado(estado, idSemanal(hoy))) {
    const hasta = sumarDias(hoy, 7);
    const yaEnMail = new Set([...conCambio, ...mananaEventos.map(clave)]);
    semana = futuros.filter((e) => {
      const d = diaDe(e);
      return d >= manana && d <= hasta && !yaEnMail.has(clave(e));
    });
    if (semana.length > 0 || mananaEventos.length > 0) idsAviso.push(idSemanal(hoy));
  }

  if (cambiosMail.length === 0 && mananaEventos.length === 0 && semana.length === 0) {
    return null;
  }

  const eventosMencionados = [
    ...cambiosMail.map((c) => clave(c.evento)),
    ...mananaEventos.map(clave),
    ...semana.map(clave),
  ];

  return {
    asunto: armarAsunto(cambiosMail, mananaEventos, semana),
    cambios: cambiosMail,
    manana: mananaEventos,
    semana,
    impactos: Object.fromEntries(eventosMencionados.map((k) => [k, impactos.get(k)?.nivel ?? "bajo"])),
    idsAviso,
    eventosMencionados,
  };
}

// El asunto tiene que alcanzar para entender el mail sin abrirlo
function armarAsunto(
  cambios: CambioMail[],
  manana: EventoGuardado[],
  semana: EventoGuardado[],
): string {
  const corto = (e: EventoGuardado) =>
    e.horaConfirmada === false
      ? `${e.titulo} (${nombreLugar(e.lugar)})`
      : `${e.titulo} a las ${horaDeEvento(e)} (${nombreLugar(e.lugar)})`;

  const primerCambio = cambios[0];
  if (primerCambio) {
    return cambios.length === 1
      ? `⚠️ Cambio: ${corto(primerCambio.evento)}`
      : `⚠️ Cambios en ${cambios.length} eventos cerca de casa`;
  }
  const primeroManana = manana[0];
  if (primeroManana) {
    return manana.length === 1
      ? `🔴 Mañana: ${corto(primeroManana)}`
      : `🔴 Mañana hay ${manana.length} eventos cerca de casa`;
  }
  return semana.length === 1
    ? `📅 Esta semana hay 1 evento cerca de casa`
    : `📅 Esta semana hay ${semana.length} eventos cerca de casa`;
}
