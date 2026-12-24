import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { clienteConTelefono, escribir, leerCliente, NO_SE_GUARDO, type Caso, type Cliente, type Hecho } from "@/app/panel/clientes/guardar";
import { fechaIso, fechaLocal } from "@/lib/agenda/tiempo";
import { dependenciasPara } from "@/lib/asistente/dependencias";
import type { Dependencias } from "@/lib/asistente/procesar";
import { TEXTO_MAXIMO, type TipoActividad } from "@/lib/crm/actividades";
import { nombreCliente, type Casa } from "@/lib/crm/casas";
import { dudaDeOtroNombre, notaOfrecerOtra, previaDe, type AvisoAlCliente, type PreviaDeVender, type VisitaAbierta } from "@/lib/crm/casas-ciclo";
import { visitasQueVienen } from "@/lib/crm/casas-detalle";
import { textoSinReserva } from "@/lib/crm/casas-historia";
import type { MarcaCasa, MarcaDeCasa } from "@/lib/crm/casas-marcas";
import { leerNombre } from "@/lib/crm/datos-cliente";
import { lasMismas } from "@/lib/crm/deshacer";
import type { Moneda } from "@/lib/crm/dinero";
import { enDias } from "@/lib/crm/seguimiento";
import type { Corredor } from "@/lib/datos/tipos";
import { sincronizarAhora } from "@/lib/google/tareas";
import { ErrorDatos, errorSeguro } from "@/lib/monitoreo/errores";
import { reportarFalla } from "@/lib/monitoreo/fallas";
import { escribirComoCorredor } from "@/lib/panel/acciones";
import { casaCompleta, type CasaCompleta } from "@/lib/panel/casas-datos";
import { limpiarTexto, normalizarTelefono } from "@/lib/panel/formularios";
import { marcaDeCasa, marcarCasa } from "@/lib/panel/marcas-de-casas";
import { bien, mal, type Resultado } from "@/lib/panel/resultado";
import { sellar } from "@/lib/panel/sello";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { CAMPO_ENVIO, claveEnvio, leerEnvio, reclamarEnvio } from "@/lib/panel/una-vez";
import { cambiarVisita, type Vuelta as VueltaDeVisita } from "@/lib/panel/visitas";
import type { EstadoCasa } from "@/lib/sitio/casa-del-sitio";
import { cambiarEstadoDeCasa } from "@/lib/sitio/estado-portal";
import { createAdminClient } from "@/lib/supabase/admin";
import { mismoTelefono } from "@/lib/whatsapp/telefono";

// Lo que comparten las acciones del ciclo de una casa (ciclo-acciones.ts): comprobar con la sesión (RLS) que es del corredor, escribir
// en la casa, en quien la compra o la reserva, en la agenda y en el anuncio, y llevar la cuenta de lo hecho para "Deshacer"
// (ciclo-deshacer.ts). Lo que la sesión no puede cambiar lo escribe el backend, siempre con su corredor_id.

export const NO_ENCONTRE_CASA = "No encontré esa casa. Vuelve a Mis casas y ábrela otra vez.";

type Valores = Record<string, unknown>;

/** Lo que una acción le cambió a un cliente. */
export interface CambioCliente {
  id: string;
  /** Las columnas que cambió, como estaban y como quedaron. */
  antes: Valores;
  despues: Valores;
  /** Los renglones que se anotaron en su Historia. */
  historia: string[];
  /** Su último movimiento, antes y después de anotarlos. null: no se movió. */
  movio: { antes: string | null; despues: string } | null;
}
interface Paso<T> {
  antes: T;
  despues: T;
}

/** Lo que una acción lleva hecho. Viaja sellado al navegador y vuelve si la persona toca "Deshacer". */
export interface VueltaCasa {
  estado?: Paso<EstadoCasa>;
  precio?: Paso<{ precio: number | null; moneda: Moneda }>;
  marca?: { antes: MarcaDeCasa | null; despues: MarcaCasa | null };
  /** Quien la compró o la reservó (`nuevo`: se agregó en ese momento). Si cambió después, no se deshace nada. */
  principal?: CambioCliente & { nombre: string; nuevo: boolean };
  /** A los demás (un recordatorio, un renglón) solo se les repone lo que siga igual. */
  otros: CambioCliente[];
  visitas: { cliente: string; vuelta: VueltaDeVisita }[];
  /** A quiénes ya se les dijo que su visita no va: esas no se reponen a escondidas. */
  avisados: Pick<VisitaAbierta, "clienteId" | "cliente">[];
  anuncios: { id: string; antes: string }[];
  /** La marca de "un toque, un envío": se suelta para que el mismo formulario pueda volver a pedirlo. */
  envio?: string;
}

