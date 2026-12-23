import { precio, textoBanos } from "../formato";
import { telefonoE164 } from "../whatsapp/telefono";
import { ordenarFotos } from "../panel/formularios";
import type { Foto } from "../datos/tipos";
import type { BotonRespuesta } from "../whatsapp/interactivo";
import { nombreParaSaludar } from "./como-saludar";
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
  /** Lo que pidió y la casa cumple, en palabras: "Busca en Escazú", "Entra en su presupuesto". */
  porque: string[];
  ventana: Ventana;
}

/** Una casa y todos los clientes a los que les sirve. */
export interface PropuestasDeCasa {
  casa: CasaPropuesta;
  clientes: Omit<Propuesta, "casa">[];
}

/** Lo que ya pasó entre un cliente y una casa: le interesa (o preguntó por ella), la visitó o la tiene agendada, ya se la mandaron, o dijo que no. */
export type YaConoce = "interes" | "visita" | "propuesta" | "no";

/** Una casa para mandarle a un cliente desde su chat. */
export interface CasaParaMandar {
  casa: CasaPropuesta;
  /** El mensaje ya escrito con los datos de la ficha. */
  mensaje: string;
  /** Cuántas fotos salen con el mensaje. */
  fotos: number;
  porque: string[];
  leSirve: boolean;
  ya: YaConoce | null;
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

/** Por qué le sirve la casa, con lo que él pidió. Lo que la ficha no trae, o está en otra moneda, no se afirma. */
export function porQueEncaja(b: Busca, c: Pick<CasaPropuesta, "precio" | "moneda" | "zona" | "canton" | "habitaciones">): string[] {
  const razones: string[] = [];
  const donde = `${c.zona ?? ""} ${c.canton ?? ""}`.toLowerCase();
  const zona = b.zonas?.find((z) => donde.includes(z.toLowerCase()));
  if (zona) razones.push(`Busca en ${zona}`);
  if (b.presupuesto_max && c.precio !== null && c.moneda === (b.moneda ?? "USD")) {
    // `encaja` deja pasar un 10 % de más: que ella lo sepa antes de mandarla.
    const deMas = Math.ceil(((c.precio - b.presupuesto_max) * 100) / b.presupuesto_max);
    razones.push(deMas > 0 ? `Se pasa ${deMas} % de su presupuesto` : "Entra en su presupuesto");
  }
  if (b.habitaciones && c.habitaciones !== null && c.habitaciones >= b.habitaciones) {
    const uno = b.habitaciones === 1;
    if (c.habitaciones > b.habitaciones) razones.push(`Pide ${b.habitaciones} ${uno ? "cuarto" : "cuartos"} y tiene ${c.habitaciones}`);
    else razones.push(uno ? "Tiene el cuarto que pide" : `Tiene los ${b.habitaciones} cuartos que pide`);
  }
  if (razones.length > 0) return razones;
  const para = b.operacion === "alquiler" ? "alquilar" : b.operacion === "venta" ? "comprar" : null;
  if (b.tipo) return [`Busca ${b.tipo.toLowerCase()}${para ? ` para ${para}` : ""}`];
  return para ? [`Quiere ${para}`] : [];
}

/**
 * Las casas que el cliente ya conoce: la que le interesa, por las que ofreció, las que visitó o tiene agendadas —también si se canceló— y
 * la del anuncio por el que escribió. Decirle «acaba de entrar una casa» de una de esas suena a que nadie se acuerda de él.
 * `ofertas`: las de su Historia, que solo guarda el título («Oferta de $280.000,00 por Casa moderna»); se busca entre `casas`.
 */
export function casasQueConoce(
  c: { propiedad_interes_id: string | null; citas: { propiedad_id: string | null }[]; anuncio: { propiedad_id: string } | null; ofertas?: string[] },
  casas: Pick<CasaPropuesta, "id" | "titulo">[] = [],
) {
  const conoce = new Map<string, "interes" | "visita">();
  for (const { id, titulo } of casas) if (c.ofertas?.some((o) => o.endsWith(` por ${titulo.trim()}`))) conoce.set(id, "interes");
  if (c.anuncio) conoce.set(c.anuncio.propiedad_id, "interes");
  for (const { propiedad_id } of c.citas) if (propiedad_id) conoce.set(propiedad_id, "visita");
  if (c.propiedad_interes_id) conoce.set(c.propiedad_interes_id, "interes");
  return conoce;
}

/** Por cuál chat se le escribe: el abierto o, si todos están archivados, el último en que escribió. */
export function chatParaEscribir<T extends { estado: string; ultimo_mensaje_cliente_at: string | null }>(chats: T[]): T | null {
  const cuando = (c: T) => Date.parse(c.ultimo_mensaje_cliente_at ?? "") || 0;
  return chats.find((c) => c.estado !== "cerrada") ?? [...chats].sort((a, b) => cuando(b) - cuando(a))[0] ?? null;
}

const VENTANA_MS = 24 * 60 * 60_000;

export function ventanaDelCliente(ultimo: string | null, ahora: Date): Ventana {
  if (!ultimo) return { abierta: false, razon: "Este cliente no te ha escrito por la asistente: WhatsApp no deja escribirle primero desde aquí. Ábrelo en tu WhatsApp." };
  if (ahora.getTime() - new Date(ultimo).getTime() < VENTANA_MS) return { abierta: true, razon: null };
  return { abierta: false, razon: "Te escribió hace más de un día: WhatsApp no deja escribirle primero desde aquí. Ábrelo en tu WhatsApp." };
}

const esNueva = (c: Pick<CasaPropuesta, "created_at">, ahora: Date) => Date.parse(c.created_at) >= ahora.getTime() - DIAS_CASA_NUEVA * DIA;

/**
 * Las propuestas del momento: casas activas de los últimos 14 días × clientes con algo que buscan al que la casa encaja,
 * sin los pares ya propuestos o descartados. Las casas más nuevas primero y, dentro de cada una, el mejor encaje.
 */
export function armarPropuestas(entrada: {
  casas: CasaPropuesta[];
  clientes: ClientePropuesta[];
  /** Pares "contacto:casa" que no hay que proponer: ya se le propuso, se descartó o ya la conoce (`paresResueltos`, `casasQueConoce`). */
  resueltos: Set<string>;
  ahora: Date;
  limite?: number;
}): Propuesta[] {
  const { ahora, resueltos } = entrada;
  const casas = entrada.casas
    .filter((c) => c.estado === "activa" && esNueva(c, ahora))
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  const clientes = entrada.clientes.filter((c) => c.etapa !== "cerrado" && c.etapa !== "perdido" && c.busca && !buscaVacia(c.busca));
  const lista: Propuesta[] = [];
  for (const casa of casas) {
    const fila: Propuesta[] = [];
    for (const cliente of clientes) {
      if (resueltos.has(parPropuesta(cliente.id, casa.id))) continue;
      if (!cliente.busca || !encaja(cliente.busca, casa)) continue;
      fila.push({
        casa,
        cliente,
        puntaje: puntajeEncaje(cliente.busca, casa),
        porque: porQueEncaja(cliente.busca, casa),
        ventana: ventanaDelCliente(cliente.ultimo_mensaje_cliente_at, ahora),
      });
    }
    fila.sort((a, b) => b.puntaje - a.puntaje || (a.cliente.nombre ?? "").localeCompare(b.cliente.nombre ?? "", "es"));
    lista.push(...fila);
  }
  return lista.slice(0, entrada.limite ?? MAX_PROPUESTAS);
}

/** Las mismas propuestas, cada casa una sola vez con todos los clientes a los que les sirve, en el orden en que vienen. */
export function propuestasPorCasa(propuestas: Propuesta[]): PropuestasDeCasa[] {
  const grupos = new Map<string, PropuestasDeCasa>();
  for (const { casa, ...cliente } of propuestas) {
    const grupo = grupos.get(casa.id) ?? { casa, clientes: [] };
    grupo.clientes.push(cliente);
    grupos.set(casa.id, grupo);
  }
  return [...grupos.values()];
}

/** Las casas para mandarle a un cliente desde su chat: primero las que le sirven y todavía no conoce, y al final las que no pidió. */
export function casasParaCliente(entrada: {
  /** Casas activas; `fotos`: cuántas originales tiene. */
  casas: (CasaPropuesta & { fotos: number })[];
  cliente: ClientePropuesta;
  /** De `casasQueConoce`. */
  conoce: ReadonlyMap<string, YaConoce>;
  /** Pares "contacto:casa" ya propuestos y descartados. */
  hechas: ReadonlySet<string>;
  descartadas: ReadonlySet<string>;
  corredor: { nombre_contacto?: string | null };
  ahora: Date;
}): CasaParaMandar[] {
  const { cliente, ahora } = entrada;
  const busca = cliente.busca ?? {};
  const yaHablan = ventanaDelCliente(cliente.ultimo_mensaje_cliente_at, ahora).abierta;
  const lista = entrada.casas.map(({ fotos, ...casa }) => {
    const leSirve = encaja(busca, casa);
    const par = parPropuesta(cliente.id, casa.id);
    const ya = entrada.conoce.get(casa.id) ?? (entrada.descartadas.has(par) ? "no" : entrada.hechas.has(par) ? "propuesta" : null);
    return {
      casa,
      mensaje: mensajePropuesta(cliente, casa, entrada.corredor, { yaHablan, entro: esNueva(casa, ahora), calza: leSirve, conocida: ya !== null }),
      fotos: Math.min(fotos, MAX_FOTOS_PROPUESTA),
      porque: leSirve ? porQueEncaja(busca, casa) : [],
      leSirve,
      ya,
    };
  });
  const grupo = (x: CasaParaMandar) => (!x.leSirve ? 2 : x.ya ? 1 : 0);
  return lista.sort((a, b) => grupo(a) - grupo(b) || puntajeEncaje(busca, b.casa) - puntajeEncaje(busca, a.casa) || Date.parse(b.casa.created_at) - Date.parse(a.casa.created_at));
}

/** Cómo presentarle la casa, para no decirle algo que no es. */
export interface ComoVa {
  /** Escribió hoy: se le sigue la conversación, sin presentarse otra vez. */
  yaHablan?: boolean;
  /** Entró hace poco. */
  entro?: boolean;
  /** Calza con lo que él pidió. */
  calza?: boolean;
  /** Ya preguntó por ella, la vio o se la mandaron. */
  conocida?: boolean;
}

/**
 * El texto de WhatsApp para proponerle la casa. Solo con la ficha: nombre, título, zona, operación, precio con su moneda,
 * cuartos y baños si los hay, y el código. La corredora lo puede cambiar antes de mandarlo.
 */
export function mensajePropuesta(
  cliente: Pick<ClientePropuesta, "nombre">,
  casa: Pick<CasaPropuesta, "titulo" | "codigo" | "operacion" | "precio" | "moneda" | "zona" | "habitaciones" | "banos"> & { tipo?: string },
  corredor: { nombre_contacto?: string | null },
  { yaHablan = false, entro = true, calza = true, conocida = false }: ComoVa = {},
): string {
  const suNombre = nombreParaSaludar(cliente.nombre);
  const yo = nombreParaSaludar(corredor.nombre_contacto);
  const hola = `Hola${suNombre ? ` ${suNombre}` : ""}`;
  // Un lote o un local no es "una casa".
  const cosa = !casa.tipo || casa.tipo === "casa" ? "casa" : "propiedad";
  const entrada = conocida
    ? `te paso los datos de esta ${cosa}:`
    : `${entro ? "acaba de entrar" : "te comparto"} una ${cosa} que creo que te puede gustar${calza ? ", por lo que me contaste que buscas" : ""}:`;
  const lineas = yaHablan ? [`${hola}, ${entrada}`] : [`${hola}${yo ? `, te escribe ${yo}` : ""}.`, entrada[0]!.toUpperCase() + entrada.slice(1)];
  lineas.push("", casa.titulo.trim());
  if (casa.zona?.trim()) lineas.push(`• Zona: ${casa.zona.trim()}`);
  if (casa.precio !== null && casa.precio > 0) lineas.push(`• ${casa.operacion === "alquiler" ? "Alquiler" : "Venta"}: ${precio(casa.precio, casa.moneda)}`);
  const cuartos = casa.habitaciones ? `${casa.habitaciones} ${casa.habitaciones === 1 ? "cuarto" : "cuartos"}` : null;
  const banos = casa.banos ? textoBanos(casa.banos) : null;
  const datos = [cuartos, banos].filter(Boolean).join(" · ");
  if (datos) lineas.push(`• ${datos}`);
  // Sirve con las fotos (desde el panel) y sin ellas (con «Abrir WhatsApp»).
  lineas.push(`• Código: ${casa.codigo}`, "", "¿Qué te parece? Si te gusta, coordinamos una visita.");
  return lineas.join("\n");
}

/** wa.me al número del cliente con el texto ya escrito (si hay), para abrirlo desde el WhatsApp de la corredora. */
export function enlaceWhatsApp(telefono: string, texto = ""): string {
  const e164 = telefonoE164(telefono);
  return `https://wa.me/${e164 ? e164.slice(1) : ""}${texto.trim() ? `?text=${encodeURIComponent(texto.trim())}` : ""}`;
}

export const PREFIJO_HISTORIA = "Le propuse ";
/** Lo que queda en la Historia del cliente. */
export const textoHistoria = (casa: Pick<CasaPropuesta, "titulo" | "codigo">) => `${PREFIJO_HISTORIA}${casa.titulo.trim()} (${casa.codigo})`;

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
