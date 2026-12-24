import { describe, expect, it } from "vitest";
import { armarCartera, ganado, totalesCartera, type FilaCasa, type FilaCliente, type FilaVisita } from "@/lib/crm/cartera";
import { armarResultados, leerTipo, type Tipo } from "@/lib/crm/resultados";
import { cifrasInicio } from "@/lib/panel/inicio-reglas";
import type { Periodo } from "@/lib/panel/periodos";

// Las cuentas de "Resultados" con un negocio chico que se puede revisar a mano: tres ventas, un alquiler, tres que se perdieron y
// cuatro que negocian. Hoy es miércoles 23 de diciembre de 2026, mediodía en Costa Rica.

const ZONA = "America/Costa_Rica";
const AHORA = new Date("2026-12-23T18:00:00Z");

const casa = (id: string, campos: Partial<FilaCasa> = {}): FilaCasa => ({ id, titulo: id, codigo: id, zona: "Escazú", precio: 400_000, moneda: "USD", operacion: "venta", estado: "activa", ...campos });
const CASAS = [
  casa("vendida", { precio: 385_000, estado: "vendida" }),
  casa("vendida-crc", { precio: 98_500_000, moneda: "CRC", estado: "vendida" }),
  casa("alquilada", { precio: 3_500, operacion: "alquiler", estado: "alquilada" }),
  casa("grande", { precio: 1_250_000 }),
  casa("reservada", { precio: 185_000_000, moneda: "CRC", estado: "reservada" }),
  casa("apto", { precio: 2_800, operacion: "alquiler" }),
];

const cliente = (id: string, campos: Partial<FilaCliente> = {}): FilaCliente => ({
  id,
  nombre: id,
  telefono: "+50688000001",
  etapa: "interesado",
  etapa_at: "2026-12-01T15:00:00Z",
  created_at: "2026-12-01T15:00:00Z",
  busca: { operacion: "venta" },
  origen: "whatsapp",
  seguimiento_fecha: null,
  seguimiento_nota: null,
  motivo_perdida: null,
  ultima_actividad_at: null,
  oferta_monto: null,
  oferta_moneda: "USD",
  propiedad_interes_id: null,
  cierre_propiedad_id: null,
  cierre_precio: null,
  cierre_comision: null,
  cierre_moneda: "USD",
  cierre_at: null,
  ...campos,
});
const cerro = (id: string, cierre_at: string, campos: Partial<FilaCliente>) => cliente(id, { etapa: "cerrado", etapa_at: cierre_at, cierre_at, ...campos });

const CLIENTES = [
  // Diciembre: un alquiler. Llegó el 5 y cerró el 21.
  cerro("Valeria", "2026-12-21T18:00:00Z", { created_at: "2026-12-05T18:00:00Z", origen: "anuncio", busca: {}, cierre_propiedad_id: "alquilada", cierre_precio: 3_400, cierre_comision: 3_400 }),
  // 30 de noviembre a las 9 p. m. en Costa Rica: en UTC ya es diciembre.
  cerro("Esteban", "2026-12-01T03:00:00Z", { created_at: "2026-10-30T18:00:00Z", origen: "referido", cierre_propiedad_id: null, cierre_precio: 248_000, cierre_comision: 12_400 }),
  cerro("Paola", "2026-10-15T18:00:00Z", { created_at: "2026-09-07T18:00:00Z", cierre_propiedad_id: "vendida-crc", cierre_precio: 96_000_000, cierre_comision: 4_800_000, cierre_moneda: "CRC" }),
  cerro("Carlos", "2026-08-10T18:00:00Z", { created_at: "2026-07-07T18:00:00Z", origen: "referido", cierre_propiedad_id: "vendida", cierre_precio: 372_000, cierre_comision: 18_600 }),
  // Se perdieron: uno en noviembre, después de ofertar (la oferta ya no está anotada), y dos en diciembre.
  cliente("Lucía", { etapa: "perdido", etapa_at: "2026-11-10T18:00:00Z", created_at: "2026-10-01T18:00:00Z", motivo_perdida: "No le alcanzó el dinero" }),
  cliente("Mario", { etapa: "perdido", etapa_at: "2026-12-10T18:00:00Z", created_at: "2026-12-02T18:00:00Z", motivo_perdida: "Ya no contesta" }),
  cliente("Nadia", { etapa: "perdido", etapa_at: "2026-12-12T18:00:00Z", created_at: "2026-12-03T18:00:00Z" }),
  // Negocian: dos la misma casa, una reservada y un alquiler sin oferta.
  cliente("Robert", { etapa: "negociando", origen: "anuncio", propiedad_interes_id: "grande", oferta_monto: 1_100_000 }),
  cliente("Marco", { etapa: "negociando", propiedad_interes_id: "grande", oferta_monto: 1_000_000 }),
  cliente("Andrea", { etapa: "negociando", propiedad_interes_id: "reservada", oferta_monto: 172_000_000, oferta_moneda: "CRC" }),
  cliente("Sofía", { etapa: "negociando", busca: { operacion: "alquiler" }, propiedad_interes_id: "apto" }),
  // Va empezando: no ha dicho si compra o alquila.
  cliente("Nuevo", { etapa: "nuevo", busca: {}, origen: null, created_at: "2026-12-22T18:00:00Z", etapa_at: "2026-12-22T18:00:00Z" }),
];
const visita = (contacto_id: string, inicio: string, estado = "realizada"): FilaVisita => ({ contacto_id, propiedad_id: null, inicio, estado });
const VISITAS = [
  visita("Valeria", "2026-12-15T16:00:00Z"),
  visita("Mario", "2026-12-08T16:00:00Z", "no_asistio"),
  visita("Mario", "2026-12-06T16:00:00Z"),
  visita("Esteban", "2026-11-20T16:00:00Z"),
  visita("Esteban", "2026-11-12T16:00:00Z"),
  visita("Carlos", "2026-07-20T16:00:00Z"),
];