export interface CasoCasa {
  supabase: SupabaseClient;
  admin: SupabaseClient;
  corredor: Corredor;
  detalle: CasaCompleta;
  casa: Casa;
  ahora: Date;
  /** AAAA-MM-DD en la zona del corredor. */
  hoy: string;
  vuelta: VueltaCasa;
}

export const campo = (f: FormData, k: string) => limpiarTexto(f.get(k)).trim();
/** Una casilla marcada. */
export const marcado = (f: FormData, k: string) => f.get(k) === "si";
export const juntar = (...frases: (string | null | undefined | false | 0)[]) => frases.filter(Boolean).join(" ");
/** Para quién es el sello de "Deshacer": con el de otra casa u otro corredor no abre. */
export const selloDe = (corredorId: string, casaId: string) => `casa:${corredorId}:${casaId}`;

/** Al registro van la operación y el código, nunca los datos de la casa ni de sus clientes. */
export function falla(corredorId: string, operacion: string, error: { code?: string } | unknown) {
  const codigo = (error as { code?: string } | null)?.code;
  reportarFalla("error_casa", { corredorId, error: errorSeguro(error instanceof Error ? error : new ErrorDatos(operacion, codigo, "")) });
}

// --- La casa del formulario ------------------------------------------------------------------------------------------

/** Con la misma hoja abierta, cambiar un dato y volver a mandarla es otro pedido, no un doble toque. */
const loPedido = (f: FormData) => JSON.stringify([...f].filter(([k]) => k !== CAMPO_ENVIO).map(([k, v]) => [k, String(v)]));

/**
 * La casa (`id`), comprobada con la sesión. Un toque, un envío: si este mismo formulario (`envio`) ya se mandó, contesta que quedó
 * hecho y no hace nada; si falla o hay que preguntar algo, lo suelta para que se pueda volver a mandar.
 */
export async function conCasa(accion: string, f: FormData, hacer: (c: CasoCasa) => Promise<Resultado>): Promise<Resultado> {
  const { supabase, corredor } = await sesionConCorredor();
  const id = campo(f, "id");
  let soltar = async () => {};
  try {
    const detalle = await casaCompleta(supabase, corredor, id);
    if (!detalle) return mal(NO_ENCONTRE_CASA);
    const admin = createAdminClient();
    const [codigo, pedido] = [leerEnvio(f), loPedido(f)];
    const turno = await reclamarEnvio(admin, accion, corredor.id, codigo, pedido);
    if (!turno.primero) return bien("Listo, eso ya quedó hecho.");
    soltar = turno.soltar;
    const ahora = new Date();
    const vuelta: VueltaCasa = { otros: [], visitas: [], avisados: [], anuncios: [], ...(codigo ? { envio: claveEnvio(accion, corredor.id, codigo, pedido) } : {}) };
    const r = await hacer({ supabase, admin, corredor, detalle, casa: detalle.casa, ahora, hoy: fechaIso(fechaLocal(ahora, corredor.zona_horaria)), vuelta });
    if (!r.ok) await soltar();
    return r;
  } catch (error) {
    await soltar();
    falla(corredor.id, accion, error);
    return mal(NO_SE_GUARDO);
  }
}

/** Contesta que salió bien, con lo necesario para deshacerlo (`deshacerCiclo`). */
export function listo(c: CasoCasa, aviso: string): Resultado {
  revalidatePath("/panel", "layout");
  const vuelta = sellar(selloDe(c.corredor.id, c.casa.id), c.vuelta, c.ahora);
  return bien(aviso, vuelta ? { deshacer: { casa: c.casa.id, vuelta } } : {});
}

