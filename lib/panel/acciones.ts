import { ordenarParaWhatsApp } from "../whatsapp/formato";
import { esErrorTransitorio } from "../whatsapp/enviar";
import { LIMITES_INTERACTIVO, type BotonRespuesta } from "../whatsapp/interactivo";
import type { Dependencias } from "../asistente/contexto";
import type { Corredor } from "../datos/tipos";
import { errorSeguro } from "../monitoreo/errores";
import { reportarFalla } from "../monitoreo/fallas";
import { LIMITES, textoLibre } from "./texto-libre";
import { contenidoAdjunto } from "./adjuntos-chat";

// Acciones del corredor desde el panel. Quien llama ya verificó con la sesión del corredor (RLS)
// que el mensaje o la conversación son suyos; aquí todo filtra además por corredor_id.

/**
 * `aviso`: lo que se le dice al corredor cuando no es el "Enviado." de siempre (un segundo toque, por ejemplo). `sinAnotar`: salió, pero
 * la base no pudo guardar todo: no hay que mandarlo otra vez. `salieron`: cuántos archivos llegaron antes de que WhatsApp dijera que no.
 */
export type ResultadoEnvio = { ok: true; aviso?: string; sinAnotar?: true } | { ok: false; motivo: string; salieron?: number };

const YA_RESUELTO = "Esta respuesta ya no está por mandar.";
/** Un segundo toque en Enviar o No enviar: lo pedido ya está hecho, se responde como hecho (no como error). */
const YA_ENVIADO: ResultadoEnvio = { ok: true, aviso: "Enviado." };
const YA_DESCARTADO: ResultadoEnvio = { ok: true, aviso: "Listo, no se envió." };
/** Aprobado y no fallido (enviado o enviándose por el primer toque). */
const yaSalio = (b: { estado_borrador: string | null; estado_entrega?: string | null }) =>
  (b.estado_borrador === "aprobado" || b.estado_borrador === "corregido") && b.estado_entrega !== "fallido";

const VENTANA_MS = 24 * 60 * 60_000;

function ventanaAbierta(ultimo: string | null, ahora: Date): boolean {
  return !!ultimo && ahora.getTime() - new Date(ultimo).getTime() < VENTANA_MS;
}

const VENTANA_CERRADA =
  "Pasaron más de 24 horas desde el último mensaje del cliente: WhatsApp no deja escribirle desde la asistente. " +
  "Escríbele desde tu WhatsApp.";

/**
 * Lo que se guarda cuando el mensaje ya salió. Si la base falla aquí no se puede decir que no salió: lo mandaría dos veces. Cada paso se
 * intenta aunque otro falle; false si algo no se guardó.
 */
async function anotarEnvio(corredorId: string, pasos: (() => Promise<unknown>)[]): Promise<boolean> {
  let todo = true;
  for (const paso of pasos) {
    try {
      await paso();
    } catch (error) {
      todo = false;
      reportarFalla("error_anotar_envio", { corredorId, error: errorSeguro(error) });
    }
  }
  return todo;
}
const siAnoto = (anotado: boolean) => (anotado ? {} : { sinAnotar: true as const });

/** Mensaje del corredor para un cliente: limpio y, si pasa del tope de WhatsApp, no se corta, se rechaza. */
export function mensajeParaCliente(texto: string): { ok: true; texto: string } | { ok: false; motivo: string } {
  const r = textoLibre(texto, LIMITES.mensajeCliente, "El mensaje");
  if (!r.ok) return { ok: false, motivo: `${r.motivo} WhatsApp no deja más; divídelo en dos mensajes.` };
  return r.valor ? { ok: true, texto: r.valor } : { ok: false, motivo: "El mensaje está vacío." };
}

/** Un archivo ya subido al Storage propio, listo para mandarlo al cliente. */
export type AdjuntoListo = { clase: "imagen" | "pdf"; url: string; nombre: string };
/** WhatsApp corta el pie de foto o de documento en 1.024 caracteres. */
const LIMITE_LEYENDA = 1024;

/**
 * Fotos y PDF que el corredor le manda al cliente desde el chat. El texto que escribió va como pie del primero.
 * Se mandan en orden; si uno falla, los anteriores ya salieron y se dice cuántos llegaron.
 */
