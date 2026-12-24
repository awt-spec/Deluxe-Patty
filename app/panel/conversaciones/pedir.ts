import type { ChatEncontrado } from "@/lib/panel/bandeja";
import type { MensajeChat } from "@/lib/panel/chat";

// Lo que la pantalla de Chats pide sin recargarse, desde el navegador. Son rutas y no acciones del servidor porque el navegador manda las
// acciones de una en una: preguntar si hay algo nuevo haría esperar a «Enviar», y cada una vuelve a dibujar la pantalla.

/** Cambian cuando hay algo nuevo en el chat abierto (`chat`) o en la lista (`lista`). */
export interface Huellas {
  chat: string | null;
  lista: string;
}

async function pedir<T>(ruta: string, opciones: RequestInit = {}): Promise<T> {
  // Con la sesión vencida el servidor manda a la entrada. No se sigue: preguntando cada 12 segundos, sería dibujar esa página toda la tarde.
  const r = await fetch(`/panel/conversaciones/${ruta}`, { cache: "no-store", redirect: "manual", ...opciones });
  if (!r.ok) throw new Error(`No se pudo leer (${r.status || "sin sesión"})`);
  return (await r.json()) as T;
}

/** ¿Hay algo nuevo? Se compara con las de antes. null si no se pudo saber: se pregunta otra vez más tarde. */
export async function refrescarChat(chat: string | null): Promise<Huellas | null> {
  try {
    return await pedir<Huellas>(`nuevo${chat ? `?chat=${encodeURIComponent(chat)}` : ""}`);
  } catch {
    return null;
  }
}

/** «Ver anteriores»: `antes` es el que trajo el chat o la tanda pasada. Lanza un error si no se pudo. */
export const verAnteriores = (chat: string, antes: string): Promise<{ mensajes: MensajeChat[]; hayMas: boolean; antes: string | null }> =>
  pedir(`anteriores?${new URLSearchParams({ chat, antes })}`);

/** Busca en todos los chats. Lo buscado puede ser un nombre o un teléfono: va adentro, no en la dirección, que queda en los registros. */
export const buscarEnChats = (q: string, signal?: AbortSignal): Promise<{ chats: ChatEncontrado[]; hayMas: boolean }> =>
  pedir("buscar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ q }), signal });
