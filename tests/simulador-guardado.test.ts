import { describe, expect, it } from "vitest";
import { NADA } from "@/lib/simulador/calificar";
import type { TurnoSimulado } from "@/lib/simulador/estado";
import {
  MAX_ANTERIORES,
  PRUEBA_VACIA,
  acumularPlan,
  alAbrir,
  cambiarPor,
  enlacesCerebro,
  leerAnteriores,
  leerPrueba,
  lineasDeTurno,
  resumenAnterior,
  serializarAnteriores,
  serializarPrueba,
  sumarAnterior,
  ultimoIdRespuesta,
  type Linea,
  type PruebaGuardada,
} from "@/lib/simulador/guardado";

const AHORA = new Date(2026, 10, 13, 15, 0).getTime();
const base = (n: number): PruebaGuardada => {
  const lineas: Linea[] = [];
  for (let i = 1; i <= n; i++) lineas.push({ tipo: "asistente", texto: `t${i}`, id: `r${i}`, pregunta: "p" });
  return {
    quien: null,
    casa: null,
    estado: { mensajes: [{ direccion: "entrante", autor: "cliente", contenido: "hola" }], citas: [], escalada: false },
    lineas,
    calificaciones: { r1: { valor: "mal", motivo: "falta", ensenadas: 1, plan: { ...NADA, duda: "p" }, frase: "x" }, [`r${n}`]: { valor: "bien" } },
    nota: 4,
  };
};

describe("estado guardado de Probar", () => {
  it("ida y vuelta", () => {
    const p = base(3);
    expect(leerPrueba(serializarPrueba(p, AHORA), AHORA + 1000)).toEqual(p);
  });
  it("forma inválida se descarta", () => {
    expect(leerPrueba("no es json", AHORA)).toBeNull();
    expect(leerPrueba(null, AHORA)).toBeNull();
    const ok = JSON.parse(serializarPrueba(base(2), AHORA));
    expect(leerPrueba(JSON.stringify({ ...ok, v: 2 }), AHORA)).toBeNull();
    expect(leerPrueba(JSON.stringify({ ...ok, nota: 9 }), AHORA)).toBeNull();
    expect(leerPrueba(JSON.stringify({ ...ok, lineas: [{ tipo: "otro", texto: "x" }] }), AHORA)).toBeNull();
    expect(leerPrueba(JSON.stringify({ ...ok, estado: { mensajes: "x", citas: [], escalada: false } }), AHORA)).toBeNull();
    expect(leerPrueba(JSON.stringify({ ...ok, calificaciones: { r1: { valor: "regular" } } }), AHORA)).toBeNull();
  });
  it("más de 24 h u otro día se descarta", () => {
    const t = serializarPrueba(base(2), AHORA);
    expect(leerPrueba(t, AHORA + 25 * 3600_000)).toBeNull();
    expect(leerPrueba(t, new Date(2026, 10, 14, 8, 0).getTime())).toBeNull();
    expect(leerPrueba(t, new Date(2026, 10, 13, 23, 0).getTime())).not.toBeNull();
  });
  it("recorta a 60 líneas y quita calificaciones de las que salieron", () => {
    const r = leerPrueba(serializarPrueba(base(80), AHORA), AHORA)!;
    expect(r.lineas).toHaveLength(60);
    expect(r.lineas[0]).toMatchObject({ id: "r21" });
    expect(Object.keys(r.calificaciones)).toEqual(["r80"]);
    expect(ultimoIdRespuesta(r.lineas)).toBe(80);
  });
});

describe("resumen acumulado", () => {
  it("cambiar de 'le faltó' a 'pásamelo' conserva la duda y su enlace", () => {
    const duda = { ...NADA, duda: "¿tiene piscina?" };
    const plan = acumularPlan(duda, { ...NADA, irAAjustes: true });
    expect(plan.duda).toBe("¿tiene piscina?");
    expect(plan.irAAjustes).toBe(true);
    expect(enlacesCerebro([plan]).map((e) => e.texto)).toEqual(["Ver sus preguntas"]);
  });
  it("acumula los tres tipos y no repite enlaces", () => {
    const a = acumularPlan(undefined, { ...NADA, correccion: { original: "a", corregido: "b" } });
    const b = acumularPlan(a, { ...NADA, conocimiento: { tema: "t", respuesta: "r" } });
    const c = acumularPlan(b, { ...NADA, duda: "d" });
    expect(enlacesCerebro([c, a]).map((e) => e.texto)).toEqual(["Ver correcciones", "Ver lo que sabe", "Ver sus preguntas"]);
    expect(enlacesCerebro([c]).map((e) => e.href)).toEqual(["/panel/cerebro?ver=contesta#correcciones", "/panel/cerebro?ver=sabe", "/panel/cerebro#preguntas"]);
    expect(enlacesCerebro([])).toEqual([]);
  });
});

