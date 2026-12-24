import { ordenarParaWhatsApp } from "../whatsapp/formato";

// Lector de lo que escribe Patty (un markdown chico): títulos, párrafos, listas, tablas, citas y bloques de
// código (```mermaid es un diagrama). Lo usan el chat (para mostrarlo ordenado) y el PDF (para armarlo con
// la marca). Nunca interpreta HTML: todo queda como texto.

/** Un punto de una lista: su texto (cada renglón aparte) y la lista que lleva adentro. */
export type Punto = { texto: string; dentro: Lista | null };
export type Lista = { ordenada: boolean; /** Con qué número empieza. */ desde: number; puntos: Punto[] };

export type Bloque =
  | { tipo: "titulo"; nivel: 1 | 2 | 3; texto: string }
  | { tipo: "parrafo"; texto: string }
  /** `items`: los mismos puntos seguidos, cada uno en un renglón, para quien no dibuja listas dentro de listas (la estrategia de redes). */
  | ({ tipo: "lista"; items: string[] } & Lista)
  | { tipo: "tabla"; cabecera: string[]; filas: string[][] }
  | { tipo: "cita"; texto: string }
  | { tipo: "codigo"; lenguaje: string; texto: string };

const celdas = (linea: string) =>
  linea
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((c) => c.trim());

const esSeparadorTabla = (linea: string) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(linea);

