import { afterEach, describe, expect, it, vi } from "vitest";
import { crearIdVisita, leerIdVisita } from "../lib/agenda/id-visita";
import { etiquetaCorta } from "../lib/agenda/formato";
import { ErrorWhatsApp, crearEnviadorWhatsApp } from "../lib/whatsapp/enviar";
import {
  LIMITES_INTERACTIVO,
  cargaInteractivo,
  normalizarInteractivo,
  textoDeInteractivo,
  type MensajeBotones,
  type MensajeLista,
} from "../lib/whatsapp/interactivo";
import { parsearWebhook } from "../lib/whatsapp/parsear";

const filas = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `f${i}`, titulo: `Fila ${i}` }));
const lista = (extra: Partial<MensajeLista> = {}): MensajeLista => ({ tipo: "lista", cuerpo: "Elija", boton: "Ver", secciones: [{ filas: filas(2) }], ...extra });

describe("normalizarInteractivo", () => {
  it("corta títulos con … solo donde Meta lo pide y respeta los largos", () => {
    const r = normalizarInteractivo(
      lista({
        boton: "Ver todos los horarios disponibles",
        secciones: [{ titulo: "Una sección con un título larguísimo", filas: [{ id: "a", titulo: "Miércoles 30 de septiembre, 10:00 a. m.", descripcion: "d".repeat(100) }] }],
        pie: "p".repeat(80),
      }),
    ) as MensajeLista;
    expect(Array.from(r.boton)).toHaveLength(LIMITES_INTERACTIVO.botonLista);
    expect(r.boton.endsWith("…")).toBe(true);
    expect(Array.from(r.secciones[0].filas[0].titulo)).toHaveLength(LIMITES_INTERACTIVO.tituloFila);
    expect(Array.from(r.secciones[0].filas[0].descripcion!)).toHaveLength(LIMITES_INTERACTIVO.descripcionFila);
    expect(Array.from(r.secciones[0].titulo!)).toHaveLength(LIMITES_INTERACTIVO.tituloSeccion);
    expect(Array.from(r.pie!)).toHaveLength(LIMITES_INTERACTIVO.pie);
  });

  it("nunca pasa de 10 filas en total ni de 10 secciones, y no repite ids", () => {
    const muchas = normalizarInteractivo(lista({ secciones: [{ titulo: "A", filas: filas(7) }, { titulo: "B", filas: Array.from({ length: 7 }, (_, i) => ({ id: `g${i}`, titulo: `G ${i}` })) }] })) as MensajeLista;
    expect(muchas.secciones.flatMap((s) => s.filas)).toHaveLength(10);
    const repetidas = normalizarInteractivo(lista({ secciones: [{ filas: [{ id: "x", titulo: "Uno" }, { id: "x", titulo: "Dos" }, { id: "y", titulo: "Tres" }] }] })) as MensajeLista;
    expect(repetidas.secciones[0].filas.map((f) => f.id)).toEqual(["x", "y"]);
    const secciones = Array.from({ length: 12 }, (_, i) => ({ titulo: `S${i}`, filas: [{ id: `s${i}`, titulo: `T${i}` }] }));
    expect((normalizarInteractivo(lista({ secciones })) as MensajeLista).secciones).toHaveLength(10);
  });

  it("descarta ids vacíos o de más de 256 caracteres y filas sin título; con varias secciones todas llevan título", () => {
    const r = normalizarInteractivo(
      lista({ secciones: [{ filas: [{ id: "z".repeat(257), titulo: "Largo" }, { id: "", titulo: "Vacío" }, { id: "ok", titulo: "  " }, { id: "bien", titulo: "Bien" }] }, { filas: [{ id: "otra", titulo: "Otra" }] }] }),
    ) as MensajeLista;
    expect(r.secciones.flatMap((s) => s.filas.map((f) => f.id))).toEqual(["bien", "otra"]);
    expect(r.secciones.every((s) => !!s.titulo)).toBe(true);
  });

  it("botones: máximo 3, título de 20, y null si no queda nada o repiten título", () => {
    const b: MensajeBotones = { tipo: "botones", cuerpo: "¿Qué hacemos?", botones: [1, 2, 3, 4].map((i) => ({ id: `b${i}`, titulo: `Opción ${i} con un título muy largo` })) };
    const r = normalizarInteractivo(b) as MensajeBotones;
    expect(r.botones).toHaveLength(3);
    expect(r.botones.every((x) => Array.from(x.titulo).length <= 20)).toBe(true);
    expect(normalizarInteractivo({ ...b, botones: [] })).toBeNull();
    expect(normalizarInteractivo({ ...b, cuerpo: "  " })).toBeNull();
    expect(normalizarInteractivo({ ...b, botones: [{ id: "1", titulo: "Sí" }, { id: "2", titulo: "sí" }] })).toBeNull();
    expect(normalizarInteractivo(lista({ secciones: [] }))).toBeNull();
  });

  it("el cuerpo de botones se corta a 1024 y el de lista a 4096; es idempotente", () => {
    const b = normalizarInteractivo({ tipo: "botones", cuerpo: "x".repeat(2000), botones: [{ id: "1", titulo: "Sí" }] }) as MensajeBotones;
    expect(Array.from(b.cuerpo)).toHaveLength(1024);
    const l = normalizarInteractivo(lista({ cuerpo: "x".repeat(5000) })) as MensajeLista;
    expect(Array.from(l.cuerpo)).toHaveLength(4096);
    expect(normalizarInteractivo(l)).toEqual(l);
  });

  it("textoDeInteractivo numera las opciones y respeta el texto alterno", () => {
    expect(textoDeInteractivo(lista({ secciones: [{ filas: [{ id: "a", titulo: "Lun 19 oct · 11:00 a. m.", descripcion: "Casa Escazú" }, { id: "b", titulo: "Mar 20 oct · 8:00 a. m." }] }] }))).toBe(
      "Elija\n\n1. Lun 19 oct · 11:00 a. m. (Casa Escazú)\n2. Mar 20 oct · 8:00 a. m.",
    );
    expect(textoDeInteractivo(lista({ textoAlterno: "Texto de siempre" }))).toBe("Texto de siempre");
    expect(textoDeInteractivo({ tipo: "botones", cuerpo: "¿Sí?", botones: [{ id: "1", titulo: "Sí" }, { id: "2", titulo: "No" }] })).toBe("¿Sí?\n\n1. Sí\n2. No");
  });

  it("la carga para Meta tiene la forma de la API", () => {
    expect(cargaInteractivo(normalizarInteractivo(lista({ pie: "Pie" }))!)).toEqual({
      type: "list",
      body: { text: "Elija" },
      footer: { text: "Pie" },
      action: { button: "Ver", sections: [{ rows: [{ id: "f0", title: "Fila 0" }, { id: "f1", title: "Fila 1" }] }] },
    });
    expect(cargaInteractivo({ tipo: "botones", cuerpo: "¿Sí?", botones: [{ id: "1", titulo: "Sí" }] })).toEqual({
      type: "button",
      body: { text: "¿Sí?" },
      action: { buttons: [{ type: "reply", reply: { id: "1", title: "Sí" } }] },
    });
  });
});

