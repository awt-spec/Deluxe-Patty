import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Etapa } from "../crm/perfil";
import { ErrorDatos } from "../monitoreo/errores";
import {
  digitosBuscados,
  estadoDe,
  LETRAS_MENSAJE,
  LETRAS_NOMBRE,
  patronDe,
  silencioDe,
  trozoDe,
  vistaDe,
  type ChatEnLista,
  type Trozo,
  type UltimoMensaje,
} from "./bandeja-reglas";
import { uno, type Embebido } from "./chat";
import { cuerpoDe, sePuedeEscribir, sinContestarDe, type FilaMensaje } from "./chat-reglas";
import { paraBuscar } from "./formato-panel";

/** La base entrega hasta 1.000 filas por consulta. */
const MAX_FILAS = 1000;
/** Los códigos van en la dirección de la consulta, y una con cientos no pasa. */
export const enTandas = (ids: string[], de = 100): string[][] => Array.from({ length: Math.ceil(ids.length / de) }, (_, i) => ids.slice(i * de, (i + 1) * de));

/**
 * Los chats con clientes, del más reciente al más viejo, cada uno con su último mensaje de verdad (los borradores no cuentan)
 * en la misma consulta: así ninguno queda sin vista previa por viejo que sea. Con la sesión del corredor (RLS).
 */
export async function bandejaDe(
  supabase: SupabaseClient,
  corredorId: string,
  { limite = 200, cerrados = false, ahora = new Date() }: { limite?: number; cerrados?: boolean; ahora?: Date } = {},
): Promise<ChatEnLista[]> {
  return leerLista(supabase, corredorId, { limite, cerrados, ahora });
}

async function leerLista(
  supabase: SupabaseClient,
  corredorId: string,
  { limite, cerrados, ahora, ids }: { limite: number; cerrados: boolean; ahora: Date; ids?: string[] },
): Promise<ChatEnLista[]> {
  let consulta = supabase
    .from("conversaciones")
    .select(
      `id, estado, control, updated_at, ultimo_mensaje_cliente_at,
       contactos!inner(id, nombre, telefono, etapa, es_corredor, propiedades!contactos_propiedad_interes_fk(titulo, codigo)),
       mensajes(contenido, direccion, autor, tipo, created_at, estado_entrega)`,
    )
    .eq("corredor_id", corredorId)
    .eq("contactos.es_corredor", false)
    .or("estado_borrador.is.null,estado_borrador.in.(aprobado,corregido)", { referencedTable: "mensajes" })
    .order("updated_at", { ascending: false })
    .order("created_at", { referencedTable: "mensajes", ascending: false })
    .limit(1, { referencedTable: "mensajes" })
    // Escribirle al cliente no cambia `updated_at`: se leen más de los pedidos y se cortan ya ordenados por el último mensaje.
    .limit(Math.min(limite + 100, MAX_FILAS));
  if (!cerrados) consulta = consulta.neq("estado", "cerrada");
  if (ids) consulta = consulta.in("id", ids);
  const [chats, borradores] = await Promise.all([
    consulta,
    supabase.from("mensajes").select("conversacion_id").eq("corredor_id", corredorId).eq("estado_borrador", "pendiente"),
  ]);
  const error = chats.error ?? borradores.error;
  if (error) throw new ErrorDatos("leer_bandeja", error.code, "");
  const conBorrador = new Set((borradores.data ?? []).map((b) => b.conversacion_id as string));

  type Casa = NonNullable<ChatEnLista["casa"]>;
  type Fila = {
    id: string;
    estado: string;
    control: string;
    updated_at: string;
    ultimo_mensaje_cliente_at: string | null;
    contactos: Embebido<{ id: string; nombre: string | null; telefono: string; etapa: Etapa; propiedades: Embebido<Casa> }>;
    mensajes: UltimoMensaje[];
  };
  const filas = ((chats.data ?? []) as unknown as Fila[])
    .map((c) => ({ c, ultimo: c.mensajes[0] ?? null, cuando: c.mensajes[0]?.created_at ?? c.updated_at }))
    .sort((a, b) => Date.parse(b.cuando) - Date.parse(a.cuando))
    .slice(0, limite);

  const esperan = await sinContestarPorChat(supabase, corredorId, filas.filter(({ c, ultimo }) => c.estado !== "cerrada" && puedeEsperar(ultimo)).map(({ c }) => c.id));

  return filas.map(({ c, ultimo, cuando }): ChatEnLista => {
    const { propiedades, id, nombre, telefono, etapa } = uno(c.contactos)!;
    const sinContestar = esperan.get(c.id) ?? null;
    return {
      id: c.id,
      contacto: { id, nombre, telefono, etapa },
      estado: estadoDe({ estado: c.estado, control: c.control, conBorrador: conBorrador.has(c.id), ultimo, sinContestar }, ahora),
      ultimo,
      vista: vistaDe(ultimo),
      cuando,
      abierto: sePuedeEscribir(c.ultimo_mensaje_cliente_at, ahora),
      silencio: silencioDe(ultimo, ahora),
      sinContestar,
      casa: uno(propiedades),
    };
  });
}

