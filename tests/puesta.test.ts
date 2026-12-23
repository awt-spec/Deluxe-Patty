import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { contarPatty, rangoCerebro, type MensajeLeido } from "@/lib/panel/cerebro-cifras";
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
    for (const m of ["select", "gte", "limit", "order", "or"]) q[m] = () => q;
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

// «En 30 días» se dice en Ajustes, en la puesta en marcha, en Cerebro de IA y en Inicio: los mismos mensajes, el mismo número.
describe("la misma cuenta que Cerebro de IA", () => {
  type Fila = MensajeLeido & { corredor_id: string; conversaciones: { contactos: { es_corredor: boolean } } };
  const AHORA = new Date("2026-12-23T16:00:00Z"); // miércoles 23, 10 a. m. en Costa Rica
  const CR = "America/Costa_Rica";
  let n = 0;
  const fila = (cuando: string, estado_borrador: string | null, { delCorredor = false, ...parte }: Partial<Fila> & { delCorredor?: boolean } = {}): Fila => ({
    id: `m${++n}`,
    corredor_id: "c1",
    conversacion_id: "v1",
    created_at: new Date(cuando).toISOString(),
    direccion: "saliente",
    autor: "asistente",
    intencion: null,
    estado_borrador,
    estado_entrega: "entregado",
    conversaciones: { contactos: { es_corredor: delCorredor } },
    ...parte,
  });

  /** Una tabla de mensajes que aplica los filtros como la base: también los de tablas unidas y los `or`. */
  function tabla(filas: Fila[]) {
    const valor = (f: unknown, camino: string) => camino.split(".").reduce<unknown>((o, c) => (o as Record<string, unknown> | null)?.[c], f) ?? null;
    const cumple = (f: Fila, condicion: string) => {
      const [columna, operador, v] = condicion.split(".") as [string, string, string];
      const real = valor(f, columna);
      if (operador === "is" && v === "null") return real === null;
      // Como en SQL: comparar con un vacío nunca da verdadero.
      if (operador === "neq") return real !== null && real !== v;
      throw new Error(`filtro que esta prueba no conoce: ${condicion}`);
    };
    const from = (t: string) => {
      const reglas: ((f: Fila) => boolean)[] = [];
      const q: Record<string, unknown> = {};
      for (const m of ["select", "order", "limit"]) q[m] = () => q;
      q.eq = (c: string, v: unknown) => (reglas.push((f) => valor(f, c) === v), q);
      q.is = (c: string, v: unknown) => (reglas.push((f) => valor(f, c) === v), q);
      q.gte = (c: string, v: string) => (reglas.push((f) => String(valor(f, c)) >= v), q);
      q.or = (condiciones: string) => (reglas.push((f) => condiciones.split(",").some((c) => cumple(f, c))), q);
      q.then = (ok: (r: Respuesta) => unknown, mal?: (e: unknown) => unknown) => {
        const suyas = t === "mensajes" ? filas.filter((f) => reglas.every((r) => r(f))) : [];
        return Promise.resolve({ data: t === "mensajes" ? null : [], count: suyas.length, error: null }).then(ok, mal);
      };
      return q;
    };
    return { from } as unknown as SupabaseClient;
  }
  const enCerebro = (filas: Fila[]) =>
    contarPatty(
      filas.filter((f) => f.corredor_id === "c1" && !f.conversaciones.contactos.es_corredor),
      rangoCerebro("30", AHORA, CR),
    );

  it("cuenta días completos: lo de hace 30 días a las 2 de la tarde ya quedó atrás", async () => {
    // Las 24 horas por 30 empezarían el 23 de noviembre a las 10 a. m.; los 30 días con hoy, el 24 a medianoche.
    const filas = [fila("2026-11-23T20:00:00Z", "aprobado"), fila("2026-11-24T06:30:00Z", "aprobado"), fila("2026-12-23T15:00:00Z", "corregido")];
    const v = await veredictoSola(tabla(filas), "c1", "Patty", AHORA, CR);
    expect(v).toMatchObject({ aprobadas: 1, corregidas: 1, descartadas: 0, total: 2 });
    expect(enCerebro(filas)).toMatchObject({ iguales: 1, corregidas: 1, revisadas: 2 });
  });

  it("los días son los de la zona del corredor", async () => {
    // 12:30 a. m. del 24 en Panamá; todavía 11:30 p. m. del 23 en Costa Rica.
    const db = tabla([fila("2026-11-24T05:30:00Z", "aprobado"), fila("2026-11-24T05:30:00Z", null)]);
    expect(await veredictoSola(db, "c1", "Patty", AHORA, "America/Panama")).toMatchObject({ aprobadas: 1 });
    expect(await datosSola(db, "c1", AHORA, "America/Panama")).toMatchObject({ solas: 1 });
    expect(await veredictoSola(db, "c1", "Patty", AHORA, CR)).toMatchObject({ aprobadas: 0 });
    expect(await datosSola(db, "c1", AHORA, CR)).toMatchObject({ solas: 0 });
  });

  it("lo que no le llegó al cliente no cuenta como aprobado: nunca lo leyó", async () => {
    const no = { estado_entrega: "fallido" };
    const filas = [
      fila("2026-12-20T15:00:00Z", "aprobado"),
      fila("2026-12-20T15:00:00Z", "aprobado", { estado_entrega: null }),
      fila("2026-12-20T15:00:00Z", "aprobado", no),
      fila("2026-12-20T15:00:00Z", "corregido", no),
      fila("2026-12-20T15:00:00Z", "descartado", { estado_entrega: null }),
      fila("2026-12-20T15:00:00Z", null),
      fila("2026-12-20T15:00:00Z", null, no),
    ];
    expect(await veredictoSola(tabla(filas), "c1", "Patty", AHORA, CR)).toMatchObject({ aprobadas: 2, corregidas: 0, descartadas: 1, total: 3 });
    expect(await datosSola(tabla(filas), "c1", AHORA, CR)).toMatchObject({ solas: 1 });
    expect(enCerebro(filas)).toMatchObject({ iguales: 2, corregidas: 0, noMandadas: 1, revisadas: 3, solas: 1, noLlegaron: 3 });
  });

  // El plan del día y los avisos se guardan igual que una respuesta: antes salían como «Contestó sola».
  it("lo que le escribe al propio corredor no es contestarle a un cliente", async () => {
    const filas = [
      fila("2026-12-20T15:00:00Z", null),
      fila("2026-12-21T13:00:00Z", null, { delCorredor: true }),
      fila("2026-12-22T13:00:00Z", null, { delCorredor: true }),
      fila("2026-12-22T14:00:00Z", null, { autor: "corredor" }),
      fila("2026-12-22T14:00:00Z", null, { autor: "cliente", direccion: "entrante" }),
      fila("2026-12-22T14:00:00Z", null, { corredor_id: "c2" }),
      fila("2026-12-22T14:00:00Z", "aprobado", { corredor_id: "c2" }),
    ];
    expect(await datosSola(tabla(filas), "c1", AHORA, CR)).toMatchObject({ solas: 1 });
    expect(await veredictoSola(tabla(filas), "c1", "Patty", AHORA, CR)).toMatchObject({ total: 0 });
    expect(enCerebro(filas)).toMatchObject({ solas: 1, contestados: 1, revisadas: 0 });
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
    expect(consultas.map((c) => c.filtros)).toContainEqual({ corredor_id: "c1", "conversaciones.contactos.es_corredor": false, direccion: "saliente", autor: "asistente", estado_borrador: null });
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
