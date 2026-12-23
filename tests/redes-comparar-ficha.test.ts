import { describe, expect, it } from "vitest";
import { corregirConFicha, diferenciasConFicha, fraseDiferencia, type CasaComparable } from "../lib/redes/comparar-ficha";

// Un texto viejo (de otro post, o de antes de bajar el precio) contra lo que dice hoy la ficha. Todo es ficticio.

const casa: CasaComparable = { tipo: "casa", operacion: "venta", precio: 1_250_000, moneda: "USD", habitaciones: 4, banos: 3.5, m2_construccion: 380, m2_terreno: 900 };
const alquiler: CasaComparable = { ...casa, tipo: "apartamento", operacion: "alquiler", precio: 2800, habitaciones: 2, banos: 2, m2_construccion: 145, m2_terreno: null };
const lote: CasaComparable = { tipo: "lote", operacion: "venta", precio: 340_000, moneda: "USD", habitaciones: null, banos: null, m2_construccion: null, m2_terreno: 2400 };

const que = (t: string, c = casa) => diferenciasConFicha(t, c).map((d) => `${d.que}: ${d.dice} → ${d.ficha}`);

describe("El precio del texto contra el de la ficha", () => {
  it("avisa cuando es otro, lo escriba como lo escriba", () => {
    expect(que("Hermosa casa en $900.000")).toEqual(["precio: $900.000 → $1.250.000"]);
    expect(que("Precio: USD 900,000")).toEqual(["precio: USD 900,000 → $1.250.000"]);
    expect(que("La vendo en 900 mil dólares")).toEqual(["precio: 900 mil dólares → $1.250.000"]);
    expect(que("Asking $1.1M")).toEqual(["precio: $1.1M → $1.250.000"]);
    expect(que("Precio de venta 900.000 negociable")).toEqual(["precio: 900.000 → $1.250.000"]);
    expect(que("Le falta un cero: $125.000")).toEqual(["precio: $125.000 → $1.250.000"]);
  });

  it("no avisa si el de la ficha ya está, aunque haya otros montos", () => {
    expect(que("$1.250.000")).toEqual([]);
    expect(que("USD 1,250,000.00")).toEqual([]);
    expect(que("$1,25 millones")).toEqual([]);
    expect(que("Bajó de $1.300.000 a $1.250.000")).toEqual([]);
    expect(que("Casi $1.3 millones")).toEqual([]);
  });

  it("no confunde con el precio las cuotas, la prima, el mantenimiento ni el metro", () => {
    for (const t of [
      "Cuotas desde $4.500 al mes",
      "Mantenimiento de $350",
      "Con prima de $250.000 te la llevas",
      "A $3.289 por m²",
      "Alquilada en $6.000 mensuales",
      "Invierte $20.000 en el jardín y queda perfecta",
      "Escríbeme al wa.me/50688887777 (código DP-07)",
    ]) {
      expect(que(t), t).toEqual([]);
    }
  });

  it("en otra moneda no se puede comparar: no se convierte nada", () => {
    expect(que("₡600.000.000")).toEqual([]);
    expect(que("$350.000", { ...casa, moneda: "CRC", precio: 185_000_000 })).toEqual([]);
    expect(que("₡165.000.000", { ...casa, moneda: "CRC", precio: 185_000_000 })).toEqual(["precio: ₡165.000.000 → ₡185.000.000"]);
    expect(que("165 millones de colones", { ...casa, moneda: "CRC", precio: 185_000_000 })).toEqual(["precio: 165 millones de colones → ₡185.000.000"]);
  });

  it("en un alquiler «al mes» sí es el precio", () => {
    expect(que("$2.500 al mes", alquiler)).toEqual(["precio: $2.500 → $2.800 al mes"]);
    expect(que("$2.800 al mes, mantenimiento $200", alquiler)).toEqual([]);
    expect(que("Depósito de $2.500", alquiler)).toEqual([]);
  });

  it("sin precio en la ficha no hay con qué comparar", () => {
    expect(que("$900.000", { ...casa, precio: null })).toEqual([]);
  });
});

