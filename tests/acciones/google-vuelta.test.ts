import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cookies } from "./mocks/headers";
import { estado, ID, supabaseFalso } from "./entorno";

vi.mock("next/headers", () => import("./mocks/headers"));
vi.mock("@/lib/panel/sesion", () => import("./mocks/sesion"));
vi.mock("@/lib/supabase/admin", () => import("./mocks/admin"));
vi.mock("@/lib/google/conexion", () => ({ guardarConexion: vi.fn(async () => {}) }));
// Google de mentira: nada sale a la red. Lo demás (el permiso que se pide, el estado) es lo de verdad.
vi.mock("@/lib/google/google", async (original) => ({
  ...(await original<typeof import("@/lib/google/google")>()),
  cambiarCodigo: vi.fn(async () => ({ access_token: "acceso", refresh_token: "permiso", scope: "a b" })),
  correoDeLaCuenta: vi.fn(async () => "patricia@ejemplo.test"),
}));

import { GET as conectar } from "@/app/api/google/conectar/route";
import { GET as vuelta } from "@/app/api/google/vuelta/route";
import { guardarConexion } from "@/lib/google/conexion";
import { PERMISOS_GOOGLE } from "@/lib/google/google";

const BASE = "https://panel.ejemplo.test";
const pedir = (ruta: string) => new NextRequest(`${BASE}${ruta}`);
const destino = (r: Response) => new URL(r.headers.get("location")!);
const galleta = async () => (await cookies()).get("google_estado")?.value;

/** Va a Google con ese `volver` y regresa con el mismo estado, como lo haría Google. */
async function idaYVuelta(volver: string | null, extra = "&code=codigo") {
  await conectar(pedir(`/api/google/conectar${volver === null ? "" : `?volver=${encodeURIComponent(volver)}`}`));
  const e = (await galleta())!;
  return destino(await vuelta(pedir(`/api/google/vuelta?state=${encodeURIComponent(e)}${extra}`)));
}

beforeEach(async () => {
  vi.stubEnv("NEXT_PUBLIC_URL_APP", BASE);
  vi.stubEnv("GOOGLE_CLIENT_ID", "cliente-de-prueba");
  vi.stubEnv("GOOGLE_CLIENT_SECRET", "de-prueba");
  vi.stubEnv("GOOGLE_TOKEN_KEY", "de-prueba");
  vi.mocked(guardarConexion).mockClear();
  (await cookies()).delete("google_estado");
  estado.sesion = { supabase: supabaseFalso(), corredor: { id: ID.deluxe }, usuario: { id: ID.usuario, email: "patricia@ejemplo.test" } };
});
afterEach(() => vi.unstubAllEnvs());

describe("volver a donde estaba después de conectar Google", () => {
  it("desde la puesta en marcha, vuelve al paso de Google de la guía", async () => {
    const d = await idaYVuelta("empezar");
    expect(d.pathname).toBe("/panel/empezar");
    expect(d.searchParams.get("paso")).toBe("google");
    expect(d.searchParams.get("aviso")).toContain("patricia@ejemplo.test");
    expect(guardarConexion).toHaveBeenCalledTimes(1);
  });

  it("también vuelve a la guía si no dio el permiso, y no guarda nada", async () => {
    const d = await idaYVuelta("empezar", "&error=access_denied");
    expect(d.pathname).toBe("/panel/empezar");
    expect(d.searchParams.get("aviso")).toContain("no se dio el permiso");
    expect(guardarConexion).not.toHaveBeenCalled();
  });

  it("desde Ajustes (sin decir a dónde), al resumen de Ajustes, donde se ve cómo quedó", async () => {
    const d = await idaYVuelta(null);
    expect(d.pathname).toBe("/panel/ajustes");
    expect(d.searchParams.get("ver")).toBe("resumen");
    expect(d.searchParams.get("aviso")).toContain("Listo");
    expect(guardarConexion).toHaveBeenCalledTimes(1);
  });

  it.each(["https://malo.ejemplo", "//malo.ejemplo", "/panel/clientes", "constructor", "__proto__", "EMPEZAR", ""])("un destino raro (%s) cae en Ajustes y no viaja en la galleta", async (volver) => {
    const d = await idaYVuelta(volver);
    expect(d.origin).toBe(BASE);
    expect(d.pathname).toBe("/panel/ajustes");
    await conectar(pedir(`/api/google/conectar?volver=${encodeURIComponent(volver)}`));
    expect((await galleta())!.split(".")).toHaveLength(2);
  });

  it("una galleta con un destino que no es de la lista cae en Ajustes", async () => {
    const e = `abc.${ID.deluxe}.https://malo`;
    (await cookies()).set("google_estado", e);
    const d = destino(await vuelta(pedir(`/api/google/vuelta?state=${encodeURIComponent(e)}&code=codigo`)));
    expect(d.origin).toBe(BASE);
    expect(d.pathname).toBe("/panel/ajustes");
  });
});

describe("lo que ya cuidaba sigue igual", () => {
  it("sin galleta no conecta", async () => {
    const d = destino(await vuelta(pedir(`/api/google/vuelta?state=abc.${ID.deluxe}.empezar&code=codigo`)));
    expect(d.pathname).toBe("/panel/ajustes");
    expect(d.searchParams.get("aviso")).toContain("Vuelve a intentarlo");
    expect(guardarConexion).not.toHaveBeenCalled();
  });

  it("una galleta de las de antes (sin destino) conecta y va a Ajustes", async () => {
    const e = `abc.${ID.deluxe}`;
    (await cookies()).set("google_estado", e);
    const d = destino(await vuelta(pedir(`/api/google/vuelta?state=${e}&code=codigo`)));
    expect(d.pathname).toBe("/panel/ajustes");
    expect(d.searchParams.get("aviso")).toContain("Listo");
    expect(guardarConexion).toHaveBeenCalledTimes(1);
  });

  it("si el estado no es el de la galleta, no conecta aunque el destino sea bueno", async () => {
    (await cookies()).set("google_estado", `abc.${ID.deluxe}.empezar`);
    for (const falso of [`otro.${ID.deluxe}.empezar`, `abc.${ID.deluxe}`]) {
      const d = destino(await vuelta(pedir(`/api/google/vuelta?state=${falso}&code=codigo`)));
      expect(d.searchParams.get("aviso")).toContain("Vuelve a intentarlo");
    }
    expect(guardarConexion).not.toHaveBeenCalled();
  });

  it("la vuelta de otro corredor no conecta nada", async () => {
    const e = `abc.${ID.otro}.empezar`;
    (await cookies()).set("google_estado", e);
    const d = destino(await vuelta(pedir(`/api/google/vuelta?state=${e}&code=codigo`)));
    expect(d.searchParams.get("aviso")).toContain("Vuelve a intentarlo");
    expect(guardarConexion).not.toHaveBeenCalled();
  });

  it("pide los mismos permisos de siempre, vaya a donde vaya", async () => {
    for (const ruta of ["/api/google/conectar", "/api/google/conectar?volver=empezar"]) {
      const d = destino(await conectar(pedir(ruta)));
      expect(d.host).toBe("accounts.google.com");
      expect(d.searchParams.get("scope")).toBe(PERMISOS_GOOGLE.join(" "));
      expect(d.searchParams.get("state")).toBe(await galleta());
    }
  });
});
