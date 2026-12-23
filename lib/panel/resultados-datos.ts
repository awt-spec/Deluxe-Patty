import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { armarResultados, type Tipo } from "../crm/resultados";
import type { Corredor } from "../datos/tipos";
import { todas } from "../datos/todas";
import { enTandas } from "./bandeja";
import { carteraDe } from "./cartera";
import type { Periodo, Tramo } from "./periodos";
import { cuentasDeLaAsistente, delTipo, listasDeResultados, loMasViejo, porAnuncio, type Base, type CuentasAsistente, type FilaDeAnuncio, type ListaDe, type MensajeCorto, type OrigenAnuncio } from "./resultados-reglas";

// Lo que lee "Resultados", con la sesión del corredor (RLS). Clientes, casas y visitas salen de la misma cartera que Inicio y Clientes:
// por eso los números son los mismos. Aquí solo se suma lo que esa cartera no trae.

export interface DatosResultados {
  base: Base;
  /** Quiénes forman cada cifra. */
  listas: ListaDe[];
  /** La fila de Encuentra24, anuncio por anuncio. */
  anuncios: OrigenAnuncio[];
}

export async function resultadosDe(supabase: SupabaseClient, corredor: Corredor, { periodo, tipo, ahora }: { periodo: Periodo; tipo: Tipo; ahora: Date }): Promise<DatosResultados> {
  const zona = corredor.zona_horaria;
  const [cartera, ofertas, pidieron, escribieron, conAnuncio, anuncios] = await Promise.all([
    // Sin `ahora`: así es la misma lectura que la del menú y la de las casas, y no se hace dos veces.
    carteraDe(supabase, corredor),
    // Quien ofreció cuenta como que negoció, aunque su oferta ya no esté anotada en la ficha.
    todas<{ contacto_id: string }>("resultados_ofertas", (desde, hasta) =>
      supabase.from("actividades").select("contacto_id").eq("corredor_id", corredor.id).eq("tipo", "oferta").order("id").range(desde, hasta),
    ),
    // La base no guarda «vino del sitio web»: lo dicen la visita que pidió ahí (lib/sitio/publico.ts) y el mensaje que arma el
    // botón de WhatsApp de cada casa del sitio.
    todas<{ contacto_id: string }>("resultados_sitio_visitas", (desde, hasta) =>
      supabase.from("actividades").select("contacto_id").eq("corredor_id", corredor.id).ilike("texto", "Pidió la visita desde el sitio web%").order("id").range(desde, hasta),
    ),
    todas<{ conversaciones: { contacto_id: string } }>("resultados_sitio_mensajes", (desde, hasta) =>
      supabase.from("mensajes").select("conversaciones!inner(contacto_id)").eq("corredor_id", corredor.id).eq("direccion", "entrante").ilike("contenido", "%que vi en su sitio web%").order("id").range(desde, hasta),
    ),
    todas<{ id: string; anuncio_id: string }>("resultados_por_anuncio", (desde, hasta) =>
      supabase.from("contactos").select("id, anuncio_id").eq("corredor_id", corredor.id).not("anuncio_id", "is", null).order("id").range(desde, hasta),
    ),
    todas<FilaDeAnuncio>("resultados_anuncios", (desde, hasta) =>
      supabase.from("anuncios_e24").select("id, titulo, referencia, propiedad_id").eq("corredor_id", corredor.id).order("id").range(desde, hasta),
    ),
  ]);

  // Encuentra24 manda: ese origen lo pone el enlace del anuncio y es seguro.
  const delSitio = new Set([...pidieron.map((a) => a.contacto_id), ...escribieron.map((m) => m.conversaciones.contacto_id)]);
  const clientes = cartera.clientes.map((c) => (c.origen !== "anuncio" && delSitio.has(c.id) ? { ...c, origen: "sitio" } : c));

  const r = armarResultados({ clientes, casas: cartera.casas, visitas: cartera.visitas, ofertas, periodo, tipo, ahora, zona });
  const base: Base = { r, clientes, casas: cartera.casas, visitas: cartera.visitas, tipo, ahora, zona, primero: loMasViejo(clientes) };
  const deE24 = porAnuncio(base, new Map(conAnuncio.map((c) => [c.id, c.anuncio_id])), anuncios);
  return { base, listas: [...listasDeResultados(base), ...deE24.listas], anuncios: deE24.filas };
}

const DIA = 24 * 60 * 60_000;
/** Los mensajes de un año alcanzan para saber cómo trabaja, y más atrás ya no era la misma. */
const MAXIMO_DIAS = 366;
/** Para ver la respuesta de quien escribió el último día del periodo. */
const DIAS_DE_MAS = 7;
const COLUMNAS_MENSAJE = "conversacion_id, direccion, autor, created_at, estado_borrador, estado_entrega";

