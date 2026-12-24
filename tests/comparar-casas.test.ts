import { describe, expect, it } from "vitest";
import {
  compararCasas,
  cuantoCumple,
  leerCasas,
  leerCliente,
  MAXIMO,
  notaDePrecios,
  repartir,
  rutaDeComparar,
  sugerirCasas,
  textoParaWhatsapp,
  type CasaElegida,
  type Comparacion,
} from "../lib/crm/comparar-casas";
import { hoyEn } from "../lib/crm/lista-casas";
import type { Busca } from "../lib/crm/perfil";
import { AHORA, armar, casa, cliente, visita, ZONA } from "./casas-base";

// Comparar casas: qué gana en cada renglón, qué tiene una que las otras no, qué cumple de lo que busca un cliente y qué se le manda.

const HOY = hoyEn(AHORA, ZONA);
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const todas = armar({
  casas: [
    casa({ id: "k1", codigo: "P-001", titulo: "Casa en Escazú" }),
    casa({ id: "k2", codigo: "P-002", titulo: "Casa en Santa Ana", zona: "Santa Ana", canton: "Santa Ana", precio: 450_000, habitaciones: 4, banos: 4.5, m2_construccion: 300, m2_terreno: 350 }),
    casa({ id: "k3", codigo: "P-003", titulo: "Lote en Atenas", tipo: "lote", zona: "Atenas", canton: "Atenas", precio: 60_000_000, moneda: "CRC", habitaciones: null, banos: null, m2_construccion: null, m2_terreno: 1200 }),
    casa({ id: "k4", codigo: "P-004", titulo: "Apartamento en Sabana", tipo: "apartamento", operacion: "alquiler", zona: "Sabana", canton: "San José", precio: 1500, m2_terreno: null }),
    casa({ id: "k5", codigo: "P-005", titulo: "Casa sin precio", precio: null }),
    casa({ id: "k6", codigo: "P-006", titulo: "Casa pausada", estado: "inactiva", precio: 480_000 }),
  ],
  clientes: [cliente("Laura", { nombre: "Laura Méndez", propiedad_interes_id: "k1" })],
  visitas: [visita("v1", "Laura", -1, "confirmada")],
});
const elegir = (...pares: [string, string[]?][]): CasaElegida[] => pares.map(([id, comodidades = []]) => ({ casa: todas.find((c) => c.id === id)!, comodidades }));
const renglon = (c: Comparacion, nombre: string) => c.partes.flatMap((p) => p.renglones).find((r) => r.nombre === nombre);
const textos = (c: Comparacion, nombre: string) => renglon(c, nombre)?.celdas.map((x) => x.texto);
const comparar = (e: CasaElegida[], busca?: Busca) => compararCasas(e, HOY, busca ? { nombre: "Laura", busca } : null);

describe("cuáles se comparan, en la dirección", () => {
  it("hasta cuatro, sin repetidas ni cosas que no sean de una casa", () => {
    const cinco = [1, 2, 3, 4, 5].map(uuid);
    expect(leerCasas(`${uuid(1)},${uuid(1)},x, ${uuid(2)}`)).toEqual([uuid(1), uuid(2)]);
    expect(leerCasas(cinco.join(","))).toHaveLength(MAXIMO);
    expect(leerCasas([uuid(3), uuid(4)])).toEqual([uuid(3)]);
    expect(leerCasas(undefined)).toEqual([]);
    expect(leerCliente("1 or 1=1")).toBeNull();
    expect(leerCliente(uuid(9))).toBe(uuid(9));
  });

  it("se arma y se vuelve a leer igual", () => {
    expect(rutaDeComparar([])).toBe("/panel/propiedades/comparar");
    const ruta = rutaDeComparar([uuid(1), uuid(2)], uuid(9));
    const p = new URL(ruta, "http://x").searchParams;
    expect([leerCasas(p.get("casas")!), leerCliente(p.get("cliente")!)]).toEqual([[uuid(1), uuid(2)], uuid(9)]);
  });
});

describe("con cuáles compararla", () => {
  const ids = (s: ReturnType<typeof sugerirCasas>) => s.map((x) => x.casa.id);
  it("primero las que se parecen, y solo las que están en oferta y no se eligieron", () => {
    const [k1] = todas;
    const s = sugerirCasas(todas, [k1!], null);
    expect(ids(s)).not.toContain("k1");
    expect(ids(s)).not.toContain("k6");
    // La que está en la misma zona y la de precio parecido, antes que un lote en colones o un alquiler.
    expect(ids(s).slice(0, 2).sort()).toEqual(["k2", "k5"]);
    expect(s.find((x) => x.casa.id === "k2")!.porque).toBe("Precio parecido");
    expect(s.find((x) => x.casa.id === "k5")!.porque).toBe("También en Escazú");
    expect(ids(s).at(-1)).toBe("k4");
  });

  it("para un cliente, primero las que le sirven", () => {
    const [primera] = sugerirCasas(todas, [], { operacion: "alquiler" });
    expect(primera).toMatchObject({ casa: { id: "k4" }, porque: "Le sirve" });
  });
});

