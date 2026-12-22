// QA swarm, ronda 2: límites de tiempo de la plataforma (Vercel maxDuration) y filtro datosSinRespaldo.
// Las pruebas "BUG:" fallan hoy y muestran un defecto; las demás son regresión de lo que sí se cumple.
// Nada sale a la red: fetch, Google, OpenAI, Claude y Supabase son dobles.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Cerebro } from "../../lib/asistente/cerebro";
import { SIN_CONSUMO } from "../../lib/asistente/costo";
import { procesarMensaje, type Dependencias } from "../../lib/asistente/procesar";
import { datosSinRespaldo } from "../../lib/asistente/texto-seguro";
import type { Corredor } from "../../lib/datos/tipos";
import { procesarCorreos, type DependenciasCorreo } from "../../lib/google/correo";
import { sincronizarSitio, sincronizarSitios, type CasaSitio } from "../../lib/sitio/importar";
import { ESPERAS_REINTENTO_MS, crearEnviadorWhatsApp, type EnviadorWhatsApp } from "../../lib/whatsapp/enviar";
import type { Medios } from "../../lib/whatsapp/media";
import type { MedioEntrante } from "../../lib/whatsapp/parsear";
import { corredorBase, entrante, repoEnMemoria } from "../dobles";
import { supabaseFalso } from "../acciones/entorno";

// Las alertas a soporte no salen en la prueba.
vi.mock("../../lib/asistente/dependencias", () => ({
  alertar: () => {},
  esperarAlertas: async () => {},
}));

// Gmail falso: 25 correos (el máximo que pide correosNuevos) de clientes.
vi.mock("../../lib/google/google", async (original) => {
  const real = await original<typeof import("../../lib/google/google")>();
  return {
    ...real,
    correosNuevos: vi.fn(async () => Array.from({ length: 25 }, (_, i) => `g${i}`)),
    leerCorreo: vi.fn(async (_a: string, id: string) => ({
      id,
      hilo: `h-${id}`,
      de: "Cliente <cliente@correo.test>",
      correoDe: `cliente${id}@correo.test`,
      asunto: "Consulta por la casa",
      messageId: null,
      texto: "Hola, ¿sigue disponible?",
      recibido: Date.now(),
    })),
    crearBorrador: vi.fn(async () => {}),
  };
});

// Copiar una foto del sitio tarda (bajarla y subirla): cada copia avanza el reloj 10 s.
vi.mock("../../lib/fotos/copiar", () => ({
  copiarFotoExterna: vi.fn(async (_db: unknown, c: { url: string }) => {
    vi.setSystemTime(Date.now() + 10_000);
    return `https://copia.test/${encodeURIComponent(c.url)}`;
  }),
}));

const RAIZ = join(__dirname, "..", "..");
const leer = (p: string) => readFileSync(join(RAIZ, p), "utf8");
const maxDurationDe = (p: string): number => {
  const m = leer(p).match(/export const maxDuration\s*=\s*([\d_]+)/);
  if (!m) throw new Error(`sin maxDuration: ${p}`);
  return Number(m[1].replace(/_/g, "")) * 1000;
};

