import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Dependencias } from "@/lib/asistente/procesar";
import type { DependenciasPreparar } from "@/lib/encuentra24/llenar";
import { BaseMemoria } from "./base-memoria";
import { ID, estado, formulario, redirigeA } from "./entorno";

// «Preparar un anuncio» desde la pantalla de Anuncios (app/panel/anuncios/preparar-acciones.ts): escribe el texto con los frenos de
// siempre, no cobra dos veces por un doble toque y con la casa de otro corredor no hace nada.

vi.mock("next/navigation", () => import("./mocks/navegacion"));
vi.mock("next/cache", () => import("./mocks/cache"));
vi.mock("next/headers", () => import("./mocks/headers"));
vi.mock("@/lib/panel/sesion", () => import("./mocks/sesion"));
vi.mock("@/lib/supabase/admin", () => import("./mocks/admin"));
vi.mock("@/lib/asistente/dependencias", () => import("./mocks/dependencias"));
const ia = { llamadas: 0, uso: 0, turno: true, conEnergia: true, falla: null as Error | null, mientras: null as (() => void) | null };
vi.mock("@/lib/encuentra24/extension-servidor", () => ({ dependenciasPreparar: () => dependencias() }));

const { prepararAnuncioDeCasa } = await import("@/app/panel/anuncios/preparar-acciones");

const VENDIDA = "60000000-0000-4000-8000-000000000003";
const ENVIO = "a0000000-0000-4000-8000-000000000001";
let base: BaseMemoria;

function dependencias(): DependenciasPreparar {
  const repo = {
    presupuestoIA: async () => ({ gastoDia: ia.conEnergia ? 0 : 5, gastoMes: 0, topeDia: 5, topeMes: 100 }),
    propiedadPorCodigo: async (corredorId: string, codigo: string) => base.tablas.propiedades.find((p) => p.corredor_id === corredorId && p.codigo === codigo) ?? null,
    guardarBorradorAnuncio: async (corredorId: string, propiedadId: string, titulo: string, texto: unknown) => {
      const ya = base.tablas.anuncios_e24.find((a) => a.corredor_id === corredorId && a.propiedad_id === propiedadId && a.estado === "borrador");
      if (ya) Object.assign(ya, { titulo, texto_preparado: texto });
      else base.tablas.anuncios_e24.push({ id: "80000000-0000-4000-8000-000000000009", corredor_id: corredorId, propiedad_id: propiedadId, estado: "borrador", referencia: "NUEVO1", titulo, texto_preparado: texto });
      return "NUEVO1";
    },
    registrarUso: async () => void ia.uso++,
  };
  const cerebro = {
    prepararAnuncio: async () => {
      ia.llamadas++;
      ia.mientras?.();
      if (ia.falla) throw ia.falla;
      return { tituloEs: "Casa con vista", descripcionEs: "Linda.", tituloEn: "House with a view", descripcionEn: "Nice.", ordenFotos: [], sugerencias: [], consumo: { tokensEntrada: 10, tokensSalida: 20, costoUsd: 0.01 } };
    },
  };
  return { db: estado.admin as unknown as SupabaseClient, deps: { repo, cerebro, registrar: () => {} } as unknown as Dependencias, hayTurno: async () => ia.turno };
}

function armar(corredor: Record<string, unknown> = {}) {
  const casa = (id: string, corredor_id: string, codigo: string, extra = {}) => ({ id, corredor_id, codigo, titulo: "Casa en Escazú", estado: "activa", fotos: [], ...extra });
  base = new BaseMemoria(
    {
      propiedades: [casa(ID.casa, ID.deluxe, "DLX-1"), casa(VENDIDA, ID.deluxe, "DLX-2", { estado: "vendida" }), casa(ID.casaAjena, ID.otro, "AJENA-1")],
      anuncios_e24: [],
      alertas: [],
    },
    ID.deluxe,
  );
  estado.admin = base.backend;
  estado.sesion = { corredor: { id: ID.deluxe, activo: true, nombre_asistente: "Patty", ...corredor }, usuario: { id: ID.usuario, email: "patricia@ejemplo.com" }, supabase: base.sesion };
}

const pedir = (campos: Record<string, string> = { casa: ID.casa }) => prepararAnuncioDeCasa(formulario(campos));

beforeEach(() => {
  Object.assign(ia, { llamadas: 0, uso: 0, turno: true, conEnergia: true, falla: null, mientras: null });
  vi.spyOn(console, "error").mockImplementation(() => {});
  armar();
});

