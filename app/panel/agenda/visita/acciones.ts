"use server";

import { fraseComoFue, leerOpinion } from "@/lib/panel/como-te-fue";
import { aFormulario, bien, type Resultado } from "@/lib/panel/resultado";
import { deshacerCambio, guardarSeguimiento } from "../../clientes/acciones";
import { cambiarLaVisita, corregirResultado, deshacerVisita } from "../acciones";

// «¿Cómo te fue?»: el resultado de la visita y el recordatorio de lo que sigue se guardan de un solo toque y se deshacen juntos. Cada
// parte la hace su acción de siempre, que comprueba con la sesión que la visita y el cliente son del corredor.

const campo = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

/**
 * `id`, `cliente`, `estado` (realizada, no_asistio o cancelada), `opinion`, `como_fue`, `dias` (1, 3 o 7: para cuándo se lo recuerdo),
 * `nota` (qué dirá), `corregir=si` si ya tenía resultado, `ya` (lo que ya estaba contado) y `seguro`.
 */
export async function anotarComoFue(f: FormData): Promise<Resultado> {
  // Primero el recordatorio: así la visita ya no deja el suyo para mañana y el aviso dice un solo día.
  const recordatorio = campo(f, "dias") ? await guardarSeguimiento(aFormulario({ cliente: campo(f, "cliente"), dias: campo(f, "dias"), nota: campo(f, "nota") })) : null;
  if (recordatorio && !recordatorio.ok) return recordatorio;

  const visita = aFormulario({ id: campo(f, "id"), estado: campo(f, "estado"), seguro: campo(f, "seguro") });
  // Lo que ya estaba contado no se anota dos veces.
  const frase = fraseComoFue(leerOpinion(f.get("opinion")), campo(f, "como_fue"));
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
