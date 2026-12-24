import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Resultado } from "@/lib/panel/resultado";
import { BaseMemoria } from "./base-memoria";
import { ID, estado, formulario } from "./entorno";

// Dueños directos: mover de etapa, descartar, marcar como corredor, anotar su teléfono y pasarlo a Mis casas. Todo se puede deshacer
// y nada pisa lo que se hizo en otra pestaña o en el teléfono.

vi.mock("next/navigation", () => import("./mocks/navegacion"));
vi.mock("next/cache", () => import("./mocks/cache"));
vi.mock("next/headers", () => import("./mocks/headers"));
vi.mock("@/lib/panel/sesion", () => import("./mocks/sesion"));
vi.mock("@/lib/supabase/admin", () => import("./mocks/admin"));
vi.mock("@/lib/asistente/dependencias", () => import("./mocks/dependencias"));

const { moverDueno, descartarDueno, esCorredor, deshacerDueno, guardarDueno, pasarAMisCasas, textoDelDueno } = await import("@/app/panel/duenos/acciones");
const { agregarCorredores, quitarCorredor, deshacerConocido } = await import("@/app/panel/duenos/corredores/acciones");

const ANA = "70000000-0000-4000-8000-000000000001";
const AJENO = "70000000-0000-4000-8000-000000000002";
const FIRMADA = "70000000-0000-4000-8000-000000000003";
const HACE_12_DIAS = "2026-12-11T22:38:00+00:00";

const lead = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  corredor_id: ID.deluxe,
  e24_id: `e24-${id.slice(-3)}`,
  url: "https://www.encuentra24.com/costa-rica-es/bienes-raices-venta-de-propiedades-casas/casa/123",
  titulo: "Vendo mi casa en Escazú, con lote de 600 m2",
  zona: "San José provincia, Escazú, San Rafael",
  precio: 350000,
  moneda: "USD",
  habitaciones: 3,
  m2_construccion: 220,
  descripcion: "Vendo mi casa, trato directo, sin corredores.",
  nombre_anunciante: "Ana Mora",
  anunciante_e24_id: null,
  telefono: null,
  notas: null,
  es_dueno: true,
  puntaje: 90,
  senales: [{ tipo: "pro", texto: "Habla en primera persona" }],
  estado_contacto: "nuevo",
  estado_at: HACE_12_DIAS,
  created_at: HACE_12_DIAS,
  propiedad_id: null,
  ...extra,
});

let base: BaseMemoria;
const armar = (tablas: Record<string, Record<string, unknown>[]>) => {
  base = new BaseMemoria({ leads_duenos: [lead(ANA), lead(AJENO, { corredor_id: ID.otro }), lead(FIRMADA, { estado_contacto: "captado" })], corredores_bloqueados: [], propiedades: [], anuncios_e24: [], ...tablas }, ID.deluxe);
  estado.admin = base.backend;
  estado.sesion = { corredor: { id: ID.deluxe, activo: true, nombre: "Deluxe", zona_horaria: "America/Costa_Rica" }, usuario: { id: ID.usuario, email: "patricia@ejemplo.com" }, supabase: base.sesion };
};
const con = (extra: Record<string, unknown>) => armar({ leads_duenos: [lead(ANA, extra), lead(AJENO, { corredor_id: ID.otro })] });
const ana = () => base.tablas.leads_duenos.find((l) => l.id === ANA)!;
const casas = () => base.tablas.propiedades.filter((c) => c.corredor_id === ID.deluxe);

/** El aviso de algo que salió bien; si no, la prueba cuenta por qué. */
function bienDe(r: Resultado) {
  if (!r.ok) throw new Error(`Se esperaba que saliera bien: ${r.error}`);
  return r;
}
function malDe(r: Resultado) {
  if (r.ok) throw new Error(`Se esperaba un error y salió bien: ${r.aviso}`);
  return r;
}
/** Lo que hace el botón Deshacer del aviso flotante. */
const deshacer = (r: Resultado, accion = deshacerDueno) => accion(formulario(bienDe(r).deshacer!));

