import { describe, expect, it } from "vitest";
import { dudasDeVisita, visitaEncima, yaPaso } from "../lib/agenda/revisar-hora";
import { esHora, fechaDeIso, instanteLocal } from "../lib/agenda/tiempo";

const CR = "America/Costa_Rica";
const local = (iso: string) => new Date(`${iso}-06:00`);

describe("fechas y horas que existen", () => {
  it("fechaDeIso valida ida y vuelta: 31 de febrero, mes 13 o 9999-99-99 no existen", () => {
    expect(fechaDeIso("2026-02-28")).toEqual({ anio: 2026, mes: 2, dia: 28, diaSemana: 6 });
    expect(fechaDeIso("2028-02-29")).not.toBeNull();
    for (const mala of ["2026-02-31", "2026-02-29", "2026-13-01", "2026-00-10", "2026-04-31", "9999-99-99", "", "2026-1-5", "mañana"]) {
      expect(fechaDeIso(mala), mala).toBeNull();
    }
  });

  it("esHora e instanteLocal: 25:00 o 10:60 no son horas", () => {
    expect(esHora("23:59")).toBe(true);
    for (const mala of ["25:00", "24:00", "10:60", "9:00", ""]) expect(esHora(mala), mala).toBe(false);
    expect(instanteLocal("2026-11-20", "10:00", CR)?.toISOString()).toBe("2026-11-20T16:00:00.000Z");
    expect(instanteLocal("2026-02-31", "10:00", CR)).toBeNull();
    expect(instanteLocal("2026-11-20", "25:00", CR)).toBeNull();
  });
});

describe("una visita puesta a mano: es su agenda, se le avisa y decide", () => {
  const ahora = local("2026-11-16T09:00"); // lunes
  // Lunes a viernes de 8 a 12.
  const franjas = [1, 2, 3, 4, 5].map((d) => ({ dia_semana: d, hora_inicio: "08:00:00", hora_fin: "12:00:00" }));
  const dudas = (iso: string, extra: Partial<Parameters<typeof dudasDeVisita>[0]> = {}) =>
    dudasDeVisita({ inicio: local(iso), fin: new Date(local(iso).getTime() + 60 * 60_000), ahora, zona: CR, franjas, bloqueos: [], zonaCasa: null, otras: [], ...extra });

  it("una hora que ya pasó se reconoce (con unos minutos de gracia)", () => {
    expect(yaPaso(local("2026-11-10T10:00"), ahora)).toBe(true);
    expect(yaPaso(local("2026-11-16T08:55"), ahora)).toBe(false);
  });

  it("dentro del horario y sin ratos apartados no hay dudas", () => {
    expect(dudas("2026-11-17T10:00")).toEqual([]);
  });

  it("fuera del horario (sábado, o pasándose de las 12) lo dice", () => {
    expect(dudas("2026-11-21T10:00")).toEqual(["Eso cae fuera de tu horario de visitas."]);
    expect(dudas("2026-11-17T11:30")).toEqual(["Eso cae fuera de tu horario de visitas."]);
    // Sin horario guardado no hay con qué comparar.
    expect(dudas("2026-11-21T10:00", { franjas: [] })).toEqual([]);
  });

  it("sobre un rato apartado lo dice; pegada al final, no", () => {
    const bloqueos = [{ inicio: local("2026-11-17T09:30").toISOString(), fin: local("2026-11-17T10:30").toISOString() }];
    expect(dudas("2026-11-17T10:00", { bloqueos })).toEqual(["Eso cae en un rato que apartaste."]);
    expect(dudas("2026-11-17T10:30", { bloqueos })).toEqual([]);
  });
});

