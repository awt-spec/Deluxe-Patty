import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ID, estado, formulario } from "./entorno";
import { clienteCrm, corredorCrm, hacer, montarCrm } from "./base-crm";

// Mover a un cliente de etapa (ficha y tablero) y volver atrás. La base en memoria rechaza lo que rechaza Postgres.

vi.mock("next/navigation", () => import("./mocks/navegacion"));
vi.mock("next/cache", () => import("./mocks/cache"));
vi.mock("next/headers", () => import("./mocks/headers"));
vi.mock("@/lib/panel/sesion", () => import("./mocks/sesion"));
vi.mock("@/lib/supabase/admin", () => import("./mocks/admin"));

const acciones = await import("@/app/panel/clientes/acciones");

const AHORA = "2026-12-23T18:00:00.000Z"; // miércoles 23 de diciembre, mediodía en Costa Rica
const CERRO = {
  etapa: "cerrado",
  etapa_at: "2026-08-10T15:00:00+00:00",
  cierre_at: "2026-08-10T15:00:00+00:00",
  cierre_precio: 372_000,
  cierre_comision: 18_600,
  cierre_moneda: "USD",
  cierre_propiedad_id: ID.casa,
};
const casas = () => [{ id: ID.casa, corredor_id: ID.deluxe, codigo: "DLX-001", titulo: "Casa en Escazú", precio: 385_000, moneda: "USD", operacion: "venta", estado: "vendida" }];
const montar = (cliente: Record<string, unknown> = {}) =>
  montarCrm({
    contactos: [clienteCrm(cliente), clienteCrm({ ...CERRO, id: ID.clienteAjeno, corredor_id: ID.otro, nombre: "Otra", telefono: "+50688000002" })],
    propiedades: casas(),
    actividades: [],
    citas: [],
  });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(AHORA));
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "clave de mentira para la prueba");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const cambiar = (campos: Record<string, string>) => hacer(acciones.cambiarEtapa(formulario({ cliente: ID.cliente, ...campos })));
/** Toca "Deshacer" en el aviso que acaba de salir. */
const deshacer = (r: Awaited<ReturnType<typeof hacer>>, cambios: Record<string, string> = {}) => {
  if (!("ok" in r) || !r.ok || !r.deshacer) throw new Error(`no ofreció deshacer: ${JSON.stringify(r)}`);
  return hacer(acciones.deshacerCambio(formulario({ ...r.deshacer, ...cambios })));
};

describe("entrar a Cerró sin precio («Lo anoto después»)", () => {
  it("se guarda: antes mandaba la moneda vacía y la base rechazaba todo el cambio", async () => {
    const m = montar({ etapa: "negociando", seguimiento_fecha: "2026-12-24", seguimiento_nota: "Llamarla" });
    const r = await cambiar({ etapa: "cerrado" });
    expect(r).toMatchObject({ ok: true, aviso: "Laura Méndez pasó a Cerró. Falta anotar el precio y tu comisión. Quité su recordatorio." });
    expect(m.cliente()).toMatchObject({ etapa: "cerrado", etapa_at: AHORA, cierre_at: AHORA, cierre_moneda: "USD", cierre_precio: null, seguimiento_fecha: null, seguimiento_nota: null });
    expect(m.historia()).toEqual(["Pasó a Cerró"]);
  });

  it("si la base no guarda, lo dice y no anota nada en la Historia", async () => {
    const m = montar();
    estado.sesion!.supabase.errorEn.contactos = estado.admin.errorEn.contactos = { code: "XX000" };
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await cambiar({ etapa: "visita" })).toEqual({ ok: false, error: "No se pudo guardar. Vuelve a intentarlo." });
    expect(m.cliente().etapa).toBe("interesado");
    expect(m.historia()).toEqual([]);
    expect(error.mock.calls.join()).toContain("XX000");
    expect(error.mock.calls.join()).not.toMatch(/Laura|8800/);
    error.mockRestore();
  });
});

