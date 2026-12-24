"use server";

import { instanteLocal } from "@/lib/agenda/tiempo";
import { ErrorDatos } from "@/lib/monitoreo/errores";
import { leerAgenda } from "@/lib/panel/agenda-datos";
import { fraseComoFue, leerOpinion } from "@/lib/panel/como-te-fue";
import { diaPrevisto, type DiaPrevisto } from "@/lib/panel/dia-previsto";
import { aFormulario, bien, type Resultado } from "@/lib/panel/resultado";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { casasParaElegir, horasParaElegirDe, type HorasParaElegir } from "@/lib/panel/visita-datos";
import type { CasaParaElegir } from "@/lib/panel/visita-reglas";
import { deshacerCambio, guardarSeguimiento } from "../../clientes/acciones";
import { cambiarLaVisita, corregirResultado, deshacerVisita } from "../acciones";

// Lo que piden la visita, agendar y mover además de las acciones de la agenda (app/panel/agenda/acciones.ts). Todo con la sesión del
// corredor (RLS) y su corredor_id.

const campo = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const esId = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/.test(v);

// --- ¿Cómo te fue? --------------------------------------------------------------------------------
// El resultado de la visita y el recordatorio de lo que sigue se guardan de un solo toque y se deshacen juntos. Cada parte la hace su
// acción de siempre, que comprueba con la sesión que la visita y el cliente son del corredor.

/**
 * `id`, `cliente`, `estado` (realizada, no_asistio o cancelada), `opinion`, `como_fue`, `dias` (1, 3 o 7: para cuándo se lo recuerdo),
 * `nota` (qué dirá), `corregir=si` si ya tenía resultado, `ya` (lo que ya estaba contado) y `seguro`.
 */
export async function anotarComoFue(f: FormData): Promise<Resultado> {
  // Primero el recordatorio: así la visita ya no deja el suyo para mañana y el aviso dice un solo día.
  const recordatorio = campo(f, "dias") ? await guardarSeguimiento(aFormulario({ cliente: campo(f, "cliente"), dias: campo(f, "dias"), nota: campo(f, "nota") })) : null;
  if (recordatorio && !recordatorio.ok) return recordatorio;

  const visita = aFormulario({ id: campo(f, "id"), estado: campo(f, "estado"), seguro: campo(f, "seguro") });
  // Lo que ya estaba contado no se anota dos veces. Qué le pareció la casa solo se sabe si la vio.
  const frase = fraseComoFue(campo(f, "estado") === "realizada" ? leerOpinion(f.get("opinion")) : null, campo(f, "como_fue"));
  if (frase && frase !== campo(f, "ya")) visita.set("como_fue", frase);
  const r = await (campo(f, "corregir") === "si" ? corregirResultado : cambiarLaVisita)(visita);
  if (!r.ok) {
    if (recordatorio?.deshacer) await deshacerCambio(aFormulario(recordatorio.deshacer));
    return r;
  }
  const deshacer = {
    ...(r.deshacer?.vuelta ? { visita: r.deshacer.vuelta } : {}),
    ...(recordatorio?.deshacer ? { cliente: recordatorio.deshacer.cliente ?? "", recordatorio: recordatorio.deshacer.vuelta ?? "" } : {}),
  };
  return bien([r.aviso, recordatorio?.aviso].filter(Boolean).join(" "), Object.keys(deshacer).length ? { deshacer } : {});
}

/** Deshace `anotarComoFue`: recibe lo que vino en su `deshacer`. */
export async function deshacerComoFue(f: FormData): Promise<Resultado> {
  const r = f.has("visita") ? await deshacerVisita(aFormulario({ vuelta: campo(f, "visita") })) : null;
  if (r && !r.ok) return r;
  const c = f.has("recordatorio") ? await deshacerCambio(aFormulario({ cliente: campo(f, "cliente"), vuelta: campo(f, "recordatorio") })) : null;
  if (!r) return c ?? bien();
  return c && !c.ok ? bien(`${r.aviso} El recordatorio quedó puesto: revísalo en su ficha.`) : r;
}

// --- Elegir la casa y ver cómo queda el día ---------------------------------------------------------

/** Las casas para «Cambiar la casa»: las que se ofrecen, las reservadas y la que ya tiene la visita. Vacío si la visita no es suya. */
export async function casasParaVisita(visita: string): Promise<CasaParaElegir[]> {
  const { supabase, corredor } = await sesionConCorredor();
  if (!esId(visita)) return [];
  const { data, error } = await supabase.from("citas").select("propiedad_id").eq("corredor_id", corredor.id).eq("id", visita).maybeSingle();
  if (error) throw new ErrorDatos("leer la casa de la visita", error.code, "");
  return data ? casasParaElegir(supabase, corredor, [data.propiedad_id as string | null]) : [];
}

/** El id, si es de una casa suya: su zona. Lanza si la base no contesta. */
async function zonaDe({ supabase, corredor }: Awaited<ReturnType<typeof sesionConCorredor>>, casa: string | null): Promise<{ zona: string | null; canton: string | null } | null> {
  if (!esId(casa)) return null;
  const { data, error } = await supabase.from("propiedades").select("zona, canton").eq("corredor_id", corredor.id).eq("id", casa).maybeSingle();
  if (error) throw new ErrorDatos("leer la zona de la casa", error.code, "");
  return data as { zona: string | null; canton: string | null } | null;
}

const duracion = (minutos: unknown): number | undefined => (Number.isInteger(minutos) && Number(minutos) >= 15 && Number(minutos) <= 240 ? Number(minutos) : undefined);

/** Las horas buenas otra vez, al cambiar la casa o lo que dura. `visita`: la que se está moviendo. `fecha`: el día desde el que se llegó. */
export async function horasParaElegir(p: { casa: string | null; minutos?: number; visita?: string; fecha?: string | null }): Promise<HorasParaElegir> {
  const s = await sesionConCorredor();
  const { supabase, corredor } = s;
  const [casa, cita] = await Promise.all([
    zonaDe(s, p.casa),
    esId(p.visita) ? supabase.from("citas").select("inicio, fin").eq("corredor_id", corredor.id).eq("id", p.visita).maybeSingle() : null,
  ]);
  if (cita?.error) throw new ErrorDatos("leer la visita", cita.error.code, "");
  // Una visita o una casa que no son suyas no cambian nada: son las horas libres de siempre.
  return horasParaElegirDe(corredor, { casa, minutos: duracion(p.minutos), mover: (cita?.data as { inicio: string; fin: string } | null | undefined) ?? undefined, fecha: p.fecha });
}

/**
 * Cómo quedaría el día con esa visita puesta, antes de guardarla: la ruta, lo que choca y lo que se va a preguntar. `visita`: la que se
 * está moviendo. null si el día o la hora no existen. Solo lee.
 */
export async function comoQuedaElDia(p: { fecha: string; hora: string; minutos: number; casa: string | null; visita?: string }): Promise<DiaPrevisto | null> {
  const s = await sesionConCorredor();
  const { supabase, corredor } = s;
  const fecha = String(p.fecha);
  const inicio = instanteLocal(fecha, String(p.hora), corredor.zona_horaria);
  if (!inicio) return null;
  const [agenda, casa] = await Promise.all([leerAgenda(supabase, corredor, fecha, fecha), zonaDe(s, p.casa)]);
  return diaPrevisto({ agenda, corredor, inicio, minutos: duracion(p.minutos) ?? corredor.duracion_visita_min, casa, mover: p.visita, ahora: new Date() });
}
