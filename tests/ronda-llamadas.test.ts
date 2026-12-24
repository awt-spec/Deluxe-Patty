import { describe, expect, it } from "vitest";
import { comoVa, fraseDeLaRonda, porDondeIba, quienSigue, type Hechos } from "../app/panel/clientes/llamadas/reglas";

const COLA = ["a", "b", "c", "d"];

describe("a quién le toca", () => {
  it("el que sigue en la lista", () => {
    expect(quienSigue(COLA, { a: "contesto" }, "a")).toBe("b");
  });

  it("no repite a los que ya se llamaron", () => {
    expect(quienSigue(COLA, { a: "contesto", b: "no", c: "otro" }, "a")).toBe("d");
  });

  it("al final vuelve a los que quedaron atrás y, de último, a los que se saltaron", () => {
    const hechos: Hechos = { b: "salto", c: "contesto", d: "no" };
    expect(quienSigue(COLA, hechos, "d")).toBe("a");
    expect(quienSigue(COLA, { ...hechos, a: "contesto" }, "a")).toBe("b");
  });

  it("si solo queda ese, no hay a quién pasar", () => {
    expect(quienSigue(COLA, { a: "no", b: "no", c: "no", d: "salto" }, "d")).toBeNull();
    expect(quienSigue(["a"], {}, "a")).toBeNull();
  });
});

describe("al volver de una ficha o de un chat", () => {
  it("sigue en quien iba; si a ese ya se le anotó algo, en el primero que falta", () => {
    expect(porDondeIba(COLA, "c")).toBe("c");
    expect(porDondeIba(COLA, "z")).toBe("a");
    expect(porDondeIba(COLA, null)).toBe("a");
    expect(porDondeIba([], "c")).toBeNull();
  });
});

describe("cómo va la ronda", () => {
  it("los que se saltaron siguen faltando", () => {
    expect(comoVa(COLA, { a: "contesto", b: "salto", c: "no" })).toEqual({ total: 4, hechos: 2, faltan: 2, contestaron: 1, noContestaron: 1, otroDia: 0 });
  });

  it("lo cuenta en una frase, sin decir lo que está en cero", () => {
    expect(fraseDeLaRonda(comoVa(COLA, { a: "contesto", b: "contesto", c: "no", d: "otro" }))).toBe("2 contestaron, 1 no contestó y 1 quedó para otro día");
    expect(fraseDeLaRonda(comoVa(COLA, { a: "no", b: "no" }))).toBe("2 no contestaron");
    expect(fraseDeLaRonda(comoVa(COLA, {}))).toBe("");
  });
});
