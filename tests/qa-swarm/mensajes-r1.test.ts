// QA swarm, ronda 1: tope de mensajes del mes (1.000, aviso a los 900) y ráfaga (> 20 mensajes de un cliente en una
// hora). Reglas: lib/asistente/limites.ts, lib/asistente/procesar.ts y CLAUDE.md ("Los topes frenan, no solo avisan").
// Todo con dobles en memoria: nada sale a Anthropic, OpenAI, Meta ni Supabase.
import { describe, expect, it, vi } from "vitest";
import type { Cerebro } from "../../lib/asistente/cerebro";
import { SIN_CONSUMO } from "../../lib/asistente/costo";
import { MAX_MENSAJES_CLIENTE_HORA, frenoCliente } from "../../lib/asistente/limites";
import { procesarMensaje, type Dependencias } from "../../lib/asistente/procesar";
import { crearIdVisita } from "../../lib/agenda/id-visita";
import type { EnviadorWhatsApp } from "../../lib/whatsapp/enviar";
import type { Medios } from "../../lib/whatsapp/media";
import { PATRICIA, corredorBase, entrante, repoEnMemoria } from "../dobles";

vi.mock("server-only", () => ({}));

const CLIENTE = "+50688880001";
const OTRO_CLIENTE = "+50688880002";
// 9:00 a. m. en Costa Rica.
const T0 = new Date("2026-10-20T15:00:00Z");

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
  // Avisos al corredor: por plantilla o, con su ventana abierta, como texto a su número.
  const avisos = () => [
    ...whatsapp.plantilla.mock.calls.map((c) => String(c[3][0])),
    ...whatsapp.texto.mock.calls.filter((c) => esCorredor(c[1])).map((c) => String(c[2])),
  ];
  const alCliente = (tel = CLIENTE) => whatsapp.texto.mock.calls.filter((c) => c[1] === tel);
  const avisosFreno = () => avisos().filter((a) => /el chat queda para ti/i.test(a));
  const avisos900 = () => avisos().filter((a) => a.includes("mensajes de WhatsApp este mes"));
  const de = (texto: string | null, extra: Parameters<typeof entrante>[1] = {}) => entrante(texto, { timestamp: ahora, ...extra });
  return { corredor, db, whatsapp, cerebro, medios, deps, eventos, avisos, alCliente, avisosFreno, avisos900, mover, de };
}

const audio = { id: "media1", mime: "audio/ogg; codecs=opus", clase: "audio" as const };

