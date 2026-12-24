import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ID, estado, formulario } from "./entorno";
import { NO_LO_ENCONTRE, clienteCrm, hacer, montarCrm, vueltaDe } from "./base-crm";

// El dinero de un cliente (la venta y la oferta) y su recordatorio, por la acción entera. La base en memoria rechaza lo que rechaza
// Postgres. Los casos salen del QA del panel: cierres que se volvían a fechar, montos ambiguos, fechas vacías y dobles toques.

vi.mock("next/navigation", () => import("./mocks/navegacion"));
vi.mock("next/cache", () => import("./mocks/cache"));
vi.mock("next/headers", () => import("./mocks/headers"));
vi.mock("@/lib/panel/sesion", () => import("./mocks/sesion"));
vi.mock("@/lib/supabase/admin", () => import("./mocks/admin"));

const acciones = await import("@/app/panel/clientes/acciones");
type Accion = (f: FormData) => Promise<unknown>;

const AHORA = "2026-12-23T18:00:00.000Z"; // miércoles 23 de diciembre, mediodía en Costa Rica
const OTRA_CASA = "60000000-0000-4000-8000-000000000003";
const SEGUNDA_CITA = "50000000-0000-4000-8000-000000000003";
const CERRO = {
  etapa: "cerrado",
  etapa_at: "2026-08-10T15:00:00+00:00",
  cierre_at: "2026-08-10T15:00:00+00:00",
  cierre_precio: 372_000,
  cierre_comision: 18_600,
  cierre_moneda: "USD",
  cierre_propiedad_id: ID.casa,
};

const montar = (cliente: Record<string, unknown> = {}, casa: Record<string, unknown> = {}) =>
  montarCrm({
    contactos: [clienteCrm(cliente), clienteCrm({ ...CERRO, id: ID.clienteAjeno, corredor_id: ID.otro, nombre: "Otra", telefono: "+50688000002", seguimiento_fecha: "2026-12-24" })],
    propiedades: [
      { id: ID.casa, corredor_id: ID.deluxe, codigo: "DLX-001", titulo: "Casa en Escazú", precio: 385_000, moneda: "USD", operacion: "venta", estado: "activa", ...casa },
      { id: OTRA_CASA, corredor_id: ID.deluxe, codigo: "DLX-002", titulo: "Apartamento en Lindora", precio: 2_800, moneda: "USD", operacion: "alquiler", estado: "activa" },
      { id: ID.casaAjena, corredor_id: ID.otro, codigo: "OT-1", titulo: "Ajena", precio: 9_000_000, moneda: "USD", operacion: "venta", estado: "activa" },
    ],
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
  vi.restoreAllMocks();
});

const con = (accion: Accion) => (campos: Record<string, string> = {}) => hacer(accion(formulario({ cliente: ID.cliente, ...campos })));
const deshacer = (r: Awaited<ReturnType<typeof hacer>>) => hacer(acciones.deshacerCambio(vueltaDe(r)));
/** Contra otro corredor ninguna acción escribe ni dice nada de ese cliente. */
const conAjenoNoHaceNada = async (accion: Accion, campos: Record<string, string>) => {
  const m = montar();
  const antes = structuredClone(m.tablas);
  expect(await con(accion)({ cliente: ID.clienteAjeno, seguro: "si", ...campos })).toEqual(NO_LO_ENCONTRE);
  expect(m.escrituras()).toEqual([]);
  expect(m.tablas).toEqual(antes);
};

