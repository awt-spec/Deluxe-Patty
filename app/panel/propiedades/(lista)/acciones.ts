"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { esId } from "@/app/panel/clientes/guardar";
import type { Propiedad } from "@/lib/datos/tipos";
import { ErrorDatos } from "@/lib/monitoreo/errores";
import { restaurar, type FilaSaber } from "@/lib/panel/cerebro";
import { bien, esSeguro, mal, type Resultado } from "@/lib/panel/resultado";
import { abrir, sellar } from "@/lib/panel/sello";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { clientesParaElegir } from "@/lib/panel/visita-datos";
import { opcionesDeCliente, type Opcion } from "@/lib/panel/visita-reglas";
import { enLaLista } from "@/lib/propiedades/datos-casa";
import { COLUMNAS_POR_UBICAR, guardarZona, NO_SE_PUDO_LA_ZONA, zonaElegida, type CasaPorUbicar } from "@/lib/sitio/confirmar-zona";
import { PREFIJO_UBICACION } from "@/lib/sitio/ubicacion";
import { campo, falla, NO_ENCONTRE_CASA } from "../ciclo-guardar";

// Lo que Mis casas pide o guarda sin salir de la pantalla. Con la sesión del corredor (RLS) y su corredor_id en cada consulta.

/** Todos sus clientes, para buscar a quién se le vendió o se le reservó una casa cuando no está entre los interesados. */
export async function clientesParaAnotar(): Promise<{ ok: true; opciones: Opcion[] } | { ok: false }> {
  const { supabase, corredor } = await sesionConCorredor();
  try {
    return { ok: true, opciones: opcionesDeCliente(await clientesParaElegir(supabase, corredor)) };
  } catch (error) {
    falla(corredor.id, "clientes_para_anotar", error);
    return { ok: false };
  }
}

// ---- ¿Dónde queda esta casa?

type Lugar = Pick<Propiedad, "zona" | "provincia" | "canton" | "distrito">;
const LUGAR = "zona, provincia, canton, distrito";
interface VueltaUbicacion {
  antes: Lugar;
  despues: Lugar;
  /** La pregunta que se contestó, como estaba. */
  pregunta: FilaSaber;
}
/** Con el sello de otra casa u otro corredor no abre. */
const selloDe = (corredorId: string, casaId: string) => `ubicacion:${corredorId}:${casaId}`;
const lugarDe = (c: Lugar): Lugar => ({ zona: c.zona ?? null, provincia: c.provincia ?? null, canton: c.canton ?? null, distrito: c.distrito ?? null });
const igual = (a: Lugar, b: Lugar) => JSON.stringify(lugarDe(a)) === JSON.stringify(lugarDe(b));

async function lugarGuardado(supabase: SupabaseClient, corredorId: string, id: string): Promise<Lugar | null> {
  const { data, error } = await supabase.from("propiedades").select(LUGAR).eq("corredor_id", corredorId).eq("id", id).maybeSingle();
  if (error) throw new ErrorDatos("leer_ubicacion", error.code, "");
  return data ? lugarDe(data as Lugar) : null;
}

const MENUDAS = new Set(["de", "del", "la", "las", "el", "los", "y"]);
/** Una que no está en la lista la va a ver un cliente tal cual: «san mateo de orotina» → «San Mateo de Orotina». */
const conMayusculas = (zona: string) =>
  zona === zona.toLowerCase() ? zona.replace(/\S+/g, (p, i: number) => (i > 0 && MENUDAS.has(p) ? p : p.charAt(0).toUpperCase() + p.slice(1))) : zona;

