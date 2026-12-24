import { describe, expect, it, vi } from "vitest";
import { cabeEnLoPedido, interpretarApartadoDemo, operacionDeCodigo, pideApartarLibre, revisarOperaciones, type OperacionApartarCruda } from "../lib/agenda/apartar-ia";
import { describirBloqueo, describirQuitar, entenderBloqueo, leerPedido, pideBloqueo } from "../lib/agenda/bloquear";
import { rangoBloqueo } from "../lib/agenda/formato";
import { loQueAparta } from "./lo-que-aparta";

vi.mock("server-only", () => ({}));

// Apartar y quitar tiempo dicho con las palabras de una corredora costarricense. «Apartar mañana» apartaba HOY en la
// mañana y «borra el bloqueo del viernes» apartaba el viernes entero, así que la asistente ponía visitas encima de
// compromisos reales. Aquí van las frases en tabla (verbo por cuándo), cada una también sin tildes y en mayúsculas, y
// lo que se guarda por WhatsApp y en el chat de Patty. Ante la duda no se guarda nada.

const CR = "America/Costa_Rica";
// Miércoles 23 de diciembre de 2026, 9:00 a. m. en Costa Rica. Jueves 24, viernes 25, lunes 28, miércoles 30, viernes 1 de enero.
const AHORA = new Date("2026-12-23T15:00:00Z");

const sinTildes = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "");
/** Cada frase como la escribiría en el teléfono: igual, sin tildes y en mayúsculas. */
const variantes = (t: string) => [...new Set([t, sinTildes(t), t.toUpperCase(), sinTildes(t).toUpperCase()])];
const esDeAgenda = (t: string) => pideBloqueo(t) || pideApartarLibre(t);
const aparta = (t: string, ahora = AHORA) => {
  const p = loQueAparta(t, ahora, CR);
  return p ? describirBloqueo(p) : null;
};
const lee = (t: string, ahora = AHORA) => {
  const l = leerPedido(t, ahora, CR);
  if (!l) return null;
  if (l.accion === "duda") return `duda: ${l.pregunta}`;
  return l.accion === "apartar" ? `aparta ${describirBloqueo(l.pedido)}` : `quita ${describirQuitar(l.pedido)}`;
};

// --- Apartar -------------------------------------------------------------------------------------------------------

const CUANDO: [string, string][] = [
  ["hoy", "el miércoles 23 de diciembre todo el día"],
  ["mañana", "el jueves 24 de diciembre todo el día"],
  ["pasado mañana", "el viernes 25 de diciembre todo el día"],
  ["en la mañana", "el miércoles 23 de diciembre en la mañana"],
  ["mañana en la mañana", "el jueves 24 de diciembre en la mañana"],
  ["mañana por la mañana", "el jueves 24 de diciembre en la mañana"],
  ["mañana en la tarde", "el jueves 24 de diciembre en la tarde"],
  ["en la tarde de mañana", "el jueves 24 de diciembre en la tarde"],
  ["el viernes", "el viernes 25 de diciembre todo el día"],
  ["este viernes", "el viernes 25 de diciembre todo el día"],
  ["el viernes en la tarde", "el viernes 25 de diciembre en la tarde"],
  ["el 24", "el jueves 24 de diciembre todo el día"],
  ["24 de diciembre", "el jueves 24 de diciembre todo el día"],
  ["el 24 de diciembre en la noche", "el jueves 24 de diciembre en la noche"],
  ["el viernes 25 de diciembre", "el viernes 25 de diciembre todo el día"],
  ["de 2 a 4", "el miércoles 23 de diciembre, de 2 p. m. a 4 p. m."],
  ["mañana de 2 a 4", "el jueves 24 de diciembre, de 2 p. m. a 4 p. m."],
  ["a las 10", "el miércoles 23 de diciembre, de 10 a. m. a 11 a. m."],
  ["mañana a las 10", "el jueves 24 de diciembre, de 10 a. m. a 11 a. m."],
  ["a las 10 de mañana", "el jueves 24 de diciembre, de 10 a. m. a 11 a. m."],
  ["mañana a las 10 de la mañana", "el jueves 24 de diciembre, de 10 a. m. a 11 a. m."],
  ["del lunes al miércoles", "del lunes 28 al miércoles 30 de diciembre, días enteros"],
];

const VERBOS_APARTAR = [
  "apartar",
  "aparta",
  "apartame",
  "apárteme",
  "apartar tiempo",
  "bloquear",
  "bloquéame",
  "bloquea",
  "reservar",
  "resérvame",
  "no puedo",
  "no voy a poder",
  "no atiendo",
  "no trabajo",
];

describe("apartar: el verbo no cambia el día", () => {
  const casos = VERBOS_APARTAR.flatMap((v) => CUANDO.map(([c, esperado]) => [`${v} ${c}`, esperado] as const));
  it.each(casos)("«%s» → %s", (frase, esperado) => {
    for (const t of variantes(frase)) {
      expect(esDeAgenda(t), t).toBe(true);
      expect(aparta(t), t).toBe(esperado);
    }
  });
});

describe("apartar: primero el día y después el verbo", () => {
  it.each([
    ["mañana no puedo", "el jueves 24 de diciembre todo el día"],
    ["mañana no voy a poder", "el jueves 24 de diciembre todo el día"],
    ["mañana en la tarde no atiendo", "el jueves 24 de diciembre en la tarde"],
    ["hoy no trabajo", "el miércoles 23 de diciembre todo el día"],
    ["el viernes no puedo de 2 a 4", "el viernes 25 de diciembre, de 2 p. m. a 4 p. m."],
    ["el 24 no trabajo", "el jueves 24 de diciembre todo el día"],
    ["mañana estoy ocupada", "el jueves 24 de diciembre todo el día"],
    ["del lunes al miércoles estoy de vacaciones", "del lunes 28 al miércoles 30 de diciembre, días enteros"],
  ])("«%s» → %s", (frase, esperado) => {
    for (const t of variantes(frase)) {
      expect(esDeAgenda(t), t).toBe(true);
      expect(aparta(t), t).toBe(esperado);
    }
  });
});

