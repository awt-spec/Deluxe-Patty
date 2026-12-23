import { describe, expect, it } from "vitest";
import { armarHilo, marcasDe, nombreDelDia, partesDeTexto, sumarAnteriores, unirHilo, type Cargado, type Marca, type Parte } from "@/app/panel/conversaciones/hilo";
import type { Chat, MensajeChat } from "@/lib/panel/chat";

const ZONA = "America/Costa_Rica";
const AHORA = new Date("2026-12-23T18:00:00Z");

let n = 0;
const msg = (cuando: string, extra: Partial<MensajeChat> = {}): MensajeChat => ({
  id: `m${++n}`,
  autor: "cliente",
  cuando,
  cuerpo: { tipo: "texto", texto: "Hola" },
  entrega: null,
  descartado: false,
  corregido: false,
  ...extra,
});
const foto = (cuando: string, extra: Partial<MensajeChat> = {}, pie: string | null = null) =>
  msg(cuando, { autor: "corredor", entrega: "entregado", cuerpo: { tipo: "foto", url: "https://ejemplo.test/foto.jpg", nombre: null, pie, visto: null }, ...extra });
const marca = (cuando: string, id = "v1"): Marca => ({ id, tipo: "visita", texto: "Visita agendada", cuando, href: "/panel/clientes/c1" });

/** Lo que se lee, para comprobar que no se pierde ni una letra. */
const leer = (partes: Parte[]): string => partes.map((p) => (p.tipo === "texto" ? p.texto : p.tipo === "enlace" ? p.href : leer(p.partes))).join("");
const enlaces = (partes: Parte[]): string[] => partes.flatMap((p) => (p.tipo === "enlace" ? [p.href] : p.tipo === "texto" ? [] : enlaces(p.partes)));

describe("el texto de una burbuja", () => {
  it("separa lo que va en negrita, cursiva y tachado, también uno dentro de otro", () => {
    expect(partesDeTexto("La *Casa moderna* cuesta ~$200.000~ _$180.000_.")).toEqual([
      { tipo: "texto", texto: "La " },
      { tipo: "negrita", partes: [{ tipo: "texto", texto: "Casa moderna" }] },
      { tipo: "texto", texto: " cuesta " },
      { tipo: "tachado", partes: [{ tipo: "texto", texto: "$200.000" }] },
      { tipo: "texto", texto: " " },
      { tipo: "cursiva", partes: [{ tipo: "texto", texto: "$180.000" }] },
      { tipo: "texto", texto: "." },
    ]);
    expect(partesDeTexto("*un _dato_ claro*")).toEqual([
      {
        tipo: "negrita",
        partes: [
          { tipo: "texto", texto: "un " },
          { tipo: "cursiva", partes: [{ tipo: "texto", texto: "dato" }] },
          { tipo: "texto", texto: " claro" },
        ],
      },
    ]);
  });

  it("deja como están los asteriscos que no son marcas", () => {
    for (const t of ["2 * 3 * 4", "a*b*c", "* una lista", "snake_case_largo", "", "*sin cerrar"]) expect(partesDeTexto(t).every((p) => p.tipo === "texto")).toBe(true);
    expect(leer(partesDeTexto("* uno\n* dos"))).toBe("* uno\n* dos");
  });

  it("abre las direcciones sin llevarse el punto ni el paréntesis de la oración", () => {
    expect(enlaces(partesDeTexto("Mírela en https://deluxe.test/share/casa-1. Me cuenta (https://deluxe.test/b), ¿sí?"))).toEqual(["https://deluxe.test/share/casa-1", "https://deluxe.test/b"]);
    expect(enlaces(partesDeTexto("https://es.wikipedia.org/wiki/Escaz%C3%BA_(cant%C3%B3n)"))).toEqual(["https://es.wikipedia.org/wiki/Escaz%C3%BA_(cant%C3%B3n)"]);
    expect(leer(partesDeTexto("Va https://deluxe.test/a."))).toBe("Va https://deluxe.test/a.");
  });

  it("en lo que manda el cliente solo se abre Encuentra24", () => {
    const texto = [
      "https://www.encuentra24.com/costa-rica-es/123",
      "https://encuentra24.com.ganaste.test/x",
      "https://encuentra24.com@ganaste.test/x",
      "http://www.encuentra24.com/x",
      "https://banco.test/entrar",
      "javascript:alert(1)",
    ].join(" ");
    expect(enlaces(partesDeTexto(texto, "anuncios"))).toEqual(["https://www.encuentra24.com/costa-rica-es/123"]);
    expect(leer(partesDeTexto(texto, "anuncios"))).toBe(texto);
  });

  it("en lo propio tampoco se abre una dirección que esconde otra", () => {
    expect(enlaces(partesDeTexto("https://deluxe.test@otra.test/x http://deluxe.test"))).toEqual([]);
  });
});