describe("salir de Cerró", () => {
  it("con la venta anotada pregunta antes, con los montos, y no toca nada", async () => {
    const m = montar(CERRO);
    expect(await cambiar({ etapa: "negociando" })).toEqual({ ok: false, error: "Se anula la venta de $372.000 y su comisión de $18.600.", seguir: "Sí, anularla" });
    expect(await hacer(acciones.cambiarEtapa(formulario({ cliente: ID.cliente, etapa: "perdido" })))).toMatchObject({ ok: false, seguir: "Sí, anularla" });
    expect(m.escrituras()).toEqual([]);
  });

  it("un alquiler se dice como alquiler, en su moneda", async () => {
    const m = montar({ ...CERRO, cierre_propiedad_id: null, busca: { operacion: "alquiler" }, cierre_precio: 1_500_000, cierre_comision: 1_500_000, cierre_moneda: "CRC" });
    expect(await cambiar({ etapa: "visita" })).toEqual({
      ok: false,
      error: "Se anula el alquiler de ₡1.500.000 al mes y su comisión de ₡1.500.000.",
      seguir: "Sí, anularlo",
    });
    expect(m.escrituras()).toEqual([]);
  });

  it("sin precio ni comisión no hay nada que perder: no pregunta", async () => {
    montar({ ...CERRO, cierre_precio: null, cierre_comision: null, cierre_propiedad_id: null });
    expect(await cambiar({ etapa: "negociando" })).toMatchObject({ ok: true, aviso: "Laura Méndez pasó a Negociando." });
  });

  it("con el sí se anula, y Deshacer devuelve la venta entera con su fecha", async () => {
    const m = montar({ ...CERRO, seguimiento_fecha: "2026-12-30", seguimiento_nota: "Pedirle una recomendación" });
    const antes = { ...m.cliente() };
    const r = await cambiar({ etapa: "perdido", motivo: "Ya no está buscando", seguro: "si" });
    expect(m.cliente()).toMatchObject({ etapa: "perdido", motivo_perdida: "Ya no está buscando", cierre_precio: null, cierre_comision: null, cierre_at: null, cierre_propiedad_id: null, seguimiento_fecha: null });
    expect(m.historia()).toEqual(["Cierre anulado: era $372.000 · comisión $18.600", "Pasó a Perdido: Ya no está buscando"]);

    expect(await deshacer(r)).toEqual({ ok: true, aviso: "Listo, quedó como estaba." });
    expect({ ...m.cliente(), updated_at: null }).toEqual({ ...antes, updated_at: null });
    expect(m.historia()).toEqual([]);
  });

  it("se lleva el recordatorio que puso el cierre para pedirle que lo recomiende: ya no compró nada", async () => {
    const recomendar = { seguimiento_fecha: "2027-01-22", seguimiento_nota: "Pedirle que te recomiende" };
    const m = montar({ ...CERRO, ...recomendar });
    const r = await cambiar({ etapa: "negociando", seguro: "si" });
    expect(r).toMatchObject({ ok: true, aviso: expect.stringMatching(/^Laura Méndez pasó a Negociando\. Quité su recordatorio\. «Casa en Escazú» sigue como vendida/) });
    expect(m.cliente()).toMatchObject({ etapa: "negociando", seguimiento_fecha: null, seguimiento_nota: null });
    await deshacer(r);
    expect(m.cliente()).toMatchObject({ ...CERRO, ...recomendar });
  });

  it("el recordatorio que puso el corredor se queda", async () => {
    const suyo = { seguimiento_fecha: "2026-12-30", seguimiento_nota: "Llamarla por el crédito" };
    const m = montar({ ...CERRO, ...suyo });
    expect(await cambiar({ etapa: "negociando", seguro: "si" })).toMatchObject({ aviso: expect.not.stringMatching(/recordatorio/) });
    expect(m.cliente()).toMatchObject({ etapa: "negociando", ...suyo });
  });
});

