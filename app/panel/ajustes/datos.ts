import "server-only";
import type { sesionConCorredor } from "@/lib/panel/sesion";
import { cosasPorRevisar, estadoAvisos, estadoBuscador, estadoGoogle, estadoModo, estadoWhatsApp, type Conexion, type FilaGoogle } from "@/lib/panel/ajustes-estado";
import { energiaDelCorredor } from "@/lib/panel/energia";
import { inicioDeMes } from "@/lib/panel/negocio-patty";
import { estadoDelServidor } from "../duenos/estado-servidor";

// Lo que se lee para el índice de Ajustes y el resumen: el estado de cada conexión y el valor de cada sección. Todo con la
// sesión del corredor (RLS) y filtrado por su id. Lo que no se pudo leer llega como `undefined`: no se confunde con «no hay».

type Sesion = Awaited<ReturnType<typeof sesionConCorredor>>;

/** Lo que recibe cada sección. `datos` va sin esperar: lo suyo se lee al mismo tiempo. */
export interface PropsSeccion {
  sesion: Sesion;
  datos: Promise<DatosAjustes>;
  ahora: Date;
}

export interface Busqueda {
  zonas: string[];
  min: number | null;
  max: number | null;
}

const SEMANA = 7 * 24 * 60 * 60_000;

/** Si la lectura falló, lo registra (solo el código) y contesta true. */
export function fallo(que: string, corredorId: string, error: { code?: string } | null) {
  if (error) console.error(JSON.stringify({ evento: "error_leer_ajustes", que, corredorId, codigo: error.code ?? null }));
  return !!error;
}

export async function datosAjustes({ supabase, corredor }: Pick<Sesion, "supabase" | "corredor">, ahora: Date) {
  const id = corredor.id;
  const zona = corredor.zona_horaria;
  const activo = corredor.activo !== false;
  const conectado = !!corredor.whatsapp_phone_number_id && !!process.env.WHATSAPP_ACCESS_TOKEN;
  const usaWhatsApp = activo && conectado;
  const [ultimo, fallidos, google, espera, extra, uso, extension, energia] = await Promise.all([
    usaWhatsApp
      ? supabase.from("conversaciones").select("ultimo_mensaje_cliente_at").eq("corredor_id", id).not("ultimo_mensaje_cliente_at", "is", null).order("ultimo_mensaje_cliente_at", { ascending: false }).limit(1)
      : null,
    usaWhatsApp
      ? supabase
          .from("mensajes")
          .select("id", { count: "exact", head: true })
          .eq("corredor_id", id)
          .eq("estado_entrega", "fallido")
          .gte("created_at", new Date(ahora.getTime() - SEMANA).toISOString())
      : null,
    supabase.from("google_conexiones").select("correo, conectado_at, ultimo_error").eq("corredor_id", id).maybeSingle(),
    supabase.from("mensajes").select("id", { count: "exact", head: true }).eq("corredor_id", id).eq("estado_borrador", "pendiente"),
    supabase.from("corredores").select("zonas_e24, precio_busqueda_min, precio_busqueda_max").eq("id", id).maybeSingle(),
    supabase.from("uso_mensual").select("mensajes_total").eq("corredor_id", id).eq("mes", inicioDeMes(ahora, zona)).maybeSingle(),
    estadoDelServidor({ supabase, corredor }),
    energiaDelCorredor(id),
  ]);

  const filaGoogle = fallo("google", id, google.error) ? undefined : (google.data as FilaGoogle | null);
  const busqueda: Busqueda | undefined =
    fallo("busqueda", id, extra.error) || !extra.data
      ? undefined
      : { zonas: (extra.data.zonas_e24 as string[] | null) ?? [], min: extra.data.precio_busqueda_min as number | null, max: extra.data.precio_busqueda_max as number | null };
  const pendientes = fallo("por_revisar", id, espera.error) ? undefined : (espera.count ?? 0);
  const mensajes = fallo("uso", id, uso.error) ? undefined : ((uso.data?.mensajes_total as number | null | undefined) ?? 0);
  const ultimoCliente = !ultimo || fallo("ultimo_mensaje", id, ultimo.error) ? undefined : ((ultimo.data?.[0]?.ultimo_mensaje_cliente_at as string | undefined) ?? null);
  const noLlegaron = !fallidos || fallo("no_llegaron", id, fallidos.error) ? 0 : (fallidos.count ?? 0);

  const conexiones = {
    whatsapp: estadoWhatsApp({ activo, conectado, numero: corredor.whatsapp_numero, ultimoCliente, noLlegaron }, ahora, zona),
    google: estadoGoogle(filaGoogle, zona),
    buscador: estadoBuscador({ ...extension, zonas: busqueda?.zonas.length ?? 1 }, ahora),
    modo: estadoModo({ sola: corredor.respuesta_automatica, temas: (corredor.reglas_escalamiento ?? []).length, pendientes }),
    avisos: estadoAvisos({ activo, celular: corredor.whatsapp_corredor }),
  } satisfies Record<string, Conexion>;

  return {
    conexiones,
    /** WhatsApp funciona de verdad en esta cuenta: se puede mandar una prueba. */
    usaWhatsApp,
    google: filaGoogle,
    busqueda,
    pendientes,
    mensajes,
    extension,
    energia,
    porRevisar: cosasPorRevisar(Object.values(conexiones), energia?.nivel ?? null),
  };
}

export type DatosAjustes = Awaited<ReturnType<typeof datosAjustes>>;
