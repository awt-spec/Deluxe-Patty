import { NextResponse } from "next/server";
import { posiblesRepetidos } from "@/lib/crm/lista-clientes";
import { COLUMNAS_PARA_UNIR, type ClienteParaUnir } from "@/lib/crm/unir";
import { todas } from "@/lib/datos/todas";
import { ErrorDatos } from "@/lib/monitoreo/errores";
import { carteraDe } from "@/lib/panel/cartera";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { esId } from "../../guardar";
import { candidatosDe, parDe } from "../unir-datos";

const SIN_GUARDAR = { headers: { "Cache-Control": "private, no-store" } };
const noExiste = () => NextResponse.json({ error: "no_existe" }, { status: 404 });

// Lo que enseña la ventana de unir dos clientes (unir.tsx). Sin `otro`, con quién se puede unir; con `otro`, qué queda de cada uno.
export async function GET(peticion: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const otro = new URL(peticion.url).searchParams.get("otro");
  if (!esId(id) || (otro !== null && !esId(otro)) || otro === id) return noExiste();
  const { supabase, corredor } = await sesionConCorredor();

  if (otro === null) {
    const [{ clientes }, correos] = await Promise.all([
      carteraDe(supabase, corredor),
      todas<{ id: string; email: string | null }>("correos_clientes", (desde, hasta) =>
        supabase.from("contactos").select("id, email").eq("corredor_id", corredor.id).eq("es_corredor", false).not("email", "is", null).order("id").range(desde, hasta),
      ),
    ]);
    if (!clientes.some((c) => c.id === id)) return noExiste();
    return NextResponse.json(candidatosDe(id, clientes, posiblesRepetidos(clientes, new Map(correos.map((c) => [c.id, c])))), SIN_GUARDAR);
  }

  const { data, error } = await supabase.from("contactos").select(COLUMNAS_PARA_UNIR).eq("corredor_id", corredor.id).eq("es_corredor", false).in("id", [id, otro]);
  if (error) throw new ErrorDatos("leer_para_unir", error.code, error.message);
  const dos = (data ?? []) as unknown as ClienteParaUnir[];
  const a = dos.find((c) => c.id === id);
  const b = dos.find((c) => c.id === otro);
  if (!a || !b) return noExiste();
  const interesan = [a, b].flatMap((c) => c.propiedad_interes_id ?? []);
  const casas = interesan.length ? await supabase.from("propiedades").select("id, titulo, operacion").eq("corredor_id", corredor.id).in("id", interesan) : { data: [], error: null };
  if (casas.error) throw new ErrorDatos("leer_casas_para_unir", casas.error.code, casas.error.message);
  const porId = new Map((casas.data ?? []).map((c) => [c.id as string, { titulo: c.titulo as string, operacion: c.operacion as string }]));
  return NextResponse.json(parDe(a, b, { ahora: new Date(), zona: corredor.zona_horaria, casas: porId }), SIN_GUARDAR);
}
