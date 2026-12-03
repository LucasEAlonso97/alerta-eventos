import { mkdir, writeFile } from "node:fs/promises";
import { theSportsDb } from "./fuentes/thesportsdb.js";
import { indieHoy } from "./fuentes/indiehoy.js";
import type { Evento } from "./dominio/evento.js";
import {
  aplicarEventos,
  clave,
  cargarEstado,
  guardarEstado,
  limpiarViejos,
  registrarAvisos,
} from "./estado/estado.js";
import { decidirMail, nombreLugar } from "./notificaciones/politica.js";
import { enviarMail, leerConfigMail, renderHtml, renderTexto } from "./notificaciones/mail.js";
import { fechaHoraDeEvento, formatearFechaHora } from "./util/fechas.js";
import { calcularImpactos, EMOJI_IMPACTO } from "./dominio/impacto.js";

const fuentes = [theSportsDb, indieHoy];

// Para simular otro momento: AHORA="2026-12-05T23:07:00Z" npm start
const ahora = process.env.AHORA ? new Date(process.env.AHORA) : new Date();
const enCI = process.env.CI === "true";

function describir(e: Evento): string {
  const guardado = { ...e, inicio: e.inicio.toISOString() };
  const nivel = impactos.get(clave(e))?.nivel ?? "bajo";
  return `${EMOJI_IMPACTO[nivel]} ${e.titulo} — ${fechaHoraDeEvento(guardado)} — ${nombreLugar(e.lugar)}`;
}

console.log(`Corrida: ${formatearFechaHora(ahora)} (hora de Buenos Aires)`);
const estado = await cargarEstado();

// 1. Traer eventos. Si una fuente falla, seguimos con las demás:
//    mejor avisar con lo que hay que no avisar nada.
const eventos: Evento[] = [];
for (const fuente of fuentes) {
  try {
    eventos.push(...(await fuente.obtenerEventos()));
  } catch (err) {
    console.warn(`${enCI ? "::warning::" : "⚠️  "}La fuente ${fuente.nombre} falló: ${(err as Error).message}`);
  }
}

// 2. Comparar contra lo guardado
const cambios = aplicarEventos(estado, eventos, ahora);
const impactos = calcularImpactos(Object.values(estado.eventos), clave);
if (cambios.length === 0) console.log("Sin novedades en las fuentes.");
for (const c of cambios) {
  if (c.tipo === "nuevo") console.log(`🆕 ${describir(c.evento)}`);
  else console.log(`✏️  ${describir(c.evento)}  (cambió: ${c.campos.join(", ")})`);
}

// 3. Decidir si hoy hay mail
const mail = decidirMail(estado, cambios, ahora);
let guardarAvisos = false;

if (!mail) {
  console.log("Nada para avisar hoy.");
} else {
  const config = leerConfigMail();
  if (config) {
    await enviarMail(mail, config, ahora);
    // No logueamos destinatarios ni contenido: los logs de Actions pueden ser públicos
    console.log(`📧 Mail enviado (${mail.eventosMencionados.length} evento/s).`);
    guardarAvisos = true;
  } else if (enCI) {
    throw new Error("Faltan los secretos GMAIL_USER, GMAIL_APP_PASSWORD o MAIL_DESTINO.");
  } else {
    // Modo prueba local: mostramos el mail y NO lo registramos como enviado
    await mkdir("salida", { recursive: true });
    await writeFile("salida/ultimo-mail.html", renderHtml(mail), "utf8");
    console.log("\n--- MODO PRUEBA (no hay credenciales de mail) ---");
    console.log(`Asunto: ${mail.asunto}\n`);
    console.log(renderTexto(mail));
    console.log("Vista previa: salida/ultimo-mail.html");
  }
}

// 4. Registrar avisos (solo si el mail salió) y guardar.
//    Si el envío falló, el script cortó arriba y el estado NO se guarda:
//    la próxima corrida vuelve a intentar.
if (mail && guardarAvisos) {
  registrarAvisos(estado, mail.idsAviso, mail.eventosMencionados, ahora);
}
const borrados = limpiarViejos(estado, ahora);
if (borrados > 0) console.log(`🧹 ${borrados} evento(s) viejo(s) borrado(s)`);
await guardarEstado(estado);
