import { describe, expect, it } from "vitest";
import { ACCIONES, buscarEnPanel, pantallas, ultimasFichas, type Entrada } from "../lib/panel/buscador";
import { fichasGuardadas, sumarFicha } from "../lib/panel/ultimas-fichas";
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

describe("lo último que se abrió", () => {
  const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const ficha = (n: number) => `/panel/clientes/${id(n)}`;
  it("solo cuentan las fichas de alguien o de algo: la más reciente primero, sin repetir y hasta ocho", () => {
    expect(["/panel", "/panel/clientes", "/panel/clientes/nuevo", `/panel/propiedades/${id(1)}/redes`, "/panel/anuncios"].reduce(sumarFicha, [ficha(1)])).toEqual([ficha(1)]);
    expect([ficha(1), `/panel/propiedades/${id(2)}`, `/panel/agenda/visita/${id(3)}`, ficha(1)].reduce(sumarFicha, [])).toEqual([ficha(1), `/panel/agenda/visita/${id(3)}`, `/panel/propiedades/${id(2)}`]);
    const muchas = Array.from({ length: 12 }, (_, i) => ficha(i)).reduce(sumarFicha, []);
    expect(muchas).toHaveLength(8);
    expect(muchas[0]).toBe(ficha(11));
  });
  it("salen con su nombre de ahora, sin la que se está viendo ni las que ya no están", () => {
    const indice = [1, 2, 3, 4, 5, 6].map((n) => ({ ...cliente(id(n), `Cliente ${n}`), href: ficha(n) }));
    expect(ultimasFichas([ficha(2), ficha(9), ficha(1), ficha(3)], indice, ficha(2)).map((e) => e.titulo)).toEqual(["Cliente 1", "Cliente 3"]);
    expect(ultimasFichas([6, 5, 4, 3, 2, 1].map(ficha), indice, "/panel")).toHaveLength(4);
  });
  it("lo guardado en el navegador que no sea una ficha del panel no se usa", () => {
    expect(fichasGuardadas([ficha(1)])).toEqual([ficha(1)]);
    for (const malo of [null, "x", [1], ["https://otro.test"], ["/panel/clientes"], Array(30).fill(ficha(1))]) expect(fichasGuardadas(malo)).toBeNull();
  });
});
