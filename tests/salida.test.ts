import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { cargarEstado, type EventoGuardado, estadoVacio } from "../src/estado/estado.js";
import { parsearClima } from "../src/fuentes/clima.js";
import { renderIcs } from "../src/notificaciones/calendario.js";
import { generarSitio } from "../src/publicar/sitio.js";

const ahora = new Date("2026-12-03T23:07:00Z");
const guardado = (cambios: Partial<EventoGuardado> = {}): EventoGuardado => ({
  fuente: "thesportsdb",
  idExterno: "1",
  titulo: "River Plate vs Independiente",
  lugar: "monumental",
  inicio: "2026-12-06T21:00:00.000Z",
  tipo: "futbol",
  vistoPrimeraVez: "",
  vistoUltimaVez: "",
  ...cambios,
});

describe("hora de salida", () => {
  it("fútbol: 2 h después; recital: 3 h; redondeado a la media hora", async () => {
    const { horaDeSalida } = await import("../src/notificaciones/calendario.js");
    expect(horaDeSalida({ inicio: "2026-12-06T22:00:00.000Z", tipo: "futbol" }).toISOString()).toBe(
      "2026-12-07T00:00:00.000Z",
    );
    expect(horaDeSalida({ inicio: "2026-12-10T00:15:00.000Z", tipo: "recital" }).toISOString()).toBe(
      "2026-12-10T03:30:00.000Z",
    );
  });
});

describe("calendario .ics", () => {
  it("evento con hora: horario en UTC y alarma 3 h antes", () => {
    const ics = renderIcs([guardado()], ahora);
    expect(ics).toContain("DTSTART:20261206T210000Z");
    expect(ics).toContain("DTEND:20261206T230000Z"); // fútbol: 2 h
    expect(ics).toContain("TRIGGER:-PT3H");
  });

  it("sin hora: día completo y sin alarma", () => {
    const ics = renderIcs([guardado({ horaConfirmada: false })], ahora);
    expect(ics).toContain("DTSTART;VALUE=DATE:20261206");
    expect(ics).not.toContain("VALARM");
  });

  it("suspendido: marcado como cancelado", () => {
    const ics = renderIcs([guardado({ estado: "suspendido" })], ahora);
    expect(ics).toContain("STATUS:CANCELLED");
    expect(ics).toContain("SUMMARY:❌ River");
  });

  it("suscripto: alarma solo para impacto alto", () => {
    const ics = renderIcs([guardado()], ahora, { nombre: "x", impactos: { "thesportsdb:1": "medio" } });
    expect(ics).not.toContain("VALARM");
    expect(ics).toContain("SUMMARY:🟡 River");
  });

  it("ninguna línea supera 75 bytes", () => {
    const largo = guardado({
      titulo: "Un evento con un nombre larguísimo que no entra en una sola línea del calendario",
    });
    const lineas = renderIcs([largo], ahora).split("\r\n");
    expect(lineas.every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
  });
});

describe("sitio de GitHub Pages", () => {
  it("genera la página y el calendario", async () => {
    const carpeta = await mkdtemp(join(tmpdir(), "sitio-"));
    const estado = estadoVacio();
    estado.eventos["thesportsdb:1"] = guardado();
    estado.eventos["indiehoy:pasado"] = guardado({
      fuente: "indiehoy",
      idExterno: "pasado",
      titulo: "Recital que ya fue",
      inicio: "2026-11-20T23:00:00.000Z",
      tipo: "recital",
    });
    estado.salud.indiehoy = { fallasSeguidas: 2, vaciasSeguidas: 0 };
    await generarSitio(estado, ahora, undefined, carpeta);
    const html = await readFile(join(carpeta, "index.html"), "utf8");
    expect(html).toContain("River Plate vs Independiente");
    expect(html).toContain("estadio enorme · operativo policial"); // el porqué
    expect(html).toContain("Lo que pasó en el último mes (1)");
    expect(html).toContain("Alguna fuente está fallando");
    expect(html).toContain("webcal://lucasealonso97.github.io/alerta-eventos/calendario.ics");
    expect(await readFile(join(carpeta, "calendario.ics"), "utf8")).toContain(
      "X-WR-CALNAME:Eventos cerca de casa",
    );
  });
});

describe("feriados", () => {
  it("lee la respuesta de ArgentinaDatos", async () => {
    const { parsearFeriados } = await import("../src/fuentes/feriados.js");
    const f = parsearFeriados([{ fecha: "2027-01-01", tipo: "inamovible", nombre: "Año nuevo" }]);
    expect(f.has("2027-01-01")).toBe(true);
  });
});

describe("clima", () => {
  it("lee la respuesta de Open-Meteo", () => {
    const clima = parsearClima({
      daily: { time: ["2026-12-05", "2026-12-06"], precipitation_probability_max: [10, null] },
    });
    expect(clima.get("2026-12-05")).toBe(10);
    expect(clima.has("2026-12-06")).toBe(false);
  });
});

describe("estado.json", () => {
  it("rechaza un estado roto con un error claro", async () => {
    const ruta = join(await mkdtemp(join(tmpdir(), "estado-")), "estado.json");
    await writeFile(ruta, JSON.stringify({ eventos: { x: { titulo: 3 } } }));
    await expect(cargarEstado(ruta)).rejects.toThrow("no tiene el formato esperado");
  });

  it("completa campos nuevos en estados viejos", async () => {
    const ruta = join(await mkdtemp(join(tmpdir(), "estado-")), "estado.json");
    await writeFile(ruta, JSON.stringify({ eventos: {}, avisos: [] }));
    expect((await cargarEstado(ruta)).salud).toEqual({});
  });
});
