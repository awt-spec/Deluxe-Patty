"use server";

import { revalidatePath } from "next/cache";
import { errorSeguro } from "@/lib/monitoreo/errores";
import {
  MOTIVO_DATO_DEL_DUENO,
  ensenarAlCerebro,
  esIdDeSaber,
  leerFilasDeshacer,
  olvidar,
  ponerRespuesta,
  restaurar,
  textoParaCerebro,
  volverAUsar,
  type FilaSaber,
  type Puesto,
} from "@/lib/panel/cerebro";
import { bien, esSeguro, mal, type Resultado } from "@/lib/panel/resultado";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { COLUMNAS_POR_UBICAR, NO_SE_PUDO_LA_ZONA, guardarZona, zonaElegida, type CasaPorUbicar } from "@/lib/sitio/confirmar-zona";

// El corredor alimenta el cerebro de su asistente con su sesión (RLS: solo lo suyo). Las reglas están en lib/panel/cerebro.ts;
// aquí se lee el formulario y se arma lo que ve. Nada se borra: cada cambio se puede deshacer.

const texto = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const NO_SE_GUARDO = "No se pudo guardar. Lo que escribiste sigue aquí: vuelve a intentarlo en un momento.";
const NO_ESTA = "Eso ya no está. Vuelve a abrir la pantalla.";
const LISTO = "Listo, ya lo sabe.";

/** El menú, la campana y el Inicio también cuentan las preguntas: se pone al día todo el panel. */
const alDia = () => revalidatePath("/panel", "layout");
const paraDeshacer = (filas: FilaSaber[]) => ({ deshacer: { filas: JSON.stringify(filas) } });

/** Corre algo contra la base; si falla lo anota sin nada de lo que se escribió y contesta null. */
async function intentar<T>(que: string, corredorId: string, hacer: () => Promise<T>): Promise<{ r: T } | null> {
  try {
    return { r: await hacer() };
  } catch (e) {
    console.error(JSON.stringify({ evento: "error_cerebro", que, corredorId, error: errorSeguro(e) }));
    return null;
  }
}

const corta = (t: string, n = 180) => (t.length > n ? `${t.slice(0, n).trimEnd()}…` : t);

function contestar(r: Puesto, aviso: string): Resultado {
  switch (r.que) {
    case "no_esta":
      return mal(NO_ESTA);
    case "ubicacion":
      return mal("La zona de una casa se elige en la casa.", undefined, { enlace: { href: "/panel/propiedades", texto: "Ir a Mis casas" } });
    case "dato_del_dueno":
      return mal(MOTIVO_DATO_DEL_DUENO, "respuesta");
    case "ya_sabe":
      return mal(`Ya le habías enseñado «${corta(r.tema, 90)}»: «${corta(r.respuesta)}» ¿La cambias por esta?`, undefined, { seguir: "Cambiarla" });
    case "igual":
      return bien("Ya lo sabía así.");
    case "guardado":
      alDia();
      return bien(aviso, paraDeshacer(r.deshacer));
  }
}

/** Enseñarle un tema nuevo (`tema`, `respuesta`). Si ya sabía otra cosa, pregunta antes de cambiarla. */
export async function ensenar(f: FormData): Promise<Resultado> {
  const limpio = textoParaCerebro(f.get("tema"), f.get("respuesta"));
  if (!limpio.ok) return mal(limpio.motivo, limpio.campo);
  const { tema, respuesta } = limpio;
  if (!tema || !respuesta) return mal("Escribe el tema y la respuesta.", tema ? "respuesta" : "tema");
  const { supabase, corredor } = await sesionConCorredor();
  const hecho = await intentar("ensenar", corredor.id, () => ensenarAlCerebro(supabase, corredor.id, tema, respuesta, { cambiar: esSeguro(f) }));
  return hecho ? contestar(hecho.r, LISTO) : mal(NO_SE_GUARDO);
}

