import { describe, expect, it } from "vitest";
import {
  avisoDeCambios,
  casaRepetida,
  comodidadesDe,
  datosDeLaCasa,
  deshacerBloque,
  enPalabras,
  escritoDeLaFicha,
  escritoEnFormulario,
  estadosPara,
  juntarComodidades,
  leerBloque,
  leerCasaNueva,
  leerSuelto,
  leerVuelta,
  lugarEnTexto,
  medidaEscrita,
  medidasALaVista,
  medidasDe,
  montoEscrito,
  precioEscrito,
  precioPorMetro,
  progresoDe,
  repartirComodidades,
  resumenBloque,
  sinSobrantes,
  textoDelCampo,
  type CasaEditable,
} from "../lib/propiedades/datos-casa";
import { FICHA_VACIA, tituloPorDefecto } from "../lib/propiedades/conversar";

const formulario = (datos: Record<string, string | string[]>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(datos)) for (const x of [v].flat()) f.append(k, x);
  return f;
};
const escrito = (datos: Record<string, string | string[]>) => escritoEnFormulario(formulario(datos));

const guardada: CasaEditable = {
  id: "c1",
  codigo: "P-001",
  titulo: "Casa de piedra con vista",
  tipo: "casa",
  operacion: "venta",
  precio: 450000,
  moneda: "USD",
  provincia: "San José",
  canton: "Escazú",
  distrito: "San Antonio",
  zona: "Escazú",
  habitaciones: 3,
  banos: 2.5,
  m2_construccion: 320,
  m2_terreno: 1100,
  descripcion: "Casa de una planta.",
  amenidades: ["piscina", "4 parqueos"],
  url_e24: null,
  estado: "activa",
};