describe("cerrarVenta: la etapa y el dinero en un solo paso", () => {
  const cerrar = con(acciones.cerrarVenta);
  const visita = { corredor_id: ID.deluxe, contacto_id: ID.cliente, fin: "2026-12-26T17:00:00+00:00", propiedades: { titulo: "Casa en Escazú" } };

  it("guarda con la casa que le interesa, estima la comisión y quita el recordatorio; Deshacer lo devuelve todo", async () => {
    const m = montar({ etapa: "negociando", propiedad_interes_id: ID.casa, seguimiento_fecha: "2026-12-24", seguimiento_nota: "Llamarla por la oferta" });
    const antes = { ...m.cliente() };
    const r = await cerrar({ precio: "372.000", moneda: "USD", comision: "" });
    expect(r).toMatchObject({ ok: true, aviso: "Felicidades: quedó en $372.000 y tu comisión es de $18.600. Quité su recordatorio." });
    expect(m.cliente()).toMatchObject({ ...CERRO, etapa_at: AHORA, cierre_at: AHORA, seguimiento_fecha: null, seguimiento_nota: null });
    expect(m.historia()).toEqual(["Cerró Casa en Escazú en $372.000 · comisión $18.600"]);

    expect(await deshacer(r)).toEqual({ ok: true, aviso: "Listo, quedó como estaba." });
    expect({ ...m.cliente(), updated_at: null }).toEqual({ ...antes, updated_at: null });
    expect(m.historia()).toEqual([]);
  });

  it("marca la casa y cancela solo las visitas que vienen a esa casa; avisa de las demás, y Deshacer repone todo", async () => {
    const m = montar({ etapa: "negociando" });
    m.tablas.citas!.push(
      { ...visita, id: ID.cita, propiedad_id: ID.casa, inicio: "2026-12-26T16:00:00+00:00", estado: "confirmada" },
      { ...visita, id: SEGUNDA_CITA, propiedad_id: OTRA_CASA, inicio: "2026-12-28T16:00:00+00:00", estado: "agendada" },
      { ...visita, id: "50000000-0000-4000-8000-000000000004", propiedad_id: ID.casa, inicio: "2026-12-20T16:00:00+00:00", estado: "agendada" },
      { ...visita, id: ID.citaAjena, corredor_id: ID.otro, contacto_id: ID.clienteAjeno, propiedad_id: ID.casa, inicio: "2026-12-26T16:00:00+00:00", estado: "agendada" },
    );
    const estados = () => [m.tablas.propiedades![0]!.estado, ...m.tablas.citas!.map((c) => c.estado)];
    const r = await cerrar({ casa: ID.casa, precio: "372000", moneda: "USD", casa_cerrada: "si", cancelar_visitas: "si" });
    expect(r).toMatchObject({
      ok: true,
      aviso:
        "Felicidades: quedó en $372.000 y tu comisión es de $18.600. La casa quedó como vendida. Cancelé su visita del sábado 26 de diciembre: no le escribí. Todavía tiene una visita el lunes 28 de diciembre.",
    });
    expect(estados()).toEqual(["vendida", "cancelada", "agendada", "agendada", "agendada"]);
    expect(m.historia()).toHaveLength(2);
    await deshacer(r);
    expect(estados()).toEqual(["activa", "confirmada", "agendada", "agendada", "agendada"]);
    expect(m.historia()).toEqual([]);
  });

  it("un alquiler queda como alquilado y la comisión es un mes de renta", async () => {
    const m = montar({ etapa: "visita" });
    expect(await cerrar({ casa: OTRA_CASA, precio: "2.700", moneda: "USD", casa_cerrada: "si" })).toMatchObject({
      ok: true,
      aviso: "Felicidades: quedó en $2.700 al mes y tu comisión es de $2.700. La casa quedó como alquilada.",
    });
    expect(m.historia()).toEqual(["Alquiló Apartamento en Lindora en $2.700 al mes · comisión $2.700"]);
  });

  it("si la casa no se pudo marcar, la venta queda guardada y se dice", async () => {
    const m = montar();
    vi.spyOn(console, "error").mockImplementation(() => {});
    estado.sesion!.supabase.errorEn.propiedades = { code: "XX000" };
    expect(await cerrar({ casa: ID.casa, precio: "372000", moneda: "USD", casa_cerrada: "si" })).toMatchObject({
      ok: true,
      aviso: expect.stringMatching(/ No pude marcar la casa como vendida: cámbiala en Mis casas\.$/),
    });
    expect(m.cliente()).toMatchObject({ etapa: "cerrado", cierre_precio: 372_000 });
  });

  it("puede dejar el recordatorio que tenía o poner uno para pedirle que lo recomiende", async () => {
    const conRecordatorio = { seguimiento_fecha: "2026-12-24", seguimiento_nota: "Llevarle las llaves" };
    let m = montar(conRecordatorio);
    await cerrar({ precio: "372000", moneda: "USD", dejar_recordatorio: "si" });
    expect(m.cliente()).toMatchObject({ etapa: "cerrado", ...conRecordatorio });
    m = montar(conRecordatorio);
    expect(await cerrar({ precio: "372000", moneda: "USD", seguimiento_dias: "30" })).toMatchObject({ aviso: expect.stringMatching(/ El viernes 22 de enero de 2027 te recuerdo pedirle que te recomiende\.$/) });
    expect(m.cliente()).toMatchObject({ seguimiento_fecha: "2027-01-22", seguimiento_nota: "Pedirle que te recomiende" });
  });

  it("un monto raro no es un error: se pregunta una vez, con todo lo raro junto, y con el sí se guarda", async () => {
    const m = montar();
    const r = await cerrar({ casa: ID.casa, precio: "3.720.000", moneda: "USD", comision: "15 %" });
    expect(r).toEqual({
      ok: false,
      error: "Entendí $3.720.000: 9,7 veces lo que pide la casa ($385.000). Revisa que no sobre un cero. Tu comisión quedaría en $558.000, el 15\u00a0% del precio.",
      seguir: "Sí, guardarlo así",
    });
    expect(m.escrituras()).toEqual([]);
    expect(await cerrar({ casa: ID.casa, precio: "3.720.000", moneda: "USD", comision: "15 %", seguro: "si" })).toMatchObject({ ok: true });
    expect(m.cliente()).toMatchObject({ cierre_precio: 3_720_000, cierre_comision: 558_000 });
  });

  it("en otra moneda que la de la casa se pregunta con los dos montos; corregir después la comisión no lo vuelve a preguntar", async () => {
    const m = montar();
    const escrito = { casa: ID.casa, precio: "190.000.000", moneda: "CRC" };
    expect(await cerrar(escrito)).toEqual({ ok: false, error: "La casa pide $385.000 y esto va en colones: ₡190.000.000.", seguir: "Sí, guardarlo así" });
    expect(m.escrituras()).toEqual([]);
    expect(await cerrar({ ...escrito, seguro: "si" })).toMatchObject({ ok: true });
    expect(await cerrar({ ...escrito, comision: "4 %" })).toMatchObject({ ok: true });
    expect(m.cliente()).toMatchObject({ cierre_precio: 190_000_000, cierre_moneda: "CRC", cierre_comision: 7_600_000 });
  });

  it("una casa que ya está en el cierre de otro cliente se pregunta: se contaría dos veces; corregirla después no lo vuelve a preguntar", async () => {
    const m = montar({}, { estado: "vendida" });
    m.tablas.contactos!.push(clienteCrm({ ...CERRO, id: "20000000-0000-4000-8000-0000000000c1", nombre: "Carlos Umaña", telefono: "+50688000020" }));
    const escrito = { casa: ID.casa, precio: "380.000", moneda: "USD" };
    const pregunta = "«Casa en Escazú» ya está en el cierre de Carlos Umaña, el lunes 10 de agosto por $372.000. Si guardas este también, se cuentan los dos.";
    expect(await cerrar(escrito)).toEqual({ ok: false, error: pregunta, seguir: "Sí, guardarlo así" });
    // Todo lo raro, en una sola pregunta.
    expect(await cerrar({ ...escrito, precio: "190.000.000", moneda: "CRC" })).toMatchObject({ error: `La casa pide $385.000 y esto va en colones: ₡190.000.000. ${pregunta}` });
    expect(m.escrituras()).toEqual([]);
    expect(await cerrar({ ...escrito, seguro: "si" })).toMatchObject({ ok: true });
    expect(await cerrar({ ...escrito, comision: "4 %" })).toMatchObject({ ok: true });
    expect(m.cliente()).toMatchObject({ cierre_propiedad_id: ID.casa, cierre_precio: 380_000, cierre_comision: 15_200 });
  });

  it("sin precio con qué comparar, una venta a la que le faltan ceros se pregunta", async () => {
    const m = montar({ busca: { operacion: "venta" } });
    expect(await cerrar({ precio: "3.720", moneda: "USD" })).toEqual({ ok: false, error: "Entendí $3.720. Revisa que no le falten ceros.", seguir: "Sí, guardarlo así" });
    expect(await con(acciones.guardarOportunidad)({ oferta: "3.720", oferta_moneda: "USD" })).toMatchObject({ ok: false, error: "Entendí $3.720. Revisa que no le falten ceros." });
    expect(m.escrituras()).toEqual([]);
    expect(await cerrar({ precio: "3.720", moneda: "USD", seguro: "si" })).toMatchObject({ ok: true });
  });

  it("lo que está mal se dice en su campo y no se guarda nada", async () => {
    const m = montar();
    const base = { casa: ID.casa, precio: "372000", moneda: "USD" };
    for (const [campos, campo, motivo] of [
      [{ precio: "" }, "precio", /^Escribe el precio final/],
      [{ precio: "1,180" }, "precio", /«1,180» puede ser 1,18 o 1\.180/],
      [{ precio: "1,5" }, "precio", /Entendí \$1,50 y la casa está en \$385\.000,00/],
      [{ precio: "372 mil" }, "precio", /así: 372\.000/],
      [{ precio: "-3" }, "precio", /No entendí/],
      [{ comision: "150000000" }, "comision", /no puede ser mayor que el precio/],
      [{ comision: "150" }, "comision", /Entendí una comisión de \$150,00/],
      [{ fecha: "2026-12-24" }, "fecha", /todavía no llega/],
      [{ fecha: "2025-12-22" }, "fecha", /más de un año/],
      [{ fecha: "2026-02-31" }, "fecha", /^Elige el día/],
      [{ casa: "60000000-0000-4000-8000-00000000ffff" }, "casa", /^No encontré esa casa/],
      [{ seguimiento_nota: "a".repeat(501) }, "seguimiento_nota", /hasta 500/],
    ] as const) {
      expect(await cerrar({ ...base, ...campos }), JSON.stringify(campos)).toMatchObject({ ok: false, campo, error: expect.stringMatching(motivo) });
    }
    expect(m.escrituras()).toEqual([]);
  });

  it("la casa de otro corredor no entra: ni el enlace ni su precio de lista (antes se guardaba sin casa y no se decía)", async () => {
    const m = montar({ busca: { operacion: "venta" } });
    const r = await cerrar({ casa: ID.casaAjena, precio: "300000", moneda: "USD", casa_cerrada: "si", seguro: "si" });
    expect(r).toEqual({ ok: false, error: "No encontré esa casa. Elígela otra vez.", campo: "casa" });
    expect(m.escrituras()).toEqual([]);
    expect(m.tablas.propiedades![2]!.estado).toBe("activa");
  });

  it("se puede cerrar con la fecha de otro día: cuenta en ese mes y la Historia lo dice", async () => {
    const m = montar({ propiedad_interes_id: ID.casa });
    await cerrar({ precio: "372000", moneda: "USD", fecha: "2026-11-30" });
    expect(m.cliente()).toMatchObject({ cierre_at: "2026-11-30T18:00:00.000Z", etapa_at: "2026-11-30T18:00:00.000Z" });
    expect(m.historia()[0]).toMatch(/ · el lunes 30 de noviembre$/);
  });

  it("«Cambiar el cierre» corrige las cifras sin volver a fecharlo; guardarlo igual no escribe nada", async () => {
    const m = montar({ ...CERRO, seguimiento_fecha: "2027-01-10", seguimiento_nota: "Saludarla" });
    const r = await cerrar({ precio: "370.000", moneda: "USD", comision: "5" });
    expect(r).toMatchObject({ ok: true, aviso: "Listo, corregido: quedó en $370.000 y tu comisión es de $18.500." });
    expect(m.cliente()).toMatchObject({ cierre_precio: 370_000, cierre_comision: 18_500, cierre_at: CERRO.cierre_at, etapa_at: CERRO.etapa_at, cierre_propiedad_id: ID.casa, seguimiento_fecha: "2027-01-10" });
    expect(m.historia()).toEqual(["Cierre corregido: Cerró Casa en Escazú en $370.000 · comisión $18.500 (5 %)"]);
    const escritas = m.escrituras().length;
    expect(await cerrar({ precio: "370.000", moneda: "USD", comision: "5" })).toEqual({ ok: true, aviso: "Listo, el cierre ya estaba así." });
    expect(m.escrituras()).toHaveLength(escritas);
    await deshacer(r);
    expect(m.cliente()).toMatchObject(CERRO);
  });

  it("marcar vendida la casa de un cierre ya anotado dice solo eso, no toca el cierre, y Deshacer la vuelve a ofrecer", async () => {
    const m = montar(CERRO);
    const antes = { ...m.cliente() };
    const r = await cerrar({ casa: ID.casa, precio: "372000", moneda: "USD", comision: "$18600", casa_cerrada: "si" });
    expect(r).toMatchObject({ ok: true, aviso: "Listo. La casa quedó como vendida." });
    expect([m.tablas.propiedades![0]!.estado, m.historia()]).toEqual(["vendida", []]);
    expect({ ...m.cliente(), updated_at: null }).toEqual({ ...antes, updated_at: null });
    await deshacer(r);
    expect(m.tablas.propiedades![0]!.estado).toBe("activa");
  });

  it("al corregir, la comisión vacía se queda si no cambió el precio y se recalcula si cambió la moneda o la renta", async () => {
    let m = montar({ ...CERRO, cierre_comision: 14_500 });
    await cerrar({ precio: "372000", moneda: "USD", comision: "", fecha: "2026-08-11" });
    expect(m.cliente()).toMatchObject({ cierre_comision: 14_500, cierre_at: "2026-08-11T18:00:00.000Z" });
    await cerrar({ precio: "190000000", moneda: "CRC", comision: "", seguro: "si" });
    expect(m.cliente()).toMatchObject({ cierre_moneda: "CRC", cierre_comision: 9_500_000 });
    m = montar({ ...CERRO, cierre_propiedad_id: OTRA_CASA, cierre_precio: 2_800, cierre_comision: 2_800 });
    await cerrar({ precio: "2600", moneda: "USD", comision: "" });
    expect(m.cliente()).toMatchObject({ cierre_precio: 2_600, cierre_comision: 2_600 });
  });

  it("si la venta era de otra casa que ya estaba vendida, lo dice: no la vuelve a ofrecer sola", async () => {
    const m = montar(CERRO, { estado: "vendida" });
    expect(await cerrar({ casa: "", precio: "372000", moneda: "USD" })).toMatchObject({
      ok: true,
      aviso: expect.stringContaining("«Casa en Escazú» sigue como vendida: si vuelve a estar en oferta, cámbiala en Mis casas."),
    });
    expect(m.cliente().cierre_propiedad_id).toBeNull();
    expect(m.tablas.propiedades![0]!.estado).toBe("vendida");
  });

  it("reabrir y volver a cerrar es una venta nueva, con la fecha de hoy", async () => {
    const m = montar(CERRO);
    await hacer(acciones.cambiarEtapa(formulario({ cliente: ID.cliente, etapa: "negociando", seguro: "si" })));
    expect(await cerrar({ precio: "380000", moneda: "USD" })).toMatchObject({ ok: true, aviso: expect.stringMatching(/^Felicidades/) });
    expect(m.cliente()).toMatchObject({ cierre_precio: 380_000, cierre_at: AHORA });
    expect(m.historia().at(-1)).not.toMatch(/corregido/);
  });

  it("ponerle el precio días después a quien ya estaba en Cerró no le cambia la fecha", async () => {
    const m = montar({ ...CERRO, cierre_precio: null, cierre_comision: null, cierre_propiedad_id: null });
    expect(await cerrar({ casa: ID.casa, precio: "372000", moneda: "USD" })).toMatchObject({ ok: true, aviso: expect.stringMatching(/^Felicidades/) });
    expect(m.cliente()).toMatchObject(CERRO);
  });

  it("al ponerle el precio a quien ya estaba en Cerró también se quita su recordatorio, si no pidió dejarlo", async () => {
    const sinPrecio = { ...CERRO, cierre_precio: null, cierre_comision: null, seguimiento_fecha: "2026-12-30", seguimiento_nota: "Llevarle las llaves" };
    const precio = { precio: "372000", moneda: "USD" };
    let m = montar(sinPrecio);
    expect(await cerrar(precio)).toMatchObject({ ok: true, aviso: "Felicidades: quedó en $372.000 y tu comisión es de $18.600. Quité su recordatorio." });
    expect(m.cliente()).toMatchObject({ cierre_precio: 372_000, seguimiento_fecha: null, seguimiento_nota: null });
    m = montar(sinPrecio);
    await cerrar({ ...precio, dejar_recordatorio: "si" });
    expect(m.cliente()).toMatchObject({ cierre_precio: 372_000, seguimiento_fecha: "2026-12-30", seguimiento_nota: "Llevarle las llaves" });
  });

  it("en un alquiler, una comisión dudosa no se guarda sola: «50» se aclara y el 1 % se confirma", async () => {
    const m = montar();
    const renta = { casa: OTRA_CASA, precio: "2.800", moneda: "USD" };
    expect(await cerrar({ ...renta, comision: "50" })).toMatchObject({ ok: false, campo: "comision", error: expect.stringMatching(/«50» puede ser \$50 o el 50/) });
    expect(await cerrar({ ...renta, comision: "1" })).toEqual({ ok: false, error: "Tu comisión quedaría en $28, el 1\u00a0% de un mes de renta.", seguir: "Sí, guardarlo así" });
    expect(m.escrituras()).toEqual([]);
    expect(await cerrar({ ...renta, comision: "50 %" })).toMatchObject({ ok: true, aviso: "Felicidades: quedó en $2.800 al mes y tu comisión es de $1.400." });
  });

  it("cerró con una casa que no es suya y no ha dicho si compra o alquila: es lo que se ofrece de la que le interesaba", async () => {
    const m = montar({ busca: {}, propiedad_interes_id: OTRA_CASA });
    const r = await cerrar({ casa: "", precio: "800", moneda: "USD", comision: "" });
    expect(r).toMatchObject({ ok: true, aviso: "Felicidades: quedó en $800 al mes y tu comisión es de $800." });
    expect(m.cliente()).toMatchObject({ cierre_precio: 800, cierre_comision: 800, cierre_propiedad_id: null });
    expect(await hacer(acciones.cambiarEtapa(formulario({ cliente: ID.cliente, etapa: "visita" })))).toMatchObject({ ok: false, error: "Se anula el alquiler de $800 al mes y su comisión de $800." });
  });

  it("si la base no guarda, no marca la casa ni cancela visitas ni anota", async () => {
    const m = montar();
    vi.spyOn(console, "error").mockImplementation(() => {});
    estado.admin.errorEn.contactos = { code: "XX000" };
    expect(await cerrar({ casa: ID.casa, precio: "372000", moneda: "USD", casa_cerrada: "si", cancelar_visitas: "si" })).toEqual({ ok: false, error: "No se pudo guardar. Vuelve a intentarlo." });
    expect(m.escrituras()).toEqual([]);
  });

  it("con un cliente de otro corredor no hace nada", () => conAjenoNoHaceNada(acciones.cerrarVenta, { precio: "1000000", moneda: "USD", casa_cerrada: "si", cancelar_visitas: "si" }));
});

