"use server";

import { revalidatePath } from "next/cache";
import { dependenciasPara } from "@/lib/asistente/dependencias";
import { chatParaEscribir, ventanaDelCliente } from "@/lib/crm/propuestas";
import type { Corredor, Foto, VarianteFoto } from "@/lib/datos/tipos";
import { fichaDePropiedad } from "@/lib/fichas/comando";
import { MAX_VARIANTES, sinVariante } from "@/lib/fotos/variantes";
import { ErrorDatos } from "@/lib/monitoreo/errores";
import { enviarAdjuntosComoCorredor, escribirComoCorredor, mensajeParaCliente } from "@/lib/panel/acciones";
import { contextosDe, esCodigo } from "@/lib/panel/chat";
import { aQuien, dudaPorVisita, enviadoA } from "@/lib/panel/chat-reglas";
import { MAX_FOTOS_PROPIEDAD, ordenarFotos } from "@/lib/panel/formularios";
import { anotarPropuesta, marcarPropuesta } from "@/lib/panel/propuestas";
import { NO_LO_MANDES_OTRA_VEZ, conVisita, leerChatPropio, sinCortar, yaSeLeContesto } from "@/lib/panel/resolver-chat";
import { bien, esSeguro, mal, type Resultado } from "@/lib/panel/resultado";
import { abrir, sellar } from "@/lib/panel/sello";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { hayTurnoPorMinuto } from "@/lib/panel/turno-ia";
import { leerEnvio, reclamarEnvio } from "@/lib/panel/una-vez";
import { ordenarSegun, quitarFotos, reponerFotos, reponerVariante, type FotoQuitada } from "@/lib/propiedades/orden-fotos";
import { MOTIVO_FOTOS_DEL_SITIO, mandaElSitio, pisaLasFotos } from "@/lib/sitio/casa-del-sitio";
import { estadoEnElSitio } from "@/lib/sitio/estado-portal";
import { createAdminClient } from "@/lib/supabase/admin";

// Lo que se hace desde la ficha de la casa sin moverla: el orden de las fotos, quitarlas (con Deshacer) y mandarle a un cliente la ficha
// en PDF o el enlace. Primero se comprueba con la sesión (RLS) que la casa es suya; las fotos las escribe el backend.

const dato = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const NO_ESTA = mal("No encontré esa casa.");
const YA_NO_SE_DESHACE = mal("Ya pasó mucho tiempo para deshacerlo.");

interface CasaPropia {
  id: string;
  codigo: string;
  titulo: string;
  estado: string;
  fotos: Foto[];
}

async function casaPropia(id: string) {
  const { supabase, corredor } = await sesionConCorredor();
  if (!esCodigo(id)) return null;
  const { data, error } = await supabase.from("propiedades").select("id, codigo, titulo, estado, fotos").eq("corredor_id", corredor.id).eq("id", id).maybeSingle();
  if (error) throw new ErrorDatos("leer_casa_de_la_ficha", error.code, "");
  if (!data) return null;
  const casa: CasaPropia = { ...(data as CasaPropia), titulo: String(data.titulo).trim(), fotos: ordenarFotos((data.fotos as Foto[] | null) ?? []) };
  return { supabase, corredor, casa };
}
type Propia = NonNullable<Awaited<ReturnType<typeof casaPropia>>>;

const direcciones = (escrito: string): string[] => {
  try {
    const lista: unknown = JSON.parse(escrito);
    return Array.isArray(lista) ? lista.filter((u): u is string => typeof u === "string").slice(0, MAX_FOTOS_PROPIEDAD * 2) : [];
  } catch {
    return [];
  }
};

/** Las del sitio y su orden los vuelve a poner la importación: guardarlos aquí sería perderlos en minutos. Devuelve por qué no, o null. */
async function porQueNoSeTocan({ supabase, corredor, casa }: Propia, fotos: Foto[]): Promise<string | null> {
  return pisaLasFotos(casa.fotos, fotos) && mandaElSitio(await estadoEnElSitio(supabase, corredor.id, casa.codigo)) ? MOTIVO_FOTOS_DEL_SITIO : null;
}

async function guardarFotos({ corredor, casa }: Propia, fotos: Foto[]) {
  const { error } = await createAdminClient().from("propiedades").update({ fotos }).eq("corredor_id", corredor.id).eq("id", casa.id);
  if (error) throw new ErrorDatos("guardar_fotos_de_la_ficha", error.code, "");
  revalidatePath("/panel", "layout");
}

// ---------- Fotos ----------

