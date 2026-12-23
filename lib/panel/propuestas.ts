import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Dependencias } from "../asistente/contexto";
import { TEXTO_MAXIMO } from "../crm/actividades";
import {
  DIAS_CASA_NUEVA,
  MAX_FOTOS_PROPUESTA,
  MAX_PROPUESTAS,
  armarPropuestas,
  botonesPropuesta,
  casasParaCliente,
  casasQueConoce,
  chatParaEscribir,
  clavePropuesta,
  fotosOriginalesEnOrden,
  parPropuesta,
  prefijoPropuestas,
  propuestasPorCasa,
  textoHistoria,
  type CasaParaMandar,
  type CasaPropuesta,
  type ClientePropuesta,
  type MarcaPropuesta,
  type Propuesta,
  type PropuestasDeCasa,
} from "../crm/propuestas";
import { todas } from "../datos/todas";
import type { Corredor } from "../datos/tipos";
import { ErrorDatos, errorSeguro } from "../monitoreo/errores";
import { reportarFalla } from "../monitoreo/fallas";
import { enviarAdjuntosComoCorredor, escribirComoCorredor } from "./acciones";
import { esCodigo, uno } from "./chat";
import { leerMarcasDeCasas } from "./marcas-de-casas";
import { sinCortar } from "./resolver-chat";

// Casas para los clientes, lado servidor. Las marcas "ya se la propuse" y "no es para este cliente" viven en `alertas` (sin migración):
// una fila por par con la clave `propuesta[_no]:<corredor>:<contacto>:<casa>`. Nadie las barre, así que el par queda fuera para siempre.

const DIA = 24 * 60 * 60_000;

/** Las casas activas (las que entraron desde `desde`), con la sesión del corredor (RLS) y cuántas fotos originales tiene cada una. */
async function leerCasas(supabase: SupabaseClient, corredorId: string, desde: Date | null = null): Promise<(CasaPropuesta & { fotos: number })[]> {
  const filas = await todas<Omit<CasaPropuesta, "foto"> & { fotos: unknown }>("leer_casas_para_proponer", (de, a) => {
    const activas = supabase
      .from("propiedades")
      .select("id, codigo, titulo, tipo, operacion, precio, moneda, zona, canton, habitaciones, banos, estado, created_at, fotos")
      .eq("corredor_id", corredorId)
      .eq("estado", "activa");
    return (desde ? activas.gte("created_at", desde.toISOString()) : activas).order("id").range(de, a);
  });
  return filas.map((c) => {
    const originales = fotosOriginalesEnOrden(c.fotos);
    return { ...c, foto: originales[0] ?? null, fotos: originales.length };
  });
}

/** Lo que se necesita de un cliente: qué busca, qué casas conoce y cuándo escribió. De `actividades`, solo las ofertas (`SOLO_OFERTAS`). */
const CLIENTE =
  "id, nombre, telefono, etapa, busca, propiedad_interes_id, citas(propiedad_id), anuncios_e24(propiedad_id), actividades(texto), conversaciones(estado, ultimo_mensaje_cliente_at)";
const SOLO_OFERTAS = ["actividades.tipo", "oferta"] as const;
type FilaCliente = Omit<ClientePropuesta, "ultimo_mensaje_cliente_at"> & {
  propiedad_interes_id: string | null;
  citas: { propiedad_id: string | null }[];
  anuncios_e24: { propiedad_id: string } | { propiedad_id: string }[] | null;
  actividades: { texto: string }[];
  conversaciones: { estado: string; ultimo_mensaje_cliente_at: string | null }[];
};

const clienteDe = ({ propiedad_interes_id, citas, anuncios_e24, actividades, conversaciones, ...c }: FilaCliente, casas: CasaPropuesta[]) => ({
  cliente: { ...c, ultimo_mensaje_cliente_at: chatParaEscribir(conversaciones)?.ultimo_mensaje_cliente_at ?? null },
  conoce: casasQueConoce({ propiedad_interes_id, citas, anuncio: uno(anuncios_e24), ofertas: actividades.map((a) => a.texto) }, casas),
});

/**
 * Las propuestas del momento, hasta `limite` pares. Casas y clientes se leen con la sesión del corredor (RLS); las marcas están en
 * `alertas`, que solo lee el backend, así que van con `admin` y con el prefijo del corredor.
 */