describe("lado a lado", () => {
  it("marca la más barata y dice cuánto más piden las otras", () => {
    const c = comparar(elegir(["k1"], ["k2"]));
    expect(renglon(c, "Precio")!.celdas).toEqual([
      { texto: "$500.000", detalle: "$50.000 más" },
      { texto: "$450.000", detalle: "La más barata", mejor: true },
    ]);
    expect(renglon(c, "Construcción")!.celdas).toEqual([
      { texto: "250 m²", detalle: "50 m² menos" },
      { texto: "300 m²", detalle: "La más grande", mejor: true },
    ]);
    expect(renglon(c, "Terreno")!.celdas[0]).toEqual({ texto: "400 m²", detalle: "El más grande", mejor: true });
    expect(textos(c, "Baños")).toEqual(["2½", "4½"]);
    expect(c.nota).toBeNull();
  });

  it("nunca pasa de una moneda a otra ni compara una venta con una renta", () => {
    const monedas = comparar(elegir(["k1"], ["k3"]));
    expect(renglon(monedas, "Precio")!.celdas).toEqual([{ texto: "$500.000" }, { texto: "₡60.000.000" }]);
    expect(monedas.nota).toMatch(/dólares y en colones/);
    // El metro de una casa y el de un lote no son lo mismo: se dice de qué es cada uno.
    expect(renglon(monedas, "Por metro cuadrado")!.celdas.map((x) => x.detalle)).toEqual(["de construcción", "de terreno"]);

    const negocios = comparar(elegir(["k1"], ["k4"]));
    expect(renglon(negocios, "Precio")!.celdas).toEqual([{ texto: "$500.000" }, { texto: "$1.500 al mes" }]);
    expect(negocios.nota).toMatch(/en venta y en alquiler/);
    expect(notaDePrecios(elegir(["k1"], ["k5"]).map((e) => e.casa))).toBeNull();
  });

  it("dos a la par arriba se marcan las dos, sin decir que una es «la que más»", () => {
    const c = comparar(elegir(["k1"], ["k4"], ["k2"]));
    expect(renglon(c, "Cuartos")!.celdas).toEqual([{ texto: "3", detalle: null }, { texto: "3", detalle: null }, { texto: "4", detalle: "La que más tiene", mejor: true }]);
    const par = comparar(elegir(["k2"], ["k1"], ["k5"]));
    expect(renglon(par, "Terreno")!.celdas).toEqual([{ texto: "350 m²", detalle: "50 m² menos" }, { texto: "400 m²", detalle: null, mejor: true }, { texto: "400 m²", detalle: null, mejor: true }]);
  });

  it("sin el dato lo dice, y no gana nadie si solo una lo trae", () => {
    const c = comparar(elegir(["k1"], ["k5"]));
    expect(renglon(c, "Precio")!.celdas).toEqual([{ texto: "$500.000" }, { texto: null }]);
    const lote = comparar(elegir(["k1"], ["k3"]));
    expect(textos(lote, "Cuartos")).toEqual(["3", "No aplica"]);
    expect(textos(lote, "Tipo")).toEqual(["Casa", "Lote"]);
    // Entre dos casas, el tipo no ayuda a escoger.
    expect(renglon(c, "Tipo")).toBeUndefined();
  });

  it("las comodidades: lo que solo tiene una, lo que comparten algunas y lo que tienen todas", () => {
    expect(repartir([["Piscina", "Terraza"], ["piscina", "Ascensor"], ["Terraza", "Piscina ", "Gimnasio"]])).toEqual({
      solo: [[], ["Ascensor"], ["Gimnasio"]],
      algunas: [["Terraza"], [], ["Terraza"]],
      todas: ["Piscina"],
    });
    const c = comparar(elegir(["k1", ["Piscina", "Terraza"]], ["k2", ["Piscina"]]));
    expect(textos(c, "Solo esta tiene")).toEqual(["Terraza", "Nada distinto"]);
    expect(renglon(c, "Comparte con otra")).toBeUndefined();
    expect(c.todas).toEqual(["Piscina"]);
    // Ninguna tiene anotadas: no se dice nada de ninguna.
    expect(renglon(comparar(elegir(["k1"], ["k2"])), "Solo esta tiene")).toBeUndefined();
  });

  it("cómo van: días, interesados y visitas; las ofertas solo si hay", () => {
    const c = comparar(elegir(["k1"], ["k2"]));
    expect(textos(c, "Interesados")).toEqual(["1", "Ninguno"]);
    expect(renglon(c, "Interesados")!.celdas[0]!.detalle).toBe("Laura Méndez");
    expect(renglon(c, "Mejor oferta")).toBeUndefined();
    expect(renglon(c, "Estado")).toBeUndefined();
    expect(textos(comparar(elegir(["k1"], ["k6"])), "Estado")).toEqual(["Disponible", "Pausada"]);
  });
});

