import { seCancelo, tituloDeVisita } from "../crm/casas-historia";
import type { EstadoCita } from "../datos/tipos";
import { COMO_FUE } from "./estado-visita";
import { etiquetaHorario } from "./formato";

// Lo que el corredor contó de cada visita. En la Historia queda como una nota suelta, que no dice de cuál visita habla: aquí se vuelve
// a encontrar, con una sola regla para todas las pantallas. Puro.

interface Visita {
  id: string;
  inicio: string;
  estado: EstadoCita;
  /** El de su casa. */
  titulo: string | null;
}
interface Anotado {
  texto: string;
  created_at: string;
}

/** Más separados que esto, dos renglones de la Historia no se anotaron juntos. */
const JUNTOS_MS = 60_000;

const delMasNuevo = <T>(filas: T[], cuando: (f: T) => string) => [...filas].sort((a, b) => Date.parse(cuando(b)) - Date.parse(cuando(a)));

/**
 * De cuál visita habla: de la que nombra el renglón que se anotó con el comentario («Fue a ver la casa…», por su fecha o por su casa)
 * y, si no hay renglón, de la última que ya había empezado.
 */
function deCual(comentario: Anotado, visitas: Visita[], renglones: Anotado[], zona: string): Visita | undefined {
  const t = Date.parse(comentario.created_at);
  const junto = renglones.find((r) => Date.parse(r.created_at) <= t);
  const renglon = junto && t - Date.parse(junto.created_at) <= JUNTOS_MS ? junto.texto : null;
  const cancelada = !!renglon && seCancelo(renglon);
  const comoDice = (v: Visita) => (v.estado === "cancelada") === cancelada;
  // Con la misma fecha puede haber dos: la que canceló y la que volvió a agendar a esa hora.
  const deEseDia = renglon ? visitas.filter((v) => renglon.includes(etiquetaHorario(new Date(v.inicio), zona))) : [];
  if (deEseDia.length) return deEseDia.find(comoDice) ?? deEseDia[0];
  const empezadas = visitas.filter((v) => Date.parse(v.inicio) <= t && comoDice(v));
  const titulo = renglon && tituloDeVisita(renglon);
  return (renglon ? empezadas.find((v) => v.titulo === titulo) : undefined) ?? empezadas[0];
}

/**
 * De cada visita (por su id), lo último que se contó de ella. Todo es del mismo cliente y en cualquier orden: `renglones`, los de tipo
 * «visita» de su Historia; `comentarios`, los que empiezan con «Cómo fue la visita: ».
 */
export function loContado(visitas: Visita[], renglones: Anotado[], comentarios: Anotado[], zona: string): Map<string, string> {
  const [suyas, anotados] = [delMasNuevo(visitas, (v) => v.inicio), delMasNuevo(renglones, (r) => r.created_at)];
  const dicho = new Map<string, string>();
  // Del más viejo al más nuevo: si se contó dos veces de la misma, queda lo último.
  for (const c of delMasNuevo(comentarios, (x) => x.created_at).reverse()) {
    const visita = deCual(c, suyas, anotados, zona);
    if (visita) dicho.set(visita.id, c.texto.slice(COMO_FUE.length).trim());
  }
  return dicho;
}
