import { resumenHorario } from "@/app/panel/cerebro/resumen";
import { nombreDeTema } from "./ajustes-reglas";
import type { PreguntaParaTi } from "./cerebro-saber";

// El mapa de lo que sabe la asistente: qué ramas tiene, cómo se acomodan solas (resortes entre nodos unidos y repulsión entre
// todos; en el teléfono, en su lugar fijo) y qué parte se ve al abrir. Puro; app/panel/cerebro/mapa-interactivo.tsx lo dibuja.

export type TonoMapa = "verde" | "azul" | "morado" | "gris" | "ambar";

export interface Rama {
  clave: string;
  nombre: string;
  tono: TonoMapa;
  hojas: { texto: string; href: string }[];
}

export interface Nodo {
  id: string;
  tipo: "centro" | "rama" | "hoja";
  rama?: string;
  texto: string;
  href?: string;
  tono?: TonoMapa;
  total?: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Cuántas letras de su nombre caben. */
  letras?: number;
  /** Lo dejó ahí el corredor: la simulación no lo mueve. */
  fijo?: boolean;
}
export interface Arista {
  de: string;
  a: string;
  largo: number;
}
export interface Vista {
  x: number;
  y: number;
  w: number;
  h: number;
}

const aSaber = (tema: string) => `/panel/cerebro?ver=sabe&q=${encodeURIComponent(tema)}`;

/** Las fuentes de las que aprende, con lo que hay en cada una. Lo que está vacío no sale. */
export function ramasDelMapa(d: {
  casas: { id: string; titulo: string }[];
  sabe: { tema: string; casaId: string | null }[];
  preguntas: Pick<PreguntaParaTi, "tema" | "ubicacion">[];
  /** Las que están en uso. */
  correcciones: string[];
  franjas: { dia_semana: number; hora_inicio: string; hora_fin: string }[];
  temas: string[];
}): Rama[] {
  const ramas: Rama[] = [
    { clave: "casas", nombre: "Casas", tono: "verde", hojas: d.casas.map((c) => ({ texto: c.titulo, href: `/panel/propiedades/${c.id}` })) },
    { clave: "sabe", nombre: "Lo que sabe", tono: "azul", hojas: d.sabe.map((k) => ({ texto: k.tema, href: k.casaId ? `/panel/propiedades/${k.casaId}` : aSaber(k.tema) })) },
    {
      clave: "dudas",
      nombre: "Preguntas",
      tono: "ambar",
      hojas: d.preguntas.map((p) => ({ texto: p.ubicacion ? `¿Dónde queda ${p.ubicacion.casa?.titulo ?? p.ubicacion.titulo}?` : p.tema, href: "/panel/cerebro?ver=necesita" })),
    },
    { clave: "correcciones", nombre: "Correcciones", tono: "morado", hojas: d.correcciones.map((texto) => ({ texto, href: "/panel/cerebro?ver=errores" })) },
    { clave: "horario", nombre: "Horario", tono: "gris", hojas: resumenHorario(d.franjas).map((h) => ({ texto: `${h.dia} ${h.texto.replaceAll(":00", "")}`, href: "/panel/agenda/horario" })) },
    { clave: "temas", nombre: "Te los pasa", tono: "gris", hojas: d.temas.map((t) => ({ texto: nombreDeTema(t), href: "/panel/cerebro?ver=contesta#reglas" })) },
  ];
  return ramas.filter((r) => r.hojas.length > 0);
}

/** Cuántos elementos enseña una fuente recogida en la computadora. En el teléfono ninguno: así caben todas las fuentes. */
export const RECOGIDAS = 5;
/** Lo que mide cada brazo del centro a una fuente. */
const BRAZO = { computadora: 135, telefono: 120 } as const;
/** Con cuánta fuerza se apartan dos textos encimados. */
const EMPUJE = 6;

