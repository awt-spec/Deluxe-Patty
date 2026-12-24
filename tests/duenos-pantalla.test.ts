import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { datosPantalla } from "@/app/panel/duenos/datos-pantalla";
import type { Corredor } from "@/lib/datos/tipos";
import { BaseMemoria } from "./acciones/base-memoria";

// Lo que la pantalla de Dueños directos le manda al navegador: solo lo del corredor y solo lo que se muestra.

const YO = "corredor-1";
const ahora = new Date("2026-12-23T18:00:00Z");
const corredor = { id: YO, nombre: "Deluxe Properties", nombre_contacto: "Patricia", zona_horaria: "America/Costa_Rica" } as Corredor;
const lead = (id: string, x: Record<string, unknown> = {}) => ({
  id,
  corredor_id: YO,
  e24_id: id,
  estado_contacto: "nuevo",
  es_dueno: true,
  estado_at: "2026-12-20T12:00:00Z",
  created_at: "2026-12-20T12:00:00Z",
  url: "https://www.encuentra24.com/costa-rica-es/bienes-raices-venta-de-propiedades-casas/x/1",
  titulo: "Vendo mi casa",
  zona: "San José provincia, Escazú, San Rafael",
  precio: 350000,
  moneda: "USD",
  habitaciones: 3,
  m2_construccion: 220,
  descripcion: "Texto entero del anuncio",
  nombre_anunciante: "Ana Mora",
  anunciante_e24_id: "4455",
  telefono: "+50688881234",
  puntaje: 88,
  senales: [
    { tipo: "pro", texto: "Habla en primera persona" },
    { tipo: "foto", url: "https://photos.encuentra24.com/casa-1.jpg" },
    { tipo: "foto", url: "https://ajeno.example/casa-2.jpg" },
  ],
  foto_url: null,
  notas: null,
  propiedad_id: null,
  ...x,
});
const cliente = (id: string, x: Record<string, unknown> = {}) => ({
  id,
  corredor_id: YO,
  nombre: "Laura",
  telefono: "+50670001111",
  es_corredor: false,
  etapa: "interesado",
  busca: { operacion: "venta", tipo: "casa", zonas: ["Escazú"], presupuesto_max: 400000, moneda: "USD" },
  ...x,
});
const leer = (tablas: Record<string, Record<string, unknown>[]>, falla?: string) => {
  const base = new BaseMemoria({ leads_duenos: [lead("a")], contactos: [], propiedades: [], ...tablas }, YO);
  if (falla) base.falla[falla] = { code: "57014", message: "canceling statement: Laura +50670001111" };
  // Como si RLS no estuviera: el corredor_id tiene que ir en cada consulta.
  return { base, datos: datosPantalla(base.backend as unknown as SupabaseClient, corredor, ahora) };
};

afterEach(() => vi.restoreAllMocks());

describe("lo que ve la pantalla de dueños", () => {
  it("cada dueño llega listo para mostrarse, sin el texto del anuncio ni fotos de otros sitios", async () => {
    const { base, datos } = leer({ leads_duenos: [lead("a"), lead("ajeno", { corredor_id: "otro" })], contactos: [cliente("c1"), cliente("c2", { corredor_id: "otro" })] });
    const d = await datos;
    expect(d.duenos).toHaveLength(1);
    expect(d.duenos[0]).toMatchObject({ id: "a", lugar: "San Rafael de Escazú", operacion: "venta", precio: 350000, m2: 220, esDueno: true, buscan: [{ id: "c1", nombre: "Laura" }] });
    expect(d.duenos[0].fotos).toEqual(["https://photos.encuentra24.com/casa-1.jpg"]);
    expect(JSON.stringify(d)).not.toContain("Texto entero del anuncio");
    expect(d.hoy.map((h) => h.id)).toEqual(["a"]);
    expect(base.sinCorredor).toEqual([]);
  });

  it("los descartados vienen con los demás, con la etapa hasta la que llegaron", async () => {
    const d = await leer({ leads_duenos: [lead("a"), lead("b", { estado_contacto: "descartado", senales: [{ tipo: "caida", etapa: "respondio" }] })] }).datos;
    expect(d.duenos.map((x) => [x.id, x.estado, x.caida])).toEqual([
      ["a", "nuevo", null],
      ["b", "descartado", "respondio"],
    ]);
  });

  it("lo que piden y ninguna casa activa cumple; un cliente sin nombre sale con su teléfono", async () => {
    const contactos = [cliente("c1", { nombre: null }), cliente("c2", { es_corredor: true })];
    const casa = { id: "p1", corredor_id: YO, estado: "activa", operacion: "venta", tipo: "casa", precio: 390000, moneda: "USD", zona: "Escazú", canton: "Escazú", habitaciones: 3 };
    const sin = await leer({ contactos }).datos;
    expect(sin.piden?.clientes).toBe(1);
    expect(sin.piden?.pedidos[0]).toMatchObject({ titulo: "Casa en Escazú", zonas: [{ nombre: "Escazú", duenos: 1 }], clientes: [{ id: "c1", nombre: "+506 7000 1111" }] });
    // Con una casa suya que le sirve, ya no falta; con la misma casa pausada, sí.
    expect((await leer({ contactos, propiedades: [casa] }).datos).piden?.pedidos).toEqual([]);
    expect((await leer({ contactos, propiedades: [{ ...casa, estado: "inactiva" }] }).datos).piden?.pedidos).toHaveLength(1);
  });

  it("si no se puede leer lo que piden, la lista de dueños sale igual y el registro no lleva datos de nadie", async () => {
    const registro = vi.spyOn(console, "error").mockImplementation(() => {});
    const d = await leer({}, "select propiedades").datos;
    expect(d.piden).toBeNull();
    expect(d.duenos.map((x) => x.id)).toEqual(["a"]);
    const anotado = registro.mock.calls.flat().join(" ");
    expect(anotado).toContain("error_lo_que_piden");
    expect(anotado).not.toMatch(/Laura|7000/);
  });
});
