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
    { clave: "horario", nombre: "Horario", tono: "gris", hojas: resumenHorario(d.franjas).map((h) => ({ texto: `${h.dia} ${h.texto}`, href: "/panel/agenda/horario" })) },
    { clave: "temas", nombre: "Te pasa a ti", tono: "gris", hojas: d.temas.map((t) => ({ texto: nombreDeTema(t), href: "/panel/cerebro?ver=contesta#reglas" })) },
  ];
  return ramas.filter((r) => r.hojas.length > 0);
}

/** Cómo se dibuja: cuántos elementos enseña una fuente recogida, con cuántas letras, y lo que miden los brazos. */
export interface Medida {
  recogidas: number;
  letras: number;
  /** De la asistente a cada fuente. */
  brazo: number;
  /** De una fuente a lo suyo, antes de sumar lo que piden sus elementos. */
  ramita: number;
  /** En el teléfono, el alto del lienzo: cada cosa va en su lugar fijo, sin simulación. */
  telefono?: number;
}
/** En el teléfono una fuente recogida no enseña nada, y así caben todas. Al abrirla, lo suyo sale en columna con casi todo su nombre. */
export const enTelefono = (alto: number): Medida => ({ recogidas: 0, letras: 30, brazo: 120, ramita: 0, telefono: alto });
/** En la computadora, de la más amplia a la más corta: en un lienzo bajo o angosto se enseña menos, pero se lee todo. */
const BRAZOS = [[135, 80], [115, 60], [120, 50], [108, 50]] as const;
const CUANTAS = [[5, 24], [4, 24], [3, 24], [2, 24], [2, 16], [1, 18]] as const;
const SOLO_FUENTES: Medida = { recogidas: 0, letras: 24, brazo: 135, ramita: 80 };
export const COMPUTADORA: readonly Medida[] = CUANTAS.flatMap(([recogidas, letras]) => BRAZOS.map(([brazo, ramita]) => ({ recogidas, letras, brazo, ramita })));
/** Lo que queda libre entre dos círculos, y entre un texto y lo que tenga arriba o abajo. */
const AIRE = { circulo: 14, texto: 8 } as const;

/** En el teléfono, lo de una fuente va en una columna hacia afuera de la rueda: los nombres se leen y nada se encima. En un lienzo bajito los renglones se juntan. */
function enColumna(rama: { x: number; y: number }, angulo: number, j: number, cuantos: number, alto: number, brazo: number) {
  const renglon = Math.min(Math.max((alto - 60) / cuantos, 33), 44);
  const lado = Math.cos(angulo);
  if (Math.abs(lado) >= 0.5) return { x: Math.sign(lado) * (brazo + 56), y: rama.y + (j - (cuantos - 1) / 2) * renglon };
  // Las de arriba y abajo: al costado, subiendo o bajando desde su círculo.
  return { x: rama.x + 84, y: Math.sin(angulo) < 0 ? rama.y - (cuantos - 1 - j) * renglon : rama.y + j * renglon };
}

/**
 * Nodos y uniones a la vista según las fuentes prendidas, las abiertas y la medida. En la computadora cada nodo se queda donde
 * estaba y la simulación los acomoda; en el teléfono salen ya en su lugar.
 */