describe("los días", () => {
  it("dice Hoy y Ayer en la zona de la corredora", () => {
    expect(nombreDelDia("2026-12-23T06:00:00Z", AHORA, ZONA)).toBe("Hoy");
    // Las 11:59 p. m. del 22 en Costa Rica ya son el 23 en UTC.
    expect(nombreDelDia("2026-12-23T05:59:00Z", AHORA, ZONA)).toBe("Ayer");
    expect(nombreDelDia("2026-12-14T18:00:00Z", AHORA, ZONA)).toBe("Lunes 14 de diciembre");
  });

  it("pone el año cuando es otro", () => {
    expect(nombreDelDia("2025-12-14T18:00:00Z", AHORA, ZONA)).toBe("Domingo 14 de diciembre de 2025");
  });
});

describe("el hilo", () => {
  it("junta lo que la misma persona escribió casi a la vez", () => {
    const [dia] = armarHilo([msg("2026-12-23T15:00:00Z"), msg("2026-12-23T15:03:00Z"), msg("2026-12-23T15:20:00Z"), msg("2026-12-23T15:21:00Z", { autor: "asistente" })], [], AHORA, ZONA);
    expect(dia!.piezas.map((p) => p.tipo === "mensaje" && p.seguido)).toEqual([false, true, false, false]);
  });

  it("no junta por encima de un cambio de día ni de una respuesta que no salió", () => {
    const dias = armarHilo([msg("2026-12-23T05:59:00Z"), msg("2026-12-23T06:01:00Z")], [], AHORA, ZONA);
    expect(dias.map((d) => d.nombre)).toEqual(["Ayer", "Hoy"]);
    expect(dias[1]!.piezas[0]).toMatchObject({ seguido: false });
    const propuesta = { autor: "asistente" as const };
    const [dia] = armarHilo([msg("2026-12-23T15:00:00Z", { ...propuesta, descartado: true }), msg("2026-12-23T15:01:00Z", propuesta)], [], AHORA, ZONA);
    expect(dia!.piezas.map((p) => p.tipo === "mensaje" && p.seguido)).toEqual([false, false]);
  });

  it("varias fotos de una vez son una sola burbuja; la que no llegó va aparte", () => {
    const [dia] = armarHilo(
      [foto("2026-12-23T15:00:00Z", {}, "La cocina"), foto("2026-12-23T15:00:05Z"), foto("2026-12-23T15:00:10Z"), foto("2026-12-23T15:00:12Z", { entrega: "fallido" }), foto("2026-12-23T15:00:14Z")],
      [],
      AHORA,
      ZONA,
    );
    expect(dia!.piezas.map((p) => (p.tipo === "fotos" ? p.mensajes.length : p.tipo))).toEqual([3, "mensaje", "mensaje"]);
  });

  it("una foto con su propio pie empieza otra burbuja", () => {
    const [dia] = armarHilo([foto("2026-12-23T15:00:00Z", {}, "La cocina"), foto("2026-12-23T15:00:05Z", {}, "El patio"), foto("2026-12-23T15:00:06Z")], [], AHORA, ZONA);
    expect(dia!.piezas.map((p) => (p.tipo === "fotos" ? p.mensajes.length : p.tipo))).toEqual(["mensaje", 2]);
  });

  it("pone lo que pasó en su lugar y deja para después lo que es de antes de lo que se ve", () => {
    const [dia] = armarHilo([msg("2026-12-23T15:00:00Z"), msg("2026-12-23T15:02:00Z")], [marca("2026-12-23T15:00:00Z"), marca("2026-12-20T15:00:00Z", "vieja")], AHORA, ZONA);
    expect(dia!.piezas.map((p) => (p.tipo === "marca" ? p.marca.id : p.tipo))).toEqual(["mensaje", "v1", "mensaje"]);
    // La marca parte la conversación: lo de abajo vuelve a decir de quién es.
    expect(dia!.piezas[2]).toMatchObject({ seguido: false });
  });

  it("sin mensajes no hay nada", () => {
    expect(armarHilo([], [marca("2026-12-23T15:00:00Z")], AHORA, ZONA)).toEqual([]);
  });
});

