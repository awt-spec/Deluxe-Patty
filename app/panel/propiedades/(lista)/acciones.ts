"use server";

import { ErrorDatos, errorSeguro } from "@/lib/monitoreo/errores";
import { reportarFalla } from "@/lib/monitoreo/fallas";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { clientesParaElegir } from "@/lib/panel/visita-datos";
import { opcionesDeCliente, type Opcion } from "@/lib/panel/visita-reglas";

// Lo que Mis casas pide sin salir de la pantalla. Con la sesión del corredor (RLS) y su corredor_id en cada consulta.

/** Todos sus clientes, para buscar a quién se le vendió o se le reservó una casa cuando no está entre los interesados. */
export async function clientesParaAnotar(): Promise<{ ok: true; opciones: Opcion[] } | { ok: false }> {
  const { supabase, corredor } = await sesionConCorredor();
  try {
    return { ok: true, opciones: opcionesDeCliente(await clientesParaElegir(supabase, corredor)) };
  } catch (error) {
    reportarFalla("error_casa", { corredorId: corredor.id, error: errorSeguro(error instanceof Error ? error : new ErrorDatos("clientes_para_anotar", undefined, "")) });
    return { ok: false };
  }
}
