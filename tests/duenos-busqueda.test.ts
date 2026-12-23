import { describe, expect, it } from "vitest";
import { fraseProxima, fraseUltima, ultimaConocida } from "@/lib/panel/duenos-busqueda";

// Cómo va la búsqueda de dueños, en una línea.

const ZONA = "America/Costa_Rica";
// Miércoles 23 de diciembre de 2026, 12:00 en Costa Rica.
const ahora = Date.parse("2026-12-23T18:00:00Z");
const hace = (dias: number) => new Date(ahora - dias * 86_400_000).toISOString();
const proxima = (dias: number | null, extra: Partial<Parameters<typeof fraseProxima>[0]> = {}) =>
  fraseProxima({ ultima: dias === null ? null : hace(dias), ahora, conectada: true, semanal: true, zona: ZONA, ...extra });

describe("la última", () => {
  it("cuándo y cuántos trajo", () => {
    expect([fraseUltima(hace(0), 3, ahora, ZONA), fraseUltima(hace(1), 1, ahora, ZONA), fraseUltima(hace(9), 0, ahora, ZONA), fraseUltima(null, 0, ahora, ZONA)]).toEqual([
      "última hoy: 3 dueños",
      "última ayer: 1 dueño",
      "última hace 9 días: ninguno nuevo",
      "todavía no ha buscado",
    ]);
  });

  it("anoche es ayer aunque no hayan pasado 24 horas", () => {
    expect(fraseUltima("2026-12-23T04:00:00Z", 2, ahora, ZONA)).toBe("última ayer: 2 dueños");
  });

  it("si no quedó anotada, vale la fecha del último dueño: nunca «todavía no ha buscado» encima de una lista llena", () => {
    expect(ultimaConocida(null, [hace(9), hace(1), "sin fecha", hace(4)])).toBe(hace(1));
    expect(ultimaConocida(hace(3), [hace(1)])).toBe(hace(3));
    expect(ultimaConocida(null, [])).toBeNull();
  });
});

describe("la próxima", () => {
  it("siete días después de la última, con el día en palabras", () => {
    expect([proxima(2), proxima(5), proxima(6), proxima(7), proxima(30), proxima(null)]).toEqual([
      "próxima el lunes",
      "próxima el viernes",
      "próxima mañana",
      "próxima hoy, con Chrome abierto",
      "próxima hoy, con Chrome abierto",
      "próxima hoy, con Chrome abierto",
    ]);
  });

  it("a una semana justa dice también la fecha: «el miércoles» a secas sería hoy", () => {
    expect(proxima(0)).toBe("próxima el miércoles 30");
    expect(proxima(1)).toBe("próxima el martes");
  });

  it("sin conectar o apagada, lo dice; si no se sabe, cuenta igual", () => {
    expect(proxima(1, { conectada: false })).toBe("al conectarla, busca sola cada semana");
    expect(proxima(1, { semanal: false })).toBe("la búsqueda de cada semana está apagada");
    expect(proxima(1, { semanal: null })).toBe("próxima el martes");
  });
});
