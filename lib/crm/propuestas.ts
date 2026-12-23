import { precio, textoBanos } from "../formato";
import { telefonoE164 } from "../whatsapp/telefono";
import { ordenarFotos } from "../panel/formularios";
import type { Foto } from "../datos/tipos";
import type { BotonRespuesta } from "../whatsapp/interactivo";
import { buscaVacia, encaja, type Busca } from "./perfil";

// Match proactivo: casas nuevas que le sirven a un cliente, listas para que la corredora se las proponga.
// Todo aquí es puro y sin IA: qué casa va con qué cliente lo decide `encaja`, y el mensaje se arma solo con datos de la
// ficha (nada inventado). La corredora revisa y manda: nunca sale nada solo.

/** Una casa cuenta como "nueva" por estos días desde que se agregó. */
export const DIAS_CASA_NUEVA = 14;
/** Cuántas propuestas se muestran como máximo. */
export const MAX_PROPUESTAS = 20;
/** Fotos originales que acompañan el mensaje. */
export const MAX_FOTOS_PROPUESTA = 4;

const DIA = 24 * 60 * 60_000;

export interface CasaPropuesta {
  id: string;
  codigo: string;
  titulo: string;
  tipo: string;
  operacion: string;
  precio: number | null;
  moneda: string;
  zona: string | null;
  canton: string | null;
  habitaciones: number | null;
  banos: number | null;
  estado: string;
  created_at: string;
  /** Foto de portada (la primera original), si tiene. */
  foto: string | null;
}

export interface ClientePropuesta {
  id: string;
  nombre: string | null;
  telefono: string;
  etapa: string;
  busca: Busca | null;
  /** Último mensaje que escribió el cliente (abre la ventana de 24 horas de WhatsApp), si alguna vez escribió. */
  ultimo_mensaje_cliente_at: string | null;
}

export interface Ventana {
  abierta: boolean;
  /** Cuando está cerrada, por qué, en palabras de todos los días. */
  razon: string | null;
}

export interface Propuesta {
  casa: CasaPropuesta;
  cliente: ClientePropuesta;
  puntaje: number;
  ventana: Ventana;
}

export type MarcaPropuesta = "enviada" | "no";

/** La clave en `alertas`: sin nombres, teléfonos ni texto, solo los ids. */
export function clavePropuesta(marca: MarcaPropuesta, corredorId: string, contactoId: string, casaId: string): string {
  return `${marca === "enviada" ? "propuesta" : "propuesta_no"}:${corredorId}:${contactoId}:${casaId}`;
}

/** Prefijos para leer las marcas de un corredor. */
export const prefijoPropuestas = (marca: MarcaPropuesta, corredorId: string) => `${marca === "enviada" ? "propuesta" : "propuesta_no"}:${corredorId}:`;

/** De las claves de `alertas` de ESTE corredor, los pares "contacto:casa" ya propuestos o descartados. */
export function paresResueltos(claves: string[], corredorId: string): Set<string> {
  const pares = new Set<string>();
  for (const marca of ["enviada", "no"] as const) {
    const pref = prefijoPropuestas(marca, corredorId);
    for (const c of claves) if (c.startsWith(pref)) pares.add(c.slice(pref.length));
  }
  return pares;
}

export const parPropuesta = (contactoId: string, casaId: string) => `${contactoId}:${casaId}`;

/** Cuántos criterios que el cliente dijo cumple la casa con datos reales (para ordenar: más arriba, mejor encaje). */
export function puntajeEncaje(b: Busca, c: CasaPropuesta): number {
  let n = 0;
  if (b.operacion && c.operacion === b.operacion) n++;
  if (b.tipo && c.tipo) n++;
  if (b.zonas?.length) n++;
  if (b.presupuesto_max && c.precio !== null && c.moneda === (b.moneda ?? "USD") && c.precio <= b.presupuesto_max) n += 2;
  if (b.habitaciones && c.habitaciones !== null && c.habitaciones >= b.habitaciones) n++;
  return n;
}