export function armar(
  ramas: Rama[],
  centro: string,
  activas: ReadonlySet<string>,
  abiertas: ReadonlySet<string>,
  previos: ReadonlyMap<string, Nodo> = new Map(),
  { recogidas, letras, brazo: largo, ramita, telefono }: Medida = COMPUTADORA[0]!,
): { nodos: Nodo[]; aristas: Arista[] } {
  const nodos: Nodo[] = [];
  const aristas: Arista[] = [];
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
    // «y 1 más» ocupa lo mismo que ese uno.
    const caben = abierta || (recogidas > 0 && r.hojas.length === recogidas + 1) ? r.hojas.length : recogidas;
    const hojas = r.hojas.slice(0, caben);
    // Cuantos más elementos, más largos los brazos: así caben sin encimarse.
    const brazo = ramita + Math.min(hojas.length, 14) * 5;
    // Lo que sale de una fuente que ya estaba empieza alrededor de ella, hacia afuera, esté donde esté.
    const [fuente, medio] = [previos.get(id), previos.get("centro")];
    const afuera = fuente && medio ? Math.atan2(fuente.y - medio.y, fuente.x - medio.x) : a;
    const colgar = (hid: string, texto: string, j: number, href?: string) => {
      const ah = afuera + (j - (hojas.length - 1) / 2) * 0.28;
      const [desde, lejos] = fuente ? [fuente, brazo] : [{ x: 0, y: 0 }, 300];
      const donde = telefono ? enColumna(lugar, a, j, hojas.length, telefono, largo) : { x: desde.x + lejos * Math.cos(ah), y: desde.y + lejos * Math.sin(ah) };
      poner({ id: hid, tipo: "hoja", rama: r.clave, texto, href, tono: r.tono, letras, ...donde });
      aristas.push({ de: id, a: hid, largo: brazo });
    };
    hojas.forEach((h, j) => colgar(`h:${r.clave}:${j}`, h.texto, j, h.href));
    if (caben > 0 && r.hojas.length > caben) colgar(`m:${r.clave}`, `y ${r.hojas.length - caben} más`, hojas.length);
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

/**
 * Al señalar un elemento se lee su nombre entero, y nunca se sale de lo que se ve: si a su lado no cabe, va un renglón más abajo (o
 * más arriba, si está al borde) corrido hacia adentro. `lado`: 1 si el texto sale hacia la derecha, -1 si hacia la izquierda.
 */
export function nombreSenalado(hoja: Nodo, lado: 1 | -1, vista: Vista): { texto: string; x: number; y: number } {
  // En negrita, unas 8 unidades por letra.
  const texto = nombreCorto(hoja.texto, Math.min(Math.floor((vista.w - 16) / 8), 80));
  const sobra = 14 + 8 * texto.length + 8 - (lado > 0 ? vista.x + vista.w - hoja.x : hoja.x - vista.x);
  if (sobra <= 0) return { texto, x: 14 * lado, y: 5 };
  return { texto, x: (14 - sobra) * lado, y: hoja.y + 34 > vista.y + vista.h ? -17 : 28 };
}

interface Caja {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  /** Si es un círculo. */
  radio?: number;
}

/** Lo que ocupa un nodo con su texto (unas 7 unidades por letra). */
function caja(n: Nodo, rama: Nodo | undefined): Caja {
  if (n.tipo !== "hoja") {
    const radio = DIBUJO[n.tipo];
    return { x0: n.x - radio, x1: n.x + radio, y0: n.y - radio, y1: n.y + radio, radio };
  }
  const largo = 14 + 7 * Math.min(n.texto.length, n.letras ?? DIBUJO.letras);
  return haciaLaDerecha(n, rama) ? { x0: n.x - DIBUJO.hoja, x1: n.x + largo, y0: n.y - 9, y1: n.y + 9 } : { x0: n.x - largo, x1: n.x + DIBUJO.hoja, y0: n.y - 9, y1: n.y + 9 };
}
const seTapan = (a: Caja, b: Caja) => {
  if (a.radio && b.radio) return Math.hypot(a.x0 + a.radio - b.x0 - b.radio, a.y0 + a.radio - b.y0 - b.radio) < a.radio + b.radio;
  return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
};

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

/**
 * Con cuánta fuerza se apartan dos textos que se enciman o casi. Son anchos y bajos: con subir uno y bajar el otro ya se leen. Crece
 * de a poco; si empujara de golpe, el mapa se quedaría temblando.
 */
function estorbo(a: Caja, b: Caja): number {
  const x = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  const y = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) + AIRE.texto;
  return x > 0 && y > 0 ? Math.min(x / 24, 1) * y * 0.5 : 0;
}

/** Cuánto se aplasta hacia el centro: en un lienzo ancho, a lo alto; en uno angosto, a lo ancho. */
const gravedad = (forma: number) => ({ x: forma < 1 ? Math.min((1 / forma - 1) * 0.003, 0.05) : 0, y: forma > 1 ? Math.min((forma - 1) * 0.004, 0.05) : 0 });

/**
 * Un paso de la simulación: resortes en las uniones, repulsión entre nodos, textos que no se encimen y freno. `forma`: el ancho
 * del lienzo entre su alto, para que el mapa tome su proporción.
 */
export function paso(nodos: Nodo[], aristas: Arista[], arrastrado: string | null, forma = 1): void {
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
      const d = Math.sqrt(d2);
      const [ra, rb] = [ocupan[i]!.radio, ocupan[j]!.radio];
      // Los elementos se empujan más entre sí para que sus textos no se encimen, y dos círculos nunca se tocan.
      const f = Math.min((a.tipo === "hoja" && b.tipo === "hoja" ? 3600 : 2600) / d2, 9) + (ra && rb ? Math.max(ra + rb + AIRE.circulo - d, 0) * 0.25 : 0);
      a.vx -= (f * dx) / d;
      a.vy -= (f * dy) / d;
      b.vx += (f * dx) / d;
      b.vy += (f * dy) / d;
      if (a.tipo === "hoja" || b.tipo === "hoja") {
        const s = dy < 0 ? -estorbo(ocupan[i]!, ocupan[j]!) : estorbo(ocupan[i]!, ocupan[j]!);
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
  }
}

/** Con estas ya está quieto. */
const VUELTAS = 240;