describe("apartar: un compromiso con su hora o su rato", () => {
  const COMPROMISOS = ["tengo cita", "tengo médico", "tengo una cita médica", "tengo reunión"];
  const RATOS: [string, string][] = [
    ["mañana a las 10", "el jueves 24 de diciembre, de 10 a. m. a 11 a. m."],
    ["a las 10", "el miércoles 23 de diciembre, de 10 a. m. a 11 a. m."],
    ["mañana en la mañana", "el jueves 24 de diciembre en la mañana"],
    ["mañana en la tarde", "el jueves 24 de diciembre en la tarde"],
    ["el viernes de 2 a 4", "el viernes 25 de diciembre, de 2 p. m. a 4 p. m."],
    ["el 24 de diciembre todo el día", "el jueves 24 de diciembre todo el día"],
  ];
  it.each(COMPROMISOS.flatMap((c) => RATOS.map(([r, esperado]) => [`${c} ${r}`, esperado] as const)))("«%s» → %s", (frase, esperado) => {
    for (const t of variantes(frase)) {
      expect(esDeAgenda(t), t).toBe(true);
      expect(aparta(t), t).toBe(esperado);
    }
  });

  it("el compromiso queda como motivo, con sus tildes", () => {
    expect(loQueAparta("mañana tengo cita médica a las 10", AHORA, CR)?.motivo).toBe("cita médica");
    expect(loQueAparta("no puedo mañana porque tengo médico", AHORA, CR)?.motivo).toBe("médico");
  });

  it("sin hora no se adivina el rato: se pregunta", () => {
    for (const t of ["tengo médico mañana", "mañana tengo cita", "tengo dentista el viernes"].flatMap(variantes)) {
      expect(esDeAgenda(t), t).toBe(true);
      expect(aparta(t), t).toBeNull();
      expect(lee(t), t).toMatch(/^duda: .*¿A qué hora/);
    }
  });
});

describe("apartar «un rato» no es apartar el día entero", () => {
  it("si dijo cuál, ese; si no, se pregunta", () => {
    for (const [frase, esperado] of [
      ["resérvame un rato mañana en la tarde", "el jueves 24 de diciembre en la tarde"],
      ["apartar un ratito el viernes de 2 a 4", "el viernes 25 de diciembre, de 2 p. m. a 4 p. m."],
      ["aparta un espacio mañana a las 10", "el jueves 24 de diciembre, de 10 a. m. a 11 a. m."],
      ["apártame un campo toda la mañana de mañana", "el jueves 24 de diciembre en la mañana"],
    ]) {
      for (const t of variantes(frase)) expect(aparta(t), t).toBe(esperado);
    }
    for (const t of ["resérvame un rato mañana", "apartar un ratito el viernes", "aparta un espacio el 24"].flatMap(variantes)) {
      expect(esDeAgenda(t), t).toBe(true);
      expect(aparta(t), t).toBeNull();
      expect(lee(t), t).toMatch(/^duda: ¿Qué rato del .* aparto\?$/);
    }
    expect(lee("resérvame un rato mañana (En la tarde)")).toBe("aparta el jueves 24 de diciembre en la tarde");
    expect(lee("resérvame un rato mañana (Todo el día)")).toBe("aparta el jueves 24 de diciembre todo el día");
  });
});

