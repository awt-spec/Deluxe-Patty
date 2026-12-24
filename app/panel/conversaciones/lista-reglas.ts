import type { ChatEncontrado } from "@/lib/panel/bandeja";
import { esperaAlgo, FILTROS_CHAT, pasaFiltro, trozoDe, type ChatEnLista, type FiltroChat, type Trozo } from "@/lib/panel/bandeja-reglas";
import { coincide, paraBuscar } from "@/lib/panel/formato-panel";

// La lista de chats en la pantalla: qué filtros se ofrecen, las direcciones que llevan el filtro y cómo se juntan los resultados de una
// búsqueda. Puro; en qué está cada chat lo decide `lib/panel/bandeja-reglas.ts`.

export const RUTA_CHATS = "/panel/conversaciones";

export const filtroDe = (valor: string | null | undefined): FiltroChat => FILTROS_CHAT.find((f) => f.valor === valor)?.valor ?? "todos";

/** El chat abierto según la dirección, o null en la lista sola. */
export const chatAbierto = (ruta: string): string | null => /^\/panel\/conversaciones\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i.exec(ruta)?.[1]?.toLowerCase() ?? null;

function conBusqueda(ruta: string, valores: Record<string, string | null | undefined>): string {
  const q = new URLSearchParams(Object.entries(valores).filter((e): e is [string, string] => !!e[1]));
  return q.size ? `${ruta}?${q}` : ruta;
}

export const direccionDeLista = (ver: FiltroChat = "todos"): string => conBusqueda(RUTA_CHATS, { ver: ver === "todos" ? null : ver });

/** Con el filtro puesto, para que la lista siga igual; `mensaje` abre el chat en ese mensaje. Lo buscado no va: suele ser un nombre. */
export const direccionDeChat = (id: string, { ver = "todos", mensaje = null }: { ver?: FiltroChat; mensaje?: string | null } = {}): string =>
  conBusqueda(`${RUTA_CHATS}/${id}`, { ver: ver === "todos" ? null : ver, mensaje });

export type Cuantos = Record<FiltroChat, number>;
export const cuantosPorFiltro = (chats: ChatEnLista[]): Cuantos =>
  Object.fromEntries(FILTROS_CHAT.map(({ valor }) => [valor, chats.filter((c) => pasaFiltro(c, valor)).length])) as Cuantos;

/** Los filtros vacíos no ocupan lugar, salvo los dos de siempre y el que está puesto. */
export const filtrosALaVista = (cuantos: Cuantos, actual: FiltroChat) =>
  FILTROS_CHAT.filter(({ valor }) => valor === "todos" || valor === "esperan" || valor === actual || cuantos[valor] > 0);

/** Hasta aquí cabe entero delante de un mensaje o en un botón chico. */
const NOMBRE_CHICO = 14;
/** «Patty»; de un nombre largo («Valentina Guadalupe de Deluxe»), el primero: si no, en una fila no queda lugar para lo que se dijo. */
export const nombreChico = (asistente: string): string => (asistente.length > NOMBRE_CHICO ? asistente.split(/\s+/)[0]! : asistente);

/** Quién dijo lo último, para ponerlo delante. Lo del cliente no lleva nada: se entiende. */
export function quienLoDijo(ultimo: ChatEnLista["ultimo"], asistente: string): string | null {
  if (!ultimo || ultimo.direccion === "entrante") return null;
  return ultimo.autor === "asistente" ? nombreChico(asistente) : ultimo.autor === "sistema" ? "Aviso" : "Tú";
}

// ---------- Buscar ----------

export interface Hallado {
  chat: ChatEnLista;
  /** "cliente": por su nombre, su teléfono o la casa. "dicho": por algo de la conversación. */
  donde: "cliente" | "dicho";
  /** Lo que se dijo, con lo buscado resaltado. */
  trozo: Trozo | null;
  /** El mensaje donde está, para abrir el chat ahí. */
  mensaje: string | null;
  cuando: string;
}

/** Letras que caben en una fila delante de lo buscado: con más, la palabra encontrada quedaría cortada en el borde. */
const ANTES_EN_FILA = 16;
export function enUnaFila(trozo: Trozo): Trozo {
  const antes = Array.from(trozo.antes);
  return antes.length > ANTES_EN_FILA ? { ...trozo, antes: `…${antes.slice(-ANTES_EN_FILA).join("").replace(/^\S*\s/, "")}` } : trozo;
}

const deQuien = ({ contacto, casa }: ChatEnLista) => paraBuscar(`${contacto.nombre ?? ""} ${contacto.telefono} ${casa ? `${casa.titulo} ${casa.codigo}` : ""}`);

/** Lo que se encuentra sin preguntarle al servidor, en los chats que ya están en la pantalla: sale mientras ella escribe. */
export function hallarAqui(chats: ChatEnLista[], busqueda: string): Hallado[] {
  return chats.flatMap((chat): Hallado[] => {
    if (coincide(deQuien(chat), busqueda)) return [{ chat, donde: "cliente", trozo: null, mensaje: null, cuando: chat.cuando }];
    const trozo = trozoDe(chat.vista, busqueda);
    return trozo ? [{ chat, donde: "dicho", trozo, mensaje: null, cuando: chat.cuando }] : [];
  });
}

/** Lo de aquí más lo que encontró el servidor en toda la conversación. Si un chat sale en los dos, vale lo del servidor: dice en qué mensaje. */
export function juntarHallados(aqui: Hallado[], encontrados: ChatEncontrado[]): { clientes: Hallado[]; dichos: Hallado[] } {
  const deAlla = encontrados.map(
    ({ encontrado, ...chat }): Hallado => ({
      chat,
      donde: encontrado.en === "mensaje" ? "dicho" : "cliente",
      trozo: encontrado.trozo,
      mensaje: encontrado.mensaje,
      cuando: encontrado.cuando ?? chat.cuando,
    }),
  );
  const vistos = new Set(deAlla.map((h) => h.chat.id));
  const todos = [...deAlla, ...aqui.filter((h) => !vistos.has(h.chat.id))];
  const recientes = (donde: Hallado["donde"]) => todos.filter((h) => h.donde === donde).sort((a, b) => Date.parse(b.cuando) - Date.parse(a.cuando));
  return { clientes: recientes("cliente"), dichos: recientes("dicho") };
}

/** "26 chats · 5 te esperan". */
export function resumenDeChats(chats: ChatEnLista[]): string {
  const abiertos = chats.filter((c) => c.estado !== "cerrado");
  const esperan = abiertos.filter(esperaAlgo).length;
  const total = abiertos.length === 1 ? "1 chat" : `${abiertos.length} chats`;
  return esperan ? `${total} · ${esperan === 1 ? "1 te espera" : `${esperan} te esperan`}` : `${total} · nadie te espera`;
}