const PUNTO = /^(\s*)(?:[-*•]|(\d+)[.)])\s+(.*)$/;
/** Lo que nunca es un renglón más de un punto, aunque venga con sangría: un diagrama, una cita (un mensaje para copiar) o un título. */
const OTRO_BLOQUE = /^\s*(?:```|>|#{1,6}\s)/;

/**
 * La lista que empieza en el renglón `i`, con las que lleva adentro (por su sangría), y dónde sigue el texto. Un renglón vacío no la
 * corta si después viene otro punto: si no, cada número volvería a empezar en 1.
 */
function leerLista(lineas: string[], i: number): { lista: Lista; sigue: number } {
  const [, , numero] = PUNTO.exec(lineas[i])!;
  const lista: Lista = { ordenada: numero !== undefined, desde: Number(numero ?? 1), puntos: [] };
  const abiertas = [{ lista, sangria: anchoSangria(lineas[i]) }];
  let ultimo: Punto | null = null;
  let vacio = false;
  let j = i;
  for (; j < lineas.length; j++) {
    const linea = lineas[j];
    if (!linea.trim()) {
      vacio = true;
      continue;
    }
    const m = PUNTO.exec(linea);
    if (!m) {
      const esTabla = linea.includes("|") && esSeparadorTabla(lineas[j + 1] ?? "");
      if (!ultimo || esTabla || OTRO_BLOQUE.test(linea) || !/^\s{2,}\S/.test(linea)) break;
      ultimo.texto += `\n${linea.trim()}`;
      vacio = false;
      continue;
    }
    const sangria = anchoSangria(linea);
    while (abiertas.length > 1 && sangria < abiertas.at(-1)!.sangria) abiertas.pop();
    let aqui = abiertas.at(-1)!;
    const padre = aqui.lista.puntos.at(-1);
    const ordenada = m[2] !== undefined;
    if (padre && sangria >= aqui.sangria + 2) {
      padre.dentro ??= { ordenada, desde: Number(m[2] ?? 1), puntos: [] };
      aqui = { lista: padre.dentro, sangria };
      abiertas.push(aqui);
    } else if (abiertas.length === 1 && padre && (ordenada !== lista.ordenada || (vacio && m[2] === "1"))) break; // Empieza otra lista.
    vacio = false;
    const dicho = m[3].trim();
    if (!dicho) continue;
    ultimo = { texto: dicho, dentro: null };
    aqui.lista.puntos.push(ultimo);
  }
  return { lista, sigue: j };
}

const anchoSangria = (linea: string) => /^\s*/.exec(linea)![0].replace(/\t/g, "    ").length;

/** Todos los puntos en un solo nivel. En una lista numerada, lo de adentro va en el mismo renglón para no correr los números. */
function seguidos({ ordenada, puntos }: Lista): string[] {
  return puntos.flatMap(({ texto, dentro }) => {
    const propio = texto.replace(/\n/g, " ");
    const suyos = dentro ? seguidos(dentro).map((t, i) => (dentro.ordenada ? `${dentro.desde + i}. ${t}` : t)) : [];
    return ordenada ? [[propio, ...suyos].join(" · ")] : [propio, ...suyos];
  });
}

export function bloques(texto: string): Bloque[] {
  const lineas = texto.replace(/\r\n?/g, "\n").split("\n");
  const salida: Bloque[] = [];
  let parrafo: string[] = [];
  const cerrarParrafo = () => {
    if (parrafo.length) salida.push({ tipo: "parrafo", texto: parrafo.join("\n").trim() });
    parrafo = [];
  };

  for (let i = 0; i < lineas.length; i++) {
    const linea = lineas[i];
    const recortada = linea.trim();

    // Bloque de código (```mermaid, ```texto…): hasta el cierre o el final.
    const valla = /^```\s*([\w-]*)\s*$/.exec(recortada);
    if (valla) {
      cerrarParrafo();
      const cuerpo: string[] = [];
      i++;
      while (i < lineas.length && !/^```\s*$/.test(lineas[i].trim())) cuerpo.push(lineas[i++]);
      salida.push({ tipo: "codigo", lenguaje: valla[1].toLowerCase(), texto: cuerpo.join("\n") });
      continue;
    }

    if (!recortada) {
      cerrarParrafo();
      continue;
    }
    // Separadores (---): no se muestran.
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(recortada)) {
      cerrarParrafo();
      continue;
    }

    const titulo = /^(#{1,6})\s+(.+?)\s*#*$/.exec(recortada);
    if (titulo) {
      cerrarParrafo();
      salida.push({ tipo: "titulo", nivel: Math.min(3, titulo[1].length) as 1 | 2 | 3, texto: titulo[2] });
      continue;
    }

    // Tabla: una fila con | seguida de la línea de guiones.
    if (recortada.includes("|") && i + 1 < lineas.length && esSeparadorTabla(lineas[i + 1])) {
      cerrarParrafo();
      const cabecera = celdas(recortada);
      const filas: string[][] = [];
      i += 2;
      while (i < lineas.length && lineas[i].includes("|") && lineas[i].trim()) filas.push(celdas(lineas[i++]));
      i--;
      salida.push({ tipo: "tabla", cabecera, filas: filas.map((f) => cabecera.map((_, j) => f[j] ?? "")) });
      continue;
    }

    if (PUNTO.test(linea)) {
      cerrarParrafo();
      const { lista, sigue } = leerLista(lineas, i);
      i = sigue - 1;
      if (lista.puntos.length) salida.push({ tipo: "lista", ...lista, items: seguidos(lista) });
      continue;
    }

    const cita = /^>\s?(.*)$/.exec(recortada);
    if (cita) {
      cerrarParrafo();
      const partes = [cita[1]];
      while (i + 1 < lineas.length && /^>\s?/.test(lineas[i + 1].trim())) partes.push(lineas[++i].trim().replace(/^>\s?/, ""));
      salida.push({ tipo: "cita", texto: partes.join("\n") });
      continue;
    }

    parrafo.push(linea);
  }
  cerrarParrafo();
  return salida;
}

/** Trozos de una línea: texto, **negrita**, *cursiva*, `código`, [enlace](ruta) e ![imagen](url). */
export type Trozo =
  | { tipo: "texto"; texto: string }
  | { tipo: "negrita"; texto: string }
  | { tipo: "cursiva"; texto: string }
  | { tipo: "codigo"; texto: string }
  | { tipo: "enlace"; texto: string; url: string }
  | { tipo: "imagen"; alt: string; url: string };

const INLINE = /(!\[[^\]\n]*\]\([^)\s]+\)|\*\*[^*\n]+\*\*|`[^`\n]+`|\*[^*\s][^*\n]*\*|\[[^\]\n]+\]\([^)\s]+\))/g;

export function trozos(texto: string): Trozo[] {
  return texto
    .split(INLINE)
    .filter((p) => p !== "")
    .map((p): Trozo => {
      const imagen = /^!\[([^\]]*)\]\(([^)\s]+)\)$/.exec(p);
      if (imagen) return { tipo: "imagen", alt: imagen[1], url: imagen[2] };
      if (/^\*\*[^*]+\*\*$/.test(p)) return { tipo: "negrita", texto: p.slice(2, -2) };
      if (/^`[^`]+`$/.test(p)) return { tipo: "codigo", texto: p.slice(1, -1) };
      if (/^\*[^*]+\*$/.test(p)) return { tipo: "cursiva", texto: p.slice(1, -1) };
      const enlace = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(p);
      if (enlace) return { tipo: "enlace", texto: enlace[1], url: enlace[2] };
      return { tipo: "texto", texto: p };
    });
}

/** Rutas a las que un enlace de Patty puede llevar: solo pantallas del panel. */
export const esRutaDelPanel = (url: string) => /^\/panel(\/[\w\-/?=&.]*)?$/.test(url);

/** Enlace a una página de internet (las fuentes de una búsqueda): solo https y con dominio; se abre aparte. */
export function esEnlaceExterno(url: string): boolean {
  if (!/^https:\/\//.test(url)) return false;
  try {
    const u = new URL(url);
    return u.protocol === "https:" && !u.username && !u.password && u.hostname.includes(".");
  } catch {
    return false;
  }
}

/** Pedido de documento: Patty termina con <<pdf Título>> o <<png Título>> cuando el corredor pidió un PDF o una imagen. */
const PEDIDO = /^<<\s*(pdf|png)\s+([^>]{1,120}?)\s*>>\s*$/gim;

export function separarPedido(texto: string): { texto: string; pdf: string | null; png: string | null } {
  let pdf: string | null = null;
  let png: string | null = null;
  const limpio = texto.replace(PEDIDO, (_, tipo: string, t: string) => {
    if (tipo.toLowerCase() === "pdf") pdf ??= t.trim();
    else png ??= t.trim();
    return "";
  });
  return { texto: limpio.replace(/\n{3,}/g, "\n\n").trim(), pdf, png };
}

/** Una columna de cifras (montos, cantidades, porcentajes, metros): va alineada a la derecha para compararla de un vistazo. */
export function esCifra(celda: string): boolean {
  return /^[~≈+−-]?\s*(?:US\$|USD|CRC|[$₡])?\s*[+−-]?\d[\d.,\s]*(?:%|m²|m2|USD|CRC|mil|M|d[ií]as?|h|min)?$/i.test(celda.replace(/[*`]/g, "").trim());
}

/** Una respuesta para pegarla en WhatsApp o en un correo: sin los enlaces del panel, las imágenes ni los diagramas. */
export function textoParaCopiar(texto: string): string {
  return ordenarParaWhatsApp(
    texto
      .replace(/```mermaid[\s\S]*?(?:```|$)/g, "")
      .replace(/!\[[^\]\n]*\]\([^)\s]+\)/g, "")
      .replace(/\[([^\]\n]+)\]\(\/panel[^)\s]*\)/g, "$1")
      .replace(/^>\s?/gm, ""),
  );
}
