"use server";

import { revalidatePath } from "next/cache";
import { comoSeCerro } from "@/lib/anuncios/casa-cerrada";
import { conSuFecha, diaEnPalabras, esFechaValida, leerFechaVencimiento, leerPlazo, renovacion } from "@/lib/anuncios/vigencia";
import { idDeUrlAnuncio } from "@/lib/encuentra24/anuncio";
import { diaEn } from "@/lib/formato";
import { bien, esSeguro, mal, type Resultado } from "@/lib/panel/resultado";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { createAdminClient } from "@/lib/supabase/admin";

// Lo que el corredor hizo con un anuncio en Encuentra24 (renovarlo, pausarlo, quitarlo): aquí solo se anota, nada se manda allá.
// Se comprueba con su sesión (RLS) que el anuncio es suyo; el cambio lo hace el backend, siempre con su corredor_id y solo si el
// anuncio sigue como se leyó. Lo que se puede deshacer lleva en `deshacer` lo que `deshacerAnuncio` necesita.

const ES_ID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const NO_ENCONTRE = "No encontré ese anuncio.";
const YA_LO_QUITASTE = "Ese anuncio ya lo quitaste. Actualicé la lista.";
const NO_GUARDE = "No se pudo guardar. Vuelve a intentarlo.";
/** Un anuncio que no es borrador necesita número y dirección de Encuentra24: el que se descarta sin publicar lleva estos. */
const SIN_PUBLICAR = (id: string) => ({ e24_id: `sin-publicar:${id}`, url: "https://www.encuentra24.com/costa-rica-es" });

interface Anuncio {
  id: string;
  estado: string;
  e24_id: string | null;
  url: string | null;
  vence_en: string | null;
  aviso_vencimiento_enviado_at: string | null;
  propiedad_id: string | null;
  propiedades: { estado: string; url_e24: string | null } | null;
}
type Sesion = Awaited<ReturnType<typeof sesionConCorredor>>;
type Leido = { s: Sesion; hoy: string; a: Anuncio };

const texto = (f: FormData, k: string) => String(f.get(k) ?? "");

function anotarError(evento: string, corredorId: string, error: { code?: string }) {
  console.error(JSON.stringify({ evento, corredorId, codigo: error.code ?? null }));
}

/** El anuncio del formulario (`id`), con la sesión del corredor; los que ya quitó solo existen para deshacer. */
async function leerAnuncio(f: FormData, conQuitados = false): Promise<Leido | string> {
  const s = await sesionConCorredor();
  const id = texto(f, "id");
  if (!ES_ID.test(id)) return NO_ENCONTRE;
  const { data, error } = await s.supabase
    .from("anuncios_e24")
    .select("id, estado, e24_id, url, vence_en, aviso_vencimiento_enviado_at, propiedad_id, propiedades(estado, url_e24)")
    .eq("corredor_id", s.corredor.id)
    .eq("id", id)
    .maybeSingle();
  if (error) anotarError("error_leer_anuncio", s.corredor.id, error);
  if (error) return NO_GUARDE;
  const a = data as unknown as Anuncio | null;
  if (!a) return NO_ENCONTRE;
  if (a.estado === "eliminado" && !conQuitados) {
    revalidatePath("/panel/anuncios");
    return YA_LO_QUITASTE;
  }
  return { s, hoy: diaEn(s.corredor.zona_horaria), a };
}

/** Guarda si el anuncio sigue como se leyó (o como lo dejó lo que se deshace). Devuelve qué falló, o null. */
async function guardar({ s, a }: Leido, valores: Record<string, unknown>, comoEstaba = { estado: a.estado, vence_en: a.vence_en }): Promise<"cambio" | "repetido" | "falla" | null> {
  const cambio = createAdminClient().from("anuncios_e24").update(valores).eq("corredor_id", s.corredor.id).eq("id", a.id).eq("estado", comoEstaba.estado);
  const { data, error } = await (comoEstaba.vence_en ? cambio.eq("vence_en", comoEstaba.vence_en) : cambio.is("vence_en", null)).select("id");
  if (error) anotarError("error_guardar_anuncio", s.corredor.id, error);
  if (error) return error.code === "23505" ? "repetido" : "falla";
  revalidatePath("/panel/anuncios");
  revalidatePath(`/panel/anuncios/${a.id}/publicar`);
  revalidatePath("/panel");
  return data?.length ? null : "cambio";
}

