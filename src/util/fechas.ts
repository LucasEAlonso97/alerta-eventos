// Todo lo relacionado a fechas, en un solo lugar.
// Regla: internamente todo es Date (UTC). Solo se convierte a hora de Buenos Aires
// para mostrar o para saber "qué día es" para tu vieja.

export const ZONA = "America/Argentina/Buenos_Aires";

// Día calendario en Buenos Aires, formato "YYYY-MM-DD"
export function diaLocal(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: ZONA,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

// Suma días a un día "YYYY-MM-DD" (sin problemas de zona horaria)
export function sumarDias(dia: string, n: number): string {
  const d = new Date(`${dia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// 0 = domingo, 1 = lunes, ... 6 = sábado
export function diaDeSemana(dia: string): number {
  return new Date(`${dia}T12:00:00Z`).getUTCDay();
}

// "18:00"
export function formatearHora(d: Date): string {
  return d.toLocaleTimeString("es-AR", {
    timeZone: ZONA,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
}

// "domingo 6/12"
export function formatearDia(d: Date): string {
  const semana = d.toLocaleDateString("es-AR", { timeZone: ZONA, weekday: "long" });
  const fecha = d.toLocaleDateString("es-AR", { timeZone: ZONA, day: "numeric", month: "numeric" });
  return `${semana} ${fecha}`;
}

// "domingo 6/12, 18:00"
export function formatearFechaHora(d: Date): string {
  return `${formatearDia(d)}, ${formatearHora(d)}`;
}

// Arma un Date a partir de día y hora de Buenos Aires.
// Argentina usa UTC-3 todo el año (no tiene horario de verano desde 2009).
export function fechaLocal(dia: string, hora = "00:00"): Date {
  return new Date(`${dia}T${hora}:00-03:00`);
}

// Hora para mostrar de un evento guardado: "18:00" o "hora a confirmar"
export function horaDeEvento(e: { inicio: string; horaConfirmada?: boolean }): string {
  return e.horaConfirmada === false ? "hora a confirmar" : formatearHora(new Date(e.inicio));
}

// "domingo 6/12, 18:00" o "domingo 6/12, hora a confirmar"
export function fechaHoraDeEvento(e: { inicio: string; horaConfirmada?: boolean }): string {
  return `${formatearDia(new Date(e.inicio))}, ${horaDeEvento(e)}`;
}

// GitHub Actions puede atrasar las corridas programadas varias horas. Una corrida
// pensada para las 20:07 que arranca a la 1 de la mañana sigue siendo "la de anoche":
// por eso el día que usa la política es el de 12 horas antes.
const HORAS_TOLERANCIA_ATRASO = 12;

export function diaOperativo(ahora: Date): string {
  return diaLocal(new Date(ahora.getTime() - HORAS_TOLERANCIA_ATRASO * 3600_000));
}