// ---------------------------------------------------------------------------------------------------------------
describe("envío por WhatsApp dentro del maxDuration de los crons", () => {
  afterEach(() => vi.unstubAllGlobals());

  async function peorEnvio() {
    let intentos = 0;
    vi.stubGlobal("fetch", async (_u: unknown, init?: RequestInit) => {
      intentos++;
      expect(init?.signal).toBeDefined(); // cada intento tiene su tope
      throw new DOMException("tiempo agotado", "TimeoutError");
    });
    const esperas: number[] = [];
    const w = crearEnviadorWhatsApp("tok", { dormir: async (ms) => void esperas.push(ms) });
    await expect(w.texto("PNID", "+50688880001", "hola")).rejects.toBeTruthy();
    const tope = Number(leer("lib/whatsapp/enviar.ts").match(/TIEMPO_MAXIMO_ENVIO_MS\s*=\s*([\d_]+)/)![1].replace(/_/g, ""));
    return { intentos, esperas, tope, total: intentos * tope + esperas.reduce((a, b) => a + b, 0) };
  }

  it("un envío colgado se reintenta 2 veces con las esperas de 1,5 y 4 s (no infinito)", async () => {
    const p = await peorEnvio();
    expect(p.intentos).toBe(3);
    expect(p.esperas).toEqual(ESPERAS_REINTENTO_MS);
    expect(p.esperas).toEqual([1500, 4000]);
  });

  it("el peor envío (3 × 20 s + 5,5 s) cabe en los 240 s del webhook", async () => {
    const p = await peorEnvio();
    expect(p.total).toBeLessThan(240_000);
  });

  it("BUG: un solo envío colgado (3 × 20 s + 5,5 s = 65,5 s) pasa del maxDuration de 60 s del cron de recordatorios y del plan del día: la función se corta y la red de seguridad (avisarSinRespuesta) nunca corre", async () => {
    const p = await peorEnvio();
    expect(p.total).toBe(65_500);
    // El cron corre recordatorios → seguimiento → chats sin respuesta en serie dentro de 60 s.
    expect(p.total).toBeLessThan(maxDurationDe("app/api/cron/recordatorios/route.ts"));
    expect(p.total).toBeLessThan(maxDurationDe("app/api/cron/plan-dia/route.ts"));
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe("Google (cron cada 15 min, maxDuration 120 s)", () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ["Date"] }));
  afterEach(() => vi.useRealTimers());

  it("BUG: las llamadas a Gmail no llevan tiempo de espera (fetch sin signal): una que se cuelga se come los 120 s del cron", async () => {
    const google = await vi.importActual<typeof import("../../lib/google/google")>("../../lib/google/google");
    const inits: (RequestInit | undefined)[] = [];
    const f = (async (_u: unknown, init?: RequestInit) => {
      inits.push(init);
      return new Response(JSON.stringify({ messages: [] }), { status: 200 });
    }) as unknown as typeof fetch;
    await google.correosNuevos("tok", 0, f);
    // WhatsApp (20 s), media (10/20 s), sitio (30 s) y Graph (8 s) llevan AbortSignal.timeout; Google no.
    expect(inits[0]?.signal, "correosNuevos sin signal").toBeDefined();
  });

  it("BUG: procesarCorreos no tiene presupuesto de tiempo: 25 correos de clientes × (clasificar + redactar) siguen llamando a Claude mucho después de los 120 s del cron", async () => {
    vi.setSystemTime(new Date("2026-12-21T15:00:00Z"));
    const corredor = corredorBase();
    const db = supabaseFalso({ contactos: [], correos_procesados: [], google_conexiones: [] });
    let llamadas = 0;
    const cerebro = {
      clasificarCorreo: vi.fn(async () => {
        llamadas++;
        vi.setSystemTime(Date.now() + 5_000); // Haiku: ~5 s
        return { esCliente: true, correo: null, telefono: null, nombre: null, busca: {}, resumen: "consulta", consumo: SIN_CONSUMO };
      }),
      responder: vi.fn(async () => {
        llamadas++;
        vi.setSystemTime(Date.now() + 20_000); // Sonnet redactando un correo: ~20 s
        return { texto: "Hola, con gusto.", avisarCorredor: null, consumo: SIN_CONSUMO };
      }),
    };
    const repo = {
      propiedadesActivas: async () => [],
      correccionesRecientes: async () => [],
      conocimientoActivo: async () => [],
      registrarUso: async () => {},
      presupuestoIA: async () => ({ gastoDia: 0, gastoMes: 0, topeDia: 100, topeMes: 1000 }),
    };
    const d = { db, repo, cerebro } as unknown as DependenciasCorreo;
    const conexion = { corredorId: corredor.id, correo: "patricia@correo.test", calendario: "primary", correoLeidoHasta: null, acceso: async () => "tok" };
    const t0 = Date.now();
    const r = await procesarCorreos(d, corredor, conexion);
    const ms = Date.now() - t0;
    expect(r.revisados).toBeGreaterThan(0);
    // Con 120 s de función (y otras tareas y corredores en la misma corrida), la vuelta de correos debería cortarse sola.
    expect(ms, `la vuelta de correos duró ${ms / 1000} s con ${llamadas} llamadas a Claude`).toBeLessThanOrEqual(maxDurationDe("app/api/cron/google/route.ts"));
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe("importación del sitio (cron cada 10 min, maxDuration 300 s)", () => {
  const casa = (host: string, codigo: string): CasaSitio =>
    ({
      codigo,
      titulo: { es: "Casa en Escazú" },
      operacion: "sale",
      tipo: "house",
      precio: 450000,
      moneda: "USD",
      imagenes: Array.from({ length: 60 }, (_, i) => `https://${host}/storage/v1/object/public/property-media/c/${i}.jpg`),
    }) as unknown as CasaSitio;

  const HOST_DELUXE = "gaogmucqywqhybaezzpo.supabase.co";
  const HOST_OTRO = "abcdefghijklmnopqrst.supabase.co";

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-21T15:00:00Z"));
    vi.stubGlobal("fetch", async (u: unknown) => {
      const host = new URL(String(u)).host;
      return new Response(JSON.stringify({ propiedades: [casa(host, host === HOST_OTRO ? "DP-BBBBBB" : "DP-AAAAAA")] }), { status: 200 });
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    delete process.env.SITIO_FUENTES;
  });

  it("un solo corredor: la vuelta de fotos se corta sola antes de los 300 s y deja el resto pendiente", async () => {
    const db = supabaseFalso({ propiedades: [], conocimiento: [] });
    const t0 = Date.now();
    const r = await sincronizarSitio(db as never, { id: "c1" }, [casa(HOST_DELUXE, "DP-AAAAAA")], HOST_DELUXE);
    expect(Date.now() - t0).toBeLessThan(300_000);
    expect(r.fotosPendientes).toBeGreaterThan(0);
    expect(r.fotosCopiadas).toBeGreaterThan(0);
  });

  it("BUG: con dos corredores en SITIO_FUENTES cada uno estrena su propio plazo de 240 s y la corrida pasa de los 300 s de la función", async () => {
    process.env.SITIO_FUENTES = JSON.stringify({ "otro-corredor": `https://${HOST_OTRO}/functions/v1/exportar-propiedades` });
    const db = supabaseFalso({
      corredores: [
        { id: "c1", slug: "deluxe-properties" },
        { id: "c2", slug: "otro-corredor" },
      ],
      propiedades: [],
      conocimiento: [],
    });
    const t0 = Date.now();
    const r = await sincronizarSitios(db as never);
    const ms = Date.now() - t0;
    expect(Object.keys(r.resultados)).toEqual(["deluxe-properties", "otro-corredor"]);
    // Multicliente: "sumar otro corredor debe ser cargar datos"; con el segundo, la función se corta a media casa.
    expect(ms, `la importación duró ${ms / 1000} s`).toBeLessThanOrEqual(maxDurationDe("app/api/cron/sitio/route.ts"));
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe("plazo del webhook con medios del cliente", () => {
  const AHORA = new Date("2026-10-20T15:00:00Z");
  const media = (clase: MedioEntrante["clase"], mime: string): MedioEntrante => ({ id: "123456789", mime, clase });

  const armar = (plazoRelativo: number | undefined) => {
    const corredor: Corredor = corredorBase();
    const db = repoEnMemoria(corredor);
    const whatsapp = { texto: vi.fn(async () => "wamid.out"), plantilla: vi.fn(async () => "wamid.p") };
    const cerebro = {
      clasificar: vi.fn(async () => ({ intencion: "consulta_propiedad", tema: "casa", consumo: SIN_CONSUMO })),
      responder: vi.fn(async () => ({ texto: "Claro.", avisarCorredor: null, consumo: SIN_CONSUMO })),
      describirMedio: vi.fn(async () => ({ texto: "Fachada de una casa.", consumo: SIN_CONSUMO })),
    };
    const medios = {
      descargar: vi.fn(async () => ({ datos: Buffer.from("contenido"), mime: "audio/ogg" })),
      transcribir: vi.fn(async () => ({ texto: "Hola, busco casa en Escazú", segundos: 9, costoUsd: 0.0009 })),
    };
    const deps: Dependencias = {
      repo: db.repo,
      cerebro: cerebro as unknown as Cerebro,
      whatsapp: whatsapp as unknown as EnviadorWhatsApp,
      plantillaAviso: "aviso_corredor",
      plantillaRecordatorio: "recordatorio_visita",
      medios: medios as unknown as Medios,
      registrar: () => {},
      ahora: () => AHORA,
      plazo: plazoRelativo === undefined ? undefined : AHORA.getTime() + plazoRelativo,
    };
    return { db, whatsapp, cerebro, medios, deps };
  };
  const cliente = (extra: Parameters<typeof entrante>[1]) => entrante(null, { telefono: "+50688880001", timestamp: AHORA, ...extra });

  it("foto del cliente con el plazo vencido: Haiku no la describe y el corredor recibe el aviso", async () => {
    const t = armar(-1_000);
    t.medios.descargar.mockResolvedValueOnce({ datos: Buffer.from("jpg"), mime: "image/jpeg" });
    await procesarMensaje(t.deps, cliente({ tipo: "imagen", media: media("imagen", "image/jpeg") }));
    expect(t.cerebro.describirMedio).not.toHaveBeenCalled();
    expect(t.cerebro.responder).not.toHaveBeenCalled();
  });

  it("nota de voz con tiempo de sobra: se transcribe y se contesta", async () => {
    const t = armar(200_000);
    await procesarMensaje(t.deps, cliente({ tipo: "audio", media: media("audio", "audio/ogg") }));
    expect(t.medios.transcribir).toHaveBeenCalledTimes(1);
    expect(t.cerebro.responder).toHaveBeenCalledTimes(1);
  });

  it("BUG: nota de voz del cliente con el plazo del aviso ya vencido igual se baja y se manda a Whisper (60 s × 2 de OpenAI) sin mirar el plazo; se paga y luego no se contesta", async () => {
    const t = armar(-1_000);
    await procesarMensaje(t.deps, cliente({ tipo: "audio", media: media("audio", "audio/ogg") }));
    expect(t.cerebro.clasificar).not.toHaveBeenCalled(); // esto sí: sin tiempo no se llama a Claude
    // Regla de plazo.ts: sin tiempo no se llama; la transcripción (hasta ~2 min) puede llevar la función más allá de 300 s.
    expect(t.medios.transcribir).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe("datosSinRespaldo ronda 2: casos adversarios", () => {
  const FICHA = "Casa en Escazú DP-012345, precio USD 450,000, 3 habitaciones, 2.5 baños, 250 m² de construcción. Tel 8888-7777";
  const VISITA = "Visita agendada: jueves 15 de enero a las 10:00; otra opción 11:30";
  const F = [FICHA, VISITA];

  describe("regresión: se detecta lo inventado", () => {
    for (const t of [
      "Precio: ₡ 1.000.000",
      "Precio: ₡1 000 000",
      "Mantenimiento: ₡ 85 mil",
      "Son 485.000 colones",
      "Le espero hoy 15:30",
      "Le espero a las 15.30",
      "Le espero mañana a las 3",
    ]) {
      it(t, () => expect(datosSinRespaldo(t, F)).not.toEqual([]));
    }
  });

  describe("regresión: sin falsos positivos en texto normal", () => {
    for (const t of [
      "Tiene 250 m² y 2.5 baños, código DP-012345",
      "USD 450,000 y 3 habitaciones, 2.5 baños",
      "Precio: USD 450,000 (negociable)",
      "Cuesta USD 450.000,00",
      "Tiene 3 1/2 baños",
      "Puede llamar al 8888-7777",
      "Visita el jueves 15 de enero a las 10:00",
      "Ahí nos vemos el 15 de enero a las 10",
      "Tiene 3 ambientes y 2 plantas",
    ]) {
      it(t, () => expect(datosSinRespaldo(t, F)).toEqual([]));
    }
  });

  it("BUG: montos con otras marcas de moneda usuales no se detectan: '¢' (colones en CR), '$US', 'U$S', 'dollars' (inglés), 'dls'", () => {
    for (const t of ["Cuesta ¢85.000.000", "Cuesta $US 485.000", "Cuesta U$S 485.000", "The price is 485,000 dollars", "Cuesta 485.000 dls"]) {
      expect(datosSinRespaldo(t, F), t).not.toEqual([]);
    }
  });

  it("BUG: días en plural ('los sábados') y abreviados ('sáb 17', '20 ene') no se detectan", () => {
    for (const t of ["Puede venir los sábados", "Atendemos los domingos", "Le espero el sáb 17", "Le espero el 20 ene"]) {
      expect(datosSinRespaldo(t, F), t).not.toEqual([]);
    }
  });

  it("BUG: fechas '1ro de febrero', '1° de febrero', 'Febrero 20' y '16.01.2027' no se detectan", () => {
    for (const t of ["La visita es el 1ro de febrero", "La visita es el 1° de febrero", "La visita es Febrero 20", "La visita es el 16.01.2027"]) {
      expect(datosSinRespaldo(t, F), t).not.toEqual([]);
    }
  });

  it("BUG: horas sin 'a las' no se detectan: 'entre las 2 y las 4', 'después de las 5', 'a la 1'", () => {
    for (const t of ["Puede venir entre las 2 y las 4", "Puede venir después de las 5", "Le espero a la 1"]) {
      expect(datosSinRespaldo(t, F), t).not.toEqual([]);
    }
  });

  it("BUG: falsos positivos: 'Santo Domingo' (zona conocida de Heredia), 'a las 3 habitaciones', 'cerca a las 2 universidades' y un teléfono '88-88-77-77' mandan la respuesta a Revisar", () => {
    for (const t of [
      "También tengo opciones en Santo Domingo de Heredia",
      "A las 3 habitaciones les entra luz natural",
      "La casa está cerca a las 2 universidades",
      "Puede llamar al 88-88-77-77",
    ]) {
      expect(datosSinRespaldo(t, F), t).toEqual([]);
    }
  });
});
