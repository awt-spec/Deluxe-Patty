import { describe, expect, it } from "vitest";
import { cambioEntre, cuantosEn, enCasillas, enTramo, leerPeriodo, rangoDe } from "../lib/panel/periodos";

const CR = "America/Costa_Rica";
// Miércoles 23 de diciembre de 2026, 11:00 a. m. en Costa Rica (UTC−6).
const ahora = new Date("2026-12-23T17:00:00Z");
const tramo = (t: { desde: Date; hasta: Date }) => [t.desde.toISOString(), t.hasta.toISOString()];

describe("periodos", () => {
  it("este mes se compara con los mismos días y hasta la misma hora del mes pasado", () => {
    const r = rangoDe("mes", ahora, CR);
    expect(tramo(r)).toEqual(["2026-12-01T06:00:00.000Z", "2026-12-23T17:00:00.000Z"]);
    expect(tramo(r.antes)).toEqual(["2026-11-01T06:00:00.000Z", "2026-11-23T17:00:00.000Z"]);
    expect(r.contra).toBe("los mismos días de noviembre");
  });
  it("el 31 contra un mes de 28 días llega hasta el último", () => {
    const r = rangoDe("mes", new Date("2027-03-31T17:00:00Z"), CR);
    expect(tramo(r.antes)).toEqual(["2027-02-01T06:00:00.000Z", "2027-02-28T17:00:00.000Z"]);
  });
  it("en enero, el mes pasado es diciembre del año anterior", () => {
    const r = rangoDe("mes", new Date("2027-01-05T17:00:00Z"), CR);
    expect(r.antes.desde.toISOString()).toBe("2026-12-01T06:00:00.000Z");
    expect(r.contra).toBe("los mismos días de diciembre");
    const p = rangoDe("mes_pasado", new Date("2027-01-05T17:00:00Z"), CR);
    expect(tramo(p)).toEqual(["2026-12-01T06:00:00.000Z", "2027-01-01T06:00:00.000Z"]);
    expect(tramo(p.antes)).toEqual(["2026-11-01T06:00:00.000Z", "2026-12-01T06:00:00.000Z"]);
  });
  it("la noche del último día del mes en Costa Rica todavía es ese mes", () => {
    // 31 de diciembre, 8:00 p. m. en Costa Rica: en UTC ya es enero.
    const r = rangoDe("mes", new Date("2027-01-01T02:00:00Z"), CR);
    expect(r.desde.toISOString()).toBe("2026-12-01T06:00:00.000Z");
  });
  it("30 y 90 días: tramos seguidos y del mismo largo", () => {
    for (const p of ["30", "90"] as const) {
      const r = rangoDe(p, ahora, CR);
      const dias = Number(p);
      expect((r.desde.getTime() - r.antes.desde.getTime()) / 86_400_000).toBe(dias);
      expect(r.hasta.getTime() - r.desde.getTime()).toBe(r.antes.hasta.getTime() - r.antes.desde.getTime());
    }
  });
  it("este año contra el mismo tramo del anterior, también un 29 de febrero", () => {
    const r = rangoDe("anio", new Date("2028-02-29T17:00:00Z"), CR);
    expect(tramo(r.antes)).toEqual(["2027-01-01T06:00:00.000Z", "2027-02-28T17:00:00.000Z"]);
  });
  it("un periodo desconocido en la dirección es este mes", () => {
    expect([leerPeriodo("90"), leerPeriodo("cualquiera"), leerPeriodo(undefined), leerPeriodo(["30"])]).toEqual(["90", "mes", "mes", "mes"]);
  });
});

describe("contar en un tramo", () => {
  it("el inicio cuenta y el final no", () => {
    const t = { desde: new Date("2026-12-01T06:00:00Z"), hasta: new Date("2026-12-02T06:00:00Z") };
    expect(["2026-12-01T06:00:00Z", "2026-12-02T05:59:59Z", "2026-12-02T06:00:00Z", null].map((x) => enTramo(x, t))).toEqual([true, true, false, false]);
    expect(cuantosEn([{ a: "2026-12-01T12:00:00Z" }, { a: null }], t, (x) => x.a)).toBe(1);
  });
});

describe("cambio contra el tramo anterior", () => {
  it("con pocas unidades dice la diferencia; con más, el porcentaje", () => {
    expect(cambioEntre(3, 1)).toMatchObject({ texto: "2 más", tono: "bien", sentido: "sube" });
    expect(cambioEntre(1, 4)).toMatchObject({ texto: "3 menos", tono: "mal", sentido: "baja" });
    expect(cambioEntre(42, 30)).toMatchObject({ texto: "40 %", tono: "bien" });
    expect(cambioEntre(1200, 1000)).toMatchObject({ texto: "20 %" });
  });
  it("sin nada antes no inventa un porcentaje", () => {
    expect(cambioEntre(5, 0).texto).toBe("antes 0");
    expect(cambioEntre(0, 0)).toMatchObject({ texto: "igual", tono: "igual" });
    expect(cambioEntre(0, 20)).toMatchObject({ texto: "100 %", tono: "mal" });
  });
  it("que bajen los perdidos es bueno; el dinero se dice en dinero", () => {
    expect(cambioEntre(1, 3, { menosEsMejor: true })).toMatchObject({ tono: "bien", sentido: "baja" });
    expect(cambioEntre(3400, 2000, { dinero: "USD" })).toMatchObject({ texto: "$1.400 más", tono: "bien" });
    expect(cambioEntre(0, 900000, { dinero: "CRC" })).toMatchObject({ texto: "₡900.000 menos", tono: "mal" });
    expect(cambioEntre(1000, 1001)).toMatchObject({ texto: "casi igual", tono: "igual" });
  });
});

describe("casillas para graficar", () => {
  it("por día, con los vacíos en cero y en la fecha de Costa Rica", () => {
    const r = rangoDe("mes", ahora, CR);
    const { paso, casillas } = enCasillas([{ cuando: "2026-12-02T03:00:00Z" }, { cuando: "2026-12-01T12:00:00Z", valor: 2 }, { cuando: "2026-11-30T12:00:00Z" }], r, CR);
    expect(paso).toBe("dia");
    expect(casillas).toHaveLength(23);
    expect(casillas[0]).toEqual({ clave: "2026-12-01", corta: "1", larga: "martes 1 de diciembre", valor: 3 });
    expect(casillas.slice(1).every((c) => c.valor === 0)).toBe(true);
  });
  it("90 días por semana y un año por mes, sin saltarse casillas", () => {
    const s = enCasillas([], rangoDe("90", ahora, CR), CR);
    expect(s.paso).toBe("semana");
    expect(s.casillas.length).toBeGreaterThanOrEqual(13);
    expect(s.casillas.every((c) => new Date(`${c.clave}T00:00Z`).getUTCDay() === 1)).toBe(true);
    const a = enCasillas([{ cuando: "2026-03-10T12:00:00Z", valor: 5 }], rangoDe("anio", ahora, CR), CR);
    expect(a.paso).toBe("mes");
    expect(a.casillas.map((c) => c.corta)).toEqual(["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"]);
    expect(a.casillas[2]).toMatchObject({ clave: "2026-03", larga: "marzo de 2026", valor: 5 });
  });
});
