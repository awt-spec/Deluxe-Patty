"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import type { Dependencias } from "@/lib/asistente/contexto";
import { dependenciasPara } from "@/lib/asistente/dependencias";
import { PREFIJO_HISTORIA, chatParaEscribir, ventanaDelCliente } from "@/lib/crm/propuestas";
import type { Corredor } from "@/lib/datos/tipos";
import { ErrorDatos } from "@/lib/monitoreo/errores";
import { mensajeParaCliente } from "@/lib/panel/acciones";
import { contextosDe, esCodigo } from "@/lib/panel/chat";
import { aQuien, dudaPorVisita, enviadoA, type Persona } from "@/lib/panel/chat-reglas";
import { anotarPropuesta, hayMarca, mandarCasaPorWhatsApp, marcarPropuesta, quitarMarca, type EnvioDeCasa } from "@/lib/panel/propuestas";
import { NO_LO_MANDES_OTRA_VEZ, conVisita, leerChatPropio, quitarDeHistoria, sinCortar, yaSeLeContesto, type ChatPropio } from "@/lib/panel/resolver-chat";
import { bien, esSeguro, mal, type Resultado } from "@/lib/panel/resultado";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { hayTurnoPorMinuto } from "@/lib/panel/turno-ia";
import { leerEnvio, reclamarEnvio } from "@/lib/panel/una-vez";
import { createAdminClient } from "@/lib/supabase/admin";

// Mandarle una casa a un cliente: una nueva que le calza (Revisar) o la que el corredor elija (desde su chat). Nada sale solo: revisa el
// texto y toca. Antes de actuar con el backend se comprueba con su sesión (RLS) que el cliente y la casa son suyos.

const dato = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
/** Lo propuesto sale de Inicio, Revisar, la casa y la ficha del cliente: se pone al día todo el panel, y solo si algo cambió. */
const refrescar = () => revalidatePath("/panel", "layout");
const frases = (...partes: (string | null | false | undefined)[]) => partes.filter(Boolean).join(" ");
const NO_ESTA = mal("No encontré ese cliente o esa casa.");

type Casa = { id: string; codigo: string; titulo: string; estado: string; fotos: unknown };
interface Cliente extends Persona {
  id: string;
  ultima_actividad_at: string | null;
}

async function leerCasa(supabase: SupabaseClient, corredorId: string, id: string): Promise<Casa | null> {
  if (!esCodigo(id)) return null;
  const { data, error } = await supabase.from("propiedades").select("id, codigo, titulo, estado, fotos").eq("corredor_id", corredorId).eq("id", id).maybeSingle();
  if (error) throw new ErrorDatos("leer_casa_para_mandar", error.code, "");
  return data && { ...(data as Casa), titulo: String(data.titulo).trim() };
}

async function leerCliente(supabase: SupabaseClient, corredorId: string, id: string) {
  if (!esCodigo(id)) return null;
  const { data, error } = await supabase
    .from("contactos")
    .select("id, nombre, telefono, ultima_actividad_at, conversaciones(id, estado, ultimo_mensaje_cliente_at)")
    .eq("corredor_id", corredorId)
    .eq("id", id)
    .eq("es_corredor", false)
    .maybeSingle();
  if (error) throw new ErrorDatos("leer_cliente_para_mandarle", error.code, "");
  return data as (Cliente & { conversaciones: { id: string; estado: string; ultimo_mensaje_cliente_at: string | null }[] }) | null;
}

/** El cliente y la casa del formulario, si los dos son del corredor. */
async function parDelFormulario(f: FormData) {
  const { supabase, corredor } = await sesionConCorredor();
  const [cliente, casa] = await Promise.all([leerCliente(supabase, corredor.id, dato(f, "contacto")), leerCasa(supabase, corredor.id, dato(f, "casa"))]);
  return { supabase, corredor, par: cliente && casa ? { cliente, casa } : null };
}

// ---------- Mandarla por el número de la asistente ----------

function comoSalio(cliente: Persona, { de, salieron, yaLasTenia }: Extract<EnvioDeCasa, { ok: true }>["fotos"]): string {
  if (de === 0) return enviadoA(cliente);
  if (yaLasTenia) return `${enviadoA(cliente)} Las fotos ya le habían llegado.`;
  const quien = `Enviado a ${aQuien(cliente)}`;
  if (salieron === de) return `${quien} con ${de === 1 ? "la foto" : "las fotos"}.`;
  return salieron === 0 ? `${quien}, pero las fotos no salieron: mándaselas desde el chat.` : `${quien} con ${salieron} de las ${de} fotos: las demás no salieron.`;
}

