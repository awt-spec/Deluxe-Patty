import { describe, expect, it } from "vitest";
import { totalesCasas } from "@/lib/crm/casas";
import {
  anuncioCorto,
  casasParaExcel,
  clavePrecio,
  clavesDeOrden,
  contarAtencion,
  contraLaLista,
  datosCortos,
  datosEnUnaLinea,
  diasDe,
  cuantasFichas,
  direccionConCasas,
  direccionConMasFichas,
  enFicha,
  enPestana,
  faltaCorta,
  hoyEn,
  interesDe,
  leerDireccionCasas,
  medidasCortas,
  opcionesDe,
  ordenarCasasPor,
  pasaFiltros,
  pestanaDe,
  precioElegido,
  quedoAbierto,
  resumenCartera,
  rutaDelAnuncio,
  SIN_FILTROS,
  sumarCasas,
  textoParaBuscar,
  visitasDe,
} from "@/lib/crm/lista-casas";
import { coincide } from "@/lib/panel/formato-panel";
import { AHORA, ZONA, anuncio, armar, casa, cliente, dia, hace, una, visita } from "./casas-base";

const leer = (q: string) => leerDireccionCasas(new URLSearchParams(q));
const x = hoyEn(AHORA, ZONA);
const NADIE = new Set<string>();
/** Los espacios que no se parten, como espacios. */
const plano = <T,>(v: T): T => JSON.parse(JSON.stringify(v).replaceAll("\u00a0", " ")) as T;

describe("lo que pide la dirección", () => {
  it("sin nada, las que están en oferta; al buscar, todas", () => {
    expect(pestanaDe(leer(""))).toBe("oferta");
    expect(pestanaDe(leer("q=laura"))).toBe("todas");
    expect(pestanaDe(leer("q=laura&ver=oferta"))).toBe("oferta");
    expect(pestanaDe(leer("ver=cerradas"))).toBe("cerradas");
  });

  it("las direcciones de antes siguen valiendo", () => {
    expect(leer("ver=alquiler")).toMatchObject({ ver: "oferta", operacion: "alquiler" });
    expect(leer("ver=venta")).toMatchObject({ ver: "oferta", operacion: "venta" });
    expect(leer("ver=todas").ver).toBe("todas");
    expect(leer("u=1")).toMatchObject({ atender: "ubicacion", u: 1 });
    expect(leer("vista=lista").vista).toBeNull();
  });

  it("lo que no se entiende se ignora", () => {
    expect(leer("ver=x&atender=y&operacion=z&cuartos=9&desde=-3&hasta=1e9&orden=w&u=-2&vista=mapa")).toMatchObject({ ...SIN_FILTROS, orden: "", vista: null });
  });

  it("un precio al revés se entiende igual, sin cambiarle de lugar lo que está escribiendo", () => {
    const e = leer("desde=600000&hasta=400000");
    expect(e).toMatchObject({ desde: 600_000, hasta: 400_000 });
    expect(precioElegido(e)).toBe("$400.000 a $600.000");
    expect(pasaFiltros(una({}), e)).toBe(true);
    expect(pasaFiltros(una({ casas: [casa({ precio: 700_000 })] }), e)).toBe(false);
  });

  it("dice el precio elegido en su moneda", () => {
    expect(precioElegido(leer(""))).toBeNull();
    expect(precioElegido(leer("desde=200000"))).toBe("Desde $200.000");
    expect(precioElegido(leer("hasta=95000000&moneda=CRC"))).toBe("Hasta ₡95.000.000");
  });

  it("cambiar una cosa deja las demás y quita lo que ya no va", () => {
    expect(direccionConCasas("ver=alquiler", { operacion: "" })).toBe("/panel/propiedades?ver=oferta");
    expect(direccionConCasas("operacion=venta&t-orden=precio:desc", { zona: "Escazú" })).toBe("/panel/propiedades?operacion=venta&t-orden=precio%3Adesc&zona=Escaz%C3%BA");
    // La pestaña y lo que pide atención son el mismo lugar.
    expect(direccionConCasas("ver=pausadas", { atender: "fria" })).toBe("/panel/propiedades?atender=fria");
    expect(direccionConCasas("atender=ubicacion&u=2", { ver: "cerradas" })).toBe("/panel/propiedades?ver=cerradas");
    expect(direccionConCasas("atender=ubicacion&u=2", { ...SIN_FILTROS })).toBe("/panel/propiedades");
    // La moneda sola no filtra nada: no estorba en la dirección.
    expect(direccionConCasas("", { moneda: "CRC" })).toBe("/panel/propiedades");
    expect(leer(direccionConCasas("", { moneda: "CRC", hasta: 95_000_000 }).split("?")[1]!)).toMatchObject({ moneda: "CRC", hasta: 95_000_000 });
  });
});