/** Qué va a pasar si se vende, y el chat de cada quien. Solo lee. */
export async function leerPrevia(c: Pick<CasoCasa, "supabase" | "corredor" | "detalle" | "ahora">): Promise<{ previa: PreviaDeVender; chats: Map<string, { id: string; escribio: string | null }> }> {
  const vienen = visitasQueVienen(c.detalle.visitas, c.ahora);
  const chats = new Map<string, { id: string; escribio: string | null }>();
  const porGoogle = new Set<string>();
  if (vienen.length) {
    const de = (tabla: string, columnas: string) => c.supabase.from(tabla).select(columnas).eq("corredor_id", c.corredor.id);
    const [conv, citas] = await Promise.all([
      de("conversaciones", "id, contacto_id, ultimo_mensaje_cliente_at").in("contacto_id", [...new Set(vienen.map((v) => v.clienteId))]).order("updated_at", { ascending: false }),
      de("citas", "id, calendario_sincronizado_at, contactos(email)").in("id", vienen.flatMap((v) => v.id ?? [])),
    ]);
    const error = conv.error ?? citas.error;
    if (error) throw new ErrorDatos("alrededor_de_la_casa", error.code, "");
    for (const f of (conv.data ?? []) as unknown as { id: string; contacto_id: string; ultimo_mensaje_cliente_at: string | null }[]) {
      if (!chats.has(f.contacto_id)) chats.set(f.contacto_id, { id: f.id, escribio: f.ultimo_mensaje_cliente_at });
    }
    for (const v of (citas.data ?? []) as unknown as { id: string; calendario_sincronizado_at: string | null; contactos: { email: string | null } | { email: string | null }[] | null }[]) {
      const cliente = Array.isArray(v.contactos) ? v.contactos[0] : v.contactos;
      if (v.calendario_sincronizado_at && cliente?.email) porGoogle.add(v.id);
    }
  }
  return { previa: previaDe(c.detalle, { chats, porGoogle, comisionPct: c.corredor.comision_pct ?? 5, ahora: c.ahora, zona: c.corredor.zona_horaria }), chats };
}

// --- La casa ---------------------------------------------------------------------------------------------------------

/** Le cambia el estado. Devuelve por qué no se pudo (su sitio web puede no dejar volver a ofrecerla), o null. */
export async function ponerEstado(c: CasoCasa, estado: EstadoCasa): Promise<string | null> {
  if (c.casa.estado === estado) return null;
  const r = await cambiarEstadoDeCasa(c.supabase, c.admin, c.corredor.id, c.casa, estado);
  if (!r.ok) return r.aviso;
  c.vuelta.estado = { antes: c.casa.estado, despues: estado };
  return null;
}

/** Lo que seguía falló: la casa vuelve a como estaba. false si no se pudo. */
export async function devolverEstado(c: CasoCasa): Promise<boolean> {
  if (!c.vuelta.estado) return true;
  return (await cambiarEstadoDeCasa(c.supabase, c.admin, c.corredor.id, c.casa, c.vuelta.estado.antes)).ok;
}

export const leerMarca = (c: CasoCasa) => marcaDeCasa(c.admin, c.corredor.id, c.casa.id);

/** Deja por qué ya no se ofrece, o lo quita (null). `antes`: la que tenía. false si no quedó guardado. */
export async function ponerMarca(c: CasoCasa, antes: MarcaDeCasa | null, marca: MarcaCasa | null): Promise<boolean> {
  if ((antes?.marca ?? null) === marca) return true;
  if (!(await marcarCasa(c.admin, c.corredor.id, c.casa.id, marca))) return false;
  c.vuelta.marca = { antes, despues: marca };
  return true;
}

/** Pausa sus anuncios publicados o vencidos. Uno preparado se queda como está: nunca salió. */
export async function pausarAnuncios(c: CasoCasa): Promise<"pausado" | "fallo" | "ninguno"> {
  const { data, error } = await c.supabase.from("anuncios_e24").select("id, estado").eq("corredor_id", c.corredor.id).eq("propiedad_id", c.casa.id).in("estado", ["activo", "vencido"]);
  if (error) falla(c.corredor.id, "leer_anuncios", error);
  let fallo = !!error;
  for (const a of (data ?? []) as { id: string; estado: string }[]) {
    const r = await c.admin.from("anuncios_e24").update({ estado: "pausado" }).eq("corredor_id", c.corredor.id).eq("id", a.id).eq("estado", a.estado).select("id");
    if (r.error) falla(c.corredor.id, "pausar_anuncio", r.error);
    fallo ||= !!r.error;
    if (r.data?.length) c.vuelta.anuncios.push({ id: a.id, antes: a.estado });
  }
  return fallo ? "fallo" : c.vuelta.anuncios.length ? "pausado" : "ninguno";
}

