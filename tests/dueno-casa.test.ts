import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { casaDesdeDueno, duenoDeCasa } from "@/lib/panel/dueno-casa";
import { BaseMemoria } from "./acciones/base-memoria";

// La casa que nace de un dueño que firmó, y el dueño que se muestra en la ficha de esa casa.

const anuncio = (x: Partial<Parameters<typeof casaDesdeDueno>[0]> = {}) =>
  casaDesdeDueno({
    url: "https://www.encuentra24.com/costa-rica-es/bienes-raices-venta-de-propiedades-casas/casa/1",
    titulo: "Casa en Escazú",
    zona: "San José provincia, Escazú, San Rafael",
    precio: "350000.00",
    moneda: "USD",
    habitaciones: 3,
    m2_construccion: "220",
    ...x,
  });

describe("la casa que nace del anuncio", () => {
  it("nace pausada, con los datos del anuncio y la zona de la agenda", () => {
    expect(anuncio()).toEqual({
      titulo: "Casa en Escazú",
      tipo: "casa",
      operacion: "venta",
      precio: 350000,
      moneda: "USD",
      zona: "San Rafael de Escazú",
      provincia: "San José",
      canton: "Escazú",
      distrito: "San Rafael",
      habitaciones: 3,
      m2_construccion: 220,
      estado: "inactiva",
    });
  });

  it("lo que no se sabe queda vacío: un precio sin moneda no se toma como dólares", () => {
    expect(anuncio({ moneda: null })).toMatchObject({ precio: null, moneda: "USD" });
    expect(anuncio({ precio: 0, m2_construccion: 0, habitaciones: null })).toMatchObject({ precio: null, m2_construccion: null, habitaciones: null });
    expect(anuncio({ titulo: null }).titulo).toBe("Casa de dueño directo");
    expect(anuncio({ titulo: "x".repeat(200) }).titulo).toHaveLength(120);
  });

  it("el tipo es lo primero que nombra el título, no cualquier palabra suelta", () => {
    const tipo = (titulo: string) => anuncio({ titulo }).tipo;
    expect(tipo("Vendo mi casa con lote de 600 m2")).toBe("casa");
    expect(tipo("Lote en Piedades, urge vender")).toBe("lote");
    expect(tipo("Apto en Rohrmoser")).toBe("apartamento");
    expect(tipo("Finca con casa y establo")).toBe("finca");
    expect(tipo("Local comercial en Lindora")).toBe("local");
    expect(tipo("Oportunidad en Santa Ana")).toBe("casa");
    // Palabras que solo se parecen.
    expect(tipo("Hermosa casa en la localidad de Escazú")).toBe("casa");
    expect(tipo("Excelente localización, lote plano")).toBe("lote");
  });

  it("un anuncio de alquiler no se guarda como venta", () => {
    expect(anuncio({ url: "https://www.encuentra24.com/costa-rica-es/bienes-raices-alquiler-casas/casa/1" }).operacion).toBe("alquiler");
    expect(anuncio({ url: "https://www.encuentra24.com/costa-rica-es/bienes-raices-venta-de-propiedades-casas/casa-que-hoy-esta-en-alquiler/1" }).operacion).toBe("venta");
  });
});

describe("el dueño en la ficha de su casa", () => {
  const YO = "corredor-1";
  const dueno = (x: Record<string, unknown> = {}) => ({ id: "d1", corredor_id: YO, propiedad_id: "casa-1", estado_contacto: "publicada", created_at: "2026-12-01T00:00:00Z", nombre_anunciante: "Ana Mora", telefono: "+50688881234", notas: "Prefiere llamadas.\nEn la tarde.", url: "https://www.encuentra24.com/x", descripcion: "Vendo mi casa.", ...x });
  const leer = (filas: Record<string, unknown>[], casa = "casa-1") =>
    duenoDeCasa(new BaseMemoria({ leads_duenos: filas }, YO).backend as unknown as SupabaseClient, YO, casa);

  it("dice quién es, su teléfono y las notas, con el enlace de vuelta", async () => {
    expect(await leer([dueno()])).toMatchObject({
      id: "d1",
      nombre: "Ana Mora",
      telefono: "+50688881234",
      notas: "Prefiere llamadas.\nEn la tarde.",
      descripcion: "Vendo mi casa.",
      texto: "Dueño: Ana Mora · +506 8888 1234 · Prefiere llamadas. En la tarde.",
      href: "/panel/duenos?etapa=publicada#dueno-d1",
    });
  });

  it("lo que falta no deja huecos; sin nada, lo dice", async () => {
    expect((await leer([dueno({ nombre_anunciante: null, notas: null })]))?.texto).toBe("Dueño: +506 8888 1234");
    expect((await leer([dueno({ nombre_anunciante: null, telefono: null, notas: null })]))?.texto).toBe("Dueño: sin nombre ni teléfono");
  });

  it("una casa sin dueño, o con el dueño de otro corredor, no muestra nada", async () => {
    expect(await leer([dueno()], "casa-2")).toBeNull();
    expect(await leer([dueno({ corredor_id: "otro" })])).toBeNull();
  });
});
