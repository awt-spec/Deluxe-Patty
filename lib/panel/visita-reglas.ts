import { activa } from "../agenda/estado-visita";
import { conPunto } from "../agenda/formato";
import { mensajeVisita, type QueDecir } from "../agenda/mensaje-visita";
import type { Moneda } from "../crm/dinero";
import { nombreParaSaludar } from "../crm/como-saludar";
import { montoClaro } from "../crm/contable";
import { sinPartirHora } from "../crm/lista-clientes";
import { encaja, NOMBRE_ETAPA, resumenBusca, telefonoBonito, type Busca, type Etapa } from "../crm/perfil";
import { puntajeEncaje, type CasaPropuesta } from "../crm/propuestas";
import type { EstadoCita } from "../datos/tipos";
import { precioEnTexto } from "../propiedades/datos-casa";
import { sePuedeEscribir } from "./chat-reglas";
import { ETIQUETA_ESTADO } from "./formularios";

// Las reglas de las pantallas de una visita (la visita, agendar y mover): a quién y qué casa se puede elegir y en qué orden, qué se le
// va a decir al cliente y qué toca según la hora. Puro: sirve igual en el servidor y en el navegador.

export interface ClienteParaElegir {
  id: string;
  nombre: string | null;
  telefono: string;
  etapa: Etapa;
  busca: Busca;
  /** La casa que le interesa. */
  interes: string | null;
  /** La casa con la que cerró. */
  cerro: string | null;
  /** ¿Tiene chat? Sin él no hay cómo avisarle desde aquí. */
  chat: string | null;
  /** Cuándo escribió por última vez. */
  escribio: string | null;
}

/** Lo que hace falta de un cliente para elegirle casa. */
export type QuienLaVe = Pick<ClienteParaElegir, "busca" | "etapa" | "interes" | "cerro">;

export type CasaParaElegir = CasaPropuesta;

/** Lo que pide `CampoElegir` (app/panel/ui/elegir.tsx). */
export interface Opcion {
  valor: string;
  nombre: string;
  detalle?: string;
  foto?: string | null;
  apagada?: string;
  buscar?: string;
  grupo?: string;
}

export const mayuscula = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);

/** Como se le dice en la pantalla: su nombre o, si no lo ha dado, su teléfono. */
export const comoSeLlama = (c: { nombre: string | null; telefono: string }): string => c.nombre?.trim() || telefonoBonito(c.telefono);

/** Lo mismo para un título: ahí el teléfono no se parte en dos renglones. */
export const enTitulo = (c: { nombre: string | null; telefono: string }): string => (c.nombre?.trim() ? comoSeLlama(c) : comoSeLlama(c).replaceAll(" ", "\u00a0"));

/** "9:35 a. m." y "25 min" se leen de un tirón: tampoco se parten. */
export const sinPartir = (t: string): string => sinPartirHora(t).replace(/(\d) min\b/g, "$1\u00a0min");

/**
 * Cómo se le nombra dentro de una frase: "Le sirven a Laura", "Lo último con doña Cecilia". De una empresa, su nombre completo; sin
 * nombre, su teléfono. Al empezar una frase va con `mayuscula`.
 */
export function primerNombre(c: { nombre: string | null; telefono: string }): string {
  const nombre = nombreParaSaludar(c.nombre) ?? c.nombre?.trim();
  if (!nombre) return telefonoBonito(c.telefono);
  return nombre.length > 24 ? `${nombre.slice(0, 24).trimEnd()}…` : nombre;
}

export const yaTermino = (e: Etapa): boolean => e === "cerrado" || e === "perdido";

// --- Elegir al cliente y la casa ------------------------------------------------------------------

/** Con el teléfono y la etapa a la vista: dos personas pueden llamarse igual. Los que cerraron o se perdieron también se pueden elegir. */
export function opcionesDeCliente(clientes: ClienteParaElegir[]): Opcion[] {
  const opcion = (c: ClienteParaElegir, grupo: string): Opcion => ({
    valor: c.id,
    nombre: comoSeLlama(c),
    detalle: [c.nombre?.trim() ? telefonoBonito(c.telefono) : null, NOMBRE_ETAPA[c.etapa], resumenBusca(c.busca)].filter(Boolean).join(" · "),
    buscar: c.telefono,
    grupo,
  });
  return [
    ...clientes.filter((c) => !yaTermino(c.etapa)).map((c) => opcion(c, "Tus clientes")),
    ...clientes.filter((c) => yaTermino(c.etapa)).map((c) => opcion(c, "Cerraron o se perdieron")),
  ];
}

/** Los últimos que escribieron y siguen buscando: casi siempre la visita es para uno de ellos. */
export function losUltimos(clientes: ClienteParaElegir[], cuantos = 4): ClienteParaElegir[] {
  return clientes
    .filter((c) => c.escribio && !yaTermino(c.etapa))
    .sort((a, b) => Date.parse(b.escribio!) - Date.parse(a.escribio!))
    .slice(0, cuantos);
}

