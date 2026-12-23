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
}
