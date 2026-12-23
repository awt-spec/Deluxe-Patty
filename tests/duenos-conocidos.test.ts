import { describe, expect, it } from "vitest";
import { esConocido } from "../lib/encuentra24/conocidos";
import { comoSeLlama, seReconocePor } from "../lib/panel/duenos-conocidos";

const fila = (c: Partial<{ nombre: string; telefono: string; anunciante_e24_id: string }>) => ({ nombre: null, telefono: null, anunciante_e24_id: null, ...c });
const anuncio = (a: Partial<{ id: string; nombre: string; texto: string }>) => ({
  titulo: "Casa en Escazú",
  descripcion: a.texto ?? "",
  anunciante: { id: a.id ?? null, nombre: a.nombre ?? null, empresa: null, verificado: false, licencia: null },
});

describe("Corredores conocidos: con qué se reconoce a cada uno", () => {
  it("dice todo lo que sirve, y con cuenta no cuenta el nombre", () => {
    expect(seReconocePor(fila({ nombre: "María Solís", telefono: "+50688881234" }))).toBe("Por su teléfono y su nombre");
    expect(seReconocePor(fila({ nombre: "María Solís", anunciante_e24_id: "77" }))).toBe("Por su cuenta de Encuentra24");
    expect(seReconocePor(fila({ telefono: "+50688881234", anunciante_e24_id: "77" }))).toBe("Por su cuenta de Encuentra24 y su teléfono");
    expect(seReconocePor(fila({ nombre: "Inmobiliaria del Oeste" }))).toBe("Por su nombre");
  });

  it("un nombre suelto no alcanza", () => {
    expect(seReconocePor(fila({ nombre: "Ana" }))).toBeNull();
    expect(seReconocePor(fila({ nombre: "Juan Carlos" }))).toBeNull();
    expect(seReconocePor(fila({}))).toBeNull();
  });

  it("lo que dice coincide con lo que hace la búsqueda", () => {
    const casos = [
      { c: fila({ nombre: "Ana" }), a: anuncio({ nombre: "Ana", id: "1" }) },
      { c: fila({ nombre: "Ana Solano" }), a: anuncio({ nombre: "ANA SOLANO", id: "1" }) },
      { c: fila({ telefono: "+50688881234" }), a: anuncio({ texto: "Llamar al 8888-1234" }) },
      { c: fila({ nombre: "Ana", anunciante_e24_id: "77" }), a: anuncio({ id: "77", nombre: "Otra" }) },
    ];
    for (const { c, a } of casos) expect(esConocido([c])(a)).toBe(seReconocePor(c) !== null);
  });

  it("se le llama por su nombre, su empresa o su teléfono, y lo demás no se repite", () => {
    const telefono = "+50670001111";
    expect(comoSeLlama({ nombre: "María Solís", empresa: "RE/MAX", telefono })).toEqual({ nombre: "María Solís", empresa: "RE/MAX", telefono: "+506 7000 1111" });
    expect(comoSeLlama({ nombre: "Gerardo (Casas del Oeste)", empresa: "CASAS DEL OESTE", telefono })).toEqual({ nombre: "Gerardo (Casas del Oeste)", empresa: null, telefono: "+506 7000 1111" });
    expect(comoSeLlama({ nombre: null, empresa: "Grupo Tres Puertas", telefono })).toEqual({ nombre: "Grupo Tres Puertas", empresa: null, telefono: "+506 7000 1111" });
    expect(comoSeLlama({ nombre: " ", empresa: "", telefono })).toEqual({ nombre: "+506 7000 1111", empresa: null, telefono: null });
    expect(comoSeLlama({ nombre: null, empresa: null, telefono: null })).toEqual({ nombre: "Cuenta de Encuentra24", empresa: null, telefono: null });
  });
});