beforeEach(() => armar({}));

describe("mover a un dueño de etapa", () => {
  it("avanza, dice adónde pasó y con Deshacer queda igual que antes, también la fecha", async () => {
    const antes = { ...ana() };
    const r = bienDe(await moverDueno(formulario({ lead: ANA, desde: "nuevo", estado: "contactado" })));
    expect(r.aviso).toBe("Ana Mora pasó a «Les escribí».");
    expect(ana().estado_contacto).toBe("contactado");
    expect(ana().estado_at).not.toBe(HACE_12_DIAS);
    bienDe(await deshacer(r));
    expect({ ...ana(), updated_at: undefined }).toEqual({ ...antes, updated_at: undefined });
  });

  it("también vuelve a Encontrados (antes se quedaba donde estaba, sin decir nada)", async () => {
    con({ estado_contacto: "respondio" });
    bienDe(await moverDueno(formulario({ lead: ANA, desde: "respondio", estado: "nuevo" })));
    expect(ana().estado_contacto).toBe("nuevo");
  });

  it("si en otra pestaña ya avanzó, no lo devuelve: dice en qué va", async () => {
    con({ estado_contacto: "respondio" });
    const r = malDe(await moverDueno(formulario({ lead: ANA, desde: "nuevo", estado: "contactado" })));
    expect(r.error).toBe("Ana Mora ya va en «Respondieron». Actualicé la lista.");
    expect(ana().estado_contacto).toBe("respondio");
  });

  it("si cambió justo entre leer y guardar, tampoco lo pisa", async () => {
    base.antes["update leads_duenos"] = () => Object.assign(ana(), { estado_contacto: "visitada" });
    malDe(await moverDueno(formulario({ lead: ANA, desde: "nuevo", estado: "contactado" })));
    expect(ana().estado_contacto).toBe("visitada");
  });

  it("tocarlo dos veces no es un error", async () => {
    con({ estado_contacto: "contactado" });
    expect(bienDe(await moverDueno(formulario({ lead: ANA, desde: "nuevo", estado: "contactado" }))).aviso).toBe("Ana Mora ya estaba en «Les escribí».");
  });

  it("a Publicadas sin una casa pregunta antes", async () => {
    con({ estado_contacto: "captado" });
    const pedido = { lead: ANA, desde: "captado", estado: "publicada" };
    expect(malDe(await moverDueno(formulario(pedido))).seguir).toBe("Marcarla igual");
    expect(ana().estado_contacto).toBe("captado");
    bienDe(await moverDueno(formulario({ ...pedido, seguro: "si" })));
    expect(ana().estado_contacto).toBe("publicada");
  });

  it("una etapa que no existe no se guarda", async () => {
    malDe(await moverDueno(formulario({ lead: ANA, desde: "nuevo", estado: "descartado" })));
    malDe(await moverDueno(formulario({ lead: ANA, desde: "nuevo", estado: "<script>" })));
    expect(ana().estado_contacto).toBe("nuevo");
  });

  it("deshacer no pisa un cambio de después", async () => {
    const r = await moverDueno(formulario({ lead: ANA, desde: "nuevo", estado: "contactado" }));
    Object.assign(ana(), { estado_contacto: "respondio" });
    expect(malDe(await deshacer(r)).error).toBe("Ana Mora ya va en «Respondieron»: no lo cambié.");
    expect(ana().estado_contacto).toBe("respondio");
  });
});

