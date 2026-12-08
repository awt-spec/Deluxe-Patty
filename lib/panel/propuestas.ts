import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { errorSeguro } from "../monitoreo/errores";
import type { Corredor } from "../datos/tipos";
import type { Busca } from "../crm/perfil";
import {
  DIAS_CASA_NUEVA,
  MAX_FOTOS_PROPUESTA,
  armarPropuestas,
  botonesPropuesta,
  clavePropuesta,
  paresResueltos,
  type CasaPropuesta,
  type ClientePropuesta,
  type MarcaPropuesta,
  type Propuesta,
} from "../crm/propuestas";
import { anotar } from "../crm/actividades";
import type { Dependencias } from "../asistente/contexto";
import { enviarAdjuntosComoCorredor, escribirComoCorredor, type Resultado } from "./acciones";
import { ordenarFotos } from "./formularios";

// Match proactivo, lado servidor. Las marcas "ya se la propuse" y "no es para este cliente" viven en `alertas`
// (sin migración): una fila por par con la clave `propuesta[_no]:<corredor>:<contacto>:<casa>`. `reclamar_alerta`
// solo frena por un rato (olvida pasados sus minutos), así que aquí se escribe la fila directo, sin vencimiento: nadie
// la barre (los barridos de `alertas` son de otros prefijos) y el par queda fuera para siempre.

const DIA = 24 * 60 * 60_000;
/** Las marcas se leen de los últimos 30 días: una casa es nueva solo 14, así que las más viejas ya no pueden volver. */
const DIAS_MARCAS = 30;

const esHttps = (u: unknown): u is string => {
  if (typeof u !== "string") return false;
  try {
    return new URL(u).protocol === "https:";
  } catch {
    return false;
  }
};

/** Las fotos originales de la casa (hasta 4), en el orden guardado: nunca la mejorada con IA ni las ilustrativas. */
export function fotosParaPropuesta(fotos: unknown): string[] {
  if (!Array.isArray(fotos)) return [];
  return ordenarFotos(fotos as { url: string }[])
    .map((f) => f.url)
    .filter(esHttps)
    .slice(0, MAX_FOTOS_PROPUESTA);
}

type FilaCasa = Omit<CasaPropuesta, "foto"> & { fotos: unknown };
type FilaCliente = { id: string; nombre: string | null; telefono: string; etapa: string; busca: Busca | null };

/**
 * Las propuestas del momento. Casas y clientes se leen con la sesión de la corredora (RLS); las marcas están en `alertas`,
 * que solo el backend lee, así que van con `admin` y filtradas por el prefijo del corredor.
 */
export async function propuestasDe(supabase: SupabaseClient, admin: SupabaseClient, corredorId: string, ahora = new Date()): Promise<Propuesta[]> {
  const { data: casasData } = await supabase
    .from("propiedades")
    .select("id, codigo, titulo, tipo, operacion, precio, moneda, zona, canton, habitaciones, banos, estado, created_at, fotos")
    .eq("corredor_id", corredorId)
    .eq("estado", "activa")
    .gte("created_at", new Date(ahora.getTime() - DIAS_CASA_NUEVA * DIA).toISOString())
    .order("created_at", { ascending: false })
    .limit(30);
  const casas = ((casasData ?? []) as FilaCasa[]).map(({ fotos, ...c }) => ({ ...c, foto: fotosParaPropuesta(fotos)[0] ?? null }));
  if (casas.length === 0) return [];

  const [{ data: clientesData }, { data: convsData }, marcas] = await Promise.all([
    supabase
      .from("contactos")
      .select("id, nombre, telefono, etapa, busca")
      .eq("corredor_id", corredorId)
      .eq("es_corredor", false)
      .not("etapa", "in", "(cerrado,perdido)")
      .limit(500),
    supabase.from("conversaciones").select("contacto_id, ultimo_mensaje_cliente_at").eq("corredor_id", corredorId).neq("estado", "cerrada").limit(1000),
    admin
      .from("alertas")
      .select("clave")
      .like("clave", `propuesta%:${corredorId}:%`)
      .gte("enviada_at", new Date(ahora.getTime() - DIAS_MARCAS * DIA).toISOString())
      .limit(5000),
  ]);
  if (marcas.error) {
    // Sin saber qué ya se propuso, es mejor no proponer nada que repetirle una casa a un cliente.
    console.error(JSON.stringify({ evento: "error_propuestas_marcas", corredorId, error: errorSeguro(marcas.error) }));
    return [];
  }
  const ultimo = new Map<string, string>();
  for (const c of (convsData ?? []) as { contacto_id: string; ultimo_mensaje_cliente_at: string | null }[]) {
    const t = c.ultimo_mensaje_cliente_at;
    if (t && (!ultimo.has(c.contacto_id) || t > (ultimo.get(c.contacto_id) ?? ""))) ultimo.set(c.contacto_id, t);
  }
  const clientes: ClientePropuesta[] = ((clientesData ?? []) as FilaCliente[]).map((c) => ({
    ...c,
    ultimo_mensaje_cliente_at: ultimo.get(c.id) ?? null,
  }));
  const claves = ((marcas.data ?? []) as { clave: string }[]).map((m) => m.clave);
  return armarPropuestas({ casas, clientes, resueltos: paresResueltos(claves, corredorId), ahora });
}