describe("cuántas fichas se ven", () => {
  const hasta = (q: string) => cuantasFichas(new URLSearchParams(q));
  it("de 30 en 30, y va en la dirección para que «Atrás» vuelva a una lista igual de larga", () => {
    expect(hasta("")).toBe(30);
    const una = direccionConMasFichas("ver=todas&q=casa");
    expect(una).toBe("/panel/propiedades?ver=todas&q=casa&t-hasta=60");
    expect(hasta(una.split("?")[1]!)).toBe(60);
    expect(direccionConMasFichas(una.split("?")[1]!)).toMatch(/t-hasta=90$/);
    // Una dirección rara no deja la lista vacía.
    for (const q of ["t-hasta=0", "t-hasta=-5", "t-hasta=x", "t-hasta=10"]) expect(hasta(q)).toBe(30);
  });
  it("con otras casas en la lista se empieza por las primeras; cambiar de vista o de pregunta no cambia la lista", () => {
    for (const cambio of [{ q: "belén" }, { ver: "todas" }, { atender: "fria" }, { orden: "precio" }, { zona: "Escazú" }] as const) expect(direccionConCasas("t-hasta=60", cambio)).not.toMatch(/t-hasta/);
    expect(direccionConCasas("t-hasta=60", { vista: "tabla" })).toBe("/panel/propiedades?t-hasta=60&vista=tabla");
    expect(direccionConCasas("atender=ubicacion&t-hasta=60", { u: 1 })).toMatch(/t-hasta=60/);
  });
});

describe("qué casas pasan", () => {
  const casas = armar({
    casas: [
      casa(),
      casa({ id: "k2", codigo: "P-002", titulo: "Apartamento en Rohrmoser", tipo: "apartamento", operacion: "alquiler", precio: 1_500, zona: "Rohrmoser", canton: "San José", habitaciones: 2 }),
      casa({ id: "k3", codigo: "P-003", titulo: "Lote en Sarchí", tipo: "lote", precio: 95_000_000, moneda: "CRC", zona: "Sarchi", habitaciones: null }),
      casa({ id: "k4", codigo: "P-004", titulo: "Casa sin precio", precio: null, zona: "Sarchí", canton: "Sarchí" }),
      casa({ id: "k5", codigo: "P-005", titulo: "Casa vendida", estado: "vendida" }),
      casa({ id: "k6", codigo: "P-006", titulo: "Casa pausada", estado: "inactiva" }),
    ],
    clientes: [
      cliente("c1", { nombre: "Laura Méndez", etapa: "cerrado", cierre_propiedad_id: "k5", cierre_precio: 480_000, cierre_comision: 24_000, cierre_at: hace(5) }),
      cliente("c2", { nombre: "Luis Mora", propiedad_interes_id: "k1" }),
    ],
  });
  const ids = (q: string) => {
    const e = leer(q);
    return casas.filter((c) => enPestana(c, pestanaDe(e)) && pasaFiltros(c, e) && coincide(textoParaBuscar(c), e.q)).map((c) => c.id);
  };

  it("cada pestaña trae las suyas", () => {
    expect(ids("")).toEqual(["k1", "k2", "k3", "k4"]);
    expect(ids("ver=cerradas")).toEqual(["k5"]);
    expect(ids("ver=pausadas")).toEqual(["k6"]);
    expect(ids("ver=todas")).toHaveLength(6);
  });

  it("se busca por palabras en cualquier orden, sin tildes, por código y por la persona", () => {
    expect(ids("q=escazu casa")).toEqual(["k1", "k5", "k6"]);
    expect(ids("q=p-003")).toEqual(["k3"]);
    expect(ids("q=laura")).toEqual(["k5"]);
    expect(ids("q=mora luis")).toEqual(["k1"]);
    expect(ids("q=vendida laura mendez")).toEqual(["k5"]);
  });

  it("un filtro de precio no convierte monedas ni inventa el de la que no tiene", () => {
    expect(ids("hasta=600000")).toEqual(["k1", "k2"]);
    expect(ids("desde=100000")).toEqual(["k1"]);
    expect(ids("hasta=100000000&moneda=CRC")).toEqual(["k3"]);
  });

  it("zona sin tildes, tipo, cuartos o más, y venta o alquiler", () => {
    expect(ids("zona=Sarchí")).toEqual(["k3", "k4"]);
    expect(ids("tipo=apartamento")).toEqual(["k2"]);
    expect(ids("cuartos=3")).toEqual(["k1", "k4"]);
    expect(ids("operacion=alquiler")).toEqual(["k2"]);
  });

  it("las zonas repetidas sin tilde salen una vez, con su cuenta", () => {
    expect(opcionesDe(casas, (c) => c.zona).map((o) => `${o.valor} ${o.n}`)).toEqual(["Escazú 3", "Rohrmoser 1", "Sarchi 2"]);
  });
});

