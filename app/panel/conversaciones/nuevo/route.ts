import { NextResponse, type NextRequest } from "next/server";
import { huellasDe } from "@/lib/panel/chat";
import { sesionConCorredor } from "@/lib/panel/sesion";

// ¿Hay algo nuevo? La pantalla lo pregunta cada pocos segundos (`refrescarChat`) y solo vuelve a leer si cambió algo.
export async function GET(req: NextRequest) {
  const { supabase, corredor } = await sesionConCorredor();
  const huellas = await huellasDe(supabase, corredor.id, req.nextUrl.searchParams.get("chat"));
  return NextResponse.json(huellas, { headers: { "Cache-Control": "private, no-store" } });
}