describe("tope de mensajes del mes: bordes 899 / 900 / 999 / 1000 / 1001", () => {
  // `antes` es el total del mes ANTES de que llegue el mensaje del cliente (el entrante suma 1).
  it.each([
    [898, "respondido"],
    [899, "respondido"],
    [998, "respondido"],
  ])("con %i antes del mensaje, la IA contesta", async (antes, tipo) => {
    const t = armar();
    t.db.uso.mensajes_total = antes;
    const r = await procesarMensaje(t.deps, t.de("¿Sigue disponible?"));
    expect(r.tipo).toBe(tipo);
    expect(t.cerebro.clasificar).toHaveBeenCalledTimes(1);
    expect(t.alCliente()).toHaveLength(1);
  });

  it.each([999, 1000, 1001, 5000])("con %i antes del mensaje (llega a 1.000 o más): la IA no se llama", async (antes) => {
    const t = armar();
    t.db.uso.mensajes_total = antes;
    const r = await procesarMensaje(t.deps, t.de("¿Sigue disponible?"));
    expect(r).toEqual({ tipo: "sin_respuesta", motivo: "tope_mes" });
    expect(t.cerebro.clasificar).not.toHaveBeenCalled();
    expect(t.cerebro.responder).not.toHaveBeenCalled();
    // Al cliente nada; el chat no se escala ni se toma.
    expect(t.alCliente()).toHaveLength(0);
    expect(t.db.conversaciones[0]).toMatchObject({ estado: "abierta", control: "asistente" });
    // Al corredor, el aviso de que el chat queda para él, con el motivo del tope.
    expect(t.avisosFreno()).toHaveLength(1);
    expect(t.avisosFreno()[0]).toContain("tope de mensajes");
    // El entrante se guarda igual (el corredor lo ve en el panel).
    expect(t.db.mensajes.filter((m) => m.direccion === "entrante")).toHaveLength(1);
  });

  it("frenoCliente puro: 999 pasa, 1000 y 1001 frenan", async () => {
    const t = armar();
    const uso = (total: number) => ({ mes: "2026-10-01", mensajes_total: total, aviso_tope_enviado_at: null });
    expect(await frenoCliente(t.db.repo, t.corredor, uso(999), "cv", T0)).toBeNull();
    expect(await frenoCliente(t.db.repo, t.corredor, uso(1000), "cv", T0)).toBe("tope_mes");
    expect(await frenoCliente(t.db.repo, t.corredor, uso(1001), "cv", T0)).toBe("tope_mes");
  });

  it("aviso de los 900: con 897 antes no sale (898 + respuesta = 899); el siguiente lo cruza y sale una sola vez", async () => {
    const t = armar();
    t.db.uso.mensajes_total = 897;
    await procesarMensaje(t.deps, t.de("hola"));
    expect(t.db.uso.mensajes_total).toBe(899);
    expect(t.avisos900()).toHaveLength(0);

    await procesarMensaje(t.deps, t.de("¿y la de Escazú?")); // entrante → 900
    expect(t.avisos900()).toHaveLength(1);
    expect(t.avisos900()[0]).toContain("900 de 1000");

    for (let i = 0; i < 5; i++) await procesarMensaje(t.deps, t.de(`más ${i}`));
    expect(t.avisos900()).toHaveLength(1);
  });

  it("aviso de los 900: si el total pasa de 899 a 901 de un salto, igual sale (>=)", async () => {
    const t = armar();
    t.db.uso.mensajes_total = 900; // el entrante lo deja en 901
    await procesarMensaje(t.deps, t.de("hola"));
    expect(t.avisos900()).toHaveLength(1);
    expect(t.avisos900()[0]).toContain("901 de 1000");
  });

  it("al tope: un solo aviso por chat y día aunque el cliente siga escribiendo", async () => {
    const t = armar();
    t.db.uso.mensajes_total = 1000;
    for (let i = 0; i < 6; i++) {
      t.mover(new Date(T0.getTime() + i * 30 * 60_000)); // cada media hora, mismo día local
      expect((await procesarMensaje(t.deps, t.de(`¿hola? ${i}`))).tipo).toBe("sin_respuesta");
    }
    expect(t.avisosFreno()).toHaveLength(1);
    expect(t.cerebro.clasificar).not.toHaveBeenCalled();
    expect(t.alCliente()).toHaveLength(0);
  });

  it("al tope: cada chat tiene su propio aviso", async () => {
    const t = armar();
    t.db.uso.mensajes_total = 1000;
    await procesarMensaje(t.deps, t.de("hola"));
    await procesarMensaje(t.deps, t.de("hola", { telefono: OTRO_CLIENTE, nombrePerfil: "Luis" }));
    await procesarMensaje(t.deps, t.de("¿hola?", { telefono: OTRO_CLIENTE, nombrePerfil: "Luis" }));
    expect(t.avisosFreno()).toHaveLength(2);
  });

  it("al tope: al día local siguiente sale otro aviso (uno por día), no antes", async () => {
    const t = armar();
    t.db.uso.mensajes_total = 1000;
    t.mover(new Date("2026-10-21T05:50:00Z")); // 11:50 p. m. del 20 en Costa Rica
    await procesarMensaje(t.deps, t.de("hola"));
    t.mover(new Date("2026-10-21T05:59:00Z")); // 11:59 p. m., mismo día
    await procesarMensaje(t.deps, t.de("hola?"));
    expect(t.avisosFreno()).toHaveLength(1);
    t.mover(new Date("2026-10-21T06:10:00Z")); // 12:10 a. m. del 21
    await procesarMensaje(t.deps, t.de("¿hola??"));
    expect(t.avisosFreno()).toHaveLength(2);
  });

  it("la IA vuelve sola al renovarse el tope (mes nuevo), sin que nadie devuelva el chat", async () => {
    const t = armar();
    t.db.uso.mensajes_total = 1000;
    await procesarMensaje(t.deps, t.de("hola"));
    expect(t.cerebro.clasificar).not.toHaveBeenCalled();
    t.db.uso.mensajes_total = 0;
    t.db.uso.mes = "2026-11-01";
    t.mover(new Date("2026-11-02T15:00:00Z"));
    const r = await procesarMensaje(t.deps, t.de("¿Sigue disponible?"));
    expect(r.tipo).toBe("respondido");
    expect(t.alCliente()).toHaveLength(1);
  });

  it("al tope, un toque en la lista de horarios tampoco agenda (el corte va antes que el código de la agenda)", async () => {
    const t = armar();
    t.db.uso.mensajes_total = 1000;
    const id = crearIdVisita({ propiedadId: "casa-1", inicio: new Date("2026-10-21T15:00:00Z") });
    const r = await procesarMensaje(t.deps, t.de("Miércoles 9:00", { respuesta: { id, titulo: "Miércoles 9:00" } }));
    expect(r).toEqual({ tipo: "sin_respuesta", motivo: "tope_mes" });
    expect(t.db.citas).toHaveLength(0);
  });

  it("al tope, no se registra uso de Claude ni costo", async () => {
    const t = armar();
    t.db.uso.mensajes_total = 1000;
    await procesarMensaje(t.deps, t.de("hola"));
    expect(t.db.costoDia.usd).toBe(0);
  });

  it("al tope, el registro dice el tipo de freno sin teléfono ni texto del cliente", async () => {
    const t = armar();
    t.db.uso.mensajes_total = 1000;
    await procesarMensaje(t.deps, t.de("Mi nombre es Ana y mi cédula 1-1111-1111"));
    const registro = JSON.stringify(t.eventos);
    expect(t.eventos.map(([e]) => e)).toContain("error_tope_mensual");
    expect(registro).not.toContain("88880001");
    expect(registro).not.toContain("cédula");
  });
});

