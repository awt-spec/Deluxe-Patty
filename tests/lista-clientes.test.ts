import { describe, expect, it } from "vitest";
import { armarCartera, totalesCartera, type FilaCasa, type FilaCliente, type FilaUltimo, type FilaVisita } from "../lib/crm/cartera";
import {
  armarLista,
  contar,
  conEseTelefono,
  contarFaltas,
  direccionCon,
  esDelTipo,
  leerDireccion,
  loQuePide,
  ordenar,
  paraExcel,
  paraLlamar,
  pasaFiltro,
  porMoneda,
  porQueLlamar,
  posiblesRepetidos,
  porPartes,
  razonesEnFrase,
  sinPartirHora,
  totalesActivos,
  totalesCerrados,
  type Elegido,
  type MasDelCliente,
} from "../lib/crm/lista-clientes";
import { coincide } from "../lib/panel/formato-panel";
import { cifrasInicio } from "../lib/panel/inicio-reglas";

const ZONA = "America/Costa_Rica";
/** Miércoles 23 de diciembre, 9:00 a. m. en Costa Rica. */
const AHORA = new Date("2026-12-23T15:00:00Z");
const hace = (dias: number, horas = 0) => new Date(AHORA.getTime() - dias * 86_400_000 - horas * 3_600_000).toISOString();

const fila = (id: string, x: Partial<FilaCliente> = {}): FilaCliente => ({
  id,
  nombre: `Cliente ${id}`,
  telefono: `+5068888${id.replace(/\D/g, "").padStart(4, "0")}`,
  etapa: "interesado",
  etapa_at: hace(1),
  created_at: hace(30),
  busca: null,
  origen: "whatsapp",
  seguimiento_fecha: null,
  seguimiento_nota: null,
  motivo_perdida: null,
  ultima_actividad_at: null,
  oferta_monto: null,
  oferta_moneda: null,
  propiedad_interes_id: null,
  cierre_precio: null,
  cierre_comision: null,
  cierre_moneda: null,
  cierre_at: null,
  ...x,
});
const CASA: FilaCasa = { id: "k1", titulo: "Casa en Escazú", codigo: "DP-1", zona: "Escazú", precio: 500_000, moneda: "USD", operacion: "venta", estado: "activa" };
const RENTA: FilaCasa = { id: "k2", titulo: "Apartamento en Rohrmoser", codigo: "DP-2", zona: "Rohrmoser", precio: 2_800, moneda: "USD", operacion: "alquiler", estado: "activa" };
const COLONES: FilaCasa = { ...CASA, id: "k3", titulo: "Casa en Curridabat", codigo: "DP-3", zona: "Curridabat", precio: 185_000_000, moneda: "CRC" };
const CASAS = [CASA, RENTA, COLONES];
const nada: MasDelCliente = { email: null, notas: null, mensaje: null, anotado: null, escribio: null };

const armar = (clientes: FilaCliente[], e: { visitas?: FilaVisita[]; chats?: FilaUltimo[]; mas?: Record<string, Partial<MasDelCliente>>; casas?: FilaCasa[]; asistente?: string } = {}) => {
  const casas = e.casas ?? CASAS;
  const visitas = e.visitas ?? [];
  return armarLista({
    clientes: armarCartera({ clientes, casas, visitas, chats: e.chats ?? [], comisionPct: 5, zona: "America/Costa_Rica", ahora: AHORA }),
    casas: new Map(casas.map((c) => [c.id, c])),
    visitas,
    mas: new Map(Object.entries(e.mas ?? {}).map(([k, v]) => [k, { ...nada, ...v }])),
    enOferta: casas.filter((c) => c.estado === "activa").map((c) => ({ operacion: c.operacion, tipo: "casa", precio: Number(c.precio), moneda: c.moneda!, zona: c.zona, habitaciones: 3 })),
    ahora: AHORA,
    zona: ZONA,
    asistente: e.asistente ?? "Patty",
  });
};
const una = (x: Partial<FilaCliente>, e?: Parameters<typeof armar>[1]) => armar([fila("1", x)], e)[0]!;
const espera = (id: string): FilaUltimo => ({ contacto_id: id, conversacion_id: `chat-${id}`, ultimo: { created_at: hace(0, 2), direccion: "entrante" }, espera: "sin_contestar", escribio: hace(0, 2) });
const visita = (id: string, inicio: string, estado = "agendada", propiedad_id: string | null = "k1"): FilaVisita => ({ id: `v-${id}`, contacto_id: id, propiedad_id, inicio, fin: new Date(Date.parse(inicio) + 3_600_000).toISOString(), estado });
const elegido = (busqueda: string): Elegido => leerDireccion(new URLSearchParams(busqueda));
const ids = (filas: { c: { id: string } }[]) => filas.map((f) => f.c.id);

