import { describe, expect, it } from "vitest";
import type { Candidato, PreviaDeVender } from "@/lib/crm/casas-ciclo";
import { cambioDePrecio, comoCifra, cuentaDeVender, deQuien, lasVisitas, personasDe, precioPropuesto } from "@/lib/crm/casas-ventanas";

const candidato = (id: string, x: Partial<Candidato> = {}): Candidato => ({ id, nombre: id, etapa: "interesado", reservo: false, visito: false, oferta: null, ...x });
const oferta = (monto: number, moneda: "USD" | "CRC" = "USD") => ({ monto, moneda, texto: `$${monto}` });
const casa = (x: Partial<PreviaDeVender["casa"]> = {}): PreviaDeVender["casa"] => ({ id: "k1", codigo: "P-001", titulo: "Casa", operacion: "venta", estado: "activa", precio: 450_000, moneda: "USD", ...x });

const montos = (e: Parameters<typeof cuentaDeVender>[1], x: Partial<PreviaDeVender["casa"]> = {}, comisionPct = 5) =>
  cuentaDeVender({ casa: casa(x), comisionPct }, e)?.filas.map((f) => [f.concepto, f.monto]) ?? null;

describe("quién es cada persona al elegir a quién se le vendió", () => {
  it("dice lo que la distingue, y su etapa si no hay nada más", () => {
    expect(deQuien(candidato("a", { reservo: true, oferta: { ...oferta(420_000), texto: "$420.000, 7 % menos que el precio" }, visito: true }))).toBe(
      "La reservó · Ofreció $420.000, 7 % menos que el precio · La visitó",
    );
    expect(deQuien(candidato("a", { visito: true, etapa: "negociando" }))).toBe("La visitó · Negociando");
    expect(deQuien(candidato("a", { visito: true, etapa: "visita" }))).toBe("La visitó");
    expect(deQuien({ ...candidato("a", { etapa: "visita" }), viene: "mañana, 10:00 a. m." })).toBe("La visita mañana, 10:00\u00a0a.\u00a0m.");
    expect(deQuien(candidato("a", { etapa: "visita" }))).toBe("En visitas");
    expect(deQuien(candidato("a", { etapa: "nuevo" }))).toBe("Nuevo");
  });
});

describe("con qué precio se abre", () => {
  const previa = { casa: casa(), candidatos: [candidato("ofrecio", { oferta: oferta(420_000) }), candidato("colones", { oferta: oferta(200_000_000, "CRC") }), candidato("nada")] };

  it("lo que ofreció esa persona, en su moneda; si no ofreció, el de la casa", () => {
    expect(precioPropuesto(previa, "ofrecio")).toEqual({ precio: "420.000", moneda: "USD" });
    expect(precioPropuesto(previa, "colones")).toEqual({ precio: "200.000.000", moneda: "CRC" });
    expect(precioPropuesto(previa, "nada")).toEqual({ precio: "450.000", moneda: "USD" });
    expect(precioPropuesto(previa, null)).toEqual({ precio: "450.000", moneda: "USD" });
  });

  it("sin precio en la casa queda vacío, y los centavos no se pierden", () => {
    expect(precioPropuesto({ casa: casa({ precio: null }), candidatos: [] }, null)).toEqual({ precio: "", moneda: "USD" });
    expect(precioPropuesto({ casa: casa({ precio: 1_250.5 }), candidatos: [] }, null).precio).toBe("1.250,50");
  });
});

describe("lo que se escribe, como lo entiende el servidor", () => {
  it.each([
    ["372 mil", "USD", "372000", "USD"],
    ["₡95 millones", "USD", "95000000", "CRC"],
    ["372.000", "USD", "372.000", "USD"],
    ["", "CRC", "", "CRC"],
  ] as const)("«%s» en %s", (precio, moneda, cifra, queda) => {
    expect(comoCifra({ precio, moneda })).toEqual({ precio: cifra, moneda: queda });
  });
});

