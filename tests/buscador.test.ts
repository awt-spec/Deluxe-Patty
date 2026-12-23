import { describe, expect, it } from "vitest";
import { ACCIONES, buscarEnPanel, pantallas, type Entrada } from "../lib/panel/buscador";
import { coincide, comparar, compacto, marcasDelEje, miles, paraBuscar } from "../lib/panel/formato-panel";
import { pantallaDe } from "../lib/panel/patty-pantalla";

const cliente = (id: string, titulo: string, extra = ""): Entrada => ({
  tipo: "cliente",
  id,
  titulo,
  href: `/panel/clientes/${id}`,
  texto: paraBuscar(`${titulo} ${extra}`),
});
const casa = (id: string, titulo: string, extra = ""): Entrada => ({ tipo: "casa", id, titulo, href: `/panel/propiedades/${id}`, texto: paraBuscar(`${titulo} ${extra}`) });

describe("coincide", () => {
  const texto = paraBuscar("Laura Méndez +50688000004 +506 8800 0004 Compra · casa · Escazú");
  it("no le importan tildes, mayúsculas ni el orden", () => {
    expect(coincide(texto, "MENDEZ laura")).toBe(true);
    expect(coincide(texto, "escazu casa")).toBe(true);
    expect(coincide(texto, "laura rojas")).toBe(false);
  });
  it("encuentra un teléfono escrito de cualquier forma", () => {
    for (const q of ["88000004", "8800 0004", "8800-0004", "+506 8800 0004", "(506) 8800-0004"]) expect(coincide(texto, q), q).toBe(true);
    expect(coincide(texto, "8800 0005")).toBe(false);
  });
  it("vacío o espacios: todo", () => expect(coincide(texto, "   ")).toBe(true));
});

describe("buscarEnPanel", () => {
  const entradas = [cliente("1", "Mariana Laurent"), cliente("2", "Laura Méndez", "+50688000004"), casa("3", "Casa Laurel en Santa Ana"), ...ACCIONES, ...pantallas("Patty")];

  it("primero lo que empieza igual, y agrupado por tipo", () => {
    const g = buscarEnPanel(entradas, "lau");
    expect(g.map((x) => x.tipo)).toEqual(["cliente", "casa"]);
    expect(g[0]!.entradas.map((e) => e.titulo)).toEqual(["Laura Méndez", "Mariana Laurent"]);
  });
  it("las pantallas se encuentran por como las llama la gente", () => {
    const primera = (q: string) => buscarEnPanel(entradas, q)[0]?.entradas[0]?.href;
    expect(primera("comisiones")).toBe("/panel/negocio");
    expect(primera("vacaciones")).toBe("/panel/agenda/bloquear");
    expect(primera("cerebro")).toBe("/panel/cerebro");
    expect(primera("instagram")).toBe("/panel/redes");
    expect(primera("nuevo cliente")).toBe("/panel/clientes/nuevo");
  });
  it("cada pantalla se llama igual que al abrirla", () => {
    // Las pestañas de una pantalla y el chat con la asistente llevan su propio nombre.
    const conNombre = pantallas("Patty").filter((e) => !e.href.includes("?") && e.href !== "/panel/patty");
    for (const e of conNombre) expect(e.titulo, e.href).toBe(pantallaDe(e.href).nombre);
  });
  it("y también se encuentra por el nombre que tenía antes", () => {
    const primera = (q: string) => buscarEnPanel(entradas, q)[0]?.entradas[0]?.href;
    expect(primera("horario")).toBe("/panel/agenda/horario");
    expect(primera("horario de visitas")).toBe("/panel/agenda/horario");
    expect(primera("probar la asistente")).toBe("/panel/probar");
    expect(primera("probar")).toBe("/panel/probar");
    expect(primera("lo que te espera")).toBe("/panel/revisar");
    expect(primera("agenda en tu telefono")).toBe("/panel/agenda/calendario");
    expect(primera("extension")).toBe("/panel/duenos/extension");
    expect(primera("como va el negocio")).toBe("/panel/negocio");
    expect(primera("contestar sola")).toBe("/panel/empezar/sola");
  });
  it("una zona trae primero a los clientes y las casas propias, no a los dueños que la llevan en el título", () => {
    const e = (tipo: Entrada["tipo"], id: string, titulo: string, texto: string): Entrada => ({ tipo, id, titulo, href: `/panel/${id}`, texto: paraBuscar(`${titulo} ${texto}`) });
    const todo = [e("dueno", "d", "Vendo casa en Escazú, trato directo", "Rebeca"), e("casa", "h", "Villa con vista", "Escazú"), e("cliente", "c", "Laura Méndez", "Escazú, Santa Ana")];
    expect(buscarEnPanel(todo, "escazu").map((g) => g.tipo)).toEqual(["cliente", "casa", "dueno"]);
    expect(buscarEnPanel(todo, "rebeca").map((g) => g.tipo)).toEqual(["dueno"]);
  });
  it("corta cada grupo y dice cuántas hay", () => {
    const muchas = Array.from({ length: 30 }, (_, i) => cliente(String(i), `Ana ${i}`));
    const [g] = buscarEnPanel(muchas, "ana");
    expect(g!.entradas).toHaveLength(6);
    expect(g!.total).toBe(30);
    expect(g!.entradas[0]!.titulo).toBe("Ana 0");
  });
  it("sin nada escrito no busca", () => expect(buscarEnPanel(entradas, " ")).toEqual([]));
  it("todas las direcciones son del panel y no se repiten", () => {
    const rutas = [...ACCIONES, ...pantallas("Patty")].map((e) => e.href);
    expect(rutas.every((r) => r === "/panel" || r.startsWith("/panel/"))).toBe(true);
    expect(new Set(rutas).size).toBe(rutas.length);
  });
});

