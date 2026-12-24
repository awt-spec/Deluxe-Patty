import { describe, expect, it } from "vitest";
import { urlListado } from "../lib/encuentra24/parsear";
import { fichasDeZonas, leerZona, leerZonas, MAX_ZONAS, zonaDeSlug, ZONAS_BUSQUEDA, zonasTexto } from "../lib/panel/ajustes-zonas";

// Las zonas de la búsqueda de dueños: antes se guardaba cualquier texto y se pegaba tal cual a la dirección de Encuentra24.

const slug = (texto: string) => {
  const r = leerZona(texto);
  return r.ok ? r.valor : r.motivo;
};

describe("leer una zona", () => {
  it("entiende el nombre, con o sin tildes y mayúsculas", () => {
    expect(slug("Escazú")).toBe("san-jose-provincia-escazu");
    expect(slug("santa ana")).toBe("san-jose-provincia-santa-ana");
    expect(slug("  MONTES DE OCA ")).toBe("san-jose-provincia-montes-de-oca");
    expect(slug("Santo Domingo")).toBe("heredia-provincia-santo-domingo");
  });

  it("un barrio o un distrito busca en su cantón", () => {
    expect(slug("Lindora")).toBe("san-jose-provincia-santa-ana");
    expect(slug("Guachipelín")).toBe("san-jose-provincia-escazu");
    expect(slug("Ciudad Colón")).toBe("san-jose-provincia-mora");
    expect(slug("Jacó")).toBe("puntarenas-provincia-garabito");
  });

  it("«Escazú, San José» es Escazú; dos zonas juntas se piden por separado", () => {
    expect(slug("Escazú, San José")).toBe("san-jose-provincia-escazu");
    expect(slug("Belén de Heredia")).toBe("heredia-provincia-belen");
    expect(slug("Escazú, Santa Ana")).toMatch(/una por una/);
    expect(slug("San Rafael de Alajuela")).toMatch(/No reconozco/);
  });

  it("saca la zona de una dirección de Encuentra24", () => {
    expect(slug("https://www.encuentra24.com/costa-rica-es/bienes-raices-venta-de-propiedades-casas/san-jose-provincia-escazu?page=2")).toBe("san-jose-provincia-escazu");
    expect(slug("www.encuentra24.com/costa-rica-es/bienes-raices-venta-de-propiedades-casas/heredia-provincia-belen/")).toBe("heredia-provincia-belen");
    expect(slug("san-jose-provincia-curridabat")).toBe("san-jose-provincia-curridabat");
  });

  it("rechaza lo que no es de Encuentra24 o no es una zona, y dice qué hacer", () => {
    expect(slug("https://otro-sitio.test/san-jose-provincia-escazu")).toMatch(/Encuentra24/);
    expect(slug("https://www.encuentra24.com.otro.test/san-jose-provincia-escazu")).toMatch(/Encuentra24/);
    expect(slug("https://www.encuentra24.com/costa-rica-es/bienes-raices-venta-de-propiedades-casas/casa-en-venta/31234567")).toMatch(/no es de una zona/);
    expect(slug("Miami")).toMatch(/No reconozco «Miami»/);
    expect(slug("  ")).toMatch(/Escribe una zona/);
    // Un nombre larguísimo no se repite entero en el aviso.
    expect(slug("x".repeat(400)).length).toBeLessThan(160);
  });
});

describe("la lista que se guarda", () => {
  it("quita repetidas y conserva el orden", () => {
    expect(leerZonas(["san-jose-provincia-escazu", "san-jose-provincia-santa-ana", "san-jose-provincia-escazu"])).toEqual({
      ok: true,
      valor: ["san-jose-provincia-escazu", "san-jose-provincia-santa-ana"],
    });
    expect(leerZonas([])).toEqual({ ok: true, valor: [] });
  });

  it("lo que no sirve se nombra", () => {
    const r = leerZonas(["san-jose-provincia-escazu", "por ahí cerca"]);
    expect(r).toMatchObject({ ok: false });
    expect(!r.ok && r.motivo).toMatch(/«por ahí cerca»/);
  });

  it("no más zonas que páginas lee cada búsqueda", () => {
    const muchas = ZONAS_BUSQUEDA.slice(0, MAX_ZONAS + 1).map((z) => z.slug);
    expect(leerZonas(muchas)).toMatchObject({ ok: false });
    expect(leerZonas(muchas.slice(1))).toMatchObject({ ok: true });
  });
});

describe("cómo se muestran", () => {
  it("con nombre y provincia, también las que no están en la lista", () => {
    expect(zonaDeSlug("san-jose-provincia-escazu")).toMatchObject({ nombre: "Escazú", provincia: "San José" });
    expect(zonaDeSlug("san-jose-provincia")).toMatchObject({ nombre: "Toda la provincia de San José" });
    expect(zonaDeSlug("san-jose-provincia-escazu-san-rafael")).toMatchObject({ nombre: "San Rafael (Escazú)" });
    expect(zonaDeSlug("Escazú")).toBeNull();
  });

  it("las de Heredia con nombre repetido llevan su apellido", () => {
    expect(slug("San Rafael de Heredia")).toBe("heredia-provincia-san-rafael");
    expect(slug("San Rafael de Escazú")).toBe("san-jose-provincia-escazu");
    expect(zonaDeSlug("heredia-provincia-san-rafael")?.nombre).toBe("San Rafael de Heredia");
    expect(zonaDeSlug("heredia-provincia-belen")?.nombre).toBe("Belén");
  });

  it("primero las guardadas (marcadas), luego donde hay casas y no se busca", () => {
    const f = fichasDeZonas(["san-jose-provincia-escazu", "escasu"], ["Escazú", "Belén", "Lindora", "Belén", null, "Quién sabe"]);
    expect(f.map((x) => [x.nombre, x.marcada, x.sirve])).toEqual([
      ["Escazú", true, true],
      ["escasu", true, false],
      ["Belén", false, true],
      ["Santa Ana", false, true],
    ]);
  });

  it("en una frase", () => {
    expect(zonasTexto([])).toBe("ninguna zona");
    expect(zonasTexto(["san-jose-provincia-escazu"])).toBe("Escazú");
    expect(zonasTexto(["san-jose-provincia-escazu", "san-jose-provincia-santa-ana", "heredia-provincia-belen"])).toBe("Escazú, Santa Ana y Belén");
  });

  it("cada zona de la lista da una dirección limpia y distinta", () => {
    const slugs = ZONAS_BUSQUEDA.map((z) => z.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    expect(slugs.every((s) => /^[a-z]+(?:-[a-z]+)*$/.test(s))).toBe(true);
    expect(ZONAS_BUSQUEDA).toHaveLength(84);
    expect(urlListado("bienes-raices-venta-de-propiedades-casas", slugs[1]!, 1)).toBe(
      "https://www.encuentra24.com/costa-rica-es/bienes-raices-venta-de-propiedades-casas/san-jose-provincia-escazu",
    );
  });
});
