import { describe, expect, it } from "vitest";
import { horarioJunto } from "../app/panel/ajustes/horario";
import { nombreVista, rutaAjustes, vistaAjustes, vistaDelAncla, VISTAS_AJUSTES } from "../lib/panel/ajustes-secciones";
import { semanaEnUnaFrase } from "../lib/panel/horario-reglas";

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
  const enTexto = (franjas: Parameters<typeof horarioJunto>[0]) => horarioJunto(franjas).map((h) => `${h.dia}: ${h.texto.replaceAll("\u00a0", " ")}`);

  it("junta los días con las mismas horas y dice cuáles quedan sin visitas", () => {
    const franjas = [...[1, 2, 3, 4, 5].flatMap((d) => [f(d, "08:00:00", "12:00:00"), f(d, "13:00:00", "17:00:00")]), f(6, "09:00:00", "12:00:00")];
    expect(enTexto(franjas)).toEqual(["Lunes a viernes: 8 a. m. a mediodía y 1 a 5 p. m.", "Sábado: 9 a. m. a mediodía", "Domingo: Sin visitas"]);
  });

  it("días salteados con las mismas horas; toda la semana; y sin ningún día", () => {
    expect(enTexto([f(1, "08:00", "12:00"), f(3, "08:00", "12:00"), f(2, "14:00", "16:00")])).toEqual(["Lunes y miércoles: 8 a. m. a mediodía", "Martes: 2 a 4 p. m.", "Jueves a domingo: Sin visitas"]);
    expect(enTexto([0, 1, 2, 3, 4, 5, 6].map((d) => f(d, "08:00", "12:00")))).toEqual(["Lunes a domingo: 8 a. m. a mediodía"]);
    expect(horarioJunto([])).toEqual([]);
  });

  it("dice las horas igual que Mi horario", () => {
    const franjas = [1, 2, 3, 4, 5].flatMap((d) => [f(d, "08:00:00", "12:00:00"), f(d, "13:30:00", "17:00:00")]);
    expect(semanaEnUnaFrase(franjas)).toBe("Lunes a viernes, de 8 a. m. a mediodía y de 1:30 a 5 p. m.");
    expect(enTexto(franjas)[0]).toBe("Lunes a viernes: 8 a. m. a mediodía y 1:30 a 5 p. m.");
  });
});
