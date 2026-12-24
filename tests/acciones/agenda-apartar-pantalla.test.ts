import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { agendaDePrueba, local, type BaseAgenda } from "./base-agenda";
import { formulario } from "./entorno";

// T1: quien escribía «El viernes tengo dentista de 2 a 4» y tocaba el botón verde de abajo terminaba con HOY apartado, todo el día. La
// acción ya no supone nada (agenda-apartar.test.ts); aquí, que la pantalla no traiga nada elegido, que su único botón diga lo que va a
// hacer y que lo escrito siempre mande sobre lo elegido. Es lunes 16 de noviembre de 2026, 9:00 a. m. en Costa Rica.

vi.mock("next/navigation", async () => ({
  ...(await import("./mocks/navegacion")),
  useRouter: () => ({ refresh() {}, push() {}, replace() {} }),
  usePathname: () => "/panel/agenda/bloquear",
  unstable_rethrow: () => {},
}));
vi.mock("next/cache", () => import("./mocks/cache"));
vi.mock("next/headers", () => import("./mocks/headers"));
vi.mock("next/server", () => import("./mocks/servidor-next"));
vi.mock("@/lib/panel/sesion", () => import("./mocks/sesion"));
vi.mock("@/lib/supabase/admin", () => import("./mocks/admin"));

const entender = vi.hoisted(() => vi.fn());
vi.mock("@/app/panel/agenda/bloquear/acciones", async (original) => ({ ...(await original<object>()), entenderApartadoPanel: entender }));
// El formulario de Apartar, para mandarlo sin navegador: el primero que no es de «Quitar».
const mandar = vi.hoisted(() => ({ accion: null as null | ((f: FormData) => Promise<unknown>) }));
vi.mock("@/app/panel/ui/formulario", () => ({
  Formulario: ({ accion, etiqueta, children }: { accion: (f: FormData) => Promise<unknown>; etiqueta?: string; children: React.ReactNode }) => {
    if (etiqueta === "Apartar tiempo") mandar.accion = accion;
    return createElement("form", { "aria-label": etiqueta }, children);
  },
}));

const { default: ApartarTiempo } = await import("@/app/panel/agenda/bloquear/page");
const { guardarApartadosPanel } = await import("@/app/panel/agenda/bloquear/acciones");

let db: BaseAgenda;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(local("2026-11-16T09:00")));
  entender.mockReset();
  db = agendaDePrueba();
});
afterEach(() => {
  expect(db.sinCorredor).toEqual([]);
  vi.useRealTimers();
});

const dibujar = async (params: Record<string, string> = {}) => renderToStaticMarkup(await ApartarTiempo({ searchParams: Promise.resolve(params) }));
const campo = (html: string, name: string) => new RegExp(`<input[^>]*name="${name}"[^>]*>`).exec(html)?.[0] ?? "";
const boton = (html: string) => /<button[^>]*data-patty="apartar-ia-enviar"[^>]*>([^<]*)</.exec(html)!;

describe("Apartar tiempo", () => {
  it("ni el día ni el rato vienen elegidos, tampoco si se llega desde la agenda de hoy: el botón está apagado y dice qué falta", async () => {
    for (const params of [{}, { fecha: "2026-11-16" }, { fecha: "2026-02-31" }] as Record<string, string>[]) {
      const html = await dibujar(params);
      expect(html).toContain('name="rato"');
      expect(html).not.toMatch(/\schecked(=|\s|>)/);
      expect(html).not.toContain('aria-pressed="true"');
      expect(campo(html, "fecha")).toMatch(/value=""/);
      expect(boton(html)[0]).toContain('aria-disabled="true"');
      expect(boton(html)[1]).toBe("Apartar");
      expect(html).toContain("Elige el día que quieres apartar.");
    }
  });

  it("el día que se estaba viendo sí viene puesto, pero falta decir el rato", async () => {
    const html = await dibujar({ fecha: "2026-11-20" });
    expect(campo(html, "fecha")).toMatch(/value="2026-11-20"/);
    expect(html).not.toMatch(/\schecked(=|\s|>)/);
    expect(boton(html)[0]).toContain('aria-disabled="true"');
    expect(html).toContain("Elige qué parte del día.");
    expect(html).toContain("Qué parte del viernes");
  });

  it("con algo escrito, manda eso a entender aunque haya un día y un rato elegidos, y no guarda nada", async () => {
    await dibujar();
    entender.mockResolvedValue({ ok: false, motivo: "No te entendí." });
    const r = await mandar.accion!(formulario({ texto: "  El viernes tengo dentista de 2 a 4 ", fecha: "2026-11-16", rato: "todo" }));
    expect(entender).toHaveBeenCalledWith("El viernes tengo dentista de 2 a 4");
    // El motivo sale en la caja, y lo escrito sigue ahí.
    expect(r).toMatchObject({ ok: false, error: "No te entendí.", campo: "texto" });
    expect(db.escrituras).toEqual([]);
  });

  it("sin nada escrito, aparta justo lo elegido", async () => {
    await dibujar();
    expect(await mandar.accion!(formulario({ texto: "   ", fecha: "2026-11-20", rato: "tarde" }))).toMatchObject({ ok: true });
    expect(entender).not.toHaveBeenCalled();
    expect(db.escrituras).toMatchObject([{ quien: "sesion", op: "insert", tabla: "bloqueos_agenda" }]);
  });

  it("lo que ya estaba apartado se dice y no se repite", async () => {
    const renglon = (desde: string) => ({ desde, hasta: desde, rato: "tarde", hora_inicio: null, hora_fin: null, motivo: null });
    const guardar = async (...dias: string[]) => {
      const r = await guardarApartadosPanel(dias.map(renglon), []);
      return r.ok && { texto: r.texto, nuevos: r.ids.length };
    };
    expect(await guardar("2026-11-24")).toEqual({ texto: "Aparté 1 rato.", nuevos: 1 });
    expect(await guardar("2026-11-24")).toEqual({ texto: "Eso ya estaba apartado.", nuevos: 0 });
    expect(await guardar("2026-11-24", "2026-11-25")).toEqual({ texto: "Aparté 1 rato. Uno ya estaba apartado.", nuevos: 1 });
    expect(await guardar("2026-11-24", "2026-11-25", "2026-11-26")).toEqual({ texto: "Aparté 1 rato. 2 ya estaban apartados.", nuevos: 1 });
  });

  it("lo que se le dijo a la asistente en su chat llega ya entendido, sin guardarse; si el enlace no sirve, lo dice", async () => {
    const propuesta = { texto: "mañana no puedo", fuente: "patty", aviso: null, apartados: [], quitar: [], dudas: [], notas: [] };
    entender.mockResolvedValue({ ok: true, propuesta });
    expect(await dibujar({ p: "abc" })).toContain("mañana no puedo");
    expect(entender).toHaveBeenCalledWith("", "abc");
    entender.mockResolvedValue({ ok: false, motivo: "x" });
    expect(await dibujar({ p: "roto" })).toContain("No pude leer lo que traías del chat.");
    expect(db.escrituras).toEqual([]);
  });
});