describe("lo que pide atención", () => {
  it("cada cosa con su cuenta, sin las que están en cero", () => {
    const casas = armar({
      casas: [
        casa(),
        casa({ id: "k2", codigo: "P-002", fotos: 0 }),
        casa({ id: "k3", codigo: "P-003", estado: "vendida" }),
        casa({ id: "k4", codigo: "P-004", estado: "reservada" }),
      ],
      clientes: [cliente("c1", { propiedad_interes_id: "k1", oferta_monto: 460_000, etapa: "negociando" })],
    });
    const cuenta = contarAtencion(casas, new Set(["k2"]));
    expect(Object.fromEntries(cuenta.map((g) => [g.id, g.n]))).toEqual({ oferta: 1, fria: 1, anuncio: 2, falta: 1, reserva: 1, cierre: 1, ubicacion: 1 });
    expect(cuenta[0]!.pista).toBe("Ya contestadas");
    expect(contarAtencion([], NADIE)).toEqual([]);
  });

  it("y qué tienen esas casas, en una línea", () => {
    const casas = armar({
      casas: [
        casa(),
        casa({ id: "k2", codigo: "P-002", fotos: 0, precio: null }),
        casa({ id: "k3", codigo: "P-003", fotos: 0 }),
        casa({ id: "k4", codigo: "P-004", estado: "vendida" }),
      ],
      clientes: [
        // A una hay que contestarle hoy; la otra ya se movió.
        cliente("c1", { nombre: "Ana Ruiz", propiedad_interes_id: "k1", oferta_monto: 460_000, etapa: "negociando", seguimiento_fecha: dia(0) }),
        cliente("c2", { nombre: "Luis Mora", propiedad_interes_id: "k3", oferta_monto: 450_000, etapa: "negociando" }),
      ],
      anuncios: [anuncio({ estado: "vencido", vence_en: dia(3) })],
    });
    expect(Object.fromEntries(contarAtencion(casas, new Set(["k2"])).map((g) => [g.id, g.pista]))).toEqual({
      oferta: "1 por contestar",
      fria: "30 días sin visitas",
      anuncio: "1 vencido",
      falta: "Fotos o precio",
      cierre: "Anota a quién",
      ubicacion: "Contéstala aquí",
    });
  });

  it("de los anuncios, lo que más urge: vencidos, por publicar o, si a todas les falta, prepararlos", () => {
    const pistaCon = (casas: ReturnType<typeof casa>[], ...anuncios: ReturnType<typeof anuncio>[]) => contarAtencion(armar({ casas, anuncios }), NADIE).find((g) => g.id === "anuncio")?.pista;
    const pista = (...anuncios: ReturnType<typeof anuncio>[]) => pistaCon([casa()], ...anuncios);
    expect(pista(anuncio({ estado: "vencido", vence_en: dia(3) }))).toBe("1 vencido");
    expect(pista(anuncio({ estado: "borrador", url: null, publicado_en: null, vence_en: null }))).toBe("1 por publicar");
    expect(pista()).toBe("Prepáralo");
    expect(pistaCon([casa(), casa({ id: "k2", codigo: "P-002" })])).toBe("Prepáralos");
  });

  it("lo que falta se junta por cosa: pocas fotos y ninguna son lo mismo", () => {
    const pista = (...casas: ReturnType<typeof casa>[]) => contarAtencion(armar({ casas }), NADIE).find((g) => g.id === "falta")?.pista;
    expect(pista(casa({ fotos: 2, habitaciones: null }), casa({ id: "k2", codigo: "2", fotos: 0 }))).toBe("Fotos o cuartos");
    expect(pista(casa({ zona: null }))).toBe("Zona");
    expect(pista(casa())).toBeUndefined();
  });
});

