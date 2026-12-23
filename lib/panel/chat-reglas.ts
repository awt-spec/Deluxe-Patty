import { conPunto, etiquetaHorario, horaCorta } from "../agenda/formato";
import { diasEntreFechas, fechaIso, fechaLocal } from "../agenda/tiempo";
import { nombreParaSaludar } from "../crm/como-saludar";
import { telefonoBonito } from "../crm/perfil";
import type { AccionPendiente } from "../datos/tipos";
import { leerContenidoAdjunto, leerMedioCliente, leerNotaDeVoz } from "./adjuntos-chat";
import { paraBuscar } from "./formato-panel";

// Las reglas de un chat con un cliente: qué trae cada mensaje, si le llegó, quién le contesta de verdad, hasta cuándo se le puede
// escribir y qué pasa al mandar la respuesta que propone la asistente. Puro: de la base se lee en `chat.ts`, `bandeja.ts` y
// `pendientes.ts`, y todas las pantallas dicen lo mismo.

export type Autor = "cliente" | "asistente" | "corredor" | "sistema";
export type Entrega = "enviado" | "entregado" | "leido" | "fallido";
export type EstadoBorrador = "pendiente" | "aprobado" | "corregido" | "descartado";

export interface FilaMensaje {
  id: string;
  direccion: "entrante" | "saliente";
  autor: Autor;
  tipo: string;
  contenido: string | null;
  created_at: string;
  estado_borrador?: EstadoBorrador | null;
  estado_entrega: Entrega | null;
}

const DIA = 24 * 60 * 60_000;

// ---------- Qué trae el mensaje ----------

/** Lo de adentro de una burbuja, ya separado: la pantalla no tiene que entender direcciones ni marcas del código. */
export type Cuerpo =
  | { tipo: "texto"; texto: string }
  /** `texto`: lo que se dijo, ya escrito. null en las que manda el corredor y en las que no se pudieron oír. */
  | { tipo: "voz"; texto: string | null; duracion: string | null }
  /** `url` solo en las que mandó el corredor: la del cliente se ve en su WhatsApp. `visto`: lo que la asistente vio en ella. */
  | { tipo: "foto" | "pdf"; url: string | null; nombre: string | null; pie: string | null; visto: string | null }
  | { tipo: "otro"; nombre: string };

const NOMBRE_TIPO: Record<string, string> = { imagen: "Foto", audio: "Nota de voz", documento: "Documento", ubicacion: "Ubicación", plantilla: "Mensaje de aviso" };

export function cuerpoDe(m: Pick<FilaMensaje, "tipo" | "direccion" | "contenido">): Cuerpo {
  const contenido = m.contenido?.trim() ?? "";
  if (m.tipo === "audio") {
    const duracion = m.direccion === "saliente" ? (/\((\d+:\d{2})\)/.exec(contenido)?.[1] ?? null) : null;
    return { tipo: "voz", texto: m.direccion === "entrante" ? leerNotaDeVoz(contenido) || null : null, duracion };
  }
  if (m.tipo === "imagen" || m.tipo === "documento") {
    const tipo = m.tipo === "imagen" ? "foto" : "pdf";
    if (m.direccion === "entrante") return { tipo, url: null, nombre: null, ...leerMedioCliente(contenido) };
    const a = leerContenidoAdjunto(contenido);
    // Sin dirección propia no hay qué abrir: lo que diga se muestra como pie, nunca como enlace.
    return { tipo, url: a?.url ?? null, nombre: a && tipo === "pdf" ? a.nombre : null, pie: a ? a.leyenda : contenido || null, visto: null };
  }
  return contenido ? { tipo: "texto", texto: contenido } : { tipo: "otro", nombre: NOMBRE_TIPO[m.tipo] ?? "Archivo" };
}

