import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ID, Redireccion, conAlertasReales, estado, formulario, supabaseFalso, type SupabaseFalso } from "../acciones/entorno";

// QA ronda 2: frenos por minuto (hayTurnoPorMinuto), un toque un envío (reclamarEnvio) y la marca que se suelta si
// falla, en acciones que la ronda 1 no tocó: publicar una casa en el sitio, subir fotos al sitio (3 por minuto),
// mejorar una foto en el estudio de redes, mover una visita, apartar tiempo y los mensajes para dueños (6 por minuto).
// Nada sale de verdad: el sitio, OpenAI y WhatsApp son dobles; la base es la de tests/acciones/entorno.ts.

vi.mock("next/navigation", () => import("../acciones/mocks/navegacion"));
vi.mock("next/cache", () => import("../acciones/mocks/cache"));
vi.mock("next/headers", () => import("../acciones/mocks/headers"));
vi.mock("next/server", () => import("../acciones/mocks/servidor-next"));
vi.mock("@/lib/panel/sesion", () => import("../acciones/mocks/sesion"));
vi.mock("@/lib/supabase/admin", () => import("../acciones/mocks/admin"));
const D = vi.hoisted(() => ({ deps: {} as Record<string, unknown> }));
vi.mock("@/lib/asistente/dependencias", () => ({
  dependenciasPara: vi.fn(() => D.deps),
  dependencias: vi.fn(() => D.deps),
  alertar: vi.fn(),
  esperarAlertas: async () => {},
  crearMedios: () => ({}),
}));

const { hayTurnoPorMinuto } = await import("@/lib/panel/turno-ia");
const casaSitio = await import("@/app/panel/patty-casa-sitio-acciones");
const fotosSitio = await import("@/app/panel/patty-sitio-acciones");
const redes = await import("@/app/panel/propiedades/[id]/redes/acciones");
const visitas = await import("@/lib/panel/visitas");
const agenda = await import("@/app/panel/agenda/acciones");
const duenos = await import("@/app/panel/duenos/acciones");

const T0 = new Date("2026-11-16T15:00:00Z");
const ENVIO = "11111111-1111-4111-8111-111111111111";
const OTRO_ENVIO = "22222222-2222-4222-8222-222222222222";
const envioN = (i: number) => `33333333-3333-4333-8333-${String(i).padStart(12, "0")}`;
const SECRETO = "secreto-de-prueba-muy-largo-123";
const SITIO_FN = "https://gaogmucqywqhybaezzpo.supabase.co/functions/v1/recibir-fotos";
const HOST_SITIO = "https://gaogmucqywqhybaezzpo.supabase.co/storage/v1/object/public/property-media/images";

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(T0);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  delete process.env.SITIO_FOTOS_URL;
  delete process.env.SITIO_FOTOS_SECRETO;
});

/** Sesión y backend sobre la MISMA base (como en Supabase): lo que escribe el backend lo ve la sesión. */
function unaBase(filas: Record<string, Record<string, unknown>[]>, corredor: Record<string, unknown>): SupabaseFalso {
  const db = conAlertasReales(supabaseFalso(filas));
  estado.sesion = { corredor, usuario: { id: ID.usuario, email: "patricia@ejemplo.com" }, supabase: db };
  estado.admin = db;
  return db;
}

