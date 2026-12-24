import { describe, expect, it } from "vitest";
import { textoReserva, textoSinReserva } from "../lib/crm/casas-historia";
import { armarCasas } from "../lib/crm/casas";
import { detalleDeCasa } from "../lib/crm/casas-detalle";
import { anuncio, casa, cliente, datos, detalle, hace, visita } from "./casas-base";

// La casa por dentro: cada interesado, cada visita con lo que dijeron, a quién se le propuso, a quién le sirve y lo que ha pasado.

const nota = (contacto_id: string, dias: number, texto: string, tipo = "nota", horas = 0) => ({ contacto_id, tipo, texto, created_at: hace(dias, horas) });
const busca = { operacion: "venta" as const, zonas: ["Escazú"], presupuesto_max: 600_000, moneda: "USD" as const };
const otra = casa({ id: "k2", codigo: "P-002", titulo: "Casa en Santa Ana", zona: "Santa Ana", canton: "Santa Ana" });

describe("los interesados, uno por uno", () => {
  it("cada uno con su última visita, lo que ofrece y qué le toca", () => {
    const d = detalle({
      clientes: [
        cliente("c1", { nombre: "Laura Méndez", propiedad_interes_id: "k1", etapa: "negociando", oferta_monto: 460_000 }),
        cliente("c2", { nombre: "Diego Araya", propiedad_interes_id: "k1", etapa: "visita", seguimiento_fecha: "2026-12-22", seguimiento_nota: "Preguntarle qué le pareció" }),
      ],
      visitas: [visita("v1", "c1", 10, "realizada"), visita("v2", "c1", 3, "realizada"), visita("v3", "c1", -2, "confirmada"), visita("v4", "c2", 5, "no_asistio")],
    });
    expect(d.interesados).toMatchObject([
      { id: "c1", nombre: "Laura Méndez", visito: hace(3), proxima: hace(-2), oferta: { monto: 460_000, pctDelPrecio: 92 }, otra: null, paso: { tipo: "visita", texto: "Visita el viernes 25 de diciembre, 12:00 p. m.", urgente: false } },
      { id: "c2", visito: null, proxima: null, paso: { tipo: "recordatorio", texto: "Era para ayer · Preguntarle qué le pareció", urgente: true } },
    ]);
    expect(d.interesados[0]).toMatchObject({ telefono: "+50688880001", etapa: "negociando", ultimoMovimiento: hace(1) });
  });

  it("lo que toca se dice en palabras", () => {
    const paso = (x: Parameters<typeof cliente>[1], e: Partial<Parameters<typeof detalle>[0]> = {}) => detalle({ clientes: [cliente("c1", { propiedad_interes_id: "k1", ...x })], ...e }).interesados[0]!.paso!.texto;
    const chat = (espera: "hablar" | "respuesta" | "sin_contestar") => ({ chats: [{ contacto_id: "c1", conversacion_id: "v", ultimo: { created_at: hace(0, 2), direccion: "entrante" as const }, espera, escribio: hace(0, 2) }] });
    expect(paso({}, chat("hablar"))).toBe("Quiere hablar contigo");
    expect(paso({}, chat("respuesta"))).toBe("Tiene una respuesta por revisar");
    expect(paso({}, chat("sin_contestar"))).toBe("Espera tu respuesta");
    expect(paso({}, { visitas: [visita("v1", "c1", 1, "agendada")] })).toBe("Anotar cómo te fue en la visita de ayer");
    expect(paso({ seguimiento_fecha: "2026-12-23" })).toBe("Hoy toca llamarle");
    expect(paso({ seguimiento_fecha: "2026-12-26", seguimiento_nota: "Mandarle el plano" })).toBe("En 3 días · Mandarle el plano");
    expect(paso({ seguimiento_fecha: "2026-12-20" })).toBe("Tocaba llamarle hace 3 días");
    expect(paso({ seguimiento_fecha: "2026-12-24" })).toBe("Toca llamarle mañana");
    expect(paso({ ultima_actividad_at: hace(9) })).toBe("Hace 9 días que no pasa nada");
    expect(paso({})).toBe("Ponle un recordatorio");
  });

  it("los que hoy quieren otra dicen cuál, y los perdidos por qué", () => {
    const d = detalle({
      casas: [casa(), otra],
      clientes: [cliente("c1", { propiedad_interes_id: "k2" }), cliente("c2", { propiedad_interes_id: "k1", etapa: "perdido", motivo_perdida: "Compró con otro corredor" })],
      visitas: [visita("v1", "c1", 6, "realizada"), visita("v2", "c2", 9, "realizada")],
    });
    expect(d.interesados).toEqual([]);
    expect(d.tambien).toMatchObject([{ id: "c1", otra: { id: "k2", titulo: "Casa en Santa Ana" }, visito: hace(6) }]);
    expect(d.perdidos).toMatchObject([{ id: "c2", motivo: "Compró con otro corredor", visito: hace(9), paso: null }]);
  });
});

