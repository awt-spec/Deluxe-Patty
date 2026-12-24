"use server";

import { revalidatePath } from "next/cache";
import { conPunto } from "@/lib/agenda/formato";
import { nombreEtapa } from "@/lib/panel/duenos";
import { bien, mal, type Resultado } from "@/lib/panel/resultado";
import { sesionConCorredor } from "@/lib/panel/sesion";

const ES_ID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

/**
 * «Le escribí otra vez» (`lead`): sigue en «Les escribí», pero los días sin respuesta se cuentan desde hoy y deja de salir en «A quién
 * hablarle hoy». Solo si nadie lo movió mientras tanto. Se deshace con `deshacerDueno`, que devuelve la fecha de antes.
 */
export async function escribirOtraVez(f: FormData): Promise<Resultado> {
  const { supabase, corredor } = await sesionConCorredor();
  const id = String(f.get("lead") ?? "");
  if (!ES_ID.test(id)) return mal("No encontré ese dueño.");
  const falla = (error: { code?: string } | null) => {
    console.error(JSON.stringify({ evento: "error_escribir_otra_vez", corredorId: corredor.id, codigo: error?.code ?? null }));
    return mal("No se pudo guardar. Vuelve a intentarlo.");
  };

  const { data: lead, error } = await supabase
    .from("leads_duenos")
    .select("nombre_anunciante, estado_contacto, estado_at")
    .eq("corredor_id", corredor.id)
    .eq("id", id)
    .maybeSingle();
  if (error) return falla(error);
  if (!lead) return mal("No encontré ese dueño.");
  const quien = (lead.nombre_anunciante as string | null)?.trim() || "ese dueño";
  const yaVa = (estado: string) => mal(`${quien.charAt(0).toUpperCase()}${quien.slice(1)} ya va en «${nombreEtapa(estado)}». Actualicé la lista.`);
  if (lead.estado_contacto !== "contactado") {
    revalidatePath("/panel/duenos");
    return yaVa(lead.estado_contacto as string);
  }

  const { data: guardado, error: alGuardar } = await supabase
    .from("leads_duenos")
    .update({ estado_at: new Date().toISOString() })
    .eq("corredor_id", corredor.id)
    .eq("id", id)
    .eq("estado_contacto", "contactado")
    .select("id");
  if (alGuardar) return falla(alGuardar);
  revalidatePath("/panel/duenos");
  revalidatePath("/panel");
  if (!guardado?.length) return mal("Ese dueño cambió de etapa mientras tanto. Actualicé la lista.");
  return bien(conPunto(`Anotado: hoy le escribiste otra vez a ${quien}`), {
    deshacer: { lead: id, desde: "contactado", estado: "contactado", estado_at: lead.estado_at as string, dueno: "si" },
  });
}
