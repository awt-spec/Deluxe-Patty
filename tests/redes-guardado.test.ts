import { describe, expect, it } from "vitest";
import type { OpcionFoto } from "../lib/redes/fotos";
import { claveEstratega, guardarEnNavegador, loGuardado } from "../lib/redes/en-navegador";
import { MAX_POSTS, estrategiaGuardada, imagenGuardada, postsGuardados, sumarPost, textoGuardado, videoGuardado } from "../lib/redes/guardado-estratega";
import { ajustar, datosDelVideo, guionPorDefecto } from "../lib/redes/video";

// Lo que Redes sociales y el estudio recuerdan en el navegador: siempre validado, y nunca con una foto que la casa ya no tiene.

const FECHA = "2026-12-20T10:00:00Z";
const url = (n: number) => `https://sb.test/fotos/c/${n}.jpg`;
const opcion = (n: number, ilustrativa = false): OpcionFoto => ({ url: url(n), ilustrativa, nombre: `Foto ${n}`, tipo: ilustrativa ? "amueblada" : "original", original: url(n) });
const opciones = [opcion(1), opcion(2), opcion(3, true)];
const datos = datosDelVideo(
  { titulo: "Casa en Escazú", codigo: "DP-07", tipo: "casa", operacion: "venta", precio: 1_250_000, moneda: "USD", zona: "Escazú", canton: null, habitaciones: 4, banos: 3, m2_construccion: 380, m2_terreno: null, amenidades: [] },
  null,
  "Patricia",
);

