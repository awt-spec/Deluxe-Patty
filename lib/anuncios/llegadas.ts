import type { SupabaseClient } from "@supabase/supabase-js";
import { todas } from "../datos/todas";
import { extraerReferencia } from "./atribucion";

// Qué clientes escribieron por cada anuncio. En la base queda el primero que trajo a cada quien (`contactos.anuncio_id`); si después
// escribe por otro, o ya era cliente de antes, lo dice la referencia de su mensaje.

/** Un mensaje de un cliente con la referencia de un anuncio. */
export interface LlegadaPorEnlace {
  contacto_id: string;
  referencia: string;
  created_at: string;
}

/** Los mensajes con referencia que entraron desde `desde`. Del texto solo sale la referencia. */
export async function llegadasPorEnlace(db: SupabaseClient, corredorId: string, desde: Date): Promise<LlegadaPorEnlace[]> {
  const mensajes = await todas<{ contenido: string | null; created_at: string; conversaciones: { contacto_id: string } }>("llegadasPorEnlace", (a, b) =>
    db
      .from("mensajes")
      .select("id, contenido, created_at, conversaciones!inner(contacto_id)")
      .eq("corredor_id", corredorId)
      .eq("direccion", "entrante")
      .ilike("contenido", "%ref%")
      .gte("created_at", desde.toISOString())
      .order("id")
      .range(a, b),
  );
  return mensajes.flatMap(({ contenido, created_at, conversaciones }) => {
    const referencia = extraerReferencia(contenido ?? "");
    return referencia ? [{ contacto_id: conversaciones.contacto_id, referencia, created_at }] : [];
  });
}

export interface Escribieron {
  todos: Set<string>;
  /** Desde `desde`. */
  ultimos: Set<string>;
}

/** Por anuncio, los clientes que escribieron. Cada persona cuenta una vez en cada uno; quien no está en `clientes`, no cuenta. */
export function quienEscribio(
  anuncios: { id: string; referencia: string }[],
  clientes: { id: string; anuncio_id: string | null; created_at: string }[],
  llegadas: LlegadaPorEnlace[],
  desde: Date,
): Map<string, Escribieron> {
  const r = new Map(anuncios.map((a) => [a.id, { todos: new Set<string>(), ultimos: new Set<string>() }]));
  const anotar = (anuncioId: string | null | undefined, cliente: string, cuando: string) => {
    const suyos = r.get(anuncioId ?? "");
    suyos?.todos.add(cliente);
    if (Date.parse(cuando) >= desde.getTime()) suyos?.ultimos.add(cliente);
  };
  const conocidos = new Set(clientes.map((c) => c.id));
  const porReferencia = new Map(anuncios.map((a) => [a.referencia, a.id]));
  for (const c of clientes) anotar(c.anuncio_id, c.id, c.created_at);
  for (const l of llegadas) if (conocidos.has(l.contacto_id)) anotar(porReferencia.get(l.referencia), l.contacto_id, l.created_at);
  return r;
}
