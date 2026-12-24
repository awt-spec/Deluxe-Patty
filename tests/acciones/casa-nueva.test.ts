// Agregar una casa y cambiar sus datos por bloques (app/panel/propiedades/nueva/acciones.ts).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ID, estado, formulario, supabaseFalso, type SupabaseFalso } from "./entorno";

vi.mock("next/navigation", () => import("./mocks/navegacion"));
vi.mock("next/cache", () => import("./mocks/cache"));
vi.mock("next/headers", () => import("./mocks/headers"));
vi.mock("next/server", () => import("./mocks/servidor-next"));
vi.mock("@/lib/panel/sesion", () => import("./mocks/sesion"));
vi.mock("@/lib/supabase/admin", () => import("./mocks/admin"));
vi.mock("@/lib/asistente/dependencias", () => import("./mocks/dependencias"));

const { guardarBloqueCasa } = await import("@/app/panel/propiedades/nueva/acciones");

const corredor = { id: ID.deluxe, activo: true, nombre: "Corredora Uno", zona_horaria: "America/Costa_Rica" };
const casa = (extra: Record<string, unknown> = {}) => ({
  id: ID.casa,
  corredor_id: ID.deluxe,
  codigo: "P-001",
  titulo: "Casa de piedra",
  tipo: "casa",
  operacion: "venta",
  precio: 450000,
  moneda: "USD",
  provincia: "San José",
  canton: "Escazú",
  distrito: null,
  zona: "Escazú",
  habitaciones: 3,
  banos: 2.5,
  m2_construccion: 320,
  m2_terreno: 1100,
  descripcion: null,
  amenidades: ["piscina"],
  url_e24: null,
  estado: "activa",
  fotos: [],
  ...extra,
});

let db: SupabaseFalso;
const lacasa = () => db.tablas.propiedades!.find((p) => p.id === ID.casa)!;
const guardadas = () => db.escrituras.filter((e) => e.tabla === "propiedades");

function preparar(propiedades = [casa(), casa({ id: ID.casaAjena, corredor_id: ID.otro })]) {
  db = supabaseFalso({ corredores: [{ id: ID.deluxe, slug: "uno" }, { id: ID.otro, slug: "dos" }], propiedades, conocimiento: [], alertas: [] });
  estado.sesion = { corredor, usuario: { id: ID.usuario, email: "corredora@ejemplo.com" }, supabase: db };
  estado.admin = db;
}
beforeEach(() => preparar());
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("cambiar un bloque de una casa", () => {
  const bloque = (nombre: string, datos: Record<string, string>) => guardarBloqueCasa(formulario({ id: ID.casa, bloque: nombre, ...datos }));

  it("guarda solo lo que cambió, lo dice y se puede deshacer", async () => {
    const r = await bloque("precio", { zona: "Escazú", precio: "430 mil", moneda: "USD" });
    expect(r).toEqual({ ok: true, aviso: "Precio: $430.000.", deshacer: { id: ID.casa, bloque: "precio", vuelta: "si", precio: "450.000" } });
    expect(guardadas()).toEqual([{ tabla: "propiedades", op: "update", filtros: [["corredor_id", ID.deluxe], ["id", ID.casa]], valores: { precio: 430000 } }]);

    const vuelta = await guardarBloqueCasa(formulario(r.ok ? r.deshacer! : {}));
    expect(vuelta).toEqual({ ok: true, aviso: "Listo, quedó como estaba." });
    expect(lacasa().precio).toBe(450000);
  });

  it("con el anuncio puesto, otro precio dice que allá sigue el de antes, igual que el lápiz de la cabecera", async () => {
    const allá = "El anuncio de Encuentra24 sigue con el de antes: cámbialo allá.";
    const anuncio = (estado: string, propiedad_id: string = ID.casa, corredor_id: string = ID.deluxe) => ({ id: `${estado}-${corredor_id}`, corredor_id, propiedad_id, estado });
    db.tablas.anuncios_e24 = [anuncio("activo"), anuncio("eliminado")];
    expect(await bloque("precio", { precio: "430 mil", moneda: "USD" })).toMatchObject({ ok: true, aviso: `Precio: $430.000. ${allá}` });
    // Otro dato no tiene nada que ver con el precio de allá.
    expect(await bloque("medidas", { habitaciones: "4" })).toMatchObject({ ok: true, aviso: "Guardado." });
    // Uno vencido o de otro corredor no lo ve nadie; sin pasar por el panel, basta el enlace.
    db.tablas.anuncios_e24 = [anuncio("vencido"), anuncio("activo", ID.casa, ID.otro)];
    expect(await bloque("precio", { precio: "420 mil", moneda: "USD" })).toMatchObject({ ok: true, aviso: "Precio: $420.000." });
    db.tablas.anuncios_e24 = [];
    lacasa().url_e24 = "https://www.encuentra24.com/costa-rica-es/casa/1";
    expect(await bloque("precio", { precio: "410 mil", moneda: "USD" })).toMatchObject({ ok: true, aviso: `Precio: $410.000. ${allá}` });
  });

  it("al deshacer el paso a lote vuelven también los cuartos y los baños", async () => {
    const r = await bloque("tipo", { operacion: "venta", tipo: "lote" });
    expect(lacasa()).toMatchObject({ tipo: "lote", habitaciones: null, banos: null, m2_construccion: null });
    await guardarBloqueCasa(formulario(r.ok ? r.deshacer! : {}));
    expect(lacasa()).toMatchObject({ tipo: "casa", habitaciones: 3, banos: 2.5, m2_construccion: 320 });
  });

  it("una duda no guarda nada hasta que se confirma, y el error dice en qué campo está", async () => {
    expect(await bloque("precio", { precio: "45.000", moneda: "USD" })).toMatchObject({ ok: false, campo: "precio", seguir: "Sí, es el precio" });
    expect(await bloque("medidas", { banos: "2,3" })).toMatchObject({ ok: false, campo: "banos" });
    expect(guardadas()).toEqual([]);
    expect(await bloque("precio", { precio: "45.000", moneda: "USD", seguro: "si" })).toMatchObject({ ok: true });
    expect(lacasa().precio).toBe(45000);
  });

  it("sin cambios no escribe nada", async () => {
    expect(await bloque("otros", { codigo: "P-001", estado: "activa", url_e24: "" })).toEqual({ ok: true, aviso: "No había cambios." });
    expect(guardadas()).toEqual([]);
  });

  it("un código repetido se dice en su campo; otra falla no se calla", async () => {
    db.errorEn.propiedades = { code: "23505" };
    expect(await bloque("otros", { codigo: "P-002" })).toEqual({ ok: false, error: "Ya tienes otra casa con ese código.", campo: "codigo" });
    const registro = vi.spyOn(console, "error").mockImplementation(() => {});
    db.errorEn.propiedades = { code: "57014", message: "dato secreto" };
    expect(await bloque("otros", { codigo: "P-002" })).toMatchObject({ ok: false, error: expect.stringContaining("vuelve a intentarlo") });
    expect(registro.mock.calls.flat().join(" ")).toContain("error_guardar_casa");
    expect(registro.mock.calls.flat().join(" ")).not.toContain("dato secreto");
    registro.mockRestore();
  });

  it("con datos de otro corredor no hace nada", async () => {
    for (const id of [ID.casaAjena, "", "1 or 1=1"]) {
      expect(await guardarBloqueCasa(formulario({ id, bloque: "precio", precio: "1.000.000", seguro: "si" }))).toMatchObject({ ok: false, error: "No encontré esa casa." });
    }
    expect(await guardarBloqueCasa(formulario({ id: ID.casa, bloque: "corredor_id", corredor_id: ID.otro }))).toMatchObject({ ok: false });
    expect(db.escrituras).toEqual([]);
  });
});

