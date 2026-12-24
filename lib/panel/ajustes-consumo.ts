import type { SupabaseClient } from "@supabase/supabase-js";
import { diaLargo } from "../agenda/formato";
import { aUtc, fechaIso, fechaLocal, minutosLocales, sumarDias } from "../agenda/tiempo";
import { miles } from "./formato-panel";
import { inicioDeMes } from "./negocio-patty";
import { nombreMes } from "./periodos";

// El consumo del mes en curso (Ajustes → Consumo): mensajes contra el tope del plan, notas de voz, fotos e imágenes, los últimos 30
// días y a este paso en cuánto termina el mes. Nada de dólares ni de unidades internas: eso es la Energía (lib/ia/energia.ts).

const DIAS_GRAFICO = 30;
const MESES_ANTES = 6;
/** Antes de esto el promedio por día todavía no dice nada. */
const DIAS_PARA_CALCULAR = 4;

export type AEstePaso = { tipo: "nada" } | { tipo: "tope" } | { tipo: "pronto" } | { tipo: "alcanza"; total: number } | { tipo: "se_pasa"; total: number; fecha: string };

export interface MesDeUso {
  /** "2026-11-01" */
  mes: string;
  nombre: string;
  mensajes: number;
  recibidos: number;
  mandados: number;
  segundosVoz: number;
  fotos: number;
  imagenes: number;
}

export interface Consumo extends MesDeUso {
  dia: number;
  dias: number;
  tope: number;
  /** A cuántos mensajes le avisa la asistente. */
  aviso: number;
  pct: number;
  paso: AEstePaso;
  /** Para `Columnas` (app/panel/ui/graficos.tsx). */
  porDia: { clave: string; nombre: string; titulo: string; valores: number[]; textos: string[]; detalle?: string }[];
  /** Los meses de antes, del más nuevo al más viejo. */
  anteriores: MesDeUso[];
}

/** 337 → "6 min"; menos de un minuto, en segundos. */
export const minutosDeVoz = (segundos: number) => (segundos > 0 && segundos < 60 ? `${Math.round(segundos)} s` : `${miles(Math.round(segundos / 60))} min`);

const decenas = (n: number) => Math.round(n / 10) * 10;

/**
 * Con el promedio por día de lo que va del mes: en cuánto termina o qué día llega al tope.
 * `desde`: el día del mes en que empezó a usarse, si fue este mes.
 */
export function aEstePaso({ mensajes, tope, desde = 1 }: { mensajes: number; tope: number; desde?: number }, ahora: Date, zona: string): AEstePaso {
  if (mensajes >= tope) return { tipo: "tope" };
  if (!mensajes) return { tipo: "nada" };
  const hoy = fechaLocal(ahora, zona);
  const antes = desde - 1;
  const van = hoy.dia - 1 - antes + minutosLocales(ahora, zona) / (24 * 60);
  if (van < DIAS_PARA_CALCULAR) return { tipo: "pronto" };
  const alDia = mensajes / van;
  const total = alDia * (new Date(Date.UTC(hoy.anio, hoy.mes, 0)).getUTCDate() - antes);
  if (total < tope) return { tipo: "alcanza", total: Math.min(decenas(total), tope) };
  // El día en que se completa el tope (el 1 es el primer día entero).
  return { tipo: "se_pasa", total: decenas(total), fecha: fechaIso({ ...hoy, dia: Math.max(hoy.dia, antes + Math.ceil(tope / alDia)) }) };
}

type FilaMes = Record<"mensajes_entrantes" | "mensajes_salientes" | "mensajes_total" | "fotos_mejoradas" | "imagenes" | "segundos_audio", number | null> & { mes: string };
type FilaDia = { dia: string; mensajes: number | null; imagenes: number | null; segundos_audio: number | null };

