import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { textoEstado } from "@/app/panel/duenos/extension/vista";
import type { Corredor } from "@/lib/datos/tipos";
import { estadoBuscador } from "@/lib/panel/ajustes-estado";
import { fraseProxima, fraseUltima, ultimaConocida } from "@/lib/panel/duenos-busqueda";
import { accionHero, encabezadoHero, pasosHero, textoProximaBusqueda, textoUltimaBusqueda, type EntradaHero } from "@/lib/panel/extension-hero";
import { estadoExtension, haceDias, pideActualizar, type Deteccion } from "@/lib/panel/extension-instalar";
import { BaseMemoria } from "./acciones/base-memoria";
import { estado } from "./acciones/entorno";

// Lo que el servidor sabe de la extensión del corredor (Dueños directos, La extensión y Ajustes), y que «no se pudo leer» nunca se
// lea como «no está»: mandaría a instalar algo que ya está.

vi.mock("@/lib/supabase/admin", () => import("./acciones/mocks/admin"));
const { estadoDelServidor } = await import("@/app/panel/duenos/estado-servidor");

const YO = "corredor-1";
const conexion = (x: Record<string, unknown> = {}) => ({ id: "e1", corredor_id: YO, conectada_at: "2026-12-01T12:00:00Z", revocada_at: null, ...x });
const leer = (extension_conexiones: Record<string, unknown>[], falla?: string, activo = true) => {
  const base = new BaseMemoria({ extension_conexiones, alertas: [], leads_duenos: [{ id: "a", corredor_id: YO, created_at: "2026-12-20T12:00:00Z" }, { id: "z", corredor_id: "otro", created_at: "2026-12-22T12:00:00Z" }] }, YO);
  if (falla) base.falla[falla] = { code: "57014", message: "Ana Mora +50688881234" };
  estado.admin = base.backend;
  const corredor = { id: YO, nombre: "Deluxe Properties", activo, nombre_asistente: " Patty " } as Corredor;
  return estadoDelServidor({ supabase: base.backend as unknown as SupabaseClient, corredor });
};

afterEach(() => vi.restoreAllMocks());

describe("la extensión, vista desde el servidor", () => {
  it("conectada con una conexión viva y propia; la última búsqueda sale de sus dueños", async () => {
    expect(await leer([conexion()])).toMatchObject({ conectada: true, ultimaBusqueda: "2026-12-20T12:00:00.000Z", demo: false, asistente: "Patty" });
    expect((await leer([conexion({ revocada_at: "2026-12-02T12:00:00Z" })])).conectada).toBe(false);
    expect((await leer([conexion({ conectada_at: null })])).conectada).toBe(false);
    expect((await leer([conexion({ corredor_id: "otro" })])).conectada).toBe(false);
  });

  it("sin conexión y sin haber buscado nunca lo sabe: no es lo mismo que no poder leer", async () => {
    const base = new BaseMemoria({ extension_conexiones: [], alertas: [], leads_duenos: [] }, YO);
    estado.admin = base.backend;
    const corredor = { id: YO, nombre: "Deluxe Properties", activo: true } as Corredor;
    expect(await estadoDelServidor({ supabase: base.backend as unknown as SupabaseClient, corredor })).toMatchObject({ conectada: false, ultimaBusqueda: null, ultimaBusquedaDias: null });
  });

  it("la búsqueda de anoche es «ayer» en todas las pantallas, y la próxima cae el mismo día en todas", async () => {
    // Buscó el domingo 20 a las 22:00 en Costa Rica y se mira el lunes 21 a las 8:00: han pasado 10 horas.
    const ultima = "2026-12-21T04:00:00Z";
    const alDia = async (ahora: string) => {
      vi.useFakeTimers({ toFake: ["Date"], now: Date.parse(ahora) });
      try {
        const base = new BaseMemoria({ extension_conexiones: [conexion()], alertas: [{ clave: `busqueda_hecha:${YO}`, enviada_at: ultima }], leads_duenos: [] }, YO);
        estado.admin = base.backend;
        const corredor = { id: YO, nombre: "Deluxe Properties", activo: true, zona_horaria: "America/Costa_Rica" } as Corredor;
        const s = await estadoDelServidor({ supabase: base.backend as unknown as SupabaseClient, corredor });
        const o = { ultima: s.ultimaBusqueda, ahora: Date.now(), semanal: true, zona: s.zonaHoraria };
        return {
          duenos: `${fraseUltima(o.ultima, 3, o.ahora, o.zona)} · ${fraseProxima(o)}`,
          extension: haceDias(s.ultimaBusquedaDias),
          ajustes: `${textoUltimaBusqueda(o.ultima, o.ahora, o.zona)} · ${textoProximaBusqueda({ ...o, conectada: true })}`,
          resumen: estadoBuscador({ ...s, zonas: 1 }, new Date()).detalle,
        };
      } finally {
        vi.useRealTimers();
      }
    };
    expect(await alDia("2026-12-21T14:00:00Z")).toEqual({
      duenos: "buscó ayer: 3 dueños · buscará otra vez el domingo",
      extension: "última búsqueda ayer",
      ajustes: "Ayer · En 6 días, con Chrome abierto",
      resumen: "Última búsqueda: ayer",
    });
    // La mañana del domingo 27: le toca esa misma noche, no mañana.
    expect(await alDia("2026-12-27T14:00:00Z")).toMatchObject({
      duenos: "buscó hace 7 días: 3 dueños · buscará otra vez hoy, si Chrome está abierto",
      ajustes: "Hace 7 días · Hoy, con Chrome abierto",
    });
  });

  it("en la demo nunca está conectada ni se mira cuándo buscó", async () => {
    expect(await leer([conexion()], undefined, false)).toMatchObject({ conectada: false, ultimaBusqueda: null, demo: true });
  });

  it.each(["select extension_conexiones", "select leads_duenos"])("si falla «%s», ese dato queda sin leer, lo demás sigue y lo anota sin datos de nadie", async (falla) => {
    const registro = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await leer([conexion()], falla);
    expect(r).toMatchObject(
      falla.includes("conexiones")
        ? { conectada: undefined, ultimaBusqueda: "2026-12-20T12:00:00.000Z" }
        : { conectada: true, ultimaBusqueda: undefined, ultimaBusquedaDias: undefined },
    );
    const anotado = registro.mock.calls.flat().join(" ");
    expect(anotado).toContain("error_estado_extension");
    expect(anotado).not.toMatch(/Ana|8888/);
  });
});