// ---------------------------------------------------------------------------------------------------------------
describe("Publicar una casa en el sitio (3 por minuto, un toque un envío)", () => {
  const BASE = "https://portal.supabase.co/storage/v1/object/public/fotos";
  const foto = (n: number) => `${BASE}/${ID.deluxe}/${ID.casa}/originales/${n}.jpg`;
  const TEXTOS = { titulo_es: "Casa", titulo_en: "House", descripcion_es: "Linda.", descripcion_en: "Nice.", destacados_es: [], destacados_en: [] };
  let codigoSitio = 0;
  const fetchSitio = vi.fn(async (_u: string, _i?: RequestInit) => {
    // El sitio tarda un poco en crear la casa (como una función real).
    await new Promise((r) => setTimeout(r, 5));
    codigoSitio++;
    return new Response(JSON.stringify({ ok: true, codigo: `DP-A1B2C${codigoSitio}`, fotos: [{ url: `${HOST_SITIO}/p-${codigoSitio}.jpg` }] }), { status: 200 });
  });
  let db: SupabaseFalso;
  const publicar = (envio: string) => casaSitio.publicarCasaEnSitio({ casaId: ID.casa, textos: TEXTOS, envio });

  beforeEach(() => {
    codigoSitio = 0;
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://portal.supabase.co";
    process.env.SITIO_FOTOS_URL = SITIO_FN;
    process.env.SITIO_FOTOS_SECRETO = SECRETO;
    vi.stubGlobal("fetch", fetchSitio);
    db = unaBase(
      {
        corredores: [{ id: ID.deluxe, slug: "deluxe-properties" }],
        propiedades: [
          {
            id: ID.casa,
            corredor_id: ID.deluxe,
            codigo: "P-007",
            estado: "activa",
            titulo: "Casa en Escazú",
            operacion: "venta",
            tipo: "casa",
            precio: 450000,
            moneda: "USD",
            zona: "Escazú",
            amenidades: [],
            descripcion: "Linda casa.",
            fotos: [{ url: foto(1), orden: 1 }],
          },
        ],
      },
      { id: ID.deluxe, activo: true, nombre_asistente: "Patty" },
    );
  });

  it("publicada una vez, un segundo pedido (otro código) dice «ya está en el sitio» y no vuelve a mandar", async () => {
    expect(await publicar(ENVIO)).toMatchObject({ ok: true, codigo: "DP-A1B2C1" });
    expect(await publicar(OTRO_ENVIO)).toMatchObject({ ok: false, motivo: "Esa casa ya está en el sitio." });
    expect(fetchSitio).toHaveBeenCalledTimes(1);
  });

  it("doble toque del mismo envío a la vez: un solo POST al sitio", async () => {
    await Promise.all([publicar(ENVIO), publicar(ENVIO)]);
    expect(fetchSitio).toHaveBeenCalledTimes(1);
  });

  it("si el sitio falla, la marca se suelta y el mismo envío reintenta", async () => {
    fetchSitio.mockImplementationOnce(async () => new Response(JSON.stringify({ error: "x" }), { status: 503 }));
    expect((await publicar(ENVIO)).ok).toBe(false);
    expect(await publicar(ENVIO)).toMatchObject({ ok: true });
    expect(fetchSitio).toHaveBeenCalledTimes(2);
    expect((db.tablas.alertas ?? []).filter((a) => String(a.clave).startsWith("envio:sitio_casa:"))).toHaveLength(1);
  });

  it("con los 3 turnos del minuto gastados, la 4.ª publicación se frena sin llamar al sitio", async () => {
    for (let i = 0; i < 3; i++) await hayTurnoPorMinuto("sitio_casa_publicar", ID.deluxe, 3);
    expect(await publicar(ENVIO)).toMatchObject({ ok: false, motivo: expect.stringMatching(/muy rápido/) });
    expect(fetchSitio).not.toHaveBeenCalled();
  });

  it("BUG: dos publicaciones de la misma casa a la vez (el chat manda un envío nuevo en cada intento) la crean dos veces en el sitio", async () => {
    // app/panel/patty.tsx llama publicarCasaEnSitio con `envio: crypto.randomUUID()` en cada intento, y la única
    // protección por casa es leer si el código ya empieza con DP- (lectura no atómica, antes del POST).
    const r = await Promise.all([publicar(ENVIO), publicar(OTRO_ENVIO)]);
    expect(r.filter((x) => x.ok)).toHaveLength(1);
    expect(fetchSitio).toHaveBeenCalledTimes(1);
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe("Subir fotos al sitio (6 preparaciones y 3 envíos por minuto)", () => {
  const camino = (n: number) => `${ID.deluxe}/${ID.casa}/al-sitio/1700000000000-abc123-${n}.jpg`;
  const fetchSitio = vi.fn(async (_u: string, _i?: RequestInit) => {
    await new Promise((r) => setTimeout(r, 5));
    return new Response(JSON.stringify({ ok: true, fotos: [{ url: `${HOST_SITIO}/nueva.jpg` }] }), { status: 200 });
  });
  let db: SupabaseFalso;
  const subir = (envio: string, n = 1) => fotosSitio.subirFotosAlSitio({ casaId: ID.casa, fotos: [{ camino: camino(n), usar: "original" }], portada: 0, envio });

  beforeEach(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://portal.supabase.co";
    process.env.SITIO_FOTOS_URL = SITIO_FN;
    process.env.SITIO_FOTOS_SECRETO = SECRETO;
    vi.stubGlobal("fetch", fetchSitio);
    db = unaBase(
      {
        corredores: [{ id: ID.deluxe, slug: "deluxe-properties" }],
        propiedades: [{ id: ID.casa, corredor_id: ID.deluxe, codigo: "DP-01AB2C", titulo: "Casa", zona: "Escazú", estado: "activa", fotos: [] }],
      },
      { id: ID.deluxe, activo: true },
    );
  });

  it("3 envíos (formularios distintos) salen y el 4.º se frena sin llamar al sitio", async () => {
    const r = [];
    for (let i = 0; i < 4; i++) r.push((await subir(envioN(i), i + 1)).ok);
    expect(r).toEqual([true, true, true, false]);
    expect(fetchSitio).toHaveBeenCalledTimes(3);
  });

  it("doble toque del mismo envío a la vez: un solo POST", async () => {
    await Promise.all([subir(ENVIO), subir(ENVIO)]);
    expect(fetchSitio).toHaveBeenCalledTimes(1);
  });

  it("si el sitio falla, la marca se suelta y el mismo envío reintenta", async () => {
    fetchSitio.mockImplementationOnce(async () => new Response("{}", { status: 503 }));
    expect((await subir(ENVIO)).ok).toBe(false);
    expect((await subir(ENVIO)).ok).toBe(true);
    expect(fetchSitio).toHaveBeenCalledTimes(2);
    expect((db.tablas.alertas ?? []).filter((a) => String(a.clave).startsWith("envio:sitio_fotos:"))).toHaveLength(1);
  });

  it("prepararFotosSitio: 6 preparaciones pasan y la 7.ª se frena", async () => {
    const r = [];
    for (let i = 0; i < 7; i++) r.push((await fotosSitio.prepararFotosSitio(ID.casa, 2)).ok);
    expect(r).toEqual([true, true, true, true, true, true, false]);
  });

  it("en la demo no gasta turnos ni llama al sitio", async () => {
    estado.sesion!.corredor.activo = false;
    for (let i = 0; i < 5; i++) expect((await subir(envioN(i))).ok).toBe(true);
    expect(fetchSitio).not.toHaveBeenCalled();
    expect(db.tablas.alertas ?? []).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe("Estudio de redes: «Mejorar esta foto con IA» (no se paga dos veces)", () => {
  const BUCKET = "https://sb.test/storage/v1/object/public/fotos";
  const original = `${BUCKET}/${ID.deluxe}/${ID.casa}/originales/1.jpg`;
  let db: SupabaseFalso;
  const mejorar = vi.fn(async (_b: Buffer, _t: string) => {
    await new Promise((r) => setTimeout(r, 5));
    return { imagen: Buffer.from("mejorada"), costoUsd: 0.2 };
  });
  const registrarImagenes = vi.fn(async () => {});

  beforeEach(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://sb.test";
    process.env.SUPABASE_URL = "https://sb.test";
    vi.stubGlobal("fetch", vi.fn(async () => new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { "content-type": "image/jpeg" } })));
    db = unaBase(
      {
        propiedades: [
          {
            id: ID.casa,
            corredor_id: ID.deluxe,
            codigo: "DP-07",
            titulo: "Casa",
            tipo: "casa",
            operacion: "venta",
            precio: 1,
            moneda: "USD",
            zona: "Escazú",
            estado: "activa",
            fotos: [{ url: original, orden: 1 }],
          },
        ],
      },
      { id: ID.deluxe, activo: true, imagenes_activas: true, nombre_contacto: "Patricia" },
    );
    const fila = () => db.tablas.propiedades[0] as { id: string; codigo: string; titulo: string; fotos: { url: string; mejorada_url?: string }[] };
    let n = 0;
    D.deps = {
      fotos: { mejorar },
      repo: {
        presupuestoIA: async () => ({ gastoDia: 0, gastoMes: 0, topeDia: 10, topeMes: 150 }),
        // Como la base: cada lectura trae una copia nueva de la fila.
        propiedadPorCodigo: async () => structuredClone(fila()),
        registrarImagenes,
        subirArchivo: async () => `${BUCKET}/${ID.deluxe}/${ID.casa}/1-mejorada-${++n}.jpg`,
        fusionarFotos: async (_c: string, _p: string, fn: (f: unknown[]) => unknown[]) => {
          fila().fotos = fn(fila().fotos) as never;
        },
        registrarFotosMejoradas: async () => {},
      },
    };
  });

  it("pedida otra vez después de mejorada, devuelve la mejorada sin pagar", async () => {
    expect(await redes.mejorarFotoRedes(ID.casa, original)).toMatchObject({ ok: true });
    expect(await redes.mejorarFotoRedes(ID.casa, original)).toMatchObject({ ok: true });
    expect(mejorar).toHaveBeenCalledTimes(1);
  });

  it("BUG: doble toque en «Mejorar esta foto con IA» paga dos veces a OpenAI la misma foto", async () => {
    // lib/fotos/mejorar.ts: "Solo fotos ... que todavía no tienen versión mejorada (no se paga dos veces)". La acción
    // no tiene marca de envío ni freno por minuto: dos pedidos a la vez leen la foto sin mejorada_url y pagan los dos.
    await Promise.all([redes.mejorarFotoRedes(ID.casa, original), redes.mejorarFotoRedes(ID.casa, original)]);
    expect(mejorar).toHaveBeenCalledTimes(1);
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe("Visitas: mover y confirmar (un solo aviso al cliente)", () => {
  const CITA_INICIO = "2026-11-18T15:00:00Z";
  let db: SupabaseFalso;
  const texto = vi.fn(async () => "wamid.x");
  const corredor = { id: ID.deluxe, activo: true, zona_horaria: "America/Costa_Rica", whatsapp_phone_number_id: "PNID", nombre_contacto: "Patricia" };

  beforeEach(() => {
    db = unaBase(
      {
        citas: [{ id: ID.cita, corredor_id: ID.deluxe, contacto_id: ID.cliente, inicio: CITA_INICIO, fin: "2026-11-18T16:00:00Z", estado: "agendada" }],
        conversaciones: [{ id: ID.conversacion, corredor_id: ID.deluxe, contacto_id: ID.cliente }],
        actividades: [],
      },
      corredor,
    );
    D.deps = {
      whatsapp: { texto },
      repo: {
        conversacionConContacto: async () => ({ telefono: "+50688880001", ultimo_mensaje_cliente_at: "2026-11-16T14:00:00Z", control: "asistente" }),
        guardarMensaje: async () => {},
        registrarUso: async () => {},
        actualizarConversacion: async () => {},
        // Como la base: cambiarEstadoCita con .neq (atómico): solo cambia si no estaba ya en ese estado.
        cambiarEstadoCita: async (_c: string, id: string, e: string) => {
          const c = db.tablas.citas.find((x) => x.id === id)!;
          if (c.estado === e) return false;
          c.estado = e;
          return true;
        },
      },
    };
  });

  it("mover dos veces seguidas a la misma hora: un solo aviso («La visita ya está a esa hora»)", async () => {
    const nueva = new Date("2026-11-19T15:00:00Z");
    expect(await visitas.moverVisita(D.deps as never, db as never, corredor as never, ID.cita, nueva, true)).toMatchObject({ ok: true });
    expect(await visitas.moverVisita(D.deps as never, db as never, corredor as never, ID.cita, nueva, true)).toEqual({ ok: true, aviso: "La visita ya está a esa hora." });
    expect(texto).toHaveBeenCalledTimes(1);
  });

  it("doble toque en «Confirmar y avisarle» a la vez: un solo aviso al cliente", async () => {
    const r = await Promise.all([
      visitas.cambiarVisita(D.deps as never, db as never, corredor as never, ID.cita, "confirmada", true),
      visitas.cambiarVisita(D.deps as never, db as never, corredor as never, ID.cita, "confirmada", true),
    ]);
    expect(r.every((x) => x.ok)).toBe(true);
    expect(texto).toHaveBeenCalledTimes(1);
  });

  it("BUG: mover la misma visita a la misma hora desde dos pantallas a la vez le escribe dos veces al cliente", async () => {
    // moverLaVisita reclama el envío por código de formulario (dos pestañas = dos códigos) y moverVisita compara la
    // hora leída antes del update: los dos leen la hora vieja, los dos actualizan y los dos avisan.
    const nueva = new Date("2026-11-19T15:00:00Z");
    await Promise.all([
      visitas.moverVisita(D.deps as never, db as never, corredor as never, ID.cita, nueva, true),
      visitas.moverVisita(D.deps as never, db as never, corredor as never, ID.cita, nueva, true),
    ]);
    // CLAUDE.md: "mover a la misma hora responde como hecho"; el cliente recibe un solo "Le escribo para cambiar su visita".
    expect(texto).toHaveBeenCalledTimes(1);
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe("Apartar tiempo desde la agenda (un toque, un bloqueo)", () => {
  let db: SupabaseFalso;
  const pedido = () => formulario({ rato: "tarde", fecha: "2026-11-20", motivo: "" });
  const correr = async (p: Promise<unknown>) => {
    try {
      await p;
    } catch (e) {
      if (!(e instanceof Redireccion)) throw e;
      return decodeURIComponent(new URL(e.url, "https://x").searchParams.get("aviso") ?? "");
    }
    return "";
  };

  beforeEach(() => {
    db = unaBase({ bloqueos_agenda: [], citas: [] }, { id: ID.deluxe, activo: true, zona_horaria: "America/Costa_Rica" });
  });

  it("apartar el mismo rato dos veces seguidas: el segundo dice «Ese rato ya estaba apartado» y no repite", async () => {
    expect(await correr(agenda.bloquearDesdeAgenda(pedido()))).toMatch(/Tiempo apartado/);
    expect(await correr(agenda.bloquearDesdeAgenda(pedido()))).toBe("Ese rato ya estaba apartado.");
    expect(db.tablas.bloqueos_agenda).toHaveLength(1);
  });

  it("BUG: doble toque en «Apartar» guarda el mismo rato dos veces (y «Quitar» uno deja las horas apartadas)", async () => {
    // guardarBloqueos mira si ya está apartado (lectura) y luego inserta: sin marca de envío ni restricción en la base,
    // dos envíos a la vez insertan dos filas iguales. Al tocar «Quitar» (quitarBloqueoAgenda borra por id) sigue la otra.
    await Promise.all([correr(agenda.bloquearDesdeAgenda(pedido())), correr(agenda.bloquearDesdeAgenda(pedido()))]);
    expect(db.tablas.bloqueos_agenda).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe("Dueños directos: «Crear mensaje con Patty» (6 por minuto)", () => {
  const LEAD = "70000000-0000-4000-8000-000000000001";
  beforeEach(() => {
    unaBase(
      { leads_duenos: [{ id: LEAD, corredor_id: ID.deluxe, titulo: "Casa en Escazú", zona: "Escazú", precio: 300000, moneda: "USD", nombre_anunciante: "Ana" }] },
      { id: ID.deluxe, activo: true, nombre_asistente: "Patty", nombre_contacto: "Patricia" },
    );
    D.deps = { repo: { presupuestoIA: async () => ({ gastoDia: 0, gastoMes: 0, topeDia: 10, topeMes: 150 }) }, cerebro: {} };
  });

  it("6 pedidos pasan y el 7.º se frena", async () => {
    const r = [];
    for (let i = 0; i < 7; i++) r.push((await duenos.crearMensajesDueno(LEAD)).ok);
    expect(r).toEqual([true, true, true, true, true, true, false]);
  });

  it("7 a la vez: pasan exactamente 6", async () => {
    const r = await Promise.all(Array.from({ length: 7 }, () => duenos.crearMensajesDueno(LEAD)));
    expect(r.filter((x) => x.ok)).toHaveLength(6);
  });

  it("en la demo no gasta turnos; con el dueño de otro corredor tampoco", async () => {
    estado.sesion!.corredor.activo = false;
    for (let i = 0; i < 8; i++) expect((await duenos.crearMensajesDueno(LEAD)).ok).toBe(true);
    estado.sesion!.corredor.activo = true;
    expect((await duenos.crearMensajesDueno("70000000-0000-4000-8000-000000000999")).ok).toBe(false);
    expect(estado.admin.tablas.alertas ?? []).toEqual([]);
  });
});
