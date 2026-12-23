import type { NextRequest } from "next/server";
import { fechaIso, fechaLocal } from "@/lib/agenda/tiempo";
import { armarLista, esDelTipo, leerDireccion, ordenar, paraExcel, pasaFiltro } from "@/lib/crm/lista-clientes";
import { errorSeguro } from "@/lib/monitoreo/errores";
import { reportarFalla } from "@/lib/monitoreo/fallas";
import { coincide } from "@/lib/panel/formato-panel";
import { respuestaExcel } from "@/lib/panel/lista-excel";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { datosDeLaLista } from "../datos";

/** «Descargar la lista»: los mismos clientes que se están viendo, porque lee la misma dirección con las mismas reglas. */
export async function GET(req: NextRequest) {
  const { supabase, corredor } = await sesionConCorredor();
  const ahora = new Date();
  const e = leerDireccion(req.nextUrl.searchParams);
  try {
    const filas = armarLista(await datosDeLaLista(supabase, corredor, ahora)).filter((f) => esDelTipo(f, e.tipo) && coincide(f.texto, e.q) && pasaFiltro(f, e));
    return respuestaExcel(`Clientes ${fechaIso(fechaLocal(ahora, corredor.zona_horaria))}`, paraExcel(ordenar(filas, e.orden)));
  } catch (error) {
    reportarFalla("error_descargar_clientes", { corredorId: corredor.id, error: errorSeguro(error) });
    // Se abre en la misma pestaña: que se lea y se pueda volver. Nunca una lista vacía que parezca que no hay nadie.
    return new Response("No pude armar la lista de clientes. Vuelve atrás e inténtalo de nuevo.", { status: 500, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
  }
}
