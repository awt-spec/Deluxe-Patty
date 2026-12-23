import { describe, expect, it } from "vitest";
import { listaDe, volverA } from "@/lib/panel/salidas";
import { destinoDeVolver } from "@/lib/panel/secciones";

// A dónde se ofrece volver cuando algo del panel no existe o no abrió.

describe("la lista de donde salió lo que no se encontró", () => {
  it.each([
    ["/panel/clientes/00000000-0000-4000-8000-0000000000ff", { href: "/panel/clientes", texto: "Clientes" }],
    ["/panel/propiedades/x/redes/subir", { href: "/panel/propiedades", texto: "Mis casas" }],
    ["/panel/agenda/visita/x", { href: "/panel/agenda", texto: "Agenda" }],
    ["/panel/conversaciones/x?aviso=1", { href: "/panel/conversaciones", texto: "Chats" }],
    ["/panel/anuncios/x/publicar", { href: "/panel/anuncios", texto: "Anuncios" }],
    ["/panel/no-existe", { href: "/panel", texto: "Inicio" }],
    ["/panel", { href: "/panel", texto: "Inicio" }],
  ])("%s", (ruta, destino) => {
    expect(listaDe(ruta)).toEqual(destino);
  });

  it("si se sabe de dónde venía, gana eso, con sus filtros", () => {
    const pila = ["/panel", "/panel/clientes?tipo=alquiler", "/panel/clientes/x"];
    expect(destinoDeVolver(pila, listaDe("/panel/clientes/x"))).toEqual({ href: "/panel/clientes?tipo=alquiler", texto: "Clientes" });
    expect(destinoDeVolver(["/panel/revisar", "/panel/clientes/x"], listaDe("/panel/clientes/x"))).toEqual({ href: "/panel/revisar", texto: "Revisar" });
    expect(destinoDeVolver(["/panel/clientes/llamadas", "/panel/clientes/x"], listaDe("/panel/clientes/x"))).toEqual({ href: "/panel/clientes/llamadas", texto: "Las llamadas" });
    expect(destinoDeVolver(["/panel/anuncios/a", "/panel/clientes/x"], listaDe("/panel/clientes/x"))).toEqual({ href: "/panel/anuncios/a", texto: "El anuncio" });
  });
});

describe("volverA", () => {
  it.each([
    ["Clientes", "Volver a Clientes"],
    ["La casa", "Volver a la casa"],
    ["El chat", "Volver al chat"],
    ["El anuncio", "Volver al anuncio"],
    ["Las llamadas", "Volver a las llamadas"],
    ["Inicio", "Volver a Inicio"],
  ])("%s", (nombre, dice) => {
    expect(volverA(nombre)).toBe(dice);
  });
});
