import { describe, expect, it } from "vitest";
import { horariosLibres } from "../lib/agenda/disponibilidad";
import { rutaDelDia, type VisitaRuta } from "../lib/agenda/ruta";
import { resumenMes } from "../lib/agenda/resumen-mes";
import { horasDeSalida } from "../lib/asistente/plan";
import { minutosEntre } from "../lib/agenda/zonas";
import type { EstadoCita } from "../lib/datos/tipos";

const CR = "America/Costa_Rica";
const local = (iso: string) => new Date(`${iso}-06:00`);
const TODOS = [0, 1, 2, 3, 4, 5, 6];
const horarios = TODOS.flatMap((d) => [
  { dia_semana: d, hora_inicio: "08:00:00", hora_fin: "12:00:00" },
  { dia_semana: d, hora_inicio: "13:00:00", hora_fin: "17:00:00" },
]);
const corredor = { zona_horaria: CR, zona_base: "Lindora" as string | null, duracion_visita_min: 60, margen_visitas_min: 30, anticipacion_min_horas: 3 };

/** `cuando`: "2026-12-23T10:00" en Costa Rica. */
const visita = (id: string, cuando: string, zona: string | null, extra: { minutos?: number; estado?: EstadoCita; sinCasa?: boolean; canton?: string } = {}): VisitaRuta => ({
  id,
  inicio: local(cuando).toISOString(),
  fin: new Date(local(cuando).getTime() + (extra.minutos ?? 60) * 60_000).toISOString(),
  estado: extra.estado ?? "confirmada",
  casa: extra.sinCasa ? null : { zona, canton: extra.canton ?? null },
});
const ruta = (visitas: VisitaRuta[], extra: Partial<Parameters<typeof rutaDelDia>[0]> = {}) =>
  rutaDelDia({ fecha: "2026-12-23", visitas, horarios, apartado: [], corredor, ahora: local("2026-12-23T05:00"), ...extra });
const horasDe = (r: ReturnType<typeof ruta>) => r.huecos.flatMap((h) => h.horas.map((x) => x.inicio.getTime()));

describe("rutaDelDia: a qué hora salir y desde dónde", () => {
  // Las tres del miércoles 23 de la cuenta de prueba: Curridabat, Río Oro y Escazú.
  const dia = [visita("c", "2026-12-23T16:00", "Escazú", { estado: "agendada" }), visita("a", "2026-12-23T08:00", "Curridabat"), visita("b", "2026-12-23T14:00", "Río Oro")];

  it("va en orden, la primera sale de la zona base y las demás de la visita anterior", () => {
    const r = ruta(dia);
    expect(r.paradas.map((p) => p.visita.id)).toEqual(["a", "b", "c"]);
    expect(r.cuantas).toBe(3);
    expect(r.paradas[0]!.traslado).toMatchObject({ desde: "Lindora", desdeLaAnterior: false, minutos: minutosEntre("Lindora", "Curridabat"), tarde: 0 });
    expect(r.paradas[1]!.traslado).toMatchObject({ desde: "Curridabat", desdeLaAnterior: true, minutos: minutosEntre("Curridabat", "Río Oro"), tarde: 0 });
    expect(r.paradas[2]!.traslado).toMatchObject({ desde: "Río Oro", desdeLaAnterior: true, tarde: 0 });
    const primera = r.paradas[0]!.traslado!;
    expect(primera.salir.getTime()).toBe(local("2026-12-23T08:00").getTime() - primera.minutos * 60_000);
  });

  it("dice lo mismo, letra por letra, que el plan de la mañana e Inicio (horasDeSalida)", () => {
    const enOrden = [dia[1]!, dia[2]!, dia[0]!];
    const plan = horasDeSalida(enOrden.map((v) => ({ inicio: new Date(v.inicio), fin: new Date(v.fin), zona: v.casa!.zona })), "Lindora", CR, local("2026-12-23T05:00"));
    expect(ruta(dia).paradas.map((p) => p.salida)).toEqual(plan);
  });

  it("vuelta y minutos de carro: con la ida, los tramos y el regreso a la zona base", () => {
    const r = ruta(dia);
    const m = (a: string, b: string) => minutosEntre(a, b)!;
    expect(r.vuelta).toEqual({ hora: new Date(local("2026-12-23T17:00").getTime() + m("Escazú", "Lindora") * 60_000), minutos: m("Escazú", "Lindora"), desde: "Escazú", a: "Lindora" });
    expect(r.carro).toEqual({ minutos: m("Lindora", "Curridabat") + m("Curridabat", "Río Oro") + m("Río Oro", "Escazú") + m("Escazú", "Lindora"), completo: true });
  });

  it("si no da tiempo dice cuántos minutos tarde llegaría, y el mismo número sale en el texto", () => {
    // La visita de Río Oro termina a las 3:00 y la de Escazú empieza a las 3:00.
    const r = ruta([visita("b", "2026-12-23T14:00", "Río Oro"), visita("c", "2026-12-23T15:00", "Escazú")]);
    const min = minutosEntre("Río Oro", "Escazú")!;
    expect(r.paradas[1]!.traslado).toMatchObject({ minutos: min, tarde: min });
    // Sale cuando termina la anterior: antes no puede.
    expect(r.paradas[1]!.traslado!.salir).toEqual(local("2026-12-23T15:00"));
    expect(r.paradas[1]!.salida).toContain(`llegas ${min} min tarde`);
    expect(r.tarde.map((p) => p.visita.id)).toEqual(["c"]);
    expect(ruta(dia).tarde).toEqual([]);
  });

  it("usa el cantón si la casa no tiene zona", () => {
    const r = ruta([visita("a", "2026-12-23T08:00", null, { canton: "Santa Ana" })]);
    expect(r.paradas[0]).toMatchObject({ zona: "Santa Ana", traslado: { minutos: minutosEntre("Lindora", "Santa Ana") } });
  });
});

