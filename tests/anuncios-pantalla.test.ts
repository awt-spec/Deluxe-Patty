import { describe, expect, it } from "vitest";
import {
  accionesDe,
  accionPrincipal,
  casasParaPreparar,
  clientesDelAnuncio,
  cuandoVence,
  direccionDe,
  enVista,
  escribieronPorSemana,
  leerLista,
  leerVer,
  leerVista,
  personasDe,
  plazosDeRenovar,
  precioDe,
  publicadoHace,
  resumenAnuncios,
  resumenCorto,
  seLlegoAPublicar,
  tramoSemanas,
  VISTAS,
  type VisitaDeAnuncio,
} from "@/lib/anuncios/pantalla";
import type { LlegadaPorEnlace } from "@/lib/anuncios/llegadas";
import { rendimientoAnuncios, type AnuncioGuardado, type CasaDeAnuncio, type ClienteDeAnuncio, type DatosRendimiento } from "@/lib/anuncios/rendimiento";

// Lo que deciden la pantalla de Anuncios y la página de cada uno: filtros, resumen, qué se ofrece hacer, quiénes son los de cada
// cifra y de qué casa preparar otro. Los anuncios salen de `rendimientoAnuncios`, como en la pantalla.

const hoy = "2026-12-23";
const desde = new Date("2026-11-23T06:00:00Z");
const ZONA = "America/Costa_Rica";
const anuncio = (x: Partial<AnuncioGuardado> = {}): AnuncioGuardado => ({
  id: "a1",
  referencia: "ESC7K2",
  titulo: "Escazú con piscina",
  url: "https://www.encuentra24.com/costa-rica-es/bienes-raices/1",
  estado: "activo",
  publicado_en: "2026-11-13",
  vence_en: "2027-01-12",
  propiedad_id: "p1",
  ...x,
});
const casa = (x: Partial<CasaDeAnuncio> = {}): CasaDeAnuncio => ({ id: "p1", codigo: "DLX-1", titulo: "Casa Escazú", estado: "activa", operacion: "venta", precio: 1250000, moneda: "USD", url_e24: null, portada: null, ...x });
const cliente = (id: string, x: Partial<ClienteDeAnuncio> = {}): ClienteDeAnuncio => ({
  id,
  anuncio_id: "a1",
  etapa: "interesado",
  created_at: "2026-12-10T15:00:00Z",
  cierre_comision: null,
  cierre_moneda: null,
  cierre_at: null,
  ...x,
});
const calcular = (x: Partial<DatosRendimiento<ClienteDeAnuncio>> = {}) => rendimientoAnuncios({ anuncios: [anuncio()], casas: [casa()], clientes: [], llegadas: [], visitas: [], hoy, desde, ...x });
const uno = (a: Partial<AnuncioGuardado> = {}, c: Partial<CasaDeAnuncio> = {}) => {
  const r = calcular({ anuncios: [anuncio(a)], casas: [casa(c)] });
  return [...r.anuncios, ...r.quitados][0]!;
};
const POR_PUBLICAR = { estado: "borrador", url: null, publicado_en: null, vence_en: null } as const;

describe("los filtros de la lista", () => {
  it("lee el de la dirección; si no viene o no existe, todos", () => {
    expect(leerVista("por-publicar")).toMatchObject({ nombre: "Por publicar", estado: "borrador" });
    for (const v of [undefined, "", "borrador", "eliminado", ["vencidos"]]) expect(leerVista(v).id).toBe("todos");
    expect(leerLista("visitas")).toBe("visitas");
    for (const v of [undefined, "clics", ["cierres"]]) expect(leerLista(v)).toBeNull();
  });

  it("cada uno trae los de su estado, y entre todos no se queda ninguno afuera", () => {
    const { anuncios } = calcular({
      anuncios: [
        anuncio(),
        anuncio({ id: "a2", referencia: "R2", vence_en: "2026-12-01" }),
        anuncio({ id: "a3", referencia: "R3", ...POR_PUBLICAR }),
        anuncio({ id: "a4", referencia: "R4", estado: "pausado" }),
        anuncio({ id: "a5", referencia: "R5", estado: "eliminado" }),
      ],
    });
    const deCada = Object.fromEntries(VISTAS.map((v) => [v.id, enVista(anuncios, v).map((a) => a.id)]));
    expect(deCada).toMatchObject({ publicados: ["a1"], vencidos: ["a2"], "por-publicar": ["a3"], pausados: ["a4"] });
    expect(deCada.todos).toHaveLength(4);
  });
});