describe("Cuartos, baños y metros", () => {
  it("avisa de cuartos y baños distintos, con número o con palabras", () => {
    expect(que("Casa de 3 habitaciones y 2 baños")).toEqual(["habitaciones: 3 habitaciones → 4 habitaciones", "banos: 2 baños → 3½ baños"]);
    expect(que("Tres amplios dormitorios")).toEqual(["habitaciones: Tres amplios dormitorios → 4 habitaciones"]);
    expect(que("3 bedrooms, 2.5 baths")).toEqual(["habitaciones: 3 bedrooms → 4 habitaciones", "banos: 2.5 baths → 3½ baños"]);
  });

  it("no avisa de formas correctas de decirlo", () => {
    for (const t of [
      "4 habitaciones, 3½ baños",
      "4 cuartos y 3,5 baños",
      "3 baños y medio",
      "3 baños completos y medio baño de visitas",
      "3 baños",
      "Habitación principal con walk-in y 3 habitaciones más",
      "2 habitaciones arriba y 2 habitaciones abajo",
      "Un cuarto de servicio y 2 cuartos de pilas",
      "4 cuartos con 2 cuartos de baño y otros 1,5 baños",
      "A un cuarto de hora del centro",
      "3 parqueos",
    ]) {
      expect(que(t), t).toEqual([]);
    }
  });

  it("los metros se comparan con lo que son: construcción o terreno", () => {
    expect(que("Construcción: 300 m²\nTerreno: 900 m²")).toEqual(["construccion: 300 m² → 380 m² de construcción"]);
    expect(que("300 m2 de construcción en un lote de 800 m2")).toEqual(["construccion: 300 m2 → 380 m² de construcción", "terreno: 800 m2 → 900 m² de terreno"]);
    expect(que("Casa de 300 metros cuadrados")).toEqual(["construccion: 300 metros cuadrados → 380 m² de construcción"]);
    expect(que("Lote de 2.000 m²", lote)).toEqual(["terreno: 2.000 m² → 2.400 m² de terreno"]);
    expect(que("2.000 m² planos", lote)).toEqual(["terreno: 2.000 m² → 2.400 m² de terreno"]);
  });

  it("no avisa de los metros de otras cosas ni de distancias", () => {
    for (const t of [
      "380 m² de construcción y 900 m² de terreno",
      "380 m²",
      "Terraza de 60 m²",
      "120 m² de jardín",
      "A 300 metros del parque",
      "Más de 350 m² de construcción",
      "Bodega de 12 m²",
      "25 m² de cochera",
    ]) {
      expect(que(t), t).toEqual([]);
    }
  });

  it("lo que la ficha no tiene no se compara", () => {
    expect(que("3 cuartos, 2 baños y 200 m² de construcción", lote)).toEqual([]);
  });
});

describe("Corregirlo con lo de la ficha", () => {
  it("cambia solo esa cifra y deja lo demás igual", () => {
    const r = corregirConFicha("Casa de 3 habitaciones en Escazú 🌿\n💰 USD 900.000\n2 baños · 300 m² de construcción\n3 parqueos", casa);
    expect(r.texto).toBe("Casa de 4 habitaciones en Escazú 🌿\n💰 $1.250.000\n3½ baños · 380 m² de construcción\n3 parqueos");
    expect(r.corregidas).toHaveLength(4);
    expect(r.quedan).toEqual([]);
    expect(diferenciasConFicha(r.texto, casa)).toEqual([]);
  });

  it("conserva las palabras y el idioma, y ajusta el plural", () => {
    expect(corregirConFicha("Tres amplios dormitorios", casa).texto).toBe("4 amplios dormitorios");
    expect(corregirConFicha("3 bedrooms and 2 bathrooms", casa).texto).toBe("4 bedrooms and 3.5 bathrooms");
    expect(corregirConFicha("3 dormitorios", { ...casa, habitaciones: 1 }).texto).toBe("1 dormitorio");
    expect(corregirConFicha("$2.500 al mes", alquiler).texto).toBe("$2.800 al mes");
  });

  it("si hay varias y no se sabe cuál es, no adivina: la deja y la avisa", () => {
    const t = "Bajó de $1.400.000 a $1.100.000";
    const r = corregirConFicha(t, casa);
    expect(r.texto).toBe(t);
    expect(r.corregidas).toEqual([]);
    expect(r.quedan.map((d) => d.dice)).toEqual(["$1.400.000 y $1.100.000"]);
  });

  it("lo dice en una frase corta", () => {
    const [d] = diferenciasConFicha("$900.000", casa);
    expect(fraseDiferencia(d)).toBe("Tu texto dice $900.000 y la ficha dice $1.250.000.");
  });

  it("aguanta textos vacíos, larguísimos o raros", () => {
    expect(diferenciasConFicha("", casa)).toEqual([]);
    expect(diferenciasConFicha("🌿".repeat(500), casa)).toEqual([]);
    const largo = "$1.2.3,4..5 m² baños habitaciones ".repeat(200);
    expect(() => corregirConFicha(largo, casa)).not.toThrow();
  });
});