/** En el teléfono, lo de una fuente va en una columna hacia afuera de la rueda: los nombres se leen y nada se encima. */
function enColumna(rama: { x: number; y: number }, angulo: number, j: number, cuantos: number) {
  const renglon = Math.min(Math.max(400 / cuantos, 33), 44);
  const lado = Math.cos(angulo);
  if (Math.abs(lado) >= 0.5) return { x: Math.sign(lado) * (BRAZO.telefono + 56), y: rama.y + (j - (cuantos - 1) / 2) * renglon };
  // Las de arriba y abajo: al costado, subiendo o bajando desde su círculo.
  return { x: rama.x + 84, y: Math.sin(angulo) < 0 ? rama.y - (cuantos - 1 - j) * renglon : rama.y + j * renglon };
}

/**
 * Nodos y uniones a la vista según las fuentes prendidas y las abiertas. En la computadora cada nodo se queda donde estaba y la
 * simulación los acomoda; en el teléfono salen ya en su lugar.
 */
export function armar(
  ramas: Rama[],
  centro: string,
  activas: ReadonlySet<string>,
  abiertas: ReadonlySet<string>,
  previos: ReadonlyMap<string, Nodo> = new Map(),
  telefono = false,
): { nodos: Nodo[]; aristas: Arista[] } {
  const nodos: Nodo[] = [];
  const aristas: Arista[] = [];
  const largo = telefono ? BRAZO.telefono : BRAZO.computadora;
  const recogidas = telefono ? 0 : RECOGIDAS;
  const poner = (n: Omit<Nodo, "vx" | "vy">) => {
    const p = previos.get(n.id);
    nodos.push({ ...n, ...(p ? { x: p.x, y: p.y, fijo: p.fijo } : {}), vx: 0, vy: 0 });
  };
  poner({ id: "centro", tipo: "centro", texto: centro, x: 0, y: 0 });
  const visibles = ramas.filter((r) => activas.has(r.clave));
  visibles.forEach((r, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / Math.max(visibles.length, 1);
    const id = `r:${r.clave}`;
    const abierta = abiertas.has(r.clave);
    const lugar = { x: largo * Math.cos(a), y: largo * Math.sin(a) };
    poner({ id, tipo: "rama", rama: r.clave, texto: r.nombre, tono: r.tono, total: r.hojas.length, ...lugar });
    aristas.push({ de: "centro", a: id, largo });
    const hojas = abierta ? r.hojas : r.hojas.slice(0, recogidas);
    // Cuantos más elementos, más largos los brazos: así caben sin encimarse.
    const brazo = 80 + Math.min(hojas.length, 14) * 5;
    const colgar = (hid: string, texto: string, j: number, href?: string) => {
      const ah = a + (j - (hojas.length - 1) / 2) * 0.28;
      const donde = telefono ? { ...enColumna(lugar, a, j, hojas.length), letras: 30 } : { x: 300 * Math.cos(ah), y: 300 * Math.sin(ah) };
      poner({ id: hid, tipo: "hoja", rama: r.clave, texto, href, tono: r.tono, ...donde });
      aristas.push({ de: id, a: hid, largo: brazo });
    };
    hojas.forEach((h, j) => colgar(`h:${r.clave}:${j}`, h.texto, j, h.href));
    if (!abierta && recogidas > 0 && r.hojas.length > recogidas) colgar(`m:${r.clave}`, `y ${r.hojas.length - recogidas} más`, hojas.length);
  });
  return { nodos, aristas };
}

/** Radios y letra del dibujo, en unidades del mapa (a escala 1, píxeles). */
export const DIBUJO = { centro: 50, rama: 44, hoja: 8, letra: 14, letras: 24 } as const;

/** El nombre de un círculo, cortado en palabra entera (salvo que sea una sola larguísima). */
export function nombreCorto(texto: string, max: number): string {
  if (texto.length <= max) return texto;
  const cabe = texto.slice(0, max - 1);
  const ultima = /\s/.test(texto[max - 1]!) ? cabe.length : cabe.lastIndexOf(" ");
  return `${(ultima > max / 3 ? cabe.slice(0, ultima) : cabe).replace(/[\s,.;:]+$/, "")}…`;
}

/** El nombre entero, para el lector de pantalla. Si a la vista se partió una palabra larguísima, lleva ahí un corte que no se ve: así lo que se lee en el mapa sigue siendo parte del nombre. */
export function nombreEntero(texto: string, max: number): string {
  const visto = nombreCorto(texto, max).replace(/…$/, "");
  return /[\p{L}\p{N}]/u.test(texto[visto.length] ?? "") ? `${visto}\u200b${texto.slice(visto.length)}` : texto;
}

