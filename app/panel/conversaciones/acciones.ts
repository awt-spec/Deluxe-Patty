"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { dependenciasPara } from "@/lib/asistente/dependencias";
import { enlaceWhatsApp } from "@/lib/crm/propuestas";
import type { AccionPendiente, Corredor } from "@/lib/datos/tipos";
import { ErrorDatos } from "@/lib/monitoreo/errores";
import { aprobarBorrador, descartarBorrador, devolverControl, escribirComoCorredor, mensajeParaCliente, tomarControl, type ResultadoEnvio } from "@/lib/panel/acciones";
import { sinContestarPorChat } from "@/lib/panel/bandeja";
import { contextosDe, esCodigo } from "@/lib/panel/chat";
import { aQuien, citar, cuerpoDe, dudaPorVisita, dudaSinConfirmar, enviadoA, resumenCuerpo, tocaVisita, visitaHecha, visitaSinHacer, type Entrega, type EstadoBorrador, type FilaMensaje } from "@/lib/panel/chat-reglas";
import { dejoDeConfirmar } from "@/lib/panel/confirma-visita";
import { NO_LO_MANDES_OTRA_VEZ, conVisita, leerChatPropio, quitarDeHistoria, retirar, sinCortar, yaSeLeContesto, type ChatPropio } from "@/lib/panel/resolver-chat";
import { bien, esSeguro, mal, type Resultado } from "@/lib/panel/resultado";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { textoLibre } from "@/lib/panel/texto-libre";
import { leerEnvio, reclamarEnvio } from "@/lib/panel/una-vez";
import { mayuscula } from "@/lib/panel/visita-reglas";
import { createAdminClient } from "@/lib/supabase/admin";

// Lo que se hace en un chat: mandar o no la respuesta propuesta, escribirle, decir quién le contesta y archivarlo. Antes de actuar con el
// backend (service_role) se comprueba con la sesión del corredor (RLS) que el mensaje o la conversación son suyos.

const dato = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
/** La lista, Revisar, Inicio, el menú y la campana cuentan lo mismo: se pone al día todo el panel, y solo si algo cambió. */
const refrescar = () => revalidatePath("/panel", "layout");
const ella = (c: Corredor) => c.nombre_asistente ?? "Patty";
const frases = (...partes: (string | null | false | undefined)[]) => partes.filter(Boolean).join(" ");

const SIN_CHAT = mal("No encontré la conversación.");
const SIN_MENSAJE = mal("No encontré el mensaje.");
const archivado = (chat: ChatPropio) => mal(`El chat con ${aQuien(chat.cliente)} está archivado. Si vuelve a escribir, regresa a la lista.`);
/** Con lo que `deshacerChat` lo deja como estaba. */
const comoEstaba = (chat: ChatPropio) => ({ conversacion: chat.id, estado: chat.estado, control: chat.control });

async function chatDelFormulario(f: FormData) {
  const { supabase, corredor } = await sesionConCorredor();
  return { supabase, corredor, chat: await leerChatPropio(supabase, corredor.id, dato(f, "conversacion")) };
}

interface Respuesta {
  id: string;
  conversacion_id: string;
  contenido: string | null;
  accion: AccionPendiente | null;
  created_at: string;
  estado_borrador: EstadoBorrador;
  estado_entrega: Entrega | null;
}

/** Una respuesta que propuso la asistente, con la sesión del corredor. null si no es suya o si es otro tipo de mensaje. */
async function leerRespuesta(supabase: SupabaseClient, corredorId: string, id: string): Promise<Respuesta | null> {
  if (!esCodigo(id)) return null;
  const { data, error } = await supabase
    .from("mensajes")
    .select("id, conversacion_id, contenido, accion, created_at, estado_borrador, estado_entrega")
    .eq("corredor_id", corredorId)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new ErrorDatos("leer la respuesta", error.code, "");
  return data?.estado_borrador ? (data as Respuesta) : null;
}

async function respuestaDelFormulario(f: FormData) {
  const { supabase, corredor } = await sesionConCorredor();
  const respuesta = await leerRespuesta(supabase, corredor.id, dato(f, "mensaje"));
  return { supabase, corredor, respuesta, chat: respuesta && (await leerChatPropio(supabase, corredor.id, respuesta.conversacion_id)) };
}

