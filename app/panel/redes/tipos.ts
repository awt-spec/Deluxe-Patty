import type { FotoParaAnalisis } from "@/lib/redes/analisis-fotos";
import type { CasaEstratega } from "@/lib/redes/estratega";
import type { Falta, Pieza } from "@/lib/redes/material";

/** Una casa en la lista: lo que se ve de ella y qué se puede sacar. Nada de clientes ni de dueños llega al navegador. */
export interface CasaLista {
  id: string;
  codigo: string;
  titulo: string;
  estado: "activa" | "reservada" | "inactiva";
  operacion: "venta" | "alquiler";
  /** «Casa en venta · Escazú». */
  etiqueta: string;
  /** «$2.500 al mes»; null si no tiene precio. */
  precio: string | null;
  portada: string | null;
  fotos: number;
  piezas: { pieza: Pieza; falta: string | null }[];
  faltas: Falta[];
  /** «6 fotos, 2 sin mejorar · Sin precio». */
  nota: string;
  movimiento: { dias: number; texto: string };
  anuncio: { texto: string; tono: "ambar" | "rojo" | null };
}

/** La casa con que se trabaja en Mejorar un post, Pautas, Estrategia y Analizar fotos. */
export type CasaElegida = CasaEstratega & {
  /** Los datos se cambian en el sitio web del corredor, no en la ficha. */
  delSitio: boolean;
  etiqueta: string;
  precioTexto: string | null;
  /** Las que se analizan: la mejor versión real de cada foto, en su orden. */
  fotos: FotoParaAnalisis[];
  /** Cuántas tiene en total. */
  totalFotos: number;
};