describe("ya no me interesa", () => {
  it("sale de la lista, el motivo queda en las notas y se recuerda desde qué etapa se cayó", async () => {
    con({ estado_contacto: "visitada", notas: "Prefiere llamadas en la tarde." });
    bienDe(await descartarDueno(formulario({ lead: ANA, desde: "visitada", motivo: "Ya firmó con otra persona" })));
    expect(ana().estado_contacto).toBe("descartado");
    expect(ana().es_dueno).toBe(true);
    expect(ana().notas).toMatch(/^Prefiere llamadas en la tarde\.\nDescartado el \d+ de [a-z]+: Ya firmó con otra persona$/);
    expect(ana().senales).toContainEqual({ tipo: "caida", etapa: "visitada" });
  });

  it("con Deshacer vuelve a su etapa, con su fecha y sus notas de antes", async () => {
    con({ estado_contacto: "visitada", notas: "Prefiere llamadas en la tarde." });
    const antes = { ...ana() };
    const r = await descartarDueno(formulario({ lead: ANA, desde: "visitada", motivo: "No contesta" }));
    bienDe(await deshacer(r));
    expect({ ...ana(), updated_at: undefined }).toEqual({ ...antes, updated_at: undefined });
  });

  it("el motivo es opcional; uno larguísimo se avisa en su campo y no se guarda nada", async () => {
    expect(malDe(await descartarDueno(formulario({ lead: ANA, desde: "nuevo", motivo: "x".repeat(301) }))).campo).toBe("motivo");
    expect(ana().estado_contacto).toBe("nuevo");
    bienDe(await descartarDueno(formulario({ lead: ANA, desde: "nuevo" })));
    expect(ana().notas).toBeNull();
  });

  it("días después se puede recuperar moviéndolo a una etapa", async () => {
    con({ estado_contacto: "descartado", senales: ["Trato directo", { tipo: "caida", etapa: "contactado" }] });
    expect(bienDe(await moverDueno(formulario({ lead: ANA, desde: "descartado", estado: "contactado" }))).aviso).toBe("Ana Mora volvió a «Les escribí».");
    expect(ana().senales).toEqual(["Trato directo"]);
  });

  it("si su casa ya está en Mis casas, pregunta: la casa se queda", async () => {
    con({ estado_contacto: "publicada", propiedad_id: ID.casa });
    const r = malDe(await descartarDueno(formulario({ lead: ANA, desde: "publicada" })));
    expect(r.seguir).toBe("Quitarlo de la lista");
    bienDe(await descartarDueno(formulario({ lead: ANA, desde: "publicada", seguro: "si" })));
    expect(ana().propiedad_id).toBe(ID.casa);
  });
});