export async function propuestasDe(supabase: SupabaseClient, admin: SupabaseClient, corredorId: string, ahora = new Date(), limite = MAX_PROPUESTAS): Promise<Propuesta[]> {
  try {
    const casas = await leerCasas(supabase, corredorId, new Date(ahora.getTime() - DIAS_CASA_NUEVA * DIA));
    if (casas.length === 0) return [];
    const [filas, { propuestas }] = await Promise.all([
      todas<FilaCliente>("leer_clientes_para_proponer", (de, a) =>
        supabase
          .from("contactos")
          .select(CLIENTE)
          .eq("corredor_id", corredorId)
          .eq("es_corredor", false)
          .not("etapa", "in", "(cerrado,perdido)")
          .neq("busca", "{}")
          .eq(...SOLO_OFERTAS)
          .order("id")
          .range(de, a),
      ),
      leerMarcasDeCasas(admin, corredorId),
    ]);
    const clientes = filas.map((f) => clienteDe(f, casas));
    const conocidas = clientes.flatMap(({ cliente, conoce }) => [...conoce.keys()].map((casa) => parPropuesta(cliente.id, casa)));
    return armarPropuestas({ casas, clientes: clientes.map((c) => c.cliente), resueltos: new Set([...propuestas.hechas, ...propuestas.descartadas, ...conocidas]), ahora, limite });
  } catch (error) {
    // Sin saber qué ya se le propuso a cada quien, es mejor no proponer nada que repetirle una casa. Lo demás de la pantalla sigue.
    reportarFalla("error_propuestas", { corredorId, error: errorSeguro(error) });
    return [];
  }
}

/** Todas las propuestas del momento, sin tope y cada casa una vez con todos los que la quieren. */
export const casasConClientes = async (supabase: SupabaseClient, admin: SupabaseClient, corredorId: string, ahora = new Date()): Promise<PropuestasDeCasa[]> =>
  propuestasPorCasa(await propuestasDe(supabase, admin, corredorId, ahora, Infinity));

/** Las casas activas para mandarle una a este cliente desde su chat, con el mensaje listo. Vacío si el cliente no es del corredor. */
export async function casasParaMandar(
  supabase: SupabaseClient,
  admin: SupabaseClient,
  corredor: Pick<Corredor, "id" | "nombre_contacto">,
  contactoId: string,
  ahora = new Date(),
): Promise<CasaParaMandar[]> {
  if (!esCodigo(contactoId)) return [];
  const [enviadas, descartes] = (["enviada", "no"] as const).map((m) => `${prefijoPropuestas(m, corredor.id)}${contactoId}:`) as [string, string];
  const [casas, fila, marcas] = await Promise.all([
    leerCasas(supabase, corredor.id),
    supabase.from("contactos").select(CLIENTE).eq("corredor_id", corredor.id).eq("id", contactoId).eq("es_corredor", false).eq(...SOLO_OFERTAS).maybeSingle(),
    admin.from("alertas").select("clave").or(`clave.like."${enviadas}%",clave.like."${descartes}%"`),
  ]);
  if (fila.error) throw new ErrorDatos("leer_cliente_para_mandarle", fila.error.code, "");
  if (!fila.data) return [];
  // Solo sirve para avisar «ya se la mandaste»: sin eso las casas salen igual.
  if (marcas.error) reportarFalla("error_propuestas", { corredorId: corredor.id, error: errorSeguro(new ErrorDatos("leer_marcas_del_cliente", marcas.error.code, "")) });
  const claves = ((marcas.data ?? []) as { clave: string }[]).map((m) => m.clave);
  const de = (prefijo: string) => new Set(claves.filter((c) => c.startsWith(prefijo)).map((c) => parPropuesta(contactoId, c.slice(prefijo.length))));
  return casasParaCliente({ casas, ...clienteDe(fila.data as unknown as FilaCliente, casas), hechas: de(enviadas), descartadas: de(descartes), corredor, ahora });
}

// ---------- Marcas ----------

/** Diez años: el par no vuelve. */
const PARA_SIEMPRE_MIN = 10 * 365 * 24 * 60;

/** ¿Ya hay marca de este tipo para el par? */
export async function hayMarca(admin: SupabaseClient, marca: MarcaPropuesta, corredorId: string, contactoId: string, casaId: string): Promise<boolean> {
  const { data, error } = await admin.from("alertas").select("clave").eq("clave", clavePropuesta(marca, corredorId, contactoId, casaId)).maybeSingle();
  if (error) throw new ErrorDatos("leer_marca_de_propuesta", error.code, "");
  return !!data;
}

