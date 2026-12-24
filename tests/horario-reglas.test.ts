import { describe, expect, it } from "vitest";
import type { Franja } from "@/lib/panel/formularios";
import {
  apartarEnUnaFrase,
  DE_SIEMPRE,
  ejemploDeAnticipacion,
  ejemploDeCamino,
  ejemploDeDuracion,
  ejemploDeHorizonte,
  ejemploDeMargen,
  horaBreve,
  horasDelDia,
  horasUsuales,
  juntarApartado,
  leerRatos,
  nombreDeDias,
  ratoBreve,
  ratosDelDia,
  semanaEnUnaFrase,
  visitasEncima,
} from "@/lib/panel/horario-reglas";

// Las palabras y los renglones de Mi horario. Costa Rica va seis horas detrás de UTC todo el año.

const ZONA = "America/Costa_Rica";
const local = (t: string) => `${t}:00-06:00`;
const franja = (dia_semana: number, hora_inicio: string, hora_fin: string): Franja => ({ dia_semana, hora_inicio, hora_fin });
const deSiempre = (...dias: number[]) => dias.flatMap((d) => [franja(d, "08:00:00", "12:00:00"), franja(d, "13:00:00", "17:00:00")]);

describe("Las horas en palabras", () => {
  it("cortas, sin repetir la mitad del día", () => {
    expect(["00:00", "08:00", "09:30", "12:00", "12:30", "13:00", "23:59"].map(horaBreve)).toEqual(["12 a. m.", "8 a. m.", "9:30 a. m.", "mediodía", "12:30 p. m.", "1 p. m.", "11:59 p. m."]);
    expect(ratoBreve({ desde: "13:00", hasta: "17:00" })).toBe("1 a 5 p. m.");
    expect(ratoBreve({ desde: "08:00", hasta: "12:00" })).toBe("8 a. m. a mediodía");
    expect(ratoBreve({ desde: "12:00", hasta: "17:30" })).toBe("mediodía a 5:30 p. m.");
    expect(horasDelDia(DE_SIEMPRE)).toBe("8 a. m. a mediodía y 1 a 5 p. m.");
    expect(horasDelDia(DE_SIEMPRE, "de ")).toBe("de 8 a. m. a mediodía y de 1 a 5 p. m.");
  });

  it("los días, de lunes a domingo", () => {
    expect(nombreDeDias([1, 2, 3, 4, 5])).toBe("Lunes a viernes");
    expect(nombreDeDias([0, 6, 5])).toBe("Viernes a domingo");
    expect(nombreDeDias([6, 1, 3])).toBe("Lunes, miércoles y sábado");
    expect(nombreDeDias([1, 2])).toBe("Lunes y martes");
    expect(nombreDeDias([0])).toBe("Domingo");
  });

  it("la semana en una frase; si cada día es distinto, solo los días", () => {
    expect(semanaEnUnaFrase(deSiempre(1, 2, 3, 4, 5))).toBe("Lunes a viernes, de 8 a. m. a mediodía y de 1 a 5 p. m.");
    expect(semanaEnUnaFrase([...deSiempre(1, 2, 3), franja(6, "09:00", "12:00")])).toBe("Lunes a miércoles, de 8 a. m. a mediodía y de 1 a 5 p. m.; sábado, de 9 a. m. a mediodía");
    expect(semanaEnUnaFrase([franja(1, "08:00", "10:00"), franja(2, "08:00", "11:00"), franja(4, "08:00", "12:00")])).toBe("Lunes, martes y jueves, con horas distintas");
    expect(semanaEnUnaFrase([])).toBe("Ningún día para enseñar casas");
  });

  it("los ratos de un día salen en orden, y al prender otro se usan las horas que más se repiten", () => {
    expect(ratosDelDia([franja(1, "13:00:00", "17:00:00"), franja(1, "08:00:00", "12:00:00"), franja(2, "09:00", "10:00")], 1)).toEqual(DE_SIEMPRE);
    expect(horasUsuales([franja(1, "09:00", "15:00"), franja(2, "09:00", "15:00"), ...deSiempre(3)])).toEqual([{ desde: "09:00", hasta: "15:00" }]);
    expect(horasUsuales([])).toEqual(DE_SIEMPRE);
  });
});

