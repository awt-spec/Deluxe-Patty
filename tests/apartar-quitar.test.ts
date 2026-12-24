import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { desempacarPropuesta, revisarOperaciones, type OperacionApartarCruda } from "../lib/agenda/apartar-ia";
import { procesarMensaje } from "../lib/asistente/procesar";
import type { Corredor } from "../lib/datos/tipos";
import { esRutaDelPanel } from "../lib/panel/markdown";
import { hablarConPatty } from "../lib/panel/patty";
import { corredorBase, entrante, PATRICIA, repoEnMemoria } from "./dobles";

vi.mock("server-only", () => ({}));

// Lo que pasa de verdad con la agenda cuando la corredora pide apartar o quitar por WhatsApp o en el chat de Patty: qué
// queda guardado, qué se borra y qué se le contesta. Las frases están en apartar-frases.test.ts.

const CR = "America/Costa_Rica";
// Miércoles 23 de diciembre de 2026, 9:00 a. m. en Costa Rica: mañana es jueves 24 y el viernes es 25.
const AHORA = new Date("2026-12-23T15:00:00Z");
const CONSUMO = { tokensEntrada: 10, tokensSalida: 5, costoUsd: 0.0001 };

interface Fila {
  id: string;
  corredor_id: string;
  inicio: Date;
  fin: Date;
  motivo: string | null;
}

/** «24» o «24 14-16»: el rato de ese día de diciembre en hora de Costa Rica. */
function rato(dicho: string, motivo: string | null = null, corredor_id = "c1"): Omit<Fila, "id"> {
  const [dias, horas] = dicho.split(" ");
  const [a, b] = dias.split("..").map(Number);
  const [h1, h2] = horas ? horas.split("-").map(Number) : [0, 24];
  return { corredor_id, motivo, inicio: new Date(Date.UTC(2026, 11, a, h1 + 6)), fin: new Date(Date.UTC(2026, 11, b ?? a, h2 + 6)) };
}
/** Al revés: lo guardado, para comparar. */
const dicho = (f: Pick<Fila, "inicio" | "fin">) => `${f.inicio.toISOString().slice(0, 16)} → ${f.fin.toISOString().slice(0, 16)}`;

/** Bloqueos por corredor, como en la base: cada lectura y cada borrado filtra por el corredor que le pasan. */
function preparar(ratos: Omit<Fila, "id">[] = [], ops: OperacionApartarCruda[] | Error = [], cambios: Partial<Corredor> = {}) {
  const corredor: Corredor = { ...corredorBase(), ...cambios };
  const db = repoEnMemoria(corredor);
  let n = 0;
  const filas: Fila[] = ratos.map((r) => ({ ...r, id: `r${++n}` }));
  const pedidos: string[] = [];
  Object.assign(db.repo, {
    crearBloqueo: async (c: string, inicio: Date, fin: Date, motivo: string | null) => {
      pedidos.push(c);
      filas.push({ id: `r${++n}`, corredor_id: c, inicio, fin, motivo });
    },
    bloqueosEntre: async (c: string, desde: Date, hasta: Date) => {
      pedidos.push(c);
      return filas.filter((f) => f.corredor_id === c && f.inicio < hasta && f.fin > desde).map(({ id, inicio, fin, motivo }) => ({ id, inicio, fin, motivo }));
    },
    quitarBloqueos: async (c: string, ids: string[]) => {
      pedidos.push(c);
      for (const id of ids) {
        const i = filas.findIndex((f) => f.id === id && f.corredor_id === c);
        if (i >= 0) filas.splice(i, 1);
      }
    },
  });
  const agenda = db.repo.datosAgenda;
  db.repo.datosAgenda = async (c, desde, hasta) => ({ ...(await agenda(c, desde, hasta)), bloqueos: filas.filter((f) => f.corredor_id === c && f.inicio < hasta && f.fin > desde) });
  const entenderApartado = vi.fn(async () => {
    if (ops instanceof Error) throw ops;
    return { operaciones: ops, consumo: CONSUMO };
  });
  const conversar = vi.fn();
  return { corredor, db, filas, pedidos, entenderApartado, conversar, propias: () => filas.filter((f) => f.corredor_id === "c1").map(dicho) };
}
type Preparado = ReturnType<typeof preparar>;