/** Si lo último lo dijo ella (y le llegó), ya se sabe que el cliente no espera: solo se miran más atrás los demás. */
export const puedeEsperar = (ultimo: Pick<UltimoMensaje, "direccion" | "tipo" | "estado_entrega"> | null): boolean =>
  !!ultimo && (ultimo.direccion === "entrante" || ultimo.tipo === "plantilla" || ultimo.estado_entrega === "fallido");

/**
 * Cuántos mensajes del cliente siguen sin contestar en cada chat y desde cuándo. Los que no esperan nada, o solo se despidieron, no
 * vienen (`sinContestarDe`).
 */
export async function sinContestarPorChat(
  supabase: SupabaseClient,
  corredorId: string,
  ids: string[],
): Promise<Map<string, NonNullable<ChatEnLista["sinContestar"]>>> {
  const leidas = await Promise.all(
    enTandas(ids).map((tanda) =>
      supabase
        .from("conversaciones")
        .select(
          "id, corredores(nombre, nombre_asistente), contactos!inner(actividades(tipo, autor, created_at)), mensajes(direccion, tipo, contenido, estado_borrador, estado_entrega, created_at)",
        )
        .eq("corredor_id", corredorId)
        .in("id", tanda)
        .order("created_at", { referencedTable: "mensajes", ascending: false })
        .limit(30, { referencedTable: "mensajes" })
        // Lo que anota al llamarlo o escribirle por fuera (`fueAtendido`).
        .eq("contactos.actividades.autor", "corredor")
        .in("contactos.actividades.tipo", ["llamada", "mensaje", "otro"])
        .order("created_at", { referencedTable: "contactos.actividades", ascending: false })
        .limit(1, { referencedTable: "contactos.actividades" }),
    ),
  );
  type Fila = {
    id: string;
    corredores: Embebido<{ nombre: string | null; nombre_asistente: string | null }>;
    contactos: Embebido<{ actividades: { created_at: string }[] }>;
    mensajes: Pick<Required<FilaMensaje>, "direccion" | "tipo" | "contenido" | "estado_borrador" | "estado_entrega" | "created_at">[];
  };
  const esperan = new Map<string, NonNullable<ChatEnLista["sinContestar"]>>();
  for (const { data, error } of leidas) {
    if (error) throw new ErrorDatos("leer_sin_contestar", error.code, "");
    for (const c of (data ?? []) as unknown as Fila[]) {
      const ella = uno(c.corredores);
      const espera = sinContestarDe(c.mensajes, uno(c.contactos)?.actividades[0]?.created_at ?? null, [ella?.nombre, ella?.nombre_asistente]);
      if (espera) esperan.set(c.id, espera);
    }
  }
  return esperan;
}

export interface Encontrado {
  en: "nombre" | "telefono" | "casa" | "mensaje";
  /** Lo encontrado con lo de alrededor; en "mensaje", lo que se dijo. null por teléfono. */
  trozo: Trozo | null;
  /** Solo en "mensaje": cuándo se dijo y cuál es, para llegar a él en el chat. */
  cuando: string | null;
  mensaje: string | null;
}
export type ChatEncontrado = ChatEnLista & { encontrado: Encontrado };

/** Entre comillas dentro de un `or(...)`: ahí las comas y los paréntesis separan. */
const citado = (v: string) => `"${v.replace(/[\\"]/g, "\\$&")}"`;
/** Tope de cada búsqueda: con una palabra muy común, los de movimiento más reciente. */
const CANDIDATOS = 100;

/**
 * Busca en todos los chats, también en los archivados: por nombre (desde 2 letras), teléfono (con o sin formato), la casa que le interesa
 * y lo que se dijo (desde 3 letras). Primero los que se encuentran por quién es y después por lo que se dijo, lo más reciente arriba.
 */