describe("dudasDeVisita: lo que hay que saber antes de guardar, sin impedirlo", () => {
  const ahora = local("2026-11-16T09:00"); // lunes
  const franjas = [1, 2, 3, 4, 5].map((d) => ({ dia_semana: d, hora_inicio: "08:00:00", hora_fin: "17:00:00" }));
  const otra = (desde: string, hasta: string, zona: string | null) => ({ inicio: local(desde).toISOString(), fin: local(hasta).toISOString(), zona });
  const dudas = (iso: string, extra: Partial<Parameters<typeof dudasDeVisita>[0]> = {}, minutos = 60) =>
    dudasDeVisita({
      inicio: local(iso),
      fin: new Date(local(iso).getTime() + minutos * 60_000),
      ahora,
      zona: CR,
      franjas,
      bloqueos: [],
      zonaCasa: "Escazú",
      otras: [],
      ...extra,
    });

  it("F5: pegada a otra visita en otra zona dice cuántos minutos tarde llegaría", () => {
    const antes = otra("2026-11-17T14:00", "2026-11-17T15:00", "Río Oro");
    expect(dudas("2026-11-17T15:00", { otras: [antes] })).toEqual(["Llegarías unos 25 min tarde: antes tienes una visita en Río Oro que termina a las 3:00 p. m."]);
    // Con media hora en medio sí da tiempo.
    expect(dudas("2026-11-17T15:30", { otras: [antes] })).toEqual([]);
    // Con quince minutos falta la diferencia.
    expect(dudas("2026-11-17T15:15", { otras: [antes] })[0]).toMatch(/^Llegarías unos 10 min tarde/);
  });

  it("F5: también mira la visita que sigue", () => {
    const despues = otra("2026-11-17T11:00", "2026-11-17T12:00", "Curridabat");
    expect(dudas("2026-11-17T10:00", { otras: [despues] })).toEqual(["Llegarías unos 35 min tarde a la visita de las 11:00 a. m. en Curridabat."]);
  });

  it("solo cuentan la de justo antes y la de justo después, estén en el orden que estén", () => {
    const lejos = otra("2026-11-17T08:00", "2026-11-17T09:00", "Curridabat");
    const justo = otra("2026-11-17T09:30", "2026-11-17T10:30", "Escazú");
    expect(dudas("2026-11-17T10:40", { otras: [justo, lejos] })).toEqual([]);
    expect(dudas("2026-11-17T10:40", { otras: [lejos, justo] })).toEqual([]);
  });

  it("sin la zona de alguna de las dos no inventa minutos", () => {
    const sinZona = otra("2026-11-17T14:00", "2026-11-17T15:00", null);
    const rara = otra("2026-11-17T14:00", "2026-11-17T15:00", "Narnia");
    const conocida = otra("2026-11-17T14:00", "2026-11-17T15:00", "Río Oro");
    expect(dudas("2026-11-17T15:00", { otras: [sinZona] })).toEqual([]);
    expect(dudas("2026-11-17T15:00", { otras: [rara] })).toEqual([]);
    expect(dudas("2026-11-17T15:00", { otras: [conocida], zonaCasa: null })).toEqual([]);
  });

  it("F28: a más de seis meses pregunta y escribe el año", () => {
    expect(dudas("2036-11-17T10:00")).toEqual(["Es para el lunes 17 de noviembre de 2036: falta más de medio año."]);
    expect(dudas("2027-04-20T10:00")).toEqual([]);
  });

  it("junta todas las dudas en una sola vez: horario, rato apartado y traslado", () => {
    const antes = otra("2026-11-21T14:00", "2026-11-21T15:00", "Río Oro");
    const bloqueos = [{ inicio: local("2026-11-21T12:00").toISOString(), fin: local("2026-11-21T18:00").toISOString() }];
    expect(dudas("2026-11-21T15:00", { otras: [antes], bloqueos })).toEqual([
      "Eso cae fuera de tu horario de visitas y en un rato que apartaste.",
      "Llegarías unos 25 min tarde: antes tienes una visita en Río Oro que termina a las 3:00 p. m.",
    ]);
  });

  it("visitaEncima: cuál ocupa esa hora; pegadas no chocan", () => {
    const a = { ...otra("2026-11-17T14:00", "2026-11-17T15:00", "Río Oro"), id: "a" };
    const b = { ...otra("2026-11-17T16:00", "2026-11-17T17:00", "Escazú"), id: "b" };
    const cual = (desde: string, hasta: string) => visitaEncima({ inicio: local(desde), fin: local(hasta) }, [a, b])?.id ?? null;
    expect(cual("2026-11-17T14:30", "2026-11-17T15:30")).toBe("a");
    expect(cual("2026-11-17T15:00", "2026-11-17T16:00")).toBeNull();
    expect(cual("2026-11-17T13:00", "2026-11-17T18:00")).toBe("a");
  });
});
