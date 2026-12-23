// Regresiones de los arreglos de la QA en lib/asistente (procesar, corredor, contexto y limites): avisos que se marcan
// solo si salieron, topes del corredor por WhatsApp, comandos con algo pendiente y saludos antes de «Privacidad».
// Todo con dobles en memoria: nada sale a Anthropic, OpenAI, Meta ni Supabase.
import { describe, expect, it, vi } from "vitest";
import type { Cerebro } from "../lib/asistente/cerebro";
import { SIN_CONSUMO } from "../lib/asistente/costo";
import { motivoSinPresupuesto } from "../lib/asistente/limites";
import { esSolicitudPrivacidad, procesarMensaje, type Dependencias } from "../lib/asistente/procesar";
import type { EnviadorWhatsApp } from "../lib/whatsapp/enviar";
import type { Medios } from "../lib/whatsapp/media";
import { PATRICIA, corredorBase, entrante, repoEnMemoria } from "./dobles";

vi.mock("server-only", () => ({}));

// 9:00 a. m. en Costa Rica.
const T0 = new Date("2026-10-20T15:00:00Z");

function armar() {
  const corredor = corredorBase();
  const db = repoEnMemoria(corredor);
  let ahora = T0;
  db.reloj.ahora = ahora;
  let n = 0;
  const whatsapp = {
    texto: vi.fn(async (_p: string, _para: string, _cuerpo: string) => `wamid.out${++n}`),
    plantilla: vi.fn(async (_p: string, _para: string, _nombre: string, _params: string[]) => `wamid.aviso${++n}`),
    imagen: vi.fn(async () => `wamid.img${++n}`),
    documento: vi.fn(async () => `wamid.doc${++n}`),
    interactivo: vi.fn(async () => `wamid.int${++n}`),
  };
  const cerebro = {
    clasificar: vi.fn(async () => ({ intencion: "consulta_propiedad", tema: "casa", consumo: SIN_CONSUMO })),
    responder: vi.fn(async () => ({ texto: "Sí, sigue disponible.", avisarCorredor: null, consumo: SIN_CONSUMO })),
    describirMedio: vi.fn(async () => ({ texto: "Una sala.", consumo: SIN_CONSUMO })),
    elegirAccionAgenda: vi.fn(),
    analizar: vi.fn(async () => ({ texto: "Análisis.", consumo: SIN_CONSUMO })),
    entenderApartado: vi.fn(async () => ({ operaciones: [], consumo: SIN_CONSUMO })),
  };
  const medios = {
    descargar: vi.fn(async () => ({ datos: Buffer.from("ogg"), mime: "audio/ogg" })),
    transcribir: vi.fn(async () => ({ texto: "plan", segundos: 3, costoUsd: 0.0003 })),
  };
  const eventos: string[] = [];
  const deps: Dependencias = {
    repo: db.repo,
    cerebro: cerebro as unknown as Cerebro,
    whatsapp: whatsapp as unknown as EnviadorWhatsApp,
    medios: medios as unknown as Medios,
    plantillaAviso: "aviso_corredor",
    plantillaRecordatorio: "recordatorio_visita",
    registrar: (e) => eventos.push(e),
    ahora: () => ahora,
  };
  const mover = (minutos: number) => {
    ahora = new Date(ahora.getTime() + minutos * 60_000);
    db.reloj.ahora = ahora;
  };
  const avisos = () => whatsapp.plantilla.mock.calls.map((c) => String(c[3][0]));
  const de = (texto: string | null, extra: Parameters<typeof entrante>[1] = {}) => entrante(texto, { timestamp: ahora, ...extra });
  const dePatricia = (texto: string | null, extra: Parameters<typeof entrante>[1] = {}) => de(texto, { telefono: PATRICIA, ...extra });
  return { corredor, db, whatsapp, cerebro, medios, deps, eventos, mover, avisos, de, dePatricia };
}

const audio = { id: "media1", mime: "audio/ogg; codecs=opus", clase: "audio" as const };
const foto = { id: "media2", mime: "image/jpeg", clase: "imagen" as const };

