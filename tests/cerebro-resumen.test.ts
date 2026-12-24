import { describe, expect, it } from "vitest";
import { categoriaDeTema, diasDelHorario, diferenciaPalabras, listaPreparacion, listaPuesta, MINIMO_ENSENADO, resumenHorario } from "@/app/panel/cerebro/resumen";
import { estadoPuesta } from "@/lib/panel/puesta";

describe("categoriaDeTema", () => {
  it("reconoce cada categoría por sus palabras, sin tildes ni mayúsculas", () => {
    expect(categoriaDeTema("¿Aceptan MASCOTAS en los alquileres?")).toBe("mascotas");
    expect(categoriaDeTema("¿Se puede pagar con crédito bancario?")).toBe("pagos");
    expect(categoriaDeTema("¿Cuánto es la comisión?")).toBe("pagos");
    expect(categoriaDeTema("¿Se puede visitar el sábado?")).toBe("visitas");
    expect(categoriaDeTema("¿En qué zonas trabajan?")).toBe("zonas");
    expect(categoriaDeTema("¿Cuántos parqueos tiene?")).toBe("casas");
    expect(categoriaDeTema("¿Habla inglés?")).toBe("otros");
  });

  it("lo más específico gana: perros en un apartamento es de mascotas", () => {
    expect(categoriaDeTema("¿El apartamento de Santa Ana acepta perros?")).toBe("mascotas");
  });

  it("no confunde un pedazo de otra palabra (hora dentro de ahora)", () => {
    expect(categoriaDeTema("¿Y ahora qué sigue?")).toBe("otros");
  });

  it("comprar siendo extranjero no es de zonas, aunque la respuesta hable de la zona marítima", () => {
    expect(categoriaDeTema("¿Un extranjero puede comprar?", "Sí. La excepción son los terrenos en zona marítima.")).toBe("otros");
  });

  it("si el tema no dice nada, mira la respuesta", () => {
    expect(categoriaDeTema("¿Lo de siempre?", "Sí, con depósito de un mes.")).toBe("pagos");
  });
});

describe("diferenciaPalabras", () => {
  const marcadas = (ps: { texto: string; cambio: boolean }[]) => ps.filter((p) => p.cambio).map((p) => p.texto);

  it("marca solo las palabras que cambiaron y conserva el texto", () => {
    const d = diferenciaPalabras("Hola, la casa cuesta 300 mil.", "Hola, la casa cuesta 280 mil dólares.");
    expect(marcadas(d.antes)).toEqual(["300"]);
    expect(marcadas(d.despues)).toEqual(["280", "dólares."]);
    expect(d.antes.map((p) => p.texto).join("")).toBe("Hola, la casa cuesta 300 mil.");
    expect(d.despues.map((p) => p.texto).join("")).toBe("Hola, la casa cuesta 280 mil dólares.");
  });

  it("junta palabras seguidas que cambiaron, con su espacio", () => {
    const d = diferenciaPalabras("Le escribo mañana", "Le escribo hoy mismo en la tarde");
    expect(marcadas(d.despues)).toEqual(["hoy mismo en la tarde"]);
  });

  it("no marca por mayúsculas, tildes ni puntuación pegada", () => {
    const d = diferenciaPalabras("claro que si", "Claro que sí.");
    expect(marcadas(d.antes)).toEqual([]);
    expect(marcadas(d.despues)).toEqual([]);
  });

  it("textos iguales o vacíos no marcan nada", () => {
    expect(marcadas(diferenciaPalabras("igual", "igual").despues)).toEqual([]);
    expect(diferenciaPalabras("", "")).toEqual({ antes: [], despues: [] });
  });

  it("con textos enormes no resalta (no se pone lenta)", () => {
    const largo = Array.from({ length: 600 }, (_, i) => `p${i}`).join(" ");
    const d = diferenciaPalabras(largo, `${largo} fin`);
    expect(d.despues).toEqual([{ texto: `${largo} fin`, cambio: false }]);
  });
});

