// /admin → Resumen lista los avisos a soporte. En la misma tabla viven marcas internas (casas ya propuestas, tantos pedidos
// por minuto, el estado que la corredora le puso a una casa del sitio…) que no son alertas: no deben verse ahí ni contar.
import type { ReactElement, ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { claveEstadoPortal } from "@/lib/sitio/marcas-de-estado";
import { ID, estado, supabaseFalso } from "./entorno";

vi.mock("next/navigation", () => import("./mocks/navegacion"));
vi.mock("next/cache", () => import("./mocks/cache"));
vi.mock("next/headers", () => import("./mocks/headers"));
vi.mock("@/lib/admin/superadmin", () => import("./mocks/superadmin"));
vi.mock("@/lib/supabase/admin", () => import("./mocks/admin"));

const { default: Resumen } = await import("@/app/admin/page");

type Vista = ReactElement<{ alertas?: { clave: string }[]; alertas24h?: number; children?: ReactNode }>;

beforeEach(() => {
  estado.superadmin = "soporte@ejemplo.com";
});

describe("/admin: las marcas internas no son alertas", () => {
  it("ni los frenos, ni los envíos, ni el estado que la corredora le puso a una casa salen en la lista ni en la cuenta", async () => {
    const enviada_at = new Date().toISOString();
    estado.admin = supabaseFalso({
      corredores: [],
      plataforma: [],
      miembros: [],
      alertas: [
        { clave: claveEstadoPortal(ID.deluxe, ID.casa, "vendida"), enviada_at },
        { clave: `propuesta:${ID.deluxe}:${ID.cliente}:${ID.casa}`, enviada_at },
        { clave: `redes_chat:${ID.deluxe}:0`, enviada_at },
        { clave: `patty_casa_texto:${ID.deluxe}:1`, enviada_at },
        { clave: `sin_contestar:${ID.deluxe}:${ID.conversacion}:2026-12-23`, enviada_at },
        { clave: "error_webhook", enviada_at },
      ],
    });
    const pagina = (await Resumen({ searchParams: Promise.resolve({}) })) as Vista;
    const vista = (pagina.props.children as Vista[]).find((h) => h.props.alertas)!;
    expect(vista.props.alertas!.map((a) => a.clave)).toEqual(["error_webhook"]);
    expect(vista.props.alertas24h).toBe(1);
  });

  it("una alerta de antier sale en la lista, pero no en la cuenta de 24 horas", async () => {
    const haceHoras = (h: number) => new Date(Date.now() - h * 3600_000).toISOString();
    estado.admin = supabaseFalso({
      corredores: [],
      plataforma: [],
      miembros: [],
      alertas: [
        { clave: `costo:${ID.deluxe}:2026-12-23`, enviada_at: haceHoras(1) },
        { clave: `fallidos:${ID.deluxe}`, enviada_at: haceHoras(23) },
        { clave: "cron_recordatorios", enviada_at: haceHoras(49) },
      ],
    });
    const pagina = (await Resumen({ searchParams: Promise.resolve({}) })) as Vista;
    const vista = (pagina.props.children as Vista[]).find((h) => h.props.alertas)!;
    expect(vista.props.alertas).toHaveLength(3);
    expect(vista.props.alertas24h).toBe(2);
  });
});
