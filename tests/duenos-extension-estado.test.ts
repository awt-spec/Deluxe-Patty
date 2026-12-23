import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Corredor } from "@/lib/datos/tipos";
import { BaseMemoria } from "./acciones/base-memoria";
import { estado } from "./acciones/entorno";

// Lo que el servidor sabe de la extensión del corredor (Dueños directos, La extensión y Ajustes).

vi.mock("@/lib/supabase/admin", () => import("./acciones/mocks/admin"));
const { estadoDelServidor } = await import("@/app/panel/duenos/estado-servidor");

const YO = "corredor-1";
const conexion = (x: Record<string, unknown> = {}) => ({ id: "e1", corredor_id: YO, conectada_at: "2026-12-01T12:00:00Z", revocada_at: null, ...x });
const leer = (extension_conexiones: Record<string, unknown>[], falla?: string, activo = true) => {
  const base = new BaseMemoria({ extension_conexiones, alertas: [], leads_duenos: [{ id: "a", corredor_id: YO, created_at: "2026-12-20T12:00:00Z" }, { id: "z", corredor_id: "otro", created_at: "2026-12-22T12:00:00Z" }] }, YO);
  if (falla) base.falla[falla] = { code: "57014", message: "Ana Mora +50688881234" };
  estado.admin = base.backend;
  const corredor = { id: YO, nombre: "Deluxe Properties", activo, nombre_asistente: " Patty " } as Corredor;
  return estadoDelServidor({ supabase: base.backend as unknown as SupabaseClient, corredor });
};

afterEach(() => vi.restoreAllMocks());

describe("la extensión, vista desde el servidor", () => {
  it("conectada con una conexión viva y propia; la última búsqueda sale de sus dueños", async () => {
    expect(await leer([conexion()])).toMatchObject({ conectada: true, ultimaBusqueda: "2026-12-20T12:00:00.000Z", demo: false, asistente: "Patty" });
    expect((await leer([conexion({ revocada_at: "2026-12-02T12:00:00Z" })])).conectada).toBe(false);
    expect((await leer([conexion({ conectada_at: null })])).conectada).toBe(false);
    expect((await leer([conexion({ corredor_id: "otro" })])).conectada).toBe(false);
  });

  it("en la demo nunca está conectada ni se mira cuándo buscó", async () => {
    expect(await leer([conexion()], undefined, false)).toMatchObject({ conectada: false, ultimaBusqueda: null, demo: true });
  });

  it.each(["select extension_conexiones", "select leads_duenos"])("si falla «%s», sigue sin ese dato y lo anota sin datos de nadie", async (falla) => {
    const registro = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await leer([conexion()], falla);
    expect(falla.includes("conexiones") ? r.conectada : r.ultimaBusqueda).toBeFalsy();
    const anotado = registro.mock.calls.flat().join(" ");
    expect(anotado).toContain("error_estado_extension");
    expect(anotado).not.toMatch(/Ana|8888/);
  });
});
