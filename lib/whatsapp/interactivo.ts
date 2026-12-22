// Mensajes interactivos de WhatsApp (botones de respuesta y listas): validación pura contra los límites de Meta.
//
// Cómo se usa (API del enviador, `EnviadorWhatsApp.interactivo`):
//   await whatsapp.interactivo(phoneNumberId, para, { tipo: "botones", cuerpo, botones: [{ id, titulo }] });
//   await whatsapp.interactivo(phoneNumberId, para, { tipo: "lista", cuerpo, boton, secciones: [{ filas: [{ id, titulo }] }] });
// Dentro de la asistente se manda con `Contexto.responderInteractivo`, que guarda el texto legible, respeta el piloto
// en sombra (borrador de texto) y, si Meta rechaza el interactivo por algo permanente, manda el texto plano.
// Cuando el cliente toca una opción, el webhook trae `MensajeEntrante.respuesta = { id, titulo }`: el `id` lo arma el
// código (sin datos personales, máximo 256 caracteres) y lleva un prefijo por uso ("vis:" visitas, "prop:" casas).
// Solo se pueden mandar dentro de la ventana de 24 horas del cliente (fuera de ella, plantilla).
import { inicioSinPartir } from "./formato";

export interface BotonRespuesta {
  id: string;
  titulo: string;
}

export interface FilaLista {
  id: string;
  titulo: string;
  descripcion?: string;
}

export interface SeccionLista {
  titulo?: string;
  filas: FilaLista[];
}

export interface MensajeBotones {
  tipo: "botones";
  cuerpo: string;
  botones: BotonRespuesta[];
  pie?: string;
  /** Texto plano equivalente (para guardarlo, para el borrador y como respaldo); si falta, se arma con `textoDeInteractivo`. */
  textoAlterno?: string;
}

export interface MensajeLista {
  tipo: "lista";
  cuerpo: string;
  /** Texto del botón que abre la lista. */
  boton: string;
  secciones: SeccionLista[];
  pie?: string;
  textoAlterno?: string;
}

export type MensajeInteractivo = MensajeBotones | MensajeLista;

/** Límites de la API de Meta (caracteres). */
export const LIMITES_INTERACTIVO = {
  botones: 3,
  tituloBoton: 20,
  cuerpoBotones: 1024,
  cuerpoLista: 4096,
  botonLista: 20,
  secciones: 10,
  filas: 10,
  tituloFila: 24,
  descripcionFila: 72,
  tituloSeccion: 24,
  pie: 60,
  id: 256,
} as const;

const largo = (s: string) => Array.from(s).length;

/**
 * Corta a `max` caracteres (puntos de código, como cuenta Meta) y marca el corte con "…". Corta entre grafemas: nunca
 * deja media bandera, un emoji compuesto con el unidor colgando ni una letra sin su tilde combinada.
 */
export function cortar(texto: string, max: number): string {
  const limpio = texto.trim();
  if (largo(limpio) <= max) return limpio;
  return `${inicioSinPartir(limpio, max - 1, largo).trimEnd()}…`;
}

/** Una sola línea (títulos, descripciones y pies no admiten saltos de línea). */
const unaLinea = (s: string | undefined) => (s ?? "").replace(/\s+/g, " ").trim();

function idValido(id: unknown): id is string {
  return typeof id === "string" && id.length > 0 && largo(id) <= LIMITES_INTERACTIVO.id;
}

/**
 * Deja el mensaje dentro de los límites de Meta: corta títulos con "…", nunca pasa de 3 botones, 10 filas ni 10
 * secciones, quita ids repetidos o demasiado largos (un id no se puede cortar sin romperlo). Devuelve null si no queda
 * nada que mandar (sin cuerpo, sin opciones) o si los botones repiten título (Meta los rechaza): ahí va el texto plano.
 * Idempotente: normalizar dos veces da lo mismo.
 */
