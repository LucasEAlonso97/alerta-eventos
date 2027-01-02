import { describe, expect, it } from "vitest";
import type { EventoGuardado } from "../src/estado/estado.js";
import { leerConfigMail, renderHtml, renderTexto, textoAlerta } from "../src/notificaciones/mail.js";
import type { ContenidoMail } from "../src/notificaciones/politica.js";

const evento = (cambios: Partial<EventoGuardado> = {}): EventoGuardado => ({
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

const mail = (cambios: Partial<ContenidoMail>): ContenidoMail => ({
  asunto: "x",
  bajas: [],
  cambios: [],
  manana: [],
  semana: [],
  semanaTranquila: false,
  anunciados: [],
  impactos: {},
  porque: {},
  hoy: "2026-12-05",
  idsAviso: [],
  eventosMencionados: [],
  ...cambios,
});

describe("contenido del mail", () => {
  it("mañana: hora, desde cuándo se complica y por qué", () => {
    const m = mail({ manana: [evento()], porque: { "thesportsdb:1": ["estadio enorme", "70% de lluvia"] } });
    const texto = renderTexto(m);
    expect(texto).toContain("🔴 MAÑANA");
    expect(texto).toContain("River Plate vs Independiente — 18:00 — Estadio Monumental");
    expect(texto).toContain("se complica desde las 15:00 y de nuevo a la salida, tipo 20:00");
    expect(texto).toContain("Todos los próximos eventos: https://lucasealonso97.github.io/alerta-eventos/");
    expect(renderHtml(m)).toContain("Ver todos los próximos eventos →");
    expect(texto).toContain("Por qué: estadio enorme · 70% de lluvia");
    expect(renderHtml(m)).toContain("Por qué: estadio enorme · 70% de lluvia");
    expect(texto).toContain("Respondé este mail");
    expect(renderHtml(m)).toContain("<b>18:00</b>");
  });

  it("sin hora confirmada avisa que hay que estar atento", () => {
    const texto = renderTexto(mail({ manana: [evento({ horaConfirmada: false })] }));
    expect(texto).toContain("hora a confirmar");
    expect(texto).toContain("Todavía no confirmaron la hora");
  });

  it("cambios muestran antes y ahora", () => {
    const m = mail({
      cambios: [
        {
          evento: evento({ inicio: "2026-12-06T23:30:00.000Z" }),
          antes: { inicio: "2026-12-06T21:00:00.000Z", lugar: "monumental" },
        },
      ],
    });
    expect(renderTexto(m)).toContain("Antes: domingo 6/12, 18:00");
    expect(renderHtml(m)).toContain("Ahora: <b>domingo 6/12, 20:30</b>");
  });

  it("suspendidos y resumen semanal con colores", () => {
    const m = mail({
      bajas: [{ evento: evento(), motivo: "no-figura" }],
      semana: [evento({ idExterno: "2", titulo: "Maná" })],
      impactos: { "thesportsdb:2": "alto" },
    });
    expect(renderTexto(m)).toContain("Ya no figura en la agenda");
    expect(renderTexto(m)).toContain("🔴 Maná");
    expect(renderHtml(m)).toContain("<s>River Plate vs Independiente</s>");
  });

  it("escapa HTML de los títulos", () => {
    expect(renderHtml(mail({ semana: [evento({ titulo: "<script>" })] }))).toContain("&lt;script&gt;");
  });
});

describe("configuración y alertas", () => {
  it("sin credenciales no hay config (modo prueba)", () => {
    expect(leerConfigMail({})).toBeNull();
  });

  it("lee destinatarios, saca espacios de la contraseña y usa tu Gmail como admin", () => {
    expect(
      leerConfigMail({
        GMAIL_USER: "yo@gmail.com",
        GMAIL_APP_PASSWORD: "abcd efgh",
        MAIL_DESTINO: "a@x.com, b@y.com",
      }),
    ).toEqual({
      usuario: "yo@gmail.com",
      contrasena: "abcdefgh",
      destinos: ["a@x.com", "b@y.com"],
      admin: "yo@gmail.com",
    });
  });

  it("textos de alerta", () => {
    expect(textoAlerta({ tipo: "problema", fuente: "indiehoy", detalle: "falló" }).asunto).toContain(
      "problema",
    );
    expect(textoAlerta({ tipo: "recuperada", fuente: "indiehoy" }).asunto).toContain("volvió a funcionar");
  });
});

describe("semana tranquila", () => {
  it("dice que no hay nada y cuál es lo próximo", () => {
    const m = mail({
      semanaTranquila: true,
      proximo: evento({ titulo: "River Plate vs Inter Miami", inicio: "2027-01-20T23:00:00.000Z" }),
    });
    expect(renderTexto(m)).toContain("SEMANA TRANQUILA");
    expect(renderTexto(m)).toContain("Lo próximo: River Plate vs Inter Miami — miércoles 20/1, 20:00");
    expect(renderHtml(m)).toContain("Semana tranquila");
  });
});

describe("recién anunciados", () => {
  it("agrupa un show con varias fechas en una línea", () => {
    const fechas = ["2027-03-23", "2027-03-25", "2027-03-27", "2027-03-29"].map((d, i) =>
      evento({
        idExterno: `u2-${i}`,
        titulo: "U2 en Argentina",
        inicio: `${d}T23:00:00.000Z`,
        tipo: "recital",
      }),
    );
    const m = mail({
      anunciados: [{ titulo: "U2 en Argentina", lugar: "monumental", fechas }],
      impactos: { "thesportsdb:u2-0": "alto" },
    });
    expect(renderTexto(m)).toContain("🔴 U2 en Argentina — 23, 25, 27 y 29/3 — Estadio Monumental");
    expect(renderHtml(m)).toContain("Recién anunciados");
  });
});
