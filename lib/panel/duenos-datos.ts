import "server-only";
import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { todas } from "../datos/todas";
import type { Corredor } from "../datos/tipos";
import { ErrorDatos } from "../monitoreo/errores";
import { cifrasDuenos, embudoDuenos, esEtapaDueno, etapaDeCaida, mensajeSegunEtapa, type CifrasDuenos, type PasoEmbudo } from "./duenos";
import { aQuienLlamar, lugarDeAnuncio, quienesBuscan, type ClienteQueBusca, type DuenoALlamar } from "./duenos-llamar";

/** Un cliente que busca donde queda la casa de un dueño. */
export interface ClienteInteresado extends ClienteQueBusca {
  id: string;
  nombre: string | null;
}

/** Un dueño como está en la base, con lo que la tarjeta necesita ya resuelto. */
export interface Dueno {
  id: string;
  url: string;
  titulo: string | null;
  zona: string | null;
  precio: number | null;
  moneda: string | null;
  habitaciones: number | null;
  m2_construccion: number | null;
  puntaje: number | null;
  /** Razones y fotos: se leen con `leerSenales` (lib/encuentra24/senales.ts), nunca directo. */
  senales: unknown;
  foto_url: string | null;
  es_dueno: boolean;
  estado_contacto: string;
  estado_at: string;
  created_at: string;
  propiedad_id: string | null;
  telefono: string | null;
  nombre_anunciante: string | null;
  notas: string | null;
  /** "San Rafael de Escazú", en vez de "San José provincia, Escazú, San Rafael". */
  lugar: string | null;
  /** El texto de WhatsApp que toca en su etapa (lo manda el corredor). */
  mensaje: string;
  /** La casa que salió de este dueño; `estado` "inactiva" = todavía pausada. */
  casa: { id: string; titulo: string; estado: string } | null;
  /** Clientes suyos, todavía abiertos, que buscan en esa zona y en la misma operación (venta o alquiler). Vacío en los descartados. */
  buscan: ClienteInteresado[];
}

export interface DatosDuenos {
  /** Los que siguen en el embudo, del más al menos probable. */
  duenos: Dueno[];
  /** Los que salieron, del más reciente al más viejo. `es_dueno` false: se marcó como corredor. */
  descartados: Dueno[];
  embudo: PasoEmbudo[];
  cifras: CifrasDuenos;
  /** "A quién llamar hoy", hasta cinco y ya en su orden. */
  llamar: DuenoALlamar<Dueno>[];
}

const COLUMNAS =
  "id, url, titulo, zona, precio, moneda, habitaciones, m2_construccion, puntaje, senales, foto_url, es_dueno, estado_contacto, estado_at, created_at, propiedad_id, telefono, nombre_anunciante, notas";

/** Los dueños del corredor y sus cuentas, en una sola lectura con su sesión (RLS). */
export const duenosDe = cache(async (supabase: SupabaseClient, corredor: Corredor, momento?: Date): Promise<DatosDuenos> => {
  const ahora = momento ?? new Date();
  const zona = corredor.zona_horaria || "America/Costa_Rica";
  const [filas, clientes] = await Promise.all([
    todas<Omit<Dueno, "lugar" | "mensaje" | "casa" | "buscan">>("duenosDe", (desde, hasta) =>
      supabase
        .from("leads_duenos")
        .select(COLUMNAS)
        .eq("corredor_id", corredor.id)
        // Los que la revisión descartó por su cuenta (no son dueños) nunca se mostraron.
        .or("es_dueno.eq.true,estado_contacto.eq.descartado")
        .order("id")
        .range(desde, hasta),
    ),
    todas<ClienteInteresado>("duenosDe (clientes)", (desde, hasta) =>
      supabase.from("contactos").select("id, nombre, etapa, busca").eq("corredor_id", corredor.id).eq("es_corredor", false).not("busca", "is", null).order("id").range(desde, hasta),
    ),
  ]);

  const enlazadas = filas.flatMap((l) => l.propiedad_id ?? []);
  const { data: casas, error } = enlazadas.length
    ? await supabase.from("propiedades").select("id, titulo, estado").eq("corredor_id", corredor.id).in("id", enlazadas)
    : { data: [], error: null };
  if (error) throw new ErrorDatos("duenosDe (casas)", error.code, error.message);
  const casaDe = new Map((casas ?? []).map((c) => [c.id as string, c as NonNullable<Dueno["casa"]>]));

  const leads = filas.map((l): Dueno => {
    const lugar = lugarDeAnuncio(l.zona, l.titulo).zona;
    return {
      ...l,
      lugar,
      mensaje: mensajeSegunEtapa(esEtapaDueno(l.estado_contacto) ? l.estado_contacto : "nuevo", l, corredor),
      casa: casaDe.get(l.propiedad_id ?? "") ?? null,
      buscan: l.estado_contacto === "descartado" ? [] : quienesBuscan({ lugar, url: l.url }, clientes).map((x) => x.cliente),
    };
  });
  const duenos = leads.filter((l) => l.estado_contacto !== "descartado").sort((a, b) => (b.puntaje ?? -1) - (a.puntaje ?? -1) || b.created_at.localeCompare(a.created_at));
  const descartados = leads.filter((l) => l.estado_contacto === "descartado").sort((a, b) => b.estado_at.localeCompare(a.estado_at));
  return {
    duenos,
    descartados,
    embudo: embudoDuenos(
      duenos.map((l) => l.estado_contacto),
      descartados.filter((l) => l.es_dueno).map((l) => etapaDeCaida(l.senales)),
    ),
    cifras: cifrasDuenos(leads, ahora, zona),
    llamar: aQuienLlamar(duenos, clientes, ahora, { zona, corredor }),
  };
});
