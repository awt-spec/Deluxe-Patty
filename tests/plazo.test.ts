import { describe, expect, it, vi } from "vitest";
import type { Cerebro } from "../lib/asistente/cerebro";
import { SIN_CONSUMO } from "../lib/asistente/costo";
import { PLAZO_WEBHOOK_MS, SinTiempo, TOPE_CLASIFICAR_MS, TOPE_REDACTAR_MS, tiempoParaLlamada } from "../lib/asistente/plazo";
import { procesarMensaje, type Dependencias } from "../lib/asistente/procesar";
import type { EnviadorWhatsApp } from "../lib/whatsapp/enviar";
import { corredorBase, entrante, repoEnMemoria } from "./dobles";

describe("tiempoParaLlamada", () => {
  const t0 = 1_000_000;

  it("sin plazo (panel, simulador): el tope con un reintento", () => {
    expect(tiempoParaLlamada(undefined, t0, TOPE_REDACTAR_MS)).toEqual({ timeout: TOPE_REDACTAR_MS, maxRetries: 1 });
  });

  it("con tiempo de sobra: el tope con un reintento", () => {
    expect(tiempoParaLlamada(t0 + PLAZO_WEBHOOK_MS, t0, TOPE_REDACTAR_MS)).toEqual({ timeout: TOPE_REDACTAR_MS, maxRetries: 1 });
  });

  it("con poco tiempo: sin reintento y nunca más de lo que queda (con margen para enviar)", () => {
    expect(tiempoParaLlamada(t0 + 100_000, t0, TOPE_REDACTAR_MS)).toEqual({ timeout: TOPE_REDACTAR_MS, maxRetries: 0 });
    expect(tiempoParaLlamada(t0 + 40_000, t0, TOPE_REDACTAR_MS)).toEqual({ timeout: 25_000, maxRetries: 0 });
  });

  it("sin tiempo: no se llama", () => {
    expect(() => tiempoParaLlamada(t0 + 20_000, t0, TOPE_CLASIFICAR_MS)).toThrow(SinTiempo);
  });

  it("lo peor del camino largo (clasificar y redactar) cabe en el plazo con su margen", () => {
    // Cada llamada con su tope y un reintento, más la espera del reintento: menos que el plazo.
    const peor = 2 * TOPE_CLASIFICAR_MS + 2 * TOPE_REDACTAR_MS + 10_000;
    expect(peor).toBeLessThan(PLAZO_WEBHOOK_MS);
    expect(PLAZO_WEBHOOK_MS).toBeLessThan(300_000 - 45_000);
  });
});

describe("plazo del aviso de WhatsApp", () => {
  const armar = (plazo: number) => {
    const corredor = corredorBase();
    const db = repoEnMemoria(corredor);
    const whatsapp = { texto: vi.fn(async () => "wamid.out"), plantilla: vi.fn(async () => "wamid.aviso") };
    const cerebro = {
      clasificar: vi.fn(async (..._a: unknown[]) => ({ intencion: "consulta_propiedad", tema: "casa", consumo: SIN_CONSUMO })),
      responder: vi.fn(async (..._a: unknown[]) => ({ texto: "Sí, sigue disponible.", avisarCorredor: null, consumo: SIN_CONSUMO })),
    };
    const ahora = new Date("2026-12-21T15:00:00Z");
    const deps: Dependencias = {
      repo: db.repo,
      cerebro: cerebro as unknown as Cerebro,
      whatsapp: whatsapp as unknown as EnviadorWhatsApp,
      plantillaAviso: "aviso_corredor",
      plantillaRecordatorio: "recordatorio_visita",
      registrar: () => {},
      ahora: () => ahora,
      plazo: ahora.getTime() + plazo,
    };
    return { db, whatsapp, cerebro, deps };
  };

  it("cada llamada a Claude lleva su tiempo y reintentos", async () => {
    const t = armar(PLAZO_WEBHOOK_MS);
    await procesarMensaje(t.deps, entrante("¿Sigue disponible?"));
    expect(t.cerebro.clasificar.mock.calls[0][3]).toEqual({ timeout: TOPE_CLASIFICAR_MS, maxRetries: 1 });
    expect(t.cerebro.responder.mock.calls[0][6]).toEqual({ timeout: TOPE_REDACTAR_MS, maxRetries: 1 });
  });

  it("sin tiempo no llama a Claude: el corredor recibe el aviso de que no se alcanzó a contestar", async () => {
    const t = armar(5_000);
    const r = await procesarMensaje(t.deps, entrante("¿Sigue disponible?"));
    expect(r.tipo).toBe("escalado");
    expect(t.cerebro.clasificar).not.toHaveBeenCalled();
    const avisos = t.whatsapp.plantilla.mock.calls.map((c) => JSON.stringify(c));
    expect(avisos.some((a) => a.includes("Se acabó el tiempo para contestar"))).toBe(true);
  });
});
