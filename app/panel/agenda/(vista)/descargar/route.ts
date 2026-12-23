import { errorSeguro } from "@/lib/monitoreo/errores";
import { reportarFalla } from "@/lib/monitoreo/fallas";
import { leerLista } from "@/lib/panel/agenda-lista";
import { cuantasEn, diaDe, filaDeLista, filtrar, leerPedido, nombreDeLista, TITULOS_LISTA, verQue } from "@/lib/panel/agenda-vista";
import { listaExcel, respuestaExcel } from "@/lib/panel/lista-excel";
import { sesionConCorredor } from "@/lib/panel/sesion";

/** La lista de lo que se está viendo en la agenda, para abrirla en Excel: mismas direcciones que la pantalla, con lo que se haya filtrado. */
export async function GET(req: Request) {
  const { supabase, corredor } = await sesionConCorredor();
  const zona = corredor.zona_horaria;
  const ahora = new Date();
  const hoy = diaDe(ahora, zona);
  const q = new URL(req.url).searchParams;
  const pedido = leerPedido(Object.fromEntries(q), hoy);
  try {
    const { visitas, casa } = await leerLista(supabase, corredor, pedido, hoy);
    const ver = verQue(pedido.ver, cuantasEn(visitas, ahora));
    const lista = pedido.vista === "lista" ? filtrar(visitas, { ver, zona: q.get("zona"), estado: q.get("estado"), q: q.get("q") }, ahora) : visitas;
    return respuestaExcel(
      nombreDeLista(pedido, ver, casa, hoy, zona),
      listaExcel(
        TITULOS_LISTA,
        lista.map((v) => filaDeLista(v, ahora, zona)),
      ),
    );
  } catch (error) {
    // Es un archivo, no una pantalla: sin esto el navegador enseñaría una página en blanco.
    reportarFalla("error_descargar_agenda", { corredorId: corredor.id, error: errorSeguro(error) });
    return new Response("No pude armar la lista de visitas. Vuelve atrás e inténtalo de nuevo.", {
      status: 500,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  }
}
