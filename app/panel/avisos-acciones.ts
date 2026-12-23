"use server";

import { atencionDe } from "@/lib/panel/atencion";
import type { AvisoPanel } from "@/lib/panel/atencion-reglas";
import { errorSeguro } from "@/lib/monitoreo/errores";
import { sesionConCorredor } from "@/lib/panel/sesion";

/** La lista de la campana: lo que pide atención ahora, hoy y esta semana. Solo lee, con la sesión del corredor. */
export async function avisosDelPanel(): Promise<{ ok: true; avisos: AvisoPanel[] } | { ok: false }> {
  const { supabase, corredor } = await sesionConCorredor();
  try {
    return { ok: true, avisos: await atencionDe(supabase, corredor) };
  } catch (e) {
    console.error("avisos_panel", errorSeguro(e));
    return { ok: false };
  }
}