// ---------- Escribirle ----------

export async function escribir(f: FormData): Promise<Resultado> {
  const { supabase, corredor, chat } = await chatDelFormulario(f);
  if (!chat) return SIN_CHAT;
  const texto = String(f.get("texto") ?? "");
  const revisado = mensajeParaCliente(texto);
  if (!revisado.ok) return mal(revisado.motivo, "texto");
  const ahora = new Date();
  const visita = conVisita(chat, ahora);
  if (visita && !esSeguro(f)) {
    const contexto = await contextosDe(supabase, corredor, [visita.accion]);
    return mal(dudaPorVisita(visita.accion, contexto(visita.accion), ella(corredor)), undefined, { seguir: "Mandar lo mío" });
  }
  // Un doble toque (o el navegador que reenvía el formulario) no le manda el mismo mensaje dos veces: el segundo encuentra la marca y
  // contesta que salió, sin mandar nada.
  const turno = await reclamarEnvio(createAdminClient(), "escribir", corredor.id, leerEnvio(f), `${chat.id}\n${texto.trim()}`);
  if (!turno.primero) return bien(enviadoA(chat.cliente));
  const deps = dependenciasPara(corredor);
  let r: ResultadoEnvio;
  try {
    r = await escribirComoCorredor(deps, corredor, chat.id, texto);
  } catch (error) {
    // Solo falla así antes de mandar: el mismo formulario puede volver a intentarlo.
    await turno.soltar();
    throw error;
  }
  if (!r.ok) {
    await turno.soltar();
    return mal(r.motivo, "texto");
  }
  const guardado = await yaSeLeContesto(deps, corredor, chat);
  refrescar();
  return bien(frases(enviadoA(chat.cliente), (r.sinAnotar || !guardado) && NO_LO_MANDES_OTRA_VEZ));
}

/**
 * "Prefiero escribirle yo": la asistente deja ese chat y lo que tenía por mandar no sale. La ventana de WhatsApp la abre el toque de ella
 * (`enlace-whatsapp.tsx`), no esta acción: cuando contesta ya no hay toque y el navegador la bloquearía. `whatsapp`: esa dirección.
 */
export async function yoLeEscribo(f: FormData): Promise<Resultado & { whatsapp?: string }> {
  const { supabase, corredor, chat } = await chatDelFormulario(f);
  if (!chat) return SIN_CHAT;
  const visita = conVisita(chat, new Date());
  const contexto = await contextosDe(supabase, corredor, [visita?.accion ?? null]);
  const deps = dependenciasPara(corredor);
  await retirar(deps, corredor.id, chat.porMandar);
  await deps.repo.actualizarConversacion(corredor.id, chat.id, { estado: "abierta", control: "corredor" });
  refrescar();
  return {
    ...bien(frases(`Le escribes tú a ${aQuien(chat.cliente)} desde tu WhatsApp. ${ella(corredor)} no se mete en este chat.`, visita && visitaSinHacer(visita.accion, contexto(visita.accion))), {
      deshacer: { ...comoEstaba(chat), ...(chat.porMandar[0] && { mensaje: chat.porMandar[0].id }) },
    }),
    whatsapp: enlaceWhatsApp(chat.cliente.telefono, dato(f, "texto") || chat.porMandar[0]?.contenido),
  };
}

// ---------- La respuesta que propone la asistente ----------

/** Lo que el cliente escribió después de esa respuesta, del más viejo al más nuevo. */
async function loDeDespues(supabase: SupabaseClient, corredorId: string, r: Respuesta) {
  const { data, error } = await supabase
    .from("mensajes")
    .select("direccion, tipo, contenido, created_at")
    .eq("corredor_id", corredorId)
    .eq("conversacion_id", r.conversacion_id)
    .eq("direccion", "entrante")
    .gt("created_at", r.created_at)
    .order("created_at");
  if (error) throw new ErrorDatos("leer lo que escribió después", error.code, "");
  return (data ?? []) as Pick<FilaMensaje, "direccion" | "tipo" | "contenido" | "created_at">[];
}