/** El orden que quedó al soltar una foto. `orden`: sus direcciones, en JSON. Sirve también para deshacer: ahí viene con `vuelta`. */
export async function ordenarFotosCasa(f: FormData): Promise<Resultado> {
  const x = await casaPropia(dato(f, "id"));
  if (!x) return NO_ESTA;
  const fotos = ordenarSegun(x.casa.fotos, direcciones(dato(f, "orden")));
  if (!fotos) return mal("No encontré esas fotos: recarga la página.");
  const antes = x.casa.fotos.map((foto) => foto.url);
  if (fotos.every((foto, i) => foto.url === antes[i])) return bien();
  const motivo = await porQueNoSeTocan(x, fotos);
  if (motivo) return mal(motivo);
  await guardarFotos(x, fotos);
  if (dato(f, "vuelta")) return bien("Listo, quedaron como estaban.");
  return bien(fotos[0]?.url === antes[0] ? "Listo, quedó en ese orden." : "Listo, cambió la foto principal.", { deshacer: { id: x.casa.id, orden: JSON.stringify(antes), vuelta: "si" } });
}

const deQuitadas = (x: Propia) => `fotos_quitadas:${x.corredor.id}:${x.casa.id}`;

/** Quita una o varias. El archivo queda en el bucket: no se borra nada que ya se haya compartido, y deshacer las devuelve enteras. */
export async function quitarFotosCasa(f: FormData): Promise<Resultado> {
  const x = await casaPropia(dato(f, "id"));
  if (!x) return NO_ESTA;
  const { quedan, quitadas } = quitarFotos(x.casa.fotos, direcciones(dato(f, "urls")));
  // Ya no están: la quitó antes desde otra pantalla.
  if (quitadas.length === 0) return bien("Esa foto ya no estaba.");
  const motivo = await porQueNoSeTocan(x, quedan);
  if (motivo) return mal(motivo);
  await guardarFotos(x, quedan);
  const sello = sellar(deQuitadas(x), quitadas);
  return bien(quitadas.length === 1 ? "Quité la foto." : `Quité ${quitadas.length} fotos.`, sello ? { deshacer: { id: x.casa.id, sello } } : undefined);
}

export async function reponerFotosCasa(f: FormData): Promise<Resultado> {
  const x = await casaPropia(dato(f, "id"));
  if (!x) return NO_ESTA;
  const quitadas = abrir<FotoQuitada[]>(deQuitadas(x), dato(f, "sello"));
  if (!quitadas) return YA_NO_SE_DESHACE;
  const { fotos, repuestas, sobran } = reponerFotos(x.casa.fotos, quitadas);
  if (repuestas) await guardarFotos(x, fotos);
  if (sobran) return mal(`No caben todas: son hasta ${MAX_FOTOS_PROPIEDAD} fotos por casa.`);
  return bien(quitadas.length === 1 ? "Listo, la foto volvió a su lugar." : "Listo, volvieron a su lugar.");
}

const deIlustrativa = (x: Propia) => `ilustrativa_quitada:${x.corredor.id}:${x.casa.id}`;
type IlustrativaQuitada = { url: string; variante: VarianteFoto; lugar: number };

/** Quita una versión ilustrativa. La foto y su mejorada no se tocan. */
export async function quitarIlustrativa(f: FormData): Promise<Resultado> {
  const x = await casaPropia(dato(f, "id"));
  if (!x) return NO_ESTA;
  const url = dato(f, "url");
  const cual = dato(f, "variante");
  const fotos = x.casa.fotos.map((foto) => ({ ...foto }));
  const suyas = fotos.find((foto) => foto.url === url)?.variantes ?? [];
  const lugar = suyas.findIndex((v) => v.url === cual);
  const variante = suyas[lugar];
  if (!variante || !sinVariante(fotos, url, cual)) return bien("Esa imagen ya no estaba.");
  await guardarFotos(x, fotos);
  const sello = sellar(deIlustrativa(x), { url, variante, lugar } satisfies IlustrativaQuitada);
  return bien("Quité la imagen. Tu foto sigue igual.", sello ? { deshacer: { id: x.casa.id, sello } } : undefined);
}

export async function reponerIlustrativa(f: FormData): Promise<Resultado> {
  const x = await casaPropia(dato(f, "id"));
  if (!x) return NO_ESTA;
  const quitada = abrir<IlustrativaQuitada>(deIlustrativa(x), dato(f, "sello"));
  if (!quitada) return YA_NO_SE_DESHACE;
  await guardarFotos(x, reponerVariante(x.casa.fotos, quitada.url, quitada.variante, quitada.lugar, MAX_VARIANTES));
  return bien("Listo, volvió la imagen.");
}

// ---------- Mandársela a un cliente ----------

/**
 * La ficha en PDF o el enlace de la casa, por el número de la asistente y sin quitarle el chat (las fotos con su texto salen por
 * `enviarCasa`). Cuenta como habérsela propuesto: queda en la Historia del cliente y no se le vuelve a sugerir.
 */
