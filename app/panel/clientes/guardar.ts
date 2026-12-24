import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { etiquetaHorario } from "@/lib/agenda/formato";
import { fechaIso, fechaLocal } from "@/lib/agenda/tiempo";
import { TEXTO_MAXIMO, type TipoActividad } from "@/lib/crm/actividades";
import type { FilaCliente } from "@/lib/crm/cartera";
import type { CasaDelCierre } from "@/lib/crm/cerrar";
import { abrirVuelta, comoSigue, lasMismas, sellarVuelta, type Vuelta } from "@/lib/crm/deshacer";
import type { ClienteParaUnir } from "@/lib/crm/unir";
import { avisoCanceladas, avisoLeQuedan, NO_SE_CANCELARON, visitasQueVienen, type FilaVisitaDelCliente, type VisitaQueViene } from "@/lib/crm/visitas-canceladas";
import type { Corredor } from "@/lib/datos/tipos";
import { ErrorDatos, errorSeguro } from "@/lib/monitoreo/errores";
import { reportarFalla } from "@/lib/monitoreo/fallas";
import { bien, mal, type Resultado } from "@/lib/panel/resultado";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { esCodigoDelSitio } from "@/lib/sitio/casa-del-sitio";
import { cambiarEstadoDeCasa } from "@/lib/sitio/estado-portal";
import { createAdminClient } from "@/lib/supabase/admin";

// Lo que comparten las acciones de un cliente (acciones.ts): comprobar con la sesión (RLS) que es del corredor, escribir solo en su
// fila, anotar en la Historia y dejar listo "Deshacer". Lo que la sesión no puede cambiar (la venta, la oferta, la Historia, las
// visitas) lo escribe el backend, siempre con su corredor_id.

export const NO_SE_GUARDO = "No se pudo guardar. Vuelve a intentarlo.";
const NO_ENCONTRE = "No encontré ese cliente. Vuelve a la lista y ábrelo otra vez.";
const NO_SE_DESHACE = "Ya no se puede deshacer. Cámbialo a mano en su ficha.";

const COLUMNAS =
  "id, nombre, telefono, email, origen, anuncio_id, notas, busca, etapa, etapa_at, created_at, ultima_actividad_at, seguimiento_fecha, seguimiento_nota, motivo_perdida, propiedad_interes_id, oferta_monto, oferta_moneda, cierre_propiedad_id, cierre_precio, cierre_comision, cierre_moneda, cierre_at, es_corredor";
/** Las que la sesión del corredor puede cambiar (permiso por columna en la base). */
const DE_LA_SESION = new Set(["busca", "email", "etapa", "etapa_at", "motivo_perdida", "nombre", "notas", "seguimiento_fecha", "seguimiento_nota"]);

type Valores = Record<string, unknown>;
export type Cliente = FilaCliente & ClienteParaUnir & { es_corredor: boolean };

export interface Caso {
  supabase: SupabaseClient;
  corredor: Corredor;
  cliente: Cliente;
  ahora: Date;
  /** AAAA-MM-DD en la zona del corredor. */
  hoy: string;
}

export const esId = (v: string) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v);

/** Al registro van la operación y el código, nunca los datos del cliente. */
export function registrar(operacion: string, corredorId: string, codigo: string | undefined) {
  console.error(JSON.stringify({ evento: "error_cliente", corredorId, error: errorSeguro(new ErrorDatos(operacion, codigo, "")) }));
}

export async function leerCliente(supabase: SupabaseClient, corredorId: string, id: string): Promise<{ ok: true; cliente: Cliente } | { ok: false; motivo: string }> {
  if (!esId(id)) return { ok: false, motivo: NO_ENCONTRE };
  const { data, error } = await supabase.from("contactos").select(COLUMNAS).eq("corredor_id", corredorId).eq("id", id).maybeSingle();
  if (error) {
    registrar("leer_cliente", corredorId, error.code);
    return { ok: false, motivo: NO_SE_GUARDO };
  }
  const cliente = data as unknown as Cliente | null;
  // El propio corredor tiene su fila porque también escribe por WhatsApp: no es un cliente.
  return cliente && !cliente.es_corredor ? { ok: true, cliente } : { ok: false, motivo: NO_ENCONTRE };
}

/** Quien tenga ese teléfono (también la fila del propio corredor), o null. */
export async function clienteConTelefono(supabase: SupabaseClient, corredorId: string, telefono: string): Promise<Cliente | null> {
  const { data, error } = await supabase.from("contactos").select(COLUMNAS).eq("corredor_id", corredorId).eq("telefono", telefono).maybeSingle();
  if (error) registrar("buscar_telefono", corredorId, error.code);
  return data as unknown as Cliente | null;
}