describe("la dirección de la lista", () => {
  it("las direcciones viejas llevan a su filtro de hoy", () => {
    expect(elegido("etapa=negociando")).toMatchObject({ ver: "negociando", etapa: "" });
    expect(elegido("etapa=cerrado").ver).toBe("cerrados");
    expect(elegido("etapa=perdido").ver).toBe("perdidos");
    expect(elegido("etapa=visita")).toMatchObject({ ver: "", etapa: "visita" });
    expect(elegido("ver=atencion&tipo=compras&q=laura")).toMatchObject({ ver: "atencion", tipo: "compras", q: "laura" });
  });

  it("lo que no existe se ignora", () => {
    expect(elegido("ver=nada&tipo=x&etapa=y&orden=z&vista=w&falta=v")).toEqual({ ver: "", etapa: "", tipo: "", falta: "", orden: "", q: "", vista: null });
  });

  it("cambiar un filtro no borra la búsqueda, el tipo ni el orden de la tabla", () => {
    expect(direccionCon("q=ana&tipo=compras&t-orden=valor%3Adesc", { ver: "hoy" })).toBe("/panel/clientes?q=ana&tipo=compras&t-orden=valor%3Adesc&ver=hoy");
    expect(direccionCon("q=ana&ver=hoy", { q: "" })).toBe("/panel/clientes?ver=hoy");
  });

  it("un filtro reemplaza al otro, también al que venía de un enlace viejo", () => {
    expect(direccionCon("etapa=visita&q=ana", { ver: "enfrian" })).toBe("/panel/clientes?q=ana&ver=enfrian");
    expect(direccionCon("ver=hoy", { falta: "nombre" })).toBe("/panel/clientes?falta=nombre");
    expect(direccionCon("falta=nombre", { ver: "" })).toBe("/panel/clientes");
  });

  it("al buscar, filtrar u ordenar se empieza de nuevo por las primeras filas; al pasar al tablero y volver, no", () => {
    const conMas = "t-hasta=150&t-orden=valor%3Adesc";
    for (const cambio of [{ ver: "hoy" }, { falta: "nombre" }, { etapa: "" }, { tipo: "compras" }, { q: "ana" }, { orden: "nuevos" }] as const) expect(direccionCon(conMas, cambio)).not.toContain("hasta");
    expect(direccionCon(conMas, { q: "ana" })).toBe("/panel/clientes?t-orden=valor%3Adesc&q=ana");
    expect(direccionCon(conMas, { vista: "tablero" })).toBe("/panel/clientes?t-hasta=150&t-orden=valor%3Adesc&vista=tablero");
  });
});

