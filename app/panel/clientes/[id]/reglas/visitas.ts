import { activa, COMO_FUE, faltaAnotar } from "@/lib/agenda/estado-visita";
import { etiquetaHorario } from "@/lib/agenda/formato";
import type { FilaVisita } from "@/lib/crm/cartera";
import { esComoFue, tituloDeVisita } from "@/lib/crm/casas-historia";
import type { EstadoCita } from "@/lib/datos/tipos";
import type { FilaActividad, VisitaSuya } from "./filas";

// Las visitas de un cliente con lo que se contó de cada una. Puro.

/** Al anotar cómo salió, el cambio de la visita y el comentario se escriben casi a la vez. */
const JUNTOS_MS = 60_000;
const cuando = (iso: string) => Date.parse(iso);

type Visita = Omit<VisitaSuya, "comoFue">;

/**
 * De cuál visita habla un «Cómo fue la visita: …»: la del renglón que se escribió con él (por su fecha o por su casa) o, si no hay, la
 * última que ya había empezado. La misma regla que usa la pantalla de la visita (lib/panel/agenda-datos.ts).
 */
function deCual(comentario: FilaActividad, visitas: Visita[], renglones: FilaActividad[], zona: string): Visita | undefined {
  const t = cuando(comentario.created_at);
  const junto = renglones.find((r) => cuando(r.created_at) <= t);
  const renglon = junto && t - cuando(junto.created_at) <= JUNTOS_MS ? junto.texto : null;
  const porFecha = renglon ? visitas.find((v) => renglon.includes(etiquetaHorario(new Date(v.inicio), zona))) : undefined;
  if (porFecha) return porFecha;
  const seCancelo = renglon?.endsWith(" cancelada") ?? false;
  const empezadas = visitas.filter((v) => cuando(v.inicio) <= t && (v.estado === "cancelada") === seCancelo);
  const titulo = renglon && tituloDeVisita(renglon);
  return (renglon ? empezadas.find((v) => v.titulo === titulo) : undefined) ?? empezadas[0];
}

/** Las suyas, de la más nueva a la más vieja. */
export function visitasSuyas(e: { cliente: string; visitas: FilaVisita[]; casas: ReadonlyMap<string, { titulo: string }>; actividades: FilaActividad[]; zona: string }): VisitaSuya[] {
  const suyas = e.visitas
    .filter((v): v is FilaVisita & { id: string } => v.contacto_id === e.cliente && !!v.id)
    .map((v): Visita => ({ id: v.id, casa: v.propiedad_id, titulo: e.casas.get(v.propiedad_id ?? "")?.titulo.trim() ?? null, inicio: v.inicio, fin: v.fin ?? v.inicio, estado: v.estado as EstadoCita }))
    .sort((a, b) => cuando(b.inicio) - cuando(a.inicio));
  const deNuevoAViejo = [...e.actividades].sort((a, b) => cuando(b.created_at) - cuando(a.created_at));
  const renglones = deNuevoAViejo.filter((a) => a.tipo === "visita");
  const dicho = new Map<string, string>();
  // De lo más viejo a lo más nuevo: si la contó dos veces, vale lo último.
  for (const a of deNuevoAViejo.filter((x) => esComoFue(x.texto)).reverse()) {
    const v = deCual(a, suyas, renglones, e.zona);
    if (v) dicho.set(v.id, a.texto.slice(COMO_FUE.length).trim());
  }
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
