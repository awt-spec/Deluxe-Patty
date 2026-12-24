import type { EstadoCita } from "../datos/tipos";
import { faltaAnotar, faltaConfirmar } from "./estado-visita";
import { fechaIso, fechaLocal } from "./tiempo";

// Las cifras del mes de la agenda. La cuadrícula del mes muestra también días del mes de antes y del siguiente: aquí solo
// cuentan las visitas que empiezan en el mes elegido, en la zona del corredor.

export interface DiaDelMes {
  /** Visitas de ese día, sin las canceladas. */
  visitas: number;
  /** El estado de cada una en orden (con las canceladas), para un punto por resultado. */
  estados: EstadoCita[];
}

export interface ResumenMes {
  /** "2026-12" */
  mes: string;
  /** Todas menos las canceladas. */
  visitas: number;
  hechas: number;
  noLlegaron: number;
  /** De las que tienen resultado (se hizo o no llegó), a cuántas no llegaron, de 0 a 100. null si todavía no hay ninguna. */
  pctNoLlegaron: number | null;
  canceladas: number;
  /** Ya terminaron y no dicen cómo salieron. */
  sinAnotar: number;
  porConfirmar: number;
  /** Por fecha ("2026-12-05"); los días sin visitas y los de otros meses no están. */
  porDia: Record<string, DiaDelMes>;
}

export function resumenMes(visitas: { inicio: string; fin: string; estado: EstadoCita }[], mes: string, ahora: Date, zona: string): ResumenMes {
  const delMes = visitas
    .map((v) => ({ v, dia: fechaIso(fechaLocal(new Date(v.inicio), zona)) }))
    .filter((x) => x.dia.startsWith(`${mes}-`))
    .sort((a, b) => Date.parse(a.v.inicio) - Date.parse(b.v.inicio));
  const cuantas = (si: (v: (typeof visitas)[number]) => boolean) => delMes.filter((x) => si(x.v)).length;
  const hechas = cuantas((v) => v.estado === "realizada");
  const noLlegaron = cuantas((v) => v.estado === "no_asistio");
  const porDia: Record<string, DiaDelMes> = {};
  for (const { v, dia } of delMes) {
    const d = (porDia[dia] ??= { visitas: 0, estados: [] });
    if (v.estado !== "cancelada") d.visitas++;
    d.estados.push(v.estado);
  }
  return {
    mes,
    visitas: cuantas((v) => v.estado !== "cancelada"),
    hechas,
    noLlegaron,
    pctNoLlegaron: hechas + noLlegaron > 0 ? Math.round((noLlegaron / (hechas + noLlegaron)) * 100) : null,
    canceladas: cuantas((v) => v.estado === "cancelada"),
    sinAnotar: cuantas((v) => faltaAnotar(v, ahora)),
    porConfirmar: cuantas((v) => faltaConfirmar(v, ahora)),
    porDia,
  };
}
