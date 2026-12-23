// Herramientas del chat de Patty que resuelve el código, sin IA: fotos de una casa, post e historia para redes,
// ficha PDF y video. Se piden con un botón o con palabras ("hazme un post de la casa de Escazú"). Reglas puras.

export type Herramienta = "fotos" | "post" | "historia" | "ficha" | "video" | "mejorar" | "revisar" | "duenos";

/** Las que necesitan elegir una casa primero. */
export const CON_CASA: Herramienta[] = ["fotos", "post", "historia", "ficha", "video", "mejorar"];

export const HERRAMIENTAS: { id: Herramienta; nombre: string; ayuda: string }[] = [
  { id: "revisar", nombre: "Revisar mis casas", ayuda: "Qué le falta a cada casa" },
  { id: "mejorar", nombre: "Mejorar fotos con IA", ayuda: "Más luz y color, sin cambiar la casa" },
  { id: "fotos", nombre: "Fotos de una casa", ayuda: "Para descargarlas o reenviarlas" },
  { id: "post", nombre: "Post de Instagram", ayuda: "Cuadrado, con precio y tu marca" },
  { id: "historia", nombre: "Historia", ayuda: "Vertical, para historias y estados" },
  { id: "video", nombre: "Video", ayuda: "Con las fotos de la casa" },
  { id: "ficha", nombre: "Ficha PDF", ayuda: "El folleto de la casa" },
  { id: "duenos", nombre: "Dueños directos", ayuda: "Los que encontré y buscar más" },
];

export const NOMBRE_HERRAMIENTA: Record<Herramienta, string> = Object.fromEntries(HERRAMIENTAS.map((h) => [h.id, h.nombre])) as Record<
  Herramienta,
  string
>;

const sinTildes = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");

/** Empieza preguntando ("¿cómo…", "qué…", "cuántas…"): eso lo contesta Patty, no es un pedido de hacer algo. */
const PREGUNTA =
  /^[\s¿¡]*(?:(?:hola|oye|patty|bueno|ok)[\s,.:]+)*(?:como|(?:a |de )?donde|que|cual(?:es)?|cuant[oa]s?|cuando|(?:a |con )?quien(?:es)?|por que|para que|se puede|puedo)\b/;
const HACE = /\b(haz[a-z]*|hace[a-z]*|hag[a-z]*|arm[a-z]*|genera[a-z]*|cre[ae][a-z]*|prepar[a-z]*|disen[a-z]*)\b/;
const PIDE = /\b(dam[e]|da(me|nos)|pas[a-z]*|mand[a-z]*|envi[a-z]*|quiero|necesito|ocupo|saca[a-z]*|muestr[a-z]*|ensen[a-z]*)\b/;
const PROPIEDAD = "(?:casa|propiedad|apartamento|apto|lote|terreno|finca|quinta|local|oficina|bodega|penthouse|condominio)";
/** Habla de una casa: "de la casa…", "para el apartamento…" o un código (DP-01AB2C). "Clientes que buscan casa" no cuenta. */
const DE_UNA_CASA = new RegExp(`\\b(?:de|del|para|con)\\s+(?:(?:la|el|mi|una|un|esta|este|esa|ese|otra|otro)\\s+)?${PROPIEDAD}\\b|\\b[a-z]{1,4}-[a-z0-9]*\\d[a-z0-9]*\\b`);
/** Temas que se confunden con una herramienta: la ficha, el estado o la historia de un cliente, un PDF del mes… */
const OTRO_TEMA =
  /\b(clientes?|clientas?|compradora?s?|ofertas?|negociacion(?:es)?|visitas?|citas?|agenda|mes|semana|comision(?:es)?|ganad[oa]s?|ventas|recordatorios?|resultados|negocio|mis casas|mis propiedades)\b/;
/** Pide opinión, texto o datos: no una pieza hecha. */
const PIDE_IDEAS =
  /\b(saber|funcion[a-z]*|ideas?|consejos?|estrategia|hashtags?|guion|caption|calendario|opin[a-z]*|recomiend[a-z]*|cual(?:es)?|cuant[oa]s?)\b|\b(el|un|unos|los|buen) textos?\b/;

/**
 * Qué herramienta pide el mensaje, o null. Ante la duda, null: una pregunta que se queda en una tarjeta no se contesta,
 * y Patty sí sabe ofrecer la herramienta. Subir fotos al sitio tiene su propio camino y no pasa por aquí.
 */
