import { describe, expect, it } from "vitest";
import { CUENTA_MAX, cuentaAlElegir, fraseComoFue, leerComoFue, leerOpinion, notaDespues, OPINIONES, porAnotar } from "@/lib/panel/como-te-fue";

describe("«¿Cómo te fue?»", () => {
  it("junta la opinión con lo que contó, y sin nada no escribe nada", () => {
    expect(fraseComoFue("mucho", " Le encantó la cocina. ")).toBe("Le gustó mucho. Le encantó la cocina.");
    expect(fraseComoFue("pero", "el patio es chico")).toBe("Le gustó, pero… el patio es chico");
    expect(fraseComoFue("no", "")).toBe("No es lo que busca.");
    expect(fraseComoFue(null, "Llegó tarde")).toBe("Llegó tarde");
    expect(fraseComoFue(null, "  ")).toBeNull();
  });

  it("lo que se guardó se vuelve a leer igual para corregirlo", () => {
    for (const o of [null, ...OPINIONES.map((x) => x.valor)]) {
      for (const cuenta of ["", "El patio es chico"]) expect(leerComoFue(fraseComoFue(o, cuenta))).toEqual({ opinion: o, cuenta });
    }
    // Lo que se contó por WhatsApp, sin botones.
    expect(leerComoFue("Le encantó la cocina")).toEqual({ opinion: null, cuenta: "Le encantó la cocina" });
    expect(leerComoFue(null)).toEqual({ opinion: null, cuenta: "" });
    expect(leerOpinion("otra cosa")).toBeNull();
  });

  it("la frase más larga cabe en la Historia", () => {
    for (const o of OPINIONES) expect(fraseComoFue(o.valor, "a".repeat(CUENTA_MAX))!.length).toBeLessThanOrEqual(480);
  });

  it("el recordatorio dice qué hacer según cómo salió", () => {
    const casa = "Casa en Escazú";
    expect(notaDespues("realizada", null, casa)).toBe("Preguntarle qué le pareció Casa en Escazú");
    expect(notaDespues("realizada", "mucho", casa)).toBe("Preguntarle si quiere hacer una oferta por Casa en Escazú");
    expect(notaDespues("realizada", "pero", casa)).toBe("Preguntarle qué decidió sobre Casa en Escazú");
    expect(notaDespues("realizada", "no", casa)).toBe("Buscarle otra casa: Casa en Escazú no es lo que busca");
    expect(notaDespues("realizada", "no", null)).toBe("Buscarle otra casa");
    expect(notaDespues("no_asistio", "mucho", casa)).toBe("Proponerle otra fecha para ver Casa en Escazú");
    expect(notaDespues("cancelada", null, null)).toBe("Proponerle otra fecha para ver la casa");
  });

  it("al cambiar en qué quedó, lo que ya estaba guardado no pasa de lo que le pareció a por qué no llegó; lo recién escrito, sí", () => {
    const hecha = { estado: "realizada", cuenta: "La cocina le encantó" } as const;
    expect(cuentaAlElegir(hecha.cuenta, hecha, "no_asistio")).toBe("");
    // Si se arrepiente y vuelve, ahí sigue.
    expect(cuentaAlElegir("", hecha, "realizada")).toBe("La cocina le encantó");
    expect(cuentaAlElegir("Se confundió de día", hecha, "no_asistio")).toBe("Se confundió de día");
    const noLlego = { estado: "no_asistio", cuenta: "Se le enfermó el hijo" } as const;
    expect(cuentaAlElegir(noLlego.cuenta, noLlego, "cancelada")).toBe("Se le enfermó el hijo");
    expect(cuentaAlElegir(noLlego.cuenta, noLlego, "realizada")).toBe("");
    // Una que todavía no tenía resultado no trae nada de antes.
    expect(cuentaAlElegir("", { estado: "confirmada", cuenta: "" }, "realizada")).toBe("");
  });

  it("de una visita de la agenda a lo que pide la ventana, con la hora del corredor", () => {
    const v = { id: "v", inicio: "2026-12-24T15:30:00+00:00", estado: "confirmada" as const, cliente: { id: "c", nombre: "Laura", telefono: "+50688880001" }, casa: { titulo: "Casa", codigo: "DP-1" } };
    expect(porAnotar(v, "America/Costa_Rica")).toEqual({ id: "v", estado: "confirmada", cliente: { id: "c", nombre: "Laura" }, casa: "Casa", cuando: "jueves 24 de diciembre, 9:30 a. m.", comoFue: null });
  });
});