/** El texto de un elemento sale hacia afuera de su fuente, para no taparla. */
export const haciaLaDerecha = (hoja: Nodo, rama: Nodo | undefined) => hoja.x >= (rama?.x ?? 0);

/** Lo que ocupa un nodo con su texto (unas 7 unidades por letra). */
function caja(n: Nodo, rama: Nodo | undefined) {
  if (n.tipo !== "hoja") {
    const r = DIBUJO[n.tipo];
    return { x0: n.x - r, x1: n.x + r, y0: n.y - r, y1: n.y + r };
  }
  const largo = 14 + 7 * Math.min(n.texto.length, n.letras ?? DIBUJO.letras);
  return haciaLaDerecha(n, rama) ? { x0: n.x - DIBUJO.hoja, x1: n.x + largo, y0: n.y - 9, y1: n.y + 9 } : { x0: n.x - largo, x1: n.x + DIBUJO.hoja, y0: n.y - 9, y1: n.y + 9 };
}
type Caja = ReturnType<typeof caja>;
const seTapan = (a: Caja, b: Caja) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

function cajas(nodos: Nodo[]): Caja[] {
  const ramas = new Map(nodos.filter((n) => n.tipo === "rama").map((n) => [n.rama, n]));
  return nodos.map((n) => caja(n, ramas.get(n.rama)));
}

/** Cuántos pares de nodos quedan uno encima de otro, contando sus textos. */
export function encimados(nodos: Nodo[]): number {
  const c = cajas(nodos);
  let n = 0;
  for (let i = 0; i < c.length; i++) for (let j = i + 1; j < c.length; j++) if (seTapan(c[i]!, c[j]!)) n++;
  return n;
}

/** Cuánto se aplasta hacia el centro: en un lienzo ancho, a lo alto; en uno angosto, a lo ancho. */
const gravedad = (forma: number) => ({ x: forma < 1 ? Math.min((1 / forma - 1) * 0.003, 0.05) : 0, y: forma > 1 ? Math.min((forma - 1) * 0.003, 0.05) : 0 });

/**
 * Un paso de la simulación: resortes en las uniones, repulsión entre nodos, textos que no se encimen y freno. `forma`: el ancho
 * del lienzo entre su alto, para que el mapa tome su proporción. Devuelve cuánto se movió todo.
 */
export function paso(nodos: Nodo[], aristas: Arista[], arrastrado: string | null, forma = 1): number {
  const porId = new Map(nodos.map((n) => [n.id, n]));
  const ocupan = cajas(nodos);
  const hacia = gravedad(forma);
  for (let i = 0; i < nodos.length; i++) {
    for (let j = i + 1; j < nodos.length; j++) {
      const a = nodos[i]!;
      const b = nodos[j]!;
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      let d2 = dx * dx + dy * dy;
      if (d2 < 1) {
        // Uno encima del otro: se separan hacia un lado fijo, siempre igual en el servidor y en el navegador.
        dx = 0.4;
        dy = i % 2 ? 0.3 : -0.3;
        d2 = 1;
      }
      // Los elementos se empujan más entre sí para que sus textos no se encimen.
      const f = Math.min((a.tipo === "hoja" && b.tipo === "hoja" ? 3600 : 2600) / d2, 9);
      const d = Math.sqrt(d2);
      a.vx -= (f * dx) / d;
      a.vy -= (f * dy) / d;
      b.vx += (f * dx) / d;
      b.vy += (f * dy) / d;
      // Los textos son anchos y bajos: con separarlos un poco hacia arriba y hacia abajo ya se leen.
      if ((a.tipo === "hoja" || b.tipo === "hoja") && seTapan(ocupan[i]!, ocupan[j]!)) {
        const s = dy < 0 ? -EMPUJE : EMPUJE;
        a.vy -= s;
        b.vy += s;
      }
    }
  }
  for (const e of aristas) {
    const a = porId.get(e.de)!;
    const b = porId.get(e.a)!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const d = Math.max(Math.hypot(dx, dy), 0.01);
    const f = (d - e.largo) * 0.04;
    a.vx += (f * dx) / d;
    a.vy += (f * dy) / d;
    b.vx -= (f * dx) / d;
    b.vy -= (f * dy) / d;
  }
  let energia = 0;
  for (const n of nodos) {
    if (n.id === arrastrado || n.fijo) {
      n.vx = n.vy = 0;
      continue;
    }
    // La asistente tiende a quedarse en el medio.
    if (n.tipo === "centro") {
      n.vx -= n.x * 0.05;
      n.vy -= n.y * 0.05;
    }
    n.vx = (n.vx - n.x * hacia.x) * 0.6;
    n.vy = (n.vy - n.y * hacia.y) * 0.6;
    n.x += n.vx;
    n.y += n.vy;
    energia += Math.abs(n.vx) + Math.abs(n.vy);
  }
  return energia;
}

