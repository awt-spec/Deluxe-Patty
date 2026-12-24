import { describe, expect, it } from "vitest";
import {
  acomodados,
  acomodar,
  armar,
  COMPUTADORA,
  DIBUJO,
  encimados,
  enTelefono,
  ESCALA_MINIMA,
  haciaLaDerecha,
  limites,
  medidaPara,
  nombreCorto,
  nombreEntero,
  nombreSenalado,
  paso,
  ramasDelMapa,
  vistaCon,
  vistaInicial,
  VISTA_SIN_MEDIR,
  type Nodo,
  type Rama,
  type Vista,
} from "@/lib/panel/cerebro-mapa";

// El mapa de lo que sabe la asistente: ramas, orden y qué se ve al abrir.

const hojas = (n: number) => Array.from({ length: n }, (_, i) => ({ texto: `Tema número ${i + 1} con su nombre`, href: `/panel/x/${i}` }));
const ramas: Rama[] = [
  { clave: "casas", nombre: "Casas", tono: "verde", hojas: hojas(8) },
  { clave: "sabe", nombre: "Lo que sabe", tono: "azul", hojas: hojas(13) },
  { clave: "dudas", nombre: "Preguntas", tono: "ambar", hojas: hojas(2) },
  { clave: "temas", nombre: "Te pasa a ti", tono: "gris", hojas: hojas(4) },
];
const todas = new Set(ramas.map((r) => r.clave));
const seis: Rama[] = [...ramas, { clave: "horario", nombre: "Horario", tono: "gris", hojas: hojas(7) }, { clave: "correcciones", nombre: "Correcciones", tono: "morado", hojas: hojas(5) }];

