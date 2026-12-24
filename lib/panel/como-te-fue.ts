import { notaRecordatorio, sigueValiendo } from "../agenda/estado-visita";
import { diaLargo, horaCorta } from "../agenda/formato";
import type { EstadoCita } from "../datos/tipos";

// «¿Cómo te fue?»: lo que se contesta después de una visita, cómo queda escrito en la Historia y qué dice el recordatorio que se deja.
// Puro. La ventana es app/panel/agenda/como-te-fue.tsx; lo guarda app/panel/agenda/visita/acciones.ts.

export type Resultado = Extract<EstadoCita, "realizada" | "no_asistio" | "cancelada">;
export const RESULTADOS: { valor: Resultado; nombre: string }[] = [
  { valor: "realizada", nombre: "Se hizo" },
  { valor: "no_asistio", nombre: "No llegó" },
  { valor: "cancelada", nombre: "Se canceló" },
];

export type Opinion = "mucho" | "pero" | "no";
export const OPINIONES: { valor: Opinion; nombre: string }[] = [
  { valor: "mucho", nombre: "Le gustó mucho" },
  { valor: "pero", nombre: "Le gustó, pero…" },
  { valor: "no", nombre: "No es lo que busca" },
];
/** Lo que cabe del corredor: con la opinión delante no pasa de lo que guarda la Historia. */
export const CUENTA_MAX = 440;

/** Lo que necesita la ventana, de cualquier pantalla. */
export interface VisitaPorAnotar {
  id: string;
  estado: EstadoCita;
  cliente: { id: string; nombre: string | null };
  /** El título de la casa. */
  casa: string | null;
  /** "jueves 24 de diciembre, 9:30 a. m." */
  cuando?: string;
  /** Lo que ya contó, para corregirlo. */
  comoFue?: string | null;
}

/** De una visita de la agenda (lib/panel/agenda-datos.ts) a lo que pide la ventana. */
export function porAnotar(
  v: { id: string; inicio: string; estado: EstadoCita; cliente: { id: string; nombre: string | null }; casa: { titulo: string } | null; comoFue?: string | null },
  zona: string,
): VisitaPorAnotar {
  const inicio = new Date(v.inicio);
  return {
    id: v.id,
    estado: v.estado,
    cliente: { id: v.cliente.id, nombre: v.cliente.nombre },
    casa: v.casa?.titulo ?? null,
    cuando: `${diaLargo(inicio, zona)}, ${horaCorta(inicio, zona)}`,
    comoFue: v.comoFue ?? null,
  };
}

export const esResultado = (e: EstadoCita): e is Resultado => RESULTADOS.some((r) => r.valor === e);
export const leerOpinion = (v: unknown): Opinion | null => OPINIONES.find((o) => o.valor === v)?.valor ?? null;

const conPuntuacion = (nombre: string) => (nombre.endsWith("…") ? nombre : `${nombre}.`);

/** "Le gustó mucho. La cocina le encantó": lo que queda en la Historia. null si no contó nada. */
export function fraseComoFue(opinion: Opinion | null, cuenta: string): string | null {
  const nombre = OPINIONES.find((o) => o.valor === opinion)?.nombre;
  return [nombre && conPuntuacion(nombre), cuenta.trim()].filter(Boolean).join(" ") || null;
}

/** Al revés: lo que ya se había contado, para corregirlo. */
export function leerComoFue(frase: string | null | undefined): { opinion: Opinion | null; cuenta: string } {
  const texto = (frase ?? "").trim();
  const o = OPINIONES.find((x) => texto.startsWith(conPuntuacion(x.nombre)));
  return { opinion: o?.valor ?? null, cuenta: o ? texto.slice(conPuntuacion(o.nombre).length).trim() : texto };
}

/**
 * Lo que queda escrito al cambiar en qué quedó la visita. Lo que ya estaba guardado no pasa de «Se hizo» a «No llegó»: lo que le pareció
 * la casa no explica por qué no fue. Lo que está escribiendo ahora, sí.
 */
export function cuentaAlElegir(escrito: string, antes: { estado: EstadoCita; cuenta: string }, ahora: Resultado): string {
  if (escrito && escrito !== antes.cuenta) return escrito;
  return sigueValiendo(antes.estado === "realizada", ahora) ? antes.cuenta : "";
}

/** Lo que dirá el recordatorio, según cómo salió. */
export function notaDespues(resultado: Resultado, opinion: Opinion | null, casa: string | null): string {
  const cual = casa ?? "la casa";
  if (resultado !== "realizada") return `Proponerle otra fecha para ver ${cual}`;
  if (opinion === "mucho") return `Preguntarle si quiere hacer una oferta por ${cual}`;
  if (opinion === "pero") return `Preguntarle qué decidió sobre ${cual}`;
  if (opinion === "no") return casa ? `Buscarle otra casa: ${casa} no es lo que busca` : "Buscarle otra casa";
  return notaRecordatorio(casa);
}
