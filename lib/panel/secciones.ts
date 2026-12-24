import { cuantosSon, tareasDe, type AvisoPanel } from "./atencion-reglas";

// A qué sección pertenece cada pantalla del panel y los números que lleva cada sección en el menú. Puro.

export type ClaveSeccion = "inicio" | "chats" | "agenda" | "clientes" | "casas" | "duenos" | "redes" | "anuncios" | "negocio" | "cerebro" | "ajustes";

const RUTAS: [string, ClaveSeccion][] = [
  ["/panel/conversaciones", "chats"],
  ["/panel/revisar", "chats"],
  ["/panel/agenda", "agenda"],
  ["/panel/clientes", "clientes"],
  ["/panel/propiedades", "casas"],
  ["/panel/duenos", "duenos"],
  ["/panel/redes", "redes"],
  ["/panel/anuncios", "anuncios"],
  ["/panel/negocio", "negocio"],
  ["/panel/cerebro", "cerebro"],
  ["/panel/probar", "cerebro"],
  ["/panel/empezar", "cerebro"],
  ["/panel/ajustes", "ajustes"],
];

/** El material de una casa para Instagram y Facebook: la dirección es de la casa, la pantalla es de Redes sociales (como dicen sus migas). */
const REDES_DE_CASA = /^\/panel\/propiedades\/[^/]+\/redes(\/|$)/;