describe("la cuenta mientras se escribe", () => {
  it("con el precio final sale la rebaja, la comisión de siempre y lo que se factura", () => {
    expect(montos({ precio: "420 mil", moneda: "USD", comision: "" })).toEqual([
      ["Precio de lista", 450_000],
      ["Descuento negociado", -30_000],
      ["Precio final", 420_000],
      ["Tu comisión", 21_000],
      ["IVA 13 %", 2_730],
      ["Total a facturar", 23_730],
    ]);
  });

  it("la comisión escrita manda, en % o en monto", () => {
    expect(montos({ precio: "450.000", moneda: "USD", comision: "4 %" })).toContainEqual(["Tu comisión", 18_000]);
    expect(montos({ precio: "450.000", moneda: "USD", comision: "20.000" })).toContainEqual(["Tu comisión", 20_000]);
  });

  it("en otra moneda no se resta contra el precio de lista, y en un alquiler la comisión es un mes", () => {
    expect(montos({ precio: "200.000.000", moneda: "CRC", comision: "" })!.map(([concepto]) => concepto)).toEqual(["Precio final", "Tu comisión", "IVA 13 %", "Total a facturar"]);
    expect(montos({ precio: "2.800", moneda: "USD", comision: "" }, { operacion: "alquiler", precio: 2_800 })).toContainEqual(["Tu comisión", 2_800]);
  });

  it("mientras no se entienda, no inventa una cuenta", () => {
    for (const precio of ["", "barata", "12"]) expect(montos({ precio, moneda: "USD", comision: "" })).toBeNull();
  });
});

describe("las visitas que quedan abiertas", () => {
  const v = (cliente: string) => ({ cliente, cuando: "mañana, 10:00 a. m." });

  it("dice quién y cuándo, y con muchas, cuántas más", () => {
    expect(lasVisitas([])).toBe("");
    expect(lasVisitas([v("Ana")])).toBe("Ana (mañana, 10:00\u00a0a.\u00a0m.)");
    expect(lasVisitas([v("Ana"), v("Luis")])).toBe("Ana (mañana, 10:00\u00a0a.\u00a0m.) y Luis (mañana, 10:00\u00a0a.\u00a0m.)");
    expect(lasVisitas(["Ana", "Luis", "Eva", "Leo"].map(v))).toMatch(/ y Leo \(/);
    expect(lasVisitas(["Ana", "Luis", "Eva", "Leo", "Sol"].map(v))).toMatch(/Eva \(mañana, 10:00\sa\.\sm\.\) y 2 más$/);
  });

  it("a quién se le avisa: cada persona una vez aunque tenga dos visitas, y dos que se llaman igual son dos", () => {
    const de = (clienteId: string, cliente: string) => ({ clienteId, cliente });
    expect(personasDe([de("a", "Ana"), de("b", "Luis"), de("a", "Ana")])).toEqual(["Ana", "Luis"]);
    expect(personasDe([de("a", "Ana"), de("c", "Ana")])).toEqual(["Ana", "Ana"]);
    expect(personasDe([])).toEqual([]);
  });
});

describe("cuánto cambia el precio", () => {
  const antes = { precio: 450_000, moneda: "USD" as const };

  it("cuánto baja o sube, en % y en dinero", () => {
    expect(cambioDePrecio({ precio: 420_000, moneda: "USD" }, antes)).toBe("Baja 6,7\u00a0% ($30.000)");
    expect(cambioDePrecio({ precio: 495_000, moneda: "USD" }, antes)).toBe("Sube 10\u00a0% ($45.000)");
  });

  it("igual, sin precio antes o en otra moneda: no dice nada", () => {
    expect(cambioDePrecio({ precio: 450_000, moneda: "USD" }, antes)).toBeNull();
    expect(cambioDePrecio({ precio: 450_000, moneda: "USD" }, { precio: null, moneda: "USD" })).toBeNull();
    expect(cambioDePrecio({ precio: 200_000_000, moneda: "CRC" }, antes)).toBeNull();
  });
});
