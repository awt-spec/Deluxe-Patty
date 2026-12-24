// Una casa que viene del sitio web (código DP-XXXXXX): lo que la corredora marca en el portal no se deshace con la
// importación de cada 10 minutos, y lo que el sitio va a volver a escribir no se deja cambiar en silencio.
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
const { ordenarFotosCasa, quitarFotosCasa } = await import("@/app/panel/propiedades/[id]/acciones");
const { filaDesdeSitio, sincronizarSitio } = await import("@/lib/sitio/importar");
type CasaSitio = import("@/lib/sitio/importar").CasaSitio;

const HOST = "sitio.supabase.co";
const EXPORTACION = `https://${HOST}/functions/v1/exportar`;
const corredor = { id: ID.deluxe, activo: true, nombre: "Corredora Uno", zona_horaria: "America/Costa_Rica" };

const enSitio = (extra: Partial<CasaSitio> = {}): CasaSitio => ({
  codigo: "DP-1A2B3C",
  titulo: { es: "Casa de prueba en Lindora" },
  descripcion: { es: "Casa amplia,\ncon jardín." },
  operacion: "sale",
  tipo: "house",
  precio: 900000,
  moneda: "USD",
  provincia: "San José",
  canton: "Santa Ana",
  distrito: "Pozos",
  ubicacion: "Lindora",
  habitaciones: 3,
  banos: 3.5,
  m2_construccion: 300.5,
  m2_terreno: 500,
  amenidades: ["pool", "Sala, comedor y terraza"],
  imagenes: [],
  estado: "available",
  oculta: false,
  ...extra,
});

/** Lo que contesta la exportación del sitio cuando el panel la lee en vivo (null: el sitio no contesta). */
let exporta: CasaSitio[] | null;
let db: SupabaseFalso;

beforeEach(() => {
  exporta = [enSitio()];
  vi.stubEnv("SITIO_FUENTES", JSON.stringify({ uno: EXPORTACION }));
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      if (!exporta) throw new TypeError("sin red");
      return Response.json({ propiedades: exporta });
    }),
  );
  const filas = {
    corredores: [
      { id: ID.deluxe, slug: "uno" },
      { id: ID.otro, slug: "dos" },
    ],
    propiedades: [
      { id: ID.casa, corredor_id: ID.deluxe, fotos: [], ...filaDesdeSitio(enSitio()) },
      { id: ID.casaAjena, corredor_id: ID.otro, fotos: [], ...filaDesdeSitio(enSitio({ codigo: "DP-9Z8Y7X" })) },
    ],
    conocimiento: [],
    alertas: [],
  };
  // La misma base para la sesión y para el backend: así se ve lo que de verdad queda guardado.
  db = supabaseFalso(filas);
  estado.sesion = { corredor, usuario: { id: ID.usuario, email: "corredora@ejemplo.com" }, supabase: db };
  estado.admin = db;
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const casa = () => db.tablas.propiedades.find((p) => p.id === ID.casa)!;
const claves = () => db.tablas.alertas.map((a) => String(a.clave));
const importar = (lista: CasaSitio[] = exporta ?? []) => sincronizarSitio(db as never, { id: ID.deluxe }, lista, HOST);
/** Lo que contestó: el aviso, o por qué no. */
const dicho = async (r: Promise<Awaited<ReturnType<typeof guardarBloqueCasa>>>) => {
  const x = await r;
  return x.ok ? x.aviso : x.error;
};
const marcar = (valor: string) => dicho(guardarBloqueCasa(formulario({ id: ID.casa, bloque: "otros", estado: valor })));

/** Todos los datos tal como se ven, más lo que la persona cambió. */
function comoSeVe(cambios: Record<string, string> = {}) {
  const c = casa() as Record<string, unknown>;
  const n = (v: unknown) => (v == null ? "" : String(v).replace(".", ","));
  return formulario({
    id: ID.casa,
    bloque: "otros",
    codigo: String(c.codigo),
    estado: String(c.estado),
    titulo: String(c.titulo),
    tipo: String(c.tipo),
    operacion: String(c.operacion),
    precio: n(c.precio),
    moneda: String(c.moneda),
    provincia: String(c.provincia ?? ""),
    canton: String(c.canton ?? ""),
    distrito: String(c.distrito ?? ""),
    zona: String(c.zona ?? ""),
    habitaciones: n(c.habitaciones),
    banos: n(c.banos),
    m2_construccion: n(c.m2_construccion),
    m2_terreno: n(c.m2_terreno),
    amenidades: (c.amenidades as string[]).join("\n"),
    // El navegador manda los saltos de línea como \r\n.
    descripcion: String(c.descripcion ?? "").replace(/\n/g, "\r\n"),
    url_e24: String(c.url_e24 ?? ""),
    ...cambios,
  });
}

