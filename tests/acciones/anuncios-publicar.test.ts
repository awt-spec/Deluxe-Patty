import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BaseMemoria } from "./base-memoria";
import { ID, NoEncontrado, estado } from "./entorno";

// La guía de publicar un anuncio (app/panel/anuncios/[id]/publicar/page.tsx), con la página de verdad: «no se pudo leer» no es «no
// está». Ni manda a instalar una extensión que quizá ya tiene, ni dice que el anuncio no existe.

vi.mock("next/navigation", async () => ({
  ...(await import("./mocks/navegacion")),
  useRouter: () => ({ refresh() {}, push() {}, replace() {} }),
  usePathname: () => "/panel/anuncios",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/cache", () => import("./mocks/cache"));
vi.mock("next/headers", () => import("./mocks/headers"));
vi.mock("@/lib/panel/sesion", () => import("./mocks/sesion"));
vi.mock("@/lib/supabase/admin", () => import("./mocks/admin"));
vi.mock("@/lib/asistente/dependencias", () => import("./mocks/dependencias"));
// La guía muestra un paso a la vez: aquí se dibujan todos.
vi.mock("@/app/panel/pasos/asistente-pasos", async (original) => ({
  ...(await original<typeof import("@/app/panel/pasos/asistente-pasos")>()),
  AsistentePasos: ({ pasos }: { pasos: { id: string; contenido: ReactNode }[] }) => pasos.map((p) => createElement("section", { key: p.id }, p.contenido)),
}));

const { default: Publicar } = await import("@/app/panel/anuncios/[id]/publicar/page");

const MIO = "80000000-0000-4000-8000-000000000001";
const AJENO = "80000000-0000-4000-8000-000000000002";
let base: BaseMemoria;

const armar = ({ conectada = true, activo = true } = {}) => {
  const anuncio = (id: string, corredor_id: string, propiedad_id: string) => ({ id, corredor_id, propiedad_id, referencia: "ABC123", estado: "borrador", titulo: "Casa en Escazú", url: null, vence_en: null, texto_preparado: { es: { titulo: "Casa en Escazú", descripcion: "Con vista." }, orden_fotos: [] } });
  const casa = (id: string, corredor_id: string) => ({ id, corredor_id, codigo: "DLX-1", titulo: "Casa en Escazú", estado: "activa", fotos: [{ url: "https://sb.test/fotos/1.jpg", orden: 0 }] });
  base = new BaseMemoria(
    {
      anuncios_e24: [anuncio(MIO, ID.deluxe, ID.casa), anuncio(AJENO, ID.otro, ID.casaAjena)],
      propiedades: [casa(ID.casa, ID.deluxe), casa(ID.casaAjena, ID.otro)],
      extension_conexiones: conectada ? [{ id: "e1", corredor_id: ID.deluxe, conectada_at: "2026-12-20T12:00:00Z", revocada_at: null }] : [],
      leads_duenos: [],
      alertas: [],
    },
    ID.deluxe,
  );
  estado.admin = base.backend;
  estado.sesion = {
    corredor: { id: ID.deluxe, activo, nombre: "Deluxe Properties", nombre_asistente: "Patty", whatsapp_numero: "+50670000000", zona_horaria: "America/Costa_Rica" },
    usuario: { id: ID.usuario, email: "patricia@ejemplo.com" },
    supabase: base.sesion,
  };
};
const abrir = async (id = MIO) => renderToStaticMarkup(await Publicar({ params: Promise.resolve({ id }), searchParams: Promise.resolve({}) }));

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  armar();
});

describe("la extensión, en el paso «Leer»", () => {
  it("si no se pudo leer si está conectada, lo dice y no manda a instalarla", async () => {
    base.falla["select extension_conexiones"] = { code: "57014", message: "canceling statement" };
    const html = await abrir();
    expect(html).toContain("No se pudo leer si tu extensión está conectada");
    expect(html).not.toMatch(/Todavía no tienes la extensión|Instálala/);
  });

  it("conectada, sin conectar y en la demo, lo sigue diciendo como siempre", async () => {
    expect(await abrir()).toContain("Tu extensión está conectada");
    armar({ conectada: false });
    expect(await abrir()).toMatch(/Todavía no tienes la extensión conectada\..*Instálala paso a paso/s);
    armar({ activo: false });
    expect(await abrir()).toContain("En la demo no hay extensión conectada.");
  });
});

it("si el anuncio no se pudo leer, no dice que no existe; de otro corredor, no lo encuentra", async () => {
  base.falla["select anuncios_e24"] = { code: "57014", message: "canceling statement" };
  const falla = await abrir().catch((e: unknown) => e);
  expect(falla).toBeInstanceOf(Error);
  expect(falla).not.toBeInstanceOf(NoEncontrado);
  await expect(abrir(AJENO)).rejects.toBeInstanceOf(NoEncontrado);
});