describe("apartar: cómo lo pide", () => {
  it.each([
    ["por favor aparta mañana", "el jueves 24 de diciembre todo el día"],
    ["Hola Patty, ¿me apartas mañana en la tarde, por favor?", "el jueves 24 de diciembre en la tarde"],
    ["Sofi, aparta mañana en la tarde", "el jueves 24 de diciembre en la tarde"],
    ["aparte mañana en la tarde, por favor", "el jueves 24 de diciembre en la tarde"],
    ["bloquee mañana de 2 a 4", "el jueves 24 de diciembre, de 2 p. m. a 4 p. m."],
    ["aparte del 28 al 30", "del lunes 28 al miércoles 30 de diciembre, días enteros"],
    ["aparte de eso, mañana no puedo", "el jueves 24 de diciembre todo el día"],
    ["necesito apartar mañana de 9 a 11", "el jueves 24 de diciembre, de 9 a. m. a 11 a. m."],
    ["apartar mañana por favor", "el jueves 24 de diciembre todo el día"],
    ["aparta todo el viernes", "el viernes 25 de diciembre todo el día"],
    ["aparta la tarde del viernes", "el viernes 25 de diciembre en la tarde"],
    ["aparta esta tarde", "el miércoles 23 de diciembre en la tarde"],
    ["al final no puedo mañana", "el jueves 24 de diciembre todo el día"],
    ["ya no puedo mañana", "el jueves 24 de diciembre todo el día"],
    ["no puedo enseñar casas mañana", "el jueves 24 de diciembre todo el día"],
    ["no me agendes visitas el viernes", "el viernes 25 de diciembre todo el día"],
    ["voy al dentista mañana a las 3 de la tarde", "el jueves 24 de diciembre, de 3 p. m. a 4 p. m."],
    ["tengo médico el martes a las 9, apártame la mañana", "el martes 29 de diciembre en la mañana"],
    ["mañana tengo dentista a las 3, apártame de 2 a 5", "el jueves 24 de diciembre, de 2 p. m. a 5 p. m."],
    ["mañana en la tarde apártame de 2 a 4", "el jueves 24 de diciembre, de 2 p. m. a 4 p. m."],
    ["apártame mañana que voy donde mi suegra", "el jueves 24 de diciembre todo el día"],
    ["aparta viernes 2 a 4", "el viernes 25 de diciembre, de 2 p. m. a 4 p. m."],
    ["bloquea agenda viernes", "el viernes 25 de diciembre todo el día"],
    ["bloquea el calendario mañana", "el jueves 24 de diciembre todo el día"],
    ["mañana en la tarde tengo dentista, apártame todo el día", "el jueves 24 de diciembre todo el día"],
    ["tengo dentista mañana a las 3 pm, apártame", "el jueves 24 de diciembre, de 3 p. m. a 4 p. m."],
    ["no puedo atender a nadie mañana", "el jueves 24 de diciembre todo el día"],
    ["¿será que me apartas mañana?", "el jueves 24 de diciembre todo el día"],
    ["¿me puedes apartar mañana en la tarde?", "el jueves 24 de diciembre en la tarde"],
    ["apartar 24 dic en la tarde", "el jueves 24 de diciembre en la tarde"],
    ["no puedo ver clientes mañana", "el jueves 24 de diciembre todo el día"],
    ["no voy a ir a trabajar mañana", "el jueves 24 de diciembre todo el día"],
    ["agrega un bloqueo el viernes en la tarde", "el viernes 25 de diciembre en la tarde"],
    ["ocupo que me apartes mañana", "el jueves 24 de diciembre todo el día"],
    ["el viernes no breteo", "el viernes 25 de diciembre todo el día"],
    ["mañana no voy a bretear", "el jueves 24 de diciembre todo el día"],
    ["cierra mi agenda mañana en la tarde", "el jueves 24 de diciembre en la tarde"],
    ["ciérrame la agenda del viernes", "el viernes 25 de diciembre todo el día"],
    ["mañana no estoy disponible", "el jueves 24 de diciembre todo el día"],
    ["apartar mañana viernes 25", null],
  ] as [string, string | null][])("«%s» → %s", (frase, esperado) => {
    for (const t of variantes(frase)) {
      expect(esDeAgenda(t), t).toBe(true);
      expect(aparta(t), t).toBe(esperado);
    }
  });

  it("el motivo no se come el día ni las horas", () => {
    const leer = (t: string) => {
      const p = loQueAparta(t, AHORA, CR);
      return p && [describirBloqueo(p), p.motivo];
    };
    expect(leer("apartar mañana por una cita médica")).toEqual(["el jueves 24 de diciembre todo el día", "una cita médica"]);
    expect(leer("apartar por una cita médica mañana")).toEqual(["el jueves 24 de diciembre todo el día", "una cita médica"]);
    expect(leer("apartar tiempo para el dentista mañana a las 3 pm")).toEqual(["el jueves 24 de diciembre, de 3 p. m. a 4 p. m.", "el dentista"]);
    expect(leer("apartar mañana en la tarde por el dentista, por favor")).toEqual(["el jueves 24 de diciembre en la tarde", "el dentista"]);
  });
});

describe("las horas quedan en la mitad del día que dijo", () => {
  it.each([
    ["apartar mañana de 7 a 9 de la noche", "de 7 p. m. a 9 p. m.", undefined],
    ["apartar mañana de 6 a 8 de la mañana", "de 6 a. m. a 8 a. m.", undefined],
    ["apartar mañana a las 8 de la noche", "de 8 p. m. a 9 p. m.", undefined],
    ["apartar mañana de 2 a 4 pm", "de 2 p. m. a 4 p. m.", undefined],
    ["apartar mañana en la tarde de 2 a 4", "de 2 p. m. a 4 p. m.", undefined],
    ["apartar mañana de 11 a 2 pm", "de 11 a. m. a 2 p. m.", undefined],
    ["apartar mañana de 8 a 12", "de 8 a. m. a 12 p. m.", undefined],
    ["apartar mañana de 10:30 a 12", "de 10:30 a. m. a 12 p. m.", undefined],
    ["apartar mañana entre las 2 y las 4", "de 2 p. m. a 4 p. m.", "ambas"],
    ["apartar mañana a la una", "de 1 p. m. a 2 p. m.", "ambas"],
    ["apartar mañana a las 11 de la noche", "de 11 p. m. a 12 a. m.", undefined],
  ])("«%s» → %s", (frase, horas, supuesta) => {
    for (const t of variantes(frase)) {
      const p = loQueAparta(t, AHORA, CR);
      expect(p && describirBloqueo(p), t).toBe(`el jueves 24 de diciembre, ${horas}`);
      expect(p?.horaSupuesta, t).toBe(supuesta);
    }
  });

  it("en la tarjeta, «de 2 a 4 pm» no pregunta si era de la mañana", () => {
    const t = "apartar mañana de 2 a 4 pm";
    expect(revisarOperaciones([operacionDeCodigo(loQueAparta(t, AHORA, CR)!)], { ahora: AHORA, zona: CR, texto: t }).apartados[0].hora_supuesta).toBeUndefined();
    // Igual si las horas vienen de la IA.
    const ia: OperacionApartarCruda = { tipo: "apartar", desde: "2026-12-24", rato: "horas", hora_inicio: "14:00", hora_fin: "16:00" };
    expect(revisarOperaciones([ia], { ahora: AHORA, zona: CR, texto: "mañana de 2 a 4 pm voy donde mi mamá" }).apartados[0].hora_supuesta).toBeUndefined();
  });
});

// --- Quitar --------------------------------------------------------------------------------------------------------