export async function enviarAdjuntosComoCorredor(
  deps: Dependencias,
  corredor: Corredor,
  conversacionId: string,
  adjuntos: AdjuntoListo[],
  texto: string,
  opciones: { tomarControl?: boolean } = {},
): Promise<ResultadoEnvio> {
  if (adjuntos.length === 0) return { ok: false, motivo: "No llegó ningún archivo." };
  let leyenda: string | null = null;
  if (texto.trim()) {
    const r = textoLibre(texto, LIMITE_LEYENDA, "El texto que acompaña al archivo");
    if (!r.ok) return { ok: false, motivo: `${r.motivo} Mándalo como mensaje aparte.` };
    leyenda = r.valor || null;
  }
  const ahora = deps.ahora?.() ?? new Date();
  const conv = await deps.repo.conversacionConContacto(corredor.id, conversacionId);
  if (!conv) return { ok: false, motivo: "No encontré la conversación." };
  if (!ventanaAbierta(conv.ultimo_mensaje_cliente_at, ahora)) return { ok: false, motivo: VENTANA_CERRADA };

  let enviados = 0;
  let anotado = true;
  for (const [i, a] of adjuntos.entries()) {
    const pie = i === 0 ? leyenda : null;
    let waId: string;
    try {
      waId =
        a.clase === "imagen"
          ? await deps.whatsapp.imagen(corredor.whatsapp_phone_number_id!, conv.telefono, a.url, pie ?? "")
          : await deps.whatsapp.documento(corredor.whatsapp_phone_number_id!, conv.telefono, a.url, a.nombre, pie ?? "");
    } catch {
      break;
    }
    enviados++;
    const guardado = await anotarEnvio(corredor.id, [
      () =>
        deps.repo.guardarMensaje({
          corredor_id: corredor.id,
          conversacion_id: conversacionId,
          direccion: "saliente",
          autor: "corredor",
          tipo: a.clase === "imagen" ? "imagen" : "documento",
          contenido: contenidoAdjunto(a.url, pie),
          wa_message_id: waId,
          estado_entrega: "enviado",
        }),
    ]);
    anotado &&= guardado;
  }
  if (enviados === 0) return { ok: false, motivo: "WhatsApp no aceptó el archivo. Inténtalo de nuevo." };
  const resto = await anotarEnvio(corredor.id, [
    () => deps.repo.registrarUso(corredor.id, { mensajesSalientes: enviados }),
    ...(opciones.tomarControl !== false && conv.control !== "corredor"
      ? [() => deps.repo.actualizarConversacion(corredor.id, conversacionId, { control: "corredor" as const })]
      : []),
  ]);
  if (enviados < adjuntos.length) {
    return { ok: false, motivo: `Salieron ${enviados} de ${adjuntos.length}; WhatsApp no aceptó el resto. Inténtalo de nuevo con los que faltan.`, salieron: enviados };
  }
  return { ok: true, aviso: enviados === 1 ? "Enviado." : `Enviados los ${enviados} archivos.`, ...siAnoto(anotado && resto) };
}

/** Formatos de nota de voz que WhatsApp acepta (Ogg/Opus se ve como nota de voz; los demás, como audio). */
export const MIMES_NOTA_VOZ = ["audio/ogg", "audio/mp4", "audio/aac", "audio/mpeg"] as const;
export const MAX_NOTA_VOZ_BYTES = 4 * 1024 * 1024;

/** Que los primeros bytes digan lo mismo que el tipo (un archivo cualquiera no pasa por nota de voz). */
export function esNotaDeVozValida(datos: Uint8Array, mime: string): boolean {
  const s = (i: number, n: number) => String.fromCharCode(...datos.subarray(i, i + n));
  if (mime === "audio/ogg") return s(0, 4) === "OggS" && s(28, 8) === "OpusHead";
  if (mime === "audio/mp4") return s(4, 4) === "ftyp";
  if (mime === "audio/aac") return datos[0] === 0xff && (datos[1] & 0xf6) === 0xf0;
  if (mime === "audio/mpeg") return s(0, 3) === "ID3" || (datos[0] === 0xff && (datos[1] & 0xe0) === 0xe0);
  return false;
}

