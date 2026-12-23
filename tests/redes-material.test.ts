import { describe, expect, it } from "vitest";
import { calendarioConFechas, diaCorto, queToca } from "../lib/redes/calendario";
import { MIN_FOTOS_VIDEO, materialDe, quePublicarPrimero, resumenDeMaterial, type CasaMaterial } from "../lib/redes/material";
import { hacerFormato, parteDe, rutaPieza, rutaRedes } from "../lib/redes/rutas";

// Redes sociales abre con las casas: qué se puede sacar de cada una, qué le falta y cuál conviene publicar primero. Lo decide
// el código con lo que hay en el panel; nada de esto pasa por la IA.

const casa = (id: string, o: Partial<CasaMaterial> = {}): CasaMaterial => ({
  id,
  estado: "activa",
  precio: 250_000,
  fotos: 8,
  mejoradas: 8,
  publicada: { dias: 40 },
  movimiento: { dias: 3 },
  anuncio: { situacion: "publicado", faltan: 20 },
  ...o,
});

describe("Qué material se puede sacar de una casa", () => {
  const puede = (c: CasaMaterial) => materialDe(c).piezas.filter((p) => !p.falta).map((p) => p.pieza);

  it("sin fotos solo hay texto; con una ya hay post e historia; con cuatro, video", () => {
    expect(puede(casa("a", { fotos: 0, mejoradas: 0 }))).toEqual(["texto"]);
    expect(puede(casa("a", { fotos: 1, mejoradas: 1 }))).toEqual(["post", "historia", "texto"]);
    expect(puede(casa("a", { fotos: MIN_FOTOS_VIDEO }))).toEqual(["post", "historia", "video", "texto"]);
  });

  it("dice lo que falta con su número", () => {
    const nota = (o: Partial<CasaMaterial>) => materialDe(casa("a", o)).nota;
    expect(nota({ fotos: 0, mejoradas: 0 })).toBe("Sin fotos");
    expect(nota({ fotos: 1, mejoradas: 0 })).toBe("1 foto sin mejorar · Faltan 3 fotos más para el video");
    expect(nota({ fotos: 3, mejoradas: 3 })).toBe("3 fotos · Falta 1 foto más para el video");
    expect(nota({ fotos: 9, mejoradas: 4, precio: null })).toBe("9 fotos, 5 sin mejorar · Sin precio");
    expect(nota({})).toBe("8 fotos");
    expect(materialDe(casa("a", { fotos: 1, mejoradas: 1 })).piezas.find((p) => p.pieza === "video")?.falta).toBe("Faltan 3 fotos");
  });

  it("se puede filtrar por lo que falta y resumir la lista", () => {
    const faltas = (o: Partial<CasaMaterial>) => materialDe(casa("a", o)).faltas;
    expect(faltas({ fotos: 0, mejoradas: 0, precio: null })).toEqual(["fotos", "precio"]);
    expect(faltas({ fotos: 2, mejoradas: 1 })).toEqual(["video", "mejorar"]);
    expect(faltas({})).toEqual([]);
    expect(resumenDeMaterial([casa("a"), casa("b", { fotos: 1 }), casa("c", { fotos: 0 })])).toBe("3 casas · 1 lista para post, historia y video · 1 sin fotos");
    expect(resumenDeMaterial([casa("c", { fotos: 0 })])).toBe("1 casa · 1 sin fotos");
  });
});

describe("Adónde lleva cada botón", () => {
  it("las direcciones de siempre siguen abriendo lo mismo; sin nada, las casas", () => {
    expect([parteDe(undefined, undefined), parteDe(undefined, "x"), parteDe("pautas", "x"), parteDe("otra", undefined)]).toEqual(["casas", "post", "pautas", "casas"]);
    expect([rutaRedes("casas", "x"), rutaRedes("fotos"), rutaRedes("estrategia", "x")]).toEqual(["/panel/redes", "/panel/redes?ver=fotos", "/panel/redes?casa=x&ver=estrategia"]);
    expect(rutaPieza("x", "historia")).toBe("/panel/propiedades/x/redes?ver=imagen&formato=historia");
  });

  it("cada formato del calendario se hace en su lugar", () => {
    expect(hacerFormato("x", "reel")).toEqual({ texto: "Hacer el video", href: "/panel/propiedades/x/redes?ver=video" });
    expect(hacerFormato("x", "carrusel")).toEqual({ texto: "Elegir las fotos", href: "/panel/redes?casa=x&ver=fotos" });
    expect(hacerFormato("x", "post").href).toBe("/panel/propiedades/x/redes?ver=imagen");
  });
});

