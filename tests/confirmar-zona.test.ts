import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it } from "vitest";
import { guardarZona, type CasaPorUbicar } from "@/lib/sitio/confirmar-zona";
import { ID, supabaseFalso, type SupabaseFalso } from "./acciones/entorno";

// «¿Dónde queda esta casa?»: la regla que usan Mis casas, la ficha y el Cerebro. Sus pantallas se prueban en casas-lista, casa-nueva y
// casas-del-sitio.

let db: SupabaseFalso;
beforeEach(() => {
  db = supabaseFalso({
    propiedades: [{ id: ID.casa, corredor_id: ID.deluxe, codigo: "DP-LHD6L0", titulo: "Casa La Escondida", provincia: "San José", canton: "Escazú", distrito: "San Rafael", zona: "Escazú" }],
    conocimiento: [],
  });
});
const guardar = (zona: string) => guardarZona(db as unknown as SupabaseClient, ID.deluxe, db.tablas.propiedades[0] as unknown as CasaPorUbicar, zona);

describe("la zona de una casa", () => {
  it.each([
    // Otro cantón: el distrito viejo era del cantón viejo y no se inventa uno.
    ["Santa Ana", { canton: "Escazú", distrito: "San Rafael" }, { zona: "Santa Ana", canton: "Santa Ana", distrito: null, provincia: "San José" }],
    // Un barrio con un solo distrito: se sabe cuál es.
    ["Lindora", { canton: "Escazú", distrito: "San Rafael" }, { zona: "Lindora", canton: "Santa Ana", distrito: "Pozos", provincia: "San José" }],
    ["Playas del Coco", { canton: "Escazú", distrito: null }, { zona: "Playas del Coco", canton: "Carrillo", distrito: "Sardinal", provincia: "Guanacaste" }],
    // Mismo cantón y un distrito que cuadra: se queda como estaba.
    ["Guachipelín", { canton: "Escazú", distrito: "San Rafael" }, { zona: "Guachipelín", canton: "Escazú", distrito: "San Rafael", provincia: "San José" }],
    // Un lugar que no está en la lista: no se sabe de qué cantón es y no se toca lo demás.
    ["Barrio Inventado", { canton: "Escazú", distrito: "San Rafael" }, { zona: "Barrio Inventado", canton: "Escazú", distrito: "San Rafael", provincia: "San José" }],
  ])("al confirmar «%s», cantón, distrito y provincia quedan de acuerdo con la zona", async (zona, antes, despues) => {
    Object.assign(db.tablas.propiedades[0], antes);
    expect(await guardar(zona)).toBe(true);
    expect(db.tablas.propiedades[0]).toMatchObject(despues);
  });

  it("si no había pregunta, la crea ya contestada", async () => {
    await guardar("Lindora");
    const [k] = db.tablas.conocimiento;
    expect(k).toMatchObject({ corredor_id: ID.deluxe, estado: "activo", respuesta: "Lindora" });
    expect(String(k.tema)).toMatch(/^Ubicación DP-LHD6L0: /);
  });

  it("si no se pudo leer si ya había pregunta, no guarda nada: anotaría otra igual y la suya seguiría pendiente", async () => {
    db.tablas.conocimiento.push({ id: "k1", corredor_id: ID.deluxe, tema: "Ubicación DP-LHD6L0: Casa La Escondida", respuesta: null, estado: "pendiente" });
    const desde = db.from;
    db.from = (tabla) => {
      const q = desde(tabla);
      const leer = q.select!;
      if (tabla === "conocimiento") q.select = (...a) => Object.assign(leer(...a) as object, { then: (ok: (r: unknown) => unknown) => ok({ data: null, error: { code: "57014" } }) });
      return q;
    };
    expect(await guardar("Santa Ana")).toBe(false);
    expect(db.tablas.conocimiento).toHaveLength(1);
    expect(db.tablas.propiedades[0].zona).toBe("Escazú");
  });

  it("si no se puede guardar la respuesta, no toca la casa (la importación la devolvería)", async () => {
    db.errorEn.conocimiento = { code: "XX000" };
    expect(await guardar("Santa Ana")).toBe(false);
    expect(db.tablas.propiedades[0].zona).toBe("Escazú");
  });
});