export interface DatosAsistente {
  cuentas: CuentasAsistente;
  /** De cuándo a cuándo son: con más de un año se mira solo el último. */
  tramo: Tramo;
  recortado: boolean;
}

/** Lo que hizo la asistente con los clientes de esa vista (`base.tipo`). */
export async function asistenteDe(supabase: SupabaseClient, corredor: Corredor, base: Pick<Base, "clientes" | "casas" | "tipo" | "zona" | "ahora"> & { rango: Tramo }): Promise<DatosAsistente> {
  const { rango, ahora, zona } = base;
  const limite = new Date(rango.hasta.getTime() - MAXIMO_DIAS * DIA);
  const recortado = rango.desde < limite;
  const tramo: Tramo = { desde: recortado ? limite : rango.desde, hasta: rango.hasta };
  const fin = new Date(Math.min(ahora.getTime(), tramo.hasta.getTime() + DIAS_DE_MAS * DIA));

  // Por meses y a la vez: un año de mensajes son muchas tandas de 1.000 si se piden una tras otra.
  const partes: Tramo[] = [];
  for (let desde = tramo.desde.getTime(); desde < fin.getTime(); desde += 31 * DIA) partes.push({ desde: new Date(desde), hasta: new Date(Math.min(desde + 31 * DIA, fin.getTime())) });
  type Chat = { id: string; contacto_id: string; mensajes: { created_at: string }[] | null };
  const [chats, ...mensajes] = await Promise.all([
    // El primer mensaje del cliente en cada chat: dice quién escribió por primera vez en el periodo.
    todas<Chat>("resultados_chats", (desde, hasta) =>
      supabase
        .from("conversaciones")
        .select("id, contacto_id, contactos!inner(es_corredor), mensajes(created_at)")
        .eq("corredor_id", corredor.id)
        .eq("contactos.es_corredor", false)
        .eq("mensajes.direccion", "entrante")
        .order("created_at", { referencedTable: "mensajes", ascending: true })
        .limit(1, { referencedTable: "mensajes" })
        .order("id")
        .range(desde, hasta),
    ),
    ...partes.map((p) =>
      todas<MensajeCorto>("resultados_mensajes", (desde, hasta) =>
        supabase
          .from("mensajes")
          .select(COLUMNAS_MENSAJE)
          .eq("corredor_id", corredor.id)
          .gte("created_at", p.desde.toISOString())
          .lt("created_at", p.hasta.toISOString())
          // Si el cliente vuelve a escribir, la respuesta que esperaba se retira sola y lleva `wa_message_id` (lib/asistente/contexto.ts):
          // el corredor nunca la juzgó.
          .or("estado_borrador.is.null,estado_borrador.neq.descartado,wa_message_id.is.null")
          .order("created_at")
          .order("id")
          .range(desde, hasta),
      ),
    ),
  ]);
  const suyos = new Set(delTipo(base.clientes, base.casas, base.tipo, zona).map((c) => c.id));
  const deClientes = chats.filter((c) => suyos.has(c.contacto_id));
  const ids = new Set(deClientes.map((c) => c.id));
  // Sin los del chat del propio corredor: ahí la asistente le habla a él.
  const leidos = mensajes.flat().filter((m) => ids.has(m.conversacion_id));
  const contar = (cuales: MensajeCorto[]) =>
    cuentasDeLaAsistente({ mensajes: cuales, chats: deClientes.map((c) => ({ id: c.id, contacto_id: c.contacto_id, primero: c.mensajes?.[0]?.created_at ?? null })), tramo, zona });
  const cuentas = contar(leidos);

  const callados = new Set(cuentas.primera.sinRespuesta);
  if (!callados.size || fin >= ahora) return { cuentas, tramo, recortado };
  // Antes de decir que a alguien nadie le contestó: puede que sí, semanas después.
  const tarde = await Promise.all(
    enTandas(deClientes.filter((c) => callados.has(c.contacto_id)).map((c) => c.id)).map((tanda) =>
      todas<MensajeCorto>("resultados_respuestas_tarde", (desde, hasta) =>
        supabase
          .from("mensajes")
          .select(COLUMNAS_MENSAJE)
          .eq("corredor_id", corredor.id)
          .eq("direccion", "saliente")
          .in("conversacion_id", tanda)
          .gte("created_at", fin.toISOString())
          .order("created_at")
          .order("id")
          .range(desde, hasta),
      ),
    ),
  );
  return { cuentas: contar([...leidos, ...tarde.flat()]), tramo, recortado };
}
