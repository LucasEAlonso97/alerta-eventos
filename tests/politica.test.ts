import { describe, expect, it } from "vitest";
import type { Evento } from "../src/dominio/evento.js";
import { aplicarEventos, type Estado, registrarAvisos, estadoVacio as vacio } from "../src/estado/estado.js";
import { decidirMail } from "../src/notificaciones/politica.js";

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
  return vacio();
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

  it("un domingo sin eventos manda 'semana tranquila' con lo próximo, una sola vez", () => {
    const estado = estadoVacio();
    // Un recital chico (Obras, un sábado): no es "anuncio" porque es de impacto bajo
    const lejano = { ...recitalMartes, idExterno: "lejos", inicio: new Date("2027-01-23T23:00:00Z") };
    const mail = correr(estado, [lejano], DOMINGO);
    expect(mail?.semanaTranquila).toBe(true);
    expect(mail?.asunto).toBe("😌 Semana tranquila: no hay eventos cerca de casa");
    expect(mail?.proximo?.idExterno).toBe("lejos");
    expect(correr(estado, [lejano], DOMINGO)).toBeNull();
  });

  it("un día de semana sin eventos no manda nada", () => {
    expect(correr(estadoVacio(), [], SABADO)).toBeNull();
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

describe("suspensiones", () => {
  it("avisa si se suspende algo que tu vieja ya conocía", () => {
    const estado = estadoVacio();
    correr(estado, [river], SABADO);
    const domingoMediodia = new Date("2026-12-06T15:00:00Z");
    const mail = correr(estado, [{ ...river, estado: "suspendido" }], domingoMediodia);
    expect(mail?.bajas).toHaveLength(1);
    expect(mail?.asunto).toBe("⚠️ Se suspendió: River Plate vs Independiente (Estadio Monumental)");
  });

  it("si desaparece de un listado completo, avisa que ya no figura", () => {
    const estado = estadoVacio();
    const completos = [{ fuente: "test", lugar: "obras" }];
    const domingo = new Date("2026-12-06T23:07:00Z");
    const cambios1 = aplicarEventos(estado, [recitalMartes], domingo, completos);
    const mail1 = decidirMail(estado, cambios1, domingo);
    if (mail1) registrarAvisos(estado, mail1.idsAviso, mail1.eventosMencionados, domingo);
    expect(mail1?.semana).toHaveLength(1); // se mencionó en el resumen

    const lunes = new Date("2026-12-07T23:07:00Z");
    const cambios2 = aplicarEventos(estado, [], lunes, completos);
    const mail2 = decidirMail(estado, cambios2, lunes);
    expect(mail2?.bajas[0]?.motivo).toBe("no-figura");
  });

  it("si el listado no se leyó completo, no da de baja nada", () => {
    const estado = estadoVacio();
    aplicarEventos(estado, [recitalMartes], VIERNES);
    const cambios = aplicarEventos(estado, [], SABADO, []);
    expect(cambios).toHaveLength(0);
  });
});

describe("clima", () => {
  it("la lluvia puede subir un evento a alto y se menciona en el mail", () => {
    const estado = estadoVacio();
    const obrasDomingoLluvia = {
      ...recitalMartes,
      idExterno: "r3",
      inicio: new Date("2026-12-06T23:00:00Z"),
    };
    // Sin lluvia: Obras un domingo es bajo -> no hay aviso
    expect(decidirMail(estado, aplicarEventos(estado, [obrasDomingoLluvia], SABADO), SABADO)).toBeNull();
    // Con 80% de lluvia sigue sin llegar a alto (1 + 1 = 2, medio)
    const clima = { clima: new Map([["2026-12-06", 80]]), feriados: new Set<string>() };
    expect(decidirMail(estado, [], SABADO, clima)).toBeNull();
    // River + lluvia: alto y con la nota de lluvia
    const mail = decidirMail(estado, aplicarEventos(estado, [river], SABADO), SABADO, clima);
    expect(mail?.porque["thesportsdb:2635157"]).toContain("80% de lluvia");
  });
});

describe("corridas atrasadas de GitHub Actions", () => {
  it("la corrida del sábado que arranca el domingo a la 1 igual avisa el partido del domingo", () => {
    const domingo1am = new Date("2026-12-06T04:15:00Z");
    const mail = correr(estadoVacio(), [river], domingo1am);
    expect(mail?.manana.map((e) => e.titulo)).toEqual(["River Plate vs Independiente"]);
  });

  it("el resumen del domingo sale aunque la corrida arranque el lunes de madrugada", () => {
    const lunes3am = new Date("2026-12-07T06:00:00Z");
    const mail = correr(estadoVacio(), [recitalMartes], lunes3am);
    expect(mail?.semana.map((e) => e.titulo)).toEqual(["Recital en Obras"]);
  });
});

describe("corridas MUY atrasadas", () => {
  it("si la corrida arranca al mediodía, avisa lo de esta noche como 'Hoy'", () => {
    const domingoMediodia = new Date("2026-12-06T15:00:00Z"); // 12:00, River a las 18:00
    const mail = correr(estadoVacio(), [river], domingoMediodia);
    expect(mail?.asunto).toBe("🔴 Hoy: River Plate vs Independiente a las 18:00 (Estadio Monumental)");
  });
});

describe("ids que cambian (Indie Hoy renombró el slug de Airbag)", () => {
  const airbag = (slug: string): Evento => ({
    fuente: "indiehoy",
    idExterno: slug,
    titulo: "Airbag en River",
    lugar: "monumental",
    inicio: new Date("2026-12-11T23:00:00Z"),
    tipo: "recital",
  });
  const completos = [{ fuente: "indiehoy", lugar: "monumental" }];

  it("un slug nuevo para el mismo evento no genera 'ya no figura' ni un aviso repetido", () => {
    const estado = estadoVacio();
    const jueves = new Date("2026-12-10T23:07:00Z");
    const c1 = aplicarEventos(estado, [airbag("airbag-river")], jueves, completos);
    const m1 = decidirMail(estado, c1, jueves);
    if (m1) registrarAvisos(estado, m1.idsAviso, m1.eventosMencionados, jueves);
    expect(m1?.manana).toHaveLength(1);

    // Al rato, el sitio lo lista con otro slug
    const c2 = aplicarEventos(estado, [airbag("airbag-estadio-river-plate")], jueves, completos);
    expect(c2).toEqual([]);
    expect(decidirMail(estado, c2, jueves)).toBeNull();
    expect(Object.keys(estado.eventos)).toEqual(["indiehoy:airbag-estadio-river-plate"]);
  });

  it("si el sitio lista el mismo evento dos veces, queda uno solo", () => {
    const estado = estadoVacio();
    aplicarEventos(
      estado,
      [airbag("airbag-en-river"), airbag("airbag-estadio-river-plate")],
      VIERNES,
      completos,
    );
    expect(Object.keys(estado.eventos)).toHaveLength(1);
  });
});

describe("recién anunciados en el resumen del domingo", () => {
  const show = (id: string, dia: string): Evento => ({
    fuente: "indiehoy",
    idExterno: id,
    titulo: "U2 en Argentina",
    lugar: "monumental",
    inicio: new Date(`${dia}T23:00:00Z`),
    tipo: "recital",
  });
  const u2 = [show("u2-1", "2027-03-23"), show("u2-2", "2027-03-25")];

  it("un show grande que apareció esta semana se anuncia una sola vez, agrupado", () => {
    const estado = estadoVacio();
    aplicarEventos(estado, u2, new Date("2027-01-06T23:00:00Z")); // aparece el miércoles
    const domingo = new Date("2027-01-10T23:07:00Z");
    const mail = correr(estado, u2, domingo);
    expect(mail?.anunciados).toHaveLength(1);
    expect(mail?.anunciados[0]?.fechas).toHaveLength(2);
    expect(mail?.asunto).toBe("😌 Semana tranquila · 🆕 Se anunció: U2 en Argentina");

    // El domingo siguiente ya no es novedad
    const otroDomingo = new Date("2027-01-17T23:07:00Z");
    expect(correr(estado, u2, otroDomingo)?.anunciados ?? []).toHaveLength(0);
  });

  it("lo que se conocía hace más de una semana no se anuncia", () => {
    const estado = estadoVacio();
    aplicarEventos(estado, u2, new Date("2026-12-20T23:00:00Z"));
    expect(correr(estado, u2, new Date("2027-01-10T23:07:00Z"))?.anunciados).toEqual([]);
  });
});