const cartera = (clientes = CLIENTES) => armarCartera({ clientes, casas: CASAS, visitas: VISITAS, chats: [], comisionPct: 5, zona: "America/Costa_Rica", ahora: AHORA });
const armar = (periodo: Periodo, tipo: Tipo = "todos", clientes = CLIENTES) =>
  armarResultados({
    clientes: cartera(clientes),
    casas: new Map(CASAS.map((c) => [c.id, c])),
    visitas: VISITAS,
    ofertas: [{ contacto_id: "Lucía" }],
    periodo,
    tipo,
    ahora: AHORA,
    zona: ZONA,
  });
const nombres = (lista: { cliente: { id: string } }[]) => lista.map((x) => x.cliente.id);

describe("lo ganado", () => {
  it("es lo que cerró en el periodo, por moneda y contra los mismos días de antes; al lado, el mes anterior completo", () => {
    const mes = armar("mes");
    expect(mes.ganado.montos).toEqual({ USD: 3_400, CRC: 0 });
    // Del 1 al 23 de noviembre no hubo nada; el de Esteban fue el 30.
    expect(mes.ganado.antes).toEqual({ USD: 0, CRC: 0 });
    expect(mes.ganado.completo).toEqual({ nombre: "Mes pasado", montos: { USD: 12_400, CRC: 0 } });
    expect(mes.rango.contra).toBe("los mismos días de noviembre");
    expect(nombres(mes.cierres.filas)).toEqual(["Valeria"]);
  });

  it("dólares y colones van siempre por separado", () => {
    const anio = armar("anio");
    expect(anio.ganado.montos).toEqual({ USD: 34_400, CRC: 4_800_000 });
    expect(anio.ganado.completo).toEqual({ nombre: "Año pasado", montos: { USD: 0, CRC: 0 } });
    expect(armar("mes_pasado").ganado).toEqual({ montos: { USD: 12_400, CRC: 0 }, antes: { USD: 0, CRC: 4_800_000 }, completo: null });
    expect(armar("todo").ganado).toEqual({ montos: { USD: 34_400, CRC: 4_800_000 }, antes: null, completo: null });
    expect(armar("anio_pasado").cierres.filas).toEqual([]);
  });

  it("da lo mismo que el Inicio y que la cartera de Clientes", () => {
    const clientes = cartera();
    expect(cifrasInicio(clientes, VISITAS, AHORA, ZONA).ganado.valor).toBe("$3.400");
    expect(armar("todo").ganado.montos).toEqual(ganado(clientes.filter((c) => c.etapa === "cerrado")));
    expect(armar("mes").puedeEntrar.todo).toEqual(totalesCartera(clientes).comisionPosible);
  });

  it("doce meses hasta el de hoy, en la zona del corredor", () => {
    const { meses } = armar("mes");
    expect(meses).toHaveLength(12);
    expect(meses[0]).toMatchObject({ clave: "2026-01", nombre: "enero" });
    expect(meses.at(-1)).toEqual({ clave: "2026-12", nombre: "diciembre", ganado: { USD: 3_400, CRC: 0 }, cierres: 1, enCurso: true });
    expect(meses.at(-2)).toMatchObject({ clave: "2026-11", ganado: { USD: 12_400, CRC: 0 }, enCurso: false });
    expect(meses.at(-3)!.ganado).toEqual({ USD: 0, CRC: 4_800_000 });
  });
});

