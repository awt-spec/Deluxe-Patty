"use server";

import { leerIdVisita } from "@/lib/agenda/id-visita";
import { dependenciasPara } from "@/lib/asistente/dependencias";
import { SIN_PRESUPUESTO, hayPresupuestoHoy } from "@/lib/asistente/limites";
import { crearRepositorioSupabase } from "@/lib/datos/repositorio";
import { errorSeguro } from "@/lib/monitoreo/errores";
import { clienteDePrueba } from "@/lib/panel/cerebro-datos";
import { sesionConCorredor } from "@/lib/panel/sesion";
import {
  MAX_MENSAJES_SIMULACION,
  MAX_TEXTO_SIMULACION,
  estadoValido,
  simularTurno,
  type EstadoSimulacion,
  type TurnoSimulado,
} from "@/lib/simulador/simulador";
import { createAdminClient } from "@/lib/supabase/admin";

export type RespuestaPrueba = { turno: TurnoSimulado; estado: EstadoSimulacion } | { error: string };

export interface MensajeDePrueba {
  texto: string;
  /** El horario que tocó de la lista (su id). */
  opcion?: string | null;
  /** El cliente que habla; sin él, uno nuevo. */
  cliente?: string | null;
}

/**
 * Un turno de Probarla. El corredor sale de la sesión; el repositorio real solo se lee (casas, agenda, correcciones, lo que sabe) y
 * registra el costo de la IA, siempre con su corredor_id. Del cliente elegido, el navegador solo manda el id: lo que hablaron y sus
 * visitas se leen aquí en cada turno, con la sesión, y no vuelven al navegador.
 */
export async function probarTurno(estadoNavegador: unknown, pedido: MensajeDePrueba): Promise<RespuestaPrueba> {
  const { supabase, corredor } = await sesionConCorredor();
  const mensaje = String(pedido?.texto ?? "").trim();
  if (!mensaje) return { error: "Escribe un mensaje." };
  if (mensaje.length > MAX_TEXTO_SIMULACION) return { error: "El mensaje es muy largo para una prueba." };
  const estado = estadoValido(estadoNavegador);
  if (estado.mensajes.length >= MAX_MENSAJES_SIMULACION) {
    return { error: "Esta prueba ya es larga: empieza una nueva." };
  }
  const ahora = new Date();
  try {
    const cliente = pedido.cliente ? await clienteDePrueba(supabase, corredor.id, String(pedido.cliente), ahora) : null;
    if (pedido.cliente && !cliente) return { error: "Ese cliente ya no está en tus chats. Elige otro, o prueba como un cliente nuevo." };
    const real = crearRepositorioSupabase(createAdminClient());
    if (!(await hayPresupuestoHoy(real, corredor))) return { error: SIN_PRESUPUESTO };
    // En la demo, si la IA falla, contesta con una respuesta de muestra marcada (lib/asistente/cerebro-demo.ts).
    const deps = dependenciasPara(corredor);
    return await simularTurno({
      real,
      cerebro: deps.cerebro,
      corredor,
      estado,
      texto: mensaje,
      opcion: leerIdVisita(pedido.opcion) ? pedido.opcion : null,
      cliente,
      ahora,
      alertar: deps.registrar,
    });
  } catch (error) {
    console.error(JSON.stringify({ evento: "error_simulador", corredorId: corredor.id, error: errorSeguro(error) }));
    return { error: "La prueba falló. Inténtalo de nuevo en un rato." };
  }
}