describe("El calendario de la estrategia, con fechas", () => {
  const plan = [
    { dia: 1, formato: "reel" as const, tema: "Recorrido", gancho: "" },
    { dia: 5, formato: "post" as const, tema: "La cocina", gancho: "" },
    { dia: 3, formato: "historia" as const, tema: "Encuesta", gancho: "" },
  ];

  it("el día 1 cae en la fecha de inicio, en orden y pasando de mes", () => {
    const dias = calendarioConFechas(plan, "2026-12-30", "2026-12-31", [0]);
    expect(dias.map((d) => [d.fecha, d.faltan, d.lugar, d.hecho])).toEqual([
      ["2026-12-30", -1, 0, true],
      ["2027-01-01", 1, 2, false],
      ["2027-01-03", 3, 1, false],
    ]);
    expect(queToca(dias)?.lugar).toBe(2);
  });

  it("si ya pasaron todas, toca la primera que quedó sin publicar; con todas hechas, ninguna", () => {
    expect(queToca(calendarioConFechas(plan, "2026-11-01", "2026-12-31", [0]))?.lugar).toBe(2);
    expect(queToca(calendarioConFechas(plan, "2026-11-01", "2026-12-31", [0, 1, 2]))).toBeNull();
  });

  it("una fecha de inicio que no existe cuenta desde hoy", () => {
    expect(calendarioConFechas(plan, "2026-02-31", "2026-12-31")[0].fecha).toBe("2026-12-31");
    expect(diaCorto("2026-12-31")).toBe("Jue 31 dic");
  });
});

describe("Qué conviene publicar primero", () => {
  it("la del anuncio que vence, la nueva con buenas fotos y la que lleva más sin movimiento, cada una con su razón", () => {
    const lista = quePublicarPrimero([
      casa("quieta", { movimiento: { dias: 41 } }),
      casa("mas-quieta", { movimiento: { dias: 63 } }),
      casa("nueva", { publicada: { dias: 5 }, fotos: 9 }),
      casa("vence", { anuncio: { situacion: "por_vencer", faltan: 2 } }),
      casa("al-dia"),
    ]);
    expect(lista).toEqual([
      { casaId: "vence", motivo: "anuncio", razon: "Su anuncio vence en 2 días", pieza: "historia" },
      { casaId: "nueva", motivo: "nueva", razon: "Nueva: 5 días publicada y 9 fotos", pieza: "video" },
      { casaId: "mas-quieta", motivo: "quieta", razon: "63 días sin movimiento", pieza: "post" },
    ]);
  });

  it("si un motivo no aplica, sigue la que le toca, sin repetir casas ni pasar de tres", () => {
    const lista = quePublicarPrimero([
      casa("a", { movimiento: { dias: 20 } }),
      casa("b", { movimiento: { dias: 50 }, anuncio: { situacion: "vencido", faltan: -4 } }),
      casa("c", { movimiento: { dias: 30 } }),
      casa("d", { movimiento: { dias: 45 } }),
    ]);
    expect(lista.map((s) => [s.casaId, s.razon])).toEqual([
      ["b", "Su anuncio venció hace 4 días"],
      ["d", "45 días sin movimiento"],
      ["c", "30 días sin movimiento"],
    ]);
  });

  it("no propone la que no tiene fotos, la reservada ni la que se mueve; el plazo se dice en palabras", () => {
    expect(
      quePublicarPrimero([
        casa("sin-fotos", { fotos: 0, movimiento: { dias: 90 } }),
        casa("reservada", { estado: "reservada", movimiento: { dias: 90 } }),
        casa("pausada", { estado: "inactiva", movimiento: { dias: 90 } }),
        casa("se-mueve"),
        casa("nueva-sin-fotos-buenas", { publicada: { dias: 2 }, fotos: 3 }),
      ]),
    ).toEqual([]);
    const razon = (faltan: number) => quePublicarPrimero([casa("x", { anuncio: { situacion: faltan < 0 ? "vencido" : "por_vencer", faltan } })])[0].razon;
    expect([razon(0), razon(1), razon(3), razon(-1)]).toEqual(["Su anuncio vence hoy", "Su anuncio vence mañana", "Su anuncio vence en 3 días", "Su anuncio venció ayer"]);
    expect(quePublicarPrimero([casa("hoy", { publicada: { dias: 0 } })])[0].razon).toBe("Nueva: publicada hoy y 8 fotos");
    // Vencido sin fecha conocida.
    expect(quePublicarPrimero([casa("x", { anuncio: { situacion: "vencido", faltan: null } })])[0].razon).toBe("Su anuncio ya venció");
  });
});