describe("rutaDelDia: lo que no se sabe se dice, nunca es 0", () => {
  it("visita sin casa: sin traslado, sin vuelta y los minutos de carro quedan incompletos", () => {
    const r = ruta([visita("a", "2026-12-23T08:00", "Escazú"), visita("b", "2026-12-23T14:00", null, { sinCasa: true })]);
    expect(r.paradas[1]).toMatchObject({ zona: null, traslado: null, salida: null, sinTraslado: "No sé cuánto se tarda: la visita no tiene casa." });
    expect(r.vuelta).toBeNull();
    expect(r.sinVuelta).toBe("No sé a qué hora vuelves: la última visita no tiene casa.");
    expect(r.carro).toEqual({ minutos: minutosEntre("Lindora", "Escazú"), completo: false });
  });

  it("cada motivo con su nombre: zona que no se conoce, la anterior sin zona y sin punto de salida", () => {
    const narnia = ruta([visita("a", "2026-12-23T08:00", "Narnia"), visita("b", "2026-12-23T14:00", "Escazú")]);
    expect(narnia.paradas[0]).toMatchObject({ traslado: null, sinTraslado: "No sé cuánto se tarda: no conozco la zona de la casa (Narnia)." });
    expect(narnia.paradas[1]).toMatchObject({ traslado: null, sinTraslado: "No sé cuánto se tarda: falta la zona de la visita de antes." });
    const sinZona = ruta([visita("a", "2026-12-23T08:00", null)]);
    expect(sinZona.paradas[0]!.sinTraslado).toBe("No sé cuánto se tarda: falta la zona de la casa.");
    expect(sinZona.carro).toBeNull();
    const sinBase = ruta([visita("a", "2026-12-23T08:00", "Escazú")], { corredor: { ...corredor, zona_base: null } });
    expect(sinBase.paradas[0]!.sinTraslado).toBe("No sé cuánto se tarda: falta de dónde sales (se pone en Mi horario).");
    expect(sinBase.sinVuelta).toBe("No sé a qué hora vuelves: falta de dónde sales (se pone en Mi horario).");
    const baseInventada = ruta([visita("a", "2026-12-23T08:00", "Escazú")], { corredor: { ...corredor, zona_base: "Narnia" } });
    expect(baseInventada.paradas[0]!.sinTraslado).toBe("No sé cuánto se tarda: no conozco el lugar de donde sales (Narnia).");
  });

  it("un día sin visitas no tiene ruta ni minutos (no dice 0 min)", () => {
    expect(ruta([])).toMatchObject({ paradas: [], cuantas: 0, vuelta: null, sinVuelta: null, carro: null, tarde: [] });
  });
});