describe("el orden y los filtros", () => {
  const clientes = [
    fila("6", { nombre: "Tranquila", seguimiento_fecha: "2026-12-28" }),
    fila("5", { nombre: "Se enfría", etapa_at: hace(20) }),
    fila("4", { nombre: "Sin paso" }),
    fila("3", { nombre: "De hoy", seguimiento_fecha: "2026-12-23" }),
    fila("2", { nombre: "Atrasada", seguimiento_fecha: "2026-12-19", etapa_at: hace(20) }),
    fila("1", { nombre: "Te espera" }),
    fila("7", { nombre: "Cerró", etapa: "cerrado", cierre_at: hace(40) }),
    fila("8", { nombre: "Se perdió", etapa: "perdido" }),
  ];
  const filas = armar(clientes, { chats: [espera("1")] });

  it("te esperan → atrasados → de hoy → sin próximo paso → se enfrían → el resto; al final los que cerraron y los perdidos", () => {
    expect(ids(filas)).toEqual(["1", "2", "3", "4", "5", "6", "7", "8"]);
  });

  it("dentro de cada grupo, el más interesado primero", () => {
    const [a, b] = armar([fila("1"), fila("2", { etapa: "negociando", propiedad_interes_id: "k1", oferta_monto: 480_000, oferta_moneda: "USD" })]);
    expect([a!.c.id, b!.c.id]).toEqual(["2", "1"]);
  });

  it("cuenta cada filtro", () => {
    expect(contar(filas, "")).toMatchObject({ "": 6, esperan: 1, hoy: 2, "sin-paso": 2, enfrian: 2, visita: 0, negociando: 0, cerrados: 1, perdidos: 1, atencion: 3 });
  });

  it("te esperan: los mismos que cuentan Inicio y Chats, también quien ya cerró o se perdió y vuelve a escribir", () => {
    const lista = armar([fila("1"), fila("2", { etapa: "cerrado", cierre_precio: 400_000, cierre_at: hace(30) }), fila("3", { etapa: "perdido" }), fila("4", { etapa: "perdido" })], { chats: [espera("1"), espera("2"), espera("3")] });
    expect(contar(lista, "")).toMatchObject({ "": 1, esperan: 3, cerrados: 1, perdidos: 2 });
    expect(ids(lista.filter((f) => pasaFiltro(f, elegido("ver=esperan"))))).toEqual(["1", "2", "3"]);
  });

  it("para hoy: la visita de hoy y la que falta anotar también, aunque lo primero sea contestarle", () => {
    const hoy = armar([fila("1"), fila("2"), fila("3")], { chats: [espera("1")], visitas: [visita("1", hace(0, -4)), visita("2", hace(1)), visita("3", hace(-3))] });
    expect(ids(hoy.filter((f) => f.filtros.includes("hoy")))).toEqual(["1", "2"]);
    expect(ids(hoy.filter((f) => f.filtros.includes("visita"))).sort()).toEqual(["1", "3"]);
  });

  it("nuevos este mes: los que cuenta Inicio, también si ya cerraron o se perdieron, y por la hora de Costa Rica", () => {
    // El 1 de diciembre a las 5:30 a. m. en Londres todavía es 30 de noviembre en Costa Rica.
    const clientes = [
      fila("1", { created_at: "2026-12-01T06:30:00Z" }),
      fila("2", { created_at: "2026-12-01T05:30:00Z" }),
      fila("3", { created_at: "2026-12-10T15:00:00Z", etapa: "perdido", motivo_perdida: "Compró otra" }),
      fila("4", { created_at: "2026-12-11T15:00:00Z", etapa: "cerrado", cierre_precio: 400_000, cierre_at: "2026-12-20T15:00:00Z" }),
      fila("5", { created_at: "2026-11-10T15:00:00Z", etapa: "perdido" }),
    ];
    const lista = armar(clientes);
    const nuevos = lista.filter((f) => pasaFiltro(f, elegido("ver=nuevos")));
    expect(ids(nuevos).sort()).toEqual(["1", "3", "4"]);
    expect(contar(lista, "").nuevos).toBe(3);
    const cartera = armarCartera({ clientes, casas: CASAS, visitas: [], chats: [], comisionPct: 5, zona: ZONA, ahora: AHORA });
    expect(cifrasInicio(cartera, [], AHORA, ZONA).nuevos.valor).toBe("3");
  });

  it("al buscar se mira en todas las etapas; con un filtro puesto, solo en ese", () => {
    const ver = (busqueda: string) => ids(filas.filter((f) => pasaFiltro(f, elegido(busqueda))));
    expect(ver("")).toHaveLength(6);
    expect(ver("q=perd")).toHaveLength(8);
    expect(ver("ver=hoy&q=a")).toEqual(["2", "3"]);
    expect(ver("etapa=interesado")).toHaveLength(6);
  });

  it("se encuentra sin tildes y por teléfono, correo, zona, casa y notas", () => {
    const f = una({ nombre: "Natalia Quesada", telefono: "+50688000015", busca: { zonas: ["Río Oro"], tipo: "casa" }, propiedad_interes_id: "k1" }, { mas: { "1": { email: "nati@example.com", notas: "Tiene dos perros" } } });
    for (const q of ["natalia", "8800 0015", "88000015", "nati@", "rio oro", "DP-1", "escazu casa", "perros"]) expect(coincide(f.texto, q), q).toBe(true);
    expect(coincide(f.texto, "heredia")).toBe(false);
  });

  it("compras y alquileres: quien no lo ha dicho solo sale en Todos", () => {
    const [compra, alquila, sinDecir] = [una({ busca: { operacion: "venta" } }), una({ propiedad_interes_id: "k2" }), una({})];
    expect([compra, alquila, sinDecir].map((f) => [esDelTipo(f!, "compras"), esDelTipo(f!, "alquileres"), esDelTipo(f!, "")])).toEqual([
      [true, false, true],
      [false, true, true],
      [false, false, true],
    ]);
  });

  it("en el teléfono: por valor (cada moneda en su grupo), por días sin contacto o por los más nuevos", () => {
    const f = armar(
      [
        fila("1", { propiedad_interes_id: "k3", created_at: hace(3) }),
        fila("2", { propiedad_interes_id: "k1", created_at: hace(9) }),
        fila("3", { propiedad_interes_id: "k2", created_at: hace(1) }),
        fila("4", { created_at: hace(5) }),
      ],
      { mas: { "2": { mensaje: { cuando: hace(2), de: "cliente" } }, "3": { mensaje: { cuando: hace(8), de: "cliente" } } } },
    );
    expect(ids(ordenar(f, "valor"))).toEqual(["2", "1", "3", "4"]);
    expect(ids(ordenar(f, "contacto")).slice(0, 2)).toEqual(["3", "2"]);
    expect(ids(ordenar(f, "nuevos"))).toEqual(["3", "1", "4", "2"]);
    expect(ordenar(f, "")).toBe(f);
  });
});