interface Duda {
  dice: string;
  /** El botón para mandarla de todos modos. */
  boton: string;
}

/** Por qué conviene mirarla otra vez antes de mandarla: el cliente siguió escribiendo o ya no era la que valía. */
async function dudaAlMandar(supabase: SupabaseClient, corredor: Corredor, chat: ChatPropio, r: Respuesta): Promise<Duda | null> {
  const quien = mayuscula(aQuien(chat.cliente));
  if (r.estado_borrador === "descartado") {
    const otra = chat.porMandar[0];
    if (!otra) return { dice: "Esta respuesta ya se había quitado.", boton: "Mandarla igual" };
    const dice = tocaVisita(otra.accion, new Date())
      ? `${quien} volvió a escribir. ${dudaPorVisita(otra.accion, (await contextosDe(supabase, corredor, [otra.accion]))(otra.accion), ella(corredor), "mandas esta")}`
      : `${quien} volvió a escribir y ${ella(corredor)} dejó otra respuesta: ${citar(otra.contenido)}`;
    return { dice, boton: "Mandar esta igual" };
  }
  if (r.estado_borrador !== "pendiente") return null;
  const despues = await loDeDespues(supabase, corredor.id, r);
  const ultimo = despues.at(-1);
  if (!ultimo) return null;
  const dijo = citar(resumenCuerpo(cuerpoDe(ultimo)));
  return {
    dice: despues.length === 1 ? `${quien} escribió después de esta respuesta: ${dijo}` : `${quien} escribió ${despues.length} veces después de esta respuesta. Lo último: ${dijo}`,
    boton: "Mandarla igual",
  };
}

export async function aprobar(f: FormData): Promise<Resultado> {
  const { supabase, corredor, respuesta, chat } = await respuestaDelFormulario(f);
  if (!respuesta || !chat) return SIN_MENSAJE;
  const texto = f.has("texto") ? String(f.get("texto")) : undefined;
  const revisado = texto === undefined ? null : mensajeParaCliente(texto);
  if (revisado && !revisado.ok) return mal(revisado.motivo, "texto");
  const ahora = new Date();
  const { accion } = respuesta;
  // De qué visita habla se lee antes: al moverla cambia su hora.
  const contexto = await contextosDe(supabase, corredor, [accion]);
  const yaHabiaSalido = respuesta.estado_borrador === "aprobado" || respuesta.estado_borrador === "corregido";
  const agenda = !yaHabiaSalido && tocaVisita(accion, ahora) && accion.tipo === "crear_cita" ? accion : null;
  // Si al corregirla ya no le confirma esa hora, la visita no se hace: quedaría en la agenda una que el cliente no espera.
  const suelta = agenda && texto !== undefined && dejoDeConfirmar(respuesta.contenido ?? "", texto, new Date(agenda.inicio), corredor.zona_horaria, ahora) ? agenda : null;
  if (!esSeguro(f)) {
    const alMandar = await dudaAlMandar(supabase, corredor, chat, respuesta);
    const deLaVisita = suelta && dudaSinConfirmar(suelta, contexto(suelta));
    // Las dos de una vez: con un solo sí sale.
    const boton = (deLaVisita ?? alMandar)?.boton;
    if (boton) return mal(frases(alMandar?.dice, deLaVisita?.dice), undefined, { seguir: boton });
  }

  const deps = dependenciasPara(corredor);
  const quitada = respuesta.estado_borrador === "descartado";
  if (quitada) await deps.repo.resolverBorrador(corredor.id, respuesta.id, { estado_borrador: "pendiente" }, "descartado");
  const r = await aprobarBorrador(deps, corredor, respuesta.id, texto, { sinVisita: suelta !== null });
  if (!r.ok) {
    // La que ya no valía no vuelve a la fila: ahí está la otra.
    if (quitada) await deps.repo.resolverBorrador(corredor.id, respuesta.id, { estado_borrador: "descartado" });
    return mal(r.motivo, "texto");
  }
  // Una sola respuesta por cliente: con esta mandada sobran las de antes y, si la prefirió a la nueva, también la nueva.
  const sobran = chat.porMandar.filter((p) => p.id !== respuesta.id && (quitada || Date.parse(p.created_at) < Date.parse(respuesta.created_at)));
  const guardado = await sinCortar(corredor.id, () => retirar(deps, corredor.id, sobran));
  refrescar();
  return bien(
    frases(
      enviadoA(chat.cliente),
      accion && !yaHabiaSalido && (suelta ? visitaSinHacer : visitaHecha)(accion, contexto(accion)),
      chat.estado === "escalada" && "Sigue esperando hablar contigo.",
      (r.sinAnotar || !guardado) && NO_LO_MANDES_OTRA_VEZ,
    ),
  );
}

