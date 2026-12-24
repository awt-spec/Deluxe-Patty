"use server";

import { revalidatePath } from "next/cache";
import { conPunto } from "@/lib/agenda/formato";
import { telefonoBonito } from "@/lib/crm/perfil";
import { nombreDistingue, normalizarNombre } from "@/lib/encuentra24/conocidos";
import { leerCorredoresConocidos } from "@/lib/panel/formularios";
import { bien, mal, type Resultado } from "@/lib/panel/resultado";
import { sesionConCorredor } from "@/lib/panel/sesion";

// Corredores conocidos: la búsqueda semanal no los muestra como dueños. Se guardan con la sesión (RLS).

const RUTA = "/panel/duenos/corredores";
const ES_ID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const cuantos = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

function anotarError(evento: string, corredorId: string, error: { code?: string }) {
  console.error(JSON.stringify({ evento, corredorId, codigo: error.code ?? null }));
}

/** `lista`: uno por línea, "Nombre, teléfono, empresa". */
export async function agregarCorredores(f: FormData): Promise<Resultado> {
  const { supabase, corredor } = await sesionConCorredor();
  const { corredores, ignoradas } = leerCorredoresConocidos(String(f.get("lista") ?? ""));
  if (corredores.length === 0) return mal(ignoradas.length ? "No encontré nombres ni teléfonos: revisa que el teléfono tenga 8 dígitos." : "Escribe al menos un nombre o un teléfono.", "lista");

  // Los que ya están (por teléfono o por nombre) no se repiten.
  const { data, error: e1 } = await supabase.from("corredores_bloqueados").select("telefono, nombre").eq("corredor_id", corredor.id);
  if (e1) {
    anotarError("error_leer_conocidos", corredor.id, e1);
    return mal("No se pudo leer tu lista. Vuelve a intentarlo.");
  }
  const telefonos = new Set((data ?? []).map((x) => x.telefono).filter(Boolean));
  const nombres = new Set((data ?? []).map((x) => normalizarNombre(String(x.nombre ?? ""))).filter(Boolean));
  const nuevos = corredores.filter((c) => (c.telefono ? !telefonos.has(c.telefono) : !nombres.has(normalizarNombre(String(c.nombre)))));
  if (nuevos.length === 0) return bien("Ya los tenías a todos.");

  const { data: guardados, error } = await supabase
    .from("corredores_bloqueados")
    .insert(nuevos.map((c) => ({ ...c, corredor_id: corredor.id })))
    .select("id");
  if (error) {
    anotarError("error_agregar_conocidos", corredor.id, error);
    return mal("No se pudo guardar la lista. Vuelve a intentarlo.");
  }
  revalidatePath(RUTA);
  const repetidos = corredores.length - nuevos.length;
  const cortos = nuevos.filter((c) => !c.telefono && !nombreDistingue(c.nombre ?? "")).map((c) => c.nombre);
  return bien(
    [
      `Agregué ${cuantos(nuevos.length, "corredor", "corredores")}.`,
      repetidos ? `${repetidos} ya ${repetidos === 1 ? "estaba" : "estaban"}.` : "",
      cortos.length === 1
        ? `${cortos[0]}: con un solo nombre no lo puedo reconocer, agrégale el apellido o el teléfono.`
        : cortos.length
          ? `A ${cortos.length} les falta el apellido o el teléfono: con un solo nombre no los puedo reconocer.`
          : "",
      ignoradas.length ? `No entendí ${cuantos(ignoradas.length, "línea", "líneas")}: revisa que el teléfono tenga 8 dígitos.` : "",
    ]
      .filter(Boolean)
      .join(" "),
    { deshacer: { quitar: (guardados ?? []).map((g) => g.id as string).join(",") } },
  );
}

/** `id` del corredor conocido. */
export async function quitarCorredor(f: FormData): Promise<Resultado> {
  const { supabase, corredor } = await sesionConCorredor();
  const { data, error } = await supabase
    .from("corredores_bloqueados")
    .delete()
    .eq("corredor_id", corredor.id)
    .eq("id", String(f.get("id") ?? ""))
    .select("id, nombre, telefono, empresa, anunciante_e24_id, created_at");
  if (error) {
    anotarError("error_quitar_conocido", corredor.id, error);
    return mal("No se pudo quitar. Vuelve a intentarlo.");
  }
  revalidatePath(RUTA);
  const quitado = data?.[0];
  if (!quitado) return mal("Ese corredor ya no está en tu lista.");
  const quien = quitado.nombre ?? (quitado.telefono ? telefonoBonito(quitado.telefono) : "ese corredor");
  return bien(`${conPunto(`Quité a ${quien}`)} Lo que publique desde ahora puede salir como dueño directo.`, {
    deshacer: Object.fromEntries(Object.entries(quitado).map(([k, v]) => [k, (v as string | null) ?? ""])),
  });
}

/** El «Deshacer» de las dos: `quitar` (los que se acaban de agregar) o los datos del que se quitó. */
export async function deshacerConocido(f: FormData): Promise<Resultado> {
  const { supabase, corredor } = await sesionConCorredor();
  const dato = (k: string) => String(f.get(k) ?? "").trim() || null;
  const quitar = (dato("quitar") ?? "").split(",").filter((id) => ES_ID.test(id));
  const quitado = { nombre: dato("nombre"), telefono: dato("telefono"), empresa: dato("empresa"), anunciante_e24_id: dato("anunciante_e24_id") };
  // Con su fecha y su id vuelve a su mismo renglón, no de primero.
  const desde = dato("created_at");
  const id = dato("id");
  const renglon = { ...(id && ES_ID.test(id) && { id }), ...(desde && Date.parse(desde) <= Date.now() && { created_at: desde }) };
  if (!quitar.length && !quitado.nombre && !quitado.telefono && !quitado.anunciante_e24_id) return mal("No se pudo deshacer. Inténtalo de nuevo.");
  const { error } = quitar.length
    ? await supabase.from("corredores_bloqueados").delete().eq("corredor_id", corredor.id).in("id", quitar)
    : await supabase.from("corredores_bloqueados").insert({ ...quitado, ...renglon, corredor_id: corredor.id });
  // Repetido: ya lo habían vuelto a agregar.
  if (error && error.code !== "23505") {
    anotarError("error_deshacer_conocido", corredor.id, error);
    return mal("No se pudo deshacer. Vuelve a intentarlo.");
  }
  revalidatePath(RUTA);
  return bien(quitar.length ? "Listo: los quité de la lista." : "Listo: está otra vez en la lista.");
}
