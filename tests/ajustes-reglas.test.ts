import { describe, expect, it } from "vitest";
import {
  comisionTexto,
  EJEMPLOS_TONO,
  enLista,
  horaEnQueLlega,
  horaPlanTexto,
  horasDelPlan,
  leerComision,
  leerHoraPlan,
  leerNombreAsistente,
  leerRangoPrecios,
  leerTemas,
  leerTono,
  opcionesDeTemas,
  rangoTexto,
} from "@/lib/panel/ajustes-reglas";
import { yaTocaPlan } from "@/lib/asistente/plan";
import { LIMITES } from "@/lib/panel/texto-libre";

describe("cómo escribe", () => {
  it("el tope es el mismo en todas las pantallas y no corta a escondidas", () => {
    expect(leerTono("a".repeat(LIMITES.tono))).toEqual({ ok: true, valor: "a".repeat(LIMITES.tono) });
    const largo = leerTono("a".repeat(LIMITES.tono + 1));
    expect(largo.ok).toBe(false);
    if (!largo.ok) expect(largo.motivo).toContain("1.500");
    for (const e of EJEMPLOS_TONO) expect(leerTono(e.texto)).toEqual({ ok: true, valor: e.texto });
  });

  it("quita los espacios de los lados y deja los renglones", () => {
    expect(leerTono("  De usted.\r\nSin emojis.  ")).toEqual({ ok: true, valor: "De usted.\nSin emojis." });
    expect(leerTono("   ")).toEqual({ ok: true, valor: "" });
  });
});

describe("los temas que le pasa al corredor", () => {
  // Antes, quien no tenía temas veía los cuatro de siempre marcados: creía estar cubierto y no lo estaba.
  it("sin temas guardados no sale ninguno marcado", () => {
    expect(opcionesDeTemas([]).map((o) => [o.nombre, o.marcado])).toEqual([
      ["Negociación de precio", false],
      ["Comisiones", false],
      ["Ofertas formales", false],
      ["Quejas", false],
    ]);
  });

  it("reconoce los de siempre aunque estén en minúsculas, y agrega los propios al final", () => {
    const o = opcionesDeTemas(["negociación de precio", "quejas", "permisos de construcción"]);
    expect(o.filter((x) => x.marcado).map((x) => x.nombre)).toEqual(["Negociación de precio", "Quejas", "Permisos de construcción"]);
    // Se guarda como estaba: abrir y guardar sin tocar nada no cambia nada.
    expect(o.filter((x) => x.marcado).map((x) => x.valor)).toEqual(["negociación de precio", "quejas", "permisos de construcción"]);
    expect(o.at(-1)!.ejemplo).toBeNull();
  });

  it("junta lo marcado sin vacíos ni repetidos, y entiende uno por renglón", () => {
    expect(leerTemas(["Quejas", " quejas ", "", "Permisos  de construcción", "Comisiones\nOfertas"])).toEqual({
      ok: true,
      valor: ["Quejas", "Permisos de construcción", "Comisiones", "Ofertas"],
    });
    expect(leerTemas([])).toEqual({ ok: true, valor: [] });
  });

  it("dice por qué no: muchos temas o uno larguísimo", () => {
    expect(leerTemas(Array.from({ length: LIMITES.reglas + 1 }, (_, i) => `Tema ${i}`)).ok).toBe(false);
    expect(leerTemas(["x".repeat(LIMITES.regla + 1)]).ok).toBe(false);
    expect(leerTemas(["x".repeat(LIMITES.regla)]).ok).toBe(true);
  });
});

describe("nombre de la asistente", () => {
  it("lo limpia, y vacío no se vuelve Patty sin avisar", () => {
    expect(leerNombreAsistente("  Doña   Ana ")).toEqual({ ok: true, valor: "Doña Ana" });
    expect(leerNombreAsistente("   ").ok).toBe(false);
    expect(leerNombreAsistente("123").ok).toBe(false);
    expect(leerNombreAsistente("a".repeat(41)).ok).toBe(false);
  });
});

describe("comisión", () => {
  // En un Chrome en inglés, <input type="number"> convertía «1,5» en 15, y 4,25 no se podía guardar.
  it.each([
    ["1,5", 1.5],
    ["1.5", 1.5],
    ["4.25", 4.25],
    ["4,25 %", 4.25],
    ["5%", 5],
    ["0", 0],
    ["20", 20],
  ])("entiende %s", (escrito, valor) => {
    expect(leerComision(escrito)).toEqual({ ok: true, valor });
  });

  it("vacía, de más de 20 o con letras: dice por qué y no guarda", () => {
    for (const v of ["", " % ", "21", "150", "cinco", "-1"]) expect(leerComision(v).ok, v).toBe(false);
  });

  it("se lee con coma", () => {
    expect([comisionTexto(5), comisionTexto(1.5), comisionTexto(4.25)]).toEqual(["5", "1,5", "4,25"]);
  });
});

