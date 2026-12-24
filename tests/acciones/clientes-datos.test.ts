import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ID, estado, formulario } from "./entorno";
import { NO_LO_ENCONTRE, clienteCrm, hacer, montarCrm, vueltaDe } from "./base-crm";

// Lo que el corredor escribe en la ficha de un cliente: anotar en su Historia, qué busca, su nombre y correo, y las notas. La base en
// memoria rechaza lo que rechaza Postgres.

vi.mock("next/navigation", () => import("./mocks/navegacion"));
vi.mock("next/cache", () => import("./mocks/cache"));
vi.mock("next/headers", () => import("./mocks/headers"));
vi.mock("@/lib/panel/sesion", () => import("./mocks/sesion"));
vi.mock("@/lib/supabase/admin", () => import("./mocks/admin"));

const acciones = await import("@/app/panel/clientes/acciones");
type Accion = (f: FormData) => Promise<unknown>;

const AHORA = "2026-12-23T18:00:00.000Z"; // miércoles 23 de diciembre, mediodía en Costa Rica

const montar = (cliente: Record<string, unknown> = {}) =>
  montarCrm({ contactos: [clienteCrm(cliente), clienteCrm({ id: ID.clienteAjeno, corredor_id: ID.otro, nombre: "Otra", telefono: "+50688000002", notas: "Suyas" })], actividades: [] });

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

describe("anotar en la Historia", () => {
  const anotar = con(acciones.anotarActividad);
  const tipos = (m: ReturnType<typeof montar>) => m.tablas.actividades!.map((a) => a.tipo);

  it("sin tipo guarda una nota (Enter anotaba una llamada) y se puede deshacer", async () => {
    const m = montar();
    const antes = { ...m.cliente() };
    const r = await anotar({ texto: "Le gustó la cocina" });
    expect(r).toMatchObject({ ok: true, aviso: "Anotado." });
    expect(m.tablas.actividades).toEqual([expect.objectContaining({ corredor_id: ID.deluxe, contacto_id: ID.cliente, tipo: "nota", texto: "Le gustó la cocina", autor: "corredor" })]);
    await deshacer(r);
    expect(m.historia()).toEqual([]);
    expect(m.cliente().ultima_actividad_at).toBe(antes.ultima_actividad_at);
  });

  it("un botón sin texto dice qué pasó; una nota vacía, un tipo que no existe o un texto larguísimo no se guardan", async () => {
    const m = montar();
    await anotar({ tipo: "llamada", texto: "  " });
    expect(m.historia()).toEqual(["Lo llamé"]);
    expect(await anotar({ texto: " " })).toEqual({ ok: false, error: "Escribe qué pasó.", campo: "texto" });
    expect(await anotar({ tipo: "cierre", texto: "x" })).toEqual({ ok: false, error: "Elige qué pasó.", campo: "tipo" });
    expect(await anotar({ texto: "a".repeat(501) })).toEqual({ ok: false, error: "Lo que pasó es muy largo: hasta 500 letras (tiene 501).", campo: "texto" });
    expect(m.historia()).toHaveLength(1);
  });

  it("un doble toque idéntico queda una vez; otro tipo, otro texto o lo mismo un rato después sí se anotan", async () => {
    const m = montar();
    await anotar({ tipo: "llamada" });
    expect(await anotar({ tipo: "llamada" })).toEqual({ ok: true, aviso: "Anotado." });
    expect(tipos(m)).toEqual(["llamada"]);
    await anotar({ tipo: "mensaje" });
    await anotar({ tipo: "llamada", texto: "No contestó" });
    vi.setSystemTime(new Date("2026-12-23T18:05:00Z"));
    await anotar({ tipo: "llamada" });
    expect(tipos(m)).toEqual(["llamada", "mensaje", "llamada", "llamada"]);
  });

  it("puede dejar el próximo recordatorio, con otra nota o la que ya tenía; Deshacer devuelve los dos", async () => {
    const m = montar({ seguimiento_fecha: "2026-12-23", seguimiento_nota: "Llamarla" });
    const r = await anotar({ tipo: "llamada", texto: "No contestó", siguiente: "3" });
    expect(r).toMatchObject({ ok: true, aviso: "Anotado. Te lo recuerdo el sábado 26 de diciembre." });
    expect(m.cliente()).toMatchObject({ seguimiento_fecha: "2026-12-26", seguimiento_nota: "Llamarla" });
    await deshacer(r);
    expect(m.cliente()).toMatchObject({ seguimiento_fecha: "2026-12-23", seguimiento_nota: "Llamarla" });
    expect(m.historia()).toEqual([]);
    await anotar({ tipo: "llamada", texto: "Contestó", siguiente: "1", siguiente_nota: "Mandarle el contrato" });
    expect(m.cliente()).toMatchObject({ seguimiento_fecha: "2026-12-24", seguimiento_nota: "Mandarle el contrato" });
  });

  it("si no quedó en la Historia no dice «Anotado» ni mueve el recordatorio", async () => {
    const m = montar({ seguimiento_fecha: "2026-12-23", seguimiento_nota: "Llamarla" });
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    estado.admin.errorEn.actividades = { code: "XX000" };
    expect(await anotar({ texto: "Dice que ofrece 350", siguiente: "7" })).toEqual({ ok: false, error: "No se pudo guardar. Vuelve a intentarlo." });
    expect(m.cliente()).toMatchObject({ seguimiento_fecha: "2026-12-23", seguimiento_nota: "Llamarla" });
    expect(error.mock.calls.join()).not.toContain("350");
  });
});