const VENTANA_MS = 24 * 60 * 60_000;

export function ventanaDelCliente(ultimo: string | null, ahora: Date): Ventana {
  if (!ultimo) return { abierta: false, razon: "Este cliente no te ha escrito por la asistente: WhatsApp no deja escribirle primero desde aquí. Ábrelo en tu WhatsApp." };
  if (ahora.getTime() - new Date(ultimo).getTime() < VENTANA_MS) return { abierta: true, razon: null };
  return { abierta: false, razon: "Te escribió hace más de un día: WhatsApp no deja escribirle primero desde aquí. Ábrelo en tu WhatsApp." };
}

/**
 * Las propuestas del momento: casas activas de los últimos 14 días × clientes con algo que buscan al que la casa encaja,
 * sin los pares ya propuestos o descartados. Las casas más nuevas primero y, dentro de cada una, el mejor encaje.
 */
export function armarPropuestas(entrada: {
  casas: CasaPropuesta[];
  clientes: ClientePropuesta[];
  /** Pares "contacto:casa" ya propuestos o descartados (`paresResueltos`). */
  resueltos: Set<string>;
  ahora: Date;
  limite?: number;
}): Propuesta[] {
  const { ahora, resueltos } = entrada;
  const desde = ahora.getTime() - DIAS_CASA_NUEVA * DIA;
  const casas = entrada.casas
    .filter((c) => c.estado === "activa" && Date.parse(c.created_at) >= desde)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  const clientes = entrada.clientes.filter((c) => c.etapa !== "cerrado" && c.etapa !== "perdido" && c.busca && !buscaVacia(c.busca));
  const lista: Propuesta[] = [];
  for (const casa of casas) {
    const fila: Propuesta[] = [];
    for (const cliente of clientes) {
      if (resueltos.has(parPropuesta(cliente.id, casa.id))) continue;
      if (!cliente.busca || !encaja(cliente.busca, casa)) continue;
      fila.push({ casa, cliente, puntaje: puntajeEncaje(cliente.busca, casa), ventana: ventanaDelCliente(cliente.ultimo_mensaje_cliente_at, ahora) });
    }
    fila.sort((a, b) => b.puntaje - a.puntaje || (a.cliente.nombre ?? "").localeCompare(b.cliente.nombre ?? "", "es"));
    lista.push(...fila);
  }
  return lista.slice(0, entrada.limite ?? MAX_PROPUESTAS);
}

const primerNombre = (nombre: string | null | undefined) => nombre?.trim().split(/\s+/)[0] ?? "";

/**
 * El texto de WhatsApp para proponerle la casa. Solo con la ficha: nombre, título, zona, operación, precio con su moneda,
 * cuartos y baños si los hay, y el código. La corredora lo puede cambiar antes de mandarlo.
 */
export function mensajePropuesta(
  cliente: Pick<ClientePropuesta, "nombre">,
  casa: Pick<CasaPropuesta, "titulo" | "codigo" | "operacion" | "precio" | "moneda" | "zona" | "habitaciones" | "banos">,
  corredor: { nombre_contacto?: string | null },
): string {
  const cliente1 = primerNombre(cliente.nombre);
  const yo = primerNombre(corredor.nombre_contacto);
  const saludo = `Hola${cliente1 ? ` ${cliente1}` : ""}${yo ? `, te escribe ${yo}` : ""}.`;
  const lineas = [saludo, "Acaba de entrar una casa que creo que te puede gustar, por lo que me contaste que buscas:", "", casa.titulo.trim()];
  if (casa.zona?.trim()) lineas.push(`• Zona: ${casa.zona.trim()}`);
  if (casa.precio !== null && casa.precio > 0) lineas.push(`• ${casa.operacion === "alquiler" ? "Alquiler" : "Venta"}: ${precio(casa.precio, casa.moneda)}`);
  const cuartos = casa.habitaciones ? `${casa.habitaciones} ${casa.habitaciones === 1 ? "cuarto" : "cuartos"}` : null;
  const banos = casa.banos ? textoBanos(casa.banos) : null;
  const datos = [cuartos, banos].filter(Boolean).join(" · ");
  if (datos) lineas.push(`• ${datos}`);
  lineas.push(`• Código: ${casa.codigo}`, "", "¿Te mando fotos o coordinamos una visita?");
  return lineas.join("\n");
}