describe("En el teléfono", () => {
  const de = new Set(seis.map((r) => r.clave));

  it("se abre con todas las fuentes a la vista y sin sus elementos", () => {
    for (const [ancho, alto] of [[390, 453], [360, 349], [430, 540]] as const) {
      const m = armar(seis, "Patty", de, new Set(), new Map(), medidaPara(seis, "Patty", ancho, alto));
      expect(m.nodos.map((n) => n.tipo)).toEqual(["centro", ...seis.map(() => "rama")]);
      const [l, v] = [limites(m.nodos), vistaInicial(m.nodos, ancho, alto)];
      expect([l.x0 >= v.x, l.x1 <= v.x + v.w, l.y0 >= v.y, l.y1 <= v.y + v.h]).toEqual([true, true, true, true]);
      expect(encimados(m.nodos)).toBe(0);
    }
  });

  it("al abrir una salen todos sus elementos, no unos cuantos", () => {
    const m = armar(seis, "Patty", de, new Set(["sabe"]), new Map(), enTelefono(453));
    expect(m.nodos.filter((n) => n.tipo === "hoja")).toHaveLength(13);
    expect(m.nodos.every((n) => !n.texto.startsWith("y "))).toBe(true);
  });

  it("al tocar una se ve entera, con sus nombres, y nada queda encima de nada", () => {
    // Con todas las fuentes y con las que tendría una cuenta que empieza.
    for (const fuentes of [seis, seis.slice(0, 5), seis.slice(0, 4), seis.slice(0, 3), seis.slice(0, 2), seis.slice(0, 1)]) {
      for (const { clave } of fuentes) {
        const m = armar(fuentes, "Patty", de, new Set([clave]), new Map(), enTelefono(453));
        expect(encimados(m.nodos)).toBe(0);
        const suyos = m.nodos.filter((n) => n.rama === clave);
        const [l, v] = [limites(suyos), vistaInicial(m.nodos, 390, 453, clave)];
        expect([clave, l.x0 >= v.x, l.x1 <= v.x + v.w, l.y0 >= v.y, l.y1 <= v.y + v.h]).toEqual([clave, true, true, true, true]);
      }
    }
  });

  it("en uno bajito los renglones se juntan: se leen las nueve casas sin arrastrar", () => {
    const fuentes = [{ ...seis[0]!, hojas: hojas(9) }, ...seis.slice(1)];
    for (const [alto, minimo] of [[338, 33], [442, 42]] as const) {
      const m = armar(fuentes, "Patty", de, new Set(["casas"]), new Map(), medidaPara(fuentes, "Patty", 360, alto));
      const y = m.nodos.filter((n) => n.tipo === "hoja").map((n) => n.y).sort((a, b) => a - b);
      expect(Math.min(...y.slice(1).map((q, i) => q - y[i]!))).toBeGreaterThanOrEqual(minimo);
      const v = vistaInicial(m.nodos, 360, alto, "casas");
      expect(y).toHaveLength(9);
      expect([alto, y[0]! - 7 >= v.y, y.at(-1)! + 7 <= v.y + v.h]).toEqual([alto, true, true]);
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
    expect(de.horario!.map((h) => h.texto)).toEqual(["Lunes 8 a 12"]);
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

// Acomoda decenas de mapas de verdad: con la cobertura prendida y la máquina ocupada pasa de los 5 segundos de siempre.
describe("Qué se ve al abrir", { timeout: 60_000 }, () => {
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

  const dentro = (nodos: Nodo[], v: Vista) => {
    const l = limites(nodos);
    return l.x0 >= v.x && l.x1 <= v.x + v.w && l.y0 >= v.y && l.y1 <= v.y + v.h;
  };

  it("al abrir una fuente se ve todo lo suyo, y al recogerla el mapa vuelve a caber entero", () => {
    const claves = seis.map((r) => r.clave);
    // La más usada, la más baja y la más angosta.
    for (const [ancho, alto] of [LIENZOS[1], LIENZOS[4], LIENZOS[6]]) {
      const { nodos, medida } = en(seis, ancho, alto);
      const cambiar = (de: Nodo[], abiertas: string[]) => acomodados(armar(seis, "Patty", new Set(claves), new Set(abiertas), new Map(de.map((n) => [n.id, n])), medida), ancho / alto);
      for (const clave of claves) {
        const abierta = cambiar(nodos, [clave]);
        const suyos = abierta.filter((n) => n.rama === clave);
        expect(suyos).toHaveLength(seis.find((r) => r.clave === clave)!.hojas.length + 1);
        const v = vistaInicial(abierta, ancho, alto, clave);
        expect([ancho, clave, dentro(suyos, v)]).toEqual([ancho, clave, true]);
        // Y del resto, lo más que se puede: de ningún lado sobra lienzo mientras del otro se corta algo.
        const l = limites(abierta);
        const [izquierda, derecha, arriba, abajo] = [l.x0 - v.x, v.x + v.w - l.x1, l.y0 - v.y, v.y + v.h - l.y1];
        expect([ancho, clave, Math.min(izquierda, derecha) < 0 && Math.max(izquierda, derecha) > 17]).toEqual([ancho, clave, false]);
        expect([ancho, clave, Math.min(arriba, abajo) < 0 && Math.max(arriba, abajo) > 17]).toEqual([ancho, clave, false]);
        const recogida = cambiar(abierta, []);
        expect([ancho, clave, dentro(recogida, vistaInicial(recogida, ancho, alto))]).toEqual([ancho, clave, true]);
      }
    }
  });

  it("calcular a dónde va cada uno no mueve lo que se está viendo, y respeta lo que el corredor puso en un lugar", () => {
    const m = en(seis, 1112, 567);
    Object.assign(m.nodos.find((n) => n.id === "r:horario")!, { x: 420, y: -200, fijo: true });
    const antes = structuredClone(m.nodos);
    const van = acomodados(m, 1112 / 567);
    expect(m.nodos).toEqual(antes);
    expect(van.find((n) => n.id === "r:horario")).toMatchObject({ x: 420, y: -200 });
    expect(van.find((n) => n.id === "h:horario:0")).not.toMatchObject({ x: antes.find((n) => n.id === "h:horario:0")!.x });
  });

  it("lo que sale de una fuente que el corredor movió queda a su alrededor", () => {
    const m = en(seis, 1112, 567);
    // «Horario» sale a la izquierda; se lleva al otro lado.
    const horario = Object.assign(m.nodos.find((n) => n.id === "r:horario")!, { x: 480, y: 40, fijo: true });
    const abierto = acomodados(armar(seis, "Patty", new Set(seis.map((r) => r.clave)), new Set(["horario"]), new Map(m.nodos.map((n) => [n.id, n])), m.medida), 1112 / 567);
    const lejos = abierto.filter((n) => n.rama === "horario" && n.tipo === "hoja").map((n) => Math.hypot(n.x - horario.x, n.y - horario.y));
    expect(lejos).toHaveLength(7);
    expect(Math.max(...lejos)).toBeLessThan(220);
  });

  it("el nombre entero del que se señala nunca se sale de lo que se ve", () => {
    const largas = seis.map((r) => ({ ...r, hojas: r.hojas.map((h) => ({ ...h, texto: `${h.texto} y un nombre larguísimo que en el mapa no cabe ni de casualidad` })) }));
    for (const [ancho, alto] of [LIENZOS[1], LIENZOS[6], [390, 442], [360, 338]] as const) {
      const telefono = ancho < 600;
      const nodos = telefono ? armar(largas, "Patty", new Set(largas.map((r) => r.clave)), new Set(["sabe"]), new Map(), enTelefono(alto)).nodos : en(largas, ancho, alto).nodos;
      const v = vistaInicial(nodos, ancho, alto, telefono ? "sabe" : null);
      const fuente = new Map(nodos.filter((n) => n.tipo === "rama").map((n) => [n.rama, n]));
      const alcanza = (n: Nodo) => n.href && n.x > v.x && n.x < v.x + v.w && n.y > v.y + 8 && n.y < v.y + v.h - 8;
      expect(nodos.filter(alcanza).length).toBeGreaterThan(5);
      for (const n of nodos.filter(alcanza)) {
        const lado = haciaLaDerecha(n, fuente.get(n.rama)) ? 1 : -1;
        const { texto, x, y } = nombreSenalado(n, lado, v);
        const borde = n.x + x + lado * 8 * texto.length;
        expect(texto.length).toBeGreaterThan(n.letras!);
        expect(Math.min(n.x + x, borde)).toBeGreaterThanOrEqual(v.x);
        expect(Math.max(n.x + x, borde)).toBeLessThanOrEqual(v.x + v.w);
        expect(n.y + y).toBeLessThanOrEqual(v.y + v.h);
        expect(n.y + y - 14).toBeGreaterThanOrEqual(v.y);
      }
    }
    const v = { x: 0, y: 0, w: 1000, h: 500 };
    const hoja = { id: "h", tipo: "hoja", texto: "Mantenimiento del condominio", x: 200, y: 200, vx: 0, vy: 0 } as const;
    // Si cabe, se queda a su lado.
    expect(nombreSenalado(hoja, 1, v)).toEqual({ texto: "Mantenimiento del condominio", x: 14, y: 5 });
    // Si no, un renglón más abajo, y arriba si está al borde.
    expect(nombreSenalado({ ...hoja, x: 900 }, 1, v)).toMatchObject({ y: 28 });
    expect(nombreSenalado({ ...hoja, x: 900, y: 480 }, 1, v)).toMatchObject({ y: -17 });
  });

  it("con el teclado, lo que ya se ve no mueve el mapa; lo que no, lo corre lo justo", () => {
    for (const [ancho, alto] of [LIENZOS[1], LIENZOS[6]]) {
      const { nodos } = en(seis, ancho, alto);
      const fuente = (n: Nodo) => nodos.find((r) => r.id === `r:${n.rama}`);
      const v = vistaInicial(nodos, ancho, alto);
      for (const n of nodos) expect(vistaCon(v, n, fuente(n))).toBe(v);
      // Con el mapa acercado, cada uno llega entero a la vista sin cambiar el tamaño de la letra.
      const cerca = { x: -120, y: -80, w: 420, h: (420 * alto) / ancho };
      let sinMover = 0;
      for (const n of nodos) {
        const va = vistaCon(cerca, n, fuente(n));
        expect([va.w, va.h]).toEqual([cerca.w, cerca.h]);
        const mide = n.tipo === "hoja" ? 14 + 7 * nombreCorto(n.texto, n.letras!).length : DIBUJO[n.tipo];
        const [desde, hasta] = n.tipo !== "hoja" ? [n.x - mide, n.x + mide] : haciaLaDerecha(n, fuente(n)) ? [n.x, n.x + mide] : [n.x - mide, n.x];
        expect([n.id, desde > va.x, hasta < va.x + va.w, n.y > va.y, n.y < va.y + va.h]).toEqual([n.id, true, true, true, true]);
        if (va === cerca) sinMover++;
      }
      expect(sinMover).toBeGreaterThan(0);
      expect(sinMover).toBeLessThan(nodos.length);
    }
  });

  it("en un lienzo donde no cabe nada más, solo las fuentes", () => {
    expect(en(seis, 947, 200).nodos.every((n) => n.tipo !== "hoja")).toBe(true);
  });

  it("ya acomodado se queda quieto: no tiembla", () => {
    for (const [ancho, alto] of [LIENZOS[1], LIENZOS[4]])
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