/** El cliente del formulario (`cliente`, o `id` en las pantallas viejas), comprobado con la sesión. */
export async function conCliente(f: FormData, hacer: (c: Caso) => Promise<Resultado>): Promise<Resultado> {
  const { supabase, corredor } = await sesionConCorredor();
  const leido = await leerCliente(supabase, corredor.id, String(f.get("cliente") ?? f.get("id") ?? ""));
  if (!leido.ok) return mal(leido.motivo);
  const ahora = new Date();
  return hacer({ supabase, corredor, cliente: leido.cliente, ahora, hoy: fechaIso(fechaLocal(ahora, corredor.zona_horaria)) });
}

export async function casaPropia(c: Pick<Caso, "supabase" | "corredor">, id: string | null | undefined): Promise<CasaDelCierre | null> {
  if (!id || !esId(id)) return null;
  const { data, error } = await c.supabase
    .from("propiedades")
    .select("id, codigo, titulo, precio, moneda, operacion, estado")
    .eq("corredor_id", c.corredor.id)
    .eq("id", id)
    .maybeSingle();
  if (error) registrar("leer_casa", c.corredor.id, error.code);
  return data as unknown as CasaDelCierre | null;
}

/** Lo que la acción lleva hecho: con esto se arma "Deshacer". */
export interface Hecho {
  antes: Valores;
  despues: Valores;
  historia: { id: string; cuando: string }[];
  casa?: Vuelta["casa"];
  visitas?: Vuelta["visitas"];
}

/** Escribe esas columnas del cliente. null si no se guardó nada. */
export async function escribir(c: Caso, operacion: string, columnas: Valores): Promise<Hecho | null> {
  const antes = lasMismas(columnas, c.cliente);
  if (Object.keys(columnas).length === 0) return { antes, despues: {}, historia: [] };
  const db = Object.keys(columnas).every((k) => DE_LA_SESION.has(k)) ? c.supabase : createAdminClient();
  const { data, error } = await db.from("contactos").update(columnas).eq("corredor_id", c.corredor.id).eq("id", c.cliente.id).select(COLUMNAS).maybeSingle();
  if (error || !data) {
    registrar(operacion, c.corredor.id, error?.code ?? "sin_fila");
    return null;
  }
  // Como quedó de verdad: la base redondea los montos.
  return { antes, despues: lasMismas(columnas, data), historia: [] };
}

/** Un renglón en la Historia. Si falla, lo demás ya quedó guardado: se avisa a soporte en vez de decir que no se guardó nada. */
export async function anotarEn(c: Caso, hecho: Hecho, tipo: TipoActividad, texto: string): Promise<boolean> {
  const { data, error } = await createAdminClient()
    .from("actividades")
    .insert({ corredor_id: c.corredor.id, contacto_id: c.cliente.id, tipo, texto: texto.slice(0, TEXTO_MAXIMO), autor: "corredor" })
    .select("id, created_at")
    .single();
  if (error || !data) {
    reportarFalla("error_historia_cliente", { corredorId: c.corredor.id, error: errorSeguro(new ErrorDatos("anotar", error?.code, "")) });
    return false;
  }
  hecho.historia.push({ id: data.id as string, cuando: data.created_at as string });
  return true;
}

/** Marca la casa (vendida, alquilada…). Devuelve qué decir, o null si ya estaba así. */
export async function marcarCasa(c: Caso, hecho: Hecho, casa: CasaDelCierre, estado: string): Promise<string | null> {
  if (casa.estado === estado) return null;
  const r = await cambiarEstadoDeCasa(c.supabase, createAdminClient(), c.corredor.id, casa, estado);
  if (!r.ok) return `No pude marcar la casa como ${estado}: cámbiala en Mis casas.`;
  hecho.casa = { id: casa.id, antes: casa.estado, despues: estado };
  return `La casa quedó como ${estado}.${esCodigoDelSitio(casa.codigo) ? " Si en tu sitio sigue publicada, cámbiala también allá." : ""}`;
}

/** Las visitas del cliente que todavía no empiezan. null si no se pudieron leer. */
async function visitasDe(c: Caso): Promise<VisitaQueViene[] | null> {
  const { data, error } = await c.supabase
    .from("citas")
    .select("id, propiedad_id, inicio, estado, calendario_sincronizado_at, propiedades(titulo)")
    .eq("corredor_id", c.corredor.id)
    .eq("contacto_id", c.cliente.id)
    .in("estado", ["agendada", "confirmada"])
    .gt("inicio", c.ahora.toISOString())
    .order("inicio");
  if (error) registrar("leer_visitas", c.corredor.id, error.code);
  return error ? null : visitasQueVienen((data ?? []) as unknown as FilaVisitaDelCliente[], c.ahora);
}