describe("lo que dice cada fila", () => {
  it("vale lo que ofreció; si no, el precio de su casa; si no, su presupuesto, que no se suma", () => {
    const oferta = una({ propiedad_interes_id: "k1", oferta_monto: 480_000, oferta_moneda: "USD" });
    expect(oferta.valor).toMatchObject({ texto: "$480.000", de: "oferta", alMes: false, comision: "$24.000" });
    expect(una({ propiedad_interes_id: "k1" }).valor).toMatchObject({ texto: "$500.000", de: "casa", comision: "$25.000" });
    expect(una({ propiedad_interes_id: "k2" }).valor).toMatchObject({ texto: "$2.800", alMes: true, comision: "$2.800" });
    const presupuesto = una({ busca: { presupuesto_max: 300_000, moneda: "USD" } });
    expect(presupuesto.valor).toMatchObject({ texto: "$300.000", de: "presupuesto", comision: null });
    expect(totalesActivos([presupuesto])).toEqual({ ventas: { USD: 0, CRC: 0 }, rentas: { USD: 0, CRC: 0 }, comision: { USD: 0, CRC: 0 } });
    expect(una({}).valor).toBeNull();
    // Con centavos, igual que en su ficha.
    expect(una({ propiedad_interes_id: "k1", oferta_monto: "348750.50", oferta_moneda: "USD" }).valor).toMatchObject({ texto: "$348.750,50", comision: "$17.437,53" });
  });

  it("el último contacto es un mensaje o algo que se anotó de hablar con él, lo más nuevo", () => {
    const con = (mas: Partial<MasDelCliente>) => una({}, { mas: { "1": mas } }).contacto;
    expect(con({ mensaje: { cuando: hace(0, 2), de: "cliente" } })).toMatchObject({ texto: "Te escribió", hace: "hace 2 h" });
    expect(con({ mensaje: { cuando: hace(3), de: "corredor" } })).toMatchObject({ texto: "Le escribiste", hace: "hace 3 días" });
    expect(con({ mensaje: { cuando: hace(3), de: "asistente" } })).toMatchObject({ texto: "Patty le escribió" });
    // Un nombre larguísimo no cabe en su columna: basta el primero.
    expect(una({}, { mas: { "1": { mensaje: { cuando: hace(3), de: "asistente" } } }, asistente: "Valentina Guadalupe de Deluxe" }).contacto).toMatchObject({ texto: "Valentina le escribió" });
    expect(con({ mensaje: { cuando: hace(3), de: "cliente" }, anotado: { cuando: hace(1), tipo: "llamada" } })).toMatchObject({ texto: "Llamaste", hace: "ayer" });
    // Cambiarlo de etapa no es hablar con él; una visita que se hizo, sí, y una que no, no.
    expect(una({ etapa_at: hace(0) }).contacto).toBeNull();
    expect(una({}, { visitas: [visita("1", hace(4), "realizada")] }).contacto).toMatchObject({ texto: "Se vieron", hace: "hace 4 días" });
    expect(una({}, { visitas: [visita("1", hace(4), "no_asistio")] }).contacto).toBeNull();
  });

  it("la casa que le interesa dice quién más la quiere; la visitada, que la visitó; la que viene, que la va a ver", () => {
    const [a] = armar([fila("1", { propiedad_interes_id: "k1" }), fila("2", { nombre: "Laura", propiedad_interes_id: "k1" }), fila("3", { propiedad_interes_id: "k1", etapa: "perdido" })]);
    expect(a!.casa).toMatchObject({ titulo: "Casa en Escazú", como: "interes", otros: ["Laura"] });
    expect(una({}, { visitas: [visita("1", hace(4), "realizada")] }).casa).toMatchObject({ como: "visito", otros: [] });
    expect(una({}, { visitas: [visita("1", hace(-2))] }).casa).toMatchObject({ como: "vera" });
    expect(una({ propiedad_interes_id: "k1" }, { casas: [{ ...CASA, estado: "vendida" }] }).casa).toMatchObject({ aviso: "Ya se vendió" });
  });

  it("el próximo paso lleva al chat o a la visita; el recordatorio se resuelve ahí mismo", () => {
    expect(una({}, { chats: [espera("1")] })).toMatchObject({ irAlPaso: "/panel/conversaciones/chat-1", paso: { texto: "Contéstale", tono: "rojo" } });
    // De dos visitas, la que viene primero.
    const conDos = una({}, { visitas: [{ ...visita("1", hace(-5)), id: "v-otra" }, visita("1", hace(-1))] });
    expect(conDos).toMatchObject({ irAlPaso: "/panel/agenda/visita/v-1", visita: "v-1", vienen: ["jueves 24 de diciembre, 9:00 a. m.", "lunes 28 de diciembre, 9:00 a. m."] });
    expect(una({ seguimiento_fecha: "2026-12-23", seguimiento_nota: "Mandarle el plano" })).toMatchObject({ irAlPaso: null, paso: { texto: "Mandarle el plano", detalle: "hoy" } });
  });

  it("dice de dónde vino con las palabras de su ficha", () => {
    expect([una({ origen: "referido" }).origen, una({ origen: "otro" }).origen]).toEqual(["Recomendado", "Llamada o en persona"]);
  });

  it("la hora no se parte en dos renglones", () => {
    expect(sinPartirHora("Visita mañana, 9:00 a. m.")).toBe("Visita mañana, 9:00\u00a0a.\u00a0m.");
    expect(sinPartirHora("Llamar a. m. o en la tarde")).toBe("Llamar a. m. o en la tarde");
    expect(porPartes("hasta $520.000 · 3 cuartos")).toBe("hasta\u00a0$520.000 · 3\u00a0cuartos");
  });

  it("la visita que ya pasó se anota ahí mismo, con «¿Cómo te fue?»", () => {
    expect(una({}, { visitas: [visita("1", hace(1))] }).porAnotar).toEqual({
      id: "v-1",
      estado: "agendada",
      cliente: { id: "1", nombre: "Cliente 1" },
      casa: "Casa en Escazú",
      cuando: "martes 22 de diciembre, 9:00 a. m.",
      comoFue: null,
    });
    expect(una({}, { visitas: [visita("1", hace(1), "realizada")] }).porAnotar).toBeNull();
    // La que está pasando todavía no se pregunta.
    expect(una({}, { visitas: [visita("1", hace(0, 0.5))] }).porAnotar).toBeNull();
  });

  it("un cierre dice cuánto tardó, y si es de este mes en la hora de Costa Rica", () => {
    const f = una({ etapa: "cerrado", created_at: hace(60), cierre_at: "2026-12-01T03:00:00Z", cierre_precio: 372_000, cierre_comision: 18_600, cierre_moneda: "USD", cierre_propiedad_id: "k1" });
    // Las 9:00 p. m. del 30 de noviembre.
    expect(f.cierre).toMatchObject({ casa: { titulo: "Casa en Escazú" }, precio: "$372.000", comision: "$18.600", dia: "2026-11-30", fecha: "30 nov", tardo: 37, esteMes: false, alMes: false });
    expect(una({ etapa: "cerrado", created_at: hace(1), cierre_at: "2025-12-23T15:00:00Z" }).cierre).toMatchObject({ tardo: null, fecha: "23 dic 2025" });
  });

  it("un perdido dice cuántas casas le sirven hoy y si volvió a escribir", () => {
    const f = una({ etapa: "perdido", etapa_at: hace(10), motivo_perdida: "Ya no contesta", busca: { operacion: "venta", zonas: ["Escazú"] } }, { mas: { "1": { escribio: hace(2) } } });
    expect(f.perdida).toEqual({ motivo: "Ya no contesta", cuando: "hace 10 días", esteMes: true, lesSirven: 1, volvio: "hace 2 días" });
    expect(una({ etapa: "perdido", etapa_at: hace(1) }, { mas: { "1": { escribio: hace(2) } } }).perdida).toMatchObject({ volvio: null, lesSirven: 0 });
  });

  it("el que volvió a escribir sale de primero en Perdidos", () => {
    const f = armar([fila("1", { etapa: "perdido", etapa_at: hace(1) }), fila("2", { etapa: "perdido", etapa_at: hace(30) })], { mas: { "2": { escribio: hace(2) } } });
    expect(ids(f)).toEqual(["2", "1"]);
  });
});

