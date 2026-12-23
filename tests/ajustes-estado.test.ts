import { describe, expect, it } from "vitest";
import { cosasPorRevisar, cuandoDicho, estadoAvisos, estadoBuscador, estadoGoogle, estadoModo, estadoWhatsApp } from "../lib/panel/ajustes-estado";

// El estado de verdad de cada conexión: lo que no se pudo leer no se confunde con «sin conectar», y solo pide revisar lo que
// está fallando.

const ZONA = "America/Costa_Rica";
const AHORA = new Date("2026-12-23T18:00:00Z"); // mediodía en Costa Rica

describe("WhatsApp", () => {
  const base = { activo: true, conectado: true, numero: "+50688000004", ultimoCliente: "2026-12-23T16:32:00Z", noLlegaron: 0 };

  it("conectado: el número y el último mensaje de un cliente", () => {
    expect(estadoWhatsApp(base, AHORA, ZONA)).toEqual({ tono: "verde", estado: "Conectado", detalle: "+506 8800 0004 · último mensaje de un cliente: hoy, 10:32\u00a0a.\u00a0m." });
    expect(estadoWhatsApp({ ...base, ultimoCliente: null }, AHORA, ZONA).detalle).toMatch(/todavía no ha escrito ningún cliente/);
  });

  it("los que no llegaron esta semana se dicen", () => {
    expect(estadoWhatsApp({ ...base, noLlegaron: 1 }, AHORA, ZONA).detalle).toMatch(/1 mensaje no llegó esta semana$/);
    expect(estadoWhatsApp({ ...base, noLlegaron: 3 }, AHORA, ZONA).detalle).toMatch(/3 mensajes no llegaron esta semana$/);
  });

  it("sin número conectado pide revisar; la demostración no", () => {
    expect(estadoWhatsApp({ ...base, conectado: false }, AHORA, ZONA)).toMatchObject({ tono: "ambar", estado: "Falta conectarlo" });
    expect(estadoWhatsApp({ ...base, activo: false, conectado: false }, AHORA, ZONA)).toMatchObject({ tono: "gris", estado: "Demostración" });
  });

  it("si no se pudo leer el último mensaje, no dice que no ha escrito nadie", () => {
    expect(estadoWhatsApp({ ...base, ultimoCliente: undefined }, AHORA, ZONA).detalle).toBe("+506 8800 0004");
  });
});

describe("Google", () => {
  const fila = { correo: "patricia@ejemplo.test", conectado_at: "2026-11-13T04:00:00Z", ultimo_error: null };

  it("conectado desde el día de su zona", () => {
    expect(estadoGoogle(fila, ZONA)).toEqual({ tono: "verde", estado: "Conectado", detalle: "patricia@ejemplo.test · desde el 12 de noviembre" });
  });

  it("falló, sin conectar y sin poder leer son tres cosas distintas", () => {
    expect(estadoGoogle({ ...fila, ultimo_error: "invalid_grant" }, ZONA)).toMatchObject({ tono: "ambar", estado: "Revisar" });
    // El error de Google no se le muestra a la persona.
    expect(estadoGoogle({ ...fila, ultimo_error: "invalid_grant" }, ZONA).detalle).not.toContain("invalid_grant");
    expect(estadoGoogle(null, ZONA)).toMatchObject({ tono: "gris", estado: "Sin conectar" });
    expect(estadoGoogle(undefined, ZONA)).toMatchObject({ tono: "gris", estado: "No se pudo leer" });
  });
});

describe("el buscador de dueños", () => {
  const e = { demo: false, conectada: true, ultimaBusqueda: "2026-12-21T18:00:00Z", zonas: 2 };

  it("dice cuándo buscó", () => {
    expect(estadoBuscador(e, AHORA)).toMatchObject({ tono: "verde", estado: "Conectado", detalle: "Última búsqueda: hace 2 días" });
    expect(estadoBuscador({ ...e, ultimaBusqueda: null }, AHORA)).toMatchObject({ tono: "verde", detalle: "Todavía no ha buscado" });
  });

  it("pide revisar si lleva más de 10 días sin buscar, si se desconectó o si no tiene zonas", () => {
    expect(estadoBuscador({ ...e, ultimaBusqueda: "2026-12-11T18:00:00Z" }, AHORA)).toMatchObject({ tono: "ambar", estado: "Sin buscar" });
    expect(estadoBuscador({ ...e, conectada: false }, AHORA)).toMatchObject({ tono: "ambar", estado: "Desconectado" });
    expect(estadoBuscador({ ...e, zonas: 0 }, AHORA)).toMatchObject({ tono: "ambar", estado: "Sin zonas" });
  });

  it("sin instalar nunca es una opción, no una falla", () => {
    expect(estadoBuscador({ ...e, conectada: false, ultimaBusqueda: null }, AHORA)).toMatchObject({ tono: "gris", estado: "Sin instalar" });
    expect(estadoBuscador({ ...e, demo: true }, AHORA)).toMatchObject({ tono: "gris", estado: "Demostración" });
  });
});

describe("cómo contesta", () => {
  it("con lo que espera en Revisar", () => {
    expect(estadoModo({ sola: false, temas: 4, pendientes: 3 })).toMatchObject({ tono: "azul", estado: "Espera tu visto bueno", detalle: "3 respuestas esperan en Revisar" });
    expect(estadoModo({ sola: false, temas: 4, pendientes: 1 }).detalle).toBe("1 respuesta espera en Revisar");
    expect(estadoModo({ sola: false, temas: 4, pendientes: 0 }).detalle).toBe("No hay respuestas esperando");
    expect(estadoModo({ sola: true, temas: 4, pendientes: 0 })).toMatchObject({ tono: "verde", estado: "Contesta sola", detalle: "Te pasa 4 temas" });
  });

  it("si no se pudo contar lo que espera, no dice que no hay nada", () => {
    expect(estadoModo({ sola: false, temas: 4, pendientes: undefined }).detalle).not.toMatch(/No hay/);
  });

  it("sola y sin temas pide revisar", () => {
    expect(estadoModo({ sola: true, temas: 0, pendientes: 0 })).toMatchObject({ tono: "ambar" });
  });
});

it("los avisos: a qué celular, o que falta", () => {
  expect(estadoAvisos({ activo: true, celular: "+50688000004" })).toEqual({ tono: "verde", estado: "A tu WhatsApp", detalle: "+506 8800 0004" });
  expect(estadoAvisos({ activo: true, celular: null })).toMatchObject({ tono: "ambar" });
  expect(estadoAvisos({ activo: false, celular: null })).toMatchObject({ tono: "gris" });
});

it("cuántas cosas por revisar", () => {
  const verde = { tono: "verde" as const, estado: "", detalle: "" };
  expect(cosasPorRevisar([verde, { ...verde, tono: "gris" }, { ...verde, tono: "azul" }], "bien")).toBe(0);
  expect(cosasPorRevisar([{ ...verde, tono: "ambar" }, verde], "poco")).toBe(2);
  expect(cosasPorRevisar([], null)).toBe(0);
});

it("el momento, como se dice", () => {
  const en = (iso: string) => cuandoDicho(iso, AHORA, ZONA);
  expect(en("2026-12-23T16:32:00Z")).toBe("hoy, 10:32\u00a0a.\u00a0m.");
  expect(en("2026-12-22T16:32:00Z")).toBe("ayer");
  expect(en("2026-12-19T16:32:00Z")).toBe("el sábado");
  expect(en("2026-11-11T16:32:00Z")).toBe("el 11 nov");
});
