import { describe, expect, it } from "vitest";
import { calcularImpacto, type DatosImpacto } from "../src/dominio/impacto.js";

const evento = (cambios: Partial<DatosImpacto>): DatosImpacto => ({
  tipo: "recital",
  lugar: "obras",
  titulo: "Recital",
  inicio: "2026-12-05T23:00:00.000Z", // sábado 20:00
  ...cambios,
});

describe("impacto en la zona", () => {
  it("cualquier cosa en el Monumental es alto", () => {
    expect(calcularImpacto(evento({ lugar: "monumental" })).nivel).toBe("alto");
  });

  it("River contra un rival convocante suma motivos", () => {
    const r = calcularImpacto(
      evento({
        tipo: "futbol",
        lugar: "monumental",
        titulo: "River Plate vs Independiente",
        inicio: "2026-12-06T21:00:00.000Z", // domingo 18:00
      }),
    );
    expect(r.nivel).toBe("alto");
    expect(r.motivos).toContain("rival convocante (+1)");
  });

  it("un recital en Obras un sábado es bajo", () => {
    expect(calcularImpacto(evento({})).nivel).toBe("bajo");
  });

  it("un recital en Obras un martes a las 20 es medio (hora pico)", () => {
    const r = calcularImpacto(evento({ inicio: "2026-12-08T23:00:00.000Z" }));
    expect(r.nivel).toBe("medio");
    expect(r.motivos).toContain("día de semana en hora pico (+1)");
  });

  it("Platense contra Boca es alto; contra un equipo chico, medio", () => {
    const base = { tipo: "futbol" as const, lugar: "platense", inicio: "2026-12-06T21:00:00.000Z" };
    expect(calcularImpacto(evento({ ...base, titulo: "Platense vs Boca Juniors" })).nivel).toBe("alto");
    expect(calcularImpacto(evento({ ...base, titulo: "Platense vs Sarmiento" })).nivel).toBe("medio");
  });

  it("sin hora confirmada no suma por hora pico", () => {
    const r = calcularImpacto(evento({ inicio: "2026-12-08T23:00:00.000Z", horaConfirmada: false }));
    expect(r.nivel).toBe("bajo");
  });
});

describe("eventos el mismo día", () => {
  it("dos eventos medianos el mismo día suben de nivel", async () => {
    const { calcularImpactos } = await import("../src/dominio/impacto.js");
    const obras = evento({ titulo: "Recital Obras" }); // bajo solo
    const hipico = evento({ lugar: "hipico", titulo: "Festival Hípico" }); // medio solo
    const r = calcularImpactos([obras, hipico], (e) => e.titulo);
    expect(r.get("Recital Obras")?.nivel).toBe("medio");
    expect(r.get("Festival Hípico")?.nivel).toBe("medio");
    expect(r.get("Festival Hípico")?.puntos).toBe(3);
  });
});

describe("Selección y ascenso", () => {
  it("la Selección en el Monumental es alto y lo explica", () => {
    const r = calcularImpacto(evento({ tipo: "futbol", lugar: "monumental", titulo: "Argentina vs Brazil" }));
    expect(r.nivel).toBe("alto");
    expect(r.motivos).toContain("partido de la Selección (+1)");
  });

  it("Defensores de local un sábado es medio", () => {
    const r = calcularImpacto(
      evento({ tipo: "futbol", lugar: "defensores", titulo: "Defensores de Belgrano vs Almagro" }),
    );
    expect(r.nivel).toBe("medio");
  });
});

describe("feriados y etiquetas", () => {
  it("un evento en feriado suma y no cuenta como hora pico", () => {
    const r = calcularImpacto(evento({ inicio: "2026-12-08T23:00:00.000Z" }), { feriado: "feriado" });
    expect(r.motivos).toContain("feriado (+1)");
    expect(r.motivos.some((m) => m.includes("hora pico"))).toBe(false);
  });

  it("la víspera de feriado suma", async () => {
    const { calcularImpactos } = await import("../src/dominio/impacto.js");
    const e = evento({ inicio: "2026-12-31T23:00:00.000Z" }); // 31/12, víspera de Año Nuevo
    const r = calcularImpactos([e], () => "x", { clima: new Map(), feriados: new Set(["2027-01-01"]) });
    expect(r.get("x")?.etiquetas).toContain("víspera de feriado");
  });

  it("las etiquetas son legibles para cualquiera", () => {
    const r = calcularImpacto(
      evento({
        tipo: "futbol",
        lugar: "monumental",
        titulo: "River Plate vs Boca Juniors",
        inicio: "2026-12-06T21:00:00.000Z",
      }),
      { probabilidadLluvia: 70 },
    );
    expect(r.etiquetas).toEqual([
      "estadio enorme",
      "operativo policial",
      "rival con mucha hinchada",
      "70% de lluvia",
    ]);
  });
});
