import { describe, expect, it } from "vitest";
import {
  acomodar,
  armar,
  COMPUTADORA,
  DIBUJO,
  encimados,
  ESCALA_MINIMA,
  limites,
  medidaPara,
  nombreCorto,
  nombreEntero,
  paso,
  ramasDelMapa,
  TELEFONO,
  vistaInicial,
  VISTA_SIN_MEDIR,
  type Rama,
} from "@/lib/panel/cerebro-mapa";

// El mapa de lo que sabe la asistente: ramas, orden y qué se ve al abrir.

const hojas = (n: number) => Array.from({ length: n }, (_, i) => ({ texto: `Tema número ${i + 1} con su nombre`, href: `/panel/x/${i}` }));
const ramas: Rama[] = [
  { clave: "casas", nombre: "Casas", tono: "verde", hojas: hojas(8) },
  { clave: "sabe", nombre: "Lo que sabe", tono: "azul", hojas: hojas(13) },
  { clave: "dudas", nombre: "Preguntas", tono: "ambar", hojas: hojas(2) },
  { clave: "temas", nombre: "Te los pasa", tono: "gris", hojas: hojas(4) },
];
const todas = new Set(ramas.map((r) => r.clave));
const seis: Rama[] = [...ramas, { clave: "horario", nombre: "Horario", tono: "gris", hojas: hojas(7) }, { clave: "correcciones", nombre: "Correcciones", tono: "morado", hojas: hojas(5) }];

describe("En el teléfono", () => {
  const de = new Set(seis.map((r) => r.clave));

  it("se abre con todas las fuentes a la vista y sin sus elementos", () => {
    for (const [ancho, alto] of [[390, 453], [360, 349], [430, 540]] as const) {
      const m = armar(seis, "Patty", de, new Set(), new Map(), TELEFONO);
      expect(m.nodos.map((n) => n.tipo)).toEqual(["centro", ...seis.map(() => "rama")]);
      const [l, v] = [limites(m.nodos), vistaInicial(m.nodos, ancho, alto)];
      expect([l.x0 >= v.x, l.x1 <= v.x + v.w, l.y0 >= v.y, l.y1 <= v.y + v.h]).toEqual([true, true, true, true]);
      expect(encimados(m.nodos)).toBe(0);
    }
  });

  it("al abrir una salen todos sus elementos, no unos cuantos", () => {
    const m = armar(seis, "Patty", de, new Set(["sabe"]), new Map(), TELEFONO);
    expect(m.nodos.filter((n) => n.tipo === "hoja")).toHaveLength(13);
    expect(m.nodos.every((n) => !n.texto.startsWith("y "))).toBe(true);
  });

  it("al tocar una se ve entera, con sus nombres, y nada queda encima de nada", () => {
    // Con todas las fuentes y con las que tendría una cuenta que empieza.
    for (const fuentes of [seis, seis.slice(0, 5), seis.slice(0, 4), seis.slice(0, 3), seis.slice(0, 2), seis.slice(0, 1)]) {
      for (const { clave } of fuentes) {
        const m = armar(fuentes, "Patty", de, new Set([clave]), new Map(), TELEFONO);
        expect(encimados(m.nodos)).toBe(0);
        const suyos = m.nodos.filter((n) => n.rama === clave);
        const [l, v] = [limites(suyos), vistaInicial(m.nodos, 390, 453, clave)];
        expect([clave, l.x0 >= v.x, l.x1 <= v.x + v.w, l.y0 >= v.y, l.y1 <= v.y + v.h]).toEqual([clave, true, true, true, true]);
      }
    }
  });
});

describe("El nombre de cada círculo", () => {
  it("se corta en palabra entera: lo que se ve es parte de lo que se lee en voz alta", () => {
    expect(nombreCorto("Villa blanca con piscina en Lindora", 24)).toBe("Villa blanca con…");
    expect(nombreCorto("¿La casa de Curridabat acepta perros grandes?", 24)).toBe("¿La casa de Curridabat…");
    expect(nombreCorto("Gracias por contarnos, Natalia", 23)).toBe("Gracias por contarnos…");
  });

  it("si cabe queda igual, y una palabra larguísima se parte", () => {
    expect(nombreCorto("Quejas", 24)).toBe("Quejas");
    expect(nombreCorto("x".repeat(40), 10)).toBe(`${"x".repeat(9)}…`);
    expect(nombreCorto("A " + "b".repeat(40), 12)).toBe(`A ${"b".repeat(9)}…`);
  });

  it("al lector de pantalla le llega entero, y lo que se ve es parte de ese nombre", () => {
    for (const t of ["Quejas", "Villa blanca con piscina en Lindora", "Gracias por contarnos, Natalia"]) expect(nombreEntero(t, 24)).toBe(t);
    expect(nombreEntero("x".repeat(40), 10)).toBe(`${"x".repeat(9)}\u200b${"x".repeat(31)}`);
  });
});

