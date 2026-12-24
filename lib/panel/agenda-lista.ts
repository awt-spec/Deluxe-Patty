import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Corredor } from "../datos/tipos";
import { ErrorDatos } from "../monitoreo/errores";
import { leerAgenda, type VisitaAgenda } from "./agenda-datos";
import { diaDe, rangoDe, type Pedido } from "./agenda-vista";

// Las visitas que pide una dirección de la agenda: las de un día, una semana o un mes, o la lista completa (también la de una sola casa).
// Las usan la pestaña Todas y la lista que se descarga, para que las dos traigan lo mismo.

export interface CasaDeLista {
  id: string;
  codigo: string;
  titulo: string;
}

export interface ListaDeVisitas {
  visitas: VisitaAgenda[];
  /** La casa que se pidió. null si no se pidió ninguna o no es suya. */
  casa: CasaDeLista | null;
  /** Desde cuándo son (AAAA-MM-DD). */
  desde: string;
}

/** Con la sesión del corredor. Una casa se cuenta con toda su historia: «¿cuántas veces la he enseñado?» no tiene tres meses de límite. */
export async function leerLista(supabase: SupabaseClient, corredor: Corredor, pedido: Pedido, hoy: string): Promise<ListaDeVisitas> {
  const casa = pedido.vista === "lista" && pedido.casa ? await leerCasa(supabase, corredor, pedido.casa) : null;
  const rango = rangoDe(pedido, hoy);
  const { desde, hasta } = casa && !pedido.mes ? { desde: casa.desde ?? hoy, hasta: casa.hasta ?? hoy } : rango;
  const { visitas } = await leerAgenda(supabase, corredor, desde, hasta);
  return {
    // Una que empezó el día de antes, a medianoche, es de ese otro día.
    visitas: visitas.filter((v) => diaDe(v.inicio, corredor.zona_horaria) >= desde && (!casa || v.casa?.id === casa.id)),
    casa: casa && { id: casa.id, codigo: casa.codigo, titulo: casa.titulo },
    desde,
  };
}

/** La casa y de qué día a qué día se ha enseñado. */
async function leerCasa(supabase: SupabaseClient, corredor: Corredor, id: string): Promise<(CasaDeLista & { desde?: string; hasta?: string }) | null> {
  const orilla = (ascending: boolean) => supabase.from("citas").select("inicio").eq("corredor_id", corredor.id).eq("propiedad_id", id).order("inicio", { ascending }).limit(1).maybeSingle();
  const [casa, primera, ultima] = await Promise.all([
    supabase.from("propiedades").select("id, codigo, titulo").eq("corredor_id", corredor.id).eq("id", id).maybeSingle(),
    orilla(true),
    orilla(false),
  ]);
  const error = casa.error ?? primera.error ?? ultima.error;
  if (error) throw new ErrorDatos("agenda (casa)", error.code, "");
  const dia = (fila: { inicio: string } | null) => (fila ? diaDe(fila.inicio, corredor.zona_horaria) : undefined);
  return casa.data && { ...(casa.data as CasaDeLista), desde: dia(primera.data), hasta: dia(ultima.data) };
}

/** Las casas que tienen o han tenido visitas, para elegir una. */
export async function casasConVisitas(supabase: SupabaseClient, corredor: Corredor): Promise<CasaDeLista[]> {
  const { data, error } = await supabase
    .from("propiedades")
    .select("id, codigo, titulo, citas!inner(id)")
    .eq("corredor_id", corredor.id)
    .limit(1, { referencedTable: "citas" })
    .order("titulo")
    .limit(500);
  if (error) throw new ErrorDatos("agenda (casas)", error.code, "");
  return (data as (CasaDeLista & { citas: unknown })[]).map(({ id, codigo, titulo }) => ({ id, codigo, titulo }));
}
