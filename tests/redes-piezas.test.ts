// Lo que comparten el estudio de una casa y Redes sociales: «Compartir» del teléfono, las fotos agrupadas por su original, las
// ideas del chat según la casa y cómo se ordenan las escenas del video.
import { describe, expect, it, vi } from "vitest";
import type { Foto } from "../lib/datos/tipos";
import { sugerenciasDe } from "../lib/redes/chat";
import { compartir, nombreDeArchivo, puedeCompartir } from "../lib/redes/compartir";
import { gruposDeFoto, opcionesDeFoto } from "../lib/redes/fotos";
import { inicioDelTexto } from "../lib/redes/texto";
import { cambiarFoto, guionPorDefecto, lugarAlSoltar, moverA, type Escena } from "../lib/redes/video";

const video = new File(["x"], "DEMO-01-video.mp4", { type: "video/mp4" });

describe("Compartir del teléfono", () => {
  it("solo si el navegador acepta ese archivo; sin el botón, o si no entiende la pregunta, no", () => {
    expect(puedeCompartir({ share: async () => {}, canShare: (d) => d?.files?.[0]?.type === "video/mp4" }, video)).toBe(true);
    expect(puedeCompartir({ share: async () => {}, canShare: () => false }, video)).toBe(false);
    expect(puedeCompartir({ share: async () => {} }, video)).toBe(false);
    expect(puedeCompartir({}, video)).toBe(false);
    expect(puedeCompartir(undefined, video)).toBe(false);
    expect(
      puedeCompartir(
        {
          share: async () => {},
          canShare: () => {
            throw new TypeError("no entiende");
          },
        },
        video,
      ),
    ).toBe(false);
  });

  it("el archivo va solo (sin texto al lado) y distingue cerrar la lista de aplicaciones de una falla", async () => {
    const share = vi.fn(async () => {});
    expect(await compartir({ share }, video)).toBe("listo");
    expect(share).toHaveBeenLastCalledWith({ files: [video] });
    expect(await compartir({ share }, "Casa en Escazú")).toBe("listo");
    expect(share).toHaveBeenLastCalledWith({ text: "Casa en Escazú" });
    const que = (name: string) => compartir({ share: () => Promise.reject(Object.assign(new Error("x"), { name })) }, video);
    expect(await que("AbortError")).toBe("cancelado");
    expect(await que("NotAllowedError")).toBe("no_se_pudo");
    expect(await compartir({}, video)).toBe("no_se_pudo");
  });

  it("el archivo se llama como la casa, sin nada raro en el nombre", () => {
    expect(nombreDeArchivo("DEMO-01", "historia", "png")).toBe("DEMO-01-historia.png");
    expect(nombreDeArchivo('P/01 "x"', "video-vertical", "mp4")).toBe("P-01-x-video-vertical.mp4");
  });
});

describe("gruposDeFoto: una por foto de la casa, con sus versiones", () => {
  const fotos = [
    { url: "a", orden: 1, mejorada_url: "a-m" },
    { url: "b", orden: 2, variantes: [{ url: "b-1", tipo: "amueblada" }, { url: "b-2", tipo: "amueblada" }, { url: "b-3", tipo: "limpia" }] },
    { url: "c", orden: 3 },
  ] as unknown as Foto[];
  const grupos = gruposDeFoto(opcionesDeFoto(fotos));

  it("la original va primero y cada versión dice cuál es; si hay varias iguales, con su número", () => {
    expect(grupos.map((g) => [g.nombre, g.versiones.map((v) => v.version)])).toEqual([
      ["Foto 1", ["Original", "Mejorada"]],
      ["Foto 2", ["Original", "Amueblada 1", "Amueblada 2", "Limpia"]],
      ["Foto 3", ["Original"]],
    ]);
  });

  it("al tocar una foto se usa la mejorada si la hay; nunca una ilustrativa sin pedirla", () => {
    expect(grupos.map((g) => g.mejor.url)).toEqual(["a-m", "b", "c"]);
  });
});