describe("es corredor", () => {
  it("con cuenta de Encuentra24 la bloquea; Deshacer lo devuelve y quita el bloqueo", async () => {
    con({ anunciante_e24_id: "u77", telefono: "+50688881234" });
    const r = bienDe(await esCorredor(formulario({ lead: ANA, desde: "nuevo" })));
    expect(r.aviso).toBe("Listo: lo que publique Ana Mora ya no sale como dueño directo.");
    expect(ana()).toMatchObject({ estado_contacto: "descartado", es_dueno: false });
    expect(base.tablas.corredores_bloqueados).toMatchObject([{ corredor_id: ID.deluxe, anunciante_e24_id: "u77", nombre: "Ana Mora", telefono: "+50688881234" }]);
    bienDe(await deshacer(r));
    expect(ana()).toMatchObject({ estado_contacto: "nuevo", es_dueno: true, estado_at: HACE_12_DIAS });
    expect(base.tablas.corredores_bloqueados).toEqual([]);
  });

  it("sin nombre, cuenta ni teléfono dice la verdad y no deja un bloqueo vacío", async () => {
    con({ nombre_anunciante: null });
    expect(bienDe(await esCorredor(formulario({ lead: ANA, desde: "nuevo" }))).aviso).toBe("No tengo su nombre ni su cuenta: solo quité este anuncio.");
    expect(base.tablas.corredores_bloqueados).toEqual([]);
    expect(ana().es_dueno).toBe(false);
  });

  it("un nombre solo («Ana») no se bloquea: escondería a todas las Anas; si hay teléfono, por teléfono", async () => {
    con({ nombre_anunciante: "Ana" });
    expect(bienDe(await esCorredor(formulario({ lead: ANA, desde: "nuevo" }))).aviso).toBe("Solo sé que se llama Ana, y eso no alcanza para reconocerlo: solo quité este anuncio.");
    expect(base.tablas.corredores_bloqueados).toEqual([]);

    con({ nombre_anunciante: "Ana", telefono: "+50688881234" });
    expect(bienDe(await esCorredor(formulario({ lead: ANA, desde: "nuevo" }))).aviso).toBe("Guardé su teléfono: si otro anuncio lo trae, no sale como dueño directo.");
    expect(base.tablas.corredores_bloqueados).toMatchObject([{ telefono: "+50688881234", nombre: "Ana" }]);
  });

  it("si ya lo conocías, solo quita el anuncio y Deshacer no borra a quien ya estaba", async () => {
    armar({ leads_duenos: [lead(ANA, { anunciante_e24_id: "u77" })], corredores_bloqueados: [{ id: "b1", corredor_id: ID.deluxe, nombre: "Ana Mora", telefono: null, empresa: null, anunciante_e24_id: "u77" }] });
    const r = bienDe(await esCorredor(formulario({ lead: ANA, desde: "nuevo" })));
    expect(r.aviso).toBe("Ya estaba en Corredores conocidos: quité también este anuncio.");
    bienDe(await deshacer(r));
    expect(base.tablas.corredores_bloqueados).toHaveLength(1);
    expect(ana().estado_contacto).toBe("nuevo");
  });

  it("si el bloqueo no se pudo guardar, no lo quita de la lista y lo dice", async () => {
    con({ anunciante_e24_id: "u77" });
    base.falla["insert corredores_bloqueados"] = { code: "57014" };
    malDe(await esCorredor(formulario({ lead: ANA, desde: "nuevo" })));
    expect(ana()).toMatchObject({ estado_contacto: "nuevo", es_dueno: true });
  });

  it("si el dueño cambió en otra pestaña, no deja el bloqueo puesto", async () => {
    con({ anunciante_e24_id: "u77" });
    base.antes["update leads_duenos"] = () => Object.assign(ana(), { estado_contacto: "respondio" });
    malDe(await esCorredor(formulario({ lead: ANA, desde: "nuevo" })));
    expect(base.tablas.corredores_bloqueados).toEqual([]);
    expect(ana()).toMatchObject({ estado_contacto: "respondio", es_dueno: true });
  });

  it("recuperado días después, avisa solo si de verdad sigue en Corredores conocidos", async () => {
    const recuperar = async (corredores_bloqueados: Record<string, unknown>[]) => {
      armar({ leads_duenos: [lead(ANA, { estado_contacto: "descartado", es_dueno: false })], corredores_bloqueados });
      const r = bienDe(await moverDueno(formulario({ lead: ANA, desde: "descartado", estado: "nuevo" })));
      expect(ana().es_dueno).toBe(true);
      return r.aviso;
    };
    expect(await recuperar([])).toBe("Ana Mora volvió a «Encontrados».");
    expect(await recuperar([{ id: "b1", corredor_id: ID.deluxe, nombre: "ana mora", telefono: null, anunciante_e24_id: null }])).toBe(
      "Ana Mora volvió a «Encontrados». Sigue en Corredores conocidos: quítalo también de ahí.",
    );
  });
});

