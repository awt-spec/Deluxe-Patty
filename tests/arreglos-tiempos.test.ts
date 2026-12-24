// Regresión de dos fallas de tiempos (QA): la mejora de fotos guarda cada foto pagada apenas se sube y no empieza una
// nueva sin tiempo, y cada llamada a Google lleva su tope.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Cerebro } from "../lib/asistente/cerebro";
import type { Dependencias } from "../lib/asistente/contexto";
import type { EditorFotos } from "../lib/fotos/editor";
import { TIEMPO_POR_FOTO_MS, mejorarFotos } from "../lib/fotos/mejorar";
import * as google from "../lib/google/google";
import type { EnviadorWhatsApp } from "../lib/whatsapp/enviar";
import { corredorBase, repoEnMemoria } from "./dobles";

const B = "https://proyecto.supabase.co/storage/v1/object/public/fotos/c1/p1/originales";

function armar(cantidad: number, msPorFoto: number, plazoRelativo?: number) {
  const db = repoEnMemoria(corredorBase());
  db.propiedades.push({
    id: "p1", codigo: "DLX-1", titulo: "Casa", tipo: "casa", operacion: "venta",
    precio: 1, moneda: "USD", provincia: null, canton: null, distrito: null, zona: null,
    habitaciones: null, banos: null, m2_construccion: null, m2_terreno: null, descripcion: null,
    amenidades: [], url_e24: null, estado: "activa",
    fotos: Array.from({ length: cantidad }, (_, i) => ({ url: `${B}/f${i + 1}.jpg`, orden: i + 1 })),
  });
  const editor = {
    mejorar: vi.fn(
      (b: Buffer) => new Promise((ok) => setTimeout(() => ok({ imagen: Buffer.concat([Buffer.from("m:"), b]), costoUsd: 0.2 }), msPorFoto)),
    ),
  };
  const deps = {
    repo: db.repo,
    cerebro: {} as Cerebro,
    whatsapp: {} as EnviadorWhatsApp,
    plantillaAviso: "a",
    plantillaRecordatorio: "r",
    fotos: editor as unknown as EditorFotos,
    registrar: () => {},
    plazo: plazoRelativo === undefined ? undefined : Date.now() + plazoRelativo,
  } as Dependencias;
  return { db, editor, deps };
}

describe("mejorarFotos: lo pagado queda guardado y respeta el plazo", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2026-12-21T15:00:00Z"), toFake: ["setTimeout", "clearTimeout", "Date"] });
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://proyecto.supabase.co");
    vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(Buffer.from(url), { headers: { "content-type": "image/jpeg" } })));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("cada foto se guarda en la ficha apenas se sube, antes de que termine el lote", async () => {
    const t = armar(6, 90_000);
    const fusionar = vi.spyOn(t.db.repo, "fusionarFotos");
    const promesa = mejorarFotos(t.deps, corredorBase(), "DLX-1", async () => {});
    await vi.advanceTimersByTimeAsync(91_000);
    // Primera vuelta (3 fotos) ya en la base, con la segunda todavía en curso.
    expect(fusionar).toHaveBeenCalledTimes(3);
    expect(t.db.propiedades[0].fotos.filter((f) => f.mejorada_url)).toHaveLength(3);
    await vi.advanceTimersByTimeAsync(91_000);
    const r = await promesa;
    expect(r.mejoradas).toHaveLength(6);
    expect(t.db.propiedades[0].fotos.every((f) => f.mejorada_url)).toBe(true);
  });

  it("las escrituras simultáneas no se pisan: todas las fotos de la misma vuelta quedan", async () => {
    const t = armar(3, 1_000);
    const promesa = mejorarFotos(t.deps, corredorBase(), "DLX-1", async () => {});
    await vi.advanceTimersByTimeAsync(2_000);
    await promesa;
    expect(t.db.propiedades[0].fotos.map((f) => Boolean(f.mejorada_url))).toEqual([true, true, true]);
  });

  it("con plazo, no empieza una foto si no queda tiempo para ella y dice cómo seguir", async () => {
    // 200 s de plazo: la primera vuelta (3) empieza; a los 90 s quedan 110 s < tope por foto y no empieza otra.
    const t = armar(12, 90_000, 200_000);
    const promesa = mejorarFotos(t.deps, corredorBase(), "DLX-1", async () => {});
    await vi.advanceTimersByTimeAsync(200_000);
    const r = await promesa;
    expect(TIEMPO_POR_FOTO_MS).toBeGreaterThan(110_000);
    expect(t.editor.mejorar).toHaveBeenCalledTimes(3);
    expect(r.mejoradas).toHaveLength(3);
    expect(r.mensajes[0]).toContain("No me alcanzó el tiempo para 9 fotos");
    expect(r.mensajes[0]).toContain("fotos DLX-1");
    // Las ya mejoradas no se vuelven a pagar al pedirlo otra vez.
    expect(t.db.propiedades[0].fotos.filter((f) => f.mejorada_url)).toHaveLength(3);
  });

  it("sin tiempo para ninguna, no llama al editor", async () => {
    const t = armar(2, 1_000, 30_000);
    const r = await mejorarFotos(t.deps, corredorBase(), "DLX-1", async () => {});
    expect(t.editor.mejorar).not.toHaveBeenCalled();
    expect(r.mensajes[0]).toContain("No me alcanzó el tiempo");
  });
});

describe("Google: cada llamada lleva tiempo de espera", () => {
  const llamadas: (RequestInit | undefined)[] = [];
  const f = (async (_u: unknown, init?: RequestInit) => {
    llamadas.push(init);
    return new Response(
      JSON.stringify({
        access_token: "a", expires_in: 1, scope: "", email: "x@y.z", id: "e1", messages: [], calendars: {},
        threadId: "h", internalDate: "0", payload: {},
      }),
      { status: 200 },
    );
  }) as unknown as typeof fetch;
  beforeEach(() => {
    llamadas.length = 0;
  });

  it("OAuth, Gmail y Calendar pasan un AbortSignal", async () => {
    const c = { clienteId: "c", secreto: "s", vuelta: "https://app.test/vuelta" };
    const ev = { titulo: "t", descripcion: "d", lugar: null, inicio: new Date(0), fin: new Date(1), invitado: null };
    await google.cambiarCodigo(c, "codigo", f);
    await google.renovarAcceso(c, "r", f);
    await google.correoDeLaCuenta("tok", f);
    await google.guardarEvento("tok", "primary", "e1", ev, false, f);
    await google.guardarEvento("tok", "primary", "e1", ev, true, f);
    await google.borrarEvento("tok", "primary", "e1", f);
    await google.ocupado("tok", "primary", new Date(0), new Date(1), f);
    await google.correosNuevos("tok", 0, f);
    await google.leerCorreo("tok", "m1", f);
    await google.crearBorrador("tok", "h", "crudo", f);
    await google.enviarCorreo("tok", "crudo", f);
    expect(llamadas).toHaveLength(11);
    for (const init of llamadas) expect(init?.signal).toBeInstanceOf(AbortSignal);
    expect(google.TIEMPO_ESPERA_GOOGLE_MS).toBeLessThanOrEqual(30_000);
  });
});