/** Contesta una pregunta o cambia algo que ya sabe (`id`, `respuesta` y, si se cambia, `tema`). */
export async function responderDuda(f: FormData): Promise<Resultado> {
  const id = texto(f, "id");
  const limpio = textoParaCerebro(f.get("tema"), f.get("respuesta"));
  if (!limpio.ok) return mal(limpio.motivo, limpio.campo);
  const { tema, respuesta } = limpio;
  if (!respuesta) return mal("Escribe la respuesta.", "respuesta");
  if (!esIdDeSaber(id)) return mal(NO_ESTA);
  const { supabase, corredor } = await sesionConCorredor();
  const hecho = await intentar("responder", corredor.id, () => ponerRespuesta(supabase, corredor.id, { id, tema, respuesta, cambiar: esSeguro(f) }));
  return hecho ? contestar(hecho.r, LISTO) : mal(NO_SE_GUARDO);
}

/** Olvidar algo que sabe o quitar una pregunta (`id`). */
export async function archivar(f: FormData): Promise<Resultado> {
  const id = texto(f, "id");
  if (!esIdDeSaber(id)) return mal(NO_ESTA);
  const { supabase, corredor } = await sesionConCorredor();
  const hecho = await intentar("olvidar", corredor.id, () => olvidar(supabase, corredor.id, id));
  if (!hecho) return mal("No se pudo quitar. Vuelve a intentarlo en un momento.");
  if (!hecho.r) return mal(NO_ESTA);
  alDia();
  return bien(hecho.r[0]!.estado === "pendiente" ? "Pregunta quitada." : "Listo, ya no lo usa.", paraDeshacer(hecho.r));
}

/** Volver a usar algo que se le pidió olvidar (`id`). */
export async function volverAUsarlo(f: FormData): Promise<Resultado> {
  const id = texto(f, "id");
  if (!esIdDeSaber(id)) return mal(NO_ESTA);
  const { supabase, corredor } = await sesionConCorredor();
  const hecho = await intentar("volver_a_usar", corredor.id, () => volverAUsar(supabase, corredor.id, id, { cambiar: esSeguro(f) }));
  return hecho ? contestar(hecho.r, "Listo, lo vuelve a usar.") : mal("No se pudo. Vuelve a intentarlo en un momento.");
}

/** «¿Dónde queda esta casa?»: la zona elegida (`casa`, `zona`) queda en la casa y como algo que ya sabe. */
export async function confirmarZona(f: FormData): Promise<Resultado> {
  const id = texto(f, "casa");
  const zona = zonaElegida(f.get("zona"));
  if (!zona) return mal("Elige la zona.", "zona");
  if (!esIdDeSaber(id)) return mal(NO_ESTA);
  const { supabase, corredor } = await sesionConCorredor();
  const hecho = await intentar("zona", corredor.id, async () => {
    const { data, error } = await supabase.from("propiedades").select(COLUMNAS_POR_UBICAR).eq("corredor_id", corredor.id).eq("id", id).maybeSingle();
    if (error) throw error;
    return data ? guardarZona(supabase, corredor.id, data as CasaPorUbicar, zona) : null;
  });
  if (!hecho || hecho.r === false) return mal(NO_SE_PUDO_LA_ZONA);
  if (hecho.r === null) return mal(NO_ESTA);
  alDia();
  return bien(`Listo: queda en ${zona}.`);
}

/** Lo que manda «Deshacer»: las filas como estaban (`filas`, de la acción que las cambió). */
export async function deshacerCambio(f: FormData): Promise<Resultado> {
  const filas = leerFilasDeshacer(texto(f, "filas"));
  if (!filas) return mal("No se pudo deshacer.");
  const { supabase, corredor } = await sesionConCorredor();
  if (!(await intentar("deshacer", corredor.id, () => restaurar(supabase, corredor.id, filas)))) return mal("No se pudo deshacer. Vuelve a intentarlo en un momento.");
  alDia();
  return bien("Quedó como estaba.");
}
