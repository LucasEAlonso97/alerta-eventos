# alerta-eventos

Avisos automáticos por mail cuando hay un evento masivo cerca de casa (partidos, recitales, festivales), para saber con tiempo cuándo se va a complicar el barrio.

Nació de un problema real: en Núñez, entre el Monumental, Obras y los estadios de alrededor, hay días en que el barrio se vuelve intransitable, y enterarse tarde es un problema. Este proyecto junta las agendas, decide qué vale la pena avisar y manda **como máximo un mail por día**.

![tests](https://github.com/LucasEAlonso97/alerta-eventos/actions/workflows/ci.yml/badge.svg)

## Cómo funciona

```mermaid
flowchart LR
    subgraph Fuentes
        A[TheSportsDB<br/>API de fútbol]
        B[Indie Hoy<br/>scraping de agendas]
    end
    A --> N[Evento normalizado]
    B --> N
    N --> D{Comparar con<br/>estado.json}
    D -->|nuevo / cambió| I[Impacto en la zona<br/>🔴 🟡 🟢]
    I --> P[Política de envío]
    P -->|hay algo para avisar| M[Mail HTML + .ics]
    P -->|nada| X[Sin mail]
    M --> R[Registrar aviso]
    R --> E[(estado.json<br/>commiteado al repo)]
    X --> E
```

Todo corre en **GitHub Actions**, una vez por día a las 20:07 (hora de Buenos Aires). No hay servidor ni base de datos: el estado es un archivo JSON que el propio workflow commitea, así que el historial de git funciona también como log.

## Qué se avisa

| Mail | Cuándo | Qué incluye |
|---|---|---|
| 🔴 **Mañana** | La noche anterior | Eventos de impacto alto |
| ⚠️ **Cambio** | Cuando se detecta | Eventos ya avisados que cambiaron de fecha, hora o lugar (de hoy a pasado mañana) |
| 📅 **Resumen semanal** | Domingo a la noche | Todo lo de la semana, con su nivel de impacto |

Todo se agrupa en un solo mail. Si no hay nada importante, no se manda nada.

## Decisiones de diseño

**Adaptadores de fuentes.** Cada fuente implementa la interfaz `Fuente` y devuelve el mismo tipo `Evento`. Sumar una fuente nueva no toca el resto del sistema.

**Idempotencia.** Cada aviso enviado queda registrado con un id determinístico (`previo:<evento>:<día>`, `semanal:<día>`, `cambio:<evento>:<inicio>`). Si el workflow corre dos veces, no se duplica nada. Si el envío falla, el estado no se guarda y la próxima corrida reintenta.

**Zonas horarias.** TheSportsDB manda las horas en UTC sin la `Z`: `new Date("2026-12-06T21:00:00")` da distinto en una PC argentina que en GitHub Actions. Todo se maneja internamente en UTC y se convierte a hora de Buenos Aires solo para mostrar, desde un único módulo (`util/fechas.ts`).

**"Hora a confirmar" como concepto del dominio.** Muchos recitales tienen fecha pero no hora. Esos eventos se avisan igual, el `.ics` se genera como evento de día completo, y cuando la hora se confirma no se trata como un cambio.

**Scraping responsable.** Indie Hoy se lee en dos niveles: listado del lugar y detalle del evento. El detalle (para sacar la hora) solo se pide para eventos de los próximos 8 días, con pausas entre pedidos. Los tests corren contra HTML guardado en `tests/fixtures/`, así que no dependen de que el sitio esté arriba.

**Impacto explicable.** El nivel 🔴/🟡/🟢 sale de un sistema de puntos (lugar, tipo de evento, rival, hora pico, otros eventos el mismo día). Cada regla deja un motivo, así se puede entender y ajustar por qué un evento quedó en cada nivel.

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
│   └── indiehoy.ts          # recitales y festivales (scraping)
├── estado/estado.ts         # memoria entre corridas: eventos vistos y avisos enviados
├── notificaciones/
│   ├── politica.ts          # qué va en el mail de hoy (función pura)
│   └── mail.ts              # HTML, texto, .ics y envío por Gmail
└── util/fechas.ts           # todo lo de zonas horarias, en un solo lugar
```

## Correrlo

Requiere Node 22 o superior.

```bash
npm install
npm test
npm start          # sin credenciales: modo prueba, muestra el mail sin enviarlo
```

Para simular otro momento (por ejemplo, un sábado a la noche):

```bash
AHORA="2026-12-05T23:07:00Z" npm start
```

Para enviar mails de verdad, copiá `.env.example` como `.env` y completá una [contraseña de aplicación de Google](https://myaccount.google.com/apppasswords). En GitHub, las mismas variables van como *secrets* del repo: `GMAIL_USER`, `GMAIL_APP_PASSWORD` y `MAIL_DESTINO`.

## Stack

TypeScript · Node.js · Cheerio · Nodemailer · Vitest · GitHub Actions
