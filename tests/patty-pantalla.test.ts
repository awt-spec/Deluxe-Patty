import { describe, expect, it } from "vitest";
import { leerDireccion } from "../lib/crm/lista-clientes";
import { leerPedido } from "../lib/panel/agenda-vista";
import type { AvisoPanel } from "../lib/panel/atencion-reglas";
import { pideHerramienta } from "../lib/panel/herramientas-patty";
import { pideCargarCasa } from "../lib/panel/casa-patty";
import { lineaDeHoy } from "../lib/panel/patty-hoy";
import { pantallaDe } from "../lib/panel/patty-pantalla";
import { contadoresDe } from "../lib/panel/secciones";
import { pideApartarLibre } from "../lib/agenda/apartar-ia";
import { pideBloqueo } from "../lib/agenda/bloquear";

const RUTAS = [
  "/panel",
  "/panel/conversaciones",
  "/panel/conversaciones/abc",
  "/panel/revisar",
  "/panel/clientes",
  "/panel/clientes/abc",
  "/panel/clientes/nuevo",
  "/panel/propiedades",
  "/panel/propiedades/abc",
  "/panel/propiedades/abc/redes",
  "/panel/propiedades/nueva",
  "/panel/agenda",
  "/panel/agenda/visita/abc",
  "/panel/agenda/nueva",
  "/panel/agenda/bloquear",
  "/panel/agenda/horario",
  "/panel/agenda/calendario",
  "/panel/duenos",
  "/panel/redes",
  "/panel/anuncios",
  "/panel/anuncios/abc/publicar",
  "/panel/negocio",
  "/panel/cerebro",
  "/panel/probar",
  "/panel/empezar",
  "/panel/ajustes",
  "/panel/patty",
  "/panel/mas",
];

describe("qué ofrece la asistente en cada pantalla", () => {
  it("tres preguntas propias y sin repetir en cada una", () => {
    for (const r of RUTAS) {
      const { sugerencias } = pantallaDe(r);
      expect(new Set(sugerencias).size, r).toBe(3);
      for (const s of sugerencias) expect(s.length, s).toBeLessThanOrEqual(46);
    }
  });
  it("ninguna repite lo que ya está en el chat: la línea de hoy y «¿Cómo va el mes?» de las herramientas", () => {
    for (const s of RUTAS.flatMap((r) => pantallaDe(r).sugerencias)) expect(s).not.toMatch(/tengo hoy|va el mes/i);
  });
  it("cada pantalla tiene su nombre, el mismo que lee la asistente", () => {
    const nombres = RUTAS.map((r) => pantallaDe(r).nombre);
    expect(new Set(nombres).size).toBe(RUTAS.length);
    expect(nombres).not.toContain("Panel");
    expect(pantallaDe("/panel/algo-nuevo").nombre).toBe("Panel");
  });
  it("son preguntas de verdad: ninguna abre una herramienta, carga una casa ni aparta tiempo sin querer", () => {
    for (const s of RUTAS.flatMap((r) => pantallaDe(r).sugerencias)) {
      expect(pideHerramienta(s), s).toBeNull();
      expect(pideCargarCasa(s), s).toBe(false);
      expect(pideBloqueo(s) || pideApartarLibre(s), s).toBe(false);
    }
  });
  it("con una ficha abierta habla de ella; con filtros o en una lista, de la pantalla", () => {
    expect(pantallaDe("/panel/clientes/abc")).toMatchObject({ donde: "este cliente", ficha: true });
    expect(pantallaDe("/panel/conversaciones/abc?ver=1")).toMatchObject({ donde: "este chat", ficha: true });
    expect(pantallaDe("/panel/clientes?etapa=negociando")).toMatchObject({ donde: "Clientes", ficha: false });
    expect(pantallaDe("/panel/clientes/nuevo").ficha).toBe(false);
    expect(pantallaDe("/panel/patty").donde).toBe("");
  });
});

const aviso = (a: Partial<AvisoPanel> & Pick<AvisoPanel, "tipo">): AvisoPanel => ({ clave: Math.random().toString(36), urgencia: "ya", titulo: "x", href: "/panel", accion: "Ver", ...a });

describe("lo de hoy en una línea", () => {
  const avisos = [
    aviso({ tipo: "respuesta", href: "/panel/conversaciones/1" }),
    aviso({ tipo: "respuesta", href: "/panel/conversaciones/1" }),
    aviso({ tipo: "hablar", href: "/panel/conversaciones/2" }),
    aviso({ tipo: "visita_hoy", urgencia: "hoy", href: "/panel/agenda/visita/9" }),
    aviso({ tipo: "visita_sin_confirmar", urgencia: "pronto", href: "/panel/agenda/visita/10" }),
    aviso({ tipo: "seguimiento", urgencia: "hoy", href: "/panel/clientes/1" }),
    aviso({ tipo: "seguimiento", urgencia: "hoy", href: "/panel/clientes/2" }),
    aviso({ tipo: "duda", urgencia: "pronto", href: "/panel/cerebro?ver=necesita", cuantos: 4 }),
  ];

  it("dice lo mismo que los números del menú", () => {
    const linea = lineaDeHoy(avisos).map((p) => p.texto);
    expect(linea).toEqual(["2 clientes te esperan", "1 visita hoy", "2 llamadas", "4 preguntas para ti"]);
    expect(linea[0]).toBe(contadoresDe(avisos).chats!.dice);
    expect(linea[1]).toBe(contadoresDe(avisos).agenda!.dice);
  });
  it("con uno solo lleva directo a él; con varios, a su lista", () => {
    const [clientes, visita, llamadas] = lineaDeHoy(avisos);
    expect(clientes).toMatchObject({ href: "/panel/revisar", urgente: true });
    expect(visita!.href).toBe("/panel/agenda/visita/9");
    expect(llamadas!.href).toBe("/panel/clientes?ver=atencion");
    expect(lineaDeHoy([avisos[0]!])[0]).toMatchObject({ texto: "1 cliente te espera", href: "/panel/conversaciones/1" });
  });
  it("cada enlace abre la pestaña donde de verdad están", () => {
    const anotar = [1, 2].map((n) => aviso({ tipo: "visita_sin_resultado", href: `/panel/agenda/visita/${n}` }));
    const href = lineaDeHoy(anotar)[0]!.href;
    // Con solo `?vista=lista` la Agenda abre en Próximas, y las que faltan por anotar ya pasaron.
    expect(leerPedido(Object.fromEntries(new URL(href, "https://x.test").searchParams), "2026-12-23")).toMatchObject({ vista: "lista", ver: "sin_anotar" });
    const llamadas = lineaDeHoy(avisos).at(-2)!.href;
    expect(leerDireccion(new URL(llamadas, "https://x.test").searchParams).ver).toBe("atencion");
  });
  it("sin nada pendiente, vacía", () => expect(lineaDeHoy([])).toEqual([]));
});