async function porWhatsApp(p: Preparado, texto: string) {
  const enviados: string[] = [];
  const deps = {
    repo: p.db.repo,
    cerebro: { entenderApartado: p.entenderApartado, analizar: async () => ({ texto: "Análisis", consumo: CONSUMO }) } as never,
    whatsapp: { texto: async (_p: string, _a: string, t: string) => (enviados.push(t), "wamid.x"), plantilla: async () => "wamid.p" } as never,
    plantillaAviso: "aviso",
    plantillaRecordatorio: "rec",
    registrar: () => {},
    ahora: () => AHORA,
  };
  const r = await procesarMensaje(deps, entrante(texto, { telefono: PATRICIA, timestamp: AHORA }));
  return { accion: r.tipo === "corredor" ? r.accion : r.tipo, texto: enviados.at(-1) ?? "" };
}

const conPatty = (p: Preparado, texto: string, opciones = {}) =>
  hablarConPatty(
    { repo: p.db.repo, cerebro: { entenderApartado: p.entenderApartado, conversarConCorredor: p.conversar }, whatsapp: {}, registrar: () => {} } as never,
    { rpc: async () => ({ data: true, error: null }) } as never,
    p.corredor,
    [],
    texto,
    "/panel",
    [],
    opciones,
  );

/** Las frases que se le ofrecen para copiar («quita lo del …»). */
const frases = (t: string) => [...t.matchAll(/«((?:apartar|quitar?) [^»]+)»/g)].map((m) => m[1]);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AHORA);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("apartar guarda el día que dijo", () => {
  it.each([
    ["apartar mañana", "24"],
    ["no puedo mañana", "24"],
    ["apártame mañana", "24"],
    ["apartar tiempo mañana", "24"],
    ["apartar mañana a las 10", "24 10-11"],
    ["apartar mañana en la mañana", "24 7-12"],
    ["apartar en la mañana", "23 7-12"],
    ["el viernes en la tarde no atiendo", "25 12-18"],
    ["Aparte del 28 al 30", "28..30"],
  ])("«%s», por WhatsApp y con Patty, sin IA", async (texto, esperado) => {
    const guardado = [dicho(rato(esperado))];
    const [w, p] = [preparar(), preparar()];
    expect((await porWhatsApp(w, texto)).accion).toBe("bloqueo");
    expect(w.propias()).toEqual(guardado);
    expect(await conPatty(p, texto)).toMatchObject({ ok: true, cambio: true });
    expect(p.propias()).toEqual(guardado);
    expect(w.entenderApartado).not.toHaveBeenCalled();
    expect(p.entenderApartado).not.toHaveBeenCalled();
  });
});