/** Una sola línea, sin saltos ni los asteriscos de WhatsApp. */
export function enUnaLinea(texto: string): string {
  return (
    texto
      // Como WhatsApp: el signo va pegado a la palabra ("*Casa*"); en "2 * 3 * 4" se queda.
      .replace(/(^|[\s(¿¡"«])([*_~])(\S(?:[^*_~\n]*\S)?)\2(?=$|[\s.,;:!?)»"])/gm, "$1$3")
      .replace(/\s+/g, " ")
      .trim()
  );
}

/** Lo mismo que se ve en la burbuja, en una línea: "Foto: la cocina", "PDF: Ficha Casa moderna", "Nota de voz: ¿a qué hora?". */
export function resumenCuerpo(c: Cuerpo): string {
  if (c.tipo === "texto") return enUnaLinea(c.texto);
  if (c.tipo === "otro") return c.nombre;
  if (c.tipo === "voz") return c.texto ? `Nota de voz: ${enUnaLinea(c.texto)}` : `Nota de voz${c.duracion ? ` (${c.duracion})` : ""}`;
  const que = c.tipo === "foto" ? "Foto" : c.url ? "PDF" : "Documento";
  const detalle = c.pie ?? c.nombre?.replace(/\.pdf$/i, "") ?? c.visto;
  return detalle ? `${que}: ${enUnaLinea(detalle)}` : que;
}

/** Cómo va de camino. null en lo que no se mandó (la propuesta sin aprobar o descartada) y en lo que escribió el cliente. */
export function entregaDe(m: Pick<FilaMensaje, "direccion" | "estado_borrador" | "estado_entrega">): Entrega | null {
  if (m.direccion !== "saliente" || m.estado_borrador === "pendiente" || m.estado_borrador === "descartado") return null;
  return m.estado_entrega;
}

// ---------- Quién espera ----------

type MensajeContado = Pick<FilaMensaje, "direccion" | "tipo" | "contenido" | "estado_borrador" | "estado_entrega" | "created_at">;

const salio = (m: MensajeContado) => m.direccion === "saliente" && m.estado_borrador !== "pendiente" && m.estado_borrador !== "descartado" && m.estado_entrega !== "fallido";
/** Se le contestó de verdad: ni una propuesta que no salió, ni algo que no le llegó, ni un recordatorio automático de su visita. */
const esRespuesta = (m: MensajeContado) => salio(m) && m.tipo !== "plantilla";

/** Lo que anota el corredor cuando le contestó por fuera: lo llamó, le escribió o tocó «Ya lo atendí» (que se guarda como "otro"). */
export const fueAtendido = (a: { tipo: string; autor: string }): boolean => a.autor === "corredor" && (a.tipo === "llamada" || a.tipo === "mensaje" || a.tipo === "otro");

/** Lo que se dice para cerrar, sin tildes. Con una sola palabra que no esté aquí, el mensaje espera respuesta. */
const CIERRES = [
  "(?:muchas |muchisimas |mil )?gracias(?: por (?:todo|(?:su|tu) (?:ayuda|tiempo|atencion|respuesta)|la (?:ayuda|atencion|respuesta|informacion|info)))?",
  "ok|okay|okey|oki|okis|listo|lista|perfecto|excelente|genial|buenisimo|super|dale|vale|claro|entendido|de acuerdo|igualmente|(?:esta|muy|todo) bien",
  "nos vemos(?: (?:luego|pronto|manana))?|hasta (?:luego|pronto|manana)",
  "(?:que )?(?:tenga|tengas|tengan|pase|pases|pasen) (?:un |una )?(?:muy )?(?:buen|buena|feliz|lindo|linda|bonito|bonita|excelente) (?:dia|tarde|noche|semana|fin de semana)",
  "feliz (?:dia|tarde|noche|semana|fin de semana)|saludos|bendiciones|(?:que )?dios (?:la|lo|le|te) bendiga",
  "con (?:mucho )?gusto|pura vida|muy amable|a (?:usted|ustedes|ti|vos)",
  "thanks|thank you(?: (?:so|very) much)?|perfect|great",
].join("|");
/** Acompañan a un cierre; solas son un saludo, que es como empieza una pregunta. */
const ACOMPANAN = "y|muy|bien|bueno|buen dia|buenos dias|buenas|tardes|noches|don|dona|senor|senora";
const SOLO_CORTESIA = new RegExp(`^(?: (?:${CIERRES}|${ACOMPANAN}))+$`);
const TRAE_CIERRE = new RegExp(` (?:${CIERRES})(?= |$)`);
const EMOJI_DE_CIERRE = /[👍👌🙏🙌🤝👏💪😊🙂😀😃😄😁😉🤗🥰😍😘☺❤💕💙💚💛🧡💜🤍🫶✅✨🎉🌷🌹🌸]|(?<=^|\s)[:;]-?[)D](?=\s|$)/gu;

