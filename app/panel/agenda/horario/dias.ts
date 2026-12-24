"use server";

import { revalidatePath } from "next/cache";
import { conPunto } from "@/lib/agenda/formato";
import { leerFranjasGuardadas } from "@/lib/agenda/leer-horario";
import type { Franja } from "@/lib/panel/formularios";
import { horasDelDia, leerRatos, nombreDeDias, ratosDelDia } from "@/lib/panel/horario-reglas";
import { bien, esSeguro, mal, type Resultado } from "@/lib/panel/resultado";
import { sesionConCorredor } from "@/lib/panel/sesion";

// Qué días enseña casas: se cambia un día (o varios con las mismas horas) sin tocar los demás. Lo guarda la sesión del corredor (RLS), y
// de aquí sale lo que ofrecen la asistente y el sitio en el siguiente mensaje.

type Sesion = Awaited<ReturnType<typeof sesionConCorredor>>;
type Guardada = Franja & { id: string };

const NO_GUARDO = mal("No se pudo guardar tu horario: quedó el de antes. Vuelve a intentarlo.");

async function leerSemana({ supabase, corredor }: Sesion): Promise<Guardada[] | null> {
  const { data, error } = await supabase.from("horarios_visitas").select("id, dia_semana, hora_inicio, hora_fin").eq("corredor_id", corredor.id);
  return error ? null : ((data ?? []) as Guardada[]);
}

/**
 * Pone las nuevas en lugar de las viejas. No hay transacción (haría falta una función en la base): primero entran las nuevas y después
 * salen las viejas, así una falla a medias nunca deja el día vacío.
 */
async function cambiar({ supabase, corredor }: Sesion, viejas: Guardada[], nuevas: Franja[]): Promise<boolean> {
  const quitar = async (ids: string[]) => !ids.length || (await supabase.from("horarios_visitas").delete().eq("corredor_id", corredor.id).in("id", ids)).error === null;
  let puestas: string[] = [];
  if (nuevas.length) {
    const { data, error } = await supabase
      .from("horarios_visitas")
      .insert(nuevas.map((x) => ({ ...x, corredor_id: corredor.id })))
      .select("id");
    if (error) return false;
    puestas = ((data ?? []) as { id: string }[]).map((x) => x.id);
  }
  if (!(await quitar(viejas.map((x) => x.id)))) {
    await quitar(puestas);
    return false;
  }
  revalidatePath("/panel", "layout");
  return true;
}

const leerDias = (f: FormData) => [...new Set(f.getAll("dias").flatMap((x) => String(x).split(",")))].filter((x) => /^[0-6]$/.test(x)).map(Number);

/** `dias` (uno o varios; 0 = domingo) y sus ratos: `desde0`, `hasta0`, `desde1`… Con `cerrar`, esos días quedan sin visitas. */
export async function guardarDias(f: FormData): Promise<Resultado> {
  const s = await sesionConCorredor();
  const dias = leerDias(f);
  if (!dias.length) return mal("Elige el día.", "dias");
  const cerrar = f.get("cerrar") === "si";
  const leidos = cerrar ? null : leerRatos(f, dias[0]!);
  if (leidos && !leidos.ok) return mal(leidos.error, leidos.campo);
  const nuevas = leidos ? dias.flatMap((dia_semana) => leidos.franjas.map((x) => ({ ...x, dia_semana }))) : [];

  const semana = await leerSemana(s);
  if (!semana) return NO_GUARDO;
  const viejas = semana.filter((x) => dias.includes(x.dia_semana));
  if (dias.every((d) => horasDelDia(ratosDelDia(viejas, d)) === horasDelDia(ratosDelDia(nuevas, d)))) return bien("Ya estaba así.");
  if (!nuevas.length && viejas.length === semana.length && !esSeguro(f)) {
    const asistente = s.corredor.nombre_asistente ?? "Patty";
    return mal(`Es lo único que te queda: sin ningún día, ${asistente} y tu sitio web dejan de ofrecer visitas. Las que ya tienes siguen en pie.`, undefined, { seguir: "Quitarlo igual" });
  }
  if (!(await cambiar(s, viejas, nuevas))) return NO_GUARDO;
  const cuales = nombreDeDias(dias);
  return bien(cerrar ? `${cuales}: ya no se ofrecen visitas. Las que ya tienes siguen en pie.` : conPunto(`Listo. ${cuales}, ${horasDelDia(ratosDelDia(nuevas, dias[0]!), "de ")}`), {
    deshacer: { dias: dias.join(","), franjas: JSON.stringify(viejas.map(({ dia_semana, hora_inicio, hora_fin }) => ({ dia_semana, hora_inicio, hora_fin }))) },
  });
}

/** Deshace `guardarDias`: vuelve a poner en esos días las `franjas` de su `deshacer`. */
export async function restaurarDias(f: FormData): Promise<Resultado> {
  const s = await sesionConCorredor();
  const dias = leerDias(f);
  const json = String(f.get("franjas") ?? "");
  const franjas = json === "[]" ? [] : leerFranjasGuardadas(json);
  if (!dias.length || !franjas?.every((x) => dias.includes(x.dia_semana))) return mal("Ya no se puede deshacer: vuelve a poner tus horas.");
  const semana = await leerSemana(s);
  if (!semana || !(await cambiar(s, semana.filter((x) => dias.includes(x.dia_semana)), franjas))) return NO_GUARDO;
  return bien("Listo, volvieron las horas de antes.");
}
