"use server";

import { revalidatePath } from "next/cache";
import { esperarAlertas } from "@/lib/asistente/dependencias";
import { dependenciasPreparar } from "@/lib/encuentra24/extension-servidor";
import { prepararDesdeExtension } from "@/lib/encuentra24/llenar";
import { errorSeguro } from "@/lib/monitoreo/errores";
import { bien, mal, type Resultado } from "@/lib/panel/resultado";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { leerEnvio, reclamarEnvio } from "@/lib/panel/una-vez";
import { createAdminClient } from "@/lib/supabase/admin";

const ES_ID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

/**
 * «Preparar un anuncio»: `casa` (su id) y `envio`. La asistente escribe el título y la descripción con los mismos frenos que la
 * extensión: la energía, 4 por minuto y nada de gasto en la demo. Si la casa ya tenía uno por publicar, ese se reescribe.
 */
export async function prepararAnuncioDeCasa(f: FormData): Promise<Resultado> {
  const { corredor } = await sesionConCorredor();
  const casaId = String(f.get("casa") ?? "").trim();
  if (!casaId) return mal("Elige la casa del anuncio.", "casa");
  if (!ES_ID.test(casaId)) return mal("No encontré esa casa. Vuelve a elegirla.", "casa");
  // Un doble toque escribiría (y cobraría) el texto dos veces.
  const turno = await reclamarEnvio(createAdminClient(), "preparar_anuncio", corredor.id, leerEnvio(f), casaId);
  if (!turno.primero) return bien("Ese anuncio ya se está preparando: en un momento sale en «Por publicar».");
  const nombre = (corredor.nombre_asistente ?? "").trim() || "Patty";
  try {
    const r = await prepararDesdeExtension(dependenciasPreparar(corredor), corredor, casaId);
    if (r.ok && r.demo) return bien(`En la demo ${nombre} no escribe anuncios de verdad. En tu cuenta, aquí verías el texto listo para publicarlo.`);
    if (r.ok && r.anuncio) {
      revalidatePath("/panel/anuncios");
      return bien(`Listo: ${nombre} escribió el anuncio. Revísalo antes de publicarlo.`, { ir: `/panel/anuncios/${r.anuncio.id}` });
    }
    await turno.soltar();
    // La vendieron o la borraron mientras se escribía.
    if (r.ok) return mal("Esa casa ya no está en oferta. Elige otra.", "casa");
    return mal(r.mensaje, r.motivo === "no_encontrada" ? "casa" : undefined);
  } catch (e) {
    await turno.soltar();
    console.error(JSON.stringify({ evento: "error_preparar_anuncio", corredorId: corredor.id, error: errorSeguro(e) }));
    return mal("No se pudo preparar el anuncio. Vuelve a intentarlo en un rato.");
  } finally {
    await esperarAlertas();
  }
}