/** wa.me al número del cliente con el texto ya escrito (si hay), para abrirlo desde el WhatsApp de la corredora. */
export function enlaceWhatsApp(telefono: string, texto = ""): string {
  const e164 = telefonoE164(telefono);
  return `https://wa.me/${e164 ? e164.slice(1) : ""}${texto.trim() ? `?text=${encodeURIComponent(texto.trim())}` : ""}`;
}

/** Lo que queda en la Historia del cliente. */
export const textoHistoria = (casa: Pick<CasaPropuesta, "titulo" | "codigo">) => `Le propuse ${casa.titulo.trim()} (${casa.codigo})`;

// Botones de respuesta que acompañan la propuesta por WhatsApp. El id lo arma el código: `prop:<casa>:<acción>`, sin
// datos personales. Al tocarlo, el servidor vuelve a comprobar que la casa es del corredor y está disponible.

export const PREFIJO_PROPUESTA = "prop:";
export const ACCIONES_PROPUESTA = ["ver", "fotos", "no"] as const;
export type AccionPropuesta = (typeof ACCIONES_PROPUESTA)[number];

const TITULO_BOTON: Record<AccionPropuesta, string> = { ver: "Quiero verla", fotos: "Más fotos", no: "No, gracias" };
const ID_CASA = /^[A-Za-z0-9_-]{1,64}$/;

export function idBotonPropuesta(casaId: string, accion: AccionPropuesta): string {
  return `${PREFIJO_PROPUESTA}${casaId}:${accion}`;
}

/** Los tres botones de una propuesta, en orden (vacío si el id de la casa no sirve para armar un id de botón). */
export function botonesPropuesta(casaId: string): BotonRespuesta[] {
  if (!ID_CASA.test(casaId)) return [];
  return ACCIONES_PROPUESTA.map((a) => ({ id: idBotonPropuesta(casaId, a), titulo: TITULO_BOTON[a] }));
}

/** null si no es un id de botón de propuesta bien formado. */
export function leerIdPropuesta(id: string | null | undefined): { casaId: string; accion: AccionPropuesta } | null {
  if (typeof id !== "string" || id.length > 256 || !id.startsWith(PREFIJO_PROPUESTA)) return null;
  const partes = id.slice(PREFIJO_PROPUESTA.length).split(":");
  if (partes.length !== 2) return null;
  const [casaId, accion] = partes;
  if (!ID_CASA.test(casaId) || !(ACCIONES_PROPUESTA as readonly string[]).includes(accion)) return null;
  return { casaId, accion: accion as AccionPropuesta };
}

const esHttps = (u: unknown): u is string => {
  if (typeof u !== "string") return false;
  try {
    return new URL(u).protocol === "https:";
  } catch {
    return false;
  }
};

/** Las fotos originales (https) en el orden de la ficha; la propuesta manda las primeras `MAX_FOTOS_PROPUESTA`. */
export function fotosOriginalesEnOrden(fotos: unknown): string[] {
  if (!Array.isArray(fotos)) return [];
  return ordenarFotos(fotos as Foto[])
    .map((f) => f.url)
    .filter(esHttps);
}

/** Las originales que la propuesta no mandó (hasta `max`). */
export function fotosQueFaltan(fotos: unknown, max: number): string[] {
  return fotosOriginalesEnOrden(fotos).slice(MAX_FOTOS_PROPUESTA, MAX_FOTOS_PROPUESTA + max);
}
