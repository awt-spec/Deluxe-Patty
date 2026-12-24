import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { resumenBusca, telefonoBonito } from "@/lib/crm/perfil";
import { todas } from "@/lib/datos/todas";
import type { Corredor } from "@/lib/datos/tipos";
import { leerSenales } from "@/lib/encuentra24/senales";
import { errorSeguro } from "@/lib/monitoreo/errores";
import { reportarFalla } from "@/lib/monitoreo/fallas";
import { esEtapaDueno, etapaDeCaida, razonesDueno, type CifrasDuenos, type PasoEmbudo } from "@/lib/panel/duenos";
import { duenosDe, type Dueno } from "@/lib/panel/duenos-datos";
import { detallePedido, loQuePiden, tituloPedido, zonasDe, type CasaActiva, type ClientePide } from "@/lib/panel/duenos-demanda";
import type { DuenoVista } from "@/lib/panel/duenos-lista";
import { operacionDeAnuncio, type DuenoALlamar } from "@/lib/panel/duenos-llamar";

/** A quién hablarle hoy: el dueño está en `duenos`; aquí van el motivo y su botón. */
export interface ParaHablarHoy {
  id: string;
  /** La etapa por la que sale: si cambia, ya no va aquí. */
  estado: DuenoALlamar["tipo"];
  motivo: string;
  accion: DuenoALlamar["accion"];
}

/** Algo que piden los clientes y ninguna casa activa cumple. */
export interface PedidoVista {
  clave: string;
  /** "Casa en Escazú". */
  titulo: string;
  /** "Comprar · de $300.000 a $450.000". */
  detalle: string;
  /** Cada zona que piden, con los dueños de allí que todavía no firman. */
  zonas: { nombre: string; duenos: number }[];
  clientes: { id: string; nombre: string }[];
}

export interface DatosPantalla {
  /** Todos, también los descartados. */
  duenos: DuenoVista[];
  embudo: PasoEmbudo[];
  cifras: CifrasDuenos;
  hoy: ParaHablarHoy[];
  /** Null si no se pudo leer: esa tarjeta lo dice y el resto de la pantalla sigue. */
  piden: { pedidos: PedidoVista[]; clientes: number } | null;
}

/** Lo de la pantalla de dueños, ya resuelto para el navegador: del anuncio y del cliente solo viaja lo que se muestra. */
export async function datosPantalla(supabase: SupabaseClient, corredor: Corredor, ahora: Date): Promise<DatosPantalla> {
  const [{ duenos, descartados, embudo, cifras, llamar }, demanda] = await Promise.all([duenosDe(supabase, corredor, ahora), leerDemanda(supabase, corredor.id)]);
  const piden = demanda && loQuePiden({ ...demanda, duenos });
  const zonasPedidas = [...new Set(piden?.pedidos.flatMap((p) => p.zonas.map((z) => z.nombre)))];
  const nombres = new Map(demanda?.clientes.map((c) => [c.id, c.nombre]));
  const nombre = (c: { id: string; nombre: string | null }) => nombres.get(c.id) ?? (c.nombre?.trim() || "Cliente sin nombre");
  return {
    duenos: [...duenos, ...descartados].map((d) => aVista(d, zonasPedidas, nombre)),
    embudo,
    cifras,
    hoy: llamar.map(({ dueno, tipo, motivo, accion }) => ({ id: dueno.id, estado: tipo, motivo, accion })),
    piden: piden && {
      clientes: piden.clientes,
      pedidos: piden.pedidos.map((p) => ({ clave: p.clave, titulo: tituloPedido(p), detalle: detallePedido(p), zonas: p.zonas, clientes: p.clientes.map((c) => ({ id: c.id, nombre: nombre(c) })) })),
    },
  };
}

function aVista(d: Dueno, zonasPedidas: string[], nombre: (c: { id: string; nombre: string | null }) => string): DuenoVista {
  const { razones, fotos } = leerSenales(d.senales, d.foto_url);
  return {
    id: d.id,
    url: d.url,
    titulo: d.titulo,
    lugar: d.lugar ?? d.zona,
    zonas: zonasDe(d, zonasPedidas),
    operacion: operacionDeAnuncio(d.url),
    precio: d.precio === null ? null : Number(d.precio),
    moneda: d.moneda,
    cuartos: d.habitaciones,
    m2: d.m2_construccion === null ? null : Number(d.m2_construccion),
    puntaje: d.puntaje,
    esDueno: d.es_dueno,
    razones: razonesDueno(razones),
    fotos,
    estado: esEtapaDueno(d.estado_contacto) ? d.estado_contacto : "descartado",
    estadoAt: d.estado_at,
    creadoAt: d.created_at,
    caida: etapaDeCaida(d.senales),
    propiedadId: d.propiedad_id,
    casa: d.casa,
    telefono: d.telefono,
    nombre: d.nombre_anunciante,
    notas: d.notas,
    mensaje: d.mensaje,
    buscan: d.buscan.map((c) => ({ id: c.id, nombre: nombre(c), busca: resumenBusca(c.busca ?? {}) })),
  };
}

/** Lo que buscan los clientes y las casas activas que ya podrían servirles. */
async function leerDemanda(supabase: SupabaseClient, corredorId: string): Promise<{ clientes: ClientePide[]; casas: CasaActiva[] } | null> {
  try {
    const [clientes, casas] = await Promise.all([
      todas<ClientePide & { telefono: string }>("lo que piden (clientes)", (desde, hasta) =>
        supabase.from("contactos").select("id, nombre, telefono, etapa, busca").eq("corredor_id", corredorId).eq("es_corredor", false).not("busca", "is", null).order("id").range(desde, hasta),
      ),
      todas<CasaActiva>("lo que piden (casas)", (desde, hasta) =>
        supabase.from("propiedades").select("operacion, tipo, precio, moneda, zona, canton, habitaciones").eq("corredor_id", corredorId).eq("estado", "activa").order("id").range(desde, hasta),
      ),
    ]);
    // Sin nombre, su teléfono: es como sale en Clientes.
    return { clientes: clientes.map(({ telefono, ...c }) => ({ ...c, nombre: c.nombre?.trim() || telefonoBonito(telefono) })), casas };
  } catch (e) {
    reportarFalla("error_lo_que_piden", { corredorId, error: errorSeguro(e) });
    return null;
  }
}
