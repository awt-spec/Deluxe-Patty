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

/** Quiénes son los de una cifra del mes, con la sesión del corredor (RLS). Se lee solo al abrirla. `ahora`: el mismo de `anunciosDe`. */
export async function personasDeCifra(supabase: SupabaseClient, corredor: Corredor, d: DatosAnuncios, lista: ListaCifra, ahora: Date): Promise<PersonaDeCifra<ClienteDelAnuncio>[]> {
  const { desde } = limitesDia(ahora, corredor.zona_horaria || "America/Costa_Rica", -DIAS_REPORTE);
  const [llegadas, visitas] = await Promise.all([
    lista === "cierres" ? [] : llegadasPorEnlace(supabase, corredor.id, desde),
    lista === "visitas"
      ? todas<VisitaDeAnuncio>("personasDeCifra (visitas)", (a, b) =>
          supabase
            .from("citas")
            .select("id, contacto_id, propiedad_id, estado, inicio")
            .eq("corredor_id", corredor.id)
            .in("estado", VISITA_CUENTA)
            .not("propiedad_id", "is", null)
            .order("id")
            .range(a, b),
        )
      : [],
  ]);
  return personasDe(lista, { anuncios: [...d.anuncios, ...d.quitados], llegadas, visitas, desde });
}