// --- Sus clientes -------------------------------------------------------------------------------------------------------

export interface Persona {
  /** null: todavía no está en la lista. */
  cliente: Cliente | null;
  nombre: string | null;
  telefono: string | null;
  /** Lo que conviene contarle al final. */
  frase: string | null;
  /** Lo que hay que preguntarle antes: el teléfono es de alguien que se llama de otra forma. */
  duda: string | null;
}

/**
 * Quién la compra o la reserva: `cliente` (id) si `quien` es "cliente"; si no, `nombre` y `telefono`. Un teléfono que ya está en la
 * lista es esa persona. `sinTelefono`: el nombre de alguien a quien así no se puede guardar.
 */
export async function leerPersona(c: CasoCasa, f: FormData): Promise<{ persona: Persona } | { falta: Resultado } | { sinTelefono: string }> {
  const falta = (error: string, donde: string) => ({ falta: mal(error, donde) });
  if (campo(f, "quien") === "cliente") {
    if (!campo(f, "cliente")) return falta("Elige el cliente de la lista.", "cliente");
    const leido = await leerCliente(c.supabase, c.corredor.id, campo(f, "cliente"));
    return leido.ok ? { persona: { cliente: leido.cliente, nombre: null, telefono: null, frase: null, duda: null } } : falta(leido.motivo, "cliente");
  }
  const nombre = leerNombre(f.get("nombre"));
  if (!nombre.ok || !nombre.valor) return falta(nombre.ok ? "Escribe su nombre." : nombre.motivo, "nombre");
  const escrito = campo(f, "telefono");
  if (!escrito) return { sinTelefono: nombre.valor };
  const telefono = normalizarTelefono(escrito);
  if (!telefono) return falta("Revisa el teléfono: 8 números, o con + y el código si es de otro país, así: +1 305 555 0199.", "telefono");
  const ya = await clienteConTelefono(c.supabase, c.corredor.id, telefono);
  if (ya?.es_corredor || mismoTelefono(c.corredor.whatsapp_corredor ?? "", telefono)) return falta("Ese es tu número: escribe el del cliente.", "telefono");
  const frase = !ya
    ? `Agregué a ${nombre.valor} a tus clientes.`
    : ya.nombre
      ? `Ese teléfono ya era de ${ya.nombre}: quedó a su nombre.`
      : `Ese teléfono ya estaba en tus clientes, sin nombre: le puse ${nombre.valor}.`;
  return { persona: { cliente: ya, nombre: nombre.valor, telefono, frase, duda: ya?.nombre ? dudaDeOtroNombre(nombre.valor, ya.nombre) : null } };
}

/** Lo agrega con esas columnas ya puestas. Si le escribió a la asistente en ese mismo instante, ya está: se le ponen a él. */
async function agregar(c: CasoCasa, p: Persona, operacion: string, columnas: Valores): Promise<{ caso: Caso; hecho: Hecho; nuevo: boolean } | null> {
  const { data, error } = await c.admin
    .from("contactos")
    .insert({ corredor_id: c.corredor.id, nombre: p.nombre, telefono: p.telefono, origen: "otro", ...columnas })
    .select()
    .single();
  if (data) {
    const cliente = data as Cliente;
    // Deshacer no lo quita (puede haber escrito mientras tanto): queda como cualquier cliente recién agregado.
    const antes = lasMismas(columnas, { etapa: "nuevo", etapa_at: cliente.created_at, cierre_moneda: "USD" });
    return { caso: { ...c, cliente }, hecho: { antes, despues: lasMismas(columnas, cliente), historia: [] }, nuevo: true };
  }
  const ya = error?.code === "23505" && p.telefono ? await clienteConTelefono(c.supabase, c.corredor.id, p.telefono) : null;
  if (ya && !ya.es_corredor) return cambiar(c, ya, p.nombre, operacion, columnas);
  falla(c.corredor.id, operacion, error);
  return null;
}