describe("ráfaga: mensaje 20 y 21 en la hora", () => {
  it(`hasta ${MAX_MENSAJES_CLIENTE_HORA} en una hora contesta; el 21 se frena sin IA, sin escalar y con un aviso`, async () => {
    const t = armar();
    const tipos: string[] = [];
    for (let i = 1; i <= 20; i++) {
      t.mover(new Date(T0.getTime() + i * 60_000));
      tipos.push((await procesarMensaje(t.deps, t.de(`mensaje ${i}`))).tipo);
    }
    expect(tipos.every((x) => x === "respondido")).toBe(true);
    expect(t.cerebro.clasificar).toHaveBeenCalledTimes(20);

    t.mover(new Date(T0.getTime() + 21 * 60_000));
    const r = await procesarMensaje(t.deps, t.de("mensaje 21"));
    expect(r).toEqual({ tipo: "sin_respuesta", motivo: "rafaga" });
    expect(t.cerebro.clasificar).toHaveBeenCalledTimes(20);
    expect(t.alCliente()).toHaveLength(20);
    expect(t.db.conversaciones[0]).toMatchObject({ estado: "abierta", control: "asistente" });
    expect(t.avisosFreno()).toHaveLength(1);
    expect(t.avisosFreno()[0]).toContain("más de 20 mensajes en una hora");

    // Del 22 al 25: sin aviso nuevo ni IA.
    for (let i = 22; i <= 25; i++) {
      t.mover(new Date(T0.getTime() + i * 60_000));
      expect((await procesarMensaje(t.deps, t.de(`mensaje ${i}`))).tipo).toBe("sin_respuesta");
    }
    expect(t.avisosFreno()).toHaveLength(1);
    expect(t.cerebro.clasificar).toHaveBeenCalledTimes(20);
  });

  it("la ventana es de una hora: si los viejos salen de la hora, la IA vuelve sola", async () => {
    const t = armar();
    for (let i = 0; i < 21; i++) await procesarMensaje(t.deps, t.de(`m ${i}`)); // todos en T0
    expect(t.avisosFreno()).toHaveLength(1);
    t.mover(new Date(T0.getTime() + 60 * 60_000 + 1000)); // 1 h y 1 s después
    const r = await procesarMensaje(t.deps, t.de("¿Me da la dirección?"));
    expect(r.tipo).toBe("respondido");
  });

  it("a la hora exacta los primeros todavía cuentan (>= desde)", async () => {
    const t = armar();
    for (let i = 0; i < 20; i++) await procesarMensaje(t.deps, t.de(`m ${i}`)); // 20 en T0
    t.mover(new Date(T0.getTime() + 60 * 60_000));
    expect(await procesarMensaje(t.deps, t.de("uno más"))).toEqual({ tipo: "sin_respuesta", motivo: "rafaga" });
  });

  it("la ráfaga es por cliente: otro cliente sigue con IA", async () => {
    const t = armar();
    for (let i = 0; i < 21; i++) await procesarMensaje(t.deps, t.de(`m ${i}`));
    const r = await procesarMensaje(t.deps, t.de("hola", { telefono: OTRO_CLIENTE, nombrePerfil: "Luis" }));
    expect(r.tipo).toBe("respondido");
    expect(t.alCliente(OTRO_CLIENTE)).toHaveLength(1);
  });

  it("con tope del mes y ráfaga a la vez gana el tope (y sigue habiendo un solo aviso por chat y día)", async () => {
    const t = armar();
    for (let i = 0; i < 20; i++) await procesarMensaje(t.deps, t.de(`m ${i}`));
    t.db.uso.mensajes_total = 1000;
    expect(await procesarMensaje(t.deps, t.de("m 21"))).toEqual({ tipo: "sin_respuesta", motivo: "tope_mes" });
    expect(await procesarMensaje(t.deps, t.de("m 22"))).toEqual({ tipo: "sin_respuesta", motivo: "tope_mes" });
    expect(t.avisosFreno()).toHaveLength(1);
  });
});

