import { diaConAnio, diaLargo } from "../agenda/formato";
import { diasEntreFechas, fechaDeIso, fechaIso, sumarDias } from "../agenda/tiempo";
import type { FilaCliente } from "./cartera";

// El recordatorio de un cliente: ponerlo, dejarlo para después y marcarlo como hecho. Los días son AAAA-MM-DD en la zona del
// corredor. Puro; lo que escribe está en app/panel/clientes/acciones.ts.

/** Los botones: mañana, en 3 días, en una semana, en un mes. */
export const DIAS_RECORDATORIO = [1, 3, 7, 30] as const;

/** Los días del botón que se tocó, o null si no vino ninguno de esos. */
export const leerDias = (v: unknown): number | null => DIAS_RECORDATORIO.find((d) => String(d) === String(v ?? "").trim()) ?? null;

export const enDias = (desde: string, dias: number): string => fechaIso(sumarDias(fechaDeIso(desde)!, dias));

/** "jueves 24 de diciembre" y, si no es de este año, "viernes 15 de enero de 2027". */
export const nombreDelDia = (dia: string, hoy: string): string => (dia.slice(0, 4) === hoy.slice(0, 4) ? diaLargo : diaConAnio)(new Date(`${dia}T12:00:00Z`), "UTC");

const cuando = (dia: string, hoy: string) => {
  const dias = diasEntreFechas(hoy, dia);
  return dias === 0 ? "hoy" : dias === 1 ? `mañana, ${nombreDelDia(dia, hoy)}` : `el ${nombreDelDia(dia, hoy)}`;
};
export const avisoRecordatorio = (dia: string, hoy: string) => `Te lo recuerdo ${cuando(dia, hoy)}.`;

/** El día elegido: un botón gana a la fecha escrita. El que ya tenía vale aunque haya pasado (para corregirle solo la nota). */
export function leerDiaRecordatorio(e: { dias: string; fecha: string; hoy: string; actual: string | null }): { ok: true; fecha: string; duda: string | null } | { ok: false; motivo: string } {
  const dias = leerDias(e.dias);
  const fecha = dias ? enDias(e.hoy, dias) : e.fecha;
  if (!fechaDeIso(fecha)) return { ok: false, motivo: "Elige el día del recordatorio." };
  if (fecha === e.actual) return { ok: true, fecha, duda: null };
  if (fecha < e.hoy) return { ok: false, motivo: "Ese día ya pasó. Elige hoy o uno que venga." };
  // "2062" en vez de "2026": se guardaba y nunca volvía a salir.
  const lejos = diasEntreFechas(e.hoy, fecha) > 366;
  return { ok: true, fecha, duda: lejos ? `Falta más de un año para el ${nombreDelDia(fecha, e.hoy)}.` : null };
}

type Recordatorio = Pick<FilaCliente, "seguimiento_fecha" | "seguimiento_nota">;

/** "Ya lo hice": lo que queda en la Historia y, si se pidió, el siguiente. `nota`: null = la misma de antes. */
export function planearCumplido(r: Recordatorio, e: { siguiente: number | null; nota: string | null; hoy: string }): { cambios: Recordatorio; historia: string; aviso: string } {
  const que = r.seguimiento_nota?.trim() || `el recordatorio del ${nombreDelDia(r.seguimiento_fecha!, e.hoy)}`;
  const fecha = e.siguiente ? enDias(e.hoy, e.siguiente) : null;
  return {
    cambios: { seguimiento_fecha: fecha, seguimiento_nota: fecha ? (e.nota ?? r.seguimiento_nota) : null },
    historia: `Hecho: ${que}`,
    aviso: fecha ? `Hecho. El próximo, ${cuando(fecha, e.hoy)}.` : "Hecho. Quedó en su Historia.",
  };
}

/** Los días se cuentan desde el recordatorio; si ya venció, desde hoy: "en 3 días" de uno de la semana pasada seguiría atrasado. */
export const posponer = (actual: string, hoy: string, dias: number): string => enDias(actual > hoy ? actual : hoy, dias);
