import { activa, faltaAnotar } from "@/lib/agenda/estado-visita";
import { loContado } from "@/lib/agenda/lo-contado";
import type { FilaVisita } from "@/lib/crm/cartera";
import { esComoFue } from "@/lib/crm/casas-historia";
import type { EstadoCita } from "@/lib/datos/tipos";
import type { FilaActividad, VisitaSuya } from "./filas";

// Las visitas de un cliente con lo que se contó de cada una. Puro.

const cuando = (iso: string) => Date.parse(iso);

/** Las suyas, de la más nueva a la más vieja. */
export function visitasSuyas(e: { cliente: string; visitas: FilaVisita[]; casas: ReadonlyMap<string, { titulo: string }>; actividades: FilaActividad[]; zona: string }): VisitaSuya[] {
  const suyas = e.visitas
    .filter((v): v is FilaVisita & { id: string } => v.contacto_id === e.cliente && !!v.id)
    .map((v): Omit<VisitaSuya, "comoFue"> => ({ id: v.id, casa: v.propiedad_id, titulo: e.casas.get(v.propiedad_id ?? "")?.titulo.trim() ?? null, inicio: v.inicio, fin: v.fin ?? v.inicio, estado: v.estado as EstadoCita }))
    .sort((a, b) => cuando(b.inicio) - cuando(a.inicio));
  const dicho = loContado(
    suyas,
    e.actividades.filter((a) => a.tipo === "visita"),
    e.actividades.filter((a) => esComoFue(a.texto)),
    e.zona,
  );
  return suyas.map((v) => ({ ...v, comoFue: dicho.get(v.id) ?? null }));
}

/** Por venir (la más próxima primero, también la que está pasando ahora) y las que ya pasaron (la más reciente primero). */
export function repartirVisitas(visitas: VisitaSuya[], ahora: Date) {
  const viene = (v: VisitaSuya) => activa(v.estado) && cuando(v.fin) > ahora.getTime();
  return {
    vienen: visitas.filter(viene).reverse(),
    pasadas: visitas.filter((v) => !viene(v)).map((v) => ({ ...v, falta: faltaAnotar(v, ahora) })),
  };
}
