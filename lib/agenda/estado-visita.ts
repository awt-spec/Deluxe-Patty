import type { EstadoCita } from "../datos/tipos";
import { acortar } from "../formato";

// Qué le falta a una visita según la hora que es, y lo que queda escrito al decir cómo salió. Lo usan la ruta del día, las cifras
// del mes, las listas de la agenda, las acciones del panel y las respuestas por WhatsApp, para que todas digan lo mismo.

interface Visita {
  inicio: string;
  fin: string;
  estado: EstadoCita;
}

/** Agendada o confirmada: ocupa la agenda (la base no deja encimar otra). */
export const activa = (estado: EstadoCita) => estado === "agendada" || estado === "confirmada";

/** Ya terminó y nadie dijo cómo salió. Desde que termina, como la pregunta de Inicio: durante la visita no hay qué anotar. */
export const faltaAnotar = (v: Visita, ahora: Date) => activa(v.estado) && Date.parse(v.fin) <= ahora.getTime();

/** Está por venir y el cliente todavía no dijo que sí. */
export const faltaConfirmar = (v: Visita, ahora: Date) => v.estado === "agendada" && Date.parse(v.inicio) >= ahora.getTime();

export const NOMBRE_ESTADO: Record<EstadoCita, string> = {
  agendada: "Por confirmar",
  confirmada: "Confirmada",
  cancelada: "Cancelada",
  realizada: "Se hizo",
  no_asistio: "No llegó",
};

export const YA_ESTABA: Record<"confirmada" | "cancelada" | "realizada" | "no_asistio", string> = {
  confirmada: "Visita confirmada. Ya le habías avisado.",
  cancelada: "Esa visita ya estaba cancelada.",
  realizada: "Esa visita ya quedó como hecha.",
  no_asistio: "Esa visita ya quedó como que no llegó.",
};

/** Por qué una visita que ya no está en pie no se puede tocar (pasa al cancelarla en dos pestañas). `pedido`: lo que se quería hacer. */
export const yaTermino = (estado: EstadoCita, pedido: string) =>
  estado === "cancelada" && pedido !== "cancelada" ? "Esa visita está cancelada: agenda una nueva." : YA_ESTABA[estado as keyof typeof YA_ESTABA];

/**
 * ¿Lo que se contó de una visita sigue diciendo algo de ella? Solo mientras quede en lo mismo: «Le gustó mucho» no es de una a la que al
 * final no llegó, ni «se le enfermó el hijo» de una que sí se hizo o que sigue en pie. `hizo`: si se contó de una que se hizo.
 */
export const sigueValiendo = (hizo: boolean, estado: EstadoCita) => (hizo ? estado === "realizada" : estado === "no_asistio" || estado === "cancelada");

/** Con esto empieza en la Historia lo que el corredor contó de una visita: por ahí se vuelve a encontrar. */
export const COMO_FUE = "Cómo fue la visita: ";

/** Lo que contó el corredor, como queda en la Historia (la base guarda hasta 500 letras). */
export function notaComoFue(texto: string): string {
  const nota = `${COMO_FUE}${texto.trim()}`;
  return nota.length > 500 ? acortar(nota, 499) : nota;
}

/** El recordatorio que se pone solo cuando la visita se hizo. Si el corredor lo cambia, deja de ser este texto y ya es suyo. */
export const notaRecordatorio = (casa: string | null) => `Preguntarle qué le pareció ${casa ?? "la casa"}`;
