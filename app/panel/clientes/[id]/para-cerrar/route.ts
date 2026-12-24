import { NextResponse } from "next/server";
import { carteraDe } from "@/lib/panel/cartera";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { datosDelCierre } from "../cerrar-datos";

// Lo que enseña la ventana de cerrar la venta cuando se abre desde la lista o el tablero, que no lo tienen a mano (cerrar.tsx).
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, corredor } = await sesionConCorredor();
  const { clientes, casas, visitas } = await carteraDe(supabase, corredor);
  const cliente = clientes.find((c) => c.id === id);
  if (!cliente) return NextResponse.json({ error: "no_existe" }, { status: 404 });
  const datos = datosDelCierre({ cliente, clientes, casas: casas.values(), visitas, comisionPct: corredor.comision_pct, zona: corredor.zona_horaria, ahora: new Date() });
  return NextResponse.json(datos, { headers: { "Cache-Control": "private, no-store" } });
}
