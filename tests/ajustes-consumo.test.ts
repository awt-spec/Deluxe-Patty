import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { aEstePaso, leerConsumo, minutosDeVoz } from "../lib/panel/ajustes-consumo";

// El consumo del mes en curso. Antes se tomaba la última fila guardada: cada día 1, hasta el primer mensaje, salía el mes pasado
// como si fuera este («950 de 1000», en rojo).

const ZONA = "America/Costa_Rica";
const CORREDOR = { id: "c1", zona_horaria: ZONA, tope_mensajes_mes: 1000, aviso_mensajes_mes: 900 };
const fila = (mes: string, total: number, mas: Record<string, number> = {}) => ({
  mes,
  mensajes_entrantes: Math.floor(total / 2),
  mensajes_salientes: Math.ceil(total / 2),
  mensajes_total: total,
  fotos_mejoradas: 0,
  imagenes: 0,
  segundos_audio: 0,
  ...mas,
});

type Respuesta = { data?: unknown; error?: { code: string; message: string } | null };
function base(por: Record<string, Respuesta>) {
  const filtros: Record<string, [string, unknown][]> = {};
  const from = (tabla: string) => {
    const lista = (filtros[tabla] ??= []);
    const q: Record<string, unknown> = {};
    for (const m of ["select", "order", "limit"]) q[m] = () => q;
    for (const m of ["eq", "gte", "lte"]) q[m] = (c: string, v: unknown) => (lista.push([`${m} ${c}`, v]), q);
    q.then = (ok: (r: Respuesta) => unknown, mal?: (e: unknown) => unknown) => Promise.resolve({ data: [], error: null, ...por[tabla] }).then(ok, mal);
    return q;
  };
  return { supabase: { from } as unknown as SupabaseClient, filtros };
}

afterEach(() => vi.restoreAllMocks());

describe("el mes en curso", () => {
  it("el día 1, sin mensajes todavía, dice cero y no el mes pasado", async () => {
    const { supabase, filtros } = base({ uso_mensual: { data: [fila("2026-11-01", 950, { fotos_mejoradas: 7 })] } });
    // 1 de diciembre, 8:00 en Costa Rica.
    const c = await leerConsumo(supabase, CORREDOR, new Date("2026-12-01T14:00:00Z"));
    expect(c).toMatchObject({ nombre: "diciembre", dia: 1, dias: 31, mensajes: 0, fotos: 0, pct: 0 });
    expect(c?.anteriores).toMatchObject([{ nombre: "noviembre", mensajes: 950, fotos: 7 }]);
    expect(filtros.uso_mensual).toContainEqual(["eq corredor_id", "c1"]);
    expect(filtros.uso_diario).toContainEqual(["eq corredor_id", "c1"]);
  });

  it("el último día del mes por la noche sigue siendo ese mes en su zona", async () => {
    const { supabase } = base({ uso_mensual: { data: [fila("2026-11-01", 950)] } });
    // 30 de noviembre, 22:00 en Costa Rica; en UTC ya es diciembre.
    expect(await leerConsumo(supabase, CORREDOR, new Date("2026-12-01T04:00:00Z"))).toMatchObject({ nombre: "noviembre", dia: 30, mensajes: 950, pct: 95, anteriores: [] });
  });

  it("los 30 días del gráfico salen todos, también los que no tuvieron nada", async () => {
    const { supabase, filtros } = base({
      uso_mensual: { data: [fila("2026-12-01", 407, { segundos_audio: 337, imagenes: 24 })] },
      uso_diario: { data: [{ dia: "2026-12-23", mensajes: 12, imagenes: 2, segundos_audio: 40 }, { dia: "2026-11-24", mensajes: 5, imagenes: 0, segundos_audio: 0 }] },
    });
    const c = await leerConsumo(supabase, CORREDOR, new Date("2026-12-23T18:00:00Z"));
    expect(c?.porDia).toHaveLength(30);
    expect(c?.porDia[0]).toMatchObject({ clave: "2026-11-24", nombre: "24", valores: [5], textos: ["5 mensajes"] });
    expect(c?.porDia[1]).toMatchObject({ clave: "2026-11-25", valores: [0], textos: ["Ningún mensaje"] });
    expect(c?.porDia.at(-1)).toMatchObject({ clave: "2026-12-23", titulo: "miércoles 23 de diciembre", valores: [12], detalle: "2 imágenes · 40 s de voz" });
    expect(filtros.uso_diario).toContainEqual(["gte dia", "2026-11-24"]);
  });

  it("a este paso: con meses de antes desde el día 1; en el primer mes, desde el primer mensaje", async () => {
    const dias = { data: [{ dia: "2026-12-14", mensajes: 50, imagenes: 0, segundos_audio: 0 }, { dia: "2026-12-20", mensajes: 40, imagenes: 0, segundos_audio: 0 }] };
    const ahora = new Date("2026-12-23T18:00:00Z");
    const nueva = base({ uso_mensual: { data: [fila("2026-12-01", 90)] }, uso_diario: dias });
    expect((await leerConsumo(nueva.supabase, CORREDOR, ahora))?.paso).toEqual({ tipo: "alcanza", total: 170 });
    const deAntes = base({ uso_mensual: { data: [fila("2026-12-01", 90), fila("2026-11-01", 300)] }, uso_diario: dias });
    expect((await leerConsumo(deAntes.supabase, CORREDOR, ahora))?.paso).toEqual({ tipo: "alcanza", total: 120 });
  });

  it("si la base falla no inventa ceros: contesta null y registra solo el código", async () => {
    const registro = vi.spyOn(console, "error").mockImplementation(() => {});
    const { supabase } = base({ uso_mensual: { error: { code: "57014", message: "detalle interno" } } });
    expect(await leerConsumo(supabase, CORREDOR, new Date("2026-12-23T18:00:00Z"))).toBeNull();
    expect(String(registro.mock.calls[0])).toContain("57014");
    expect(String(registro.mock.calls[0])).not.toContain("interno");
  });
});

