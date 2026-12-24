import { describe, expect, it } from "vitest";
import { fraseProxima, fraseUltima, lineaBusqueda, ultimaConocida } from "@/lib/panel/duenos-busqueda";

// Cómo va la búsqueda de dueños, en una línea.

const ZONA = "America/Costa_Rica";
// Miércoles 23 de diciembre de 2026, 12:00 en Costa Rica.
const ahora = Date.parse("2026-12-23T18:00:00Z");
const hace = (dias: number) => new Date(ahora - dias * 86_400_000).toISOString();
const proxima = (dias: number | null, extra: Partial<Parameters<typeof fraseProxima>[0]> = {}) =>
  fraseProxima({ ultima: dias === null ? null : hace(dias), ahora, semanal: true, zona: ZONA, ...extra });

describe("la última", () => {
  it("cuándo y cuántos trajo", () => {
    expect([fraseUltima(hace(0), 3, ahora, ZONA), fraseUltima(hace(1), 1, ahora, ZONA), fraseUltima(hace(9), 0, ahora, ZONA), fraseUltima(null, 0, ahora, ZONA)]).toEqual([
      "buscó hoy: 3 dueños",
      "buscó ayer: 1 dueño",
      "buscó hace 9 días: nada nuevo",
      "todavía no ha buscado",
    ]);
  });

  it("anoche es ayer aunque no hayan pasado 24 horas", () => {
    expect(fraseUltima("2026-12-23T04:00:00Z", 2, ahora, ZONA)).toBe("buscó ayer: 2 dueños");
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
      "buscará otra vez el lunes",
      "buscará otra vez el viernes",
      "buscará otra vez mañana",
      "buscará otra vez hoy, si Chrome está abierto",
      "buscará otra vez hoy, si Chrome está abierto",
      // Si nunca ha buscado, no es «otra vez».
      "buscará sola hoy, si Chrome está abierto",
    ]);
  });

  it("a una semana justa dice también la fecha: «el miércoles» a secas sería hoy", () => {
    expect(proxima(0)).toBe("buscará otra vez el miércoles 30");
    expect(proxima(1)).toBe("buscará otra vez el martes");
  });

  it("si está apagada, lo dice; si no se sabe, cuenta igual", () => {
    expect(proxima(1, { semanal: false })).toBe("la búsqueda de cada semana está apagada");
    expect(proxima(1, { semanal: null })).toBe("buscará otra vez el martes");
  });
});

describe("la línea entera, como se lee", () => {
  const linea = (x: Partial<Parameters<typeof lineaBusqueda>[0]>) =>
    lineaBusqueda({ demo: false, conectada: true, sinLeer: false, semanal: true, ultima: hace(1), duenos: 3, asistente: "Patty", ahora, zona: ZONA, ...x });

  it("en una cuenta de verdad: cuándo buscó, qué trajo y cuándo vuelve", () => {
    expect(linea({})).toBe("Buscó ayer: 3 dueños · buscará otra vez el martes");
    expect(linea({ duenos: 0 })).toBe("Buscó ayer: nada nuevo · buscará otra vez el martes");
    expect(linea({ ultima: hace(20), duenos: 1 })).toBe("Buscó hace 2 semanas: 1 dueño · buscará otra vez hoy, si Chrome está abierto");
    expect(linea({ semanal: false })).toBe("Buscó ayer: 3 dueños · la búsqueda de cada semana está apagada");
    expect(linea({ ultima: null, duenos: 0 })).toBe("Todavía no ha buscado · buscará sola hoy, si Chrome está abierto");
  });

  it("en la demo", () => expect(linea({ demo: true, conectada: false })).toBe("Buscó ayer: 3 dueños · en la demo no se conecta de verdad"));

  it("sin conectar, con el nombre de la asistente", () => {
    expect(linea({ conectada: false, ultima: null, asistente: "Sofía" })).toBe("Se instala en Chrome de tu computadora, y Sofía busca sola cada semana");
    expect(linea({ conectada: false })).toBe("Buscó ayer: 3 dueños · se instala en Chrome de tu computadora, y Patty busca sola cada semana");
  });

  it("si algo no se pudo leer, no dice que no ha buscado", () => {
    expect(linea({ ultima: undefined })).toBe("No se pudo leer cuándo buscó · busca sola cada semana");
    expect(linea({ conectada: false, sinLeer: true, ultima: undefined })).toBe("Si ya tenías la extensión, sigue instalada");
  });
});
