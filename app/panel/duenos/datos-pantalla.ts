import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { resumenBusca } from "@/lib/crm/perfil";
import { todas } from "@/lib/datos/todas";
import type { Corredor } from "@/lib/datos/tipos";
import { leerSenales } from "@/lib/encuentra24/senales";
import { errorSeguro } from "@/lib/monitoreo/errores";
import { esEtapaDueno, etapaDeCaida, razonesDueno, type CifrasDuenos, type PasoEmbudo } from "@/lib/panel/duenos";
import { duenosDe, type Dueno } from "@/lib/panel/duenos-datos";
import { loQuePiden, zonasDe, type CasaActiva, type ClientePide, type Pedido } from "@/lib/panel/duenos-demanda";
import type { DuenoVista } from "@/lib/panel/duenos-lista";
import { operacionDeAnuncio, type DuenoALlamar } from "@/lib/panel/duenos-llamar";

/** A quién hablarle hoy: el dueño está en `duenos`; aquí van el motivo y su botón. */
export interface ParaHablarHoy {
  id: string;
  motivo: string;
  accion: DuenoALlamar["accion"];
}

export interface DatosPantalla {
  /** Todos, también los descartados. */
  duenos: DuenoVista[];
  embudo: PasoEmbudo[];
  cifras: CifrasDuenos;
  hoy: ParaHablarHoy[];
  /** Null si no se pudo leer: esa tarjeta lo dice y el resto de la pantalla sigue. */
  piden: { pedidos: Pedido[]; clientes: number } | null;
}

/** Lo de la pantalla de dueños, ya resuelto para el navegador: del anuncio y del cliente solo viaja lo que se muestra. */
export async function datosPantalla(supabase: SupabaseClient, corredor: Corredor, ahora: Date): Promise<DatosPantalla> {
  const [{ duenos, descartados, embudo, cifras, llamar }, demanda] = await Promise.all([duenosDe(supabase, corredor, ahora), leerDemanda(supabase, corredor.id)]);
  const piden = demanda && loQuePiden({ ...demanda, duenos });
  const zonasPedidas = [...new Set(piden?.pedidos.flatMap((p) => p.zona ?? []))];
  return {
    duenos: [...duenos, ...descartados].map((d) => aVista(d, zonasPedidas)),
    embudo,
    cifras,
    hoy: llamar.map(({ dueno, motivo, accion }) => ({ id: dueno.id, motivo, accion })),
    piden,
  };
}

function aVista(d: Dueno, zonasPedidas: string[]): DuenoVista {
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
    buscan: d.buscan.map((c) => ({ id: c.id, nombre: c.nombre, busca: resumenBusca(c.busca ?? {}) })),
  };
}

/** Lo que buscan los clientes y las casas activas que ya podrían servirles. */
async function leerDemanda(supabase: SupabaseClient, corredorId: string): Promise<{ clientes: ClientePide[]; casas: CasaActiva[] } | null> {
  try {
    const [clientes, casas] = await Promise.all([
      todas<ClientePide>("lo que piden (clientes)", (desde, hasta) =>
        supabase.from("contactos").select("id, nombre, etapa, busca").eq("corredor_id", corredorId).eq("es_corredor", false).not("busca", "is", null).order("id").range(desde, hasta),
      ),
      todas<CasaActiva>("lo que piden (casas)", (desde, hasta) =>
        supabase.from("propiedades").select("operacion, tipo, precio, moneda, zona, canton, habitaciones").eq("corredor_id", corredorId).eq("estado", "activa").order("id").range(desde, hasta),
      ),
    ]);
    return { clientes, casas };
  } catch (e) {
    console.error(JSON.stringify({ evento: "error_lo_que_piden", corredorId, error: errorSeguro(e) }));
    return null;
  }
}
