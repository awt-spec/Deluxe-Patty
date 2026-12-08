"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { DURACION_ANUNCIO_DIAS, leerFechaVencimiento, sumarDiasIso } from "@/lib/anuncios/vigencia";
import { diaEn } from "@/lib/formato";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { createAdminClient } from "@/lib/supabase/admin";

// Vigencia de un anuncio de Encuentra24: "Ya lo renové" y "Cambiar la fecha". Primero se comprueba con la sesión del
// corredor (RLS) que el anuncio es suyo y está publicado o vencido; el cambio lo hace el backend, siempre con su
// corredor_id. Es idempotente (repetirla deja lo mismo), así que un doble toque no hace daño. Nada de datos personales.

const ES_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Adónde vuelve: la lista o la guía de publicar de ese mismo anuncio (nunca una dirección de afuera). */
function rutaDeVuelta(id: string, volver: string): string {
  return volver === "publicar" ? `/panel/anuncios/${id}/publicar` : "/panel/anuncios";
}

function terminar(ruta: string, aviso: string): never {
  revalidatePath("/panel/anuncios");
  redirect(`${ruta}?aviso=${encodeURIComponent(aviso)}`);
}

async function anuncioPropio(id: string) {
  const { supabase, corredor } = await sesionConCorredor();
  if (!ES_ID.test(id)) return { corredor, anuncio: null };
  const { data } = await supabase
    .from("anuncios_e24")
    .select("id, estado")
    .eq("corredor_id", corredor.id)
    .eq("id", id)
    .in("estado", ["activo", "vencido"])
    .maybeSingle();
  return { corredor, anuncio: (data as { id: string; estado: string } | null) ?? null };
}

/** "Ya lo renové": el corredor renovó el anuncio en Encuentra24; vuelve a durar 30 días desde hoy. */
export async function renovarAnuncio(f: FormData) {
  const id = String(f.get("id") ?? "");
  const ruta = rutaDeVuelta(id, String(f.get("volver") ?? ""));
  const { corredor, anuncio } = await anuncioPropio(id);
  if (!anuncio) terminar(ruta, "No encontré ese anuncio publicado.");
  const hoy = diaEn(corredor.zona_horaria);
  const { error } = await createAdminClient()
    .from("anuncios_e24")
    .update({ vence_en: sumarDiasIso(hoy, DURACION_ANUNCIO_DIAS), estado: "activo", aviso_vencimiento_enviado_at: null })
    .eq("corredor_id", corredor.id)
    .eq("id", anuncio.id);
  terminar(ruta, error ? "No se pudo guardar. Intenta otra vez." : `Listo: el anuncio vence en ${DURACION_ANUNCIO_DIAS} días.`);
}

/** "Cambiar la fecha": el corredor pone a mano cuándo vence (hasta 1 año atrás y 120 días adelante). */
export async function cambiarVencimiento(f: FormData) {
  const id = String(f.get("id") ?? "");
  const ruta = rutaDeVuelta(id, String(f.get("volver") ?? ""));
  const { corredor, anuncio } = await anuncioPropio(id);
  if (!anuncio) terminar(ruta, "No encontré ese anuncio publicado.");
  const hoy = diaEn(corredor.zona_horaria);
  const leida = leerFechaVencimiento(String(f.get("vence_en") ?? ""), hoy);
  if (!leida.ok) terminar(ruta, leida.motivo);
  const { error } = await createAdminClient()
    .from("anuncios_e24")
    .update({
      vence_en: leida.fecha,
      // Con una fecha que ya pasó queda vencido; con una de hoy en adelante, publicado y con aviso nuevo.
      estado: leida.fecha < hoy ? "vencido" : "activo",
      aviso_vencimiento_enviado_at: null,
    })
    .eq("corredor_id", corredor.id)
    .eq("id", anuncio.id);
  terminar(ruta, error ? "No se pudo guardar. Intenta otra vez." : "Fecha guardada.");
}
