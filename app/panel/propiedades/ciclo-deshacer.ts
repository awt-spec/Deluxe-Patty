import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { casaPropia, leerCliente, NO_SE_GUARDO, type Cliente } from "@/app/panel/clientes/guardar";
import { avisoAlDeshacer } from "@/lib/crm/casas-ciclo";
import { lasMismas } from "@/lib/crm/deshacer";
import type { Corredor } from "@/lib/datos/tipos";
import { sincronizarAhora } from "@/lib/google/tareas";
import { ErrorDatos } from "@/lib/monitoreo/errores";
import { marcaDeCasa, marcarCasa } from "@/lib/panel/marcas-de-casas";
import { bien, mal, type Resultado } from "@/lib/panel/resultado";
import { abrir } from "@/lib/panel/sello";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { deshacerCambio } from "@/lib/panel/visitas";
import { esCodigoDelSitio } from "@/lib/sitio/casa-del-sitio";
import { cambiarEstadoDeCasa } from "@/lib/sitio/estado-portal";
import { marcarEstado } from "@/lib/sitio/marcas-de-estado";
import { createAdminClient } from "@/lib/supabase/admin";
import { campo, falla, NO_ENCONTRE_CASA, selloDe, type CambioCliente, type VueltaCasa } from "./ciclo-guardar";

// "Deshacer" de las acciones de una casa. Si la casa o quien la compró cambiaron después, no se toca nada y se dice; lo demás (los
// recordatorios, las visitas, el anuncio) se repone solo donde siga como la acción lo dejó. Va en el orden contrario al de la acción,
// porque el último movimiento de cada cliente quedó encadenado.

const NO_SE_DESHACE = "Ya no se puede deshacer. Cámbialo a mano en la ficha de la casa.";

type Como = "antes" | "quedo" | "cambio";
const igual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const como = (hoy: unknown, paso: { antes: unknown; despues: unknown }): Como => (igual(hoy, paso.antes) ? "antes" : igual(hoy, paso.despues) ? "quedo" : "cambio");

interface Quien {
  supabase: SupabaseClient;
  admin: SupabaseClient;
  corredor: Corredor;
}

const clienteDe = async ({ supabase, corredor }: Quien, id: string): Promise<Cliente | null> => {
  const leido = await leerCliente(supabase, corredor.id, id);
  return leido.ok ? leido.cliente : null;
};

/** Repone lo suyo si sigue como quedó y borra lo que se le anotó. */
async function reponerCliente({ admin, corredor }: Quien, x: CambioCliente, fila: Cliente | null): Promise<boolean> {
  if (!fila) return true;
  const columnas = {
    ...(igual(lasMismas(x.despues, fila), x.despues) ? x.antes : {}),
    // Si pasó algo más con él, ese es ahora su último movimiento.
    ...(x.movio && fila.ultima_actividad_at === x.movio.despues ? { ultima_actividad_at: x.movio.antes } : {}),
  };
  const r = Object.keys(columnas).length ? await admin.from("contactos").update(columnas).eq("corredor_id", corredor.id).eq("id", x.id) : null;
  if (r?.error) {
    falla(corredor.id, "reponer_cliente", r.error);
    return false;
  }
  if (x.historia.length) {
    const h = await admin.from("actividades").delete().eq("corredor_id", corredor.id).eq("contacto_id", x.id).in("id", x.historia);
    if (h.error) falla(corredor.id, "quitar_historia", h.error);
  }
  return true;
}

