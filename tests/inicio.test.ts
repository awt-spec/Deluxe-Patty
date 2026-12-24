import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { armarCartera, totalesCartera, type FilaCasa, type FilaCliente, type FilaVisita } from "../lib/crm/cartera";
import { aQuienes, cifrasInicio, contraLista, cuandoCorto, noLeDaTiempo, partesDinero, porPartes, repartirVisitas, trabajoDeSemana, tratosAbiertos } from "../lib/panel/inicio-reglas";
import { horasDeSalida } from "../lib/asistente/plan";
import { hora } from "../lib/panel/formato-panel";

const ZONA = "America/Costa_Rica";
/** Miércoles 23 de diciembre, 9:00 a. m. en Costa Rica. */
const AHORA = new Date("2026-12-23T15:00:00Z");
const cr = (dia: string, h = "10:00") => new Date(`${dia}T${h}:00-06:00`).toISOString();

const fila = (x: Partial<FilaCliente>): FilaCliente => ({
  id: "c1", nombre: "Ana", telefono: "50688880001", etapa: "interesado", etapa_at: cr("2026-12-20"), created_at: cr("2026-11-02"), busca: null, origen: "whatsapp",
  seguimiento_fecha: null, seguimiento_nota: null, motivo_perdida: null, ultima_actividad_at: null, oferta_monto: null, oferta_moneda: null, propiedad_interes_id: null,
  cierre_precio: null, cierre_comision: null, cierre_moneda: null, cierre_at: null, ...x,
});
const CASAS: FilaCasa[] = [
  { id: "k1", titulo: "Casa", codigo: "K-1", zona: "Escazú", precio: 500_000, moneda: "USD", operacion: "venta", estado: "activa" },
  { id: "k2", titulo: "Apartamento", codigo: "K-2", zona: "Escazú", precio: 1_800, moneda: "USD", operacion: "alquiler", estado: "activa" },
];
const cartera = (clientes: Partial<FilaCliente>[], visitas: FilaVisita[] = []) =>
  armarCartera({ clientes: clientes.map((c, i) => fila({ id: `c${i}`, ...c })), casas: CASAS, visitas, chats: [], comisionPct: 5, zona: "America/Costa_Rica", ahora: AHORA });

describe("las cifras de Inicio", () => {
  it("compara lo ganado con los mismos días del mes pasado, no con el mes entero", () => {
    const cierre = (dia: string, comision: number) => ({ etapa: "cerrado" as const, cierre_at: cr(dia), cierre_comision: comision, cierre_moneda: "USD" });
    const c = cifrasInicio(cartera([cierre("2026-12-10", 3_400), cierre("2026-11-10", 2_000), cierre("2026-11-28", 10_000)]), [], AHORA, ZONA);
    expect(c.ganado.valor).toBe("$3.400");
    // El del 28 de noviembre no entra: hoy es 23.
    expect(c.ganado.cambio).toMatchObject({ sentido: "sube" });
    expect(c.ganado.cambio?.texto).toContain("1.400");
    expect(c.ganado.nota).toBe("1 cierre");
  });

  it("dólares y colones nunca se suman", () => {
    expect(partesDinero({ USD: 100, CRC: 5_000 })).toEqual({ moneda: "USD", principal: "$100", ademas: "₡5.000" });
    expect(partesDinero({ USD: 0, CRC: 5_000 })).toEqual({ moneda: "CRC", principal: "₡5.000", ademas: null });
    expect(partesDinero({ USD: 0, CRC: 0 })).toMatchObject({ moneda: "USD", ademas: null });
  });

  it("una casa que negocian dos se cuenta una vez, y la renta de un mes no se suma al precio de una venta", () => {
    const negocia = (casa: string, oferta?: number) => ({ etapa: "negociando" as const, propiedad_interes_id: casa, oferta_monto: oferta ?? null, oferta_moneda: oferta ? "USD" : null });
    const c = cifrasInicio(cartera([negocia("k1", 450_000), negocia("k1"), negocia("k2")]), [], AHORA, ZONA);
    expect(c.negociando.valor).toBe("$450.000");
    // La cifra es la de las ventas: la nota dice cuántos quedan por fuera.
    expect(c.negociando.nota).toBe("3 clientes, 1 de alquiler");
    expect(cifrasInicio(cartera([negocia("k1", 450_000), negocia("k1")]), [], AHORA, ZONA).negociando.nota).toBe("2 clientes");
    expect(cifrasInicio(cartera([negocia("k2")]), [], AHORA, ZONA).negociando).toMatchObject({ valor: "$1.800", nota: "al mes · 1 cliente" });
  });

  it("«Visitas hechas» son las anotadas: las que pasaron sin anotar y las que vienen van aparte", () => {
    const v = (dia: string, estado: string, de = "10:00", a = "10:45"): FilaVisita => ({ contacto_id: "c0", propiedad_id: "k1", inicio: cr(dia, de), fin: cr(dia, a), estado });
    const visitas = [
      v("2026-12-28", "agendada"),
      v("2026-12-24", "confirmada"),
      // Empezó hace un rato y sigue: ni se hizo ni falta anotarla.
      v("2026-12-23", "confirmada", "08:30", "09:15"),
      v("2026-12-11", "confirmada"),
      v("2026-12-10", "agendada"),
      v("2026-12-09", "realizada"),
      v("2026-12-08", "cancelada"),
      v("2026-12-07", "no_asistio"),
      // La del mes pasado sin anotar no es de este mes.
      v("2026-11-20", "agendada"),
      v("2026-11-05", "realizada"),
      v("2026-11-04", "realizada"),
      // Después del 23: no entra en la comparación.
      v("2026-11-28", "realizada"),
    ];
    const c = cifrasInicio(cartera([{}]), visitas, AHORA, ZONA);
    expect(c.visitas).toMatchObject({ valor: "1", nota: "2 sin anotar · 2 más en agenda" });
    expect(c.visitas.cambio).toMatchObject({ sentido: "baja", texto: "1 menos" });
    expect(cifrasInicio(cartera([{}]), [v("2026-12-10", "agendada")], AHORA, ZONA).visitas).toMatchObject({ valor: "0", nota: "1 sin anotar" });
  });

  it("en una tarjeta angosta la nota se parte después del punto, nunca entre el número y lo que cuenta", () => {
    const renglones = (nota: string) => porPartes(nota)!.split(" ").map((t) => t.replaceAll("\u00a0", " "));
    expect(renglones("4 sin anotar · 8 más en agenda")).toEqual(["4 sin", "anotar ·", "8 más", "en", "agenda"]);
    expect(renglones("y ₡172.000.000 · 3 clientes")).toEqual(["y", "₡172.000.000 ·", "3 clientes"]);
    expect(porPartes(null)).toBeNull();
  });

  it("sin nada que mostrar no dibuja tendencias ni comparaciones de dinero", () => {
    const c = cifrasInicio([], [], AHORA, ZONA);
    expect(c.ganado).toMatchObject({ valor: "$0", cambio: null, tendencia: undefined, nota: "Sin cierres este mes" });
    // Cero contra cero no se compara.
    expect(c.nuevos).toMatchObject({ valor: "0", cambio: null, nota: "Todavía no tienes clientes activos" });
    expect(c.visitas).toMatchObject({ valor: "0", cambio: null, nota: "Ninguna en agenda" });
    expect(c.negociando.nota).toBe("Nadie está negociando");
  });
});