export function acomodar(grafo: { nodos: Nodo[]; aristas: Arista[] }, forma = 1, vueltas = VUELTAS): void {
  for (let i = 0; i < vueltas; i++) paso(grafo.nodos, grafo.aristas, null, forma);
}
/** Dónde queda cada nodo cuando todo termina de acomodarse, sin mover los que se ven. */
export function acomodados(grafo: { nodos: Nodo[]; aristas: Arista[] }, forma: number): Nodo[] {
  const copia = { nodos: grafo.nodos.map((n) => ({ ...n })), aristas: grafo.aristas };
  acomodar(copia, forma);
  return copia.nodos;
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

/** El medio de la vista en un eje: lo más cerca de `medio` sin cortar nada entre `min` y `max`; si no cabe, sin cortar su círculo. */
const conTodo = (medio: number, mide: number, min: number, max: number, circulo: number) => {
  if (max - min + 2 * MARGEN <= mide) return entre(medio, max + MARGEN - mide / 2, min - MARGEN + mide / 2);
  const borde = mide / 2 - DIBUJO.rama - 2;
  return entre((min + max) / 2, circulo - borde, circulo + borde);
};

/** A qué escala cabe entero en un lienzo. */
const escalaQueCabe = ({ x0, x1, y0, y1 }: Caja, ancho: number, alto: number) => Math.min(ancho / (x1 - x0 + 2 * MARGEN), alto / (y1 - y0 + 2 * MARGEN));

/** La medida más amplia con la que el mapa se ve entero, se lee y nada se encima. Si no hay ninguna, solo las fuentes. */
export function medidaPara(ramas: Rama[], centro: string, ancho: number, alto: number): Medida {
  if (ancho < ANCHO_TELEFONO) return enTelefono(alto);
  const todas = new Set(ramas.map((r) => r.clave));
  const sirve = (m: Medida) => {
    const grafo = armar(ramas, centro, todas, new Set(), new Map(), m);
    const escala = (vueltas: number) => {
      acomodar(grafo, ancho / alto, vueltas);
      return escalaQueCabe(limites(grafo.nodos), ancho, alto);
    };
    // A un tercio del camino ya se sabe si no va a caber.
    return escala(VUELTAS / 3) > ESCALA_MINIMA.computadora * 0.85 && escala((VUELTAS * 2) / 3) >= ESCALA_MINIMA.computadora && encimados(grafo.nodos) === 0;
  };
  return COMPUTADORA.find(sirve) ?? SOLO_FUENTES;
}

/**
 * Lo que se ve al abrir y al tocar «Centrar»: todo el mapa si cabe con la letra legible. Si no, a la escala más chica que se lee y
 * con la asistente en el medio; el resto, arrastrando. Al abrir una fuente (`abierta`), lo más que se pueda del mapa sin que se
 * corte nada de lo suyo. `ancho` y `alto`: los del lienzo en píxeles.
 */
export function vistaInicial(nodos: Nodo[], ancho: number, alto: number, abierta: string | null = null): Vista {
  if (!nodos.length || ancho < 50 || alto < 50) return VISTA_SIN_MEDIR;
  const todo = limites(nodos);
  const { x0, y0, x1, y1 } = todo;
  const minima = ancho < ANCHO_TELEFONO ? ESCALA_MINIMA.telefono : ESCALA_MINIMA.computadora;
  const cabe = escalaQueCabe(todo, ancho, alto);
  // Con pocos elementos no se agranda de más.
  const escala = Math.min(Math.max(cabe, minima), 1.25);
  const [w, h] = [ancho / escala, alto / escala];
  let [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2];
  const suyos = abierta ? nodos.filter((n) => n.rama === abierta) : [];
  const enMedio = suyos.find((n) => n.tipo === "rama") ?? nodos.find((n) => n.tipo === "centro");
  if (cabe < minima && enMedio) {
    if (suyos.length < 2) [cx, cy] = [enMedio.x, enMedio.y];
    else {
      const l = limites(suyos);
      cx = conTodo(cx, w, l.x0, l.x1, enMedio.x);
      cy = conTodo(cy, h, l.y0, l.y1, enMedio.y);
    }
  }
  return { x: cx - w / 2, y: cy - h / 2, w, h };
}

/** Con el teclado: la vista corrida lo justo para que un elemento se vea con su nombre. Si ya se ve, la misma: el mapa no brinca con cada paso. */
export function vistaCon(vista: Vista, nodo: Nodo, rama: Nodo | undefined): Vista {
  const c = caja(nodo, rama);
  const corrida = (desde: number, mide: number, min: number, max: number) => Math.min(Math.max(desde, max + AIRE.texto - mide), min - AIRE.texto);
  const [x, y] = [corrida(vista.x, vista.w, c.x0, c.x1), corrida(vista.y, vista.h, c.y0, c.y1)];
  return x === vista.x && y === vista.y ? vista : { ...vista, x, y };
}
