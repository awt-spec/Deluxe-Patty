import { describe, expect, it } from "vitest";
import { numeroBanos, textoBanos } from "../lib/formato";
import { mensajePropuesta, type CasaPropuesta } from "../lib/crm/propuestas";

describe("numeroBanos", () => {
  it("da solo la cifra, con ½ para el medio baño", () => {
    expect(numeroBanos(0.5)).toBe("½");
    expect(numeroBanos(1)).toBe("1");
    expect(numeroBanos(1.5)).toBe("1½");
    expect(numeroBanos(2)).toBe("2");
    expect(numeroBanos(4.5)).toBe("4½");
    expect(numeroBanos(2.25)).toBe("2,25");
  });
});

describe("textoBanos", () => {
  it("escribe el medio baño con ½ y el resto con coma", () => {
    expect(textoBanos(0.5)).toBe("½ baño");
    expect(textoBanos(1)).toBe("1 baño");
    expect(textoBanos(1.5)).toBe("1½ baños");
    expect(textoBanos(2)).toBe("2 baños");
    expect(textoBanos(4.5)).toBe("4½ baños");
    expect(textoBanos(2.25)).toBe("2,25 baños");
  });

  it("el medio baño sale como ½, nunca como 3,5 ni 3.5", () => {
    for (const n of [0.5, 1.5, 3.5, 4.5]) {
      expect(textoBanos(n)).toContain("½");
      expect(textoBanos(n)).not.toMatch(/[.,]5/);
    }
  });
});

describe("mensajePropuesta con medio baño", () => {
  it("muestra 4½ baños, nunca 4.5", () => {
    const casa: CasaPropuesta = {
      id: "x",
      codigo: "DP-x",
      titulo: "Casa grande",
      tipo: "casa",
      operacion: "venta",
      precio: 250000,
      moneda: "USD",
      zona: "Escazú",
      canton: "Escazú",
      habitaciones: 4,
      banos: 4.5,
      estado: "activa",
      created_at: "2026-11-14T00:00:00Z",
      foto: null,
    };
    const t = mensajePropuesta({ nombre: "Ana" }, casa, { nombre_contacto: "Patricia" });
    expect(t).toContain("4½ baños");
    expect(t).not.toContain("4.5");
  });
});
