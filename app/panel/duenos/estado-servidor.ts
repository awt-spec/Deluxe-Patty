import "server-only";
import { crearAlmacenExtension } from "@/lib/encuentra24/datos";
import { ErrorDatos, errorSeguro } from "@/lib/monitoreo/errores";
import { reportarFalla } from "@/lib/monitoreo/fallas";
import { diasQuieto } from "@/lib/panel/duenos";
import type { sesionConCorredor } from "@/lib/panel/sesion";
import { createAdminClient } from "@/lib/supabase/admin";

type Sesion = Pick<Awaited<ReturnType<typeof sesionConCorredor>>, "supabase" | "corredor">;

/**
 * Lo que sabe el servidor de la extensión del corredor: si hay una conectada y cuándo buscó por última vez. Lo que no se pudo leer
 * llega como `undefined`: no es lo mismo que «no está conectada» (`false`) ni que «nunca ha buscado» (`null`).
 */
export async function estadoDelServidor({ supabase, corredor }: Sesion): Promise<{
  conectada: boolean | undefined;
  /** Por calendario, en la zona del corredor. */
  ultimaBusquedaDias: number | null | undefined;
  /** Fecha (ISO) de la última búsqueda terminada. */
  ultimaBusqueda: string | null | undefined;
  demo: boolean;
  corredor: string;
  /** Nombre de la asistente (el que se ve en la barra sobre Encuentra24). */
  asistente: string;
  zonaHoraria: string;
}> {
  const demo = corredor.activo === false;
  // Si algo no se pudo leer, la pantalla sigue sin ese dato, pero la falla queda anotada y le llega a soporte.
  const anotar = (e: unknown) => reportarFalla("error_estado_extension", { corredorId: corredor.id, error: errorSeguro(e) });
  const { data: conexiones, error } = await supabase
    .from("extension_conexiones")
    .select("conectada_at")
    .eq("corredor_id", corredor.id)
    .not("conectada_at", "is", null)
    .is("revocada_at", null)
    .limit(1);
  if (error) anotar(new ErrorDatos("conexión de la extensión", error.code, error.message));
  const conectada = demo ? false : error ? undefined : conexiones.length > 0;
  let ultimaBusquedaDias: number | null | undefined = null;
  let ultimaBusqueda: string | null | undefined = null;
  if (!demo) {
    // La última búsqueda vive en alertas (solo el backend la lee): se consulta filtrando por el corredor de la sesión.
    try {
      const ultima = await crearAlmacenExtension(createAdminClient()).ultimaBusqueda(corredor.id);
      if (ultima) {
        ultimaBusqueda = ultima.toISOString();
        ultimaBusquedaDias = diasQuieto(ultimaBusqueda, Date.now(), corredor.zona_horaria);
      }
    } catch (e) {
      anotar(e);
      ultimaBusquedaDias = ultimaBusqueda = undefined;
    }
  }
  return {
    conectada,
    ultimaBusquedaDias,
    ultimaBusqueda,
    demo,
    corredor: corredor.nombre ?? "",
    asistente: corredor.nombre_asistente?.trim() || "Patty",
    zonaHoraria: corredor.zona_horaria,
  };
}
