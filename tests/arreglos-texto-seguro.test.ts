import { describe, expect, it } from "vitest";
import { datosSinRespaldo } from "../lib/asistente/texto-seguro";

// Regresiones de la QA sobre datosSinRespaldo: fechas, horas y montos que el modelo inventa y deben quedar en Revisar.
const FICHA = "Casa en Escazú DP-012345, precio USD 450,000, 3 habitaciones, 2.5 baños, 250 m² de construcción";
const VISITA = "Visita agendada: jueves 15 de enero a las 10:00; otra opción 11:30";
const F = [FICHA, VISITA];
const revisar = (texto: string, fuentes = F) => datosSinRespaldo(texto, fuentes);

describe("una fecha u hora vale solo si aparece entera en las fuentes", () => {
  it("'5 de enero' no se respalda con '15 de enero'", () => {
    expect(revisar("Le confirmo la visita el 5 de enero")).toEqual(["5 de enero"]);
  });

  it("'1:30' no se respalda con '11:30' ni 'a las 1' con 'a las 10'", () => {
    expect(revisar("Le espero a la 1:30")).toContain("1:30");
    expect(revisar("Nos vemos a las 1")).toContain("a las 1");
  });

  it("lo que sí está entero sigue pasando", () => {
    expect(revisar("Le confirmo el jueves 15 de enero a las 10:00")).toEqual([]);
    expect(revisar("Ahí nos vemos el 15 de enero a las 10")).toEqual([]);
    expect(revisar("También tengo la opción de las 11:30")).toEqual([]);
    expect(revisar("Le espero a las 10:00", ["Visita: martes, 10:00am"])).toEqual([]);
  });

  it("la hora con otra preposición se respalda por el número: 'desde las 10' con 'a las 10:00'", () => {
    expect(revisar("Le espero desde las 10")).toEqual([]);
  });
});

describe("fechas y días en inglés", () => {
  for (const t of ["We can visit on Monday", "See you on January 20", "The visit is on Friday the 16th", "How about Dec 3?", "On the 3rd of May", "See you at 3"]) {
    it(t, () => expect(revisar(t)).not.toEqual([]));
  }

  it("el día que dijo el cliente en inglés pasa", () => {
    expect(revisar("Sure, Monday works", [...F, "Can I go on Monday?"])).toEqual([]);
  });

  it("sin falsos positivos en texto normal en inglés", () => {
    expect(revisar("The house has 3 bedrooms and an ocean view")).toEqual([]);
    expect(revisar("You may want to see it soon")).toEqual([]);
  });
});

describe("otras formas de fecha y hora", () => {
  for (const t of [
    "La visita es el 2027-01-20",
    "Le espero a las 15h",
    "Le espero a las tres de la tarde",
    "Le espero a la una y media",
    "La visita es el 1ro de febrero",
    "La visita es el 1° de febrero",
    "La visita es Febrero 20",
    "La visita es el 16.01.2027",
    "Puede venir los sábados",
    "Atendemos los domingos",
    "Le espero el sáb 17",
    "Le espero el 20 ene",
    "Puede venir entre las 2 y las 4",
    "Puede venir después de las 5",
    "Le espero a la 1",
  ]) {
    it(t, () => expect(revisar(t)).not.toEqual([]));
  }

  describe("sin falsos positivos", () => {
    for (const t of [
      "A las 3 habitaciones les entra luz natural",
      "La casa está cerca a las 2 universidades",
      "Tiene vista al mar 3 habitaciones arriba",
      "A las dos casas les falta pintura",
      "Entre las 2 opciones, la de Escazú es mejor",
      "Está a 15 minutos del centro, a 4.5 km",
      "Construida en 2019, febrero 2027 se entrega la otra",
      "Tiene 1/2 baño y 2-3 parqueos",
      "Tiene 3 1/2 baños",
    ]) {
      it(t, () => expect(revisar(t)).toEqual([]));
    }
  });
});

describe("un monto vale solo si las fuentes lo dan como dinero", () => {
  it("un número de m² o de cuartos no respalda un monto", () => {
    expect(revisar("La cuota de mantenimiento es de $250 al mes")).toEqual(["$250"]);
    expect(revisar("El parqueo extra cuesta USD 3 por hora")).toEqual(["USD 3"]);
  });

  it("el precio de la ficha y lo que dijo el cliente con 'mil' o 'millones' sí respaldan", () => {
    expect(revisar("Cuesta $450,000")).toEqual([]);
    expect(revisar("Cuesta 450 mil dólares")).toEqual([]);
    expect(revisar("Con $400,000 le busco opciones", [...F, "Tengo 400 mil de presupuesto"])).toEqual([]);
    expect(revisar("Cuesta ₡250 millones", ["Lote, precio ₡250.000.000"])).toEqual([]);
  });

  for (const t of ["Cuesta ¢85.000.000", "Cuesta $US 485.000", "Cuesta U$S 485.000", "Cuesta U$D 485.000", "The price is 485,000 dollars", "Cuesta 485.000 dls", "Cuesta 485.000 dlls"]) {
    it(`otra marca de moneda: ${t}`, () => expect(revisar(t)).not.toEqual([]));
  }

  it("con esas marcas, el precio de la ficha pasa", () => {
    for (const t of ["Cuesta $US 450.000", "Cuesta U$S 450.000", "The price is 450,000 dollars", "Cuesta 450.000 dls"]) {
      expect(revisar(t), t).toEqual([]);
    }
    expect(revisar("Cuesta ¢85.000", ["Mantenimiento ₡85.000 al mes"])).toEqual([]);
  });
});

describe("una hora no se respalda con un conteo de las fuentes", () => {
  it("«las 3 habitaciones» en la ficha no respalda «a las 3»", async () => {
    const { datosSinRespaldo } = await import("../lib/asistente/texto-seguro");
    expect(datosSinRespaldo("Te espero el sábado a las 3", ["Descripción: las 3 habitaciones tienen aire", "sábado"])).toContain("a las 3");
    expect(datosSinRespaldo("Te espero a las 3", ["Cliente: ¿puede a las 3?"])).toEqual([]);
  });
});