async function cambiar(c: CasoCasa, cliente: Cliente, nombre: string | null, operacion: string, columnas: Valores): Promise<{ caso: Caso; hecho: Hecho; nuevo: boolean } | null> {
  const caso = { ...c, cliente };
  const hecho = await escribir(caso, operacion, { ...columnas, ...(!cliente.nombre && nombre ? { nombre } : {}) });
  return hecho && { caso, hecho, nuevo: false };
}

/** Un renglón igual en la Historia de cada uno. Si falla, lo demás ya quedó: se avisa a soporte. */
async function anotar(c: CasoCasa, contactos: string[], tipo: TipoActividad, texto: string): Promise<{ id: string; contacto_id: string; created_at: string }[]> {
  const { data, error } = await c.admin
    .from("actividades")
    .insert(contactos.map((contacto_id) => ({ corredor_id: c.corredor.id, contacto_id, tipo, texto: texto.slice(0, TEXTO_MAXIMO), autor: "corredor" })))
    .select("id, contacto_id, created_at");
  if (error) falla(c.corredor.id, "anotar_historia", error);
  return (data ?? []) as { id: string; contacto_id: string; created_at: string }[];
}

/**
 * Le pone esas columnas a quien la compra o la reserva, agregándolo si es nuevo, y lo anota en su Historia. null si no se guardó
 * nada. `anotado: false`: se guardó, pero algún renglón no.
 */
export async function guardarPersona(
  c: CasoCasa,
  p: Persona,
  operacion: string,
  columnas: Valores,
  historia: { tipo: TipoActividad; texto: string }[],
): Promise<{ id: string; nombre: string; anotado: boolean } | null> {
  const r = p.cliente ? await cambiar(c, p.cliente, p.nombre, operacion, columnas) : await agregar(c, p, operacion, columnas);
  if (!r) return null;
  const { cliente } = r.caso;
  const nombre = nombreCliente({ nombre: cliente.nombre ?? p.nombre, telefono: cliente.telefono });
  // Uno por uno: la Historia se ordena por la hora en que se anotó.
  const renglones: { id: string; created_at: string }[] = [];
  for (const h of historia) renglones.push(...(await anotar(c, [cliente.id], h.tipo, h.texto)));
  const ultimo = renglones.at(-1);
  c.vuelta.principal = {
    id: cliente.id,
    nombre,
    antes: r.hecho.antes,
    despues: r.hecho.despues,
    historia: renglones.map((h) => h.id),
    movio: ultimo ? { antes: cliente.ultima_actividad_at, despues: ultimo.created_at } : null,
    nuevo: r.nuevo,
  };
  return { id: cliente.id, nombre, anotado: renglones.length === historia.length };
}

/** Lo anota a cada uno sin contarlo como un movimiento suyo: nadie habló con ellos, y sus días sin contestar siguen corriendo. */
export async function anotarAparte(c: CasoCasa, clientes: string[], texto: string): Promise<void> {
  if (clientes.length === 0) return;
  const { data, error } = await c.supabase.from("contactos").select("id, ultima_actividad_at").eq("corredor_id", c.corredor.id).in("id", clientes);
  if (error) return falla(c.corredor.id, "leer_movimientos", error);
  const estaba = new Map((data as { id: string; ultima_actividad_at: string | null }[]).map((x) => [x.id, x.ultima_actividad_at]));
  const devolver = async ({ id, contacto_id, created_at }: { id: string; contacto_id: string; created_at: string }) => {
    const antes = estaba.get(contacto_id) ?? null;
    const r = await c.admin.from("contactos").update({ ultima_actividad_at: antes }).eq("corredor_id", c.corredor.id).eq("id", contacto_id).eq("ultima_actividad_at", created_at);
    if (r.error) falla(c.corredor.id, "devolver_movimiento", r.error);
    c.vuelta.otros.push({ id: contacto_id, antes: {}, despues: {}, historia: [id], movio: r.error ? { antes, despues: created_at } : null });
  };
  await Promise.all((await anotar(c, [...estaba.keys()], "nota", texto)).map(devolver));
}

/** A quien la tenía reservada se le anota que ya no. Devuelve su nombre, o null si nadie la tenía (o es `menos`). */
export async function soltarReserva(c: CasoCasa, menos: string | null = null): Promise<string | null> {
  const { clienteId, cliente, anotada } = c.casa.reserva ?? {};
  if (!anotada || !clienteId || !cliente || clienteId === menos) return null;
  await anotarAparte(c, [clienteId], textoSinReserva(c.casa));
  return cliente;
}

