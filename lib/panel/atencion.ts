import "server-only";
import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { queHacerAnuncios } from "../anuncios/que-hacer";
import { rendimientoAnuncios, type AnuncioGuardado, type CasaDeAnuncio } from "../anuncios/rendimiento";
import { esActivo } from "../crm/cartera";
import type { Corredor, EstadoCita } from "../datos/tipos";
import { losSinContestar } from "../datos/sin-contestar";
import { todas } from "../datos/todas";
import { fechaIso, fechaLocal, limitesDia } from "../agenda/tiempo";
import { ErrorDatos } from "../monitoreo/errores";
import { armarAtencion, type AvisoPanel, type DatosAtencion } from "./atencion-reglas";
import { pendientesDe } from "./pendientes";

const DIA = 24 * 60 * 60_000;
const uno = <T,>(v: T | T[] | null): T | null => (Array.isArray(v) ? (v[0] ?? null) : v);

type Persona = { nombre: string | null; telefono: string };
type Visita = { id: string; inicio: string; fin: string; estado: EstadoCita; contactos: (Persona & { id: string; etapa: string }) | (Persona & { id: string; etapa: string })[] | null; propiedades: Casa | Casa[] | null };
type Casa = { titulo: string; zona: string | null };
type Recordatorio = Omit<DatosAtencion["seguimientos"][number], "activo"> & { etapa: string };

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
  // Los que se cuentan (visitas, recordatorios, anuncios) se leen todos: con un tope, el número del menú no sería el de su pantalla.
  const [pendientes, sinContestar, citas, seguimientos, guardados, casas, ofertas, dudas, duenos, google, fallidos, correos] = await Promise.all([
    pendientesDe(supabase, corredor.id, ahora),
    losSinContestar(supabase, corredor.id, ahora),
    todas<Visita>("leer_avisos (visitas)", (desde, hasta) =>
      de("citas")
        .select("id, inicio, fin, estado, contactos(id, nombre, telefono, etapa), propiedades(titulo, zona)")
        .eq("corredor_id", corredor.id)
        .in("estado", ["agendada", "confirmada"])
        .lt("inicio", finManana.toISOString())
        .order("inicio")
        .order("id")
        .range(desde, hasta),
    ),
    todas<Recordatorio>("leer_avisos (recordatorios)", (desde, hasta) =>
      de("contactos")
        .select("id, nombre, telefono, etapa, seguimiento_fecha, seguimiento_nota")
        .eq("corredor_id", corredor.id)
        .eq("es_corredor", false)
        .lte("seguimiento_fecha", hoyIso)
        .order("seguimiento_fecha", { ascending: false })
        .order("id")
        .range(desde, hasta),
    ),
    todas<AnuncioGuardado>("leer_avisos (anuncios)", (desde, hasta) =>
      de("anuncios_e24").select("id, referencia, titulo, url, estado, publicado_en, vence_en, propiedad_id").eq("corredor_id", corredor.id).order("id").range(desde, hasta),
    ),
    todas<Omit<CasaDeAnuncio, "portada">>("leer_avisos (casas)", (desde, hasta) =>
      de("propiedades").select("id, codigo, titulo, estado, operacion, precio, moneda, url_e24").eq("corredor_id", corredor.id).order("id").range(desde, hasta),
    ),
    de("contactos")
      .select("id, nombre, telefono, oferta_monto, oferta_moneda, ultima_actividad_at")
      .eq("corredor_id", corredor.id)
      .eq("etapa", "negociando")
      .lt("ultima_actividad_at", new Date(ahora.getTime() - 4 * DIA).toISOString())
      .order("ultima_actividad_at")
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
      // Con lo último que sí salió o llegó en ese chat: si ya siguieron hablando, no hay nada que arreglar.
      .select("id, conversacion_id, created_at, conversaciones!inner(contactos!inner(nombre, telefono, es_corredor), mensajes(created_at))")
      .eq("corredor_id", corredor.id)
      .eq("estado_entrega", "fallido")
      .eq("conversaciones.contactos.es_corredor", false)
      .or("estado_entrega.is.null,estado_entrega.neq.fallido", { referencedTable: "conversaciones.mensajes" })
      .or("estado_borrador.is.null,estado_borrador.in.(aprobado,corregido)", { referencedTable: "conversaciones.mensajes" })
      .gte("created_at", new Date(ahora.getTime() - 2 * DIA).toISOString())
      .order("created_at", { ascending: false })
      .order("created_at", { referencedTable: "conversaciones.mensajes", ascending: false })
      .limit(1, { referencedTable: "conversaciones.mensajes" })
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
  const fallo = [ofertas, dudas, duenos, google, fallidos, correos].find((r) => r.error)?.error;
  if (fallo) throw new ErrorDatos("leer_avisos", fallo.code, "");

  // La misma lista de «Qué hacer hoy» de Anuncios. Quién escribió por cada uno no cambia lo que pide: aquí no se lee.
  const susCasas = casas.map((c) => ({ ...c, portada: null }));
  const anuncios = rendimientoAnuncios({ anuncios: guardados, casas: susCasas, clientes: [], llegadas: [], visitas: [], hoy: hoyIso, desde: ahora }).anuncios;
  const faltan = new Map(anuncios.map((a) => [a.id, a.vigencia.dias]));

  const datos: DatosAtencion = {
    ahora,
    zona,
    hoyIso,
    asistente: corredor.nombre_asistente ?? "Patty",
    pendientes,
    sinContestar,
    citas: citas.map(({ contactos, propiedades, ...c }) => {
      const cliente = uno(contactos);
      return { ...c, cliente: cliente && { id: cliente.id, nombre: cliente.nombre, telefono: cliente.telefono, activo: esActivo(cliente.etapa) }, casa: uno(propiedades) };
    }),
    seguimientos: seguimientos.map(({ etapa, ...s }) => ({ ...s, activo: esActivo(etapa) })),
    ofertas: (ofertas.data ?? []) as DatosAtencion["ofertas"],
    anuncios: queHacerAnuncios(anuncios, susCasas).flatMap(({ tipo, nombre, anuncioId }) => (tipo === "sin_anuncio" || !anuncioId ? [] : [{ id: anuncioId, tipo, nombre, faltan: faltan.get(anuncioId) ?? null }])),
    dudas: { total: dudas.count ?? 0, primera: (dudas.data?.[0]?.tema as string | undefined) ?? null },
    duenosNuevos: duenos.count ?? 0,
    googleConError: !!google.data?.ultimo_error,
    fallidos: (fallidos.data ?? []).map((m) => {
      const chat = m.conversaciones as unknown as { contactos: Persona | Persona[]; mensajes?: { created_at: string }[] } | null;
      return { conversacionId: m.conversacion_id as string, cuando: m.created_at as string, cliente: uno(chat?.contactos ?? null), ultimo: chat?.mensajes?.[0]?.created_at ?? null };
    }),
    correos: (correos.data ?? []).map((c) => ({
      id: c.gmail_id as string,
      remitente: c.remitente as string | null,
      resumen: c.resumen as string | null,
    })),
  };
  return armarAtencion(datos);
});