describe("precio escrito como se dice", () => {
  it.each([
    ["450 mil", "450000", null],
    ["450mil", "450000", null],
    ["$450 mil", "450000", "USD"],
    ["450k", "450000", null],
    ["1,2 millones", "1200000", null],
    ["1.25 millones de dólares", "1250000", "USD"],
    ["$1.2M", "1200000", "USD"],
    ["1 millón 250 mil", "1250000", null],
    ["un millón", "un millón", null],
    ["1 millón y medio", "1500000", null],
    ["medio millón", "500000", null],
    ["95 millones de colones", "95000000", "CRC"],
    ["₡850 mil al mes", "850000", "CRC"],
    ["2.800 por mes", "2.800", null],
    ["1.180.000", "1.180.000", null],
    // Se puede leer de dos formas: queda igual y se pregunta.
    ["1.250 millones", "1.250 millones", null],
    ["450M", "450M", null],
    ["", "", null],
  ])("«%s» queda «%s»", (dicho, cifra, moneda) => {
    expect(montoEscrito(dicho)).toEqual({ cifra, moneda });
  });

  it("muestra la cifra completa antes de guardar, con «al mes» en los alquileres", () => {
    expect(precioEscrito("450 mil", "USD", "venta")).toMatchObject({ tipo: "bien", valor: 450000, texto: "$450.000" });
    expect(precioEscrito("1,2 millones", "USD", "venta")).toMatchObject({ tipo: "bien", texto: "$1.200.000" });
    expect(precioEscrito("1.180.000", "USD", "venta")).toMatchObject({ tipo: "bien", texto: "$1.180.000" });
    expect(precioEscrito("850 mil", "CRC", "alquiler")).toMatchObject({ tipo: "bien", texto: "₡850.000 al mes" });
    expect(precioEscrito("", "USD", "venta")).toEqual({ tipo: "vacio" });
  });

  it("la moneda que se escribe manda sobre la elegida", () => {
    expect(precioEscrito("₡95 millones", "USD", "venta")).toMatchObject({ tipo: "bien", moneda: "CRC", texto: "₡95.000.000" });
    expect(escrito({ precio: "₡95 millones", moneda: "USD" })).toEqual({ precio: "95000000", moneda: "CRC" });
  });

  it("lo que no puede ser no se guarda y propone lo que quizá se quiso escribir", () => {
    expect(precioEscrito("450", "USD", "venta")).toMatchObject({ tipo: "mal", sugerencias: [450000] });
    expect(precioEscrito("1,250", "USD", "venta")).toMatchObject({ tipo: "mal", sugerencias: [1250000] });
    expect(precioEscrito("1,250", "USD", "alquiler")).toMatchObject({ tipo: "mal", sugerencias: [1250] });
    expect(precioEscrito("1.250 millones", "USD", "venta")).toMatchObject({ tipo: "mal", sugerencias: [1250000] });
    expect(precioEscrito("450M", "CRC", "venta")).toMatchObject({ tipo: "mal", sugerencias: [450000000] });
    expect(precioEscrito("mucho", "USD", "venta")).toMatchObject({ tipo: "mal", sugerencias: [] });
  });

  it("el motivo es corto cuando se le ofrece lo que quizá quiso escribir", () => {
    expect(precioEscrito("45", "USD", "venta")).toMatchObject({ tipo: "mal", motivo: "«45» es muy poco para una venta: escribe el precio completo.", sugerencias: [45_000] });
    expect(precioEscrito("1,250", "USD", "venta")).toMatchObject({ tipo: "mal", motivo: "«1,250» se puede leer de varias formas: escribe el precio completo." });
    // Sin nada que ofrecerle, se le explica qué pasó.
    expect(precioEscrito("a convenir", "USD", "venta")).toMatchObject({ tipo: "mal", motivo: expect.stringContaining("Revisa el precio"), sugerencias: [] });
  });

  it("una cifra rara para venta se pregunta", () => {
    expect(precioEscrito("2.800", "USD", "venta")).toMatchObject({ tipo: "duda", motivo: "Entendí $2.800 para una venta: parece un alquiler o le faltan ceros. ¿Seguro?" });
    expect(precioEscrito("45.000.000", "USD", "venta")).toMatchObject({ tipo: "duda", motivo: "Entendí $45.000.000. Revisa que no sobre un cero. ¿Seguro?" });
    expect(precioEscrito("450.000", "USD", "alquiler")).toMatchObject({ tipo: "duda" });
    // Todavía no dijo si es venta o alquiler: una renta de $2.800 es posible.
    expect(precioEscrito("2.800", "USD", null)).toMatchObject({ tipo: "bien", texto: "$2.800" });
    // Al corregir, se compara con el precio que tenía (en la misma moneda).
    expect(precioEscrito("45.000", "USD", "venta", { precio: 450000, moneda: "USD" })).toMatchObject({ tipo: "duda" });
    expect(precioEscrito("430.000", "USD", "venta", { precio: 450000, moneda: "USD" })).toMatchObject({ tipo: "bien" });
    expect(precioEscrito("4.500.000", "USD", "venta", { precio: 450000, moneda: "USD" })).toMatchObject({ tipo: "duda" });
  });

  it("dice el precio por metro, sobre el terreno en un lote", () => {
    expect(precioPorMetro({ tipo: "casa", operacion: "venta", precio: 1250000, moneda: "USD", m2_construccion: 520, m2_terreno: 1100 })).toBe("$2.404 por m²");
    expect(precioPorMetro({ tipo: "lote", operacion: "venta", precio: 340000, moneda: "USD", m2_terreno: 2400 })).toBe("$142 por m²");
    expect(precioPorMetro({ tipo: "apartamento", operacion: "alquiler", precio: 2800, moneda: "USD", m2_construccion: 145 })).toBe("$19,31 por m² al mes");
    expect(precioPorMetro({ tipo: "casa", operacion: "venta", precio: 1250000 })).toBeNull();
  });
});