describe("el resumen de arriba", () => {
  it("dice cuántos hay y lo que apura", () => {
    const { anuncios } = calcular({
      anuncios: [
        ...["a1", "a2", "a3"].map((id) => anuncio({ id, referencia: id })),
        anuncio({ id: "a4", referencia: "a4", vence_en: "2026-12-25" }),
        anuncio({ id: "a5", referencia: "a5", vence_en: "2026-12-08" }),
        anuncio({ id: "a6", referencia: "a6", ...POR_PUBLICAR }),
      ],
    });
    expect(resumenAnuncios(anuncios)).toEqual(["4 publicados", "1 vencido", "1 vence en 2 días", "1 por publicar"]);
  });

  it("singular, varios por vencer y ninguno publicado", () => {
    const de = (...x: Partial<AnuncioGuardado>[]) => resumenAnuncios(calcular({ anuncios: x.map((a, i) => anuncio({ id: `a${i}`, referencia: `R${i}`, ...a })) }).anuncios);
    expect(de({})).toEqual(["1 publicado"]);
    expect(de({ vence_en: hoy })).toEqual(["1 publicado", "1 vence hoy"]);
    expect(de({ vence_en: hoy }, { vence_en: "2026-12-26" })).toEqual(["2 publicados", "2 vencen en 3 días o menos"]);
    expect(de({ estado: "vencido", vence_en: "2026-12-01" }, { estado: "vencido", vence_en: "2026-12-02" })).toEqual(["ninguno publicado", "2 vencidos"]);
    expect(de()).toEqual(["ninguno publicado"]);
  });
});

describe("lo que se lee de cada uno", () => {
  it("cuándo vence: ámbar con 3 días o menos, rojo si ya pasó; uno pausado o sin publicar no corre prisa", () => {
    const de = (a: Partial<AnuncioGuardado>) => cuandoVence(uno(a));
    expect(de({})).toEqual({ texto: "Vence el 12 de enero", tono: null });
    expect(de({ vence_en: "2026-12-26" })).toEqual({ texto: "Vence en 3 días", tono: "ambar" });
    expect(de({ vence_en: "2026-12-27" }).tono).toBeNull();
    expect(de({ vence_en: "2026-12-22" })).toEqual({ texto: "Venció el 22 de diciembre", tono: "rojo" });
    expect(de({ vence_en: null })).toEqual({ texto: "Sin fecha", tono: null });
    expect(de({ estado: "vencido", vence_en: null })).toEqual({ texto: "Vencido", tono: "rojo" });
    expect(de({ estado: "pausado", vence_en: "2026-12-01" })).toEqual({ texto: "Pausado", tono: null });
    expect(de(POR_PUBLICAR)).toEqual({ texto: "Sin publicar", tono: null });
  });

  it("hace cuánto, el precio y la línea corta", () => {
    expect([null, 0, 1, 40].map(publicadoHace)).toEqual([null, "Publicado hoy", "Publicado ayer", "Publicado hace 40 días"]);
    expect(precioDe(casa())).toBe("$1.250.000");
    expect(precioDe(casa({ operacion: "alquiler", precio: 950000, moneda: "CRC" }))).toBe("₡950.000 al mes");
    expect(precioDe(casa({ precio: null }))).toBeNull();
    expect(resumenCorto(uno())).toBe("Nadie ha escrito");
    expect(resumenCorto(uno(POR_PUBLICAR))).toBe("Todavía nadie lo ve");
    const r = calcular({ clientes: [cliente("c1")], visitas: [] }).anuncios[0]!;
    expect(resumenCorto(r)).toBe("1 escribió");
    expect(resumenCorto({ ...r, escribieron: 5, conVisita: 2 })).toBe("5 escribieron · 2 con visita");
  });

  it("solo abre la dirección de un anuncio de verdad: la del que se descartó sin publicar es la portada", () => {
    expect(direccionDe(uno())).toBe("https://www.encuentra24.com/costa-rica-es/bienes-raices/1");
    for (const url of [null, "https://www.encuentra24.com/costa-rica-es", "javascript:alert(1)", "http://www.encuentra24.com/x"]) expect(direccionDe({ url })).toBeNull();
  });

  it("uno quitado dice si se llegó a publicar: con la portada pero con fecha, sí (los de la demo)", () => {
    const portada = "https://www.encuentra24.com/costa-rica-es";
    expect(seLlegoAPublicar(uno({ estado: "eliminado" }))).toBe(true);
    expect(seLlegoAPublicar(uno({ estado: "eliminado", url: portada }))).toBe(true);
    expect(seLlegoAPublicar(uno({ estado: "eliminado", publicado_en: null }))).toBe(true);
    expect(seLlegoAPublicar(uno({ estado: "eliminado", url: portada, publicado_en: null }))).toBe(false);
  });

  it("los plazos de renovar dicen en qué fecha quedaría", () => {
    expect(plazosDeRenovar(hoy)).toEqual([
      { dias: 30, fecha: "22 de enero de 2027" },
      { dias: 90, fecha: "23 de marzo de 2027" },
      { dias: 180, fecha: "21 de junio de 2027" },
    ]);
  });
});

