import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Etapa } from "../crm/perfil";
import type { AccionPendiente, Corredor } from "../datos/tipos";
import { ErrorDatos } from "../monitoreo/errores";
import { enTandas, sinContestarPorChat } from "./bandeja";
import { esCodigo, leerChats, uno, type Chat } from "./chat";
import { cuerpoDe, resumenCuerpo, sePuedeEscribir } from "./chat-reglas";

// Lo que espera a la corredora: respuestas de la asistente por aprobar y clientes que pidieron hablar con ella. Un cliente, una vez.
// La cola (`pendientesDe`) la lee el menú en cada carga y por eso es liviana; las tarjetas de Revisar (`porRevisar`) traen lo que hace
// falta para decidir. Se lee con la sesión de la corredora (RLS).

export type Contacto = { id: string; nombre: string | null; telefono: string };

export type Pendiente =
  | {
      tipo: "respuesta";
      mensajeId: string;
      conversacionId: string;
      contacto: Contacto;
      propuesta: string;
      accion: AccionPendiente | null;
      dijo: string | null;
      /** El cliente escribió hace menos de 24 horas: WhatsApp deja contestarle desde aquí. */
      abierta: boolean;
    }
  | { tipo: "hablar"; conversacionId: string; contacto: Contacto; dijo: string | null };

/** `desde`: cuándo escribió lo primero que sigue sin respuesta. */
export type EnCola = Pendiente & { desde: string };

/**
 * En el orden en que conviene atenderlos: quien quiere hablar y tiene plata en juego, los demás que quieren hablar, las respuestas que
 * agendan, mueven o cancelan una visita y el resto; en cada grupo, quien lleva más tiempo esperando. Con varias respuestas sin mandar en
 * un chat cuenta la última, y si además pidió hablar, eso es lo que hay que atender.
 */
export async function pendientesDe(supabase: SupabaseClient, corredorId: string, ahora = new Date()): Promise<EnCola[]> {
  const [borradores, escaladas] = await Promise.all([
    supabase
      .from("mensajes")
      .select("id, conversacion_id, contenido, accion, created_at")
      .eq("corredor_id", corredorId)
      .eq("estado_borrador", "pendiente")
      .order("created_at", { ascending: false }),
    supabase.from("conversaciones").select("id").eq("corredor_id", corredorId).eq("estado", "escalada"),
  ]);
  const error = borradores.error ?? escaladas.error;
  if (error) throw new ErrorDatos("leer_pendientes", error.code, "");

  type Borrador = { id: string; conversacion_id: string; contenido: string | null; accion: AccionPendiente | null; created_at: string };
  const propuestas = new Map<string, Borrador>();
  for (const b of (borradores.data ?? []) as Borrador[]) if (!propuestas.has(b.conversacion_id)) propuestas.set(b.conversacion_id, b);
  const ids = [...new Set([...propuestas.keys(), ...(escaladas.data ?? []).map((c) => c.id as string)])];
  if (ids.length === 0) return [];

  const [esperan, ...chats] = await Promise.all([
    sinContestarPorChat(supabase, corredorId, ids),
    ...enTandas(ids).map((tanda) =>
      supabase
        .from("conversaciones")
        .select("id, estado, updated_at, ultimo_mensaje_cliente_at, contactos!inner(id, nombre, telefono, etapa, oferta_monto, es_corredor), mensajes(direccion, tipo, contenido)")
        .eq("corredor_id", corredorId)
        .in("id", tanda)
        .neq("estado", "cerrada")
        .eq("contactos.es_corredor", false)
        .eq("mensajes.direccion", "entrante")
        .order("created_at", { referencedTable: "mensajes", ascending: false })
        .limit(1, { referencedTable: "mensajes" }),
    ),
  ]);

  type Cliente = Contacto & { etapa: Etapa; oferta_monto: number | string | null };
  type Fila = {
    id: string;
    estado: string;
    updated_at: string;
    ultimo_mensaje_cliente_at: string | null;
    contactos: Cliente | Cliente[];
    mensajes: { direccion: "entrante"; tipo: string; contenido: string | null }[];
  };
  return chats
    .flatMap(({ data, error: fallo }) => {
      if (fallo) throw new ErrorDatos("leer_pendientes", fallo.code, "");
      return (data ?? []) as unknown as Fila[];
    })
    .map((c) => {
      const { id, nombre, telefono, etapa, oferta_monto } = uno(c.contactos)!;
      const b = propuestas.get(c.id);
      const cuerpo = c.mensajes[0] && cuerpoDe(c.mensajes[0]);
      const comun = {
        conversacionId: c.id,
        contacto: { id, nombre, telefono },
        dijo: !cuerpo ? null : cuerpo.tipo === "texto" ? cuerpo.texto : resumenCuerpo(cuerpo),
        desde: esperan.get(c.id)?.desde ?? b?.created_at ?? c.ultimo_mensaje_cliente_at ?? c.updated_at,
      };
      const enJuego = etapa === "negociando" || (Number(oferta_monto) > 0 && etapa !== "cerrado" && etapa !== "perdido");
      const p: EnCola =
        c.estado === "escalada" || !b
          ? { tipo: "hablar", ...comun }
          : { tipo: "respuesta", mensajeId: b.id, propuesta: b.contenido ?? "", accion: b.accion, abierta: sePuedeEscribir(c.ultimo_mensaje_cliente_at, ahora), ...comun };
      return { p, grupo: p.tipo === "hablar" ? (enJuego ? 0 : 1) : p.accion ? 2 : 3 };
    })
    .sort((a, b) => a.grupo - b.grupo || Date.parse(a.p.desde) - Date.parse(b.p.desde))
    .map(({ p }) => p);
}