describe("«Privacidad…» va antes de todo corte", () => {
  it("al tope del mes: pasa directo al corredor sin modelo", async () => {
    const t = armar();
    t.db.uso.mensajes_total = 1000;
    const r = await procesarMensaje(t.deps, t.de("Privacidad: quiero que borren mis datos"));
    expect(r).toEqual({ tipo: "escalado", intencion: null });
    expect(t.cerebro.clasificar).not.toHaveBeenCalled();
    expect(t.avisos().some((a) => a.includes("solicitud de privacidad") && a.includes("5 días hábiles"))).toBe(true);
    expect(t.avisosFreno()).toHaveLength(0);
  });

  it("en plena ráfaga (mensaje 22): también pasa", async () => {
    const t = armar();
    for (let i = 0; i < 21; i++) await procesarMensaje(t.deps, t.de(`m ${i}`));
    const r = await procesarMensaje(t.deps, t.de("Hola, privacidad: borren mi número"));
    expect(r).toEqual({ tipo: "escalado", intencion: null });
    expect(t.avisos().some((a) => a.includes("solicitud de privacidad"))).toBe(true);
  });

  it("con el tope de gasto de IA: también pasa", async () => {
    const t = armar();
    t.db.costoDia.usd = 50;
    const r = await procesarMensaje(t.deps, t.de("Solicitud de privacidad"));
    expect(r).toEqual({ tipo: "escalado", intencion: null });
  });

  it("en un chat escalado y al tope: avisa al corredor sin escribirle al cliente", async () => {
    const t = armar();
    await procesarMensaje(t.deps, t.de("hola"));
    t.db.conversaciones[0].estado = "escalada";
    t.db.uso.mensajes_total = 1000;
    const antes = t.alCliente().length;
    const r = await procesarMensaje(t.deps, t.de("Privacidad"));
    expect(r).toEqual({ tipo: "escalado", intencion: null });
    expect(t.alCliente()).toHaveLength(antes);
    expect(t.avisos().some((a) => a.includes("solicitud de privacidad"))).toBe(true);
  });
});

