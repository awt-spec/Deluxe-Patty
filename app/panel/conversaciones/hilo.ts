import { diaConAnio, diaLargo, etiquetaHorario } from "@/lib/agenda/formato";
import { diasEntreFechas, fechaIso, fechaLocal } from "@/lib/agenda/tiempo";
import { textoDeHistoria, type TipoActividad } from "@/lib/crm/actividades";
import { sinPartirHora } from "@/lib/crm/lista-clientes";
import type { Chat, MensajeChat } from "@/lib/panel/chat";

// Cómo se arma la conversación en la pantalla: los días, qué burbujas van juntas, lo que pasó en medio y cómo se lee un texto de
// WhatsApp. Puro, para el navegador y las pruebas; lo que dice cada mensaje lo decide `lib/panel/chat-reglas.ts`.

// ---------- El texto de una burbuja ----------

export type Parte =
  | { tipo: "texto"; texto: string }
  | { tipo: "negrita" | "cursiva" | "tachado"; partes: Parte[] }
  | { tipo: "enlace"; href: string };

/** "todos": en lo que mandó ella o su asistente. "anuncios": en lo del cliente, solo Encuentra24; cualquier otra puede ser una página falsa. */
export type EnlacesDe = "todos" | "anuncios";

const MARCAS = { "*": "negrita", _: "cursiva", "~": "tachado" } as const;
/** Como WhatsApp: el signo va pegado a la palabra ("*Casa*"); en "2 * 3 * 4" se queda. Adentro puede haber otro distinto. */
const CON_MARCA = /(^|[\s(¿¡"«])([*_~])((?!\2)\S(?:(?:(?!\2).)*(?!\2)\S)?)\2(?=$|[\s.,;:!?)»"])/gm;
const DIRECCION = /https:\/\/[^\s<>"«»]+/gi;

/** Sin el punto, la coma o el paréntesis con que termina la oración: no son parte de la dirección. */
function sinCierre(direccion: string): string {
  const limpia = direccion.replace(/[.,;:!?'*_~\]]+$/, "");
  return limpia.endsWith(")") && !limpia.includes("(") ? sinCierre(limpia.slice(0, -1)) : limpia;
}

function sePuedeAbrir(direccion: string, de: EnlacesDe): boolean {
  let u: URL;
  try {
    u = new URL(direccion);
  } catch {
    return false;
  }
  // "https://encuentra24.com@otra.com" abre otra.com.
  if (u.protocol !== "https:" || u.username || u.password) return false;
  return de === "todos" || u.hostname === "encuentra24.com" || u.hostname.endsWith(".encuentra24.com");
}

function conEnlaces(texto: string, de: EnlacesDe): Parte[] {
  const partes: Parte[] = [];
  let desde = 0;
  for (const m of texto.matchAll(DIRECCION)) {
    const href = sinCierre(m[0]);
    if (!sePuedeAbrir(href, de)) continue;
    if (m.index > desde) partes.push({ tipo: "texto", texto: texto.slice(desde, m.index) });
    partes.push({ tipo: "enlace", href });
    desde = m.index + href.length;
  }
  if (desde < texto.length) partes.push({ tipo: "texto", texto: texto.slice(desde) });
  return partes;
}

/** Un mensaje de WhatsApp, en pedazos para dibujar: *negrita*, _cursiva_, ~tachado~ y direcciones que se pueden abrir. */
export function partesDeTexto(texto: string, de: EnlacesDe = "todos"): Parte[] {
  const partes: Parte[] = [];
  let desde = 0;
  for (const m of texto.matchAll(CON_MARCA)) {
    partes.push(...conEnlaces(texto.slice(desde, m.index + m[1]!.length), de));
    partes.push({ tipo: MARCAS[m[2] as keyof typeof MARCAS], partes: partesDeTexto(m[3]!, de) });
    desde = m.index + m[0].length;
  }
  partes.push(...conEnlaces(texto.slice(desde), de));
  return partes;
}

// ---------- Lo que pasó en medio ----------

/** Una visita, una oferta o un cambio de etapa, en su lugar entre los mensajes. */
export interface Marca {
  id: string;
  tipo: TipoActividad;
  texto: string;
  cuando: string;
  href: string;
}

const SE_MARCA: ReadonlySet<TipoActividad> = new Set(["visita", "oferta", "etapa", "cierre"]);

/** De su Historia, lo que se muestra entre los mensajes. Abre la visita si es la que viene; si no, su ficha. */
export function marcasDe(chat: Pick<Chat, "historia" | "proximaVisita" | "cliente">, zona: string): Marca[] {
  const visita = chat.proximaVisita;
  const cuando = visita && etiquetaHorario(new Date(visita.inicio), zona);
  return chat.historia
    .filter((h) => SE_MARCA.has(h.tipo))
    .map((h) => ({
      id: h.id,
      tipo: h.tipo,
      texto: sinPartirHora(textoDeHistoria(h.texto)),
      cuando: h.cuando,
      href: h.tipo === "visita" && visita && cuando && h.texto.includes(cuando) ? `/panel/agenda/visita/${visita.id}` : `/panel/clientes/${chat.cliente.id}`,
    }));
}

// ---------- El hilo, por días ----------

export type Pieza =
  /** `seguido`: del mismo que el de arriba y casi a la vez; va pegado y sin repetir su nombre. */
  | { tipo: "mensaje"; mensaje: MensajeChat; seguido: boolean }
  /** Varias fotos mandadas de una vez: una sola burbuja. */
  | { tipo: "fotos"; mensajes: MensajeChat[]; seguido: boolean }
  | { tipo: "marca"; marca: Marca };

export interface DiaDelHilo {
  clave: string;
  /** "Hoy", "Ayer", "Lunes 14 de diciembre". */
  nombre: string;
  piezas: Pieza[];
}

const JUNTOS_MS = 5 * 60_000;

export function nombreDelDia(cuando: string, ahora: Date, zona: string): string {
  const fecha = new Date(cuando);
  const dia = fechaLocal(fecha, zona);
  const hoy = fechaLocal(ahora, zona);
  const dias = diasEntreFechas(fechaIso(dia), fechaIso(hoy));
  if (dias === 0) return "Hoy";
  if (dias === 1) return "Ayer";
  const largo = dia.anio === hoy.anio ? diaLargo(fecha, zona) : diaConAnio(fecha, zona);
  return largo.charAt(0).toUpperCase() + largo.slice(1);
}

/** Va en un grupo de fotos: la mandó ella o su asistente y le llegó. El pie solo puede venir en la primera. */
const esFotoMandada = (m: MensajeChat): boolean => m.cuerpo.tipo === "foto" && !!m.cuerpo.url && !m.descartado && m.entrega !== "fallido";
const sinPie = (m: MensajeChat): boolean => m.cuerpo.tipo === "foto" && !m.cuerpo.pie;

/**
 * Los mensajes por día, del más viejo al más nuevo, con las marcas en su lugar. Solo salen las que caen entre los mensajes que ya se
 * ven: las de antes vendrán con «Ver anteriores».
 */
export function armarHilo(mensajes: MensajeChat[], marcas: Marca[], ahora: Date, zona: string): DiaDelHilo[] {
  const primero = mensajes[0];
  if (!primero) return [];
  const desde = Date.parse(primero.cuando);
  const todo = [
    ...mensajes.map((mensaje, orden) => ({ en: Date.parse(mensaje.cuando), orden, mensaje, marca: null })),
    // A la misma hora, primero lo que se dijo y después lo que pasó.
    ...marcas.map((marca, orden) => ({ en: Date.parse(marca.cuando), orden: mensajes.length + orden, mensaje: null, marca })),
  ]
    .filter((x) => x.en >= desde)
    .sort((a, b) => a.en - b.en || a.orden - b.orden);

  const dias: DiaDelHilo[] = [];
  let anterior: MensajeChat | null = null;
  for (const { mensaje, marca } of todo) {
    const cuando = (mensaje ?? marca).cuando;
    const clave = fechaIso(fechaLocal(new Date(cuando), zona));
    let dia = dias.at(-1);
    if (dia?.clave !== clave) {
      dia = { clave, nombre: nombreDelDia(cuando, ahora, zona), piezas: [] };
      dias.push(dia);
      anterior = null;
    }
    if (!mensaje) {
      dia.piezas.push({ tipo: "marca", marca });
      anterior = null;
      continue;
    }
    const seguido = !!anterior && !mensaje.descartado && anterior.autor === mensaje.autor && Date.parse(cuando) - Date.parse(anterior.cuando) <= JUNTOS_MS;
    const ultima = dia.piezas.at(-1);
    if (seguido && esFotoMandada(mensaje) && sinPie(mensaje) && ultima?.tipo === "fotos") ultima.mensajes.push(mensaje);
    else if (seguido && esFotoMandada(mensaje) && sinPie(mensaje) && ultima?.tipo === "mensaje" && esFotoMandada(ultima.mensaje)) {
      dia.piezas[dia.piezas.length - 1] = { tipo: "fotos", mensajes: [ultima.mensaje, mensaje], seguido: ultima.seguido };
    } else dia.piezas.push({ tipo: "mensaje", mensaje, seguido });
    anterior = mensaje.descartado ? null : mensaje;
  }
  return dias;
}

// ---------- Lo que ya se trajo y lo que llega ----------

export type Cargado = Pick<Chat, "mensajes" | "hayMas" | "antes">;

const esAnterior = (a: MensajeChat, b: MensajeChat) => Date.parse(a.cuando) - Date.parse(b.cuando) || (a.id < b.id ? -1 : 1);

/**
 * El chat se vuelve a leer cada vez que hay algo nuevo y trae solo lo último: manda lo que llega, y de lo que ya se había traído con «Ver
 * anteriores» se queda lo que es más viejo. Si entre lo uno y lo otro pudiera faltar algo, se empieza de nuevo: mejor volver a pedirlo que
 * esconder un mensaje.
 */
export function unirHilo(tenia: Cargado, llega: Cargado): Cargado {
  const primero = llega.mensajes[0];
  if (!primero || !llega.hayMas) return llega;
  const nuevos = new Set(llega.mensajes.map((m) => m.id));
  if (!tenia.mensajes.some((m) => nuevos.has(m.id))) return llega;
  const viejos = tenia.mensajes.filter((m) => !nuevos.has(m.id) && esAnterior(m, primero) < 0);
  return viejos.length ? { mensajes: [...viejos, ...llega.mensajes], hayMas: tenia.hayMas, antes: tenia.antes } : llega;
}

/** Suma una tanda de «Ver anteriores» a lo que ya hay. */
export function sumarAnteriores(tenia: Cargado, tanda: Cargado): Cargado {
  const vistos = new Set(tenia.mensajes.map((m) => m.id));
  return { ...tanda, mensajes: [...tanda.mensajes.filter((m) => !vistos.has(m.id)), ...tenia.mensajes] };
}