describe("la ficha del dueño: teléfono, nombre y notas", () => {
  it("guarda el teléfono con su código de país, el nombre y las notas; Deshacer devuelve lo de antes", async () => {
    con({ notas: "Vieja nota" });
    const r = bienDe(await guardarDueno(formulario({ lead: ANA, telefono: "8888-1234", nombre: "Ana María Mora", notas: "Llamar después de las 5." })));
    expect(ana()).toMatchObject({ telefono: "+50688881234", nombre_anunciante: "Ana María Mora", notas: "Llamar después de las 5." });
    bienDe(await deshacer(r, guardarDueno));
    expect(ana()).toMatchObject({ telefono: null, nombre_anunciante: "Ana Mora", notas: "Vieja nota" });
  });

  it("el aviso se lee bien sin nombre y con uno que termina en punto", async () => {
    con({ nombre_anunciante: null });
    expect(bienDe(await guardarDueno(formulario({ lead: ANA, telefono: "8888-1234" }))).aviso).toBe("Guardé el teléfono de este dueño.");
    expect(bienDe(await guardarDueno(formulario({ lead: ANA, nombre: "Ileana P." }))).aviso).toBe("Guardé el nombre de Ileana P.");
  });

  it("solo toca los campos que vienen: guardar el teléfono no borra las notas", async () => {
    con({ notas: "Vieja nota" });
    bienDe(await guardarDueno(formulario({ lead: ANA, telefono: "+1 305 555 0199" })));
    expect(ana()).toMatchObject({ telefono: "+13055550199", notas: "Vieja nota", nombre_anunciante: "Ana Mora" });
  });

  it("vacío borra; lo que no se entiende se dice en su campo y no guarda nada", async () => {
    con({ telefono: "+50688881234" });
    expect(malDe(await guardarDueno(formulario({ lead: ANA, telefono: "8888", notas: "x" }))).campo).toBe("telefono");
    expect(malDe(await guardarDueno(formulario({ lead: ANA, notas: "x".repeat(2001) }))).campo).toBe("notas");
    expect(malDe(await guardarDueno(formulario({ lead: ANA, nombre: "x".repeat(121) }))).campo).toBe("nombre");
    expect(ana()).toMatchObject({ telefono: "+50688881234", notas: null });
    bienDe(await guardarDueno(formulario({ lead: ANA, telefono: "" })));
    expect(ana().telefono).toBeNull();
  });

  it("si el teléfono es de un corredor conocido, pregunta antes", async () => {
    armar({ corredores_bloqueados: [{ id: "b1", corredor_id: ID.deluxe, nombre: "María Solís", telefono: "+50688881234" }] });
    const r = malDe(await guardarDueno(formulario({ lead: ANA, telefono: "8888 1234" })));
    expect(r).toMatchObject({ seguir: "Guardarlo igual", error: "Ese teléfono está en tus Corredores conocidos (María Solís)." });
    bienDe(await guardarDueno(formulario({ lead: ANA, telefono: "8888 1234", seguro: "si" })));
    expect(ana().telefono).toBe("+50688881234");
  });
});

