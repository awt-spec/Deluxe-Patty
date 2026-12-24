import { describe, expect, it } from "vitest";
import { detallePedido, loQuePiden, tipoDeAnuncio, tituloPedido, zonasDe, type CasaActiva, type ClientePide, type DuenoConLugar, type Pedido } from "@/lib/panel/duenos-demanda";

// "Lo que piden y no tienes" en Dueños directos (informe de captación, 5.1).

const url = (categoria = "bienes-raices-venta-de-propiedades-casas") => `https://www.encuentra24.com/costa-rica-es/${categoria}/casa-de-prueba/1`;
const cliente = (id: string, busca: ClientePide["busca"], extra: Partial<ClientePide> = {}): ClientePide => ({ id, nombre: id, etapa: "interesado", busca, ...extra });
const casa = (extra: Partial<CasaActiva> = {}): CasaActiva => ({ operacion: "venta", tipo: "casa", precio: 300_000, moneda: "USD", zona: "Escazú", canton: "Escazú", habitaciones: 3, ...extra });
const dueno = (lugar: string | null, estado_contacto = "nuevo", categoria?: string): DuenoConLugar => ({ lugar, url: url(categoria), estado_contacto });
const pedir = (clientes: ClientePide[], casas: CasaActiva[] = [], duenos: DuenoConLugar[] = []) => loQuePiden({ clientes, casas, duenos });

describe("quién cuenta", () => {
  it("solo clientes activos que dijeron algo y a los que ninguna casa activa les sirve", () => {
    const r = pedir(
      [
        cliente("sin-casa", { operacion: "venta", zonas: ["Santa Ana"], tipo: "casa" }),
        cliente("ya-tiene", { operacion: "venta", zonas: ["Escazú"], tipo: "casa", presupuesto_max: 350_000 }),
        cliente("no-le-alcanza", { operacion: "venta", zonas: ["Escazú"], tipo: "casa", presupuesto_max: 150_000 }),
        cliente("cerro", { operacion: "venta", zonas: ["Santa Ana"] }, { etapa: "cerrado" }),
        cliente("perdido", { operacion: "venta", zonas: ["Santa Ana"] }, { etapa: "perdido" }),
        cliente("no-dijo", {}),
        cliente("sin-busca", null),
      ],
      [casa()],
    );
    expect(r.clientes).toBe(2);
    expect(r.pedidos.map((p) => [tituloPedido(p), p.clientes.map((c) => c.id)])).toEqual([
      ["Casa en Escazú", ["no-le-alcanza"]],
      ["Casa en Santa Ana", ["sin-casa"]],
    ]);
  });

  it("junta a los que piden lo mismo aunque lo hayan escrito distinto; el que pide dos zonas se cuenta una vez", () => {
    const r = pedir([
      cliente("a", { operacion: "venta", zonas: ["escazu"], tipo: "Casa", presupuesto_max: 450_000, moneda: "USD" }),
      cliente("b", { operacion: "venta", zonas: ["Escazú", "Santa Ana"], tipo: "casa", presupuesto_max: 300_000, moneda: "USD" }),
      cliente("c", { operacion: "alquiler", zonas: ["Escazú"], tipo: "casa" }),
    ]);
    expect(r.clientes).toBe(3);
    expect(r.pedidos.map((p) => [tituloPedido(p), p.operacion, p.clientes.length])).toEqual([
      ["Casa en Escazú", "venta", 2],
      ["Casa en Escazú", "alquiler", 1],
      ["Casa en Santa Ana", "venta", 1],
    ]);
  });

  it("las zonas que piden los mismos van en un solo pedido; si alguien más pide una de ellas, esa va aparte", () => {
    const b = { operacion: "venta" as const, tipo: "casa", presupuesto_max: 700_000 };
    const varias = cliente("a", { ...b, zonas: ["Belén", "Heredia", "La Ribera"] });
    expect(pedir([varias]).pedidos.map((p) => [tituloPedido(p), detallePedido(p)])).toEqual([["Casa en Belén, Heredia o La Ribera", "Comprar · hasta $700.000"]]);
    expect(pedir([varias, cliente("b", { ...b, zonas: ["Heredia"] })]).pedidos.map((p) => [tituloPedido(p), p.clientes.length])).toEqual([
      ["Casa en Heredia", 2],
      ["Casa en Belén o La Ribera", 1],
    ]);
  });
});

