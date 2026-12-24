import { describe, expect, it } from "vitest";
import type { AvisoPanel, TipoAviso, Urgencia } from "../lib/panel/atencion-reglas";
import { antesDeEsta, contadoresDe, destinoDeVolver, nombreParaVolver, pasosHasta, seccionDe, sumarAlRastro, ultimaVista } from "../lib/panel/secciones";

describe("a qué sección pertenece cada pantalla", () => {
  it("siempre hay una marcada, también en las de adentro", () => {
    const casos: [string, string | null][] = [
      ["/panel", "inicio"],
      ["/panel/", "inicio"],
      ["/panel?aviso=x", "inicio"],
      ["/panel/conversaciones/abc", "chats"],
      ["/panel/revisar", "chats"],
      ["/panel/agenda/visita/1?avisar=1", "agenda"],
      ["/panel/clientes/nuevo", "clientes"],
      ["/panel/propiedades/1", "casas"],
      ["/panel/propiedades/1/fotos", "casas"],
      // El material de una casa para Instagram y Facebook: sus migas dicen «Redes sociales › Casa…».
      ["/panel/propiedades/1/redes?ver=video", "redes"],
      ["/panel/propiedades/1/redes/subir", "redes"],
      ["/panel/redes", "redes"],
      ["/panel/anuncios/1/publicar", "anuncios"],
      ["/panel/probar", "cerebro"],
      ["/panel/empezar/sola", "cerebro"],
      ["/panel/ajustes#google", "ajustes"],
      ["/panel/patty", null],
      ["/panel/mas", null],
      ["/panel/clientesotros", null],
    ];
    expect(casos.map(([r]) => seccionDe(r))).toEqual(casos.map(([, s]) => s));
  });
});

describe("volver a donde se estaba", () => {
  const clientes = { href: "/panel/clientes", texto: "Clientes" };
  const pila = (...rutas: string[]) => rutas.reduce<string[]>((p, r) => sumarAlRastro(p, r), []);

  it("sin historia, al lugar de siempre", () => {
    expect(destinoDeVolver([], clientes)).toEqual(clientes);
    expect(destinoDeVolver(pila("/panel/clientes/1"), clientes)).toEqual(clientes);
  });
  it("a la lista con sus filtros", () => {
    expect(destinoDeVolver(pila("/panel", "/panel/clientes", "/panel/clientes?etapa=visita&q=ana", "/panel/clientes/1"), clientes)).toEqual({
      href: "/panel/clientes?etapa=visita&q=ana",
      texto: "Clientes",
    });
  });
  it("del cliente al chat y del chat al cliente", () => {
    const p = pila("/panel/clientes", "/panel/clientes/1", "/panel/conversaciones/9");
    expect(destinoDeVolver(p, { href: "/panel/conversaciones", texto: "Chats" })).toEqual({ href: "/panel/clientes/1", texto: "El cliente" });
    // Al regresar se deshace el camino: la ficha vuelve a la lista, no al chat.
    expect(destinoDeVolver(sumarAlRastro(p, "/panel/clientes/1"), clientes)).toEqual(clientes);
  });
  it("no vuelve a un formulario que ya se envió", () => {
    expect(destinoDeVolver(pila("/panel/agenda/nueva?cliente=1", "/panel/agenda/visita/2"), { href: "/panel/agenda", texto: "Agenda" })).toEqual({ href: "/panel/agenda", texto: "Agenda" });
    expect(nombreParaVolver("/panel/propiedades/nueva")).toBeNull();
  });
  it("al mover una visita desde la Agenda se vuelve a ese día, no al formulario", () => {
    const agenda = { href: "/panel/agenda", texto: "Agenda" };
    const dia = "/panel/agenda?vista=dia&fecha=2026-12-24";
    expect(destinoDeVolver(pila(dia, "/panel/agenda/visita/2/mover?fecha=2026-12-28", "/panel/agenda/visita/2"), agenda)).toEqual({ href: dia, texto: "Agenda" });
    // Desde la visita, igual; y en el formulario, «volver» sigue llevando a donde se estaba.
    expect(pila(dia, "/panel/agenda/visita/2", "/panel/agenda/visita/2/mover", "/panel/agenda/visita/2")).toEqual([dia, "/panel/agenda/visita/2"]);
    expect(destinoDeVolver(pila(dia, "/panel/agenda/visita/2/mover"), agenda)).toEqual({ href: dia, texto: "Agenda" });
  });
  it("de la ficha de una casa a su material para redes, y al revés", () => {
    const p = pila("/panel/redes", "/panel/propiedades/8a/redes?ver=video", "/panel/propiedades/8a");
    expect(destinoDeVolver(p, { href: "/panel/propiedades", texto: "Mis casas" })).toEqual({ href: "/panel/propiedades/8a/redes?ver=video", texto: "Las redes de la casa" });
    expect(nombreParaVolver("/panel/propiedades/8a/redes/subir")).toBe("Las redes de la casa");
    expect(nombreParaVolver("/panel/propiedades/8a")).toBe("La casa");
  });
  it.each([
    ["/panel/agenda/horario", "Mi horario"],
    ["/panel/agenda/calendario", "Mi calendario"],
    ["/panel/propiedades/comparar?casas=a,b", "La comparación"],
    ["/panel/duenos/corredores", "Corredores conocidos"],
    ["/panel/duenos/extension", "La extensión"],
    ["/panel/empezar/sola", "Contestar sola"],
    ["/panel/probar", "La prueba"],
    ["/panel/patty", "Tu asistente"],
  ])("«volver» dice a dónde lleva de verdad: %s", (ruta, nombre) => {
    expect(nombreParaVolver(ruta)).toBe(nombre);
  });
  it("la pila no crece sin fin", () => {
    let p: string[] = [];
    for (let i = 0; i < 100; i++) p = sumarAlRastro(p, `/panel/clientes/${i}`);
    expect(p).toHaveLength(30);
    expect(p.at(-1)).toBe("/panel/clientes/99");
  });
  it("las migas abren la lista como se dejó", () => {
    expect(ultimaVista(pila("/panel/propiedades?ver=alquiler", "/panel/propiedades/1"), "/panel/propiedades")).toBe("/panel/propiedades?ver=alquiler");
    expect(ultimaVista([], "/panel/propiedades")).toBe("/panel/propiedades");
  });
  it("al entrar otra vez a un detalle que ya se había visto, la lista que quedó en medio sale del historial", () => {
    const rastro = pila("/panel/duenos/corredores", "/panel/duenos", "/panel/duenos?q=casa", "/panel/duenos/corredores");
    expect(rastro).toEqual(["/panel/duenos/corredores"]);
    const P = "https://panel.test/panel/duenos";
    const antes = antesDeEsta([null, `${P}/corredores`, `${P}?q=casa`, `${P}/corredores`, `${P}?q=lote`], 3);
    expect(antes).toEqual(["/panel/duenos/corredores", "/panel/duenos?q=casa"]);
    expect(ultimaVista([...rastro, ...antes], "/panel/duenos")).toBe("/panel/duenos?q=casa");
    expect(antesDeEsta([], 0)).toEqual([]);
  });
});