/** El mapa ya acomodado, para que al abrir no se vea el salto. */
export function acomodar(grafo: { nodos: Nodo[]; aristas: Arista[] }, forma = 1, vueltas = 250): void {
  for (let i = 0; i < vueltas; i++) paso(grafo.nodos, grafo.aristas, null, forma);
}

export const VISTA_SIN_MEDIR: Vista = { x: -480, y: -420, w: 960, h: 840 };

/** Lo que ocupa todo el mapa, con sus textos. */
export function limites(nodos: Nodo[]): Caja {
  const c = cajas(nodos);
  return { x0: Math.min(...c.map((q) => q.x0)), x1: Math.max(...c.map((q) => q.x1)), y0: Math.min(...c.map((q) => q.y0)), y1: Math.max(...c.map((q) => q.y1)) };
}

export const ANCHO_TELEFONO = 600;
/** Por debajo de esto la letra deja de leerse: 14 px × 0,9 = 12,6 px en la computadora; en el teléfono no se achica. */
export const ESCALA_MINIMA = { telefono: 1, computadora: 0.9 } as const;
const MARGEN = 16;

const entre = (n: number, min: number, max: number) => Math.min(Math.max(n, min), max);

/**
 * Lo que se ve al abrir y al tocar «Centrar»: todo el mapa si cabe con la letra legible. Si no, a la escala más chica que se lee,
 * la fuente que se acaba de abrir (`abierta`) con lo suyo o, sin ella, la asistente en el medio; el resto, arrastrando. `ancho` y
 * `alto`: los del lienzo en píxeles.
 */
export function vistaInicial(nodos: Nodo[], ancho: number, alto: number, abierta: string | null = null): Vista {
  if (!nodos.length || ancho < 50 || alto < 50) return VISTA_SIN_MEDIR;
  const { x0, y0, x1, y1 } = limites(nodos);
  const minima = ancho < ANCHO_TELEFONO ? ESCALA_MINIMA.telefono : ESCALA_MINIMA.computadora;
  const cabe = Math.min(ancho / (x1 - x0 + 2 * MARGEN), alto / (y1 - y0 + 2 * MARGEN));
  // Con pocos elementos no se agranda de más.
  const escala = Math.min(Math.max(cabe, minima), 1.25);
  const [w, h] = [ancho / escala, alto / escala];
  const suyos = abierta ? nodos.filter((n) => n.rama === abierta) : [];
  const enMedio = suyos.find((n) => n.tipo === "rama") ?? nodos.find((n) => n.tipo === "centro");
  let [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2];
  if (cabe < minima && enMedio) {
    const l = suyos.length > 1 ? limites(suyos) : null;
    const borde = DIBUJO.rama + 2;
    // Lo suyo al centro, sin que su círculo se salga.
    cx = l ? entre((l.x0 + l.x1) / 2, enMedio.x - w / 2 + borde, enMedio.x + w / 2 - borde) : enMedio.x;
    cy = l ? entre((l.y0 + l.y1) / 2, enMedio.y - h / 2 + borde, enMedio.y + h / 2 - borde) : enMedio.y;
  }
  return { x: cx - w / 2, y: cy - h / 2, w, h };
}