const DIAS_QUITAR: [string, string, string][] = [
  // cómo va después de «lo» o «el bloqueo», cómo va solo, lo que se busca
  ["de hoy", "hoy", "el miércoles 23 de diciembre"],
  ["de mañana", "mañana", "el jueves 24 de diciembre"],
  ["de mañana en la tarde", "mañana en la tarde", "el jueves 24 de diciembre en la tarde"],
  ["del viernes", "el viernes", "el viernes 25 de diciembre"],
  ["de este viernes", "este viernes", "el viernes 25 de diciembre"],
  ["del 24", "el 24", "el jueves 24 de diciembre"],
  ["del 24 de diciembre", "el 24 de diciembre", "el jueves 24 de diciembre"],
  ["del viernes de 2 a 4", "el viernes de 2 a 4", "el viernes 25 de diciembre, de 2 p. m. a 4 p. m."],
  ["del lunes al miércoles", "del lunes al miércoles", "del lunes 28 al miércoles 30 de diciembre"],
];
const VERBOS_QUITAR = ["borra", "borrar", "bórrame", "quita", "quítame", "elimina", "eliminar", "cancela", "cancelar", "libera", "liberar", "desbloquea", "desbloquear"];
const YA_PUEDE = ["ya puedo", "sí puedo", "al final sí puedo", "ya sí puedo", "al final ya puedo", "ya no tengo cita médica"];

describe("quitar: nunca aparta", () => {
  const casos = [
    ...VERBOS_QUITAR.flatMap((v) => DIAS_QUITAR.flatMap(([de, solo, esperado]) => [`${v} el bloqueo ${de}`, `${v} lo ${de}`, `${v} lo apartado ${de}`, `${v} ${solo}`].map((t) => [t, esperado] as const))),
    ...YA_PUEDE.flatMap((v) => DIAS_QUITAR.map(([, solo, esperado]) => [`${v} ${solo}`, esperado] as const)),
  ];
  it.each(casos)("«%s» → %s", (frase, esperado) => {
    for (const t of variantes(frase)) {
      expect(esDeAgenda(t), t).toBe(true);
      expect(loQueAparta(t, AHORA, CR), t).toBeNull();
      expect(lee(t), t).toBe(`quita ${esperado}`);
    }
  });

  it.each([
    ["mañana sí puedo", "quita el jueves 24 de diciembre"],
    ["mañana ya puedo atender", "quita el jueves 24 de diciembre"],
    ["mañana sí estoy disponible", "quita el jueves 24 de diciembre"],
    ["ya estoy libre el viernes", "quita el viernes 25 de diciembre"],
    ["el viernes siempre sí puedo", "quita el viernes 25 de diciembre"],
    ["por favor, ¿me quitas lo del viernes?", "quita el viernes 25 de diciembre"],
    ["quita todo lo del viernes", "quita el viernes 25 de diciembre"],
    ["quita lo de la otra semana", "quita del lunes 28 de diciembre al domingo 3 de enero"],
    ["ya no voy de vacaciones del lunes al miércoles", "quita del lunes 28 al miércoles 30 de diciembre"],
    ["quita lo de las 3 del viernes", "quita el viernes 25 de diciembre, a las 3 p. m."],
    ["elimina todos los bloqueos del viernes", "quita el viernes 25 de diciembre"],
    ["borra todo lo apartado del viernes", "quita el viernes 25 de diciembre"],
    ["borra mis vacaciones del 28 al 3", "quita del lunes 28 de diciembre al domingo 3 de enero"],
    ["desaparta el viernes", "quita el viernes 25 de diciembre"],
    ["quita lo que me apartaste el viernes", "quita el viernes 25 de diciembre"],
    ["quite lo del viernes por favor", "quita el viernes 25 de diciembre"],
    ["borre el bloqueo de mañana", "quita el jueves 24 de diciembre"],
    ["borra el bloqueo que hiciste mañana", "quita el jueves 24 de diciembre"],
  ])("«%s» → %s", (frase, esperado) => {
    for (const t of variantes(frase)) {
      expect(esDeAgenda(t), t).toBe(true);
      expect(loQueAparta(t, AHORA, CR), t).toBeNull();
      expect(lee(t), t).toBe(esperado);
    }
  });

  it("de uno solo («uno de los bloqueos») queda dicho, para preguntar cuál si hay varios", () => {
    for (const [t, uno] of [
      ["quita uno de los bloqueos del viernes", true],
      ["quita el bloqueo del viernes", true],
      ["ya no tengo la cita del viernes", true],
      ["quita el del viernes", true],
      ["quita un rato del viernes", true],
      ["quita los bloqueos del viernes", false],
      ["quita lo del viernes", false],
    ] as const) {
      for (const v of variantes(t)) expect(leerPedido(v, AHORA, CR), v).toMatchObject({ accion: "quitar", pedido: { uno, quitarDesde: { dia: 25 } } });
    }
  });

  it("sin día no se quita nada a ciegas: se sabe que pide quitar, y falta el día", () => {
    for (const t of ["quita lo que aparté", "elimina todos los bloqueos", "borra el bloqueo", "quita todo lo apartado"].flatMap(variantes)) {
      expect(esDeAgenda(t), t).toBe(true);
      expect(leerPedido(t, AHORA, CR), t).toMatchObject({ accion: "quitar", pedido: { quitarDesde: null, quitarHasta: null } });
    }
  });

  it("sin inteligencia artificial tampoco se vuelve apartar", () => {
    for (const t of ["borra el bloqueo del viernes", "elimina lo de mañana", "cancela lo del viernes y lo del lunes", "al final sí puedo mañana", "libera el viernes"].flatMap(variantes)) {
      expect(entenderBloqueo(t, AHORA, CR), t).toBeNull();
      expect(entenderBloqueo(`apartar ${t}`, AHORA, CR), t).toBeNull();
      expect(interpretarApartadoDemo(t, AHORA, CR).filter((o) => o.tipo === "apartar"), t).toEqual([]);
    }
    expect(interpretarApartadoDemo("quita lo del viernes y lo del lunes", AHORA, CR)).toMatchObject([
      { tipo: "quitar", desde: "2026-12-25" },
      { tipo: "quitar", desde: "2026-12-28" },
    ]);
    expect(interpretarApartadoDemo("quita lo del viernes, no puedo el lunes, gracias", AHORA, CR)).toMatchObject([
      { tipo: "quitar", desde: "2026-12-25" },
      { tipo: "apartar", desde: "2026-12-28" },
    ]);
  });

  it.each([
    "mañana ya puedo, menos de 2 a 4",
    "ya puedo mañana, solo de 2 a 4 no",
    "al final sí puedo mañana, pero en la tarde no",
    "al final sí puedo mañana, excepto en la tarde",
    "mañana ya puedo, el viernes no",
    "quita lo de mañana y deja lo de la tarde",
    "quita lo de mañana menos lo de la tarde",
    "quita lo del viernes, el sábado sigue igual",
    "quita lo del viernes y lo de mi mamá",
    "quita lo de mañana y ponlo el viernes",
  ])("«%s»: con una parte sin leer no se libera nada, ni en la demo", (frase) => {
    for (const t of variantes(frase)) {
      expect(leerPedido(t, AHORA, CR), t).toBeNull();
      expect(entenderBloqueo(`apartar ${t}`, AHORA, CR), t).toBeNull();
      expect(interpretarApartadoDemo(t, AHORA, CR).map((o) => o.tipo), t).toEqual(["duda"]);
    }
  });
});

