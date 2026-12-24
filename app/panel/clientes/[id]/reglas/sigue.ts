import { diasEntreFechas, fechaIso, fechaLocal } from "@/lib/agenda/tiempo";
import { faltaAnotar } from "@/lib/agenda/estado-visita";
import { DIAS_OFERTA_QUIETA } from "@/lib/crm/casas-reglas";
import type { Cliente, Paso } from "@/lib/crm/cartera";
import type { FilaActividad, VisitaSuya } from "./filas";
import { repartirVisitas } from "./visitas";

// Qué sigue con un cliente: hasta tres cosas, la más urgente primero. La primera es siempre la misma que dicen Inicio y la lista
// (`paso` de la cartera); las demás son las que antes quedaban tapadas. Puro.

/** Ofreció hace días y nadie le ha dicho nada. */
export type PasoDeFicha = Paso | { tipo: "oferta"; desde: string; dias: number };

export const CUANTOS = 3;

/** Lo que conviene esperar para pedirle un recomendado a quien cerró: cuando ya se instaló. */
const DIAS_RECOMENDADO = 30;

/** "luego" o "ya", según hace cuánto cerró. null si no cerró, si ya recomendó a alguien o si ya se le pidió. */
export function pedirRecomendado(cerro: string | null, actividades: Pick<FilaActividad, "texto" | "created_at">[], ahora: Date): "luego" | "ya" | null {
  if (!cerro) return null;
  const desde = Date.parse(cerro);
  if (actividades.some((a) => Date.parse(a.created_at) > desde && /recomi?end/iu.test(a.texto))) return null;
  return ahora.getTime() - desde < DIAS_RECOMENDADO * 86_400_000 ? "luego" : "ya";
}

export function queSigue(e: {
  cliente: Pick<Cliente, "activo" | "etapa" | "paso" | "recordatorio" | "seguimiento_fecha" | "oferta_monto">;
  /** Lo que su chat espera, también si ya cerró o se perdió. */
  espera: Extract<Paso, { tipo: "contestar" }> | null;
  visitas: VisitaSuya[];
  /** Cuándo hizo la oferta que está en pie. */
  ofrecio: string | null;
  ahora: Date;
  zona: string;
}): PasoDeFicha[] {
  const { cliente: c, ahora, zona } = e;
  const dia = (iso: string) => fechaIso(fechaLocal(new Date(iso), zona));
  const hoy = fechaIso(fechaLocal(ahora, zona));
  const { vienen } = repartirVisitas(e.visitas, ahora);
  const pasos: (PasoDeFicha & { orden: number })[] = [];
  const poner = (orden: number, paso: PasoDeFicha) => pasos.push({ ...paso, orden });

  if (e.espera) poner(0, e.espera);
  for (const v of e.visitas.filter((x) => faltaAnotar(x, ahora))) poner(2, { tipo: "resultado", visita: v.id, inicio: v.inicio });
  if (c.recordatorio && c.seguimiento_fecha) poner(c.recordatorio.cuando === "futuro" ? 7 : 3, { tipo: "recordatorio", ...c.recordatorio, fecha: c.seguimiento_fecha });
  for (const v of vienen) {
    const faltan = diasEntreFechas(hoy, dia(v.inicio));
    // La de hoy va adelante de todo lo que puede esperar a mañana.
    poner(faltan <= 0 ? 1 : faltan === 1 ? 4 : 6, { tipo: "visita", visita: v.id, inicio: v.inicio, confirmada: v.estado === "confirmada" });
  }
  // Si ya hay una visita o un recordatorio puesto, la oferta tiene quien la siga.
  const dias = e.ofrecio ? diasEntreFechas(dia(e.ofrecio), hoy) : 0;
  if (c.etapa === "negociando" && Number(c.oferta_monto ?? 0) > 0 && e.ofrecio && dias >= DIAS_OFERTA_QUIETA && vienen.length === 0 && !c.recordatorio) poner(5, { tipo: "oferta", desde: e.ofrecio, dias });
  // Solo si no hay nada más: con algo por hacer no está olvidado.
  if (pasos.length === 0 && (c.paso?.tipo === "enfriado" || c.paso?.tipo === "ninguno")) poner(8, c.paso);

  const esElPaso = (p: PasoDeFicha) => p.tipo === c.paso?.tipo && !(p.tipo === "visita" && c.paso.tipo === "visita" && p.visita !== c.paso.visita) && !(p.tipo === "resultado" && c.paso.tipo === "resultado" && p.visita !== c.paso.visita);
  return pasos
    .sort((a, b) => Number(esElPaso(b)) - Number(esElPaso(a)) || a.orden - b.orden)
    .slice(0, CUANTOS)
    .map(({ orden: _, ...paso }) => paso as PasoDeFicha);
}
