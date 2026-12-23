import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CasaPropuesta } from "@/lib/crm/propuestas";
import type { Corredor } from "@/lib/datos/tipos";
import { leerAgenda } from "@/lib/panel/agenda-datos";
import { CASA_ESCAZU, CASA_RIO_ORO, agendaDePrueba, corredor as patricia, local, type BaseAgenda } from "./base-agenda";
import { ID } from "./entorno";

// Con qué se llega a una visita: lo último que escribió el cliente y otra casa por si esta no le gusta. Es lunes 16 de noviembre de
// 2026, 9:00 a. m. en Costa Rica.

vi.mock("@/lib/supabase/admin", () => import("./mocks/admin"));
const { elegirPlanB, leerPreparacion } = await import("@/lib/panel/preparar-visita");

const casa = (id: string, extra: Partial<CasaPropuesta> = {}): CasaPropuesta => ({
  id,
  codigo: id.toUpperCase(),
  titulo: `Casa ${id}`,
  tipo: "casa",
  operacion: "venta",
  precio: 300_000,
  moneda: "USD",
  zona: "Escazú",
  canton: "Escazú",
  habitaciones: 3,
  banos: 2,
  estado: "activa",
  created_at: "2026-10-01T12:00:00Z",
  foto: null,
  ...extra,
});
const enEscazu = { id: "la-de-hoy", zona: "Escazú", canton: "Escazú" };
const elegir = (casas: CasaPropuesta[], extra: Partial<Parameters<typeof elegirPlanB>[0]> = {}) =>
  elegirPlanB({ busca: { operacion: "venta", habitaciones: 3 }, visitada: enEscazu, yaVistas: [], casas, ...extra });

describe("elegirPlanB", () => {
  it("primero las que quedan a mano, aunque otra más lejos calce mejor, y dice cuánto se tarda", () => {
    const busca = { operacion: "venta" as const, presupuesto_max: 320_000 };
    const plan = elegir([casa("jaco", { zona: "Jacó", canton: "Garabito" }), casa("cerca", { zona: "Santa Ana", canton: "Santa Ana", precio: 340_000 })], { busca });
    expect(plan).toMatchObject({ id: "cerca", minutos: expect.any(Number), zona: "Santa Ana" });
    expect(plan!.minutos).toBeLessThanOrEqual(20);
  });
  it("entre las cercanas, la que más calza; empatadas, la más reciente", () => {
    const busca = { operacion: "venta" as const, presupuesto_max: 300_000 };
    expect(elegir([casa("pasada", { precio: 320_000 }), casa("justa", { precio: 290_000 })], { busca })!.id).toBe("justa");
    expect(elegir([casa("vieja"), casa("nueva", { created_at: "2026-11-10T12:00:00Z" })])!.id).toBe("nueva");
  });
  it("nunca la misma de la visita, una que ya conoce, una que no se ofrece ni una que no le sirve", () => {
    expect(elegir([casa("la-de-hoy"), casa("vista"), casa("vendida", { estado: "vendida" }), casa("chica", { habitaciones: 2 }), casa("alquiler", { operacion: "alquiler" })], { yaVistas: ["vista"] })).toBeNull();
    expect(elegir([casa("x")], { busca: {} })).toBeNull();
  });
  it("sin casa en la visita cuenta solo qué tanto calza, y no inventa el camino", () => {
    const busca = { operacion: "venta" as const, presupuesto_max: 300_000 };
    const plan = elegir([casa("lejos", { zona: "Jacó", canton: "Garabito", precio: 290_000 }), casa("cara", { precio: 325_000 })], { busca, visitada: null });
    expect(plan).toMatchObject({ id: "lejos", minutos: null });
    expect(elegir([casa("sin-zona", { zona: null, canton: null })])).toMatchObject({ zona: null, minutos: null });
  });
});

