// QA swarm, ronda 1: límites de tiempo de la plataforma (Vercel 300 s) y filtro datosSinRespaldo.
// Las pruebas "BUG:" fallan hoy y muestran un defecto; las demás son regresión de lo que sí se cumple.
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import type { Cerebro } from "../../lib/asistente/cerebro";
import { SIN_CONSUMO } from "../../lib/asistente/costo";
import { REINTENTOS, TIEMPO_ESPERA_MS } from "../../lib/asistente/cliente-claude";
import {
  PLAZO_WEBHOOK_MS,
  SinTiempo,
  TOPE_CLASIFICAR_MS,
  TOPE_REDACTAR_MS,
  tiempoParaLlamada,
} from "../../lib/asistente/plazo";
import { procesarMensaje, type Dependencias } from "../../lib/asistente/procesar";
import { datosSinRespaldo } from "../../lib/asistente/texto-seguro";
import type { EditorFotos } from "../../lib/fotos/editor";
import { mejorarFotos } from "../../lib/fotos/mejorar";
import { tareaProgramada } from "../../lib/monitoreo/cron";
import type { EnviadorWhatsApp } from "../../lib/whatsapp/enviar";
import { PATRICIA, corredorBase, entrante, repoEnMemoria } from "../dobles";

// Las alertas a soporte no salen en la prueba (no hay Supabase ni WhatsApp).
const alertas = vi.hoisted(() => [] as string[]);
vi.mock("../../lib/asistente/dependencias", () => ({
  alertar: (clave: string, texto: string) => alertas.push(`${clave}: ${texto}`),
  esperarAlertas: async () => {},
}));

const RAIZ = join(__dirname, "..", "..");
const LIMITE_VERCEL_MS = 300_000;

// ---------------------------------------------------------------------------------------------------------------
describe("tiempoParaLlamada (plazo de 240 s del webhook)", () => {
  const t0 = 1_700_000_000_000;

  it("el plazo del webhook deja al menos 60 s de margen bajo los 300 s de Vercel", () => {
    expect(PLAZO_WEBHOOK_MS).toBeLessThanOrEqual(LIMITE_VERCEL_MS - 60_000);
  });

  it("nunca da un timeout más largo que lo que queda del plazo (barrido de 0 a 240 s)", () => {
    for (let usado = 0; usado <= PLAZO_WEBHOOK_MS; usado += 1_000) {
      for (const tope of [TOPE_CLASIFICAR_MS, TOPE_REDACTAR_MS]) {
        let op;
        try {
          op = tiempoParaLlamada(t0 + PLAZO_WEBHOOK_MS, t0 + usado, tope);
        } catch (e) {
          expect(e).toBeInstanceOf(SinTiempo);
          continue;
        }
        const queda = PLAZO_WEBHOOK_MS - usado;
        // Lo peor: cada intento con su timeout, más una espera corta entre intentos.
        const peor = op.timeout * (op.maxRetries + 1) + op.maxRetries * 5_000;
        expect(peor).toBeLessThanOrEqual(queda);
        expect(op.timeout).toBeLessThanOrEqual(tope);
        expect(op.timeout).toBeGreaterThan(0);
      }
    }
  });

  it("con el plazo vencido o casi vencido lanza SinTiempo (no llama)", () => {
    expect(() => tiempoParaLlamada(t0, t0 + 1, TOPE_REDACTAR_MS)).toThrow(SinTiempo);
    expect(() => tiempoParaLlamada(t0 + 10_000, t0, TOPE_CLASIFICAR_MS)).toThrow(SinTiempo);
  });

  it("con plazo apretado no reintenta", () => {
    const op = tiempoParaLlamada(t0 + 60_000, t0, TOPE_REDACTAR_MS);
    expect(op.maxRetries).toBe(0);
    expect(op.timeout).toBeLessThanOrEqual(45_000);
  });

  it("clasificar + redactar en el peor caso caben en 240 s", () => {
    const peorClasificar = TOPE_CLASIFICAR_MS * 2 + 5_000;
    const peorRedactar = TOPE_REDACTAR_MS * 2 + 5_000;
    expect(peorClasificar + peorRedactar).toBeLessThan(PLAZO_WEBHOOK_MS);
  });
});