describe("rutaDelDia: qué falta y qué sigue", () => {
  const ahora = local("2026-12-23T10:30");
  const dia = [
    visita("hecha", "2026-12-23T07:00", "Escazú", { estado: "realizada" }),
    visita("paso", "2026-12-23T08:00", "Escazú"),
    visita("ahora", "2026-12-23T10:00", "Santa Ana"),
    visita("viene", "2026-12-23T14:00", "Belén", { estado: "agendada" }),
    visita("cancelada", "2026-12-23T15:00", "Belén", { estado: "cancelada" }),
    visita("no-llego", "2026-12-23T09:00", "Belén", { estado: "no_asistio" }),
  ];

  it("separa las que ya pasaron sin anotar, la que está en curso, la que sigue y las sin confirmar", () => {
    const r = ruta(dia, { ahora });
    expect(r.sinAnotar.map((v) => v.id)).toEqual(["paso"]);
    expect(r.enCurso?.visita.id).toBe("ahora");
    expect(r.siguiente?.visita.id).toBe("viene");
    expect(r.sinConfirmar.map((v) => v.id)).toEqual(["viene"]);
  });

  it("canceladas y a las que no llegaron se ven aparte y no cuentan en el camino (como en Inicio)", () => {
    const r = ruta(dia, { ahora });
    expect(r.paradas.map((p) => p.visita.id)).toEqual(["hecha", "paso", "ahora", "viene"]);
    expect(r.otras.map((v) => v.id)).toEqual(["no-llego", "cancelada"]);
  });

  it("la hora de salida solo se dice de las que vienen: a una que ya pasó o ya se hizo no se sale", () => {
    expect(ruta(dia, { ahora }).paradas.map((p) => !!p.salida)).toEqual([false, false, false, true]);
  });
});

describe("rutaDelDia: visitas que cruzan la medianoche", () => {
  const nocturna = visita("noche", "2026-12-23T23:30", "Escazú", { minutos: 90, estado: "agendada" });

  it("sale en el día en que empieza, y avisa que sigue mañana", () => {
    const r = ruta([nocturna]);
    expect(r.paradas).toHaveLength(1);
    expect(r.paradas[0]).toMatchObject({ sigueManana: true, vieneDeAyer: false });
    expect(r.vuelta!.hora.getTime()).toBe(local("2026-12-24T01:00").getTime() + minutosEntre("Escazú", "Lindora")! * 60_000);
  });

  it("también sale al día siguiente, sin contarse dos veces ni cambiar de dónde se sale a la primera", () => {
    const r = ruta([nocturna, visita("a", "2026-12-24T09:00", "Belén")], { fecha: "2026-12-24" });
    expect(r.paradas.map((p) => p.visita.id)).toEqual(["noche", "a"]);
    expect(r.paradas[0]).toMatchObject({ vieneDeAyer: true, traslado: null, sinTraslado: null });
    expect(r.cuantas).toBe(1);
    expect(r.paradas[1]!.traslado).toMatchObject({ desde: "Lindora", desdeLaAnterior: false });
    expect(r.carro!.minutos).toBe(minutosEntre("Lindora", "Belén")! + minutosEntre("Belén", "Lindora")!);
  });

  it("la que termina justo a medianoche no se cuela en el día siguiente", () => {
    const r = ruta([visita("x", "2026-12-23T23:00", "Escazú")], { fecha: "2026-12-24" });
    expect(r.paradas).toEqual([]);
  });
});

