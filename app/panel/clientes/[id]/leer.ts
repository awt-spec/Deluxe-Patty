import "server-only";
import { cache } from "react";
import type { Cliente, FilaVisita, Paso } from "@/lib/crm/cartera";
import { posiblesRepetidos, type Repetido } from "@/lib/crm/lista-clientes";
import { prefijoPropuestas } from "@/lib/crm/propuestas";
import { todas } from "@/lib/datos/todas";
import type { Corredor, Foto } from "@/lib/datos/tipos";
import { fotosPropias } from "@/lib/fotos/origen";
import { ErrorDatos, errorSeguro } from "@/lib/monitoreo/errores";
import { reportarFalla } from "@/lib/monitoreo/fallas";
import { estadoDe, type UltimoMensaje } from "@/lib/panel/bandeja-reglas";
import { carteraDe } from "@/lib/panel/cartera";
import { delSitioWeb } from "@/lib/panel/del-sitio";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { createAdminClient } from "@/lib/supabase/admin";
import { esId } from "../guardar";
import type { CasaCompleta, FilaActividad, FilaChat, FilaCorreo } from "./reglas/filas";

// Todo lo que enseña la ficha de un cliente, en una sola tanda de consultas y con la sesión de la corredora (RLS). Lo calculado
// (qué toca, qué tan en serio va, cuánto se gana) sale de la cartera, igual que en Inicio y en la lista.

/** Con esto alcanza para contar su historia; de lo más viejo se encarga su chat. */
const RENGLONES = 300;
const MENSAJES = 80;

export interface Leido {
  corredor: Corredor;
  cliente: Cliente;
  /** Todos: de aquí sale quién más quiere la misma casa. */
  clientes: Cliente[];
  visitas: FilaVisita[];
  casas: CasaCompleta[];
  email: string | null;
  notas: string | null;
  anuncio: { id: string; titulo: string | null; casa: string | null } | null;
  /** Llegó por el sitio web. */
  delSitio: boolean;
  /** De lo más nuevo a lo más viejo. */
  actividades: FilaActividad[];
  correos: FilaCorreo[];
  chats: FilaChat[];
  /** Cuándo escribió por última vez. */
  escribio: string | null;
  /** Lo que su chat espera, también si ya cerró o se perdió. */
  espera: Extract<Paso, { tipo: "contestar" }> | null;
  /** Quien puede ser la misma persona. */
  repetido: (Repetido & { otro: Cliente }) | null;
  marcas: { propuestas: Map<string, string>; descartadas: Set<string> };
}

type Contacto = { email: string | null; notas: string | null; anuncios_e24: { id: string; titulo: string | null; propiedad_id: string | null } | null };
type DetalleCasa = Omit<CasaCompleta, "foto" | "titulo" | "codigo" | "zona" | "precio" | "moneda" | "operacion" | "estado"> & { portada: Foto | null };
type Chat = {
  id: string;
  estado: string;
  control: string;
  resumen: string | null;
  ultimo_mensaje_cliente_at: string | null;
  /** Lo que se dijeron, del más nuevo al más viejo. */
  hilo: UltimoMensaje[] | null;
  pendientes: { id: string }[] | null;
};

