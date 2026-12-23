import { describe, expect, it } from "vitest";
import { resumenCampos, resumenListo, resumenPrecio } from "@/lib/panel/movil";

describe("resúmenes de lo plegado", () => {
  it("junta lo llenado y lo corta", () => {
    expect(resumenCampos(["DP-01", "", "  Casa  en   Escazú ", null])).toBe("DP-01 · Casa en Escazú");
    expect(resumenCampos([], 64, "Sin llenar")).toBe("Sin llenar");
    const largo = resumenCampos(["a".repeat(80)], 20);
    expect(largo).toHaveLength(20);
    expect(largo.endsWith("…")).toBe(true);
  });
  it("dice qué se hizo después de un cambio", () => {
    expect(resumenListo("Hecho.", ["Puse la piscina de primera"])).toBe("Listo: puse la piscina de primera");
    expect(resumenListo("Lo hice más corto")).toBe("Listo: lo hice más corto");
  });
});

describe("resumenPrecio", () => {
  it("da formato de dinero del panel", () => {
    expect(resumenPrecio("350000", "USD")).toBe("$350.000");
    expect(resumenPrecio("350.000", "CRC")).toBe("₡350.000");
    expect(resumenPrecio("", "USD")).toBe("");
    expect(resumenPrecio("mucho", "USD")).toBe("mucho");
  });
});
