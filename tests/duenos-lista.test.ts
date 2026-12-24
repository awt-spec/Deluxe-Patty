import { describe, expect, it } from "vitest";
import { cifrasDuenos, ETAPAS_DUENO } from "@/lib/panel/duenos";
import {
  aQuien,
  deQuien,
  dudaDeDueno,
  enLaLista,
  GRUPOS_DUENOS,
  listaPedida,
  medidasDueno,
  nombreLista,
  ordenDeLista,
  otrasEtapas,
  paraFiltrar,
  porMetro,
  precioDueno,
  quePlegar,
  queSigue,
  quieto,
  textoCorto,
  type DuenoVista,
} from "@/lib/panel/duenos-lista";

// Lo que se mira en Dueños directos y lo que dice cada fila (app/panel/duenos).

const ahora = Date.parse("2026-12-23T18:00:00Z");
const ZONA = "America/Costa_Rica";
const hace = (dias: number) => new Date(ahora - dias * 86_400_000).toISOString();

const dueno = (extra: Partial<DuenoVista> = {}): DuenoVista => ({
  id: "d1",
  url: "https://www.encuentra24.com/costa-rica-es/bienes-raices-venta-de-propiedades-casas/x/1",
  titulo: "Casa con jardín",
  lugar: "Escazú",
  zonas: ["Escazú"],
  operacion: "venta",
  precio: 325000,
  moneda: "USD",
  cuartos: 3,
  m2: 240,
  puntaje: 90,
  esDueno: true,
  razones: { aFavor: [], enContra: [] },
  fotos: [],
  estado: "nuevo",
  estadoAt: hace(1),
  creadoAt: hace(1),
  caida: null,
  propiedadId: null,
  casa: null,
  telefono: "+50688881234",
  nombre: "Ana Mora",
  notas: null,
  mensaje: "Hola",
  buscan: [],
  ...extra,
});

describe("qué parte de la lista se mira", () => {
  const todos = [
    dueno({ id: "nuevo-hoy", creadoAt: hace(0) }),
    dueno({ id: "nuevo-viejo", creadoAt: hace(60) }),
    dueno({ id: "escrito", estado: "contactado" }),
    dueno({ id: "respondio", estado: "respondio", creadoAt: hace(40) }),
    dueno({ id: "visitada", estado: "visitada", moneda: "CRC", precio: 90_000_000 }),
    dueno({ id: "firmo", estado: "captado" }),
    dueno({ id: "publicada", estado: "publicada", creadoAt: hace(90) }),
    dueno({ id: "se-cayo", estado: "descartado", caida: "respondio" }),
    dueno({ id: "era-corredor", estado: "descartado", esDueno: false }),
    // 30 de noviembre a las 23:30 en Costa Rica: en UTC ya es diciembre, pero no cuenta en este mes.
    dueno({ id: "fin-de-mes", creadoAt: "2026-12-01T05:30:00Z" }),
  ];
  const ids = (lista: Parameters<typeof enLaLista>[1]) => enLaLista(todos, lista, ahora, ZONA).map((d) => d.id);

  it("cada cifra de arriba abre exactamente los que cuenta", () => {
    const cifras = cifrasDuenos(
      todos.map((d) => ({ estado_contacto: d.estado, es_dueno: d.esDueno, created_at: d.creadoAt, estado_at: d.estadoAt, precio: d.precio, moneda: d.moneda })),
      new Date(ahora),
      ZONA,
    );
    expect({ mes: ids("mes").length, nuevo: ids("nuevo").length, conversando: ids("conversando").length, firmadas: ids("firmadas").length, cayeron: ids("cayeron").length }).toEqual({
      mes: cifras.encontradosMes,
      nuevo: cifras.porEscribir,
      conversando: cifras.conversando,
      firmadas: cifras.firmadas,
      cayeron: cifras.cayeron,
    });
    expect(ids("mes")).not.toContain("fin-de-mes");
  });

  it("todos son los que siguen; los descartados van aparte, también los corredores", () => {
    expect(ids("todos")).toHaveLength(8);
    expect(ids("descartado")).toEqual(["se-cayo", "era-corredor"]);
    expect(ids("abiertos")).toEqual(["nuevo-hoy", "nuevo-viejo", "escrito", "respondio", "visitada", "fin-de-mes"]);
    expect(ETAPAS_DUENO.flatMap((e) => ids(e.clave))).toHaveLength(8);
  });

  it("los filtros solo ofrecen lo que se puede encontrar: los descartados cuentan donde se ven", () => {
    const en = (lista: Parameters<typeof enLaLista>[1]) => paraFiltrar(todos, enLaLista(todos, lista, ahora, ZONA)).map((d) => d.id);
    expect(en("todos")).toEqual(ids("todos"));
    // Al pasar de una etapa a otra ofrecen lo mismo: lo elegido sigue puesto.
    expect(en("contactado")).toEqual(en("todos"));
    expect(en("captado")).toEqual(en("todos"));
    expect(en("descartado")).toHaveLength(todos.length);
    expect(en("cayeron")).toHaveLength(todos.length);
  });

  it("la dirección: una etapa, una cifra o, si no se entiende, todos", () => {
    expect(["respondio", "conversando", "descartado", "otra", "toString", "", null, undefined].map((x) => listaPedida(x))).toEqual([
      "respondio",
      "conversando",
      "descartado",
      "todos",
      "todos",
      "todos",
      "todos",
      "todos",
    ]);
    expect(nombreLista("contactado")).toBe("Les escribí");
    expect(nombreLista("cayeron")).toBe(GRUPOS_DUENOS.cayeron);
  });
});

