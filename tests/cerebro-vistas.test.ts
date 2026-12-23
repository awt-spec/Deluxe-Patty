import { describe, expect, it } from "vitest";
import { ANCLAS_DE_OTRA_PESTANA, leerVista, lineaCerebro, queTanCompleta } from "@/lib/panel/cerebro-vistas";
import { estadoPuesta, type DatosPuesta } from "@/lib/panel/puesta";

describe("leerVista", () => {
  it("sin ver, o con uno que no existe, abre el Resumen", () => {
    for (const v of [undefined, "", "inicio", "cualquiera", "__proto__", "constructor", ["sabe", "mapa"]]) expect(leerVista(v)).toEqual({ ver: "resumen" });
  });

  it("cada vista tiene su dirección", () => {
    for (const v of ["hizo", "preguntaron", "sabe", "mapa", "contesta"]) expect(leerVista(v)).toEqual({ ver: v });
  });

  it("las direcciones de antes llevan a su lugar", () => {
    expect(leerVista("necesita")).toEqual({ ver: "resumen", ancla: "preguntas" });
    expect(leerVista("dudas")).toEqual({ ver: "resumen", ancla: "preguntas" });
    expect(leerVista("fuentes")).toEqual({ ver: "sabe", ancla: "fuentes" });
    expect(leerVista("errores")).toEqual({ ver: "contesta", ancla: "correcciones" });
  });

  it("las anclas de antes llevan a la pestaña donde quedaron", () => {
    for (const [ancla, href] of Object.entries(ANCLAS_DE_OTRA_PESTANA)) {
      const u = new URL(href, "http://x");
      expect(u.hash).toBe(`#${ancla}`);
      expect(leerVista(u.searchParams.get("ver")).ver).not.toBe("resumen");
    }
  });
});

describe("lineaCerebro", () => {
  it("dice hechos, con sus singulares", () => {
    expect(lineaCerebro("Patty", { sabe: 13, preguntas: 5 }, false)).toBe("Patty sabe 13 cosas · 5 preguntas para ti · espera tu visto bueno");
    expect(lineaCerebro("Ana", { sabe: 1, preguntas: 1 }, true)).toBe("Ana sabe 1 cosa · 1 pregunta para ti · contesta sola");
    expect(lineaCerebro("Ana", { sabe: 0, preguntas: 0 }, true)).toBe("Ana todavía no sabe nada tuyo · sin preguntas para ti · contesta sola");
  });
});

describe("queTanCompleta", () => {
  const casa = { id: "1", titulo: "Casa", codigo: "A", precio: 5, fotos: 8 };
  const puesta: DatosPuesta = { casas: [casa], franjas: 2, tono: "Cercana", temas: ["precio"], google: true };

  it("cuenta igual que la puesta en marcha", () => {
    for (const d of [puesta, { ...puesta, google: false }, { ...puesta, tono: " ", temas: [] }, { ...puesta, casas: [] }]) {
      const c = queTanCompleta({ puesta: d, sabe: 9, casasConHuecos: 0 });
      const e = estadoPuesta(d);
      expect([c.listos, c.total]).toEqual([e.listos, e.total]);
      expect(c.falta.length + c.hechos.length).toBe(c.total);
    }
  });

  it("completa no pide nada; lo que ayudaría a contestar mejor va aparte y no cambia el conteo", () => {
    expect(queTanCompleta({ puesta, sabe: 9, casasConHuecos: 0 })).toMatchObject({ listos: 6, total: 6, falta: [], mejoras: [] });
    const c = queTanCompleta({ puesta, sabe: 2, casasConHuecos: 6 });
    expect(c).toMatchObject({ listos: 6, falta: [] });
    expect(c.mejoras.map((m) => m.detalle)).toEqual(["Le enseñaste 2 cosas. Con 5 contesta lo de siempre.", "A 6 casas les falta algo"]);
    expect(queTanCompleta({ puesta, sabe: 9, casasConHuecos: 1 }).mejoras[0]?.detalle).toBe("A 1 casa le falta algo");
  });

  it("lo que falta no se lee como si ya estuviera", () => {
    const c = queTanCompleta({ puesta: { ...puesta, google: false, casas: [{ ...casa, fotos: 0 }] }, sabe: 9, casasConHuecos: 0 });
    expect(c.falta.map((f) => f.titulo)).toEqual(["Casas sin precio o sin fotos", "Google sin conectar"]);
  });

  it("no repite las casas: si a alguna le falta el precio o las fotos, ya se dice", () => {
    const c = queTanCompleta({ puesta: { ...puesta, casas: [{ ...casa, precio: null }] }, sabe: 9, casasConHuecos: 1 });
    expect(c.falta.map((f) => f.clave)).toEqual(["fichas"]);
    expect(c.mejoras).toEqual([]);
  });
});
