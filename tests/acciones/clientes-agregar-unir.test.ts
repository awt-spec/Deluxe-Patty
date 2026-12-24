import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ID, estado, formulario } from "./entorno";
import { clienteCrm, corredorCrm, hacer, montarCrm } from "./base-crm";

// Agregar a mano un cliente que no llegó por WhatsApp y unir dos que son la misma persona. La base en memoria une igual que
// `unir_contactos`: no copia la venta, el motivo ni la llegada, y por eso al unir se perdía lo ganado.

vi.mock("next/navigation", () => import("./mocks/navegacion"));
vi.mock("next/cache", () => import("./mocks/cache"));
vi.mock("next/headers", () => import("./mocks/headers"));
vi.mock("@/lib/panel/sesion", () => import("./mocks/sesion"));
vi.mock("@/lib/supabase/admin", () => import("./mocks/admin"));

const acciones = await import("@/app/panel/clientes/acciones");

const AHORA = "2026-12-23T18:00:00.000Z"; // miércoles 23 de diciembre, mediodía en Costa Rica
const OTRO_MIO = "40000000-0000-4000-8000-000000000009";

const montar = (otro: Record<string, unknown> | null = null, cliente: Record<string, unknown> = {}) =>
  montarCrm({
    contactos: [
      clienteCrm(cliente),
      clienteCrm({ id: ID.clienteAjeno, corredor_id: ID.otro, nombre: "Otra", telefono: "+50688000002" }),
      ...(otro ? [clienteCrm({ id: OTRO_MIO, telefono: "+50688000003", nombre: "Laura M.", ...otro })] : []),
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

describe("agregar un cliente a mano", () => {
  const agregar = (campos: Record<string, string>) => hacer(acciones.agregarCliente(formulario(campos)));
  const nuevos = (m: ReturnType<typeof montar>) => m.tablas.contactos!.slice(2);

  it("con el teléfono basta; lo demás va a su lugar y pasa a su ficha", async () => {
    const m = montar();
    expect(await agregar({ telefono: "8811-2233" })).toEqual({ ok: true, aviso: "Listo, agregué a +506 8811 2233.", ir: "/panel/clientes/nuevo-2" });
    const r = await agregar({
      telefono: "+1 305 555 0199",
      nombre: "Ana Solís",
      email: "Ana@Ejemplo.com",
      origen: "referido",
      notas: "Prima de Carlos",
      operacion: "venta",
      zona: "escazu",
      presupuesto: "450.000",
      moneda: "USD",
      cuartos: "3",
      seguimiento_dias: "1",
    });
    expect(r).toEqual({ ok: true, aviso: "Listo, agregué a Ana Solís. Te lo recuerdo mañana, jueves 24 de diciembre.", ir: "/panel/clientes/nuevo-3" });
    expect(nuevos(m)[1]).toMatchObject({
      corredor_id: ID.deluxe,
      telefono: "+13055550199",
      nombre: "Ana Solís",
      email: "ana@ejemplo.com",
      origen: "referido",
      notas: "Prima de Carlos",
      busca: { operacion: "venta", zonas: ["Escazú"], presupuesto_max: 450_000, moneda: "USD", habitaciones: 3 },
      seguimiento_fecha: "2026-12-24",
      etapa: "nuevo",
    });
  });

  it("los orígenes que admite la base; uno inventado queda como «otro»", async () => {
    const m = montar();
    const origenes = ["anuncio", "referido", "busqueda", "whatsapp", "otro", "correo", "marciano"];
    for (const [i, origen] of origenes.entries()) expect(await agregar({ telefono: `8811223${i}`, origen }), origen).toMatchObject({ ok: true });
    expect(nuevos(m).map((c) => c.origen)).toEqual([...origenes.slice(0, 6), "otro"]);
  });

  it("cada error en su campo, sin crear nada", async () => {
    const m = montar();
    const errores: [Record<string, string>, string, RegExp][] = [
      [{ telefono: "" }, "telefono", /^Escribe el teléfono/],
      [{ telefono: "123" }, "telefono", /con \+ y el código si es de otro país/],
      [{ telefono: "305 555 0199" }, "telefono", /así: \+1 305 555 0199/],
      [{ telefono: "88112233", email: "ana@" }, "email", /nombre@ejemplo\.com/],
      [{ telefono: "88112233", presupuesto: "1,180" }, "presupuesto", /1\.180/],
      [{ telefono: "88112233", notas: "a".repeat(4_001) }, "notas", /4\.000/],
    ];
    for (const [campos, campo, error] of errores) expect(await agregar(campos), JSON.stringify(campos).slice(0, 80)).toMatchObject({ ok: false, campo, error: expect.stringMatching(error) });
    expect(m.escrituras()).toEqual([]);
  });

  describe("si ya está", () => {
    it("dice quién es y abre su ficha; no le cambia nada", async () => {
      const m = montar();
      expect(await agregar({ telefono: "8800 0001", nombre: "Lau", presupuesto: "no sé" })).toEqual({
        ok: false,
        error: "Ya tienes a Laura Méndez con ese teléfono.",
        campo: "telefono",
        enlace: { href: `/panel/clientes/${ID.cliente}`, texto: "Abrir su ficha" },
      });
      expect(m.escrituras()).toEqual([]);
    });

    it("la nota que traía no se pierde: ofrece guardarla en su Historia (o en sus notas si es larga)", async () => {
      const m = montar(null, { notas: "Le gusta la luz" });
      const pedido = { telefono: "8800 0001", notas: "Ahora busca con patio" };
      expect(await agregar(pedido)).toMatchObject({ ok: false, seguir: "Guardar la nota en su Historia" });
      const con = { ...pedido, seguro: "si" };
      const r = await agregar(con);
      expect(r).toMatchObject({ ok: true, aviso: "Listo, guardé la nota en la Historia de Laura Méndez.", ir: `/panel/clientes/${ID.cliente}` });
      await agregar(con);
      expect(m.historia()).toEqual(["Ahora busca con patio"]);

      const larga = "Busca con patio. ".repeat(40).trim();
      expect(await agregar({ telefono: "8800 0001", notas: larga })).toMatchObject({ ok: false, seguir: "Sumar lo que escribiste a sus notas" });
      await agregar({ telefono: "8800 0001", notas: larga, seguro: "si" });
      expect(m.cliente().notas).toBe(`Le gusta la luz\n\n${larga}`);
      expect(m.tablas.contactos).toHaveLength(2);
    });

    it("su propio número no es un cliente", async () => {
      const m = montar(null, { es_corredor: true });
      expect(await agregar({ telefono: "8800 0001", notas: "x", seguro: "si" })).toEqual({ ok: false, error: "Ese es tu propio número: no hace falta agregarlo.", campo: "telefono" });
      expect(m.escrituras()).toEqual([]);
    });

    it("un doble toque no contesta que ya existe: lleva a la ficha que creó el primero", async () => {
      const m = montar();
      const pedido = { telefono: "8811 2233", nombre: "Ana Solís", notas: "Prima de Carlos" };
      const primero = await agregar(pedido);
      expect(await agregar(pedido)).toEqual(primero);
      expect(nuevos(m)).toHaveLength(1);
      expect(m.historia()).toEqual([]);
    });

    it("si entró por otro lado en ese mismo instante, dice quién es en vez de fallar", async () => {
      const m = montar();
      const from = estado.admin.from;
      estado.admin.from = (tabla) => {
        if (tabla === "contactos" && nuevos(m).length === 0) m.tablas.contactos!.push(clienteCrm({ id: OTRO_MIO, telefono: "+50688112233", nombre: "Ana (WhatsApp)", created_at: AHORA }));
        return from(tabla);
      };
      expect(await agregar({ telefono: "8811 2233", nombre: "Ana" })).toMatchObject({ ok: false, campo: "telefono", error: "Ya tienes a Ana (WhatsApp) con ese teléfono.", enlace: { href: `/panel/clientes/${OTRO_MIO}` } });
      expect(nuevos(m)).toHaveLength(1);
    });
  });

  it("el cliente de otro corredor con ese teléfono no cuenta ni se toca: cada uno tiene los suyos", async () => {
    const m = montar();
    const ajeno = { ...m.cliente(ID.clienteAjeno) };
    expect(await agregar({ telefono: "8800 0002", nombre: "Marta", corredor_id: ID.otro })).toMatchObject({ ok: true });
    expect(nuevos(m)).toEqual([expect.objectContaining({ corredor_id: ID.deluxe, nombre: "Marta" })]);
    expect(m.cliente(ID.clienteAjeno)).toEqual(ajeno);
  });

  it("si la base no guarda, lo dice y no pone sus datos en el registro", async () => {
    montar();
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    estado.admin.errorEn.contactos = { code: "XX000" };
    expect(await agregar({ telefono: "8811 2233", nombre: "Ana Solís" })).toEqual({ ok: false, error: "No se pudo guardar. Vuelve a intentarlo." });
    expect(error.mock.calls.join()).toContain("XX000");
    expect(error.mock.calls.join()).not.toMatch(/Ana|8811/);
  });
});

describe("unir dos que son la misma persona", () => {
  const unir = (campos: Record<string, string> = {}) => hacer(acciones.unirCliente(formulario({ cliente: ID.cliente, otro: OTRO_MIO, ...campos })));
  const si = { seguro: "si" };
  const VENTA = { etapa: "cerrado", etapa_at: "2026-08-10T15:00:00+00:00", cierre_at: "2026-08-10T15:00:00+00:00", cierre_precio: 372_000, cierre_comision: 18_600, cierre_moneda: "USD", cierre_propiedad_id: ID.casa };

  it("pregunta antes, porque no se puede deshacer, y no toca nada", async () => {
    const m = montar({});
    expect(await unir()).toEqual({
      ok: false,
      error: "Todo queda en la ficha de Laura Méndez (+506 8800 0001): los chats, las visitas y la Historia de los dos. La otra ficha se borra y no se puede deshacer.",
      seguir: "Sí, unirlos",
    });
    expect(m.escrituras()).toEqual([]);
    expect(estado.admin.rpcs).toEqual([]);
  });

  it("la venta del que se une no se borra: queda con su precio, su comisión, su fecha y su casa (y sin recordatorio)", async () => {
    const m = montar(VENTA, { seguimiento_fecha: "2026-12-24", seguimiento_nota: "Llamarla" });
    expect(await unir(si)).toEqual({ ok: true, aviso: "Listo, quedaron unidos en un solo cliente.", ir: `/panel/clientes/${ID.cliente}` });
    expect(m.cliente(OTRO_MIO)).toBeUndefined();
    expect(m.cliente()).toMatchObject({ ...VENTA, nombre: "Laura Méndez", telefono: "+50688000001", seguimiento_fecha: null, seguimiento_nota: null });
    expect(estado.admin.rpcs).toEqual([{ nombre: "unir_contactos", args: { p_corredor: ID.deluxe, p_queda: ID.cliente, p_sale: OTRO_MIO } }]);
  });

  it("guarda la llegada más vieja y por dónde llegó; el segundo correo y el otro recordatorio van a las notas", async () => {
    const m = montar(
      { created_at: "2026-03-02T15:00:00+00:00", origen: "referido", email: "laura.trabajo@ejemplo.com", notas: "Tiene dos perros", seguimiento_fecha: "2026-12-30", seguimiento_nota: "Mandarle planos" },
      { email: "laura@ejemplo.com", notas: "Le gusta la luz", seguimiento_fecha: "2026-12-24", seguimiento_nota: "Llamarla" },
    );
    await unir(si);
    expect(m.cliente()).toMatchObject({ created_at: "2026-03-02T15:00:00+00:00", origen: "referido", email: "laura@ejemplo.com", seguimiento_fecha: "2026-12-24", seguimiento_nota: "Llamarla" });
    expect(m.cliente().notas).toBe("Le gusta la luz\nTiene dos perros\nOtro correo: laura.trabajo@ejemplo.com\nOtro recordatorio: miércoles 30 de diciembre: Mandarle planos\nOtro teléfono: +50688000003");
  });

  it("la casa, la oferta y lo que busca quedan de uno solo; lo del otro, en las notas", async () => {
    const OTRA = "60000000-0000-4000-8000-000000000007";
    const casa = (id: string, titulo: string, operacion: string) => ({ id, corredor_id: ID.deluxe, codigo: "DEMO", titulo, precio: 385_000, moneda: "USD", operacion, estado: "activa" });
    const alquila = { operacion: "alquiler", presupuesto_max: 2_800, moneda: "USD" };
    const suya = { etapa: "negociando", etapa_at: "2026-12-15T15:00:00+00:00", busca: { operacion: "venta", zonas: ["Belén"] }, propiedad_interes_id: ID.casa, oferta_monto: 360_000 };
    // Se deja la ficha que conviene y también la otra: queda lo mismo.
    for (const [a, b] of [[{ busca: alquila, propiedad_interes_id: OTRA }, suya], [suya, { busca: alquila, propiedad_interes_id: OTRA }]]) {
      const m = montar(b, a);
      m.tablas.propiedades = [casa(ID.casa, "Casa en Belén", "venta"), casa(OTRA, "Apartamento en Lindora", "alquiler")];
      expect(await unir(si)).toMatchObject({ ok: true });
      expect(m.cliente()).toMatchObject({ etapa: "negociando", busca: suya.busca, propiedad_interes_id: ID.casa, oferta_monto: 360_000, oferta_moneda: "USD" });
      expect(m.cliente().busca).not.toHaveProperty("presupuesto_max");
      expect(m.cliente().notas).toContain("También buscaba: Alquiler · hasta $2.800\nTambién le interesaba: Apartamento en Lindora");
    }
  });

  it("si uno sigue activo y el otro se dio por perdido, queda activo", async () => {
    for (const [a, b] of [["perdido", "visita"], ["visita", "perdido"]]) {
      const m = montar({ etapa: b, motivo_perdida: b === "perdido" ? "Ya no contesta" : null }, { etapa: a, motivo_perdida: a === "perdido" ? "Ya no contesta" : null });
      await unir(si);
      expect(m.cliente(), `${a} + ${b}`).toMatchObject({ etapa: "visita", motivo_perdida: null });
    }
  });

  it("dos ventas distintas no se unen: se borraría una; lo explica y no toca nada", async () => {
    const m = montar({ ...VENTA, cierre_precio: 96_000_000, cierre_comision: 4_800_000, cierre_moneda: "CRC" }, VENTA);
    const r = await unir(si);
    expect(r).toMatchObject({ ok: false, error: expect.stringMatching(/\$372\.000 y ₡96\.000\.000/) });
    expect(r).not.toHaveProperty("seguir");
    expect(m.escrituras()).toEqual([]);
    expect(estado.admin.rpcs).toEqual([]);
  });

  it("la misma venta en los dos (una unión que se cortó a la mitad) sí se puede terminar", async () => {
    const m = montar(VENTA, VENTA);
    expect(await unir(si)).toMatchObject({ ok: true });
    expect(m.cliente()).toMatchObject(VENTA);
  });

  it("si la base no los une, los dos quedan como estaban", async () => {
    const m = montar({ ...VENTA, email: "laura.trabajo@ejemplo.com", notas: "Tiene dos perros" }, { email: "laura@ejemplo.com", seguimiento_fecha: "2026-12-24", seguimiento_nota: "Llamarla" });
    const antes = [{ ...m.cliente() }, { ...m.cliente(OTRO_MIO) }];
    vi.spyOn(console, "error").mockImplementation(() => {});
    estado.admin.respuestasRpc.unir_contactos = null;
    expect(await unir(si)).toEqual({ ok: false, error: "No se pudieron unir: los dos quedaron como estaban. Vuelve a intentarlo." });
    const sinFecha = (c: Record<string, unknown>) => ({ ...c, updated_at: null });
    expect([m.cliente(), m.cliente(OTRO_MIO)].map(sinFecha)).toEqual(antes.map(sinFecha));
  });

  it("si se unieron pero la respuesta se perdió, no dice que falló", async () => {
    const m = montar(VENTA);
    vi.spyOn(console, "error").mockImplementation(() => {});
    const rpc = estado.admin.rpc;
    estado.admin.rpc = async (nombre, args) => ({ ...(await rpc(nombre, args)), data: null });
    expect(await unir(si)).toMatchObject({ ok: true });
    expect(m.cliente()).toMatchObject(VENTA);
  });

  it("con uno de otro corredor, él mismo, uno que no existe o su propio número no une nada", async () => {
    const m = montar({ es_corredor: true });
    const antes = structuredClone(m.tablas);
    for (const otro of [ID.clienteAjeno, OTRO_MIO, "40000000-0000-4000-8000-0000000000ff", "x", ""]) {
      expect(await unir({ ...si, otro }), otro).toEqual({ ok: false, error: "No encontré al otro cliente. Elígelo otra vez.", campo: "otro" });
    }
    expect(await unir({ ...si, otro: ID.cliente })).toMatchObject({ ok: false, campo: "otro" });
    expect(await unir({ ...si, cliente: ID.clienteAjeno, otro: ID.cliente })).toMatchObject({ ok: false });
    expect(estado.admin.rpcs).toEqual([]);
    expect(m.escrituras()).toEqual([]);
    expect(m.tablas).toEqual(antes);
  });
});

it("la zona del corredor manda: de noche, «mañana» es el 24 aunque en UTC ya sea ese día", async () => {
  montar();
  estado.sesion!.corredor = { ...corredorCrm };
  vi.setSystemTime(new Date("2026-12-24T04:00:00Z"));
  expect(await hacer(acciones.agregarCliente(formulario({ telefono: "8811 2233", nombre: "Ana", seguimiento_dias: "1" })))).toMatchObject({ aviso: "Listo, agregué a Ana. Te lo recuerdo mañana, jueves 24 de diciembre." });
});
