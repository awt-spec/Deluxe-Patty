import { NextResponse, type NextRequest } from "next/server";
import { mensajesAntes } from "@/lib/panel/chat";
import { sesionConCorredor } from "@/lib/panel/sesion";

// «Ver anteriores» de un chat (`verAnteriores`). Con un chat que no es suyo no trae nada.
export async function GET(req: NextRequest) {
  const { supabase, corredor } = await sesionConCorredor();
  const q = req.nextUrl.searchParams;
  const tanda = await mensajesAntes(supabase, corredor.id, q.get("chat") ?? "", q.get("antes") ?? "");
  return NextResponse.json(tanda, { headers: { "Cache-Control": "private, no-store" } });
}