describe("Preparar un anuncio", () => {
  it("escribe el texto, suma el gasto y lleva a ese anuncio para revisarlo", async () => {
    const r = await pedir();
    expect(r).toEqual({ ok: true, aviso: "Listo: Patty escribió el anuncio. Revísalo antes de publicarlo.", ir: "/panel/anuncios/80000000-0000-4000-8000-000000000009" });
    expect(base.tablas.anuncios_e24).toMatchObject([{ corredor_id: ID.deluxe, propiedad_id: ID.casa, estado: "borrador", titulo: "Casa con vista" }]);
    expect(ia).toMatchObject({ llamadas: 1, uso: 1 });
  });

  it("con la casa de otro corredor, una vendida o un id raro no hace nada", async () => {
    const antes = JSON.stringify([base.tablas.propiedades, base.tablas.anuncios_e24]);
    for (const casa of [ID.casaAjena, VENDIDA, "60000000-0000-4000-8000-00000000ffff", "1 or 1=1", ""]) {
      expect(await pedir({ casa }), casa).toMatchObject({ ok: false, campo: "casa" });
    }
    expect(ia.llamadas).toBe(0);
    expect(JSON.stringify([base.tablas.propiedades, base.tablas.anuncios_e24])).toBe(antes);
    expect(base.sinCorredor).toEqual([]);
  });

  it("sin sesión, a entrar", async () => {
    estado.sesion = null;
    expect(await redirigeA(pedir())).toBe("/entrar");
  });

  it("respeta los frenos: sin energía o con varios seguidos no llama a la IA y dice por qué", async () => {
    ia.conEnergia = false;
    expect(await pedir()).toMatchObject({ ok: false, error: expect.stringContaining("límite") });
    Object.assign(ia, { conEnergia: true, turno: false });
    expect(await pedir()).toMatchObject({ ok: false, error: expect.stringContaining("Espera un minuto") });
    expect(ia).toMatchObject({ llamadas: 0, uso: 0 });
  });

  it("en la demo no gasta ni guarda nada, y lo dice", async () => {
    armar({ activo: false });
    expect(await pedir()).toEqual({ ok: true, aviso: expect.stringContaining("En la demo Patty no escribe anuncios de verdad") });
    expect(ia.llamadas).toBe(0);
    expect(base.tablas.anuncios_e24).toEqual([]);
  });
});

describe("un doble toque", () => {
  it("escribe y cobra una sola vez; para otra casa, sí es otro pedido", async () => {
    const [primero, segundo] = [await pedir({ casa: ID.casa, envio: ENVIO }), await pedir({ casa: ID.casa, envio: ENVIO })];
    expect(primero).toMatchObject({ ok: true, ir: expect.any(String) });
    expect(segundo).toEqual({ ok: true, aviso: "Ese anuncio ya se está preparando: en un momento sale en «Por publicar»." });
    expect(ia).toMatchObject({ llamadas: 1, uso: 1 });
    expect(await pedir({ casa: VENDIDA, envio: ENVIO })).toMatchObject({ ok: false });
  });

  it("si falla, se puede volver a intentar con la misma pantalla, y el motivo no trae detalles técnicos", async () => {
    ia.falla = Object.assign(new Error("caída del servicio"), { status: 529 });
    const r = await pedir({ casa: ID.casa, envio: ENVIO });
    expect(r).toMatchObject({ ok: false });
    expect(JSON.stringify(r)).not.toMatch(/caída|529/);
    ia.falla = null;
    expect(await pedir({ casa: ID.casa, envio: ENVIO })).toMatchObject({ ok: true, ir: expect.any(String) });
  });

  it("si la base no contesta, también se puede reintentar", async () => {
    base.falla["select propiedades"] = { code: "57014" };
    expect(await pedir({ casa: ID.casa, envio: ENVIO })).toEqual({ ok: false, error: "No se pudo preparar el anuncio. Vuelve a intentarlo en un rato." });
    expect(await pedir({ casa: ID.casa, envio: ENVIO })).toMatchObject({ ok: true });
  });

  it("si la casa se vende mientras se escribe, no dice que quedó listo", async () => {
    ia.mientras = () => Object.assign(base.tablas.propiedades[0]!, { estado: "vendida" });
    expect(await pedir()).toEqual({ ok: false, error: "Esa casa ya no está en oferta. Elige otra.", campo: "casa" });
  });
});