describe("lo que pasó en medio", () => {
  const chat = {
    cliente: { id: "c1" },
    proximaVisita: { id: "cita1", inicio: "2026-12-24T16:00:00Z" },
    historia: [
      { id: "h1", tipo: "visita", texto: "Visita agendada a Casa moderna para el jueves 24 de diciembre, 10:00 a. m.", autor: "asistente", cuando: "2026-12-22T15:00:00Z" },
      { id: "h2", tipo: "visita", texto: "Fue a ver la casa Casa vieja", autor: "corredor", cuando: "2026-12-10T15:00:00Z" },
      { id: "h3", tipo: "oferta", texto: "Oferta de $180.000,00", autor: "corredor", cuando: "2026-12-11T15:00:00Z" },
      { id: "h4", tipo: "nota", texto: "Le gusta la vista", autor: "corredor", cuando: "2026-12-12T15:00:00Z" },
      { id: "h5", tipo: "mensaje", texto: "Le propuse Casa moderna (DP-1)", autor: "corredor", cuando: "2026-12-12T15:00:00Z" },
    ],
  } as unknown as Chat;

  it("solo visitas, ofertas, etapas y cierres; la visita que viene se abre", () => {
    expect(marcasDe(chat, ZONA).map((m) => [m.id, m.href])).toEqual([
      ["h1", "/panel/agenda/visita/cita1"],
      ["h2", "/panel/clientes/c1"],
      ["h3", "/panel/clientes/c1"],
    ]);
  });

  it("los montos que se guardaron con centavos salen sin ellos", () => {
    const historia: Chat["historia"] = [{ id: "h1", tipo: "oferta", texto: "Oferta de $1.100.000,00 por Casa en Escazú", autor: "corredor", cuando: "2026-12-20T15:00:00Z" }];
    const [oferta] = marcasDe({ historia, proximaVisita: null, cliente: { id: "c1" } as Chat["cliente"] }, ZONA);
    expect(oferta?.texto).toBe("Oferta de $1.100.000 por Casa en Escazú");
  });
});

describe("lo que ya se trajo y lo que llega", () => {
  const a = msg("2026-12-20T10:00:00Z", { id: "a" });
  const b = msg("2026-12-21T10:00:00Z", { id: "b" });
  const c = msg("2026-12-22T10:00:00Z", { id: "c" });
  const d = msg("2026-12-23T10:00:00Z", { id: "d" });
  const ids = (x: Cargado) => x.mensajes.map((m) => m.id).join("");

  it("se queda con lo viejo, manda lo que llega y sigue desde donde iba", () => {
    const llega = { mensajes: [{ ...b, corregido: true }, c, d], hayMas: true, antes: "b" };
    const r = unirHilo({ mensajes: [a, b, c], hayMas: false, antes: null }, llega);
    expect(ids(r)).toBe("abcd");
    expect(r.mensajes[1]!.corregido).toBe(true);
    expect(r).toMatchObject({ hayMas: false, antes: null });
  });

  it("si en medio pudo quedar algo sin ver, empieza de nuevo", () => {
    expect(ids(unirHilo({ mensajes: [a], hayMas: false, antes: null }, { mensajes: [c, d], hayMas: true, antes: "c" }))).toBe("cd");
  });

  it("si llega el chat entero, eso es lo que hay", () => {
    expect(ids(unirHilo({ mensajes: [a, b], hayMas: false, antes: null }, { mensajes: [b, c], hayMas: false, antes: null }))).toBe("bc");
  });

  it("una tanda de anteriores va arriba y no repite", () => {
    const r = sumarAnteriores({ mensajes: [b, c], hayMas: true, antes: "b" }, { mensajes: [a, b], hayMas: false, antes: null });
    expect(ids(r)).toBe("abc");
    expect(r).toMatchObject({ hayMas: false, antes: null });
  });
});
