import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { datosPuesta, datosSola, estadoPuesta, leFalta, pasoPedido, PASOS_PUESTA, renglonesPuesta, rutaPuesta, veredictoSola, type PuestaLeida } from "@/lib/panel/puesta";

// Lo que la puesta en marcha y «¿contesta sola?» leen de la base. Lo que importa: una lectura que falla no se confunde con
// «no hay nada».

type Respuesta = { data?: unknown; count?: number | null; error?: { code: string; message: string } | null };

/** Una base que contesta por tabla y por los filtros `eq` de cada consulta. */
function base(contestar: (tabla: string, filtros: Record<string, unknown>) => Respuesta) {
  const consultas: { tabla: string; filtros: Record<string, unknown> }[] = [];
  const from = (tabla: string) => {
    const filtros: Record<string, unknown> = {};
    consultas.push({ tabla, filtros });
    const q: Record<string, unknown> = {};
    for (const m of ["select", "gte", "limit", "order"]) q[m] = () => q;
    q.is = (c: string, v: unknown) => ((filtros[c] = v), q);
    q.eq = (c: string, v: unknown) => ((filtros[c] = v), q);
    q.then = (ok: (r: Respuesta) => unknown, mal?: (e: unknown) => unknown) =>
      Promise.resolve({ data: null, count: null, error: null, ...contestar(tabla, filtros) }).then(ok, mal);
    return q;
  };
  return { supabase: { from } as unknown as SupabaseClient, consultas };
}

const FALLA = { code: "57014", message: "canceling statement due to statement timeout: +506 8888-0001" };

afterEach(() => vi.restoreAllMocks());

describe("cómo le ha ido (30 días)", () => {
  it("cuenta aprobadas, corregidas y no mandadas de su corredor", async () => {
    const { supabase, consultas } = base((_, f) => ({ count: { aprobado: 18, corregido: 2, descartado: 0 }[f.estado_borrador as string] }));
    expect(await veredictoSola(supabase, "c1", "Patty")).toMatchObject({ aprobadas: 18, corregidas: 2, descartadas: 0, total: 20, bien: 90, tono: "lista" });
    expect(consultas.every((c) => c.tabla === "mensajes" && c.filtros.corredor_id === "c1")).toBe(true);
  });

  // Antes, si la base no contestaba, decía «no revisaste respuestas de Patty».
  it("si una lectura falla no dice que no revisó ninguna: contesta null", async () => {
    const registro = vi.spyOn(console, "error").mockImplementation(() => {});
    const { supabase } = base((_, f) => (f.estado_borrador === "corregido" ? { error: FALLA } : { count: 20 }));
    expect(await veredictoSola(supabase, "c1", "Patty")).toBeNull();
    // Al registro solo va el código, nunca el mensaje de la base (puede traer datos de un cliente).
    expect(registro).toHaveBeenCalledTimes(1);
    expect(String(registro.mock.calls[0])).toContain("57014");
    expect(String(registro.mock.calls[0])).not.toContain("8888");
  });
});

describe("lo demás de «¿Lista para contestar sola?»", () => {
  const filas = (tabla: string, f: Record<string, unknown>): Respuesta =>
    tabla === "correcciones" ? { data: [{ id: "k1", original: "Hola!!", corregido: "Buenas tardes" }] } : { count: f.estado_borrador === "pendiente" ? 3 : 128 };

  it("trae lo que espera, lo que contestó sola y lo último que corrigió, de su corredor", async () => {
    const { supabase, consultas } = base(filas);
    expect(await datosSola(supabase, "c1")).toEqual({ pendientes: 3, solas: 128, correcciones: [{ id: "k1", original: "Hola!!", corregido: "Buenas tardes" }] });
    expect(consultas.every((c) => c.filtros.corredor_id === "c1")).toBe(true);
    // Sola es la que salió sin pasar por Revisar: ni aprobada, ni corregida, ni en espera, ni escrita por el corredor.
    expect(consultas.map((c) => c.filtros)).toContainEqual({ corredor_id: "c1", direccion: "saliente", autor: "asistente", estado_borrador: null });
  });

  it("si algo no se pudo leer, no lo muestra como cero", async () => {
    const { supabase } = base((t, f) => (t === "correcciones" ? { error: FALLA } : filas(t, f)));
    await expect(datosSola(supabase, "c1")).rejects.toMatchObject({ codigo: "57014" });
  });
});

const CASA = { id: "a", titulo: "Casa en Escazú", codigo: "DP-01", precio: 100, fotos: [{ url: "x" }] };
const LUNES = { dia_semana: 1, hora_inicio: "08:00:00", hora_fin: "12:00:00" };
const CORREDOR = { id: "c1", tono: "Cordial", reglas_escalamiento: ["quejas"] };
const leer = (filas: Record<string, Respuesta>) => {
  const b = base((tabla) => ({ data: [], ...filas[tabla] }));
  return { ...b, datos: datosPuesta(b.supabase, CORREDOR) };
};