export function pideHerramienta(texto: string): Herramienta | null {
  const t = sinTildes(texto).trim();
  if (!t || t.length > 300) return null;
  if (PREGUNTA.test(t) || PIDE_IDEAS.test(t)) return null;
  if (/\b(sub[a-z]*|carg[a-z]*|agreg[a-z]*|public[a-z]*)\b.*\b(sitio|pagina|web)\b/.test(t)) return null;
  if (/\b(revis[a-z]*|chequea[a-z]*|audit[a-z]*)\b.*\b(casas|propiedades)\b/.test(t))
    return /\b(les?|clientes?|sirv[a-z]*|para|busca[a-z]*)\b/.test(t) ? null : "revisar";
  if (/\bduenos directos\b|\b(busc[a-z]*|encontr[a-z]*|consigu[a-z]*)\b.*\b(duenos|dueno directo)\b/.test(t))
    return /\b(mensajes?|escrib[a-z]*|dig[ao]|llam[a-z]*)\b/.test(t) ? null : "duenos";

  const deUnaCasa = DE_UNA_CASA.test(t);
  // "La ficha para un cliente" sí es la de una casa; "la ficha del cliente", no.
  if (OTRO_TEMA.test(t.replace(/\bpara (?:un|una|unos|mi|mis|el|la|los) client[a-z]*/g, " ")) && !deUnaCasa) return null;
  if (/\b(mejor(?:a|ar|as|ame|arlas?|arme|e|en|emos)|retoc[a-z]*|arregl[a-z]*)\b.*\b(fotos?|imagenes)\b/.test(t) && (deUnaCasa || t.length < 40 || /\bde(l| la)?\b/.test(t)))
    return "mejorar";

  const hace = HACE.test(t);
  // Sin verbo también se entiende si es corto y nombra la casa: "post de la casa de Escazú".
  const directo =
    deUnaCasa && t.length < 80 && /^(?:un|una|el|la|las)?\s*(?:post|historia|video|reel|ficha|folleto|fotos)\b/.test(t) && !/\b(dice|tiene|esta|estan|salio|quedo|no)\b/.test(t);
  if (!hace && !directo && !PIDE.test(t)) return null;
  const red = /\b(whatsapp|instagram|insta|facebook|redes|tiktok)\b/.test(t);
  // "La historia de Laura" es la de un cliente; "una historia", la de Instagram.
  if (/\buna (historia|story)\b|\b(historias|stories)\b/.test(t) || (/\b(historia|story)\b/.test(t) && (deUnaCasa || red))) return "historia";
  if (/\bestados?\b/.test(t) && (red || /\bpara (mi|mis|el|los) estados?\b/.test(t))) return "historia";
  if (/\b(post|posteo|publicacion)\b/.test(t)) return "post";
  if (/\b(video|reel|reels|tiktok)\b/.test(t)) return "video";
  if (hace && red && /\b(imagen|algo|arte|diseno|foto|flyer|afiche)\b/.test(t)) return "post";
  if (/\b(ficha|folleto|brochure)\b/.test(t) || (/\bpdf\b/.test(t) && deUnaCasa)) return "ficha";
  if (/\b(fotos?|imagenes|fotografias)\b/.test(t) && (deUnaCasa || /\b(casa|propiedad|de la|del)\b/.test(t))) return "fotos";
  return null;
}

/** Con la casa ya elegida, qué se le pide al servidor: sus fotos, su ficha en PDF o nada (el diseño lo dibuja una dirección). */
export function queTraer(h: Herramienta): "fotos" | "ficha" | null {
  if (h === "fotos" || h === "mejorar") return "fotos";
  return h === "ficha" ? "ficha" : null;
}

export type CasaHerramienta = { id: string; codigo: string; titulo: string; zona: string | null; portada: string | null; fotos: number };

const VACIAS = new Set(
  "hazme haz arma armame genera generame crea creame dame pasame mandame enviame quiero necesito ocupo prepara preparame un una el la los las de del al a en y con para por favor patty post posteo publicacion instagram insta historia story estado video reel ficha folleto pdf fotos foto imagenes casa propiedad esta este mi mis que".split(
    " ",
  ),
);