describe("quitar por WhatsApp", () => {
  it.each(["borra el bloqueo del viernes", "elimina lo del viernes", "cancela lo del viernes", "desbloquea el viernes", "al final sí puedo el viernes", "quite lo del viernes por favor"])(
    "«%s» quita solo lo de ese día y de ese corredor, y no aparta nada",
    async (texto) => {
      const p = preparar([rato("25", "Paseo"), rato("24"), rato("28 8-10"), rato("25", "de otro", "c2")]);
      const r = await porWhatsApp(p, texto);
      expect(r.accion).toBe("bloqueo");
      expect(p.filas.map((f) => f.id)).toEqual(["r2", "r3", "r4"]);
      expect(r.texto).toContain("Quité 1 rato apartado");
      expect(r.texto).toContain("Viernes 25 de diciembre, todo el día (Paseo)");
      expect(new Set(p.pedidos)).toEqual(new Set(["c1"]));
      expect(p.entenderApartado).not.toHaveBeenCalled();
      // «Si me equivoqué…»: la frase que ofrece lo vuelve a dejar igual.
      await porWhatsApp(p, frases(r.texto)[0]);
      expect(p.propias()).toContain(dicho(rato("25")));
    },
  );

  it("si no hay nada apartado ese día lo dice, y no toca lo demás", async () => {
    const p = preparar([rato("24"), rato("25", null, "c2")]);
    const r = await porWhatsApp(p, "borra el bloqueo del viernes");
    expect(r).toEqual({ accion: "ayuda", texto: "No tienes nada apartado el viernes 25 de diciembre. Las visitas se cancelan en la Agenda." });
    expect(p.filas).toHaveLength(2);
    expect((await porWhatsApp(p, "quita lo del viernes de 2 a 4")).texto).toBe("No tienes nada apartado el viernes 25 de diciembre, de 2 p. m. a 4 p. m. Las visitas se cancelan en la Agenda.");
  });

  it("lo que dura más que lo pedido no se parte ni se quita: dice cómo, y esa frase sí lo quita", async () => {
    const p = preparar([rato("24..26", "Vacaciones")]);
    const r = await porWhatsApp(p, "al final sí puedo el viernes");
    expect(r.accion).toBe("ayuda");
    expect(p.filas).toHaveLength(1);
    expect(r.texto).toContain("No quité nada");
    expect(r.texto).toContain("Vacaciones");
    await porWhatsApp(p, frases(r.texto)[0]);
    expect(p.filas).toEqual([]);
  });

  it("«el bloqueo» con dos ratos ese día pregunta cuál; «lo del viernes» quita los dos", async () => {
    const dos = () => preparar([rato("25 8-10", "Banco"), rato("25 14-16", "Dentista")]);
    const p = dos();
    const r = await porWhatsApp(p, "borra el bloqueo del viernes");
    expect(r.accion).toBe("ayuda");
    expect(r.texto).toContain("¿Cuál quito?");
    expect(r.texto).toMatch(/Banco[^]*Dentista/);
    expect(p.filas).toHaveLength(2);
    await porWhatsApp(p, frases(r.texto)[0]);
    expect(p.propias()).toEqual([dicho(rato("25 14-16"))]);
    const todo = dos();
    expect((await porWhatsApp(todo, "borra lo del viernes")).texto).toContain("Quité 2 ratos apartados");
    expect(todo.filas).toEqual([]);
  });

  it("«en la tarde» deja la mañana como estaba", async () => {
    const p = preparar([rato("25 8-10"), rato("25 14-16")]);
    await porWhatsApp(p, "libera el viernes en la tarde");
    expect(p.propias()).toEqual([dicho(rato("25 8-10"))]);
  });

  it("«ya no tengo dentista mañana» quita lo que dice dentista; si lo apartado dice otra cosa, pregunta", async () => {
    const p = preparar([rato("24 8-10", "Banco"), rato("24 14-16", "Dentista")]);
    await porWhatsApp(p, "ya no tengo dentista mañana");
    expect(p.filas.map((f) => f.motivo)).toEqual(["Banco"]);
    const r = await porWhatsApp(p, "ya no tengo dentista mañana");
    expect(r.texto).toContain("No veo «dentista»");
    expect(p.filas.map((f) => f.motivo)).toEqual(["Banco"]);
  });

  it("sin decir el día muestra lo que hay y no quita nada", async () => {
    const p = preparar([rato("24"), rato("28 8-10", "Banco")]);
    const r = await porWhatsApp(p, "quita lo que aparté");
    expect(r.accion).toBe("ayuda");
    expect(r.texto).toMatch(/¿Cuál quito\?[^]*jueves 24[^]*Banco/i);
    expect(p.filas).toHaveLength(2);
  });

  it.each(["cancela la de mañana", "borra esa casa", "quita el precio del anuncio", "¿qué tengo mañana?", "mañana le escribo a Laura"])(
    "«%s» no es de la agenda: sigue como pregunta normal y no toca lo apartado",
    async (texto) => {
      const p = preparar([rato("24", "Paseo")]);
      expect(await porWhatsApp(p, texto)).toEqual({ accion: "analisis", texto: "Análisis" });
      expect(p.filas).toHaveLength(1);
      expect(p.pedidos).toEqual([]);
      expect(p.entenderApartado).not.toHaveBeenCalled();
    },
  );

  it("si la base falla no se borra nada, se le dice, y el registro no lleva lo que escribió", async () => {
    const registro = vi.spyOn(console, "error").mockImplementation(() => {});
    const p = preparar([rato("25", "Dentista")]);
    p.db.repo.quitarBloqueos = async () => Promise.reject(new Error("se cayó con el Dentista"));
    const r = await porWhatsApp(p, "borra lo del viernes");
    expect(r.accion).toBe("ayuda");
    expect(r.texto).toContain("No pude quitarlo ahora");
    expect(p.filas).toHaveLength(1);
    expect(JSON.stringify(registro.mock.calls)).toContain("error_quitar_whatsapp");
    expect(JSON.stringify(registro.mock.calls)).not.toMatch(/dentista/i);
  });
});