describe("Casa del sitio: el estado que pone la corredora se queda", () => {
  it.each(["vendida", "reservada", "inactiva"])("marcada «%s» en el portal, la importación no la vuelve a ofrecer", async (nuevo) => {
    await marcar(nuevo);
    expect(casa().estado).toBe(nuevo);
    await importar();
    await importar();
    expect(casa().estado).toBe(nuevo);
    expect(claves()).toEqual([`estado_portal:${ID.deluxe}:${ID.casa}:${nuevo}`]);
  });

  it("los demás datos siguen llegando del sitio, y el aviso dice que allá sigue publicada", async () => {
    expect(await marcar("vendida")).toBe("Listo, queda como vendida. Si en tu sitio sigue publicada, cámbiala también allá.");
    await importar([enSitio({ precio: 850000 })]);
    expect(casa()).toMatchObject({ estado: "vendida", precio: 850000 });
  });

  it("de reservada a vendida queda una sola marca: la última", async () => {
    await marcar("reservada");
    await marcar("vendida");
    expect(claves()).toEqual([`estado_portal:${ID.deluxe}:${ID.casa}:vendida`]);
    await importar();
    expect(casa().estado).toBe("vendida");
  });

  it("al volver a ofrecerla se quita la marca y manda otra vez el sitio", async () => {
    await marcar("vendida");
    expect(await marcar("activa")).toBe("Listo, la casa vuelve a estar en oferta.");
    expect(casa().estado).toBe("activa");
    expect(claves()).toEqual([]);
    await importar([enSitio({ oculta: true })]);
    expect(casa().estado).toBe("inactiva");
    await importar();
    expect(casa().estado).toBe("activa");
  });

  it.each([
    ["vendida", { estado: "sold" }, /Tu sitio la tiene vendida: ponla disponible allá/],
    ["oculta", { oculta: true }, /Tu sitio la tiene oculta: ponla disponible allá/],
    ["fuera del sitio", null, /Esta casa ya no está en tu sitio\. Publícala allá/],
  ])("si el sitio la tiene %s, no se vuelve a ofrecer desde aquí y se dice por qué", async (_como, cambio, aviso) => {
    await marcar("inactiva");
    exporta = cambio ? [enSitio(cambio)] : [];
    expect(await marcar("activa")).toMatch(aviso);
    expect(casa().estado).toBe("inactiva");
    // La marca sí se quita: cuando el sitio la vuelva a ofrecer, aquí vuelve sola.
    expect(claves()).toEqual([]);
    await importar([enSitio()]);
    expect(casa().estado).toBe("activa");
  });

  it("si el sitio no contesta, se le hace caso a la corredora", async () => {
    await marcar("inactiva");
    exporta = null;
    await marcar("activa");
    expect(casa().estado).toBe("activa");
  });

  it("si la marca no se puede guardar, la casa no cambia y se dice", async () => {
    db.errorEn.alertas = { code: "XX000" };
    expect(await marcar("vendida")).toMatch(/No se pudo cambiar el estado/);
    expect(casa().estado).toBe("activa");
  });

  it("con una casa de otro corredor o un estado inventado no se escribe nada", async () => {
    await guardarBloqueCasa(formulario({ id: ID.casaAjena, bloque: "otros", estado: "vendida" }));
    await marcar("regalada");
    expect(db.escrituras).toEqual([]);
  });

  it("una casa hecha en el portal cambia como siempre, sin marca", async () => {
    casa().codigo = "P-001";
    expect(await marcar("vendida")).toBe("Quedó como vendida.");
    expect(casa().estado).toBe("vendida");
    expect(claves()).toEqual([]);
  });
});

