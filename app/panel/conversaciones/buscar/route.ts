import { NextResponse, type NextRequest } from "next/server";
import { buscarChats } from "@/lib/panel/bandeja";
import { sesionConCorredor } from "@/lib/panel/sesion";

async function loBuscado(req: NextRequest): Promise<string> {
  try {
    const pedido: unknown = await req.json();
    return pedido && typeof pedido === "object" && "q" in pedido && typeof pedido.q === "string" ? pedido.q : "";
  } catch {
    return ""; // Un pedido que no se entiende es lo mismo que no buscar nada.
  }
}

// Buscar en todos los chats (`buscarEnChats`). Es POST para que lo buscado, que puede ser un nombre o un teléfono, no quede en la dirección.
export async function POST(req: NextRequest) {
  const { supabase, corredor } = await sesionConCorredor();
  return NextResponse.json(await buscarChats(supabase, corredor.id, await loBuscado(req)), { headers: { "Cache-Control": "private, no-store" } });
}