describe("las visitas y lo que dijeron", () => {
  const laura = cliente("c1", { nombre: "Laura Méndez", propiedad_interes_id: "k1" });

  it("de la más nueva a la más vieja, con lo anotado en los 3 días siguientes", () => {
    const d = detalle({
      clientes: [laura],
      visitas: [visita("v1", "c1", 20, "realizada"), visita("v2", "c1", 6, "realizada"), visita("v3", "c1", -1, "agendada"), visita("v4", "c1", 1, "agendada"), visita("v5", "c1", 40, "cancelada")],
      actividades: [
        nota("c1", 20, "Fue a ver la casa Casa en Escazú", "visita", -1),
        nota("c1", 19, "Lo llamé: le encantó la terraza", "llamada"),
        nota("c1", 17, "Quiere volver con la esposa"),
        // Cuatro días después ya no se sabe si habla de la visita.
        nota("c1", 16, "Está cambiando de trabajo"),
        nota("c1", 6, "Cómo fue la visita: a la esposa también le gustó", "nota", -2),
        // Antes de la visita no puede ser lo que dijo de ella.
        nota("c1", 21, "Viene con ganas"),
        nota("c1", 6, "Le mandé los planos", "mensaje", -3),
      ],
    });
    expect(d.visitas.map((v) => [v.id, v.situacion])).toEqual([
      ["v3", "por_venir"],
      ["v4", "sin_anotar"],
      ["v2", "hecha"],
      ["v1", "hecha"],
      ["v5", "cancelada"],
    ]);
    expect(d.visitas.find((v) => v.id === "v2")!.dijeron).toMatchObject([{ texto: "A la esposa también le gustó", tipo: "nota" }]);
    expect(d.visitas.find((v) => v.id === "v1")!.dijeron.map((x) => x.texto)).toEqual(["Lo llamé: le encantó la terraza", "Quiere volver con la esposa"]);
  });

  it("si en esos días vio otra casa lo dice: la nota puede hablar de la otra", () => {
    const e = {
      casas: [casa(), otra],
      clientes: [laura],
      visitas: [visita("v1", "c1", 6, "realizada"), visita("v2", "c1", 5, "realizada", "k2"), visita("v3", "c1", 5, "cancelada", "k2")],
      actividades: [nota("c1", 4, "Le quedó grande")],
    };
    expect(detalle(e).visitas).toMatchObject([{ id: "v1", dijeron: [{ texto: "Le quedó grande" }], tambienVio: ["Casa en Santa Ana"] }]);
    expect(detalle({ ...e, visitas: e.visitas.slice(0, 1) }).visitas[0]!.tambienVio).toEqual([]);
  });

  it("lo que se contó al anotar otra visita no se le pega a esta", () => {
    const e = (titulo: string) => ({
      casas: [casa(), otra],
      clientes: [laura],
      visitas: [visita("v1", "c1", 6, "realizada"), visita("v2", "c1", 5, "realizada", "k2")],
      actividades: [
        { contacto_id: "c1", tipo: "visita", texto: `Fue a ver la casa ${titulo}`, created_at: "2026-12-18T19:00:00.000Z" },
        { contacto_id: "c1", tipo: "nota", texto: "Cómo fue la visita: le quedó grande", created_at: "2026-12-18T19:00:00.040Z" },
      ],
    });
    expect(detalle(e("Casa en Santa Ana")).visitas[0]!.dijeron).toEqual([]);
    // Dice que es de esta: no hace falta advertir que vio otra.
    expect(detalle(e("Casa en Escazú")).visitas[0]).toMatchObject({ dijeron: [{ texto: "Le quedó grande", segura: true }] });
    // Aunque la anotara días después.
    expect(detalle({ ...e("Casa en Escazú"), visitas: [visita("v1", "c1", 30, "realizada")] }).visitas[0]!.dijeron).toHaveLength(1);
  });

  it("lo que contó al cancelar una visita no es lo que le pareció la casa cuando la vio", () => {
    const e = (renglon: string) => ({
      clientes: [laura],
      visitas: [visita("v1", "c1", 20, "realizada"), visita("v2", "c1", 5, "cancelada")],
      actividades: [
        { contacto_id: "c1", tipo: "visita", texto: renglon, created_at: "2026-12-18T19:00:00.000Z" },
        { contacto_id: "c1", tipo: "nota", texto: "Cómo fue la visita: se le enfermó la hija", created_at: "2026-12-18T19:00:00.040Z" },
      ],
    });
    for (const renglon of ["Visita a Casa en Escazú del viernes 18 de diciembre, 12:00 p. m. cancelada", "Visita a Casa en Escazú del viernes 18 de diciembre, 12:00 p. m., corregida: se canceló (antes decía «se hizo»)"]) {
      expect(detalle(e(renglon)).visitas.find((v) => v.id === "v1")!.dijeron, renglon).toEqual([]);
    }
  });

  it("lo que contó de una visita que después se corrigió ya no es de ella", () => {
    const con = (estado: string, corregida: string) => ({
      clientes: [cliente("c1", { nombre: "Laura Méndez", propiedad_interes_id: "k1" })],
      visitas: [visita("v1", "c1", 5, estado)],
      actividades: [
        { contacto_id: "c1", tipo: "visita", texto: "Fue a ver la casa Casa en Escazú", created_at: "2026-12-18T19:00:00.000Z" },
        { contacto_id: "c1", tipo: "nota", texto: "Cómo fue la visita: Le gustó mucho.", created_at: "2026-12-18T19:00:00.040Z" },
        ...(corregida ? [{ contacto_id: "c1", tipo: "visita", texto: `Visita a Casa en Escazú del viernes 18 de diciembre, 12:00 p. m., corregida: ${corregida}`, created_at: "2026-12-18T20:00:00.000Z" }] : []),
      ],
    });
    expect(detalle(con("realizada", "")).visitas[0]!.dijeron.map((x) => x.texto)).toEqual(["Le gustó mucho."]);
    expect(detalle(con("no_asistio", "no llegó (antes decía «se hizo»)")).visitas[0]!.dijeron).toEqual([]);
  });

  it("la visita que sigue de esta misma casa se lleva lo que se anotó después de ella", () => {
    const d = detalle({
      clientes: [laura],
      visitas: [visita("v1", "c1", 6, "realizada"), visita("v2", "c1", 5, "realizada")],
      actividades: [nota("c1", 4, "Quiere ofertar")],
    });
    expect(d.visitas.map((v) => [v.id, v.dijeron.length])).toEqual([["v2", 1], ["v1", 0]]);
  });
});

