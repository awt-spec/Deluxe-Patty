import { describe, expect, it } from "vitest";
import { IDEAS, MAX_AL_CONTESTAR, conZonaPorConfirmar, huecosDeCasas, ideasConEstado, repartirSaber, type CasaDelSaber, type FilaConocimiento } from "@/lib/panel/cerebro-saber";
import { problemasDeCasa } from "@/lib/panel/herramientas-patty";

// Qué sabe la asistente, qué te pregunta, qué se le pidió olvidar y qué le falta de tus casas.

const casas: CasaDelSaber[] = [{ id: "casa-1", codigo: "DP-000001", titulo: "Villa Lindora", zona: "Lindora" }];
let n = 0;
const f = (parte: Partial<FilaConocimiento>): FilaConocimiento => ({
  id: `k${++n}`,
  tema: "¿Aceptan mascotas?",
  respuesta: null,
  estado: "pendiente",
  origen: "duda",
  veces: 1,
  created_at: "2026-12-10T15:00:00Z",
  updated_at: "2026-12-10T15:00:00Z",
  conversacion_id: null,
  cliente: null,
  ...parte,
});
const ubicacion = (codigo: string) => `Ubicación ${codigo}: ¿dónde queda «Villa»? El sitio dice «Santa Ana, Escazú». Opciones: Lindora | Pozos`;

describe("Las preguntas para ti", () => {
  it("lo que más preguntan primero, después lo que lleva más esperando, y dónde quedan las casas al final", () => {
    const filas = [
      f({ id: "nueva", created_at: "2026-12-20T15:00:00Z" }),
      f({ id: "casa", tema: ubicacion("DP-000001"), veces: 9 }),
      f({ id: "vieja", created_at: "2026-12-01T15:00:00Z" }),
      f({ id: "repetida", veces: 4 }),
    ];
    expect(repartirSaber(filas, casas).preguntas.map((p) => p.id)).toEqual(["repetida", "vieja", "nueva", "casa"]);
  });

  it("salen todas las que cuenta el Inicio, también la de una casa que ya no está", () => {
    const filas = [f({}), f({ tema: ubicacion("DP-000001") }), f({ tema: ubicacion("DP-NOESTA") }), f({ estado: "activo", respuesta: "Sí." }), f({ estado: "archivado" })];
    const { preguntas } = repartirSaber(filas, casas);
    expect(preguntas).toHaveLength(filas.filter((x) => x.estado === "pendiente").length);
    expect(preguntas.map((p) => p.ubicacion?.casa?.id ?? null)).toEqual([null, "casa-1", null]);
    expect(preguntas[1]!.ubicacion).toMatchObject({ codigo: "DP-000001", sitio: "Santa Ana, Escazú", opciones: ["Lindora", "Pozos"] });
  });
});

describe("Lo que sabe y lo olvidado", () => {
  it("cada cosa con su grupo y de dónde salió; la zona de una casa lleva a la casa", () => {
    const { sabe } = repartirSaber(
      [
        f({ id: "a", estado: "activo", respuesta: "Sí, pequeñas.", origen: "manual" }),
        f({ id: "b", estado: "activo", tema: "Depósito", respuesta: "Un mes.", origen: "duda", updated_at: "2026-12-12T15:00:00Z" }),
        f({ id: "c", estado: "activo", tema: ubicacion("DP-000001"), respuesta: "Lindora", updated_at: "2026-12-01T15:00:00Z" }),
      ],
      casas,
    );
    expect(sabe.map((s) => [s.id, s.grupo, s.origen])).toEqual([
      ["b", "Pagos", "cliente"],
      ["a", "Mascotas", "tu"],
      ["c", "Zonas", "casa"],
    ]);
    expect(sabe[2]).toMatchObject({ tema: "Dónde queda Villa Lindora", respuesta: "Lindora", casaId: "casa-1" });
  });

  it("lo que es de una casa (trae su código) va con las casas, hable del barrio o de la visita", () => {
    const de = (tema: string, respuesta: string) => repartirSaber([f({ estado: "activo", tema, respuesta })], casas).sabe[0]!.grupo;
    expect(de("Uso de suelo del local de Escazú (DP-000001)", "Comercial.")).toBe("Casas");
    expect(de("Agua de la finca (dp-000001)", "Tiene naciente; el dueño muestra los papeles en la visita.")).toBe("Casas");
    expect(de("¿Qué hay cerca de Escazú?", "Colegios y supermercados.")).toBe("Zonas");
  });

  it("al contestar usa las más recientes: lo que se pasa del tope se marca", () => {
    const filas = Array.from({ length: MAX_AL_CONTESTAR + 2 }, (_, i) => f({ id: `s${i}`, estado: "activo", respuesta: "x", updated_at: new Date(Date.UTC(2026, 11, 1, 0, i)).toISOString() }));
    const { sabe } = repartirSaber(filas, casas);
    expect(sabe.filter((s) => !s.enUso).map((s) => s.id)).toEqual(["s1", "s0"]);
  });

  it("lo olvidado sale aparte, sin las zonas de las casas (esas las maneja la importación)", () => {
    const { olvidadas } = repartirSaber([f({ id: "x", estado: "archivado", respuesta: "Dos." }), f({ estado: "archivado", tema: ubicacion("DP-000001") })], casas);
    expect(olvidadas.map((o) => o.id)).toEqual(["x"]);
  });
});