describe("aviso del freno al corredor: un aviso por chat y día, marcado solo si salió", () => {
  it("si el primer aviso falla, el siguiente mensaje lo reintenta; una vez que salió, no se repite ese día", async () => {
    const t = armar();
    t.db.uso.mensajes_total = 1000;
    t.db.uso.aviso_tope_enviado_at = "2026-10-15T12:00:00Z";
    t.whatsapp.plantilla.mockRejectedValueOnce(new Error("meta caida"));
    await procesarMensaje(t.deps, t.de("hola"));
    expect(t.whatsapp.plantilla).toHaveBeenCalledTimes(1);
    t.mover(10);
    await procesarMensaje(t.deps, t.de("¿hola?"));
    expect(t.whatsapp.plantilla).toHaveBeenCalledTimes(2);
    t.mover(60);
    await procesarMensaje(t.deps, t.de("¿sigue ahí?"));
    expect(t.whatsapp.plantilla).toHaveBeenCalledTimes(2);
  });

  it("dos mensajes casi juntos con el aviso sin marcar todavía no lo duplican (turno corto)", async () => {
    const t = armar();
    t.db.uso.mensajes_total = 1000;
    t.db.uso.aviso_tope_enviado_at = "2026-10-15T12:00:00Z";
    t.whatsapp.plantilla.mockRejectedValueOnce(new Error("meta caida"));
    await procesarMensaje(t.deps, t.de("hola"));
    t.mover(1);
    await procesarMensaje(t.deps, t.de("¿hola?"));
    // El reintento espera al siguiente mensaje pasado el turno, no al de un minuto después.
    expect(t.whatsapp.plantilla).toHaveBeenCalledTimes(1);
  });

  it("dice qué mandó el cliente cuando era una nota de voz o una foto (no se leen con el freno)", async () => {
    const t = armar();
    t.db.uso.mensajes_total = 1000;
    t.db.uso.aviso_tope_enviado_at = "2026-10-15T12:00:00Z";
    await procesarMensaje(t.deps, t.de(null, { tipo: "audio", media: audio }));
    await procesarMensaje(t.deps, t.de(null, { tipo: "imagen", media: foto, telefono: "+50688880009", nombrePerfil: "Luis" }));
    const [a1, a2] = t.avisos();
    expect(a1).toMatch(/Mandó: una nota de voz/i);
    expect(a2).toMatch(/Mandó: una foto/i);
    expect(t.medios.transcribir).not.toHaveBeenCalled();
  });
});

describe("aviso de los 900: la marca del mes queda solo si salió", () => {
  it("si Meta lo rechaza, el siguiente mensaje lo reintenta y después no se repite", async () => {
    const t = armar();
    t.db.uso.mensajes_total = 898;
    t.whatsapp.plantilla.mockRejectedValueOnce(new Error("meta caida"));
    await procesarMensaje(t.deps, t.de("hola"));
    expect(t.db.uso.aviso_tope_enviado_at).toBeNull();
    t.mover(60);
    await procesarMensaje(t.deps, t.de("¿y la otra casa?"));
    expect(t.db.uso.aviso_tope_enviado_at).not.toBeNull();
    const llevados = () => t.avisos().filter((a) => a.includes("mensajes de WhatsApp este mes"));
    expect(llevados()).toHaveLength(2); // el fallido y el que salió
    t.mover(60);
    await procesarMensaje(t.deps, t.de("gracias"));
    expect(llevados()).toHaveLength(2);
  });
});

describe("corredor por WhatsApp al tope de mensajes del mes", () => {
  it("«apartar» con una frase que el código no entiende entera no llama a Haiku y responde con lo simple", async () => {
    const t = armar();
    t.db.uso.mensajes_total = 1000;
    const r = await procesarMensaje(t.deps, t.dePatricia("el martes tengo dentista de 2 a 4 y el viernes no trabajo"));
    expect(t.cerebro.entenderApartado).not.toHaveBeenCalled();
    expect(r.tipo).toBe("corredor");
    expect(t.whatsapp.texto).toHaveBeenCalled();
  });

  it("con mensajes disponibles, la misma frase sí va a Haiku", async () => {
    const t = armar();
    await procesarMensaje(t.deps, t.dePatricia("el martes tengo dentista de 2 a 4 y el viernes no trabajo"));
    expect(t.cerebro.entenderApartado).toHaveBeenCalledTimes(1);
  });

  it("una nota de voz no se baja ni se transcribe y se le dice por qué", async () => {
    const t = armar();
    t.db.uso.mensajes_total = 1000;
    await procesarMensaje(t.deps, t.dePatricia(null, { tipo: "audio", media: audio }));
    expect(t.medios.descargar).not.toHaveBeenCalled();
    expect(t.medios.transcribir).not.toHaveBeenCalled();
    expect(t.whatsapp.texto.mock.calls.map((c) => String(c[2])).join("\n")).toContain("tope de mensajes");
  });

  it("sin tope, la nota de voz se transcribe como siempre", async () => {
    const t = armar();
    await procesarMensaje(t.deps, t.dePatricia(null, { tipo: "audio", media: audio }));
    expect(t.medios.transcribir).toHaveBeenCalledTimes(1);
  });
});