describe("lo que dice cada uno", () => {
  it("de quién es cada botón, también sin nombre o si era un corredor", () => {
    expect(aQuien(dueno())).toBe("a Ana Mora");
    expect(deQuien(dueno({ nombre: "  " }))).toBe("del dueño de «Casa con jardín»");
    expect(aQuien(dueno({ nombre: null, titulo: null }))).toBe("al dueño de «Casa sin título»");
    expect(aQuien(dueno({ nombre: null, esDueno: false }))).toBe("a quien publicó «Casa con jardín»");
    expect(aQuien(dueno({ nombre: null, titulo: "Casa ".repeat(40) })).length).toBeLessThan(80);
  });

  it("precio y por metro, cada uno con su moneda", () => {
    expect(precioDueno(dueno())).toBe("$325.000");
    expect(porMetro(dueno())).toBe("$1.354 por m²");
    expect(porMetro(dueno({ precio: 96_000_000, moneda: "CRC" }))).toBe("₡400.000 por m²");
    expect(precioDueno(dueno({ operacion: "alquiler", precio: 1200 }))).toBe("$1.200 al mes");
  });

  it("no inventa un precio por metro: en alquiler, sin medida, con una medida de juguete o en otra moneda no sale", () => {
    expect([dueno({ operacion: "alquiler" }), dueno({ m2: null }), dueno({ m2: 5 }), dueno({ precio: null }), dueno({ moneda: "EUR" })].map(porMetro)).toEqual([null, null, null, null, null]);
    expect(precioDueno(dueno({ precio: null }))).toBeNull();
  });

  it("medidas: solo lo que trae el anuncio", () => {
    expect(medidasDueno(dueno())).toBe("3 cuartos · 240 m²");
    expect(medidasDueno(dueno({ cuartos: 1, m2: null }))).toBe("1 cuarto");
    expect(medidasDueno(dueno({ cuartos: null, m2: 1200 }))).toBe("1.200 m²");
    expect(medidasDueno(dueno({ cuartos: null, m2: null }))).toBe("");
  });
});