const turno = (extra: Partial<TurnoSimulado> = {}): TurnoSimulado => ({
  respuestas: ["Con gusto."],
  porRevisar: null,
  fotos: [],
  opciones: [],
  avisos: [],
  intencion: "consulta_propiedad",
  resultado: "respondido",
  accionAgenda: null,
  uso: { casas: [], sabe: [], agenda: false, teLoPaso: false },
  error: false,
  ...extra,
});

describe("lo que se ve de cada turno", () => {
  it("la respuesta lleva la pregunta, lo que entendió y en qué se basó", () => {
    const [linea] = lineasDeTurno(turno(), "¿Hay casas?", 7, AHORA, "Patty");
    expect(linea).toEqual({ tipo: "asistente", id: "r8", texto: "Con gusto.", pregunta: "¿Hay casas?", en: AHORA, entendio: "consulta_propiedad", uso: turno().uso });
  });
  it("horarios para tocar, fotos, lo que no saldría sola y el aviso, cada uno en lo suyo", () => {
    const opciones = [{ id: "vis:-:1", titulo: "Mar 20, 9:00", detalle: null }];
    expect(lineasDeTurno(turno({ opciones, accionAgenda: "propuesto" }), "p", 0, AHORA, "Patty")[0]).toMatchObject({ opciones, agenda: "propuesto" });
    const conFotos = lineasDeTurno(turno({ fotos: [{ url: "https://f/1.jpg", pie: "Casa" }], avisos: ["*Título*\nPor qué: algo"] }), "p", 0, AHORA, "Patty");
    expect(conFotos.map((l) => l.tipo)).toEqual(["asistente", "fotos", "aviso"]);
    const revisar = lineasDeTurno(turno({ respuestas: [], porRevisar: "Cuesta $987." }), "p", 0, AHORA, "Patty");
    expect(revisar).toEqual([expect.objectContaining({ tipo: "asistente", texto: "Cuesta $987.", porRevisar: true })]);
  });
  it("si no contestó, dice por qué", () => {
    expect(lineasDeTurno(turno({ respuestas: [], uso: null, resultado: "sin_respuesta" }), "p", 0, AHORA, "Lola")).toEqual([{ tipo: "nota", texto: "El chat ya es tuyo: Lola no contesta hasta que se lo devuelvas." }]);
    expect(lineasDeTurno(turno({ error: true, motivoError: "Se acabó el saldo.", uso: null }), "p", 0, AHORA, "Lola").at(-1)).toEqual({ tipo: "nota", texto: "Se acabó el saldo." });
    expect(lineasDeTurno(turno({ error: true, uso: null }), "p", 0, AHORA, "Lola").at(-1)).toMatchObject({ tipo: "nota", texto: expect.stringContaining("Lola no pudo contestar") });
  });
  it("todo eso vuelve igual del navegador", () => {
    const lineas: Linea[] = [
      { tipo: "cliente", texto: "¿Hay casas?", en: AHORA },
      ...lineasDeTurno(
        turno({
          uso: { casas: [{ id: "1", codigo: "DP-1", titulo: "Casa", zona: null, nombrada: true }], sabe: [{ tema: "t", respuesta: "r" }], agenda: true, teLoPaso: false },
          opciones: [{ id: "vis:-:1", titulo: "Mar 20", detalle: "Casa" }],
          fotos: [{ url: "https://f/1.jpg", pie: "" }],
          porRevisar: "Cuesta $987.",
          avisos: ["aviso"],
          accionAgenda: "propuesto",
        }),
        "¿Hay casas?",
        0,
        AHORA,
        "Patty",
      ),
    ];
    const p = { ...base(0), calificaciones: {}, lineas, quien: "c1", casa: "1" };
    expect(leerPrueba(serializarPrueba(p, AHORA), AHORA)).toEqual(p);
  });
  it("lo guardado que no cuadra se descarta: una foto que no es https o un uso a medias", () => {
    const con = (linea: object) => JSON.stringify({ ...JSON.parse(serializarPrueba(base(1), AHORA)), lineas: [linea], calificaciones: {} });
    expect(leerPrueba(con({ tipo: "fotos", fotos: [{ url: "javascript:alert(1)", pie: "" }] }), AHORA)).toBeNull();
    expect(leerPrueba(con({ tipo: "asistente", id: "r1", texto: "t", pregunta: "p", uso: { casas: "x" } }), AHORA)).toBeNull();
    expect(leerPrueba(con({ tipo: "asistente", id: "r1", texto: "t", pregunta: "p" }), AHORA)).not.toBeNull();
  });
  it("una prueba guardada antes de que hubiera con quién hablar se sigue leyendo", () => {
    const { quien: _q, casa: _c, ...vieja } = JSON.parse(serializarPrueba(base(1), AHORA)) as Record<string, unknown>;
    expect(leerPrueba(JSON.stringify(vieja), AHORA)).toEqual(base(1));
  });
});

