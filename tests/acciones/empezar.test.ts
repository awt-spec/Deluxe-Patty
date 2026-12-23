import { beforeEach, describe, expect, it, vi } from "vitest";
import { estado, formulario, ID, redirigeA, supabaseFalso } from "./entorno";

// «Más tarde» en la tarjeta de la puesta en marcha del Inicio (app/panel/empezar/acciones.ts): se esconde unos días en este
// navegador, solo para ese corredor, y se puede deshacer.

vi.mock("next/navigation", () => import("./mocks/navegacion"));
vi.mock("@/lib/panel/sesion", () => import("./mocks/sesion"));

const galletas = new Map<string, { valor: string; opciones: Record<string, unknown> }>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (n: string) => (galletas.has(n) ? { name: n, value: galletas.get(n)!.valor } : undefined),
    set: (n: string, valor: string, opciones: Record<string, unknown>) => void galletas.set(n, { valor, opciones }),
    delete: (n: string) => void galletas.delete(n),
  }),
}));

import { dejarParaLuego } from "@/app/panel/empezar/acciones";
import { TarjetaPuesta } from "@/app/panel/empezar/tarjeta";
import { COOKIE_LUEGO } from "@/lib/panel/puesta";
import { aFormulario } from "@/lib/panel/resultado";

const tarjeta = (corredor: string) => TarjetaPuesta({ corredor, asistente: "Patty", listos: 3, total: 6, hechos: [true, false, true, true, false, false] });

beforeEach(() => {
  galletas.clear();
  estado.sesion = { supabase: supabaseFalso(), corredor: { id: ID.deluxe, activo: true, nombre_asistente: "Patty" }, usuario: { id: ID.usuario, email: "corredor@ejemplo.test" } };
});

describe("«Más tarde» en la puesta en marcha", () => {
  it("esconde la tarjeta tres días, solo la de ese corredor", async () => {
    expect(await tarjeta(ID.deluxe)).not.toBeNull();
    // El corredor sale de la sesión: lo que traiga el formulario no cuenta.
    expect(await dejarParaLuego(formulario({ corredor: ID.otro, corredor_id: ID.otro }))).toMatchObject({ ok: true });
    expect(galletas.get(COOKIE_LUEGO)).toMatchObject({ valor: ID.deluxe, opciones: { maxAge: 3 * 86_400, httpOnly: true, sameSite: "lax", secure: true } });
    expect(await tarjeta(ID.deluxe)).toBeNull();
    expect(await tarjeta(ID.otro)).not.toBeNull();
  });

  it("se deshace: la tarjeta vuelve", async () => {
    const r = await dejarParaLuego(formulario({}));
    if (!r.ok || !r.deshacer) throw new Error("no trae cómo deshacer");
    const d = await dejarParaLuego(aFormulario(r.deshacer));
    expect(d).toEqual({ ok: true });
    expect(await tarjeta(ID.deluxe)).not.toBeNull();
  });

  it("sin sesión, a la entrada", async () => {
    estado.sesion = null;
    expect(await redirigeA(dejarParaLuego(formulario({})))).toBe("/entrar");
    expect(galletas.size).toBe(0);
  });
});