describe("en qué orden", () => {
  const casas = armar({
    casas: [
      casa({ id: "renta", codigo: "A", operacion: "alquiler", precio: 2_000 }),
      casa({ id: "colones", codigo: "B", precio: 95_000_000, moneda: "CRC" }),
      casa({ id: "cara", codigo: "C", precio: 900_000 }),
      casa({ id: "nada", codigo: "D", precio: null }),
      casa({ id: "barata", codigo: "E", precio: 200_000 }),
    ],
  });
  const orden = (o: Parameters<typeof ordenarCasasPor>[1]) => ordenarCasasPor(casas, o).map((c) => c.id);

  it("por precio, cada moneda junta, las rentas aparte y la que no tiene al final", () => {
    expect(orden("precio")).toEqual(["cara", "barata", "colones", "renta", "nada"]);
    expect(orden("precio-bajo")).toEqual(["barata", "cara", "colones", "renta", "nada"]);
  });

  it("al tocar el título de la columna tampoco se mezclan", () => {
    const claves = casas.map((c) => ({ id: c.id, k: clavePrecio(c) })).filter((c) => c.k !== null);
    expect(claves.sort((a, b) => a.k! - b.k!).map((c) => c.id)).toEqual(["renta", "colones", "barata", "cara"]);
  });
});