describe("si no se pudo leer, no se dice que falte instalarla", () => {
  const VERSION = "1.7.1";
  const sinLeer = { conectada: undefined, ultimaBusquedaDias: undefined };
  const seVe = (conectada: boolean, version = VERSION): Deteccion => ({ estado: "si", version, conectada, corredor: "Deluxe" });
  const hero = (o: Partial<EntradaHero> = {}): EntradaHero => ({ demo: false, lugar: "aqui", estado: { tipo: "sin_leer" }, conectando: false, enCurso: false, version: VERSION, vista: false, ...o });

  it("si este navegador no la ve, queda «no se pudo leer»: ni sin instalar ni por actualizar", () => {
    for (const estado of ["no", "no_se_sabe"] as const) {
      const e = estadoExtension({ estado }, sinLeer, VERSION);
      expect(e).toEqual({ tipo: "sin_leer" });
      expect(pideActualizar(e)).toBe(false);
    }
    expect(estadoExtension({ estado: "buscando" }, sinLeer, VERSION).tipo).toBe("buscando");
  });

  it("si este navegador sí la ve, vale lo que ella dice", () => {
    expect(estadoExtension(seVe(true), sinLeer, VERSION)).toEqual({ tipo: "conectada", corredor: "Deluxe", ultimaBusquedaDias: undefined });
    expect(estadoExtension(seVe(false), sinLeer, VERSION).tipo).toBe("sin_conectar");
    expect(estadoExtension(seVe(true, "1.6.0"), sinLeer, VERSION)).toEqual({ tipo: "nueva_version", version: VERSION, conectada: true });
  });

  it("en Dueños directos lo dice y el botón vuelve a revisar, también en el teléfono", () => {
    expect(accionHero(hero())).toEqual({ tipo: "reintentar", texto: "Volver a revisar" });
    expect(accionHero(hero({ lugar: "movil" })).tipo).toBe("reintentar");
    const cabeza = encabezadoHero({ ...hero(), asistente: "Ana" });
    expect(cabeza).toMatchObject({ palabra: "No se pudo leer", tono: "gris" });
    const puntos = pasosHero({ estado: { tipo: "sin_leer" }, version: VERSION, semanal: null, vista: false });
    expect(puntos.map((p) => p.marca)).toEqual(["no_se", "no_se", "no_se", "no_se"]);
    expect([cabeza.titulo, cabeza.detalle, ...puntos.map((p) => p.texto)].join(" ")).not.toMatch(/Falta|Sin instalar|Instala |Al conectarla/);
  });

  it("en La extensión también", () => {
    const t = textoEstado({ tipo: "sin_leer" }, { fase: "nada" }, false);
    expect(t.titulo).toBe("No se pudo leer cómo está la extensión");
    expect(t.detalle).toContain("sigue instalada");
  });

  it("cuándo buscó: «no se pudo leer» no es «todavía no ha buscado», ni se adivina con la fecha del último dueño", () => {
    const ahora = Date.parse("2026-12-23T18:00:00Z");
    expect(ultimaConocida(undefined, ["2026-12-20T12:00:00Z"])).toBeUndefined();
    expect(fraseUltima(undefined, 0, ahora)).toBe("no se pudo leer cuándo buscó");
    expect(fraseProxima({ ultima: undefined, ahora, semanal: null })).toBe("busca sola cada semana");
    expect(haceDias(undefined)).toBe("no se pudo leer cuándo buscó");
    expect(textoUltimaBusqueda(undefined, ahora)).toBe("No se pudo leer");
    expect(textoProximaBusqueda({ ultima: undefined, ahora, conectada: true, semanal: null })).toBe("No se pudo leer");
    expect(textoProximaBusqueda({ ultima: null, ahora, conectada: undefined, semanal: null })).toBe("No se pudo leer");
  });

  it("en Ajustes: gris y sin contar como algo por revisar; sin saber si buscó, no dice que nunca se instaló", () => {
    const e = { demo: false, conectada: true, ultimaBusqueda: "2026-12-21T18:00:00Z", zonas: 2 };
    const ahora = new Date("2026-12-23T18:00:00Z");
    expect(estadoBuscador({ ...e, conectada: undefined }, ahora)).toMatchObject({ tono: "gris", estado: "No se pudo leer" });
    expect(estadoBuscador({ ...e, ultimaBusqueda: undefined }, ahora)).toEqual({ tono: "verde", estado: "Conectado", detalle: "No se pudo leer cuándo buscó" });
    expect(estadoBuscador({ ...e, conectada: false, ultimaBusqueda: undefined }, ahora)).toMatchObject({ tono: "gris", estado: "Sin conectar" });
    expect(estadoBuscador({ ...e, demo: true, conectada: undefined }, ahora)).toMatchObject({ estado: "Demostración" });
  });
});