describe("nota de voz con freno", () => {
  it("al tope del mes no se transcribe ni se gasta", async () => {
    const t = armar();
    t.db.uso.mensajes_total = 1000;
    const r = await procesarMensaje(t.deps, t.de(null, { tipo: "audio", media: audio }));
    expect(r).toEqual({ tipo: "sin_respuesta", motivo: "tope_mes" });
    expect(t.medios.transcribir).not.toHaveBeenCalled();
    expect(t.medios.descargar).not.toHaveBeenCalled();
    expect(t.db.costoDia.usd).toBe(0);
    expect(t.avisosFreno()).toHaveLength(1);
  });

  it("en ráfaga no se transcribe", async () => {
    const t = armar();
    for (let i = 0; i < 20; i++) await procesarMensaje(t.deps, t.de(`m ${i}`));
    const r = await procesarMensaje(t.deps, t.de(null, { tipo: "audio", media: audio }));
    expect(r).toEqual({ tipo: "sin_respuesta", motivo: "rafaga" });
    expect(t.medios.transcribir).not.toHaveBeenCalled();
  });

  it("una foto al tope tampoco se describe con Haiku", async () => {
    const t = armar();
    t.db.uso.mensajes_total = 1000;
    await procesarMensaje(t.deps, t.de(null, { tipo: "imagen", media: { id: "m2", mime: "image/jpeg", clase: "imagen" } }));
    expect(t.cerebro.describirMedio).not.toHaveBeenCalled();
    expect(t.medios.descargar).not.toHaveBeenCalled();
  });

  it("sin freno, sí se transcribe y sigue el flujo (control)", async () => {
    const t = armar();
    const r = await procesarMensaje(t.deps, t.de(null, { tipo: "audio", media: audio }));
    expect(r.tipo).toBe("respondido");
    expect(t.medios.transcribir).toHaveBeenCalledTimes(1);
  });
});

describe("mensajes agrupados (siguenMas) con freno", () => {
  it("al tope: un lote de 3 no llama a la IA y deja un solo aviso", async () => {
    const t = armar();
    t.db.uso.mensajes_total = 1000;
    const r1 = await procesarMensaje(t.deps, t.de("Hola"), { siguenMas: true });
    const r2 = await procesarMensaje(t.deps, t.de("Me interesa la casa"), { siguenMas: true });
    const r3 = await procesarMensaje(t.deps, t.de("en Escazú"));
    expect([r1, r2, r3].every((r) => r.tipo === "sin_respuesta")).toBe(true);
    expect(t.cerebro.clasificar).not.toHaveBeenCalled();
    expect(t.avisosFreno()).toHaveLength(1);
    expect(t.db.uso.mensajes_total).toBeGreaterThanOrEqual(1003);
  });

  it("lote que cruza el tope: 998 antes, el primero (999) queda agrupado y el último (1000) se frena; nada al cliente", async () => {
    const t = armar();
    t.db.uso.mensajes_total = 998;
    const r1 = await procesarMensaje(t.deps, t.de("Hola"), { siguenMas: true });
    const r2 = await procesarMensaje(t.deps, t.de("¿Sigue disponible?"));
    expect(r1).toEqual({ tipo: "sin_respuesta", motivo: "agrupado" });
    expect(r2).toEqual({ tipo: "sin_respuesta", motivo: "tope_mes" });
    expect(t.cerebro.clasificar).not.toHaveBeenCalled();
    expect(t.alCliente()).toHaveLength(0);
    expect(t.avisosFreno()).toHaveLength(1);
  });

  it("lote que cruza la ráfaga: 19 antes, el 20 agrupado y el 21 frenado; la IA no se llama", async () => {
    const t = armar();
    for (let i = 0; i < 19; i++) await procesarMensaje(t.deps, t.de(`m ${i}`));
    t.cerebro.clasificar.mockClear();
    const r20 = await procesarMensaje(t.deps, t.de("m 20"), { siguenMas: true });
    const r21 = await procesarMensaje(t.deps, t.de("m 21"));
    expect(r20).toEqual({ tipo: "sin_respuesta", motivo: "agrupado" });
    expect(r21).toEqual({ tipo: "sin_respuesta", motivo: "rafaga" });
    expect(t.cerebro.clasificar).not.toHaveBeenCalled();
  });

  it("los frenados no se mezclan con el mensaje que llega horas después, cuando la IA vuelve", async () => {
    const t = armar();
    t.db.uso.mensajes_total = 1000;
    await procesarMensaje(t.deps, t.de("texto viejo frenado"));
    t.db.uso.mensajes_total = 0;
    t.mover(new Date(T0.getTime() + 3 * 3600_000));
    await procesarMensaje(t.deps, t.de("¿Sigue disponible?"));
    expect((t.cerebro.clasificar.mock.calls[0] as unknown[])[2]).toBe("¿Sigue disponible?");
  });
});