describe("lo que dice cada columna", () => {
  it("medidas: el terreno en un lote, lo construido en lo demás, con punto en los miles", () => {
    const medidas = (c: Parameters<typeof medidasCortas>[0]) => plano(medidasCortas(c));
    expect(medidas({ tipo: "casa", habitaciones: 1, banos: 1, m2_construccion: 1_250, m2_terreno: 5_000 })).toEqual({ cuartos: "1 cuarto · 1 baño", metros: "1.250 m²", corta: "1 cuarto · 1.250 m²" });
    expect(medidas({ tipo: "lote", habitaciones: null, banos: null, m2_construccion: null, m2_terreno: 5_000 })).toEqual({ cuartos: null, metros: "5.000 m² de terreno", corta: "5.000 m² de terreno" });
    expect(medidas({ tipo: "finca", habitaciones: 2, banos: 4.5, m2_construccion: 90, m2_terreno: null })).toEqual({ cuartos: "2 cuartos · 4½ baños", metros: "90 m²", corta: "2 cuartos · 90 m²" });
    expect(medidas({ tipo: "local", habitaciones: null, banos: 1, m2_construccion: null, m2_terreno: 300 })).toEqual({ cuartos: "1 baño", metros: "300 m² de terreno", corta: "1 baño · 300 m² de terreno" });
    expect(medidas({ tipo: "casa", habitaciones: null, banos: null, m2_construccion: null, m2_terreno: null })).toEqual({ cuartos: null, metros: null, corta: null });
  });

  it("en una línea, un número y su palabra no se separan; en el teléfono, sin los baños", () => {
    const c = una({ casas: [casa({ zona: null, canton: null })] });
    expect(datosEnUnaLinea(c)).toBe("Sin zona · 3\u00a0cuartos · 2½\u00a0baños · 250\u00a0m²");
    expect(datosCortos(c)).toBe("Sin zona · 3\u00a0cuartos · 250\u00a0m²");
  });

  it("los días dicen de dónde se cuentan, y los de una cerrada son los que tardó", () => {
    expect(diasDe(una({}))).toEqual({ n: 100, de: "en el panel" });
    expect(diasDe(una({ anuncios: [anuncio()] }))).toEqual({ n: 20, de: "anunciada" });
    expect(diasDe(una({ anuncios: [anuncio({ estado: "pausado" })] }))!.de).toBe("desde que se publicó");
    const vendida = { casas: [casa({ estado: "vendida" })] };
    expect(diasDe(una({ ...vendida, anuncios: [anuncio()], clientes: [cliente("c1", { etapa: "cerrado", cierre_propiedad_id: "k1", cierre_at: hace(5) })] }))).toEqual({ n: 95, de: "en cerrar" });
    expect(diasDe(una(vendida))).toBeNull();
  });

  it("visitas: la que viene, la que falta anotar o, si no, la última", () => {
    const con = (...v: ReturnType<typeof visita>[]) => plano(visitasDe(una({ clientes: [cliente("c1", { nombre: "Ana Ruiz" })], visitas: v }), x));
    expect(con()).toEqual([]);
    expect(con(visita("v1", "c1", -1, "confirmada"))).toEqual([{ texto: "Mañana, 12:00 p. m.", detalle: "Ana Ruiz", tono: "morado", visita: "v1" }]);
    expect(con(visita("v1", "c1", -20, "agendada"))[0]!.texto).toBe("12 ene 2027, 12:00 p. m.");
    expect(con(visita("v2", "c1", -3, "agendada"), visita("v1", "c1", -1, "agendada"))[0]!.detalle).toBe("Ana Ruiz y 1 más");
    // La de mañana no esconde que falta anotar la de ayer, ni al revés.
    expect(con(visita("v1", "c1", -1, "agendada"), visita("v0", "c1", 1, "agendada"))).toMatchObject([
      { texto: "Mañana, 12:00 p. m.", visita: "v1" },
      { texto: "Anota la de ayer", detalle: "Ana Ruiz", tono: "ambar", visita: "v0" },
    ]);
    expect(con(visita("v1", "c1", 12, "realizada"))).toEqual([{ texto: "1 hecha", detalle: "la última, hace 12 días", tono: null, visita: null }]);
  });

  it("el anuncio con la fecha corta, y lo que falta sin el consejo", () => {
    expect(anuncioCorto(una({ anuncios: [anuncio()] }), x)).toBe("Vence el 2\u00a0ene\u00a02027");
    expect(anuncioCorto(una({ anuncios: [anuncio({ estado: "vencido", vence_en: dia(3) })] }), x)).toBe("Venció el 20\u00a0dic");
    expect(anuncioCorto(una({ anuncios: [anuncio({ vence_en: dia(-2) })] }), x)).toBe("Vence en 2\u00a0días");
    expect(anuncioCorto(una({}), x)).toBe("Sin anuncio");
expect(faltaCorta(una({ casas: [casa({ fotos: 4, precio: null, zona: null })] }))).toEqual({
      primero: "Solo 4 fotos",
      mas: "y 2 cosas más",
      todo: "Solo 4 fotos (mejor 6 o más), sin precio, sin zona",
      cada: ["Solo 4 fotos", "Sin precio", "Sin zona"],
    });
    expect(faltaCorta(una({}))).toBeNull();
  });

  it("interesados: quiénes son; una vendida no le sirve a nadie", () => {
    const busca = { operacion: "venta", zonas: ["Escazú"], presupuesto_max: 600_000, moneda: "USD" } as const;
    const clientes = [cliente("c1", { nombre: "Ana", propiedad_interes_id: "k1" }), cliente("c2", { nombre: "Luis", busca: { ...busca, zonas: ["Escazú"] } })];
    expect(interesDe(una({ clientes }))).toEqual({ n: 1, quienes: "Ana", todos: "Ana", leSirve: 1 });
    const muchos = ["Ana", "Eva", "Luis"].map((nombre, i) => cliente(`c${i}`, { nombre, propiedad_interes_id: "k1" }));
    expect(interesDe(una({ clientes: muchos }))).toMatchObject({ n: 3, quienes: expect.stringMatching(/ y 2 más$/), todos: expect.stringMatching(/^\S+, \S+ y \S+$/) });
    expect(interesDe(una({ casas: [casa({ estado: "vendida" })], clientes })).leSirve).toBe(0);
  });

  it("la oferta, contra el precio", () => {
    expect(contraLaLista(88)).toBe("12\u00a0% menos");
    expect(contraLaLista(100)).toBe("lo que pide");
    expect(contraLaLista(103.5)).toBe("3,5\u00a0% más");
    expect(contraLaLista(null)).toBeNull();
  });

  it("el anuncio lleva al suyo o a preparar uno, y la pausada dice qué quedó abierto", () => {
    expect(rutaDelAnuncio(una({ anuncios: [anuncio()] }))).toBe("/panel/anuncios/a1");
    expect(rutaDelAnuncio(una({ anuncios: [anuncio({ estado: "borrador", url: null, publicado_en: null, vence_en: null })] }))).toBe("/panel/anuncios/a1/publicar");
    expect(rutaDelAnuncio(una({}))).toBe("/panel/anuncios?preparar=k1");
    const pausada = una({ casas: [casa({ estado: "inactiva" })], clientes: [cliente("c1", { propiedad_interes_id: "k1" })], visitas: [visita("v1", "c1", -2, "agendada")] });
    expect(quedoAbierto(pausada)).toBe("1 visita por venir · 1 interesado");
    expect(quedoAbierto(una({ casas: [casa({ estado: "inactiva" })] }))).toBeNull();
  });
});

