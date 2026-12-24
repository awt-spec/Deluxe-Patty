import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// Lo que se escribe de un cliente y no se alcanza a guardar (entra una llamada, se toca «Atrás») sigue ahí al volver: esos formularios
// llevan ConservarBorrador, que lo recuerda en esta pestaña (app/panel/conservar-borrador.tsx).

vi.mock("next/navigation", async () => ({
  ...(await import("./mocks/navegacion")),
  useRouter: () => ({ refresh() {}, push() {}, replace() {} }),
  usePathname: () => "/panel/clientes/20000000-0000-4000-8000-000000000002",
  unstable_rethrow: () => {},
}));
vi.mock("next/cache", () => import("./mocks/cache"));
vi.mock("next/headers", () => import("./mocks/headers"));
vi.mock("next/server", () => import("./mocks/servidor-next"));
vi.mock("@/lib/panel/sesion", () => import("./mocks/sesion"));
vi.mock("@/lib/supabase/admin", () => import("./mocks/admin"));

const { Notas } = await import("@/app/panel/clientes/[id]/notas");
const { Anotar } = await import("@/app/panel/clientes/[id]/anotar");

const CLIENTE = "20000000-0000-4000-8000-000000000002";
/** Los formularios de la pantalla que recuerdan lo escrito. */
const recuerdan = (pieza: ReactNode) => [...renderToStaticMarkup(pieza).matchAll(/<form\b.*?<\/form>/gs)].map(([f]) => f.includes('class="borrador-ancla"'));

describe("Lo escrito de un cliente no se pierde al salir", () => {
  it("sus notas", () => {
    expect(recuerdan(createElement(Notas, { f: { id: CLIENTE, alias: "Laura", notas: "Compra con la mamá." } }))).toEqual([true]);
  });

  it("lo que pasó, en la Historia y en la hoja del teléfono", () => {
    for (const enHoja of [false, true]) expect(recuerdan(createElement(Anotar, { cliente: CLIENTE, recordatorio: null, enHoja }))).toEqual([true]);
  });

  it("los días no se recuerdan: los lleva la pantalla, y al reponerlos dirían una cosa y se guardaría otra", () => {
    const html = renderToStaticMarkup(createElement(Anotar, { cliente: CLIENTE, recordatorio: null, enHoja: true }));
    const dias = html.match(/<input\b[^>]*name="siguiente"[^>]*>/g) ?? [];
    expect(dias.length).toBeGreaterThan(2);
    for (const d of dias) expect(d).toContain("data-sin-borrador");
  });
});
