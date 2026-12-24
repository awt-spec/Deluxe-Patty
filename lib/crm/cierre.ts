// Lo que el corredor escribe al anotar o corregir un cierre (ficha y tablero): el precio final, que tiene que ser
// creíble, y la comisión, que se puede escribir como porcentaje ("5", "5 %", "4,5%") o como monto. Sin React ni base:
// lo usan las acciones del servidor y, para la vista previa, los formularios del navegador.
// Dólares y colones nunca se mezclan: el precio de lista solo se compara si está en la misma moneda.

import { montoClaro, montoContable, porcentaje, redondear } from "./contable";
import { cifraAmbigua, comisionEstimada, leerCifra, monedaDe, noEntendi, traeMiles, traeMoneda, validarOferta, type Moneda } from "./dinero";

/** Precio de venta más bajo que se cree (más bajo es un error de dedo: "1,5" → $1,50). */
export const MINIMO_VENTA: Record<Moneda, number> = { USD: 1_000, CRC: 500_000 };
/** Renta mensual más baja que se cree. */
export const MINIMO_RENTA: Record<Moneda, number> = { USD: 50, CRC: 25_000 };
/** El precio final no puede ser menos de esta parte del de lista (misma moneda). */
export const PARTE_MINIMA_LISTA = 0.2;
/** Un número sin "%", sin símbolo de moneda y sin miles hasta este valor es un porcentaje: "5" = 5 %. */
export const PORCENTAJE_IMPLICITO_MAX = 20;
/** Una comisión escrita como monto que sea menos de esta parte del precio se cree un error ("5" leído como $5). */
export const PARTE_MINIMA_COMISION = 0.005;
/** Una venta por debajo de esto, sin precio de lista con el que comparar, casi siempre es una a la que le faltan ceros. */
export const VENTA_BAJA: Record<Moneda, number> = { USD: 20_000, CRC: 10_000_000 };
/** Más de estas veces el precio de lista (misma moneda) casi siempre es un cero de más. */
export const VECES_LISTA = 3;
/** Sin precio de lista con el que comparar: por encima de esto se confirma. */
export const MAXIMO_VENTA: Record<Moneda, number> = { USD: 20_000_000, CRC: 10_000_000_000 };
export const MAXIMO_RENTA: Record<Moneda, number> = { USD: 50_000, CRC: 25_000_000 };
/** Una comisión de venta por encima de este porcentaje, o del que cobra el corredor si es mayor, se confirma. */
export const COMISION_ALTA_PCT = 10;
/** Una comisión de alquiler por debajo de esta parte de un mes de renta se confirma: «1» por «un mes» se lee como el 1 %. */
export const COMISION_BAJA_RENTA_PCT = 10;

export interface ContextoCierre {
  /** "venta" o "alquiler" (de la casa o de lo que buscaba el cliente). */
  operacion?: string | null;
  /** Precio anotado en la casa. */
  lista?: { precio: number | null; moneda: string | null } | null;
}

/** El precio de lista que sirve para comparar: solo en la misma moneda (dólares y colones no se comparan). */
export function listaComparable(moneda: Moneda, lista: { precio: number | string | null; moneda: string | null } | null | undefined): number | null {
  const precio = Number(lista?.precio ?? 0);
  return lista?.moneda && precio > 0 && monedaDe(lista.moneda) === moneda ? precio : null;
}

function creible(precio: number, moneda: Moneda, c: ContextoCierre): boolean {
  const lista = listaComparable(moneda, c.lista);
  if (lista !== null && precio < lista * PARTE_MINIMA_LISTA) return false;
  const minimo = c.operacion === "alquiler" ? MINIMO_RENTA[moneda] : MINIMO_VENTA[moneda];
  return precio >= minimo;
}

/**
 * Un precio final que no se cree: menos del 20 % del de lista (misma moneda) o, en venta, menos de $1.000 / ₡500.000
 * (en alquiler, menos de $50 / ₡25.000). Devuelve el aviso con lo que se entendió y, si se puede adivinar, lo que
 * seguramente quiso escribir ("Entendí $1,50. ¿Era $1.500.000? Escríbelo completo"); null si se cree.
 */