describe("la ficha de cada casa", () => {
  const nums = (c: ReturnType<typeof una>) => enFicha(c, x).numeros.map((n) => `${n.valor} ${n.nombre}`);
  const tel = (c: ReturnType<typeof una>) => enFicha(c, x).numeros.flatMap((n) => n.tel ?? []).join(" · ");

  it("en oferta: cuántos la quieren, cuántas visitas y cuántos días, diciendo de dónde salen", () => {
    const c = una({
      clientes: [cliente("c1", { propiedad_interes_id: "k1", oferta_monto: 440_000 })],
      visitas: [visita("v1", "c1", 9, "realizada"), visita("v2", "c1", -9, "agendada")],
      anuncios: [anuncio()],
    });
    expect(nums(c)).toEqual(["1 interesado", "2 visitas", "20 días anunciada"]);
    expect(tel(c)).toBe("1 interesado · 2 visitas · 20 días");
    // La oferta se dice contra el precio.
    expect(enFicha(c, x).linea.texto).toMatch(/^Oferta de \$440\.000 \(12\u00a0% menos\)( por contestar)?$/);
    expect(enFicha(una({}), x)).toMatchObject({ precio: { monto: "$500.000", alMes: false }, lista: null });
  });

  it("cerrada: en cuánto, a quién, lo que se ganó y lo que tardó", () => {
    const cerro = (precio: number | null) =>
      una({
        casas: [casa({ estado: "vendida" })],
        clientes: [cliente("c1", { nombre: "Laura", etapa: "cerrado", cierre_propiedad_id: "k1", cierre_precio: precio, cierre_comision: precio && 23_000, cierre_at: hace(5) })],
      });
    expect(enFicha(cerro(460_000), x)).toMatchObject({ precio: { monto: "$460.000", alMes: false }, lista: "$500.000", linea: { texto: "A Laura, el 18\u00a0dic" } });
    expect(nums(cerro(460_000))).toEqual(["8\u00a0% menos que la lista", "$23.000 de comisión", "95 días en cerrar"]);
    expect(tel(cerro(460_000))).toBe("Comisión $23.000 · 95 días");
    // Al precio de lista no hace falta repetirlo.
    expect(enFicha(cerro(500_000), x).lista).toBeNull();
    expect(nums(cerro(null))).toEqual(["95 días en cerrar"]);
    // Sin decir a quién se le vendió, la línea lo pide y no se inventan días.
    const sinAnotar = una({ casas: [casa({ estado: "vendida" })] });
    expect(enFicha(sinAnotar, x).linea).toMatchObject({ texto: "Falta anotar la venta", tono: "ambar" });
    expect(nums(sinAnotar)).toEqual(["0 interesados", "0 visitas"]);
  });

  it("en un renglón: sin repetir lo que dice la foto ni dar consejos, y con la fecha corta", () => {
    const linea = (e: Parameters<typeof una>[0]) => plano(enFicha(una(e), x).linea.texto);
    const negocia = [cliente("c1", { nombre: "Marco Arce", etapa: "negociando", propiedad_interes_id: "k1" })];
    expect(linea({ casas: [casa({ estado: "reservada" })], clientes: negocia })).toBe("Negocia Marco Arce");
    expect(linea({ casas: [casa({ estado: "reservada" })] })).toBe("Reservada, sin anotar por quién");
    expect(linea({ clientes: [cliente("c1")], visitas: [visita("v1", "c1", -5, "agendada")] })).toBe("Visita el 28 dic, 12:00 p. m.");
    expect(enFicha(una({ clientes: [cliente("c1")], visitas: [visita("v1", "c1", -1, "agendada")] }), x).linea).toMatchObject({ texto: expect.stringMatching(/^Visita mañana/), tono: "morado" });
    expect(linea({ casas: [casa({ fotos: 3, precio: null, created_at: hace(2) })] })).toBe("Solo 3 fotos y 1 cosa más");
  });

  it("al tocar algo de «Por atender», la línea habla de eso aunque mañana tenga visita", () => {
    const c = una({
      casas: [casa({ fotos: 3, precio: 500_000, zona: null })],
      clientes: [cliente("c1", { nombre: "Laura", propiedad_interes_id: "k1", oferta_monto: 440_000, etapa: "negociando", seguimiento_fecha: dia(0) })],
      visitas: [visita("v1", "c1", -1, "agendada")],
      anuncios: [anuncio({ estado: "vencido", vence_en: dia(3) })],
    });
    const linea = (atendiendo?: Parameters<typeof enFicha>[2]) => {
      const { texto, tono } = enFicha(c, x, atendiendo).linea;
      return [plano(texto), tono];
    };
    expect(linea()).toEqual([expect.stringMatching(/^Visita mañana/), "morado"]);
    expect(linea("oferta")).toEqual(["Oferta de $440.000 (12 % menos) por contestar", "rojo"]);
    expect(linea("anuncio")).toEqual(["Venció el 20 dic", "rojo"]);
    expect(linea("falta")).toEqual(["Solo 3 fotos y sin zona", "ambar"]);
    // Las demás ya lo dicen en su línea de siempre.
    expect(linea("ubicacion")).toEqual(linea());
    expect(enFicha(una({}), x, "anuncio").linea).toEqual({ texto: "Sin anuncio", tono: "ambar" });
    // Una vendida cuenta su venta, sin importar qué se haya tocado antes.
    expect(enFicha(una({ casas: [casa({ estado: "vendida", fotos: 0 })] }), x, "falta").linea.texto).not.toMatch(/fotos/);
  });

  it("pausada: por qué y desde cuándo; si no se anotó, lo dice", () => {
    expect(enFicha(una({ casas: [casa({ estado: "inactiva" })] }), x).linea.texto).toBe("No anotaste por qué está pausada");
    const con = una({ casas: [casa({ estado: "inactiva" })], marcas: new Map([["k1", { marca: "pausa.arreglos", desde: hace(12) }]]) });
    expect(enFicha(con, x).linea.texto).toMatch(/^Está en arreglos, el 11 de diciembre/);
    expect(nums(con)).toEqual(["0 interesados", "0 visitas hechas", "12 días pausada"]);
  });
});

