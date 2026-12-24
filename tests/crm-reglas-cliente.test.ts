import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { leerZonas } from "@/lib/crm/busca";
import { leerFechaCierre } from "@/lib/crm/cerrar";
import { leerCorreo, leerNombre } from "@/lib/crm/datos-cliente";
import { abrirVuelta, sellarVuelta } from "@/lib/crm/deshacer";
import { noEntendi, NO_ENTENDI_MONTO } from "@/lib/crm/dinero";
import { nombreCorto } from "@/lib/crm/etapas";
import { avisoRecordatorio, leerDias, planearCumplido } from "@/lib/crm/seguimiento";
import { planDeUnir, previaDeUnir, type ClienteParaUnir } from "@/lib/crm/unir";
import { avisoCanceladas, avisoLeQuedan, visitasQueVienen } from "@/lib/crm/visitas-canceladas";

// Las reglas de un cliente que se ven mejor sin pasar por la acción (las acciones están en tests/acciones/clientes-*.test.ts).

const ZONA = "America/Costa_Rica";

describe("la fecha en que cerró", () => {
  // 23 de diciembre a las 9 p. m. en Costa Rica: en UTC ya es 24.
  const e = { ahora: new Date("2026-12-24T03:00:00Z"), zona: ZONA, actual: null };

  it("hoy lleva la hora de ahora; otro día, el mediodía de allá, para que ningún reporte lo corra de mes", () => {
    expect(leerFechaCierre("", e)).toEqual({ ok: true, valor: null });
    expect(leerFechaCierre("2026-12-23", e)).toEqual({ ok: true, valor: "2026-12-24T03:00:00.000Z" });
    expect(leerFechaCierre("2026-11-30", e)).toEqual({ ok: true, valor: "2026-11-30T18:00:00.000Z" });
  });

  it("mañana no se puede, ni hace más de un año, ni un día que no existe", () => {
    expect(leerFechaCierre("2026-12-24", e)).toMatchObject({ ok: false, motivo: expect.stringMatching(/todavía no llega/) });
    expect(leerFechaCierre("2025-12-23", e)).toMatchObject({ ok: true });
    expect(leerFechaCierre("2025-12-22", e)).toMatchObject({ ok: false, motivo: expect.stringMatching(/más de un año/) });
    for (const malo of ["2026-02-30", "23/12/2026", "ayer"]) expect(leerFechaCierre(malo, e), malo).toMatchObject({ ok: false, motivo: "Elige el día en que cerró." });
  });

  it("el día que ya tenía conserva su hora, aunque sea de hace más de un año: guardarlo no lo cambia", () => {
    const actual = "2025-03-02T03:15:00+00:00"; // 1 de marzo, 9:15 p. m. en Costa Rica
    expect(leerFechaCierre("2025-03-01", { ...e, actual })).toEqual({ ok: true, valor: actual });
  });
});

it("un monto en palabras no se adivina: se sugiere el número completo cuando no hay duda de cuál es", () => {
  const casos: [string, string][] = [
    ["200 millones", "200.000.000"],
    ["₡200 millones de colones", "200.000.000"],
    ["450 mil", "450.000"],
    ["450K", "450.000"],
    ["1,2 millones", "1.200.000"],
    ["1.5M", "1.500.000"],
  ];
  for (const [escrito, numero] of casos) expect(noEntendi(escrito), escrito).toBe(`No entendí el monto. Escríbelo en números, así: ${numero}.`);
  // ¿1,25 o 1.250 millones?
  for (const dudoso of ["1.250M", "abc", "mucho", "10 pesos"]) expect(noEntendi(dudoso), dudoso).toBe(NO_ENTENDI_MONTO);
});