describe("la puesta en marcha, leída de la base", () => {
  it("lee casas, horario y Google de su corredor", async () => {
    const { datos, consultas } = leer({
      propiedades: { data: [CASA] },
      horarios_visitas: { data: [LUNES] },
      google_conexiones: { data: [{ correo: "ana@gmail.com", ultimo_error: null }] },
    });
    const d = await datos;
    expect(d).toMatchObject({ casas: [{ id: "a", fotos: 1 }], franjas: 1, horario: [LUNES], google: true, conexion: { correo: "ana@gmail.com", falla: false } });
    expect(estadoPuesta(d)).toMatchObject({ listos: 6, completa: true });
    expect(consultas.every((c) => c.filtros.corredor_id === "c1")).toBe(true);
  });

  // Antes, con el permiso de Google vencido decía «Todo listo»: solo se sabía entrando a Ajustes.
  it("Google con una falla no está listo: hay que revisarlo", async () => {
    const d = await leer({ propiedades: { data: [CASA] }, horarios_visitas: { data: [LUNES] }, google_conexiones: { data: [{ correo: "ana@gmail.com", ultimo_error: "invalid_grant" }] } }).datos;
    expect(d).toMatchObject({ google: false, conexion: { correo: "ana@gmail.com", falla: true } });
    expect(estadoPuesta(d).hechos).not.toContain("google");
    expect(renglonesPuesta(d).at(-1)).toMatchObject({ paso: "google", estado: "revisar", valor: "La conexión falló" });
  });

  // Antes, si la base no contestaba, pedía agregar casas y poner el horario a quien ya los tenía.
  it.each(["propiedades", "horarios_visitas", "google_conexiones"])("si no se puede leer %s, falla: no dice que no hay nada", async (tabla) => {
    await expect(leer({ [tabla]: { data: null, error: FALLA } }).datos).rejects.toMatchObject({ name: "ErrorDatos", codigo: "57014" });
  });
});

describe("la lista de los seis pasos", () => {
  const nada: PuestaLeida = { casas: [], franjas: 0, horario: [], tono: "", temas: [], google: false, conexion: null };
  const casa = (id: string, precio: number | null, fotos: number) => ({ id, titulo: id, codigo: id, precio, fotos });

  it("sin nada: cinco faltan y Google es opcional", () => {
    expect(renglonesPuesta(nada).map((r) => [r.paso, r.valor, r.estado])).toEqual([
      ["casas", "Ninguna todavía", "falta"],
      ["fichas", "Primero agrega una casa", "falta"],
      ["horario", "Sin horario", "falta"],
      ["tono", "Sin elegir", "falta"],
      ["temas", "Ninguno", "falta"],
      ["google", "Sin conectar", "opcional"],
    ]);
  });

  it("dice lo que hay de verdad en cada uno", () => {
    const r = renglonesPuesta({
      ...nada,
      casas: [casa("a", 100, 3), casa("b", null, 0), casa("c", 100, 0)],
      franjas: 3,
      horario: [LUNES, { ...LUNES, dia_semana: 2 }, { ...LUNES, dia_semana: 3 }],
      tono: "Cordial y profesional, trato de usted, mensajes cortos y claros, sin emojis.",
      temas: ["quejas"],
      google: true,
      conexion: { correo: "ana@gmail.com", falla: false },
    });
    expect(r.map((x) => [x.valor, x.estado])).toEqual([
      ["3 casas", "hecho"],
      ["2 sin fotos · 1 sin precio", "falta"],
      ["Lunes a miércoles", "hecho"],
      ["Cordial y de usted", "hecho"],
      ["1 tema", "hecho"],
      ["ana@gmail.com", "hecho"],
    ]);
  });

  it("con todas las casas completas y un tono escrito a mano", () => {
    const r = renglonesPuesta({ ...nada, casas: [casa("a", 100, 3)], tono: "  Como hablo yo, sin rodeos. " });
    expect(r[0]!.valor).toBe("1 casa");
    expect(r[1]!).toMatchObject({ valor: "Todas completas", estado: "hecho" });
    expect(r[3]!).toMatchObject({ valor: "Con tus palabras", estado: "hecho" });
  });

  // Antes, al llegar al último paso decía «Patty está lista: ya conoce tus casas, tu horario…» con 2 de 6.
  it("lo que falta se dice por su nombre, sin contar Google", () => {
    expect(leFalta(renglonesPuesta(nada))).toEqual(["tus casas", "precio y fotos", "tu horario", "cómo escribe", "tus temas"]);
    expect(leFalta(renglonesPuesta({ ...nada, casas: [casa("a", 1, 1)], franjas: 1, horario: [LUNES], tono: "x", temas: ["quejas"] }))).toEqual([]);
  });

  it("cada paso tiene su dirección; una que no existe abre la guía", () => {
    for (const p of PASOS_PUESTA) expect(pasoPedido(new URL(rutaPuesta(p), "https://x.cr").searchParams.get("paso"))).toBe(p);
    expect(rutaPuesta(null)).toBe("/panel/empezar");
    for (const raro of [undefined, "", "listo", ["casas"], "__proto__"]) expect(pasoPedido(raro)).toBeNull();
  });
});