describe("a este paso", () => {
  const en = (iso: string, mensajes: number, desde?: number) => aEstePaso({ mensajes, tope: 1000, desde }, new Date(iso), ZONA);

  it("dice en cuánto termina el mes", () => {
    // 23 de diciembre a mediodía: 22,5 días de 31.
    expect(en("2026-12-23T18:00:00Z", 407)).toEqual({ tipo: "alcanza", total: 560 });
  });

  it("si no alcanza, dice qué día llega al tope", () => {
    expect(en("2026-12-16T06:00:00Z", 600)).toEqual({ tipo: "se_pasa", total: 1240, fecha: "2026-12-25" });
  });

  it("en los primeros días todavía no se sabe", () => {
    expect(en("2026-12-03T18:00:00Z", 90)).toEqual({ tipo: "pronto" });
  });

  it("sin mensajes no es que sea pronto: no hay nada que calcular", () => {
    expect(en("2026-12-20T18:00:00Z", 0)).toEqual({ tipo: "nada" });
  });

  it("en el primer mes cuenta desde el día en que empezó, no desde el 1", () => {
    // Empezó el 14: 90 mensajes en 9,5 días, y al mes le quedan 18 contando esos.
    expect(en("2026-12-23T18:00:00Z", 90, 14)).toEqual({ tipo: "alcanza", total: 170 });
    expect(en("2026-12-23T18:00:00Z", 90, 21)).toEqual({ tipo: "pronto" });
    // 700 en 9,5 días: el tope llega el día 27, no el 34 del mes.
    expect(en("2026-12-23T18:00:00Z", 700, 14)).toEqual({ tipo: "se_pasa", total: 1330, fecha: "2026-12-27" });
  });

  it("ya en el tope, lo dice", () => {
    expect(en("2026-12-03T18:00:00Z", 1000)).toEqual({ tipo: "tope" });
  });
});

it("minutos de voz para leer", () => {
  expect(minutosDeVoz(0)).toBe("0 min");
  expect(minutosDeVoz(40)).toBe("40 s");
  expect(minutosDeVoz(337)).toBe("6 min");
});