/** Una visita en pie que su cliente ya tiene por delante. `cuando`: "jueves 31 de diciembre, 2:00 p. m." */
export interface VisitaPorDelante {
  id: string;
  cliente: string;
  cuando: string;
  casa: string | null;
}

/** Para no agendarle dos sin querer: "Daniela ya tiene visita el jueves 31 de diciembre, 2:00 p. m., para ver Casa moderna." */
export function yaTieneVisita(quien: string, visitas: Pick<VisitaPorDelante, "cuando" | "casa">[]): string | null {
  const [una] = visitas;
  if (!una) return null;
  const cual = `el ${una.cuando}${una.casa ? `, para ver ${una.casa}` : ""}`;
  return conPunto(visitas.length === 1 ? `${mayuscula(quien)} ya tiene visita ${cual}` : `${mayuscula(quien)} ya tiene ${visitas.length} visitas. La próxima es ${cual}`);
}

const seOfrece = (c: CasaParaElegir) => c.estado === "activa" || c.estado === "reservada";

/** Primero la que le interesa y las que calzan con lo que busca (de la que más a la que menos); luego las demás. */
export function casasPara(cliente: Pick<ClienteParaElegir, "busca" | "interes"> | null, casas: CasaParaElegir[]): { leSirven: CasaParaElegir[]; lasDemas: CasaParaElegir[] } {
  const esSuya = (c: CasaParaElegir) => c.id === cliente?.interes;
  const puntos = (c: CasaParaElegir) => (esSuya(c) ? 100 : 0) + (c.estado === "activa" ? 10 : 0) + puntajeEncaje(cliente?.busca ?? {}, c);
  const leSirven = casas.filter((c) => cliente && seOfrece(c) && (esSuya(c) || encaja(cliente.busca, c))).sort((a, b) => puntos(b) - puntos(a) || Date.parse(b.created_at) - Date.parse(a.created_at));
  const porNombre = (a: CasaParaElegir, b: CasaParaElegir) => Number(b.estado === "activa") - Number(a.estado === "activa") || a.titulo.localeCompare(b.titulo, "es");
  return { leSirven, lasDemas: casas.filter((c) => !leSirven.includes(c)).sort(porNombre) };
}

export function opcionesDeCasa(cliente: (Pick<ClienteParaElegir, "busca" | "interes"> & { nombre: string }) | null, casas: CasaParaElegir[]): Opcion[] {
  const { leSirven, lasDemas } = casasPara(cliente, casas);
  const opcion = (c: CasaParaElegir, grupo: string | undefined): Opcion => ({
    valor: c.id,
    nombre: c.titulo,
    detalle: [c.estado === "activa" ? null : ETIQUETA_ESTADO[c.estado as keyof typeof ETIQUETA_ESTADO], c.zona ?? c.canton, c.precio ? precioEnTexto(Number(c.precio), c.moneda, c.operacion) : null, c.codigo].filter(Boolean).join(" · "),
    foto: c.foto,
    buscar: `${c.codigo} ${c.zona ?? ""} ${c.canton ?? ""}`,
    grupo,
  });
  return [...leSirven.map((c) => opcion(c, `Le sirven a ${cliente!.nombre}`)), ...lasDemas.map((c) => opcion(c, leSirven.length ? "Las demás" : undefined))];
}

/**
 * Lo que hay que saber antes de llevar a alguien a una casa que no está disponible. null si lo está. A quien la está negociando o ya
 * cerró con ella no se le dice que hay otro interesado: casi siempre la reserva o la venta son suyas.
 */
export function avisoDeCasa(casa: { id: string; estado: string }, cliente: (Pick<QuienLaVe, "etapa" | "interes" | "cerro"> & { nombre: string }) | null): { texto: string; tono: "azul" | "ambar" | "rojo" } | null {
  const cerro = cliente?.cerro === casa.id;
  const suTrato = cerro ? "ya cerró con ella" : cliente?.etapa === "negociando" && cliente.interes === casa.id ? "la está negociando" : null;
  switch (casa.estado) {
    case "reservada":
      return suTrato
        ? { tono: "azul", texto: `Esta casa está reservada y ${cliente!.nombre} ${suTrato}.` }
        : { tono: "ambar", texto: "Esta casa está reservada. Puedes enseñarla igual: dile que ya hay alguien interesado." };
    case "inactiva":
      return { tono: "rojo", texto: "Esta casa está pausada: no se la estás ofreciendo a nadie." };
    case "vendida":
      return cerro ? { tono: "azul", texto: `${mayuscula(cliente!.nombre)} ya la compró.` } : { tono: "rojo", texto: "Esta casa ya se vendió." };
    case "alquilada":
      return cerro ? { tono: "azul", texto: `${mayuscula(cliente!.nombre)} ya la alquiló.` } : { tono: "rojo", texto: "Esta casa ya se alquiló." };
    default:
      return null;
  }
}

