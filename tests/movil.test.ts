import { expect, it } from "vitest";
import { resumenListo } from "@/lib/panel/movil";

it("dice qué se hizo después de un cambio", () => {
  expect(resumenListo("Hecho.", ["Puse la piscina de primera"])).toBe("Listo: puse la piscina de primera");
  expect(resumenListo("Lo hice más corto")).toBe("Listo: lo hice más corto");
  expect(resumenListo("a".repeat(80), [], 20)).toBe(`Listo: ${"a".repeat(19)}…`);
});
