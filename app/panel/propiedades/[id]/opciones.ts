// Las partes de la ficha de una casa y lo que se abre desde la dirección. Puro: lo usan el servidor y el navegador.

export const VISTAS = [
  { id: "va", nombre: "Cómo va" },
  { id: "datos", nombre: "Datos" },
  { id: "fotos", nombre: "Fotos" },
  { id: "promocion", nombre: "Promoción" },
] as const;

export type Vista = (typeof VISTAS)[number]["id"];

/** `?ver=`: la pestaña que se abre. Entra en «Cómo va». */
export const leerVista = (v: unknown): Vista => VISTAS.find((x) => x.id === v)?.id ?? "va";

/** Ventanas que se dibujan una sola vez (contexto.tsx) y se abren desde cualquier parte de la ficha. */
export type Ventana = "vender" | "reservar" | "pausar" | "reactivar" | "informe" | "corredor" | "pdf";

/** `?hacer=`: lo que piden Inicio, la lista de casas y «Qué sigue» desde otra pantalla. */
const PEDIDOS = ["vender", "reservar", "pausar", "reactivar", "proponer", "informe", "anunciar", "precio"] as const;
export type Pedido = (typeof PEDIDOS)[number];
export const leerPedido = (v: unknown): Pedido | null => PEDIDOS.find((x) => x === v) ?? null;