describe("lo que busca, en dos renglones", () => {
  it("de quien alquila se dice; comprar, solo si es lo único que se sabe", () => {
    expect(loQuePide({ operacion: "alquiler", tipo: "casa", zonas: ["Escazú"], presupuesto_max: 2500, habitaciones: 3 })).toEqual({ que: "alquilar casa en Escazú", cuanto: "hasta $2.500 · 3 cuartos", cuartos: "3 cuartos" });
    expect(loQuePide({ operacion: "venta", tipo: "casa", zonas: ["Escazú", "Santa Ana"] })).toEqual({ que: "casa en Escazú, Santa Ana", cuanto: null, cuartos: null });
    expect(loQuePide({ operacion: "venta", zonas: ["Belén"] })).toEqual({ que: "comprar en Belén", cuanto: null, cuartos: null });
    expect(loQuePide({ zonas: ["Belén"] })).toEqual({ que: "en Belén", cuanto: null, cuartos: null });
  });
  it("con solo el presupuesto, ese es el primer renglón; sin nada, nada", () => {
    expect(loQuePide({ presupuesto_max: 90000000, moneda: "CRC" })).toEqual({ que: "hasta ₡90.000.000", cuanto: null, cuartos: null });
    expect(loQuePide({})).toBeNull();
  });
});

