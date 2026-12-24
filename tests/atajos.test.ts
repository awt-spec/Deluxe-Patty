import { describe, expect, it } from "vitest";
import { ATAJOS_IR, AYUDA_ATAJOS, CALMA_CAMPO_MS, ESPERA_G_MS, atajoDe, esCampo } from "../lib/panel/atajos";

const t = (key: string, extra: Partial<Parameters<typeof atajoDe>[0]> = {}) => ({ key, enCampo: false, ...extra });

describe("atajoDe", () => {
  it("g y luego i/c/a/m van a cada sección", () => {
    expect(atajoDe(t("g"), null, 0)).toEqual({ tipo: "esperar-g" });
    expect(atajoDe(t("i"), 0, 300)).toEqual({ tipo: "ir", ruta: "/panel" });
    expect(atajoDe(t("c"), 0, 300)).toEqual({ tipo: "ir", ruta: "/panel/clientes" });
    expect(atajoDe(t("A"), 0, 300)).toEqual({ tipo: "ir", ruta: "/panel/agenda" });
    expect(atajoDe(t("m"), 0, 300)).toEqual({ tipo: "ir", ruta: "/panel/propiedades" });
  });

  it("la segunda letra sola, o tarde, no hace nada", () => {
    expect(atajoDe(t("c"), null, 0)).toBeNull();
    expect(atajoDe(t("c"), 0, ESPERA_G_MS + 1)).toBeNull();
  });

  it("/ abre la asistente; Ctrl/⌘+K queda para el buscador general", () => {
    expect(atajoDe(t("/"), null, 0)).toEqual({ tipo: "asistente" });
    expect(atajoDe(t("k", { ctrlKey: true }), null, 0)).toBeNull();
    expect(atajoDe(t("K", { metaKey: true }), null, 0)).toBeNull();
    expect(atajoDe(t("c", { ctrlKey: true }), 0, 10)).toBeNull();
  });

  it("al escribir en un campo no se activa nada", () => {
    expect(atajoDe(t("/", { enCampo: true }), null, 0)).toBeNull();
    expect(atajoDe(t("k", { enCampo: true, metaKey: true }), null, 0)).toBeNull();
    expect(atajoDe(t("i", { enCampo: true }), 0, 10)).toBeNull();
  });
});

describe("seguir escribiendo después de mandar", () => {
  it("las letras sueltas no sacan del chat aunque el foco se haya ido de la caja", () => {
    expect(atajoDe(t("g", { desdeCampo: 300 }), null, 0)).toBeNull();
    expect(atajoDe(t("/", { desdeCampo: 300 }), null, 0)).toBeNull();
    expect(atajoDe(t("a", { desdeCampo: 500 }), 0, 100)).toBeNull();
    expect(atajoDe(t("g", { desdeCampo: CALMA_CAMPO_MS }), null, 0)).toEqual({ tipo: "esperar-g" });
  });

  it("la ayuda dice exactamente los atajos que hay", () => {
    expect(AYUDA_ATAJOS.map(([k]) => k).sort()).toEqual(Object.keys(ATAJOS_IR).sort());
  });
});

describe("esCampo", () => {
  it("con el foco en una casilla los atajos sirven", () => {
    expect(esCampo({ tagName: "INPUT", type: "checkbox" } as unknown as EventTarget)).toBe(false);
    expect(esCampo({ tagName: "INPUT", type: "search" } as unknown as EventTarget)).toBe(true);
  });

  it("reconoce campos por su etiqueta", () => {
    expect(esCampo({ tagName: "INPUT" } as unknown as EventTarget)).toBe(true);
    expect(esCampo({ tagName: "TEXTAREA" } as unknown as EventTarget)).toBe(true);
    expect(esCampo({ tagName: "DIV", isContentEditable: true } as unknown as EventTarget)).toBe(true);
    expect(esCampo({ tagName: "A" } as unknown as EventTarget)).toBe(false);
    expect(esCampo(null)).toBe(false);
  });
});
