import "server-only";
import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Corredor, EstadoCita } from "../datos/tipos";
import { fechaIso, fechaLocal, limitesDia, sumarDias } from "../agenda/tiempo";
import { armarAtencion, type AvisoPanel, type DatosAtencion } from "./atencion-reglas";
import { sinContestarPorChat } from "./bandeja";
import { GRACIA_MS, vistaDe, type UltimoMensaje } from "./bandeja-reglas";
import { pendientesDe } from "./pendientes";

const DIA = 24 * 60 * 60_000;
const uno = <T,>(v: T | T[] | null): T | null => (Array.isArray(v) ? (v[0] ?? null) : v);

type Persona = { nombre: string | null; telefono: string };

/**
 * Los que escribieron en las últimas dos semanas y siguen sin respuesta, con la misma cuenta que la lista de chats. Primero se
 * mira de quién es el último mensaje y solo esos se leen más atrás.
 */
async function sinContestarDe(supabase: SupabaseClient, corredorId: string, ahora: Date): Promise<DatosAtencion["sinContestar"]> {
  const { data, error } = await supabase
    .from("conversaciones")
    .select("id, contactos!inner(nombre, telefono, es_corredor), mensajes(contenido, direccion, autor, tipo, created_at, estado_entrega)")
    .eq("corredor_id", corredorId)
    .eq("estado", "abierta")
    .eq("contactos.es_corredor", false)
    .gte("ultimo_mensaje_cliente_at", new Date(ahora.getTime() - 14 * DIA).toISOString())
    .lt("ultimo_mensaje_cliente_at", new Date(ahora.getTime() - GRACIA_MS).toISOString())
    .or("estado_borrador.is.null,estado_borrador.in.(aprobado,corregido)", { referencedTable: "mensajes" })
    .order("ultimo_mensaje_cliente_at", { ascending: false })
    .order("created_at", { referencedTable: "mensajes", ascending: false })
    .limit(1, { referencedTable: "mensajes" })
    .limit(100);
  if (error) throw error;
  const dudosos = ((data ?? []) as unknown as { id: string; contactos: Persona | Persona[]; mensajes: UltimoMensaje[] }[]).filter(({ mensajes: [m] }) => m && (m.direccion === "entrante" || m.tipo === "plantilla" || m.estado_entrega === "fallido"));
  const esperan = await sinContestarPorChat(supabase, corredorId, dudosos.map((c) => c.id));
  return dudosos.flatMap((c) => {
    const espera = esperan.get(c.id);
    const ultimo = c.mensajes[0]!;
    return espera ? [{ conversacionId: c.id, cliente: uno(c.contactos)!, dijo: ultimo.direccion === "entrante" ? vistaDe(ultimo) : null, ...espera }] : [];
  });
}

/**
 * Todo lo que pide atención del corredor, en una sola lista ordenada por urgencia: la usan la campana de arriba y el Inicio,
 * para que los dos digan lo mismo. Se lee con su sesión (RLS); las reglas y los textos están en `atencion-reglas.ts`.
 * Con `cache` de React: el marco y la pantalla la piden en la misma carga y se lee una vez.
 */