/** Mañana, "Ofrecerle otra casa", a quien no tenga ya un recordatorio. null si no se pudo. */
export async function recordarOfrecerOtra(c: CasoCasa, otros: PreviaDeVender["otros"]): Promise<{ puestos: string[]; yaTenian: string[] } | null> {
  if (otros.length === 0) return { puestos: [], yaTenian: [] };
  const ids = otros.map((o) => o.id);
  const columnas = "id, seguimiento_fecha, seguimiento_nota";
  const antes = await c.supabase.from("contactos").select(columnas).eq("corredor_id", c.corredor.id).in("id", ids);
  const r = antes.error
    ? antes
    : await c.supabase
        .from("contactos")
        .update({ seguimiento_fecha: enDias(c.hoy, 1), seguimiento_nota: notaOfrecerOtra(c.casa).slice(0, TEXTO_MAXIMO) })
        .eq("corredor_id", c.corredor.id)
        .in("id", ids)
        .is("seguimiento_fecha", null)
        .select(columnas);
  if (r.error) {
    falla(c.corredor.id, "recordar_ofrecer_otra", r.error);
    return null;
  }
  const puestos = new Map((r.data as ({ id: string } & Valores)[]).map(({ id, ...despues }) => [id, despues]));
  for (const o of otros) {
    const despues = puestos.get(o.id);
    const estaba = (antes.data as ({ id: string } & Valores)[]).find((x) => x.id === o.id);
    if (despues && estaba) c.vuelta.otros.push({ id: o.id, antes: lasMismas(despues, estaba), despues, historia: [], movio: null });
  }
  return { puestos: otros.filter((o) => puestos.has(o.id)).map((o) => o.nombre), yaTenian: otros.filter((o) => !puestos.has(o.id)).map((o) => o.nombre) };
}

// --- Sus visitas ---------------------------------------------------------------------------------------------------------

/** Le dice al cliente que la casa ya no está, sin quitarle el chat a la asistente. */
async function avisarle(c: CasoCasa, deps: Dependencias, v: VisitaAbierta, chat: string | undefined): Promise<AvisoAlCliente> {
  if (v.noSeLeEscribe || !chat) return "no";
  try {
    return (await escribirComoCorredor(deps, c.corredor, chat, v.mensaje, { tomarControl: false })).ok ? "si" : "no";
  } catch (error) {
    falla(c.corredor.id, "avisar_visita_cancelada", error);
    return "no_se";
  }
}

/** Las cancela una por una y, si se pidió, le avisa a cada quien. Lo que falle no corta lo demás: se dice. */
export async function cancelarVisitas(
  c: CasoCasa,
  visitas: VisitaAbierta[],
  chats: ReadonlyMap<string, { id: string }>,
  avisar: boolean,
): Promise<{ canceladas: (VisitaAbierta & { aviso: AvisoAlCliente })[]; fallaron: VisitaAbierta[] }> {
  const canceladas: (VisitaAbierta & { aviso: AvisoAlCliente })[] = [];
  const fallaron: VisitaAbierta[] = [];
  const deps = dependenciasPara(c.corredor);
  for (const v of visitas) {
    // El aviso de siempre solo dice que se cancela; el de aquí, que la casa ya no está.
    const r = await cambiarVisita(deps, c.admin, c.corredor, v.id, "cancelada", false).catch((error: unknown) => {
      falla(c.corredor.id, "cancelar_visita", error);
      return null;
    });
    if (!r?.ok) {
      fallaron.push(v);
      continue;
    }
    const aviso = avisar ? await avisarle(c, deps, v, chats.get(v.clienteId)?.id) : null;
    if (aviso === "si" || aviso === "no_se") c.vuelta.avisados.push({ clienteId: v.clienteId, cliente: v.cliente });
    else if (r.vuelta) c.vuelta.visitas.push({ cliente: v.cliente, vuelta: r.vuelta });
    canceladas.push({ ...v, aviso });
  }
  if (canceladas.length) after(() => sincronizarAhora(createAdminClient(), c.corredor));
  return { canceladas, fallaron };
}