describe("corredor con algo pendiente (plan o lista de dueños): los comandos se atienden", () => {
  it("lista de dueños esperando + «reporte»: sale la lista y el reporte", async () => {
    const t = armar();
    await t.db.repo.guardarEnvioPendiente("c1", "lista_duenos", "*Dueños directos de la semana (2)*");
    const r = await procesarMensaje(t.deps, t.dePatricia("reporte"));
    expect(r).toEqual({ tipo: "corredor", accion: "reporte" });
    expect(t.whatsapp.texto.mock.calls.map((c) => String(c[2]))[0]).toContain("Dueños directos");
  });

  it("lista de dueños esperando + «apartar mañana en la tarde»: aparta", async () => {
    const t = armar();
    await t.db.repo.guardarEnvioPendiente("c1", "lista_duenos", "*Dueños directos de la semana (2)*");
    const r = await procesarMensaje(t.deps, t.dePatricia("apartar mañana en la tarde"));
    expect(r).toEqual({ tipo: "corredor", accion: "bloqueo" });
    expect(t.db.bloqueos).toHaveLength(1);
  });

  it("plan esperando + «plan»: el plan sale una sola vez", async () => {
    const t = armar();
    await t.db.repo.guardarPlan("c1", "2026-10-20", "plan guardado");
    const r = await procesarMensaje(t.deps, t.dePatricia("plan"));
    expect(r).toEqual({ tipo: "corredor", accion: "plan" });
    expect(t.whatsapp.texto.mock.calls.filter((c) => String(c[2]).includes("Tu plan para hoy"))).toHaveLength(1);
  });

  it("un acuse corto («dale») sigue sin ir al análisis", async () => {
    const t = armar();
    await t.db.repo.guardarEnvioPendiente("c1", "lista_duenos", "*Dueños directos de la semana (2)*");
    const r = await procesarMensaje(t.deps, t.dePatricia("dale"));
    expect(r).toEqual({ tipo: "corredor", accion: "plan_pendiente" });
    expect(t.cerebro.analizar).not.toHaveBeenCalled();
  });
});

describe("esSolicitudPrivacidad con saludos", () => {
  it.each([
    "Buen día, privacidad: borren mis datos",
    "buen dia privacidad",
    "Hola, buenas tardes. Privacidad: quiero ver mis datos",
    "Hola! Buenos días, saludos. Solicitud de privacidad",
    "Buenas, privacidad",
  ])("reconoce «%s»", (texto) => {
    expect(esSolicitudPrivacidad(texto)).toBe(true);
  });

  it.each(["Hola, ¿qué dice la política de privacidad de su sitio?", "Buen día, ¿sigue disponible la casa?"])("no confunde «%s»", (texto) => {
    expect(esSolicitudPrivacidad(texto)).toBe(false);
  });
});

describe("motivoSinPresupuesto con un tope en 0 (IA apagada)", () => {
  it("no promete que vuelve mañana", () => {
    const tope0 = motivoSinPresupuesto({ gastoDia: 0, gastoMes: 0, topeDia: 0, topeMes: 150 }, "Patty");
    expect(tope0).not.toMatch(/Mañana sigue/);
    expect(tope0).toContain("se quedó sin energía");
    expect(motivoSinPresupuesto({ gastoDia: 0, gastoMes: 0, topeDia: 10, topeMes: 0 }, "Patty")).toContain("se quedó sin energía");
  });

  it("con el tope del día alcanzado (no en 0), sigue diciendo que vuelve mañana", () => {
    expect(motivoSinPresupuesto({ gastoDia: 10, gastoMes: 20, topeDia: 10, topeMes: 150 }, "Patty")).toMatch(/Mañana sigue/);
  });
});