describe("nombre, correo y zonas", () => {
  it("el nombre pegado con saltos queda en una línea; vacío es que no tiene", () => {
    expect(leerNombre(" Ana\n  Solís ")).toEqual({ ok: true, valor: "Ana Solís" });
    expect(leerNombre("  ")).toEqual({ ok: true, valor: null });
    expect(nombreCorto("a".repeat(120))).toHaveLength(40);
    expect(nombreCorto("  ")).toBeNull();
  });

  it("el correo: uno solo, con arroba y dominio", () => {
    expect(leerCorreo(" Ana.Solis+casa@Ejemplo.co.cr ")).toEqual({ ok: true, valor: "ana.solis+casa@ejemplo.co.cr" });
    for (const malo of ["ana@ejemplo", "ana ejemplo.com", "ana@ejemplo.com; b@ejemplo.com", "<ana@ejemplo.com>"]) expect(leerCorreo(malo), malo).toMatchObject({ ok: false });
  });

  it("las zonas de una caja con comas o de varias fichas, sin repetir", () => {
    expect(leerZonas(["escazú, Escazu", "Santa Ana", " ,"])).toEqual({ ok: true, valor: ["Escazú", "Santa Ana"] });
  });
});

describe("el recordatorio", () => {
  it("solo valen los días de los botones", () => {
    expect(["1", " 30 ", "2", "0", "-1", "", null].map(leerDias)).toEqual([1, 30, null, null, null, null, null]);
  });

  it("«Hecho» dice qué era; sin nota, de qué día", () => {
    const hoy = "2026-12-23";
    expect(planearCumplido({ seguimiento_fecha: "2026-12-21", seguimiento_nota: " " }, { siguiente: null, nota: null, hoy }).historia).toBe("Hecho: el recordatorio del lunes 21 de diciembre");
    expect(planearCumplido({ seguimiento_fecha: hoy, seguimiento_nota: "Llamarla" }, { siguiente: 30, nota: null, hoy })).toEqual({
      cambios: { seguimiento_fecha: "2027-01-22", seguimiento_nota: "Llamarla" },
      historia: "Hecho: Llamarla",
      aviso: "Hecho. El próximo, el viernes 22 de enero de 2027.",
    });
    expect(avisoRecordatorio(hoy, hoy)).toBe("Te lo recuerdo hoy.");
  });
});

describe("sus visitas al cerrar o perderse", () => {
  const ahora = new Date("2026-12-23T18:00:00Z");
  const fila = (id: string, inicio: string, campos = {}) => ({ id, propiedad_id: "c", inicio, estado: "agendada", propiedades: { titulo: "Casa en Escazú" }, ...campos });

  it("solo las que todavía no empiezan y siguen en pie", () => {
    const filas = [
      fila("empezo", "2026-12-23T18:00:00Z"),
      fila("viene", "2026-12-26T16:00:00Z", { calendario_sincronizado_at: "2026-12-20T16:00:00Z" }),
      fila("hecha", "2026-12-27T16:00:00Z", { estado: "realizada" }),
      fila("sin-casa", "2026-12-28T16:00:00Z", { estado: "confirmada", propiedad_id: null, propiedades: null }),
    ];
    expect(visitasQueVienen(filas, ahora).map((v) => [v.id, v.casa, v.enGoogle])).toEqual([["viene", "Casa en Escazú", true], ["sin-casa", null, false]]);
  });

  it("dice cuáles canceló y que no le escribió; si Google le avisa por su cuenta, también", () => {
    const [una, otra] = visitasQueVienen([fila("a", "2026-12-26T16:00:00Z", { calendario_sincronizado_at: "2026-12-20T16:00:00Z" }), fila("b", "2026-12-28T16:00:00Z")], ahora);
    expect(avisoCanceladas([una!], { zona: ZONA, correo: false })).toBe("Cancelé su visita del sábado 26 de diciembre: no le escribí.");
    expect(avisoCanceladas([una!, otra!], { zona: ZONA, correo: true })).toBe(
      "Cancelé sus 2 visitas del sábado 26 de diciembre y del lunes 28 de diciembre. No le escribí, pero Google le manda la cancelación por correo.",
    );
    expect(avisoCanceladas([otra!], { zona: ZONA, correo: true })).toBe("Cancelé su visita del lunes 28 de diciembre: no le escribí.");
    expect(avisoLeQuedan([una!], ZONA)).toBe("Todavía tiene una visita el sábado 26 de diciembre.");
    expect(avisoLeQuedan([una!, otra!], ZONA)).toBe("Todavía tiene 2 visitas en la agenda.");
  });
});

