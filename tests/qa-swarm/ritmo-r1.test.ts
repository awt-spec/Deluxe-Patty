import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ID, conAlertasReales, estado, formulario, redirigeA, supabaseFalso, type SupabaseFalso } from "../acciones/entorno";

// QA ronda 1: frenos por minuto (hayTurnoPorMinuto), un toque un envío (reclamarEnvio / lib/panel/una-vez.ts) y los
// topes de cada acción. Pedido N y N+1, dobles envíos simultáneos (Promise.all) y la marca que se suelta si falla.
// Nada sale de verdad: WhatsApp, Claude y el sitio son dobles.

vi.mock("next/navigation", () => import("../acciones/mocks/navegacion"));
vi.mock("next/cache", () => import("../acciones/mocks/cache"));
vi.mock("next/headers", () => import("../acciones/mocks/headers"));
vi.mock("next/server", () => import("../acciones/mocks/servidor-next"));
vi.mock("@/lib/panel/sesion", () => import("../acciones/mocks/sesion"));
vi.mock("@/lib/supabase/admin", () => import("../acciones/mocks/admin"));
vi.mock("@/lib/asistente/dependencias", () => ({
  dependenciasPara: vi.fn(() => ({ repo: { reclamarAlerta: async () => true }, whatsapp: {} })),
  dependencias: vi.fn(() => ({})),
  alertar: vi.fn(),
  esperarAlertas: async () => {},
  crearMedios: () => ({}),
}));
const envios = vi.hoisted(() => ({
  escribir: vi.fn(async (..._a: unknown[]) => ({ ok: true as boolean, aviso: undefined as string | undefined, motivo: "" })),
  adjuntos: vi.fn(async (..._a: unknown[]) => ({ ok: true as const, aviso: "Enviado." })),
  voz: vi.fn(async (..._a: unknown[]) => ({ ok: true as const, aviso: "Nota de voz enviada." })),
  ficha: vi.fn(async (..._a: unknown[]) => ({ tipo: "pdf" as const, url: "https://x/ficha.pdf", nombreArchivo: "Ficha.pdf", leyenda: "" })),
  patty: vi.fn(async (..._a: unknown[]) => ({ ok: true as const, texto: "Hola" })),
}));
vi.mock("@/lib/panel/acciones", () => ({
  MAX_NOTA_VOZ_BYTES: 4 * 1024 * 1024,
  escribirComoCorredor: (...a: unknown[]) => envios.escribir(...a),
  enviarAdjuntosComoCorredor: (...a: unknown[]) => envios.adjuntos(...a),
  enviarNotaDeVozComoCorredor: (...a: unknown[]) => envios.voz(...a),
}));
vi.mock("@/lib/fichas/comando", () => ({ fichaDePropiedad: (...a: unknown[]) => envios.ficha(...a) }));
vi.mock("@/lib/panel/patty-preguntar", () => ({ preguntarComoCorredor: (...a: unknown[]) => envios.patty(...a) }));
vi.mock("@/lib/encuentra24/extension", async (orig) => ({
  ...(await orig<typeof import("@/lib/encuentra24/extension")>()),
  autenticar: async (_a: unknown, cabecera: string | null) => (cabecera === `Bearer ${"a".repeat(64)}` ? ID.deluxe : null),
}));

const { hayTurnoPorMinuto } = await import("@/lib/panel/turno-ia");
const { reclamarEnvio, claveEnvio } = await import("@/lib/panel/una-vez");
const propuestas = await import("@/app/panel/propuestas-acciones");
const adjuntos = await import("@/app/panel/conversaciones/[id]/adjuntos-acciones");
const herramientas = await import("@/app/panel/patty-herramientas-acciones");
const extServidor = await import("@/lib/encuentra24/extension-servidor");
const rutaPatty = await import("@/app/api/extension/patty/route");
const { leerAnuncio } = await import("@/lib/encuentra24/anuncio");

const ENVIO = "6f1c2a8e-3b4d-4e5f-8a9b-0c1d2e3f4a5b";
const OTRO_ENVIO = "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const codigo = (i: number) => `6f1c2a8e-3b4d-4e5f-8a9b-${String(i).padStart(12, "0")}`;
const aviso = (url: string) => new URL(url, "https://x").searchParams.get("aviso");
const T0 = new Date("2026-11-16T15:00:00Z");

