import { describe, expect, it } from "vitest";
import { candidatosDe, parDe } from "@/app/panel/clientes/[id]/unir-datos";
import type { ClienteParaUnir } from "@/lib/crm/unir";

const E = { ahora: new Date("2026-12-23T18:00:00Z"), zona: "America/Costa_Rica", casas: new Map([["belen", { titulo: "Casa en Belén", operacion: "venta" }]]) };
const cliente = (x: Partial<ClienteParaUnir> & { id: string }): ClienteParaUnir => ({
  nombre: "Natalia Quesada",
  telefono: "+50688880009",
  email: null,
  notas: null,
  origen: "whatsapp",
  anuncio_id: null,
  etapa: "nuevo",
  etapa_at: "2026-12-10T15:00:00Z",
  created_at: "2026-12-10T15:00:00Z",
  motivo_perdida: null,
  seguimiento_fecha: null,
  seguimiento_nota: null,
  busca: {},
  propiedad_interes_id: null,
  oferta_monto: null,
  oferta_moneda: "USD",
  cierre_propiedad_id: null,
  cierre_precio: null,
  cierre_comision: null,
  cierre_moneda: "USD",
  cierre_at: null,
  ...x,
});

describe("con quién se puede unir", () => {
  const persona = (id: string, nombre: string | null, telefono = "+50688880001") => ({ id, nombre, telefono, busca: {} });
  it("los que se parecen van primero, con su porqué; nunca él mismo", () => {
    const lista = candidatosDe(
      "a",
      [persona("z", "Zulema Rojas"), persona("a", "Ana Mora"), persona("b", "Berta Mora"), persona("c", "Carla Mora")],
      [
        { a: "c", b: "a", por: "correo" },
        { a: "b", b: "z", por: "nombre" },
      ],
    );
    expect(lista.map((c) => [c.id, c.por])).toEqual([
      ["c", "correo"],
      ["b", null],
      ["z", null],
    ]);
  });
  it("sin nombre sale con su teléfono, sin repetirlo abajo", () => {
    const [solo] = candidatosDe("a", [{ ...persona("b", " "), busca: { operacion: "venta", zonas: ["Escazú"] } }], []);
    expect(solo).toEqual({ id: "b", nombre: "+506 8888 0001", detalle: "Compra · Escazú", por: null });
  });
});

describe("qué queda al unir dos fichas", () => {
  it("propone dejar la que va más adelante; si van igual, la que llegó primero", () => {
    const nueva = cliente({ id: "nueva" });
    const adelante = cliente({ id: "adelante", etapa: "visita", created_at: "2026-12-20T15:00:00Z" });
    expect(parDe(nueva, adelante, E).fichas.map((f) => f.id)).toEqual(["adelante", "nueva"]);
    const vieja = cliente({ id: "vieja", created_at: "2026-11-04T15:00:00Z" });
    const par = parDe(nueva, vieja, E);
    expect(par.fichas.map((f) => f.id)).toEqual(["vieja", "nueva"]);
    expect(par.fichas[0]).toMatchObject({ telefono: "+506 8888 0009", desde: "el miércoles 4 de noviembre" });
    const perdida = cliente({ id: "perdida", etapa: "perdido", created_at: "2026-01-04T15:00:00Z" });
    expect(parDe(perdida, nueva, E).fichas[0].id).toBe("nueva");
  });
  it("enseña qué queda se deje la que se deje, y se calla lo que nadie tiene", () => {
    const a = cliente({ id: "a", email: "a@ejemplo.com" });
    const b = cliente({ id: "b", nombre: "Naty Quesada", telefono: "+50688880010", etapa: "visita" });
    const { siQueda } = parDe(a, b, E);
    const de = (id: string) => {
      const q = siQueda[id]!;
      if (!q.puede) throw new Error(q.motivo);
      return Object.fromEntries(q.renglones.map((r) => [r.dato, r.queda]));
    };
    expect(de("a")).toMatchObject({ Nombre: "Natalia Quesada", Teléfono: "+506 8888 0009", Correo: "a@ejemplo.com", Etapa: "Visita" });
    expect(de("b")).toMatchObject({ Nombre: "Naty Quesada", Teléfono: "+506 8888 0010", Correo: "a@ejemplo.com", Etapa: "Visita" });
    expect(Object.keys(de("a"))).not.toContain("Notas");
    expect(siQueda.a).toMatchObject({ pregunta: expect.stringMatching(/no se puede deshacer/) });
  });
  it("dice cuál casa y qué oferta quedan, y se calla si no hay", () => {
    const a = cliente({ id: "a" });
    const b = cliente({ id: "b", etapa: "negociando", propiedad_interes_id: "belen", oferta_monto: 360_000 });
    const { siQueda } = parDe(a, b, E);
    for (const id of ["a", "b"]) {
      const q = siQueda[id]!;
      expect(q.puede && q.renglones.filter((r) => r.dato === "Le interesa" || r.dato === "Oferta").map((r) => r.queda)).toEqual(["Casa en Belén", "$360.000"]);
    }
    expect(JSON.stringify(parDe(a, cliente({ id: "c" }), E))).not.toMatch(/Le interesa|Oferta|Qué busca/);
  });
  it("con dos ventas distintas no se puede, y dice por qué", () => {
    const venta = (id: string, precio: number) => cliente({ id, etapa: "cerrado", cierre_precio: precio, cierre_at: "2026-12-01T15:00:00Z" });
    const { siQueda } = parDe(venta("a", 100_000), venta("b", 200_000), E);
    expect(siQueda.a).toMatchObject({ puede: false, motivo: expect.stringMatching(/dos tienen una venta/) });
  });
});