describe("pasarla a Mis casas", () => {
  it("nace pausada, con la zona que entiende la agenda y sin la descripción del dueño", async () => {
    const r = bienDe(await pasarAMisCasas(formulario({ lead: FIRMADA })));
    expect(casas()).toHaveLength(1);
    const casa = casas()[0]!;
    expect(casa).toMatchObject({ estado: "inactiva", tipo: "casa", operacion: "venta", zona: "San Rafael de Escazú", canton: "Escazú", distrito: "San Rafael", provincia: "San José", precio: 350000, moneda: "USD", m2_construccion: 220 });
    expect(casa.descripcion ?? null).toBeNull();
    expect(r.ir).toBe(`/panel/propiedades/${casa.id}`);
    expect(r.aviso).toBe("Quedó en Mis casas, pausada. Completa y publícala: no copié la descripción que escribió el dueño.");
    expect(base.tablas.leads_duenos.find((l) => l.id === FIRMADA)).toMatchObject({ estado_contacto: "publicada", propiedad_id: casa.id });
    expect(base.sinCorredor).toEqual([]);
  });

  it("desde dos pestañas a la vez, una sola casa", async () => {
    const [a, b] = await Promise.all([pasarAMisCasas(formulario({ lead: FIRMADA })), pasarAMisCasas(formulario({ lead: FIRMADA }))]);
    expect(casas()).toHaveLength(1);
    expect([a, b].filter((r) => r.ok).length).toBeGreaterThanOrEqual(1);
    // La que llegó tarde lleva a la misma casa la próxima vez, sin crear otra.
    expect(bienDe(await pasarAMisCasas(formulario({ lead: FIRMADA }))).ir).toBe(`/panel/propiedades/${casas()[0]!.id}`);
    expect(casas()).toHaveLength(1);
  });

  it("si la otra pestaña la enlazó primero, borra la suya y lleva a la que quedó", async () => {
    base.tablas.propiedades.push({ id: ID.casa, corredor_id: ID.deluxe, codigo: "P-900", titulo: "La de la otra pestaña" });
    base.antes["update leads_duenos"] = () => Object.assign(base.tablas.leads_duenos.find((l) => l.id === FIRMADA)!, { propiedad_id: ID.casa, estado_contacto: "publicada" });
    expect(bienDe(await pasarAMisCasas(formulario({ lead: FIRMADA }))).ir).toBe(`/panel/propiedades/${ID.casa}`);
    expect(casas().map((c) => c.id)).toEqual([ID.casa]);
  });

  it("si no se pudo enlazar, no deja una casa suelta y se puede volver a intentar", async () => {
    base.falla["update leads_duenos"] = { code: "57014" };
    malDe(await pasarAMisCasas(formulario({ lead: FIRMADA })));
    expect(casas()).toEqual([]);
    bienDe(await pasarAMisCasas(formulario({ lead: FIRMADA })));
    expect(casas()).toHaveLength(1);
  });

  it("Deshacer quita la casa y el dueño vuelve a Firmaron; con cambios en la casa, no la borra", async () => {
    const r = await pasarAMisCasas(formulario({ lead: FIRMADA }));
    bienDe(await deshacer(r));
    expect(casas()).toEqual([]);
    expect(base.tablas.leads_duenos.find((l) => l.id === FIRMADA)).toMatchObject({ estado_contacto: "captado", propiedad_id: null, estado_at: HACE_12_DIAS });

    const otra = await pasarAMisCasas(formulario({ lead: FIRMADA }));
    Object.assign(casas()[0]!, { banos: 3, updated_at: "2026-12-23T20:00:00.000Z" });
    expect(malDe(await deshacer(otra)).error).toBe("Ya le cambiaste algo a esa casa: no la borré. Si no la quieres, déjala pausada.");
    expect(casas()).toHaveLength(1);
  });

  it("un código repetido no la frena; un precio sin moneda no se inventa", async () => {
    armar({ leads_duenos: [lead(FIRMADA, { estado_contacto: "captado", moneda: null, m2_construccion: 0 })], propiedades: [{ id: ID.casa, corredor_id: ID.deluxe, codigo: "P-002", titulo: "Otra" }] });
    base.falla["insert propiedades"] = { code: "23505" };
    bienDe(await pasarAMisCasas(formulario({ lead: FIRMADA })));
    expect(casas()[1]).toMatchObject({ precio: null, m2_construccion: null });
  });

  it("si la casa ya estaba enlazada, no crea otra y el dueño queda en Publicadas", async () => {
    armar({ leads_duenos: [lead(FIRMADA, { estado_contacto: "captado", propiedad_id: ID.casa })], propiedades: [{ id: ID.casa, corredor_id: ID.deluxe, codigo: "P-900", titulo: "La que ya estaba" }] });
    const r = bienDe(await pasarAMisCasas(formulario({ lead: FIRMADA })));
    expect(r).toMatchObject({ aviso: "Esta casa ya está en Mis casas.", ir: `/panel/propiedades/${ID.casa}` });
    expect(base.tablas.leads_duenos[0]).toMatchObject({ estado_contacto: "publicada", propiedad_id: ID.casa });
    // Deshacer devuelve la etapa y no toca la casa, que ya existía.
    bienDe(await deshacer(r));
    expect(base.tablas.leads_duenos[0]).toMatchObject({ estado_contacto: "captado", propiedad_id: ID.casa, estado_at: HACE_12_DIAS });
    expect(casas()).toHaveLength(1);
  });

  it("un descartado no se pasa", async () => {
    con({ estado_contacto: "descartado" });
    malDe(await pasarAMisCasas(formulario({ lead: ANA })));
    expect(casas()).toEqual([]);
  });
});