export function normalizarInteractivo(m: MensajeInteractivo): MensajeInteractivo | null {
  const L = LIMITES_INTERACTIVO;
  const pie = unaLinea(m.pie) ? cortar(unaLinea(m.pie), L.pie) : undefined;
  const alterno = m.textoAlterno?.trim() ? { textoAlterno: m.textoAlterno.trim() } : {};

  if (m.tipo === "botones") {
    const cuerpo = cortar(m.cuerpo ?? "", L.cuerpoBotones);
    if (!cuerpo) return null;
    const ids = new Set<string>();
    const titulos = new Set<string>();
    const botones: BotonRespuesta[] = [];
    for (const b of m.botones ?? []) {
      const titulo = cortar(unaLinea(b?.titulo), L.tituloBoton);
      if (!idValido(b?.id) || !titulo || ids.has(b.id)) continue;
      if (titulos.has(titulo.toLowerCase())) return null;
      ids.add(b.id);
      titulos.add(titulo.toLowerCase());
      botones.push({ id: b.id, titulo });
      if (botones.length === L.botones) break;
    }
    if (botones.length === 0) return null;
    return { tipo: "botones", cuerpo, botones, ...(pie ? { pie } : {}), ...alterno };
  }

  const cuerpo = cortar(m.cuerpo ?? "", L.cuerpoLista);
  if (!cuerpo) return null;
  const boton = cortar(unaLinea(m.boton), L.botonLista) || "Ver opciones";
  const ids = new Set<string>();
  let total = 0;
  const secciones: SeccionLista[] = [];
  for (const s of m.secciones ?? []) {
    if (secciones.length === L.secciones || total === L.filas) break;
    const filas: FilaLista[] = [];
    for (const f of s?.filas ?? []) {
      if (total === L.filas) break;
      const titulo = cortar(unaLinea(f?.titulo), L.tituloFila);
      if (!idValido(f?.id) || !titulo || ids.has(f.id)) continue;
      ids.add(f.id);
      const descripcion = cortar(unaLinea(f.descripcion), L.descripcionFila);
      filas.push({ id: f.id, titulo, ...(descripcion ? { descripcion } : {}) });
      total++;
    }
    if (filas.length === 0) continue;
    const titulo = cortar(unaLinea(s.titulo), L.tituloSeccion);
    secciones.push({ ...(titulo ? { titulo } : {}), filas });
  }
  if (secciones.length === 0) return null;
  // Con más de una sección, Meta exige título en todas.
  if (secciones.length > 1) secciones.forEach((s, i) => (s.titulo ??= `Opciones ${i + 1}`));
  return { tipo: "lista", cuerpo, boton, secciones, ...(pie ? { pie } : {}), ...alterno };
}

/**
 * El mismo mensaje como texto plano ("1. … 2. …"): es lo que se guarda en `mensajes`, lo que ve el corredor en un
 * borrador y lo que se manda si el interactivo no sale.
 */
export function textoDeInteractivo(m: MensajeInteractivo): string {
  if (m.textoAlterno?.trim()) return m.textoAlterno.trim();
  const opciones =
    m.tipo === "botones"
      ? m.botones.map((b) => b.titulo)
      : m.secciones.flatMap((s) => s.filas.map((f) => (f.descripcion ? `${f.titulo} (${f.descripcion})` : f.titulo)));
  const lista = opciones.filter((o) => o.trim()).map((o, i) => `${i + 1}. ${o}`);
  return [m.cuerpo.trim(), lista.join("\n"), m.pie ? unaLinea(m.pie) : ""].filter(Boolean).join("\n\n");
}

/** Objeto `interactive` de la API de mensajes de Meta, desde un mensaje ya normalizado. */
export function cargaInteractivo(m: MensajeInteractivo): Record<string, unknown> {
  const pie = m.pie ? { footer: { text: m.pie } } : {};
  if (m.tipo === "botones") {
    return {
      type: "button",
      body: { text: m.cuerpo },
      ...pie,
      action: { buttons: m.botones.map((b) => ({ type: "reply", reply: { id: b.id, title: b.titulo } })) },
    };
  }
  return {
    type: "list",
    body: { text: m.cuerpo },
    ...pie,
    action: {
      button: m.boton,
      sections: m.secciones.map((s) => ({
        ...(s.titulo ? { title: s.titulo } : {}),
        rows: s.filas.map((f) => ({ id: f.id, title: f.titulo, ...(f.descripcion ? { description: f.descripcion } : {}) })),
      })),
    },
  };
}
