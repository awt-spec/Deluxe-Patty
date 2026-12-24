import { textoLibre } from "../panel/texto-libre";
import { acortar } from "../formato";
import { cambiosDeEtapa, SIN_RECORDATORIO } from "./cierre";
import { montoClaro } from "./contable";
import { monedaDe } from "./dinero";
import { ETAPAS, NOMBRE_ETAPA, type Etapa } from "./perfil";
import { PEDIR_RECOMENDACION } from "./seguimiento";

// Mover a un cliente de etapa: qué cambia, qué queda en la Historia, qué se le dice al corredor y cuándo se le pregunta antes.
// Puro; lo usan la ficha y el tablero (app/panel/clientes/acciones.ts).

/** Una duda para el corredor: el texto y el botón con el que dice que sí. */
export interface Duda {
  texto: string;
  seguir: string;
}

export interface AntesDeEtapa {
  etapa: Etapa;
  nombre: string | null;
  motivo_perdida: string | null;
  seguimiento_fecha: string | null;
  seguimiento_nota: string | null;
  cierre_precio: number | string | null;
  cierre_comision: number | string | null;
  cierre_moneda: string | null;
  oferta_monto: number | string | null;
  oferta_moneda: string | null;
}

export type PlanEtapa =
  | { tipo: "igual"; aviso: string }
  | { tipo: "cambia"; cambios: Record<string, unknown>; historia: { tipo: "etapa" | "cierre"; texto: string }[]; aviso: string; duda: Duda | null };

const NOMBRE_MAXIMO = 40;
/** "Laura Méndez", cortado si es larguísimo; null si no tiene. */
export function nombreCorto(nombre: string | null | undefined): string | null {
  const n = (nombre ?? "").trim();
  return n.length > NOMBRE_MAXIMO ? acortar(n, NOMBRE_MAXIMO - 1) : n || null;
}
/** "Laura Méndez pasó a Visita" o, sin nombre, "Pasó a Visita". */
const deQuien = (nombre: string | null, frase: string) => (nombreCorto(nombre) ? `${nombreCorto(nombre)} ${frase}` : frase.charAt(0).toUpperCase() + frase.slice(1));

/** Lo que se pierde al sacar de Cerró a un cliente con la venta anotada. */
function dudaDeAnular(c: AntesDeEtapa, operacion: string | null): Duda {
  const moneda = monedaDe(c.cierre_moneda);
  const alquiler = operacion === "alquiler";
  const precio = c.cierre_precio === null ? "" : ` de ${montoClaro(Number(c.cierre_precio), moneda)}${alquiler ? " al mes" : ""}`;
  const comision = c.cierre_comision === null ? "" : ` y su comisión de ${montoClaro(Number(c.cierre_comision), moneda)}`;
  return { texto: `Se anula ${alquiler ? "el alquiler" : "la venta"}${precio}${comision}.`, seguir: alquiler ? "Sí, anularlo" : "Sí, anularla" };
}

/** Regresar a quien ya ofreció: casi siempre se soltó en la columna de al lado. */
function dudaDeRegresar(c: AntesDeEtapa, etapa: Etapa): Duda | null {
  if (c.etapa !== "negociando" || c.oferta_monto === null || ETAPAS.indexOf(etapa) > ETAPAS.indexOf(c.etapa)) return null;
  return { texto: `Tiene una oferta de ${montoClaro(Number(c.oferta_monto), monedaDe(c.oferta_moneda))}: se queda anotada en su ficha.`, seguir: `Sí, regresarlo a ${NOMBRE_ETAPA[etapa]}` };
}

function historiaDeAnular(c: AntesDeEtapa): string {
  const moneda = monedaDe(c.cierre_moneda);
  const partes = [
    c.cierre_precio === null ? null : `era ${montoClaro(Number(c.cierre_precio), moneda)}`,
    c.cierre_comision === null ? null : `comisión ${montoClaro(Number(c.cierre_comision), moneda)}`,
  ].filter(Boolean);
  return `Cierre anulado${partes.length ? `: ${partes.join(" · ")}` : ""}`;
}

/** Por qué se perdió: el texto de un botón (`MOTIVOS_PERDIDA`) o uno propio. */
export const leerMotivo = (valor: unknown) => textoLibre(String(valor ?? "").replace(/\s+/g, " "), 200, "El motivo");

/** `operacion`: venta o alquiler de la casa que cerró, para decirlo como es. */
export function planearEtapa(antes: AntesDeEtapa, etapa: Etapa, e: { motivo: string | null; operacion: string | null; ahora: string }): PlanEtapa {
  const motivo = etapa === "perdido" ? e.motivo : null;
  if (antes.etapa === etapa) {
    // Tocar la etapa en la que ya está no cuenta como cambio: ni reinicia los días ni ensucia la Historia.
    if (!motivo || motivo === antes.motivo_perdida) return { tipo: "igual", aviso: `${deQuien(antes.nombre, `ya está en ${NOMBRE_ETAPA[etapa]}`)}.` };
    return { tipo: "cambia", cambios: { motivo_perdida: motivo }, historia: [{ tipo: "etapa", texto: `Se perdió: ${motivo}` }], aviso: "Listo, anoté por qué se perdió.", duda: null };
  }
  const { cambios: deEtapa, anulado } = cambiosDeEtapa(antes, etapa, e.ahora);
  // Ya no compró: pedirle que te recomiende deja de tener sentido. Los que puso el corredor se quedan.
  const cambios = antes.etapa === "cerrado" && antes.seguimiento_nota === PEDIR_RECOMENDACION ? { ...deEtapa, ...SIN_RECORDATORIO } : deEtapa;
  const aviso = [
    `${deQuien(antes.nombre, `pasó a ${NOMBRE_ETAPA[etapa]}`)}.`,
    etapa === "cerrado" ? "Falta anotar el precio y tu comisión." : null,
    antes.seguimiento_fecha && "seguimiento_fecha" in cambios ? "Quité su recordatorio." : null,
    etapa === "perdido" && !motivo ? "¿Por qué se perdió? Anótalo: así sabes qué mejorar." : null,
  ];
  return {
    tipo: "cambia",
    cambios: { ...cambios, motivo_perdida: motivo },
    historia: [
      ...(anulado ? [{ tipo: "cierre" as const, texto: historiaDeAnular(antes) }] : []),
      { tipo: "etapa", texto: `Pasó a ${NOMBRE_ETAPA[etapa]}${motivo ? `: ${motivo}` : ""}` },
    ],
    aviso: aviso.filter(Boolean).join(" "),
    duda: anulado ? dudaDeAnular(antes, e.operacion) : dudaDeRegresar(antes, etapa),
  };
}
