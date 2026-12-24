import { describe, expect, it } from "vitest";
import { queHacerAnuncios } from "@/lib/anuncios/que-hacer";
import { rendimientoAnuncios, type AnuncioGuardado, type CasaDeAnuncio, type ClienteDeAnuncio, type DatosRendimiento } from "@/lib/anuncios/rendimiento";

// Cómo va cada anuncio de Encuentra24: quién escribió, quién visitó, qué dejó, una frase de qué hacer y la lista de lo de hoy.

const hoy = "2026-12-23";
const desde = new Date("2026-11-23T06:00:00Z");
const anuncio = (x: Partial<AnuncioGuardado> = {}): AnuncioGuardado => ({
  id: "a1",
  referencia: "ESC7K2",
  titulo: "Escazú con piscina",
  url: "https://www.encuentra24.com/costa-rica-es/1",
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
const clientes = (n: number, x: Partial<ClienteDeAnuncio> = {}) => Array.from({ length: n }, (_, i) => cliente(`c${i + 1}`, x));
const visita = (contacto_id: string, x: { propiedad_id?: string; estado?: string } = {}) => ({ contacto_id, propiedad_id: "p1", estado: "agendada", ...x });
const calcular = (x: Partial<DatosRendimiento<ClienteDeAnuncio>> = {}) =>
  rendimientoAnuncios({ anuncios: [anuncio()], casas: [casa()], clientes: [], llegadas: [], visitas: [], hoy, desde, ...x });
const uno = (x: Partial<DatosRendimiento<ClienteDeAnuncio>> = {}) => calcular(x).anuncios[0];

describe("la tabla", () => {
  it("cuenta días publicado, quién escribió, con visita, negociando, cerraron y la comisión", () => {
    const r = uno({
      clientes: [
        cliente("c1", { etapa: "negociando", created_at: "2026-11-19T20:05:00Z" }),
        cliente("c2", { etapa: "visita" }),
        cliente("c3"),
        cliente("c4", { etapa: "cerrado", cierre_comision: 3400, cierre_moneda: "USD", cierre_at: "2026-12-09T17:30:00Z" }),
        cliente("c5", { anuncio_id: null }),
      ],
      visitas: [visita("c1", { estado: "realizada" }), visita("c1"), visita("c2", { estado: "confirmada" })],
    });
    expect(r).toMatchObject({ nombre: "Escazú con piscina", dias: 40, escribieron: 4, escribieron30: 3, conVisita: 2, negociando: 1, cerraron: 1, comision: { USD: 3400, CRC: 0 } });
    expect(r.casa).toMatchObject({ titulo: "Casa Escazú", estado: "activa", precio: 1250000 });
    expect(r.vigencia.texto).toBe("Vence el 12 de enero");
    expect(r.clientes.map((c) => c.id)).toEqual(["c1", "c2", "c3", "c4"]);
  });

  it("solo es visita la que sigue en pie o se hizo, y a la casa de ese anuncio", () => {
    const r = uno({
      clientes: clientes(4),
      visitas: [visita("c1", { estado: "cancelada" }), visita("c2", { estado: "no_asistio" }), visita("c3", { propiedad_id: "p9" }), visita("otro")],
    });
    expect(r.conVisita).toBe(0);
  });

  it("dólares y colones no se suman", () => {
    const r = uno({
      clientes: [
        cliente("c1", { etapa: "cerrado", cierre_comision: 3400, cierre_moneda: "USD" }),
        cliente("c2", { etapa: "cerrado", cierre_comision: 850000, cierre_moneda: "CRC" }),
        // Se cayó después de cerrar: su comisión vieja no cuenta.
        cliente("c3", { etapa: "perdido", cierre_comision: 9000, cierre_moneda: "USD" }),
      ],
    });
    expect(r).toMatchObject({ cerraron: 2, comision: { USD: 3400, CRC: 850000 } });
  });

  // Antes "30 días" miraba cuándo se creó el cliente: uno viejo que escribía por el anuncio sumaba al total y no al mes.
  it("en 30 días cuenta quien escribió por el enlace, aunque ya fuera cliente", () => {
    const viejo = cliente("c1", { created_at: "2026-03-01T15:00:00Z" });
    expect(uno({ clientes: [viejo] })).toMatchObject({ escribieron: 1, escribieron30: 0 });
    const llegadas = [{ contacto_id: "c1", referencia: "ESC7K2", created_at: "2026-12-20T15:00:00Z" }];
    expect(uno({ clientes: [viejo], llegadas })).toMatchObject({ escribieron: 1, escribieron30: 1 });
  });

  it("quien escribió por dos anuncios cuenta en los dos, pero su cierre solo en el que lo trajo", () => {
    const r = calcular({
      anuncios: [anuncio(), anuncio({ id: "a2", referencia: "SAN4M8", propiedad_id: "p2" })],
      casas: [casa(), casa({ id: "p2" })],
      clientes: [cliente("c1", { etapa: "cerrado", cierre_comision: 100, cierre_moneda: "USD", cierre_at: "2026-12-20T15:00:00Z" })],
      llegadas: [
        { contacto_id: "c1", referencia: "SAN4M8", created_at: "2026-12-12T15:00:00Z" },
        { contacto_id: "no-es-cliente", referencia: "SAN4M8", created_at: "2026-12-12T15:00:00Z" },
        { contacto_id: "c1", referencia: "NOEXISTE", created_at: "2026-12-12T15:00:00Z" },
      ],
    });
    expect(r.anuncios.find((a) => a.id === "a2")).toMatchObject({ escribieron: 1, escribieron30: 1, cerraron: 0, comision: { USD: 0, CRC: 0 } });
    expect(r.anuncios.find((a) => a.id === "a1")).toMatchObject({ escribieron: 1, cerraron: 1 });
    // En las cifras, una persona es una persona.
    expect(r.cifras).toEqual({ publicados: 2, escribieron: 1, conVisita: 0, cierres: 1, comision: { USD: 100, CRC: 0 } });
  });

  it("sin título ni casa se reconoce por la referencia, y sin fecha de publicación no inventa los días", () => {
    expect(uno({ anuncios: [anuncio({ titulo: null, propiedad_id: null, publicado_en: null })] })).toMatchObject({ nombre: "Anuncio ref. ESC7K2", casa: null, dias: null });
    expect(uno({ anuncios: [anuncio({ titulo: null })] }).nombre).toBe("Casa Escazú");
    expect(uno({ anuncios: [anuncio({ estado: "borrador", publicado_en: null, vence_en: null })] }).dias).toBeNull();
  });

  it("con la fecha pasada ya está vencido, aunque falte que la tarea de cada hora lo marque; el que vence hoy, no", () => {
    const r = calcular({ anuncios: [anuncio({ vence_en: "2026-12-22" })] });
    expect(r.anuncios[0]).toMatchObject({ estado: "vencido", vigencia: { texto: "Venció el 22 de diciembre" }, diagnostico: { tipo: "vencido" } });
    expect(r.cifras.publicados).toBe(0);
    expect(uno({ anuncios: [anuncio({ vence_en: hoy })] }).estado).toBe("activo");
  });

  it("los que ya quitó salen aparte, y lo que dejaron sigue en las cifras del mes", () => {
    const r = calcular({
      anuncios: [anuncio({ estado: "eliminado" })],
      casas: [casa({ estado: "alquilada" })],
      clientes: [
        cliente("c1", { etapa: "cerrado", cierre_comision: 3400, cierre_moneda: "USD", cierre_at: "2026-12-09T17:30:00Z" }),
        cliente("c2", { etapa: "cerrado", cierre_comision: 500, cierre_moneda: "USD", cierre_at: "2026-10-09T17:30:00Z" }),
      ],
      visitas: [visita("c1")],
    });
    expect(r.anuncios).toEqual([]);
    expect(r.quitados).toHaveLength(1);
    expect(r.cifras).toEqual({ publicados: 0, escribieron: 2, conVisita: 1, cierres: 1, comision: { USD: 3400, CRC: 0 } });
  });

  it("primero lo urgente, después los que más traen; los pausados al final", () => {
    const filas = [
      anuncio({ id: "pausado", estado: "pausado" }),
      anuncio({ id: "poco" }),
      anuncio({ id: "mucho" }),
      anuncio({ id: "borrador", estado: "borrador", propiedad_id: "p3" }),
      anuncio({ id: "por-vencer", vence_en: "2026-12-30" }),
      anuncio({ id: "vencido", estado: "vencido", vence_en: "2026-12-08" }),
      anuncio({ id: "vendida", propiedad_id: "p2" }),
    ].map((a) => ({ ...a, referencia: a.id }));
    const r = calcular({
      anuncios: filas,
      casas: [casa(), casa({ id: "p2", estado: "vendida" }), casa({ id: "p3" })],
      clientes: [cliente("c1", { anuncio_id: "mucho" }), cliente("c2", { anuncio_id: "mucho" }), cliente("c3", { anuncio_id: "poco" })],
    });
    expect(r.anuncios.map((a) => a.id)).toEqual(["vendida", "vencido", "por-vencer", "borrador", "mucho", "poco", "pausado"]);
  });
});

describe("el diagnóstico en una frase", () => {
  const frase = (x: Partial<DatosRendimiento<ClienteDeAnuncio>> = {}) => uno(x).diagnostico;
  const publicadoHace = (dias: number) => [anuncio({ publicado_en: new Date(Date.parse(`${hoy}T00:00:00Z`) - dias * 86_400_000).toISOString().slice(0, 10) })];

  it("un anuncio de hoy no sale regañado: sin contactos se le dan dos semanas", () => {
    expect(frase({ anuncios: publicadoHace(0) })).toEqual({ tipo: "reciente", texto: "Recién publicado: dale unos días", tono: "gris" });
    expect(frase({ anuncios: publicadoHace(6) }).tipo).toBe("reciente");
    expect(frase({ anuncios: publicadoHace(7) })).toEqual({ tipo: "esperando", texto: "Todavía no escribe nadie: dale dos semanas antes de cambiarlo", tono: "gris" });
    expect(frase({ anuncios: publicadoHace(13) }).tipo).toBe("esperando");
    expect(frase({ anuncios: publicadoHace(14) })).toEqual({ tipo: "nadie_escribe", texto: "Nadie escribe: cambia la primera foto o el título", tono: "ambar" });
  });

  it("sin saber cuándo se publicó, no regaña", () => {
    expect(frase({ anuncios: [anuncio({ publicado_en: null })] })).toMatchObject({ tipo: "esperando", texto: "Todavía no escribe nadie por este anuncio" });
  });

  it("con uno o dos clientes dice que es poco para concluir", () => {
    expect(frase({ clientes: clientes(1) })).toEqual({ tipo: "poco", texto: "Escribió 1 cliente: todavía es poco para sacar conclusiones", tono: "gris" });
    expect(frase({ clientes: clientes(2), visitas: [visita("c1")] }).texto).toBe("Escribieron 2 clientes: todavía es poco para sacar conclusiones");
  });

  it("escriben y no visitan; visitan y no ofrecen", () => {
    expect(frase({ clientes: clientes(3) })).toEqual({ tipo: "sin_visitas", texto: "Escriben y no visitan: revisa el precio y qué tan rápido se contesta", tono: "ambar" });
    expect(frase({ clientes: clientes(4), visitas: ["c1", "c2"].map((c) => visita(c)) })).toEqual({ tipo: "sigue", texto: "Escriben y visitan: pregúntales qué les pareció", tono: "verde" });
    expect(frase({ clientes: clientes(4), visitas: ["c1", "c2", "c3"].map((c) => visita(c)) })).toEqual({ tipo: "sin_ofertas", texto: "Visitan y no ofrecen: revisa el precio", tono: "ambar" });
  });

  it("si alguien negocia o ya cerró, va bien aunque sean pocos", () => {
    expect(frase({ clientes: [cliente("c1", { etapa: "negociando" })] })).toEqual({ tipo: "va_bien", texto: "Va bien: 1 cliente está negociando", tono: "verde" });
    expect(frase({ clientes: [...clientes(1, { etapa: "cerrado" })] }).texto).toBe("Va bien: ya dejó 1 cierre");
    expect(frase({ anuncios: publicadoHace(2), clientes: clientes(2, { etapa: "negociando" }) }).texto).toBe("Va bien: 2 clientes están negociando");
  });

  it("si traía clientes y hace un mes que no escribe nadie, lo dice", () => {
    expect(frase({ clientes: clientes(5, { created_at: "2026-11-15T15:00:00Z" }) })).toEqual({
      tipo: "sin_nuevos",
      texto: "Hace un mes que no escribe nadie: cambia la primera foto o el título",
      tono: "ambar",
    });
  });

  it("si la casa ya se vendió o se alquiló, manda a quitarlo, aunque esté vencido o pausado", () => {
    for (const estado of ["activo", "vencido", "pausado"] as const) {
      expect(frase({ anuncios: [anuncio({ estado })], casas: [casa({ estado: "vendida" })] })).toEqual({ tipo: "quitar", texto: "Esta casa ya se vendió: quita el anuncio de Encuentra24", tono: "rojo" });
    }
    expect(frase({ casas: [casa({ estado: "alquilada" })] }).texto).toBe("Esta casa ya se alquiló: quita el anuncio de Encuentra24");
    expect(frase({ anuncios: [anuncio({ estado: "borrador" })], casas: [casa({ estado: "vendida" })] })).toMatchObject({ tipo: "no_publicar", texto: "Esta casa ya se vendió: no publiques este anuncio" });
    expect(frase({ casas: [casa({ estado: "reservada" })] }).tipo).toBe("nadie_escribe");
  });

  it("vencido, pausado, por publicar o con la casa pausada: eso va antes que los números", () => {
    const con = (estado: AnuncioGuardado["estado"]) => frase({ anuncios: [anuncio({ estado })], clientes: clientes(5) });
    expect(con("vencido")).toEqual({ tipo: "vencido", texto: "Está vencido: nadie lo ve hasta que lo renueves", tono: "rojo" });
    expect(con("pausado")).toEqual({ tipo: "pausado", texto: "Está pausado: nadie lo ve hasta que lo reactives", tono: "gris" });
    expect(con("borrador")).toEqual({ tipo: "por_publicar", texto: "Falta publicarlo: todavía nadie lo ve", tono: "gris" });
    expect(frase({ casas: [casa({ estado: "inactiva" })] })).toEqual({ tipo: "casa_pausada", texto: "La casa está pausada en Mis casas y el anuncio sigue publicado", tono: "ambar" });
  });
});

describe("qué hacer hoy", () => {
  const lista = (x: Partial<DatosRendimiento<ClienteDeAnuncio>>) => {
    const casas = x.casas ?? [casa()];
    return queHacerAnuncios(calcular({ ...x, casas }).anuncios, casas);
  };

  it("en orden: vencidos, por vencer en 7 días, por publicar, casa cerrada con anuncio, casas sin anuncio", () => {
    const casas = ["p1", "p2", "p3", "p4", "p5", "p6"].map((id) => casa({ id, titulo: `Casa ${id}`, estado: id === "p4" ? "vendida" : "activa" }));
    const r = lista({
      casas,
      anuncios: [
        anuncio({ id: "bien", referencia: "R0", propiedad_id: "p6", vence_en: "2026-12-31" }),
        anuncio({ id: "vendida", referencia: "R4", titulo: "Belén", propiedad_id: "p4" }),
        anuncio({ id: "borrador", referencia: "R3", titulo: "Río Oro", estado: "borrador", propiedad_id: "p3" }),
        anuncio({ id: "por-vencer", referencia: "R2", titulo: "Santa Ana", propiedad_id: "p2", vence_en: "2026-12-30" }),
        anuncio({ id: "vencido", referencia: "R1", titulo: "Escazú", estado: "vencido", vence_en: "2026-12-08" }),
      ],
    });
    expect(r).toEqual([
      { tipo: "vencido", nombre: "Escazú", motivo: "Venció el 8 de diciembre: nadie lo ve hasta que lo renueves", anuncioId: "vencido", casaId: "p1", accion: "renovar", boton: "Ya lo renové", href: null },
      { tipo: "por_vencer", nombre: "Santa Ana", motivo: "Vence el 30 de diciembre: renuévalo en Encuentra24", anuncioId: "por-vencer", casaId: "p2", accion: "renovar", boton: "Ya lo renové", href: null },
      { tipo: "por_publicar", nombre: "Río Oro", motivo: "Falta publicarlo en Encuentra24", anuncioId: "borrador", casaId: "p3", accion: null, boton: "Publicarlo paso a paso", href: "/panel/anuncios/borrador/publicar" },
      { tipo: "quitar", nombre: "Belén", motivo: "Esta casa ya se vendió: quita el anuncio de Encuentra24", anuncioId: "vendida", casaId: "p4", accion: "quitar", boton: "Ya lo quité", href: null },
      { tipo: "sin_anuncio", nombre: "Casa p5", motivo: "No está en Encuentra24", anuncioId: null, casaId: "p5", accion: null, boton: "Preparar su anuncio", href: "/panel/propiedades/p5?hacer=anunciar" },
    ]);
  });

  it("vence en 7 días sí; en 8, todavía no; y primero el que vence antes", () => {
    const con = (...fechas: string[]) => {
      const casas = fechas.map((_, i) => casa({ id: `p${i}` }));
      return lista({ casas, anuncios: fechas.map((vence_en, i) => anuncio({ id: vence_en, referencia: `R${i}`, propiedad_id: `p${i}`, vence_en })) }).map((x) => x.anuncioId);
    };
    expect(con("2026-12-30", "2026-12-31")).toEqual(["2026-12-30"]);
    expect(con("2026-12-30", "2026-12-24", "2027-03-01", "2026-12-27")).toEqual(["2026-12-24", "2026-12-27", "2026-12-30"]);
  });

  it("de una casa con varios anuncios se pide renovar solo el último, y ninguno si ya hay otro publicado o por publicar", () => {
    const viejo = (id: string, vence_en: string) => anuncio({ id, referencia: id, estado: "vencido", vence_en });
    const con = (...anuncios: AnuncioGuardado[]) => lista({ anuncios }).map((x) => [x.tipo, x.anuncioId]);
    expect(con(viejo("v1", "2026-08-01"), viejo("v2", "2026-12-08"))).toEqual([["vencido", "v2"]]);
    expect(con(viejo("v1", "2026-08-01"), anuncio())).toEqual([]);
    expect(con(viejo("v1", "2026-08-01"), anuncio({ id: "b1", referencia: "B1", estado: "borrador" }))).toEqual([["por_publicar", "b1"]]);
    expect(con(viejo("v1", "2026-08-01"), anuncio({ id: "p", referencia: "P", estado: "pausado" }))).toEqual([["vencido", "v1"]]);
  });

  it("de una casa vendida no se pide renovar ni publicar: solo quitar lo que se ve", () => {
    const casas = [casa({ estado: "vendida" })];
    expect(lista({ casas, anuncios: [anuncio({ estado: "vencido", vence_en: "2026-12-08" })] }).map((x) => x.tipo)).toEqual(["quitar"]);
    expect(lista({ casas, anuncios: [anuncio({ estado: "borrador" })] })).toEqual([]);
  });

  it("una casa activa con su anuncio pausado pide reactivarlo, no preparar otro", () => {
    expect(lista({ anuncios: [anuncio({ estado: "pausado" })] })).toMatchObject([{ tipo: "pausado", accion: "reactivar", boton: "Reactivarlo", anuncioId: "a1" }]);
  });

  it("de una casa pausada en Mis casas solo se pide pausar lo que sigue publicado", () => {
    const casas = [casa({ estado: "inactiva" })];
    expect(lista({ casas, anuncios: [anuncio({ vence_en: "2026-12-24" })] })).toEqual([
      { tipo: "casa_pausada", nombre: "Escazú con piscina", motivo: "La casa está pausada en Mis casas y el anuncio sigue publicado", anuncioId: "a1", casaId: "p1", accion: "pausar", boton: "Ya lo pausé", href: null },
    ]);
    for (const estado of ["vencido", "pausado", "borrador"] as const) expect(lista({ casas, anuncios: [anuncio({ estado })] })).toEqual([]);
  });

  it("una casa con enlace de Encuentra24 ya está allá; si quitó su anuncio, ya no", () => {
    expect(lista({ anuncios: [], casas: [casa({ url_e24: "https://www.encuentra24.com/costa-rica-es/1" })] })).toEqual([]);
    expect(lista({ anuncios: [anuncio({ estado: "eliminado" })] }).map((x) => x.tipo)).toEqual(["sin_anuncio"]);
  });

  it("sin nada pendiente, la lista viene vacía", () => {
    expect(lista({ anuncios: [anuncio()] })).toEqual([]);
  });
});