export async function buscarChats(
  supabase: SupabaseClient,
  corredorId: string,
  busqueda: string,
  { limite = 20, ahora = new Date() }: { limite?: number; ahora?: Date } = {},
): Promise<{ chats: ChatEncontrado[]; hayMas: boolean }> {
  const q = paraBuscar(busqueda.slice(0, 80));
  if (q.length < LETRAS_NOMBRE) return { chats: [], hayMas: false };
  const patrones = q.split(" ").map(patronDe);
  const digitos = digitosBuscados(q);
  const de = (columnas: string) =>
    supabase
      .from("conversaciones")
      .select(`id, updated_at, ${columnas}`)
      .eq("corredor_id", corredorId)
      .eq("contactos.es_corredor", false)
      .order("updated_at", { ascending: false })
      .limit(CANDIDATOS);

  let porNombre = de("contactos!inner(nombre, es_corredor)");
  let porCasa = de("contactos!inner(es_corredor, propiedades!contactos_propiedad_interes_fk!inner(titulo, codigo))");
  let porMensaje = de("contactos!inner(es_corredor), mensajes!inner(id, contenido, tipo, direccion, created_at)")
    .or("estado_borrador.is.null,estado_borrador.in.(aprobado,corregido)", { referencedTable: "mensajes" })
    .order("created_at", { referencedTable: "mensajes", ascending: false })
    // Más de uno porque la palabra puede estar solo en la dirección de una foto.
    .limit(8, { referencedTable: "mensajes" });
  for (const p of patrones) {
    porNombre = porNombre.filter("contactos.nombre", "imatch", p);
    porCasa = porCasa.or(`titulo.imatch.${citado(p)},codigo.imatch.${citado(p)}`, { referencedTable: "contactos.propiedades" });
    porMensaje = porMensaje.filter("mensajes.contenido", "imatch", p);
  }
  const nada = Promise.resolve({ data: [], error: null });
  const [nombres, telefonos, casas, mensajes] = await Promise.all([
    porNombre,
    digitos ? de("contactos!inner(es_corredor, telefono)").ilike("contactos.telefono", `%${digitos}%`) : nada,
    porCasa,
    q.length >= LETRAS_MENSAJE ? porMensaje : nada,
  ]);
  const error = [nombres, telefonos, casas, mensajes].find((r) => r.error)?.error;
  if (error) throw new ErrorDatos("buscar_chats", error.code, "");

  const hallados = new Map<string, Encontrado>();
  const anotar = (id: string, e: Encontrado) => void (hallados.has(id) || hallados.set(id, e));
  type Chat<C, M = never> = { id: string; contactos: Embebido<C>; mensajes: M[] };
  for (const c of (nombres.data ?? []) as unknown as Chat<{ nombre: string | null }>[]) {
    const trozo = trozoDe(uno(c.contactos)?.nombre ?? "", q);
    if (trozo) anotar(c.id, { en: "nombre", trozo, cuando: null, mensaje: null });
  }
  for (const c of (telefonos.data ?? []) as unknown as Chat<unknown>[]) anotar(c.id, { en: "telefono", trozo: null, cuando: null, mensaje: null });
  for (const c of (casas.data ?? []) as unknown as Chat<{ propiedades: Embebido<{ titulo: string; codigo: string }> }>[]) {
    const casa = uno(uno(c.contactos)?.propiedades ?? null);
    const trozo = casa && (trozoDe(casa.titulo, q) ?? trozoDe(casa.codigo, q));
    if (trozo) anotar(c.id, { en: "casa", trozo, cuando: null, mensaje: null });
  }
  const dichos = ((mensajes.data ?? []) as unknown as Chat<unknown, UltimoMensaje & { id: string }>[])
    .flatMap((c) => {
      for (const m of c.mensajes) {
        const cuerpo = cuerpoDe(m);
        // Solo lo que se lee en la burbuja: la dirección de una foto no es algo que se dijo.
        const visible = "texto" in cuerpo ? cuerpo.texto : "pie" in cuerpo ? [cuerpo.pie, cuerpo.nombre, cuerpo.visto].filter(Boolean).join(" ") : "";
        const trozo = visible ? trozoDe(visible, q) : null;
        if (trozo) return [{ id: c.id, e: { en: "mensaje", trozo, cuando: m.created_at, mensaje: m.id } satisfies Encontrado }];
      }
      return [];
    })
    .sort((a, b) => Date.parse(b.e.cuando) - Date.parse(a.e.cuando));
  for (const d of dichos) anotar(d.id, d.e);

  const ids = [...hallados.keys()].slice(0, limite);
  if (ids.length === 0) return { chats: [], hayMas: false };
  const chats = new Map((await leerLista(supabase, corredorId, { limite, cerrados: true, ahora, ids })).map((c) => [c.id, c]));
  return { chats: ids.flatMap((id) => (chats.has(id) ? [{ ...chats.get(id)!, encontrado: hallados.get(id)! }] : [])), hayMas: hallados.size > limite };
}
