import type { Etapa } from "../crm/perfil";
import { inicioSinPartir } from "../whatsapp/formato";
import { cuerpoDe, enUnaLinea, resumenCuerpo } from "./chat-reglas";
import { paraBuscar } from "./formato-panel";

// La lista de chats: en qué está cada uno, qué se ve de su último mensaje y cómo se busca. Puro; se lee en `bandeja.ts`.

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
  /** Días completos desde que se le escribió y no contesta; null si lo último lo dijo él o no le llegó. */
  silencio: number | null;
  /** Lo que escribió el cliente y nadie ha contestado: cuántos mensajes (hasta 30) y desde cuándo espera. */
  sinContestar: { cuantos: number; desde: string } | null;
  /** La casa que le interesa. */
  casa: { titulo: string; codigo: string } | null;
}

const DIA = 24 * 60 * 60_000;
/** Lo que se tarda en contestar por su cuenta: antes de eso no está "sin contestar". */
export const GRACIA_MS = 5 * 60_000;
/** Quien escribió hace más que esto ya no «te espera»: es la misma cuenta de Inicio, la campana y el plan (lib/datos/sin-contestar.ts). */
export const ESPERA_MS = 14 * DIA;

/** Una sola línea, sin saltos, asteriscos de WhatsApp ni direcciones de internet: "Foto: la cocina". */
export const vistaDe = (m: UltimoMensaje | null): string => (m ? resumenCuerpo(cuerpoDe(m)) : "Todavía no hay mensajes");

/**
 * `sinContestar`: lo que calculó `sinContestarDe` con sus últimos mensajes; si no se da, se mira solo de quién es el último. Pedir
 * hablar con el corredor gana a la respuesta que haya dejado la asistente: esa solo le avisa que ya se lo pasó. `escribio`: cuándo
 * escribió el cliente por última vez, que es de donde se cuentan las dos semanas.
 */
export function estadoDe(
  c: { estado: string; control: string; conBorrador: boolean; ultimo: UltimoMensaje | null; sinContestar?: ChatEnLista["sinContestar"]; escribio?: string | null },
  ahora: Date,
): EstadoChat {
  if (c.estado === "cerrada") return "cerrado";
  if (c.estado === "escalada") return "hablar";
  if (c.conBorrador) return "respuesta";
  const espera = c.sinContestar === undefined ? c.ultimo?.direccion === "entrante" : c.sinContestar !== null;
  const hace = (cuando: string) => ahora.getTime() - Date.parse(cuando);
  if (espera && c.ultimo && hace(c.ultimo.created_at) > GRACIA_MS && hace(c.escribio ?? c.ultimo.created_at) <= ESPERA_MS) return "sin_contestar";
  return c.control === "corredor" ? "tuyo" : "asistente";
}

/** Días que lleva callado después de que se le escribió. Lo que no le llegó no cuenta: no está callado, no lo ha visto. */
export function silencioDe(m: UltimoMensaje | null, ahora: Date): number | null {
  return m?.direccion === "saliente" && m.estado_entrega !== "fallido" ? Math.floor((ahora.getTime() - Date.parse(m.created_at)) / DIA) : null;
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

/** Los que esperan al corredor, primero quien lleva más tiempo, y después los demás, primero lo más reciente. */
export function repartirChats(chats: ChatEnLista[]): { esperan: ChatEnLista[]; resto: ChatEnLista[] } {
  const desde = (c: ChatEnLista) => Date.parse(c.sinContestar?.desde ?? c.cuando);
  return {
    esperan: chats.filter(esperaAlgo).sort((a, b) => desde(a) - desde(b)),
    resto: chats.filter((c) => !esperaAlgo(c)).sort((a, b) => Date.parse(b.cuando) - Date.parse(a.cuando)),
  };
}

// ---------- Buscar en todos los chats ----------

/** El pedazo donde está lo que se buscó, para mostrarlo con lo encontrado resaltado. */
export interface Trozo {
  antes: string;
  igual: string;
  despues: string;
}

/** Con menos letras, buscar en los mensajes trae casi todos los chats. */
export const LETRAS_NOMBRE = 2;
export const LETRAS_MENSAJE = 3;

const CON_TILDE: Record<string, string> = { a: "aáàâãä", e: "eéèêë", i: "iíìîï", o: "oóòôõö", u: "uúùûü", n: "nñ", c: "cç" };
/**
 * Una palabra (ya sin tildes) como expresión para la base, que no sabe comparar sin tildes: cada letra que puede llevarla va con todas sus
 * formas. Lo demás va tal cual: un punto es un punto.
 */
export const patronDe = (palabra: string): string =>
  Array.from(palabra, (l) => {
    const formas = CON_TILDE[l];
    return formas ? `[${formas}${formas.toUpperCase()}]` : l.replace(/[.^$*+?()[\]{}|\\]/, "\\$&");
  }).join("");

/** ¿Es un teléfono? Sus números sin formato, o null. */
export function digitosBuscados(busqueda: string): string | null {
  const digitos = busqueda.replace(/\D/g, "");
  return digitos.length >= 4 && /^[\d\s()+.-]+$/.test(busqueda) ? digitos : null;
}

/** Dónde aparece lo buscado: la frase completa o, si están todas las palabras pero sueltas, la más larga. null si falta alguna. */
export function trozoDe(texto: string, busqueda: string, alrededor = 40): Trozo | null {
  const letras = Array.from(enUnaLinea(texto).normalize("NFC"));
  // Sin tildes ni mayúsculas, y de qué letra del texto viene cada una: para resaltar lo que de verdad está escrito.
  let plano = "";
  const origen: number[] = [];
  letras.forEach((letra, i) => {
    const simple = letra === " " ? letra : paraBuscar(letra);
    plano += simple;
    // Una por posición y no por letra: un emoji ocupa dos.
    for (let k = 0; k < simple.length; k++) origen.push(i);
  });
  const frase = paraBuscar(busqueda);
  const palabras = frase.split(" ").filter(Boolean);
  if (palabras.length === 0 || !palabras.every((p) => plano.includes(p))) return null;
  const buscada = plano.includes(frase) ? frase : palabras.sort((a, b) => b.length - a.length)[0]!;
  const en = plano.indexOf(buscada);
  const desde = origen[en]!;
  const hasta = origen[en + buscada.length - 1]! + 1;
  const antes = letras.slice(0, desde).join("");
  const despues = letras.slice(hasta).join("");
  return {
    // Se corta en un espacio: media palabra al principio o al final no se entiende.
    antes: antes.length > alrededor ? `…${antes.slice(-alrededor).replace(/^\S*\s/, "")}` : antes,
    igual: letras.slice(desde, hasta).join(""),
    despues: despues.length > alrededor * 2 ? `${inicioSinPartir(despues, alrededor * 2).replace(/\s\S*$/, "")}…` : despues,
  };
}
