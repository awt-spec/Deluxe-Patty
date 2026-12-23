import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Resultado } from "@/lib/panel/resultado";
import { BaseMemoria } from "./base-memoria";
import { ID, estado, formulario } from "./entorno";

// «Le escribí otra vez» desde la ficha de un dueño: cuenta los días sin respuesta desde hoy, se deshace y nunca toca a otro corredor.

vi.mock("next/navigation", () => import("./mocks/navegacion"));
vi.mock("next/cache", () => import("./mocks/cache"));
vi.mock("next/headers", () => import("./mocks/headers"));
vi.mock("@/lib/panel/sesion", () => import("./mocks/sesion"));
vi.mock("@/lib/supabase/admin", () => import("./mocks/admin"));
vi.mock("@/lib/asistente/dependencias", () => import("./mocks/dependencias"));

const { escribirOtraVez } = await import("@/app/panel/duenos/ficha-acciones");
const { deshacerDueno } = await import("@/app/panel/duenos/acciones");

const ANA = "70000000-0000-4000-8000-000000000001";
const AJENO = "70000000-0000-4000-8000-000000000002";
const HACE_9_DIAS = "2026-12-14T15:00:00+00:00";

let base: BaseMemoria;
const lead = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  corredor_id: ID.deluxe,
  url: "https://www.encuentra24.com/costa-rica-es/bienes-raices-venta-de-propiedades-casas/casa/123",
  titulo: "Vendo mi casa",
  zona: "Escazú",
  precio: 350000,
  moneda: "USD",
  habitaciones: 3,
  m2_construccion: 220,
  descripcion: null,
  nombre_anunciante: "Ana Mora",
  anunciante_e24_id: null,
  telefono: "+50688881234",
  notas: null,
  es_dueno: true,
  senales: ["Habla en primera persona"],
  estado_contacto: "contactado",
  estado_at: HACE_9_DIAS,
  propiedad_id: null,
  ...extra,
});
const armar = (extra: Record<string, unknown> = {}) => {
  base = new BaseMemoria({ leads_duenos: [lead(ANA, extra), lead(AJENO, { corredor_id: ID.otro })], corredores_bloqueados: [], propiedades: [] }, ID.deluxe);
  estado.admin = base.backend;
  estado.sesion = { corredor: { id: ID.deluxe, activo: true, nombre: "Deluxe", zona_horaria: "America/Costa_Rica" }, usuario: { id: ID.usuario, email: "patricia@ejemplo.com" }, supabase: base.sesion };
};
const de = (id: string) => base.tablas.leads_duenos.find((l) => l.id === id)!;
const escribir = (id: string) => escribirOtraVez(formulario({ lead: id }));
const error = (r: Resultado) => (r.ok ? `salió bien: ${r.aviso}` : r.error);

beforeEach(() => armar());

describe("le escribí otra vez", () => {
  it("sigue en su etapa, la espera empieza hoy y Deshacer devuelve la fecha de antes", async () => {
    const r = await escribir(ANA);
    expect(r).toMatchObject({ ok: true, aviso: "Anotado: hoy le escribiste otra vez a Ana Mora." });
    expect(de(ANA).estado_contacto).toBe("contactado");
    expect(Date.now() - Date.parse(de(ANA).estado_at as string)).toBeLessThan(60_000);

    const vuelta = await deshacerDueno(formulario(r.ok ? r.deshacer! : {}));
    expect(vuelta.ok, error(vuelta)).toBe(true);
    expect(de(ANA)).toMatchObject({ estado_contacto: "contactado", estado_at: HACE_9_DIAS, es_dueno: true, senales: ["Habla en primera persona"] });
  });

  it("si ya contestó en otra pantalla, no le borra la fecha: dice en qué etapa va", async () => {
    armar({ estado_contacto: "respondio" });
    expect(error(await escribir(ANA))).toBe("Ana Mora ya va en «Respondieron». Actualicé la lista.");
    expect(de(ANA).estado_at).toBe(HACE_9_DIAS);
    armar({ estado_contacto: "descartado", nombre_anunciante: null });
    expect(error(await escribir(ANA))).toBe("Ese dueño ya va en «Descartados». Actualicé la lista.");
  });

  it("con un dueño de otro corredor, o algo que no es un dueño, no hace nada", async () => {
    expect(error(await escribir(AJENO))).toBe("No encontré ese dueño.");
    expect(error(await escribir("x' or 1=1"))).toBe("No encontré ese dueño.");
    expect(de(AJENO).estado_at).toBe(HACE_9_DIAS);
    expect(base.sinCorredor).toEqual([]);
  });

  it("si la base falla, lo dice y no anota nada de la persona", async () => {
    const anotado = vi.spyOn(console, "error").mockImplementation(() => {});
    base.falla["update leads_duenos"] = { code: "57014", message: "secreto de Ana Mora" };
    expect(error(await escribir(ANA))).toBe("No se pudo guardar. Vuelve a intentarlo.");
    expect(JSON.stringify(anotado.mock.calls)).not.toContain("Ana");
    expect(JSON.stringify(anotado.mock.calls)).toContain("57014");
    anotado.mockRestore();
  });
});
