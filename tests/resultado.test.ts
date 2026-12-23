import { describe, expect, it } from "vitest";
import { aFormulario, bien, esSeguro, mal } from "@/lib/panel/resultado";

describe("lo que contesta una acción a su formulario", () => {
  it("bien y mal no traen campos vacíos (viajan al navegador)", () => {
    expect(bien()).toEqual({ ok: true });
    expect(bien("Guardado", { deshacer: { etapa: "nuevo" } })).toEqual({ ok: true, aviso: "Guardado", deshacer: { etapa: "nuevo" } });
    expect(mal("Falta el precio", "precio")).toEqual({ ok: false, error: "Falta el precio", campo: "precio" });
    expect(mal("Llegarías tarde", undefined, { seguir: "Moverla igual" })).toEqual({ ok: false, error: "Llegarías tarde", seguir: "Moverla igual" });
  });

  it("deshacer arma el formulario que lo manda", () => {
    const f = aFormulario({ cliente: "1", etapa: "visita" });
    expect([...f.entries()]).toEqual([["cliente", "1"], ["etapa", "visita"]]);
  });

  it("solo es seguro con un sí explícito", () => {
    expect(esSeguro(aFormulario({}))).toBe(false);
    expect(esSeguro(aFormulario({ seguro: "no" }))).toBe(false);
    expect(esSeguro(aFormulario({ seguro: "si" }))).toBe(true);
  });
});