describe("cuántos pasos atrás está una pantalla", () => {
  const P = "https://panel.test";
  const historial = [`${P}/panel`, `${P}/panel/clientes?orden=valor`, `${P}/panel/clientes/1`, `${P}/panel/clientes?orden=valor`, `${P}/panel/clientes/2`, `${P}/panel/clientes/2?ver=historia`];

  it("la más cercana, con los mismos filtros, aunque adentro se haya cambiado de pestaña", () => {
    expect(pasosHasta(historial, 5, `${P}/panel/clientes?orden=valor`)).toBe(-2);
    expect(pasosHasta(historial, 2, `${P}/panel/clientes?orden=valor`)).toBe(-1);
    expect(pasosHasta(historial, 5, `${P}/panel`)).toBe(-5);
  });

  it("sin pasar por ella no se retrocede: ni con otros filtros, ni en otro sitio, ni hacia adelante", () => {
    expect(pasosHasta(historial, 5, `${P}/panel/clientes`)).toBe(0);
    expect(pasosHasta(historial, 5, "https://otro.test/panel")).toBe(0);
    expect(pasosHasta(historial, 1, `${P}/panel/clientes/1`)).toBe(0);
    expect(pasosHasta(historial, 1, `${P}/panel/clientes?orden=valor`)).toBe(0);
  });

  it("lo que el navegador no deja ver se pasa por alto", () => {
    expect(pasosHasta([`${P}/panel/clientes`, null, "about:blank", `${P}/panel/clientes/1`], 3, `${P}/panel/clientes`)).toBe(-3);
    expect(pasosHasta([], -1, `${P}/panel`)).toBe(0);
  });
});

describe("los números del menú", () => {
  const a = (tipo: TipoAviso, href: string, urgencia: Urgencia = "hoy", cuantos?: number, clientes?: string[]): AvisoPanel => ({ clave: `${tipo}-${href}`, tipo, urgencia, titulo: "", href, accion: "", cuantos, clientes });
  it("cuenta clientes, no respuestas; y en la campana, lo que hay que hacer hoy", () => {
    const c = contadoresDe([
      a("respuesta", "/panel/conversaciones/1", "ya"),
      a("respuesta", "/panel/conversaciones/1", "ya"),
      a("hablar", "/panel/conversaciones/2", "ya"),
      a("sin_contestar", "/panel/conversaciones/4", "ya"),
      a("no_llego", "/panel/conversaciones/3"),
      a("visita_hoy", "/panel/agenda/visita/1", "hoy", undefined, ["c1"]),
      a("visita_sin_confirmar", "/panel/agenda/visita/2", "hoy", undefined, ["c2"]),
      a("visita_manana", "/panel/agenda/visita/3"),
      a("seguimiento", "/panel/clientes/1", "hoy", undefined, ["c1"]),
      a("duda", "/panel/cerebro", "pronto", 4),
      a("duenos", "/panel/duenos", "pronto", 1),
      a("anuncio", "/panel/anuncios/1", "pronto"),
      a("anuncio", "/panel/anuncios", "hoy", 3),
    ]);
    expect(c.chats).toEqual({ n: 3, dice: "3 clientes te esperan", urgente: true });
    expect(c.agenda).toEqual({ n: 2, dice: "2 visitas hoy" });
    expect(c.clientes?.dice).toBe("2 clientes para hoy");
    expect(c.cerebro).toEqual({ n: 4, dice: "4 preguntas para ti" });
    expect(c.duenos?.dice).toBe("1 dueño sin escribirle");
    expect(c.anuncios?.n).toBe(4);
    // La visita confirmada está en la agenda: no es algo por hacer.
    expect(c.avisos).toEqual({ n: 11, dice: "11 cosas por hacer hoy", urgente: true });
  });
  it("sin nada pendiente no hay números", () => {
    expect(contadoresDe([])).toEqual({});
  });
});
