// Puesta en marcha (/panel/empezar) y "¿Lista para contestar sola?" (/panel/empezar/sola): qué está hecho, leído de
// los datos reales del corredor con su sesión (RLS) y decidido por código. Las reglas de casas, fotos, horario, tono
// y temas son las mismas de "Qué tan lista está" del Cerebro (listaPreparacion), así las dos pantallas coinciden.

import type { SupabaseClient } from "@supabase/supabase-js";
import { diasDelHorario, listaPreparacion, resumenHorario } from "@/app/panel/cerebro/resumen";
import { ErrorDatos, errorSeguro } from "../monitoreo/errores";
import { EJEMPLOS_TONO } from "./ajustes-reglas";
import { rangoDe } from "./periodos";

export const PASOS_PUESTA = ["casas", "fichas", "horario", "tono", "temas", "google"] as const;
export type PasoPuesta = (typeof PASOS_PUESTA)[number];

export const rutaPuesta = (paso?: PasoPuesta | null) => (paso ? `/panel/empezar?paso=${paso}` : "/panel/empezar");

/** El paso que pide la dirección (`?paso=`); null si no pide ninguno o no existe. */
export const pasoPedido = (valor: unknown): PasoPuesta | null => PASOS_PUESTA.find((p) => p === valor) ?? null;

export const NOMBRE_PASO: Record<PasoPuesta, string> = {
  casas: "Tus casas",
  fichas: "Precio y fotos",
  horario: "Tu horario",
  tono: "Cómo escribe",
  temas: "Tus temas",
  google: "Google",
};

/** «Más tarde» en la tarjeta de Inicio: guarda de qué corredor se escondió (app/panel/empezar/tarjeta.tsx). */
export const COOKIE_LUEGO = "puesta-luego";

/** Los pasos que hay que tener para que la tarjeta de Inicio desaparezca (Google es opcional). */
export const OBLIGATORIOS: readonly PasoPuesta[] = ["casas", "fichas", "horario", "tono", "temas"];

export type CasaPuesta = { id: string; titulo: string; codigo: string; precio: number | null; fotos: number };

export interface DatosPuesta {
  /** Casas activas (las que la asistente ofrece). */
  casas: CasaPuesta[];
  franjas: number;
  tono: string;
  temas: string[];
  /** Conectado y funcionando: con una falla hay que volver a conectarlo. */
  google: boolean;
}

/** Lo mismo, con lo que se muestra de cada paso. */
export interface PuestaLeida extends DatosPuesta {
  horario: { dia_semana: number; hora_inicio: string; hora_fin: string }[];
  /** La cuenta de Google que hay, aunque esté fallando. */
  conexion: { correo: string; falla: boolean } | null;
}

export interface EstadoPuesta {
  hechos: PasoPuesta[];
  listos: number;
  total: number;
  /** Lo obligatorio está hecho: la tarjeta de Inicio ya no sale. */
  completa: boolean;
  /** Casas activas sin precio o sin fotos (para listarlas con su enlace). */
  incompletas: CasaPuesta[];
}

export function estadoPuesta(d: DatosPuesta): EstadoPuesta {
  const lista = listaPreparacion({
    casas: d.casas,
    franjas: d.franjas,
    tono: d.tono,
    temasCorredor: d.temas.length,
    // Lo enseñado y las preguntas no son parte de la puesta en marcha (se ven en el Cerebro).
    sabe: 0,
    preguntas: 0,
  });
  const listo = (clave: string) => lista.find((r) => r.clave === clave)?.listo === true;
  const hecho: Record<PasoPuesta, boolean> = {
    casas: listo("casas"),
    fichas: listo("fichas"),
    horario: listo("horario"),
    tono: listo("tono"),
    temas: listo("temas"),
    google: d.google,
  };
  const hechos = PASOS_PUESTA.filter((p) => hecho[p]);
  return {
    hechos,
    listos: hechos.length,
    total: PASOS_PUESTA.length,
    completa: OBLIGATORIOS.every((p) => hecho[p]),
    incompletas: d.casas.filter((c) => !c.precio || c.fotos === 0),
  };
}

export interface RenglonPuesta {
  paso: PasoPuesta;
  nombre: string;
  /** Lo que hay de verdad: "12 casas", "3 sin fotos", "Lunes a sábado". */
  valor: string;
  estado: "hecho" | "falta" | "opcional" | "revisar";
}