describe("clientes de IA: tiempos de espera acotados", () => {
  it("Claude: 90 s y 1 reintento (lo peor cabe en 300 s)", () => {
    expect(TIEMPO_ESPERA_MS).toBe(90_000);
    expect(REINTENTOS).toBe(1);
    expect(TIEMPO_ESPERA_MS * (REINTENTOS + 1)).toBeLessThan(LIMITE_VERCEL_MS);
  });

  it("OpenAI imágenes 120 s / 1 reintento y transcripción con tope propio (no el de fábrica de 10 min)", () => {
    const editor = readFileSync(join(RAIZ, "lib/fotos/editor.ts"), "utf8");
    expect(editor).toMatch(/new OpenAI\(\{\s*timeout:\s*120_000,\s*maxRetries:\s*1\s*\}\)/);
    const transcribir = readFileSync(join(RAIZ, "lib/medios/transcribir.ts"), "utf8");
    expect(transcribir).toMatch(/new OpenAI\(\{\s*timeout:\s*\d[\d_]*,\s*maxRetries:\s*1\s*\}\)/);
    // Ningún `new OpenAI()` / `new Anthropic()` sin timeout en lib/ ni app/.
    const sinTope: string[] = [];
    const recorrer = (dir: string) => {
      for (const n of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, n.name);
        if (n.isDirectory()) {
          if (n.name !== "node_modules") recorrer(p);
        } else if (/\.(ts|tsx|mts)$/.test(n.name)) {
          const t = readFileSync(p, "utf8");
          for (const m of t.matchAll(/new (OpenAI|Anthropic)\(([^)]*)\)/g)) {
            if (!/timeout/.test(m[2])) sinTope.push(`${p}: ${m[0]}`);
          }
        }
      }
    };
    recorrer(join(RAIZ, "lib"));
    recorrer(join(RAIZ, "app"));
    expect(sinTope).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe("maxDuration en rutas largas y crons", () => {
  const leer = (rel: string) => readFileSync(join(RAIZ, rel), "utf8");
  const valor = (src: string) => {
    const m = /export const maxDuration\s*=\s*(\d+)/.exec(src);
    return m ? Number(m[1]) : null;
  };

  it("el webhook de WhatsApp declara 300 s", () => {
    expect(valor(leer("app/api/whatsapp/webhook/route.ts"))).toBe(300);
  });

  it("las rutas de la extensión que llaman a Claude declaran maxDuration ≤ 300", () => {
    for (const r of ["anuncio", "patty", "preparar-anuncio", "pagina", "detener"]) {
      const v = valor(leer(`app/api/extension/${r}/route.ts`));
      expect(v, r).not.toBeNull();
      expect(v!, r).toBeLessThanOrEqual(300);
    }
  });

  it("el panel (acciones con IA) declara 300 s en su layout", () => {
    expect(valor(leer("app/panel/layout.tsx"))).toBe(300);
  });

  it("toda ruta que llama a after(), a OpenAI o a Claude declara maxDuration", () => {
    const faltan: string[] = [];
    const recorrer = (dir: string) => {
      for (const n of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, n.name);
        if (n.isDirectory()) recorrer(p);
        else if (/^route\.tsx?$/.test(n.name)) {
          const t = readFileSync(p, "utf8");
          if (/\bafter\(|crearCerebro|new OpenAI|new Anthropic|preguntarComoCorredor|conversarFicha|prepararAnuncio/.test(t) && valor(t) === null) faltan.push(p);
        }
      }
    };
    recorrer(join(RAIZ, "app"));
    expect(faltan).toEqual([]);
  });

  it("cada cron de vercel.json existe, usa tareaProgramada (CRON_SECRET) y su maxDuration, si lo tiene, es ≤ 300", () => {
    const vercel = JSON.parse(leer("vercel.json")) as { crons: { path: string }[] };
    expect(vercel.crons.length).toBeGreaterThan(0);
    for (const c of vercel.crons) {
      const archivo = join(RAIZ, "app", c.path, "route.ts");
      expect(existsSync(archivo), c.path).toBe(true);
      const t = readFileSync(archivo, "utf8");
      expect(t, c.path).toMatch(/tareaProgramada\(/);
      const v = valor(t);
      if (v !== null) expect(v, c.path).toBeLessThanOrEqual(300);
    }
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe("crons protegidos por CRON_SECRET", () => {
  const pedido = (auth?: string) =>
    ({ headers: new Headers(auth ? { authorization: auth } : {}) }) as unknown as NextRequest;
  afterEach(() => vi.unstubAllEnvs());

  it("sin CRON_SECRET configurado responde 401 y no corre la tarea (aunque el pedido traiga 'Bearer ')", async () => {
    vi.stubEnv("CRON_SECRET", "");
    const tarea = vi.fn(async () => ({}));
    expect((await tareaProgramada(pedido("Bearer "), "x", tarea)).status).toBe(401);
    expect((await tareaProgramada(pedido("Bearer undefined"), "x", tarea)).status).toBe(401);
    expect((await tareaProgramada(pedido(), "x", tarea)).status).toBe(401);
    expect(tarea).not.toHaveBeenCalled();
  });

  it("con secreto equivocado o sin 'Bearer' responde 401", async () => {
    vi.stubEnv("CRON_SECRET", "s3creto");
    const tarea = vi.fn(async () => ({}));
    for (const a of [undefined, "s3creto", "Bearer otro", "bearer s3creto", "Bearer  s3creto", "Basic s3creto"]) {
      expect((await tareaProgramada(pedido(a), "x", tarea)).status, String(a)).toBe(401);
    }
    expect(tarea).not.toHaveBeenCalled();
  });

  it("con el secreto correcto corre la tarea; si falla responde 500 sin colgarse", async () => {
    vi.stubEnv("CRON_SECRET", "s3creto");
    const ok = await tareaProgramada(pedido("Bearer s3creto"), "x", async () => ({ hechos: 2 }));
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ hechos: 2 });
    const mal = await tareaProgramada(pedido("Bearer s3creto"), "x", async () => {
      throw new Error("db caída con datos de +50688887777");
    });
    expect(mal.status).toBe(500);
    expect(await mal.text()).not.toContain("8888");
    // La alerta a soporte lleva el tipo de error, nunca el mensaje (con datos de clientes).
    expect(alertas.join("\n")).not.toContain("8888");
    expect(alertas.some((a) => a.startsWith("cron_x"))).toBe(true);
  });

  it("/api/monitoreo/prueba también exige el secreto", () => {
    const t = readFileSync(join(RAIZ, "app/api/monitoreo/prueba/route.ts"), "utf8");
    expect(t).toMatch(/!secreto \|\| req\.headers\.get\("authorization"\) !== `Bearer \$\{secreto\}`/);
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe("plazo en el flujo del webhook", () => {
  const armar = (plazoRelativo: number) => {
    const corredor = corredorBase();
    const db = repoEnMemoria(corredor);
    const whatsapp = {
      texto: vi.fn(async () => "wamid.out"),
      plantilla: vi.fn(async () => "wamid.aviso"),
      imagen: vi.fn(async () => "w"),
      documento: vi.fn(async () => "w"),
    };
    const cerebro = {
      clasificar: vi.fn(async (..._a: unknown[]) => ({ intencion: "consulta_propiedad", tema: "casa", consumo: SIN_CONSUMO })),
      responder: vi.fn(async () => ({ texto: "Sí, sigue disponible.", avisarCorredor: null, consumo: SIN_CONSUMO })),
      analizar: vi.fn(async () => ({ texto: "Análisis listo.", avisarCorredor: null, consumo: SIN_CONSUMO })),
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
      plazo: ahora.getTime() + plazoRelativo,
    };
    return { db, whatsapp, cerebro, deps, ahora };
  };

  it("cliente con el plazo vencido: no se llama a Claude y el corredor recibe el aviso", async () => {
    const t = armar(-1_000);
    await procesarMensaje(t.deps, entrante("¿Sigue disponible?"));
    expect(t.cerebro.clasificar).not.toHaveBeenCalled();
    expect(t.cerebro.responder).not.toHaveBeenCalled();
    const avisos = t.whatsapp.plantilla.mock.calls.map((c) => JSON.stringify(c));
    expect(avisos.some((a) => a.includes("Se acabó el tiempo"))).toBe(true);
  });

  it("cliente con 30 s de plazo: redactar va sin reintento y con timeout ≤ lo que queda", async () => {
    const t = armar(30_000);
    await procesarMensaje(t.deps, entrante("¿Sigue disponible?"));
    const op = (t.cerebro.clasificar.mock.calls[0] as unknown[] | undefined)?.[3] as { timeout: number; maxRetries: number };
    expect(op.maxRetries).toBe(0);
    expect(op.timeout).toBeLessThanOrEqual(15_000);
  });

  it("BUG: el análisis del corredor por WhatsApp ignora el plazo del aviso (con el plazo vencido igual llama a Claude con 90 s × 2)", async () => {
    const t = armar(-1_000);
    await procesarMensaje(
      t.deps,
      entrante("analiza esta casa https://www.encuentra24.com/costa-rica-es/bienes-raices-venta-de-propiedades-casas/casa/123", {
        telefono: PATRICIA,
        timestamp: t.ahora,
      }),
    );
    // Regla (CLAUDE.md, Plazo): sin tiempo no se llama a Claude y se avisa; la llamada no debería ocurrir.
    expect(t.cerebro.analizar).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe('"fotos <código>" por WhatsApp dentro de los 300 s', () => {
  const B = "https://proyecto.supabase.co/storage/v1/object/public/fotos/c1/p1/originales";
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2026-12-21T15:00:00Z"), toFake: ["setTimeout", "clearTimeout", "Date"] });
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://proyecto.supabase.co");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => new Response(Buffer.from(url), { headers: { "content-type": "image/jpeg" } })),
    );
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("BUG: con 12 fotos a 90 s cada una (rango normal de gpt-image en alta calidad, 1–2 min) el lote pasa de 300 s y nada pagado queda guardado antes del corte", async () => {
    const db = repoEnMemoria(corredorBase());
    db.propiedades.push({
      id: "p1", codigo: "DLX-1", titulo: "Casa", tipo: "casa", operacion: "venta",
      precio: 1, moneda: "USD", provincia: null, canton: null, distrito: null, zona: null,
      habitaciones: null, banos: null, m2_construccion: null, m2_terreno: null, descripcion: null,
      amenidades: [], url_e24: null, estado: "activa",
      fotos: Array.from({ length: 12 }, (_, i) => ({ url: `${B}/f${i + 1}.jpg`, orden: i + 1 })),
    });
    const editor = {
      mejorar: vi.fn(
        (b: Buffer) =>
          new Promise((ok) => setTimeout(() => ok({ imagen: Buffer.concat([Buffer.from("m:"), b]), costoUsd: 0.2 }), 90_000)),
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
    } as Dependencias;

    const fusionar = vi.spyOn(db.repo, "fusionarFotos");
    let terminado = false;
    const promesa = mejorarFotos(deps, corredorBase(), "DLX-1", async () => {}).then(
      (r) => {
        terminado = true;
        return r;
      },
    );
    // La función de Vercel se corta a los 300 s (y el webhook arrancó antes: guardar, clasificar…).
    await vi.advanceTimersByTimeAsync(LIMITE_VERCEL_MS - 1_000);
    const pagado = db.costoDia.usd;
    const terminadoAlCorte = terminado;
    // Lo que llega a la base: fusionarFotos (el doble en memoria comparte objetos, así que no se mira la fila).
    const guardadas = fusionar.mock.calls.length;
    // Para terminar la prueba limpia.
    await vi.advanceTimersByTimeAsync(200_000);
    await promesa;

    expect(pagado).toBeGreaterThan(0); // ya se le pagó a OpenAI por 9 imágenes
    // Regla: el trabajo debe caber en 300 s, o lo pagado debe quedar guardado antes del corte.
    expect(terminadoAlCorte || guardadas > 0, `pagado $${pagado.toFixed(2)} y ${guardadas} escrituras en la base al segundo 299`).toBe(true);
  });

  it("con 3 fotos a 90 s el lote termina en una vuelta y guarda todo", async () => {
    const db = repoEnMemoria(corredorBase());
    db.propiedades.push({
      id: "p1", codigo: "DLX-1", titulo: "Casa", tipo: "casa", operacion: "venta",
      precio: 1, moneda: "USD", provincia: null, canton: null, distrito: null, zona: null,
      habitaciones: null, banos: null, m2_construccion: null, m2_terreno: null, descripcion: null,
      amenidades: [], url_e24: null, estado: "activa",
      fotos: Array.from({ length: 3 }, (_, i) => ({ url: `${B}/f${i + 1}.jpg`, orden: i + 1 })),
    });
    const editor = {
      mejorar: vi.fn((b: Buffer) => new Promise((ok) => setTimeout(() => ok({ imagen: b, costoUsd: 0.2 }), 90_000))),
    };
    const deps = {
      repo: db.repo, cerebro: {} as Cerebro, whatsapp: {} as EnviadorWhatsApp, plantillaAviso: "a",
      plantillaRecordatorio: "r", fotos: editor as unknown as EditorFotos, registrar: () => {},
    } as Dependencias;
    const promesa = mejorarFotos(deps, corredorBase(), "DLX-1", async () => {});
    await vi.advanceTimersByTimeAsync(95_000);
    const r = await promesa;
    expect(r.mejoradas).toHaveLength(3);
    expect(db.propiedades[0].fotos.every((f) => f.mejorada_url)).toBe(true);
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe("datosSinRespaldo: casos adversarios", () => {
  const FICHA = "Casa en Escazú DP-012345, precio USD 450,000, 3 habitaciones, 2.5 baños, 250 m² de construcción";
  const VISITA = "Visita agendada: jueves 15 de enero a las 10:00; otra opción 11:30";
  const F = [FICHA, VISITA];

  describe("montos con formato raro que NO están en la ficha se detectan", () => {
    for (const t of [
      "La casa cuesta USD 485k",
      "La casa cuesta $485K",
      "Precio: ₡ 1.000.000",
      "Son 485,000 dólares",
      "Son 485.000 USD",
      "Son 485 mil dólares",
      "US$ 485.000",
      "USD485,000",
      "$ 485.000,00",
      "₡250 millones",
      "1,5 millones de dólares",
      "485K USD",
    ]) {
      it(t, () => expect(datosSinRespaldo(t, F).length).toBeGreaterThan(0));
    }
  });

  describe("el mismo monto de la ficha escrito de otra forma NO se marca", () => {
    for (const t of ["La casa cuesta USD 450k", "La casa cuesta $450.000", "son 450 mil dólares", "Cuesta USD 450 000", "Cuesta USD 0.45 millones"]) {
      it(t, () => expect(datosSinRespaldo(t, F)).toEqual([]));
    }
    it("₡250 millones cuando la ficha dice ₡250.000.000", () => {
      expect(datosSinRespaldo("Cuesta ₡250 millones", ["Lote, precio ₡250.000.000"])).toEqual([]);
    });
  });

  describe("fechas y horas inventadas en español se detectan", () => {
    for (const t of ["Le espero mañana a las 3", "nos vemos a las 15:00", "el próximo viernes", "el 20 de enero", "a las 4 pm", "segundo piso, 3pm", "el 16/01/2027"]) {
      it(t, () => expect(datosSinRespaldo(t, F).length).toBeGreaterThan(0));
    }
  });

  describe("sin falsos positivos en texto normal de bienes raíces", () => {
    for (const t of [
      "Tiene 3 habitaciones, 2.5 baños y 250 m², código DP-012345",
      "La casa DP-012345 cuesta USD 450,000",
      "Tiene 1/2 baño y 2-3 parqueos",
      "Está a 15 minutos del centro, a 4.5 km",
      "El lote mide 1,200 m2 y la sala 5x4",
      "Construida en 2019, en el 3er piso, a las afueras de Escazú",
      "Mañana le confirmo. ¡Saludos!",
      "Le confirmo el jueves 15 de enero a las 10:00",
    ]) {
      it(t, () => expect(datosSinRespaldo(t, F)).toEqual([]));
    }
  });

  it("BUG: una fecha inventada pasa si es subcadena de una fecha de las fuentes ('5 de enero' dentro de '15 de enero')", () => {
    expect(datosSinRespaldo("Le confirmo la visita el 5 de enero", F)).toContain("5 de enero");
  });

  it("BUG: una hora inventada pasa si es subcadena de una hora de las fuentes ('1:30' dentro de '11:30', 'a las 1' dentro de 'a las 10')", () => {
    expect(datosSinRespaldo("Le espero a la 1:30", F)).toContain("1:30");
    expect(datosSinRespaldo("Nos vemos a las 1", F)).toContain("a las 1");
  });

  it("BUG: fechas y horas en inglés (la asistente contesta en inglés a clientes en inglés) no se detectan", () => {
    // prompts/responder.md: "si escribe en inglés, en inglés". Ninguna de estas está en las fuentes.
    for (const t of ["We can visit on Monday", "See you on January 20", "The visit is on Friday the 16th", "How about Dec 3?"]) {
      expect(datosSinRespaldo(t, F), t).not.toEqual([]);
    }
  });

  it("BUG: fecha ISO '2027-01-20' y horas '15h' / 'a las tres de la tarde' no se detectan", () => {
    for (const t of ["La visita es el 2027-01-20", "Le espero a las 15h", "Le espero a las tres de la tarde"]) {
      expect(datosSinRespaldo(t, F), t).not.toEqual([]);
    }
  });

  it("BUG: monto con el símbolo después ('485.000$', '485 000 $') no se detecta", () => {
    for (const t of ["Cuesta 485.000$", "Cuesta 485 000 $"]) {
      expect(datosSinRespaldo(t, F), t).not.toEqual([]);
    }
  });

  it("BUG: monto en palabras ('cuatrocientos ochenta y cinco mil dólares', 'medio millón de dólares') no se detecta", () => {
    for (const t of ["Cuesta cuatrocientos ochenta y cinco mil dólares", "Cuesta medio millón de dólares"]) {
      expect(datosSinRespaldo(t, F), t).not.toEqual([]);
    }
  });

  it("BUG: un monto inventado pasa si su número coincide con cualquier cifra de la ficha (m², cuartos): '$250' de mantenimiento con 250 m²", () => {
    expect(datosSinRespaldo("La cuota de mantenimiento es de $250 al mes", F)).not.toEqual([]);
    expect(datosSinRespaldo("El parqueo extra cuesta USD 3 por hora", F)).not.toEqual([]);
  });
});
