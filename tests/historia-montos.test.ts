import { describe, expect, it } from "vitest";
import { textoDeHistoria } from "../lib/crm/actividades";

describe("un renglón de la Historia para mostrarlo", () => {
  it("quita los centavos en cero de los montos viejos y no toca lo demás", () => {
    expect(textoDeHistoria("Oferta de $1.100.000,00 por Casa en Escazú")).toBe("Oferta de $1.100.000 por Casa en Escazú");
    expect(textoDeHistoria("Cerró Casa en ₡85.000.000,00 · comisión ₡4.250.000,00 (5 %)")).toBe("Cerró Casa en ₡85.000.000 · comisión ₡4.250.000 (5 %)");
    expect(textoDeHistoria("Comisión $18.600,50 · llamarlo a las 3,005")).toBe("Comisión $18.600,50 · llamarlo a las 3,005");
  });
  it("no dice «la casa Casa…», y lo que se escribió a mano queda igual", () => {
    expect(textoDeHistoria("Fue a ver la casa Casa moderna cerca de Plaza del Sol")).toBe("Fue a ver Casa moderna cerca de Plaza del Sol");
    expect(textoDeHistoria("Fue a ver la casa con la esposa")).toBe("Fue a ver la casa con la esposa");
    expect(textoDeHistoria("Fue a ver la casa")).toBe("Fue a ver la casa");
  });
});
