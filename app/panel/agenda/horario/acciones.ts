"use server";

import { revalidatePath } from "next/cache";
import { leerFranjaNueva, leerFranjasGuardadas, leerReglasVisitas, reglasComoCampos, textoFranja } from "@/lib/agenda/leer-horario";
import { franjasDeTurnos, type Franja } from "@/lib/panel/formularios";
import { bien, esSeguro, mal, type Resultado } from "@/lib/panel/resultado";
import { sesionConCorredor } from "@/lib/panel/sesion";

// Mi horario: los días que enseña casas, las horas exactas y las reglas de las visitas. Lo guarda la sesión del corredor (RLS), y de
// aquí sale lo que ofrecen la asistente y el sitio en el siguiente mensaje. El tiempo apartado se guarda con las acciones de la agenda.

type Sesion = Awaited<ReturnType<typeof sesionConCorredor>>;

const NO_LEI = "No pude leer tu horario. Vuelve a intentarlo.";
const NADIE_OFRECE = "la asistente y tu sitio web dejan de ofrecer visitas. Las que ya tienes siguen en pie.";
const alDia = () => revalidatePath("/panel", "layout");

async function leerFranjas({ supabase, corredor }: Sesion): Promise<(Franja & { id: string })[] | null> {
  const { data, error } = await supabase.from("horarios_visitas").select("id, dia_semana, hora_inicio, hora_fin").eq("corredor_id", corredor.id).order("dia_semana").order("hora_inicio");
  return error ? null : ((data ?? []) as (Franja & { id: string })[]);
}

/**
 * Cambia la semana entera y devuelve la de antes; null si no se pudo. No hay transacción (haría falta una función en la base), así que
 * el orden cuida que nunca quede vacía por una falla a medias: primero entran las franjas nuevas y después salen las viejas. Si falla
 * la entrada, el horario de antes sigue intacto; si falla la salida, se quitan las nuevas. Por un instante la asistente vería las dos.
 */
async function cambiarSemana(s: Sesion, franjas: Franja[]): Promise<Franja[] | null> {
  const { supabase, corredor } = s;
  const antes = await leerFranjas(s);
  if (!antes) return null;
  const quitar = async (ids: string[]) => ids.length > 0 && (await supabase.from("horarios_visitas").delete().eq("corredor_id", corredor.id).in("id", ids)).error !== null;
  let nuevas: string[] = [];
  if (franjas.length > 0) {
    const { data, error } = await supabase
      .from("horarios_visitas")
      .insert(franjas.map((x) => ({ ...x, corredor_id: corredor.id })))
      .select("id");
    if (error) return null;
    nuevas = ((data ?? []) as { id: string }[]).map((x) => x.id);
  }
  if (await quitar(antes.map((x) => x.id))) {
    await quitar(nuevas);
    return null;
  }
  alDia();
  return antes.map(({ dia_semana, hora_inicio, hora_fin }) => ({ dia_semana, hora_inicio, hora_fin }));
}

const NO_GUARDO = mal("No se pudo guardar tu horario: quedó el de antes. Vuelve a intentarlo.");

/** "¿Qué días enseñas casas?": casillas `m0`…`m6` (mañana) y `t0`…`t6` (tarde), con 0 = domingo. Reemplaza la semana entera. */
export async function guardarTurnos(f: FormData): Promise<Resultado> {
  const s = await sesionConCorredor();
  const franjas = franjasDeTurnos(f);
  if (!franjas.length && !esSeguro(f)) return mal(`Sin ningún día marcado, ${NADIE_OFRECE}`, undefined, { seguir: "Guardar sin días" });
  const antes = await cambiarSemana(s, franjas);
  if (!antes) return NO_GUARDO;
  return bien(franjas.length ? "Listo, guardé tu horario." : "Guardado: por ahora nadie ofrece visitas nuevas.", antes.length ? { deshacer: { franjas: JSON.stringify(antes) } } : {});
}