describe("a quién se le propuso y a quién le sirve", () => {
  const clientes = [
    cliente("c1", { nombre: "Ana Soto", busca }),
    cliente("c2", { nombre: "Beto Ruiz", busca: { ...busca, habitaciones: 3 } }),
    cliente("c3", { nombre: "Caro Vega", busca }),
    cliente("c4", { nombre: "Dani Mora", busca }),
    cliente("c5", { nombre: "Eli Rojas", busca, propiedad_interes_id: "k1" }),
    cliente("c6", { nombre: "Fabi León", busca, etapa: "perdido" }),
  ];
  const propuestas = { hechas: new Set(["c3:k1"]), descartadas: new Set(["c4:k1"]) };
  const cuando = new Map([["c3:k1", hace(7)], ["c4:k1", hace(2)]]);

  it("son los mismos que cuenta la casa, primero los que faltan y, entre ellos, los que mejor encajan", () => {
    const d = detalle({ clientes, propuestas }, cuando);
    expect(d.sirve.map((x) => [x.id, x.propuesta])).toEqual([["c2", null], ["c1", null], ["c3", hace(7)]]);
    expect(d.sirve).toHaveLength(d.casa.sirve.total);
    expect(d.casa.sirve.sinProponer).toBe(2);
    expect(d.sirve[1]).toMatchObject({ nombre: "Ana Soto", telefono: "+50688880001", busca: "Compra · Escazú · hasta $600.000" });
  });

  it("la propuesta también se sabe por la Historia, y se dice quién la descartó", () => {
    const d = detalle({ clientes, propuestas: { hechas: new Set(), descartadas: new Set(["c4:k1"]) }, actividades: [nota("c1", 5, "Le propuse Casa en Escazú (P-001)", "mensaje"), nota("c2", 3, "No le interesó Casa en Escazú (P-001)", "mensaje")] }, cuando);
    // A Dani la descartó ella sin proponérsela: no es una propuesta.
    expect(d.propuestas).toEqual([
      { clienteId: "c2", cliente: "Beto Ruiz", cuando: hace(3), noLeIntereso: true },
      { clienteId: "c1", cliente: "Ana Soto", cuando: hace(5), noLeIntereso: false },
    ]);
    expect(d.sirve.map((x) => x.id)).toEqual(["c3", "c1"]);
    expect(d.sirve[1]!.propuesta).toBe(hace(5));
  });
});