export function precioIncreible(precio: number, moneda: Moneda, c: ContextoCierre = {}): string | null {
  if (creible(precio, moneda, c)) return null;
  const lista = listaComparable(moneda, c.lista);
  const minimo = c.operacion === "alquiler" ? MINIMO_RENTA[moneda] : MINIMO_VENTA[moneda];
  // La sugerencia: el mismo número en miles o en millones, el primero que quede cerca de la lista (o, sin lista,
  // por encima de diez veces el mínimo, porque una casa de $1.500 tampoco se cree).
  const sugerido = [1_000, 1_000_000]
    .map((f) => redondear(precio * f))
    .find((s) => (lista !== null ? s >= lista * PARTE_MINIMA_LISTA && s <= lista * 5 : s >= minimo * 10));
  const entendi = `Entendí ${montoContable(precio, moneda)}`;
  const contra = lista !== null ? ` y la casa está en ${montoContable(lista, moneda)}` : "";
  return sugerido !== undefined
    ? `${entendi}${contra}. ¿Era ${montoContable(sugerido, moneda)}? Escríbelo completo, por ejemplo ${Math.round(sugerido)}.`
    : `${entendi}${contra}: no parece el precio final. Escríbelo completo, sin abreviar.`;
}

/**
 * Un monto más alto de lo esperable no es un error (una casa se puede vender por encima de la lista), es una duda: se pregunta con
 * lo que se entendió. null si no hay nada que confirmar.
 */
export function montoAlto(monto: number, moneda: Moneda, c: ContextoCierre = {}): string | null {
  const lista = listaComparable(moneda, c.lista);
  const alquiler = c.operacion === "alquiler";
  if (lista !== null) {
    if (monto <= lista * VECES_LISTA) return null;
    const veces = String(Math.round((monto / lista) * 10) / 10).replace(".", ",");
    return `Entendí ${montoClaro(monto, moneda)}: ${veces} veces lo que pide la casa (${montoClaro(lista, moneda)}). Revisa que no sobre un cero.`;
  }
  if (monto <= (alquiler ? MAXIMO_RENTA : MAXIMO_VENTA)[moneda]) return null;
  return `Entendí ${montoClaro(monto, moneda)}${alquiler ? " al mes" : ""}. Revisa que no sobre un cero.`;
}

const EN_QUE: Record<Moneda, string> = { USD: "dólares", CRC: "colones" };

/**
 * La casa pide en una moneda y el monto va en la otra: no hay con qué compararlo, así que se pregunta con los dos a la vista. Nunca es un
 * error: cerrar en colones una casa en dólares es normal.
 */
function enOtraMoneda(monto: number, moneda: Moneda, lista: ContextoCierre["lista"]): string | null {
  const pide = Number(lista?.precio ?? 0);
  if (!lista?.moneda || pide <= 0 || monedaDe(lista.moneda) === moneda) return null;
  return `La casa pide ${montoClaro(pide, monedaDe(lista.moneda))} y esto va en ${EN_QUE[moneda]}: ${montoClaro(monto, moneda)}.`;
}

/** Lo mismo con cualquier monto que se escribe (lo que ofrece, en lo que cerró, su presupuesto): en otra moneda, muy alto o una venta muy baja. */
export function montoRaro(monto: number, moneda: Moneda, c: ContextoCierre = {}): string | null {
  const otra = enOtraMoneda(monto, moneda, c.lista);
  if (otra) return otra;
  const baja = c.operacion === "venta" && listaComparable(moneda, c.lista) === null && monto < VENTA_BAJA[moneda];
  return baja ? `Entendí ${montoClaro(monto, moneda)}. Revisa que no le falten ceros.` : montoAlto(monto, moneda, c);
}

/** De qué se saca la comisión: del precio de la casa o de lo que se paga un mes. */
const deQue = (operacion: string | null | undefined) => (operacion === "alquiler" ? "de un mes de renta" : "del precio");

/**
 * Lo mismo con la comisión: en una venta, la muy alta; en un alquiler, donde nunca pasa de un mes de renta (`leerComision`), la muy
 * baja. Cero no se pregunta: se escribe a propósito.
 */