/** reclamar_alerta con la semántica de Postgres (ventana de p_minutos sobre enviada_at y el reloj del sistema). */
function conAlertasConReloj(db: SupabaseFalso, reloj: () => number = () => Date.now()): SupabaseFalso {
  db.rpc = async (nombre, args) => {
    db.rpcs.push({ nombre, args });
    if (nombre !== "reclamar_alerta") return { data: db.respuestasRpc[nombre] ?? null, error: null };
    const { p_clave, p_minutos } = args as { p_clave: string; p_minutos: number };
    const alertas = (db.tablas.alertas ??= []);
    const ahora = reloj();
    const fila = alertas.find((a) => a.clave === p_clave);
    if (!fila) {
      alertas.push({ clave: p_clave, enviada_at: new Date(ahora).toISOString() });
      return { data: true, error: null };
    }
    if (new Date(String(fila.enviada_at)).getTime() < ahora - p_minutos * 60_000) {
      fila.enviada_at = new Date(ahora).toISOString();
      return { data: true, error: null };
    }
    return { data: false, error: null };
  };
  return db;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(T0);
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://portal.supabase.co";
  process.env.SUPABASE_URL = "https://portal.supabase.co";
  envios.escribir.mockImplementation(async () => ({ ok: true, aviso: undefined, motivo: "" }));
});
afterEach(() => vi.useRealTimers());