describe("contra sus otras", () => {
  const varias = [
    casa({ zona: "Heredia" }),
    casa({ id: "k2", codigo: "P-002", titulo: "Dos", precio: 600_000, zona: "Alajuela" }),
    casa({ id: "k3", codigo: "P-003", titulo: "Tres", precio: 450_000, zona: "Cartago" }),
    casa({ id: "k4", codigo: "P-004", titulo: "Pausada", precio: 400_000, estado: "inactiva" }),
    casa({ id: "k5", codigo: "P-005", titulo: "En colones", precio: 200_000_000, moneda: "CRC" }),
    casa({ id: "k6", codigo: "P-006", titulo: "Sin metros", m2_construccion: null }),
  ];
  it("las mismas que usa la mediana, con esta marcada y de la más cara a la más barata por metro", () => {
    const d = detalle({ casas: varias, clientes: [cliente("c1")], visitas: [visita("v1", "c1", 5, "realizada", "k2")] });
    expect(d.comparables).toMatchObject([
      { id: "k2", titulo: "Dos", m2: 250, porM2: 2400, texto: "$2.400 por m²", visitas: 1, esta: false },
      { id: "k1", porM2: 2000, esta: true, dias: 100, visitas: 0 },
      { id: "k3", porM2: 1800, esta: false },
    ]);
    // Con dos no hay mediana, pero verlas juntas sí sirve.
    expect(d.casa.porM2.comparacion).toBeNull();
  });
  it("si se comparó con las de su zona, solo esas; sola no se compara con nadie", () => {
    const deEscazu = [1, 2, 3].map((n) => casa({ id: `e${n}`, codigo: `E-${n}`, titulo: `Escazú ${n}`, precio: 500_000 + n * 1000 }));
    const d = detalle({ casas: [casa(), ...deEscazu, casa({ id: "k9", codigo: "P-9", zona: "Heredia" })] });
    expect(d.casa.porM2.comparacion?.donde).toBe("Escazú");
    expect(d.comparables.map((c) => c.id)).toEqual(["e3", "e2", "e1", "k1"]);
    expect(detalle().comparables).toEqual([]);
    expect(detalle({ casas: varias.map((c) => (c.id === "k1" ? { ...c, precio: null } : c)) }).comparables).toEqual([]);
  });
});

