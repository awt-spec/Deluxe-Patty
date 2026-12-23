// Una casa que viene del sitio web (código DP-XXXXXX): lo que la corredora marca en el portal no se deshace con la
// importación de cada 10 minutos, y lo que el sitio va a volver a escribir no se deja cambiar en silencio.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ID, estado, formulario, redirigeA, supabaseFalso, type SupabaseFalso } from "./entorno";

vi.mock("next/navigation", () => import("./mocks/navegacion"));
vi.mock("next/cache", () => import("./mocks/cache"));
vi.mock("next/headers", () => import("./mocks/headers"));
vi.mock("next/server", () => import("./mocks/servidor-next"));
vi.mock("@/lib/panel/sesion", () => import("./mocks/sesion"));
vi.mock("@/lib/supabase/admin", () => import("./mocks/admin"));
vi.mock("@/lib/asistente/dependencias", () => import("./mocks/dependencias"));

const casas = await import("@/app/panel/propiedades/acciones");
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
const marcar = (valor: string, extra: Record<string, string> = {}) => redirigeA(casas.cambiarEstado(formulario({ id: ID.casa, estado: valor, ...extra })));

/** El formulario tal como lo manda la pantalla: cada dato como se ve, más lo que la persona cambió. */
function comoSeVe(cambios: Record<string, string> = {}) {
  const c = casa() as Record<string, unknown>;
  const n = (v: unknown) => (v == null ? "" : String(v).replace(".", ","));
  return formulario({
    id: ID.casa,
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
    expect(decodeURIComponent(await marcar("vendida"))).toBe(`/panel/propiedades/${ID.casa}?aviso=Listo, queda como vendida. Si en tu sitio sigue publicada, cámbiala también allá.`);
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
    expect(decodeURIComponent(await marcar("activa", { volver_a: "lista" }))).toBe("/panel/propiedades?aviso=Listo, la casa vuelve a estar en oferta.");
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
    expect(decodeURIComponent(await marcar("activa"))).toMatch(aviso);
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
    expect(decodeURIComponent(await marcar("vendida"))).toMatch(/No se pudo cambiar el estado/);
    expect(casa().estado).toBe("activa");
  });

  it("con una casa de otro corredor o un estado inventado no se escribe nada", async () => {
    await redirigeA(casas.cambiarEstado(formulario({ id: ID.casaAjena, estado: "vendida" })));
    await marcar("regalada");
    expect(db.escrituras).toEqual([]);
  });

  it("una casa hecha en el portal cambia como siempre, sin marca", async () => {
    casa().codigo = "P-001";
    expect(decodeURIComponent(await marcar("vendida"))).toMatch(/aviso=Estado actualizado\.$/);
    expect(casa().estado).toBe("vendida");
    expect(claves()).toEqual([]);
  });
});

describe("Casa del sitio: el formulario no deja perder lo que se escribe", () => {
  const guardar = (f: FormData) => casas.guardarPropiedad(null, f);

  it("tal como se ve no hay cambios: guarda sin tocar nada", async () => {
    expect(decodeURIComponent(await redirigeA(guardar(comoSeVe())))).toMatch(/aviso=Guardado\.$/);
    expect(db.escrituras).toEqual([]);
  });

  it.each([
    [{ precio: "850000" }, "el precio"],
    [{ precio: "850.000", descripcion: "Otra descripción" }, "el precio y la descripción"],
    [{ titulo: "Título de la corredora", banos: "4", amenidades: "piscina" }, "el título, los baños y las amenidades"],
  ])("un dato que pone el sitio no se guarda: dice cuál y dónde se cambia (%o)", async (cambios, nombres) => {
    const r = await guardar(comoSeVe({ ...cambios, estado: "vendida" }));
    expect(r?.motivo).toBe(`Los datos de esta casa vienen de tu sitio. Cambia allá ${nombres} y en unos minutos se pone al día aquí; si lo cambias aquí, se pierde.`);
    expect(r?.datos).toMatchObject(cambios);
    expect(db.escrituras).toEqual([]);
  });

  it("no deja cambiar el código (la importación crearía la casa otra vez)", async () => {
    expect((await guardar(comoSeVe({ codigo: "MI-CASA" })))?.motivo).toMatch(/El código de esta casa es el de tu sitio/);
    expect(db.escrituras).toEqual([]);
  });

  it("el estado sí se guarda, con su marca, aunque la pantalla no mande los datos del sitio", async () => {
    await redirigeA(guardar(comoSeVe({ estado: "reservada" })));
    await importar();
    expect(casa().estado).toBe("reservada");
    await redirigeA(guardar(formulario({ id: ID.casa, estado: "vendida" })));
    await importar();
    expect(casa().estado).toBe("vendida");
  });

  it("la zona sí se guarda y la importación la respeta, con su cantón y su distrito", async () => {
    await redirigeA(guardar(comoSeVe({ zona: "guachipelin" })));
    expect(casa()).toMatchObject({ zona: "Guachipelín", canton: "Escazú", distrito: "San Rafael" });
    await importar();
    expect(casa()).toMatchObject({ zona: "Guachipelín", canton: "Escazú", distrito: "San Rafael", estado: "activa" });
  });

  it("si el sitio ya no lista la casa, se edita como cualquier otra (y con otro código vuelve a ser del portal)", async () => {
    exporta = [];
    await importar();
    expect(casa().estado).toBe("inactiva");
    expect((await guardar(comoSeVe({ precio: "850000", estado: "activa" })))?.motivo).toMatch(/ya no está en tu sitio/);
    await redirigeA(guardar(comoSeVe({ precio: "850000", estado: "activa", codigo: "P-014" })));
    await importar();
    expect(casa()).toMatchObject({ codigo: "P-014", precio: 850000, estado: "activa" });
  });

  it("con una casa de otro corredor no hace nada", async () => {
    await redirigeA(guardar(formulario({ id: ID.casaAjena, estado: "vendida" })));
    expect(db.escrituras).toEqual([]);
  });
});