const cuantos = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** Los seis pasos con su dato, para verlos todos a la vez. */
export function renglonesPuesta(d: PuestaLeida): RenglonPuesta[] {
  const { hechos } = estadoPuesta(d);
  const sinFotos = d.casas.filter((c) => c.fotos === 0).length;
  const sinPrecio = d.casas.filter((c) => !c.precio).length;
  const falta = [sinFotos && `${sinFotos} sin fotos`, sinPrecio && `${sinPrecio} sin precio`].filter(Boolean).join(" · ");
  const tono = d.tono.trim();
  const valores: Record<PasoPuesta, string> = {
    casas: d.casas.length ? cuantos(d.casas.length, "casa", "casas") : "Ninguna todavía",
    fichas: falta || (d.casas.length ? "Todas completas" : "Primero agrega una casa"),
    horario: d.horario.length ? diasDelHorario(resumenHorario(d.horario)) : "Sin horario",
    tono: tono ? (EJEMPLOS_TONO.find((e) => e.texto === tono)?.nombre ?? "Con tus palabras") : "Sin elegir",
    temas: d.temas.length ? cuantos(d.temas.length, "tema", "temas") : "Ninguno",
    google: d.conexion ? (d.conexion.falla ? "La conexión falló" : d.conexion.correo) : "Sin conectar",
  };
  return PASOS_PUESTA.map((paso) => ({
    paso,
    nombre: NOMBRE_PASO[paso],
    valor: valores[paso],
    estado: hechos.includes(paso) ? "hecho" : paso !== "google" ? "falta" : d.conexion?.falla ? "revisar" : "opcional",
  }));
}

/** Lo que falta para que esté lista, por su nombre (Google es opcional y no cuenta). */
export const leFalta = (renglones: RenglonPuesta[]) => renglones.filter((r) => r.estado === "falta").map((r) => r.nombre.toLowerCase());

/** Lee lo necesario con la sesión del corredor (RLS), siempre filtrando por su corredor_id. Si algo no se pudo leer, falla. */
export async function datosPuesta(
  supabase: SupabaseClient,
  corredor: { id: string; tono: string | null; reglas_escalamiento: string[] | null },
): Promise<PuestaLeida> {
  const [casas, franjas, google] = await Promise.all([
    supabase.from("propiedades").select("id, titulo, codigo, precio, fotos").eq("corredor_id", corredor.id).eq("estado", "activa").order("created_at", { ascending: false }).limit(300),
    supabase.from("horarios_visitas").select("dia_semana, hora_inicio, hora_fin").eq("corredor_id", corredor.id).limit(100),
    supabase.from("google_conexiones").select("correo, ultimo_error").eq("corredor_id", corredor.id).limit(1),
  ]);
  const error = casas.error ?? franjas.error ?? google.error;
  if (error) throw new ErrorDatos("leer_puesta", error.code, "no se pudo leer la puesta en marcha");
  const horario = (franjas.data ?? []) as PuestaLeida["horario"];
  const cuenta = google.data?.[0] as { correo: string; ultimo_error: string | null } | undefined;
  return {
    casas: ((casas.data ?? []) as { id: string; titulo: string; codigo: string; precio: number | null; fotos: unknown[] | null }[]).map((c) => ({
      ...c,
      fotos: Array.isArray(c.fotos) ? c.fotos.length : 0,
    })),
    franjas: horario.length,
    horario,
    tono: corredor.tono ?? "",
    temas: corredor.reglas_escalamiento ?? [],
    google: !!cuenta && !cuenta.ultimo_error,
    conexion: cuenta ? { correo: cuenta.correo, falla: !!cuenta.ultimo_error } : null,
  };
}

// --- ¿Lista para contestar sola? ------------------------------------------------------------------------------

export interface Revisadas {
  /** Respuestas que el corredor aprobó tal cual (mensajes.estado_borrador = 'aprobado'). */
  aprobadas: number;
  corregidas: number;
  /** Las que no quiso mandar. */
  descartadas: number;
}

/** Con menos de esto, las cifras no alcanzan para decir nada. */
export const MINIMO_REVISADAS = 15;

export interface Veredicto {
  total: number;
  /** Porcentaje (0–100, entero) aprobado sin cambios. */
  bien: number;
  tono: "pocas" | "lista" | "casi" | "todavia";
  titulo: string;
  detalle: string;
}

