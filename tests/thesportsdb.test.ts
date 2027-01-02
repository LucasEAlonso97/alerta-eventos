import { describe, expect, it } from "vitest";
import { aEvento, crearTheSportsDb, type PartidoApi, parsearRespuesta } from "../src/fuentes/thesportsdb.js";
import { fechaHoraDeEvento } from "../src/util/fechas.js";

// Partido real (River vs Independiente) tal como lo devolvió la API
const partido: PartidoApi = {
  idEvent: "2635157",
  strEvent: "River Plate vs Independiente",
  dateEvent: "2026-12-06",
  strTime: "21:00:00",
  dateEventLocal: "2026-12-06",
  strTimeLocal: "18:00:00",
  idVenue: "28463",
  strStatus: "",
  strPostponed: "no",
};

const mostrar = (p: PartidoApi) => {
  const e = aEvento(p);
  return e && fechaHoraDeEvento({ inicio: e.inicio.toISOString(), horaConfirmada: e.horaConfirmada });
};

describe("TheSportsDB: horas", () => {
  it("convierte UTC sin Z a hora de Buenos Aires", () => {
    expect(mostrar(partido)).toBe("domingo 6/12, 18:00");
  });

  it("un partido a las 21 h de Buenos Aires (00:00 UTC) tiene hora confirmada", () => {
    const p = { ...partido, dateEvent: "2026-12-07", strTime: "00:00:00", strTimeLocal: "21:00:00" };
    expect(mostrar(p)).toBe("domingo 6/12, 21:00");
  });

  it("00:00 en UTC y en local = hora a confirmar, en el día local", () => {
    const p = { ...partido, strTime: "00:00:00", strTimeLocal: "00:00:00" };
    expect(aEvento(p)?.horaConfirmada).toBe(false);
    expect(mostrar(p)).toBe("domingo 6/12, hora a confirmar");
  });

  it("sin hora en absoluto = hora a confirmar", () => {
    expect(aEvento({ ...partido, strTime: null, strTimeLocal: null })?.horaConfirmada).toBe(false);
  });
});

describe("TheSportsDB: estados y filtros", () => {
  it.each([
    [{ strPostponed: "yes" }, "suspendido"],
    [{ strStatus: "Postponed" }, "suspendido"],
    [{ strStatus: "Match Cancelled" }, "cancelado"],
    [{}, "programado"],
  ])("%o -> %s", (cambios, esperado) => {
    expect(aEvento({ ...partido, ...cambios })?.estado).toBe(esperado);
  });

  it("descarta partidos en estadios que no seguimos", () => {
    expect(aEvento({ ...partido, idVenue: "99999" })).toBeNull();
  });
});

describe("TheSportsDB: validación", () => {
  it("events null es una respuesta válida sin partidos", () => {
    expect(parsearRespuesta({ events: null })).toEqual({ partidos: [], advertencias: [] });
  });

  it("una respuesta con otra forma genera advertencia en vez de romper", () => {
    const r = parsearRespuesta({ error: "rate limit" });
    expect(r.partidos).toEqual([]);
    expect(r.advertencias[0]).toContain("respuesta inesperada");
  });

  it("descarta un partido con fecha inválida y sigue con los demás", () => {
    const r = parsearRespuesta({ events: [partido, { ...partido, idEvent: "2", dateEvent: "mañana" }] });
    expect(r.partidos).toHaveLength(1);
    expect(r.advertencias).toHaveLength(1);
  });

  it("si un equipo falla, los demás siguen y queda la advertencia", async () => {
    const fuente = crearTheSportsDb({
      pausaMs: 0,
      pedir: async (url) => {
        if (url.includes("135171")) return { events: [partido] };
        if (url.includes("137775")) throw new Error("timeout");
        return { events: null };
      },
    });
    const r = await fuente.obtenerEventos();
    expect(r.eventos).toHaveLength(1);
    expect(r.advertencias).toEqual(["platense: timeout"]);
  });
});
