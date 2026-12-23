import { describe, expect, it } from "vitest";
import { esConocido } from "../lib/encuentra24/conocidos";
import { nombreConocido, seReconocePor } from "../lib/panel/duenos-conocidos";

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

  it("sin nombre se le llama por su teléfono, y si no, por su cuenta", () => {
    expect(nombreConocido({ nombre: " ", telefono: "+50670001111" })).toBe("+506 7000 1111");
    expect(nombreConocido({ nombre: null, telefono: null })).toBe("Cuenta de Encuentra24");
    expect(nombreConocido({ nombre: "María Solís", telefono: "+50670001111" })).toBe("María Solís");
  });
});