/** La zona elegida (`casa`, `zona`) queda en la casa y como algo que la asistente ya sabe: la importación del sitio la respeta. */
export async function confirmarDondeQueda(f: FormData): Promise<Resultado> {
  const id = campo(f, "casa");
  // Si además de la caja viene un botón («¿Quisiste decir Escazú?»), vale lo que se tocó.
  const elegida = zonaElegida(f.getAll("zona").at(-1));
  if (!elegida) return mal("Elige la zona.", "zona");
  const conocida = enLaLista(elegida);
  const zona = conocida ? elegida : conMayusculas(elegida);
  if (!esId(id)) return mal(NO_ENCONTRE_CASA);
  const { supabase, corredor } = await sesionConCorredor();
  try {
    const { data, error } = await supabase.from("propiedades").select(`${COLUMNAS_POR_UBICAR}, zona`).eq("corredor_id", corredor.id).eq("id", id).maybeSingle();
    if (error) throw new ErrorDatos("leer_casa", error.code, "");
    if (!data) return mal(NO_ENCONTRE_CASA);
    const casa = data as unknown as CasaPorUbicar & Lugar;
    if (!conocida && zona !== casa.zona && !esSeguro(f)) return mal(`«${zona}» no está en la lista de zonas: no se podrá calcular cuánto se tarda en llegar.`, "zona", { seguir: "Guardarla así" });
    const prefijo = `${PREFIJO_UBICACION}${casa.codigo}`;
    const preguntas = await supabase.from("conocimiento").select("id, tema, respuesta, estado, updated_at").eq("corredor_id", corredor.id).like("tema", `${prefijo}%`).limit(10);
    if (preguntas.error) throw new ErrorDatos("leer_pregunta", preguntas.error.code, "");
    const pregunta = ((preguntas.data ?? []) as FilaSaber[]).find((p) => p.tema.startsWith(`${prefijo}:`));
    // Cómo estaba, antes de guardar. Sin pregunta de por medio no hay a qué volver: la zona se cambia en los datos de la casa.
    const estaba = pregunta && { antes: lugarDe(casa), pregunta: { ...pregunta } };
    if (!(await guardarZona(supabase, corredor.id, casa, zona))) return mal(NO_SE_PUDO_LA_ZONA);
    revalidatePath("/panel", "layout");
    const despues = estaba && (await lugarGuardado(supabase, corredor.id, casa.id));
    const vuelta = despues && sellar(selloDe(corredor.id, casa.id), { ...estaba, despues } satisfies VueltaUbicacion);
    return bien(`${casa.codigo} queda en ${zona}.`, vuelta ? { deshacer: { casa: casa.id, vuelta } } : {});
  } catch (error) {
    falla(corredor.id, "confirmar_ubicacion", error);
    return mal(NO_SE_PUDO_LA_ZONA);
  }
}

/** `casa` y `vuelta`: lo que vino en `deshacer`. La casa vuelve a donde estaba y la pregunta queda otra vez por contestar. */
export async function deshacerDondeQueda(f: FormData): Promise<Resultado> {
  const id = campo(f, "casa");
  const { supabase, corredor } = await sesionConCorredor();
  const v = abrir<VueltaUbicacion>(selloDe(corredor.id, id), String(f.get("vuelta") ?? ""));
  if (!v) return mal("Ya no se puede deshacer. Cambia la zona en los datos de la casa.");
  try {
    const hoy = await lugarGuardado(supabase, corredor.id, id);
    if (!hoy) return mal(NO_ENCONTRE_CASA);
    if (!igual(hoy, v.despues) && !igual(hoy, v.antes)) return mal("Esa casa cambió después: no deshice nada.");
    // Primero la pregunta: mientras esté contestada, la importación del sitio le volvería a poner esa zona a la casa.
    await restaurar(supabase, corredor.id, [v.pregunta]);
    if (!igual(hoy, v.antes)) {
      const { error } = await supabase.from("propiedades").update(v.antes).eq("corredor_id", corredor.id).eq("id", id);
      if (error) throw new ErrorDatos("reponer_ubicacion", error.code, "");
    }
    revalidatePath("/panel", "layout");
    return bien("Quedó como estaba.");
  } catch (error) {
    falla(corredor.id, "deshacer_ubicacion", error);
    return mal("No se pudo deshacer. Vuelve a intentarlo en un momento.");
  }
}