/** Manda la casa y la deja anotada. `alSalir`: lo que cambia del chat cuando ya salió (false si algo no se guardó). */
async function mandar(
  f: FormData,
  corredor: Corredor,
  cliente: Cliente,
  chat: ChatPropio | null,
  casa: Casa,
  { unaSolaVez, alSalir }: { unaSolaVez: boolean; alSalir: (deps: Dependencias, chat: ChatPropio) => Promise<boolean> },
): Promise<Resultado> {
  const texto = String(f.get("texto") ?? "");
  const admin = createAdminClient();
  // Un doble toque no le manda la misma casa dos veces. Va antes de mirar la marca: el segundo toque contesta que salió, no que «ya se la propusiste».
  const turno = await reclamarEnvio(admin, "casa", corredor.id, leerEnvio(f), `${cliente.id}\n${casa.id}\n${texto.trim()}`);
  if (!turno.primero) return bien(enviadoA(cliente));
  const no = async (motivo: string, campo?: string) => {
    await turno.soltar();
    return mal(motivo, campo);
  };
  const deps = dependenciasPara(corredor);
  let r: EnvioDeCasa;
  try {
    if (unaSolaVez && (await hayMarca(admin, "enviada", corredor.id, cliente.id, casa.id))) return await no(`Ya le propusiste esta casa a ${aQuien(cliente)}.`);
    const ventana = ventanaDelCliente(chat?.ultimo_mensaje_cliente_at ?? null, new Date());
    if (!chat || ventana.razon) return await no(ventana.razon ?? "No encontré su chat.");
    if (!(await hayTurnoPorMinuto("turno_propuesta", corredor.id, 6))) return await no("Muchos envíos seguidos. Espera un minuto.");
    r = await mandarCasaPorWhatsApp(deps, corredor, chat.id, texto, casa);
  } catch (error) {
    // Solo falla así antes de mandar el mensaje: el mismo formulario puede volver a intentarlo.
    await turno.soltar();
    throw error;
  }
  if (!r.ok) return no(r.motivo, "texto");
  // Cada cosa se intenta aunque otra falle: lo que no puede pasar es que la mande otra vez.
  const guardado = [
    await sinCortar(corredor.id, () => marcarPropuesta(admin, "enviada", corredor.id, cliente.id, casa.id)),
    await sinCortar(corredor.id, () => anotarPropuesta(admin, corredor.id, cliente.id, casa)),
    await alSalir(deps, chat),
  ].every(Boolean);
  refrescar();
  return bien(frases(comoSalio(cliente, r.fotos), (r.sinAnotar || !guardado) && NO_LO_MANDES_OTRA_VEZ));
}

/** Proponerle una casa nueva (Revisar). No toca el chat: la asistente lo sigue llevando y lo que estaba por aprobar se queda. */
export async function enviarPropuesta(f: FormData): Promise<Resultado> {
  const { supabase, corredor, par } = await parDelFormulario(f);
  if (!par) return NO_ESTA;
  const { cliente, casa } = par;
  if (casa.estado !== "activa") return mal(`${casa.titulo} ya no está entre tus casas activas.`);
  const revisado = mensajeParaCliente(String(f.get("texto") ?? ""));
  if (!revisado.ok) return mal(revisado.motivo, "texto");
  const suyo = chatParaEscribir(cliente.conversaciones);
  return mandar(f, corredor, cliente, suyo && (await leerChatPropio(supabase, corredor.id, suyo.id)), casa, {
    unaSolaVez: true,
    // Archivado: con lo que se le mandó vuelve a la lista.
    alSalir: async (deps, chat) => chat.estado !== "cerrada" || sinCortar(corredor.id, () => deps.repo.actualizarConversacion(corredor.id, chat.id, { estado: "abierta" })),
  });
}

/**
 * Mandarle una casa cualquiera desde su chat o su ficha, también una que ya se le mandó. Cuenta como contestarle: sale de la fila y se
 * retira lo que estaba por aprobar. La asistente sigue en el chat, que es quien atiende los botones, salvo que él quisiera hablar con el corredor.
 */