describe("Las ramas", () => {
  const nada = { casas: [], sabe: [], preguntas: [], correcciones: [], franjas: [], temas: [] };

  it("lo que está vacío no sale", () => {
    expect(ramasDelMapa(nada)).toEqual([]);
    expect(ramasDelMapa({ ...nada, temas: ["Ofertas"] }).map((r) => r.clave)).toEqual(["temas"]);
  });

  it("cada elemento lleva a donde se cambia", () => {
    const r = ramasDelMapa({
      casas: [{ id: "c1", titulo: "Villa" }],
      sabe: [
        { tema: "¿Aceptan mascotas?", casaId: null },
        { tema: "Dónde queda Villa", casaId: "c1" },
      ],
      preguntas: [{ tema: "¿Hay gimnasio?", ubicacion: null }, { tema: "Ubicación…", ubicacion: { codigo: "A", titulo: "Finca", sitio: "x", opciones: [], casa: null } }],
      correcciones: ["Con gusto le ayudo."],
      franjas: [{ dia_semana: 1, hora_inicio: "08:00:00", hora_fin: "12:00:00" }],
      temas: ["ofertas formales"],
    });
    const de = Object.fromEntries(r.map((x) => [x.clave, x.hojas]));
    expect(de.casas![0]!.href).toBe("/panel/propiedades/c1");
    expect(new URL(de.sabe![0]!.href, "http://x").searchParams.get("q")).toBe("¿Aceptan mascotas?");
    expect(de.sabe![1]!.href).toBe("/panel/propiedades/c1");
    expect(de.dudas!.map((h) => h.texto)).toEqual(["¿Hay gimnasio?", "¿Dónde queda Finca?"]);
    expect(de.horario!.map((h) => h.texto)).toEqual(["Lunes 8–12"]);
    expect(de.temas!.map((h) => h.texto)).toEqual(["Ofertas formales"]);
    for (const h of Object.values(de).flat()) expect(h.href.startsWith("/panel/")).toBe(true);
  });
});

describe("Armar y acomodar", () => {
  it("al centro va la asistente por su nombre; una fuente recogida enseña unos cuantos y dice cuántos faltan", () => {
    const { nodos } = armar(ramas, "Sofía", todas, new Set());
    expect(nodos[0]).toMatchObject({ tipo: "centro", texto: "Sofía" });
    const deSabe = nodos.filter((n) => n.tipo === "hoja" && n.rama === "sabe");
    expect(deSabe).toHaveLength(6);
    expect(deSabe.at(-1)).toMatchObject({ texto: "y 8 más", href: undefined });
    expect(armar(ramas, "Sofía", todas, new Set(["sabe"])).nodos.filter((n) => n.tipo === "hoja" && n.rama === "sabe")).toHaveLength(13);
  });

  it("no dice «y 1 más»: enseña ese uno", () => {
    const deCasas = (cuantas: number) => armar([{ ...ramas[0]!, hojas: hojas(cuantas) }], "Patty", todas, new Set()).nodos.filter((n) => n.tipo === "hoja");
    expect(deCasas(6)).toHaveLength(6);
    expect(deCasas(6).every((n) => n.href)).toBe(true);
    expect(deCasas(7).at(-1)!.texto).toBe("y 2 más");
  });

  it("ocultar una fuente la quita con sus elementos, y las demás se quedan donde estaban", () => {
    const antes = armar(ramas, "Patty", todas, new Set());
    acomodar(antes);
    const previos = new Map(antes.nodos.map((n) => [n.id, n]));
    const { nodos, aristas } = armar(ramas, "Patty", new Set(["sabe", "dudas"]), new Set(), previos);
    expect(nodos.some((n) => n.rama === "casas")).toBe(false);
    const ids = new Set(nodos.map((n) => n.id));
    expect(aristas.every((a) => ids.has(a.de) && ids.has(a.a))).toBe(true);
    for (const n of nodos) expect([n.x, n.y]).toEqual([previos.get(n.id)!.x, previos.get(n.id)!.y]);
  });

  it("da siempre lo mismo (el servidor y el navegador dibujan igual) y nada queda encima de nada", () => {
    const uno = armar(ramas, "Patty", todas, new Set());
    const dos = armar(ramas, "Patty", todas, new Set());
    acomodar(uno);
    acomodar(dos);
    expect(uno.nodos.map((n) => [n.x, n.y])).toEqual(dos.nodos.map((n) => [n.x, n.y]));
    for (const a of uno.nodos) for (const b of uno.nodos) if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(DIBUJO.letra);
  });

  it("dos nodos en el mismo punto se separan sin números raros", () => {
    const g = armar([ramas[2]!], "Patty", todas, new Set());
    for (const n of g.nodos) n.x = n.y = 5;
    acomodar(g, 1, 60);
    expect(g.nodos.every((n) => Number.isFinite(n.x) && Number.isFinite(n.y))).toBe(true);
    expect(Math.hypot(g.nodos[0]!.x - g.nodos[1]!.x, g.nodos[0]!.y - g.nodos[1]!.y)).toBeGreaterThan(30);
  });
});

