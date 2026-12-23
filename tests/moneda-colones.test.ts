import { describe, expect, it } from "vitest";
import { fichaPropiedades } from "../lib/asistente/cerebro";
import { datosSinRespaldo } from "../lib/asistente/texto-seguro";
import { montoExacto } from "../lib/crm/dinero";
import type { Propiedad } from "../lib/datos/tipos";
import { precio } from "../lib/formato";
import { FICHA_VACIA, resumenFicha } from "../lib/propiedades/conversar";
import { cifrasInventadas, cifrasPermitidas } from "../lib/redes/cifras";
import { precioCasa, textoPublicacion } from "../lib/redes/texto";

// Los colones se escriben "₡" en todas partes: el mismo precio salía "CRC 850.000" en unas pantallas y "₡850.000" en otras.

const casa = {
  id: "c1",
  codigo: "DP-1A2B3C",
  titulo: "Apartamento en Sabana",
  operacion: "alquiler",
  tipo: "apartamento",
  precio: 850000,
  moneda: "CRC",
  zona: "Sabana",
  canton: "San José",
  habitaciones: 2,
  banos: 1,
  m2_construccion: 85,
  m2_terreno: null,
  amenidades: [],
} as unknown as Propiedad;

describe("los colones se escriben ₡", () => {
  it("el precio de una casa sale igual que los montos del resto del panel", () => {
    expect(precio(850000, "CRC")).toBe("₡850.000");
    expect(precio(850000, "CRC")).toBe(montoExacto(850000, "CRC"));
    expect(precio(520000, "USD")).toBe("$520.000");
    expect(precio(520000, null)).toBe("$520.000");
  });

  it("una moneda que no conocemos conserva su código: no se hace pasar por colones ni por dólares", () => {
    expect(precio(1500, "EUR")).toBe("EUR 1.500");
  });

  it("también en lo que se comparte: el texto para redes y el resumen al agregar una casa", () => {
    expect(precioCasa(casa)).toBe("₡850.000 al mes");
    expect(textoPublicacion(casa, { nombre: "Ana", whatsapp: null })).toContain("💰 ₡850.000 al mes");
    expect(resumenFicha({ ...FICHA_VACIA, operacion: "alquiler", tipo: "apartamento", precio: 850000, moneda: "CRC" })).toContain("₡850.000 al mes");
  });
});

describe("la asistente sigue reconociendo el precio en colones", () => {
  // La ficha que lee la asistente dice "CRC 850,000"; lo que escribe el código, "₡850.000". Es la misma cifra.
  const ficha = fichaPropiedades([casa]);

  it("el precio de la ficha escrito con ₡ tiene respaldo; otro, no", () => {
    expect(ficha).toContain("CRC 850,000");
    expect(datosSinRespaldo(`Está en ${precio(850000, "CRC")} al mes.`, [ficha])).toEqual([]);
    expect(datosSinRespaldo("Está en ₡800.000 al mes.", [ficha])).toEqual(["₡800.000"]);
    expect(datosSinRespaldo("Está en CRC 850,000 al mes.", [textoPublicacion(casa, { nombre: "Ana", whatsapp: null })])).toEqual([]);
  });

  it("los textos de redes aceptan el precio con ₡ y descartan uno inventado", () => {
    const permitidas = cifrasPermitidas(ficha);
    expect(cifrasInventadas(`En ${precioCasa(casa)}`, permitidas)).toEqual([]);
    expect(cifrasInventadas("En ₡800.000 al mes", permitidas)).toEqual(["800000"]);
    expect(cifrasInventadas("CRC 850,000", cifrasPermitidas(textoPublicacion(casa, { nombre: "Ana", whatsapp: null })))).toEqual([]);
  });
});
