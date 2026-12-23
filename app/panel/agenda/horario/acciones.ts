"use server";

import { revalidatePath } from "next/cache";
import { leerReglasVisitas, reglasComoCampos } from "@/lib/agenda/leer-horario";
import { bien, mal, type Resultado } from "@/lib/panel/resultado";
import { sesionConCorredor } from "@/lib/panel/sesion";

// Mi horario: las reglas de las visitas (los días y sus horas, en dias.ts). Lo guarda la sesión del corredor (RLS), y de aquí sale lo que
// ofrecen la asistente y el sitio en el siguiente mensaje. El tiempo apartado se guarda con las acciones de la agenda.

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
  revalidatePath("/panel", "layout");
  const zona = r.reglas.zona_base;
  const aviso = [
    "Guardado.",
    cambian.some((k) => k !== "zona_base") ? "Vale para las visitas nuevas: las que ya tienes no cambian." : null,
    !zona ? "Sin punto de salida no puedo decirte a qué hora salir." : cambian.includes("zona_base") ? `Las horas de salida se calculan desde ${zona}.` : null,
  ];
  return bien(aviso.filter(Boolean).join(" "), { deshacer: antes });
}