describe("lo que ha pasado, de lo más nuevo a lo más viejo", () => {
  it("junta la entrada, el anuncio, las llegadas, las visitas, las ofertas, las propuestas y las reservas", () => {
    const d = detalle({
      casas: [casa({ created_at: hace(100) })],
      anuncios: [anuncio({ publicado_en: "2026-11-13" })],
      clientes: [cliente("c1", { nombre: "Laura Méndez", propiedad_interes_id: "k1", anuncio_id: "a1", created_at: hace(30) }), cliente("c2", { nombre: "Diego Araya" })],
      visitas: [visita("v1", "c1", 20, "realizada"), visita("v2", "c2", 12, "no_asistio"), visita("v3", "c2", 11, "cancelada"), visita("v4", "c1", 1, "agendada"), visita("v5", "c1", -3, "agendada")],
      actividades: [
        nota("c1", 10, "Oferta de $440.000,00 por Casa en Escazú", "oferta"),
        nota("c1", 9, "Oferta de $440.000,00 por Otra casa que ya no existe", "oferta"),
        nota("c2", 8, "Le propuse Casa en Escazú (P-001)", "mensaje"),
        nota("c1", 5, textoReserva({ titulo: "Casa en Escazú", codigo: "P-001" }, "2027-01-15")),
        nota("c1", 4, textoSinReserva({ titulo: "Casa en Escazú", codigo: "P-001" })),
        nota("c2", 3, "Le propuse Casa en Santa Ana (P-002)", "mensaje"),
      ],
    });
    expect(d.movimientos.map((m) => m.texto)).toEqual([
      "Visita con Laura Méndez, sin anotar cómo salió",
      "Se quitó la reserva de Laura Méndez",
      "Laura Méndez la reservó hasta el 15 de enero",
      "Se la propusiste a Diego Araya",
      "Laura Méndez ofreció $440.000",
      "Laura Méndez ofreció $440.000",
      "Se canceló la visita de Diego Araya",
      "Diego Araya no llegó a la visita",
      "Laura Méndez la visitó",
      "Laura Méndez escribió desde el anuncio",
      "Se publicó en Encuentra24",
      "Entró al panel",
    ]);
    expect(d.movimientos.at(-2)).toMatchObject({ que: "anuncio", cuando: "2026-11-13", soloDia: true });
    expect(d.movimientos[0]).toMatchObject({ que: "visita", clienteId: "c1", soloDia: false });
    expect(d.llegaron).toEqual([{ id: "c1", nombre: "Laura Méndez", cuando: hace(30) }]);
  });

  it("la venta y de dónde llegó una casa del sitio", () => {
    const cerrada = detalle({
      casas: [casa({ estado: "vendida", codigo: "DP-AB12CD" })],
      clientes: [cliente("c1", { nombre: "Laura Méndez", etapa: "cerrado", cierre_propiedad_id: "k1", cierre_precio: 480_000, cierre_at: hace(2) })],
    });
    expect(cerrada.movimientos).toMatchObject([
      { que: "cierre", texto: "Se vendió a Laura Méndez en $480.000", clienteId: "c1" },
      { que: "entro", texto: "Llegó de tu sitio" },
    ]);
    const deOtro = detalle({ casas: [casa({ estado: "alquilada", operacion: "alquiler" })], marcas: new Map([["k1", { marca: "cerro.otro_corredor", desde: hace(2) }]]) });
    expect(deOtro.movimientos[0]).toMatchObject({ que: "cierre", texto: "La alquiló otro corredor", clienteId: null });
  });
});

it("una casa que no está no tiene detalle", () => {
  const d = datos();
  expect(detalleDeCasa("k9", { ...d, armadas: armarCasas(d), cuando: new Map() })).toBeNull();
});