export function comisionRara(comision: number, precio: number, moneda: Moneda, operacion: string | null, pctCorredor: number | null | undefined): string | null {
  const pct = redondear((comision / precio) * 100);
  const rara = operacion === "alquiler" ? comision > 0 && pct < COMISION_BAJA_RENTA_PCT : pct > Math.max(COMISION_ALTA_PCT, pctCorredor ?? 0);
  return rara ? `Tu comisión quedaría en ${montoClaro(comision, moneda)}, el ${porcentaje(pct)} ${deQue(operacion)}.` : null;
}

export type ComisionLeida =
  | { ok: true; comision: number | null; porcentaje: number | null }
  | { ok: false; motivo: string };

/** "«1,180» puede ser 1,18 o 1.180. Escribe … sin la coma: 1180, o con punto de miles: 1.180." */
export const ambigua = (texto: string, que: string) => {
  const [a, b] = texto.replace(/[^\d,]/g, "").split(",");
  const decimal = b.replace(/0+$/, "");
  return `«${texto.trim()}» puede ser ${decimal ? `${a},${decimal}` : a} o ${a}.${b}. Escribe ${que} sin la coma: ${a}${b}, o con punto de miles: ${a}.${b}.`;
};

/** "0,3 %"; lo que redondeado daría cero, "menos del 0,01 %". */
const partePequena = (parte: number) => (parte < 0.0001 ? `menos del ${porcentaje(0.01)}` : porcentaje(parte * 100));

/**
 * La comisión escrita: vacía → null (se estima después); "5", "5%", "5 %", "4,5%" → porcentaje del precio (un número
 * sin "%" cuenta como porcentaje si es de 20 o menos y no trae símbolo de moneda ni miles); lo demás es un monto.
 * Un monto que no llega al 0,5 % del precio se rechaza (casi siempre es un porcentaje mal escrito), y nunca puede pasar
 * del precio (en alquiler, un mes de renta es igual al precio, así que cabe). "0" es cero de verdad.
 * En un alquiler, de 21 a 100 sin símbolo puede ser cualquiera de los dos («50»: medio mes o $50) y se pide aclararlo.
 */
export function leerComision(texto: string, precio: number, moneda: Moneda, operacion: string | null = null): ComisionLeida {
  const ejemplo = operacion === "alquiler" ? "50 %" : "5 %";
  const crudo = String(texto ?? "").trim();
  if (!crudo) return { ok: true, comision: null, porcentaje: null };
  const conPct = crudo.includes("%");
  const sinPct = crudo.replace(/%/g, "").trim();
  const conMoneda = traeMoneda(sinPct);
  if (conPct && conMoneda) return { ok: false, motivo: `Revisa la comisión: escribe un porcentaje (${ejemplo}) o un monto ($${operacion === "alquiler" ? "1.500" : "15.000"}), no las dos cosas.` };
  if (cifraAmbigua(sinPct) && !(conPct || conMoneda)) return { ok: false, motivo: `Revisa la comisión: ${ambigua(sinPct, "el monto")} Si es un porcentaje, agrégale %: 4,5 %.` };
  const n = leerCifra(sinPct);
  if (n === null || n === "invalido") return { ok: false, motivo: `Revisa la comisión. ${noEntendi(sinPct)} O un porcentaje: ${ejemplo}.` };
  const pelado = !conPct && !conMoneda && !traeMiles(sinPct);
  if (conPct || (pelado && n <= PORCENTAJE_IMPLICITO_MAX)) {
    if (n > 100) return { ok: false, motivo: `Revisa la comisión: el porcentaje va de 0 a 100, por ejemplo ${ejemplo}.` };
    return { ok: true, comision: redondear((precio * n) / 100), porcentaje: redondear(n) };
  }
  if (n > precio) {
    const tope = operacion === "alquiler" ? "un mes de renta" : "el precio";
    return { ok: false, motivo: `La comisión no puede ser mayor que ${tope} (${montoContable(precio, moneda)}). Escribe el monto que ganaste o el porcentaje (${ejemplo}).` };
  }
  if (n > 0 && n < precio * PARTE_MINIMA_COMISION) {
    return {
      ok: false,
      motivo: `Entendí una comisión de ${montoContable(n, moneda)}, que es ${partePequena(n / precio)} ${deQue(operacion)}. Escribe el monto completo o el porcentaje con %, por ejemplo ${ejemplo}.`,
    };
  }
  if (operacion === "alquiler" && pelado && n <= 100) {
    const [monto, parte] = [montoClaro(n, moneda), porcentaje(n)];
    return { ok: false, motivo: `Revisa la comisión: «${crudo}» puede ser ${monto} o el ${parte} de la renta. Escribe ${monto} o ${parte}.` };
  }
  return { ok: true, comision: redondear(n), porcentaje: null };
}

