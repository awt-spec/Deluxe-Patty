import { NextResponse } from "next/server";
import { chatParaEscribir, type CasaParaMandar } from "@/lib/crm/propuestas";
import { ErrorDatos } from "@/lib/monitoreo/errores";
import { ventanaDe, type VentanaChat } from "@/lib/panel/chat-reglas";
import { casasParaMandar } from "@/lib/panel/propuestas";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { createAdminClient } from "@/lib/supabase/admin";
import { esId } from "../../guardar";

export interface ParaMandar {
  casas: CasaParaMandar[];
  ventana: Pick<VentanaChat, "abierta" | "dice">;
}

const noExiste = () => NextResponse.json({ error: "no_existe" }, { status: 404 });

// Lo que necesita la ventana de mandarle una casa (conversaciones/mandar-casa.tsx): los mensajes ya armados y si WhatsApp deja
// escribirle. Se pide al tocar «Mandársela», para no armar un mensaje por casa cada vez que se abre la ficha.
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!esId(id)) return noExiste();
  const { supabase, corredor } = await sesionConCorredor();
  const [cliente, chats, casas] = await Promise.all([
    supabase.from("contactos").select("id").eq("corredor_id", corredor.id).eq("id", id).eq("es_corredor", false).maybeSingle(),
    supabase.from("conversaciones").select("id, estado, ultimo_mensaje_cliente_at").eq("corredor_id", corredor.id).eq("contacto_id", id).order("updated_at", { ascending: false }),
    casasParaMandar(supabase, createAdminClient(), corredor, id),
  ]);
  if (cliente.error) throw new ErrorDatos("leer_para_mandar", cliente.error.code, "");
  if (chats.error) throw new ErrorDatos("leer_chats_para_mandar", chats.error.code, "");
  if (!cliente.data) return noExiste();
  const chat = chatParaEscribir((chats.data ?? []) as { estado: string; ultimo_mensaje_cliente_at: string | null }[]);
  const { abierta, dice } = ventanaDe(chat?.ultimo_mensaje_cliente_at ?? null, new Date(), corredor.zona_horaria);
  return NextResponse.json({ casas, ventana: { abierta, dice } } satisfies ParaMandar, { headers: { "Cache-Control": "private, no-store" } });
}