/** Guarda y contesta: con su Deshacer si salió bien. */
async function dejar(leido: Leido, valores: { estado: string; vence_en?: string } & Record<string, unknown>, aviso: string): Promise<Resultado> {
  const fallo = await guardar(leido, valores);
  if (fallo) return mal(fallo === "cambio" ? "Ese anuncio cambió mientras tanto. Actualicé la lista: vuelve a intentarlo." : NO_GUARDE);
  const { a } = leido;
  return bien(aviso, {
    deshacer: {
      id: a.id,
      desde: valores.estado,
      desde_vence: valores.vence_en ?? a.vence_en ?? "",
      estado: a.estado,
      vence_en: a.vence_en ?? "",
      aviso: a.aviso_vencimiento_enviado_at ?? "",
    },
  });
}

/** La casa ya se vendió o se alquiló: antes de volver a publicarla se pregunta. */
function siSeCerro({ a }: Leido, f: FormData, seguir: string): Resultado | null {
  const comoFue = comoSeCerro(a.propiedades?.estado);
  return comoFue && !esSeguro(f) ? mal(`Esta casa ya ${comoFue}: lo que toca es quitar el anuncio de Encuentra24.`, undefined, { seguir }) : null;
}

/** «Ya lo renové»: `id` y `dias` (30, 90 o 180 desde hoy; sin él, 30). */
export async function renovarAnuncio(f: FormData): Promise<Resultado> {
  const leido = await leerAnuncio(f);
  if (typeof leido === "string") return mal(leido);
  const { a, hoy } = leido;
  if (a.estado === "borrador") return mal("Ese anuncio todavía no está publicado.");
  const dias = leerPlazo(texto(f, "dias"));
  if (!dias) return mal("Elige 30, 90 o 180 días.", "dias");
  const { fecha, acorta } = renovacion(a.vence_en, hoy, dias);
  if (a.estado === "activo" && a.vence_en === fecha) return bien(`Ya estaba renovado: vence el ${diaEnPalabras(fecha, hoy)}.`);
  const cerrada = siSeCerro(leido, f, "Renovarlo igual");
  if (cerrada) return cerrada;
  if (acorta && a.vence_en && !esSeguro(f)) {
    return mal(`Ya vence más tarde, el ${diaEnPalabras(a.vence_en, hoy)}: con ${dias} días quedaría en el ${diaEnPalabras(fecha, hoy)}.`, undefined, {
      seguir: `Dejarlo en ${dias} días`,
    });
  }
  return dejar(leido, { estado: "activo", vence_en: fecha, aviso_vencimiento_enviado_at: null }, `Listo: el anuncio vence el ${diaEnPalabras(fecha, hoy)}.`);
}

/** «Cambiar la fecha»: `id` y `vence_en` (AAAA-MM-DD, de un año atrás a 180 días adelante). */
export async function cambiarVencimiento(f: FormData): Promise<Resultado> {
  const leido = await leerAnuncio(f);
  if (typeof leido === "string") return mal(leido);
  const { a, hoy } = leido;
  if (a.estado === "borrador") return mal("Ese anuncio todavía no está publicado.");
  const leida = leerFechaVencimiento(texto(f, "vence_en"), hoy);
  if (!leida.ok) return mal(leida.motivo, "vence_en");
  const estado = conSuFecha(a.estado, leida.fecha, hoy);
  const dia = diaEnPalabras(leida.fecha, hoy);
  if (estado === a.estado && leida.fecha === a.vence_en) return bien("Ya tenía esa fecha.");
  const aviso =
    estado === "vencido" ? `Listo: quedó como vencido, desde el ${dia}.` : `Listo: ${leida.fecha < hoy ? "venció" : "vence"} el ${dia}.${estado === "pausado" ? " Sigue pausado." : ""}`;
  return dejar(leido, { estado, vence_en: leida.fecha, aviso_vencimiento_enviado_at: null }, aviso);
}

/** «Lo pausé»: `id` de uno publicado. */
export async function pausarAnuncio(f: FormData): Promise<Resultado> {
  const leido = await leerAnuncio(f);
  if (typeof leido === "string") return mal(leido);
  if (leido.a.estado !== "activo") return noEsta("publicado");
  return dejar(leido, { estado: "pausado" }, "Quedó pausado. Cuando lo actives en Encuentra24, toca «Reactivarlo».");
}