/** Sin tildes ni letras repetidas: "Graciasss" y "okk" también cuentan. */
const palabrasDe = (t: string) => paraBuscar(t).replace(/(\p{L})\1+/gu, "$1").split(" ");

/** "Ok, muchas gracias 🙏", "Listo, nos vemos": el cliente cierra y no pide nada. `nombres`: los del corredor y su asistente. */
function esCortesia(m: MensajeContado, nombres: Set<string>): boolean {
  if (m.tipo !== "texto" || !m.contenido || m.contenido.length > 160) return false;
  const limpio = m.contenido
    .replace(/[\u{1F3FB}-\u{1F3FF}\uFE0F\u200D]/gu, "")
    .replace(EMOJI_DE_CIERRE, " ok ")
    .replace(/👋|[.,;:!¡…"()*_~-]/gu, " ");
  const dicho = ` ${palabrasDe(limpio).filter((p) => !nombres.has(p)).join(" ")}`;
  return SOLO_CORTESIA.test(dicho) && TRAE_CIERRE.test(dicho);
}

const PIDE_SIN_SIGNOS = /\b(?:me (?:avisa|confirma|dice|cuenta)s?|(?:avise|avisa|confirme|confirma|cuente|cuenta|diga|di)(?:me|nos)|si (?:(?:gusta|quiere|desea|prefiere)s?|(?:le|te|les) (?:sirve|parece|interesa|gusta|queda)))\b/;
/** "Cualquier cosa me avisa": se dice para despedirse, no espera una respuesta. */
const DESPEDIDA = /\b(?:cualquier|algo (?:mas|distinto)|si (?:necesita|ocupa|tiene)s?)\b/;

/** Lo que se le dijo era una pregunta: entonces "Perfecto" es la respuesta. En una nota de voz no se sabe. */
function pideRespuesta(m: MensajeContado): boolean {
  if (m.tipo === "audio") return true;
  const texto = (m.contenido ?? "").replace(/https?:\/\/\S+/g, " ");
  return /[¿?]/.test(texto) || texto.split(/[.!\n]+/).some((frase) => PIDE_SIN_SIGNOS.test(paraBuscar(frase)) && !DESPEDIDA.test(paraBuscar(frase)));
}

/**
 * Los mensajes del cliente que nadie ha contestado: cuántos son y desde cuándo espera. `mensajes` va del más nuevo al más viejo.
 * `atendido`: la última vez que se le contestó por fuera (`fueAtendido`); lo de antes ya no cuenta. Despedirse o dar las gracias no es
 * esperar, salvo que conteste una pregunta (`nombres`: a quién le agradece, el corredor y su asistente). En la duda, espera.
 */
export function sinContestarDe(mensajes: MensajeContado[], atendido: string | null = null, nombres: (string | null | undefined)[] = []): { cuantos: number; desde: string } | null {
  const yaAtendido = (m: MensajeContado) => atendido !== null && Date.parse(m.created_at) <= Date.parse(atendido);
  const corte = mensajes.findIndex((m) => esRespuesta(m) || (m.direccion === "entrante" && yaAtendido(m)));
  const suyos = (corte < 0 ? mensajes : mensajes.slice(0, corte)).filter((m) => m.direccion === "entrante");
  const propios = new Set(nombres.flatMap((n) => palabrasDe(n ?? "").filter((p) => p.length > 2)));
  // Del más viejo al más nuevo: se saltan los que solo cierran lo que se le dijo justo antes.
  while (suyos.length > 0) {
    const m = suyos.at(-1)!;
    const antes = mensajes.slice(mensajes.indexOf(m) + 1);
    const otro = antes.findIndex((x) => x.direccion === "entrante");
    const leDijeron = (otro < 0 ? antes : antes.slice(0, otro)).filter((x) => salio(x) && !yaAtendido(x));
    const hayQueAgradecer = leDijeron.length > 0 || atendido !== null || otro >= 0;
    if (!hayQueAgradecer || leDijeron.some(pideRespuesta) || !esCortesia(m, propios)) break;
    suyos.pop();
  }
  return suyos.length > 0 ? { cuantos: suyos.length, desde: suyos.at(-1)!.created_at } : null;
}

// ---------- El reloj de WhatsApp ----------

export interface VentanaChat {
  abierta: boolean;
  /** Hasta cuándo se le puede escribir por aquí; null si nunca ha escrito. */
  hasta: string | null;
  /** Lo mismo, para mostrar. */
  dice: string;
}

/** WhatsApp deja escribirle con texto libre hasta 24 horas después de su último mensaje. */
export const sePuedeEscribir = (ultimoDelCliente: string | null, ahora: Date): boolean => !!ultimoDelCliente && ahora.getTime() - Date.parse(ultimoDelCliente) < DIA;

export function ventanaDe(ultimoDelCliente: string | null, ahora: Date, zona: string): VentanaChat {
  if (!ultimoDelCliente) {
    return { abierta: false, hasta: null, dice: "Todavía no te ha escrito por aquí y WhatsApp no deja escribirle primero. Escríbele desde tu WhatsApp." };
  }
  const fin = new Date(Date.parse(ultimoDelCliente) + DIA);
  if (!sePuedeEscribir(ultimoDelCliente, ahora)) {
    return { abierta: false, hasta: fin.toISOString(), dice: "Te escribió hace más de un día y WhatsApp ya no deja contestarle desde aquí. Escríbele desde tu WhatsApp." };
  }
  const manana = diasEntreFechas(fechaIso(fechaLocal(ahora, zona)), fechaIso(fechaLocal(fin, zona))) > 0;
  const hora = horaCorta(fin, zona);
  return { abierta: true, hasta: fin.toISOString(), dice: `Le puedes escribir por aquí hasta ${manana ? "mañana a " : ""}${hora.startsWith("1:") ? "la" : "las"} ${hora}` };
}

// ---------- Quién contesta ----------

/**
 * "cerrado": archivado. "hablar": pidió hablar con el corredor y la asistente se hizo a un lado. "tu": lo lleva el corredor. "sola": la
 * asistente contesta sin preguntar. "propone": la asistente escribe la respuesta y el corredor la manda.
 */
export type QuienContesta = "cerrado" | "hablar" | "tu" | "sola" | "propone";

export function quienContesta(
  c: { estado: string; control: string; abierta: boolean },
  corredor: { respuesta_automatica?: boolean | null; nombre_asistente?: string | null },
): { valor: QuienContesta; dice: string } {
  const ella = corredor.nombre_asistente ?? "Patty";
  if (c.estado === "cerrada") return { valor: "cerrado", dice: "Este chat está archivado: nadie le contesta por aquí." };
  if (c.estado === "escalada") return { valor: "hablar", dice: `Quiere hablar contigo. ${ella} no le contesta hasta que lo atiendas.` };
  if (c.control === "corredor") return { valor: "tu", dice: `Le contestas tú. ${ella} no se mete en este chat.` };
  // Pasadas las 24 horas nadie le escribe por aquí hasta que él vuelva: decir "le está contestando" no es cierto.
  const cuando = c.abierta ? "" : " cuando vuelva a escribir";
  return corredor.respuesta_automatica
    ? { valor: "sola", dice: `${ella} le contesta sola${cuando}.` }
    : { valor: "propone", dice: `${ella} te propone qué decirle${cuando} y tú lo mandas.` };
}

// ---------- Qué hace la respuesta propuesta ----------

/** De qué visita y de qué casa habla la acción, para decirlo con nombre. Lo que no se sabe se omite. */
export interface ContextoAccion {
  zona: string;
  /** La casa de la visita que se agenda, o la de la cita que se mueve, cancela o confirma. */
  casa?: string | null;
  /** Cuándo es la cita que ya existe (la que se mueve, cancela o confirma). */
  cita?: string | null;
}

/** ¿Toca una visita que todavía se puede hacer? La que se iba a agendar a una hora que ya pasó no cuenta. */
export const tocaVisita = (a: AccionPendiente | null | undefined, ahora: Date): a is AccionPendiente =>
  !!a && (a.tipo !== "crear_cita" || Date.parse(a.inicio) > ahora.getTime());

/** `hace`: lo que pasa al mandarla. `paso`: lo mismo, ya mandada. `siNo`: cómo queda la visita si no sale. `noPaso`: lo mismo, ya descartada. */
function loQueHace(a: AccionPendiente, { zona, casa, cita }: ContextoAccion): { hace: string; paso: string; siNo: string; noPaso: string } {
  const donde = casa ? ` a ${casa}` : "";
  const del = cita ? ` del ${etiquetaHorario(new Date(cita), zona)}` : "";
  if (a.tipo === "crear_cita") {
    const cuando = etiquetaHorario(new Date(a.inicio), zona);
    return a.reemplaza_cita_id
      ? {
          hace: `mueve su visita${donde}${del} al ${cuando}`,
          paso: `Su visita${donde} pasó al ${cuando}`,
          siNo: "su visita queda a la hora que estaba",
          noPaso: `su visita no se movió al ${cuando}`,
        }
      : {
          hace: `agenda su visita${donde} el ${cuando}`,
          paso: `Quedó agendada su visita${donde} el ${cuando}`,
          siNo: "esa visita no se agenda",
          noPaso: `la visita${donde} del ${cuando} no quedó agendada`,
        };
  }
  const suya = `su visita${donde}${del}`;
  return a.tipo === "cancelar_cita"
    ? { hace: `cancela ${suya}`, paso: `Quedó cancelada ${suya}`, siNo: "su visita sigue en pie", noPaso: `${suya} sigue en pie` }
    : { hace: `confirma ${suya}`, paso: `Quedó confirmada ${suya}`, siNo: "su visita sigue sin confirmar", noPaso: `${suya} sigue sin confirmar` };
}

/** Lo que pasa al mandarla además de que salga: "También agenda su visita a Casa moderna el jueves 24 de diciembre, 10:00 a. m." */
export function quePasaAlEnviar(a: AccionPendiente | null, contexto: ContextoAccion): string | null {
  return a ? conPunto(`También ${loQueHace(a, contexto).hace}`) : null;
}

/** Ya mandada, lo que quedó hecho: "Quedó agendada su visita a Casa moderna el jueves 24 de diciembre, 10:00 a. m." */
export const visitaHecha = (a: AccionPendiente, contexto: ContextoAccion): string => conPunto(loQueHace(a, contexto).paso);

/** La duda antes de dejarla sin mandar: qué visita se queda sin agendar, mover, cancelar o confirmar. `si`: lo que está por hacer. */
export function dudaPorVisita(a: AccionPendiente, contexto: ContextoAccion, asistente: string, si = "mandas lo tuyo"): string {
  const { hace, siNo } = loQueHace(a, contexto);
  return `${conPunto(`La respuesta que te dejó ${asistente} ${hace}`)} Si ${si}, ${siNo}.`;
}

/** Corrigió la respuesta y ya no le confirma esa hora al cliente (`confirma-visita.ts`): la visita no se hace. `boton`: el de mandarla así. */
export function dudaSinConfirmar(a: AccionPendiente & { tipo: "crear_cita" }, { zona, casa }: ContextoAccion): { dice: string; boton: string } {
  const donde = casa ? ` a ${casa}` : "";
  const cuando = etiquetaHorario(new Date(a.inicio), zona);
  return a.reemplaza_cita_id
    ? {
        dice: `${conPunto(`Tu mensaje ya no le confirma el cambio de su visita${donde} al ${cuando}`)} Si lo mandas así, no se mueve; para moverla, déjale esa hora.`,
        boton: "Mandar sin moverla",
      }
    : {
        dice: `${conPunto(`Tu mensaje ya no le confirma la visita${donde} el ${cuando}`)} Si lo mandas así, no se agenda; para agendarla, déjale esa hora.`,
        boton: "Mandar sin agendarla",
      };
}

/** Lo que se lee en vez de `quePasaAlEnviar` mientras el mensaje ya no le confirme esa hora (`pasaCon`). */
export const pasaSinConfirmar = (a: AccionPendiente & { tipo: "crear_cita" }, zona: string): string =>
  conPunto(`Así no se ${a.reemplaza_cita_id ? "mueve" : "agenda"} su visita: tu mensaje ya no le confirma el ${etiquetaHorario(new Date(a.inicio), zona)}`);

/** Para el aviso, cuando la respuesta se deja sin mandar: "Ojo: la visita a Casa moderna del jueves… no quedó agendada." */
export function visitaSinHacer(a: AccionPendiente | null, contexto: ContextoAccion): string | null {
  return a ? conPunto(`Ojo: ${loQueHace(a, contexto).noPaso}`) : null;
}

/** Por qué esa respuesta ya no se puede mandar tal cual; null si se puede. */
export function impedimentoDe(a: AccionPendiente | null, ventana: VentanaChat, ahora: Date): string | null {
  if (!ventana.abierta) return ventana.dice;
  if (a && !tocaVisita(a, ahora)) return "La hora de esa visita ya pasó: no la mandes y pídele otro horario.";
  return null;
}

/** Lo que el cliente escribió después de esa respuesta, del más viejo al más nuevo: la asistente no lo tomó en cuenta. */
export function escribioDespues<M extends Pick<FilaMensaje, "direccion" | "created_at">>(propuesta: string, mensajes: M[]): M[] {
  const corte = Date.parse(propuesta);
  return mensajes.filter((m) => m.direccion === "entrante" && Date.parse(m.created_at) > corte).sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
}

// ---------- A quién ----------

export type Persona = { nombre: string | null; telefono: string };

/**
 * Cómo se le nombra dentro de una frase: "Laura", "doña Cecilia"; de una empresa, su nombre completo; sin nombre, "+506 8800 0004". Al
 * empezar una frase va con `mayuscula`.
 */
export function aQuien(c: Persona): string {
  const nombre = nombreParaSaludar(c.nombre) ?? c.nombre?.trim();
  if (!nombre) return telefonoBonito(c.telefono);
  return nombre.length > 24 ? `${nombre.slice(0, 24).trimEnd()}…` : nombre;
}

/** "Enviado a Laura." Sin saber a quién (no debería pasar), "Enviado." */
export const enviadoA = (c: Persona | null | undefined): string => (c ? `Enviado a ${aQuien(c)}.` : "Enviado.");

/** Lo que dijo, corto y entre comillas, para citarlo en un aviso. */
export function citar(texto: string, largo = 120): string {
  const t = Array.from(enUnaLinea(texto));
  return `«${t.length > largo ? `${t.slice(0, largo).join("").trimEnd()}…` : t.join("")}»`;
}

// ---------- ¿Hay algo nuevo? ----------

/** Cambia si llega o sale un mensaje, si se aprueba o descarta una respuesta, si se entrega o se lee, o si cambia quién contesta. */
export const huellaDe = (chat: { estado: string; control: string }, mensajes: { id: string; estado_borrador: string | null; estado_entrega: string | null }[]): string =>
  [chat.estado, chat.control, ...mensajes.map((m) => `${m.id}:${m.estado_borrador ?? ""}:${m.estado_entrega ?? ""}`)].join("|");
