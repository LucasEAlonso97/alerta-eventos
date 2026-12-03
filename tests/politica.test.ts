import { describe, expect, it } from "vitest";
import { aplicarEventos, registrarAvisos, type Estado } from "../src/estado/estado.js";
import { decidirMail } from "../src/notificaciones/politica.js";
import type { Evento } from "../src/dominio/evento.js";

// Corridas a las 20:07 de Buenos Aires (23:07 UTC)
const VIERNES = new Date("2026-12-04T23:07:00Z");
const SABADO = new Date("2026-12-05T23:07:00Z");
const DOMINGO = new Date("2026-12-06T23:07:00Z");

const river: Evento = {
  fuente: "thesportsdb",
  idExterno: "2635157",
  titulo: "River Plate vs Independiente",
  lugar: "monumental",
  inicio: new Date("2026-12-06T21:00:00Z"), // domingo 18:00 BA
  tipo: "futbol",
};

const recitalMartes: Evento = {
  fuente: "test",
  idExterno: "r1",
  titulo: "Recital en Obras",
  lugar: "obras",
  inicio: new Date("2026-12-08T23:00:00Z"), // martes 20:00 BA
  tipo: "recital",
};

function estadoVacio(): Estado {
  return { eventos: {}, avisos: [] };
}

// Simula una corrida completa: aplica eventos, decide y "envía"
function correr(estado: Estado, eventos: Evento[], ahora: Date) {
  const cambios = aplicarEventos(estado, eventos, ahora);
  const mail = decidirMail(estado, cambios, ahora);
  if (mail) registrarAvisos(estado, mail.idsAviso, mail.eventosMencionados, ahora);
  return mail;
}

describe("política de envío", () => {
  it("el viernes no avisa un partido del domingo", () => {
    const estado = estadoVacio();
    expect(correr(estado, [river], VIERNES)).toBeNull();
  });

  it("el sábado avisa el partido de mañana", () => {
    const estado = estadoVacio();
    const mail = correr(estado, [river], SABADO);
    expect(mail?.manana.map((e) => e.titulo)).toEqual(["River Plate vs Independiente"]);
    expect(mail?.asunto).toBe("🔴 Mañana: River Plate vs Independiente a las 18:00 (Estadio Monumental)");
  });

  it("no manda dos veces el mismo aviso (idempotencia)", () => {
    const estado = estadoVacio();
    expect(correr(estado, [river], SABADO)).not.toBeNull();
    expect(correr(estado, [river], SABADO)).toBeNull();
  });

  it("no manda aviso del día anterior para eventos de impacto bajo", () => {
    const obrasSabado = { ...recitalMartes, idExterno: "r2", inicio: new Date("2026-12-05T23:00:00Z") };
    expect(correr(estadoVacio(), [obrasSabado], VIERNES)).toBeNull();
  });

  it("el domingo manda el resumen semanal, sin incluir lo que ya pasó", () => {
    const estado = estadoVacio();
    const mail = correr(estado, [river, recitalMartes], DOMINGO);
    expect(mail?.semana.map((e) => e.titulo)).toEqual(["Recital en Obras"]);
    expect(mail?.asunto).toBe("📅 Esta semana hay 1 evento cerca de casa");
  });

  it("un domingo sin eventos no manda nada", () => {
    expect(correr(estadoVacio(), [], DOMINGO)).toBeNull();
  });

  it("avisa un cambio de horario de algo que ya se había avisado", () => {
    const estado = estadoVacio();
    correr(estado, [river], SABADO); // se avisa el sábado a la noche
    const reprogramado = { ...river, inicio: new Date("2026-12-06T23:30:00Z") }; // 20:30
    const mail = correr(estado, [reprogramado], new Date("2026-12-06T13:00:00Z"));
    expect(mail?.cambios).toHaveLength(1);
    expect(mail?.asunto).toContain("⚠️ Cambio");
    expect(mail?.asunto).toContain("20:30");
  });

  it("no avisa cambios de eventos que tu vieja nunca conoció", () => {
    const estado = estadoVacio();
    correr(estado, [recitalMartes], VIERNES); // se registra pero no se avisa
    const movido = { ...recitalMartes, inicio: new Date("2026-12-07T23:00:00Z") };
    expect(correr(estado, [movido], new Date("2026-12-05T15:00:00Z"))).toBeNull();
  });

  it("si un evento se posterga, avisa el cambio y después el recordatorio del día anterior", () => {
    const estado = estadoVacio();
    correr(estado, [river], SABADO);
    const postergado = { ...river, inicio: new Date("2026-12-09T21:00:00Z") }; // miércoles

    const lunes = new Date("2026-12-07T23:07:00Z");
    const mailLunes = correr(estado, [postergado], lunes);
    expect(mailLunes?.cambios.map((c) => c.evento.titulo)).toEqual(["River Plate vs Independiente"]);

    const martes = new Date("2026-12-08T23:07:00Z");
    const mailMartes = correr(estado, [postergado], martes);
    expect(mailMartes?.manana.map((e) => e.titulo)).toEqual(["River Plate vs Independiente"]);
  });
});

describe("hora a confirmar", () => {
  const recital: Evento = {
    fuente: "indiehoy",
    idExterno: "recital",
    titulo: "Recital",
    lugar: "monumental",
    inicio: new Date("2026-12-05T23:00:00Z"), // sábado 20:00 provisorio
    tipo: "recital",
    horaConfirmada: false,
  };

  it("cuando se confirma la hora el mismo día, no lo avisa como cambio", () => {
    const estado = estadoVacio();
    const mail = correr(estado, [recital], VIERNES); // aviso del día anterior, sin hora
    expect(mail?.asunto).toBe("🔴 Mañana: Recital (Estadio Monumental)");
    const confirmado = { ...recital, inicio: new Date("2026-12-05T22:00:00Z"), horaConfirmada: true };
    expect(correr(estado, [confirmado], new Date("2026-12-05T13:00:00Z"))).toBeNull();
  });
});
