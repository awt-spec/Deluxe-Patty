import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { formulario, redirigeA } from "./entorno";

// La entrada (app/entrar): lo que no se pudo se dice junto al campo, sin salir de la pantalla ni borrar lo escrito.

vi.mock("next/navigation", () => import("./mocks/navegacion"));

const galletas = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    getAll: () => [...galletas].map(([name, value]) => ({ name, value })),
    get: (n: string) => (galletas.has(n) ? { name: n, value: galletas.get(n)! } : undefined),
    set: (n: string, v: string) => void galletas.set(n, v),
    delete: (n: string | { name: string }) => void galletas.delete(typeof n === "string" ? n : n.name),
  }),
  headers: async () => new Headers({ origin: "http://localhost:3000" }),
}));

const { signInWithPassword, signInWithOtp, abrirSesionDemo } = vi.hoisted(() => ({ signInWithPassword: vi.fn(), signInWithOtp: vi.fn(), abrirSesionDemo: vi.fn() }));
vi.mock("@/lib/supabase/servidor", () => ({ clienteConSesion: async () => ({ auth: { signInWithPassword, signInWithOtp } }) }));
vi.mock("@/lib/panel/demo", () => ({ abrirSesionDemo }));

import { entrarDemo, iniciarSesion, pedirEnlace } from "@/app/entrar/acciones";
import { aDondeEntrar } from "@/lib/panel/entrada";
import { COOKIE_VOLVER, destinoTrasEnlace } from "@/lib/panel/volver-enlace";

const CORREO = "corredor@ejemplo.test";
const con = (d: Record<string, string>) => formulario({ correo: CORREO, contrasena: "una frase de prueba", ...d });
let registros: string[] = [];

beforeEach(() => {
  galletas.clear();
  signInWithPassword.mockReset().mockResolvedValue({ error: null });
  signInWithOtp.mockReset().mockResolvedValue({ error: null });
  abrirSesionDemo.mockReset().mockResolvedValue(true);
  registros = [];
  vi.spyOn(console, "error").mockImplementation((t: unknown) => void registros.push(String(t)));
});
afterEach(() => vi.restoreAllMocks());

describe("entrar con contraseña", () => {
  it("con los datos buenos abre el panel, o la pantalla en la que estaba", async () => {
    expect(await redirigeA(iniciarSesion(con({ correo: " Corredor@Ejemplo.test " })))).toBe("/panel");
    expect(signInWithPassword).toHaveBeenCalledWith({ email: CORREO, password: "una frase de prueba" });
    expect(await redirigeA(iniciarSesion(con({ volver: "/panel/clientes?tipo=alquiler" })))).toBe("/panel/clientes?tipo=alquiler");
    expect(await redirigeA(iniciarSesion(con({ volver: "//otro.sitio" })))).toBe("/panel");
  });

  it("la contraseña mala se dice junto a la contraseña, sin salir de la pantalla (lo escrito sigue ahí)", async () => {
    signInWithPassword.mockResolvedValue({ error: { status: 400, code: "invalid_credentials", message: CORREO } });
    expect(await iniciarSesion(con({}))).toMatchObject({ ok: false, campo: "contrasena", error: expect.stringMatching(/no son correctos/) });
    expect(registros.join()).not.toContain(CORREO);
  });

  it("sin contraseña pide escribirla: no dice que está mal", async () => {
    expect(await iniciarSesion(con({ contrasena: "" }))).toMatchObject({ ok: false, campo: "contrasena", error: "Escribe tu contraseña." });
    expect(signInWithPassword).not.toHaveBeenCalled();
  });

  it.each(["", "corredor", "corredor@ejemplo", "dos correos@ejemplo.test"])("el correo «%s» no está completo", async (correo) => {
    expect(await iniciarSesion(con({ correo }))).toMatchObject({ ok: false, campo: "correo" });
    expect(signInWithPassword).not.toHaveBeenCalled();
  });

  it("muchos intentos seguidos y el servidor caído no se confunden con una contraseña mala", async () => {
    signInWithPassword.mockResolvedValue({ error: { status: 429, code: "over_request_rate_limit" } });
    const frenado = await iniciarSesion(con({}));
    expect(frenado).toMatchObject({ ok: false, error: expect.stringMatching(/Espera unos minutos/) });
    signInWithPassword.mockResolvedValue({ error: { name: "AuthRetryableFetchError", status: 0, message: CORREO } });
    const caido = await iniciarSesion(con({}));
    expect(caido).toMatchObject({ ok: false, error: expect.stringMatching(/No se pudo entrar/) });
    for (const r of [frenado, caido]) expect(r).not.toHaveProperty("campo");
    expect(registros).toHaveLength(1);
    expect(registros.join()).not.toContain(CORREO);
  });
});

