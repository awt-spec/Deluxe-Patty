// Dos a cuatro casas lado a lado, para contárselas a un cliente por teléfono. Lo mejor de cada renglón se marca solo si de verdad se
// puede comparar: precios en la misma moneda y del mismo tipo de negocio, y al menos dos casas con el dato. Puro; corre en el
// navegador, al elegir cuáles.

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
  /** `dice`: un renglón por dato; ninguno si no está anotado. */
  celdas: { dice: string[]; mejor: string | null }[];
}
/** Todo lo que se necesita para comparar, sin volver a pedir nada (`paraComparar`, en casas.ts). */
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
  /** "Está reservada", si no se puede ofrecer tal cual. */
  aviso: string | null;
  /** Se le puede mandar. */
  activa: boolean;
  /** Los mismos datos en número, para marcar el mejor. `negocio`: con quién se puede comparar su precio. */
  n: { negocio: string; precio: number; metro: number; cuartos: number; banos: number; construccion: number; terreno: number };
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
  const fila = (nombre: string, dato: (c: CasaParaComparar) => string | string[] | null, mejor: (c: CasaParaComparar) => string | null = nadie): FilaComparada => ({
    nombre,
    celdas: casas.map((c) => ({ dice: [dato(c) ?? []].flat(), mejor: mejor(c) })),
  });
  return [
    fila("Precio", (c) => c.precio, mismoNegocio ? mejorDe((c) => c.n.precio, "menor", "la más barata") : nadie),
    fila("Por m²", (c) => c.metro, mismoNegocio ? mejorDe((c) => c.n.metro, "menor", "la más barata por metro") : nadie),
    fila("Cuartos", (c) => (c.cuartos === null ? null : String(c.cuartos)), mejorDe((c) => c.n.cuartos, "mayor", "la que más tiene")),
    fila("Baños", (c) => c.banos, mejorDe((c) => c.n.banos, "mayor", "la que más tiene")),
    fila("Construcción", (c) => c.construccion, mejorDe((c) => c.n.construccion, "mayor", "la más grande")),
    fila("Terreno", (c) => c.terreno, mejorDe((c) => c.n.terreno, "mayor", "el más grande")),
    fila("Zona", (c) => c.zona),
    fila("Entró", (c) => c.entro),
    fila("Lo que pide", (c) => c.cumple),
  ].filter((f) => f.celdas.some((c) => c.dice.length > 0));
}
