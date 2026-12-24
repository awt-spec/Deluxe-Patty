import { describe, expect, it } from "vitest";
import { etiquetaHorario } from "@/lib/agenda/formato";
import { loContado } from "@/lib/agenda/lo-contado";
import type { EstadoCita } from "@/lib/datos/tipos";

// Lo que el corredor contó de cada visita, vuelto a encontrar por el renglón que se anotó con el comentario.

const ZONA = "America/Costa_Rica";
const INICIO = "2026-12-18T18:00:00.000Z"; // viernes 18 de diciembre, 12:00 p. m.
// Con la fecha como la escribe el panel al anotarla.
const CUANDO = `Visita a Casa en Escazú del ${etiquetaHorario(new Date(INICIO), ZONA)}`;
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

describe("al corregir en qué quedó, lo contado antes ya no es de esa visita", () => {
  const anotar = (texto: string, cuando: string) => ({ texto, created_at: `2026-12-18T${cuando}.000Z` });
  const contada = (estado: EstadoCita, renglones: ReturnType<typeof anotar>[], comentarios: ReturnType<typeof anotar>[]) => loContado([{ ...hecha, estado }], renglones, comentarios, ZONA).get("hecha") ?? null;
  const gusto = [anotar("Fue a ver la casa Casa en Escazú", "20:00:00"), anotar("Cómo fue la visita: Le gustó mucho.", "20:00:01")] as const;
  const corrige = (que: string, cuando: string) => anotar(`${CUANDO}, corregida: ${que}`, cuando);

  it("«Le gustó mucho» no es de una a la que al final no llegó, que se canceló o que sigue en pie", () => {
    expect(contada("realizada", [gusto[0]], [gusto[1]])).toBe("Le gustó mucho.");
    for (const [estado, que] of [["no_asistio", "no llegó"], ["cancelada", "se canceló"], ["confirmada", "sigue en pie"]] as const) {
      expect(contada(estado, [gusto[0], corrige(`${que} (antes decía «se hizo»)`, "21:00:00")], [gusto[1]]), estado).toBeNull();
    }
    // Tampoco si eso se contó después de anotar que se hizo.
    expect(contada("no_asistio", [corrige("se contó cómo fue", "20:00:00"), corrige("no llegó (antes decía «se hizo»)", "21:00:00")], [gusto[1]])).toBeNull();
  });

  it("por qué no llegó no es lo que le pareció la casa, pero sí vale para una que se canceló", () => {
    const porque = anotar("Cómo fue la visita: Se le enfermó el hijo", "20:00:01");
    for (const renglon of [anotar("No llegó a la visita a Casa en Escazú", "20:00:00"), corrige("no llegó (se contó por qué)", "20:00:00")]) {
      expect(contada("no_asistio", [renglon], [porque])).toBe("Se le enfermó el hijo");
      expect(contada("cancelada", [renglon, corrige("se canceló (antes decía «no llegó»)", "21:00:00")], [porque])).toBe("Se le enfermó el hijo");
      expect(contada("realizada", [renglon, corrige("se hizo (antes decía «no llegó»)", "21:00:00")], [porque])).toBeNull();
      expect(contada("agendada", [renglon, corrige("sigue en pie, por confirmar (antes decía «no llegó»)", "21:00:00")], [porque])).toBeNull();
    }
  });

  it("si vuelve a quedar como estaba, vuelve lo que se había contado", () => {
    const [no, porque] = [corrige("no llegó (antes decía «se hizo»)", "21:00:00"), anotar("Cómo fue la visita: Se confundió de día", "21:00:01")];
    expect(contada("no_asistio", [gusto[0], no], [gusto[1], porque])).toBe("Se confundió de día");
    expect(contada("realizada", [gusto[0], no, corrige("se hizo (antes decía «no llegó»)", "22:00:00")], [gusto[1], porque])).toBe("Le gustó mucho.");
  });
});
