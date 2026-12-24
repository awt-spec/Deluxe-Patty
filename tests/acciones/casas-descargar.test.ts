import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { baseFalsa } from "../base-falsa";
import { AHORA, armar, casa, cliente, hace, visita } from "../casas-base";
import { estado, ID, type SupabaseFalso } from "./entorno";

// «Descargar la lista» de Mis casas y las preguntas de ubicación pendientes. Lo que lee casasDe se prueba en casas-datos.test.ts; aquí,
// que baje justo las casas que se están viendo y que una falla se diga.

vi.mock("next/navigation", () => import("./mocks/navegacion"));
vi.mock("next/cache", () => import("./mocks/cache"));
vi.mock("next/headers", () => import("./mocks/headers"));
vi.mock("@/lib/panel/sesion", () => import("./mocks/sesion"));
vi.mock("@/lib/supabase/admin", () => import("./mocks/admin"));
vi.mock("@/lib/asistente/dependencias", () => import("./mocks/dependencias"));
const { casasDe } = vi.hoisted(() => ({ casasDe: vi.fn() }));
vi.mock("@/lib/panel/casas-datos", () => ({ casasDe }));

const { GET } = await import("@/app/panel/propiedades/(lista)/descargar/route");
const { casasPorUbicar } = await import("@/app/panel/propiedades/ubicacion");
const bajar = (consulta = "") => GET(new NextRequest(`http://localhost/panel/propiedades/descargar${consulta}`));

const corredor = { id: ID.deluxe, activo: true, zona_horaria: "America/Costa_Rica" };
const casas = armar({
  casas: [
    casa({ id: "k1", codigo: "P-001", titulo: "Casa en Escazú" }),
    casa({ id: "k2", codigo: "P-002", titulo: "Lote en Atenas", tipo: "lote", zona: "Atenas", canton: "Atenas", precio: 60_000_000, moneda: "CRC", habitaciones: null, banos: null }),
    casa({ id: "k3", codigo: "DP-AB12CD", titulo: "Apartamento en Sabana", tipo: "apartamento", operacion: "alquiler", zona: "Sabana", canton: "San José", precio: 1500 }),
    casa({ id: "k4", codigo: "P-004", titulo: "Casa vendida", estado: "vendida" }),
    casa({ id: "k5", codigo: "P-005", titulo: "Casa pausada", estado: "inactiva" }),
  ],
  clientes: [cliente("Laura", { nombre: "Laura Méndez", propiedad_interes_id: "k1" })],
  visitas: [visita("v1", "Laura", -1, "confirmada")],
});
const pregunta = (id: string, codigo: string, x: object = {}) => ({ id, corredor_id: ID.deluxe, estado: "pendiente", updated_at: hace(1), respuesta: null, tema: `Ubicación ${codigo}: ¿dónde queda «Apartamento»? El sitio dice «San José».`, ...x });

let base: ReturnType<typeof baseFalsa>;
const entrar = (opciones: Parameters<typeof baseFalsa>[1] = {}) => {
  base = baseFalsa(
    { conocimiento: [pregunta("p1", "DP-AB12CD"), pregunta("p2", "P-001", { corredor_id: ID.otro }), pregunta("p3", "P-002", { estado: "activa" }), pregunta("p4", "DP-YANOESTA"), pregunta("p5", "x", { tema: "¿Aceptan mascotas?" })] },
    opciones,
  );
  estado.sesion = { supabase: base.supabase as unknown as SupabaseFalso, corredor, usuario: { id: ID.usuario, email: "demo@ejemplo.test" } };
};
const filas = async (consulta = "") => (await (await bajar(consulta)).text()).replace(/^\uFEFF/, "").trim().split("\r\n");
const codigos = async (consulta = "") => (await filas(consulta)).slice(1).map((f) => f.split(";")[0]);
let registro: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.useFakeTimers({ now: AHORA, toFake: ["Date"] });
  registro = vi.spyOn(console, "error").mockImplementation(() => {});
  casasDe.mockReset().mockResolvedValue({ casas, totales: {} });
  entrar();
  return () => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  };
});

describe("descargar la lista de casas", () => {
  it("sale con el día en el nombre y las que están en oferta, leídas con la sesión del corredor", async () => {
    const r = await bajar();
    expect(r.headers.get("content-type")).toContain("text/csv");
    expect(decodeURIComponent(r.headers.get("content-disposition")!)).toContain("Casas 2026-12-23.csv");
    expect((await codigos()).sort()).toEqual(["DP-AB12CD", "P-001", "P-002"]);
    expect(casasDe).toHaveBeenCalledWith(base.supabase, corredor);
    expect(base.escrituras()).toEqual([]);
  });

  it("trae las mismas que se ven: pestaña, filtros, precio en su moneda, búsqueda y orden", async () => {
    expect(await codigos("?ver=cerradas")).toEqual(["P-004"]);
    expect(await codigos("?ver=pausadas")).toEqual(["P-005"]);
    expect(await codigos("?ver=alquiler")).toEqual(["DP-AB12CD"]);
    expect(await codigos("?zona=atenas")).toEqual(["P-002"]);
    expect(await codigos("?hasta=600000")).toEqual(expect.arrayContaining(["P-001", "DP-AB12CD"]));
    expect(await codigos("?hasta=600000")).not.toContain("P-002");
    expect(await codigos("?desde=1000000&moneda=CRC")).toEqual(["P-002"]);
    // Al buscar se mira en todas, y también por el nombre de quien está con la casa.
    expect(await codigos("?q=pausada")).toEqual(["P-005"]);
    expect(await codigos("?q=laura mendez")).toEqual(["P-001"]);
    expect(await codigos("?orden=zona")).toEqual(["P-002", "P-001", "DP-AB12CD"]);
  });

  it("con las que esperan su ubicación, solo las del corredor que siguen pendientes", async () => {
    expect(await codigos("?atender=ubicacion")).toEqual(["DP-AB12CD"]);
    for (const c of base.consultas) expect(c.filtros).toContain(`corredor_id eq ${ID.deluxe}`);
  });

  it("si ninguna coincide quedan solo los títulos; si la base no contesta se dice, nunca una lista vacía", async () => {
    expect(await filas("?q=castillo")).toHaveLength(1);
    casasDe.mockRejectedValue(Object.assign(new Error("Laura Méndez no se pudo leer"), { code: "57014" }));
    const r = await bajar();
    expect(r.status).toBe(500);
    expect(await r.text()).toContain("Vuelve atrás");
    // Al registro va el tipo de falla, nunca lo que decía.
    expect(JSON.stringify(registro.mock.calls)).toContain("error_descargar_casas");
    expect(JSON.stringify(registro.mock.calls)).not.toContain("Laura");
  });
});

describe("las preguntas de ubicación", () => {
  it("van con su casa, aunque las casas vengan en camino", async () => {
    const suyas = await casasPorUbicar(base.supabase, ID.deluxe, Promise.resolve(casas));
    expect(suyas).toEqual([{ id: "k3", codigo: "DP-AB12CD", titulo: "Apartamento", sitio: "San José", opciones: [], zona: "Sabana" }]);
  });

  it("si no se pueden leer, la pantalla sigue y queda registrado", async () => {
    entrar({ errorEn: ["conocimiento"] });
    expect(await casasPorUbicar(base.supabase, ID.deluxe, casas)).toEqual([]);
    expect(JSON.stringify(registro.mock.calls)).toContain("error_casas_por_ubicar");
  });
});
