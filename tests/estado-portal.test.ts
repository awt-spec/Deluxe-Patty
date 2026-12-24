// El estado que la corredora le pone en el portal a una casa del sitio, visto desde la importación de cada 10 minutos:
// se respeta mientras exista su marca, el sitio gana si ya no la ofrece y, si las marcas no se pueden leer, nada se vuelve
// a ofrecer a ciegas. (La acción del panel que deja la marca se prueba en tests/acciones/casas-del-sitio.test.ts.)
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ID, supabaseFalso, type SupabaseFalso } from "./acciones/entorno";
import { alAvisarFallas } from "@/lib/monitoreo/fallas";
import { CAMPOS_DEL_SITIO, cambiosQuePisaElSitio, estadoAlImportar, motivoDatosDelSitio, notaDeEstado, type EstadoCasa } from "@/lib/sitio/casa-del-sitio";
import { avisoDelSitio } from "@/lib/sitio/estado-portal";
import { filaDesdeSitio, sincronizarSitio, type CasaSitio } from "@/lib/sitio/importar";
import { claveEstadoPortal, marcarEstado } from "@/lib/sitio/marcas-de-estado";

const HOST = "sitio.supabase.co";
const foto = (n: number) => `https://${HOST}/storage/v1/object/public/property-media/images/casa-${n}.jpg`;

const enSitio = (extra: Partial<CasaSitio> = {}): CasaSitio => ({
  codigo: "DP-1A2B3C",
  titulo: { es: "Casa de prueba en Lindora" },
  operacion: "sale",
  tipo: "house",
  precio: 900000,
  moneda: "USD",
  provincia: "San José",
  canton: "Santa Ana",
  distrito: "Pozos",
  ubicacion: "Lindora",
  imagenes: [],
  estado: "available",
  oculta: false,
  ...extra,
});

let db: SupabaseFalso;
const casa = (codigo = "DP-1A2B3C") => db.tablas.propiedades.find((p) => p.codigo === codigo)!;
const importar = (lista: CasaSitio[] = [enSitio()]) => sincronizarSitio(db as never, { id: ID.deluxe }, lista, HOST);
/** Lo que hace la acción del panel: la marca y el estado. */
async function pone(estado: EstadoCasa, id = ID.casa) {
  await marcarEstado(db as never, ID.deluxe, id, estado);
  db.tablas.propiedades.find((p) => p.id === id)!.estado = estado;
}
/** La base contesta con error al leer `alertas` (escribir sigue igual). */
function sinPoderLeerMarcas() {
  const desde = db.from;
  db.from = (tabla) => {
    const q = desde(tabla);
    if (tabla === "alertas") q.then = ((ok: (r: unknown) => unknown) => Promise.resolve(ok({ data: null, error: { code: "57014", message: "tarde" } }))) as never;
    return q;
  };
}

