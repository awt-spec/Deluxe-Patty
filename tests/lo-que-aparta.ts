import { leerPedido } from "../lib/agenda/bloquear";

/** Lo que el código da por entendido para apartar; null si pide quitar, si le falta un dato o si no lo sabe leer. */
export function loQueAparta(texto: string, ahora: Date, zona: string) {
  const l = leerPedido(texto, ahora, zona);
  return l?.accion === "apartar" ? l.pedido : null;
}