describe("Casa del sitio: las fotos de allá y su orden", () => {
  const delSitio = (n: number) => `https://${HOST}/storage/v1/object/public/property-media/images/casa-${n}.jpg`;
  const copia = (n: number) => `https://fotos.publicas/${ID.deluxe}/${ID.casa}/originales/web-${n}.jpg`;
  const propia = (n: number) => `https://fotos.publicas/${ID.deluxe}/${ID.casa}/originales/${n}-abc.jpg`;
  const urls = () => (casa().fotos as { url: string }[]).map((f) => f.url);
  const mover = (url: string, accion: string) => redirigeA(casas.ordenarFoto(formulario({ id: ID.casa, url, accion })));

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
    ["quitar una del sitio", copia(1), "quitar"],
    ["cambiar el orden de las del sitio", copia(2), "principal"],
    ["poner una propia antes que las del sitio", propia(3), "subir"],
  ])("%s se perdería en minutos: no se guarda y se dice dónde se cambia", async (_que, url, accion) => {
    const destino = await mover(url, accion);
    // El aviso va antes del ancla: detrás del # el navegador no lo lee y la persona no se entera.
    expect(destino).toMatch(new RegExp(`^/panel/propiedades/${ID.casa}\\?aviso=[^#]+#fotos$`));
    expect(decodeURIComponent(destino)).toMatch(/Las fotos del sitio y su orden se cambian en tu sitio/);
    expect(db.escrituras).toEqual([]);
  });

  it("las que subió aquí sí se ordenan y se quitan, y la importación lo respeta", async () => {
    expect(await mover(propia(4), "subir")).toBe(`/panel/propiedades/${ID.casa}#fotos`);
    await importar();
    expect(urls()).toEqual([copia(1), copia(2), propia(4), propia(3)]);
    await mover(propia(3), "quitar");
    await importar();
    expect(urls()).toEqual([copia(1), copia(2), propia(4)]);
    // Y la versión mejorada de una foto del sitio no se pierde.
    expect((casa().fotos as { mejorada_url?: string }[])[0].mejorada_url).toBe("https://fotos.publicas/m1.jpg");
  });

  it("si el sitio ya no lista la casa, sus fotos se ordenan como en cualquier otra", async () => {
    exporta = [];
    await mover(copia(2), "principal");
    expect(urls().slice(0, 2)).toEqual([copia(2), copia(1)]);
  });

  it("lo que pasó con una foto hecha con IA también se avisa donde se lee (antes del ancla)", async () => {
    const destino = await redirigeA(casas.amueblarFoto(formulario({ id: ID.casa, url: copia(1) })));
    expect(destino).toMatch(new RegExp(`^/panel/propiedades/${ID.casa}\\?aviso=[^#]+#fotos$`));
  });

  it("en una casa del portal no se le pregunta nada al sitio", async () => {
    casa().codigo = "P-001";
    casa().fotos = [
      { url: propia(3), orden: 1 },
      { url: propia(4), orden: 2 },
    ];
    await mover(propia(4), "principal");
    expect(urls()).toEqual([propia(4), propia(3)]);
    expect(fetch).not.toHaveBeenCalled();
  });
});