describe("corredores conocidos", () => {
  it("agrega la lista y se puede deshacer", async () => {
    const r = bienDe(await agregarCorredores(formulario({ lista: "María Solís, 8888-1234, RE/MAX\n7000-1111" })));
    expect(r.aviso).toBe("Agregué 2 corredores.");
    expect(base.tablas.corredores_bloqueados.map((b) => b.telefono)).toEqual(["+50688881234", "+50670001111"]);
    bienDe(await deshacer(r, deshacerConocido));
    expect(base.tablas.corredores_bloqueados).toEqual([]);
  });

  it("dice cuáles no van a servir: un nombre solo no alcanza para reconocerlo", async () => {
    expect(bienDe(await agregarCorredores(formulario({ lista: "Ana\nLuis Vargas\n123-45" }))).aviso).toBe(
      "Agregué 2 corredores. Ana: con un solo nombre no lo puedo reconocer, agrégale el apellido o el teléfono. No entendí 1 línea: revisa que el teléfono tenga 8 dígitos.",
    );
  });

  it("una lista vacía se avisa en su campo", async () => {
    expect(malDe(await agregarCorredores(formulario({ lista: "  \n " }))).campo).toBe("lista");
  });

  it("los que ya estaban no se repiten", async () => {
    armar({ corredores_bloqueados: [{ id: "b1", corredor_id: ID.deluxe, nombre: "María Solís", telefono: "+50688881234" }] });
    expect(bienDe(await agregarCorredores(formulario({ lista: "Maria, 88881234" }))).aviso).toBe("Ya los tenías a todos.");
    expect(base.tablas.corredores_bloqueados).toHaveLength(1);
  });

  it("quitar se puede deshacer y no promete que el mismo anuncio vuelve", async () => {
    // Tal como la da la base, con sus millonésimas: los que se agregan juntos tienen la misma.
    const [id, created_at] = ["80000000-0000-4000-8000-000000000001", "2026-11-02T15:00:00.869765+00:00"];
    armar({ corredores_bloqueados: [{ id, corredor_id: ID.deluxe, nombre: "María Solís", telefono: "+50688881234", empresa: "RE/MAX", anunciante_e24_id: null, created_at }] });
    const r = bienDe(await quitarCorredor(formulario({ id })));
    expect(r.aviso).toBe("Quité a María Solís. Lo que publique desde ahora puede salir como dueño directo.");
    expect(base.tablas.corredores_bloqueados).toEqual([]);
    bienDe(await deshacer(r, deshacerConocido));
    // Con su fecha y su id: vuelve a su mismo renglón, no de primero.
    expect(base.tablas.corredores_bloqueados).toMatchObject([{ id, corredor_id: ID.deluxe, nombre: "María Solís", telefono: "+50688881234", empresa: "RE/MAX", created_at }]);
  });

  it("un nombre que termina en punto no lleva dos", async () => {
    armar({ corredores_bloqueados: [{ id: "b1", corredor_id: ID.deluxe, nombre: "Ileana P.", telefono: null, empresa: null, anunciante_e24_id: null, created_at: "2026-11-02T15:00:00.000Z" }] });
    expect(bienDe(await quitarCorredor(formulario({ id: "b1" }))).aviso).toMatch(/^Quité a Ileana P\. Lo que publique/);
  });

  it("al quitar uno sin nombre dice su teléfono como se lee", async () => {
    armar({ corredores_bloqueados: [{ id: "b1", corredor_id: ID.deluxe, nombre: null, telefono: "+50688881234", empresa: null, anunciante_e24_id: null, created_at: "2026-11-02T15:00:00.000Z" }] });
    expect(bienDe(await quitarCorredor(formulario({ id: "b1" }))).aviso).toMatch(/^Quité a \+506 8888 1234\. /);
  });
});