describe("Deshacer", () => {
  it("dos toques dejan lo mismo", async () => {
    const m = montar();
    const r = await cambiar({ etapa: "visita" });
    await deshacer(r);
    expect(await deshacer(r)).toMatchObject({ ok: true });
    expect(m.cliente()).toMatchObject({ etapa: "interesado", etapa_at: "2026-12-01T15:00:00+00:00", ultima_actividad_at: "2026-12-10T15:00:00+00:00" });
  });

  it("si alguien lo cambió después, no le pasa por encima", async () => {
    const m = montar();
    const r = await cambiar({ etapa: "visita" });
    m.cliente().etapa = "negociando";
    expect(await deshacer(r)).toMatchObject({ ok: false, error: expect.stringMatching(/cambió después/) });
    expect(m.cliente().etapa).toBe("negociando");
    expect(m.historia()).toEqual(["Pasó a Visita"]);
  });

  it("lo que pasó después en la Historia se queda, y con ello su «último movimiento»", async () => {
    const m = montar();
    const r = await cambiar({ etapa: "visita" });
    await hacer(acciones.anotarActividad(formulario({ cliente: ID.cliente, tipo: "llamada", texto: "Quedó de avisar" })));
    const movimiento = m.cliente().ultima_actividad_at;
    await deshacer(r);
    expect(m.cliente()).toMatchObject({ etapa: "interesado", ultima_actividad_at: movimiento });
    expect(m.historia()).toEqual(["Quedó de avisar"]);
  });

  it("una venta inventada desde el navegador no entra", async () => {
    const m = montar();
    const r = await cambiar({ etapa: "cerrado" });
    if (!("ok" in r) || !r.ok) throw new Error("no cambió");
    const [cuerpo, firma] = r.deshacer!.vuelta!.split(".") as [string, string];
    const falsa = JSON.parse(Buffer.from(cuerpo, "base64url").toString("utf8"));
    Object.assign(falsa.antes, { etapa: "cerrado", cierre_precio: 9_000_000, cierre_comision: 900_000 });
    const cambiada = `${Buffer.from(JSON.stringify(falsa)).toString("base64url")}.${firma}`;
    for (const vuelta of [cambiada, cuerpo, `${cuerpo}.`, ".", "", "x.y"]) {
      expect(await deshacer(r, { vuelta })).toMatchObject({ ok: false, error: expect.stringMatching(/^Ya no se puede deshacer/) });
    }
    expect(m.cliente()).toMatchObject({ etapa: "cerrado", cierre_precio: null });
  });

  it("el de un cliente no sirve para otro, ni el de un corredor para otro, ni una hora después", async () => {
    const m = montar();
    const otro = "20000000-0000-4000-8000-000000000003";
    m.tablas.contactos!.push(clienteCrm({ id: otro, telefono: "+50688000003" }));
    const r = await cambiar({ etapa: "visita" });
    const movido = structuredClone(m.tablas.contactos);
    const no = { ok: false, error: expect.stringMatching(/^Ya no se puede deshacer/) };
    expect(await deshacer(r, { cliente: otro })).toMatchObject(no);
    expect(await deshacer(r, { cliente: ID.clienteAjeno })).toMatchObject({ ok: false });
    estado.sesion!.corredor = { ...corredorCrm, id: ID.otro };
    expect(await deshacer(r)).toMatchObject({ ok: false });
    estado.sesion!.corredor = corredorCrm;
    vi.setSystemTime(new Date("2026-12-23T19:00:01.000Z"));
    expect(await deshacer(r)).toMatchObject(no);
    expect(m.tablas.contactos).toEqual(movido);
  });

  it("sin la clave del servidor no se ofrece deshacer (y lo guardado queda)", async () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    const m = montar();
    expect(await cambiar({ etapa: "visita" })).toEqual({ ok: true, aviso: "Laura Méndez pasó a Visita." });
    expect(m.cliente().etapa).toBe("visita");
  });
});