/** ¿Ya hay marca de este tipo para el par? */
export async function hayMarca(admin: SupabaseClient, marca: MarcaPropuesta, corredorId: string, contactoId: string, casaId: string): Promise<boolean> {
  const { data } = await admin.from("alertas").select("clave").eq("clave", clavePropuesta(marca, corredorId, contactoId, casaId)).maybeSingle();
  return !!data;
}

/** Deja la marca (sin vencimiento). false si la base no la guardó. */
export async function marcarPropuesta(
  admin: SupabaseClient,
  marca: MarcaPropuesta,
  corredorId: string,
  contactoId: string,
  casaId: string,
  ahora = new Date(),
): Promise<boolean> {
  const { error } = await admin
    .from("alertas")
    .upsert({ clave: clavePropuesta(marca, corredorId, contactoId, casaId), enviada_at: ahora.toISOString() }, { onConflict: "clave" });
  if (error) console.error(JSON.stringify({ evento: "error_propuesta_marca", corredorId, error: errorSeguro(error) }));
  return !error;
}

/** Deja la propuesta como hecha: la marca y la línea en la Historia del cliente. */
export async function registrarPropuesta(
  admin: SupabaseClient,
  corredorId: string,
  contactoId: string,
  casaId: string,
  historia: string,
): Promise<void> {
  await marcarPropuesta(admin, "enviada", corredorId, contactoId, casaId);
  await anotar(admin, corredorId, contactoId, "mensaje", historia);
}

/**
 * Manda primero hasta 4 fotos originales y después el texto, con tres botones de respuesta (Quiero verla, Más fotos,
 * No, gracias) por el número de la asistente; sin botones posibles, como texto normal. La ventana de 24 horas y el tope
 * de WhatsApp los vuelve a comprobar `escribirComoCorredor`. Si el texto salió y las fotos no, sigue siendo "enviado".
 */
export async function enviarPropuestaPorWhatsApp(
  deps: Dependencias,
  corredor: Corredor,
  conversacionId: string,
  texto: string,
  fotos: string[],
  casaId: string,
): Promise<Resultado> {
  let fotosOk = true;
  // Las fotos salen antes del texto: si el texto falla y el corredor reintenta, las fotos no se mandan otra vez.
  let fotosYaSalieron = false;
  if (fotos.length > 0) {
    try {
      fotosYaSalieron = !(await deps.repo.reclamarAlerta(`propuesta_fotos:${corredor.id}:${conversacionId}:${casaId}`, 30));
    } catch {
      fotosYaSalieron = false; // sin poder reclamar, se prefiere mandarlas a no mandarlas
    }
  }
  if (fotos.length > 0 && !fotosYaSalieron) {
    const f = await enviarAdjuntosComoCorredor(
      deps,
      corredor,
      conversacionId,
      fotos.map((url, i) => ({ clase: "imagen" as const, url, nombre: `foto-${i + 1}` })),
      "",
      { tomarControl: false },
    );
    fotosOk = f.ok;
  }
  const r = await escribirComoCorredor(deps, corredor, conversacionId, texto, { tomarControl: false, botones: botonesPropuesta(casaId) });
  if (!r.ok || fotos.length === 0 || fotosYaSalieron) return r;
  return fotosOk ? { ok: true, aviso: "Enviado con las fotos." } : { ok: true, aviso: "Salió el mensaje, pero las fotos no. Mándalas desde el chat." };
}