describe("ante la duda, por WhatsApp se pregunta y no se guarda", () => {
  it.each([
    ["tengo médico mañana", "¿A qué hora es lo del jueves 24 de diciembre?"],
    ["apartar el viernes 24", "El 24 de diciembre es jueves, no viernes."],
    ["resérvame un rato mañana", "¿Qué rato del jueves 24 de diciembre aparto?"],
    ["libérame el viernes", "¿Quieres apartar ese tiempo o quitar lo que tienes apartado?"],
  ])("«%s»", async (texto, pregunta) => {
    const p = preparar([rato("25", "Paseo")]);
    const r = await porWhatsApp(p, texto);
    expect(r.accion).toBe("ayuda");
    expect(r.texto).toContain(pregunta);
    expect(p.filas).toHaveLength(1);
    expect(p.entenderApartado).not.toHaveBeenCalled();
    // Cada frase que se le ofrece se entiende a la primera.
    expect(frases(r.texto).length).toBeGreaterThan(1);
    for (const f of frases(r.texto)) expect((await porWhatsApp(preparar([rato("25", "Paseo")]), f)).accion, f).toBe("bloqueo");
  });
});

describe("cuando hace falta la IA, tampoco se hace lo contrario", () => {
  const VARIOS = "borra lo del viernes y lo del lunes";

  it("si la IA devuelve apartar para algo que pide quitar, no se guarda y se pregunta", async () => {
    const p = preparar([rato("25"), rato("28")], [{ tipo: "apartar", desde: "2026-12-25", rato: "todo" }, { tipo: "apartar", desde: "2026-12-28", rato: "todo" }]);
    const r = await porWhatsApp(p, VARIOS);
    expect(p.entenderApartado).toHaveBeenCalledOnce();
    expect(r.accion).toBe("ayuda");
    expect(p.filas.map((f) => f.id)).toEqual(["r1", "r2"]);
  });

  it("si la entiende bien, quita los dos y nada más", async () => {
    const p = preparar([rato("25"), rato("26"), rato("28")], [{ tipo: "quitar", desde: "2026-12-25" }, { tipo: "quitar", desde: "2026-12-28" }]);
    const r = await porWhatsApp(p, VARIOS);
    expect(r.accion).toBe("bloqueo");
    expect(p.filas.map((f) => f.id)).toEqual(["r2"]);
    // Le cuenta cuáles eran, para que lo note si no era eso.
    expect(r.texto).toMatch(/Quité 2 ratos apartados\.[^]*• Viernes 25[^]*• Lunes 28[^]*Ya se pueden agendar visitas ahí[^]*«apartar»/);
  });

  it("más de diez de una vez se quitan en el panel, viéndolos", async () => {
    const p = preparar(Array.from({ length: 11 }, (_, i) => rato(`25 ${i + 8}-${i + 9}`)), [{ tipo: "quitar", desde: "2026-12-25" }, { tipo: "quitar", desde: "2026-12-28" }]);
    const r = await porWhatsApp(p, VARIOS);
    expect(r).toEqual({ accion: "ayuda", texto: "Son 11 ratos: para no quitar de más, revísalos en el panel, en Agenda → Apartar tiempo." });
    expect(p.filas).toHaveLength(11);
  });

  it("lo que se repite: quita esos días y no los que están en medio", async () => {
    // 32 de diciembre es 1 de enero (viernes); el 26, sábado.
    const p = preparar([rato("25"), rato("26", "Paseo"), rato("32 8-10"), rato("39", "Ya es otro mes")], [
      { tipo: "quitar", desde: "2026-12-25", hasta: "2027-01-01", repetir: { dias_semana: [5], hasta: "2027-01-01" } },
    ]);
    const r = await porWhatsApp(p, "quita lo de los viernes hasta el 1 de enero");
    expect(r.texto).toContain("Quité 2 ratos apartados");
    expect(p.filas.map((f) => f.id)).toEqual(["r2", "r4"]);
    const sinFin = preparar([rato("25")], [{ tipo: "quitar", desde: "2026-12-25", repetir: { dias_semana: [5], hasta: "" } }]);
    expect((await porWhatsApp(sinFin, "quita lo de los viernes")).texto).toContain("No entendí hasta cuándo se repite");
    expect(sinFin.filas).toHaveLength(1);
  });

  it("lo que dura más que el día pedido se queda y se le cuenta", async () => {
    const p = preparar([rato("24..26", "Vacaciones"), rato("28")], [{ tipo: "quitar", desde: "2026-12-25" }, { tipo: "quitar", desde: "2026-12-28" }]);
    const r = await porWhatsApp(p, VARIOS);
    expect(p.filas.map((f) => f.motivo)).toEqual(["Vacaciones"]);
    expect(r.texto).toMatch(/sigue apartado[^]*Vacaciones/);
  });

  it("cambiar un rato por otro el mismo día no borra el nuevo", async () => {
    const ops: OperacionApartarCruda[] = [{ tipo: "quitar", desde: "2026-12-24" }, { tipo: "apartar", desde: "2026-12-24", rato: "horas", hora_inicio: "14:00", hora_fin: "16:00" }];
    const p = preparar([rato("24")], ops);
    await porWhatsApp(p, "quita lo de mañana y aparta mañana de 2 a 4 pm");
    // Mañana entero ya cubría de 2 a 4: antes de quitarlo hay que dejar ese rato apartado.
    expect(p.propias()).toEqual([dicho(rato("24 14-16"))]);
    const q = preparar([rato("24 8-10")], ops);
    await porWhatsApp(q, "quita lo de mañana y aparta mañana de 2 a 4 pm");
    expect(q.propias()).toEqual([dicho(rato("24 14-16"))]);
    // Sin decir «aparta»: solo la IA sabe que pide las dos cosas.
    const r = preparar([rato("24")], ops);
    await porWhatsApp(r, "mañana ya puedo, menos de 2 a 4");
    expect(r.propias()).toEqual([dicho(rato("24 14-16"))]);
  });

  it("lo que ya estaba apartado y no se quita, no se repite", async () => {
    const p = preparar([rato("25"), rato("29", "Paseo")], [{ tipo: "apartar", desde: "2026-12-29", rato: "todo" }, { tipo: "quitar", desde: "2026-12-25" }]);
    const r = await porWhatsApp(p, "el martes no puedo y quita lo del viernes");
    expect(p.propias()).toEqual([dicho(rato("29"))]);
    expect(r.texto).toMatch(/^Listo\. Quité 1 rato apartado\.[^]*Esto ya estaba apartado:\n• Martes 29/);
    const solo = preparar([rato("28"), rato("29")], [{ tipo: "apartar", desde: "2026-12-28", rato: "todo" }, { tipo: "apartar", desde: "2026-12-29", rato: "todo" }]);
    expect((await porWhatsApp(solo, "no puedo el lunes ni el martes")).texto).toBe("Eso ya estaba apartado.");
    expect(solo.filas).toHaveLength(2);
  });

  it("si se cae al quitar, lo dice, no pierde nada, y al repetirlo termina", async () => {
    const registro = vi.spyOn(console, "error").mockImplementation(() => {});
    const p = preparar([rato("24")], [{ tipo: "quitar", desde: "2026-12-24" }, { tipo: "apartar", desde: "2026-12-24", rato: "horas", hora_inicio: "14:00", hora_fin: "16:00" }]);
    const quitar = p.db.repo.quitarBloqueos!;
    p.db.repo.quitarBloqueos = async () => Promise.reject(new Error("caída"));
    const r = await porWhatsApp(p, "mañana ya puedo, menos de 2 a 4");
    expect(r.texto).toMatch(/Aparté 1 rato\.[^]*No pude terminar lo demás/);
    expect(p.propias()).toEqual([dicho(rato("24")), dicho(rato("24 14-16"))]);
    expect(registro).toHaveBeenCalled();
    p.db.repo.quitarBloqueos = quitar;
    expect((await porWhatsApp(p, "mañana ya puedo, menos de 2 a 4")).texto).toMatch(/Quité 1 rato apartado\.[^]*Esto ya estaba apartado:\n• Jueves 24[^\n]*2:00 a 4:00/);
    expect(p.propias()).toEqual([dicho(rato("24 14-16"))]);
  });

  it("si se cae antes de hacer nada, no dice que lo hizo", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const p = preparar([rato("25"), rato("28")], [{ tipo: "quitar", desde: "2026-12-25" }, { tipo: "quitar", desde: "2026-12-28" }]);
    p.db.repo.quitarBloqueos = async () => Promise.reject(new Error("caída"));
    const r = await porWhatsApp(p, VARIOS);
    expect(r).toEqual({ accion: "ayuda", texto: "No pude quitarlo ahora. Inténtalo de nuevo o hazlo en el panel, en Agenda → Apartar tiempo." });
    expect(p.filas).toHaveLength(2);
  });

  it.each([
    ["la IA se cae", (): Preparado => preparar([rato("25"), rato("28")], new Error("caída"))],
    ["no hay presupuesto", () => preparar([rato("25"), rato("28")])],
  ])("%s: no aparta ni quita a medias", async (caso, armar) => {
    const registro = vi.spyOn(console, "error").mockImplementation(() => {});
    const p = armar();
    if (caso === "no hay presupuesto") p.db.costoDia.usd = 99;
    const r = await porWhatsApp(p, VARIOS);
    expect(r.accion).toBe("ayuda");
    expect(p.filas.map((f) => f.id)).toEqual(["r1", "r2"]);
    expect(JSON.stringify(registro.mock.calls)).not.toMatch(/viernes/);
  });
});

