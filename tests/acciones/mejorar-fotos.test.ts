import { beforeEach, describe, expect, it, vi } from "vitest";
import { ID, estado, supabaseFalso } from "./entorno";

// H-04 (QA): mejorar una foto no respetaba `imagenes_activas` (solo miraba la demo y el tope).

vi.mock("next/navigation", () => import("./mocks/navegacion"));
vi.mock("next/cache", () => import("./mocks/cache"));
vi.mock("next/headers", () => import("./mocks/headers"));
vi.mock("@/lib/panel/sesion", () => import("./mocks/sesion"));
vi.mock("@/lib/supabase/admin", () => import("./mocks/admin"));

const presupuesto = { gastoDia: 0, gastoMes: 0, topeDia: 10, topeMes: 150 };
vi.mock("@/lib/asistente/dependencias", () => ({
  dependenciasPara: () => ({ repo: { presupuestoIA: async () => presupuesto }, fotos: {} }),
}));
const mejorarFotos = vi.fn(async () => ({ mensajes: ["Listo"], mejoradas: [{ numero: 1, url: "https://x/1.jpg" }], fallidas: 0 }));
vi.mock("@/lib/fotos/mejorar", () => ({ mejorarFotos }));

const { mejorarFotoRedes } = await import("@/app/panel/propiedades/[id]/redes/acciones");

const foto = (corredorId: string, casaId: string) => `https://sb.test/storage/v1/object/public/fotos/${corredorId}/${casaId}/originales/1.jpg`;
const MIA = foto(ID.deluxe, ID.casa);
const AJENA = foto(ID.otro, ID.casaAjena);

let corredor: Record<string, unknown>;

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://sb.test");
  Object.assign(presupuesto, { gastoDia: 0, gastoMes: 0 });
  corredor = { id: ID.deluxe, activo: true, imagenes_activas: true };
  const filas = {
    propiedades: [
      { id: ID.casa, corredor_id: ID.deluxe, codigo: "DP-1", titulo: "Casa", fotos: [{ url: MIA, orden: 1 }], estado: "activa" },
      { id: ID.casaAjena, corredor_id: ID.otro, codigo: "OT-1", titulo: "Ajena", fotos: [{ url: AJENA, orden: 1 }], estado: "activa" },
    ],
  };
  estado.sesion = { corredor, usuario: { id: ID.usuario, email: "patricia@ejemplo.com" }, supabase: supabaseFalso(filas) };
  estado.admin = supabaseFalso(structuredClone(filas));
});

describe("Mejorar una foto con IA", () => {
  it("con las imágenes apagadas por el superadmin no llama a OpenAI", async () => {
    corredor.imagenes_activas = false;
    expect(await mejorarFotoRedes(ID.casa, MIA)).toMatchObject({ ok: false, motivo: expect.stringContaining("Las imágenes con IA están apagadas") });
    expect(mejorarFotos).not.toHaveBeenCalled();
  });

  it("con el tope de gasto superado tampoco", async () => {
    presupuesto.gastoDia = 99;
    expect(await mejorarFotoRedes(ID.casa, MIA)).toMatchObject({ ok: false, motivo: expect.stringContaining("límite de gasto") });
    expect(mejorarFotos).not.toHaveBeenCalled();
  });

  it("en la demo no, y con la casa de otro corredor no hace nada", async () => {
    corredor.activo = false;
    expect(await mejorarFotoRedes(ID.casa, MIA)).toMatchObject({ ok: false });
    corredor.activo = true;
    expect(await mejorarFotoRedes(ID.casaAjena, AJENA)).toMatchObject({ ok: false });
    expect(await mejorarFotoRedes(ID.casa, AJENA)).toMatchObject({ ok: false });
    expect(mejorarFotos).not.toHaveBeenCalled();
  });

  it("con todo en orden, mejora solo esa foto", async () => {
    expect(await mejorarFotoRedes(ID.casa, MIA)).toEqual({ ok: true, url: "https://x/1.jpg" });
    expect(mejorarFotos).toHaveBeenCalledTimes(1);
    expect(mejorarFotos).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ id: ID.deluxe }), "DP-1", expect.any(Function), MIA);
  });
});
