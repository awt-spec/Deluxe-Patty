import { describe, expect, it } from "vitest";
import { clienteQueCompara, comodidadesDe } from "@/app/panel/propiedades/comparar/datos";
import { baseFalsa } from "../base-falsa";
import { ID } from "./entorno";

// Lo que lee la comparación además de la lista: solo lo del corredor de la sesión, y si la base no contesta se dice.

const tablas = () => ({
  propiedades: [
    { id: ID.casa, corredor_id: ID.deluxe, amenidades: ["Piscina"] },
    { id: "sin", corredor_id: ID.deluxe, amenidades: null },
    { id: ID.casaAjena, corredor_id: ID.otro, amenidades: ["Ajena"] },
  ],
  contactos: [
    { id: ID.cliente, corredor_id: ID.deluxe, es_corredor: false, nombre: "Laura", telefono: "+50688887777", busca: null },
    { id: "colega", corredor_id: ID.deluxe, es_corredor: true, nombre: "Otro corredor", telefono: "+50688886666", busca: {} },
    { id: ID.clienteAjeno, corredor_id: ID.otro, es_corredor: false, nombre: "Ajena", telefono: "+50688885555", busca: {} },
  ],
});

describe("lo que lee la comparación", () => {
  it("las comodidades de las casas pedidas, y nada de las de otro corredor", async () => {
    const base = baseFalsa(tablas());
    const r = await comodidadesDe(base.supabase, ID.deluxe, [ID.casa, "sin", ID.casaAjena]);
    expect([...r]).toEqual([
      [ID.casa, ["Piscina"]],
      ["sin", []],
    ]);
    // Sin casas no se pregunta nada.
    expect((await comodidadesDe(base.supabase, ID.deluxe, [])).size).toBe(0);
    expect(base.consultas).toHaveLength(1);
  });

  it("el cliente, si es suyo; a uno de otro corredor o a un colega, no", async () => {
    const { supabase } = baseFalsa(tablas());
    expect(await clienteQueCompara(supabase, ID.deluxe, ID.cliente)).toEqual({ id: ID.cliente, nombre: "Laura", telefono: "+50688887777", busca: {} });
    expect(await clienteQueCompara(supabase, ID.deluxe, ID.clienteAjeno)).toBeNull();
    expect(await clienteQueCompara(supabase, ID.deluxe, "colega")).toBeNull();
    expect(await clienteQueCompara(supabase, ID.deluxe, null)).toBeNull();
  });

  it("si la base no contesta, falla: sin comodidades parecería que no tienen ninguna", async () => {
    const { supabase } = baseFalsa(tablas(), { errorEn: ["propiedades", "contactos"] });
    await expect(comodidadesDe(supabase, ID.deluxe, [ID.casa])).rejects.toThrow("comodidades_para_comparar");
    await expect(clienteQueCompara(supabase, ID.deluxe, ID.cliente)).rejects.toThrow("cliente_para_comparar");
  });
});
