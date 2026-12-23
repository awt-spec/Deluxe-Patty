import type { NextRequest } from "next/server";
import { coincide } from "@/lib/panel/formato-panel";
import { casasParaExcel, enAtencion, enPestana, hoyEn, leerDireccionCasas, ordenarCasasPor, pasaFiltros, pestanaDe, textoParaBuscar } from "@/lib/crm/lista-casas";
import { errorSeguro } from "@/lib/monitoreo/errores";
import { reportarFalla } from "@/lib/monitoreo/fallas";
import { casasDe } from "@/lib/panel/casas-datos";
import { respuestaExcel } from "@/lib/panel/lista-excel";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { casasPorUbicar } from "../../ubicacion";

/** «Descargar la lista»: las mismas casas que se están viendo, porque lee la misma dirección con las mismas reglas. */
export async function GET(req: NextRequest) {
  const { supabase, corredor } = await sesionConCorredor();
  const x = hoyEn(new Date(), corredor.zona_horaria);
  const e = leerDireccionCasas(req.nextUrl.searchParams);
  try {
    const { casas } = await casasDe(supabase, corredor);
    const sinUbicar = new Set(e.atender === "ubicacion" ? (await casasPorUbicar(supabase, corredor.id, casas)).map((c) => c.id) : []);
    const estas = casas.filter((c) => coincide(textoParaBuscar(c), e.q) && pasaFiltros(c, e) && (e.atender ? enAtencion(c, e.atender, sinUbicar) : enPestana(c, pestanaDe(e))));
    return respuestaExcel(`Casas ${x.hoy}`, casasParaExcel(ordenarCasasPor(estas, e.orden), x));
  } catch (error) {
    reportarFalla("error_descargar_casas", { corredorId: corredor.id, error: errorSeguro(error) });
    // Se abre en la misma pestaña: que se lea y se pueda volver. Nunca una lista vacía que parezca que no hay casas.
    return new Response("No pude armar la lista de casas. Vuelve atrás e inténtalo de nuevo.", { status: 500, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
  }
}
