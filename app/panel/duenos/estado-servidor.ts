import "server-only";
import { crearAlmacenExtension } from "@/lib/encuentra24/datos";
import { ErrorDatos, errorSeguro } from "@/lib/monitoreo/errores";
import { reportarFalla } from "@/lib/monitoreo/fallas";
import type { sesionConCorredor } from "@/lib/panel/sesion";
import { createAdminClient } from "@/lib/supabase/admin";

type Sesion = Pick<Awaited<ReturnType<typeof sesionConCorredor>>, "supabase" | "corredor">;

const DIA = 24 * 60 * 60_000;

/** Lo que sabe el servidor de la extensión del corredor: si hay una conectada y cuándo buscó por última vez. */
export async function estadoDelServidor({ supabase, corredor }: Sesion): Promise<{
  conectada: boolean;
  ultimaBusquedaDias: number | null;
  /** Fecha (ISO) de la última búsqueda terminada, o null. */
  ultimaBusqueda: string | null;
  demo: boolean;
  corredor: string;
  /** Nombre de la asistente (el que se ve en la barra sobre Encuentra24). */
  asistente: string;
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
  const conectada = !demo && (conexiones?.length ?? 0) > 0;
  let ultimaBusquedaDias: number | null = null;
  let ultimaBusqueda: string | null = null;
  if (!demo) {
    // La última búsqueda vive en alertas (solo el backend la lee): se consulta filtrando por el corredor de la sesión.
    const ultima = await crearAlmacenExtension(createAdminClient())
      .ultimaBusqueda(corredor.id)
      .catch((e: unknown) => {
        anotar(e);
        return null;
      });
    if (ultima) {
      ultimaBusquedaDias = Math.max(0, Math.floor((Date.now() - ultima.getTime()) / DIA));
      ultimaBusqueda = ultima.toISOString();
    }
  }
  return { conectada, ultimaBusquedaDias, ultimaBusqueda, demo, corredor: corredor.nombre ?? "", asistente: corredor.nombre_asistente?.trim() || "Patty" };
}
