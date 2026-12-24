import { normalizarZona, sinTildes, zonaConocida } from "../agenda/zonas";
import { limpiarTexto, textoLibre } from "../panel/texto-libre";
import { ambigua, montoRaro, precioIncreible } from "./cierre";
import { centavos, cifraAmbigua, leerCifra, monedaDe, noEntendi, type Moneda } from "./dinero";
import type { Busca } from "./perfil";

// "Qué busca" escrito por el corredor. Cambia solo los campos que trae el formulario: lo demás, que la asistente anotó del chat, se
// queda. Lo que no se entiende no se guarda y se dice en su campo (antes un presupuesto en palabras borraba el que había). Puro.

export const MAXIMO_ZONAS = 6;
const LARGO_ZONA = 60;
export const MAXIMO_CUARTOS = 20;

type Leido<T> = { ok: true; valor: T } | { ok: false; motivo: string };

export type BuscaLeida =
  | {
      ok: true;
      busca: Busca;
      /** Las zonas nuevas que el mapa no conoce: se guardan igual, pero así no encajan con ninguna casa. */
      desconocidas: string[];
      duda: string | null;
    }
  | { ok: false; motivo: string; campo: string };

/** Vacío → null (sin tope). El mínimo depende de si compra o alquila; sin saberlo, el del alquiler, que es el más bajo. */
export function leerPresupuesto(escrito: string, moneda: Moneda, operacion: string | undefined): Leido<number | null> {
  if (cifraAmbigua(escrito)) return { ok: false, motivo: `Revisa el presupuesto: ${ambigua(escrito, "el monto")}` };
  const n = leerCifra(escrito);
  if (n === null) return { ok: true, valor: null };
  if (n === "invalido") return { ok: false, motivo: `Revisa el presupuesto. ${noEntendi(escrito)}` };
  if (n === 0) return { ok: false, motivo: "El presupuesto tiene que ser mayor que cero. Para quitarlo, deja el campo vacío." };
  const increible = precioIncreible(n, moneda, { operacion: operacion ?? "alquiler" });
  if (increible) return { ok: false, motivo: `Revisa el presupuesto. ${increible.replace("no parece el precio final", "no parece un presupuesto")}` };
  return { ok: true, valor: centavos(n) };
}

/** Las zonas de una caja con comas o de varias fichas, con su nombre de la lista y sin repetir. */
export function leerZonas(escritas: string[]): Leido<string[]> {
  const zonas = new Map<string, string>();
  for (const z of escritas.flatMap((e) => limpiarTexto(e).split(",")).map(normalizarZona).filter(Boolean)) zonas.set(sinTildes(z), z);
  const lista = [...zonas.values()];
  if (lista.length > MAXIMO_ZONAS) return { ok: false, motivo: `Elige hasta ${MAXIMO_ZONAS} zonas (hay ${lista.length}).` };
  const larga = lista.find((z) => z.length > LARGO_ZONA);
  return larga ? { ok: false, motivo: `«${larga.slice(0, 30)}…» es muy largo para una zona. Escribe solo el nombre del lugar.` } : { ok: true, valor: lista };
}

/** Campos: `operacion`, `tipo`, `zonas` (o `zona`), `presupuesto` + `moneda` y `cuartos` (o `habitaciones`). */
export function leerBusca(f: FormData, actual: Busca): BuscaLeida {
  const texto = (k: string) => limpiarTexto(f.get(k)).trim();
  const busca: Busca = { ...actual };
  const poner = <K extends keyof Busca>(k: K, v: Busca[K] | null | undefined) => {
    if (v === null || v === undefined) delete busca[k];
    else busca[k] = v;
  };
  let desconocidas: string[] = [];
  let duda: string | null = null;

  if (f.has("operacion")) {
    const o = texto("operacion");
    if (o && o !== "venta" && o !== "alquiler") return { ok: false, motivo: "Elige si quiere comprar o alquilar.", campo: "operacion" };
    poner("operacion", (o || null) as Busca["operacion"] | null);
  }
  if (f.has("tipo")) {
    const tipo = textoLibre(texto("tipo"), 40, "El tipo");
    if (!tipo.ok) return { ok: false, motivo: tipo.motivo, campo: "tipo" };
    poner("tipo", tipo.valor);
  }
  const campoZonas = f.has("zonas") ? "zonas" : f.has("zona") ? "zona" : null;
  if (campoZonas) {
    const zonas = leerZonas(f.getAll(campoZonas).map(String));
    if (!zonas.ok) return { ok: false, motivo: zonas.motivo, campo: campoZonas };
    desconocidas = zonas.valor.filter((z) => !zonaConocida(z) && !actual.zonas?.includes(z));
    poner("zonas", zonas.valor.length ? zonas.valor : null);
  }
  if (f.has("presupuesto")) {
    const moneda = f.has("moneda") ? monedaDe(texto("moneda")) : monedaDe(actual.moneda);
    const tope = leerPresupuesto(texto("presupuesto"), moneda, busca.operacion);
    if (!tope.ok) return { ok: false, motivo: tope.motivo, campo: "presupuesto" };
    poner("presupuesto_max", tope.valor);
    poner("moneda", tope.valor === null ? null : moneda);
    const nuevo = tope.valor !== actual.presupuesto_max || moneda !== monedaDe(actual.moneda) || busca.operacion !== actual.operacion;
    if (tope.valor !== null && nuevo) duda = montoRaro(tope.valor, moneda, { operacion: busca.operacion });
  }
  const campoCuartos = f.has("cuartos") ? "cuartos" : f.has("habitaciones") ? "habitaciones" : null;
  if (campoCuartos) {
    const n = Number(texto(campoCuartos) || 0);
    if (!Number.isInteger(n) || n < 0 || n > MAXIMO_CUARTOS) return { ok: false, motivo: `Escribe cuántos cuartos, en números: de 1 a ${MAXIMO_CUARTOS}.`, campo: campoCuartos };
    poner("habitaciones", n || null);
  }
  return { ok: true, busca, desconocidas, duda };
}

/** "No conozco «Marte»: la guardé tal cual." */
export function avisoZonas(desconocidas: string[]): string | null {
  if (desconocidas.length === 0) return null;
  const nombres = desconocidas.map((z) => `«${z}»`);
  const lista = nombres.length === 1 ? nombres[0] : `${nombres.slice(0, -1).join(", ")} ni ${nombres.at(-1)}`;
  return `No conozco ${lista}: ${nombres.length === 1 ? "la guardé" : "las guardé"} tal cual.`;
}
