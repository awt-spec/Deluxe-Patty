import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { etiquetaHorario } from "../agenda/formato";
import { sinPartirHora } from "../crm/lista-clientes";
import type { Busca, Etapa } from "../crm/perfil";
import { todas } from "../datos/todas";
import type { Corredor, Foto } from "../datos/tipos";
import { fotosPropias } from "../fotos/origen";
import { ErrorDatos } from "../monitoreo/errores";
import type { CasaEditable } from "../propiedades/datos-casa";
import { horasBuenas, type DiaConHoras, type PedidoHoras } from "./horas-buenas";
import type { CasaParaElegir, ClienteParaElegir, VisitaPorDelante } from "./visita-reglas";

// Lo que leen la visita, agendar y mover además de lib/panel/agenda-datos.ts: entre quiénes y qué casas se elige, y los datos de la
// casa y del chat que la agenda no trae. Con la sesión del corredor (RLS) y su corredor_id en cada consulta.

interface Chat {
  id: string;
  ultimo_mensaje_cliente_at: string | null;
}

const uno = <T>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null));

interface SusCasas {
  etapa: Etapa;
  propiedad_interes_id: string | null;
  cierre_propiedad_id: string | null;
}
const conLaQueCerro = (c: SusCasas) => (c.etapa === "cerrado" ? (c.cierre_propiedad_id ?? c.propiedad_interes_id) : null);

/** Lo que la hoja de la visita dice de la casa y del cliente y no viene en la agenda. */
export interface FichaDeVisita {
  casa: Pick<CasaEditable, "tipo" | "provincia" | "distrito" | "m2_construccion" | "m2_terreno"> | null;
  /** La casa que le interesa al cliente: por ella es su oferta. */
  interes: string | null;
  /** La casa con la que cerró, si cerró. */
  cerro: string | null;
  /** Cuándo escribió por última vez en su chat más reciente. */
  escribio: string | null;
}

export async function leerFichaDeVisita(supabase: SupabaseClient, corredor: Corredor, id: string): Promise<FichaDeVisita> {
  const { data, error } = await supabase
    .from("citas")
    .select("propiedades(tipo, provincia, distrito, m2_construccion, m2_terreno), contactos(etapa, propiedad_interes_id, cierre_propiedad_id, conversaciones(id, ultimo_mensaje_cliente_at))")
    .eq("corredor_id", corredor.id)
    .eq("id", id)
    .order("updated_at", { referencedTable: "contactos.conversaciones", ascending: false })
    .limit(1, { referencedTable: "contactos.conversaciones" })
    .maybeSingle();
  if (error) throw new ErrorDatos("leer la ficha de la visita", error.code, "");
  const fila = data as unknown as { propiedades: FichaDeVisita["casa"]; contactos: (SusCasas & { conversaciones: Chat[] }) | null } | null;
  const cliente = uno(fila?.contactos);
  return {
    casa: uno(fila?.propiedades),
    interes: cliente?.propiedad_interes_id ?? null,
    cerro: cliente && conLaQueCerro(cliente),
    escribio: cliente?.conversaciones[0]?.ultimo_mensaje_cliente_at ?? null,
  };
}

/** Todos sus clientes, de cualquier etapa: el que estuvo activo hace menos, primero. */
export async function clientesParaElegir(supabase: SupabaseClient, corredor: Corredor): Promise<ClienteParaElegir[]> {
  type Fila = Omit<ClienteParaElegir, "busca" | "interes" | "cerro" | "chat" | "escribio"> & SusCasas & { busca: Busca | null; conversaciones: Chat[] };
  const filas = await todas<Fila>("clientes para elegir", (a, b) =>
    supabase
      .from("contactos")
      .select("id, nombre, telefono, etapa, busca, propiedad_interes_id, cierre_propiedad_id, conversaciones(id, ultimo_mensaje_cliente_at)")
      .eq("corredor_id", corredor.id)
      .eq("es_corredor", false)
      // La misma con la que se le avisa (lib/panel/visitas.ts).
      .order("updated_at", { referencedTable: "conversaciones", ascending: false })
      .limit(1, { referencedTable: "conversaciones" })
      .order("ultima_actividad_at", { ascending: false, nullsFirst: false })
      .order("id")
      .range(a, b),
  );
  return filas.map(({ busca, propiedad_interes_id, cierre_propiedad_id, conversaciones, ...c }) => ({
    ...c,
    busca: busca ?? {},
    interes: propiedad_interes_id,
    cerro: conLaQueCerro({ etapa: c.etapa, propiedad_interes_id, cierre_propiedad_id }),
    chat: conversaciones[0]?.id ?? null,
    escribio: conversaciones[0]?.ultimo_mensaje_cliente_at ?? null,
  }));
}