describe("enviador interactivo", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("manda type interactive con los límites aplicados", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ messages: [{ id: "wamid.1" }] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const id = await crearEnviadorWhatsApp("tok").interactivo!("PN", "+50688880001", lista({ boton: "Ver todos los horarios disponibles" }));
    expect(id).toBe("wamid.1");
    const cuerpo = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, { body: string }])[1].body);
    expect(cuerpo).toMatchObject({ messaging_product: "whatsapp", to: "50688880001", type: "interactive", interactive: { type: "list" } });
    expect(Array.from(cuerpo.interactive.action.button)).toHaveLength(20);
  });

  it("un mensaje que no queda válido se rechaza sin llamar a Meta (permanente)", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(crearEnviadorWhatsApp("tok").interactivo!("PN", "+506", lista({ secciones: [] }))).rejects.toBeInstanceOf(ErrorWhatsApp);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("parser: respuesta tocada", () => {
  const payload = (messages: unknown[]) => ({ object: "whatsapp_business_account", entry: [{ changes: [{ field: "messages", value: { metadata: { phone_number_id: "PN" }, messages } }] }] });
  const base = { from: "50688880001", timestamp: "1" };

  it("conserva el texto (título) y agrega el id de botón, lista y respuesta rápida de plantilla", () => {
    const { mensajes } = parsearWebhook(
      payload([
        { ...base, id: "a", type: "interactive", interactive: { type: "button_reply", button_reply: { id: "prop:1:si", title: "Me interesa" } } },
        { ...base, id: "b", type: "interactive", interactive: { type: "list_reply", list_reply: { id: "vis:-:100", title: "Lun 19 oct", description: "x" } } },
        { ...base, id: "c", type: "button", button: { text: "Confirmar", payload: "conf:9" } },
      ]),
    );
    expect(mensajes.map((m) => [m.tipo, m.texto, m.respuesta])).toEqual([
      ["texto", "Me interesa", { id: "prop:1:si", titulo: "Me interesa" }],
      ["texto", "Lun 19 oct", { id: "vis:-:100", titulo: "Lun 19 oct" }],
      ["texto", "Confirmar", { id: "conf:9", titulo: "Confirmar" }],
    ]);
  });

  it("sin id usable (ausente o de más de 256) no hay respuesta, solo el texto", () => {
    const { mensajes } = parsearWebhook(
      payload([
        { ...base, id: "a", type: "interactive", interactive: { button_reply: { title: "Sí" } } },
        { ...base, id: "b", type: "interactive", interactive: { list_reply: { id: "x".repeat(300), title: "No" } } },
        { ...base, id: "c", type: "text", text: { body: "hola" } },
      ]),
    );
    expect(mensajes.map((m) => [m.texto, m.respuesta])).toEqual([["Sí", undefined], ["No", undefined], ["hola", undefined]]);
  });
});

describe("id de visita y etiqueta corta", () => {
  it("va y vuelve, sin datos personales y con menos de 256 caracteres", () => {
    const inicio = new Date("2026-12-09T16:00:00Z");
    const id = crearIdVisita({ propiedadId: "0b9f6c1e-1d2a-4c55-9a3e-aaaaaaaaaaaa", inicio, reemplazaCitaId: "cita-1" });
    expect(id).toBe(`vis:0b9f6c1e-1d2a-4c55-9a3e-aaaaaaaaaaaa:${inicio.getTime() / 60_000}:cita-1`);
    expect(id.length).toBeLessThanOrEqual(256);
    expect(leerIdVisita(id)).toEqual({ propiedadId: "0b9f6c1e-1d2a-4c55-9a3e-aaaaaaaaaaaa", inicio, reemplazaCitaId: "cita-1" });
    expect(leerIdVisita(crearIdVisita({ propiedadId: null, inicio }))).toEqual({ propiedadId: null, inicio, reemplazaCitaId: null });
  });

  it("rechaza lo mal formado", () => {
    for (const malo of ["", "vis:", "vis:-", "vis:-:abc", "vis:a b:100", "vis:-:100:x:y", "prop:-:100", "vis:-:99999999999", `vis:-:100:${"a".repeat(80)}`]) {
      expect(leerIdVisita(malo)).toBeNull();
    }
    expect(leerIdVisita(null)).toBeNull();
  });

  it("etiqueta en la zona de Costa Rica y cabe en 24 caracteres", () => {
    expect(etiquetaCorta(new Date("2026-12-08T16:00:00Z"), "America/Costa_Rica")).toBe("Mar 8 dic · 10:00 a. m.");
    expect(etiquetaCorta(new Date("2026-12-09T04:30:00Z"), "America/Costa_Rica")).toBe("Mar 8 dic · 10:30 p. m.");
    expect(etiquetaCorta(new Date("2026-12-31T18:00:00Z"), "America/Costa_Rica").length).toBeLessThanOrEqual(24);
  });
});
