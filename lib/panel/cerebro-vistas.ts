import { MINIMO_ENSENADO, listaPuesta, type Renglon } from "@/app/panel/cerebro/resumen";
import type { DatosPuesta } from "./puesta";

// Las pantallas del Cerebro de IA, qué dirección lleva a cada una y lo que dice de un vistazo. Puro.

export type PestanaCerebro = "resumen" | "ensenarle" | "contesta" | "probarla";
/** "hizo" y "preguntaron" son las listas que abren las cifras del Resumen; el mapa es otra forma de ver lo que sabe. */
export type VerCerebro = "resumen" | "hizo" | "preguntaron" | "sabe" | "mapa" | "contesta";

const VISTAS: Record<string, { ver: VerCerebro; ancla?: string }> = {
  hizo: { ver: "hizo" },
  preguntaron: { ver: "preguntaron" },
  sabe: { ver: "sabe" },
  mapa: { ver: "mapa" },
  contesta: { ver: "contesta" },
  // Las de antes: siguen en la campana, en las guías, en lo que contesta la asistente y en enlaces guardados.
  necesita: { ver: "resumen", ancla: "preguntas" },
  dudas: { ver: "resumen", ancla: "preguntas" },
  fuentes: { ver: "sabe", ancla: "fuentes" },
  errores: { ver: "contesta", ancla: "correcciones" },
};

/** Qué mostrar con el `?ver=` pedido (sin él, el Resumen) y dónde bajar al abrir. */
export const leerVista = (pedido: unknown): { ver: VerCerebro; ancla?: string } =>
  (typeof pedido === "string" && Object.hasOwn(VISTAS, pedido) ? VISTAS[pedido] : undefined) ?? { ver: "resumen" };

/** Lugares que se enlazaban sin `?ver=` y ahora están en otra pestaña. El servidor no ve el "#…": los sigue el navegador. */
export const ANCLAS_DE_OTRA_PESTANA: Readonly<Record<string, string>> = {
  ensenar: "/panel/cerebro?ver=sabe#ensenar",
  correcciones: "/panel/cerebro?ver=contesta#correcciones",
};

const cosas = (n: number, una: string, varias: string) => `${n} ${n === 1 ? una : varias}`;

export interface CuentasCerebro {
  sabe: number;
  preguntas: number;
}

/** Bajo el título: «Patty sabe 13 cosas · 5 preguntas para ti · espera tu visto bueno». */
export const lineaCerebro = (asistente: string, c: CuentasCerebro, sola: boolean) =>
  [
    c.sabe ? `${asistente} sabe ${cosas(c.sabe, "cosa", "cosas")}` : `${asistente} todavía no sabe nada tuyo`,
    c.preguntas ? `${cosas(c.preguntas, "pregunta", "preguntas")} para ti` : "sin preguntas para ti",
    sola ? "contesta sola" : "espera tu visto bueno",
  ].join(" · ");

/** Los pasos dicen lo que ya está («Google conectado»); si falta, se dice al revés. */
const SI_FALTA: Record<string, string> = { fichas: "Casas sin precio o sin fotos", google: "Google sin conectar" };

export interface Completa {
  /** Los mismos pasos y el mismo conteo de la puesta en marcha (/panel/empezar). */
  listos: number;
  total: number;
  falta: Renglon[];
  hechos: string[];
  /** Con esto contestaría mejor, aunque ya se puede usar. */
  mejoras: Renglon[];
}

/** Qué tan completa está: lo que ya tiene, lo que le falta y dónde se arregla. */
export function queTanCompleta(d: { puesta: DatosPuesta; sabe: number; casasConHuecos: number }): Completa {
  const { casas, franjas, tono, temas, google } = d.puesta;
  const pasos = listaPuesta({ casas, franjas, tono, temasCorredor: temas.length, google });
  const falta = pasos.filter((p) => !p.listo).map((p) => ({ ...p, titulo: SI_FALTA[p.clave] ?? p.titulo }));
  const mejoras: Renglon[] = [];
  if (d.sabe < MINIMO_ENSENADO)
    mejoras.push({
      clave: "ensenado",
      listo: false,
      titulo: "Lo que más preguntan",
      detalle: d.sabe ? `Le enseñaste ${cosas(d.sabe, "cosa", "cosas")}. Con ${MINIMO_ENSENADO} contesta lo de siempre.` : "Todavía no le enseñaste nada: mascotas, formas de pago, zonas…",
      href: "/panel/cerebro?ver=sabe#ensenar",
      accion: "Enseñarle",
    });
  // Si falta el precio o las fotos ya se dice arriba, con la misma lista de casas.
  if (d.casasConHuecos > 0 && !falta.some((p) => p.clave === "fichas"))
    mejoras.push({
      clave: "huecos",
      listo: false,
      titulo: "Datos de tus casas",
      detalle: d.casasConHuecos === 1 ? "A 1 casa le falta algo" : `A ${d.casasConHuecos} casas les falta algo`,
      href: "/panel/cerebro?ver=sabe#huecos",
      accion: "Ver cuáles",
    });
  return { listos: pasos.length - falta.length, total: pasos.length, falta, hechos: pasos.filter((p) => p.listo).map((p) => p.titulo), mejoras };
}