// ---------------------------------------------------------------------------------------------------------------
describe("hayTurnoPorMinuto (freno por minuto)", () => {
  beforeEach(() => {
    estado.admin = conAlertasConReloj(supabaseFalso({}));
  });

  it.each([3, 4, 6, 8])("con tope %i: los pedidos 1..N pasan y el N+1 se frena", async (n) => {
    const r: boolean[] = [];
    for (let i = 0; i < n + 1; i++) r.push(await hayTurnoPorMinuto(`qa_${n}`, ID.deluxe, n));
    expect(r.slice(0, n).every(Boolean)).toBe(true);
    expect(r[n]).toBe(false);
  });

  it("N+1 pedidos simultáneos (Promise.all): pasan exactamente N", async () => {
    const r = await Promise.all(Array.from({ length: 7 }, () => hayTurnoPorMinuto("qa_sim", ID.deluxe, 6)));
    expect(r.filter(Boolean)).toHaveLength(6);
  });

  it("el freno es por corredor: el de otro corredor no se gasta", async () => {
    for (let i = 0; i < 6; i++) await hayTurnoPorMinuto("qa_cor", ID.deluxe, 6);
    expect(await hayTurnoPorMinuto("qa_cor", ID.deluxe, 6)).toBe(false);
    expect(await hayTurnoPorMinuto("qa_cor", ID.otro, 6)).toBe(true);
  });

  it("pasado un minuto vuelven a pasar N", async () => {
    for (let i = 0; i < 4; i++) await hayTurnoPorMinuto("qa_min", ID.deluxe, 4);
    expect(await hayTurnoPorMinuto("qa_min", ID.deluxe, 4)).toBe(false);
    vi.setSystemTime(new Date(T0.getTime() + 61_000));
    const r = [];
    for (let i = 0; i < 5; i++) r.push(await hayTurnoPorMinuto("qa_min", ID.deluxe, 4));
    expect(r).toEqual([true, true, true, true, false]);
  });

  it("si la base falla, deja pasar (documentado: los topes de gasto siguen frenando) y no registra datos", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    estado.admin.rpc = async () => ({ data: null, error: { message: "boom" } }) as never;
    expect(await hayTurnoPorMinuto("qa_err", ID.deluxe, 3)).toBe(true);
    expect(err.mock.calls[0][0]).toMatch(/error_freno_qa_err/);
    err.mockRestore();
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe("reclamarEnvio (un toque, un envío)", () => {
  beforeEach(() => {
    estado.admin = conAlertasConReloj(supabaseFalso({}));
  });

  it("el mismo código dos veces a la vez: solo uno es el primero", async () => {
    const [a, b] = await Promise.all([
      reclamarEnvio(estado.admin as never, "qa", ID.deluxe, ENVIO, "x"),
      reclamarEnvio(estado.admin as never, "qa", ID.deluxe, ENVIO, "x"),
    ]);
    expect([a.primero, b.primero].sort()).toEqual([false, true]);
  });

  it("soltar libera la marca: el mismo formulario puede reintentar", async () => {
    const a = await reclamarEnvio(estado.admin as never, "qa", ID.deluxe, ENVIO, "x");
    await a.soltar();
    const b = await reclamarEnvio(estado.admin as never, "qa", ID.deluxe, ENVIO, "x");
    expect(b.primero).toBe(true);
  });

  it("otro pedido con el mismo código no se frena; sin código no frena nada", async () => {
    await reclamarEnvio(estado.admin as never, "qa", ID.deluxe, ENVIO, "x");
    expect((await reclamarEnvio(estado.admin as never, "qa", ID.deluxe, ENVIO, "y")).primero).toBe(true);
    expect((await reclamarEnvio(estado.admin as never, "qa", ID.deluxe, null, "x")).primero).toBe(true);
    expect((await reclamarEnvio(estado.admin as never, "qa", ID.deluxe, null, "x")).primero).toBe(true);
  });

  it("la clave no lleva el texto del pedido", () => {
    expect(claveEnvio("escribir", ID.deluxe, ENVIO, "Mi teléfono 8888-0001")).not.toMatch(/8888|tel/);
  });

  it("la marca vence a los 10 minutos", async () => {
    await reclamarEnvio(estado.admin as never, "qa", ID.deluxe, ENVIO, "x");
    vi.setSystemTime(new Date(T0.getTime() + 9 * 60_000));
    expect((await reclamarEnvio(estado.admin as never, "qa", ID.deluxe, ENVIO, "x")).primero).toBe(false);
    vi.setSystemTime(new Date(T0.getTime() + 21 * 60_000));
    expect((await reclamarEnvio(estado.admin as never, "qa", ID.deluxe, ENVIO, "x")).primero).toBe(true);
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe("Propuestas: Enviar (6 por minuto, un toque un envío)", () => {
  const corredor = { id: ID.deluxe, activo: true, zona_horaria: "America/Costa_Rica", whatsapp_phone_number_id: "PNID" };
  const casas = Array.from({ length: 8 }, (_, i) => `60000000-0000-4000-8000-${String(100 + i).padStart(12, "0")}`);
  const pedido = (casa: string, extra: Record<string, string> = {}) =>
    formulario({ contacto: ID.cliente, casa, texto: "Hola, mira esta casa.", volver: "/panel", envio: ENVIO, ...extra });

  beforeEach(() => {
    const filas = () => ({
      contactos: [{ id: ID.cliente, corredor_id: ID.deluxe, telefono: "+50688880001", es_corredor: false }],
      propiedades: casas.map((id, i) => ({ id, corredor_id: ID.deluxe, codigo: `DP-0${i}`, titulo: `Casa ${i}`, estado: "activa", fotos: [] })),
      conversaciones: [{ id: ID.conversacion, corredor_id: ID.deluxe, contacto_id: ID.cliente, estado: "abierta", ultimo_mensaje_cliente_at: "2026-11-16T10:00:00Z" }],
    });
    estado.sesion = { corredor, usuario: { id: ID.usuario, email: "p@ejemplo.com" }, supabase: supabaseFalso(filas()) };
    estado.admin = conAlertasConReloj(supabaseFalso({ ...filas(), actividades: [] }));
  });

  it("6 propuestas (casas distintas) salen y la 7.ª se frena con «Muchos envíos seguidos»", async () => {
    const avisos: (string | null)[] = [];
    for (let i = 0; i < 7; i++) avisos.push(aviso(await redirigeA(propuestas.enviarPropuesta(pedido(casas[i], { envio: codigo(i) })))));
    expect(envios.escribir).toHaveBeenCalledTimes(6);
    expect(avisos[6]).toBe("Muchos envíos seguidos. Espera un minuto.");
  });

  it("doble toque del mismo formulario: un solo envío", async () => {
    await Promise.all([redirigeA(propuestas.enviarPropuesta(pedido(casas[0]))), redirigeA(propuestas.enviarPropuesta(pedido(casas[0])))]);
    expect(envios.escribir).toHaveBeenCalledTimes(1);
  });

  it("si WhatsApp falla, se suelta la marca y el mismo formulario reintenta", async () => {
    envios.escribir.mockResolvedValueOnce({ ok: false, aviso: undefined, motivo: "WhatsApp no aceptó el mensaje." });
    expect(aviso(await redirigeA(propuestas.enviarPropuesta(pedido(casas[0]))))).toMatch(/no aceptó/);
    expect(aviso(await redirigeA(propuestas.enviarPropuesta(pedido(casas[0]))))).toBe("Enviado.");
    expect(envios.escribir).toHaveBeenCalledTimes(2);
    expect((estado.admin.tablas.alertas ?? []).filter((a) => String(a.clave).startsWith("envio:propuesta:"))).toHaveLength(1);
  });

  it("BUG: doble toque con el 6.º turno del minuto: el segundo toque responde «Muchos envíos seguidos» aunque el mensaje salió", async () => {
    for (let i = 0; i < 5; i++) await hayTurnoPorMinuto("turno_propuesta", ID.deluxe, 6);
    const [a, b] = await Promise.all([redirigeA(propuestas.enviarPropuesta(pedido(casas[0]))), redirigeA(propuestas.enviarPropuesta(pedido(casas[0])))]);
    expect(envios.escribir).toHaveBeenCalledTimes(1);
    // CLAUDE.md: un segundo toque del mismo formulario responde como hecho, no como error.
    expect([aviso(a), aviso(b)]).not.toContain("Muchos envíos seguidos. Espera un minuto.");
  });

  it("BUG: dos formularios (Inicio y Revisar) de la misma casa al mismo cliente a la vez le mandan la casa dos veces", async () => {
    await Promise.all([
      redirigeA(propuestas.enviarPropuesta(pedido(casas[0], { envio: ENVIO }))),
      redirigeA(propuestas.enviarPropuesta(pedido(casas[0], { envio: OTRO_ENVIO }))),
    ]);
    // "Ya le propusiste esta casa a este cliente" se comprueba con hayMarca (lectura no atómica) antes de enviar.
    expect(envios.escribir).toHaveBeenCalledTimes(1);
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe("Chat con un cliente: adjuntos y nota de voz (6 por minuto)", () => {
  const FOTO = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
  const camino = `${ID.deluxe}/chats/${ID.conversacion}/${FOTO}.jpg`;
  beforeEach(() => {
    const filas = () => ({ conversaciones: [{ id: ID.conversacion, corredor_id: ID.deluxe }] });
    estado.sesion = {
      corredor: { id: ID.deluxe, activo: true, whatsapp_phone_number_id: "PNID" },
      usuario: { id: ID.usuario, email: "p@ejemplo.com" },
      supabase: conAlertasReales(supabaseFalso(filas())),
    };
    estado.admin = conAlertasConReloj(supabaseFalso(filas()));
  });

  it("prepararAdjuntos: 6 pasan, la 7.ª se frena", async () => {
    const r = [];
    for (let i = 0; i < 7; i++) r.push((await adjuntos.prepararAdjuntos(ID.conversacion, [{ clase: "imagen", nombre: "a.jpg" }])).ok);
    expect(r).toEqual([true, true, true, true, true, true, false]);
  });

  it("enviarAdjuntos: doble toque simultáneo manda una vez; si falla, se suelta y reintenta", async () => {
    const p = { conversacion: ID.conversacion, caminos: [camino], texto: "", envio: ENVIO };
    const [a, b] = await Promise.all([adjuntos.enviarAdjuntos(p), adjuntos.enviarAdjuntos(p)]);
    expect(a.ok && b.ok).toBe(true);
    expect(envios.adjuntos).toHaveBeenCalledTimes(1);
    envios.adjuntos.mockResolvedValueOnce({ ok: false, motivo: "falló" } as never);
    const otro = { ...p, envio: OTRO_ENVIO };
    expect((await adjuntos.enviarAdjuntos(otro)).ok).toBe(false);
    expect((await adjuntos.enviarAdjuntos(otro)).ok).toBe(true);
    expect(envios.adjuntos).toHaveBeenCalledTimes(3);
  });

  it("BUG: enviarAdjuntos no tiene freno por minuto: los mismos archivos salen 10 veces seguidas al cliente", async () => {
    for (let i = 0; i < 10; i++) await adjuntos.enviarAdjuntos({ conversacion: ID.conversacion, caminos: [camino], texto: "", envio: codigo(i) });
    // CLAUDE.md (chat con un cliente): envío de fotos y PDF con "6 por minuto"; el freno solo está en prepararAdjuntos.
    expect(envios.adjuntos.mock.calls.length).toBeLessThanOrEqual(6);
  });

  const nota = (envio: string) => {
    const f = new FormData();
    f.set("conversacion", ID.conversacion);
    f.set("audio", new File([new Uint8Array([0x4f, 0x67, 0x67, 0x53, 1, 2, 3])], "n.ogg", { type: "audio/ogg" }));
    f.set("segundos", "3");
    f.set("envio", envio);
    return f;
  };

  it("nota de voz: doble toque simultáneo, una sola sale", async () => {
    const [a, b] = await Promise.all([adjuntos.enviarNotaDeVoz(nota(ENVIO)), adjuntos.enviarNotaDeVoz(nota(ENVIO))]);
    expect(a.ok && b.ok).toBe(true);
    expect(envios.voz).toHaveBeenCalledTimes(1);
  });

  it("BUG: nota de voz con doble toque en el 6.º turno del minuto: el segundo toque dice «Muchos envíos seguidos» aunque salió", async () => {
    for (let i = 0; i < 5; i++) await hayTurnoPorMinuto("chat_adjuntos", ID.deluxe, 6);
    const [a, b] = await Promise.all([adjuntos.enviarNotaDeVoz(nota(ENVIO)), adjuntos.enviarNotaDeVoz(nota(ENVIO))]);
    expect(envios.voz).toHaveBeenCalledTimes(1);
    expect([a, b].every((r) => r.ok)).toBe(true);
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe("Ficha PDF desde Patty (4 por minuto)", () => {
  beforeEach(() => {
    const filas = () => ({
      propiedades: [{ id: ID.casa, corredor_id: ID.deluxe, codigo: "P-001", titulo: "Casa", zona: "Escazú", estado: "activa", fotos: [] }],
    });
    estado.sesion = {
      corredor: { id: ID.deluxe, activo: true },
      usuario: { id: ID.usuario, email: "p@ejemplo.com" },
      supabase: conAlertasReales(supabaseFalso(filas())),
    };
    estado.admin = conAlertasConReloj(supabaseFalso(filas()));
  });

  it("4 fichas salen y la 5.ª se frena", async () => {
    const r = [];
    for (let i = 0; i < 5; i++) r.push((await herramientas.fichaDeCasaPatty(ID.casa)).ok);
    expect(r).toEqual([true, true, true, true, false]);
    expect(envios.ficha).toHaveBeenCalledTimes(4);
  });

  it("5 a la vez: solo 4 llegan a armar la ficha", async () => {
    const r = await Promise.all(Array.from({ length: 5 }, () => herramientas.fichaDeCasaPatty(ID.casa)));
    expect(r.filter((x) => x.ok)).toHaveLength(4);
    expect(envios.ficha).toHaveBeenCalledTimes(4);
  });

  it("con la casa de otro corredor no gasta turno", async () => {
    await herramientas.fichaDeCasaPatty(ID.casaAjena);
    expect(estado.admin.tablas.alertas ?? []).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe("Extensión: Patty (8 por minuto, 429) y Preparar un anuncio (4 por minuto)", () => {
  const corredor = { id: ID.deluxe, activo: true, nombre_asistente: "Patty" };
  beforeEach(() => {
    estado.admin = conAlertasConReloj(supabaseFalso({ corredores: [{ ...corredor }] }));
  });

  it("dependenciasPatty: 8 pasan, el 9.º no; dependenciasPreparar: 4 pasan, el 5.º no", async () => {
    const p = extServidor.dependenciasPatty(corredor as never);
    const r = [];
    for (let i = 0; i < 9; i++) r.push(await p.hayTurno());
    expect(r.filter(Boolean)).toHaveLength(8);
    expect(r[8]).toBe(false);
    const prep = extServidor.dependenciasPreparar(corredor as never);
    const q = [];
    for (let i = 0; i < 5; i++) q.push(await prep.hayTurno());
    expect(q).toEqual([true, true, true, true, false]);
  });

  it("POST /api/extension/patty: 8 respuestas y la 9.ª es 429 sin llamar a Patty", async () => {
    const pedir = () =>
      rutaPatty.POST(
        new Request("https://app/api/extension/patty", {
          method: "POST",
          headers: { authorization: `Bearer ${"a".repeat(64)}`, "content-type": "application/json" },
          body: JSON.stringify({ historial: [], mensaje: "¿Cómo va el mes?" }),
        }),
      );
    const estados = [];
    for (let i = 0; i < 9; i++) estados.push((await pedir()).status);
    expect(estados.slice(0, 8).every((s) => s === 200)).toBe(true);
    expect(estados[8]).toBe(429);
    expect(envios.patty).toHaveBeenCalledTimes(8);
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe("Extensión: Leer este anuncio (una lectura cada 10 s por corredor)", () => {
  const pagina = (n: number) => ({
    url: `https://www.encuentra24.com/costa-rica-es/casa/${30000000 + n}`,
    e24Id: String(30000000 + n),
    titulo: "Casa",
    texto: "",
    jsonld: [],
    enlaces: [`https://wa.me/50688880000?text=Hola%20ref.%20ABC${100 + n}`],
    fotos: [],
  });
  const corredor = { id: ID.deluxe, activo: true, zona_horaria: "America/Costa_Rica" };
  let db: SupabaseFalso;
  let relojDb = 0;
  const deps = (ms: number) => ({
    db: db as never,
    repo: { presupuestoIA: async () => ({}), registrarUso: async () => {} } as never,
    cerebro: { fichaConversada: async () => ({}) } as never,
    ahora: () => new Date(ms),
  });
  // Inicio alineado con una ventana de 10 s.
  const BASE = Math.ceil(T0.getTime() / 10_000) * 10_000;

  beforeEach(() => {
    relojDb = BASE;
    db = conAlertasConReloj(
      supabaseFalso({
        anuncios_e24: Array.from({ length: 5 }, (_, n) => ({
          id: `an-${n}`,
          corredor_id: ID.deluxe,
          propiedad_id: null,
          referencia: `ABC${100 + n}`,
          titulo: `Anuncio ${n}`,
          publicado_en: null,
          vence_en: null,
          estado: "borrador",
        })),
      }),
      () => relojDb,
    );
    // reclamar_alerta con p_minutos 0 deja la marca `leer_anuncio:<corredor>` con la hora de la base.
  });

  it("dos lecturas seguidas: la segunda (5 s después) espera; a los 11 s pasa", async () => {
    const a = await leerAnuncio(deps(BASE + 1_000), corredor as never, pagina(0));
    expect(a.ok).toBe(true);
    relojDb = BASE + 6_000;
    const b = await leerAnuncio(deps(BASE + 6_000), corredor as never, pagina(1));
    expect(b).toMatchObject({ ok: false, motivo: "espera" });
    relojDb = BASE + 12_000;
    const c = await leerAnuncio(deps(BASE + 12_000), corredor as never, pagina(1));
    expect(c.ok).toBe(true);
  });

  it("dos lecturas simultáneas en la misma ventana: solo una pasa", async () => {
    relojDb = BASE + 3_000;
    const r = await Promise.all([
      leerAnuncio(deps(BASE + 3_000), corredor as never, pagina(0)),
      leerAnuncio(deps(BASE + 3_001), corredor as never, pagina(1)),
    ]);
    expect(r.filter((x) => x.ok)).toHaveLength(1);
  });

  it("BUG: dos lecturas simultáneas a los lados del borde de la ventana de 10 s pasan las dos (2 ms de diferencia)", async () => {
    relojDb = BASE + 10_000;
    const r = await Promise.all([
      leerAnuncio(deps(BASE + 9_999), corredor as never, pagina(0)),
      leerAnuncio(deps(BASE + 10_001), corredor as never, pagina(1)),
    ]);
    // CLAUDE.md: "una lectura cada 10 s por corredor". La ventana fija (floor(t/10s)) deja pasar dos a 2 ms.
    expect(r.filter((x) => x.ok)).toHaveLength(1);
  });
});