export async function descartar(f: FormData): Promise<Resultado> {
  const { supabase, corredor, respuesta, chat } = await respuestaDelFormulario(f);
  if (!respuesta || !chat) return SIN_MENSAJE;
  const visita = tocaVisita(respuesta.accion, new Date()) ? respuesta.accion : null;
  const [esperan, contexto] = await Promise.all([sinContestarPorChat(supabase, corredor.id, [chat.id]), contextosDe(supabase, corredor, [visita])]);
  const r = await descartarBorrador(dependenciasPara(corredor), corredor, respuesta.id);
  if (!r.ok) return mal(r.motivo);
  refrescar();
  const quien = mayuscula(aQuien(chat.cliente));
  return bien(
    frases(
      "No se envió.",
      chat.estado === "escalada" ? `${quien} sigue esperando hablar contigo.` : esperan.has(chat.id) && `${quien} sigue sin respuesta.`,
      visita && visitaSinHacer(visita, contexto(visita)),
    ),
    { deshacer: { conversacion: chat.id, mensaje: respuesta.id } },
  );
}

/**
 * La propuesta de antes agendaba (o movía, o cancelaba) una visita y se retiró sola cuando llegó otra: la trae de vuelta y retira la nueva.
 * Se deshace con esta misma acción, sobre la que se retiró.
 */
export async function usarAnterior(f: FormData): Promise<Resultado> {
  const { corredor, respuesta, chat } = await respuestaDelFormulario(f);
  if (!respuesta || !chat) return SIN_MENSAJE;
  if (respuesta.estado_borrador === "aprobado" || respuesta.estado_borrador === "corregido") return mal("Esa respuesta ya se envió.");
  if (respuesta.accion && !tocaVisita(respuesta.accion, new Date())) return mal("La hora de esa visita ya pasó: pídele otro horario.");
  const deps = dependenciasPara(corredor);
  const otras = chat.porMandar.filter((p) => p.id !== respuesta.id);
  // Primero la que vuelve: si algo falla a medias, que el cliente no se quede sin ninguna.
  // Y ya no es una que se quitó sola (`wa_message_id`): si ahora no la manda, es porque ella no quiso.
  if (respuesta.estado_borrador === "descartado")
    await deps.repo.resolverBorrador(corredor.id, respuesta.id, { estado_borrador: "pendiente", wa_message_id: null }, "descartado");
  await retirar(deps, corredor.id, otras);
  refrescar();
  return bien(`Esta es ahora la respuesta para ${aQuien(chat.cliente)}.`, otras[0] ? { deshacer: { mensaje: otras[0].id } } : {});
}

// ---------- Quién le contesta ----------

export async function tomar(f: FormData): Promise<Resultado> {
  const { corredor, chat } = await chatDelFormulario(f);
  if (!chat) return SIN_CHAT;
  if (chat.estado === "cerrada") return archivado(chat);
  await tomarControl(dependenciasPara(corredor), corredor, chat.id);
  refrescar();
  return bien(`Ahora le contestas tú a ${aQuien(chat.cliente)}. ${ella(corredor)} no se mete en este chat.`, { deshacer: comoEstaba(chat) });
}