/** La casa que nombra el mensaje (código, o palabras del título o la zona), si es una sola. */
export function casaNombrada(texto: string, casas: CasaHerramienta[]): CasaHerramienta | null {
  const t = sinTildes(texto);
  const codigos = casas.filter((c) => c.codigo && new RegExp(`(^|[^a-z0-9])${sinTildes(c.codigo).replace(/[^a-z0-9]/g, "[^a-z0-9]?")}($|[^a-z0-9])`).test(t));
  if (codigos.length === 1) return codigos[0];
  const palabras = t.split(/[^a-z0-9ñ]+/).filter((p) => p.length >= 3 && !VACIAS.has(p));
  if (!palabras.length) return null;
  const puntos = casas.map((c) => {
    const donde = sinTildes(`${c.titulo} ${c.zona ?? ""}`);
    return { c, n: palabras.filter((p) => new RegExp(`\\b${p}\\b`).test(donde)).length };
  });
  const mejor = Math.max(0, ...puntos.map((p) => p.n));
  if (mejor === 0) return null;
  const ganadoras = puntos.filter((p) => p.n === mejor);
  return ganadoras.length === 1 ? ganadoras[0].c : null;
}

/** Buscador del paso "¿De qué casa?": por código, título o zona, sin tildes. */
export function filtrarCasas(casas: CasaHerramienta[], busqueda: string): CasaHerramienta[] {
  const q = sinTildes(busqueda).trim();
  if (!q) return casas;
  return casas.filter((c) => sinTildes(`${c.codigo} ${c.titulo} ${c.zona ?? ""}`).includes(q));
}

/** Direcciones del panel para cada diseño (las sirven rutas que ya existen y comprueban la sesión). */
export const rutaImagenRedes = (casaId: string, formato: "cuadrado" | "historia", descargar = false) =>
  `/panel/propiedades/${casaId}/redes/imagen?formato=${formato}${descargar ? "&descargar=1" : ""}`;
export const rutaEstudio = (casaId: string, ver: "imagen" | "video" | "texto") => `/panel/propiedades/${casaId}/redes?ver=${ver}`;

// --- Revisar mis casas: qué le falta a cada una (lo decide el código) ----------------------------------------

export type CasaParaRevisar = {
  id: string;
  codigo: string;
  titulo: string;
  estado: string;
  precio: number | null;
  zona: string | null;
  descripcion: string | null;
  fotos: number;
  mejoradas: number;
  habitaciones: number | null;
  tipo: string | null;
};

export const MIN_FOTOS_BUENAS = 6;

/** Lo que le falta a una casa activa, de lo más importante a lo menos. Vacío si está completa. */
export function problemasDeCasa(c: CasaParaRevisar, conSitio: boolean): string[] {
  const p: string[] = [];
  if (c.fotos === 0) p.push("Sin fotos");
  else if (c.fotos < MIN_FOTOS_BUENAS) p.push(`Solo ${c.fotos} ${c.fotos === 1 ? "foto" : "fotos"} (mejor ${MIN_FOTOS_BUENAS} o más)`);
  if (!c.precio) p.push("Sin precio");
  if (!c.zona) p.push("Sin zona");
  if (!c.descripcion || c.descripcion.trim().length < 80) p.push("Descripción muy corta");
  if ((c.tipo === "casa" || c.tipo === "apartamento") && c.habitaciones === null) p.push("Faltan los cuartos");
  if (c.fotos > 0 && c.mejoradas === 0) p.push("Fotos sin mejorar con IA");
  if (conSitio && !/^DP-/i.test(c.codigo)) p.push("No está en el sitio web");
  return p;
}

/** Las casas activas con algo pendiente primero (las que más les falta arriba); las completas al final. */
export function revisarCasas(casas: CasaParaRevisar[], conSitio: boolean) {
  const activas = casas.filter((c) => c.estado === "activa" || c.estado === "reservada");
  const conProblemas = activas
    .map((c) => ({ casa: c, problemas: problemasDeCasa(c, conSitio) }))
    .sort((a, b) => b.problemas.length - a.problemas.length);
  return {
    pendientes: conProblemas.filter((x) => x.problemas.length > 0),
    completas: conProblemas.filter((x) => x.problemas.length === 0).map((x) => x.casa),
    pausadas: casas.filter((c) => c.estado === "inactiva").length,
  };
}