/** Un almacén como el del navegador, en memoria. */
function almacen(inicial: Record<string, string> = {}) {
  const m = new Map(Object.entries(inicial));
  return {
    get length() {
      return m.size;
    },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

describe("Lo que guarda el estudio de una casa", () => {
  it("el video vuelve igual, con ids nuevos y las fotos de hoy", () => {
    const escenas = guionPorDefecto([opcion(1), opcion(2)], datos).map((e, i) => (i === 1 ? { ...e, texto: "Sala con luz", duracion: 5 } : e));
    const g = videoGuardado(JSON.parse(JSON.stringify({ fecha: FECHA, estilo: "moderno", formato: "cuadrado", escenas })), opciones);
    expect(g?.estilo).toBe("moderno");
    expect(g?.formato).toBe("cuadrado");
    expect(g?.escenas.map((e) => [e.tipo, e.foto?.url, e.texto, e.duracion])).toEqual(escenas.map((e) => [e.tipo, e.foto?.url, e.texto, e.duracion]));
    // Con el mismo id, una escena agregada después chocaría con una guardada.
    const ids = new Set([...escenas, ...(g?.escenas ?? [])].map((e) => e.id));
    expect(ids.size).toBe(escenas.length * 2);
  });

  it("una foto que ya no está se quita (la portada toma la siguiente) y lo de ilustrativa sale de la ficha, no de lo guardado", () => {
    const escena = (tipo: string, n?: number, extra = {}) => ({ id: "x", tipo, ...(n ? { foto: { url: url(n), ilustrativa: false } } : {}), texto: "", duracion: 3, ...extra });
    const g = videoGuardado({ fecha: FECHA, estilo: "elegante", formato: "vertical", escenas: [escena("portada", 9), escena("foto", 2), escena("foto", 3), escena("foto", 8), escena("datos"), escena("cierre")] }, opciones);
    expect(g?.escenas.map((e) => [e.tipo, e.foto?.url, e.foto?.ilustrativa])).toEqual([
      ["portada", url(2), false],
      ["foto", url(3), true],
      ["datos", undefined, undefined],
      ["cierre", undefined, undefined],
    ]);
    expect(videoGuardado({ fecha: FECHA, estilo: "elegante", formato: "vertical", escenas: [escena("portada", 9)] }, opciones)).toBeNull();
  });

  it("lo que no tiene forma se descarta; un estilo o un formato raro vuelve al de siempre", () => {
    for (const malo of [null, "x", [], {}, { fecha: "ayer", escenas: [] }, { fecha: FECHA, escenas: "no" }]) expect(videoGuardado(malo, opciones)).toBeNull();
    const g = videoGuardado({ fecha: FECHA, estilo: "neón", formato: "panorámico", escenas: [{ tipo: "portada", foto: { url: url(1) }, texto: "x".repeat(500), duracion: 99 }] }, opciones);
    expect(g?.estilo).toBeNull();
    expect(g?.formato).toBe("vertical");
    expect(g?.escenas).toEqual(ajustar(g?.escenas ?? []));
    expect(g?.escenas[0].texto.length).toBeLessThanOrEqual(60);
  });

  it("imagen y texto", () => {
    expect(imagenGuardada({ fecha: FECHA, foto: url(2), titulo: "Vista", conPrecio: false }, opciones)).toEqual({ fecha: FECHA, foto: url(2), titulo: "Vista", conPrecio: false });
    expect(imagenGuardada({ fecha: FECHA, foto: "https://otra.test/x.jpg", titulo: 5 }, opciones)).toBeNull();
    expect(imagenGuardada({ fecha: FECHA, foto: url(1) }, opciones)).toEqual({ fecha: FECHA, foto: url(1), titulo: "", conPrecio: true });
    expect(textoGuardado({ fecha: FECHA, texto: "Hola", base: "Ficha" })).toEqual({ fecha: FECHA, texto: "Hola", base: "Ficha" });
    for (const malo of [{ fecha: FECHA, texto: "   " }, { fecha: FECHA, texto: "x".repeat(9000), base: "" }, { texto: "Hola", base: "" }]) expect(textoGuardado(malo)).toBeNull();
  });
});

describe("Lo que guarda la estratega", () => {
  const post = (n: number) => ({ fecha: FECHA, original: `Texto ${n}`, versiones: [{ nombre: "Directa", texto: `Versión ${n}` }], fuerte: [], mejorar: [], demo: false });

  it("las últimas versiones del post, la más nueva primero", () => {
    let lista = postsGuardados([post(1), { fecha: "x" }, "no"]) ?? [];
    expect(lista).toHaveLength(1);
    for (let n = 2; n <= 8; n++) lista = sumarPost(lista, post(n));
    expect(lista).toHaveLength(MAX_POSTS);
    expect(lista[0].original).toBe("Texto 8");
    expect(postsGuardados({})).toBeNull();
    expect(postsGuardados([])).toBeNull();
    expect(postsGuardados([{ ...post(1), versiones: [] }])).toBeNull();
  });

  it("la estrategia recuerda desde cuándo corre el calendario y lo ya hecho", () => {
    const g = estrategiaGuardada({ fecha: FECHA, markdown: "## Hola", inicio: "2026-12-22", hechos: [0, 3, 3, -1, "2", 400] });
    expect(g).toEqual({ fecha: FECHA, markdown: "## Hola", demo: false, inicio: "2026-12-22", hechos: [0, 3] });
    expect(estrategiaGuardada({ fecha: FECHA, markdown: "## Hola", inicio: "mañana", hechos: "x" })).toEqual({ fecha: FECHA, markdown: "## Hola", demo: false });
  });
});

describe("Guardado en este navegador", () => {
  it("junta lo de este corredor, lo más nuevo primero, y se salta lo ajeno y lo roto", () => {
    const g = (fecha: string) => JSON.stringify({ fecha });
    const lista = loGuardado(
      almacen({
        [claveEstratega("yo", "casa-1", "estrategia")]: g("2026-12-01T10:00:00Z"),
        [claveEstratega("yo", "casa-2", "video")]: g("2026-12-20T10:00:00Z"),
        [claveEstratega("yo", "casa-1", "posts")]: JSON.stringify([{ fecha: "2026-12-10T10:00:00Z" }, { fecha: "2026-11-10T10:00:00Z" }]),
        [claveEstratega("yo", "casa-1", "texto")]: "{roto",
        [claveEstratega("otro", "casa-9", "estrategia")]: g("2026-12-21T10:00:00Z"),
        "redes-estratega:yo:post": "lo que se estaba escribiendo",
        "redes-estratega:yo:casa-1:inventado": g("2026-12-21T10:00:00Z"),
      }),
      "yo",
    );
    expect(lista.map((x) => [x.casaId, x.tipo, x.fecha.slice(0, 10)])).toEqual([
      ["casa-2", "video", "2026-12-20"],
      ["casa-1", "posts", "2026-12-10"],
      ["casa-1", "estrategia", "2026-12-01"],
    ]);
  });

  it("dice si el navegador no dejó guardar", () => {
    const lleno = {
      ...almacen(),
      setItem: () => {
        throw new Error("sin espacio");
      },
    };
    expect(guardarEnNavegador(lleno, "k", { a: 1 })).toBe(false);
    expect(guardarEnNavegador(null, "k", { a: 1 })).toBe(false);
    const bien = almacen();
    expect(guardarEnNavegador(bien, "k", { a: 1 })).toBe(true);
    expect(bien.getItem("k")).toBe('{"a":1}');
  });
});
