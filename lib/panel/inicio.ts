import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { limitesDia } from "../agenda/tiempo";
import { horasDeSalida } from "../asistente/plan";
import type { Corredor } from "../datos/tipos";
import { createAdminClient } from "../supabase/admin";
import { atencionDe } from "./atencion";
import { bandejaDe } from "./bandeja";
import { carteraDe } from "./cartera";
import { cifrasInicio, repartirVisitas, trabajoDeSemana } from "./inicio-reglas";
import { propuestasDe } from "./propuestas";
import { datosPuesta, estadoPuesta } from "./puesta";

const DIA = 24 * 60 * 60_000;
const uno = <T,>(v: T | T[] | null): T | null => (Array.isArray(v) ? (v[0] ?? null) : v);

export interface VisitaInicio {
  id: string;
  inicio: string;
  fin: string;
  estado: string;
  cliente: { nombre: string | null; telefono: string } | null;
  casa: { titulo: string; zona: string | null; canton: string | null } | null;
  /** "Sal de Lindora a las 7:10 a. m. (35 min)"; null si no se sabe de dónde o a dónde, o si ya pasó. */
  salida: string | null;
}

/** Todo lo del Inicio en una tanda de consultas, con la sesión del corredor (RLS). */
export async function datosInicio(supabase: SupabaseClient, corredor: Corredor, ahora = new Date()) {
  const zona = corredor.zona_horaria || "America/Costa_Rica";
  const semana = new Date(ahora.getTime() - 7 * DIA).toISOString();
  const [avisos, cartera, chats, propuestas, puesta, citas, mensajes, creadas] = await Promise.all([
    atencionDe(supabase, corredor),
    carteraDe(supabase, corredor),
    bandejaDe(supabase, corredor.id, { limite: 5, ahora }),
    propuestasDe(supabase, createAdminClient(), corredor.id, ahora),
    datosPuesta(supabase, corredor).then(estadoPuesta),
    // De hoy a siete días: las de hoy se quedan a la vista aunque ya se hayan hecho.
    supabase
      .from("citas")
      .select("id, inicio, fin, estado, contactos(nombre, telefono), propiedades(titulo, zona, canton)")
      .eq("corredor_id", corredor.id)
      .in("estado", ["agendada", "confirmada", "realizada"])
      .gte("inicio", limitesDia(ahora, zona).desde.toISOString())
      .lt("inicio", new Date(ahora.getTime() + 8 * DIA).toISOString())
      .order("inicio")
      .limit(40),
    supabase
      .from("mensajes")
      // Solo lo que le contestó a clientes y salió: lo que le escribe al propio corredor (el plan, los avisos) también se guarda.
      .select("created_at, conversaciones!inner(contactos!inner(es_corredor))")
      .eq("corredor_id", corredor.id)
      .eq("conversaciones.contactos.es_corredor", false)
      .eq("autor", "asistente")
      .eq("direccion", "saliente")
      .or("estado_borrador.is.null,estado_borrador.in.(aprobado,corregido)")
      .or("estado_entrega.is.null,estado_entrega.neq.fallido")
      .gte("created_at", semana)
      .order("created_at", { ascending: false })
      .limit(1000),
    // Las que salieron de un chat: las que agenda el corredor a mano no son trabajo de la asistente.
    supabase.from("citas").select("created_at").eq("corredor_id", corredor.id).not("conversacion_id", "is", null).gte("created_at", semana).limit(200),
  ]);
  const fallo = citas.error ?? mensajes.error ?? creadas.error;
  if (fallo) throw fallo;

  const visitas = (citas.data ?? []).map((c) => ({
    id: c.id as string,
    inicio: c.inicio as string,
    fin: c.fin as string,
    estado: c.estado as string,
    cliente: uno(c.contactos as unknown as VisitaInicio["cliente"] | VisitaInicio["cliente"][]),
    casa: uno(c.propiedades as unknown as VisitaInicio["casa"] | VisitaInicio["casa"][]),
  }));
  const partes = repartirVisitas(visitas, ahora, zona);
  const salidas = horasDeSalida(
    partes.hoy.map((v) => ({ inicio: new Date(v.inicio), fin: new Date(v.fin), zona: v.casa?.zona ?? v.casa?.canton ?? null })),
    corredor.zona_base,
    zona,
  );
  return {
    zona,
    avisos,
    chats,
    propuestas,
    puesta,
    clientes: cartera.clientes,
    cifras: cifrasInicio(cartera.clientes, cartera.visitas, ahora, zona),
    hoy: partes.hoy.map((v, i): VisitaInicio => ({ ...v, salida: v.estado !== "realizada" && Date.parse(v.inicio) > ahora.getTime() ? (salidas[i] ?? null) : null })),
    manana: partes.manana,
    despues: partes.despues,
    trabajo: trabajoDeSemana(
      {
        mensajes: (mensajes.data ?? []).map((m) => m.created_at as string),
        citasCreadas: (creadas.data ?? []).map((c) => c.created_at as string),
        clientes: cartera.clientes,
      },
      ahora,
      zona,
    ),
  };
}
