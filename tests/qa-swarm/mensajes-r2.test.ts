// QA swarm, ronda 2: tope de mensajes del mes (1.000, aviso a los 900) y ráfaga (> 20 mensajes de un cliente en una
// hora). Busca casos que la ronda 1 no cubrió: aviso de los 900 que falla o cambia de umbral, salidas que pasan el
// tope, saludos comunes antes de «Privacidad…», qué le llega al corredor cuando se frena una foto o una nota de voz.
// Todo con dobles en memoria: nada sale a Anthropic, OpenAI, Meta ni Supabase.
import { describe, expect, it, vi } from "vitest";
import type { Cerebro } from "../../lib/asistente/cerebro";
import { SIN_CONSUMO } from "../../lib/asistente/costo";
import { esSolicitudPrivacidad, procesarMensaje, type Dependencias } from "../../lib/asistente/procesar";
import { avisarSinRespuesta } from "../../lib/asistente/sin-respuesta";
import type { Propiedad } from "../../lib/datos/tipos";
import type { EnviadorWhatsApp } from "../../lib/whatsapp/enviar";
import type { Medios } from "../../lib/whatsapp/media";
import { PATRICIA, corredorBase, entrante, repoEnMemoria } from "../dobles";

vi.mock("server-only", () => ({}));

const CLIENTE = "+50688880001";
const T0 = new Date("2026-10-20T15:00:00Z"); // 9:00 a. m. en Costa Rica

const foto = (n: number) => ({ url: `https://x.supabase.co/storage/v1/object/public/fotos/c1/p1/originales/${n}.jpg` });
function casa(): Propiedad {
  return {
    id: "p1", codigo: "DP-01", titulo: "Casa en Escazú", tipo: "casa", operacion: "venta", precio: 485000, moneda: "USD",
    provincia: "San José", canton: "Escazú", distrito: "San Rafael", zona: "Escazú", habitaciones: 3, banos: 2,
    m2_construccion: 250, m2_terreno: 400, descripcion: null, amenidades: [], url_e24: null, estado: "activa",
    fotos: Array.from({ length: 8 }, (_, i) => foto(i + 1)),
  } as Propiedad;
}

function armar(over: Partial<ReturnType<typeof corredorBase>> = {}) {
  const corredor = { ...corredorBase(), ...over };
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
    entenderApartado: vi.fn(async () => ({ operaciones: [], consumo: SIN_CONSUMO })),
  };
  const medios = {
    descargar: vi.fn(async () => ({ datos: Buffer.from("ogg"), mime: "audio/ogg" })),
    transcribir: vi.fn(async () => ({ texto: "Hola, ¿sigue disponible?", segundos: 3, costoUsd: 0.0003 })),
  };
  const eventos: [string, Record<string, unknown>][] = [];
  const deps: Dependencias = {
    repo: db.repo,
    cerebro: cerebro as unknown as Cerebro,
    whatsapp: whatsapp as unknown as EnviadorWhatsApp,
    medios: medios as unknown as Medios,
    plantillaAviso: "aviso_corredor",
    plantillaRecordatorio: "recordatorio_visita",
    registrar: (e, d) => eventos.push([e, d]),
    ahora: () => ahora,
  };
  const mover = (d: Date) => {
    ahora = d;
    db.reloj.ahora = d;
  };
  const esCorredor = (para: unknown) => String(para).replace(/\D/g, "") === PATRICIA.replace(/\D/g, "");
  const avisos = () => [
    ...whatsapp.plantilla.mock.calls.map((c) => String(c[3][0])),
    ...whatsapp.texto.mock.calls.filter((c) => esCorredor(c[1])).map((c) => String(c[2])),
  ];
  const alCliente = (tel = CLIENTE) => whatsapp.texto.mock.calls.filter((c) => c[1] === tel);
  const avisosFreno = () => avisos().filter((a) => /el chat queda para ti/i.test(a));
  const avisos900 = () => avisos().filter((a) => a.includes("mensajes de WhatsApp este mes"));
  const avisosPrivacidad = () => avisos().filter((a) => a.includes("solicitud de privacidad"));
  const de = (texto: string | null, extra: Parameters<typeof entrante>[1] = {}) => entrante(texto, { timestamp: ahora, ...extra });
  return { corredor, db, whatsapp, cerebro, medios, deps, eventos, avisos, alCliente, avisosFreno, avisos900, avisosPrivacidad, mover, de };
}

const audio = { id: "media1", mime: "audio/ogg; codecs=opus", clase: "audio" as const };
const imagen = { id: "media2", mime: "image/jpeg", clase: "imagen" as const };