describe("cuánto suman", () => {
  it("cada moneda en su renglón", () => {
    expect(porMoneda({ USD: 1100000, CRC: 172000000 })).toEqual(["$1.100.000", "₡172.000.000"]);
    expect(porMoneda({ USD: 0, CRC: 500000 })).toEqual(["₡500.000"]);
    expect(porMoneda({ USD: 0, CRC: 0 })).toEqual([]);
  });
  it("una casa se cuenta una vez, las rentas van aparte y las monedas no se mezclan", () => {
    const f = armar([fila("1", { propiedad_interes_id: "k1" }), fila("2", { propiedad_interes_id: "k1", etapa: "negociando", oferta_monto: 480_000 }), fila("3", { propiedad_interes_id: "k2" }), fila("4", { propiedad_interes_id: "k3" }), fila("5", { etapa: "perdido", propiedad_interes_id: "k1" })]);
    expect(totalesActivos(f)).toEqual({ ventas: { USD: 480_000, CRC: 185_000_000 }, rentas: { USD: 2_800, CRC: 0 }, comision: { USD: 26_800, CRC: 9_250_000 } });
  });

  it("una casa que ya se vendió o se alquiló no suma en los totales ni deja comisión en la fila o en el archivo", () => {
    const casas: FilaCasa[] = [{ ...CASA, estado: "vendida" }, { ...RENTA, estado: "alquilada" }, COLONES];
    const f = armar([fila("1", { propiedad_interes_id: "k1", etapa: "negociando", oferta_monto: 480_000 }), fila("2", { propiedad_interes_id: "k2" }), fila("3", { propiedad_interes_id: "k3", etapa: "negociando" })], { casas });
    expect(totalesActivos(f)).toEqual({ ventas: { USD: 0, CRC: 185_000_000 }, rentas: { USD: 0, CRC: 0 }, comision: { USD: 0, CRC: 9_250_000 } });
    // Da lo mismo que Inicio: los que están negociando, cada casa una vez.
    const inicio = totalesCartera(f.map((x) => x.c));
    const { ventas, rentas, comision } = totalesActivos(f.filter((x) => x.c.etapa === "negociando"));
    expect(comision).toEqual(inicio.comisionPosible);
    expect(inicio.etapas.negociando).toEqual({ n: 2, ventas, rentas });
    const [vendida, alquilada, sigue] = ["1", "2", "3"].map((id) => f.find((x) => x.c.id === id)!);
    expect([vendida!.casa?.aviso, alquilada!.casa?.aviso, sigue!.casa?.aviso]).toEqual(["Ya se vendió", "Ya se alquiló", null]);
    expect([vendida!.valor?.comision, alquilada!.valor?.comision, sigue!.valor?.comision]).toEqual([null, null, "₡9.250.000"]);
    expect(paraExcel([vendida!])).toContain("Casa en Escazú (ya se vendió);DP-1;480000;;Dólares");
  });

  it("los cerrados suman el precio final y la comisión", () => {
    const f = armar([
      fila("1", { etapa: "cerrado", cierre_at: hace(5), cierre_precio: 372_000, cierre_comision: 18_600, cierre_moneda: "USD", cierre_propiedad_id: "k1" }),
      fila("2", { etapa: "cerrado", cierre_at: hace(6), cierre_precio: 3_400, cierre_comision: 3_400, cierre_moneda: "USD", cierre_propiedad_id: "k2" }),
      fila("3", { etapa: "cerrado", cierre_at: hace(7), cierre_precio: 96_000_000, cierre_comision: 4_800_000, cierre_moneda: "CRC" }),
    ]);
    expect(totalesCerrados(f)).toEqual({ ventas: { USD: 372_000, CRC: 96_000_000 }, rentas: { USD: 3_400, CRC: 0 }, comision: { USD: 22_000, CRC: 4_800_000 } });
  });
});