describe("rutaDelDia: huecos reales", () => {
  it("entre Jacó y Curridabat no ofrece un hueco falso (F6): media hora no alcanza para 110 minutos de carretera", () => {
    const r = ruta([visita("a", "2026-12-23T08:00", "Escazú"), visita("b", "2026-12-23T09:00", "Jacó"), visita("c", "2026-12-23T10:30", "Curridabat")]);
    const entre = r.huecos.filter((h) => h.desde < local("2026-12-23T11:30") && h.hasta > local("2026-12-23T09:00"));
    expect(entre).toEqual([]);
  });

  it("son las mismas horas que ofrece la asistente (horariosLibres) para esas zonas", () => {
    const dia = [visita("a", "2026-12-23T09:00", "Santa Ana"), visita("b", "2026-12-23T15:00", "Curridabat", { estado: "agendada" })];
    const ahora = local("2026-12-23T05:00");
    const r = ruta(dia, { ahora });
    const deLaAsistente = new Set(
      ["Lindora", "Santa Ana", "Curridabat"].flatMap((zonaVisita) =>
        horariosLibres({
          ahora,
          zona: CR,
          horarios,
          bloqueos: [],
          citas: dia.map((v) => ({ inicio: new Date(v.inicio), fin: new Date(v.fin), zona: v.casa!.zona })),
          duracionMin: 60,
          margenMin: 30,
          anticipacionHoras: 3,
          horizonteDias: 0,
          zonaVisita,
          zonaBase: "Lindora",
        }).map((l) => l.inicio.getTime()),
      ),
    );
    expect(new Set(horasDe(r))).toEqual(deLaAsistente);
    expect(deLaAsistente.size).toBeGreaterThan(0);
  });

  it("cada hora dice para qué zonas alcanza, contando ida y vuelta", () => {
    // Santa Ana termina a las 10:00 y Curridabat empieza a las 12:00: a las 11 no cabe nada en Curridabat ni en Lindora
    // (hay que llegar a las 12 al otro lado), y en la tarde sí.
    const r = ruta([visita("a", "2026-12-23T09:00", "Santa Ana"), visita("b", "2026-12-23T12:00", "Curridabat")]);
    expect(horasDe(r).filter((t) => t < local("2026-12-23T12:00").getTime())).toEqual([]);
    const tarde = r.huecos.at(-1)!;
    expect(tarde.hasta).toEqual(local("2026-12-23T17:00"));
    // La primera hora después de Curridabat solo alcanza para otra casa por ahí; más tarde, también para las lejanas.
    expect(tarde.horas[0]).toEqual({ inicio: local("2026-12-23T14:00"), zonas: expect.arrayContaining(["Curridabat"]) });
    expect(tarde.horas.at(-1)!.zonas).toEqual(expect.arrayContaining(["Lindora", "Santa Ana", "Curridabat"]));
  });

  it("junta las horas seguidas en un rato, y el tiempo apartado y el almuerzo lo parten", () => {
    const libre = ruta([]);
    expect(libre.huecos.map((h) => [h.desde, h.hasta])).toEqual([
      [local("2026-12-23T08:00"), local("2026-12-23T12:00")],
      [local("2026-12-23T13:00"), local("2026-12-23T17:00")],
    ]);
    const apartado = [{ inicio: local("2026-12-23T14:00").toISOString(), fin: local("2026-12-23T15:00").toISOString() }];
    expect(ruta([], { apartado }).huecos.map((h) => [h.desde, h.hasta])).toEqual([
      [local("2026-12-23T08:00"), local("2026-12-23T12:00")],
      [local("2026-12-23T13:00"), local("2026-12-23T14:00")],
      [local("2026-12-23T15:00"), local("2026-12-23T17:00")],
    ]);
  });

  it("con visitas cortas no une dos horas por encima de un rato apartado", () => {
    const apartado = [{ inicio: local("2026-12-23T08:30").toISOString(), fin: local("2026-12-23T09:00").toISOString() }];
    const r = ruta([], { apartado, corredor: { ...corredor, duracion_visita_min: 30 } });
    expect([r.huecos[0]!.desde, r.huecos[0]!.hasta]).toEqual([local("2026-12-23T08:00"), local("2026-12-23T08:30")]);
    expect(r.huecos[1]!.desde).toEqual(local("2026-12-23T09:00"));
  });

  it("hoy no ofrece lo que ya pasó ni lo que cae antes de la anticipación; un día pasado no tiene huecos", () => {
    const r = ruta([], { ahora: local("2026-12-23T10:30") });
    expect(r.huecos[0]!.desde).toEqual(local("2026-12-23T14:00"));
    // Mañana temprano, vista esta noche, también respeta la anticipación.
    const noche = ruta([], { fecha: "2026-12-24", ahora: local("2026-12-23T23:00"), corredor: { ...corredor, anticipacion_min_horas: 10 } });
    expect(noche.huecos[0]!.desde).toEqual(local("2026-12-24T09:00"));
    expect(ruta([], { fecha: "2026-12-20" }).huecos).toEqual([]);
  });

  it("si la visita vecina no tiene zona, el hueco avisa que no se sabe cuánto se tarda", () => {
    const r = ruta([visita("a", "2026-12-23T09:00", null, { sinCasa: true })]);
    expect(r.huecos.map((h) => h.faltaZona)).toEqual([true, true]);
    expect(ruta([visita("a", "2026-12-23T09:00", "Escazú")]).huecos.every((h) => !h.faltaZona)).toBe(true);
  });

  it("sin días marcados en Mi horario no hay huecos", () => {
    expect(ruta([], { horarios: [] }).huecos).toEqual([]);
  });
});