describe("la cabecera y las sumas", () => {
  const resumen = (casas: ReturnType<typeof casa>[]) => {
    const t = armar({ casas });
    return resumenCartera(totalesCasas(t, { ahora: AHORA, zona: ZONA }), t.filter((c) => c.enOferta && c.operacion === "alquiler").length);
  };

  it("cuántas y cuánto valen: cada moneda aparte y las rentas sin sumar", () => {
    const [a, b, c] = [casa(), casa({ id: "k2", codigo: "2", precio: 185_000_000, moneda: "CRC" }), casa({ id: "k3", codigo: "3", operacion: "alquiler", precio: 1_500 })];
    expect(resumen([a, b, c])).toBe("3 en oferta: $500.000 y ₡185.000.000 en venta\u00a0· 1\u00a0en\u00a0alquiler");
    expect(resumen([a])).toBe("1 en oferta: $500.000");
    expect(resumen([c])).toBe("1 en oferta, en alquiler");
    expect(resumen([a, casa({ id: "k4", codigo: "4", precio: null })])).toBe("2 en oferta: $500.000\u00a0· 1\u00a0sin\u00a0precio");
    expect(resumen([casa({ estado: "vendida" })])).toBe("Ninguna en oferta");
    expect(resumen([])).toBe("");
  });

  it("las cerradas suman en cuánto cerraron, no el precio de lista", () => {
    const vendida = armar({
      casas: [casa({ estado: "vendida" })],
      clientes: [cliente("c1", { etapa: "cerrado", cierre_propiedad_id: "k1", cierre_precio: 200_000_000, cierre_moneda: "CRC", cierre_comision: 10_000_000, cierre_at: hace(3) })],
    });
    expect(sumarCasas(vendida, true)).toEqual({ ventas: { USD: 0, CRC: 200_000_000 }, rentas: { USD: 0, CRC: 0 }, comision: { USD: 0, CRC: 10_000_000 } });
    expect(sumarCasas(vendida, false).ventas).toEqual({ USD: 500_000, CRC: 0 });
  });
});

