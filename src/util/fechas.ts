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
