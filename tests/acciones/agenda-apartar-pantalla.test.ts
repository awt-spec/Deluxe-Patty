import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { agendaDePrueba, local, type BaseAgenda } from "./base-agenda";

// T1: quien escribía «El viernes tengo dentista de 2 a 4» y tocaba el botón verde de abajo terminaba con HOY apartado, todo el día. La
// acción ya no supone nada (agenda-apartar.test.ts); aquí, que la pantalla no traiga nada elegido y que ese botón no pase por encima de
// lo escrito. Es lunes 16 de noviembre de 2026, 9:00 a. m. en Costa Rica.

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

const { default: Bloquear } = await import("@/app/panel/agenda/bloquear/page");
const { FormApartar } = await import("@/app/panel/agenda/bloquear/form-apartar");

let db: BaseAgenda;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(local("2026-11-16T09:00")));
  db = agendaDePrueba();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const dibujar = async (params: Record<string, string> = {}) => renderToStaticMarkup(await Bloquear({ searchParams: Promise.resolve(params) }));
const campo = (html: string, name: string) => new RegExp(`<input[^>]*name="${name}"[^>]*>`).exec(html)?.[0] ?? "";

describe("Apartar tiempo", () => {
  it("ni el día ni el rato vienen elegidos, tampoco si se llega desde la agenda de hoy", async () => {
    for (const params of [{}, { fecha: "2026-11-16" }, { fecha: "2026-02-31" }] as Record<string, string>[]) {
      const html = await dibujar(params);
      expect(html).toContain('name="rato"');
      expect(html).not.toMatch(/\schecked(=|\s|>)/);
      expect(html).not.toContain('aria-checked="true"');
      expect(campo(html, "fecha")).toMatch(/value=""/);
    }
  });

  it("el día que se estaba viendo sí viene puesto, pero falta decir el rato", async () => {
    const html = await dibujar({ fecha: "2026-11-20" });
    expect(campo(html, "fecha")).toMatch(/value="2026-11-20"/);
    expect(html).not.toMatch(/\schecked(=|\s|>)/);
  });

  it("con algo escrito, el botón de abajo manda eso a entender y no guarda lo otro", () => {
    const tocar = (escrito: string | null) => {
      const caja = escrito === null ? null : { value: escrito, form: { requestSubmit: vi.fn() }, scrollIntoView: vi.fn() };
      vi.stubGlobal("document", { querySelector: () => caja });
      const evento = { preventDefault: vi.fn(), stopPropagation: vi.fn() };
      FormApartar({ children: null }).props.onSubmitCapture(evento);
      return { sigue: evento.preventDefault.mock.calls.length === 0 && evento.stopPropagation.mock.calls.length === 0, entiende: (caja?.form.requestSubmit.mock.calls.length ?? 0) > 0 };
    };
    expect(tocar("El viernes tengo dentista de 2 a 4")).toEqual({ sigue: false, entiende: true });
    expect(tocar("   ")).toEqual({ sigue: true, entiende: false });
    // Ya se entendió y está en «Esto entendí»: la caja no está.
    expect(tocar(null)).toEqual({ sigue: true, entiende: false });
    expect(db.escrituras).toEqual([]);
  });
});
