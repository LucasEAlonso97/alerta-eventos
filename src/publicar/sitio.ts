// Genera el sitio que se publica en GitHub Pages:
//  - calendario.ics: calendario para suscribirse desde el celular (se actualiza solo)
//  - index.html: página simple con los próximos eventos

import { mkdir, writeFile } from "node:fs/promises";
import { calcularImpactos, EMOJI_IMPACTO, type Impacto } from "../dominio/impacto.js";
import { clave, type Estado, type EventoGuardado, estaProgramado } from "../estado/estado.js";
import { renderIcs } from "../notificaciones/calendario.js";
import { eventosFuturos, nombreLugar } from "../notificaciones/politica.js";
import { diaLocal, formatearDia, formatearFechaHora, horaDeEvento, sumarDias } from "../util/fechas.js";

const DIAS_CALENDARIO = 90;
const DIAS_PAGINA = 30;

export function urlDelSitio(env = process.env): string {
  // En GitHub Actions: "LucasEAlonso97/alerta-eventos"
  const [duenio, repo] = (env.GITHUB_REPOSITORY ?? "LucasEAlonso97/alerta-eventos").split("/");
  return `https://${duenio?.toLowerCase()}.github.io/${repo}/`;
}

function esc(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);
}

export function renderPagina(
  eventos: EventoGuardado[],
  impactos: Record<string, Impacto>,
  ahora: Date,
  urlBase: string,
): string {
  const urlIcs = `${urlBase}calendario.ics`;
  const webcal = urlIcs.replace(/^https:/, "webcal:");
  const google = `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`;

  const porDia = new Map<string, EventoGuardado[]>();
  for (const e of eventos) {
    const d = diaLocal(new Date(e.inicio));
    porDia.set(d, [...(porDia.get(d) ?? []), e]);
  }

  const dias = [...porDia.entries()]
    .map(
      ([, lista]) => `
    <section>
      <h2>${esc(formatearDia(new Date(lista[0]?.inicio ?? "")))}</h2>
      <ul>${lista
        .map(
          (e) => `
        <li><span class="nivel">${EMOJI_IMPACTO[impactos[clave(e)] ?? "bajo"]}</span>
          <div><strong>${esc(e.titulo)}</strong><br>
          <small>${esc(horaDeEvento(e))} · ${esc(nombreLugar(e.lugar))}</small></div></li>`,
        )
        .join("")}
      </ul>
    </section>`,
    )
    .join("");

  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Eventos cerca de casa</title>
<style>
  body { font-family: system-ui, -apple-system, Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 20px; color: #222; }
  h1 { font-size: 24px; margin-bottom: 4px; }
  .actualizado { color: #777; font-size: 13px; margin-top: 0; }
  .botones { display: flex; gap: 8px; flex-wrap: wrap; margin: 16px 0 8px; }
  .botones a { background: #1d4ed8; color: #fff; padding: 10px 14px; border-radius: 8px; text-decoration: none; font-size: 15px; }
  .botones a.secundario { background: #e5e7eb; color: #222; }
  .leyenda { font-size: 14px; color: #555; }
  h2 { font-size: 17px; margin: 24px 0 6px; text-transform: capitalize; }
  ul { list-style: none; padding: 0; margin: 0; }
  li { display: flex; gap: 10px; padding: 10px 0; border-bottom: 1px solid #eee; }
  .nivel { font-size: 20px; }
  small { color: #555; }
  .vacio { color: #555; margin-top: 24px; }
</style>
</head>
<body>
  <h1>Eventos cerca de casa</h1>
  <p class="actualizado">Actualizado: ${esc(formatearFechaHora(ahora))}</p>
  <div class="botones">
    <a href="${esc(webcal)}">📅 Agregar al calendario (iPhone)</a>
    <a class="secundario" href="${esc(google)}">Google Calendar</a>
  </div>
  <p class="leyenda">🔴 se complica mucho · 🟡 se nota · 🟢 tranquilo</p>
  ${dias || '<p class="vacio">No hay eventos en los próximos días. 😌</p>'}
</body>
</html>
`;
}

export async function generarSitio(
  estado: Estado,
  ahora: Date,
  clima: Map<string, number>,
  carpeta = "_site",
): Promise<void> {
  const hoy = diaLocal(ahora);
  const futuros = eventosFuturos(estado, ahora);
  const impactos = calcularImpactos(futuros, clave, clima);
  const niveles = Object.fromEntries([...impactos].map(([k, r]) => [k, r.nivel]));

  // En el calendario también van los suspendidos futuros (marcados), así se
  // actualizan en el celular de quien ya los tenía.
  const enRango = (e: EventoGuardado, dias: number) =>
    new Date(e.inicio) > ahora && diaLocal(new Date(e.inicio)) <= sumarDias(hoy, dias);
  const paraCalendario = Object.values(estado.eventos)
    .filter((e) => enRango(e, DIAS_CALENDARIO))
    .sort((a, b) => a.inicio.localeCompare(b.inicio));
  const paraPagina = futuros.filter((e) => enRango(e, DIAS_PAGINA) && estaProgramado(e));

  await mkdir(carpeta, { recursive: true });
  await writeFile(
    `${carpeta}/calendario.ics`,
    renderIcs(paraCalendario, ahora, { nombre: "Eventos cerca de casa", impactos: niveles }),
    "utf8",
  );
  await writeFile(`${carpeta}/index.html`, renderPagina(paraPagina, niveles, ahora, urlDelSitio()), "utf8");
}
