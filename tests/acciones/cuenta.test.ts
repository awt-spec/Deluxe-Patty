import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { estado, formulario, ID, redirigeA, supabaseFalso } from "./entorno";

// La cuenta de quien usa el panel (app/panel/acciones.ts): salir de este aparato, de todos, y cambiar la contraseña.

vi.mock("next/navigation", () => import("./mocks/navegacion"));
vi.mock("@/lib/panel/sesion", () => import("./mocks/sesion"));

const galletas = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    getAll: () => [...galletas].map(([name, value]) => ({ name, value })),
    delete: (n: string) => void galletas.delete(n),
  }),
}));

const signOut = vi.fn();
const updateUser = vi.fn();
vi.mock("@/lib/supabase/servidor", () => ({ clienteConSesion: async () => ({ auth: { signOut, updateUser } }) }));

import { cambiarContrasena, salir, salirDeTodos } from "@/app/panel/acciones";

const COOKIE_SESION = "sb-local-auth-token";
const NUEVA = "una frase de prueba";
let registros: string[] = [];

function entrar(correo = "corredor@ejemplo.test") {
  const supabase = supabaseFalso();
  supabase.auth = { signOut, updateUser };
  estado.sesion = { supabase, corredor: { id: ID.deluxe, activo: true, nombre_asistente: "Patty" }, usuario: { id: ID.usuario, email: correo } };
}

beforeEach(() => {
  signOut.mockReset().mockResolvedValue({ error: null });
  updateUser.mockReset().mockResolvedValue({ data: {}, error: null });
  vi.stubEnv("DEMO_CORREO", "demo@ejemplo.test");
  registros = [];
  vi.spyOn(console, "error").mockImplementation((t: unknown) => void registros.push(String(t)));
  galletas.set(COOKIE_SESION, "algo");
  entrar();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("salir", () => {
  it("cierra solo la sesión de este aparato", async () => {
    expect(await redirigeA(salir())).toMatch(/^\/entrar/);
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
  });

  it("al salir de la demostración no queda la marca de que se entró a ella", async () => {
    galletas.set("sesion-demo", "si");
    await redirigeA(salir());
    expect(galletas.has("sesion-demo")).toBe(false);
  });

  it("si el servidor de sesiones no contesta, este aparato queda afuera igual", async () => {
    signOut.mockResolvedValue({ error: { name: "AuthRetryableFetchError", status: 0, message: "corredor@ejemplo.test" } });
    await redirigeA(salir());
    expect(galletas.has(COOKIE_SESION)).toBe(false);
    expect(registros.join()).not.toContain("corredor@ejemplo.test");
  });
});

describe("salir de todos los aparatos", () => {
  it("cierra todas las sesiones y vuelve a la entrada", async () => {
    expect(await redirigeA(salirDeTodos())).toMatch(/^\/entrar/);
    expect(signOut).toHaveBeenCalledWith({ scope: "global" });
  });

  it("si falla, lo dice y no saca a nadie", async () => {
    signOut.mockResolvedValue({ error: { name: "AuthRetryableFetchError", status: 0, message: "" } });
    expect(await salirDeTodos()).toMatchObject({ ok: false });
    expect(galletas.has(COOKIE_SESION)).toBe(true);
  });

  it("en la demostración no: esa sesión la comparte quien la esté viendo", async () => {
    entrar(" Demo@ejemplo.test");
    expect(await salirDeTodos()).toMatchObject({ ok: false });
    expect(signOut).not.toHaveBeenCalled();
  });
});

describe("cambiar la contraseña", () => {
  const cambiar = (nueva: string, otra = nueva) => cambiarContrasena(formulario({ nueva, otra }));

  it("la cambia y dice qué pasa en los demás aparatos", async () => {
    expect(await cambiar(NUEVA)).toMatchObject({ ok: true, aviso: expect.stringMatching(/otros aparatos/) });
    expect(updateUser).toHaveBeenCalledWith({ password: NUEVA });
  });

  it("corta, demasiado larga, distinta o igual al correo: dice por qué junto al campo y no llama a nadie", async () => {
    expect(await cambiar("corta")).toMatchObject({ ok: false, campo: "nueva", error: expect.stringMatching(/10/) });
    expect(await cambiar("")).toMatchObject({ ok: false, campo: "nueva" });
    // 72 bytes es el límite de verdad: con tildes cada letra ocupa dos.
    expect(await cambiar("á".repeat(40))).toMatchObject({ ok: false, campo: "nueva" });
    expect(await cambiar(NUEVA, `${NUEVA}.`)).toMatchObject({ ok: false, campo: "otra" });
    expect(await cambiar("Corredor@ejemplo.test")).toMatchObject({ ok: false, campo: "nueva" });
    expect(updateUser).not.toHaveBeenCalled();
  });

  it.each([
    [{ code: "same_password", status: 422 }, "nueva", /distinta/],
    [{ code: "weak_password", status: 422 }, "nueva", /adivinar/],
    [{ code: "reauthentication_needed", status: 400 }, undefined, /vuelve a entrar/],
    [{ code: "over_request_rate_limit", status: 429 }, undefined, /minutos/],
    [{ code: undefined, status: 500 }, undefined, /No se pudo/],
  ])("explica lo que contesta el servidor (%o)", async (error, campo, dice) => {
    updateUser.mockResolvedValue({ data: {}, error: { ...error, message: "secreto" } });
    const r = await cambiar(NUEVA);
    expect(r).toMatchObject({ ok: false, error: expect.stringMatching(dice) });
    expect("campo" in r ? r.campo : undefined).toBe(campo);
    expect(registros.join()).not.toMatch(/secreto|frase de prueba/);
  });

  it("en la demostración no se cambia", async () => {
    entrar("demo@ejemplo.test");
    expect(await cambiar(NUEVA)).toMatchObject({ ok: false });
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("sin sesión, a la entrada", async () => {
    estado.sesion = null;
    expect(await redirigeA(cambiar(NUEVA))).toMatch(/^\/entrar/);
  });
});