/** «Reactivarlo»: `id` de uno pausado. Si su fecha pasó mientras tanto, queda vencido: hay que renovarlo. */
export async function reactivarAnuncio(f: FormData): Promise<Resultado> {
  const leido = await leerAnuncio(f);
  if (typeof leido === "string") return mal(leido);
  const { a, hoy } = leido;
  if (a.estado !== "pausado") return noEsta("pausado");
  const cerrada = siSeCerro(leido, f, "Reactivarlo igual");
  if (cerrada) return cerrada;
  const estado = conSuFecha("activo", a.vence_en, hoy);
  const dia = a.vence_en && diaEnPalabras(a.vence_en, hoy);
  if (estado === "vencido") return dejar(leido, { estado }, `Quedó como vencido: venció el ${dia}. Renuévalo en Encuentra24 y toca «Ya lo renové».`);
  return dejar(leido, { estado }, `Listo: está publicado otra vez${dia ? ` y vence el ${dia}` : ""}.`);
}

function noEsta(como: string): Resultado {
  revalidatePath("/panel/anuncios");
  return mal(`Ese anuncio ya no está ${como}. Actualicé la lista.`);
}

/** El enlace de la ficha de la casa es el de este anuncio (si le cambian el título, cambia la dirección pero no el número). */
function esSuEnlace(a: Anuncio): boolean {
  const enlace = a.propiedades?.url_e24;
  return !!enlace && (enlace === a.url || (a.e24_id !== null && idDeUrlAnuncio(enlace) === a.e24_id));
}

/** Pone o quita (null) el enlace de Encuentra24 de la ficha de la casa, solo si sigue como estaba. false: falló. */
async function enlazarCasa({ s, a }: Leido, enlace: string | null): Promise<boolean> {
  const cambio = s.supabase.from("propiedades").update({ url_e24: enlace }).eq("corredor_id", s.corredor.id).eq("id", a.propiedad_id);
  const { error } = await (enlace ? cambio.is("url_e24", null) : cambio.eq("url_e24", a.propiedades?.url_e24));
  if (error) anotarError("error_enlace_casa", s.corredor.id, error);
  revalidatePath(`/panel/propiedades/${a.propiedad_id}`);
  return !error;
}

/** «Ya lo quité» (o «Descartarlo», si no llegó a publicarse): `id`. Sale de la lista; los clientes que trajo se quedan. */
export async function quitarAnuncio(f: FormData): Promise<Resultado> {
  const leido = await leerAnuncio(f);
  if (typeof leido === "string") return mal(leido);
  const { a } = leido;
  if (a.estado === "borrador") return dejar(leido, { estado: "eliminado", ...SIN_PUBLICAR(a.id) }, "Listo: descarté ese anuncio por publicar.");
  const r = await dejar(leido, { estado: "eliminado" }, "Listo: ya no sale en tus anuncios. Los clientes que trajo siguen en Clientes.");
  // Si la casa conserva el enlace, su ficha y el sitio siguen diciendo que está en Encuentra24, y la asistente se lo manda a clientes.
  if (!r.ok || !esSuEnlace(a)) return r;
  if (!(await enlazarCasa(leido, null))) return { ...r, aviso: "Listo: ya no sale en tus anuncios, pero la ficha de la casa todavía lleva su enlace. Bórralo ahí." };
  return { ...r, deshacer: { ...r.deshacer, enlace: "si" } };
}

/** El «Deshacer» de todas las de arriba, con lo que cada una devolvió. Solo si nadie lo cambió después. */
export async function deshacerAnuncio(f: FormData): Promise<Resultado> {
  const leido = await leerAnuncio(f, true);
  if (typeof leido === "string") return mal(leido);
  const [estado, vence, aviso] = [texto(f, "estado"), texto(f, "vence_en"), texto(f, "aviso")];
  const borrador = estado === "borrador" && leido.a.e24_id === SIN_PUBLICAR(leido.a.id).e24_id;
  const valido = (borrador || ["activo", "vencido", "pausado"].includes(estado)) && (!vence || esFechaValida(vence)) && (!aviso || !Number.isNaN(Date.parse(aviso)));
  if (!valido) return mal("No se pudo deshacer. Inténtalo de nuevo.");
  const fallo = await guardar(
    leido,
    { estado, vence_en: vence || null, aviso_vencimiento_enviado_at: aviso || null, ...(borrador ? { e24_id: null, url: null } : {}) },
    { estado: texto(f, "desde"), vence_en: texto(f, "desde_vence") || null },
  );
  if (fallo === "repetido") return mal("Ya hay otro anuncio por publicar de esa casa: usa ese.");
  if (fallo) return mal(fallo === "cambio" ? "Ese anuncio cambió después: no lo moví." : "No se pudo deshacer. Vuelve a intentarlo.");
  const { a } = leido;
  if (texto(f, "enlace") === "si" && a.url && !(await enlazarCasa(leido, a.url))) return bien("El anuncio quedó como estaba, pero no pude devolver su enlace a la ficha de la casa.");
  return bien("Listo: el anuncio quedó como estaba.");
}