describe("listaPreparacion", () => {
  const base = { casas: [{ precio: 100, fotos: 3 }], franjas: 5, tono: "Cercana", temasCorredor: 3, sabe: MINIMO_ENSENADO, preguntas: 0 };

  it("todo listo: 7 de 7", () => {
    const l = listaPreparacion(base);
    expect(l).toHaveLength(7);
    expect(l.every((r) => r.listo)).toBe(true);
  });

  it("vacío total: solo las preguntas están al día", () => {
    const l = listaPreparacion({ casas: [], franjas: 0, tono: " ", temasCorredor: 0, sabe: 0, preguntas: 0 });
    expect(l.filter((r) => r.listo).map((r) => r.clave)).toEqual(["preguntas"]);
  });

  it("dice cuántas casas no tienen precio o fotos y cuántas preguntas esperan", () => {
    const l = listaPreparacion({ ...base, casas: [{ precio: null, fotos: 2 }, { precio: 5, fotos: 0 }, { precio: 5, fotos: 1 }], preguntas: 1, sabe: 2 });
    const r = Object.fromEntries(l.map((x) => [x.clave, x]));
    expect(r.fichas.listo).toBe(false);
    expect(r.fichas.detalle).toBe("2 casas no tienen precio o fotos");
    expect(r.preguntas.detalle).toBe("1 pregunta espera tu respuesta");
    expect(r.ensenado).toMatchObject({ listo: false, detalle: "Lleva 2 cosas" });
  });

  it("cada renglón lleva a donde se arregla: cómo escribe y lo que te pasa, a «Cómo contesta»", () => {
    const l = listaPreparacion(base);
    for (const r of l) expect(r.href.startsWith("/panel/")).toBe(true);
    const de = Object.fromEntries(l.map((r) => [r.clave, r.href]));
    expect([de.tono, de.temas]).toEqual(["/panel/cerebro?ver=contesta#tono", "/panel/cerebro?ver=contesta#reglas"]);
  });
});

describe("listaPuesta (mismo conteo que la puesta en marcha)", () => {
  it("tiene los 6 pasos y coincide con estadoPuesta", () => {
    const datos = { casas: [{ id: "1", titulo: "a", codigo: "A", precio: 5, fotos: 1 }], franjas: 2, tono: "Cercana", temas: ["precio"], google: false };
    const lista = listaPuesta({ casas: datos.casas, franjas: datos.franjas, tono: datos.tono, temasCorredor: datos.temas.length, google: datos.google });
    const puesta = estadoPuesta(datos);
    expect(lista.map((r) => r.clave)).toEqual(["casas", "fichas", "horario", "tono", "temas", "google"]);
    expect(lista.filter((r) => r.listo).length).toBe(puesta.listos);
    expect(lista.length).toBe(puesta.total);
  });
});

describe("resumenHorario", () => {
  const f = (dia_semana: number, hora_inicio: string, hora_fin: string) => ({ dia_semana, hora_inicio, hora_fin });

  it("una línea por día, lunes primero, en orden de hora y con las horas como se dicen", () => {
    const dias = resumenHorario([f(0, "09:00:00", "12:00:00"), f(1, "13:00:00", "17:00:00"), f(1, "08:00:00", "12:00:00")]);
    expect(dias).toEqual([
      { dia: "Lunes", texto: "8 a 12 y 1 a 5" },
      { dia: "Domingo", texto: "9 a 12" },
    ]);
    // Si solo recibe después de mediodía, lo dice.
    expect(resumenHorario([f(3, "13:30", "17:00"), f(6, "18:00", "20:00")])).toEqual([
      { dia: "Miércoles", texto: "1:30 a 5 p. m." },
      { dia: "Sábado", texto: "6 a 8 p. m." },
    ]);
  });

  it("la línea plegada dice los días en palabras", () => {
    const semana = resumenHorario([1, 2, 3, 4, 5].map((d) => f(d, "08:00", "12:00")));
    expect(diasDelHorario(semana)).toBe("Lunes a viernes");
    expect(diasDelHorario(resumenHorario([f(1, "08:00", "12:00"), f(3, "08:00", "12:00"), f(6, "08:00", "12:00")]))).toBe("Lunes, miércoles y sábado");
    expect(diasDelHorario(resumenHorario([f(2, "08:00", "12:00")]))).toBe("Martes");
    expect(diasDelHorario([])).toBe("Sin horario: no puede ofrecer visitas");
  });
});