export async function devolver(f: FormData): Promise<Resultado> {
  const { supabase, corredor, chat } = await chatDelFormulario(f);
  if (!chat) return SIN_CHAT;
  if (chat.estado === "cerrada") return archivado(chat);
  const ahora = new Date();
  // A quien quería hablar con el corredor la asistente le dejó un «ya le aviso»: si lo sigue llevando ella, deja de ser cierto.
  const cortesia = chat.estado === "escalada" ? chat.porMandar.filter((p) => !tocaVisita(p.accion, ahora)) : [];
  const esperan = await sinContestarPorChat(supabase, corredor.id, [chat.id]);
  const deps = dependenciasPara(corredor);
  await retirar(deps, corredor.id, cortesia);
  await devolverControl(deps, corredor, chat.id);
  refrescar();
  const quien = aQuien(chat.cliente);
  return bien(
    frases(
      `${ella(corredor)} vuelve a encargarse de ${quien}: ${corredor.respuesta_automatica ? "le contesta sola cuando escriba" : "cuando escriba, te propone qué decirle"}.`,
      // La asistente actúa cuando entra un mensaje: el que ya estaba no lo contesta.
      esperan.has(chat.id) && chat.porMandar.length === cortesia.length && "Lo último que te escribió sigue sin respuesta.",
    ),
    { deshacer: { ...comoEstaba(chat), ...(cortesia[0] && { mensaje: cortesia[0].id }) } },
  );
}

const ATENDIDO = "Ya lo atendí";
const NOTA_MAXIMA = 400;

export async function atendido(f: FormData): Promise<Resultado> {
  const { supabase, corredor, chat } = await chatDelFormulario(f);
  if (!chat) return SIN_CHAT;
  if (chat.estado === "cerrada") return archivado(chat);
  const sigue = dato(f, "sigue");
  if (sigue !== "yo" && sigue !== "patty") return mal(`Elige quién le sigue contestando: tú o ${ella(corredor)}.`, "sigue");
  const nota = textoLibre(f.get("nota"), NOTA_MAXIMA, "La nota");
  if (!nota.ok) return mal(nota.motivo, "nota");
  const visita = conVisita(chat, new Date());
  if (visita && !esSeguro(f)) {
    const contexto = await contextosDe(supabase, corredor, [visita.accion]);
    return mal(dudaPorVisita(visita.accion, contexto(visita.accion), ella(corredor), "ya lo atendiste"), undefined, { seguir: "Ya lo atendí igual" });
  }

  // Ese renglón es lo que dice que dejó de esperar: va primero, y si no se guarda no cambia nada más.
  const { data: renglon, error } = await createAdminClient()
    .from("actividades")
    .insert({ corredor_id: corredor.id, contacto_id: chat.cliente.id, tipo: "otro", autor: "corredor", texto: nota.valor ? `${ATENDIDO}: ${nota.valor}` : ATENDIDO })
    .select("id")
    .single();
  if (error || !renglon) throw new ErrorDatos("anotar que lo atendió", error?.code, "");
  const deps = dependenciasPara(corredor);
  await retirar(deps, corredor.id, chat.porMandar);
  await deps.repo.actualizarConversacion(corredor.id, chat.id, { estado: "abierta", control: sigue === "yo" ? "corredor" : "asistente" });
  refrescar();
  const despues =
    sigue === "yo" ? "Le sigues contestando tú." : corredor.respuesta_automatica ? `Cuando vuelva a escribir, ${ella(corredor)} le contesta sola.` : `Cuando vuelva a escribir, ${ella(corredor)} te propone qué decirle.`;
  return bien(`Listo: ${aQuien(chat.cliente)} ya no espera. ${despues}`, {
    deshacer: { ...comoEstaba(chat), ...(chat.porMandar[0] && { mensaje: chat.porMandar[0].id }), nota: renglon.id as string, movimiento: chat.cliente.ultima_actividad_at ?? "" },
  });
}

// ---------- Archivar ----------

