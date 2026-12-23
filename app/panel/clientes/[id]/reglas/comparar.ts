import { diasEntreFechas, fechaIso, fechaLocal } from "@/lib/agenda/tiempo";
import { monedaDe } from "@/lib/crm/dinero";
import type { Busca } from "@/lib/crm/perfil";
import { porQueEncaja } from "@/lib/crm/propuestas";
import { precioPorMetro } from "@/lib/propiedades/datos-casa";
import { haceDias } from "@/lib/panel/atencion-reglas";
import { casaParaReglas, precioDeCasa } from "./casas";
import type { CasaCompleta } from "./filas";

// Dos a cuatro casas lado a lado, para contárselas a un cliente por teléfono. Lo mejor de cada renglón se marca solo si de verdad se
// puede comparar: precios en la misma moneda y del mismo tipo de negocio, y al menos dos casas con el dato. Puro.

export const MINIMO = 2;
export const MAXIMO = 4;

export interface CasaComparada {
  id: string;
  titulo: string;
  codigo: string;
  foto: string | null;
}
export interface FilaComparada {
  nombre: string;
  celdas: { texto: string | null; mejor: string | null }[];
}
/** Todo lo que se necesita para comparar en el navegador, sin volver a pedir nada. */
export interface CasaParaComparar extends CasaComparada {
  precio: string | null;
  metro: string | null;
  cuartos: number | null;
  banos: string | null;
  construccion: string | null;
  terreno: string | null;
  zona: string | null;
  entro: string;
  cumple: string[];
  /** Los mismos datos en número, para marcar el mejor. `negocio`: con quién se puede comparar su precio. */
  n: { negocio: string; precio: number; metro: number; cuartos: number; banos: number; construccion: number; terreno: number };
}

const numero = (v: number | string | null) => Number(v ?? 0) || 0;
const metros = (v: number | null) => (numero(v) > 0 ? `${String(Math.round(numero(v))).replace(/\B(?=(\d{3})+(?!\d))/g, ".")} m²` : null);

export function paraComparar(c: CasaCompleta, busca: Busca, ahora: Date, zona: string): CasaParaComparar {
  const area = c.tipo === "lote" || c.tipo === "finca" ? numero(c.m2_terreno) : numero(c.m2_construccion);
  const precio = numero(c.precio);
  const dia = (d: Date) => fechaIso(fechaLocal(d, zona));
  return {
    id: c.id,
    titulo: c.titulo.trim(),
    codigo: c.codigo,
    foto: c.foto,
    precio: precioDeCasa(c),
    metro: precioPorMetro({ ...c, precio: precio || null, moneda: monedaDe(c.moneda) }),
    cuartos: c.habitaciones,
    banos: c.banos === null ? null : String(c.banos).replace(".", ","),
    construccion: metros(c.m2_construccion),
    terreno: metros(c.m2_terreno),
    zona: c.zona ?? c.canton,
    entro: haceDias(diasEntreFechas(dia(new Date(c.created_at)), dia(ahora))),
    cumple: porQueEncaja(busca, casaParaReglas(c)),
    n: { negocio: `${c.operacion} ${monedaDe(c.moneda)}`, precio, metro: area > 0 ? precio / area : 0, cuartos: numero(c.habitaciones), banos: numero(c.banos), construccion: numero(c.m2_construccion), terreno: numero(c.m2_terreno) },
  };
}

export function comparar(casas: CasaParaComparar[]): FilaComparada[] {
  const mismoNegocio = new Set(casas.map((c) => c.n.negocio)).size === 1;
  /** El menor o el mayor entre las que traen el dato; nadie si empatan todas. */
  const mejorDe = (de: (c: CasaParaComparar) => number, cual: "menor" | "mayor", dice: string) => {
    const valores = casas.map(de);
    const con = valores.filter((v) => v > 0);
    if (con.length < 2 || new Set(con).size === 1) return () => null;
    const mejor = cual === "menor" ? Math.min(...con) : Math.max(...con);
    return (c: CasaParaComparar) => (de(c) === mejor ? dice : null);
  };
  const nadie = () => null;
  const fila = (nombre: string, texto: (c: CasaParaComparar) => string | null, mejor: (c: CasaParaComparar) => string | null = nadie): FilaComparada => ({ nombre, celdas: casas.map((c) => ({ texto: texto(c), mejor: mejor(c) })) });
  return [
    fila("Precio", (c) => c.precio, mismoNegocio ? mejorDe((c) => c.n.precio, "menor", "la más barata") : nadie),
    fila("Por metro", (c) => c.metro, mismoNegocio ? mejorDe((c) => c.n.metro, "menor", "la más barata por metro") : nadie),
    fila("Cuartos", (c) => (c.cuartos === null ? null : String(c.cuartos)), mejorDe((c) => c.n.cuartos, "mayor", "la que más tiene")),
    fila("Baños", (c) => c.banos, mejorDe((c) => c.n.banos, "mayor", "la que más tiene")),
    fila("Construcción", (c) => c.construccion, mejorDe((c) => c.n.construccion, "mayor", "la más grande")),
    fila("Terreno", (c) => c.terreno, mejorDe((c) => c.n.terreno, "mayor", "el más grande")),
    fila("Zona", (c) => c.zona),
    fila("Entró", (c) => c.entro),
    fila("Lo que pide", (c) => (c.cumple.length ? c.cumple.join(" · ") : null)),
  ].filter((f) => f.celdas.some((c) => c.texto !== null));
}