describe("las demás etapas", () => {
  it("tocar la etapa en la que ya está no escribe nada", async () => {
    const m = montar();
    expect(await cambiar({ etapa: "interesado" })).toEqual({ ok: true, aviso: "Laura Méndez ya está en Interesado." });
    expect(m.escrituras()).toEqual([]);
  });

  it("Perdido guarda el motivo (el de un botón o uno propio), pide uno si falta y lo cambia después", async () => {
    const m = montar({ seguimiento_fecha: "2026-12-24", seguimiento_nota: "Llamarla" });
    expect(await cambiar({ etapa: "perdido" })).toMatchObject({ ok: true, aviso: "Laura Méndez pasó a Perdido. Quité su recordatorio. ¿Por qué se perdió? Anótalo: así sabes qué mejorar." });
    expect(await cambiar({ etapa: "perdido", motivo: "Se fue a vivir a España" })).toMatchObject({ ok: true, aviso: "Listo, anoté por qué se perdió." });
    expect(m.cliente()).toMatchObject({ etapa: "perdido", motivo_perdida: "Se fue a vivir a España", seguimiento_fecha: null });
    expect(m.historia()).toEqual(["Pasó a Perdido", "Se perdió: Se fue a vivir a España"]);
    expect(await cambiar({ etapa: "perdido", motivo: "a".repeat(201) })).toMatchObject({ ok: false, campo: "motivo", error: expect.stringMatching(/hasta 200/) });
    expect(await cambiar({ etapa: "interesado" })).toMatchObject({ ok: true });
    expect(m.cliente().motivo_perdida).toBeNull();
  });

  it("al perderlo con cancelar_visitas=si se cancelan las que venían (y vuelven con Deshacer); la que ya pasó no", async () => {
    const m = montar({ etapa: "visita" });
    const cita = { corredor_id: ID.deluxe, contacto_id: ID.cliente, propiedad_id: ID.casa, fin: "2026-12-26T17:00:00+00:00" };
    m.tablas.citas!.push(
      { ...cita, id: ID.cita, inicio: "2026-12-26T16:00:00+00:00", estado: "confirmada" },
      { ...cita, id: "50000000-0000-4000-8000-000000000003", inicio: "2026-12-20T16:00:00+00:00", estado: "agendada" },
      { ...cita, id: ID.citaAjena, corredor_id: ID.otro, contacto_id: ID.clienteAjeno, inicio: "2026-12-26T16:00:00+00:00", estado: "agendada" },
    );
    const estados = () => m.tablas.citas!.map((c) => c.estado);
    const r = await cambiar({ etapa: "perdido", motivo: "Ya no contesta", cancelar_visitas: "si" });
    expect(r).toMatchObject({ ok: true, aviso: "Laura Méndez pasó a Perdido. Cancelé su visita del sábado 26 de diciembre: no le escribí." });
    expect(estados()).toEqual(["cancelada", "agendada", "agendada"]);
    await deshacer(r);
    expect(estados()).toEqual(["confirmada", "agendada", "agendada"]);
  });

  it("una etapa que no existe o un cliente que no está no hacen nada", async () => {
    const m = montar();
    expect(await cambiar({ etapa: "ganado" })).toMatchObject({ ok: false, campo: "etapa" });
    expect(await cambiar({ cliente: "20000000-0000-4000-8000-00000000ffff", etapa: "visita" })).toMatchObject({ ok: false, error: expect.stringMatching(/^No encontré ese cliente/) });
    expect(await cambiar({ cliente: "x' or 1=1", etapa: "visita" })).toMatchObject({ ok: false });
    expect(m.escrituras()).toEqual([]);
  });

  it("con `id` en vez de `cliente` (pantallas viejas) y desde el tablero es lo mismo, sin nombre también", async () => {
    const m = montar({ nombre: null });
    expect(await hacer(acciones.cambiarEtapa(formulario({ id: ID.cliente, etapa: "visita" })))).toMatchObject({ ok: true, aviso: "Pasó a Visita." });
    expect(await hacer(acciones.cambiarEtapa(formulario({ cliente: ID.cliente, etapa: "negociando" })))).toMatchObject({ ok: true, aviso: "Pasó a Negociando.", deshacer: { cliente: ID.cliente } });
    expect(m.historia()).toEqual(["Pasó a Visita", "Pasó a Negociando"]);
  });

  it("el tablero también puede contestar que sí", async () => {
    const m = montar(CERRO);
    expect(await hacer(acciones.cambiarEtapa(formulario({ cliente: ID.cliente, etapa: "visita", seguro: "si" })))).toMatchObject({ ok: true });
    expect(m.cliente()).toMatchObject({ etapa: "visita", cierre_precio: null });
  });

  it("con un cliente de otro corredor no hace nada", async () => {
    const m = montar();
    const no = { ok: false, error: expect.stringMatching(/^No encontré ese cliente/) };
    expect(await cambiar({ cliente: ID.clienteAjeno, etapa: "visita", seguro: "si" })).toMatchObject(no);
    expect(await hacer(acciones.cambiarEtapa(formulario({ cliente: ID.clienteAjeno, etapa: "visita", seguro: "si" })))).toMatchObject(no);
    expect(m.escrituras()).toEqual([]);
    expect(m.cliente(ID.clienteAjeno)).toMatchObject(CERRO);
  });
});