describe("sin la IA: se entiende completo o se avisa, nunca al revés", () => {
  const sinIA = (t: string) => {
    const p = entenderBloqueo(/^\s*(?:apart|bloque)/i.test(t) ? t : `apartar ${t}`, AHORA, CR);
    return p && describirBloqueo(p);
  };

  it.each([
    "hoy solo puedo en la mañana",
    "mañana puedo en la tarde",
    "mañana trabajo",
    "mañana le escribo a Laura",
    "apartar mañana de 9 a 11 y de 2 a 4",
    "apartar el 24, 25 y 26",
    "apartar mañana, mejor el viernes",
    "apartar mañana y el viernes después de las 3",
    "no puedo hoy pero mañana sí",
    "¿qué tengo hoy?",
    "sí puede mañana",
    "apartar mañana y el viernes en la tarde",
  ])("«%s» no se guarda a medias ni al revés", (frase) => {
    for (const t of variantes(frase)) expect(sinIA(t), t).toBeNull();
  });

  it.each(["mañna en la tarde", "mañan en la mañana", "apartar mañna de 2 a 4", "tengo dentista el mates de 2 a 4", "pasao en la tarde", "no puedo cuando llegue mi mamá en la tarde"])(
    "«%s»: lo que no entiende puede ser el día, así que no lo deja para hoy",
    (frase) => {
      for (const t of variantes(frase)) {
        expect(sinIA(t), t).toBeNull();
        expect(interpretarApartadoDemo(t, AHORA, CR).map((o) => o.tipo), t).toEqual(["duda"]);
      }
    },
  );

  it("con el día dicho, las palabras de más no estorban", () => {
    expect(sinIA("el martes de 2 a 4 llevo a mi mamá")).toBe("el martes 29 de diciembre, de 2 p. m. a 4 p. m.");
    expect(sinIA("hoy en la tarde llevo a mi mamá")).toBe("el miércoles 23 de diciembre en la tarde");
    expect(sinIA("esta tarde llevo a mi mamá")).toBe("el miércoles 23 de diciembre en la tarde");
  });

  it("de dos días claros toma el primero, y la revisión avisa cuál quedó por fuera", () => {
    const t = "apartar mañana en la tarde y el viernes todo el día";
    expect(sinIA(t)).toBe("el jueves 24 de diciembre en la tarde");
    const r = revisarOperaciones([operacionDeCodigo(entenderBloqueo(t, AHORA, CR)!)], { ahora: AHORA, zona: CR, texto: t });
    expect(r.apartados).toHaveLength(1);
    expect(r.notas).toEqual(["No tomé lo del viernes 25 de diciembre: dímelo aparte."]);
  });
});

// --- Lo que no es de la agenda, y las dudas ------------------------------------------------------------------------