/** Lo que se muestra de cada chat para decidir sin abrirlo. */
const MENSAJES_TARJETA = 6;
/** De sobra para una sentada: al resolverlas entran las que siguen. */
const MAX_TARJETAS = 60;

export interface Tarjeta extends Chat {
  /** "hablar": pidió hablar con la corredora (si la asistente le dejó un «ya le aviso», viene en `propuesta`). */
  tipo: "hablar" | "respuesta";
  desde: string;
  dijo: string | null;
}

export interface PorRevisar {
  /** En el orden de `pendientesDe`. */
  tarjetas: Tarjeta[];
  /** Cuántos esperan en total. */
  total: number;
  /** La que se abre: la de `chat` si espera algo; si no, la primera. */
  elegida: string | null;
  /** Se pidió abrir a esta persona (`chat`) y ya no espera nada: para decirlo en vez de abrir otra sin explicar. */
  yaNoEspera: Contacto | null;
}

/** Las tarjetas de Revisar. `chat`: a quién abrir (`?chat=<conversación>`). */
export async function porRevisar(supabase: SupabaseClient, corredor: Corredor, { chat, ahora = new Date() }: { chat?: string | null; ahora?: Date } = {}): Promise<PorRevisar> {
  const cola = await pendientesDe(supabase, corredor.id, ahora);
  const pedida = esCodigo(chat) ? chat : null;
  const visibles = cola.filter((p, i) => i < MAX_TARJETAS || p.conversacionId === pedida);
  const ids = visibles.map((p) => p.conversacionId);
  const fuera = pedida && !ids.includes(pedida) ? pedida : null;
  const leidos = await leerChats(supabase, corredor, fuera ? [...ids, fuera] : ids, { mensajes: MENSAJES_TARJETA, historia: 12, ahora });
  const chats = new Map(leidos.map((c) => [c.id, c]));

  const tarjetas = visibles.flatMap((p): Tarjeta[] => {
    const c = chats.get(p.conversacionId);
    // Entre una lectura y otra se pudo aprobar o descartar: esa ya no va.
    return c && (p.tipo === "hablar" || c.propuesta) ? [{ ...c, tipo: p.tipo, desde: p.desde, dijo: p.dijo }] : [];
  });
  const suelto = fuera ? chats.get(fuera)?.cliente : undefined;
  return {
    tarjetas,
    total: cola.length,
    elegida: tarjetas.find((x) => x.id === pedida)?.id ?? tarjetas[0]?.id ?? null,
    yaNoEspera: suelto && fuera ? { id: fuera, nombre: suelto.nombre, telefono: suelto.telefono } : null,
  };
}