describe("qué busca", () => {
  const buscar = con(acciones.guardarBusca);
  const TENIA = { operacion: "venta", zonas: ["Escazú"], presupuesto_max: 450_000, moneda: "USD", habitaciones: 3, uso: "vivir" };
  const busca = (m: ReturnType<typeof montar>) => m.cliente().busca;

  it("«200 millones» no se guarda adivinando (antes borraba el que había): dice cómo escribirlo, y así se guarda", async () => {
    const m = montar({ busca: TENIA });
    expect(await buscar({ presupuesto: "200 millones", moneda: "CRC" })).toEqual({
      ok: false,
      error: "Revisa el presupuesto. No entendí el monto. Escríbelo en números, así: 200.000.000.",
      campo: "presupuesto",
    });
    expect(busca(m)).toEqual(TENIA);
    expect(await buscar({ presupuesto: "200.000.000", moneda: "CRC" })).toMatchObject({ ok: true, aviso: "Listo, guardé lo que busca." });
    expect(busca(m)).toEqual({ ...TENIA, presupuesto_max: 200_000_000, moneda: "CRC" });
  });

  it("un presupuesto que no se entiende no borra el que había: se explica en su campo", async () => {
    const m = montar({ busca: TENIA });
    for (const malo of ["abc", "-5", "1,180", "0", "450"]) {
      expect(await buscar({ zonas: "Santa Ana", presupuesto: malo, moneda: "USD" }), malo).toMatchObject({ ok: false, campo: "presupuesto", error: expect.stringMatching(/presupuesto/) });
    }
    expect(busca(m)).toEqual(TENIA);
    expect(m.escrituras()).toEqual([]);
  });

  it("cambia solo lo que viene: lo que la asistente anotó del chat se queda; vacío lo borra", async () => {
    const m = montar({ busca: TENIA });
    const r = await buscar({ cuartos: "4" });
    expect(busca(m)).toEqual({ ...TENIA, habitaciones: 4 });
    await deshacer(r);
    expect(busca(m)).toEqual(TENIA);
    await buscar({ presupuesto: "", zonas: "", operacion: "" });
    expect(busca(m)).toEqual({ habitaciones: 3, uso: "vivir" });
  });

  it("las zonas quedan con el nombre de la lista; una que no conoce se guarda y se dice", async () => {
    const m = montar({ busca: TENIA });
    expect(await buscar({ zonas: "escazu, SANTA ANA, Marte" })).toMatchObject({ ok: true, aviso: "Listo, guardé lo que busca. No conozco «Marte»: la guardé tal cual." });
    expect(busca(m)).toMatchObject({ zonas: ["Escazú", "Santa Ana", "Marte"] });
    // La que ya tenía no se vuelve a decir.
    expect(await buscar({ zonas: "Escazú, Marte" })).toMatchObject({ ok: true, aviso: "Listo, guardé lo que busca." });
    expect(await buscar({ zonas: "a,b,c,d,e,f,g" })).toEqual({ ok: false, error: "Elige hasta 6 zonas (hay 7).", campo: "zonas" });
    expect(await buscar({ zonas: "z".repeat(80) })).toMatchObject({ ok: false, campo: "zonas", error: expect.stringMatching(/muy largo/) });
  });

  it("un presupuesto altísimo se pregunta y con el sí se guarda", async () => {
    const m = montar({ busca: { operacion: "venta" } });
    const r = await buscar({ presupuesto: "450.000.000", moneda: "USD" });
    expect(r).toMatchObject({ ok: false, seguir: "Sí, guardarlo así", error: expect.stringContaining("$450.000.000") });
    expect(m.escrituras()).toEqual([]);
    await buscar({ presupuesto: "450.000.000", moneda: "USD", seguro: "si" });
    expect(busca(m)).toMatchObject({ presupuesto_max: 450_000_000 });
  });

  it("para comprar, uno al que le faltan ceros también se pregunta; para alquilar es normal", async () => {
    const m = montar({ busca: TENIA });
    expect(await buscar({ presupuesto: "1300", moneda: "USD" })).toEqual({ ok: false, error: "Entendí $1.300. Revisa que no le falten ceros.", seguir: "Sí, guardarlo así" });
    expect(busca(m)).toEqual(TENIA);
    expect(await buscar({ operacion: "alquiler", presupuesto: "1300", moneda: "USD" })).toMatchObject({ ok: true });
    expect(busca(m)).toMatchObject({ operacion: "alquiler", presupuesto_max: 1_300 });
    expect(await buscar({ operacion: "venta", presupuesto: "1300", moneda: "USD", seguro: "si" })).toMatchObject({ ok: true });
  });
});