/** Las cancela sin escribirle al cliente. Devuelve las que canceló, o null si no se pudo. */
async function cancelar(c: Caso, hecho: Hecho, visitas: VisitaQueViene[]): Promise<VisitaQueViene[] | null> {
  if (visitas.length === 0) return [];
  const { data, error } = await createAdminClient()
    .from("citas")
    .update({ estado: "cancelada" })
    .eq("corredor_id", c.corredor.id)
    .eq("contacto_id", c.cliente.id)
    .in("id", visitas.map((v) => v.id))
    .in("estado", ["agendada", "confirmada"])
    .select("id");
  if (error) {
    registrar("cancelar_visitas", c.corredor.id, error.code);
    return null;
  }
  const canceladas = visitas.filter((v) => data?.some((q) => q.id === v.id));
  hecho.visitas = canceladas.map((v) => ({ id: v.id, estado: v.estado }));
  for (const v of canceladas) await anotarEn(c, hecho, "visita", `Visita${v.casa ? ` a ${v.casa}` : ""} del ${etiquetaHorario(new Date(v.inicio), c.corredor.zona_horaria)} cancelada`);
  return canceladas;
}

/** El cliente cerró o se perdió: cancela las visitas que vienen si lo pidió (con `casa`, solo las de esa) y avisa de las que quedan. */
export async function visitasAlTerminar(c: Caso, hecho: Hecho, e: { cancelar: boolean; casa: string | null }): Promise<string | null> {
  const vienen = await visitasDe(c);
  if (!vienen) return e.cancelar ? NO_SE_CANCELARON : null;
  const canceladas = e.cancelar ? await cancelar(c, hecho, vienen.filter((v) => !e.casa || v.casaId === e.casa)) : [];
  if (!canceladas) return NO_SE_CANCELARON;
  const quedan = vienen.filter((v) => !canceladas.includes(v));
  const zona = c.corredor.zona_horaria;
  return [canceladas.length && avisoCanceladas(canceladas, { zona, correo: !!c.cliente.email }), quedan.length && avisoLeQuedan(quedan, zona)].filter(Boolean).join(" ") || null;
}

/** Deja esas columnas como estaban: lo que seguía falló y así no queda a medias. */
export async function devolver(c: Caso, hecho: Hecho | null): Promise<void> {
  if (!hecho || Object.keys(hecho.antes).length === 0) return;
  const { error } = await createAdminClient().from("contactos").update(hecho.antes).eq("corredor_id", c.corredor.id).eq("id", c.cliente.id);
  if (error) registrar("devolver_cliente", c.corredor.id, error.code);
}

/** Une `b` en `a` con lo que decidió `planDeUnir`. Devuelve por qué no se pudo, o null si quedaron unidos. */
export async function unir(a: Caso, b: Caso, plan: { a: Valores; b: Valores }): Promise<string | null> {
  const db = createAdminClient();
  const enB = await escribir(b, "preparar_union", plan.b);
  const enA = enB && (await escribir(a, "preparar_union", plan.a));
  if (enA) {
    const { data, error } = await db.rpc("unir_contactos", { p_corredor: a.corredor.id, p_queda: a.cliente.id, p_sale: b.cliente.id });
    if (!error && data) return null;
    registrar("unir_clientes", a.corredor.id, error?.code ?? "sin_unir");
    // La respuesta se puede perder después de unirlos: si el otro ya no está, sí quedaron unidos y no hay nada que devolver.
    const sigue = await db.from("contactos").select("id").eq("corredor_id", a.corredor.id).eq("id", b.cliente.id).maybeSingle();
    if (sigue.error) return "No sé si quedaron unidos. Vuelve a abrir la lista de clientes antes de intentarlo otra vez.";
    if (!sigue.data) return null;
  }
  await devolver(a, enA);
  await devolver(b, enB);
  return "No se pudieron unir: los dos quedaron como estaban. Vuelve a intentarlo.";
}

/** Lo que decidió una regla de lib/crm: qué cambia en el cliente, qué queda en la Historia y qué se le dice al corredor. */
export interface Plan {
  cambios: Valores;
  historia?: { tipo: TipoActividad; texto: string }[];
  aviso: string;
  /** Lo anotado es el punto: si no queda en la Historia, no se cambia nada y se dice. */
  exigeHistoria?: boolean;
}

