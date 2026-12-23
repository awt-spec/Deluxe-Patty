import { describe, expect, it } from "vitest";
import { horariosLibres } from "../lib/agenda/disponibilidad";
import { cuadriculaMes, instanteLocal, semanaDe } from "../lib/agenda/tiempo";
import type { DatosAgenda } from "../lib/datos/tipos";
import { elegirHoras, type PedidoHoras } from "../lib/panel/horas-buenas";

// Las horas que la pantalla ofrece como botones. Es lunes 16 de noviembre de 2026, 9:00 a. m.; enseña casas de lunes a viernes, de 8 a 5.

const CR = "America/Costa_Rica";
const local = (iso: string) => new Date(`${iso}-06:00`);
const corredor = { zona_horaria: CR, zona_base: "Lindora", duracion_visita_min: 60, margen_visitas_min: 30, anticipacion_min_horas: 3, horizonte_agenda_dias: 14 };
const horarios = [1, 2, 3, 4, 5].map((d) => ({ dia_semana: d, hora_inicio: "08:00", hora_fin: "17:00" }));
const ESCAZU = { zona: "Escazú", canton: "Escazú" };
const cita = (cuando: string, zona: string | null, minutos = 60) => ({ inicio: local(cuando), fin: new Date(local(cuando).getTime() + minutos * 60_000), zona });
const horas = (pedido: Partial<PedidoHoras> = {}, datos: Partial<DatosAgenda> = {}) =>
  elegirHoras(corredor, { horarios, bloqueos: [], citas: [], ...datos }, { casa: ESCAZU, ahora: local("2026-11-16T09:00"), ...pedido });
const cuales = (dias: ReturnType<typeof horas>) => dias.map((d) => [d.fecha, d.cerca, d.horas.map((h) => h.hora).join(" ")]);

