import { describe, expect, it } from "vitest";
import { textoBanos } from "../lib/formato";
import { mensajePropuesta, type CasaPropuesta } from "../lib/crm/propuestas";

describe("textoBanos", () => {
  it("escribe el medio baño con ½ y el resto con coma", () => {
    expect(textoBanos(0.5)).toBe("½ baño");
    expect(textoBanos(1)).toBe("1 baño");
    expect(textoBanos(1.5)).toBe("1½ baños");
    expect(textoBanos(2)).toBe("2 baños");
    expect(textoBanos(4.5)).toBe("4½ baños");
    expect(textoBanos(2.25)).toBe("2,25 baños");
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