// ---------------------------------------------------------------------------------------------------------------
describe("regresión: bordes del tope y de la ráfaga que siguen cumpliéndose", () => {
  it("con 998 antes contesta y el mes queda exactamente en 1.000 (entrante + respuesta)", async () => {
    const t = armar();
    t.db.uso.mensajes_total = 998;
    t.db.uso.aviso_tope_enviado_at = "2026-10-10T00:00:00Z";
    expect((await procesarMensaje(t.deps, t.de("¿Sigue disponible?"))).tipo).toBe("respondido");
    expect(t.db.uso.mensajes_total).toBe(1000);
    // El siguiente ya se frena.
    expect(await procesarMensaje(t.deps, t.de("¿y el precio?"))).toEqual({ tipo: "sin_respuesta", motivo: "tope_mes" });
    expect(t.cerebro.clasificar).toHaveBeenCalledTimes(1);
  });

  it("con un tope propio del corredor (500) el freno sigue ese tope y no los 1.000", async () => {
    const t = armar({ tope_mensajes_mes: 500, aviso_mensajes_mes: 450 });
    t.db.uso.mensajes_total = 499;
    expect(await procesarMensaje(t.deps, t.de("hola"))).toEqual({ tipo: "sin_respuesta", motivo: "tope_mes" });
    expect(t.cerebro.clasificar).not.toHaveBeenCalled();
    expect(t.avisosFreno()[0]).toContain("tope de mensajes");
  });

  it("el aviso de los 900 no trae datos del cliente (ni teléfono ni texto)", async () => {
    const t = armar();
    t.db.uso.mensajes_total = 899;
    await procesarMensaje(t.deps, t.de("Soy Ana, mi cédula es 1-1111-1111"));
    expect(t.avisos900()).toHaveLength(1);
    expect(t.avisos900()[0]).not.toContain("88880001");
    expect(t.avisos900()[0]).not.toContain("cédula");
  });

  it("el cron de chats sin respuesta no repite el aviso del freno ese mismo día (misma clave sin_contestar)", async () => {
    const t = armar();
    t.db.uso.mensajes_total = 1000;
    await procesarMensaje(t.deps, t.de("hola"));
    expect(t.avisosFreno()).toHaveLength(1);
    t.mover(new Date(T0.getTime() + 30 * 60_000));
    await avisarSinRespuesta(t.deps);
    expect(t.avisosFreno()).toHaveLength(1);
  });

  it("ráfaga en un chat tomado por el corredor: ni IA ni aviso de freno (el chat ya es suyo)", async () => {
    const t = armar();
    for (let i = 0; i < 3; i++) await procesarMensaje(t.deps, t.de(`m ${i}`));
    t.db.conversaciones[0].control = "corredor";
    for (let i = 0; i < 25; i++) await procesarMensaje(t.deps, t.de(`spam ${i}`));
    expect(t.cerebro.clasificar).toHaveBeenCalledTimes(3);
    expect(t.avisosFreno()).toHaveLength(0);
  });

  it("los duplicados de Meta no suman al tope ni a la ráfaga", async () => {
    const t = armar();
    t.db.uso.mensajes_total = 997;
    t.db.uso.aviso_tope_enviado_at = "x";
    const m = t.de("hola", { waMessageId: "wamid.dup" });
    await procesarMensaje(t.deps, m);
    const total = t.db.uso.mensajes_total;
    for (let i = 0; i < 25; i++) expect((await procesarMensaje(t.deps, m)).tipo).toBe("duplicado");
    expect(t.db.uso.mensajes_total).toBe(total);
  });

  it("«Buenos días, privacidad…» al tope sí pasa directo al corredor", async () => {
    const t = armar();
    t.db.uso.mensajes_total = 1000;
    const r = await procesarMensaje(t.deps, t.de("Buenos días, privacidad: borren mis datos"));
    expect(r).toEqual({ tipo: "escalado", intencion: null });
    expect(t.avisosPrivacidad()).toHaveLength(1);
  });

  it("«Privacidad» como primer mensaje de un lote agrupado (siguenMas) al tope también pasa", async () => {
    const t = armar();
    t.db.uso.mensajes_total = 1000;
    const r = await procesarMensaje(t.deps, t.de("Privacidad: quiero saber qué datos tienen"), { siguenMas: true });
    expect(r).toEqual({ tipo: "escalado", intencion: null });
    expect(t.avisosPrivacidad()).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe("hallazgos", () => {
  it("BUG: «Buen día, privacidad…» (saludo de todos los días en Costa Rica) no se reconoce y al tope se pierde en el freno", async () => {
    expect(esSolicitudPrivacidad("Buenos días, privacidad: borren mis datos")).toBe(true); // control
    const t = armar();
    t.db.uso.mensajes_total = 1000;
    const r = await procesarMensaje(t.deps, t.de("Buen día, privacidad: borren mis datos"));
    // Esperado: pasa directo al corredor con el plazo de 5 días hábiles, antes de todo corte.
    expect(r).toEqual({ tipo: "escalado", intencion: null });
    expect(t.avisosPrivacidad()).toHaveLength(1);
  });

  it("BUG: «Hola, buenas tardes. Privacidad…» (dos saludos) no se reconoce y en ráfaga queda como un mensaje frenado más", async () => {
    expect(esSolicitudPrivacidad("Hola, privacidad")).toBe(true); // control
    const t = armar();
    for (let i = 0; i < 21; i++) await procesarMensaje(t.deps, t.de(`m ${i}`));
    const r = await procesarMensaje(t.deps, t.de("Hola, buenas tardes. Privacidad: quiero que borren mi número"));
    expect(r).toEqual({ tipo: "escalado", intencion: null });
    expect(t.avisosPrivacidad()).toHaveLength(1);
  });

  it("BUG: si el aviso de los 900 no sale (Meta falla), queda marcado igual y el corredor no se entera en todo el mes", async () => {
    const t = armar();
    t.db.uso.mensajes_total = 898;
    t.whatsapp.plantilla.mockRejectedValueOnce(new Error("meta caida"));
    await procesarMensaje(t.deps, t.de("hola")); // entrante → 899, respuesta → 900: cruza el umbral, el aviso falla
    expect(t.whatsapp.plantilla).toHaveBeenCalledTimes(1);
    expect(t.eventos.map(([e]) => e)).toContain("error_aviso_corredor");
    for (let i = 0; i < 5; i++) {
      t.mover(new Date(T0.getTime() + (i + 1) * 3600_000));
      await procesarMensaje(t.deps, t.de(`¿y la otra casa? ${i}`));
    }
    // Esperado: el aviso de "lleva N de 1.000" llega alguna vez antes del freno (sin contar el intento fallido).
    expect(t.avisos900().length - 1).toBeGreaterThanOrEqual(1);
  });

  it("BUG: si soporte sube el tope a mitad de mes, el aviso del nuevo umbral nunca sale (ya quedó marcado el del viejo)", async () => {
    const t = armar();
    t.db.uso.mensajes_total = 899;
    await procesarMensaje(t.deps, t.de("hola")); // cruza 900 → aviso
    expect(t.avisos900()).toHaveLength(1);
    // Soporte le da más mensajes este mes desde /admin: tope 2.000, aviso a los 1.800.
    t.corredor.tope_mensajes_mes = 2000;
    t.corredor.aviso_mensajes_mes = 1800;
    t.db.uso.mensajes_total = 1799;
    await procesarMensaje(t.deps, t.de("¿sigue disponible?")); // cruza 1.800
    // Esperado: "lleva 1800 de 2000" antes de llegar al tope nuevo.
    expect(t.avisos900().some((a) => a.includes("de 2000"))).toBe(true);
  });

  it("BUG: con 998 antes, una respuesta con fotos deja el mes en 1.006: las salidas pasan el tope de 1.000 sin freno", async () => {
    const t = armar();
    t.db.uso.mensajes_total = 998;
    t.db.uso.aviso_tope_enviado_at = "2026-10-10T00:00:00Z";
    t.db.repo.propiedadesActivas = async (id: string) => (id === t.corredor.id ? [casa()] : []);
    t.cerebro.responder.mockResolvedValueOnce({ texto: "Con gusto, le mando fotos.", avisarCorredor: null, enviarFotos: "DP-01", consumo: SIN_CONSUMO } as never);
    const r = await procesarMensaje(t.deps, t.de("¿Me manda fotos de la de Escazú?"));
    expect(r.tipo).toBe("respondido");
    expect(t.whatsapp.imagen.mock.calls.length).toBeGreaterThan(0);
    // Esperado: lo que sale después de la respuesta respeta el tope del mes (no se pasa de 1.000).
    expect(t.db.uso.mensajes_total).toBeLessThanOrEqual(t.corredor.tope_mensajes_mes);
  });

  it("BUG: al frenar una foto o una nota de voz, el aviso al corredor no dice qué mandó el cliente", async () => {
    const t = armar();
    t.db.uso.mensajes_total = 1000;
    await procesarMensaje(t.deps, t.de(null, { tipo: "audio", media: audio }));
    await procesarMensaje(t.deps, t.de(null, { tipo: "imagen", media: imagen, telefono: "+50688880009", nombrePerfil: "Luis" }));
    const [aviso1, aviso2] = t.avisosFreno();
    // En el chat escalado el aviso dice "Mandó: una nota de voz"; en el freno queda sin mensaje ni detalle.
    expect(aviso1).toMatch(/nota de voz/i);
    expect(aviso2).toMatch(/foto/i);
  });
});