describe("sus datos de contacto", () => {
  const guardar = con(acciones.guardarContacto);

  it("cambia los que vengan, el correo en minúsculas, y se puede deshacer", async () => {
    const m = montar({ email: "vieja@ejemplo.com" });
    const r = await guardar({ nombre: "  Laura   Méndez Solís ", email: "Laura@Ejemplo.com" });
    expect(r).toMatchObject({ ok: true, aviso: "Listo, guardé sus datos." });
    expect(m.cliente()).toMatchObject({ nombre: "Laura Méndez Solís", email: "laura@ejemplo.com" });
    await deshacer(r);
    expect(m.cliente()).toMatchObject({ nombre: "Laura Méndez", email: "vieja@ejemplo.com" });
    await guardar({ email: "" });
    expect(m.cliente()).toMatchObject({ nombre: "Laura Méndez", email: null });
  });

  it("no deja sin nombre a quien ya tenía, ni guarda un correo mal escrito; cada error en su campo", async () => {
    const m = montar();
    expect(await guardar({ nombre: "  " })).toMatchObject({ ok: false, campo: "nombre" });
    expect(await guardar({ nombre: "a".repeat(121) })).toMatchObject({ ok: false, campo: "nombre" });
    for (const malo of ["laura", "laura@", "laura@ejemplo", "a@b.com, c@d.com"]) expect(await guardar({ email: malo }), malo).toMatchObject({ ok: false, campo: "email" });
    expect(m.escrituras()).toEqual([]);
  });

  it("cómo llegó: a quien le recomendaron ella y escribió por WhatsApp se le anota; a quien trajo un anuncio no se le cambia", async () => {
    const m = montar({ origen: "whatsapp" });
    const r = await guardar({ origen: "referido" });
    expect(m.cliente().origen).toBe("referido");
    await deshacer(r);
    expect(m.cliente().origen).toBe("whatsapp");
    expect(await guardar({ origen: "vecino" })).toMatchObject({ ok: false, campo: "origen" });
    const deAnuncio = montar({ origen: "anuncio", anuncio_id: "80000000-0000-4000-8000-000000000001" });
    await guardar({ nombre: "Laura M.", origen: "referido" });
    expect(deAnuncio.cliente()).toMatchObject({ nombre: "Laura M.", origen: "anuncio" });
  });

  describe("su teléfono", () => {
    const conChat = (escribio: string | null, corredor: string = ID.deluxe) => {
      const m = montar();
      m.tablas.conversaciones = [{ id: "c1", corredor_id: corredor, contacto_id: ID.cliente, ultimo_mensaje_cliente_at: escribio }];
      return m;
    };

    it("se corrige a quien nunca ha escrito, aunque ella ya le haya mandado algo, y se puede deshacer", async () => {
      const m = conChat(null);
      const r = await guardar({ telefono: "8800 9999" });
      expect(r).toMatchObject({ ok: true, aviso: "Listo, guardé sus datos." });
      expect(m.cliente()).toMatchObject({ nombre: "Laura Méndez", telefono: "+50688009999" });
      await deshacer(r);
      expect(m.cliente().telefono).toBe("+50688000001");
    });

    it("a quien ya escribió no se le cambia: por él se sabe de quién es cada mensaje", async () => {
      const m = conChat("2026-12-20T15:00:00Z");
      expect(await guardar({ nombre: "Laura M.", telefono: "8800 9999" })).toMatchObject({ ok: false, campo: "telefono", error: expect.stringMatching(/^Ya te escribió/) });
      expect(m.escrituras()).toEqual([]);
      expect(await guardar({ nombre: "Laura M.", telefono: "8800 0001" })).toMatchObject({ ok: true });
      expect(m.cliente()).toMatchObject({ nombre: "Laura M.", telefono: "+50688000001" });
    });

    it("ni vacío, ni mal escrito, ni el de otro cliente, ni el de ella", async () => {
      const m = montar();
      const otro = "10000000-0000-4000-8000-000000000077";
      m.tablas.contactos!.push(clienteCrm({ id: otro, nombre: "Ana Mora", telefono: "+50688000077" }), clienteCrm({ id: "10000000-0000-4000-8000-000000000078", telefono: "+50688000078", es_corredor: true }));
      expect(await guardar({ telefono: " " })).toMatchObject({ ok: false, campo: "telefono", error: "Escribe el teléfono." });
      expect(await guardar({ telefono: "8800 99" })).toMatchObject({ ok: false, campo: "telefono", error: expect.stringMatching(/^Revisa el teléfono/) });
      expect(await guardar({ telefono: "8800 0077" })).toMatchObject({ ok: false, campo: "telefono", error: "Ya tienes a Ana Mora con ese teléfono.", enlace: { href: `/panel/clientes/${otro}` } });
      expect(await guardar({ telefono: "8800 0078" })).toMatchObject({ ok: false, campo: "telefono", error: "Ese es tu propio número." });
      expect(m.escrituras()).toEqual([]);
    });

    it("si no se puede ver si ya escribió, no lo cambia", async () => {
      const m = conChat(null);
      vi.spyOn(console, "error").mockImplementation(() => {});
      const { supabase } = estado.sesion!;
      const leer = supabase.from;
      vi.spyOn(supabase, "from").mockImplementation((tabla) => {
        const q = leer(tabla);
        if (tabla === "conversaciones") q.then = ((ok: (r: unknown) => unknown) => Promise.resolve({ data: null, error: { code: "57014" } }).then(ok)) as typeof q.then;
        return q;
      });
      expect(await guardar({ telefono: "8800 9999" })).toMatchObject({ ok: false, error: "No se pudo guardar. Vuelve a intentarlo." });
      expect(m.cliente().telefono).toBe("+50688000001");
    });
  });
});