describe("sugerenciasDe: ideas que sirven para esa casa", () => {
  const casa = { tipo: "casa", titulo: "Casa en Escazú", amenidades: ["Piscina privada", "Terraza"] };
  const lote = { tipo: "lote", titulo: "Lote con vista", amenidades: [] };

  it("nombra lo que la casa tiene", () => {
    expect(sugerenciasDe("video", casa)).toContain("Pon la piscina de primera");
    expect(sugerenciasDe("texto", casa)).toContain("Resalta la piscina");
    expect(sugerenciasDe("texto", { ...casa, amenidades: ["Terraza techada"] })).toContain("Resalta la terraza");
    expect(sugerenciasDe("texto", lote)).toContain("Resalta la vista");
  });

  it("dice «del jardín», no «de el jardín»", () => {
    expect(sugerenciasDe("imagen", { ...casa, amenidades: ["Jardín amplio"] })[0]).toBe("Usa la foto del jardín");
  });

  it("a un lote no le propone amueblar la sala ni hablar de la piscina", () => {
    for (const p of ["imagen", "video", "texto"] as const) {
      const ideas = sugerenciasDe(p, lote).join(" ");
      expect(ideas).not.toMatch(/sala|piscina|mascotas/i);
      expect(sugerenciasDe(p, lote).length).toBeGreaterThanOrEqual(3);
    }
    expect(sugerenciasDe("imagen", casa)).toContain("Amuebla la sala estilo moderno");
  });
});

describe("mover, cambiar y quitar escenas del video", () => {
  const f = (n: number) => ({ url: `https://b/${n}.jpg`, ilustrativa: false });
  const guion = () => guionPorDefecto([f(1), f(2), f(3), f(4)], { titulo: "Casa de prueba" });
  const orden = (e: Escena[]) => e.map((x) => x.foto?.url.slice(-5, -4) ?? x.tipo);

  it("arrastrar la lleva a cualquier lugar, pero nunca antes de la portada ni después del cierre", () => {
    const e = guion();
    expect(orden(e)).toEqual(["1", "2", "3", "4", "datos", "cierre"]);
    expect(orden(moverA(e, 3, 1))).toEqual(["1", "4", "2", "3", "datos", "cierre"]);
    expect(orden(moverA(e, 1, 4))).toEqual(["1", "3", "4", "datos", "2", "cierre"]);
    expect(orden(moverA(e, 3, 0))).toEqual(["1", "4", "2", "3", "datos", "cierre"]);
    expect(orden(moverA(e, 1, 99))).toEqual(["1", "3", "4", "datos", "2", "cierre"]);
    // La portada y el cierre no se mueven, ni una escena que no existe.
    expect(moverA(e, 0, 3)).toBe(e);
    expect(moverA(e, 5, 1)).toBe(e);
    expect(moverA(e, 9, 1)).toBe(e);
    expect(moverA(e, 2, 2)).toBe(e);
  });

  it("al arrastrar cae donde ya pasó el centro de la fila vecina, aunque las filas midan distinto", () => {
    const filas = [
      { arriba: 0, alto: 60 },
      { arriba: 68, alto: 60 },
      { arriba: 136, alto: 100 },
      { arriba: 244, alto: 60 },
      { arriba: 312, alto: 60 },
    ];
    expect(lugarAlSoltar(filas, 1, 0)).toBe(1);
    expect(lugarAlSoltar(filas, 1, 40)).toBe(1);
    expect(lugarAlSoltar(filas, 1, 95)).toBe(2);
    expect(lugarAlSoltar(filas, 1, 1000)).toBe(4);
    expect(lugarAlSoltar(filas, 3, -90)).toBe(2);
    expect(lugarAlSoltar(filas, 3, -1000)).toBe(0);
  });

  it("cambiar la foto de una escena: si ya estaba en otra, se intercambian y no sale dos veces", () => {
    const e = guion();
    expect(orden(cambiarFoto(e, 0, f(3)))).toEqual(["3", "2", "1", "4", "datos", "cierre"]);
    expect(orden(cambiarFoto(e, 1, f(9)))).toEqual(["1", "9", "3", "4", "datos", "cierre"]);
    expect(cambiarFoto(e, 4, f(9))).toBe(e);
    expect(cambiarFoto(e, 1, f(2))).toBe(e);
  });
});

describe("el texto como se ve en Instagram", () => {
  it("se ve el principio, cortado en una palabra; si cabe entero, no hay «más»", () => {
    expect(inicioDelTexto("Casa en Escazú")).toEqual({ inicio: "Casa en Escazú", hayMas: false });
    const largo = `Casa con vista al valle\nCasa en venta · Escazú\n${"piscina y jardín ".repeat(12)}`;
    const r = inicioDelTexto(largo);
    expect(r.hayMas).toBe(true);
    expect(r.inicio.length).toBeLessThanOrEqual(125);
    expect(largo.startsWith(r.inicio)).toBe(true);
    expect(largo[r.inicio.length]).toMatch(/\s/);
    // Una palabra larguísima (un enlace) no deja la vista previa vacía, y un emoji no se parte por la mitad.
    expect(inicioDelTexto("a".repeat(300)).inicio).toHaveLength(125);
    expect(inicioDelTexto(`${"a".repeat(124)}🏠🏠🏠`).inicio).toBe("a".repeat(124));
  });
});
