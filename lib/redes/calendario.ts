import { etiquetaCorta } from "../agenda/formato";
import { diasEntreFechas, fechaDeIso, fechaIso, sumarDias } from "../agenda/tiempo";
import type { Estrategia } from "./estratega";

// El calendario de la estrategia con fechas de verdad: el día 1 cae cuando el corredor diga y cada publicación se marca al salir.

export type DiaCalendario = Estrategia["calendario"][number] & {
  /** Su lugar en el documento: con él se marca «ya la publiqué». */
  lugar: number;
  /** AAAA-MM-DD. */
  fecha: string;
  hecho: boolean;
  /** Días que faltan (0 = hoy, negativo = ya pasó). */
  faltan: number;
};

/** `inicio` y `hoy` como AAAA-MM-DD, en la zona del corredor. En el orden de las fechas. */
export function calendarioConFechas(calendario: Estrategia["calendario"], inicio: string, hoy: string, hechos: number[] = []): DiaCalendario[] {
  const primero = fechaDeIso(inicio) ?? fechaDeIso(hoy);
  if (!primero) return [];
  return calendario
    .map((c, lugar) => {
      const fecha = fechaIso(sumarDias(primero, c.dia - 1));
      return { ...c, lugar, fecha, hecho: hechos.includes(lugar), faltan: diasEntreFechas(hoy, fecha) };
    })
    .sort((a, b) => a.faltan - b.faltan || a.lugar - b.lugar);
}

/** La que toca: la primera sin publicar de hoy en adelante o, si ya pasaron todas, la primera que quedó atrás. */
export function queToca(dias: DiaCalendario[]): DiaCalendario | null {
  const faltan = dias.filter((d) => !d.hecho);
  return faltan.find((d) => d.faltan >= 0) ?? faltan[0] ?? null;
}

/** «Mié 23 dic». */
export function diaCorto(fecha: string): string {
  const f = fechaDeIso(fecha);
  // El mediodía en UTC: la fecha ya es la del corredor y no se corre por la zona.
  return f ? etiquetaCorta(new Date(Date.UTC(f.anio, f.mes - 1, f.dia, 12)), "UTC").split(" · ")[0] : fecha;
}