describe("no es un pedido de agenda: sigue como pregunta normal", () => {
  it.each([
    "borra esa casa",
    "quita el precio del anuncio",
    "¿qué tengo mañana?",
    "que tengo mañana",
    "qué tengo apartado mañana",
    "mañana le escribo a Laura",
    "borra la foto del viernes",
    "cancela la cita del viernes",
    "cancela la visita de mañana",
    "borra el recordatorio del viernes",
    "elimina a Juan de mis clientes",
    "quita lo de Juan",
    "libera la casa de Escazú",
    "bloquea la casa DP-01",
    "bloquea este contacto",
    "reservar una cita con Laura mañana a las 10",
    "reserva la casa de Escazú para mañana",
    "no puedo entrar al panel hoy",
    "no puedo dormir hoy",
    "sí puedo",
    "ya puedo",
    "mañana",
    "el viernes en la tarde",
    "¿puedo apartar mañana?",
    "¿apartaste mañana?",
    "¿quitaste lo del viernes?",
    "mañana tengo visita con Juan",
    "tengo cita con Juan mañana",
    "¿tengo cita mañana?",
    "Laura no puede mañana",
    "se canceló lo del viernes",
    "me gustó la casa del viernes",
    "quita todo",
    "quita lo del precio",
    "bloquea las notificaciones",
    "no puedo hacer el pago hoy",
    "no puedo atender a Laura mañana",
    "no puedo atenderla mañana",
    "no puedo hacer la visita de mañana",
    "no puedo mostrar la casa mañana",
    "no puedo ver las casas hoy",
    "no puedo agendar visitas mañana",
    "no me apartes mañana",
    "no quites lo del viernes",
    "no me quites lo del viernes",
    "no quiero apartar mañana",
    "no tengo citas mañana",
    "no tengo visitas mañana",
    "borra la última",
    "cancela la de mañana",
    "cancela las de mañana",
    "cancela la de las 3",
    "borra la del viernes",
    "ya quité lo del viernes",
    "ya cancelé lo del viernes",
    "ya aparté mañana",
    "aparte del viernes, ¿qué día puedo?",
    "¿qué bloqueos tengo mañana?",
    "los bloqueos de mañana",
    "aparta mañana la casa DP-01 para Laura",
    "apártala para mañana",
    "resérvalo para el viernes",
    "si no puedo el viernes, voy el lunes",
    "si puedo mañana, voy",
    "si puedo mañana te aviso",
    "borra el campo del formulario",
    "le encantó, el viernes no puedo",
    "escríbele a Juan, no puedo el viernes",
    "Laura, no puedo mañana",
    "hola Laura, el viernes no puedo",
    "¿mañana sí puedo?",
    "¿estoy libre el viernes?",
    "¿mañana libre?",
    "qué tengo libre mañana",
    "necesito saber si la casa está libre el viernes",
    "mañana a qué hora tengo libre",
    "la casa queda libre mañana",
    "déjame ver mañana",
    "cierra la agenda",
    "abre la agenda del viernes",
    "cierra el negocio mañana",
    "mándale a Laura las casas de Escazú mañana",
  ])("«%s»", (frase) => {
    for (const t of variantes(frase)) expect(esDeAgenda(t), t).toBe(false);
  });
});

describe("se reconoce, pero el código no lo da por entendido", () => {
  it.each([
    "apartar la otra semana",
    "apartar los viernes",
    "no puedo los viernes en la tarde",
    "apartar mañana desde las 3",
    "apartar mañana hasta las 10",
    "apartar mañana después de las 3",
    "apartar mañana y el viernes",
    "apartar mañana o el viernes",
    "apartar el viernes santo",
    "apartar del 20 al 25 de enero de 2 a 4",
    "apartar del 20 al 25 de enero en la tarde",
    "apartar mañana a las 10 por dos horas",
    "apartar 2 horas mañana",
    "apartar un rato de 2 horas mañana",
    "apartar mañana a las 10 para 2 horas",
    "apartar el finde",
    "a lo mejor no puedo mañana",
    "creo que no puedo mañana",
    "apartar esta semana en la tarde",
    "apartar de aquí al viernes",
    "apartar la primera semana de enero",
    "bloquea el resto del día",
    "bloquea los almuerzos de 12 a 1",
    "no puedo llegar antes de las 10 mañana",
    "apartar mañana de 9 a 8 am",
    "apartar el viernes por el dentista y el lunes todo el día",
    "apartar el 30 de febrero",
    "no puedo mañana, el viernes sí puedo",
    "quita lo del viernes y lo del lunes",
    "quita lo del viernes y aparta el lunes",
  ])("«%s»", (frase) => {
    for (const t of variantes(frase)) {
      expect(esDeAgenda(t), t).toBe(true);
      expect(loQueAparta(t, AHORA, CR), t).toBeNull();
      expect(leerPedido(t, AHORA, CR), t).toBeNull();
    }
  });
});

