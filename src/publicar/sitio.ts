// Genera el sitio que se publica en GitHub Pages:
//  - calendario.ics: calendario para suscribirse desde el celular (se actualiza solo)
//  - index.html: página simple con los próximos eventos

import { mkdir, writeFile } from "node:fs/promises";
import {
  calcularImpactos,
  EMOJI_IMPACTO,
  ENTORNO_VACIO,
  type Entorno,
  type Impacto,
  type ResultadoImpacto,
} from "../dominio/impacto.js";
import { clave, type Estado, type EventoGuardado, estaProgramado } from "../estado/estado.js";
import { HORAS_ANTES_COMPLICADO, horaDeSalida, renderIcs } from "../notificaciones/calendario.js";
import { eventosFuturos, nombreLugar } from "../notificaciones/politica.js";
import {
  diaLocal,
  fechaLocal,
  formatearDia,
  formatearFechaHora,
  formatearHora,
  sumarDias,
} from "../util/fechas.js";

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

const TEXTO_NIVEL: Record<Impacto, string> = {
  alto: "Se complica mucho",
  medio: "Se nota",
  bajo: "Tranquilo",
};

// "Jueves 10/12". El "Hoy" / "Mañana" se pone en el navegador (ver script de la
// página): la página se genera una vez por día, y un "Hoy" fijo quedaría viejo.
function tituloDia(dia: string): string {
  const texto = formatearDia(fechaLocal(dia, "12:00"));
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

function tarjeta(e: EventoGuardado, nivel: Impacto, etiquetas: string[]): string {
  const sinHora = e.horaConfirmada === false;
  const inicio = new Date(e.inicio);
  const desde = new Date(inicio.getTime() - HORAS_ANTES_COMPLICADO * 3600_000);
  const nota =
    nivel === "alto" && !sinHora
      ? `<p class="nota">Se complica desde las ${esc(formatearHora(desde))} · salida tipo ${esc(formatearHora(horaDeSalida(e)))}</p>`
      : "";
  return `
      <li class="evento ${nivel}">
        <div class="hora${sinHora ? " sin-hora" : ""}">${sinHora ? "Hora a<br>confirmar" : esc(formatearHora(inicio))}</div>
        <div class="info">
          <h3>${esc(e.titulo)}</h3>
          <p class="lugar">${esc(nombreLugar(e.lugar))}</p>
          ${nota}
          ${nivel !== "bajo" && etiquetas.length > 0 ? `<p class="porque">${esc(etiquetas.join(" · "))}</p>` : ""}
        </div>
        <span class="chip" title="${TEXTO_NIVEL[nivel]}">${EMOJI_IMPACTO[nivel]}<span class="chip-texto"> ${TEXTO_NIVEL[nivel]}</span></span>
      </li>`;
}

export type DatosPagina = {
  eventos: EventoGuardado[];
  impactos: Map<string, ResultadoImpacto>;
  pasados: EventoGuardado[]; // del último mes, más reciente primero
  sistemaOk: boolean;
  ahora: Date;
  urlBase: string;
};

function historial(pasados: EventoGuardado[], impactos: Map<string, ResultadoImpacto>): string {
  if (pasados.length === 0) return "";
  const filas = pasados
    .map(
      (e) =>
        `<li><span>${EMOJI_IMPACTO[impactos.get(clave(e))?.nivel ?? "bajo"]}</span> <span class="h-fecha">${esc(formatearDia(new Date(e.inicio)))}</span> ${esc(e.titulo)}</li>`,
    )
    .join("");
  return `
  <details class="historial">
    <summary>Lo que pasó en el último mes (${pasados.length})</summary>
    <ul>${filas}</ul>
  </details>`;
}

export function renderPagina({ eventos, impactos, pasados, sistemaOk, ahora, urlBase }: DatosPagina): string {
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
      ([dia, lista]) => `
    <section class="dia" data-dia="${dia}">
      <h2><span class="titulo-dia">${esc(tituloDia(dia))}</span><span class="falta"></span></h2>
      <ul>${lista
        .map((e) => {
          const r = impactos.get(clave(e));
          return tarjeta(e, r?.nivel ?? "bajo", r?.etiquetas ?? []);
        })
        .join("")}
      </ul>
    </section>`,
    )
    .join("");

  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#f6f4ef" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#16181c" media="(prefers-color-scheme: dark)">
<title>Eventos cerca de casa</title>
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>📅</text></svg>">
<style>
  :root {
    --fondo: #f6f4ef; --tarjeta: #ffffff; --texto: #1c1d20; --suave: #6b6e76; --borde: #e7e4dc;
    --alto: #d64545; --medio: #e0a100; --bajo: #2f9e62; --acento: #1f4fd1;
    --sobre-acento: #ffffff; --radio: 16px;
  }
  @media (prefers-color-scheme: dark) {
    :root { --fondo: #16181c; --tarjeta: #212329; --texto: #eef0f3; --suave: #9aa0aa; --borde: #2e3138;
      --acento: #7aa2ff; --sobre-acento: #0b1736; }
  }
  * { box-sizing: border-box; }
  body {
    margin: 0; background: var(--fondo); color: var(--texto);
    font: 17px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    -webkit-text-size-adjust: 100%;
  }
  .contenedor { max-width: 560px; margin: 0 auto; padding: 0 16px calc(32px + env(safe-area-inset-bottom)); }
  header { padding: 28px 0 8px; }
  h1 { font-size: 28px; line-height: 1.15; margin: 0; letter-spacing: -0.02em; }
  .actualizado { color: var(--suave); font-size: 14px; margin: 6px 0 0; }
  .leyenda { display: flex; gap: 14px; flex-wrap: wrap; margin: 16px 0 4px; padding: 0; list-style: none;
    font-size: 14px; color: var(--suave); }
  .dia h2 { font-size: 15px; text-transform: uppercase; letter-spacing: 0.06em; color: var(--suave);
    margin: 28px 4px 10px; }
  .dia ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; }
  .evento {
    display: grid; grid-template-columns: 64px 1fr auto; gap: 12px; align-items: start;
    background: var(--tarjeta); border: 1px solid var(--borde); border-radius: var(--radio);
    padding: 14px 14px 14px 16px; position: relative; overflow: hidden;
  }
  .evento::before { content: ""; position: absolute; inset: 0 auto 0 0; width: 5px; background: var(--bajo); }
  .evento.medio::before { background: var(--medio); }
  .evento.alto::before { background: var(--alto); }
  .hora { font-size: 20px; font-weight: 700; font-variant-numeric: tabular-nums; padding-top: 1px; }
  .hora.sin-hora { font-size: 12px; font-weight: 600; color: var(--suave); line-height: 1.25; padding-top: 4px; }
  h3 { font-size: 17px; margin: 0; line-height: 1.3; }
  .lugar { margin: 2px 0 0; color: var(--suave); font-size: 15px; }
  .nota { margin: 6px 0 0; font-size: 14px; font-weight: 600; color: var(--alto); }
  .chip { font-size: 16px; line-height: 1; }
  .chip-texto { display: none; }
  .vacio { text-align: center; color: var(--suave); background: var(--tarjeta); border: 1px dashed var(--borde);
    border-radius: var(--radio); padding: 32px 16px; margin-top: 24px; }
  .suscribir { margin-top: 36px; background: var(--tarjeta); border: 1px solid var(--borde);
    border-radius: var(--radio); padding: 20px; }
  .suscribir h2 { font-size: 18px; margin: 0 0 4px; }
  .suscribir p { margin: 0 0 16px; color: var(--suave); font-size: 15px; }
  .boton { display: block; text-align: center; text-decoration: none; font-weight: 600; font-size: 16px;
    padding: 14px; border-radius: 12px; background: var(--acento); color: var(--sobre-acento); }
  .boton + .boton { margin-top: 10px; background: transparent; color: var(--acento); border: 1.5px solid var(--borde); }
  footer { text-align: center; color: var(--suave); font-size: 13px; margin-top: 28px; }
  .porque { margin: 6px 0 0; font-size: 13px; color: var(--suave); }
  .falta { font-weight: 400; text-transform: none; letter-spacing: 0; }
  .historial { margin-top: 28px; background: var(--tarjeta); border: 1px solid var(--borde);
    border-radius: var(--radio); padding: 14px 16px; }
  .historial summary { cursor: pointer; font-weight: 600; font-size: 15px; }
  .historial ul { list-style: none; padding: 0; margin: 10px 0 0; display: grid; gap: 6px; font-size: 14px; }
  .h-fecha { color: var(--suave); }
  .estado { display: inline-flex; align-items: center; gap: 6px; }
  .estado::before { content: ""; width: 8px; height: 8px; border-radius: 50%; background: var(--bajo); }
  .estado.falla::before { background: var(--medio); }
  @media (min-width: 480px) {
    .chip-texto { display: inline; font-size: 13px; color: var(--suave); }
    .chip { white-space: nowrap; }
  }
</style>
</head>
<body>
<div class="contenedor">
  <header>
    <h1>Eventos cerca de casa</h1>
    <p class="actualizado">Actualizado el ${esc(formatearFechaHora(ahora))}</p>
    <ul class="leyenda">
      <li>🔴 Se complica mucho</li><li>🟡 Se nota</li><li>🟢 Tranquilo</li>
    </ul>
  </header>
  <main>
  ${dias || '<p class="vacio">No hay eventos en los próximos días. 😌</p>'}
  </main>
  <section class="suscribir">
    <h2>📅 Tenelo en tu calendario</h2>
    <p>Suscribite una vez y los eventos aparecen solos, con aviso 3 horas antes de los 🔴.</p>
    <a class="boton" href="${esc(webcal)}">Agregar en iPhone</a>
    <a class="boton" href="${esc(google)}">Agregar en Google Calendar</a>
  </section>
  ${historial(pasados, impactos)}
  <footer>
    ${
      sistemaOk
        ? '<span class="estado">Funcionando</span>'
        : '<span class="estado falla">Alguna fuente está fallando: puede faltar información</span>'
    }
    <br>Se actualiza todos los días por la tarde.
  </footer>
</div>
<script>
  // "Hoy" / "Mañana" según el día en que se abre la página (hora de Buenos Aires),
  // y se ocultan los días que ya pasaron.
  (function () {
    var f = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" });
    var hoy = f.format(new Date());
    var manana = f.format(new Date(Date.now() + 864e5));
    document.querySelectorAll(".dia").forEach(function (s) {
      var d = s.getAttribute("data-dia");
      var titulo = s.querySelector(".titulo-dia");
      if (d < hoy) s.hidden = true;
      else if (d === hoy) titulo.textContent = "Hoy";
      else if (d === manana) titulo.textContent = "Mañana";
      else {
        var dias = Math.round((Date.parse(d) - Date.parse(hoy)) / 864e5);
        s.querySelector(".falta").textContent = " · en " + dias + " días";
      }
    });
  })();
</script>
</body>
</html>
`;
}

const DIAS_HISTORIAL = 30;

export async function generarSitio(
  estado: Estado,
  ahora: Date,
  entorno: Entorno = ENTORNO_VACIO,
  carpeta = "_site",
): Promise<void> {
  const hoy = diaLocal(ahora);
  const futuros = eventosFuturos(estado, ahora);
  const pasados = Object.values(estado.eventos)
    .filter(
      (e) =>
        estaProgramado(e) &&
        new Date(e.inicio) <= ahora &&
        diaLocal(new Date(e.inicio)) >= sumarDias(hoy, -DIAS_HISTORIAL),
    )
    .sort((a, b) => b.inicio.localeCompare(a.inicio));
  const impactos = calcularImpactos([...futuros, ...pasados], clave, entorno);
  const niveles = Object.fromEntries([...impactos].map(([k, r]) => [k, r.nivel]));
  // "Funcionando" si ninguna fuente viene fallando
  const sistemaOk = Object.values(estado.salud).every((s) => s.fallasSeguidas === 0 && s.vaciasSeguidas < 2);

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
  await writeFile(
    `${carpeta}/index.html`,
    renderPagina({ eventos: paraPagina, impactos, pasados, sistemaOk, ahora, urlBase: urlDelSitio() }),
    "utf8",
  );
}
