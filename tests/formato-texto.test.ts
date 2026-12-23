import { describe, expect, it } from "vitest";
import { enLista } from "../lib/formato";

describe("enLista: varias cosas en una frase", () => {
  it("una, dos o más; sin nada no dice nada", () => {
    expect([enLista([]), enLista(["Ana"]), enLista(["Ana", "Luis"]), enLista(["Ana", "Luis", "Marta"])]).toEqual(["", "Ana", "Ana y Luis", "Ana, Luis y Marta"]);
  });
  it("«e» antes de una i, también con hache; «y» antes de un hiato", () => {
    expect([enLista(["Ana", "Inés"]), enLista(["Luis", "Hilda"]), enLista(["agua", "hielo"])]).toEqual(["Ana e Inés", "Luis e Hilda", "agua y hielo"]);
  });
  it("si la penúltima ya trae su «y», va una coma antes de la última", () => {
    expect(enLista(["tus casas", "precio y fotos", "tu horario"])).toBe("tus casas, precio y fotos, y tu horario");
    expect(enLista(["precio y fotos", "cómo escribe", "tus temas"])).toBe("precio y fotos, cómo escribe y tus temas");
  });
});