describe("medidas", () => {
  it("se leen con su unidad, en hectáreas o con medio", () => {
    expect(medidaEscrita("m2_construccion", "220 m²")).toBe("220");
    expect(medidaEscrita("m2_construccion", "1.100 metros cuadrados")).toBe("1.100");
    expect(medidaEscrita("m2_terreno", "2 mil metros")).toBe("2000");
    expect(medidaEscrita("m2_terreno", "4,2 hectáreas")).toBe("42000");
    expect(medidaEscrita("banos", "4½")).toBe("4,5");
    expect(medidaEscrita("banos", "2 y medio")).toBe("2,5");
    expect(medidaEscrita("banos", "3 baños")).toBe("3");
    expect(medidaEscrita("habitaciones", "4 cuartos")).toBe("4");
    // Lo que no se entiende queda igual: el motivo lo dice.
    expect(medidaEscrita("m2_terreno", "una manzana")).toBe("una manzana");
  });

  it("un lote no pide cuartos ni baños; una oficina no pide cuartos", () => {
    expect(medidasDe("lote")).toEqual(["m2_terreno"]);
    expect(medidasDe("oficina")).not.toContain("habitaciones");
    expect(medidasDe("apartamento")).not.toContain("m2_terreno");
    expect(medidasDe(null)).toHaveLength(4);
  });

  it("al editar se ve también lo que ya tenía guardado, aunque su tipo no lo lleve", () => {
    expect(medidasALaVista("lote", { habitaciones: 3, banos: null })).toEqual(["m2_terreno", "habitaciones"]);
    expect(medidasALaVista("lote", {})).toEqual(["m2_terreno"]);
  });

  it("la ficha de un lote no se queda con cuartos", () => {
    expect(sinSobrantes({ tipo: "lote", habitaciones: 3, banos: 2, m2_terreno: 500 })).toEqual({ tipo: "lote", habitaciones: null, banos: null, m2_terreno: 500 });
    const casa = { tipo: "casa", habitaciones: 3 };
    expect(sinSobrantes(casa)).toBe(casa);
  });
});

describe("comodidades", () => {
  it("junta las tocadas y las escritas sin repetir (con o sin tildes)", () => {
    expect(juntarComodidades(["piscina", "jardín"], "Jardin, 4 parqueos\n\npiscina")).toEqual(["piscina", "jardín", "4 parqueos"]);
  });

  it("reparte las guardadas entre las de tocar y las demás", () => {
    expect(repartirComodidades("casa", ["Piscina", "4 parqueos", "jardín"])).toEqual({ tocadas: ["piscina", "jardín"], otras: ["4 parqueos"] });
    expect(comodidadesDe("lote")).not.toContain("piscina");
  });
});

