import { describe, expect, it } from "vitest";
import { horarioJunto } from "../app/panel/ajustes/horario";
import { resumenHorario } from "../app/panel/cerebro/resumen";
import { nombreVista, rutaAjustes, vistaAjustes, vistaDelAncla, VISTAS_AJUSTES } from "../lib/panel/ajustes-secciones";

describe("las secciones de Ajustes", () => {
  it("cada una tiene su dirección y su nombre", () => {
    for (const v of VISTAS_AJUSTES) {
      expect(vistaAjustes(new URL(rutaAjustes(v), "https://x").searchParams.get("ver"))).toBe(v);
      expect(nombreVista(v, "Ana")).toBeTruthy();
    }
    expect(nombreVista("asistente", "Ana")).toBe("Cómo contesta Ana");
  });

  it("sin pedir ninguna, o con una que no existe, ninguna", () => {
    for (const raro of [undefined, "", "otra", ["cuenta", "consumo"], "toString"]) expect(vistaAjustes(raro)).toBeNull();
  });

  it("las direcciones de antes llegan a su sección", () => {
    expect(["#tono", "#reglas", "#google", "#energia", "#probar-whatsapp"].map(vistaDelAncla)).toEqual(["asistente", "asistente", "resumen", "consumo", "resumen"]);
    for (const otra of ["", "#", "#contenido", "#toString"]) expect(vistaDelAncla(otra)).toBeNull();
  });
});

describe("horarioJunto", () => {
  const f = (dia_semana: number, hora_inicio: string, hora_fin: string) => ({ dia_semana, hora_inicio, hora_fin });

  it("junta los días con las mismas horas y dice cuáles quedan sin visitas", () => {
    const franjas = [...[1, 2, 3, 4, 5].flatMap((d) => [f(d, "08:00:00", "12:00:00"), f(d, "13:00:00", "17:00:00")]), f(6, "09:00:00", "12:00:00")];
    expect(horarioJunto(resumenHorario(franjas))).toEqual([
      { dia: "Lunes a viernes", texto: "8:00–12:00 y 13:00–17:00" },
      { dia: "Sábado", texto: "9:00–12:00" },
      { dia: "Domingo", texto: "Sin visitas" },
    ]);
  });

  it("días salteados con las mismas horas; toda la semana; y sin ningún día", () => {
    expect(horarioJunto(resumenHorario([f(1, "08:00", "12:00"), f(3, "08:00", "12:00"), f(2, "14:00", "16:00")]))[0]).toEqual({ dia: "Lunes y miércoles", texto: "8:00–12:00" });
    expect(horarioJunto(resumenHorario([0, 1, 2, 3, 4, 5, 6].map((d) => f(d, "08:00", "12:00"))))).toEqual([{ dia: "Lunes a domingo", texto: "8:00–12:00" }]);
    expect(horarioJunto([])).toEqual([]);
  });
});