beforeEach(() => {
  db = supabaseFalso({
    corredores: [
      { id: ID.deluxe, slug: "uno" },
      { id: ID.otro, slug: "dos" },
    ],
    propiedades: [{ id: ID.casa, corredor_id: ID.deluxe, fotos: [], ...filaDesdeSitio(enSitio()) }],
    conocimiento: [],
    alertas: [],
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  alAvisarFallas(null);
});

describe("La importación respeta el estado que puso la corredora", () => {
  it("con la marca puesta no cambia el estado ni escribe nada en cada vuelta, pero los datos siguen llegando", async () => {
    await pone("vendida");
    const antes = db.escrituras.length;
    await importar();
    expect(db.escrituras.length).toBe(antes);
    await importar([enSitio({ precio: 850000, titulo: { es: "Otro título" } })]);
    expect(casa()).toMatchObject({ estado: "vendida", precio: 850000, titulo: "Otro título" });
  });

  it("sin marca manda el sitio, también para volver a ofrecerla", async () => {
    await importar([enSitio({ oculta: true })]);
    expect(casa().estado).toBe("inactiva");
    await importar();
    expect(casa().estado).toBe("activa");
  });

  it.each([
    ["reservada", { estado: "sold" }, "vendida"],
    ["inactiva", { estado: "sold" }, "vendida"],
    ["reservada", { oculta: true }, "inactiva"],
    // Ya la había dado por vendida y el sitio solo la oculta: no se ofrece igual, y "vendida" no se pierde.
    ["vendida", { oculta: true }, "vendida"],
  ] as [EstadoCasa, Partial<CasaSitio>, string][])("marcada «%s» y en el sitio %o: queda «%s» (lo que el sitio ya no ofrece no se ofrece)", async (marca, cambio, queda) => {
    await pone(marca);
    await importar([enSitio(cambio)]);
    expect(casa().estado).toBe(queda);
  });

  it.each([
    ["reservada", "inactiva"],
    ["vendida", "vendida"],
  ] as [EstadoCasa, string][])("marcada «%s» y desaparece del sitio: queda «%s»", async (marca, queda) => {
    await pone(marca);
    await importar([]);
    expect(casa().estado).toBe(queda);
  });

  it("la marca de otro corredor no cuenta, aunque sea sobre la misma casa", async () => {
    db.tablas.alertas.push({ clave: claveEstadoPortal(ID.otro, ID.casa, "vendida"), enviada_at: new Date().toISOString() });
    await importar();
    expect(casa().estado).toBe("activa");
  });

  it("si quedaron dos marcas de la misma casa, gana la última", async () => {
    db.tablas.alertas.push(
      { clave: claveEstadoPortal(ID.deluxe, ID.casa, "vendida"), enviada_at: "2026-02-02T10:00:00Z" },
      { clave: claveEstadoPortal(ID.deluxe, ID.casa, "reservada"), enviada_at: "2026-02-01T10:00:00Z" },
    );
    casa().estado = "vendida";
    await importar();
    expect(casa().estado).toBe("vendida");
  });

  it("si las marcas no se pueden leer, no vuelve a ofrecer nada, lo reporta y el sitio igual puede quitarla", async () => {
    const avisos: string[] = [];
    alAvisarFallas((clave) => avisos.push(clave));
    vi.spyOn(console, "error").mockImplementation(() => {});
    await pone("vendida");
    sinPoderLeerMarcas();
    await importar([enSitio({ precio: 850000 })]);
    expect(casa()).toMatchObject({ estado: "vendida", precio: 850000 });
    expect(avisos).toEqual([`error_marcas_estado_portal:${ID.deluxe}`]);
    casa().estado = "reservada";
    await importar([enSitio({ oculta: true })]);
    expect(casa().estado).toBe("inactiva");
  });

  it("si la marca vendida a mitad de una vuelta, esa vuelta no la pisa", async () => {
    // La importación trabaja con una copia de lo que leyó, como con la base de verdad.
    const desde = db.from;
    db.from = (tabla) => {
      const q = desde(tabla);
      const original = q.then.bind(q);
      q.then = ((ok: (r: unknown) => unknown, mal?: (e: unknown) => unknown) => original((r: unknown) => ok(structuredClone(r)), mal)) as never;
      return q;
    };
    const otra = { id: "60000000-0000-4000-8000-000000000009", corredor_id: ID.deluxe, fotos: [], ...filaDesdeSitio(enSitio({ codigo: "DP-0A0A0A" })) };
    db.tablas.propiedades.unshift(otra);
    // Mientras copia la foto de la primera casa, la corredora marca la segunda.
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        await pone("vendida");
        return new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { "content-type": "image/jpeg" } });
      }),
    );
    await importar([enSitio({ codigo: "DP-0A0A0A", imagenes: [foto(1)] }), enSitio({ precio: 850000 })]);
    expect(fetch).toHaveBeenCalledOnce();
    expect(casa().estado).toBe("vendida");
    await importar([enSitio({ codigo: "DP-0A0A0A", imagenes: [foto(1)] }), enSitio({ precio: 850000 })]);
    expect(casa()).toMatchObject({ estado: "vendida", precio: 850000 });
  });

  it("no borra el enlace de Encuentra24 que guardó la extensión cuando el sitio no lo trae", async () => {
    casa().url_e24 = "https://www.encuentra24.com/costa-rica-es/anuncio/123";
    await importar();
    expect(casa().url_e24).toBe("https://www.encuentra24.com/costa-rica-es/anuncio/123");
    await importar([enSitio({ url_e24: "https://www.encuentra24.com/costa-rica-es/anuncio/456" })]);
    expect(casa().url_e24).toBe("https://www.encuentra24.com/costa-rica-es/anuncio/456");
  });

  it("la zona confirmada trae su cantón y su distrito también en la importación", async () => {
    db.tablas.conocimiento.push({ id: "k1", corredor_id: ID.deluxe, tema: "Ubicación DP-1A2B3C: ¿dónde queda?", respuesta: "Guachipelín", estado: "activo" });
    await importar();
    expect(casa()).toMatchObject({ zona: "Guachipelín", canton: "Escazú", distrito: "San Rafael", provincia: "San José" });
  });
});

