import { describe, expect, it } from "vitest";
import { fichaPropiedades } from "../lib/asistente/cerebro";
import { datosSinRespaldo, normalizar } from "../lib/asistente/texto-seguro";
import type { Propiedad } from "../lib/datos/tipos";

const CASA = {
  id: "1",
  codigo: "DP-01",
  titulo: "Casa en Escazú",
  tipo: "casa",
  operacion: "venta",
  precio: 450000,
  moneda: "USD",
  provincia: null,
  canton: "Escazú",
  distrito: null,
  zona: "Escazú",
  habitaciones: 3,
  banos: 2.5,
  m2_construccion: 280,
  m2_terreno: 500,
  descripcion: "Cuota de mantenimiento ₡85.000 al mes.",
  amenidades: [],
  url_e24: null,
  estado: "activa",
} satisfies Propiedad;

const FUENTES = [fichaPropiedades([CASA]), "Hola, ¿cuánto cuesta la de Escazú?"];
const revisar = (texto: string, fuentes = FUENTES) => datosSinRespaldo(texto, fuentes);

describe("datosSinRespaldo", () => {
  it("el precio de la ficha pasa, se escriba como se escriba", () => {
    for (const t of ["Cuesta $450,000.", "Está en USD 450.000.", "Cuesta 450 mil dólares.", "Son US$450000.", "Precio: 450.000 USD"]) {
      expect(revisar(t), t).toEqual([]);
    }
  });

  it("un monto que no está en la ficha no pasa", () => {
    expect(revisar("Se la puedo dejar en $420,000.")).toEqual(["$420,000"]);
    expect(revisar("Los impuestos son ₡250.000 al año.")).toEqual(["₡250.000"]);
    expect(revisar("Unos 3 millones de colones de traspaso.")).toEqual(["3 millones de colones"]);
  });

  it("lo que enseñó el corredor respalda su monto", () => {
    expect(revisar("El mantenimiento es de ₡85.000 al mes.")).toEqual([]);
  });

  it("los números que no son dinero ni fechas no se tocan", () => {
    expect(revisar("Tengo 2 casas que le sirven: 3 habitaciones, 2½ baños y 280 m² de construcción.")).toEqual([]);
    expect(revisar("El código es DP-01.")).toEqual([]);
    expect(revisar("Tiene 2-3 parqueos y 1/2 baño de visitas.")).toEqual([]);
  });

  it("una fecha, hora o día que no está en las fuentes no pasa", () => {
    expect(revisar("¿Le parece el martes a las 3 pm?")).toEqual(expect.arrayContaining(["martes", "a las 3", "3 pm"]));
    expect(revisar("Puede ser el 15 de enero.")).toEqual(["15 de enero"]);
    expect(revisar("Nos vemos el 15/01/2027 a las 10:30.")).toEqual(expect.arrayContaining(["15/01/2027", "10:30"]));
  });

  it("la fecha que dijo el cliente o que armó el código sí pasa", () => {
    expect(revisar("Con gusto, el sábado lo vemos.", [...FUENTES, "¿Puedo ir el sábado?"])).toEqual([]);
    expect(revisar("Su visita es el martes 22 de diciembre, 10:00 a. m.", [...FUENTES, "Martes 22 de diciembre, 10:00 a. m."])).toEqual([]);
  });

  it("sin cifras ni fechas, nada que revisar", () => {
    expect(revisar("Con gusto, ¿qué día le queda mejor?")).toEqual([]);
  });
});

describe("normalizar", () => {
  it("quita tildes y une las formas de a. m. y p. m.", () => {
    expect(normalizar("Sábado 10:00 a. m.")).toBe("sabado 10:00 am");
    expect(normalizar("3 P.M.")).toBe("3 pm");
  });
});
