"use server";

import { atencionDe } from "@/lib/panel/atencion";
import { tareasDe, type AvisoPanel } from "@/lib/panel/atencion-reglas";
import { errorSeguro } from "@/lib/monitoreo/errores";
import { sesionConCorredor } from "@/lib/panel/sesion";

/** La lista de la campana, la misma de «Por hacer» en Inicio. Solo lee, con la sesión del corredor. */
export async function avisosDelPanel(): Promise<{ ok: true; avisos: AvisoPanel[] } | { ok: false }> {
  const { supabase, corredor } = await sesionConCorredor();
  try {
    return { ok: true, avisos: tareasDe(await atencionDe(supabase, corredor)) };
  } catch (e) {
    console.error("avisos_panel", errorSeguro(e));
    return { ok: false };
  }
}