export async function enviarCasa(f: FormData): Promise<Resultado> {
  const { supabase, corredor } = await sesionConCorredor();
  const porChat = dato(f, "conversacion");
  const deElla = porChat ? null : await leerCliente(supabase, corredor.id, dato(f, "contacto"));
  const cual = porChat || (deElla && chatParaEscribir(deElla.conversaciones)?.id);
  const chat = cual ? await leerChatPropio(supabase, corredor.id, cual) : null;
  const cliente = chat?.cliente ?? deElla;
  if (!cliente) return mal(porChat ? "No encontré la conversación." : "No encontré ese cliente.");
  if (!dato(f, "casa")) return mal("Elige qué casa mandarle.");
  const casa = await leerCasa(supabase, corredor.id, dato(f, "casa"));
  if (!casa) return mal("No encontré esa casa.");
  if (casa.estado !== "activa") return mal(`${casa.titulo} ya no está entre tus casas activas.`);
  const revisado = mensajeParaCliente(String(f.get("texto") ?? ""));
  if (!revisado.ok) return mal(revisado.motivo, "texto");
  const visita = chat && conVisita(chat, new Date());
  if (visita && !esSeguro(f)) {
    const contexto = await contextosDe(supabase, corredor, [visita.accion]);
    return mal(dudaPorVisita(visita.accion, contexto(visita.accion), corredor.nombre_asistente ?? "Patty", "mandas la casa"), undefined, { seguir: "Mandar la casa" });
  }
  return mandar(f, corredor, cliente, chat, casa, { unaSolaVez: false, alSalir: (deps, suChat) => yaSeLeContesto(deps, corredor, suChat) });
}

// ---------- Lo que ella dice de una propuesta ----------

/** "Sí, ya se la mandé": la mandó desde su WhatsApp. Deja la marca, para no proponerla otra vez, y la línea en la Historia. */
export async function propuestaMandada(f: FormData): Promise<Resultado> {
  const { corredor, par } = await parDelFormulario(f);
  if (!par) return NO_ESTA;
  const { cliente, casa } = par;
  const admin = createAdminClient();
  const aviso = `Anotado: ${aQuien(cliente)} ya tiene ${casa.titulo}.`;
  if (!(await marcarPropuesta(admin, "enviada", corredor.id, cliente.id, casa.id))) {
    // Lo dijo antes desde otra pantalla: esta todavía no lo sabía.
    refrescar();
    return bien(aviso);
  }
  let nota: string;
  try {
    nota = await anotarPropuesta(admin, corredor.id, cliente.id, casa);
  } catch (error) {
    // Sin la línea no queda a medias: así puede volver a tocar.
    await quitarMarca(admin, "enviada", corredor.id, cliente.id, casa.id);
    throw error;
  }
  refrescar();
  return bien(aviso, { deshacer: { contacto: cliente.id, casa: casa.id, marca: "enviada", nota, movimiento: cliente.ultima_actividad_at ?? "" } });
}

/** "No le sirve": no se le vuelve a proponer esa casa. */
export async function descartarPropuesta(f: FormData): Promise<Resultado> {
  const { corredor, par } = await parDelFormulario(f);
  if (!par) return NO_ESTA;
  const { cliente, casa } = par;
  const aviso = `Listo: no le propongo ${casa.titulo} a ${aQuien(cliente)}.`;
  const nueva = await marcarPropuesta(createAdminClient(), "no", corredor.id, cliente.id, casa.id);
  refrescar();
  // Si ya estaba, sin «Deshacer»: borraría lo que dijo antes.
  return nueva ? bien(aviso, { deshacer: { contacto: cliente.id, casa: casa.id, marca: "no" } }) : bien(aviso);
}

/** Deshace `propuestaMandada` y `descartarPropuesta`: quita esa marca y, si dejó línea en la Historia, también. */
export async function deshacerPropuesta(f: FormData): Promise<Resultado> {
  const { corredor, par } = await parDelFormulario(f);
  if (!par) return NO_ESTA;
  const marca = dato(f, "marca");
  if (marca !== "enviada" && marca !== "no") return mal("No encontré qué deshacer.");
  const { cliente, casa } = par;
  const admin = createAdminClient();
  await quitarMarca(admin, marca, corredor.id, cliente.id, casa.id);
  const nota = dato(f, "nota");
  if (esCodigo(nota)) await quitarDeHistoria(admin, corredor.id, cliente.id, { id: nota, tipo: "mensaje", empieza: PREFIJO_HISTORIA }, dato(f, "movimiento"));
  refrescar();
  return bien("Listo: vuelve a la lista.");
}
