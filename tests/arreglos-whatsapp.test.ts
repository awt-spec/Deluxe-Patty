// Regresión de fallas que encontró la QA en el formato y los cortes de los textos de WhatsApp.
import { describe, expect, it } from "vitest";
import { citaCorta, inicioSinPartir, ordenarParaWhatsApp } from "../lib/whatsapp/formato";
import { limpiarParametro } from "../lib/whatsapp/enviar";
import { cortar } from "../lib/whatsapp/interactivo";
import { leyendaFotos } from "../lib/asistente/fotos-casa";

const SUSTITUTO_HUERFANO = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
const idempotente = (x: string) => {
  const a = ordenarParaWhatsApp(x);
  expect(ordenarParaWhatsApp(a)).toBe(a);
  return a;
};

describe("ordenarParaWhatsApp: cercas de código", () => {
  it("una línea que empieza con ``` o ~~~ y trae texto no se borra (ni sus cifras ni su enlace)", () => {
    expect(idempotente("```Precio: $250,000 · https://x.com/casa```")).toBe("Precio: $250,000 · https://x.com/casa");
    expect(idempotente("Hola\n~~~Antes ₡90.000.000~~~ ahora ₡80.000.000")).toBe("Hola\n~Antes ₡90.000.000~ ahora ₡80.000.000");
    expect(idempotente("```Precio: $250,000\nhttps://x.com/a_b")).toBe("Precio: $250,000\nhttps://x.com/a_b");
  });

  it("las líneas que solo son cerca (con lenguaje o no) se siguen quitando", () => {
    expect(idempotente("Mire:\n```json\n{\"precio\": 250000}\n```\nListo")).toBe('Mire:\n{"precio": 250000}\nListo');
    expect(idempotente("~~~\nuno\n~~~")).toBe("uno");
  });
});

describe("ordenarParaWhatsApp: idempotente en una pasada", () => {
  it("código en línea con una, dos o tres comillas queda solo el contenido", () => {
    expect(idempotente("El precio es ```$250,000``` negociable")).toBe("El precio es $250,000 negociable");
    expect(idempotente("Código ``DP-0001`` y `DP-0002`")).toBe("Código DP-0001 y DP-0002");
  });

  it("negrita anidada *__x__* y **__x__** terminan en *x*", () => {
    expect(idempotente("Atención: *__Oferta especial__* hoy")).toBe("Atención: *Oferta especial* hoy");
    expect(idempotente("**__Oferta__** y __**Rebaja**__")).toBe("*Oferta* y *Rebaja*");
    expect(idempotente("**Precio:** ₡150.000.000 y ~~₡160.000.000~~")).toBe("*Precio:* ₡150.000.000 y ~₡160.000.000~");
  });
});

describe("cortes sin partir caracteres", () => {
  it("inicioSinPartir no parte pares UTF-16, banderas, emojis ZWJ ni tildes combinadas", () => {
    expect(inicioSinPartir("ab😀", 3)).toBe("ab");
    expect(inicioSinPartir("a🇨🇷", 2)).toBe("a");
    expect(inicioSinPartir("a👨‍👩‍👧", 5)).toBe("a");
    expect(inicioSinPartir("an\u0303o", 2)).toBe("a");
    expect(inicioSinPartir("corto", 10)).toBe("corto");
  });

  it("citaCorta corta en 200 sin medio emoji", () => {
    const cita = citaCorta(`${"a".repeat(198)}😍😍😍 me encantó`);
    expect(SUSTITUTO_HUERFANO.test(cita)).toBe(false);
    expect(cita.length).toBeLessThanOrEqual(200);
    expect(cita.endsWith("…")).toBe(true);
  });

  it("limpiarParametro corta en 900 sin medio emoji", () => {
    const p = limpiarParametro(`${"a".repeat(898)}😀😀😀`);
    expect(SUSTITUTO_HUERFANO.test(p)).toBe(false);
    expect(p.length).toBeLessThanOrEqual(900);
    expect(p).toBe(`${"a".repeat(898)}…`);
  });

  it("cortar (botones y filas) no deja media bandera, unidor colgando ni la n sin su tilde", () => {
    expect(cortar(`${"a".repeat(18)}🇨🇷🇨🇷`, 20)).toBe(`${"a".repeat(18)}…`);
    expect(cortar(`${"a".repeat(17)}👨‍👩‍👧 familia`, 20)).toBe(`${"a".repeat(17)}…`);
    expect(cortar(`${"a".repeat(18)}n\u0303ana`, 20)).toBe(`${"a".repeat(18)}…`);
    expect(Array.from(cortar("x".repeat(40), 20)).length).toBe(20);
    expect(cortar("Sí, agendar", 20)).toBe("Sí, agendar");
  });

  it("la leyenda de la primera foto corta en 200 sin medio emoji", () => {
    const l = leyendaFotos({ titulo: `${"a".repeat(199)}🏡🏡 Escazú`, codigo: "DP-0001" });
    expect(SUSTITUTO_HUERFANO.test(l)).toBe(false);
    expect(l).toBe("a".repeat(199));
    expect(leyendaFotos({ titulo: " Casa 🏡 ", codigo: "DP-1" })).toBe("Casa 🏡 (código DP-1)");
  });
});
