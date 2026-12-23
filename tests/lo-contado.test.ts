import { describe, expect, it } from "vitest";
import { loContado } from "@/lib/agenda/lo-contado";

// Lo que el corredor contó de cada visita, vuelto a encontrar por el renglón que se anotó con el comentario.

const ZONA = "America/Costa_Rica";
const INICIO = "2026-12-18T18:00:00.000Z"; // viernes 18 de diciembre, 12:00 p. m.
const CUANDO = "Visita a Casa en Escazú del viernes 18 de diciembre, 12:00\u00a0p.\u00a0m.";
const hecha = { id: "hecha", inicio: INICIO, estado: "realizada" as const, titulo: "Casa en Escazú" };
const cancelada = { id: "cancelada", inicio: INICIO, estado: "cancelada" as const, titulo: "Casa en Escazú" };
const contado = (renglon: string, visitas = [hecha, cancelada]) =>
  loContado(visitas, [{ texto: renglon, created_at: "2026-12-18T20:00:00.000Z" }], [{ texto: "Cómo fue la visita: se le enfermó la hija", created_at: "2026-12-18T20:00:00.040Z" }], ZONA);

describe("dos visitas a la misma hora: la que canceló y la que volvió a agendar", () => {
  it.each([
    ["al cancelarla", `${CUANDO} cancelada`],
    ["al corregirla después", `${CUANDO}, corregida: se canceló (antes decía «se hizo»)`],
    ["al contar por qué, ya cancelada", `${CUANDO}, corregida: se canceló (se contó por qué)`],
  ])("lo contado %s es de la cancelada", (_, renglon) => {
    for (const orden of [[hecha, cancelada], [cancelada, hecha]]) expect([...contado(renglon, orden)]).toEqual([["cancelada", "se le enfermó la hija"]]);
  });

  it("lo contado de la que sí se hizo, de ella", () => {
    for (const orden of [[hecha, cancelada], [cancelada, hecha]]) {
      expect([...contado(`${CUANDO}, corregida: se hizo (antes decía «se canceló»)`, orden)]).toEqual([["hecha", "se le enfermó la hija"]]);
    }
  });
});