// --- Avisarle al cliente --------------------------------------------------------------------------

export type ComoAvisar =
  /** Le llega por su chat. */
  | { puede: true }
  /** Desde aquí no se puede: por qué, con palabras. */
  | { puede: false; porque: string };

/** Lo mismo que va a pasar al guardar (lib/panel/visitas.ts): sin chat, o pasadas 24 horas de su último mensaje, no sale. */
export function comoAvisar(c: { nombre: string; chat: string | null; escribio: string | null } | null, ahora: Date): ComoAvisar {
  if (!c) return { puede: false, porque: "Todavía no tiene chat de WhatsApp por aquí." };
  if (!c.chat || !c.escribio) return { puede: false, porque: `${mayuscula(c.nombre)} no te ha escrito por aquí, y WhatsApp no deja escribirle primero.` };
  if (!sePuedeEscribir(c.escribio, ahora)) return { puede: false, porque: `${mayuscula(c.nombre)} te escribió hace más de un día, y WhatsApp ya no deja escribirle desde aquí.` };
  return { puede: true };
}

/** Lo que se le diría al cliente de una visita, y si desde aquí le llega: lo que enseñan las ventanas de confirmarla y de cancelarla. */
export interface Avisarle {
  /** El texto tal cual. */
  mensaje: string;
  como: ComoAvisar;
  telefono: string;
  /** "Laura", para las frases. */
  quien: string;
}

export function avisarleDe(
  que: QueDecir,
  v: { inicio: string; cliente: { nombre: string | null; telefono: string }; casa: { titulo: string } | null; chat: string | null; escribio: string | null },
  corredor: { zona_horaria: string; nombre_contacto: string },
  ahora: Date,
): Avisarle {
  const quien = primerNombre(v.cliente);
  return {
    mensaje: mensajeVisita(que, { inicio: new Date(v.inicio), casa: v.casa?.titulo ?? null, zona: corredor.zona_horaria, quien: corredor.nombre_contacto }),
    como: comoAvisar({ nombre: quien, chat: v.chat, escribio: v.escribio }, ahora),
    telefono: v.cliente.telefono,
    quien,
  };
}

/** Qué dice el mensaje al agendar o al mover. */
export const queDecir = (mueve: boolean, yaDijoQueSi: boolean): QueDecir => (mueve ? "mover" : yaDijoQueSi ? "agendar_confirmada" : "proponer");

/** Lo que dice el botón de guardar: con una duda a la vista, «igual»; si al cliente le llega un mensaje, también. `corto`: en la barra del teléfono. */
export const textoDeGuardar = (verbo: "Agendar" | "Moverla", { conDudas, leAviso, corto = false }: { conDudas: boolean; leAviso: boolean; corto?: boolean }): string =>
  `${verbo}${conDudas ? " igual" : ""}${leAviso ? ` y ${corto ? "avisar" : "avisarle"}` : ""}`;

// --- La visita ------------------------------------------------------------------------------------

/** Lo que toca hacer con ella, según su estado y la hora. */
export type Momento =
  /** Está por venir y el cliente no ha dicho que sí. */
  | "confirmar"
  /** Está por venir y ya dijo que sí. */
  | "ir"
  /** Ya empezó y nadie dijo cómo salió. */
  | "anotar"
  /** Se canceló y todavía no llega su hora. */
  | "cancelada"
  /** Ya tiene resultado. */
  | "lista";

export function momentoDe(v: { inicio: string; estado: EstadoCita }, ahora: Date): Momento {
  const empezo = Date.parse(v.inicio) <= ahora.getTime();
  if (activa(v.estado)) return empezo ? "anotar" : v.estado === "agendada" ? "confirmar" : "ir";
  return v.estado === "cancelada" && !empezo ? "cancelada" : "lista";
}

/** El precio de la casa contra lo que puede pagar. null si falta algo o están en monedas distintas (nunca se convierten). */
export function contraSuPresupuesto(busca: Busca, casa: { precio: number | null; moneda: string; operacion: string } | null): { texto: string; alcanza: boolean } | null {
  if (!busca.presupuesto_max || !casa?.precio || casa.moneda !== (busca.moneda ?? "USD") || (busca.operacion && busca.operacion !== casa.operacion)) return null;
  const falta = Number(casa.precio) - busca.presupuesto_max;
  return falta > 0 ? { texto: `Esta casa se pasa ${montoClaro(falta, casa.moneda as Moneda)}`, alcanza: false } : { texto: "Esta casa entra en su presupuesto", alcanza: true };
}