/**
 * Precio y comisión de un cierre (ficha y tablero). El precio es obligatorio, mayor que cero, sin la coma ambigua
 * ("1,180") y creíble (precioIncreible); la comisión, como la lee leerComision.
 */
export function validarCierre(
  precioTexto: string,
  comisionTexto: string,
  moneda: Moneda,
  contexto: ContextoCierre = {},
): { ok: true; precio: number; comision: number | null; porcentaje: number | null } | { ok: false; motivo: string } {
  // Con el nombre que tiene el campo: en un alquiler no hay «precio final».
  const alquiler = contexto.operacion === "alquiler";
  const campo = alquiler ? "la renta" : "el precio";
  if (cifraAmbigua(precioTexto)) return { ok: false, motivo: `Revisa ${campo}: ${ambigua(precioTexto, campo)}` };
  const precio = leerCifra(precioTexto);
  if (precio === null) return { ok: false, motivo: alquiler ? "Escribe la renta de cada mes." : "Escribe el precio final." };
  if (precio === "invalido") return { ok: false, motivo: `Revisa ${campo}. ${noEntendi(precioTexto)}` };
  if (precio <= 0) return { ok: false, motivo: `${alquiler ? "La renta" : "El precio final"} tiene que ser mayor que cero.` };
  const final = redondear(precio);
  const increible = precioIncreible(final, moneda, contexto);
  if (increible) return { ok: false, motivo: alquiler ? increible.replace("no parece el precio final. Escríbelo completo", "no parece la renta de cada mes. Escríbela completa") : increible };
  const comision = leerComision(comisionTexto, final, moneda, contexto.operacion ?? null);
  if (!comision.ok) return comision;
  return { ok: true, precio: final, comision: comision.comision, porcentaje: comision.porcentaje };
}

/**
 * La comisión que queda al corregir un cierre con el campo vacío: la de antes si no cambiaron el precio, la moneda ni
 * la operación (venta o alquiler); si cambió algo, null (se recalcula con la regla del corredor).
 */
export function comisionAlCorregir(
  antes: { precio: number | null; moneda: string | null; comision: number | null; operacion: string | null },
  ahora: { precio: number; moneda: Moneda; operacion: string | null },
): number | null {
  if (antes.comision === null || antes.comision === undefined || antes.precio === null || antes.precio === undefined) return null;
  const igual =
    redondear(Number(antes.precio)) === redondear(ahora.precio) && monedaDe(antes.moneda) === ahora.moneda && (antes.operacion ?? null) === (ahora.operacion ?? null);
  return igual ? redondear(Number(antes.comision)) : null;
}

/**
 * Vista previa, debajo del campo de la comisión, de lo que se va a guardar: "= $59.000,00 (5 % del precio)" o, vacía,
 * "Se calcula: $59.000,00 (5 %)". Con el aviso si no se entiende. null mientras no haya un precio.
 */
export function previaComision(e: {
  precio: string;
  comision: string;
  moneda: Moneda;
  comisionPct: number;
  operacion: string | null;
  /** Al corregir: la comisión de ahora, que se queda si no cambia nada. */
  actual?: { precio: number | null; moneda: string | null; comision: number | null; operacion: string | null } | null;
}): { texto: string; error: boolean } | null {
  if (cifraAmbigua(e.precio)) return null;
  const precio = leerCifra(e.precio);
  if (typeof precio !== "number" || precio <= 0) return null;
  const leida = leerComision(e.comision, precio, e.moneda, e.operacion);
  if (!leida.ok) return { texto: leida.motivo, error: true };
  if (leida.comision === null) {
    const queda = e.actual ? comisionAlCorregir(e.actual, { precio, moneda: e.moneda, operacion: e.operacion }) : null;
    if (queda !== null) return { texto: `Se queda en ${montoContable(queda, e.moneda)}`, error: false };
    const estimada = comisionEstimada(precio, e.comisionPct, e.operacion);
    const regla = e.operacion === "alquiler" ? "un mes de renta" : porcentaje(e.comisionPct);
    return { texto: `Se calcula: ${montoContable(estimada, e.moneda)} (${regla})`, error: false };
  }
  const pct = redondear(leida.porcentaje ?? (leida.comision / precio) * 100);
  const parte = e.operacion === "alquiler" && pct === 100 ? "un mes de renta" : `${porcentaje(pct)} ${deQue(e.operacion)}`;
  return { texto: `= ${montoContable(leida.comision, e.moneda)} (${parte})`, error: false };
}

