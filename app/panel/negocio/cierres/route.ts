import type { NextRequest } from "next/server";
import { leerTipo, PERIODOS_RESULTADOS } from "@/lib/crm/resultados";
import { errorSeguro } from "@/lib/monitoreo/errores";
import { reportarFalla } from "@/lib/monitoreo/fallas";
import { listaExcel, respuestaExcel } from "@/lib/panel/lista-excel";
import { leerPeriodo } from "@/lib/panel/periodos";
import { resultadosDe } from "@/lib/panel/resultados-datos";
import { cierresParaExcel, periodoCorto } from "@/lib/panel/resultados-reglas";
import { sesionConCorredor } from "@/lib/panel/sesion";

// Los cierres que se están viendo en Resultados, para Excel o el contador. Mismos filtros de la dirección (?periodo= y ?tipo=).
export async function GET(req: NextRequest) {
  const { supabase, corredor } = await sesionConCorredor();
  const q = req.nextUrl.searchParams;
  const periodo = leerPeriodo(q.get("periodo") ?? undefined, PERIODOS_RESULTADOS);
  const tipo = leerTipo(q.get("tipo") ?? undefined);
  try {
    const { base } = await resultadosDe(supabase, corredor, { periodo, tipo, ahora: new Date() });
    const { titulos, filas } = cierresParaExcel(base.r.cierres.filas, base.zona);
    const que = tipo === "ventas" ? "Ventas" : tipo === "alquileres" ? "Alquileres" : "Cierres";
    return respuestaExcel(periodo === "todo" ? `${que}, todo` : `${que} de ${periodoCorto(base.r.rango, base.zona)}`, listaExcel(titulos, filas));
  } catch (e) {
    reportarFalla("error_descargar_cierres", { corredorId: corredor.id, error: errorSeguro(e) });
    // Se abre en la misma pestaña: que se lea y se pueda volver.
    return new Response("No pude armar la lista de cierres. Vuelve atrás e inténtalo de nuevo.", { status: 500, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
  }
}