describe("Leer los ratos de un día", () => {
  const leer = (campos: Record<string, string>) => leerRatos(new Map(Object.entries(campos)), 2);

  it("en orden y saltándose los renglones vacíos", () => {
    expect(leer({ desde0: "14:00", hasta0: "18:00", desde1: "", hasta1: "", desde2: "08:00", hasta2: "11:30" })).toMatchObject({
      ok: true,
      franjas: [
        { dia_semana: 2, hora_inicio: "08:00", hora_fin: "11:30" },
        { dia_semana: 2, hora_inicio: "14:00", hora_fin: "18:00" },
      ],
    });
  });

  it("cada error en su campo: vacío, a medias, al revés o encimado", () => {
    expect(leer({})).toMatchObject({ ok: false, campo: "desde0" });
    expect(leer({ desde0: "08:00", hasta0: "" })).toMatchObject({ ok: false, campo: "hasta0" });
    expect(leer({ desde0: "08:00", hasta0: "12:00", desde1: "15:00", hasta1: "14:00" })).toMatchObject({ ok: false, campo: "hasta1" });
    expect(leer({ desde0: "08:00", hasta0: "12:00", desde1: "11:00", hasta1: "14:00" })).toMatchObject({ ok: false, campo: expect.stringMatching(/1$/) });
  });
});

describe("Lo apartado, en pocos renglones", () => {
  let n = 0;
  const rato = (inicio: string, fin: string, motivo: string | null = null) => ({ id: `b${++n}`, inicio: new Date(local(inicio)).toISOString(), fin: new Date(local(fin)).toISOString(), motivo });
  const junto = (...ratos: ReturnType<typeof rato>[]) => juntarApartado(ratos, ZONA).map(({ cuando, horas, ids }) => ({ cuando, horas, cuantos: ids.length }));

  it("uno solo: unas horas, un día entero o varios", () => {
    expect(junto(rato("2026-12-25T14:00", "2026-12-25T16:00"))).toEqual([{ cuando: "Viernes 25 de diciembre", horas: "2 a 4 p. m.", cuantos: 1 }]);
    expect(junto(rato("2026-12-25T00:00", "2026-12-26T00:00"))).toEqual([{ cuando: "Viernes 25 de diciembre", horas: "Todo el día", cuantos: 1 }]);
    expect(junto(rato("2026-12-25T00:00", "2026-12-28T00:00"))).toEqual([{ cuando: "Del viernes 25 al domingo 27 de diciembre", horas: "Días enteros", cuantos: 1 }]);
    expect(junto(rato("2026-12-30T00:00", "2027-01-03T00:00"))[0]!.cuando).toBe("Del miércoles 30 de diciembre al sábado 2 de enero");
  });

  it("las mismas horas en días seguidos, o el mismo día cada semana, van juntas", () => {
    const seguidos = [1, 2, 3].map((d) => rato(`2026-12-0${d}T14:00`, `2026-12-0${d}T16:00`, "Curso"));
    expect(junto(...seguidos)).toEqual([{ cuando: "Del martes 1 al jueves 3 de diciembre", horas: "2 a 4 p. m. cada día", cuantos: 3 }]);
    const martes = ["01", "08", "15"].map((d) => rato(`2026-12-${d}T14:00`, `2026-12-${d}T18:00`));
    expect(junto(...martes)).toEqual([{ cuando: "Cada martes, hasta el 15 de diciembre", horas: "2 a 6 p. m.", cuantos: 3 }]);
  });

  it("lo distinto no se junta: otro motivo, otras horas, una semana de por medio o un viaje con horas", () => {
    expect(junto(rato("2026-12-01T14:00", "2026-12-01T16:00", "Curso"), rato("2026-12-02T14:00", "2026-12-02T16:00", "Dentista"))).toHaveLength(2);
    expect(junto(rato("2026-12-01T14:00", "2026-12-01T16:00"), rato("2026-12-02T14:00", "2026-12-02T17:00"))).toHaveLength(2);
    expect(junto(rato("2026-12-01T14:00", "2026-12-01T16:00"), rato("2026-12-08T14:00", "2026-12-08T16:00"), rato("2026-12-22T14:00", "2026-12-22T16:00"))).toHaveLength(2);
    expect(junto(rato("2026-12-24T18:00", "2026-12-26T10:00"))).toEqual([
      { cuando: "Del jueves 24 al sábado 26 de diciembre", horas: "Desde las 6:00 p. m. del primer día hasta las 10:00 a. m. del último", cuantos: 1 },
    ]);
  });

  it("dos semanas de vacaciones no son «cada semana», y nunca junta más de los que se quitan de una vez", () => {
    expect(junto(rato("2026-12-07T00:00", "2026-12-12T00:00"), rato("2026-12-18T00:00", "2026-12-23T00:00"))).toHaveLength(2);
    const muchos = Array.from({ length: 70 }, (_, i) => {
      const inicio = new Date(Date.parse(local("2026-12-01T14:00")) + i * 86_400_000);
      return { id: `m${i}`, inicio: inicio.toISOString(), fin: new Date(inicio.getTime() + 3_600_000).toISOString(), motivo: null };
    });
    expect(juntarApartado(muchos, ZONA).map((g) => g.ids.length)).toEqual([62, 8]);
  });

  it("el botón dice justo lo que va a guardar", () => {
    const frase = (...ratos: ReturnType<typeof rato>[]) => apartarEnUnaFrase(juntarApartado(ratos, ZONA)[0]!);
    expect(frase(rato("2026-12-25T14:00", "2026-12-25T16:00"))).toBe("el viernes 25 de diciembre, de 2 a 4 p. m.");
    expect(frase(rato("2026-12-25T12:00", "2026-12-25T18:00"))).toBe("el viernes 25 de diciembre, de mediodía a 6 p. m.");
    expect(frase(rato("2026-12-25T00:00", "2026-12-26T00:00"))).toBe("el viernes 25 de diciembre, todo el día");
    expect(frase(rato("2026-12-25T00:00", "2026-12-28T00:00"))).toBe("del viernes 25 al domingo 27 de diciembre");
    expect(frase(rato("2026-12-25T14:00", "2026-12-25T16:00"), rato("2027-01-01T14:00", "2027-01-01T16:00"))).toBe("cada viernes, hasta el 1 de enero, de 2 a 4 p. m.");
  });

  it("dice qué visitas quedan encima; la que empieza cuando termina lo apartado, no", () => {
    const visita = (id: string, inicio: string, fin: string) => ({ id, inicio: local(inicio), fin: local(fin) });
    const visitas = [visita("dentro", "2026-12-25T15:00", "2026-12-25T16:00"), visita("después", "2026-12-25T16:00", "2026-12-25T17:00"), visita("a medias", "2026-12-25T13:30", "2026-12-25T14:30")];
    expect(visitasEncima([rato("2026-12-25T14:00", "2026-12-25T16:00")], visitas).map((v) => v.id)).toEqual(["dentro", "a medias"]);
  });
});