describe("para un cliente", () => {
  const busca: Busca = { operacion: "venta", tipo: "casa", zonas: ["Escazú", "Belén"], presupuesto_max: 470_000, moneda: "USD", habitaciones: 3 };
  const c = comparar(elegir(["k1"], ["k2"], ["k3"], ["k5"]), busca);
  const suyos = c.partes.find((p) => p.id === "busca")!;

  it("dice punto por punto qué cumple cada una, con las mismas reglas con que se proponen", () => {
    expect(c.partes[0]).toBe(suyos);
    expect(suyos.nombre).toBe("Lo que busca Laura");
    expect(renglon(c, "En Escazú o Belén")!.celdas.map((x) => x.cumple)).toEqual(["si", "no", "no", "si"]);
    expect(renglon(c, "Hasta $470.000")!.celdas).toEqual([
      { texto: "Se pasa $30.000", detalle: expect.stringMatching(/^7.% más$/), cumple: "casi" },
      { texto: "$20.000 menos", cumple: "si" },
      { texto: "Está en colones", cumple: "no-se" },
      { texto: "Sin precio", cumple: "no-se" },
    ]);
    expect(renglon(c, "3 cuartos o más")!.celdas.map((x) => x.cumple)).toEqual(["si", "si", "no-se", "si"]);
  });

  it("la cuenta de cada una", () => {
    expect(cuantoCumple(suyos.renglones, 0)).toEqual({ cumple: 5, de: 5 });
    expect(cuantoCumple(suyos.renglones, 1)).toEqual({ cumple: 4, de: 5 });
    expect(cuantoCumple(suyos.renglones, 2)).toEqual({ cumple: 1, de: 5 });
  });

  it("si no se ha anotado qué busca, no se inventa nada", () => {
    expect(comparar(elegir(["k1"], ["k2"]), {}).partes.map((p) => p.id)).toEqual(["casa", "va"]);
  });
});

describe("el mensaje para WhatsApp", () => {
  const texto = textoParaWhatsapp(elegir(["k1", ["Piscina", "Seguridad 24/7"]], ["k2", ["Piscina", "Terraza"]], ["k6", ["Ascensor"]]), "Laura");

  it("lleva las casas con sus datos, lo que solo tiene una y lo que tienen las dos", () => {
    expect(texto).toBe(
      [
        "Hola, Laura. Te paso estas 2 opciones para que las compares:",
        "*1. Casa en Escazú*\n• Precio: $500.000\n• Zona: Escazú\n• Medidas: 3 cuartos, 2½ baños, 250 m² de construcción y 400 m² de terreno\n• Solo esta tiene: seguridad 24/7\n• Código: P-001",
        "*2. Casa en Santa Ana*\n• Precio: $450.000\n• Zona: Santa Ana\n• Medidas: 4 cuartos, 4½ baños, 300 m² de construcción y 350 m² de terreno\n• Solo esta tiene: terraza\n• Código: P-002",
        "Las dos tienen: piscina.",
        "¿Cuál te gustaría ver primero?",
      ].join("\n\n"),
    );
  });

  it("las comodidades van en minúscula, menos las siglas y los nombres", () => {
    const t = textoParaWhatsapp(elegir(["k1", ["Piscina", "Terraza techada", "A/C"]], ["k2", ["BBQ", "WiFi"]]), null);
    expect(t).toContain("• Solo esta tiene: piscina, terraza techada y A/C\n");
    expect(t).toContain("• Solo esta tiene: BBQ y WiFi\n");
  });

  it("nunca cuenta quién preguntó, cuántas visitas lleva ni manda una pausada o vendida", () => {
    expect(texto).not.toMatch(/Méndez|visita|interesad|días|P-006|Ascensor/i);
  });

  it("dice «al mes» en un alquiler y no inventa un precio que falta", () => {
    const t = textoParaWhatsapp(elegir(["k4"], ["k5"]), null);
    expect(t).toContain("• Alquiler: $1.500 al mes");
    expect(t).toContain("• Precio: te lo confirmo");
    expect(t).toContain("• Zona: Sabana, San José");
    expect(t.startsWith("Te paso estas 2 opciones")).toBe(true);
  });
});
