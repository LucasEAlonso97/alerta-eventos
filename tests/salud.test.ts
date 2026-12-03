import { describe, expect, it } from "vitest";
import { estadoVacio } from "../src/estado/estado.js";
import { actualizarSalud } from "../src/monitoreo/salud.js";

const ahora = new Date("2026-12-03T23:07:00Z");
const ok = (n: number) => ({ eventos: Array(n).fill({}), advertencias: [], lugaresCompletos: [] });
const conAdvertencia = { eventos: [], advertencias: ["no se pudo leer"], lugaresCompletos: [] };
const scraper = { nombre: "indiehoy", puedeEstarVacia: false };

describe("monitoreo de fuentes", () => {
  it("una falla aislada no alerta; dos seguidas sí, y una sola vez", () => {
    const estado = estadoVacio();
    expect(actualizarSalud(estado, scraper, new Error("timeout"), ahora)).toBeNull();
    expect(actualizarSalud(estado, scraper, new Error("timeout"), ahora)?.tipo).toBe("problema");
    expect(actualizarSalud(estado, scraper, new Error("timeout"), ahora)).toBeNull();
  });

  it("avisa cuando se recupera", () => {
    const estado = estadoVacio();
    actualizarSalud(estado, scraper, conAdvertencia, ahora);
    actualizarSalud(estado, scraper, conAdvertencia, ahora);
    expect(actualizarSalud(estado, scraper, ok(5), ahora)).toEqual({
      tipo: "recuperada",
      fuente: "indiehoy",
    });
  });

  it("tres corridas sin eventos en un scraper = probablemente cambió el sitio", () => {
    const estado = estadoVacio();
    actualizarSalud(estado, scraper, ok(0), ahora);
    actualizarSalud(estado, scraper, ok(0), ahora);
    const alerta = actualizarSalud(estado, scraper, ok(0), ahora);
    expect(alerta?.tipo === "problema" && alerta.detalle).toContain("no trae eventos");
  });

  it("una fuente que puede estar vacía (fútbol en el receso) no alerta por eso", () => {
    const estado = estadoVacio();
    const futbol = { nombre: "thesportsdb", puedeEstarVacia: true };
    for (let i = 0; i < 5; i++) expect(actualizarSalud(estado, futbol, ok(0), ahora)).toBeNull();
  });
});