/** `casa` y `vuelta`: lo que vino en `deshacer`. */
export async function reponerCiclo(f: FormData): Promise<Resultado> {
  const { supabase, corredor } = await sesionConCorredor();
  const id = campo(f, "casa");
  try {
    const casa = await casaPropia({ supabase, corredor }, id);
    if (!casa) return mal(NO_ENCONTRE_CASA);
    const v = abrir<VueltaCasa>(selloDe(corredor.id, id), String(f.get("vuelta") ?? ""));
    if (!v) return mal(NO_SE_DESHACE);
    const admin = createAdminClient();
    const q: Quien = { supabase, admin, corredor };

    const precio = v.precio && como({ precio: casa.precio === null ? null : Number(casa.precio), moneda: casa.moneda }, v.precio);
    const marca = v.marca && como((await marcaDeCasa(admin, corredor.id, id))?.marca ?? null, { antes: v.marca.antes?.marca ?? null, despues: v.marca.despues });
    const deLaCasa = [v.estado && como(casa.estado, v.estado), precio, marca];
    if (deLaCasa.includes("cambio")) return mal("La casa cambió después: no deshice nada. Revísala antes de cambiar algo.");
    const quien = v.principal ? await clienteDe(q, v.principal.id) : null;
    const delCliente = v.principal && (quien ? como(lasMismas(v.principal.despues, quien), v.principal) : "cambio");
    if (delCliente === "cambio") return mal(`${v.principal!.nombre} cambió después: no deshice nada. Revisa su ficha.`);

    // Un segundo toque: ya está todo como antes y no queda nada de lo que se anotó.
    const renglones = [...v.otros, ...(v.principal ? [v.principal] : [])].flatMap((x) => x.historia);
    const quedan = renglones.length ? await admin.from("actividades").select("id").eq("corredor_id", corredor.id).in("id", renglones) : null;
    if (quedan?.error) throw new ErrorDatos("leer_historia", quedan.error.code, "");
    if (![...deLaCasa, delCliente].includes("quedo") && !quedan?.data?.length) return bien(avisoAlDeshacer({}));

    if (v.estado && casa.estado !== v.estado.antes) {
      const r = await cambiarEstadoDeCasa(supabase, admin, corredor.id, casa, v.estado.antes);
      if (!r.ok) {
        // Antes de preguntarle al sitio se quita la marca que la importación respeta: sin ella, lo vendido volvería a salir.
        if (esCodigoDelSitio(casa.codigo)) await marcarEstado(admin, corredor.id, id, v.estado.despues);
        return mal(`No lo deshice. ${r.aviso}`);
      }
    }
    if (v.precio && precio === "quedo") {
      const { error } = await supabase.from("propiedades").update(v.precio.antes).eq("corredor_id", corredor.id).eq("id", id);
      if (error) throw new ErrorDatos("reponer_precio", error.code, "");
    }
    if (v.marca && marca === "quedo") await marcarCasa(admin, corredor.id, id, v.marca.antes?.marca ?? null, v.marca.antes?.desde);

    for (const x of [...v.otros].reverse()) await reponerCliente(q, x, await clienteDe(q, x.id));
    let anuncioSigue = false;
    for (const a of v.anuncios) {
      const { error } = await admin.from("anuncios_e24").update({ estado: a.antes }).eq("corredor_id", corredor.id).eq("id", a.id).eq("estado", "pausado");
      if (error) falla(corredor.id, "reponer_anuncio", error);
      anuncioSigue ||= !!error;
    }
    const sinReponer: { cliente: string; motivo: string }[] = [];
    for (const { cliente, vuelta } of [...v.visitas].reverse()) {
      const r = await deshacerCambio(admin, corredor, vuelta).catch((error: unknown) => {
        falla(corredor.id, "reponer_visita", error);
        return { ok: false as const, motivo: "Agéndala otra vez." };
      });
      if (!r.ok) sinReponer.push({ cliente, motivo: r.motivo });
    }
    if (v.visitas.length) after(() => sincronizarAhora(createAdminClient(), corredor));
    // Las visitas y los recordatorios pudieron ser suyos: se vuelve a leer.
    const repuesto = !v.principal || (await reponerCliente(q, v.principal, await clienteDe(q, v.principal.id)));

    if (v.envio) {
      const { error } = await admin.from("alertas").delete().eq("clave", v.envio);
      if (error) falla(corredor.id, "soltar_envio", error);
    }
    revalidatePath("/panel", "layout");
    return bien(
      avisoAlDeshacer({ nuevo: v.principal?.nuevo ? v.principal.nombre : null, sinQuitar: repuesto ? null : v.principal!.nombre, avisados: v.avisados, sinReponer, anuncioSigue }),
    );
  } catch (error) {
    falla(corredor.id, "deshacer", error);
    return mal(NO_SE_GUARDO);
  }
}