describe("en el chat de Patty", () => {
  const propuesta = (texto: string) => {
    const enlace = /\]\((\/panel\/agenda\/bloquear\?p=([^)]+))\)/.exec(texto);
    if (!enlace) return null;
    expect(esRutaDelPanel(enlace[1])).toBe(true);
    return desempacarPropuesta(enlace[2]);
  };

  it.each([{}, { simular: true }])("«borra el bloqueo del viernes» propone quitarlo y no toca nada, sin IA (%o)", async (opciones) => {
    const p = preparar([rato("25", "Paseo"), rato("25", "de otro", "c2")]);
    const r = await conPatty(p, "borra el bloqueo del viernes", opciones);
    if (!r.ok) throw new Error(r.motivo);
    expect(r.texto).toContain("- Viernes 25 de diciembre, todo el día (Paseo)");
    expect(r.texto).not.toContain("de otro");
    expect(r.texto).toContain("Todavía no lo quité");
    expect(r.cambio).toBeUndefined();
    expect(propuesta(r.texto)).toMatchObject({ texto: "borra el bloqueo del viernes", ops: [{ tipo: "quitar", desde: "2026-12-25", hasta: "2026-12-25" }] });
    expect(p.filas).toHaveLength(2);
    expect(p.entenderApartado).not.toHaveBeenCalled();
    expect(p.conversar).not.toHaveBeenCalled();
  });

  it("si no hay nada ese día lo dice, sin botón", async () => {
    const r = await conPatty(preparar([rato("24")]), "quita lo del viernes");
    expect(r).toEqual({ ok: true, texto: "No tienes nada apartado el viernes 25 de diciembre. Las visitas se cancelan en la [Agenda](/panel/agenda)." });
  });

  it("si falta la hora, pregunta y lleva a contestarlo en Apartar tiempo", async () => {
    const p = preparar();
    const r = await conPatty(p, "tengo médico mañana");
    if (!r.ok) throw new Error(r.motivo);
    expect(r.texto).toContain("¿A qué hora es lo del jueves 24 de diciembre?");
    expect(propuesta(r.texto)?.ops).toMatchObject([{ tipo: "duda", opciones: ["En la mañana", "En la tarde", "Todo el día"] }]);
    expect(p.filas).toEqual([]);
  });

  it("el enlace abierto otro día sigue siendo del día que dijo, sin preguntas ni avisos", async () => {
    const r = await conPatty(preparar([rato("24")]), "quita lo de mañana");
    const { texto, ops } = propuesta(r.ok ? r.texto : "")!;
    const alDiaSiguiente = new Date("2026-12-24T13:00:00Z");
    const revisado = revisarOperaciones(ops, { ahora: alDiaSiguiente, zona: CR, texto });
    expect(revisado.quitar.map((q) => q.desde)).toEqual(["2026-12-24"]);
    expect([revisado.dudas, revisado.notas]).toEqual([[], []]);
  });

  it("si no puede leer lo apartado lo dice, y el registro no lleva lo que escribió", async () => {
    const registro = vi.spyOn(console, "error").mockImplementation(() => {});
    const p = preparar([rato("25")]);
    p.db.repo.bloqueosEntre = async () => Promise.reject(new Error("borra el bloqueo del viernes"));
    expect(await conPatty(p, "borra el bloqueo del viernes")).toMatchObject({ ok: false, motivo: expect.stringContaining("No pude leer lo que tienes apartado") });
    expect(JSON.stringify(registro.mock.calls)).not.toContain("viernes");
  });
});