describe("la casa que le interesa y su oferta", () => {
  const oferta = con(acciones.guardarOportunidad);

  it("sin escribir cuánto no dice «ya estaba así»: lo gris del campo es lo que piden, no lo que ofreció", async () => {
    const m = montar();
    const sinYConCasa: Record<string, string>[] = [{}, { casa: OTRA_CASA }];
    for (const x of sinYConCasa) expect(await oferta({ ...x, oferta: " ", oferta_moneda: "USD" })).toEqual({ ok: false, error: "Escribe cuánto ofreció.", campo: "oferta" });
    expect(m.escrituras()).toEqual([]);
  });
  const OFRECIO = { etapa: "negociando", oferta_monto: 360_000, oferta_moneda: "USD", propiedad_interes_id: ID.casa };

  it("una oferta creíble se guarda, lo pasa a Negociando y se puede deshacer", async () => {
    const m = montar();
    const antes = { ...m.cliente() };
    const r = await oferta({ casa: OTRA_CASA, oferta: "2.500", oferta_moneda: "USD" });
    expect(r).toMatchObject({ ok: true, aviso: "Listo, le interesa «Apartamento en Lindora». Anoté su oferta de $2.500 al mes. Pasó a Negociando." });
    expect(m.cliente()).toMatchObject({ etapa: "negociando", etapa_at: AHORA, oferta_monto: 2_500, propiedad_interes_id: OTRA_CASA });
    // El texto de la oferta lo lee la ficha de la casa para saber por cuál fue.
    expect(m.historia()).toEqual(["Oferta de $2.500 por Apartamento en Lindora", "Pasó a Negociando"]);
    await deshacer(r);
    expect({ ...m.cliente(), updated_at: null }).toEqual({ ...antes, updated_at: null });
  });

  it("lo que no se entiende o no se cree no toca la que había y se dice en su campo", async () => {
    const m = montar(OFRECIO);
    for (const [escrita, motivo] of [
      ["1,180", /«1,180» puede ser 1,18 o 1\.180/],
      ["500", /Entendí \$500,00 y la casa está en \$385\.000,00/],
      ["-5", /^Revisa la oferta/],
      ["abc", /^Revisa la oferta/],
      ["12 millones", /así: 12\.000\.000/],
      ["0", /mayor que cero/],
    ] as const) {
      expect(await oferta({ casa: ID.casa, oferta: escrita, oferta_moneda: "USD" }), escrita).toMatchObject({ ok: false, campo: "oferta", error: expect.stringMatching(motivo) });
    }
    expect(m.escrituras()).toEqual([]);
  });

  it("más de tres veces la lista se pregunta, y con el sí se guarda", async () => {
    const m = montar(OFRECIO);
    const escrita = { casa: ID.casa, oferta: "3600000", oferta_moneda: "USD" };
    expect(await oferta(escrita)).toMatchObject({ ok: false, seguir: "Sí, guardarlo así", error: expect.stringMatching(/9,4 veces lo que pide la casa/) });
    expect(m.escrituras()).toEqual([]);
    expect(await oferta({ ...escrita, seguro: "si" })).toMatchObject({ ok: true });
    expect(m.cliente().oferta_monto).toBe(3_600_000);
  });

  it("en otra moneda que la de la casa se pregunta con los dos montos, y con el sí se guarda", async () => {
    const m = montar();
    const escrita = { casa: ID.casa, oferta: "190.000.000", oferta_moneda: "CRC" };
    expect(await oferta(escrita)).toMatchObject({ ok: false, seguir: "Sí, guardarlo así", error: "La casa pide $385.000 y esto va en colones: ₡190.000.000." });
    expect(m.escrituras()).toEqual([]);
    expect(await oferta({ ...escrita, seguro: "si" })).toMatchObject({ ok: true });
    expect(m.cliente()).toMatchObject({ oferta_monto: 190_000_000, oferta_moneda: "CRC" });
  });

  it("vacía, a propósito, la quita; sin el campo no la toca; igual no escribe", async () => {
    const m = montar(OFRECIO);
    expect(await oferta({ oferta: "360.000", oferta_moneda: "USD" })).toEqual({ ok: true, aviso: "Listo, ya estaba así." });
    expect(m.escrituras()).toEqual([]);
    expect(await oferta({ casa: OTRA_CASA })).toMatchObject({
      ok: true,
      aviso: "Listo, le interesa «Apartamento en Lindora». Su oferta de $360.000 sigue anotada: cámbiala si era por otra casa.",
    });
    expect(m.cliente()).toMatchObject({ ...OFRECIO, propiedad_interes_id: OTRA_CASA });
    expect(await oferta({ oferta: "" })).toMatchObject({ ok: true, aviso: "Quité su oferta de $360.000." });
    expect(m.cliente()).toMatchObject({ oferta_monto: null, propiedad_interes_id: OTRA_CASA, etapa: "negociando" });
    expect(m.historia()).toEqual(["Se quitó su oferta de $360.000"]);
  });

  it("cambiarle la casa a quien se regresó de etapa no lo vuelve a pasar a Negociando", async () => {
    const m = montar({ ...OFRECIO, etapa: "visita" });
    await oferta({ casa: "", oferta: "360000", oferta_moneda: "USD" });
    expect(m.cliente()).toMatchObject({ etapa: "visita", propiedad_interes_id: null });
  });

  it("marcarInteres cambia solo la casa, aunque llegue una oferta", async () => {
    const m = montar();
    const interes = con(acciones.marcarInteres);
    const r = await interes({ casa: ID.casa, oferta: "1" });
    expect(r).toMatchObject({ ok: true, aviso: "Listo, le interesa «Casa en Escazú».", deshacer: { cliente: ID.cliente } });
    expect(m.cliente()).toMatchObject({ propiedad_interes_id: ID.casa, oferta_monto: null, etapa: "interesado" });
    expect(await interes({ casa: "" })).toMatchObject({ ok: true, aviso: "Listo, quité la casa que le interesaba." });
    expect(await interes()).toMatchObject({ ok: false, campo: "casa" });
  });

  it("la casa de otro corredor no se guarda", async () => {
    const m = montar();
    for (const accion of [oferta, con(acciones.marcarInteres)]) expect(await accion({ casa: ID.casaAjena })).toMatchObject({ ok: false, campo: "casa" });
    expect(m.escrituras()).toEqual([]);
  });

  it("con un cliente de otro corredor no hace nada", async () => {
    await conAjenoNoHaceNada(acciones.guardarOportunidad, { oferta: "500000", oferta_moneda: "USD" });
    await conAjenoNoHaceNada(acciones.marcarInteres, { casa: ID.casa });
  });
});