describe("qué se puede hacer con cada uno", () => {
  const de = (a: Partial<AnuncioGuardado> = {}, c: Partial<CasaDeAnuncio> = {}) => accionesDe(uno(a, c));

  it("según su estado", () => {
    expect(de()).toEqual(["renovar", "fecha", "pausar", "preparar", "abrir", "quitar"]);
    expect(de({ vence_en: "2026-12-01" })).toEqual(["renovar", "fecha", "preparar", "abrir", "quitar"]);
    expect(de({ estado: "pausado" })).toEqual(["reactivar", "renovar", "fecha", "preparar", "abrir", "quitar"]);
    expect(de(POR_PUBLICAR)).toEqual(["publicar", "preparar", "descartar"]);
    expect(de({ estado: "eliminado" })).toEqual([]);
  });

  it("de una casa que ya se vendió o se alquiló no se ofrece volver a mostrarla", () => {
    for (const estado of ["vendida", "alquilada"]) {
      expect(de({}, { estado })).toEqual(["quitar", "pausar", "abrir"]);
      expect(de({ vence_en: "2026-12-01" }, { estado })).toEqual(["quitar", "abrir"]);
      expect(de({ estado: "pausado" }, { estado })).toEqual(["quitar", "abrir"]);
      expect(de(POR_PUBLICAR, { estado })).toEqual(["descartar"]);
    }
  });

  it("de una casa en pausa no se prepara otro texto, y sin casa no se publica", () => {
    expect(de({}, { estado: "inactiva" })).not.toContain("preparar");
    expect(accionesDe(uno({ ...POR_PUBLICAR, propiedad_id: null }))).toEqual(["descartar"]);
  });

  it("la del botón es la que pide, siempre una que se puede hacer", () => {
    const principal = (a: Partial<AnuncioGuardado> = {}, c: Partial<CasaDeAnuncio> = {}) => accionPrincipal(uno(a, c));
    expect(principal()).toBeNull();
    expect(principal({ vence_en: "2026-12-30" })).toBe("renovar");
    expect(principal({ vence_en: "2026-12-31" })).toBeNull();
    expect(principal({ vence_en: "2026-12-01" })).toBe("renovar");
    expect(principal({ estado: "pausado" })).toBe("reactivar");
    expect(principal(POR_PUBLICAR)).toBe("publicar");
    expect(principal({}, { estado: "vendida" })).toBe("quitar");
    expect(principal(POR_PUBLICAR, { estado: "vendida" })).toBe("descartar");
    expect(principal({}, { estado: "inactiva" })).toBe("pausar");
    // Una casa en pausa no pide mostrarse, y sin casa no hay qué publicar.
    expect(principal({ vence_en: "2026-12-01" }, { estado: "inactiva" })).toBeNull();
    expect(principal(POR_PUBLICAR, { estado: "inactiva" })).toBeNull();
    expect(accionPrincipal(uno({ ...POR_PUBLICAR, propiedad_id: null }))).toBeNull();
    expect(principal({ estado: "eliminado" })).toBeNull();
  });
});