describe("los cierres", () => {
  it("cada uno con su precio de lista, la diferencia, la comisión y los días que tardó, del más reciente al más viejo", () => {
    const { filas, ventas, alquileres, vendido } = armar("todo").cierres;
    expect(nombres(filas)).toEqual(["Valeria", "Esteban", "Paola", "Carlos"]);
    expect(filas[0]).toMatchObject({ operacion: "alquiler", moneda: "USD", precio: 3_400, lista: 3_500, diferencia: -2.86, comision: 3_400, comisionPct: 100, dias: 16 });
    expect(filas[3]).toMatchObject({ operacion: "venta", casa: { codigo: "vendida" }, lista: 385_000, diferencia: -3.38, comisionPct: 5, dias: 34 });
    expect(filas[1]).toMatchObject({ casa: null, lista: null, diferencia: null, dias: 31 });
    // Lo vendido no lleva la renta: es otra cosa.
    expect({ ventas, alquileres, vendido }).toEqual({ ventas: 3, alquileres: 1, vendido: { USD: 620_000, CRC: 96_000_000 } });
  });

  it("un precio de lista en otra moneda no se compara", () => {
    const enColones = CLIENTES.map((c) => (c.id === "Carlos" ? { ...c, cierre_moneda: "CRC", cierre_precio: 190_000_000 } : c));
    expect(armar("todo", "todos", enColones).cierres.filas.at(-1)).toMatchObject({ lista: null, diferencia: null });
  });

  it("los días de quien se agregó a mano al cerrar (o después) no se saben: no son cero ni negativos", () => {
    const tarde = CLIENTES.map((c) => (c.id === "Carlos" ? { ...c, created_at: "2026-08-10T15:00:00Z" } : c.id === "Paola" ? { ...c, created_at: "2026-12-01T15:00:00Z" } : c));
    const r = armar("todo", "todos", tarde);
    expect(r.cierres.filas.map((f) => f.dias)).toEqual([16, 31, null, null]);
    expect(r.esfuerzo.dias.ventas).toEqual({ casos: [31], mediana: null });
  });

  it("los que no tienen la comisión anotada se avisan; una comisión de cero sí está anotada", () => {
    const raros = CLIENTES.map((c) => (c.id === "Valeria" ? { ...c, cierre_comision: null } : c.id === "Esteban" ? { ...c, cierre_comision: 0 } : c));
    const r = armar("todo", "todos", raros);
    expect(nombres(r.sinComision)).toEqual(["Valeria"]);
    expect(r.cierres.filas[1]).toMatchObject({ comision: 0, comisionPct: 0 });
    expect(armar("mes_pasado", "todos", raros).sinComision).toEqual([]);
  });

  it("un cierre viejo sin fecha cuenta el día en que pasó a Cerró", () => {
    const viejo = CLIENTES.map((c) => (c.id === "Carlos" ? { ...c, cierre_at: null } : c));
    expect(armar("anio", "todos", viejo).ganado.montos.USD).toBe(34_400);
  });
});

