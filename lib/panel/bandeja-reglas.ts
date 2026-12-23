import type { Etapa } from "../crm/perfil";
import { paraBuscar } from "./formato-panel";

// La lista de chats: en qué está cada uno y qué se ve de su último mensaje. Puro; se lee en `bandeja.ts`.

/**
 * "hablar": pidió hablar con el corredor. "respuesta": la asistente dejó una respuesta por aprobar. "sin_contestar": lo
 * último lo dijo el cliente y nadie le contestó. "tuyo": lo lleva el corredor. "asistente": lo lleva la asistente.
 */
export type EstadoChat = "hablar" | "respuesta" | "sin_contestar" | "tuyo" | "asistente" | "cerrado";

export interface UltimoMensaje {
  contenido: string | null;
  direccion: "entrante" | "saliente";
  autor: "cliente" | "asistente" | "corredor" | "sistema";
  tipo: string;
  created_at: string;
  estado_entrega: "enviado" | "entregado" | "leido" | "fallido" | null;
}

export interface ChatEnLista {
  id: string;
  contacto: { id: string; nombre: string | null; telefono: string; etapa: Etapa };
  estado: EstadoChat;
  ultimo: UltimoMensaje | null;
  /** Una línea de lo último que se dijo. */
  vista: string;
  /** Cuándo fue lo último (para ordenar y mostrar). */
  cuando: string;
  /** WhatsApp deja escribirle con texto libre hasta 24 horas después de su último mensaje. */
  abierto: boolean;
  /** Días completos desde que se le escribió y no contesta; null si lo último lo dijo él. */
  silencio: number | null;
}

const DIA = 24 * 60 * 60_000;
/** Lo que se tarda en contestar por su cuenta: antes de eso no está "sin contestar". */
export const GRACIA_MS = 5 * 60_000;

const NOMBRE_TIPO: Record<string, string> = { imagen: "Foto", audio: "Nota de voz", documento: "Documento", ubicacion: "Ubicación", plantilla: "Mensaje de aviso" };

/** Una sola línea, sin saltos ni asteriscos de WhatsApp. */
export function vistaDe(m: UltimoMensaje | null): string {
  if (!m) return "Todavía no hay mensajes";
  const texto = (m.contenido ?? "")
    // Como WhatsApp: el signo va pegado a la palabra ("*Casa*"); en "2 * 3 * 4" se queda.
    .replace(/(^|[\s(¿¡"«])([*_~])(\S(?:[^*_~\n]*\S)?)\2(?=$|[\s.,;:!?)»"])/gm, "$1$3")
    .replace(/\s+/g, " ")
    .trim();
  return texto || NOMBRE_TIPO[m.tipo] || "Archivo";
}

export function estadoDe(
  c: { estado: string; control: string; conBorrador: boolean; ultimo: UltimoMensaje | null },
  ahora: Date,
): EstadoChat {
  if (c.estado === "cerrada") return "cerrado";
  if (c.conBorrador) return "respuesta";
  if (c.estado === "escalada") return "hablar";
  if (c.ultimo?.direccion === "entrante" && ahora.getTime() - Date.parse(c.ultimo.created_at) > GRACIA_MS) return "sin_contestar";
  return c.control === "corredor" ? "tuyo" : "asistente";
}

/** Días que lleva callado después de que se le escribió. */
export function silencioDe(m: UltimoMensaje | null, ahora: Date): number | null {
  return m?.direccion === "saliente" ? Math.floor((ahora.getTime() - Date.parse(m.created_at)) / DIA) : null;
}

export type FiltroChat = "todos" | "esperan" | "tuyos" | "callados" | "cerrados";

export const FILTROS_CHAT: { valor: FiltroChat; nombre: string }[] = [
  { valor: "todos", nombre: "Todos" },
  { valor: "esperan", nombre: "Te esperan" },
  { valor: "tuyos", nombre: "Los llevas tú" },
  { valor: "callados", nombre: "No contestan" },
  { valor: "cerrados", nombre: "Archivados" },
];

/** Los que esperan algo del corredor: el mismo número del menú y de la campana, más los que nadie contestó. */
export const esperaAlgo = (c: ChatEnLista) => c.estado === "hablar" || c.estado === "respuesta" || c.estado === "sin_contestar";

export function pasaFiltro(c: ChatEnLista, f: FiltroChat): boolean {
  if (f === "cerrados") return c.estado === "cerrado";
  if (c.estado === "cerrado") return false;
  if (f === "esperan") return esperaAlgo(c);
  if (f === "tuyos") return c.estado === "tuyo";
  if (f === "callados") return (c.silencio ?? 0) >= 3 && c.contacto.etapa !== "cerrado" && c.contacto.etapa !== "perdido";
  return true;
}

/** Por nombre, teléfono o lo último que se dijo. */
export const textoDelChat = (c: ChatEnLista) => paraBuscar(`${c.contacto.nombre ?? ""} ${c.contacto.telefono} ${c.vista}`);
