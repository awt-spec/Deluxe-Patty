import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { faltaAnotar, activa } from "../agenda/estado-visita";
import { zonaDeCasa } from "../agenda/ruta";
import { cerca, minutosEntre } from "../agenda/zonas";
import type { Moneda } from "../crm/dinero";
import { buscaVacia, encaja, type Busca } from "../crm/perfil";
import { prefijoPropuestas, puntajeEncaje, type CasaPropuesta } from "../crm/propuestas";
import { todas } from "../datos/todas";
import type { Corredor, Foto } from "../datos/tipos";
import { fotosPropias } from "../fotos/origen";
import { ErrorDatos } from "../monitoreo/errores";
import { createAdminClient } from "../supabase/admin";
import type { VisitaAgenda } from "./agenda-datos";
import { cuerpoDe, resumenCuerpo, type FilaMensaje } from "./chat-reglas";

// Lo que falta para llegar preparada a una visita y no viene con ella: lo último que escribió el cliente y otra casa que enseñarle si
// esta no le gusta. Se pide aparte, para que la agenda no espere por esto.

/** La casa del «plan B», lista para dibujarla. */
export interface CasaPlanB {
  id: string;
  codigo: string;
  titulo: string;
  operacion: "venta" | "alquiler";
  precio: number | null;
  moneda: Moneda;
  habitaciones: number | null;
  banos: number | null;
  zona: string | null;
  foto: string | null;
  /** De la casa de la visita a esta. null si no se sabe. */
  minutos: number | null;
}

export interface Preparacion {
  /** Lo último que escribió el cliente, en una línea. */
  ultimo: { texto: string; cuando: string } | null;
  planB: CasaPlanB | null;
}

/**
 * Otra casa para el mismo viaje: una activa que le sirve por lo que busca y que no conoce. Primero las que quedan cerca de la que va a
 * ver, y entre ellas la que más calza. Sin casa en la visita, solo cuenta qué tanto calza.
 */
export function elegirPlanB({
  busca,
  visitada,
  yaVistas,
  casas,
}: {
  busca: Busca;
  visitada: { id: string; zona: string | null; canton: string | null } | null;
  /** Las que ya vio, las que tiene en otra visita y las que se descartaron para él. */
  yaVistas: Iterable<string>;
  casas: CasaPropuesta[];
}): CasaPlanB | null {
  const fuera = new Set(yaVistas);
  const desde = visitada && zonaDeCasa(visitada);
  const [mejor] = casas
    .filter((c) => c.estado === "activa" && c.id !== visitada?.id && !fuera.has(c.id) && encaja(busca, c))
    .map((casa) => {
      const hasta = zonaDeCasa(casa);
      return { casa, calza: puntajeEncaje(busca, casa), aMano: cerca(desde, hasta), minutos: minutosEntre(desde, hasta) };
    })
    .sort(
      (a, b) =>
        Number(b.aMano) - Number(a.aMano) ||
        b.calza - a.calza ||
        (a.minutos ?? Infinity) - (b.minutos ?? Infinity) ||
        Date.parse(b.casa.created_at) - Date.parse(a.casa.created_at),
    );
  if (!mejor) return null;
  const { id, codigo, titulo, operacion, precio, moneda, habitaciones, banos, foto } = mejor.casa;
  return {
    id,
    codigo,
    titulo,
    operacion: operacion === "alquiler" ? "alquiler" : "venta",
    precio,
    moneda: moneda === "CRC" ? "CRC" : "USD",
    habitaciones,
    banos,
    zona: zonaDeCasa(mejor.casa),
    foto,
    minutos: mejor.minutos,
  };
}

async function loUltimoQueEscribio(supabase: SupabaseClient, corredorId: string, chat: string): Promise<Preparacion["ultimo"]> {
  const { data, error } = await supabase
    .from("mensajes")
    .select("tipo, direccion, contenido, created_at")
    .eq("corredor_id", corredorId)
    .eq("conversacion_id", chat)
    .eq("direccion", "entrante")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new ErrorDatos("preparar_visita (mensaje)", error.code, "");
  const m = data as Pick<FilaMensaje, "tipo" | "direccion" | "contenido" | "created_at"> | null;
  return m && { texto: resumenCuerpo(cuerpoDe(m)), cuando: m.created_at };
}

type FilaCasa = Omit<CasaPropuesta, "foto"> & { portada: Foto | null };

async function planBDe(supabase: SupabaseClient, corredor: Corredor, { cliente, casa }: VisitaAgenda): Promise<CasaPlanB | null> {
  const descartes = `${prefijoPropuestas("no", corredor.id)}${cliente.id}:`;
  const [casas, conocidas, descartadas] = await Promise.all([
    todas<FilaCasa>("preparar_visita (casas)", (a, b) =>
      supabase
        .from("propiedades")
        .select("id, codigo, titulo, tipo, operacion, precio, moneda, zona, canton, habitaciones, banos, estado, created_at, portada:fotos->0")
        .eq("corredor_id", corredor.id)
        .eq("estado", "activa")
        .order("id")
        .range(a, b),
    ),
    // A una visita cancelada o a la que no llegó no conoció la casa: esa sí se le puede enseñar.
    supabase.from("citas").select("propiedad_id").eq("corredor_id", corredor.id).eq("contacto_id", cliente.id).in("estado", ["agendada", "confirmada", "realizada"]),
    // «No es para este cliente» y «No, gracias» viven en `alertas`, que solo ve el backend: el prefijo lleva al corredor y al cliente.
    createAdminClient().from("alertas").select("clave").like("clave", `${descartes}%`),
  ]);
  const error = conocidas.error ?? descartadas.error;
  if (error) throw new ErrorDatos("preparar_visita (ya vistas)", error.code, "");
  return elegirPlanB({
    busca: cliente.busca,
    visitada: casa,
    yaVistas: [...(conocidas.data as { propiedad_id: string | null }[]).flatMap((c) => c.propiedad_id ?? []), ...(descartadas.data as { clave: string }[]).map((d) => d.clave.slice(descartes.length))],
    casas: casas.map(({ portada, ...c }) => {
      // En la demo las fotos no son de su carpeta (igual que en la agenda y en sus casas).
      const [foto] = portada ? (corredor.activo === false ? [portada] : fotosPropias([portada], corredor.id)) : [];
      return { ...c, foto: foto ? (foto.mejorada_url ?? foto.url) : null };
    }),
  });
}

/** Con la sesión del corredor. El plan B solo se busca si la visita está por hacerse y se sabe qué busca el cliente. Lanza si la base no contesta. */
export async function leerPreparacion(supabase: SupabaseClient, corredor: Corredor, visita: VisitaAgenda, ahora = new Date()): Promise<Preparacion> {
  const porHacer = activa(visita.estado) && !faltaAnotar(visita, ahora);
  const [ultimo, planB] = await Promise.all([
    visita.chat ? loUltimoQueEscribio(supabase, corredor.id, visita.chat) : null,
    porHacer && !buscaVacia(visita.cliente.busca) ? planBDe(supabase, corredor, visita) : null,
  ]);
  return { ultimo, planB };
}