describe("lo que puede entrar", () => {
  it("una vez por casa, del más seguro al menos, con cuánto baja de la lista", () => {
    const { tratos, todo, casiSeguro } = armar("mes").puedeEntrar;
    // La casa grande la quieren dos: solo se vende una vez.
    expect(nombres(tratos)).toEqual(["Andrea", "Robert", "Sofía"]);
    expect(tratos[0]).toMatchObject({ reservada: true, oferta: 172_000_000, lista: 185_000_000, diferencia: -7.03, moneda: "CRC" });
    expect(tratos[1]).toMatchObject({ reservada: false, oferta: 1_100_000, diferencia: -12 });
    expect(tratos[2]).toMatchObject({ oferta: null, lista: 2_800, diferencia: null });
    // 5 % en las ventas y un mes de renta en el alquiler.
    expect(todo).toEqual({ USD: 57_800, CRC: 8_600_000 });
    expect(casiSeguro).toEqual({ USD: 0, CRC: 8_600_000 });
  });

  it("quien sigue negociando una casa que ya se vendió a otro no suma: sale aparte", () => {
    const r = armar("mes", "todos", [...CLIENTES, cliente("Irene", { etapa: "negociando", propiedad_interes_id: "vendida", oferta_monto: 380_000 })]);
    expect(nombres(r.puedeEntrar.tratos)).toEqual(["Andrea", "Robert", "Sofía"]);
    expect(r.puedeEntrar.casaCerrada.map((c) => c.id)).toEqual(["Irene"]);
    expect(r.puedeEntrar.todo).toEqual({ USD: 57_800, CRC: 8_600_000 });
    expect(r.trimestre.total).toEqual(armar("mes").trimestre.total);
  });

  it("no depende del periodo, y el trimestre dice en qué queda si todo cierra", () => {
    const r = armar("anio_pasado");
    expect(r.puedeEntrar.todo.USD).toBe(57_800);
    expect(r.trimestre).toEqual({
      ganado: { USD: 15_800, CRC: 4_800_000 },
      casiSeguro: { USD: 0, CRC: 8_600_000 },
      negociando: { USD: 57_800, CRC: 0 },
      total: { USD: 73_600, CRC: 13_400_000 },
    });
  });

  it("de los que negociaron y ya terminaron, cuántos cerraron: también cuenta quien ofreció y se perdió", () => {
    expect(armar("mes").puedeEntrar.historia).toEqual({ cerraron: 4, de: 5 });
  });
});

describe("hasta dónde llegan y cuántos cierran", () => {
  it("por hechos y contando a los perdidos; cada paso dice quién no pasó de ahí", () => {
    const { pasos } = armar("todo");
    expect(pasos.map((p) => [p.paso, p.n])).toEqual([["llego", 12], ["vio", 10], ["negocio", 9], ["cerro", 4]]);
    const deAqui = (i: number) => ({ siguen: pasos[i]!.siguen.map((c) => c.id), perdidos: pasos[i]!.perdidos.map((c) => c.id) });
    expect(deAqui(0)).toEqual({ siguen: ["Nuevo"], perdidos: ["Nadia"] });
    expect(deAqui(1)).toEqual({ siguen: [], perdidos: ["Mario"] });
    expect(deAqui(2)).toEqual({ siguen: ["Robert", "Marco", "Andrea", "Sofía"], perdidos: ["Lucía"] });
    expect(deAqui(3)).toEqual({ siguen: [], perdidos: [] });
  });

  it("en un periodo cuenta a los que llegaron en él, no a los que cerraron en él", () => {
    expect(armar("mes").pasos.map((p) => p.n)).toEqual([8, 6, 5, 1]);
    expect(armar("anio_pasado").pasos.map((p) => p.n)).toEqual([0, 0, 0, 0]);
  });

  it("una sola tasa: de los que terminaron en el periodo, los que cerraron", () => {
    expect(armar("todo").terminaron).toEqual({ cerraron: 4, de: 7, antes: null });
    expect(armar("mes").terminaron).toEqual({ cerraron: 1, de: 3, antes: { cerraron: 0, de: 1 } });
  });
});

describe("de dónde vienen", () => {
  it("lo que pasó en el periodo por origen: los cierres y el dinero suman lo mismo que arriba", () => {
    const { origenes, cierres, ganado: total } = armar("todo");
    expect(origenes[0]).toEqual({ origen: "referido", nombre: "Recomendados", llegaron: 2, vieron: 2, cerraron: 2, ganado: { USD: 31_000, CRC: 0 } });
    expect(origenes.map((o) => o.origen)).toEqual(["referido", "whatsapp", "anuncio", "otro"]);
    expect(origenes.reduce((n, o) => n + o.cerraron, 0)).toBe(cierres.filas.length);
    expect(origenes.reduce((n, o) => n + o.ganado.USD, 0)).toBe(total.montos.USD);
    expect(origenes.reduce((n, o) => n + o.ganado.CRC, 0)).toBe(total.montos.CRC);
  });

  it("quien separa a los que llegaron por el sitio los ve aparte, y todo sigue sumando lo mismo", () => {
    const junto = armar("todo");
    const separado = armar("todo", "todos", CLIENTES.map((c) => (c.id === "Andrea" ? { ...c, origen: "sitio" } : c)));
    expect(separado.origenes.find((o) => o.origen === "sitio")).toMatchObject({ nombre: "Tu sitio web", llegaron: 1 });
    for (const dato of ["llegaron", "vieron", "cerraron"] as const) expect(separado.origenes.reduce((n, o) => n + o[dato], 0)).toBe(junto.origenes.reduce((n, o) => n + o[dato], 0));
    expect(separado.ganado).toEqual(junto.ganado);
  });

  it("en un mes no salen los orígenes sin nada", () => {
    expect(armar("mes_pasado").origenes).toEqual([{ origen: "referido", nombre: "Recomendados", llegaron: 0, vieron: 1, cerraron: 1, ganado: { USD: 12_400, CRC: 0 } }]);
  });
});