describe("con datos de otro corredor no hace nada", () => {
  it("ninguna acción toca al dueño, la casa ni la lista de otro", async () => {
    armar({
      leads_duenos: [lead(AJENO, { corredor_id: ID.otro })],
      corredores_bloqueados: [{ id: "b9", corredor_id: ID.otro, nombre: "De otro", telefono: null, empresa: null, anunciante_e24_id: null }],
      propiedades: [{ id: ID.casaAjena, corredor_id: ID.otro, codigo: "X-1", titulo: "Ajena", estado: "inactiva", fotos: [], created_at: "t", updated_at: "t" }],
    });
    const antes = base.foto();
    const suelto = { lead: AJENO, desde: "nuevo", estado: "nuevo", estado_at: HACE_12_DIAS, dueno: "si", caida: "", bloqueo: "b9", casa: ID.casaAjena };
    for (const r of [
      await moverDueno(formulario({ lead: AJENO, desde: "nuevo", estado: "contactado" })),
      await descartarDueno(formulario({ lead: AJENO, desde: "nuevo" })),
      await esCorredor(formulario({ lead: AJENO, desde: "nuevo" })),
      await guardarDueno(formulario({ lead: AJENO, telefono: "8888-1234" })),
      await pasarAMisCasas(formulario({ lead: AJENO })),
      await deshacerDueno(formulario(suelto)),
      await moverDueno(formulario({ lead: "x' or 1=1", desde: "nuevo", estado: "contactado" })),
    ]) {
      expect(malDe(r).error).toBe("No encontré ese dueño.");
    }
    malDe(await quitarCorredor(formulario({ id: "b9" })));
    malDe(await deshacerConocido(formulario({ quitar: "b9" })));
    expect(base.foto()).toBe(antes);
  });

  it("Deshacer con la casa de otro no la borra aunque el dueño sea mío", async () => {
    armar({
      leads_duenos: [lead(ANA, { estado_contacto: "publicada" })],
      propiedades: [{ id: ID.casaAjena, corredor_id: ID.otro, codigo: "X-1", titulo: "Ajena", estado: "inactiva", fotos: [], created_at: "t", updated_at: "t" }],
    });
    malDe(await deshacerDueno(formulario({ lead: ANA, desde: "publicada", estado: "captado", estado_at: HACE_12_DIAS, dueno: "si", caida: "", casa: ID.casaAjena })));
    expect(base.tablas.propiedades).toHaveLength(1);
  });
});

describe("leer lo que escribió en su anuncio", () => {
  it("el de un dueño suyo; con uno de otro corredor o un id raro, nada", async () => {
    expect(await textoDelDueno(ANA)).toEqual({ ok: true, texto: "Vendo mi casa, trato directo, sin corredores." });
    for (const id of [AJENO, "no-es-un-id", null]) expect(await textoDelDueno(id)).toEqual({ ok: false, motivo: "No encontré ese dueño." });
  });

  it("si no escribió nada o la base falla, lo dice sin confundir una cosa con la otra", async () => {
    con({ descripcion: " " });
    expect(await textoDelDueno(ANA)).toEqual({ ok: true, texto: null });
    base.falla["select leads_duenos"] = { code: "57014" };
    expect(await textoDelDueno(ANA)).toEqual({ ok: false, motivo: "No se pudo leer. Vuelve a intentarlo." });
  });
});