describe("lo que se dice arriba y los puntos de abajo no se contradicen", () => {
  const hero = { demo: false, conectando: false, enCurso: false, lugar: "aqui" as const, asistente: "Patty", version: "1.7.1" };
  const puntos = (estado: Parameters<typeof pasosHero>[0]["estado"], vista: boolean) => pasosHero({ estado, version: "1.7.1", semanal: null, vista }).map((p) => p.texto);

  it.each([true, false])("con una versión anterior solo dice «sigue conectada» si lo está (%s)", (conectada) => {
    const estado = { tipo: "nueva_version", version: "1.7.1", conectada } as const;
    for (const { detalle } of [encabezadoHero({ ...hero, estado }), textoEstado(estado, { fase: "nada" }, false)]) {
      expect(detalle.includes("sigue conectada")).toBe(conectada);
      expect(detalle.includes("después la conectas a tu panel")).toBe(!conectada);
    }
    expect(puntos(estado, true)[2]).toBe(conectada ? "Conectada a tu panel" : "Falta conectarla a tu panel");
  });

  it("conectada en otra computadora: no dice «Instalada en Chrome» si aquí no la ve", () => {
    const estado = estadoExtension({ estado: "no" }, { conectada: true, ultimaBusquedaDias: 2 }, "1.7.1");
    expect(estado).toEqual({ tipo: "vieja" });
    expect(encabezadoHero({ ...hero, estado }).titulo).toBe("Conectada, pero no la veo en este Chrome");
    expect(puntos(estado, false)).toEqual(["No la veo en este navegador", "Falta la 1.7.1", "Conectada a tu panel", "La búsqueda semanal se ve en la extensión"]);
  });
});
