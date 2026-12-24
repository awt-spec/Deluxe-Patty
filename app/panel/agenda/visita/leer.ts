import "server-only";
import { cache } from "react";
import { nombreCorto } from "@/lib/crm/etapas";
import { leerVisita } from "@/lib/panel/agenda-datos";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { comoSeLlama } from "@/lib/panel/visita-reglas";

export const ES_ID = /^[0-9a-f-]{36}$/;

/** La visita de la dirección, leída una sola vez para la pantalla y para su pestaña del navegador. `null` si no existe o no es suya. */
export const visitaDe = cache(async (id: string) => {
  if (!ES_ID.test(id)) return null;
  const { supabase, corredor } = await sesionConCorredor();
  const ahora = new Date();
  const leida = await leerVisita(supabase, corredor, id, ahora);
  return leida && { ...leida, ahora };
});

/** Con quién es, para distinguir una pestaña de otra. */
export async function pestanaDe(id: string, frase: string): Promise<string> {
  const leida = await visitaDe(id);
  return leida ? `${frase} ${nombreCorto(comoSeLlama(leida.visita.cliente))}` : "Visita";
}
