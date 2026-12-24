import { describe, expect, it } from "vitest";
import { nombreParaSaludar } from "../lib/crm/como-saludar";

describe("con qué nombre se saluda", () => {
  it.each([
    ["Cecilia Rojas", "Cecilia"],
    ["MARÍA solano", "María"],
    ["Don Luis", "don Luis"],
    ["Señora Marta Vega", "señora Marta"],
    ["Sra. Rojas", "Sra. Rojas"],
    ["María casa Escazú", "María"],
    ["Delia Mora", "Delia"],
    ["Casandra Vindas", "Casandra"],
  ])("%s → %s", (guardado, saludo) => {
    expect(nombreParaSaludar(guardado)).toBe(saludo);
  });

  it.each([
    "Señora de la casa azul",
    "Sr. de Escazú",
    "Cliente de Encuentra24",
    "Interesado casa Escazú",
    "Casa Escazú",
    "Dueña lote Ciudad Colón",
    "Mamá de Ana",
    "Sin nombre",
    "Señora",
    "Inversiones del Este",
    "Constructora Lindora S.A.",
    "RE/MAX Altitud",
    "+506 8888-0011",
    "",
    null,
  ])("%s no es el nombre de una persona: se saluda sin nombre", (guardado) => {
    expect(nombreParaSaludar(guardado)).toBeNull();
  });
});
