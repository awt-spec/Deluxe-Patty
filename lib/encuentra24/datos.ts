import type { SupabaseClient } from "@supabase/supabase-js";
import type { Corredor } from "../datos/tipos";
import { todas } from "../datos/todas";
import type { Bloqueado, LeadDueno } from "./busqueda";
import { permisoVigente, type AlmacenExtension, type EstadoBusqueda } from "./extension";
import type { AnuncioE24 } from "./parsear";
import { fotosValidas, senalesParaGuardar } from "./senales";
import { ErrorDatos } from "../monitoreo/errores";

// Consultas de la búsqueda de dueños (worker y extensión de Chrome). Corre con service_role: todo
// filtra por corredor_id, salvo buscar a quién pertenece un código o un permiso de la extensión.

export type CorredorBusqueda = Corredor & {
  zonas_e24: string[];
  categoria_busqueda_e24: string;
  precio_busqueda_min: number | null;
  precio_busqueda_max: number | null;
};

function verificar(error: { message: string; code?: string } | null, que: string): void {
  if (error) throw new ErrorDatos(que, error.code, error.message);
}

const COLUMNAS_BUSQUEDA =
  "id, nombre, nombre_contacto, whatsapp_numero, whatsapp_phone_number_id, whatsapp_corredor, zona_horaria, tono, reglas_escalamiento, tope_mensajes_mes, aviso_mensajes_mes, respuesta_automatica, duracion_visita_min, margen_visitas_min, anticipacion_min_horas, horizonte_agenda_dias, hora_plan_dia, marca, nombre_asistente, zonas_e24, categoria_busqueda_e24, precio_busqueda_min, precio_busqueda_max";

export async function corredoresConBusqueda(db: SupabaseClient): Promise<CorredorBusqueda[]> {
  const { data, error } = await db
    .from("corredores")
    .select(COLUMNAS_BUSQUEDA)
    .eq("activo", true)
    .neq("zonas_e24", "{}");
  verificar(error, "corredoresConBusqueda");
  return (data ?? []) as CorredorBusqueda[];
}

export async function idsVistos(db: SupabaseClient, corredorId: string): Promise<Set<string>> {
  const filas = await todas<{ e24_id: string }>("idsVistos", (desde, hasta) =>
    db.from("leads_duenos").select("e24_id").eq("corredor_id", corredorId).order("e24_id").range(desde, hasta),
  );
  return new Set(filas.map((l) => l.e24_id));
}

export async function bloqueados(db: SupabaseClient, corredorId: string): Promise<Bloqueado[]> {
  const { data, error } = await db
    .from("corredores_bloqueados")
    .select("nombre, anunciante_e24_id, telefono")
    .eq("corredor_id", corredorId);
  verificar(error, "bloqueados");
  return (data ?? []) as Bloqueado[];
}

export async function guardarLeads(db: SupabaseClient, corredorId: string, semana: string, leads: LeadDueno[]) {
  if (leads.length === 0) return;
  const filas = leads.map(({ anuncio: a, puntaje, senales }) => ({
    corredor_id: corredorId,
    e24_id: a.id,
    url: a.url,
    titulo: a.titulo,
    zona: a.zona,
    precio: a.precio,
    moneda: a.moneda === "USD" || a.moneda === "CRC" ? a.moneda : null,
    nombre_anunciante: a.anunciante.nombre,
    anunciante_e24_id: a.anunciante.id,
    descripcion: a.descripcion.slice(0, 4000),
    m2_construccion: a.m2Construccion,
    habitaciones: a.habitaciones,
    // Solo fotos https de *.encuentra24.com (los anuncios guardados antes no traen `fotos`).
    foto_url: fotosValidas([a.fotoPrincipal])[0] ?? null,
    es_dueno: true,
    puntaje,
    senales: senalesParaGuardar(senales, a.fotos ?? [a.fotoPrincipal]),
    semana,
  }));
  const { error } = await db
    .from("leads_duenos")
    .upsert(filas, { onConflict: "corredor_id,e24_id", ignoreDuplicates: true });
  verificar(error, "guardarLeads");
}