describe("una casa que viene del sitio", () => {
  const delSitio = { codigo: "DP-1A2B3C", tipo: "house", operacion: "sale", precio: 450000, moneda: "USD", titulo: { es: "Casa de piedra" }, provincia: "San José", canton: "Escazú", estado: "available", oculta: false, imagenes: [] };
  let exporta: Record<string, unknown>[];
  beforeEach(() => {
    exporta = [delSitio];
    vi.stubEnv("SITIO_FUENTES", JSON.stringify({ uno: "https://sitio.supabase.co/functions/v1/exportar" }));
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ propiedades: exporta })));
    preparar([casa({ codigo: "DP-1A2B3C" })]);
  });
  const bloque = (nombre: string, datos: Record<string, string>) => guardarBloqueCasa(formulario({ id: ID.casa, bloque: nombre, ...datos }));

  it("el precio no se cambia aquí: se perdería en minutos", async () => {
    expect(await bloque("precio", { precio: "430.000", moneda: "USD" })).toMatchObject({ ok: false, campo: "precio", error: expect.stringContaining("vienen de tu sitio") });
    expect(guardadas()).toEqual([]);
  });

  it("la zona y el estado sí, con «Deshacer»", async () => {
    const zona = await bloque("precio", { zona: "lindora" });
    expect(zona).toEqual({ ok: true, aviso: "Zona: Lindora.", deshacer: { id: ID.casa, bloque: "precio", zona: "Escazú" } });
    expect(lacasa()).toMatchObject({ zona: "Lindora", canton: "Santa Ana" });
    // La importación la respeta porque queda como respuesta de «Ubicación».
    expect(db.tablas.conocimiento).toMatchObject([{ corredor_id: ID.deluxe, respuesta: "Lindora", estado: "activo" }]);

    const puesta = await bloque("otros", { estado: "reservada" });
    expect(puesta).toMatchObject({ ok: true, deshacer: { id: ID.casa, bloque: "otros", estado: "activa" } });
    expect(lacasa().estado).toBe("reservada");
    await guardarBloqueCasa(formulario(puesta.ok ? puesta.deshacer! : {}));
    expect(lacasa().estado).toBe("activa");
  });

  it("la que el sitio ya no lista se edita como cualquiera, pero no se vuelve a ofrecer con su código", async () => {
    exporta = [];
    preparar([casa({ codigo: "DP-1A2B3C", estado: "inactiva" })]);
    expect(await bloque("medidas", { habitaciones: "4" })).toMatchObject({ ok: true });
    expect(await bloque("otros", { estado: "activa" })).toMatchObject({ ok: false, campo: "estado", error: expect.stringContaining("ya no está en tu sitio") });
    expect(lacasa()).toMatchObject({ habitaciones: 4, estado: "inactiva" });
    // Con un código propio sí.
    expect(await bloque("otros", { codigo: "P-014", estado: "activa" })).toMatchObject({ ok: true });
    expect(lacasa()).toMatchObject({ codigo: "P-014", estado: "activa" });
  });
});