describe("el archivo de Excel", () => {
  const filas = (texto: string) => texto.replace("\uFEFF", "").trim().split("\r\n").map((f) => f.split(";"));

  it("solo lleva las columnas que aplican, con la coma en los decimales y las fechas de aquí", () => {
    const [titulos, primera] = filas(
      casasParaExcel(
        [
          una({
            clientes: [cliente("c1", { nombre: "Ana Ruiz", propiedad_interes_id: "k1", oferta_monto: 460_000 })],
            visitas: [visita("v1", "c1", -1, "confirmada")],
            anuncios: [anuncio()],
          }),
        ],
        x,
      ),
    );
    const de = (titulo: string) => primera![titulos!.indexOf(titulo)];
    expect(titulos).not.toContain("Precio final");
    expect(titulos).not.toContain("Por qué está pausada");
    expect([de("Código"), de("Estado"), de("Precio"), de("Moneda"), de("Baños")]).toEqual(["P-001", "Disponible", "500000", "Dólares", "2,5"]);
    expect([de("Interesados"), de("Próxima visita"), de("Mejor oferta"), de("Quién ofreció")]).toEqual(["Ana Ruiz", "24/12/2026", "460000", "Ana Ruiz"]);
    expect(de("El anuncio vence")).toBe(dia(-10).split("-").reverse().join("/"));
  });

  it("no cobrar comisión también es una respuesta: sale $0, y vacía solo si no la ha anotado", () => {
    const con = (cierre_comision: number | null) =>
      una({
        casas: [casa({ estado: "vendida" })],
        clientes: [cliente("c1", { nombre: "Laura", etapa: "cerrado", cierre_propiedad_id: "k1", cierre_precio: 500_000, cierre_comision, cierre_at: hace(5) })],
      });
    const cifras = (c: ReturnType<typeof con>) => enFicha(c, x).numeros.map((n) => `${n.valor} ${n.nombre}`);
    expect(cifras(con(0))[0]).toBe("$0 de comisión");
    expect(cifras(con(null))).toHaveLength(1);
    // Al ordenar por comisión, la de cero va con las demás y no con las que faltan.
    expect([clavesDeOrden(con(0)).comision === null, clavesDeOrden(con(null)).comision]).toEqual([false, null]);
    const [titulos, fila] = filas(casasParaExcel([con(0)], x));
    expect(["Tu comisión", "Moneda del cierre"].map((t) => fila![titulos!.indexOf(t)])).toEqual(["0", "Dólares"]);
  });

  it("una vendida lleva su cierre, y las demás esas celdas vacías", () => {
    const casas = armar({
      casas: [casa({ estado: "vendida" }), casa({ id: "k2", codigo: "P-002" })],
      clientes: [cliente("c1", { nombre: "Laura", etapa: "cerrado", cierre_propiedad_id: "k1", cierre_precio: 480_000, cierre_comision: 24_000, cierre_at: hace(5) })],
    });
    const [titulos, a, b] = filas(casasParaExcel(casas, x));
    const i = titulos!.indexOf("Precio final");
    expect([a![i], b![i]]).toEqual(["480000", ""]);
    expect(a![titulos!.indexOf("Cerró el")]).toBe("18/12/2026");
  });

  it("el enlace es el de su anuncio, nunca la portada de Encuentra24", () => {
    const suyo = "https://www.encuentra24.com/costa-rica-es/bienes-raices/7";
    const enlace = (e: Parameters<typeof una>[0]) => {
      const [titulos, fila] = filas(casasParaExcel([una(e)], x));
      return fila![titulos!.indexOf("Enlace de Encuentra24")];
    };
    const portada = anuncio({ url: "https://www.encuentra24.com/costa-rica-es" });
    expect(enlace({ anuncios: [anuncio({ url: suyo })] })).toBe(suyo);
    expect(enlace({ anuncios: [portada] })).toBe("");
    expect(enlace({ casas: [casa({ url_e24: suyo })], anuncios: [portada] })).toBe(suyo);
  });
});