describe("el recordatorio", () => {
  const poner = con(acciones.guardarSeguimiento);
  const YA_TENIA = { seguimiento_fecha: "2026-12-26", seguimiento_nota: "Llamarla" };

  it("un botón de días cuenta desde hoy en la zona del corredor (de noche, mañana es el 24) y se puede deshacer", async () => {
    vi.setSystemTime(new Date("2026-12-24T04:30:00Z")); // miércoles 23, 10:30 p. m. en Costa Rica
    const m = montar(YA_TENIA);
    const r = await poner({ nota: "Llamarla temprano", dias: "1", fecha: "2026-12-26" });
    expect(r).toMatchObject({ ok: true, aviso: "Te lo recuerdo mañana, jueves 24 de diciembre." });
    expect(m.cliente()).toMatchObject({ seguimiento_fecha: "2026-12-24", seguimiento_nota: "Llamarla temprano" });
    await deshacer(r);
    expect(m.cliente()).toMatchObject(YA_TENIA);
  });

  it("si no es de este año, el aviso dice el año", async () => {
    montar();
    expect(await poner({ nota: "Saludarlo", fecha: "2027-01-15" })).toMatchObject({ aviso: "Te lo recuerdo el viernes 15 de enero de 2027." });
  });

  it("sin día, con uno que no existe o uno que ya pasó no toca nada y lo dice en la fecha", async () => {
    const m = montar(YA_TENIA);
    for (const fecha of ["", "2026-02-31"]) expect(await poner({ nota: "x", fecha }), fecha).toEqual({ ok: false, error: "Elige el día del recordatorio.", campo: "fecha" });
    expect(await poner({ nota: "x", fecha: "2026-12-22" })).toMatchObject({ ok: false, campo: "fecha", error: expect.stringMatching(/ya pasó/) });
    expect(m.escrituras()).toEqual([]);
  });

  it("a más de un año pregunta (2062 por 2026 no volvía a salir nunca)", async () => {
    const m = montar();
    expect(await poner({ nota: "x", fecha: "2062-12-26" })).toMatchObject({ ok: false, seguir: "Sí, ese día", error: expect.stringMatching(/más de un año.*2062/) });
    expect(m.escrituras()).toEqual([]);
    expect(await poner({ nota: "x", fecha: "2062-12-26", seguro: "si" })).toMatchObject({ ok: true });
  });

  it("cambiar solo la nota deja el día, también si ya venció; sin el campo se queda la nota", async () => {
    const m = montar({ seguimiento_fecha: "2026-12-20", seguimiento_nota: "Llamarla" });
    await poner({ nota: "Llamarla para la segunda visita", fecha: "2026-12-20" });
    expect(m.cliente()).toMatchObject({ seguimiento_fecha: "2026-12-20", seguimiento_nota: "Llamarla para la segunda visita" });
    await poner({ dias: "3" });
    expect(m.cliente()).toMatchObject({ seguimiento_fecha: "2026-12-26", seguimiento_nota: "Llamarla para la segunda visita" });
    expect(await poner({ nota: "a".repeat(501), dias: "1" })).toMatchObject({ ok: false, campo: "nota", error: expect.stringMatching(/hasta 500/) });
  });

  it("quitarlo no deja un «Hecho» en la Historia", async () => {
    const m = montar(YA_TENIA);
    expect(await poner({ quitar: "si" })).toMatchObject({ ok: true, aviso: "Listo, quité su recordatorio.", deshacer: { cliente: ID.cliente } });
    expect(m.cliente()).toMatchObject({ seguimiento_fecha: null, seguimiento_nota: null });
    expect(m.historia()).toEqual([]);
  });

  describe("«Ya lo hice»", () => {
    const cumplir = con(acciones.cumplirSeguimiento);

    it("queda en la Historia y se quita; Deshacer lo devuelve", async () => {
      const m = montar(YA_TENIA);
      const r = await cumplir();
      expect(r).toMatchObject({ ok: true, aviso: "Hecho. Quedó en su Historia." });
      expect(m.cliente()).toMatchObject({ seguimiento_fecha: null, seguimiento_nota: null });
      expect(m.historia()).toEqual(["Hecho: Llamarla"]);
      await deshacer(r);
      expect(m.cliente()).toMatchObject(YA_TENIA);
      expect(m.historia()).toEqual([]);
    });

    it("pone el siguiente, y un doble toque no lo da por hecho", async () => {
      const m = montar(YA_TENIA);
      expect(await cumplir({ siguiente: "7" })).toMatchObject({ ok: true, aviso: "Hecho. El próximo, el miércoles 30 de diciembre." });
      expect(await cumplir({ siguiente: "7" })).toMatchObject({ ok: true });
      expect(m.cliente()).toMatchObject({ seguimiento_fecha: "2026-12-30", seguimiento_nota: "Llamarla" });
      expect(m.historia()).toEqual(["Hecho: Llamarla"]);
      vi.setSystemTime(new Date("2026-12-23T18:05:00Z"));
      await cumplir({ siguiente: "1", nota: "Mandarle el contrato" });
      expect(m.cliente()).toMatchObject({ seguimiento_fecha: "2026-12-24", seguimiento_nota: "Mandarle el contrato" });
    });

    it("si no quedó en la Historia, el recordatorio sigue ahí", async () => {
      const m = montar(YA_TENIA);
      vi.spyOn(console, "error").mockImplementation(() => {});
      estado.admin.errorEn.actividades = { code: "XX000" };
      expect(await cumplir()).toMatchObject({ ok: false });
      expect(m.cliente()).toMatchObject(YA_TENIA);
    });

    it("sin recordatorio no anota nada", async () => {
      const m = montar();
      expect(await cumplir()).toEqual({ ok: true, aviso: "Listo, ya no tenía recordatorio." });
      expect(m.escrituras()).toEqual([]);
    });
  });

  it("posponer cuenta desde hoy, como dice el botón, esté por llegar o vencido", async () => {
    const despues = con(acciones.posponerSeguimiento);
    let m = montar(YA_TENIA);
    expect(await despues({ dias: "1" })).toMatchObject({ ok: true, aviso: "Te lo recuerdo mañana, jueves 24 de diciembre.", deshacer: { cliente: ID.cliente } });
    expect(m.cliente()).toMatchObject({ seguimiento_fecha: "2026-12-24", seguimiento_nota: "Llamarla" });
    m = montar({ ...YA_TENIA, seguimiento_fecha: "2026-12-10" });
    await despues({ dias: "1" });
    expect(m.cliente().seguimiento_fecha).toBe("2026-12-24");
    expect(await despues({ dias: "400" })).toMatchObject({ ok: false, campo: "dias" });
    montar();
    expect(await despues({ dias: "1" })).toMatchObject({ ok: false, error: expect.stringMatching(/^Ya no tiene recordatorio/) });
  });

  it("con un cliente de otro corredor no hace nada", async () => {
    await conAjenoNoHaceNada(acciones.guardarSeguimiento, { nota: "x", fecha: "2026-12-26" });
    await conAjenoNoHaceNada(acciones.guardarSeguimiento, { quitar: "si" });
    await conAjenoNoHaceNada(acciones.cumplirSeguimiento, { siguiente: "1" });
    await conAjenoNoHaceNada(acciones.posponerSeguimiento, { dias: "1" });
  });
});