describe("hora del plan del día", () => {
  it("dice la hora en que de verdad llega (el plan sale en punto)", () => {
    expect(horaEnQueLlega("07:00:00")).toBe("07:00");
    expect(horaEnQueLlega("07:30:00")).toBe("08:00");
    expect(horaEnQueLlega("23:30")).toBe("23:00");
    expect(horaEnQueLlega("")).toBe("07:00");
  });

  it("coincide con la regla del que lo manda", () => {
    const zona = "America/Costa_Rica";
    for (const hora_plan_dia of ["05:00", "07:30", "11:59", "23:30"]) {
      const llega = Number(horaEnQueLlega(hora_plan_dia).slice(0, 2));
      // El cron corre a cada hora en punto; Costa Rica va 6 horas atrás.
      const primera = Array.from({ length: 24 }, (_, h) => h).find((h) => yaTocaPlan({ zona_horaria: zona, hora_plan_dia }, new Date(Date.UTC(2026, 11, 23, h + 6))));
      expect(primera, hora_plan_dia).toBe(llega);
    }
  });

  it("ofrece horas en punto y conserva la que ya tiene", () => {
    expect(horasDelPlan("07:00").map((h) => h.valor)).toEqual(["05:00", "06:00", "07:00", "08:00", "09:00", "10:00", "11:00", "12:00"]);
    expect(horasDelPlan("15:30").at(-1)).toEqual({ valor: "16:00", nombre: horaPlanTexto("16:00") });
    expect(horaPlanTexto("07:00").replace(/\u00a0/g, " ")).toBe("7:00 a. m.");
    expect(horaPlanTexto("12:00").replace(/\u00a0/g, " ")).toBe("12:00 p. m.");
  });

  it("solo guarda horas en punto", () => {
    expect(leerHoraPlan("06:00")).toEqual({ ok: true, valor: "06:00" });
    for (const v of ["", "7:00", "07:30", "24:00", "ayer"]) expect(leerHoraPlan(v).ok, v).toBe(false);
  });
});

describe("precios de la búsqueda de dueños", () => {
  it("entiende los separadores y deja vacío lo que no tiene límite", () => {
    expect(leerRangoPrecios("250.000", "$2,000,000")).toEqual({ ok: true, valor: { min: 250000, max: 2000000 } });
    expect(leerRangoPrecios("", "")).toEqual({ ok: true, valor: { min: null, max: null } });
    expect(leerRangoPrecios("0", "500000")).toEqual({ ok: true, valor: { min: null, max: 500000 } });
  });

  it("dice en cuál campo está el problema", () => {
    expect(leerRangoPrecios("mucho", "500000")).toMatchObject({ ok: false, campo: "precio_min" });
    expect(leerRangoPrecios("250000", "300k")).toMatchObject({ ok: false, campo: "precio_max" });
    expect(leerRangoPrecios("500000", "250000")).toMatchObject({ ok: false, campo: "precio_max" });
  });

  it("«300» casi siempre quiso decir 300.000: lo pregunta en vez de buscar casas de $300", () => {
    const r = leerRangoPrecios("300", "");
    expect(r).toMatchObject({ ok: false, campo: "precio_min" });
    if (!r.ok) expect(r.motivo).toContain("300.000");
  });

  it("lo dice en una línea", () => {
    expect(rangoTexto({ min: 250000, max: 2000000 })).toBe("de $250.000 a $2.000.000");
    expect(rangoTexto({ min: 250000, max: null })).toBe("desde $250.000");
    expect(rangoTexto({ min: null, max: 500000 })).toBe("hasta $500.000");
    expect(rangoTexto({ min: null, max: null })).toBe("de cualquier precio");
  });
});

describe("una lista en una frase", () => {
  it("une con coma y con «y»", () => {
    expect([enLista([]), enLista(["quejas"]), enLista(["ofertas", "quejas"]), enLista(["ofertas", "quejas", "comisiones"])]).toEqual(["", "quejas", "ofertas y quejas", "ofertas, quejas y comisiones"]);
  });

  it("lo que ya trae su «y» no se confunde con lo que sigue", () => {
    expect(enLista(["tus casas", "precio y fotos", "tu horario"])).toBe("tus casas, precio y fotos, y tu horario");
    expect(enLista(["precio y fotos", "cómo escribe", "tus temas"])).toBe("precio y fotos, cómo escribe y tus temas");
  });
});