const sinBusqueda = (ruta: string) => ruta.split(/[?#]/)[0]!.replace(/\/+$/, "") || "/";

/** La sección de una pantalla; null en las que no son de ninguna (el chat con la asistente, "Todo"). */
export function seccionDe(ruta: string): ClaveSeccion | null {
  const r = sinBusqueda(ruta);
  if (r === "/panel") return "inicio";
  if (REDES_DE_CASA.test(r)) return "redes";
  return RUTAS.find(([base]) => r === base || r.startsWith(`${base}/`))?.[1] ?? null;
}

const NOMBRES: [RegExp, string][] = [
  [/^\/panel$/, "Inicio"],
  [/^\/panel\/conversaciones$/, "Chats"],
  [/^\/panel\/conversaciones\/./, "El chat"],
  [/^\/panel\/revisar/, "Revisar"],
  [/^\/panel\/agenda\/visita\/[^/]+\/mover/, "Mover la visita"],
  [/^\/panel\/agenda\/visita\//, "La visita"],
  [/^\/panel\/agenda\/horario/, "Mi horario"],
  [/^\/panel\/agenda\/calendario/, "Mi calendario"],
  [/^\/panel\/agenda/, "Agenda"],
  [/^\/panel\/clientes$/, "Clientes"],
  [/^\/panel\/clientes\/llamadas$/, "Las llamadas"],
  [/^\/panel\/clientes\/(?!nuevo)./, "El cliente"],
  [/^\/panel\/propiedades$/, "Mis casas"],
  [/^\/panel\/propiedades\/comparar/, "La comparación"],
  [REDES_DE_CASA, "Las redes de la casa"],
  [/^\/panel\/propiedades\/(?!nueva)[^/]+/, "La casa"],
  [/^\/panel\/duenos\/corredores/, "Corredores conocidos"],
  [/^\/panel\/duenos\/extension/, "La extensión"],
  [/^\/panel\/duenos/, "Dueños directos"],
  [/^\/panel\/anuncios$/, "Anuncios"],
  [/^\/panel\/anuncios\/./, "El anuncio"],
  [/^\/panel\/redes/, "Redes sociales"],
  [/^\/panel\/negocio/, "Resultados"],
  [/^\/panel\/cerebro/, "Cerebro"],
  [/^\/panel\/probar/, "La prueba"],
  [/^\/panel\/patty/, "Tu asistente"],
  [/^\/panel\/empezar\/sola/, "Contestar sola"],
  [/^\/panel\/empezar/, "Puesta en marcha"],
  [/^\/panel\/ajustes/, "Ajustes"],
  [/^\/panel\/mas/, "Todo"],
];

/** Cómo se llama una pantalla en un "‹ Volver"; null si no conviene volver ahí (un formulario ya enviado). */
export function nombreParaVolver(ruta: string): string | null {
  const r = sinBusqueda(ruta);
  if (/\/(nuevo|nueva|bloquear)$/.test(r)) return null;
  return NOMBRES.find(([re]) => re.test(r))?.[1] ?? null;
}

/**
 * La pila de pantallas de esta pestaña al llegar a `actual` (dirección completa). Cambiar solo el filtro reemplaza la última;
 * regresar a la anterior la quita; el formulario de mover una visita se va al llegar a ella; lo demás se agrega.
 */
export function sumarAlRastro(pila: string[], actual: string, maximo = 30): string[] {
  const r = sinBusqueda(actual);
  const ultima = pila.at(-1);
  if (ultima && sinBusqueda(ultima) === r) return [...pila.slice(0, -1), actual];
  const anterior = pila.at(-2);
  if (anterior && sinBusqueda(anterior) === r) return [...pila.slice(0, -2), actual];
  // Se abrió directo desde la Agenda y ya se movió: volver es a la Agenda, no al formulario.
  if (ultima && sinBusqueda(ultima) === `${r}/mover`) return [...pila.slice(0, -1), actual];
  return [...pila, actual].slice(-maximo);
}

/** A dónde lleva "‹ Volver": a la pantalla de donde se vino (con sus filtros) o, si no se sabe, a la de siempre. */
export function destinoDeVolver(pila: string[], porDefecto: { href: string; texto: string }): { href: string; texto: string } {
  const previa = pila.at(-2);
  if (!previa) return porDefecto;
  if (sinBusqueda(previa) === sinBusqueda(porDefecto.href)) return { href: previa, texto: porDefecto.texto };
  const texto = nombreParaVolver(previa);
  return texto ? { href: previa, texto } : porDefecto;
}

/** La última dirección con que se vio esa pantalla en esta pestaña (con sus filtros), o la misma `href`. */
export const ultimaVista = (pila: string[], href: string): string => pila.findLast((p) => sinBusqueda(p) === sinBusqueda(href)) ?? href;

/** Las pantallas del historial del navegador antes de la que se está viendo, de la más vieja a la más nueva. Las `entradas`, como en `pasosHasta`. */
export const antesDeEsta = (entradas: (string | null)[], actual: number): string[] =>
  entradas.slice(0, Math.max(0, actual)).flatMap((x) => {
    if (!x || !URL.canParse(x)) return [];
    const u = new URL(x);
    return [u.pathname + u.search];
  });

/**
 * Cuántos pasos hay que retroceder en el historial del navegador para llegar a esa pantalla tal como se dejó (−2: la penúltima); 0 si no se
 * pasó por ella. `entradas`: las direcciones del historial, y `actual`, cuál de ellas se está viendo.
 */
export function pasosHasta(entradas: (string | null)[], actual: number, href: string): number {
  const igual = (a: URL, b: URL) => a.origin === b.origin && a.pathname === b.pathname && a.searchParams.toString() === b.searchParams.toString();
  const va = new URL(href);
  const i = entradas.slice(0, Math.max(0, actual)).findLastIndex((x) => !!x && URL.canParse(x) && igual(new URL(x), va));
  return i < 0 ? 0 : i - actual;
}

export interface Contador {
  n: number;
  /** Para lectores de pantalla: "2 clientes te esperan". */
  dice: string;
  /** Alguien espera (verde); si no, es un dato (gris). */
  urgente?: boolean;
}
export type Contadores = Partial<Record<ClaveSeccion | "avisos", Contador>>;

const cuantos = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** Los números del menú, sacados de la misma lista de avisos que la campana y el Inicio: nunca dicen cosas distintas. */
export function contadoresDe(avisos: AvisoPanel[]): Contadores {
  const de = (...tipos: AvisoPanel["tipo"][]) => avisos.filter((a) => tipos.includes(a.tipo));
  // Por cliente, no por respuesta: quien escribió dos veces cuenta una.
  const esperan = new Set(de("respuesta", "hablar", "sin_contestar").map((a) => a.href)).size;
  const visitas = de("visita_hoy", "visita_sin_confirmar").length;
  // Los de «Para hoy» en Clientes: un recordatorio, una visita hoy o una que falta anotar.
  const clientes = new Set(avisos.flatMap((a) => a.clientes ?? [])).size;
  const anuncios = cuantosSon(de("anuncio"));
  const dudas = cuantosSon(de("duda"));
  const duenos = cuantosSon(de("duenos"));
  const porHacer = cuantosSon(tareasDe(avisos).filter((a) => a.urgencia !== "pronto"));
  const r: Contadores = {};
  if (esperan) r.chats = { n: esperan, dice: cuantos(esperan, "cliente te espera", "clientes te esperan"), urgente: true };
  if (visitas) r.agenda = { n: visitas, dice: cuantos(visitas, "visita hoy", "visitas hoy") };
  if (clientes) r.clientes = { n: clientes, dice: cuantos(clientes, "cliente para hoy", "clientes para hoy") };
  if (anuncios) r.anuncios = { n: anuncios, dice: cuantos(anuncios, "anuncio por atender", "anuncios por atender") };
  if (dudas) r.cerebro = { n: dudas, dice: cuantos(dudas, "pregunta para ti", "preguntas para ti") };
  if (duenos) r.duenos = { n: duenos, dice: cuantos(duenos, "dueño sin escribirle", "dueños sin escribirles") };
  if (porHacer) r.avisos = { n: porHacer, dice: cuantos(porHacer, "cosa por hacer hoy", "cosas por hacer hoy"), urgente: true };
  return r;
}