describe("Lo que le falta de tus casas", () => {
  const casa = { id: "1", codigo: "A", titulo: "Casa", estado: "activa", tipo: "casa", precio: 100, zona: "Escazú", descripcion: "d".repeat(90), habitaciones: 3, fotos: 8, mejoradas: 0 };
  it("es la misma cuenta de Mis casas, con la que más le falta primero", () => {
    const lista = [
      casa,
      { ...casa, id: "2", precio: null },
      { ...casa, id: "3", precio: null, habitaciones: null, fotos: 0 },
      { ...casa, id: "4", estado: "vendida", precio: null },
      { ...casa, id: "5", estado: "reservada", descripcion: null },
    ];
    const h = huecosDeCasas(lista);
    expect(h.map((x) => x.id)).toEqual(["3", "2", "5"]);
    expect(h[0]!.falta).toEqual(problemasDeCasa({ ...lista[2]!, mejoradas: 1 }, false));
    expect(h[1]!.falta).toEqual(["Sin precio"]);
  });
});

describe("La zona por confirmar también es algo que le falta a la casa", () => {
  const hueco = (id: string, falta = ["Sin precio"]) => ({ id, codigo: `C-${id}`, titulo: `Casa ${id}`, falta });
  const { preguntas } = repartirSaber([f({ tema: ubicacion("DP-000001") }), f({ tema: ubicacion("DP-NOESTA") }), f({})], casas);

  it("va de primero, una sola vez por casa, y cuenta aunque no le falte nada más", () => {
    expect(conZonaPorConfirmar([hueco("otra")], preguntas)).toEqual([{ id: "casa-1", codigo: "DP-000001", titulo: "Villa Lindora", falta: ["Zona por confirmar"] }, hueco("otra")]);
    expect(conZonaPorConfirmar([hueco("otra"), hueco("casa-1")], preguntas).map((h) => [h.id, h.falta])).toEqual([
      ["casa-1", ["Zona por confirmar", "Sin precio"]],
      ["otra", ["Sin precio"]],
    ]);
  });

  it("sin zonas pendientes queda igual", () => {
    expect(conZonaPorConfirmar([hueco("a")], [])).toEqual([hueco("a")]);
  });
});

describe("Ideas para enseñarle", () => {
  it("las que ya sabe van al final y marcadas", () => {
    const ideas = ideasConEstado(["¿Aceptan perros en los alquileres?", "Gastos de traspaso"]);
    expect(ideas).toHaveLength(IDEAS.length);
    expect(ideas.filter((i) => i.yaSabe).map((i) => i.clave).sort()).toEqual(["mascotas", "traspaso"]);
    expect(ideas.findIndex((i) => i.yaSabe)).toBe(IDEAS.length - 2);
  });
  it("las comisiones no se le enseñan: se le pasan al corredor", () => {
    expect(IDEAS.find((i) => i.clave === "comisiones")).toMatchObject({ tema: "", teToca: true });
  });
});