describe("qué sigue", () => {
  const sigue = (d: DuenoVista) => {
    const r = queSigue(d, ahora, ZONA);
    return [r.principal?.texto ?? null, r.segunda?.texto ?? null];
  };

  it("una acción por etapa y la que la acompaña", () => {
    expect(sigue(dueno())).toEqual(["Escribirle por WhatsApp", "Ya le escribí"]);
    expect(sigue(dueno({ telefono: null }))).toEqual(["Escribirle desde el anuncio", "Ya le escribí"]);
    expect(sigue(dueno({ estado: "respondio" }))).toEqual(["Ya vi la casa", "Escribirle"]);
    expect(sigue(dueno({ estado: "visitada", telefono: null }))).toEqual(["Firmó conmigo", null]);
    expect(sigue(dueno({ estado: "captado" }))).toEqual(["Pasarla a Mis casas", null]);
    expect(sigue(dueno({ estado: "publicada", propiedadId: "p1" }))).toEqual(["Ver en Mis casas", null]);
    expect(sigue(dueno({ estado: "publicada" }))).toEqual([null, null]);
  });

  it("a quien no contesta se le escribe otra vez a los cinco días; antes, lo primero es decir si respondió", () => {
    expect(sigue(dueno({ estado: "contactado", estadoAt: hace(4) }))).toEqual(["Respondió", "Escribirle otra vez"]);
    expect(sigue(dueno({ estado: "contactado", estadoAt: hace(5) }))).toEqual(["Escribirle otra vez", "Respondió"]);
    const sinTelefono = queSigue(dueno({ estado: "contactado", estadoAt: hace(9), telefono: null }), ahora, ZONA).principal;
    expect(sinTelefono).toMatchObject({ tipo: "anuncio", texto: "Escribirle otra vez" });
  });

  it("un descartado vuelve a donde estaba", () => {
    expect(queSigue(dueno({ estado: "descartado", caida: "visitada" }), ahora).principal).toEqual({ tipo: "etapa", texto: "Devolverlo a «Visité la casa»", estado: "visitada" });
    expect(queSigue(dueno({ estado: "descartado", esDueno: false }), ahora).principal).toMatchObject({ estado: "nuevo" });
  });

  it("quieto desde el quinto día, nunca en una publicada ni en un descartado", () => {
    expect(quieto(dueno({ estadoAt: hace(4) }), ahora, ZONA)).toBeNull();
    expect(quieto(dueno({ estadoAt: hace(5) }), ahora, ZONA)).toBe(5);
    expect(quieto(dueno({ estadoAt: hace(50), estado: "publicada" }), ahora, ZONA)).toBeNull();
    expect(quieto(dueno({ estadoAt: hace(50), estado: "descartado" }), ahora, ZONA)).toBeNull();
  });

  it("el botón de la columna es corto y nunca ofrece la etapa en que ya está", () => {
    const corto = (d: DuenoVista) => textoCorto(queSigue(d, ahora, ZONA).principal!, d.estado);
    expect([dueno(), dueno({ telefono: null }), dueno({ estado: "contactado", estadoAt: hace(8) }), dueno({ estado: "captado" }), dueno({ estado: "publicada", propiedadId: "p" }), dueno({ estado: "descartado" })].map(corto)).toEqual([
      "Escribirle",
      "Escribirle",
      "Escribirle otra vez",
      "Pasarla a Mis casas",
      "Ver la casa",
      "Devolverlo",
    ]);
    expect(otrasEtapas("respondio").map((e) => e.clave)).toEqual(["nuevo", "contactado", "visitada", "captado", "publicada"]);
    expect(otrasEtapas("descartado")).toHaveLength(6);
  });

  it("donde se espera algo del dueño sale primero el que más lleva; en lo demás, lo último que se movió", () => {
    expect((["contactado", "respondio", "visitada", "conversando", "captado"] as const).map(ordenDeLista)).toEqual(Array(5).fill("asc"));
    expect((["todos", "nuevo", "mes", "publicada", "descartado", "cayeron"] as const).map(ordenDeLista)).toEqual(Array(6).fill("desc"));
  });

  it("antes de escribirle dice si parece el dueño; después ya no", () => {
    expect([90, 70, 40, null].map((puntaje) => dudaDeDueno(dueno({ puntaje }))?.texto)).toEqual(["Dueño muy probable", "Dueño probable", "Hay dudas", "Sin revisar"]);
    expect((["contactado", "respondio", "visitada", "captado", "publicada", "descartado"] as const).map((estado) => dudaDeDueno(dueno({ estado })))).toEqual(Array(6).fill(null));
  });

  it("la ficha pliega lo que ya no importa en su etapa", () => {
    const abiertas = (["nuevo", "contactado", "respondio", "visitada", "captado", "publicada", "descartado"] as const).map((e) => {
      const p = quePlegar(e);
      return [!p.razones && "razones", !p.mensajes && "mensajes"].filter(Boolean).join("+");
    });
    expect(abiertas).toEqual(["razones+mensajes", "razones+mensajes", "mensajes", "mensajes", "", "", "razones"]);
  });
});
