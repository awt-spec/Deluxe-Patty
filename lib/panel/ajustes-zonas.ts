import { sinTildes, zonaPorNombre } from "../agenda/zonas";
import type { Leido } from "./ajustes-reglas";

// Las zonas donde se buscan dueños. El corredor elige «Escazú» y aquí se arma cómo la escribe Encuentra24 en sus direcciones: la
// provincia y el cantón, igual que en la ubicación de cada anuncio («San José provincia, Escazú» → san-jose-provincia-escazu).
// Reglas puras: sirven en el servidor y en el navegador.

export interface ZonaBusqueda {
  /** Como va en la dirección y como se guarda en `corredores.zonas_e24`. */
  slug: string;
  nombre: string;
  provincia: string;
}

/** División territorial de Costa Rica: los cantones de cada provincia. */
const CANTONES: Record<string, string> = {
  "San José":
    "San José, Escazú, Desamparados, Puriscal, Tarrazú, Aserrí, Mora, Goicoechea, Santa Ana, Alajuelita, Vázquez de Coronado, Acosta, Tibás, Moravia, Montes de Oca, Turrubares, Dota, Curridabat, Pérez Zeledón, León Cortés Castro",
  Alajuela: "Alajuela, San Ramón, Grecia, San Mateo, Atenas, Naranjo, Palmares, Poás, Orotina, San Carlos, Zarcero, Sarchí, Upala, Los Chiles, Guatuso, Río Cuarto",
  Cartago: "Cartago, Paraíso, La Unión, Jiménez, Turrialba, Alvarado, Oreamuno, El Guarco",
  Heredia: "Heredia, Barva, Santo Domingo, Santa Bárbara, San Rafael, San Isidro, Belén, Flores, San Pablo, Sarapiquí",
  Guanacaste: "Liberia, Nicoya, Santa Cruz, Bagaces, Carrillo, Cañas, Abangares, Tilarán, Nandayure, La Cruz, Hojancha",
  Puntarenas: "Puntarenas, Esparza, Buenos Aires, Montes de Oro, Osa, Quepos, Golfito, Coto Brus, Parrita, Corredores, Garabito, Monteverde, Puerto Jiménez",
  Limón: "Limón, Pococí, Siquirres, Talamanca, Matina, Guácimo",
};

const aSlug = (t: string) =>
  sinTildes(t)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
const slugDe = (provincia: string, canton: string) => `${aSlug(provincia)}-provincia-${aSlug(canton)}`;

/** Como se dicen: «San Rafael» a secas también es de Escazú y de otros lugares. */
const conApellido = (provincia: string, canton: string) => (provincia === "Heredia" && /^San/.test(canton) ? `${canton} de Heredia` : canton);

export const ZONAS_BUSQUEDA: ZonaBusqueda[] = Object.entries(CANTONES).flatMap(([provincia, cantones]) =>
  cantones.split(", ").map((canton) => ({ slug: slugDe(provincia, canton), nombre: conApellido(provincia, canton), provincia })),
);
const POR_SLUG = new Map(ZONAS_BUSQUEDA.map((z) => [z.slug, z]));
const POR_NOMBRE = new Map(ZONAS_BUSQUEDA.flatMap((z) => [z.nombre, z.nombre.replace(" de Heredia", "")].map((n) => [sinTildes(n), z] as const)));

/** Cada búsqueda lee hasta 12 páginas, una por zona en cada vuelta: a la número 13 no llegaría nunca (ver extension/ritmo.js). */
export const MAX_ZONAS = 12;

const enPalabras = (parte: string) =>
  parte
    .split("-")
    .filter(Boolean)
    .map((p, i) => (i > 0 && ["de", "del", "la", "el", "los", "las", "y"].includes(p) ? p : p.charAt(0).toUpperCase() + p.slice(1)))
    .join(" ");

/** La zona de una dirección, con su nombre; null si así no la escribe Encuentra24. */
export function zonaDeSlug(slug: string): ZonaBusqueda | null {
  const conocida = POR_SLUG.get(slug);
  if (conocida) return conocida;
  const m = slug.length <= 120 ? /^([a-z0-9]+(?:-[a-z0-9]+)*)-provincia(?:-([a-z0-9]+(?:-[a-z0-9]+)*))?$/.exec(slug) : null;
  if (!m) return null;
  const provincia = Object.keys(CANTONES).find((p) => aSlug(p) === m[1]) ?? enPalabras(m[1]!);
  if (!m[2]) return { slug, nombre: `Toda la provincia de ${provincia}`, provincia };
  // Una parte de un cantón: «San Rafael (Escazú)».
  const canton = ZONAS_BUSQUEDA.find((z) => slug.startsWith(`${z.slug}-`));
  return { slug, nombre: canton ? `${enPalabras(slug.slice(canton.slug.length + 1))} (${canton.nombre})` : enPalabras(m[2]), provincia };
}