describe("datos por completar", () => {
  it("dice qué falta de cada uno", () => {
    const f = armar([
      fila("1", { nombre: null }),
      fila("2", { busca: { presupuesto_max: 200_000 } }),
      fila("3", { etapa: "cerrado", cierre_at: hace(5) }),
      fila("4", { etapa: "perdido", nombre: null }),
      fila("5", { etapa: "negociando", oferta_monto: 100_000 }),
    ]);
    const falta = Object.fromEntries(f.map((x) => [x.c.id, x.faltas]));
    // A un perdido ya no hace falta averiguarle el nombre, ni el presupuesto a quien ya ofreció.
    expect(falta).toEqual({ "1": ["nombre", "presupuesto"], "2": [], "3": ["comision"], "4": ["motivo"], "5": [] });
    expect(contarFaltas(f)).toEqual({ repetidos: 0, nombre: 1, presupuesto: 1, comision: 1, motivo: 1 });
  });

  it("una comisión de cero ya está anotada, igual que en Resultados: no se vuelve a pedir", () => {
    const f = una({ etapa: "cerrado", cierre_at: hace(5), cierre_precio: 372_000, cierre_comision: 0, cierre_moneda: "USD", cierre_propiedad_id: "k1" });
    expect(f.faltas).toEqual([]);
    expect(f.cierre).toMatchObject({ precio: "$372.000", comision: "$0" });
    expect(paraExcel([f])).toContain("372000;0;Dólares");
  });

  it("repetidos: el mismo correo o el mismo nombre completo; se queda la ficha de quien va más adelante", () => {
    const clientes = armar([
      fila("1", { nombre: "Natalia Quesada", etapa: "nuevo" }),
      fila("2", { nombre: "NATALIA  Quésada", etapa: "visita" }),
      fila("3", { nombre: "Ana" }),
      fila("4", { nombre: "Ana" }),
      fila("5", { nombre: "Otro Nombre" }),
    ]).map((f) => f.c);
    const correo = (email: string) => ({ ...nada, email });
    expect(posiblesRepetidos(clientes, new Map())).toEqual([{ a: "2", b: "1", por: "nombre" }]);
    const conCorreo = posiblesRepetidos(clientes, new Map([["1", correo("n@example.com")], ["2", correo("N@example.com")], ["3", correo("a@example.com")], ["5", correo("a@example.com")]]));
    expect(conCorreo).toHaveLength(2);
    expect(conCorreo).toContainEqual({ a: "2", b: "1", por: "correo" });
  });
});