/** Deja la marca. false si ya estaba: de dos toques a la vez, solo uno la pone. */
export async function marcarPropuesta(admin: SupabaseClient, marca: MarcaPropuesta, corredorId: string, contactoId: string, casaId: string): Promise<boolean> {
  const { data, error } = await admin.rpc("reclamar_alerta", { p_clave: clavePropuesta(marca, corredorId, contactoId, casaId), p_minutos: PARA_SIEMPRE_MIN });
  if (error) throw new ErrorDatos("marcar_propuesta", error.code, "");
  return data === true;
}

export async function quitarMarca(admin: SupabaseClient, marca: MarcaPropuesta, corredorId: string, contactoId: string, casaId: string): Promise<void> {
  const { error } = await admin.from("alertas").delete().eq("clave", clavePropuesta(marca, corredorId, contactoId, casaId));
  if (error) throw new ErrorDatos("quitar_marca_de_propuesta", error.code, "");
}

/** La línea "Le propuse …" en la Historia del cliente; devuelve su id, para poder quitarla. */
export async function anotarPropuesta(admin: SupabaseClient, corredorId: string, contactoId: string, casa: Pick<CasaPropuesta, "titulo" | "codigo">): Promise<string> {
  const { data, error } = await admin
    .from("actividades")
    .insert({ corredor_id: corredorId, contacto_id: contactoId, tipo: "mensaje", autor: "corredor", texto: textoHistoria(casa).slice(0, TEXTO_MAXIMO) })
    .select("id")
    .single();
  if (error || !data) throw new ErrorDatos("anotar_propuesta", error?.code, "");
  return data.id as string;
}

// ---------- Mandarla ----------

/** `yaLasTenia`: esas fotos le acababan de llegar y no se le mandaron de nuevo. */
export type EnvioDeCasa = { ok: true; fotos: { de: number; salieron: number; yaLasTenia: boolean }; sinAnotar?: true } | { ok: false; motivo: string };

/**
 * Manda hasta 4 fotos originales (nunca la mejorada con IA ni las ilustrativas) y después el texto, con tres botones de respuesta (Quiero
 * verla, Más fotos, No, gracias), por el número de la asistente y sin quitarle el chat: los botones los atiende ella. La ventana de 24
 * horas y el tope de WhatsApp los comprueba `escribirComoCorredor`. Si el texto salió y las fotos no, cuenta como mandada.
 */
export async function mandarCasaPorWhatsApp(
  deps: Dependencias,
  corredor: Corredor,
  conversacionId: string,
  texto: string,
  casa: { id: string; fotos: unknown },
): Promise<EnvioDeCasa> {
  const urls = fotosOriginalesEnOrden(casa.fotos).slice(0, MAX_FOTOS_PROPUESTA);
  // Las fotos van antes: si después falla el texto y ella lo intenta otra vez, no se le mandan de nuevo.
  const clave = `propuesta_fotos:${corredor.id}:${conversacionId}:${casa.id}`;
  const yaLasTenia = urls.length > 0 && (await fotosRecientes(deps, corredor.id, clave));
  let salieron = 0;
  let sinAnotar = false;
  if (urls.length > 0 && !yaLasTenia) {
    const adjuntos = urls.map((url, i) => ({ clase: "imagen" as const, url, nombre: `foto-${i + 1}` }));
    const f = await enviarAdjuntosComoCorredor(deps, corredor, conversacionId, adjuntos, "", { tomarControl: false });
    salieron = f.ok ? urls.length : (f.salieron ?? 0);
    sinAnotar = f.ok && !!f.sinAnotar;
    if (salieron > 0) await sinCortar(corredor.id, () => deps.repo.reclamarAlerta(clave, MINUTOS_FOTOS));
  }
  const r = await escribirComoCorredor(deps, corredor, conversacionId, texto, { tomarControl: false, botones: botonesPropuesta(casa.id) });
  if (!r.ok) return { ok: false, motivo: r.motivo };
  return { ok: true, fotos: { de: urls.length, salieron, yaLasTenia }, ...(sinAnotar || r.sinAnotar ? { sinAnotar: true as const } : {}) };
}

const MINUTOS_FOTOS = 30;

/** ¿Le acaban de llegar las fotos de esa casa? Sin poder saberlo se prefiere mandarlas a no mandarlas. */
async function fotosRecientes(deps: Dependencias, corredorId: string, clave: string): Promise<boolean> {
  try {
    const cuando = (await deps.repo.alertasReclamadas([clave])).get(clave);
    return !!cuando && (deps.ahora?.() ?? new Date()).getTime() - cuando.getTime() < MINUTOS_FOTOS * 60_000;
  } catch (error) {
    reportarFalla("error_propuestas", { corredorId, error: errorSeguro(error) });
    return false;
  }
}