describe("Lo que la pantalla de la casa necesita saber", () => {
  const EXPORTACION = `https://${HOST}/functions/v1/exportar`;
  let exporta: CasaSitio[] | null;
  const aviso = (corredorId = ID.deluxe, codigo = "DP-1A2B3C") => avisoDelSitio(db as never, corredorId, { id: ID.casa, codigo });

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
  });

  it("dice que el estado lo puso ella y que el sitio dice otra cosa", async () => {
    expect(await aviso()).toEqual({ estadoTuyo: null, enElSitio: "activa", mandaElSitio: true, distinto: false, nota: null });
    await pone("vendida");
    expect(await aviso()).toEqual({
      estadoTuyo: "vendida",
      enElSitio: "activa",
      mandaElSitio: true,
      distinto: true,
      nota: "La marcaste vendida aquí, pero en tu sitio sigue disponible: cámbiala también allá.",
    });
    exporta = [enSitio({ estado: "sold" })];
    expect(await aviso()).toMatchObject({ distinto: false, nota: null });
  });

  it("si el sitio gana, también lo dice; si no contesta, no lo da por hecho; si ya no la lista, se edita aquí", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await pone("reservada");
    exporta = [enSitio({ oculta: true })];
    expect((await aviso())?.nota).toBe("La marcaste reservada, pero tu sitio la tiene oculta y eso manda.");
    exporta = null;
    expect(await aviso()).toMatchObject({ enElSitio: "sin_leer", mandaElSitio: true, distinto: false, nota: "La marcaste reservada aquí. Revisa que en tu sitio esté igual." });
    exporta = [];
    expect(await aviso()).toMatchObject({ enElSitio: "no_esta", mandaElSitio: false, distinto: false, nota: null });
  });

  it("no dice nada de una casa hecha en el portal ni de un corredor sin sitio conectado", async () => {
    expect(await aviso(ID.deluxe, "P-001")).toBeNull();
    expect(await aviso(ID.otro)).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("Qué datos pisa la importación", () => {
  it("la lista es exactamente lo que escribe la importación, menos el estado y la zona", () => {
    const escribe = Object.keys(filaDesdeSitio(enSitio())!).filter((k) => k !== "estado" && k !== "zona");
    expect(Object.keys(CAMPOS_DEL_SITIO).sort()).toEqual(escribe.sort());
  });

  it("reconoce el mismo dato escrito de otra forma y señala el que sí cambió", () => {
    const guardada = { codigo: "DP-1A2B3C", precio: 1250000, banos: 3.5, titulo: "Casa  en Lindora", descripcion: "Uno\nDos", amenidades: ["piscina", "sala, comedor"], url_e24: null };
    const f = new FormData();
    for (const [k, v] of Object.entries({ codigo: "dp-1a2b3c", precio: "$1.250.000", banos: "3,5", titulo: "Casa en Lindora", descripcion: "Uno\r\nDos ", amenidades: "Piscina\nsala, comedor\n", url_e24: "" })) f.set(k, v);
    expect(cambiosQuePisaElSitio(f, guardada)).toEqual([]);
    f.set("precio", "1.200.000");
    f.set("amenidades", "Piscina");
    expect(cambiosQuePisaElSitio(f, guardada)).toEqual(["precio", "amenidades"]);
    expect(motivoDatosDelSitio(["precio", "amenidades"])).toMatch(/Cambia allá el precio y las comodidades/);
    // Con la palabra del resto del panel.
    expect(motivoDatosDelSitio(["habitaciones", "banos"])).toMatch(/Cambia allá los cuartos y los baños/);
  });

  it("estado: el sitio solo cede ante la marca si la casa sigue disponible allá", () => {
    expect(estadoAlImportar("activa", null)).toBe("activa");
    expect(estadoAlImportar("activa", "reservada")).toBe("reservada");
    expect(estadoAlImportar("vendida", "reservada")).toBe("vendida");
    expect(estadoAlImportar("inactiva", "reservada")).toBe("inactiva");
    expect(notaDeEstado(null, "activa")).toBeNull();
  });
});