describe("con más de un día posible, el código pregunta", () => {
  // Viernes 25 de diciembre de 2026, 9:00 a. m.
  const VIERNES = new Date("2026-12-25T15:00:00Z");
  it.each([
    ["apartar el viernes 24", AHORA, /El 24 de diciembre es jueves, no viernes/, ["El jueves 24 de diciembre", "El viernes 25 de diciembre"]],
    ["apartar mañana viernes", AHORA, /Mañana es jueves 24 de diciembre, no viernes/, ["El jueves 24 de diciembre", "El viernes 25 de diciembre"]],
    ["apartar el otro viernes", AHORA, /¿Cuál viernes/, ["El viernes 25 de diciembre", "El viernes 1 de enero"]],
    ["apartar el próximo viernes en la tarde", AHORA, /¿Cuál viernes/, ["El viernes 25 de diciembre", "El viernes 1 de enero"]],
    ["quita lo del otro viernes", AHORA, /¿Cuál viernes/, ["El viernes 25 de diciembre", "El viernes 1 de enero"]],
    ["apartar este viernes", VIERNES, /¿Cuál viernes/, ["El viernes 25 de diciembre", "El viernes 1 de enero"]],
    ["apartar toda la semana", AHORA, /¿De qué día a qué día/, ["Del 23 al 25 de diciembre", "Del 23 al 27 de diciembre", "Del 28 de diciembre al 1 de enero"]],
    ["no puedo esta semana", AHORA, /¿De qué día a qué día/, ["Del 23 al 25 de diciembre", "Del 23 al 27 de diciembre", "Del 28 de diciembre al 1 de enero"]],
    ["me voy de vacaciones el viernes", AHORA, /¿Hasta qué día/, ["Solo el viernes 25 de diciembre", "Hasta el domingo 27 de diciembre", "Hasta el viernes 1 de enero"]],
    ["apartar del miércoles al viernes", AHORA, /¿De qué día a qué día/, ["Del 23 al 25 de diciembre", "Del 30 de diciembre al 1 de enero"]],
    ["apartar del 20 al 27", AHORA, /¿De qué día a qué día/, ["Del 23 al 27 de diciembre", "Del 20 al 27 de enero"]],
    ["libérame el viernes", AHORA, /apart/, ["Apartarlo", "Quitar lo apartado"]],
    ["mañana estoy libre", AHORA, /apart/, ["Apartarlo", "Quitar lo apartado"]],
    ["déjame libre el viernes", AHORA, /apart/, ["Apartarlo", "Quitar lo apartado"]],
    ["¿me dejas el viernes libre?", AHORA, /apart/, ["Apartarlo", "Quitar lo apartado"]],
    ["ocupo mañana libre", AHORA, /apart/, ["Apartarlo", "Quitar lo apartado"]],
    ["quiero tener libre el viernes en la tarde", AHORA, /apart/, ["Apartarlo", "Quitar lo apartado"]],
    ["cancela mi agenda del viernes", AHORA, /apart/, ["Apartarlo", "Quitar lo apartado"]],
    ["cancela todo lo del viernes", AHORA, /apart/, ["Apartarlo", "Quitar lo apartado"]],
    ["cancela todo mañana", AHORA, /apart/, ["Apartarlo", "Quitar lo apartado"]],
    ["no tengo dentista mañana", AHORA, /apart/, ["Apartarlo", "Quitar lo apartado"]],
    ["no voy al dentista mañana", AHORA, /apart/, ["Apartarlo", "Quitar lo apartado"]],
    ["no puedo ir a la reunión de mañana", AHORA, /apart/, ["Apartarlo", "Quitar lo apartado"]],
    ["no estoy ocupada mañana", AHORA, /apart/, ["Apartarlo", "Quitar lo apartado"]],
    ["resérvame un rato mañana", AHORA, /¿Qué rato del jueves 24/, ["En la mañana", "En la tarde", "Todo el día"]],
    ["aparte, mañana tengo reunión", AHORA, /¿A qué hora es lo del jueves 24/, ["En la mañana", "En la tarde", "Todo el día"]],
    ["apartar el 20 de diciembre", AHORA, /El 20 de diciembre ya pasó/, []],
  ] as [string, Date, RegExp, string[]][])("«%s»", (frase, ahora, pregunta, opciones) => {
    for (const t of variantes(frase)) {
      expect(esDeAgenda(t), t).toBe(true);
      expect(loQueAparta(t, ahora, CR), t).toBeNull();
      const l = leerPedido(t, ahora, CR);
      if (l?.accion !== "duda") throw new Error(`«${t}» no dio una duda: ${JSON.stringify(l)}`);
      expect(l.pregunta).toMatch(pregunta);
      expect(l.opciones).toEqual(opciones);
      // La pantalla vuelve a mandar la frase con la opción tocada entre paréntesis: tiene que alcanzar para terminar.
      for (const o of l.opciones) {
        expect(o.length, o).toBeLessThanOrEqual(40);
        expect(leerPedido(`${t} (${o})`, ahora, CR)?.accion, `${t} (${o})`).toMatch(/^(?:apartar|quitar)$/);
      }
      // Y por WhatsApp se le dan frases listas para copiar.
      for (const e of l.ejemplos) expect(leerPedido(e, ahora, CR)?.accion, e).toMatch(/^(?:apartar|quitar)$/);
    }
  });

  it("en la pantalla, donde no hace falta el verbo, nombrar un bloqueo no es apartarlo", () => {
    expect(lee("mañana en la tarde")).toBe("aparta el jueves 24 de diciembre en la tarde");
    for (const t of ["el bloqueo del viernes", "los bloqueos de mañana", "lo apartado del viernes", "lo del viernes"].flatMap(variantes)) expect(lee(t), t).toMatch(/^duda: .*quitar/);
  });

  it("la opción tocada decide el día, el rato o la acción", () => {
    expect(lee("apartar el viernes 24 en la tarde (El viernes 25 de diciembre)")).toBe("aparta el viernes 25 de diciembre en la tarde");
    expect(lee("tengo médico mañana (En la mañana)")).toBe("aparta el jueves 24 de diciembre en la mañana");
    expect(lee("tengo médico mañana (Todo el día)")).toBe("aparta el jueves 24 de diciembre todo el día");
    expect(lee("me voy de vacaciones el viernes (Hasta el domingo 27 de diciembre)")).toBe("aparta del viernes 25 al domingo 27 de diciembre, días enteros");
    expect(lee("libérame el viernes (Quitar lo apartado)")).toBe("quita el viernes 25 de diciembre");
    expect(lee("libérame el viernes (Apartarlo)")).toBe("aparta el viernes 25 de diciembre todo el día");
    // Un paréntesis que contradice lo que ya estaba claro no gana callado.
    expect(leerPedido("apartar mañana (El viernes 25 de diciembre)", AHORA, CR)).toBeNull();
  });
});

describe("lo que el código escribe, el código lo lee", () => {
  it("la confirmación de un bloqueo y su resumen se pueden volver a escribir tal cual", () => {
    const frases = ["apartar mañana", "apartar mañana en la noche", "apartar mañana a las 10:30", "apartar del 28 de diciembre al 3 de enero", "apartar el viernes de 11 a 2", "apartar mañana a las 11 de la noche"];
    for (const f of frases) {
      const p = loQueAparta(f, AHORA, CR)!;
      expect(aparta(`apartar ${describirBloqueo(p)}`), f).toBe(describirBloqueo(p));
      if (p.hastaDia || p.horas?.hasta === 24 * 60) continue; // esos los escribe con dos fechas
      const deNuevo = loQueAparta(`apartar ${rangoBloqueo({ inicio: p.inicio.toISOString(), fin: p.fin.toISOString() }, CR)}`, AHORA, CR)!;
      expect([deNuevo.inicio, deNuevo.fin], f).toEqual([p.inicio, p.fin]);
    }
  });

  it("un rango que cruza de año, y uno que ya empezó, no saltan al año siguiente", () => {
    expect(aparta("apartar del 28 al 3 de enero")).toBe("del lunes 28 de diciembre al domingo 3 de enero, días enteros");
    expect(aparta("apartar del 20 al 27 de diciembre")).toBe("del miércoles 23 al domingo 27 de diciembre, días enteros");
    expect(loQueAparta("apartar del 28 al 3 de enero", AHORA, CR)!.inicio.toISOString()).toBe("2026-12-28T06:00:00.000Z");
    // Para quitar valen las fechas de verdad: el bloqueo pudo empezar antes de hoy.
    expect(lee("quita lo del 20 al 27 de diciembre")).toBe("quita del domingo 20 al domingo 27 de diciembre");
  });
});

