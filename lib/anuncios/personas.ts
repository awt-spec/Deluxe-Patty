import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { limitesDia } from "../agenda/tiempo";
import { todas } from "../datos/todas";
import type { Corredor } from "../datos/tipos";
import type { ClienteDelAnuncio, DatosAnuncios } from "./datos";
import { llegadasPorEnlace } from "./llegadas";
import { personasDe, type ListaCifra, type PersonaDeCifra, type VisitaDeAnuncio } from "./pantalla";
import { VISITA_CUENTA } from "./rendimiento";
import { DIAS_REPORTE } from "./reporte";

/** Las visitas que cuentan (en pie o ya hechas), de una casa o de todas, con la sesión del corredor (RLS). */
export function visitasACasas(supabase: SupabaseClient, corredorId: string, casaId?: string): Promise<VisitaDeAnuncio[]> {
  return todas<VisitaDeAnuncio>("visitasACasas", (a, b) => {
    const citas = supabase.from("citas").select("id, contacto_id, propiedad_id, estado, inicio").eq("corredor_id", corredorId).in("estado", VISITA_CUENTA);
    return (casaId ? citas.eq("propiedad_id", casaId) : citas.not("propiedad_id", "is", null)).order("id").range(a, b);
  });
}

/** Quiénes son los de una cifra del mes. Se lee solo al abrirla. `ahora`: el mismo de `anunciosDe`. */
export async function personasDeCifra(supabase: SupabaseClient, corredor: Corredor, d: DatosAnuncios, lista: ListaCifra, ahora: Date): Promise<PersonaDeCifra<ClienteDelAnuncio>[]> {
  const { desde } = limitesDia(ahora, corredor.zona_horaria || "America/Costa_Rica", -DIAS_REPORTE);
  const [llegadas, visitas] = await Promise.all([
    lista === "cierres" ? [] : llegadasPorEnlace(supabase, corredor.id, desde),
    lista === "visitas" ? visitasACasas(supabase, corredor.id) : [],
  ]);
  return personasDe(lista, { anuncios: [...d.anuncios, ...d.quitados], llegadas, visitas, desde });
}
