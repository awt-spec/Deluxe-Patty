import { describe, expect, it } from "vitest";
import { aFormulario, bien, esSeguro, mal, mismosDatos } from "@/lib/panel/resultado";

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

  it("«Moverla igual» vale solo para lo que se preguntó: con otra hora se vuelve a revisar", () => {
    const pedido = { cita: "1", hora: "10:00" };
    expect(mismosDatos(aFormulario({ ...pedido, envio: "b", seguro: "si" }), aFormulario({ ...pedido, envio: "a" }))).toBe(true);
    expect(mismosDatos(aFormulario({ ...pedido, hora: "11:00" }), aFormulario(pedido))).toBe(false);
    expect(mismosDatos(aFormulario({ ...pedido, avisar: "si" }), aFormulario(pedido))).toBe(false);
    const conFoto = (nombre: string) => {
      const f = aFormulario(pedido);
      f.set("foto", new File(["x"], nombre, { lastModified: 1 }));
      return f;
    };
    expect(mismosDatos(conFoto("sala.jpg"), conFoto("sala.jpg"))).toBe(true);
    expect(mismosDatos(conFoto("patio.jpg"), conFoto("sala.jpg"))).toBe(false);
  });
});
