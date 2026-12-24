import { esObjeto, esTexto } from "../panel/almacen";
import { MAX_TITULO_IMAGEN } from "./ajustes-imagen";
import { revisarAnalisis, type FotoAnalizada, type FotoParaAnalisis } from "./analisis-fotos";
import { MAX_POST, revisarPauta, type Pauta } from "./estratega";
import { ESTILOS_LISTA, type EstiloVideo } from "./estilo-video";
import { fechaValida } from "./en-navegador";
import type { OpcionFoto } from "./fotos";
import { escenasGuardadas, type Escena, type FormatoVideo } from "./video";

// Cómo se lee, ya validado, lo que "Redes sociales" y el estudio de cada casa guardaron en el navegador (dónde y con qué clave, en
// `en-navegador.ts`): la última estrategia, pauta y análisis de fotos, las últimas versiones de un post, y la imagen, el video y el
// texto que se dejaron a medias, con la misma forma que lo que llega del servidor. Aparte, porque arrastra todas sus reglas.

const MAX_MARKDOWN = 40_000;
const medida = (x: unknown) => (typeof x === "number" && Number.isInteger(x) && x > 0 && x < 50_000 ? x : null);

export interface EstrategiaGuardada {
  fecha: string;
  markdown: string;
  demo: boolean;
  /** El día 1 del calendario (AAAA-MM-DD) y los renglones ya hechos, por su lugar en la tabla. */
  inicio?: string;
  hechos?: number[];
}

export function estrategiaGuardada(v: unknown): EstrategiaGuardada | null {
  if (!esObjeto(v) || !fechaValida(v.fecha) || !esTexto(v.markdown) || !v.markdown.trim() || v.markdown.length > MAX_MARKDOWN) return null;
  const hechos = Array.isArray(v.hechos) ? [...new Set(v.hechos.filter((n): n is number => Number.isInteger(n) && n >= 0 && n < 100))] : null;
  return {
    fecha: v.fecha,
    markdown: v.markdown,
    demo: v.demo === true,
    ...(esTexto(v.inicio) && /^\d{4}-\d{2}-\d{2}$/.test(v.inicio) && fechaValida(v.inicio) ? { inicio: v.inicio } : {}),
    ...(hechos ? { hechos } : {}),
  };
}

/** Cuántas veces atrás se puede volver a un post mejorado. */
export const MAX_POSTS = 5;

export interface PostGuardado {
  fecha: string;
  /** El texto que se pidió mejorar. */
  original: string;
  versiones: { nombre: string; texto: string }[];
  fuerte: string[];
  mejorar: string[];
  demo: boolean;
}

function postGuardado(v: unknown): PostGuardado | null {
  if (!esObjeto(v) || !fechaValida(v.fecha) || !esTexto(v.original) || !Array.isArray(v.versiones)) return null;
  const versiones = v.versiones
    .filter((x): x is { nombre: string; texto: string } => esObjeto(x) && esTexto(x.nombre) && esTexto(x.texto) && !!x.texto.trim())
    .map((x) => ({ nombre: x.nombre.slice(0, 80), texto: x.texto.slice(0, MAX_POST * 2) }))
    .slice(0, 4);
  const frases = (x: unknown) => (Array.isArray(x) ? x.filter(esTexto).map((t) => t.slice(0, 400)).slice(0, 8) : []);
  return versiones.length ? { fecha: v.fecha, original: v.original.slice(0, MAX_POST), versiones, fuerte: frases(v.fuerte), mejorar: frases(v.mejorar), demo: v.demo === true } : null;
}

export function postsGuardados(v: unknown): PostGuardado[] | null {
  const lista = Array.isArray(v) ? v.map(postGuardado).filter((p): p is PostGuardado => !!p) : [];
  return lista.length ? lista.slice(0, MAX_POSTS) : null;
}

export const sumarPost = (lista: PostGuardado[] | null, nuevo: PostGuardado) => [nuevo, ...(lista ?? [])].slice(0, MAX_POSTS);

// --- El estudio de una casa: lo que quedó armado ---