describe("las pruebas anteriores", () => {
  const DIA = 24 * 3600_000;
  it("empezar otra guarda la que estaba, la más nueva primero; una vacía no se guarda", () => {
    const una = sumarAnterior([], base(1), AHORA);
    const dos = sumarAnterior(una, base(2), AHORA + 1000);
    expect(dos.map((p) => p.en)).toEqual([AHORA + 1000, AHORA]);
    expect(sumarAnterior(dos, PRUEBA_VACIA, AHORA + 2000)).toEqual(dos);
    expect(leerAnteriores(serializarAnteriores(dos), AHORA + 2000)).toEqual(dos);
  });
  it("se guardan las últimas diez, un mes", () => {
    let lista = sumarAnterior([], base(1), AHORA);
    for (let i = 1; i <= 14; i++) lista = sumarAnterior(lista, base(1), AHORA + i);
    expect(lista).toHaveLength(MAX_ANTERIORES);
    expect(lista[0]!.en).toBe(AHORA + 14);
    expect(leerAnteriores(serializarAnteriores(sumarAnterior([], base(1), AHORA)), AHORA + 31 * DIA)).toEqual([]);
  });
  it("abrir una deja en la lista la que estaba, sin botar ninguna otra", () => {
    let lista: ReturnType<typeof sumarAnterior> = [];
    for (let i = 0; i < MAX_ANTERIORES; i++) lista = sumarAnterior(lista, base(1), AHORA + i);
    const cambiada = cambiarPor(lista, lista[4]!, base(2), AHORA + 100);
    expect(cambiada.map((p) => p.en)).toEqual([AHORA + 100, ...lista.filter((_, i) => i !== 4).map((p) => p.en)]);
    expect(cambiarPor(lista, lista[4]!, PRUEBA_VACIA, AHORA + 100)).toHaveLength(MAX_ANTERIORES - 1);
  });
  it("una dañada no se lleva a las demás", () => {
    const texto = JSON.stringify([...JSON.parse(serializarAnteriores(sumarAnterior([], base(1), AHORA))), { v: 1, en: AHORA, lineas: "x" }, 3]);
    expect(leerAnteriores(texto, AHORA)).toHaveLength(1);
    expect(leerAnteriores("nada", AHORA)).toEqual([]);
    expect(leerAnteriores(null, AHORA)).toEqual([]);
  });
  it("al abrir: la de hoy sigue donde iba; la de ayer pasa a las anteriores en vez de perderse", () => {
    const guardada = serializarPrueba(base(2), AHORA);
    expect(alAbrir(guardada, null, AHORA + 1000)).toEqual({ prueba: base(2), anteriores: [] });
    const manana = alAbrir(guardada, null, AHORA + DIA);
    expect(manana.prueba).toEqual(PRUEBA_VACIA);
    expect(manana.anteriores).toEqual([{ ...base(2), en: AHORA }]);
    expect(alAbrir(null, null, AHORA)).toEqual({ prueba: PRUEBA_VACIA, anteriores: [] });
  });
  it("cada una en una línea: cuántos mensajes y cómo salió", () => {
    const lineas: Linea[] = [{ tipo: "cliente", texto: "Hola" }, { tipo: "asistente", id: "r1", texto: "Hola", pregunta: "Hola" }, { tipo: "cliente", texto: "¿Precio?" }];
    expect(resumenAnterior({ ...base(0), lineas, calificaciones: { r1: { valor: "bien" } }, nota: null })).toBe("2 mensajes · 1 bien, 0 por mejorar");
    expect(resumenAnterior({ ...base(0), lineas: lineas.slice(0, 1), calificaciones: {}, nota: null })).toBe("1 mensaje · sin calificar");
  });
});
