import { NextResponse } from "next/server";
import { errorSeguro } from "@/lib/monitoreo/errores";
import { atencionDe } from "@/lib/panel/atencion";
import { lineaDeHoy, type LoDeHoy } from "@/lib/panel/patty-hoy";
import { contadoresDe } from "@/lib/panel/secciones";
import { sesionConCorredor } from "@/lib/panel/sesion";

const SIN_GUARDAR = { "Cache-Control": "private, no-store" };

// Lo de hoy en una línea, para cuando se abre el chat con la asistente: sale de los mismos avisos de la campana y el Inicio.
export async function GET() {
  const { supabase, corredor } = await sesionConCorredor();
  try {
    const avisos = await atencionDe(supabase, corredor);
    const hoy: LoDeHoy = { partes: lineaDeHoy(avisos), numeros: contadoresDe(avisos) };
    return NextResponse.json({ ok: true, ...hoy }, { headers: SIN_GUARDAR });
  } catch (e) {
    console.error(JSON.stringify({ evento: "error_hoy_patty", corredorId: corredor.id, error: errorSeguro(e) }));
    return NextResponse.json({ ok: false }, { status: 503, headers: SIN_GUARDAR });
  }
}