describe("tablas y gráficos", () => {
  it("ordena con los vacíos al final en los dos sentidos", () => {
    const v = [3, null, 1, undefined, 2];
    expect([...v].sort((a, b) => comparar(a, b, "asc"))).toEqual([1, 2, 3, null, undefined]);
    expect([...v].sort((a, b) => comparar(a, b, "desc")).slice(0, 3)).toEqual([3, 2, 1]);
    expect(["Óscar", "ana", "Zoe", "Ñandú"].sort((a, b) => comparar(a, b, "asc"))).toEqual(["ana", "Ñandú", "Óscar", "Zoe"]);
    expect(["Casa 10", "Casa 2"].sort((a, b) => comparar(a, b, "asc"))).toEqual(["Casa 2", "Casa 10"]);
  });
  it("miles con punto y decimales con coma", () => {
    expect(miles(1180000)).toBe("1.180.000");
    expect(miles(4.5, 1)).toBe("4,5");
    expect(miles(-1200)).toBe("-1.200");
    expect(miles(-0.2)).toBe("0");
    expect(miles(999.6)).toBe("1.000");
  });
  it("marcas cortas del eje", () => {
    expect([0, 950, 1500, 20000, 1200000, 2000000].map(compacto)).toEqual(["0", "950", "1,5 mil", "20 mil", "1,2 M", "2 M"]);
  });
  it("el eje empieza en cero, cubre el máximo y no parte personas a la mitad", () => {
    for (const max of [1, 2, 3, 4, 7, 11, 42350, 980000, 1250000]) {
      const m = marcasDelEje(max);
      expect(m[0]).toBe(0);
      expect(m[m.length - 1]!).toBeGreaterThanOrEqual(max);
      expect(m.length).toBeLessThanOrEqual(6);
      if (max < 10) expect(m.every(Number.isInteger), String(max)).toBe(true);
    }
    expect(marcasDelEje(0)).toEqual([0, 1]);
  });
});
