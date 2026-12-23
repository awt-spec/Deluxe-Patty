// /admin → Resumen lista las alertas de monitoreo. En la misma tabla viven marcas internas (casas ya propuestas, el estado
// que la corredora le puso a una casa del sitio…) que no son alertas: no deben verse ahí ni contar.
import type { ReactElement, ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { claveEstadoPortal } from "@/lib/sitio/marcas-de-estado";
import { ID, estado, supabaseFalso, type SupabaseFalso } from "./entorno";

vi.mock("next/navigation", () => import("./mocks/navegacion"));
vi.mock("next/cache", () => import("./mocks/cache"));
vi.mock("next/headers", () => import("./mocks/headers"));
vi.mock("@/lib/admin/superadmin", () => import("./mocks/superadmin"));
vi.mock("@/lib/supabase/admin", () => import("./mocks/admin"));

const { default: Resumen } = await import("@/app/admin/page");

/** La base en memoria no filtra `not(…, "like", …)`: aquí sí, como en Postgres (solo se usan patrones que terminan en %). */
function conFiltroLike(db: SupabaseFalso): SupabaseFalso {
  const desde = db.from;
  db.from = (tabla) => {
    if (tabla !== "alertas") return desde(tabla);
    const fuera: string[] = [];
    const q = desde(tabla);
    const original = q.then.bind(q) as (ok: (r: { data: unknown }) => unknown, mal?: (e: unknown) => unknown) => PromiseLike<unknown>;
    let contar = false;
    const select = q.select;
    q.select = (c: unknown, o?: unknown) => ((contar = !!(o as { head?: boolean } | undefined)?.head), select(c));
    q.not = (_columna: unknown, _operador: unknown, patron: unknown) => (fuera.push(String(patron).replace(/%$/, "")), q);
    q.then = ((ok: (r: unknown) => unknown, mal?: (e: unknown) => unknown) =>
      original((r) => {
        const quedan = (r.data as { clave: string }[]).filter((a) => !fuera.some((p) => a.clave.startsWith(p)));
        return ok({ data: contar ? null : quedan, error: null, count: quedan.length });
      }, mal)) as never;
    return q;
  };
  return db;
}

type Vista = ReactElement<{ alertas?: { clave: string }[]; alertas24h?: number; children?: ReactNode }>;

beforeEach(() => {
  estado.superadmin = "soporte@ejemplo.com";
});

describe("/admin: las marcas internas no son alertas", () => {
  it("el estado que la corredora le puso a una casa no sale en la lista ni en la cuenta", async () => {
    const enviada_at = new Date().toISOString();
    estado.admin = conFiltroLike(
      supabaseFalso({
        corredores: [],
        plataforma: [],
        miembros: [],
        alertas: [
          { clave: claveEstadoPortal(ID.deluxe, ID.casa, "vendida"), enviada_at },
          { clave: `propuesta:${ID.deluxe}:${ID.cliente}:${ID.casa}`, enviada_at },
          { clave: "error_webhook", enviada_at },
        ],
      }),
    );
    const pagina = (await Resumen({ searchParams: Promise.resolve({}) })) as Vista;
    const vista = (pagina.props.children as Vista[]).find((h) => h.props.alertas)!;
    expect(vista.props.alertas!.map((a) => a.clave)).toEqual(["error_webhook"]);
    expect(vista.props.alertas24h).toBe(1);
  });
});