/** La etiqueta del campo: "Tu comisión: % o monto. Vacía: 5 %" (en alquiler, "un mes de renta"). */
export const etiquetaComision = (comisionPct: number, operacion: string | null) =>
  `Tu comisión: % o monto. Vacía: ${operacion === "alquiler" ? "un mes de renta" : porcentaje(comisionPct)}`;

/** Sin cierre anotado. La moneda vuelve a la de por defecto: la columna no admite quedar vacía y la base rechazaba el cambio entero. */
const SIN_CIERRE = { cierre_precio: null, cierre_comision: null, cierre_moneda: "USD", cierre_propiedad_id: null, cierre_at: null } as const;
/** Con el que cerró o se perdió ya no queda nada que recordar: el recordatorio seguía saliendo en Inicio semanas después. */
export const SIN_RECORDATORIO = { seguimiento_fecha: null, seguimiento_nota: null } as const;

/**
 * Qué cambia en el cliente al moverlo de etapa (ficha o tablero). Entrar a "Cerró" desde otra etapa empieza un cierre
 * nuevo: se borra cualquier cierre viejo y la fecha es la de hoy, así lo ganado cuenta en este mes (antes un cliente
 * reabierto y vuelto a cerrar se quedaba con la fecha y las cifras del cierre anterior). Salir de "Cerró" anula el
 * cierre (`anulado`: había precio o comisión anotados; se pregunta antes y la Historia lo dice). "Cambiar el cierre" no pasa
 * por aquí: corrige sin volver a fechar.
 */
export function cambiosDeEtapa(
  antes: { etapa?: string | null; cierre_precio?: number | string | null; cierre_comision?: number | string | null },
  etapa: string,
  ahora: string,
): { cambios: Record<string, unknown>; anulado: boolean } {
  const cambios: Record<string, unknown> = { etapa, etapa_at: ahora, ...(etapa === "cerrado" || etapa === "perdido" ? SIN_RECORDATORIO : {}) };
  if (etapa === "cerrado" && antes.etapa !== "cerrado") return { cambios: { ...cambios, ...SIN_CIERRE, cierre_at: ahora }, anulado: false };
  if (antes.etapa === "cerrado" && etapa !== "cerrado") {
    return { cambios: { ...cambios, ...SIN_CIERRE }, anulado: (antes.cierre_precio ?? antes.cierre_comision ?? null) !== null };
  }
  return { cambios, anulado: false };
}

/**
 * Oferta de la ficha con el mismo criterio que el cierre: vacía → null (se quita); «1,180» se pregunta (¿1,18 o
 * 1.180?) y una cifra que no se cree (menos del 20 % de la lista en la misma moneda o, en venta, menos de $1.000 /
 * ₡500.000) se explica con lo que se entendió. Antes «1,180» guardaba una oferta de $1.180 por una casa de $2.800 y
 * pasaba al cliente a Negociando.
 */
export function validarOfertaCon(
  valor: string,
  moneda: Moneda,
  contexto: ContextoCierre = {},
): { ok: true; valor: number | null } | { ok: false; motivo: string } {
  if (cifraAmbigua(valor)) return { ok: false, motivo: `Revisa la oferta: ${ambigua(valor, "la oferta")}` };
  const leida = validarOferta(valor);
  if (!leida.ok || leida.valor === null) return leida;
  const increible = precioIncreible(leida.valor, moneda, contexto);
  if (increible) return { ok: false, motivo: `Revisa la oferta. ${increible.replace("no parece el precio final", "no parece la oferta")}` };
  return leida;
}