// --- La revisión de lo que devuelve la IA --------------------------------------------------------------------------

describe("la IA no puede dar vuelta el pedido ni cambiar de día", () => {
  const revisar = (texto: string, ops: OperacionApartarCruda[]) => revisarOperaciones(ops, { ahora: AHORA, zona: CR, texto });

  it("si pidió quitar y la IA devuelve apartar, vale lo que leyó el código", () => {
    const r = revisar("borra el bloqueo del viernes", [{ tipo: "apartar", desde: "2026-12-25", rato: "todo" }]);
    expect(r.apartados).toEqual([]);
    expect(r.quitar.map((q) => q.texto)).toEqual(["Viernes 25 de diciembre"]);
    // La pantalla llega aquí también sin IA (sin presupuesto): la lista viene vacía.
    expect(revisar("elimina lo de mañana", []).quitar.map((q) => q.desde)).toEqual(["2026-12-24"]);
  });

  it("si el código no la lee entera, una acción al revés se pregunta", () => {
    const r = revisar("borra lo del viernes y lo del lunes", [{ tipo: "quitar", desde: "2026-12-25" }, { tipo: "apartar", desde: "2026-12-28", rato: "todo" }]);
    expect(r.apartados).toEqual([]);
    expect(r.quitar).toHaveLength(1);
    expect(r.dudas).toHaveLength(1);
    const al = revisar("apartar mañana y el viernes después de las 3", [{ tipo: "quitar", desde: "2026-12-24" }]);
    expect(al.quitar).toEqual([]);
    expect(al.dudas).toHaveLength(1);
  });

  it("«mañana» es mañana: otra fecha se pregunta", () => {
    const r = revisar("mañana llego tarde, después de las 10", [{ tipo: "apartar", desde: "2026-12-23", rato: "horas", hora_inicio: "08:00", hora_fin: "10:00" }]);
    expect(r.apartados).toEqual([]);
    expect(r.dudas[0].pregunta).toContain("Dijiste mañana");
    expect(r.dudas[0].opciones).toEqual(["El jueves 24 de diciembre"]);
    expect(revisar("mañana llego tarde, después de las 10", [{ tipo: "apartar", desde: "2026-12-24", rato: "horas", hora_inicio: "08:00", hora_fin: "10:00" }]).apartados).toHaveLength(1);
    // «De mañana en ocho» es otra cosa: no se compara.
    expect(revisar("de mañana en ocho no trabajo", [{ tipo: "apartar", desde: "2026-12-31", rato: "todo" }]).apartados).toHaveLength(1);
  });

  it("quitar solo la tarde busca solo en la tarde", () => {
    const r = revisar("el martes dentista y quita lo del viernes en la tarde", [{ tipo: "quitar", desde: "2026-12-25", rato: "tarde" }]);
    expect(r.quitar).toEqual([{ desde: "2026-12-25", hasta: "2026-12-25", inicio: "2026-12-25T18:00:00.000Z", fin: "2026-12-26T00:00:00.000Z", texto: "Viernes 25 de diciembre en la tarde" }]);
    const mal = revisar("quita lo del viernes de no sé qué hora", [{ tipo: "quitar", desde: "2026-12-25", rato: "horas", hora_inicio: "16:00", hora_fin: "14:00" }]);
    expect(mal.quitar).toEqual([]);
    expect(mal.notas).toHaveLength(1);
  });

  // La pantalla busca con esto qué quitar: «quita lo de mañana» no se lleva las vacaciones enteras.
  it.each([
    ["quita lo del viernes", "el viernes todo el día", true],
    ["quita lo del viernes", "el viernes de 2 a 4", true],
    ["quita lo del viernes", "del 24 al 28 de diciembre", false],
    ["quita lo del viernes en la tarde", "el viernes de 2 a 4", true],
    ["quita lo del viernes en la tarde", "el viernes todo el día", false],
    ["quita lo del viernes de 2 a 4", "el viernes de 2 a 5", false],
    ["quita lo del viernes a las 2", "el viernes de 2 a 5", true],
    ["quita lo del viernes a las 3", "el viernes de 2 a 5", false],
    ["quita lo de hoy", "hoy todo el día", true],
    ["quita lo de hoy en la tarde", "hoy todo el día", false],
    ["quita lo del 24 al 28 de diciembre", "del 24 al 28 de diciembre", true],
  ])("«%s», con %s apartado: %s", (frase, apartado, se_quita) => {
    const p = loQueAparta(`apartar ${apartado}`, AHORA, CR)!;
    const r = revisar(frase, []);
    expect(r.quitar).toHaveLength(1);
    expect(cabeEnLoPedido({ inicio: p.inicio.toISOString(), fin: p.fin.toISOString() }, r.quitar[0], AHORA)).toBe(se_quita);
  });

  it("una duda del código llega a la tarjeta con sus opciones", () => {
    const r = revisar("tengo médico mañana", [{ tipo: "apartar", desde: "2026-12-24", rato: "todo" }]);
    expect(r.apartados).toEqual([]);
    expect(r.dudas).toEqual([{ pregunta: expect.stringContaining("¿A qué hora"), opciones: ["En la mañana", "En la tarde", "Todo el día"] }]);
  });
});