describe("previaDeUnir: qué queda de cada uno", () => {
  const e = { hoy: "2026-12-23", zona: ZONA };
  const uno = (campos: Partial<ClienteParaUnir> = {}): ClienteParaUnir => ({
    id: "a",
    nombre: "Laura Méndez",
    telefono: "+50688000001",
    email: null,
    notas: null,
    origen: "whatsapp",
    anuncio_id: null,
    etapa: "interesado",
    etapa_at: "2026-12-01T15:00:00Z",
    created_at: "2026-11-20T15:00:00Z",
    motivo_perdida: null,
    seguimiento_fecha: null,
    seguimiento_nota: null,
    busca: {},
    propiedad_interes_id: null,
    oferta_monto: null,
    oferta_moneda: "USD",
    cierre_propiedad_id: null,
    cierre_precio: null,
    cierre_comision: null,
    cierre_moneda: "USD",
    cierre_at: null,
    ...campos,
  });
  const otro = (campos: Partial<ClienteParaUnir> = {}) => uno({ id: "b", nombre: "Laura M.", telefono: "+50688000002", ...campos });
  const renglones = (a: ClienteParaUnir, b: ClienteParaUnir) => {
    const p = previaDeUnir(a, b, e);
    if (!p.puede) throw new Error(p.motivo);
    return Object.fromEntries(p.renglones.map((r) => [r.dato, [r.queda, r.de, r.ojo]]));
  };

  it("cada dato con lo que queda, de quién sale y qué pasa con el del otro", () => {
    const a = uno({ email: "laura@ejemplo.com", notas: "Le gusta la luz", seguimiento_fecha: "2026-12-24", seguimiento_nota: "Llamarla" });
    const b = otro({ email: "trabajo@ejemplo.com", notas: "Tiene dos perros", etapa: "visita", created_at: "2026-03-02T03:00:00Z", seguimiento_fecha: "2026-12-30" });
    expect(renglones(a, b)).toEqual({
      Nombre: ["Laura Méndez", "a", "«Laura M.» queda en la Historia"],
      Teléfono: ["+506 8800 0001", "a", "+506 8800 0002 pasa a las notas"],
      Correo: ["laura@ejemplo.com", "a", "trabajo@ejemplo.com pasa a las notas"],
      Etapa: ["Visita", "b", "el otro estaba en Interesado"],
      Venta: [null, null, null],
      Notas: ["Las de los dos", "ambos", null],
      Recordatorio: ["jueves 24 de diciembre: Llamarla", "a", "el del miércoles 30 de diciembre pasa a las notas"],
      // 2 de marzo en UTC: allá todavía era domingo 1.
      "Cliente desde": ["domingo 1 de marzo", "b", null],
    });
  });

  it("la venta queda aunque sea del que se une, y con ella se quita el recordatorio", () => {
    const b = otro({ nombre: null, etapa: "cerrado", cierre_at: "2026-08-10T15:00:00Z", cierre_precio: "372000.00", cierre_comision: 18_600 });
    expect(renglones(uno({ seguimiento_fecha: "2026-12-24" }), b)).toMatchObject({
      Nombre: ["Laura Méndez", "a", null],
      Etapa: ["Cerró", "b", "el otro estaba en Interesado"],
      Venta: ["$372.000", "b", null],
      Recordatorio: [null, null, "se quita: ya terminó"],
    });
  });

  describe("el negocio que queda es el de uno solo", () => {
    const casas = new Map([
      ["escazu", { titulo: "Casa en Escazú", operacion: "venta" }],
      ["belen", { titulo: "Casa en Belén", operacion: "venta" }],
      ["lindora", { titulo: "Apartamento en Lindora", operacion: "alquiler" }],
    ]);
    const queda = (a: Partial<ClienteParaUnir>, b: Partial<ClienteParaUnir>) => {
      const p = planDeUnir(uno(a), otro(b), { ...e, casas });
      if (!p.puede) throw new Error(p.motivo);
      const renglon = (dato: string) => p.renglones.filter((r) => r.dato === dato).map((r) => [r.queda?.replace(/\u00a0/g, " ") ?? null, r.ojo?.replace(/\u00a0/g, " ") ?? null])[0];
      return { a: p.a, b: p.b, busca: renglon("Qué busca"), casa: renglon("Le interesa"), oferta: renglon("Oferta") };
    };

    it("la oferta se queda con su casa: antes quedaba la casa de uno con lo que ofreció el otro por la suya", () => {
      const r = queda({ propiedad_interes_id: "escazu" }, { etapa: "negociando", propiedad_interes_id: "belen", oferta_monto: 360_000 });
      expect(r.casa).toEqual(["Casa en Belén", "«Casa en Escazú» pasa a las notas"]);
      expect(r.oferta).toEqual(["$360.000", null]);
      expect(r.a).toMatchObject({ propiedad_interes_id: "belen", oferta_monto: 360_000 });
      expect(r.b.notas).toBe("También le interesaba: Casa en Escazú");
    });

    it("con dos ofertas queda la de quien va más adelante y la otra pasa a las notas, cada una en su moneda", () => {
      const r = queda(
        { etapa: "visita", propiedad_interes_id: "escazu", oferta_monto: "350000.00", notas: "Le gusta la luz" },
        { etapa: "negociando", propiedad_interes_id: "belen", oferta_monto: 172_000_000, oferta_moneda: "CRC" },
      );
      expect(r.oferta).toEqual(["₡172.000.000", "la de $350.000 pasa a las notas"]);
      expect(r.a).toMatchObject({ propiedad_interes_id: "belen", oferta_monto: 172_000_000, oferta_moneda: "CRC" });
      expect(r.b.notas).toBe("También ofreció $350.000 por Casa en Escazú");
      // La misma en los dos no se repite.
      const igual = { etapa: "negociando" as const, propiedad_interes_id: "belen", oferta_monto: 360_000 };
      expect(queda(igual, { ...igual, oferta_monto: "360000.00" })).toMatchObject({ a: {}, b: {}, oferta: ["$360.000", null] });
    });

    it("a quien ya cerró, o sigue activo, no se le pega la oferta del que se dio por perdido", () => {
      const vieja = { etapa: "perdido" as const, propiedad_interes_id: "belen", oferta_monto: 300_000 };
      const r = queda({ etapa: "visita", propiedad_interes_id: "escazu" }, vieja);
      expect(r.a).not.toHaveProperty("oferta_monto");
      // La función de la base la copiaría: por eso se le quita al que se une.
      expect(r.b).toMatchObject({ oferta_monto: null, notas: "También ofreció $300.000 por Casa en Belén" });
      expect(r.oferta).toEqual([null, "la de $300.000 pasa a las notas"]);
      const cerro = { etapa: "cerrado" as const, cierre_at: "2026-08-10T15:00:00Z", cierre_precio: 372_000 };
      expect(queda(cerro, { etapa: "negociando", propiedad_interes_id: "belen", oferta_monto: 300_000 }).b).toMatchObject({ propiedad_interes_id: null, oferta_monto: null });
    });

    it("si no ha ofrecido nadie, la casa de quien va más adelante o, si no tiene, la del otro", () => {
      expect(queda({ propiedad_interes_id: "escazu" }, { etapa: "visita", propiedad_interes_id: "belen" }).casa).toEqual(["Casa en Belén", "«Casa en Escazú» pasa a las notas"]);
      expect(queda({}, { propiedad_interes_id: "belen" })).toMatchObject({ casa: ["Casa en Belén", null], b: {} });
      expect(queda({ etapa: "visita", propiedad_interes_id: "belen" }, {})).toMatchObject({ casa: ["Casa en Belén", null], a: {}, b: {} });
    });

    it("lo que busca se completa con lo del otro; lo que no cabe pasa a las notas", () => {
      const r = queda({ busca: { operacion: "venta", zonas: ["Escazú"], presupuesto_max: 500_000, moneda: "USD" } }, { busca: { operacion: "venta", zonas: ["Santa Ana"], habitaciones: 3 } });
      expect(r.busca).toEqual(["Compra · Santa Ana, Escazú · hasta $500.000 · 3 cuartos", null]);
      expect(r.b).toEqual({});
      const dos = queda({ busca: { operacion: "venta", presupuesto_max: 500_000, moneda: "USD" } }, { busca: { operacion: "venta", presupuesto_max: 210_000_000, moneda: "CRC" } });
      expect(dos.busca).toEqual(["Compra · hasta $500.000", "«Compra · hasta ₡210.000.000» pasa a las notas"]);
      expect(dos.a).not.toHaveProperty("busca");
      expect(dos.b.notas).toBe("También buscaba: Compra · hasta ₡210.000.000");
      // El monto de uno nunca queda con la moneda del otro.
      expect(queda({ busca: { operacion: "venta", moneda: "USD" } }, { busca: { presupuesto_max: 210_000_000, moneda: "CRC" } }).busca).toEqual(["Compra · hasta ₡210.000.000", null]);
    });

    it("uno compra y el otro alquila: no se mezclan (el presupuesto de una renta no sirve para comprar)", () => {
      const compra = { busca: { operacion: "venta" as const, zonas: ["Escazú"] } };
      const alquila = { busca: { operacion: "alquiler" as const, presupuesto_max: 2_800, moneda: "USD" as const }, propiedad_interes_id: "lindora" };
      const r = queda(compra, { ...alquila, etapa: "visita" });
      expect(r.busca).toEqual(["Alquiler · hasta $2.800", "«Compra · Escazú» pasa a las notas"]);
      expect(r.casa).toEqual(["Apartamento en Lindora", null]);
      expect(r.a).toMatchObject({ busca: alquila.busca, propiedad_interes_id: "lindora" });
      expect(r.b.notas).toBe("También buscaba: Compra · Escazú");
      const otra = queda({ ...compra, etapa: "visita" }, alquila);
      expect(otra.busca).toEqual(["Compra · Escazú", "«Alquiler · hasta $2.800» pasa a las notas"]);
      expect(otra.casa).toEqual([null, "«Apartamento en Lindora» pasa a las notas"]);
      expect(otra.b).toMatchObject({ busca: {}, propiedad_interes_id: null, notas: "También buscaba: Alquiler · hasta $2.800\nTambién le interesaba: Apartamento en Lindora" });
      // Tampoco si solo se sabe por la casa que le interesa.
      expect(queda({ etapa: "visita", propiedad_interes_id: "escazu" }, { busca: alquila.busca }).busca).toEqual([null, "«Alquiler · hasta $2.800» pasa a las notas"]);
    });
  });

  it("dos ventas distintas no se unen y dice por qué; la misma repetida, sí", () => {
    const venta = { etapa: "cerrado" as const, cierre_at: "2026-08-10T15:00:00Z", cierre_precio: 372_000, cierre_comision: 18_600 };
    expect(previaDeUnir(uno(venta), otro({ ...venta, cierre_precio: null }), e)).toEqual({ puede: false, motivo: expect.stringMatching(/^Los dos tienen una venta \(\$372\.000 y sin precio anotado\)/) });
    expect(previaDeUnir(uno(venta), otro(venta), e)).toMatchObject({ puede: true });
  });
});

describe("el sello de Deshacer", () => {
  const de = { corredor: "k", cliente: "c", ahora: 1_000 };
  const vuelta = { corredor: "k", cliente: "c", antes: { etapa: "visita" } };
  beforeEach(() => void vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "clave de mentira para la prueba"));
  afterEach(() => void vi.unstubAllEnvs());

  it("abre lo que él mismo selló; lo que no, lo ignora sin fallar", () => {
    const sello = sellarVuelta(vuelta, { etapa: "cerrado" }, 0)!;
    expect(abrirVuelta(sello, de)).toMatchObject(vuelta);
    const [cuerpo, firma] = sello.split(".");
    for (const malo of ["", ".", "x", "x.y", cuerpo!, `${cuerpo}.`, `${cuerpo}x.${firma}`, `${cuerpo}.${firma}x`]) expect(abrirVuelta(malo, de), malo).toBeNull();
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "otra clave de mentira");
    expect(abrirVuelta(sello, de)).toBeNull();
  });
});
