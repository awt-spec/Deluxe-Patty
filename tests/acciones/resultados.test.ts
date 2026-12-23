import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { baseFalsa } from "../base-falsa";
import { AHORA, corredor, tablasConAjeno } from "../resultados-ejemplo";
import { estado, Redireccion, type SupabaseFalso } from "./entorno";

// Lo que se descarga de Resultados: el PDF y la lista de cierres. Solo leen, y solo lo del corredor de la sesión. La base falsa trae
// también lo de otro corredor y, a propósito, aquí no lo esconde: si una consulta olvidara su `corredor_id`, se vería.

vi.mock("next/navigation", () => import("./mocks/navegacion"));
vi.mock("next/cache", () => import("./mocks/cache"));
vi.mock("next/headers", () => import("./mocks/headers"));
vi.mock("@/lib/panel/sesion", () => import("./mocks/sesion"));
const armados = vi.hoisted(() => [] as unknown[]);
vi.mock("@/lib/panel/informe-resultados", () => ({
  generarInformeResultados: async (...datos: unknown[]) => {
    armados.push(datos);
    return Buffer.from("%PDF-de-prueba");
  },
}));

const { pdfResultados } = await import("@/app/panel/negocio/acciones");
const { GET } = await import("@/app/panel/negocio/cierres/route");
const bajar = (consulta = "") => GET(new NextRequest(`http://localhost/panel/negocio/cierres${consulta}`));

let base: ReturnType<typeof baseFalsa>;
const entrar = (opciones: Parameters<typeof baseFalsa>[1] = {}) => {
  base = baseFalsa(tablasConAjeno(), opciones);
  estado.sesion = { supabase: base.supabase as unknown as SupabaseFalso, corredor: { ...corredor }, usuario: { id: "u1", email: "demo@ejemplo.test" } };
};

beforeEach(() => {
  vi.useFakeTimers({ now: AHORA, toFake: ["Date"] });
  armados.length = 0;
  entrar();
  return () => vi.useRealTimers();
});

describe("descargar los cierres", () => {
  it("trae los suyos, con su periodo en el nombre, y ninguno de otro corredor", async () => {
    const r = await bajar("?periodo=anio");
    expect(r.headers.get("content-type")).toContain("text/csv");
    expect(decodeURIComponent(r.headers.get("content-disposition")!)).toContain("Cierres de 2026.csv");
    const filas = (await r.text()).trim().split("\r\n");
    expect(filas).toHaveLength(5);
    expect(filas.slice(1).map((f) => f.split(";")[1])).toEqual(["Valeria", "Esteban", "Paola", "Carlos"]);
    expect(filas.join()).not.toContain("Ajen");
    expect(base.escrituras()).toEqual([]);
  });

  it("respeta ventas y alquileres, y un filtro que no existe es el de siempre", async () => {
    expect((await (await bajar("?periodo=anio&tipo=alquileres")).text()).trim().split("\r\n")).toHaveLength(2);
    expect((await (await bajar("?periodo=ayer&tipo=castillos")).text()).trim().split("\r\n")).toHaveLength(2);
  });

  it("si la base no contesta lo dice; nunca entrega una lista vacía", async () => {
    entrar({ errorEn: ["contactos"] });
    const r = await bajar();
    expect(r.status).toBe(500);
    expect(await r.text()).toContain("Vuelve atrás");
  });

  it("sin sesión manda a entrar", async () => {
    estado.sesion = null;
    await expect(bajar()).rejects.toThrow(Redireccion);
  });
});

describe("el PDF", () => {
  it("se arma con lo suyo, aunque de la pantalla llegue cualquier cosa", async () => {
    expect(await pdfResultados("anio", "todos")).toEqual({ ok: true, datos: Buffer.from("%PDF-de-prueba").toString("base64"), nombre: "Resultados 2026.pdf" });
    expect(await pdfResultados({ periodo: 1 }, null)).toMatchObject({ ok: true, nombre: "Resultados diciembre de 2026.pdf" });
    expect(armados).toHaveLength(2);
    expect(JSON.stringify(armados)).not.toContain("Ajen");
    expect(base.escrituras()).toEqual([]);
  });

  it("si la base no contesta lo dice y no arma nada", async () => {
    entrar({ errorEn: ["citas"] });
    expect(await pdfResultados("mes", "todos")).toEqual({ ok: false, motivo: "No pude armar el PDF. Inténtalo de nuevo." });
    expect(armados).toEqual([]);
  });

  it("sin sesión manda a entrar", async () => {
    estado.sesion = null;
    await expect(pdfResultados("mes", "todos")).rejects.toThrow(Redireccion);
  });
});
