import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  crearIndieHoy,
  deducirDia,
  extraerHora,
  parsearDetalle,
  parsearListado,
} from "../src/fuentes/indiehoy.js";
import { fechaHoraDeEvento } from "../src/util/fechas.js";

// HTML real guardado del sitio: los tests no dependen de que Indie Hoy esté arriba
const fixture = (nombre: string) => readFileSync(`tests/fixtures/${nombre}`, "utf8");
const JUEVES_3_DIC = new Date("2026-12-03T14:00:00Z");

describe("deducirDia", () => {
  it("usa el año actual si la fecha todavía no pasó", () => {
    expect(deducirDia("sábado, 5  diciembre", JUEVES_3_DIC)).toBe("2026-12-05");
  });
  it("pasa al año siguiente si la fecha ya pasó", () => {
    expect(deducirDia("sábado, 20  febrero", JUEVES_3_DIC)).toBe("2027-02-20");
  });
  it("usa el día de la semana para desempatar", () => {
    // el 18 de abril cae domingo en 2027, no en 2026
    expect(deducirDia("domingo, 18  abril", JUEVES_3_DIC)).toBe("2027-04-18");
  });
  it("devuelve null si no entiende el texto", () => {
    expect(deducirDia("próximamente", JUEVES_3_DIC)).toBeNull();
  });
});

describe("extraerHora", () => {
  it.each([
    ["se presentará el sábado a las 19 h en Obras", "19:00"],
    ["a las 21:30 hs", "21:30"],
    ["a las 20.30 horas", "20:30"],
    ["a las 21:00", "21:00"],
    ["entradas a la venta", undefined],
  ])("%s -> %s", (texto, esperado) => {
    expect(extraerHora(texto)).toBe(esperado);
  });
});

describe("parsearListado", () => {
  it("lee los eventos de Obras con año deducido", () => {
    const items = parsearListado(fixture("indiehoy-obras.html"), JUEVES_3_DIC);
    expect(items).toHaveLength(6);
    expect(items[1]).toEqual({
      url: "https://indiehoy.com/agenda/daniel-caesar-en-argentina/",
      slug: "daniel-caesar-en-argentina",
      titulo: "Daniel Caesar en Argentina",
      dia: "2026-12-05",
    });
    expect(items.map((i) => i.dia)).toEqual([
      "2026-12-04",
      "2026-12-05",
      "2026-12-18",
      "2027-02-20",
      "2027-04-18",
      "2027-05-11",
    ]);
  });

  it("la página del Monumental tiene la misma estructura", () => {
    const items = parsearListado(fixture("indiehoy-river.html"), JUEVES_3_DIC);
    expect(items.map((i) => i.titulo)).toContain("Maná en Argentina");
    // Cuatro funciones de U2: cuatro eventos distintos (slugs distintos)
    const u2 = items.filter((i) => i.titulo === "U2 en Argentina");
    expect(new Set(u2.map((i) => i.slug)).size).toBe(4);
  });
});

describe("parsearDetalle", () => {
  it("saca la fecha del JSON-LD y la hora del texto", () => {
    expect(parsearDetalle(fixture("indiehoy-evento-caesar.html"))).toEqual({
      dia: "2026-12-05",
      hora: "19:00",
    });
  });
});

describe("adaptador completo (sin red)", () => {
  it("arma eventos con hora solo para los próximos días", async () => {
    const paginas: Record<string, string> = {
      "https://indiehoy.com/lugares/estadio-river-plate/": fixture("indiehoy-river.html"),
      "https://indiehoy.com/lugares/estadio-obras-sanitarias/": fixture("indiehoy-obras.html"),
      "https://indiehoy.com/agenda/daniel-caesar-en-argentina/": fixture("indiehoy-evento-caesar.html"),
    };
    const pedidos: string[] = [];
    const fuente = crearIndieHoy({
      pausaMs: 0,
      ahora: () => JUEVES_3_DIC,
      pedir: async (url) => {
        pedidos.push(url);
        const html = paginas[url];
        if (!html) throw new Error("404");
        return html;
      },
    });

    const { eventos, advertencias, lugaresCompletos } = await fuente.obtenerEventos();
    const caesar = eventos.find((e) => e.idExterno === "daniel-caesar-en-argentina");
    expect(caesar?.lugar).toBe("obras");
    expect(caesar?.horaConfirmada).toBe(true);
    expect(fechaHoraDeEvento({ inicio: caesar!.inicio.toISOString() })).toBe("sábado 5/12, 19:00");

    // Un evento lejano no pide detalle y queda con hora a confirmar
    const u2 = eventos.find((e) => e.idExterno === "u2-argentina-2027");
    expect(u2?.horaConfirmada).toBe(false);
    expect(pedidos).not.toContain("https://indiehoy.com/agenda/u2-argentina-2027/");

    // Si falla un detalle (Néstor en Bloque no está en el fixture), el evento igual aparece
    expect(eventos.some((e) => e.idExterno === "nestor-en-bloque-en-obras")).toBe(true);
    // Los lugares sin fixture (404) se saltean sin romper el resto, pero quedan como advertencia
    expect(eventos).toHaveLength(14);
    expect(lugaresCompletos).toEqual(["monumental", "obras"]);
    expect(advertencias.some((a) => a.includes("tecnopolis"))).toBe(true);
  });
});