describe("el resto de Inicio", () => {
  it("lo de la semana va por día en la zona del corredor y hoy es el último", () => {
    // 11:30 p. m. del 22 en Costa Rica es el 23 en UTC: cuenta para el 22.
    const t = trabajoDeSemana({ mensajes: [cr("2026-12-22", "23:30"), cr("2026-12-23", "08:00"), cr("2026-12-01")], citasCreadas: [cr("2026-12-18"), cr("2026-12-01")], clientes: [{ created_at: cr("2026-12-21") }] }, AHORA, ZONA);
    expect(t.dias).toHaveLength(7);
    expect(t.dias.map((d) => d.valor)).toEqual([0, 0, 0, 0, 0, 1, 1]);
    expect(t.dias.at(-1)?.nombre).toBe("hoy");
    expect(t.dias.at(-2)?.nombre).toBe("mar");
    expect(t).toMatchObject({ mensajes: 2, hoy: 1, visitas: 1, clientes: 1 });
  });

  it("la fecha corta es como en WhatsApp", () => {
    const corto = (iso: string) => cuandoCorto(iso, AHORA, ZONA, (f) => hora(f, ZONA));
    expect(corto(cr("2026-12-23", "07:05"))).toBe("7:05\u00a0a.\u00a0m.");
    expect(corto(cr("2026-12-22", "23:30"))).toBe("Ayer");
    expect(corto(cr("2026-12-20"))).toMatch(/domingo/i);
    expect(corto(cr("2026-11-11"))).toMatch(/^11 nov/);
  });

  it("reparte las visitas en hoy, mañana y después", () => {
    const v = (id: string, inicio: string) => ({ id, inicio, fin: inicio, estado: "agendada" });
    const r = repartirVisitas([v("a", cr("2026-12-23", "08:00")), v("b", cr("2026-12-24")), v("c", cr("2026-12-27"))], AHORA, ZONA);
    expect([r.hoy, r.manana, r.despues].map((l) => (Array.isArray(l) ? l : l ? [l] : []).map((x) => x.id))).toEqual([["a"], ["b"], ["c"]]);
  });
});