/** "0:07", "1:25". */
export const duracionCorta = (segundos: number) => {
  const s = Math.max(1, Math.round(segundos));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** Nota de voz que el corredor graba en el chat con un cliente: sale como nota de voz de WhatsApp. */
export async function enviarNotaDeVozComoCorredor(
  deps: Dependencias,
  corredor: Corredor,
  conversacionId: string,
  datos: Uint8Array,
  mime: string,
  segundos: number,
): Promise<ResultadoEnvio> {
  if (!(MIMES_NOTA_VOZ as readonly string[]).includes(mime)) return { ok: false, motivo: "Ese formato de audio no se puede mandar." };
  if (datos.length < 100) return { ok: false, motivo: "La nota de voz salió vacía. Vuelve a grabarla." };
  if (datos.length > MAX_NOTA_VOZ_BYTES) return { ok: false, motivo: "La nota de voz es muy larga. Graba menos de 5 minutos." };
  if (!esNotaDeVozValida(datos, mime)) return { ok: false, motivo: "No reconocí el audio. Vuelve a grabarlo." };
  if (!deps.whatsapp.audio) return { ok: false, motivo: "Todavía no se pueden mandar notas de voz desde aquí. Mándala desde tu WhatsApp." };
  const ahora = deps.ahora?.() ?? new Date();
  const conv = await deps.repo.conversacionConContacto(corredor.id, conversacionId);
  if (!conv) return { ok: false, motivo: "No encontré la conversación." };
  if (!ventanaAbierta(conv.ultimo_mensaje_cliente_at, ahora)) return { ok: false, motivo: VENTANA_CERRADA };
  let waId: string;
  try {
    waId = await deps.whatsapp.audio(corredor.whatsapp_phone_number_id!, conv.telefono, datos, mime);
  } catch {
    return { ok: false, motivo: "WhatsApp no aceptó la nota de voz. Inténtalo de nuevo." };
  }
  const dur = Number.isFinite(segundos) && segundos > 0 && segundos < 3600 ? ` (${duracionCorta(segundos)})` : "";
  const anotado = await anotarEnvio(corredor.id, [
    () =>
      deps.repo.guardarMensaje({
        corredor_id: corredor.id,
        conversacion_id: conversacionId,
        direccion: "saliente",
        autor: "corredor",
        tipo: "audio",
        contenido: `Nota de voz enviada${dur}`,
        wa_message_id: waId,
        estado_entrega: "enviado",
      }),
    () => deps.repo.registrarUso(corredor.id, { mensajesSalientes: 1 }),
    ...(conv.control !== "corredor" ? [() => deps.repo.actualizarConversacion(corredor.id, conversacionId, { control: "corredor" as const })] : []),
  ]);
  return { ok: true, aviso: "Nota de voz enviada.", ...siAnoto(anotado) };
}

/**
 * Aprueba un borrador del piloto en sombra (con o sin corrección): ejecuta su acción pendiente (cita) y lo envía. Si no sale, vuelve a
 * quedar por mandar para que no se pierda; si su visita ya se hizo, queda solo el mensaje. `sinVisita`: sale sin hacer lo de la visita,
 * porque el texto corregido ya no se la confirma al cliente.
 */
export async function aprobarBorrador(
  deps: Dependencias,
  corredor: Corredor,
  mensajeId: string,
  textoCorregido?: string,
  { sinVisita = false }: { sinVisita?: boolean } = {},
): Promise<ResultadoEnvio> {
  const { repo } = deps;
  const ahora = deps.ahora?.() ?? new Date();
  const b = await repo.borrador(corredor.id, mensajeId);
  if (b && yaSalio(b)) return YA_ENVIADO;
  if (!b || b.estado_borrador !== "pendiente") return { ok: false, motivo: YA_RESUELTO };
  if (!ventanaAbierta(b.ultimo_mensaje_cliente_at, ahora)) return { ok: false, motivo: VENTANA_CERRADA };
  const accion = sinVisita ? null : b.accion;
  // Aprobado tarde: no se agenda ni se le confirma al cliente una visita cuya hora ya pasó (el borrador queda pendiente).
  if (accion?.tipo === "crear_cita" && new Date(accion.inicio).getTime() <= ahora.getTime()) {
    return { ok: false, motivo: "La hora de esa visita ya pasó. No la mandes y pídele otro horario." };
  }

  // Lo que corrige el corredor se limpia (sin caracteres de dirección o control) y no se corta: si pasa del tope, se le dice.
  const propio = textoCorregido === undefined ? null : mensajeParaCliente(textoCorregido);
  if (propio && !propio.ok) return propio;
  // Lo que sale por WhatsApp va en su formato (sin markdown del modelo); idempotente, así que un borrador ya ordenado queda igual.
  const final = ordenarParaWhatsApp(propio?.ok ? propio.texto : b.contenido.trim());
  if (!final) return { ok: false, motivo: "El mensaje está vacío." };
  // Solo cuenta como corrección lo que cambió el corredor, no el formato.
  const corregido = final !== ordenarParaWhatsApp(b.contenido.trim());

  // Se reclama el borrador antes de actuar: un segundo toque encuentra que ya no está pendiente.
  const estado = corregido ? "corregido" : "aprobado";
  if (!(await repo.resolverBorrador(corredor.id, mensajeId, { estado_borrador: estado, contenido: final, ...(sinVisita && { accion }) }))) {
    // Dos toques a la vez: el otro lo reclamó primero y es el que lo manda.
    const ahoraEs = await repo.borrador(corredor.id, mensajeId);
    return ahoraEs && yaSalio(ahoraEs) ? YA_ENVIADO : { ok: false, motivo: YA_RESUELTO };
  }
  const devolver = async (motivo: string, visitaHecha = false): Promise<ResultadoEnvio> => {
    // Con la visita ya hecha, al volver a mandarla no se puede hacer otra vez.
    await repo.resolverBorrador(corredor.id, mensajeId, { estado_borrador: "pendiente", contenido: b.contenido, accion: visitaHecha ? null : b.accion }, estado);
    return { ok: false, motivo };
  };

  let visita: "agendada" | "cancelada" | "confirmada" | null = null;
  let anotado = true;
  try {
    if (accion?.tipo === "crear_cita") {
      const id = await repo.crearCita({
        corredor_id: corredor.id,
        contacto_id: b.contacto_id,
        conversacion_id: b.conversacion_id,
        propiedad_id: accion.propiedad_id,
        inicio: new Date(accion.inicio),
        fin: new Date(accion.fin),
        // El recordatorio se prometió (o no) con la hora del borrador: la cita cuenta desde ahí, no desde la aprobación.
        ...(b.creado_at ? { creada: new Date(b.creado_at) } : {}),
      });
      if (!id) return await devolver("Ese horario ya se ocupó. No la mandes y pídele otro horario.");
      visita = "agendada";
    } else if (accion) {
      visita = accion.tipo === "cancelar_cita" ? "cancelada" : "confirmada";
      await repo.cambiarEstadoCita(corredor.id, accion.cita_id, visita);
    }
  } catch (error) {
    reportarFalla("error_aprobar_visita", { corredorId: corredor.id, error: errorSeguro(error) });
    return devolver("No pude guardar la visita, así que no mandé nada. Inténtalo de nuevo.");
  }
  if (accion?.tipo === "crear_cita") {
    const { reemplaza_cita_id: anterior } = accion;
    anotado = await anotarEnvio(corredor.id, [
      ...(anterior ? [() => repo.cambiarEstadoCita(corredor.id, anterior, "cancelada")] : []),
      // CRM: con la visita agendada el cliente pasa a "visita" (si todavía estaba antes).
      () => repo.actualizarPerfilCliente(corredor.id, b.contacto_id, { etapa: "visita", soloDesde: ["nuevo", "interesado"] }),
    ]);
  }

  let waId: string;
  try {
    waId = await deps.whatsapp.texto(corredor.whatsapp_phone_number_id!, b.telefono, final);
  } catch {
    return devolver(`${visita ? `La visita quedó ${visita}, pero ` : ""}WhatsApp no aceptó el mensaje. Inténtalo de nuevo o escríbele desde tu WhatsApp.`, !!visita);
  }
  const guardado = await anotarEnvio(corredor.id, [
    // En el chat se ve la hora en que salió, no la de cuando la asistente lo propuso (podía ser de madrugada).
    () => repo.actualizarMensaje(corredor.id, mensajeId, { wa_message_id: waId, estado_entrega: "enviado", created_at: (deps.ahora?.() ?? new Date()).toISOString() }),
    () => repo.registrarUso(corredor.id, { mensajesSalientes: 1 }),
    ...(corregido ? [() => repo.guardarCorreccion(corredor.id, mensajeId, b.contenido, final)] : []),
  ]);
  return { ok: true, ...siAnoto(anotado && guardado) };
}

export async function descartarBorrador(deps: Dependencias, corredor: Corredor, mensajeId: string): Promise<ResultadoEnvio> {
  const ok = await deps.repo.resolverBorrador(corredor.id, mensajeId, { estado_borrador: "descartado" });
  if (ok) return { ok: true };
  // Un segundo toque en "No enviar": ya estaba descartado, no es un error.
  const b = await deps.repo.borrador(corredor.id, mensajeId);
  return b?.estado_borrador === "descartado" ? YA_DESCARTADO : { ok: false, motivo: b && yaSalio(b) ? "Esa respuesta ya se envió." : YA_RESUELTO };
}

/** El corredor toma la conversación: la asistente deja de contestar en ella. */
export async function tomarControl(deps: Dependencias, corredor: Corredor, conversacionId: string): Promise<ResultadoEnvio> {
  await deps.repo.actualizarConversacion(corredor.id, conversacionId, { control: "corredor" });
  return { ok: true };
}

/** La asistente vuelve a contestar (también reabre una conversación escalada). */
export async function devolverControl(deps: Dependencias, corredor: Corredor, conversacionId: string): Promise<ResultadoEnvio> {
  await deps.repo.actualizarConversacion(corredor.id, conversacionId, { control: "asistente", estado: "abierta" });
  return { ok: true };
}

/** El corredor le escribe al cliente desde el panel, por el número de la asistente. */
export async function escribirComoCorredor(
  deps: Dependencias,
  corredor: Corredor,
  conversacionId: string,
  texto: string,
  /** `tomarControl: false`: el mensaje sale sin quitarle el chat a la asistente (p. ej. una propuesta de casa). */
  opciones: { tomarControl?: boolean; botones?: BotonRespuesta[] } = {},
): Promise<ResultadoEnvio> {
  const m = mensajeParaCliente(texto);
  if (!m.ok) return m;
  const limpio = m.texto;
  const ahora = deps.ahora?.() ?? new Date();
  const conv = await deps.repo.conversacionConContacto(corredor.id, conversacionId);
  if (!conv) return { ok: false, motivo: "No encontré la conversación." };
  if (!ventanaAbierta(conv.ultimo_mensaje_cliente_at, ahora)) return { ok: false, motivo: VENTANA_CERRADA };

  const pnid = corredor.whatsapp_phone_number_id!;
  // Con botones: el texto va de cuerpo (si cabe en 1.024 caracteres) o aparte, seguido de un mensaje corto con los botones.
  // Sin enviador interactivo, o si Meta lo rechaza por algo permanente, sale como texto normal.
  const botones = deps.whatsapp.interactivo ? (opciones.botones ?? []) : [];
  const cabe = Array.from(limpio).length <= LIMITES_INTERACTIVO.cuerpoBotones;
  let waId: string;
  let botonesAparte = false;
  try {
    if (botones.length > 0 && cabe && deps.whatsapp.interactivo) {
      try {
        waId = await deps.whatsapp.interactivo(pnid, conv.telefono, { tipo: "botones", cuerpo: limpio, botones });
      } catch (error) {
        if (esErrorTransitorio(error)) throw error;
        waId = await deps.whatsapp.texto(pnid, conv.telefono, limpio);
      }
    } else {
      waId = await deps.whatsapp.texto(pnid, conv.telefono, limpio);
      botonesAparte = botones.length > 0;
    }
  } catch {
    return { ok: false, motivo: "WhatsApp no aceptó el mensaje. Inténtalo de nuevo." };
  }
  const anotado = await anotarEnvio(corredor.id, [
    () =>
      deps.repo.guardarMensaje({
        corredor_id: corredor.id,
        conversacion_id: conversacionId,
        direccion: "saliente",
        autor: "corredor",
        contenido: limpio,
        wa_message_id: waId,
        estado_entrega: "enviado",
      }),
    () => deps.repo.registrarUso(corredor.id, { mensajesSalientes: 1 }),
    // Si el corredor escribe, la conversación es suya hasta que la devuelva.
    ...(opciones.tomarControl !== false && conv.control !== "corredor"
      ? [() => deps.repo.actualizarConversacion(corredor.id, conversacionId, { control: "corredor" as const })]
      : []),
  ]);
  if (botonesAparte && deps.whatsapp.interactivo) {
    const pregunta = "¿Qué te parece?";
    try {
      const id = await deps.whatsapp.interactivo(pnid, conv.telefono, { tipo: "botones", cuerpo: pregunta, botones });
      await deps.repo.guardarMensaje({
        corredor_id: corredor.id,
        conversacion_id: conversacionId,
        direccion: "saliente",
        autor: "corredor",
        contenido: pregunta,
        wa_message_id: id,
        estado_entrega: "enviado",
      });
      await deps.repo.registrarUso(corredor.id, { mensajesSalientes: 1 });
    } catch {
      // El texto ya salió: los botones son un extra y el cliente puede responder escribiendo.
    }
  }
  return { ok: true, ...siAnoto(anotado) };
}