/** Las visitas en pie de aquí en adelante, la más cercana primero. */
export async function visitasPorDelante(supabase: SupabaseClient, corredor: Corredor, ahora: Date): Promise<VisitaPorDelante[]> {
  const { data, error } = await supabase
    .from("citas")
    .select("id, contacto_id, inicio, propiedades(titulo)")
    .eq("corredor_id", corredor.id)
    .in("estado", ["agendada", "confirmada"])
    .gte("inicio", ahora.toISOString())
    .order("inicio")
    .limit(500);
  if (error) throw new ErrorDatos("leer las visitas por delante", error.code, "");
  const filas = (data ?? []) as unknown as { id: string; contacto_id: string; inicio: string; propiedades: { titulo: string } | { titulo: string }[] | null }[];
  return filas.map((v) => ({ id: v.id, cliente: v.contacto_id, cuando: sinPartirHora(etiquetaHorario(new Date(v.inicio), corredor.zona_horaria)), casa: uno(v.propiedades)?.titulo ?? null }));
}

const esId = (v: string | null | undefined): v is string => !!v && /^[0-9a-f-]{36}$/.test(v);

/** Las que se están ofreciendo y las reservadas, más las que se pidan por su id (la del enlace o la de la visita), estén como estén. */
export async function casasParaElegir(supabase: SupabaseClient, corredor: Corredor, tambien: (string | null | undefined)[] = []): Promise<CasaParaElegir[]> {
  type Fila = Omit<CasaParaElegir, "foto"> & { portada: Foto | null };
  const pedidas = tambien.filter(esId);
  const filas = await todas<Fila>("casas para elegir", (a, b) => {
    const casas = supabase
      .from("propiedades")
      // De las fotos solo la primera: siempre se guardan en su orden.
      .select("id, codigo, titulo, tipo, operacion, precio, moneda, zona, canton, habitaciones, banos, estado, created_at, portada:fotos->0")
      .eq("corredor_id", corredor.id);
    return (pedidas.length ? casas.or(`estado.in.(activa,reservada),id.in.(${pedidas.join(",")})`) : casas.in("estado", ["activa", "reservada"])).order("titulo").order("id").range(a, b);
  });
  return filas.map(({ portada, ...c }) => {
    // En la demo las fotos no son de su carpeta (igual que en la agenda y en sus casas).
    const [foto] = portada ? (corredor.activo === false ? [portada] : fotosPropias([portada], corredor.id)) : [];
    return { ...c, foto: foto ? (foto.mejorada_url ?? foto.url) : null };
  });
}

/** De quién es ese chat (se llega desde él con «Agendar visita»). null si no existe o es de otro corredor. */
export async function clienteDelChat(supabase: SupabaseClient, corredor: Corredor, chat: string): Promise<string | null> {
  if (!esId(chat)) return null;
  const { data, error } = await supabase.from("conversaciones").select("contacto_id").eq("corredor_id", corredor.id).eq("id", chat).maybeSingle();
  if (error) throw new ErrorDatos("leer de quién es el chat", error.code, "");
  return (data?.contacto_id as string | undefined) ?? null;
}

// --- Las horas para elegir --------------------------------------------------------------------------

export interface HorasParaElegir {
  dias: DiaConHoras[];
  /** Pidió un día (llegó desde el calendario) y ese no tiene ninguna. */
  sinHoras: boolean;
}

const DIAS_A_ELEGIR = 8;
/** Más que los días que se puede agendar por delante: para encontrar el que se pidió. */
const TODOS = 90;

/** Las horas buenas para esa casa: primero el día que se pidió y luego, como siempre, los que ya la llevan cerca. */
export async function horasParaElegirDe(corredor: Corredor, { fecha, ...pedido }: Pick<PedidoHoras, "casa" | "minutos" | "mover" | "ahora"> & { fecha?: string | null }): Promise<HorasParaElegir> {
  const todos = await horasBuenas(corredor, { ...pedido, dias: TODOS });
  const elDia = fecha ? todos.find((d) => d.fecha === fecha) : undefined;
  return { dias: [...(elDia ? [elDia] : []), ...todos.filter((d) => d !== elDia)].slice(0, DIAS_A_ELEGIR), sinHoras: !!fecha && !elDia };
}