describe("olvidé mi contraseña: un enlace por correo", () => {
  it("manda el enlace de siempre y guarda a dónde volver", async () => {
    expect(await pedirEnlace(con({ contrasena: "", volver: "/panel/agenda" }))).toMatchObject({ ok: true });
    expect(signInWithOtp).toHaveBeenCalledWith({
      email: CORREO,
      options: { shouldCreateUser: false, emailRedirectTo: expect.stringMatching(/\/auth\/confirmar$/) },
    });
    expect(destinoTrasEnlace(galletas.get(COOKIE_VOLVER))).toBe("/panel/agenda");
  });

  it("no deja una vuelta vieja si esta vez no hay", async () => {
    galletas.set(COOKIE_VOLVER, "vieja");
    await pedirEnlace(con({}));
    expect(galletas.has(COOKIE_VOLVER)).toBe(false);
  });

  it("sin el correo lo pide, y no manda nada", async () => {
    expect(await pedirEnlace(con({ correo: "" }))).toMatchObject({ ok: false, campo: "correo" });
    expect(signInWithOtp).not.toHaveBeenCalled();
  });

  it("contesta lo mismo exista o no la cuenta", async () => {
    const existe = await pedirEnlace(con({}));
    signInWithOtp.mockResolvedValue({ error: { status: 422, code: "otp_disabled", message: CORREO } });
    expect(await pedirEnlace(con({}))).toEqual(existe);
    expect(registros.join()).not.toContain(CORREO);
  });

  it("si no salió por el límite o porque no hay servidor, lo dice", async () => {
    signInWithOtp.mockResolvedValue({ error: { status: 429, code: "over_email_send_rate_limit" } });
    expect(await pedirEnlace(con({}))).toMatchObject({ ok: false, error: expect.stringMatching(/Espera/) });
    signInWithOtp.mockResolvedValue({ error: { name: "AuthRetryableFetchError", status: 0 } });
    expect(await pedirEnlace(con({}))).toMatchObject({ ok: false, error: expect.stringMatching(/No se pudo mandar/) });
  });

  it("si el correo no salió, no lo dice: solo pasa con las cuentas que existen, y lo sabe soporte", async () => {
    signInWithOtp.mockResolvedValue({ error: { name: "AuthRetryableFetchError", status: 500 } });
    expect(await pedirEnlace(con({}))).toMatchObject({ ok: true });
    expect(registros).toHaveLength(1);
  });
});

describe("ver la demo", () => {
  it("entra al panel; si no abre, lo dice ahí mismo", async () => {
    expect(await redirigeA(entrarDemo())).toBe("/panel");
    abrirSesionDemo.mockResolvedValue(false);
    expect(await entrarDemo()).toMatchObject({ ok: false, error: expect.stringMatching(/demo/) });
    abrirSesionDemo.mockRejectedValue(new Error(CORREO));
    expect(await entrarDemo()).toMatchObject({ ok: false });
    expect(registros.join()).not.toContain(CORREO);
  });
});

describe("con la sesión abierta no se vuelve a pedir la contraseña", () => {
  const SESION = "sb-local-auth-token";
  it("lleva al panel, o a la pantalla pedida", () => {
    expect(aDondeEntrar([SESION], undefined, null)).toBe("/panel");
    expect(aDondeEntrar([`${SESION}.0`, `${SESION}.1`], undefined, "/panel/agenda")).toBe("/panel/agenda");
    expect(aDondeEntrar([SESION], "enlace", null)).toBe("/panel");
  });
  it("si la sesión se cerró, pide entrar (y no da vueltas)", () => {
    expect(aDondeEntrar([SESION], "sesion", "/panel/agenda")).toBeNull();
    expect(aDondeEntrar([], undefined, "/panel/agenda")).toBeNull();
    expect(aDondeEntrar(["sb-local-auth-token-code-verifier"], undefined, null)).toBeNull();
  });
  it("desde la demo se puede entrar con la cuenta propia", async () => {
    await redirigeA(entrarDemo());
    expect(aDondeEntrar([SESION, ...galletas.keys()], undefined, null)).toBeNull();
    await redirigeA(iniciarSesion(con({})));
    expect(aDondeEntrar([SESION, ...galletas.keys()], undefined, null)).toBe("/panel");
  });
});
