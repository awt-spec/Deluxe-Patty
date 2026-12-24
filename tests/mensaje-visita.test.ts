import { describe, expect, it } from "vitest";
import { mensajeVisita, yaSeLeConfirmo } from "@/lib/agenda/mensaje-visita";

const zona = "America/Costa_Rica";
const inicio = new Date("2026-11-19T10:00:00-06:00");
const antes = new Date("2026-11-17T14:00:00-06:00");
const datos = { inicio, antes, casa: "Casa en Escazú", zona, quien: "Patricia" };

describe("F7: lo que el panel le escribe al cliente", () => {
  it("por confirmar se propone y se pregunta; «Le confirmo» es solo para lo ya acordado", () => {
    expect(mensajeVisita("proponer", datos)).toBe("Le propongo la visita para ver Casa en Escazú el jueves 19 de noviembre, 10:00 a. m. ¿Le queda bien?");
    expect(mensajeVisita("agendar_confirmada", datos)).toBe("Le confirmo su visita para ver Casa en Escazú el jueves 19 de noviembre, 10:00 a. m. Patricia le estará esperando.");
    expect(mensajeVisita("confirmar", datos)).toBe("Le confirmo su visita del jueves 19 de noviembre, 10:00 a. m.");
    expect(mensajeVisita("mover", datos)).toBe("Le escribo para cambiar su visita a Casa en Escazú: en vez del martes 17 de noviembre, 2:00 p. m., sería el jueves 19 de noviembre, 10:00 a. m. ¿Le queda bien?");
    expect(mensajeVisita("cancelar", datos)).toBe("Le escribo para avisarle que la visita del jueves 19 de noviembre, 10:00 a. m. queda cancelada. Con gusto buscamos otro día.");
  });

  it("sin casa no deja huecos en la frase", () => {
    expect(mensajeVisita("proponer", { ...datos, casa: null })).toBe("Le propongo la visita el jueves 19 de noviembre, 10:00 a. m. ¿Le queda bien?");
    expect(mensajeVisita("mover", { ...datos, casa: null })).toMatch(/^Le escribo para cambiar su visita: en vez del martes/);
  });

  it("sabe si esa hora ya se confirmó, y si después se habló de cambiarla", () => {
    const [confirma, mueve] = [mensajeVisita("confirmar", datos), mensajeVisita("mover", { ...datos, inicio: antes, antes: inicio })];
    expect(yaSeLeConfirmo(["¿Todo bien?", confirma], inicio, zona)).toBe(true);
    expect(yaSeLeConfirmo([mueve, confirma], inicio, zona)).toBe(false);
    expect(yaSeLeConfirmo([confirma], antes, zona)).toBe(false);
    expect(yaSeLeConfirmo([], inicio, zona)).toBe(false);
  });
});