function mesDe(mes: string, f: FilaMes | undefined): MesDeUso {
  return {
    mes,
    nombre: nombreMes(Number(mes.slice(5, 7))),
    mensajes: f?.mensajes_total ?? 0,
    recibidos: f?.mensajes_entrantes ?? 0,
    mandados: f?.mensajes_salientes ?? 0,
    segundosVoz: f?.segundos_audio ?? 0,
    fotos: f?.fotos_mejoradas ?? 0,
    imagenes: f?.imagenes ?? 0,
  };
}

const cuantos = (n: number, uno: string, varios: string) => `${miles(n)} ${n === 1 ? uno : varios}`;

/** null si no se pudo leer: no es lo mismo que «nada». */
export async function leerConsumo(
  supabase: SupabaseClient,
  corredor: { id: string; zona_horaria: string; tope_mensajes_mes: number; aviso_mensajes_mes: number },
  ahora = new Date(),
): Promise<Consumo | null> {
  const zona = corredor.zona_horaria;
  const hoy = fechaLocal(ahora, zona);
  const actual = inicioDeMes(ahora, zona);
  const desde = sumarDias(hoy, 1 - DIAS_GRAFICO);
  const [meses, dias] = await Promise.all([
    supabase
      .from("uso_mensual")
      .select("mes, mensajes_entrantes, mensajes_salientes, mensajes_total, fotos_mejoradas, imagenes, segundos_audio")
      .eq("corredor_id", corredor.id)
      .lte("mes", actual)
      .order("mes", { ascending: false })
      .limit(MESES_ANTES + 1),
    supabase.from("uso_diario").select("dia, mensajes, imagenes, segundos_audio").eq("corredor_id", corredor.id).gte("dia", fechaIso(desde)).lte("dia", fechaIso(hoy)).order("dia").limit(DIAS_GRAFICO),
  ]);
  const fallo = meses.error ?? dias.error;
  if (fallo) {
    console.error(JSON.stringify({ evento: "error_leer_consumo", corredorId: corredor.id, codigo: fallo.code ?? null }));
    return null;
  }
  const filas = (meses.data ?? []) as FilaMes[];
  const porFecha = new Map(((dias.data ?? []) as FilaDia[]).map((d) => [d.dia, d]));
  // El mes de hoy, aunque todavía no tenga fila: la última guardada puede ser del mes pasado.
  const este = mesDe(actual, filas.find((f) => f.mes === actual));
  const tope = corredor.tope_mensajes_mes;
  // Sin meses de antes, empezó este: el promedio va desde su primer día con mensajes.
  const primero = filas.some((f) => f.mes !== actual && f.mensajes_total) ? undefined : ((dias.data ?? []) as FilaDia[]).find((d) => d.dia >= actual && d.mensajes)?.dia;
  return {
    ...este,
    dia: hoy.dia,
    dias: new Date(Date.UTC(hoy.anio, hoy.mes, 0)).getUTCDate(),
    tope,
    aviso: corredor.aviso_mensajes_mes,
    pct: tope ? Math.min(100, Math.round((este.mensajes / tope) * 100)) : 0,
    paso: aEstePaso({ mensajes: este.mensajes, tope, desde: primero ? Number(primero.slice(8, 10)) : undefined }, ahora, zona),
    porDia: Array.from({ length: DIAS_GRAFICO }, (_, i) => {
      const f = sumarDias(desde, i);
      const clave = fechaIso(f);
      const d = porFecha.get(clave);
      const mensajes = d?.mensajes ?? 0;
      const ademas = [d?.imagenes ? cuantos(d.imagenes, "imagen", "imágenes") : null, d?.segundos_audio ? `${minutosDeVoz(d.segundos_audio)} de voz` : null].filter(Boolean);
      return {
        clave,
        nombre: String(f.dia),
        titulo: diaLargo(aUtc(f, 12 * 60, zona), zona),
        valores: [mensajes],
        textos: [mensajes ? cuantos(mensajes, "mensaje", "mensajes") : "Ningún mensaje"],
        detalle: ademas.length ? ademas.join(" · ") : undefined,
      };
    }),
    anteriores: filas.filter((f) => f.mes !== actual).map((f) => mesDe(f.mes, f)),
  };
}
