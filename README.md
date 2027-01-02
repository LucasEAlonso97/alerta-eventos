# alerta-eventos

Avisos automáticos por mail cuando hay un evento masivo cerca de casa (partidos, recitales, festivales), para saber con tiempo cuándo se va a complicar el barrio.

Nació de un problema real: en Núñez, entre el Monumental, Obras y los estadios de alrededor, hay días en que el barrio se vuelve intransitable, y enterarse tarde es un problema. Este proyecto junta las agendas, decide qué vale la pena avisar y manda **como máximo un mail por día**.

![tests](https://github.com/LucasEAlonso97/alerta-eventos/actions/workflows/ci.yml/badge.svg)

📅 **[Ver los próximos eventos y suscribirse al calendario](https://lucasealonso97.github.io/alerta-eventos/)**

## Cómo funciona

```mermaid
flowchart LR
    subgraph Fuentes
        A[TheSportsDB<br/>API de fútbol]
        B[Indie Hoy<br/>scraping de agendas]
        C[Open-Meteo<br/>pronóstico]
        F[ArgentinaDatos<br/>feriados]
    end
    A --> N[Evento normalizado]
    B --> N
    A -.salud.-> S[Monitoreo]
    B -.salud.-> S
    S -->|se rompió algo| AD[Mail al admin]
    N --> D{Comparar con<br/>estado.json}
    D -->|nuevo / cambió / suspendido| I[Impacto en la zona<br/>🔴 🟡 🟢]
    C --> I
    F --> I
    I --> P[Política de envío]
    P -->|hay algo para avisar| M[Mail HTML + .ics]
    P -->|nada| X[Sin mail]
    M --> R[Registrar aviso]
    R --> E[(estado.json<br/>commiteado al repo)]
    X --> E
    E --> W[GitHub Pages:<br/>página + calendario suscripto]
```

Todo corre en **GitHub Actions**, todas las tardes (hora de Buenos Aires). Como GitHub a veces atrasa varias horas las corridas programadas, hay dos horarios por día y la política trata una corrida de madrugada como "la de anoche". No hay servidor ni base de datos: el estado es un archivo JSON que el propio workflow commitea, así que el historial de git funciona también como log.

## Qué se avisa

| Mail | Cuándo | Qué incluye |
|---|---|---|
| 🔴 **Mañana** | La noche anterior | Eventos de impacto alto |
| ⚠️ **Cambio** | Cuando se detecta | Eventos ya avisados que cambiaron de fecha, hora o lugar (de hoy a pasado mañana) |
| ❌ **Suspendido** | Cuando se detecta | Eventos ya avisados que se suspendieron, cancelaron o desaparecieron de la agenda |
| 📅 **Resumen semanal** | Domingo a la noche | Todo lo de la semana, con su nivel de impacto, y los shows grandes recién anunciados para más adelante |
| 😌 **Semana tranquila** | Domingo a la noche, si no hay nada | Aviso de que no hay eventos y cuál es lo próximo (así el silencio no parece una falla) |

Todo se agrupa en un solo mail. Si no hay nada importante, no se manda nada.

Además, cada corrida publica en GitHub Pages:
- una **página** con los próximos 30 días, su nivel de impacto y el porqué, lo que pasó en el último mes y un indicador de si todas las fuentes están funcionando;
- un **calendario suscripto** (`calendario.ics`): te suscribís una vez desde el celular y los eventos aparecen y se actualizan solos, con alarma 3 horas antes de los de impacto alto.

Y si una fuente se rompe (el sitio cambió, la API no responde), te llega a vos un mail de alerta técnica, una sola vez por problema, y otro cuando se recupera.

## Decisiones de diseño

**Adaptadores de fuentes.** Cada fuente implementa la interfaz `Fuente` y devuelve el mismo tipo `Evento`. Sumar una fuente nueva no toca el resto del sistema.

**Idempotencia.** Cada aviso enviado queda registrado con un id determinístico (`previo:<evento>:<día>`, `semanal:<día>`, `cambio:<evento>:<inicio>`). Si el workflow corre dos veces, no se duplica nada. Si el envío falla, el estado no se guarda y la próxima corrida reintenta.

**Zonas horarias.** TheSportsDB manda las horas en UTC sin la `Z`: `new Date("2026-12-06T21:00:00")` da distinto en una PC argentina que en GitHub Actions. Todo se maneja internamente en UTC y se convierte a hora de Buenos Aires solo para mostrar, desde un único módulo (`util/fechas.ts`).

**"Hora a confirmar" como concepto del dominio.** Muchos recitales tienen fecha pero no hora. Esos eventos se avisan igual, el `.ics` se genera como evento de día completo, y cuando la hora se confirma no se trata como un cambio.

**Scraping responsable.** Indie Hoy se lee en dos niveles: listado del lugar y detalle del evento. El detalle (para sacar la hora) solo se pide para eventos de los próximos 8 días, con pausas entre pedidos. Los tests corren contra HTML guardado en `tests/fixtures/`, así que no dependen de que el sitio esté arriba.

**Impacto explicable.** El nivel 🔴/🟡/🟢 sale de un sistema de puntos (lugar, tipo de evento, rival, Selección, hora pico, otros eventos el mismo día, pronóstico de lluvia, feriados). Cada regla deja un motivo técnico (para ajustar las reglas) y una etiqueta legible ("estadio enorme · rival con mucha hinchada") que se muestra en el mail y en la página.

**Feedback real.** Los mails tienen como dirección de respuesta al admin: si quien los recibe contesta "no fue para tanto" o "estuvo terrible", esa respuesta sirve para ajustar los pesos con datos y no a ojo.

**Partidos sin horario.** Cuando la AFA no confirmó la hora, TheSportsDB pone 00:00. Pero un partido real a las 21:00 de Buenos Aires *también* es 00:00 UTC. Se distinguen por la hora local que trae la API; si no hay forma de saberlo, se prefiere "hora a confirmar" antes que inventar una hora.

**Suspensiones sin falsos positivos.** Un evento que desaparece del listado solo se da de baja si ese listado se leyó *completo* en esa corrida. Si la página de un lugar no cargó, no se asume nada.

**Monitoreo.** Cada fuente reporta advertencias además de eventos. Si falla dos corridas seguidas, o un scraper trae cero eventos tres corridas seguidas (señal de que cambió el HTML), llega una alerta al admin. Las fuentes que pueden estar vacías legítimamente (fútbol en el receso) no alertan por eso.

**Validación en los bordes.** Las respuestas de la API y el propio `estado.json` se validan con Zod: si algo cambia de forma, falla con un error claro en vez de propagar datos rotos.

**Tolerancia a fallas.** Si una fuente o un lugar falla, el resto sigue funcionando: mejor avisar con lo que hay que no avisar nada.

## Estructura

```
src/
├── index.ts                 # orquesta una corrida
├── dominio/
│   ├── evento.ts            # tipo Evento común a todas las fuentes
│   ├── lugares.ts           # lugares seguidos, su peso e ids en cada fuente
│   └── impacto.ts           # reglas de impacto en la zona
├── fuentes/
│   ├── fuente.ts            # interfaz Fuente
│   ├── thesportsdb.ts       # partidos de local (API)
│   ├── indiehoy.ts          # recitales y festivales (scraping)
│   ├── clima.ts             # pronóstico de lluvia (Open-Meteo)
│   └── feriados.ts          # feriados nacionales (ArgentinaDatos)
├── estado/estado.ts         # memoria entre corridas: eventos, avisos y salud de fuentes
├── monitoreo/salud.ts       # detecta fuentes rotas y decide cuándo alertar
├── notificaciones/
│   ├── politica.ts          # qué va en el mail de hoy (función pura)
│   ├── mail.ts              # HTML, texto y envío por Gmail
│   └── calendario.ts        # archivos .ics
├── publicar/sitio.ts        # página y calendario para GitHub Pages
└── util/fechas.ts           # todo lo de zonas horarias, en un solo lugar
```

## Correrlo

Requiere Node 22 o superior.

```bash
npm install
npm test                 # tests
npm run test:cobertura   # tests con cobertura (el CI exige un mínimo)
npm run lint             # estilo y errores comunes (Biome)
npm start                # sin credenciales: modo prueba, muestra el mail sin enviarlo
```

Para simular otro momento (por ejemplo, un sábado a la noche):

```bash
AHORA="2026-12-05T23:07:00Z" npm start
```

Para enviar mails de verdad, copiá `.env.example` como `.env` y completá una [contraseña de aplicación de Google](https://myaccount.google.com/apppasswords). En GitHub, las mismas variables van como *secrets* del repo: `GMAIL_USER`, `GMAIL_APP_PASSWORD`, `MAIL_DESTINO` y, opcionalmente, `MAIL_ADMIN` (a quién le llegan las alertas técnicas; por defecto, `GMAIL_USER`).

Para la página y el calendario: en *Settings → Pages*, elegí **GitHub Actions** como origen.

### Disparo puntual

GitHub atrasa las corridas programadas varias horas (acá se vieron atrasos de 4 a 17 horas). Por eso el disparo principal es externo: [cron-job.org](https://cron-job.org) (gratis) llama todos los días a la API de GitHub para lanzar el workflow, y los `schedule` del workflow quedan como respaldo. Si corren los dos, no pasa nada: los avisos no se repiten.

La llamada es un `POST` a `https://api.github.com/repos/<usuario>/alerta-eventos/actions/workflows/avisos.yml/dispatches` con el cuerpo `{"ref":"main"}` y un token *fine-grained* de GitHub con permiso **Actions: Read and write** solo sobre este repo.

## Stack

TypeScript · Node.js · Zod · Cheerio · Nodemailer · Vitest · Biome · GitHub Actions · GitHub Pages · Open-Meteo · ArgentinaDatos
