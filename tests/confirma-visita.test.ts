import { describe, expect, it } from "vitest";
import { confirmaVisita, dejoDeConfirmar } from "../lib/panel/confirma-visita";

// Miércoles 23 de diciembre de 2026, 11:00 a. m. en Costa Rica.
const AHORA = new Date("2026-12-23T17:00:00Z");
const ZONA = "America/Costa_Rica";
/** Jueves 24 de diciembre: a las 10:00 a. m., a las 3:00 p. m. y a las 2:30 p. m. */
const DIEZ = new Date("2026-12-24T16:00:00Z");
const TRES = new Date("2026-12-24T21:00:00Z");
const DOS_Y_MEDIA = new Date("2026-12-24T20:30:00Z");

const PROPUESTA = "Listo, quedó agendada su visita para ver Casa moderna el jueves 24 de diciembre, 10:00 a. m. Patricia le estará esperando.";
const confirma = (texto: string, inicio = DIEZ) => confirmaVisita(texto, inicio, ZONA, AHORA);

describe("la respuesta corregida todavía le confirma esa visita", () => {
  it.each([
    PROPUESTA,
    "¡Listo, Diego! Nos vemos el jueves a las 10.",
    "Buenas, Diego. Su visita queda el jueves 24 de diciembre a las 10am, de la iglesia 200 metros al sur, casa 11.",
    "Perfecto, mañana a las 10 le espero en la entrada.",
    "Quedamos para las diez de la mañana, don Diego. Lleve bloqueador.",
    "Nos vemos el jueves 24, 10 am. ¿Quiere que le mande la ubicación?",
    "Listo, jueves 24 a las 10:00. Si algo pasa me avisa y buscamos otro día.",
    "Listo, jueves a las 10. Si el jueves no puedo llegar, va mi hermana.",
    "No puedo antes, pero el jueves 24 a las 10 con gusto.",
    "Listo: jueves a las 10.\n¿Vio las 3 fotos que le mandé?",
    "Le espero el jueves a las 10; yo llego desde las 9:30.",
    "¿Le sirve el jueves 24 a las 10?",
    "Le aparté el jueves 24 de 10 a 11 am.",
    "Listo, jueves a las 10. ¿A qué hora salen de Heredia? ¿Le mando la ubicación más tarde?",
    "Listo, jueves a las 10. El viernes le mando los planos.",
    "See you Thursday at 10!",
  ])("sí: %s", (texto) => expect(confirma(texto)).toBe(true));

  it.each([
    ["le cambió la hora", "Listo, quedó agendada su visita para ver Casa moderna el jueves 24 de diciembre, 11:00 a. m. Patricia le estará esperando."],
    ["le cambió el día", "Listo, quedó agendada su visita para ver Casa moderna el viernes 25 de diciembre, 10:00 a. m. Patricia le estará esperando."],
    ["otro día a la misma hora", "Va a ser más bien pasado mañana a las 10."],
    ["le propone otro momento", "Claro, Diego. ¿Le sirve el miércoles 30 a las 11?"],
    ["dice que a esa hora no", "El jueves a las 10 ya no puedo, Diego. ¿Le sirve el viernes a las 3?"],
    ["dice que a esa hora no, sin preguntar", "El jueves a las 10 no puedo. Mejor a las 2."],
    ["pregunta si puede más tarde", "¿Podría ser el jueves más tarde, o le queda mejor a las 10?"],
    ["la pasa a otra hora", "La visita del jueves a las 10 la pasamos para las 2, ¿ok?"],
    ["la pasa a otro día", "Mejor el viernes a las 10, el jueves se me complicó."],
    ["en vez de esa hora", "En vez de las 10, ¿puede a las 2?"],
    ["ya no dice la hora", "Perfecto, nos vemos el jueves."],
    ["no habla de la visita", "Con gusto, Diego. ¿Qué día le queda bien?"],
    ["media hora después", "Le espero el jueves a las 10:30."],
    ["y media", "Le espero el jueves a las 10 y media."],
    ["de la noche", "Le espero el jueves a las 10 de la noche."],
  ])("no, %s", (_, texto) => expect(confirma(texto)).toBe(false));

  it("en la tarde, como sea que la escriba", () => {
    for (const texto of ["El jueves a las 3 le espero", "Jueves 3 pm", "Le espero a las tres de la tarde", "Nos vemos a las 15:00"]) expect(confirma(texto, TRES), texto).toBe(true);
    for (const texto of ["El jueves a las 2", "Jueves 3 am", "Le mandé las 3 fotos"]) expect(confirma(texto, TRES), texto).toBe(false);
    for (const texto of ["Le espero a las 2 y media", "Jueves, 2:30 p. m.", "A las dos y media de la tarde"]) expect(confirma(texto, DOS_Y_MEDIA), texto).toBe(true);
    expect(confirma("Le espero a las 2", DOS_Y_MEDIA)).toBe(false);
  });

  it("solo dejó de confirmarla si la propuesta sí la decía", () => {
    expect(dejoDeConfirmar(PROPUESTA, "Mejor el viernes", DIEZ, ZONA, AHORA)).toBe(true);
    expect(dejoDeConfirmar(PROPUESTA, `Buenas tardes. ${PROPUESTA}`, DIEZ, ZONA, AHORA)).toBe(false);
    expect(dejoDeConfirmar("Con gusto le espero.", "Mejor el viernes", DIEZ, ZONA, AHORA)).toBe(false);
  });
});