describe("quiénes son los de cada cifra", () => {
  const anuncios = [anuncio(), anuncio({ id: "a2", referencia: "SAN4M8", propiedad_id: "p2" }), anuncio({ id: "a3", referencia: "VIE9X1", propiedad_id: "p3", estado: "eliminado" })];
  const casas = [casa(), casa({ id: "p2" }), casa({ id: "p3" })];
  const clientes = [
    cliente("c1"),
    // De antes, pero volvió a escribir por el otro anuncio.
    cliente("c2", { created_at: "2026-03-01T15:00:00Z", etapa: "negociando" }),
    cliente("c3", { created_at: "2026-03-01T15:00:00Z" }),
    cliente("c4", { anuncio_id: "a3", etapa: "cerrado", cierre_comision: 3400, cierre_moneda: "USD", cierre_at: "2026-12-09T17:30:00Z" }),
    cliente("c5", { anuncio_id: "a2", etapa: "cerrado", cierre_comision: 900, cierre_moneda: "USD", cierre_at: "2026-10-01T17:30:00Z", created_at: "2026-09-01T17:30:00Z" }),
  ];
  const llegadas: LlegadaPorEnlace[] = [
    { contacto_id: "c2", referencia: "SAN4M8", created_at: "2026-12-20T15:00:00Z" },
    { contacto_id: "c1", referencia: "SAN4M8", created_at: "2026-12-12T15:00:00Z" },
    { contacto_id: "nadie", referencia: "SAN4M8", created_at: "2026-12-12T15:00:00Z" },
  ];
  const visita = (contacto_id: string, propiedad_id: string, inicio: string, estado = "agendada"): VisitaDeAnuncio => ({ contacto_id, propiedad_id, inicio, estado });
  const visitas = [
    visita("c1", "p1", "2026-12-14T16:00:00Z", "realizada"),
    visita("c1", "p1", "2026-12-28T16:00:00Z"),
    visita("c2", "p1", "2026-12-28T16:00:00Z"),
    visita("c2", "p2", "2026-12-29T16:00:00Z", "cancelada"),
    visita("c3", "p1", "2026-12-15T16:00:00Z"),
  ];
  const r = calcular({ anuncios, casas, clientes, llegadas, visitas });
  const de = (lista: "escribieron" | "visitas" | "cierres") => personasDe(lista, { anuncios: [...r.anuncios, ...r.quitados], llegadas, visitas, desde });

  it("son los mismos que cuenta la cifra: una persona sale una vez y también cuentan los de un anuncio que ya quitó", () => {
    expect(r.cifras).toMatchObject({ escribieron: 3, conVisita: 1, cierres: 1 });
    expect(de("escribieron")).toHaveLength(r.cifras.escribieron);
    expect(de("visitas")).toHaveLength(r.cifras.conVisita);
    expect(de("cierres")).toHaveLength(r.cifras.cierres);
  });

  it("dice por cuáles anuncios y cuándo, lo más reciente primero", () => {
    expect(de("escribieron").map((p) => [p.cliente.id, p.anuncios.map((a) => a.id).sort(), p.cuando])).toEqual([
      ["c2", ["a2"], "2026-12-20T15:00:00Z"],
      ["c1", ["a1", "a2"], "2026-12-12T15:00:00Z"],
      ["c4", ["a3"], "2026-12-10T15:00:00Z"],
    ]);
    expect(de("visitas").map((p) => [p.cliente.id, p.cuando])).toEqual([["c1", "2026-12-28T16:00:00Z"]]);
    expect(de("cierres").map((p) => [p.cliente.id, p.anuncios[0]!.id, p.cuando])).toEqual([["c4", "a3", "2026-12-09T17:30:00Z"]]);
  });
});

describe("los clientes que trajo un anuncio", () => {
  const visita = (contacto_id: string, inicio: string, propiedad_id = "p1"): VisitaDeAnuncio => ({ contacto_id, propiedad_id, inicio, estado: "agendada" });
  const visitas = [visita("c1", "2026-12-14T16:00:00Z"), visita("c1", "2026-12-28T16:00:00Z"), visita("c1", "2027-01-05T16:00:00Z", "p9"), visita("c2", "2026-12-29T16:00:00Z", "p9")];
  const clientes = [
    { ...cliente("c1", { etapa: "visita" }), ultima_actividad_at: "2026-12-20T15:00:00Z" },
    { ...cliente("c2", { etapa: "negociando" }), ultima_actividad_at: null },
    { ...cliente("c3", { etapa: "cerrado" }), ultima_actividad_at: "2026-12-22T15:00:00Z" },
    // Volvió a escribir por este, pero lo trajo otro: su cierre no cuenta aquí.
    { ...cliente("c4", { etapa: "cerrado", anuncio_id: "a9" }), ultima_actividad_at: "2026-12-01T15:00:00Z" },
  ];
  const de = (v: Parameters<typeof clientesDelAnuncio>[2]) => clientesDelAnuncio({ id: "a1", casa: casa(), clientes }, visitas, v);

  it("todos, primero el de contacto más reciente, con su última visita a esa casa", () => {
    expect(de(null).map((x) => [x.cliente.id, x.ultimoContacto.slice(0, 10), x.visita?.inicio ?? null])).toEqual([
      ["c3", "2026-12-22", null],
      ["c1", "2026-12-20", "2026-12-28T16:00:00Z"],
      ["c2", "2026-12-10", null],
      ["c4", "2026-12-01", null],
    ]);
  });

  it("los de cada cifra son los que la cifra cuenta", () => {
    const [a] = rendimientoAnuncios({ anuncios: [anuncio()], casas: [casa()], clientes: clientes.filter((c) => c.anuncio_id === "a1"), llegadas: [], visitas, hoy, desde }).anuncios;
    const ids = (v: Parameters<typeof de>[0]) => de(v).map((x) => x.cliente.id);
    expect([ids("visitas"), ids("negociando"), ids("cerraron")]).toEqual([["c1"], ["c2"], ["c3"]]);
    expect([a!.conVisita, a!.negociando, a!.cerraron]).toEqual([1, 1, 1]);
  });

  it("lo que venga en la dirección y no exista los muestra a todos", () => {
    expect(leerVer("cerraron")).toBe("cerraron");
    for (const v of [undefined, "", "clics", ["visitas"]]) expect(leerVer(v)).toBeNull();
  });
});