describe("las notas", () => {
  const guardar = con(acciones.guardarNotas);

  it("solo toca las notas; vacías las borra, y se puede deshacer", async () => {
    const m = montar({ notas: "Le gusta la luz" });
    await guardar({ notas: "Tiene dos perros", nombre: "Otra" });
    expect(m.cliente()).toMatchObject({ notas: "Tiene dos perros", nombre: "Laura Méndez" });
    const r = await guardar({ notas: " " });
    expect(r).toMatchObject({ ok: true, aviso: "Listo, borré las notas." });
    expect(m.cliente().notas).toBeNull();
    await deshacer(r);
    expect(m.cliente().notas).toBe("Tiene dos perros");
  });

  it("quita los caracteres que no se ven y no corta a escondidas lo que pasa del tope", async () => {
    const m = montar();
    await guardar({ notas: "abc\u202Edef" });
    expect(m.cliente().notas).toBe("abcdef");
    expect(await guardar({ notas: "a".repeat(4_001) })).toMatchObject({ ok: false, campo: "notas", error: expect.stringContaining("4.001") });
    expect(m.cliente().notas).toBe("abcdef");
  });
});

it("con un cliente de otro corredor ninguna hace nada", async () => {
  const m = montar();
  const antes = structuredClone(m.tablas);
  const pedidos: [Accion, Record<string, string>][] = [
    [acciones.anotarActividad, { tipo: "llamada", texto: "x", siguiente: "1" }],
    [acciones.guardarBusca, { zonas: "Escazú" }],
    [acciones.guardarContacto, { nombre: "x", email: "x@ejemplo.com", telefono: "8800 9999" }],
    [acciones.guardarNotas, { notas: "x" }],
  ];
  for (const [accion, campos] of pedidos) expect(await con(accion)({ cliente: ID.clienteAjeno, seguro: "si", ...campos }), accion.name).toEqual(NO_LO_ENCONTRE);
  expect(m.escrituras()).toEqual([]);
  expect(m.tablas).toEqual(antes);
});
