import { beforeEach, describe, expect, it, vi } from "vitest";
import { estado, supabaseFalso } from "./entorno";

// La regla real de lib/admin/superadmin (las demás pruebas de /admin la reemplazan por un doble): solo un correo
// confirmado de la tabla, y nunca la cuenta de la demo.
vi.mock("next/navigation", () => import("./mocks/navegacion"));
vi.mock("@/lib/supabase/admin", () => import("./mocks/admin"));
vi.mock("@/lib/supabase/servidor", () => ({ clienteConSesion: async () => estado.admin }));

const { esSuperadmin } = await import("@/lib/admin/superadmin");

const CONFIRMADO = "2026-12-01T10:00:00Z";

beforeEach(() => {
  vi.stubEnv("DEMO_CORREO", "demo@ejemplo.com");
  estado.admin = supabaseFalso({ superadmins: [{ correo: "dueno@ejemplo.com" }, { correo: "demo@ejemplo.com" }] });
});

describe("esSuperadmin", () => {
  it("un correo confirmado de la tabla sí (sin importar mayúsculas)", async () => {
    expect(await esSuperadmin({ email: "Dueno@Ejemplo.com", email_confirmed_at: CONFIRMADO })).toBe(true);
  });

  it("un correo sin confirmar no, aunque esté en la tabla", async () => {
    expect(await esSuperadmin({ email: "dueno@ejemplo.com", email_confirmed_at: null })).toBe(false);
    expect(await esSuperadmin({ email: "dueno@ejemplo.com" })).toBe(false);
  });

  it("la cuenta de la demo nunca, aunque alguien la haya puesto en la tabla", async () => {
    expect(await esSuperadmin({ email: "demo@ejemplo.com", email_confirmed_at: CONFIRMADO })).toBe(false);
  });

  it("un correo que no está en la tabla, o sin usuario, no", async () => {
    expect(await esSuperadmin({ email: "otro@ejemplo.com", email_confirmed_at: CONFIRMADO })).toBe(false);
    expect(await esSuperadmin(null)).toBe(false);
  });
});