const NO_ES_ZONA = "Esa dirección no es de una zona. En Encuentra24 elige la zona y copia la dirección de la lista de casas.";

function deDireccion(texto: string): Leido<string> {
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(texto) ? texto : `https://${texto}`);
  } catch {
    return { ok: false, motivo: NO_ES_ZONA };
  }
  if (!/^(www\.)?encuentra24\.com$/i.test(u.hostname)) return { ok: false, motivo: "Esa dirección no es de Encuentra24. Elige la zona de la lista." };
  const zona = u.pathname
    .toLowerCase()
    .split("/")
    .findLast((p) => zonaDeSlug(p) !== null);
  return zona ? { ok: true, valor: zona } : { ok: false, motivo: NO_ES_ZONA };
}

/** Lo que se escribió o se pegó: el nombre de un cantón, de un barrio (busca en su cantón) o la dirección de Encuentra24. */
export function leerZona(crudo: string): Leido<string> {
  const texto = crudo.replace(/\s+/g, " ").trim();
  if (!texto) return { ok: false, motivo: "Escribe una zona, por ejemplo Escazú." };
  if (/^https?:|^(www\.)?encuentra24|\.\w{2,}\//i.test(texto)) return deDireccion(texto);
  if (zonaDeSlug(texto.toLowerCase())) return { ok: true, valor: texto.toLowerCase() };
  const buscar = (nombre: string): ZonaBusqueda | null => {
    const directa = POR_NOMBRE.get(sinTildes(nombre));
    if (directa) return directa;
    const barrio = zonaPorNombre(nombre);
    return barrio ? (POR_SLUG.get(slugDe(barrio.provincia, barrio.canton)) ?? null) : null;
  };
  const entera = buscar(texto);
  if (entera) return { ok: true, valor: entera.slug };
  // «Escazú, San José» o «Belén de Heredia»: el lugar y su provincia.
  const partes = /^(.+?)(,| de) ?([^,]+)$/i.exec(texto);
  const zona = partes ? buscar(partes[1]!) : null;
  if (zona && partes) {
    if (sinTildes(zona.provincia) === sinTildes(partes[3]!)) return { ok: true, valor: zona.slug };
    if (partes[2] === "," && buscar(partes[3]!)) return { ok: false, motivo: "Agrégalas una por una." };
  }
  return { ok: false, motivo: `No reconozco «${texto.length > 40 ? `${texto.slice(0, 40)}…` : texto}». Elige de la lista o pega la dirección de Encuentra24.` };
}

/** Las zonas marcadas, como se guardan. */
export function leerZonas(lista: string[]): Leido<string[]> {
  const zonas = [...new Set(lista.map((z) => z.trim()).filter(Boolean))];
  const mala = zonas.find((z) => !zonaDeSlug(z));
  if (mala !== undefined) return { ok: false, motivo: `«${mala.length > 40 ? `${mala.slice(0, 40)}…` : mala}» no se reconoce: quítala y elige la zona de la lista.` };
  if (zonas.length > MAX_ZONAS) return { ok: false, motivo: `Hasta ${MAX_ZONAS} zonas: cada búsqueda lee ${MAX_ZONAS} páginas y a las demás no llegaría.` };
  return { ok: true, valor: zonas };
}

export interface FichaZona {
  valor: string;
  nombre: string;
  marcada: boolean;
  /** Falso en lo que quedó guardado de antes y Encuentra24 no entiende. */
  sirve: boolean;
}

/** Las guardadas y, sin marcar, los cantones donde el corredor tiene casas y no busca. */
export function fichasDeZonas(guardadas: string[], dondeHayCasas: (string | null)[]): FichaZona[] {
  const fichas: FichaZona[] = [...new Set(guardadas)].map((valor) => {
    const z = zonaDeSlug(valor);
    return { valor, nombre: z?.nombre ?? valor, marcada: true, sirve: z !== null };
  });
  for (const lugar of dondeHayCasas) {
    const r = lugar ? leerZona(lugar) : null;
    if (r?.ok && !fichas.some((f) => f.valor === r.valor)) fichas.push({ valor: r.valor, nombre: zonaDeSlug(r.valor)!.nombre, marcada: false, sirve: true });
  }
  return fichas;
}

/** "Escazú, Santa Ana y Belén" */
export function zonasTexto(slugs: string[]): string {
  const nombres = slugs.map((s) => zonaDeSlug(s)?.nombre ?? s);
  if (!nombres.length) return "ninguna zona";
  return nombres.length > 1 ? `${nombres.slice(0, -1).join(", ")} y ${nombres.at(-1)}` : nombres[0]!;
}
