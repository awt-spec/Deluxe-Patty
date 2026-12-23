// Subir las fotos de una casa: tandas, orden, fallas y lo que se dice (lib/propiedades/subir-fotos.ts).
import { describe, expect, it, vi } from "vitest";
import { POR_TANDA, avisoIlegibles, avisoNoCaben, avisoSinSubir, esFoto, subirFotos, type EstadoFoto, type Medios } from "@/lib/propiedades/subir-fotos";

const foto = {} as Blob;
const ids = (n: number) => Array.from({ length: n }, (_, i) => i);

/** Un almacén de mentira: anota lo que se registra y cómo queda cada foto. */
function medios(cambios: Partial<Medios> = {}) {
  const estados = new Map<number, EstadoFoto>();
  const registradas: string[][] = [];
  let permisos = 0;
  const m: Medios = {
    pedir: async (cuantas) => Array.from({ length: cuantas }, () => ({ camino: `c${permisos++}`, token: "t" })),
    preparar: async () => foto,
    subir: async () => true,
    registrar: async (caminos) => {
      registradas.push(caminos);
      return {};
    },
    alCambiar: (id, estado) => void estados.set(id, estado),
    ...cambios,
  };
  return { m, estados, registradas, los: (e: EstadoFoto) => [...estados].filter(([, x]) => x === e).map(([id]) => id) };
}

describe("subir las fotos", () => {
  it("quedan en el orden en que se eligieron, aunque otra termine antes", async () => {
    const { m, registradas, los } = medios({ subir: async (camino) => new Promise((listo) => setTimeout(() => listo(true), camino === "c0" ? 20 : 1)) });
    expect(await subirFotos(ids(3), m)).toEqual({ motivo: null, descartadas: 0 });
    expect(registradas).toEqual([["c0", "c1", "c2"]]);
    expect(los("lista")).toEqual([0, 1, 2]);
  });

  it("van por tandas, y nunca más de dos a la vez", async () => {
    let abiertas = 0;
    let maximo = 0;
    const { m, registradas } = medios({
      preparar: async () => {
        maximo = Math.max(maximo, ++abiertas);
        await new Promise((listo) => setTimeout(listo, 1));
        abiertas--;
        return foto;
      },
    });
    await subirFotos(ids(POR_TANDA + 3), m);
    expect(registradas.map((t) => t.length)).toEqual([POR_TANDA, 3]);
    expect(maximo).toBe(2);
  });

  it("una que el aparato no abre se dice y las demás suben", async () => {
    const { m, registradas, los } = medios({ preparar: async (id) => (id === 1 ? null : foto) });
    expect(await subirFotos(ids(3), m)).toEqual({ motivo: null, descartadas: 0 });
    expect(los("ilegible")).toEqual([1]);
    expect(registradas).toEqual([["c0", "c2"]]);
  });

  it("una que no sube queda para reintentar; si ninguna sube, no se registra nada", async () => {
    const una = medios({ subir: async (camino) => (camino === "c1" ? Promise.reject(new Error("red")) : true) });
    await subirFotos(ids(2), una.m);
    expect([una.los("lista"), una.los("fallo")]).toEqual([[0], [1]]);
    const ninguna = medios({ subir: async () => false });
    await subirFotos(ids(2), ninguna.m);
    expect(ninguna.registradas).toEqual([]);
    expect(ninguna.los("fallo")).toEqual([0, 1]);
  });

  it("sin permiso o sin conexión se detiene, dice por qué y deja todas para reintentar", async () => {
    const subir = vi.fn(async () => true);
    const sinPermiso = medios({ pedir: async () => ({ error: "No encontré esa casa." }), subir });
    expect(await subirFotos(ids(POR_TANDA + 1), sinPermiso.m)).toEqual({ motivo: "No encontré esa casa.", descartadas: 0 });
    expect(sinPermiso.los("fallo")).toHaveLength(POR_TANDA + 1);
    expect(subir).not.toHaveBeenCalled();
    const sinRed = medios({ pedir: () => Promise.reject(new Error("red")) });
    expect((await subirFotos(ids(2), sinRed.m)).motivo).toContain("Revisa la conexión");
  });

  it("si no quedaron anotadas en la casa, no se dan por subidas", async () => {
    const mal = medios({ registrar: async () => ({ error: "No se pudieron guardar." }) });
    expect(await subirFotos(ids(2), mal.m)).toEqual({ motivo: "No se pudieron guardar.", descartadas: 0 });
    expect(mal.los("fallo")).toEqual([0, 1]);
    // Las que ya no cabían en la casa se cuentan.
    const lleno = medios({ registrar: async () => ({ descartadas: 1 }) });
    expect(await subirFotos(ids(2), lleno.m)).toEqual({ motivo: null, descartadas: 1 });
  });
});

describe("lo que se dice", () => {
  it("en singular y en plural, con el nombre de las que no se leyeron", () => {
    expect(avisoIlegibles([])).toBe("");
    expect(avisoIlegibles(["IMG_20.HEIC"])).toBe("«IMG_20.HEIC» no se pudo leer: mándala como JPG.");
    expect(avisoIlegibles(["a.heic", "b.heic", "c.heic", "d.heic"])).toBe("4 fotos no se pudieron leer («a.heic», «b.heic», «c.heic» y 1 más): mándalas como JPG.");
    expect(avisoIlegibles([`${"x".repeat(80)}.heic`]).length).toBeLessThan(90);
    expect([avisoSinSubir(0), avisoSinSubir(1), avisoSinSubir(3)]).toEqual(["", "1 foto no subió.", "3 fotos no subieron."]);
    expect([avisoNoCaben(0, 30), avisoNoCaben(1, 30), avisoNoCaben(4, 30)]).toEqual(["", "Una casa lleva hasta 30 fotos: 1 quedó por fuera.", "Una casa lleva hasta 30 fotos: 4 quedaron por fuera."]);
  });

  it("reconoce las fotos del iPhone aunque no digan de qué tipo son", () => {
    expect(esFoto({ type: "image/jpeg", name: "x" })).toBe(true);
    expect(esFoto({ type: "", name: "IMG_1.HEIC" })).toBe(true);
    expect(esFoto({ type: "application/pdf", name: "plano.pdf" })).toBe(false);
  });
});