describe("Casa del sitio: no se deja perder lo que se escribe", () => {

  it("tal como se ve no hay cambios: guarda sin tocar nada", async () => {
    expect(await dicho(guardarBloqueCasa(comoSeVe()))).toBe("No había cambios.");
    expect(db.escrituras).toEqual([]);
  });

  it.each([
    [{ precio: "850000" }, "el precio"],
    [{ precio: "850.000", descripcion: "Otra descripción" }, "el precio y la descripción"],
    [{ titulo: "Título de la corredora", banos: "4", amenidades: "piscina" }, "el título, los baños y las comodidades"],
  ])("un dato que pone el sitio no se guarda: dice cuál y dónde se cambia (%o)", async (cambios, nombres) => {
    expect(await guardarBloqueCasa(comoSeVe({ ...cambios, estado: "vendida" }))).toEqual({
      ok: false,
      campo: Object.keys(cambios)[0],
      error: `Los datos de esta casa vienen de tu sitio. Cambia allá ${nombres} y en unos minutos se pone al día aquí; si lo cambias aquí, se pierde.`,
    });
    expect(db.escrituras).toEqual([]);
  });

  it("no deja cambiar el código (la importación crearía la casa otra vez)", async () => {
    expect(await guardarBloqueCasa(comoSeVe({ codigo: "MI-CASA" }))).toMatchObject({ ok: false, error: expect.stringContaining("El código de esta casa es el de tu sitio") });
    expect(db.escrituras).toEqual([]);
  });

  it("el estado sí se guarda, con su marca, aunque la pantalla no mande los datos del sitio", async () => {
    await guardarBloqueCasa(comoSeVe({ estado: "reservada" }));
    await importar();
    expect(casa().estado).toBe("reservada");
    await marcar("vendida");
    await importar();
    expect(casa().estado).toBe("vendida");
  });

  it("la zona sí se guarda y la importación la respeta, con su cantón y su distrito", async () => {
    await guardarBloqueCasa(comoSeVe({ zona: "guachipelin" }));
    expect(casa()).toMatchObject({ zona: "Guachipelín", canton: "Escazú", distrito: "San Rafael" });
    await importar();
    expect(casa()).toMatchObject({ zona: "Guachipelín", canton: "Escazú", distrito: "San Rafael", estado: "activa" });
  });

  it("si el sitio ya no lista la casa, se edita como cualquier otra (y con otro código vuelve a ser del portal)", async () => {
    exporta = [];
    await importar();
    expect(casa().estado).toBe("inactiva");
    const bloque = (nombre: string, datos: Record<string, string>) => guardarBloqueCasa(formulario({ id: ID.casa, bloque: nombre, ...datos }));
    expect(await bloque("precio", { precio: "850.000", moneda: "USD" })).toMatchObject({ ok: true });
    expect(await marcar("activa")).toMatch(/ya no está en tu sitio/);
    expect(await bloque("otros", { codigo: "P-014", estado: "activa" })).toMatchObject({ ok: true });
    await importar();
    expect(casa()).toMatchObject({ codigo: "P-014", precio: 850000, estado: "activa" });
  });
});

describe("Casa del sitio: las fotos de allá y su orden", () => {
  const delSitio = (n: number) => `https://${HOST}/storage/v1/object/public/property-media/images/casa-${n}.jpg`;
  const copia = (n: number) => `https://fotos.publicas/${ID.deluxe}/${ID.casa}/originales/web-${n}.jpg`;
  const propia = (n: number) => `https://fotos.publicas/${ID.deluxe}/${ID.casa}/originales/${n}-abc.jpg`;
  const urls = () => (casa().fotos as { url: string }[]).map((f) => f.url);
  const ordenar = (...orden: string[]) => ordenarFotosCasa(formulario({ id: ID.casa, orden: JSON.stringify(orden) }));
  const quitar = (url: string) => quitarFotosCasa(formulario({ id: ID.casa, urls: JSON.stringify([url]) }));

  beforeEach(() => {
    exporta = [enSitio({ imagenes: [delSitio(1), delSitio(2)] })];
    casa().fotos = [
      { url: copia(1), fuente: delSitio(1), orden: 1, mejorada_url: "https://fotos.publicas/m1.jpg" },
      { url: copia(2), fuente: delSitio(2), orden: 2 },
      { url: propia(3), orden: 3 },
      { url: propia(4), orden: 4 },
    ];
  });

  it.each([
    ["quitar una del sitio", () => quitar(copia(1))],
    ["cambiar el orden de las del sitio", () => ordenar(copia(2), copia(1), propia(3), propia(4))],
    ["poner una propia antes que las del sitio", () => ordenar(copia(1), propia(3), copia(2), propia(4))],
  ])("%s se perdería en minutos: no se guarda y se dice dónde se cambia", async (_que, hacer) => {
    expect(await hacer()).toMatchObject({ ok: false, error: expect.stringContaining("Las fotos del sitio y su orden se cambian en tu sitio") });
    expect(db.escrituras).toEqual([]);
  });

  it("las que subió aquí sí se ordenan y se quitan, y la importación lo respeta", async () => {
    expect(await ordenar(copia(1), copia(2), propia(4), propia(3))).toMatchObject({ ok: true });
    await importar();
    expect(urls()).toEqual([copia(1), copia(2), propia(4), propia(3)]);
    await quitar(propia(3));
    await importar();
    expect(urls()).toEqual([copia(1), copia(2), propia(4)]);
    // Y la versión mejorada de una foto del sitio no se pierde.
    expect((casa().fotos as { mejorada_url?: string }[])[0].mejorada_url).toBe("https://fotos.publicas/m1.jpg");
  });

  it("si el sitio ya no lista la casa, sus fotos se ordenan como en cualquier otra", async () => {
    exporta = [];
    await ordenar(copia(2), copia(1), propia(3), propia(4));
    expect(urls().slice(0, 2)).toEqual([copia(2), copia(1)]);
  });

  it("en una casa del portal no se le pregunta nada al sitio", async () => {
    casa().codigo = "P-001";
    casa().fotos = [
      { url: propia(3), orden: 1 },
      { url: propia(4), orden: 2 },
    ];
    await ordenar(propia(4), propia(3));
    expect(urls()).toEqual([propia(4), propia(3)]);
    expect(fetch).not.toHaveBeenCalled();
  });
});
