import { beforeEach, describe, expect, it, vi } from "vitest";
import { ID, estado, formulario, redirigeA, supabaseFalso } from "./entorno";

// "Ya lo renové" y "Cambiar la fecha" (app/panel/anuncios/acciones.ts): solo sobre un anuncio publicado o vencido del
// corredor de la sesión; el cambio lo hace el backend con su corredor_id.

vi.mock("next/navigation", () => import("./mocks/navegacion"));
vi.mock("next/cache", () => import("./mocks/cache"));
vi.mock("next/headers", () => import("./mocks/headers"));
vi.mock("@/lib/panel/sesion", () => import("./mocks/sesion"));
vi.mock("@/lib/supabase/admin", () => import("./mocks/admin"));

const { renovarAnuncio, cambiarVencimiento } = await import("@/app/panel/anuncios/acciones");

const A = "80000000-0000-4000-8000-000000000001";
const AJENO = "80000000-0000-4000-8000-000000000002";
const BORRADOR = "80000000-0000-4000-8000-000000000003";
const fila = (id: string, corredor: string, extra: Record<string, unknown> = {}) => ({
  id,
  corredor_id: corredor,
  estado: "activo",
  vence_en: "2026-12-11",
  aviso_vencimiento_enviado_at: "2026-12-08T10:00:00Z",
  ...extra,
});

function hoy(): string {
  return new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "America/Costa_Rica" }).format(new Date());
}
const masDias = (n: number) => new Date(Date.parse(`${hoy()}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

beforeEach(() => {
  const tablas = () => ({
    anuncios_e24: [fila(A, ID.deluxe, { estado: "vencido" }), fila(AJENO, ID.otro), fila(BORRADOR, ID.deluxe, { estado: "borrador", vence_en: null })],
  });
  estado.admin = supabaseFalso(tablas());
  estado.sesion = {
    corredor: { id: ID.deluxe, activo: true, zona_horaria: "America/Costa_Rica" },
    usuario: { id: ID.usuario, email: "patricia@ejemplo.com" },
    supabase: supabaseFalso(tablas()),
  };
});

describe("Ya lo renové", () => {
  it("deja el anuncio activo, 30 días desde hoy y con el aviso por mandar", async () => {
    const url = await redirigeA(renovarAnuncio(formulario({ id: A, volver: "lista" })));
    expect(url).toContain("/panel/anuncios?aviso=");
    expect(estado.admin.tablas.anuncios_e24[0]).toMatchObject({ estado: "activo", vence_en: masDias(30), aviso_vencimiento_enviado_at: null });
    expect(estado.admin.escrituras).toHaveLength(1);
    expect(estado.admin.escrituras[0].filtros).toContainEqual(["corredor_id", ID.deluxe]);
  });

  it("vuelve a la guía de publicar de ese anuncio si viene de ahí", async () => {
    expect(await redirigeA(renovarAnuncio(formulario({ id: A, volver: "publicar" })))).toContain(`/panel/anuncios/${A}/publicar?aviso=`);
  });

  it("con datos de otro corredor no hace nada", async () => {
    const url = await redirigeA(renovarAnuncio(formulario({ id: AJENO, volver: "lista" })));
    expect(decodeURIComponent(url)).toContain("No encontré ese anuncio");
    expect(estado.admin.escrituras).toEqual([]);
  });

  it("un anuncio por publicar o un id raro no se toca", async () => {
    await redirigeA(renovarAnuncio(formulario({ id: BORRADOR })));
    await redirigeA(renovarAnuncio(formulario({ id: "no-es-un-id" })));
    expect(estado.admin.escrituras).toEqual([]);
  });

  it("sin sesión manda a entrar", async () => {
    estado.sesion = null;
    expect(await redirigeA(renovarAnuncio(formulario({ id: A })))).toBe("/entrar");
  });
});

describe("Cambiar la fecha", () => {
  it("guarda la fecha elegida y deja el aviso por mandar", async () => {
    await redirigeA(cambiarVencimiento(formulario({ id: A, vence_en: masDias(10) })));
    expect(estado.admin.tablas.anuncios_e24[0]).toMatchObject({ estado: "activo", vence_en: masDias(10), aviso_vencimiento_enviado_at: null });
  });

  it("una fecha que ya pasó (dentro del año) lo deja vencido", async () => {
    await redirigeA(cambiarVencimiento(formulario({ id: A, vence_en: masDias(-5) })));
    expect(estado.admin.tablas.anuncios_e24[0]).toMatchObject({ estado: "vencido", vence_en: masDias(-5) });
  });

  it("rechaza fechas fuera de rango o inválidas sin escribir", async () => {
    for (const v of [masDias(-366), masDias(121), "", "2026-02-30", "pronto"]) {
      const url = await redirigeA(cambiarVencimiento(formulario({ id: A, vence_en: v })));
      expect(url).toContain("?aviso=");
    }
    expect(estado.admin.escrituras).toEqual([]);
  });

  it("con datos de otro corredor no hace nada", async () => {
    await redirigeA(cambiarVencimiento(formulario({ id: AJENO, vence_en: masDias(10) })));
    expect(estado.admin.escrituras).toEqual([]);
    expect(estado.admin.tablas.anuncios_e24[1].vence_en).toBe("2026-12-11");
  });
});
