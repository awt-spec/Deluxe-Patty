import { describe, expect, it } from "vitest";
import { resumenParaGlobo } from "../app/panel/guia";
import { esParaPatty, pideCargarCasa } from "../lib/panel/casa-patty";

describe("Patty: pedir que cargue una casa", () => {
  it.each([
    "Agrega esta casa: Escazú, en venta, 450 mil, 3 cuartos y piscina",
    "agrégala: casa en Santa Ana, alquiler, $1.800",
    "Patty, cargá un apartamento en Rohrmoser en alquiler a $1200",
    "Súbeme esta propiedad, lote de 500 m2 en Grecia",
    "Guarda la casa de Lindora: 3 cuartos, 2 baños, $380.000",
    "registra una nueva casa en Heredia",
    "Por favor agrega un lote en Atenas de 1.000 m²",
    "quiero agregar una casa en Escazú, venta, 600 mil",
    "¿Me ayudas a agregar esta casa? Es en Escazú, venta, 450 mil",
    "agrega a mis casas: casa en Curridabat en venta",
  ])("sí: %s", (texto) => expect(pideCargarCasa(texto)).toBe(true));

  it.each([
    "¿cómo agrego una casa?",
    "¿Cómo subo una casa?",
    "¿Puedes agregar una casa?",
    "dónde agrego casas",
    "agrega una visita mañana a las 10",
    "agrega un cliente que busca casa en Escazú",
    "sube las fotos de la casa",
    "sube el precio de la casa DP-01",
    "guarda esto",
    "¿Qué casa se mueve más?",
    "hazme una imagen de una casa con piscina",
    "bloquear mañana en la tarde",
  ])("no: %s", (texto) => expect(pideCargarCasa(texto)).toBe(false));
});

// Falla 4 del informe: con una casa a medias, todo lo que se escribía se iba a la ficha y Patty no contestaba nada más.
describe("Con una casa a medias, qué mensajes son para Patty", () => {
  it.each([
    "¿Qué tengo hoy?",
    "que tengo hoy",
    "¿A quién debería llamar?",
    "¿Cómo va el mes?",
    "¿Cuántas visitas tengo mañana?",
    "¿Dónde cambio mi horario?",
    "Apartar mañana en la tarde",
    "bloquear el viernes todo el día",
    "Llévame a Ajustes",
    "Busca en internet cuánto vale el metro en Lindora",
    "hazme un post de la casa de Escazú",
    "Revisa mis casas",
    "escríbele un mensaje a Laura",
    "¿Qué clientes buscan en Santa Ana?",
    "recuérdame llamar a Diego",
    "¿Cuánto llevo ganado este mes?",
    "manda un mensaje a Laura",
    "quien es Laura",
    "¿Cuál es la comisión de esta casa?",
  ])("para Patty: %s", (texto) => expect(esParaPatty(texto)).toBe(true));

  it.each([
    "3 cuartos y 2 baños",
    "es en Escazú, 450 mil dólares",
    "Venta",
    "sí",
    "no tiene parqueo",
    "después",
    "cámbiale el precio a 430 mil",
    "ponle que tiene piscina",
    "¿Qué te falta?",
    "¿Qué más necesitas?",
    "¿Cómo quedó?",
    "¿Cómo va quedando la ficha?",
    "¿Cuántas fotos le puedo poner?",
    "¿Así está bien?",
    "guárdala",
    "Dime qué te falta",
    "que tiene piscina y 3 cuartos",
    "donde estaba la bodega ahora hay un cuarto",
    "¿el precio va en dólares?",
    "Apartamento en Escazú",
    "tiene buena vista, a 5 minutos de Multiplaza y en condominio",
    "La cuota de mantenimiento es de $300 al mes",
    "Queda cerca de donde está la agencia de viajes",
    "busca comprador rápido, precio negociable",
    "",
  ])("para la casa: %s", (texto) => expect(esParaPatty(texto)).toBe(false));
});

describe("Globo de la guía con la respuesta", () => {
  it("quita el formato y los enlaces, y corta lo largo", () => {
    expect(resumenParaGlobo("## Hoy\n- Ve a [Ajustes](/panel/ajustes) y **cambia** la hora")).toBe("Hoy Ve a Ajustes y cambia la hora");
    const largo = resumenParaGlobo("palabra ".repeat(100), 50);
    expect(largo.length).toBeLessThanOrEqual(50);
    expect(largo.endsWith("…")).toBe(true);
  });
});