/** Escribe, anota y contesta. Sin nada que cambiar no escribe. */
export async function guardar(c: Caso, operacion: string, { cambios, historia = [], aviso, exigeHistoria }: Plan): Promise<Resultado> {
  if (historia.length === 0 && JSON.stringify(lasMismas(cambios, c.cliente)) === JSON.stringify(cambios)) return bien("Listo, ya estaba así.");
  const hecho = await escribir(c, operacion, cambios);
  if (!hecho) return mal(NO_SE_GUARDO);
  for (const h of historia) {
    if ((await anotarEn(c, hecho, h.tipo, h.texto)) || !exigeHistoria) continue;
    await devolver(c, hecho);
    return mal(NO_SE_GUARDO);
  }
  return listo(c, hecho, aviso);
}

/** Contesta que salió bien, con lo necesario para deshacerlo (`deshacerCambio`). */
export function listo(c: Caso, hecho: Hecho, aviso: string): Resultado {
  revalidatePath("/panel", "layout");
  const { antes, despues, casa, visitas } = hecho;
  const ultima = hecho.historia.at(-1);
  if (Object.keys(antes).length === 0 && !ultima && !casa && !visitas?.length) return bien(aviso);
  const historia = ultima && { ids: hecho.historia.map((h) => h.id), antes: c.cliente.ultima_actividad_at, despues: ultima.cuando };
  const vuelta = sellarVuelta({ corredor: c.corredor.id, cliente: c.cliente.id, antes, historia, casa, visitas }, despues, c.ahora.getTime());
  return bien(aviso, vuelta ? { deshacer: { cliente: c.cliente.id, vuelta } } : {});
}

async function reponerCasa(c: Caso, { id, antes, despues }: NonNullable<Vuelta["casa"]>): Promise<string | null> {
  const casa = await casaPropia(c, id);
  if (casa?.estado === antes) return null;
  if (casa?.estado !== despues) return "La casa cambió después: revísala en Mis casas.";
  const r = await cambiarEstadoDeCasa(c.supabase, createAdminClient(), c.corredor.id, casa, antes);
  return r.ok ? null : `La casa sigue como ${despues}. ${r.aviso}`;
}

async function reponerVisitas(c: Caso, visitas: NonNullable<Vuelta["visitas"]>): Promise<string | null> {
  const db = createAdminClient();
  let ocupadas = 0;
  let fallas = 0;
  // Una por una: si a esa hora ya hay otra, la base rechaza solo esa.
  for (const v of visitas) {
    const { error } = await db
      .from("citas")
      .update({ estado: v.estado })
      .eq("corredor_id", c.corredor.id)
      .eq("contacto_id", c.cliente.id)
      .eq("id", v.id)
      .eq("estado", "cancelada");
    if (error?.code === "23P01") ocupadas++;
    else if (error) {
      fallas++;
      registrar("reponer_visita", c.corredor.id, error.code);
    }
  }
  if (ocupadas) return `${ocupadas === 1 ? "Una visita sigue cancelada" : `${ocupadas} visitas siguen canceladas`}: a esa hora ya hay otra.`;
  return fallas ? "Su visita sigue cancelada: agéndala otra vez." : null;
}

/** Vuelve a dejar todo como estaba antes de la última acción. `cliente` y `vuelta`: lo que vino en `deshacer`. */
export async function reponer(f: FormData): Promise<Resultado> {
  return conCliente(f, async (c) => {
    const v = abrirVuelta(String(f.get("vuelta") ?? ""), { corredor: c.corredor.id, cliente: c.cliente.id, ahora: c.ahora.getTime() });
    if (!v) return mal(NO_SE_DESHACE);
    const sigue = comoSigue(v, c.cliente);
    if (sigue === "cambio") return mal("No lo deshice: este cliente cambió después. Revísalo en su ficha.");
    const db = createAdminClient();
    const columnas = {
      ...(sigue === "como_quedo" ? v.antes : {}),
      // Si pasó algo más con él, ese es ahora su último movimiento.
      ...(v.historia && c.cliente.ultima_actividad_at === v.historia.despues ? { ultima_actividad_at: v.historia.antes } : {}),
    };
    if (Object.keys(columnas).length) {
      const { error } = await db.from("contactos").update(columnas).eq("corredor_id", c.corredor.id).eq("id", c.cliente.id);
      if (error) {
        registrar("deshacer", c.corredor.id, error.code);
        return mal(NO_SE_GUARDO);
      }
    }
    if (v.historia) {
      const { error } = await db.from("actividades").delete().eq("corredor_id", c.corredor.id).eq("contacto_id", c.cliente.id).in("id", v.historia.ids);
      if (error) registrar("deshacer_historia", c.corredor.id, error.code);
    }
    const pendiente = [v.casa ? await reponerCasa(c, v.casa) : null, v.visitas?.length ? await reponerVisitas(c, v.visitas) : null];
    revalidatePath("/panel", "layout");
    return bien(["Listo, quedó como estaba.", ...pendiente].filter(Boolean).join(" "));
  });
}