export async function mandarFichaOEnlace(f: FormData): Promise<Resultado> {
  const x = await casaPropia(dato(f, "casa"));
  if (!x) return NO_ESTA;
  const { supabase, corredor, casa } = x;
  const contacto = dato(f, "contacto");
  const cliente = esCodigo(contacto) ? await leerCliente(supabase, corredor.id, contacto) : null;
  if (!cliente) return mal("No encontré ese cliente.");
  if (casa.estado !== "activa") return mal(`${casa.titulo} ya no está entre tus casas activas.`);
  const comoFicha = dato(f, "forma") === "ficha";
  const texto = String(f.get("texto") ?? "").trim();
  if (texto || !comoFicha) {
    const revisado = mensajeParaCliente(texto);
    if (!revisado.ok) return mal(revisado.motivo, "texto");
  }
  const suyo = chatParaEscribir(cliente.conversaciones);
  const chat = suyo && (await leerChatPropio(supabase, corredor.id, suyo.id));
  const ventana = ventanaDelCliente(chat?.ultimo_mensaje_cliente_at ?? null, new Date());
  if (!chat || ventana.razon) return mal(ventana.razon ?? "No encontré su chat.");
  const visita = conVisita(chat, new Date());
  if (visita && !esSeguro(f)) {
    const contexto = await contextosDe(supabase, corredor, [visita.accion]);
    return mal(dudaPorVisita(visita.accion, contexto(visita.accion), corredor.nombre_asistente ?? "Patty", "mandas la casa"), undefined, { seguir: "Mandar la casa" });
  }

  const admin = createAdminClient();
  const turno = await reclamarEnvio(admin, comoFicha ? "casa_ficha" : "casa_enlace", corredor.id, leerEnvio(f), `${cliente.id}\n${casa.id}\n${texto}`);
  if (!turno.primero) return bien(enviadoA(cliente));
  const deps = dependenciasPara(corredor);
  let salio: Awaited<ReturnType<typeof escribirComoCorredor>>;
  try {
    if (!(await hayTurnoPorMinuto("turno_propuesta", corredor.id, 6))) salio = { ok: false, motivo: "Muchos envíos seguidos. Espera un minuto." };
    else salio = comoFicha ? await mandarFicha(deps, corredor, chat.id, casa.codigo, texto) : await escribirComoCorredor(deps, corredor, chat.id, texto, { tomarControl: false });
  } catch (error) {
    // Solo falla así antes de mandarlo: el mismo formulario puede volver a intentarlo.
    await turno.soltar();
    throw error;
  }
  if (!salio.ok) {
    await turno.soltar();
    return mal(salio.motivo, "texto");
  }
  // Ya le llegó: cada cosa se intenta aunque otra falle, para que nunca se lo mande dos veces.
  const guardado = [
    await sinCortar(corredor.id, () => marcarPropuesta(admin, "enviada", corredor.id, cliente.id, casa.id)),
    await sinCortar(corredor.id, () => anotarPropuesta(admin, corredor.id, cliente.id, casa)),
    await yaSeLeContesto(deps, corredor, chat),
  ].every(Boolean);
  revalidatePath("/panel", "layout");
  const aviso = comoFicha ? `Le mandé la ficha a ${aQuien(cliente)}.` : enviadoA(cliente);
  return bien(salio.sinAnotar || !guardado ? `${aviso} ${NO_LO_MANDES_OTRA_VEZ}` : aviso);
}

async function mandarFicha(deps: ReturnType<typeof dependenciasPara>, corredor: Corredor, chat: string, codigo: string, texto: string) {
  const ficha = await fichaDePropiedad(deps, corredor, codigo);
  if (ficha.tipo !== "pdf") return { ok: false as const, motivo: ficha.texto };
  return enviarAdjuntosComoCorredor(deps, corredor, chat, [{ clase: "pdf", url: ficha.url, nombre: ficha.nombreArchivo }], texto, { tomarControl: false });
}

async function leerCliente(supabase: Propia["supabase"], corredorId: string, id: string) {
  const { data, error } = await supabase
    .from("contactos")
    .select("id, nombre, telefono, conversaciones(id, estado, ultimo_mensaje_cliente_at)")
    .eq("corredor_id", corredorId)
    .eq("id", id)
    .eq("es_corredor", false)
    .maybeSingle();
  if (error) throw new ErrorDatos("leer_cliente_para_mandarle", error.code, "");
  return data as { id: string; nombre: string | null; telefono: string; conversaciones: { id: string; estado: string; ultimo_mensaje_cliente_at: string | null }[] } | null;
}