export interface ImagenGuardada {
  fecha: string;
  foto: string;
  /** Vacío: el título de la ficha. */
  titulo: string;
  conPrecio: boolean;
}

export function imagenGuardada(v: unknown, opciones: Pick<OpcionFoto, "url">[]): ImagenGuardada | null {
  if (!esObjeto(v) || !fechaValida(v.fecha) || !opciones.some((o) => o.url === v.foto)) return null;
  return { fecha: v.fecha, foto: v.foto as string, titulo: esTexto(v.titulo) ? v.titulo.slice(0, MAX_TITULO_IMAGEN) : "", conPrecio: v.conPrecio !== false };
}

export interface VideoGuardado {
  fecha: string;
  escenas: Escena[];
  /** null si el guardado no se reconoce: queda el de siempre. */
  estilo: EstiloVideo | null;
  formato: FormatoVideo;
}

export function videoGuardado(v: unknown, opciones: OpcionFoto[]): VideoGuardado | null {
  if (!esObjeto(v) || !fechaValida(v.fecha)) return null;
  const escenas = escenasGuardadas(v.escenas, opciones);
  return escenas.length ? { fecha: v.fecha, escenas, estilo: ESTILOS_LISTA.find((e) => e === v.estilo) ?? null, formato: v.formato === "cuadrado" ? "cuadrado" : "vertical" } : null;
}

export interface TextoGuardado {
  fecha: string;
  texto: string;
  /** El texto que salía de la ficha cuando se escribió: si hoy es otro, la ficha cambió. */
  base: string;
}

export function textoGuardado(v: unknown): TextoGuardado | null {
  if (!esObjeto(v) || !fechaValida(v.fecha) || !esTexto(v.texto) || !v.texto.trim() || v.texto.length > MAX_POST * 2) return null;
  return { fecha: v.fecha, texto: v.texto, base: esTexto(v.base) ? v.base.slice(0, MAX_POST * 2) : "" };
}

// --- La estratega ---

export interface PautaGuardada {
  fecha: string;
  pauta: Pauta;
  demo: boolean;
}

export function pautaGuardada(v: unknown): PautaGuardada | null {
  if (!esObjeto(v) || !fechaValida(v.fecha) || !esObjeto(v.pauta)) return null;
  // Ya pasó la revisión de cifras al llegar del servidor: aquí solo se vuelve a dar forma.
  const r = revisarPauta(v.pauta, null);
  return r ? { fecha: v.fecha, pauta: r.pauta, demo: v.demo === true } : null;
}

export interface FotosGuardadas {
  fecha: string;
  analisis: FotoAnalizada[];
  comentario: string;
  demo: boolean;
}

/**
 * El análisis guardado, solo para fotos que la casa tiene hoy (por su dirección): una foto borrada o una dirección de
 * afuera en el almacén no se muestra.
 */
export function fotosGuardadas(v: unknown, fotosDeHoy: FotoParaAnalisis[]): FotosGuardadas | null {
  if (!esObjeto(v) || !fechaValida(v.fecha) || !Array.isArray(v.analisis)) return null;
  const porUrl = new Map(fotosDeHoy.map((f) => [f.url, f]));
  const crudo = v.analisis
    .filter(esObjeto)
    .map((a) => ({ a, f: esTexto(a.url) ? porUrl.get(a.url) : undefined }))
    .filter((x): x is { a: Record<string, unknown>; f: FotoParaAnalisis } => !!x.f)
    .map(({ a, f }) => ({ a, f: { ...f, ancho: medida(a.ancho), alto: medida(a.alto) } }));
  const analisis = revisarAnalisis(
    crudo.map(({ a, f }) => ({ ...a, foto: f.id, ...(esObjeto(a.notas) ? a.notas : {}) })),
    // El tamaño lo midió el servidor al analizar (la página no lo sabe): se conserva para elegir las portadas.
    crudo.map(({ f }) => f),
  );
  if (!analisis.length) return null;
  return { fecha: v.fecha, analisis, comentario: esTexto(v.comentario) ? v.comentario.slice(0, 400) : "", demo: v.demo === true };
}