/** Deshace `guardarTurnos`: recibe las `franjas` que vinieron en su `deshacer`. */
export async function restaurarHorario(f: FormData): Promise<Resultado> {
  const s = await sesionConCorredor();
  const franjas = leerFranjasGuardadas(String(f.get("franjas") ?? ""));
  if (!franjas) return mal("Ya no se puede deshacer: vuelve a marcar tus días.");
  return (await cambiarSemana(s, franjas)) ? bien("Listo, volvió tu horario de antes.") : NO_GUARDO;
}

/** Horas exactas: `dia` (0 = domingo), `desde` y `hasta` ("08:00"). Deshace a `quitarFranja`. */
export async function agregarFranja(f: FormData): Promise<Resultado> {
  const s = await sesionConCorredor();
  const franjas = await leerFranjas(s);
  if (!franjas) return mal(NO_LEI);
  const r = leerFranjaNueva(f, franjas);
  if (!r.ok) return mal(r.error, r.campo);
  const { data, error } = await s.supabase
    .from("horarios_visitas")
    .insert({ ...r.franja, corredor_id: s.corredor.id })
    .select("id")
    .single();
  if (error) return mal("No se pudo guardar esa franja. Vuelve a intentarlo.");
  alDia();
  return bien(`Listo: ${textoFranja(r.franja)}`, { deshacer: { id: data.id as string, seguro: "si" } });
}

/** `id` y `seguro` (si es la única que queda). Deshace a `agregarFranja`. */
export async function quitarFranja(f: FormData): Promise<Resultado> {
  const s = await sesionConCorredor();
  const franjas = await leerFranjas(s);
  if (!franjas) return mal(NO_LEI);
  const franja = franjas.find((x) => x.id === String(f.get("id") ?? ""));
  if (!franja) {
    alDia();
    return bien("Esa franja ya no estaba.");
  }
  if (franjas.length === 1 && !esSeguro(f)) return mal(`Es la única que te queda: sin ella, ${NADIE_OFRECE}`, undefined, { seguir: "Quitarla igual" });
  const { error } = await s.supabase.from("horarios_visitas").delete().eq("corredor_id", s.corredor.id).eq("id", franja.id);
  if (error) return mal("No se pudo quitar. Vuelve a intentarlo.");
  alDia();
  return bien(`Listo, quité el ${textoFranja(franja)}`, { deshacer: { dia: String(franja.dia_semana), desde: franja.hora_inicio.slice(0, 5), hasta: franja.hora_fin.slice(0, 5) } });
}

/** `zona_base` (vacía = sin punto de salida), `duracion`, `margen`, `anticipacion` y `horizonte`. Se deshace a sí misma. */
export async function guardarReglasVisitas(f: FormData): Promise<Resultado> {
  const { supabase, corredor } = await sesionConCorredor();
  const r = leerReglasVisitas(f);
  if (!r.ok) return mal(r.error, r.campo);
  const [antes, ahora] = [reglasComoCampos(corredor), reglasComoCampos(r.reglas)];
  const cambian = Object.keys(ahora).filter((k) => ahora[k] !== antes[k]);
  if (!cambian.length) return bien("Ya estaba así.");
  const { error } = await supabase.from("corredores").update(r.reglas).eq("id", corredor.id);
  if (error) return mal("No se pudo guardar. Vuelve a intentarlo.");
  alDia();
  const zona = r.reglas.zona_base;
  const aviso = [
    "Guardado.",
    cambian.some((k) => k !== "zona_base") ? "Vale para las visitas nuevas: las que ya tienes no cambian." : null,
    !zona ? "Sin punto de salida no puedo decirte a qué hora salir." : cambian.includes("zona_base") ? `Las horas de salida se calculan desde ${zona}.` : null,
  ];
  return bien(aviso.filter(Boolean).join(" "), { deshacer: antes });
}