describe("hallazgos", () => {
  it("arreglado: si el aviso de freno al corredor no sale, la clave del día ya quedó tomada y ese día nadie le avisa", async () => {
    const t = armar();
    t.db.uso.mensajes_total = 1000;
    t.db.uso.aviso_tope_enviado_at = "2026-10-15T12:00:00Z"; // el de los 900 ya salió antes
    // Meta rechaza el primer aviso (por ejemplo un 5xx que ya agotó sus reintentos); el siguiente saldría bien.
    t.whatsapp.plantilla.mockRejectedValueOnce(new Error("meta caida"));
    await procesarMensaje(t.deps, t.de("hola"));
    expect(t.whatsapp.plantilla).toHaveBeenCalledTimes(1); // el intento que falló
    expect(t.eventos.map(([e]) => e)).toContain("error_aviso_corredor");
    t.mover(new Date(T0.getTime() + 2 * 3600_000));
    await procesarMensaje(t.deps, t.de("¿hola?"));
    // Esperado: el corredor se entera al menos una vez ese día de que el chat quedó para él.
    expect(t.whatsapp.plantilla.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it("arreglado: al tope de mensajes del mes, «apartar …» del corredor por WhatsApp igual llama a Haiku", async () => {
    const t = armar();
    t.db.uso.mensajes_total = 1000;
    await procesarMensaje(t.deps, t.de("el martes tengo dentista de 2 a 4 y el viernes no trabajo", { telefono: PATRICIA }));
    // corredor.ts: "Las ramas que llaman a Claude u OpenAI respetan los mismos topes que el flujo de clientes:
    // tope de mensajes del mes y tope de gasto". La de apartar solo mira el gasto.
    expect(t.cerebro.entenderApartado).not.toHaveBeenCalled();
  });

  it("arreglado: al tope de mensajes del mes, una nota de voz del corredor igual se transcribe con OpenAI", async () => {
    const t = armar();
    t.db.uso.mensajes_total = 1000;
    await procesarMensaje(t.deps, t.de(null, { telefono: PATRICIA, tipo: "audio", media: audio }));
    // En el flujo de clientes, con freno no se transcribe; en el del corredor solo se mira el gasto de IA.
    expect(t.medios.transcribir).not.toHaveBeenCalled();
  });

  it("control: al tope de mensajes, el análisis del corredor (Sonnet) sí se frena", async () => {
    const t = armar();
    t.db.uso.mensajes_total = 1000;
    const analizar = vi.fn();
    (t.deps.cerebro as unknown as Record<string, unknown>).analizar = analizar;
    await procesarMensaje(t.deps, t.de("¿Qué opinas de esta casa en Escazú a 300 mil?", { telefono: PATRICIA }));
    expect(analizar).not.toHaveBeenCalled();
    expect(t.whatsapp.texto.mock.calls.concat(t.whatsapp.plantilla.mock.calls as never).map((c) => JSON.stringify(c)).join("")).toContain("tope de mensajes");
  });
});