describe("leerPreparacion", () => {
  const corredor = patricia as unknown as Corredor;
  const AHORA = new Date(local("2026-11-16T09:00"));
  const MARTA = "20000000-0000-4000-8000-000000000004";
  const CHAT = "50000000-0000-4000-8000-0000000000aa";
  const deluxe = { corredor_id: ID.deluxe };
  let db: BaseAgenda;

  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://proyecto.supabase.co");
    db = agendaDePrueba();
    // Marta va mañana a Río Oro y busca casa para comprar; la de Escazú le sirve.
    Object.assign(db.de("contactos", MARTA)!, { busca: { operacion: "venta" } });
    for (const id of [CASA_ESCAZU, CASA_RIO_ORO]) Object.assign(db.de("propiedades", id)!, { tipo: "casa", operacion: "venta", precio: 300_000, moneda: "USD", fotos: [], created_at: local("2026-11-01T08:00") });
    db.agregar("conversaciones", { id: CHAT, ...deluxe, contacto_id: MARTA, updated_at: local("2026-11-15T08:00") });
  });
  afterEach(() => {
    expect(db.sinCorredor).toEqual([]);
    vi.unstubAllEnvs();
  });

  const preparar = async (ahora = AHORA) => {
    const { visitas } = await leerAgenda(db.sesion as never, corredor, "2026-11-17", "2026-11-17");
    return leerPreparacion(db.sesion as never, corredor, visitas[0]!, ahora);
  };
  const mensaje = (id: string, cuando: string, contenido: string, extra: Record<string, unknown> = {}) => ({
    id,
    ...deluxe,
    conversacion_id: CHAT,
    direccion: "entrante",
    autor: "cliente",
    tipo: "texto",
    contenido,
    created_at: local(cuando),
    ...extra,
  });

  it("trae lo último que escribió el cliente, no lo que se le contestó, en una línea", async () => {
    db.agregar(
      "mensajes",
      mensaje("m1", "2026-11-14T08:00", "Hola"),
      mensaje("m2", "2026-11-15T08:00", "¿Tiene *cochera*\npara dos carros?"),
      mensaje("m3", "2026-11-15T08:01", "Sí, techada", { direccion: "saliente", autor: "asistente" }),
      mensaje("m4", "2026-11-16T08:00", "De otro chat", { conversacion_id: ID.conversacion }),
    );
    expect((await preparar()).ultimo).toEqual({ texto: "¿Tiene cochera para dos carros?", cuando: "2026-11-15T14:00:00+00:00" });
  });
  it("sin mensajes no hay último", async () => {
    expect((await preparar()).ultimo).toBeNull();
  });

  it("el plan B sale de sus casas activas, con la foto lista para dibujar", async () => {
    const foto = `https://proyecto.supabase.co/storage/v1/object/public/fotos/${ID.deluxe}/casa/1.jpg`;
    Object.assign(db.de("propiedades", CASA_ESCAZU)!, { fotos: [{ url: foto }, { url: foto.replace("1.jpg", "2.jpg") }] });
    expect((await preparar()).planB).toMatchObject({ id: CASA_ESCAZU, codigo: "DP-1", foto, operacion: "venta", precio: 300_000 });
    // Una foto de otra parte no se dibuja.
    Object.assign(db.de("propiedades", CASA_ESCAZU)!, { fotos: [{ url: "https://otra-parte.example/1.jpg" }] });
    expect((await preparar()).planB).toMatchObject({ id: CASA_ESCAZU, foto: null });
  });
  it("no propone la que ya vio ni la que se descartó para ella; la de una visita cancelada sí", async () => {
    const otra = { id: "40000000-0000-4000-8000-000000000201", ...deluxe, contacto_id: MARTA, propiedad_id: CASA_ESCAZU, inicio: local("2026-11-10T10:00"), fin: local("2026-11-10T11:00") };
    db.agregar("citas", { ...otra, estado: "cancelada" });
    expect((await preparar()).planB?.id).toBe(CASA_ESCAZU);
    Object.assign(db.de("citas", otra.id)!, { estado: "realizada" });
    expect((await preparar()).planB).toBeNull();
    Object.assign(db.de("citas", otra.id)!, { estado: "cancelada" });
    db.agregar("alertas", { clave: `propuesta_no:${ID.deluxe}:${ID.cliente}:${CASA_ESCAZU}` });
    expect((await preparar()).planB?.id).toBe(CASA_ESCAZU);
    db.agregar("alertas", { clave: `propuesta_no:${ID.deluxe}:${MARTA}:${CASA_ESCAZU}` });
    expect((await preparar()).planB).toBeNull();
  });
  it("nada de otro corredor: ni su casa ni sus mensajes", async () => {
    Object.assign(db.de("propiedades", CASA_ESCAZU)!, { estado: "vendida" });
    Object.assign(db.de("propiedades", ID.casaAjena)!, { tipo: "casa", operacion: "venta", precio: 300_000, moneda: "USD", fotos: [], created_at: local("2026-11-01T08:00") });
    db.agregar("mensajes", mensaje("ajeno", "2026-11-15T08:00", "Hola", { corredor_id: ID.otro }));
    expect(await preparar()).toEqual({ ultimo: null, planB: null });
  });
  it("no busca plan B si la visita ya pasó o si no se sabe qué busca", async () => {
    expect((await preparar(new Date(local("2026-11-17T15:00")))).planB).toBeNull();
    // Mientras está en la visita es justo cuando hace falta.
    expect((await preparar(new Date(local("2026-11-17T14:30")))).planB?.id).toBe(CASA_ESCAZU);
    Object.assign(db.de("contactos", MARTA)!, { busca: {} });
    expect((await preparar()).planB).toBeNull();
  });
  it("si la base falla lo dice, en vez de decir que no hay nada", async () => {
    for (const tabla of ["mensajes", "propiedades", "alertas"]) {
      db.falla[`select ${tabla}`] = { code: "57014" };
      await expect(preparar(), tabla).rejects.toThrow();
    }
  });
});
