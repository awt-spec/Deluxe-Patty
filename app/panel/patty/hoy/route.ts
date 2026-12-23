import { NextResponse } from "next/server";
import { errorSeguro } from "@/lib/monitoreo/errores";
import { atencionDe } from "@/lib/panel/atencion";
import { lineaDeHoy } from "@/lib/panel/patty-hoy";
import { sesionConCorredor } from "@/lib/panel/sesion";

const SIN_GUARDAR = { "Cache-Control": "private, no-store" };

// Lo de hoy en una línea, para cuando se abre el chat con la asistente: sale de los mismos avisos de la campana y el Inicio.
export async function GET() {
  const { supabase, corredor } = await sesionConCorredor();
  try {
    return NextResponse.json({ ok: true, partes: lineaDeHoy(await atencionDe(supabase, corredor)) }, { headers: SIN_GUARDAR });
  } catch (e) {
    console.error(JSON.stringify({ evento: "error_hoy_patty", corredorId: corredor.id, error: errorSeguro(e) }));
    return NextResponse.json({ ok: false }, { status: 503, headers: SIN_GUARDAR });
  }
}