describe("la gráfica por semana", () => {
  const ahora = new Date("2026-12-23T18:00:00Z");

  it("son 12 semanas de lunes a lunes, con la de hoy sin terminar", () => {
    const { desde: d, hasta } = tramoSemanas(ahora, ZONA);
    expect(d.toISOString()).toBe("2026-10-05T06:00:00.000Z");
    expect(hasta).toBe(ahora);
    const casillas = escribieronPorSemana({ id: "a1", referencia: "ESC7K2", clientes: [] }, [], ahora, ZONA);
    expect(casillas).toHaveLength(12);
    expect(casillas.at(-1)).toMatchObject({ clave: "2026-12-21", corta: "21 dic", valor: 0 });
  });

  it("cada cliente cuenta una vez, el día en que llegó por ese anuncio", () => {
    const suyos = [cliente("c1"), cliente("c2", { anuncio_id: "a9", created_at: "2026-10-06T15:00:00Z" }), cliente("viejo", { created_at: "2026-01-01T15:00:00Z" })];
    const llegadas: LlegadaPorEnlace[] = [
      { contacto_id: "c2", referencia: "ESC7K2", created_at: "2026-12-22T15:00:00Z" },
      { contacto_id: "c2", referencia: "ESC7K2", created_at: "2026-12-15T15:00:00Z" },
      { contacto_id: "c1", referencia: "ESC7K2", created_at: "2026-12-22T15:00:00Z" },
      { contacto_id: "c2", referencia: "OTRA", created_at: "2026-10-06T15:00:00Z" },
    ];
    const casillas = escribieronPorSemana({ id: "a1", referencia: "ESC7K2", clientes: suyos }, llegadas, ahora, ZONA);
    expect(casillas.filter((c) => c.valor).map((c) => [c.clave, c.valor])).toEqual([
      ["2026-12-07", 1],
      ["2026-12-14", 1],
    ]);
  });
});

describe("de cuál casa preparar un anuncio", () => {
  it("primero las que no tienen; las que ya están en Encuentra24, al final; ninguna que no se ofrezca", () => {
    const casas = [
      casa({ id: "p1", titulo: "Con anuncio" }),
      casa({ id: "p2", titulo: "Zapote sin nada", operacion: "alquiler", precio: 1800, estado: "reservada" }),
      casa({ id: "p3", titulo: "Ávila sin nada", precio: null }),
      casa({ id: "p4", titulo: "Con texto" }),
      casa({ id: "p5", titulo: "Publicada por su cuenta", url_e24: "https://www.encuentra24.com/costa-rica-es/9" }),
      casa({ id: "p6", titulo: "Quitó el que tenía" }),
      casa({ id: "p7", estado: "vendida" }),
      casa({ id: "p8", estado: "inactiva" }),
    ];
    const { anuncios, quitados } = calcular({
      casas,
      anuncios: [
        anuncio(),
        anuncio({ id: "a4", referencia: "R4", propiedad_id: "p4", ...POR_PUBLICAR }),
        anuncio({ id: "a5", referencia: "R5", propiedad_id: "p4" }),
        anuncio({ id: "a6", referencia: "R6", propiedad_id: "p6", estado: "eliminado" }),
      ],
    });
    expect(casasParaPreparar(casas, [...anuncios, ...quitados]).map((c) => [c.nombre, c.grupo, c.detalle])).toEqual([
      ["Ávila sin nada", "Sin anuncio", "DLX-1 · Venta"],
      ["Quitó el que tenía", "Sin anuncio", "DLX-1 · Venta · $1.250.000"],
      ["Zapote sin nada", "Sin anuncio", "DLX-1 · Alquiler · $1.800 al mes · Reservada"],
      ["Con texto", "Con texto por publicar", "DLX-1 · Venta · $1.250.000"],
      ["Con anuncio", "Ya tienen anuncio", "DLX-1 · Venta · $1.250.000"],
      ["Publicada por su cuenta", "Ya tienen anuncio", "DLX-1 · Venta · $1.250.000"],
    ]);
  });
});