describe("casa nueva", () => {
  const minimo = { operacion: "venta", tipo: "casa", zona: "escazu", precio: "450 mil", moneda: "USD" };
  const leer = (datos: Record<string, string | string[]>) => leerCasaNueva(escrito(datos), { codigo: "P-015" });

  it("con venta, tipo, zona y precio queda en oferta; el título, el código y el lugar se ponen solos", () => {
    const r = leer(minimo);
    expect(r).toMatchObject({
      ok: true,
      faltan: [],
      duda: null,
      valor: { codigo: "P-015", titulo: "Casa en Escazú", estado: "activa", precio: 450000, zona: "Escazú", canton: "Escazú", provincia: "San José", distrito: null },
    });
  });

  it("con menos se guarda pausada y dice qué le falta", () => {
    const r = leer({ operacion: "alquiler", tipo: "apartamento", zona: "", precio: "", moneda: "USD" });
    expect(r).toMatchObject({ ok: true, faltan: ["zona", "precio"], valor: { estado: "inactiva", titulo: "Apartamento" } });
    expect(r.ok && enPalabras(r.faltan)).toBe("la zona y el precio");
    // El estado que eligió la persona se respeta.
    expect(leer({ ...minimo, precio: "", estado: "reservada" })).toMatchObject({ ok: true, valor: { estado: "reservada" } });
  });

  it("el motivo dice en qué campo está el problema, el primero que se ve", () => {
    expect(leer({ ...minimo, operacion: "" })).toEqual({ ok: false, motivo: "Elige si es venta o alquiler.", campo: "operacion" });
    expect(leerCasaNueva({ zona: "Escazú" }, { codigo: "P-1" })).toMatchObject({ ok: false, campo: "operacion" });
    expect(leer({ ...minimo, tipo: "" })).toMatchObject({ ok: false, campo: "tipo" });
    expect(leer({ ...minimo, precio: "450" })).toMatchObject({ ok: false, campo: "precio", motivo: expect.stringContaining("«450» es muy poco para una venta") });
    expect(leer({ ...minimo, habitaciones: "tres" })).toMatchObject({ ok: false, campo: "habitaciones" });
    expect(leer({ ...minimo, banos: "2,3", url_e24: "https://otro.com" })).toMatchObject({ ok: false, campo: "banos" });
    expect(leer({ ...minimo, codigo: "a" })).toMatchObject({ ok: false, campo: "codigo" });
    expect(leer({ ...minimo, url_e24: "https://otro.com" })).toMatchObject({ ok: false, campo: "url_e24" });
  });

  it("una cifra rara se entiende y además se pregunta", () => {
    expect(leer({ ...minimo, precio: "2.800" })).toMatchObject({ ok: true, valor: { precio: 2800 }, duda: expect.stringContaining("¿Seguro?") });
    expect(leer({ ...minimo, operacion: "alquiler", precio: "2.800" })).toMatchObject({ ok: true, duda: null });
  });

  it("reconoce la que ya tiene: por el enlace o porque es igual en lo esencial", () => {
    const tuyas = [
      { id: "a", codigo: "P-001", titulo: "Casa de piedra", operacion: "venta", tipo: "casa", zona: "Escazú", precio: 450000, moneda: "USD", url_e24: "https://www.encuentra24.com/costa-rica-es/casa/123?ref=1" },
      { id: "b", codigo: "P-002", titulo: "Lote", operacion: "venta", tipo: "lote", zona: null, precio: null, moneda: "USD", url_e24: null },
    ];
    expect(casaRepetida({ url_e24: "https://encuentra24.com/costa-rica-es/casa/123/" }, tuyas)).toMatchObject({ casa: { id: "a" }, por: "enlace" });
    expect(casaRepetida({ operacion: "venta", tipo: "casa", zona: "escazu", precio: 450000, moneda: "USD" }, tuyas)).toMatchObject({ casa: { id: "a" }, por: "datos" });
    expect(casaRepetida({ operacion: "venta", tipo: "casa", zona: "Escazú", precio: 450000, moneda: "CRC" }, tuyas)).toBeNull();
    // Dos sin precio no son la misma por eso.
    expect(casaRepetida({ operacion: "venta", tipo: "lote", precio: null, moneda: "USD" }, tuyas)).toBeNull();
  });

  it("un lote no se guarda con cuartos, aunque hayan quedado escritos", () => {
    expect(leer({ ...minimo, tipo: "lote", habitaciones: "3", banos: "2", m2_construccion: "200", m2_terreno: "800 m2" })).toMatchObject({
      ok: true,
      valor: { titulo: "Lote en Escazú", habitaciones: null, banos: null, m2_construccion: null, m2_terreno: 800 },
    });
  });

  it("una zona que no está en la lista se guarda como se escribió, con su cantón si se dijo", () => {
    expect(leer({ ...minimo, zona: "Tamarindo", canton: "Santa Cruz", provincia: "Guanacaste" })).toMatchObject({ ok: true, valor: { zona: "Tamarindo", canton: "Santa Cruz", provincia: "Guanacaste" } });
    expect(leer({ ...minimo, zona: "Tamarindo" })).toMatchObject({ ok: true, valor: { zona: "Tamarindo", canton: null } });
  });

  it("el enlace se completa con https", () => {
    expect(leer({ ...minimo, url_e24: "www.encuentra24.com/costa-rica-es/1" })).toMatchObject({ ok: true, valor: { url_e24: "https://www.encuentra24.com/costa-rica-es/1" } });
  });

  it("la ficha de la conversación pasa por las mismas reglas que el formulario", () => {
    const ficha = { ...FICHA_VACIA, tipo: "casa" as const, operacion: "venta" as const, zona: "Lindora", precio: 1250000.5, moneda: "USD" as const, banos: 4.5, amenidades: ["piscina", "vista"] };
    expect(leerCasaNueva(escritoDeLaFicha(ficha), { codigo: "P-002" })).toMatchObject({
      ok: true,
      valor: { titulo: "Casa en Lindora", precio: 1250000.5, banos: 4.5, amenidades: ["piscina", "vista"], estado: "activa", canton: "Santa Ana", distrito: "Pozos" },
    });
  });

  it("una propiedad de tipo «otro» no se titula «Otro en Escazú»", () => {
    expect(tituloPorDefecto({ ...FICHA_VACIA, tipo: "otro", zona: "Escazú" })).toBe("Propiedad en Escazú");
  });
});