export const atencionDe = cache(async (supabase: SupabaseClient, corredor: Corredor, momento?: Date): Promise<AvisoPanel[]> => {
  const ahora = momento ?? new Date();
  const zona = corredor.zona_horaria || "America/Costa_Rica";
  const hoy = fechaLocal(ahora, zona);
  const hoyIso = fechaIso(hoy);
  const finManana = limitesDia(new Date(ahora.getTime() + DIA), zona).hasta;
  const de = (tabla: string) => supabase.from(tabla);
  const [pendientes, sinContestar, citas, seguimientos, ofertas, anuncios, dudas, duenos, google, fallidos, correos] = await Promise.all([
    pendientesDe(supabase, corredor.id, ahora),
    sinContestarDe(supabase, corredor.id, ahora),
    de("citas")
      .select("id, inicio, fin, estado, contactos(id, nombre, telefono), propiedades(titulo, zona)")
      .eq("corredor_id", corredor.id)
      .in("estado", ["agendada", "confirmada"])
      .gte("inicio", new Date(ahora.getTime() - 7 * DIA).toISOString())
      .lt("inicio", finManana.toISOString())
      .order("inicio")
      .limit(60),
    de("contactos")
      .select("id, nombre, telefono, seguimiento_fecha, seguimiento_nota")
      .eq("corredor_id", corredor.id)
      .eq("es_corredor", false)
      .lte("seguimiento_fecha", hoyIso)
      .order("seguimiento_fecha", { ascending: false })
      .limit(30),
    de("contactos")
      .select("id, nombre, telefono, oferta_monto, oferta_moneda, ultima_actividad_at")
      .eq("corredor_id", corredor.id)
      .eq("etapa", "negociando")
      .lt("ultima_actividad_at", new Date(ahora.getTime() - 4 * DIA).toISOString())
      .order("ultima_actividad_at")
      .limit(10),
    de("anuncios_e24")
      .select("id, titulo, estado, vence_en, propiedades(titulo, estado)")
      .eq("corredor_id", corredor.id)
      .in("estado", ["activo", "vencido"])
      .gte("vence_en", fechaIso(sumarDias(hoy, -14)))
      .lte("vence_en", fechaIso(sumarDias(hoy, 3)))
      .order("vence_en")
      .limit(10),
    de("conocimiento")
      .select("id, tema", { count: "exact" })
      .eq("corredor_id", corredor.id)
      .eq("estado", "pendiente")
      .order("created_at", { ascending: false })
      .limit(1),
    de("leads_duenos").select("id", { count: "exact", head: true }).eq("corredor_id", corredor.id).eq("estado_contacto", "nuevo"),
    de("google_conexiones").select("ultimo_error").eq("corredor_id", corredor.id).maybeSingle(),
    de("mensajes")
      .select("id, conversacion_id, created_at, conversaciones!inner(contactos!inner(nombre, telefono, es_corredor))")
      .eq("corredor_id", corredor.id)
      .eq("estado_entrega", "fallido")
      .eq("conversaciones.contactos.es_corredor", false)
      .gte("created_at", new Date(ahora.getTime() - 2 * DIA).toISOString())
      .order("created_at", { ascending: false })
      .limit(20),
    de("correos_procesados")
      .select("gmail_id, remitente, resumen")
      .eq("corredor_id", corredor.id)
      .eq("tipo", "cliente")
      .eq("borrador", true)
      .gte("created_at", new Date(ahora.getTime() - DIA).toISOString())
      .order("created_at", { ascending: false })
      .limit(5),
  ]);

  // Si algo no se pudo leer no se dice "estás al día": quien llama muestra que falló.
  const fallo = [citas, seguimientos, ofertas, anuncios, dudas, duenos, google, fallidos, correos].find((r) => r.error)?.error;
  if (fallo) throw fallo;

  type Casa = { titulo: string; zona?: string | null; estado?: string };
  const datos: DatosAtencion = {
    ahora,
    zona,
    hoyIso,
    asistente: corredor.nombre_asistente ?? "Patty",
    pendientes,
    sinContestar,
    citas: (citas.data ?? []).map((c) => ({
      id: c.id as string,
      inicio: c.inicio as string,
      fin: c.fin as string,
      estado: c.estado as EstadoCita,
      cliente: uno(c.contactos as unknown as (Persona & { id: string }) | (Persona & { id: string })[] | null),
      casa: uno(c.propiedades as unknown as Casa | Casa[] | null),
    })),
    seguimientos: (seguimientos.data ?? []) as DatosAtencion["seguimientos"],
    ofertas: (ofertas.data ?? []) as DatosAtencion["ofertas"],
    anuncios: (anuncios.data ?? []).map((a) => ({
      id: a.id as string,
      estado: a.estado as string,
      vence_en: a.vence_en as string,
      titulo: (a.titulo as string | null) ?? uno(a.propiedades as unknown as Casa | Casa[] | null)?.titulo ?? "Tu anuncio",
      casaEstado: uno(a.propiedades as unknown as Casa | Casa[] | null)?.estado ?? null,
    })),
    dudas: { total: dudas.count ?? 0, primera: (dudas.data?.[0]?.tema as string | undefined) ?? null },
    duenosNuevos: duenos.count ?? 0,
    googleConError: !!google.data?.ultimo_error,
    fallidos: (fallidos.data ?? []).map((m) => ({
      conversacionId: m.conversacion_id as string,
      cuando: m.created_at as string,
      cliente: uno((m.conversaciones as unknown as { contactos: Persona | Persona[] } | null)?.contactos ?? null),
    })),
    correos: (correos.data ?? []).map((c) => ({
      id: c.gmail_id as string,
      remitente: c.remitente as string | null,
      resumen: c.resumen as string | null,
    })),
  };
  return armarAtencion(datos);
});