describe("elegirHoras", () => {
  it("primero el día en que ya va a estar cerca, con las horas más pegadas a esa visita; luego los demás en orden", () => {
    const citas = [cita("2026-11-19T13:00", "Santa Ana"), cita("2026-11-18T10:00", "Curridabat")];
    expect(cuales(horas({}, { citas }))).toEqual([
      ["2026-11-19", "Santa Ana", "10:00 11:00 15:00 16:00"],
      // Hoy, con 3 horas de anticipación.
      ["2026-11-16", null, "12:00 13:00 15:00 16:00"],
      // Un día sin nada: de la mañana a la tarde, no las cuatro primeras. A las 8 no alcanza a llegar desde Lindora.
      ["2026-11-17", null, "09:00 11:00 14:00 16:00"],
      ["2026-11-18", null, "12:00 13:00 15:00 16:00"],
    ]);
  });

  it("cada día y cada hora se leen en palabras y se pueden mandar tal cual en el formulario", () => {
    const [hoy] = horas();
    expect(hoy).toMatchObject({ fecha: "2026-11-16", dia: "lunes 16 de noviembre", cerca: null });
    expect(hoy!.horas[0]).toEqual({ hora: "12:00", texto: "12:00 p. m." });
    expect(instanteLocal(hoy!.fecha, hoy!.horas[1]!.hora, CR)).toEqual(local("2026-11-16T13:00"));
  });

  it("son las mismas que le ofrece la asistente a un cliente: ninguna de más", () => {
    const [citas, bloqueos] = [[cita("2026-11-17T10:00", "Jacó"), cita("2026-11-19T13:00", "Santa Ana")], [{ inicio: local("2026-11-18T00:00"), fin: local("2026-11-19T00:00") }]];
    const libres = horariosLibres({ ahora: local("2026-11-16T09:00"), zona: CR, horarios, bloqueos, citas, duracionMin: 60, margenMin: 30, anticipacionHoras: 3, horizonteDias: 14, zonaVisita: "Escazú", zonaBase: "Lindora" });
    const todas = horas({ dias: 99, porDia: 99 }, { citas, bloqueos });
    const instantes = todas.flatMap((d) => d.horas.map((h) => instanteLocal(d.fecha, h.hora, CR)!.getTime())).sort((a, b) => a - b);
    expect(instantes).toEqual(libres.map((l) => l.inicio.getTime()));
    // El miércoles está apartado (o lo tiene ocupado en Google).
    expect(todas.map((d) => d.fecha)).not.toContain("2026-11-18");
  });

  it("al mover una visita, ella misma no estorba ni cuenta como cerca, y no se ofrece la hora que ya tiene", () => {
    const [suya, otra] = [cita("2026-11-17T14:00", "Escazú", 90), cita("2026-11-17T09:00", "Curridabat")];
    const mover = { inicio: suya.inicio.toISOString(), fin: suya.fin.toISOString() };
    const martes = (pedido: Partial<PedidoHoras>) => horas({ porDia: 99, ...pedido }, { citas: [suya, otra] }).find((d) => d.fecha === "2026-11-17")!;
    // Conserva su hora y media: a las 4 ya no cabe antes de las 5.
    expect(cuales([martes({ mover })])).toEqual([["2026-11-17", null, "11:00 12:00 13:00 15:00"]]);
    // Como la guarda la base, no como la escribe el código.
    expect(martes({ mover: { inicio: "2026-11-17T20:00:00+00:00", fin: "2026-11-17T21:30:00+00:00" } })).toEqual(martes({ mover }));
    expect(cuales([martes({ mover, minutos: 30 })])[0]![2]).toBe("11:00 12:00 13:00 15:00 16:00");
  });

  it("sin casa, o en una zona que no conoce, no inventa que haya algo cerca", () => {
    const citas = [cita("2026-11-19T13:00", "Santa Ana")];
    for (const casa of [null, { zona: null, canton: null }, { zona: "Narnia", canton: null }]) {
      expect(horas({ casa }, { citas }).map((d) => [d.fecha, d.cerca])).toEqual([["2026-11-16", null], ["2026-11-17", null], ["2026-11-18", null], ["2026-11-19", null]]);
    }
    // Sin zona pero con cantón, vale el cantón.
    expect(horas({ casa: { zona: null, canton: "Escazú" } }, { citas })[0]).toMatchObject({ fecha: "2026-11-19", cerca: "Santa Ana" });
  });

  it("si no hay dónde, no devuelve nada: sin horario, o una visita más larga que la jornada", () => {
    expect(horas({}, { horarios: [] })).toEqual([]);
    expect(horas({ minutos: 600 })).toEqual([]);
  });
});

describe("Las semanas de la agenda", () => {
  it("van de lunes a domingo, también al cambiar de mes o de año", () => {
    expect(semanaDe("2026-12-23")).toEqual(["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27"]);
    expect(semanaDe("2027-01-03")).toEqual(semanaDe("2026-12-28"));
    expect(semanaDe("2027-01-03").at(-1)).toBe("2027-01-03");
    expect(() => semanaDe("2026-02-30")).toThrow();
  });

  it("un mes se ve en semanas enteras: de 4 a 6, con los días que faltan de los meses vecinos", () => {
    const diciembre = cuadriculaMes("2026-12");
    expect(diciembre.map((s) => s.length)).toEqual([7, 7, 7, 7, 7]);
    expect([diciembre[0]![0], diciembre.at(-1)!.at(-1)]).toEqual(["2026-11-30", "2027-01-03"]);
    // Empieza en lunes y dura 28 días; empieza en domingo y dura 31.
    expect(cuadriculaMes("2027-02").map((s) => s[0])).toEqual(["2027-02-01", "2027-02-08", "2027-02-15", "2027-02-22"]);
    expect(cuadriculaMes("2027-08")).toHaveLength(6);
    expect(cuadriculaMes("2027-08").flat().filter((d) => d.startsWith("2027-08"))).toHaveLength(31);
    expect(() => cuadriculaMes("2026-13")).toThrow();
  });
});