describe("Qué se ve al abrir", () => {
  const g = armar(ramas, "Patty", todas, new Set());
  acomodar(g);

  /** El mapa como sale en un lienzo de ese tamaño. */
  const en = (fuentes: Rama[], ancho: number, alto: number) => {
    const medida = medidaPara(fuentes, "Patty", ancho, alto);
    const m = armar(fuentes, "Patty", new Set(fuentes.map((r) => r.clave)), new Set(), new Map(), medida);
    acomodar(m, ancho / alto);
    return { ...m, medida };
  };
  // Lo que queda para el dibujo en pantallas de 1920, 1440, 1366, 1280 × 800, 1280 × 720, 1100 × 900 y 1024 × 768.
  const LIENZOS = [[1592, 750], [1112, 567], [1033, 434], [947, 466], [947, 386], [767, 567], [691, 395]] as const;

  it("en cualquier computadora se ve entero, con la letra legible y sin nada encima de nada", () => {
    for (const fuentes of [seis, seis.slice(0, 5), ramas, ramas.slice(0, 3), ramas.slice(2), ramas.slice(3)])
      for (const [ancho, alto] of LIENZOS) {
        const m = en(fuentes, ancho, alto);
        const [l, v] = [limites(m.nodos), vistaInicial(m.nodos, ancho, alto)];
        expect([ancho, fuentes.length, l.x0 >= v.x, l.x1 <= v.x + v.w, l.y0 >= v.y, l.y1 <= v.y + v.h]).toEqual([ancho, fuentes.length, true, true, true, true]);
        expect(ancho / v.w).toBeGreaterThanOrEqual(ESCALA_MINIMA.computadora - 1e-9);
        expect(encimados(m.nodos)).toBe(0);
      }
  });

  it("enseña todo lo que cabe: cinco de cada fuente en una pantalla grande y menos en una chica, nunca ninguno", () => {
    const cuantas = LIENZOS.map(([ancho, alto]) => en(seis, ancho, alto).medida.recogidas);
    expect(cuantas.slice(0, 2)).toEqual([5, 5]);
    expect(cuantas).toEqual([...cuantas].sort((a, b) => b - a));
    expect(cuantas.at(-1)).toBeGreaterThan(0);
  });

  it("en un lienzo donde no cabe nada más, solo las fuentes", () => {
    expect(en(seis, 947, 200).nodos.every((n) => n.tipo !== "hoja")).toBe(true);
  });

  it("ya acomodado se queda quieto: no tiembla", () => {
    for (const [ancho, alto] of LIENZOS)
      for (const medida of [COMPUTADORA[0]!, medidaPara(seis, "Patty", ancho, alto)]) {
        const m = armar(seis, "Patty", new Set(seis.map((r) => r.clave)), new Set(), new Map(), medida);
        acomodar(m, ancho / alto);
        for (let i = 0; i < 30; i++) paso(m.nodos, m.aristas, null, ancho / alto);
        expect(Math.max(...m.nodos.map((n) => Math.hypot(n.vx, n.vy)))).toBeLessThan(1);
      }
  });

  it("dos círculos nunca se tocan, aunque haya pocos elementos que los separen", () => {
    const pocas = [seis[0]!, { ...seis[1]!, hojas: hojas(1) }, { ...seis[2]!, hojas: hojas(1) }, seis[4]!, seis[3]!];
    for (const [ancho, alto] of LIENZOS) {
      const circulos = en(pocas, ancho, alto).nodos.filter((n) => n.tipo !== "hoja");
      for (const a of circulos) for (const b of circulos) if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(DIBUJO.rama * 2);
    }
  });

  it("sin medir todavía, una vista cualquiera", () => {
    expect(vistaInicial(g.nodos, 0, 0)).toBe(VISTA_SIN_MEDIR);
  });

  it("guarda la proporción del lienzo y la letra nunca baja de lo legible", () => {
    for (const [ancho, alto] of [[1176, 700], [1016, 480], [1600, 900], [390, 520], [360, 420]] as const) {
      const v = vistaInicial(g.nodos, ancho, alto);
      expect(v.w / v.h).toBeCloseTo(ancho / alto, 5);
      const letra = (ancho / v.w) * DIBUJO.letra;
      expect(letra).toBeGreaterThanOrEqual(ancho < 600 ? 14 : 12.5);
      expect(ancho / v.w).toBeGreaterThanOrEqual(ancho < 600 ? ESCALA_MINIMA.telefono : ESCALA_MINIMA.computadora - 1e-9);
    }
  });

  it("si no cabe todo, la asistente queda en el medio", () => {
    const v = vistaInicial(g.nodos, 390, 480);
    const c = g.nodos[0]!;
    expect(v.x + v.w / 2).toBeCloseTo(c.x, 5);
    expect(v.y + v.h / 2).toBeCloseTo(c.y, 5);
  });
});
