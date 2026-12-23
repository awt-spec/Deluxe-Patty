import { describe, expect, it } from "vitest";
import { leerZonaBase } from "../lib/agenda/leer-horario";
import { zonaParecida } from "../lib/agenda/zonas";

// De dónde sale el corredor cada día. Con un lugar que no está en la lista no se puede calcular ningún traslado, y nadie se
// enteraba: se guardaba "Narnia" y desaparecían las horas de salida.

describe("la zona parecida a la que se escribió", () => {
  it("encuentra la mal escrita", () => {
    for (const [escrita, zona] of [["Escasu", "Escazú"], ["santana", "Santa Ana"], ["Lindorra", "Lindora"], ["Curidabat", "Curridabat"], ["San Jose", "San José"], ["guachipeli", "Guachipelín"]]) {
      expect(zonaParecida(escrita!), escrita).toBe(zona);
    }
  });

  it("no inventa parecidos", () => {
    for (const escrita of ["Narnia", "Miami", "x", "", "aquí", "mi casa", "https://maps.example"]) expect(zonaParecida(escrita), escrita).toBeNull();
  });
});

describe("el punto de salida", () => {
  it("queda con el nombre de la lista, se escriba como se escriba", () => {
    for (const [escrita, queda] of [["  LINDORA ", "Lindora"], ["Valle del Sol", "Lindora"], ["Condominio en Guachipelín, Escazú", "Guachipelín"], ["Escazú, San José", "Escazú"], ["", null]]) {
      expect(leerZonaBase(escrita!), escrita!).toEqual({ ok: true, zona: queda });
    }
  });

  it("con una que no conoce, sugiere; con una repetida, pide cuál", () => {
    expect(leerZonaBase("Escasu")).toEqual({ ok: false, error: "No conozco «Escasu». ¿Es Escazú?" });
    expect(leerZonaBase("Narnia")).toEqual({ ok: false, error: "No conozco «Narnia». Escribe un lugar de la lista, como Escazú o Santa Ana." });
    expect(leerZonaBase("playa hermosa")).toMatchObject({ ok: false, error: expect.stringMatching(/Playa Hermosa de Garabito o Playa Hermosa de Guanacaste/) });
    // Lo escrito vuelve en el aviso: que no lo llene.
    const largo = leerZonaBase("z".repeat(400));
    expect(largo.ok ? "" : largo.error.length).toBeLessThan(130);
  });
});