/** null si no existe, si es de otro corredor o si es la fila del propio corredor. Lanza si la base no contesta. */
export const leerFicha = cache(async (id: string): Promise<Leido | null> => {
  if (!esId(id)) return null;
  const { supabase, corredor } = await sesionConCorredor();
  const una = async <T>(que: string, consulta: PromiseLike<{ data: unknown; error: { code: string } | null }>): Promise<T> => {
    const { data, error } = await consulta;
    if (error) throw new ErrorDatos(`ficha del cliente (${que})`, error.code, "");
    return data as T;
  };

  const [cartera, contacto, actividades, correos, chats, detalles, conCorreo, marcas, delSitio] = await Promise.all([
    carteraDe(supabase, corredor),
    una<Contacto | null>("datos", supabase.from("contactos").select("email, notas, anuncios_e24(id, titulo, propiedad_id)").eq("corredor_id", corredor.id).eq("id", id).maybeSingle()),
    una<FilaActividad[]>(
      "historia",
      supabase.from("actividades").select("id, tipo, texto, autor, created_at").eq("corredor_id", corredor.id).eq("contacto_id", id).order("created_at", { ascending: false }).order("id").limit(RENGLONES),
    ),
    una<FilaCorreo[]>(
      "correos",
      supabase.from("correos_procesados").select("gmail_id, asunto, resumen, created_at").eq("corredor_id", corredor.id).eq("contacto_id", id).order("created_at", { ascending: false }).limit(30),
    ),
    una<Chat[]>(
      "chats",
      supabase
        .from("conversaciones")
        // Las dos salen de la misma tabla: cada una con su alias, o el orden y el filtro le caen a la otra.
        .select("id, estado, control, resumen, ultimo_mensaje_cliente_at, hilo:mensajes(direccion, autor, tipo, contenido, estado_entrega, created_at), pendientes:mensajes(id)")
        .eq("corredor_id", corredor.id)
        .eq("contacto_id", id)
        // Lo que espera el visto bueno, o no se mandó, no es algo que se dijeron.
        .or("estado_borrador.is.null,estado_borrador.in.(aprobado,corregido)", { referencedTable: "hilo" })
        .order("created_at", { referencedTable: "hilo", ascending: false })
        .limit(MENSAJES, { referencedTable: "hilo" })
        .eq("pendientes.estado_borrador", "pendiente")
        .limit(1, { referencedTable: "pendientes" })
        .order("updated_at", { ascending: false })
        .limit(5),
    ),
    // De las casas, lo que la cartera no trae. De sus fotos, solo la primera: siempre se guardan en su orden.
    todas<DetalleCasa>("ficha del cliente (casas)", (desde, hasta) =>
      supabase
        .from("propiedades")
        .select("id, tipo, canton, habitaciones, banos, m2_construccion, m2_terreno, created_at, portada:fotos->0")
        .eq("corredor_id", corredor.id)
        .order("id")
        .range(desde, hasta),
    ),
    todas<{ id: string; email: string | null }>("ficha del cliente (repetidos)", (desde, hasta) =>
      supabase.from("contactos").select("id, email").eq("corredor_id", corredor.id).eq("es_corredor", false).not("email", "is", null).order("id").range(desde, hasta),
    ),
    leerMarcas(corredor.id, id),
    delSitioWeb(supabase, corredor.id, id),
  ]);

  const cliente = cartera.clientes.find((c) => c.id === id);
  if (!cliente || !contacto) return null;

  const detalle = new Map(detalles.map(({ portada, ...d }) => [d.id, { ...d, foto: fotoDe(portada, corredor) }]));
  const pares = posiblesRepetidos(cartera.clientes, new Map(conCorreo.map((c) => [c.id, { email: c.email }])));
  const par = pares.find((p) => p.a === id || p.b === id);
  const otro = par && cartera.clientes.find((c) => c.id === (par.a === id ? par.b : par.a));
  const anuncio = contacto.anuncios_e24;
  return {
    corredor,
    cliente,
    clientes: cartera.clientes,
    visitas: cartera.visitas,
    casas: [...cartera.casas.values()].flatMap((c) => {
      const d = detalle.get(c.id);
      return d ? [{ ...c, ...d }] : [];
    }),
    email: contacto.email?.trim() || null,
    notas: contacto.notas?.trim() || null,
    anuncio: anuncio && { id: anuncio.id, titulo: anuncio.titulo, casa: anuncio.propiedad_id },
    delSitio: delSitio.has(id),
    actividades,
    correos,
    chats: chats.map((c) => ({ id: c.id, resumen: c.resumen, mensajes: c.hilo ?? [] })),
    escribio: chats.reduce<string | null>((u, c) => (c.ultimo_mensaje_cliente_at && (!u || Date.parse(c.ultimo_mensaje_cliente_at) > Date.parse(u)) ? c.ultimo_mensaje_cliente_at : u), null),
    espera: loQueEspera(cliente, chats, new Date()),
    repetido: par && otro ? { ...par, otro } : null,
    marcas,
  };
});

/** En la demo las fotos no son de su carpeta (igual que en la agenda y en sus casas). */
function fotoDe(portada: Foto | null, corredor: Corredor): string | null {
  const [foto] = portada ? (corredor.activo === false ? [portada] : fotosPropias([portada], corredor.id)) : [];
  return foto ? (foto.mejorada_url ?? foto.url) : null;
}

/** A los que ya cerraron o se perdieron la cartera no les pone un próximo paso; pero si escriben, también hay que contestarles. */
function loQueEspera(cliente: Cliente, chats: Chat[], ahora: Date): Leido["espera"] {
  if (cliente.paso?.tipo === "contestar") return cliente.paso;
  if (cliente.activo) return null;
  for (const c of chats) {
    const ultimo = c.hilo?.[0] ?? null;
    const que = estadoDe({ estado: c.estado, control: c.control, conBorrador: !!c.pendientes?.length, ultimo, escribio: c.ultimo_mensaje_cliente_at }, ahora);
    if (que === "hablar" || que === "respuesta" || que === "sin_contestar") return { tipo: "contestar", que, desde: c.ultimo_mensaje_cliente_at ?? ultimo?.created_at ?? ahora.toISOString() };
  }
  return null;
}

/** Las casas que ya se le propusieron y las que no son para él. Viven en `alertas`, que solo ve el backend: el prefijo lleva al corredor y al cliente. */
async function leerMarcas(corredorId: string, clienteId: string): Promise<Leido["marcas"]> {
  const [enviadas, descartes] = (["enviada", "no"] as const).map((m) => `${prefijoPropuestas(m, corredorId)}${clienteId}:`) as [string, string];
  const { data, error } = await createAdminClient().from("alertas").select("clave, enviada_at").or(`clave.like."${enviadas}%",clave.like."${descartes}%"`);
  // Sin ellas la ficha sigue: solo no se sabe cuáles ya se le mandaron.
  if (error) reportarFalla("error_propuestas", { corredorId, error: errorSeguro(new ErrorDatos("leer_marcas_del_cliente", error.code, "")) });
  const filas = (data ?? []) as { clave: string; enviada_at: string }[];
  return {
    propuestas: new Map(filas.filter((f) => f.clave.startsWith(enviadas)).map((f) => [f.clave.slice(enviadas.length), f.enviada_at])),
    descartadas: new Set(filas.filter((f) => f.clave.startsWith(descartes)).map((f) => f.clave.slice(descartes.length))),
  };
}