describe("editar un bloque de una casa guardada", () => {
  const leer = (bloque: Parameters<typeof leerBloque>[0], datos: Record<string, string | string[]>, casa = guardada, seguro = false) => leerBloque(bloque, escrito(datos), casa, seguro);

  it("sin cambios no hay nada que guardar", () => {
    const igual = Object.fromEntries((["habitaciones", "banos", "m2_construccion", "m2_terreno"] as const).map((k) => [k, textoDelCampo(k, guardada)]));
    expect(igual).toEqual({ habitaciones: "3", banos: "2,5", m2_construccion: "320", m2_terreno: "1.100" });
    expect(leer("medidas", igual)).toEqual({ ok: true, cambios: {}, nota: null });
    expect(leer("descripcion", { titulo: guardada.titulo!, descripcion: guardada.descripcion!, comodidad: ["piscina"], amenidades: "4 parqueos" })).toMatchObject({ cambios: {} });
  });

  it("solo cambia las columnas tocadas de ese bloque", () => {
    expect(leer("medidas", { habitaciones: "4", banos: "2,5" })).toEqual({ ok: true, cambios: { habitaciones: 4 }, nota: null });
    // Un campo de otro bloque que venga en el mismo formulario no se guarda.
    expect(leer("medidas", { habitaciones: "4", precio: "1" })).toMatchObject({ cambios: { habitaciones: 4 } });
  });

  it("un dato viejo que hoy no pasaría las reglas no estorba si nadie lo tocó", () => {
    const vieja = { ...guardada, precio: 1, codigo: "UN-CODIGO-MUY-LARGO-DE-ANTES" };
    expect(leer("precio", { zona: "Lindora", precio: "1", moneda: "USD" }, vieja)).toMatchObject({ ok: true, cambios: { zona: "Lindora" } });
    expect(leer("otros", { codigo: vieja.codigo, estado: "reservada" }, vieja)).toEqual({ ok: true, cambios: { estado: "reservada" }, nota: null });
    expect(leer("precio", { precio: "2", moneda: "USD" }, vieja)).toMatchObject({ ok: false, campo: "precio" });
  });

  it("al cambiar la zona, el cantón y la provincia la siguen", () => {
    expect(leer("precio", { zona: "Lindora" })).toMatchObject({ ok: true, cambios: { zona: "Lindora", canton: "Santa Ana", distrito: "Pozos", provincia: "San José" } });
    // De una zona desconocida no se sabe el cantón: el de antes sería falso.
    expect(leer("precio", { zona: "Tamarindo" })).toMatchObject({ ok: true, cambios: { zona: "Tamarindo", canton: null, distrito: null, provincia: null } });
    // Si se escribieron, se respetan.
    expect(leer("precio", { zona: "Tamarindo", canton: "Santa Cruz", distrito: "Tamarindo", provincia: "Guanacaste" })).toMatchObject({ cambios: { canton: "Santa Cruz", provincia: "Guanacaste" } });
  });

  it("el título que se puso solo sigue a la zona y al tipo; el escrito a mano no se toca", () => {
    const sola = { ...guardada, titulo: "Casa en Escazú" };
    expect(leer("precio", { zona: "Lindora" }, sola)).toMatchObject({ cambios: { titulo: "Casa en Lindora" }, nota: "El título ahora dice «Casa en Lindora»." });
    const r = leer("precio", { zona: "Lindora" });
    expect(r.ok && "titulo" in r.cambios).toBe(false);
  });

  it("al pasar a lote quita lo que un lote no lleva, lo dice y se puede deshacer", () => {
    const r = leer("tipo", { operacion: "venta", tipo: "lote" });
    expect(r).toMatchObject({ ok: true, cambios: { tipo: "lote", habitaciones: null, banos: null, m2_construccion: null }, nota: "Quité los cuartos, los baños y la construcción: un lote no los lleva." });
    if (!r.ok) return;
    const { bloque, vuelta, ...campos } = deshacerBloque("tipo", r.cambios, guardada);
    expect({ bloque, vuelta }).toEqual({ bloque: "tipo", vuelta: "si" });
    expect(campos).toEqual({ tipo: "casa", habitaciones: "3", banos: "2,5", m2_construccion: "320" });
    // Al deshacer vuelve todo, también las medidas, que son de otro bloque.
    expect(leerVuelta(escrito(campos), { ...guardada, ...r.cambios })).toEqual({ ok: true, cambios: { tipo: "casa", habitaciones: 3, banos: 2.5, m2_construccion: 320 }, nota: null });
  });

  it("deshacer no pregunta ni cambia nada de rebote", () => {
    // Volver a $45.000 desde $450.000 es lo que se pidió: no se discute.
    expect(leerVuelta(escrito({ precio: "45.000", moneda: "USD" }), guardada)).toEqual({ ok: true, cambios: { precio: 45000 }, nota: null });
    // El distrito que tenía vuelve tal cual, y una comodidad borrada también.
    expect(leerVuelta(escrito({ zona: "Escazú", canton: "Escazú", distrito: "San Antonio", provincia: "San José", amenidades: "piscina\n4 parqueos" }), { ...guardada, zona: "Lindora", canton: "Santa Ana", distrito: "Pozos", amenidades: [] })).toEqual({
      ok: true,
      cambios: { zona: "Escazú", canton: "Escazú", distrito: "San Antonio", amenidades: ["piscina", "4 parqueos"] },
      nota: null,
    });
    expect(leerVuelta(escrito({ zona: "" }), guardada)).toMatchObject({ cambios: { zona: null } });
  });

  it("el aviso dice el dato que cambió", () => {
    expect(avisoDeCambios({ precio: 430000 }, guardada, null)).toBe("Precio: $430.000.");
    expect(avisoDeCambios({ precio: 2800 }, { ...guardada, operacion: "alquiler" }, null)).toBe("Renta: $2.800 al mes.");
    expect(avisoDeCambios({ precio: null }, guardada, null)).toBe("Quedó sin precio.");
    expect(avisoDeCambios({ zona: "Lindora", canton: "Santa Ana", titulo: "Casa en Lindora" }, guardada, "El título ahora dice «Casa en Lindora».")).toBe("Zona: Lindora. El título ahora dice «Casa en Lindora».");
    expect(avisoDeCambios({ estado: "reservada" }, guardada, null)).toBe("Quedó como reservada.");
    expect(avisoDeCambios({ habitaciones: 4, banos: 3 }, guardada, null)).toBe("Guardado.");
  });

  it("pregunta antes de lo que casi siempre es un error", () => {
    expect(leer("precio", { precio: "45.000", moneda: "USD" })).toMatchObject({ ok: false, campo: "precio", seguir: "Sí, es el precio" });
    expect(leer("precio", { precio: "45.000", moneda: "USD" }, guardada, true)).toEqual({ ok: true, cambios: { precio: 45000 }, nota: null });
    // Solo cambió la moneda: $450.000 pasa a ₡450.000, que no es un precio de venta.
    expect(leer("precio", { precio: "450.000", moneda: "CRC" })).toMatchObject({ ok: false, campo: "precio" });
    expect(leer("tipo", { operacion: "alquiler", tipo: "casa" })).toMatchObject({ ok: false, campo: "operacion", motivo: "El precio quedaría en $450.000 al mes: cámbialo después." });
    expect(leer("precio", { precio: "", moneda: "USD" })).toMatchObject({ ok: false, campo: "precio", seguir: "Dejarla sin precio" });
  });

  it("volver a ofrecer una casa a la que le falta algo se pregunta", () => {
    const pausada = { ...guardada, estado: "inactiva", precio: null };
    expect(leer("otros", { estado: "activa" }, pausada)).toMatchObject({ ok: false, campo: "estado", motivo: "Le falta el precio: a los clientes se les dice que lo confirmas tú.", seguir: "Ofrecerla así" });
    expect(leer("otros", { estado: "activa" }, { ...guardada, estado: "inactiva" })).toEqual({ ok: true, cambios: { estado: "activa" }, nota: null });
  });

  it("el título vacío vuelve al que se pone solo", () => {
    expect(leer("descripcion", { titulo: "" })).toMatchObject({ ok: true, cambios: { titulo: "Casa en Escazú" } });
  });

  it("quitar todas las comodidades se guarda", () => {
    expect(leer("descripcion", { amenidades: "" })).toMatchObject({ ok: true, cambios: { amenidades: [] } });
  });
});