describe("lo que se está negociando", () => {
  const casas = new Map(CASAS.map((c) => [c.id, c]));
  const negocia = (x: Partial<FilaCliente>) => ({ etapa: "negociando" as const, propiedad_interes_id: "k1", ...x });

  it("dice cuánto ofrece contra lo que pide la casa y cuándo lo ofreció", () => {
    const [t] = tratosAbiertos(cartera([negocia({ oferta_monto: 440_000, oferta_moneda: "USD" })]), casas, new Map([["c0", cr("2026-12-20")]]));
    expect(t).toMatchObject({ oferta: { monto: 440_000, moneda: "USD" }, lista: { monto: 500_000, moneda: "USD" }, diferencia: -0.12, ofrecio: cr("2026-12-20"), casa: { titulo: "Casa" } });
    expect(contraLista(t!.diferencia)).toBe("12 % menos");
    expect([contraLista(0), contraLista(0.035), contraLista(null)]).toEqual(["lo que pide", "3,5 % más", null]);
  });

  it("sin oferta, sin casa o en otra moneda no inventa una diferencia", () => {
    const [enColones, sinOferta, sinCasa] = [
      negocia({ oferta_monto: 220_000_000, oferta_moneda: "CRC" }),
      negocia({}),
      negocia({ propiedad_interes_id: null }),
    ].map((x) => tratosAbiertos(cartera([x]), casas, new Map())[0]!);
    expect(enColones).toMatchObject({ diferencia: null, ofrecio: null });
    expect(sinOferta).toMatchObject({ oferta: null, lista: { monto: 500_000 }, diferencia: null });
    expect(sinCasa).toMatchObject({ casa: null, oferta: null, lista: null });
  });

  it("el de una casa que ya se vendió va al final y no suma en lo que puede entrar", () => {
    const vendida = (f: FilaCasa): FilaCasa => (f.id === "k1" ? { ...f, estado: "vendida" } : f);
    const clientes = armarCartera({
      clientes: [fila({ id: "a", etapa: "negociando", propiedad_interes_id: "k1", oferta_monto: 450_000, oferta_moneda: "USD" }), fila({ id: "b", etapa: "negociando", propiedad_interes_id: "k2" })],
      casas: CASAS.map(vendida), visitas: [], chats: [], comisionPct: 5, zona: "America/Costa_Rica", ahora: AHORA,
    });
    expect(tratosAbiertos(clientes, new Map(CASAS.map((c) => [c.id, vendida(c)])), new Map()).map((t) => [t.cliente.id, t.yaCerrada])).toEqual([["b", false], ["a", true]]);
    expect(totalesCartera(clientes).comisionPosible).toEqual({ USD: 1_800, CRC: 0 });
  });

  it("solo los que negocian: primero los que más dejan, y los colones después de los dólares", () => {
    const lista = tratosAbiertos(
      cartera([
        negocia({ oferta_monto: 200_000_000, oferta_moneda: "CRC" }),
        negocia({ oferta_monto: 300_000, oferta_moneda: "USD" }),
        { etapa: "visita", propiedad_interes_id: "k1" },
        negocia({ oferta_monto: 450_000, oferta_moneda: "USD" }),
      ]),
      casas,
      new Map(),
    );
    expect(lista.map((t) => t.cliente.id)).toEqual(["c3", "c1", "c0"]);
  });
});

describe("a quiénes les sirve una casa", () => {
  const c = (nombre: string | null) => ({ nombre, telefono: "+50688880001" });
  it("uno con su nombre completo, dos con el primero, y de tres en adelante cuántos más", () => {
    expect(aQuienes([c("Laura Vargas")])).toBe("Laura Vargas");
    expect(aQuienes([c("Laura Vargas"), c(null)])).toBe("Laura y +506 8888 0001");
    expect(aQuienes([c("Laura Vargas"), c("Marco Solís"), c("Ana"), c("Eva")])).toBe("Laura, Marco y 2 más");
    expect(aQuienes([c("Doña Cecilia Rojas"), c("Inversiones del Este")])).toBe("doña Cecilia e Inversiones del Este");
  });
});

describe("la hora de salida", () => {
  it("si no le da tiempo entre dos visitas, se marca; las demás, no", () => {
    const visita = (h: string, fin: string, zona: string) => ({ inicio: new Date(cr("2026-12-23", h)), fin: new Date(cr("2026-12-23", fin)), zona });
    const [primera, pegada, holgada] = horasDeSalida([visita("10:00", "11:00", "Curridabat"), visita("11:10", "12:00", "Santa Ana"), visita("16:00", "17:00", "Escazú")], "Lindora", ZONA, AHORA);
    expect(pegada).toMatch(/llegas \d+ min tarde/);
    expect([primera!, pegada!, holgada!].map(noLeDaTiempo)).toEqual([false, true, false]);
  });
});

describe("Tu día en una columna angosta", () => {
  // El estado comparte celda con el texto: sin su lugar fijo, el nombre y la casa caían debajo de la hora, en 74 px.
  it("el texto de la visita tiene su lugar fijo al lado de la hora", () => {
    const css = readFileSync(join(__dirname, "../app/panel/(inicio)/inicio.css"), "utf8");
    expect(/\.u-inicio-visita-texto \{([^}]*)\}/.exec(css)?.[1]).toContain("grid-area: 1 / 2;");
  });
});