const claveHecha = (corredorId: string) => `busqueda_hecha:${corredorId}`;

/** Datos de la extensión de Chrome (lib/encuentra24/extension.ts). */
/** Un prefijo literal para LIKE ("_" y "%" no hacen de comodín). */
export const comoPrefijo = (p: string) => `${p.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

/**
 * Las claves de frenos y cuentas en `alertas` (una fila por clave) se barren al pasar su tiempo, sin cron ni migración:
 * las que empiezan con `prefijo` y se reclamaron antes de `antes` (500 por vez; se vuelve a barrer la próxima).
 */
export async function borrarClavesViejas(db: SupabaseClient, prefijo: string, antes: Date): Promise<void> {
  const { data, error } = await db
    .from("alertas")
    .select("clave, enviada_at")
    .like("clave", comoPrefijo(prefijo))
    .lt("enviada_at", antes.toISOString())
    .limit(500);
  verificar(error, "borrarClavesViejas");
  // Se vuelve a mirar aquí el prefijo y la hora: solo se borra lo que de verdad cumple.
  const viejas = ((data ?? []) as { clave: unknown; enviada_at: unknown }[])
    .filter((f) => typeof f.clave === "string" && f.clave.startsWith(prefijo) && new Date(String(f.enviada_at)).getTime() < antes.getTime())
    .map((f) => f.clave as string);
  if (viejas.length === 0) return;
  const { error: e2 } = await db.from("alertas").delete().in("clave", viejas);
  verificar(e2, "borrarClavesViejas (borrar)");
}

export function crearAlmacenExtension(db: SupabaseClient): AlmacenExtension {
  const borrarViejas = (prefijo: string, antes: Date) => borrarClavesViejas(db, prefijo, antes);
  return {
    async guardarCodigo(corredorId, codigoHash, vence) {
      // Un solo código vigente por corredor: pedir otro anula el anterior.
      const { error: e1 } = await db
        .from("extension_conexiones")
        .delete()
        .eq("corredor_id", corredorId)
        .is("token_hash", null);
      verificar(e1, "guardarCodigo (anteriores)");
      const { error } = await db
        .from("extension_conexiones")
        .insert({ corredor_id: corredorId, codigo_hash: codigoHash, codigo_vence_at: vence.toISOString() });
      verificar(error, "guardarCodigo");
    },

    async canjearCodigo(codigoHash, tokenHash, ahora) {
      const { data, error } = await db
        .from("extension_conexiones")
        .update({ codigo_hash: null, codigo_vence_at: null, token_hash: tokenHash, conectada_at: ahora.toISOString() })
        .eq("codigo_hash", codigoHash)
        .gt("codigo_vence_at", ahora.toISOString())
        .is("token_hash", null)
        .select("corredor_id")
        .maybeSingle();
      verificar(error, "canjearCodigo");
      return (data?.corredor_id as string | undefined) ?? null;
    },

    async corredorDeToken(tokenHash, ahora) {
      // Primero se mira si sigue vigente (60 días sin uso, permisoVigente) y solo entonces se anota el uso: si no,
      // cada intento lo renovaría. Uno vencido queda revocado y la extensión recibe "conéctala de nuevo".
      const { data, error } = await db
        .from("extension_conexiones")
        .select("id, corredor_id, conectada_at, ultimo_uso_at, corredores!inner(activo)")
        .eq("token_hash", tokenHash)
        .is("revocada_at", null)
        .maybeSingle();
      verificar(error, "corredorDeToken");
      if (!data) return null;
      const id = data.id as string;
      const corredorId = data.corredor_id as string;
      const fechas = data as unknown as { conectada_at: string | null; ultimo_uso_at: string | null };
      if (!permisoVigente(fechas, ahora)) {
        const { error: e2 } = await db
          .from("extension_conexiones")
          .update({ revocada_at: ahora.toISOString() })
          .eq("corredor_id", corredorId)
          .eq("id", id)
          .is("revocada_at", null);
        verificar(e2, "corredorDeToken (vencido)");
        return null;
      }
      const { error: e3 } = await db
        .from("extension_conexiones")
        .update({ ultimo_uso_at: ahora.toISOString() })
        .eq("corredor_id", corredorId)
        .eq("id", id);
      verificar(e3, "corredorDeToken (uso)");
      const corredor = data.corredores as unknown as { activo: boolean } | undefined;
      return corredor?.activo ? corredorId : null;
    },

    async revocarToken(tokenHash, ahora) {
      const { error } = await db
        .from("extension_conexiones")
        .update({ revocada_at: ahora.toISOString() })
        .eq("token_hash", tokenHash)
        .is("revocada_at", null);
      verificar(error, "revocarToken");
    },

    async revocarTodas(corredorId, ahora) {
      const { error } = await db
        .from("extension_conexiones")
        .update({ revocada_at: ahora.toISOString() })
        .eq("corredor_id", corredorId)
        .not("token_hash", "is", null)
        .is("revocada_at", null);
      verificar(error, "revocarTodas");
    },

    async corredor(corredorId) {
      const { data, error } = await db
        .from("corredores")
        .select(COLUMNAS_BUSQUEDA)
        .eq("id", corredorId)
        .eq("activo", true)
        .maybeSingle();
      verificar(error, "corredor (extensión)");
      return (data as CorredorBusqueda | null) ?? null;
    },

    idsVistos: (corredorId) => idsVistos(db, corredorId),
    bloqueados: (corredorId) => bloqueados(db, corredorId),

    async crearBusqueda(corredorId, estado) {
      const { error: e1 } = await db.from("busquedas_extension").delete().eq("corredor_id", corredorId);
      verificar(e1, "crearBusqueda (anteriores)");
      const { data, error } = await db
        .from("busquedas_extension")
        .insert({ corredor_id: corredorId, estado })
        .select("id")
        .single();
      verificar(error, "crearBusqueda");
      return data!.id as string;
    },

    async busqueda(corredorId, id) {
      const { data, error } = await db
        .from("busquedas_extension")
        .select("estado")
        .eq("corredor_id", corredorId)
        .eq("id", id)
        .is("terminada_at", null)
        .maybeSingle();
      verificar(error, "busqueda (extensión)");
      return (data?.estado as EstadoBusqueda | undefined) ?? null;
    },

    async estadoDe(corredorId, id) {
      const { data, error } = await db
        .from("busquedas_extension")
        .select("estado")
        .eq("corredor_id", corredorId)
        .eq("id", id)
        .maybeSingle();
      verificar(error, "estadoDe (extensión)");
      return (data?.estado as EstadoBusqueda | undefined) ?? null;
    },

    async guardarEstado(corredorId, id, estado) {
      const { error } = await db.from("busquedas_extension").update({ estado }).eq("corredor_id", corredorId).eq("id", id);
      verificar(error, "guardarEstado (extensión)");
    },

    async agregarAnuncios(corredorId, id, anuncios) {
      if (anuncios.length === 0) return [];
      const filas = anuncios.map((a) => ({ busqueda_id: id, corredor_id: corredorId, e24_id: a.id, anuncio: a }));
      // Solo vuelven las filas insertadas: los anuncios que ya estaban en esta búsqueda no cuentan como nuevos.
      const { data, error } = await db
        .from("busquedas_extension_anuncios")
        .upsert(filas, { onConflict: "busqueda_id,e24_id", ignoreDuplicates: true })
        .select("e24_id");
      verificar(error, "agregarAnuncios (extensión)");
      return (data ?? []).map((f) => f.e24_id as string);
    },

    async anuncios(corredorId, id) {
      const { data, error } = await db
        .from("busquedas_extension_anuncios")
        .select("anuncio")
        .eq("corredor_id", corredorId)
        .eq("busqueda_id", id);
      verificar(error, "anuncios (extensión)");
      return (data ?? []).map((f) => f.anuncio as AnuncioE24);
    },

    async terminar(corredorId, id, ahora) {
      const { error } = await db
        .from("busquedas_extension")
        .update({ terminada_at: ahora.toISOString() })
        .eq("corredor_id", corredorId)
        .eq("id", id);
      verificar(error, "terminar (extensión)");
      const { error: e2 } = await db
        .from("busquedas_extension_anuncios")
        .delete()
        .eq("corredor_id", corredorId)
        .eq("busqueda_id", id);
      verificar(e2, "terminar (anuncios)");
    },

    guardarLeads: (corredorId, semana, leads) => guardarLeads(db, corredorId, semana, leads),

    // Sin tabla propia (no hay migraciones nuevas): la fecha de la última búsqueda terminada queda en `alertas`
    // con la clave busqueda_hecha:<corredor> (reclamar_alerta con 0 minutos siempre la pone en "ahora").
    async marcarBusquedaHecha(corredorId) {
      const { error } = await db.rpc("reclamar_alerta", { p_clave: claveHecha(corredorId), p_minutos: 0 });
      verificar(error, "marcarBusquedaHecha");
    },

    async ultimaBusqueda(corredorId) {
      const { data: alerta, error } = await db.from("alertas").select("enviada_at").eq("clave", claveHecha(corredorId)).maybeSingle();
      verificar(error, "ultimaBusqueda (alerta)");
      // Las búsquedas de antes de esta marca (o las del worker) se reconocen por el último dueño guardado.
      const { data: lead, error: e2 } = await db
        .from("leads_duenos")
        .select("created_at")
        .eq("corredor_id", corredorId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      verificar(e2, "ultimaBusqueda (dueños)");
      const fechas = [alerta?.enviada_at, lead?.created_at]
        .filter((f): f is string => typeof f === "string")
        .map((f) => new Date(f).getTime())
        .filter(Number.isFinite);
      return fechas.length ? new Date(Math.max(...fechas)) : null;
    },

    async reservarBusquedaAuto(corredorId, horas) {
      const { data, error } = await db.rpc("reclamar_alerta", { p_clave: `busqueda_auto:${corredorId}`, p_minutos: horas * 60 });
      verificar(error, "reservarBusquedaAuto");
      return data === true;
    },

    // Sin tabla nueva: cada página leída del día es una clave paginasdia:<corredor>:<día>:<n> en `alertas`. Se
    // cuentan las que hay y se reclama la siguiente (atómico); si otra página ganó ese número, se prueba el que sigue.
    async reservarPaginaDelDia(corredorId, dia, max) {
      const prefijo = `paginasdia:${corredorId}:${dia}:`;
      const { count, error } = await db.from("alertas").select("clave", { count: "exact", head: true }).like("clave", `${prefijo}%`);
      verificar(error, "reservarPaginaDelDia (contar)");
      for (let n = (count ?? 0) + 1; n <= max; n++) {
        // Dos días de ventana: la clave de hoy no se vuelve a reclamar aunque el día local dure más que el UTC.
        const { data, error: e2 } = await db.rpc("reclamar_alerta", { p_clave: `${prefijo}${n}`, p_minutos: 2 * 24 * 60 });
        verificar(e2, "reservarPaginaDelDia");
        if (data === true) {
          // La primera del día barre las claves de días pasados (no quedan para siempre en `alertas`).
          if (n === 1) await borrarViejas(`paginasdia:${corredorId}:`, new Date(Date.now() - 3 * 86_400_000));
          return true;
        }
      }
      return false;
    },

    async paginasDelDia(corredorId, dia) {
      const { count, error } = await db.from("alertas").select("clave", { count: "exact", head: true }).like("clave", `paginasdia:${corredorId}:${dia}:%`);
      verificar(error, "paginasDelDia");
      return count ?? 0;
    },

    async ultimaVez(clave) {
      const { data, error } = await db.from("alertas").select("enviada_at").eq("clave", clave).maybeSingle();
      verificar(error, "ultimaVez");
      const t = typeof data?.enviada_at === "string" ? new Date(data.enviada_at) : null;
      return t && Number.isFinite(t.getTime()) ? t : null;
    },

    borrarViejas: (prefijo, antes) => borrarViejas(prefijo, antes),

    async reclamar(clave, minutos) {
      const { data, error } = await db.rpc("reclamar_alerta", { p_clave: clave, p_minutos: minutos });
      verificar(error, "reclamar (extensión)");
      return data === true;
    },
  };
}