describe("por qué se pierden", () => {
  it("cada motivo con cuántos y hasta dónde habían llegado; los que no tienen motivo van al final y se avisan", () => {
    const { perdidos, sinMotivo } = armar("todo");
    expect(perdidos.motivos.map((m) => [m.motivo, m.clientes.length, m.enPaso])).toEqual([
      ["No le alcanzó el dinero", 1, { llego: 0, vio: 0, negocio: 1 }],
      ["Ya no contesta", 1, { llego: 0, vio: 1, negocio: 0 }],
      [null, 1, { llego: 1, vio: 0, negocio: 0 }],
    ]);
    expect(sinMotivo.map((c) => c.id)).toEqual(["Nadia"]);
    expect(armar("mes_pasado").perdidos.motivos.map((m) => m.motivo)).toEqual(["No le alcanzó el dinero"]);
  });

  it("hay un motivo principal solo con cinco o más anotados y si explica al menos la mitad", () => {
    const con = (...motivos: (string | null)[]) => armar("mes", "todos", motivos.map((motivo_perdida, i) => cliente(`p${i}`, { etapa: "perdido", etapa_at: "2026-12-10T18:00:00Z", motivo_perdida }))).perdidos.principal;
    expect(con("Ya no contesta", "Ya no contesta", "Ya no contesta", "Otra cosa")).toBeNull();
    expect(con("Ya no contesta", "Ya no contesta", "Ya no contesta", "Otra cosa", null)).toBeNull();
    expect(con("Ya no contesta", "Ya no contesta", "Ya no contesta", "Otra cosa", "Una más")).toBe("Ya no contesta");
    expect(con("Ya no contesta", "Ya no contesta", "Otra cosa", "Una más", "Y otra")).toBeNull();
  });
});

describe("tiempo y esfuerzo", () => {
  it("la mediana de días (no el promedio) solo con tres casos o más, ventas y alquileres aparte", () => {
    const { dias } = armar("todo").esfuerzo;
    expect(dias.ventas).toEqual({ casos: [31, 34, 38], mediana: 34 });
    expect(dias.alquileres).toEqual({ casos: [16], mediana: null });
  });

  it("visitas por cierre y cuántas veces no llegaron", () => {
    expect(armar("todo").esfuerzo).toMatchObject({ visitas: { hechas: 4, cierres: 4 }, noLlegaron: { n: 1, de: 6 } });
    expect(armar("mes").esfuerzo).toMatchObject({ visitas: { hechas: 1, cierres: 1 }, noLlegaron: { n: 1, de: 3 } });
  });
});

describe("ventas y alquileres aparte", () => {
  it("la operación es la de la casa que cerró; quien no lo ha dicho cuenta en ventas, como en Clientes", () => {
    const ventas = armar("todo", "ventas");
    const alquileres = armar("todo", "alquileres");
    expect(ventas.ganado.montos).toEqual({ USD: 31_000, CRC: 4_800_000 });
    expect(alquileres.ganado.montos).toEqual({ USD: 3_400, CRC: 0 });
    expect(nombres(alquileres.puedeEntrar.tratos)).toEqual(["Sofía"]);
    expect(ventas.pasos[0]!.n + alquileres.pasos[0]!.n).toBe(12);
    expect(ventas.pasos[0]!.siguen.map((c) => c.id)).toEqual(["Nuevo"]);
    expect(alquileres.esfuerzo.noLlegaron).toEqual({ n: 0, de: 1 });
  });

  it("de la dirección: solo los que existen", () => {
    expect(["ventas", "alquileres", "x", undefined, ["ventas"]].map((v) => leerTipo(v))).toEqual(["ventas", "alquileres", "todos", "todos", "todos"]);
  });
});

it("sin nada todavía no falla ni inventa", () => {
  const r = armar("mes", "todos", []);
  expect(r).toMatchObject({ ganado: { montos: { USD: 0, CRC: 0 } }, terminaron: { cerraron: 0, de: 0 }, origenes: [], sinComision: [], sinMotivo: [], perdidos: { motivos: [], principal: null } });
  expect(r.esfuerzo.dias.ventas).toEqual({ casos: [], mediana: null });
});