/** Cómo le ha ido en las respuestas que revisó el corredor: solo cifras contadas, nada inventado. */
export function comoLeHaIdo(r: Revisadas, nombre: string): Veredicto {
  const total = r.aprobadas + r.corregidas + r.descartadas;
  const bien = total ? Math.round((r.aprobadas / total) * 100) : 0;
  if (total < MINIMO_REVISADAS) {
    return {
      total,
      bien,
      tono: "pocas",
      titulo: "Todavía son pocas respuestas para saberlo",
      detalle: total
        ? `Revisaste ${total} ${total === 1 ? "respuesta" : "respuestas"} en 30 días. Con unas ${MINIMO_REVISADAS} se ve mejor si ${nombre} ya escribe como tú.`
        : `En 30 días no revisaste respuestas de ${nombre}. Pruébala antes: escríbele como si fueras un cliente.`,
    };
  }
  if (bien >= 85) {
    return {
      total,
      bien,
      tono: "lista",
      titulo: `${nombre} parece lista`,
      detalle: `De ${total} respuestas, aprobaste ${r.aprobadas} sin cambiar nada (${bien} de cada 100).`,
    };
  }
  if (bien >= 65) {
    return {
      total,
      bien,
      tono: "casi",
      titulo: "Va bien, pero todavía corriges varias",
      detalle: `De ${total} respuestas, aprobaste ${r.aprobadas} sin cambios (${bien} de cada 100). Revisa qué corriges: si es siempre lo mismo, enséñaselo.`,
    };
  }
  return {
    total,
    bien,
    tono: "todavia",
    titulo: "Todavía le corriges mucho",
    detalle: `De ${total} respuestas, aprobaste ${r.aprobadas} sin cambios (${bien} de cada 100). Mejor esperar y enseñarle lo que corriges.`,
  };
}

const COSTA_RICA = "America/Costa_Rica";

/**
 * Lo que la asistente les escribió a clientes en los últimos 30 días y no falló, contado igual que en Cerebro de IA e Inicio: días
 * completos en la zona del corredor, sin lo que le escribe al propio corredor (el plan, los avisos) y sin lo que WhatsApp no
 * entregó, que el cliente nunca leyó.
 */
const respuestasDelMes = (supabase: SupabaseClient, corredorId: string, ahora: Date, zona: string) =>
  supabase
    .from("mensajes")
    .select("id, conversaciones!inner(contactos!inner(es_corredor))", { count: "exact", head: true })
    .eq("corredor_id", corredorId)
    .eq("conversaciones.contactos.es_corredor", false)
    .eq("direccion", "saliente")
    .eq("autor", "asistente")
    .or("estado_entrega.is.null,estado_entrega.neq.fallido")
    .gte("created_at", rangoDe("30", ahora, zona).desde.toISOString());

/** Cuenta las respuestas revisadas de los últimos 30 días con la sesión del corredor. */
export async function revisadas(supabase: SupabaseClient, corredorId: string, ahora = new Date(), zona = COSTA_RICA): Promise<Revisadas> {
  const contar = async (estado: "aprobado" | "corregido" | "descartado") => {
    const suyas = respuestasDelMes(supabase, corredorId, ahora, zona).eq("estado_borrador", estado);
    // Si el cliente vuelve a escribir, la que esperaba se retira sola y lleva `wa_message_id` (lib/asistente/contexto.ts): el
    // corredor nunca la juzgó.
    const { count, error } = await (estado === "descartado" ? suyas.is("wa_message_id", null) : suyas);
    if (error) throw new ErrorDatos("contar_revisadas", error.code, "no se pudieron contar las respuestas revisadas");
    return count ?? 0;
  };
  const [aprobadas, corregidas, descartadas] = await Promise.all([contar("aprobado"), contar("corregido"), contar("descartado")]);
  return { aprobadas, corregidas, descartadas };
}

/** Las cifras y lo que dicen, para el interruptor de «contesta sola». null si no se pudo leer: no es lo mismo que «ninguna». */
export async function veredictoSola(
  supabase: SupabaseClient,
  corredorId: string,
  asistente: string,
  ahora = new Date(),
  zona = COSTA_RICA,
): Promise<(Revisadas & Veredicto) | null> {
  try {
    const r = await revisadas(supabase, corredorId, ahora, zona);
    return { ...r, ...comoLeHaIdo(r, asistente) };
  } catch (e) {
    console.error(JSON.stringify({ evento: "error_contar_revisadas", corredorId, error: errorSeguro(e) }));
    return null;
  }
}

/** Lo demás de «¿Lista para contestar sola?»: lo que contestó sola en 30 días y lo último que se le corrigió. */
export async function datosSola(supabase: SupabaseClient, corredorId: string, ahora = new Date(), zona = COSTA_RICA) {
  const [solas, correcciones] = await Promise.all([
    respuestasDelMes(supabase, corredorId, ahora, zona).is("estado_borrador", null),
    supabase.from("correcciones").select("id, original, corregido").eq("corredor_id", corredorId).order("created_at", { ascending: false }).limit(3),
  ]);
  const error = solas.error ?? correcciones.error;
  if (error) throw new ErrorDatos("leer_contesta_sola", error.code, "no se pudo leer cómo contesta");
  return {
    solas: solas.count ?? 0,
    correcciones: (correcciones.data ?? []) as { id: string; original: string; corregido: string }[],
  };
}