/** Sale de la lista hasta que vuelva a escribir (`conversacionActiva` lo reabre). Con alguien esperando, primero pregunta. */
export async function archivar(f: FormData): Promise<Resultado> {
  const { supabase, corredor, chat } = await chatDelFormulario(f);
  if (!chat) return SIN_CHAT;
  const quien = aQuien(chat.cliente);
  if (chat.estado === "cerrada") return bien(`El chat con ${quien} ya estaba archivado.`);
  if (!esSeguro(f)) {
    const visita = conVisita(chat, new Date());
    const contexto = await contextosDe(supabase, corredor, [visita?.accion ?? null]);
    const espera = frases(
      chat.estado === "escalada" && `${mayuscula(quien)} quiere hablar contigo y sigue esperando.`,
      visita && dudaPorVisita(visita.accion, contexto(visita.accion), ella(corredor), "lo archivas"),
      !visita && chat.estado !== "escalada" && chat.porMandar.length > 0 && `${mayuscula(quien)} espera respuesta: la que te dejó ${ella(corredor)} no se ha mandado.`,
    );
    if (espera) return mal(espera, undefined, { seguir: "Archivar igual" });
    if ((await sinContestarPorChat(supabase, corredor.id, [chat.id])).has(chat.id)) return mal(`${mayuscula(quien)} espera respuesta: lo último que escribió está sin contestar.`, undefined, { seguir: "Archivar igual" });
  }
  const deps = dependenciasPara(corredor);
  await retirar(deps, corredor.id, chat.porMandar);
  await deps.repo.actualizarConversacion(corredor.id, chat.id, { estado: "cerrada" });
  refrescar();
  return bien(`Archivado. Si ${quien} vuelve a escribir, el chat vuelve a la lista.`, { deshacer: { ...comoEstaba(chat), ...(chat.porMandar[0] && { mensaje: chat.porMandar[0].id }) } });
}

// ---------- Deshacer ----------

const ESTADOS = ["abierta", "escalada", "cerrada"] as const;
const CONTROLES = ["asistente", "corredor"] as const;
const elegido = <T extends string>(lista: readonly T[], v: string): T | undefined => lista.find((x) => x === v);

/** Deshace `descartar`, `tomar`, `devolver`, `atendido`, `yoLeEscribo` y `archivar`. Con solo `estado=abierta` saca un chat del archivo. */
export async function deshacerChat(f: FormData): Promise<Resultado> {
  const { supabase, corredor, chat } = await chatDelFormulario(f);
  if (!chat) return SIN_CHAT;
  const quien = aQuien(chat.cliente);
  const estado = elegido(ESTADOS, dato(f, "estado"));
  const control = elegido(CONTROLES, dato(f, "control"));
  const id = dato(f, "mensaje");
  const respuesta = id ? await leerRespuesta(supabase, corredor.id, id) : null;
  if (id && respuesta?.conversacion_id !== chat.id) return SIN_MENSAJE;
  const hayOtra = !!respuesta && chat.porMandar.some((p) => p.id !== respuesta.id && Date.parse(p.created_at) > Date.parse(respuesta.created_at));
  if (hayOtra && !estado && !control) return mal(`Ya hay otra respuesta lista para ${quien}: esa es la que vale.`);

  const deps = dependenciasPara(corredor);
  if (estado || control) {
    try {
      await deps.repo.actualizarConversacion(corredor.id, chat.id, { ...(estado && { estado }), ...(control && { control }) });
    } catch (error) {
      // Al unir dos clientes la base archiva uno de los chats: ese no puede volver mientras el otro esté abierto.
      if (error instanceof ErrorDatos && error.codigo === "23505") return mal(`${mayuscula(quien)} ya tiene otro chat abierto.`);
      throw error;
    }
  }
  if (respuesta?.estado_borrador === "descartado" && !hayOtra) await deps.repo.resolverBorrador(corredor.id, respuesta.id, { estado_borrador: "pendiente" }, "descartado");
  const nota = dato(f, "nota");
  if (esCodigo(nota)) await quitarDeHistoria(createAdminClient(), corredor.id, chat.cliente.id, { id: nota, tipo: "otro", empieza: ATENDIDO }, dato(f, "movimiento"));
  refrescar();
  if (chat.estado === "cerrada" && estado && estado !== "cerrada") return bien(`Listo: ${quien} vuelve a la lista de chats.`);
  return bien(respuesta && !estado && !control ? `Listo: la respuesta para ${quien} vuelve a estar por mandar.` : "Listo: quedó como estaba.");
}