describe("resumenMes: solo el mes elegido, en la zona del corredor (F10)", () => {
  const ahora = local("2026-12-23T12:00");
  const v = (cuando: string, estado: EstadoCita) => visita(cuando, cuando, "Escazú", { estado });
  const todas = [
    v("2026-11-30T10:00", "realizada"), // se ve en la cuadrícula de diciembre, pero es de noviembre
    v("2026-12-01T09:00", "realizada"),
    v("2026-12-12T09:00", "realizada"),
    v("2026-12-12T11:00", "no_asistio"),
    v("2026-12-15T09:00", "realizada"),
    v("2026-12-18T09:00", "cancelada"),
    v("2026-12-22T10:30", "confirmada"), // ya pasó y no se anotó
    v("2026-12-23T16:00", "agendada"),
    v("2026-12-28T09:00", "confirmada"),
    v("2026-12-31T23:30", "agendada"), // en UTC ya es enero: sigue siendo de diciembre
    v("2027-01-04T09:00", "agendada"),
  ];

  it("cuenta lo de diciembre y nada más", () => {
    const { porDia: _, ...cifras } = resumenMes(todas, "2026-12", ahora, CR);
    expect(cifras).toEqual({ mes: "2026-12", visitas: 8, hechas: 3, noLlegaron: 1, pctNoLlegaron: 25, canceladas: 1, sinAnotar: 1, porConfirmar: 2 });
  });

  it("enero no suma los días de diciembre que se ven en su cuadrícula", () => {
    expect(resumenMes(todas, "2027-01", ahora, CR)).toMatchObject({ visitas: 1, porConfirmar: 1, hechas: 0, pctNoLlegaron: null });
  });

  it("por día: cuántas visitas y sus estados en orden, para las celdas", () => {
    const { porDia } = resumenMes(todas, "2026-12", ahora, CR);
    expect(porDia["2026-12-12"]).toEqual({ visitas: 2, estados: ["realizada", "no_asistio"] });
    expect(porDia["2026-12-18"]).toEqual({ visitas: 0, estados: ["cancelada"] });
    expect(porDia["2026-12-31"]).toEqual({ visitas: 1, estados: ["agendada"] });
    expect(porDia["2026-11-30"]).toBeUndefined();
    expect(porDia["2027-01-04"]).toBeUndefined();
  });

  it("mientras se está en la visita no falta anotarla ni confirmarla (igual que Inicio, que pregunta cuando termina)", () => {
    const enCurso = [v("2026-12-23T11:30", "agendada")];
    expect(resumenMes(enCurso, "2026-12", ahora, CR)).toMatchObject({ visitas: 1, sinAnotar: 0, porConfirmar: 0 });
  });
});