describe("la ficha que se va llenando", () => {
  it("toma los datos que ya sirven y deja aparte, tal cual, los que todavía no", () => {
    expect(leerSuelto(escrito({ operacion: "venta", tipo: "casa", zona: "lindora", precio: "450", moneda: "USD", banos: "2,3", habitaciones: "3", comodidad: "piscina", amenidades: "" }))).toMatchObject({
      casa: { operacion: "venta", tipo: "casa", zona: "Lindora", canton: "Santa Ana", precio: null, moneda: "USD", habitaciones: 3, banos: null, amenidades: ["piscina"], descripcion: null },
      sueltos: { precio: "450", banos: "2,3" },
    });
    expect(leerSuelto({})).toMatchObject({ casa: { operacion: null, tipo: null, amenidades: [] }, sueltos: {} });
    // Un precio de renta sin decir todavía si es venta o alquiler sirve.
    expect(leerSuelto({ precio: "2.800", moneda: "USD" }).casa.precio).toBe(2800);
  });

  it("lo que leyó se vuelve a leer igual (así se repone lo guardado en el navegador)", () => {
    expect(leerSuelto(escritoDeLaFicha(guardada)).casa).toMatchObject({ precio: 450000, banos: 2.5, amenidades: ["piscina", "4 parqueos"], distrito: "San Antonio", estado: "activa" });
  });

  it("cuenta los datos según el tipo: 9 en una casa, 6 en un lote", () => {
    expect(progresoDe({})).toEqual({ van: 0, total: 9 });
    expect(progresoDe({ operacion: "venta", tipo: "casa", zona: "Escazú", precio: 450000, habitaciones: 3 })).toEqual({ van: 5, total: 9 });
    expect(progresoDe({ tipo: "lote", operacion: "venta", m2_terreno: 800 })).toEqual({ van: 3, total: 6 });
    expect(progresoDe(guardada)).toEqual({ van: 9, total: 9 });
  });

  it("cada dato con sus palabras: «al mes», 4½ y el lugar sin repetir nombres", () => {
    const datos = Object.fromEntries(datosDeLaCasa({ ...guardada, operacion: "alquiler", precio: 2800, banos: 4.5 }).map((d) => [d.clave, d.texto]));
    expect(datos).toMatchObject({ operacion: "En alquiler", precio: "$2.800 al mes", banos: "4½", m2_terreno: "1.100 m²", zona: "Escazú, San Antonio, San José" });
    expect(lugarEnTexto({})).toBeNull();
  });

  it("un renglón por bloque, vacío si no tiene nada", () => {
    expect(resumenBloque("tipo", guardada)).toBe("Casa en venta");
    expect(resumenBloque("tipo", { operacion: "alquiler" })).toBe("En alquiler");
    expect(resumenBloque("precio", guardada)).toBe("Escazú · $450.000");
    expect(resumenBloque("medidas", guardada)).toBe("3 cuartos · 2½ baños · 320 m² de construcción · 1.100 m² de terreno");
    expect(resumenBloque("medidas", {})).toBe("");
    expect(resumenBloque("descripcion", guardada)).toBe("Casa de piedra con vista · Con descripción · 2 comodidades");
    expect(resumenBloque("otros", guardada)).toBe("P-001 · Disponible");
  });

  it("una venta no se puede poner «Alquilada», salvo que ya lo esté", () => {
    expect(estadosPara("venta").map((e) => e.valor)).toEqual(["activa", "reservada", "vendida", "inactiva"]);
    expect(estadosPara("alquiler").map((e) => e.valor)).not.toContain("vendida");
    expect(estadosPara("venta", "alquilada").map((e) => e.valor)).toContain("alquilada");
  });
});