describe("Un ejemplo de cada dato", () => {
  const ahora = new Date(local("2026-12-23T14:10"));

  it("el camino, con las zonas de sus casas; sin punto de salida conocido no inventa", () => {
    expect(ejemploDeCamino("Lindora", ["Escazú", "Curridabat", "Jacó"])).toMatch(/^A Escazú tardas unos \d+ minutos; a Curridabat, unos \d+\.$/);
    expect(ejemploDeCamino("Lindora", ["Lindora"])).toBeNull();
    expect(ejemploDeCamino("Narnia", ["Escazú"])).toBeNull();
    expect(ejemploDeCamino("", ["Escazú"])).toBeNull();
  });

  it("cuánto dura y cuánto entre una y otra", () => {
    expect(ejemploDeDuracion(60)).toBe("Una visita a las 9 termina a las 10.");
    expect(ejemploDeDuracion(240)).toBe("Una visita a las 9 termina a la 1.");
    expect(ejemploDeMargen(30)).toBe("Si una termina a las 10, la siguiente empieza desde las 10:30, o más tarde si el camino es más largo.");
    expect(ejemploDeMargen(0)).toContain("cuando termina la otra");
  });

  it("desde cuándo y hasta cuándo ofrece, contado desde ahora", () => {
    expect(ejemploDeAnticipacion(0, ahora, ZONA)).toContain("dentro de un rato");
    expect(ejemploDeAnticipacion(2, ahora, ZONA)).toBe("A quien escriba ahora no le ofrece nada antes de hoy a las 4:10 p. m.");
    expect(ejemploDeAnticipacion(24, ahora, ZONA)).toBe("A quien escriba ahora no le ofrece nada antes de mañana a las 2:10 p. m.");
    expect(ejemploDeAnticipacion(72, ahora, ZONA)).toBe("A quien escriba ahora no le ofrece nada antes del sábado 26 a las 2:10 p. m.");
    expect(ejemploDeHorizonte(14, ahora, ZONA)).toBe("Hoy ofrece visitas hasta el miércoles 6 de enero.");
  });
});