describe("los dueños de esa zona", () => {
  const busca = { operacion: "venta" as const, zonas: ["Escazú"], tipo: "casa" };

  const cuantos = (b: ClientePide["busca"], duenos: DuenoConLugar[]) => pedir([cliente("a", b)], [], duenos).pedidos[0]!.zonas.map((z) => z.duenos);

  it("los que no han firmado, también en los barrios de ese cantón", () => {
    const duenos = [dueno("Escazú"), dueno("Guachipelín", "respondio"), dueno("Santa Ana"), dueno("Escazú", "captado"), dueno("Escazú", "descartado"), dueno(null)];
    expect(cuantos(busca, duenos)).toEqual([2]);
  });

  it("si piden un barrio no se ofrece uno de otro barrio, ni una casa a quien quiere un lote o alquilar", () => {
    const duenos = [dueno("Escazú")];
    expect(cuantos({ ...busca, zonas: ["Guachipelín"] }, duenos)).toEqual([0]);
    expect(cuantos({ ...busca, tipo: "lote" }, duenos)).toEqual([0]);
    expect(cuantos({ ...busca, operacion: "alquiler" }, duenos)).toEqual([0]);
    expect(cuantos({ tipo: "casa" }, duenos)).toEqual([]);
  });

  it("primero lo que más piden y, si empatan, donde ya hay un dueño", () => {
    const r = pedir([cliente("a", { zonas: ["Moravia"] }), cliente("b", { zonas: ["Santa Ana"] }), cliente("c", { tipo: "casa" })], [], [dueno("Santa Ana")]);
    expect(r.pedidos.map((p) => p.zonas.map((z) => z.nombre))).toEqual([["Santa Ana"], ["Moravia"], []]);
  });

  it("el número y el filtro de zona de la lista dicen lo mismo", () => {
    const pedidas = ["Escazú", "San Rafael de Escazú", "Santa Ana"];
    const duenos = [dueno("Escazú"), dueno("Guachipelín"), dueno("San Rafael de Escazú"), dueno("Lindora"), dueno("Barrio que no conozco")];
    const [{ zonas }] = pedir([cliente("a", { operacion: "venta", zonas: pedidas, tipo: "casa" })], [], duenos).pedidos as [Pedido];
    expect(zonas.map((z) => z.nombre)).toEqual(pedidas);
    for (const z of zonas) expect(duenos.filter((d) => zonasDe(d, pedidas).includes(z.nombre)).length, z.nombre).toBe(z.duenos);
    expect(zonasDe(dueno("Guachipelín"), [])).toEqual(["Guachipelín", "Escazú"]);
    expect(zonasDe(dueno(null), pedidas)).toEqual([]);
  });
});

describe("cómo se dice", () => {
  const detalle = (...clientes: ClientePide[]) => detallePedido(pedir(clientes).pedidos[0]!);

  it("el presupuesto de cada moneda aparte y cuántos no lo dijeron", () => {
    expect(detalle(cliente("a", { operacion: "venta", zonas: ["Escazú"], presupuesto_max: 450_000 }))).toBe("Comprar · hasta $450.000");
    expect(
      detalle(
        cliente("a", { operacion: "venta", zonas: ["Escazú"], presupuesto_max: 450_000 }),
        cliente("b", { operacion: "venta", zonas: ["Escazú"], presupuesto_max: 300_000, moneda: "USD" }),
        cliente("c", { operacion: "venta", zonas: ["Escazú"], presupuesto_max: 90_000_000, moneda: "CRC" }),
        cliente("d", { operacion: "venta", zonas: ["Escazú"] }),
      ),
    ).toBe("Comprar · de $300.000 a $450.000 · hasta ₡90.000.000 · 1 no dijo cuánto");
    expect(detalle(cliente("a", { operacion: "alquiler", zonas: ["Escazú"], presupuesto_max: 900 }))).toBe("Alquilar · hasta $900 al mes");
    expect(detalle(cliente("a", { zonas: ["Escazú"] }))).toBe("Comprar o alquilar · no dijo cuánto");
    expect(detalle(cliente("a", { zonas: ["Escazú"] }), cliente("b", { zonas: ["Escazú"] }))).toBe("Comprar o alquilar · no dijeron cuánto");
  });

  it("el título según lo que se sepa", () => {
    const titulo = (tipo: string | null, ...zonas: string[]) => tituloPedido({ tipo, zonas: zonas.map((nombre) => ({ nombre })) });
    expect([titulo("lote", "Escazú"), titulo(null, "Escazú"), titulo("casa"), titulo(null), titulo("casa", "Heredia", "Orosi")]).toEqual([
      "Lote en Escazú",
      "Algo en Escazú",
      "Casa, sin decir dónde",
      "Sin decir qué ni dónde",
      "Casa en Heredia u Orosi",
    ]);
    expect(titulo("casa", "Belén", "Heredia", "La Ribera", "Moravia")).toBe("Casa en Belén, Heredia, La Ribera y otra zona");
    expect(titulo("casa", "Belén", "Heredia", "La Ribera", "Moravia", "Tibás")).toBe("Casa en Belén, Heredia, La Ribera y 2 zonas más");
  });

  it("el tipo sale de la dirección del anuncio", () => {
    expect([url(), url("bienes-raices-venta-de-propiedades-apartamentos"), url("bienes-raices-venta-de-propiedades-lotes-y-terrenos"), "https://x"].map(tipoDeAnuncio)).toEqual(["casa", "apartamento", "lote", null]);
  });
});