describe("el teléfono que ya es de alguien", () => {
  const clientes = [{ telefono: "+50688000015" }, { telefono: "+13055550199" }];
  it("lo reconoce escrito de cualquier forma", () => {
    for (const t of ["8800 0015", "88000015", "+506 8800-0015", "506 88000015"]) expect(conEseTelefono(clientes, t), t).toBe(clientes[0]);
    expect(conEseTelefono(clientes, "+1 (305) 555-0199")).toBe(clientes[1]);
  });
  it("con el número a medias, o de otra persona, no dice nada", () => {
    for (const t of ["", "0015", "8800 001", "8800 0016"]) expect(conEseTelefono(clientes, t), t).toBeNull();
  });
});

describe("la ronda de llamadas", () => {
  it("llama a los de hoy, los atrasados y los que se enfrían, no a quien ya tiene su visita o su recordatorio puesto", () => {
    const f = armar([fila("1", { seguimiento_fecha: "2026-12-23" }), fila("2", { etapa_at: hace(20) }), fila("3", { seguimiento_fecha: "2026-12-30", etapa_at: hace(20) }), fila("4", { etapa_at: hace(20) }), fila("5", { etapa: "perdido", seguimiento_fecha: "2026-12-20" })], {
      visitas: [visita("4", hace(-2))],
    });
    expect(ids(paraLlamar(f))).toEqual(["1", "2"]);
  });

  it("dice todos los motivos, lo más urgente primero", () => {
    const f = una({ seguimiento_fecha: "2026-12-19", seguimiento_nota: "Llamarlo por la oferta" }, { chats: [espera("1")] });
    expect(porQueLlamar(f.c, AHORA, ZONA).map((m) => [m.texto, m.detalle])).toEqual([
      ["Contéstale", "hace 2 h"],
      ["Llamarlo por la oferta", "atrasado 4 días"],
    ]);
  });
});

describe("por qué está tibio", () => {
  it("las razones siguen la frase, sin una mayúscula en medio", () => {
    expect(razonesEnFrase({ razones: ["Tiene visita", "Escribió ayer"] })).toBe("tiene visita, escribió ayer");
    expect(razonesEnFrase({ razones: [] })).toBe("");
  });
});

describe("el archivo de Excel", () => {
  const abrir = (csv: string) => csv.replace("\uFEFF", "").trimEnd().split("\r\n");

  it("lleva lo que se ve, con los decimales con coma y las fechas como se escriben aquí", () => {
    const [titulos, primera] = abrir(paraExcel(armar([fila("1", { nombre: "Peña; Muñoz", propiedad_interes_id: "k1", oferta_monto: 480_000.5, oferta_moneda: "USD", seguimiento_fecha: "2026-12-28" })])));
    expect(titulos!.split(";").slice(0, 3)).toEqual(["Nombre", "Teléfono", "Correo"]);
    expect(primera).toContain('"Peña; Muñoz";+506 8888 0001;');
    expect(primera).toContain(";480000,5;24000,03;Dólares;No;");
    expect(primera).toContain(";28/12/2026");
  });

  it("solo lleva las columnas que aplican", () => {
    const titulos = (f: ReturnType<typeof armar>) => abrir(paraExcel(f))[0]!;
    expect(titulos(armar([fila("1")]))).not.toMatch(/Precio final|Por qué se perdió/);
    expect(titulos(armar([fila("1", { etapa: "cerrado", cierre_at: hace(3) })]))).toContain("Precio final");
    expect(titulos(armar([fila("1", { etapa: "perdido" })]))).toContain("Por qué se perdió");
  });
});
