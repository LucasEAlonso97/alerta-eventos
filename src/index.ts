// Una corrida completa: traer eventos, detectar novedades, avisar y publicar.

import { mkdir, writeFile } from "node:fs/promises";
import type { Evento } from "./dominio/evento.js";
import type { Entorno } from "./dominio/impacto.js";
import { calcularImpactos, EMOJI_IMPACTO } from "./dominio/impacto.js";
import {
  aplicarEventos,
  cargarEstado,
  clave,
  guardarEstado,
  limpiarViejos,
  registrarAvisos,
} from "./estado/estado.js";
import { obtenerClima } from "./fuentes/clima.js";
import { obtenerFeriados } from "./fuentes/feriados.js";
import type { Fuente, ResultadoFuente } from "./fuentes/fuente.js";
import { indieHoy } from "./fuentes/indiehoy.js";
import { theSportsDb } from "./fuentes/thesportsdb.js";
import { type Alerta, actualizarSalud } from "./monitoreo/salud.js";
import {
  enviarAlerta,
  enviarMail,
  leerConfigMail,
  renderHtml,
  renderTexto,
  textoAlerta,
} from "./notificaciones/mail.js";
import { decidirMail, nombreLugar, TEXTO_BAJA } from "./notificaciones/politica.js";
import { generarSitio } from "./publicar/sitio.js";
import {
  diaDeSemana,
  diaLocal,
  fechaHoraDeEvento,
  fechaLocal,
  formatearFechaHora,
  sumarDias,
} from "./util/fechas.js";

// Domingo próximo a las 20:07 (o hoy, si es domingo)
function proximoDomingo(desde: Date): Date {
  const hoy = diaLocal(desde);
  return fechaLocal(sumarDias(hoy, (7 - diaDeSemana(hoy)) % 7), "20:07");
}

const fuentes: Fuente[] = [theSportsDb, indieHoy];

// Para simular otro momento: AHORA="2026-12-05T23:07:00Z" npm start
const ahora = process.env.AHORA ? new Date(process.env.AHORA) : new Date();
const enCI = process.env.CI === "true";
// Modo prueba: el mail va solo al admin, con "[PRUEBA]" en el asunto, y no se
// registra ningún aviso (el workflow tampoco commitea el estado).
const prueba = process.env.PRUEBA === "true";
const advertir = (msg: string) => console.warn(`${enCI ? "::warning::" : "⚠️  "}${msg}`);

console.log(`Corrida: ${formatearFechaHora(ahora)} (hora de Buenos Aires)`);
const estado = await cargarEstado();
const config = leerConfigMail();

// 1. Traer eventos. Si una fuente falla, seguimos con las demás:
//    mejor avisar con lo que hay que no avisar nada.
const eventos: Evento[] = [];
const lugaresCompletos: { fuente: string; lugar: string }[] = [];
const alertas: Alerta[] = [];

for (const fuente of fuentes) {
  let resultado: ResultadoFuente | Error;
  try {
    resultado = await fuente.obtenerEventos();
    eventos.push(...resultado.eventos);
    lugaresCompletos.push(...resultado.lugaresCompletos.map((lugar) => ({ fuente: fuente.nombre, lugar })));
    for (const a of resultado.advertencias) advertir(`${fuente.nombre}: ${a}`);
    console.log(`${fuente.nombre}: ${resultado.eventos.length} evento(s)`);
  } catch (err) {
    resultado = err as Error;
    advertir(`La fuente ${fuente.nombre} falló: ${resultado.message}`);
  }
  const alerta = actualizarSalud(estado, fuente, resultado, ahora);
  if (alerta) alertas.push(alerta);
}

// Pronóstico y feriados: si fallan, se sigue sin ellos
const entorno: Entorno = { clima: new Map(), feriados: new Set() };
try {
  entorno.clima = await obtenerClima();
} catch (err) {
  advertir(`No se pudo obtener el pronóstico: ${(err as Error).message}`);
}
try {
  entorno.feriados = await obtenerFeriados(ahora);
} catch (err) {
  advertir(`No se pudieron obtener los feriados: ${(err as Error).message}`);
}

// 2. Comparar contra lo guardado
const cambios = aplicarEventos(estado, eventos, ahora, lugaresCompletos);
const impactos = calcularImpactos(Object.values(estado.eventos), clave, entorno);

function describir(e: Evento): string {
  const guardado = { ...e, inicio: e.inicio.toISOString() };
  const nivel = impactos.get(clave(e))?.nivel ?? "bajo";
  return `${EMOJI_IMPACTO[nivel]} ${e.titulo} — ${fechaHoraDeEvento(guardado)} — ${nombreLugar(e.lugar)}`;
}

if (cambios.length === 0) console.log("Sin novedades en las fuentes.");
for (const c of cambios) {
  if (c.tipo === "nuevo") console.log(`🆕 ${describir(c.evento)}`);
  else if (c.tipo === "modificado")
    console.log(`✏️  ${describir(c.evento)}  (cambió: ${c.campos.join(", ")})`);
  else console.log(`❌ ${c.evento.titulo} — ${TEXTO_BAJA[c.motivo]}`);
}

// 3. Alertas técnicas para vos (no bloquean el resto)
for (const a of alertas) {
  if (config) {
    try {
      await enviarAlerta(a, config);
      console.log(`🛠️  Alerta enviada al admin: ${a.fuente} (${a.tipo})`);
    } catch (err) {
      advertir(`No se pudo mandar la alerta: ${(err as Error).message}`);
    }
  } else {
    console.log(`\n--- ALERTA (modo prueba) ---\n${textoAlerta(a).asunto}\n${textoAlerta(a).texto}\n`);
  }
}

// 4. Decidir si hoy hay mail
let mail = decidirMail(estado, cambios, ahora, entorno);
let guardarAvisos = false;
if (prueba) {
  // Si hoy no hay nada para avisar, se muestra cómo va a ser el resumen del próximo domingo
  mail ??= decidirMail(structuredClone(estado), [], proximoDomingo(ahora), entorno);
  if (mail) mail = { ...mail, asunto: `[PRUEBA] ${mail.asunto}` };
  console.log("🧪 Modo prueba: el mail va solo al admin y no se registra nada.");
}

if (!mail) {
  console.log("Nada para avisar hoy.");
} else if (config) {
  await enviarMail(mail, prueba ? { ...config, destinos: [config.admin] } : config, ahora);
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

// 5. Registrar avisos (solo si el mail salió) y guardar.
//    Si el envío falló, el script cortó arriba y el estado NO se guarda:
//    la próxima corrida vuelve a intentar.
if (mail && guardarAvisos) {
  if (!prueba) registrarAvisos(estado, mail.idsAviso, mail.eventosMencionados, ahora);
}
const borrados = limpiarViejos(estado, ahora);
if (borrados > 0) console.log(`🧹 ${borrados} evento(s) viejo(s) borrado(s)`);
await guardarEstado(estado);

// 6. Página y calendario suscripto (GitHub Pages)
await generarSitio(estado, ahora, entorno);
console.log("🌐 Sitio generado en _site/");
