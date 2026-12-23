import { NextResponse } from "next/server";
import { ErrorDatos } from "@/lib/monitoreo/errores";
import { esCodigo } from "@/lib/panel/chat";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { enlaceModoCorredorDeCasa } from "@/lib/sitio/modo-corredor";

export interface EnlacesDeCasa {
  /** La página de la casa en el sitio, sin los datos de contacto de la corredora. null: el sitio no la tiene o no contestó. */
  corredor: string | null;
}

const noExiste = () => NextResponse.json({ error: "no_existe" }, { status: 404 });

/**
 * El enlace de la casa en el sitio web se le pregunta al sitio, que puede tardar 4 segundos: se pide al abrir «Modo corredor», no al abrir
 * la casa. Con `?abrir=sitio` («Ver en tu sitio») lleva de una vez allá, o de vuelta a la ficha con el motivo.
 */
export async function GET(pedido: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!esCodigo(id)) return noExiste();
  const { supabase, corredor } = await sesionConCorredor();
  const { data, error } = await supabase.from("propiedades").select("codigo, estado").eq("corredor_id", corredor.id).eq("id", id).maybeSingle();
  if (error) throw new ErrorDatos("leer_casa_para_enlaces", error.code, "");
  if (!data) return noExiste();
  const enlace = await enlaceModoCorredorDeCasa(supabase, corredor.id, data as { codigo: string; estado: string });
  const url = new URL(pedido.url);
  if (url.searchParams.get("abrir") === "sitio") {
    const deVuelta = new URL(`/panel/propiedades/${id}`, url);
    deVuelta.searchParams.set("aviso", "No encontré esta casa en tu sitio web. Si la acabas de publicar, espera unos minutos.");
    return NextResponse.redirect(enlace ?? deVuelta);
  }
  return NextResponse.json({ corredor: enlace } satisfies EnlacesDeCasa, { headers: { "Cache-Control": "private, no-store" } });
}
