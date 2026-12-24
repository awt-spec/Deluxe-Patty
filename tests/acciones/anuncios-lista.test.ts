import type { SupabaseClient } from "@supabase/supabase-js";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Corredor } from "@/lib/datos/tipos";
import { BaseMemoria } from "./base-memoria";
import { ID, estado } from "./entorno";

// La pantalla de Anuncios (app/panel/anuncios/(lista)/page.tsx) y el menú, con los mismos datos: «Qué hacer hoy» no puede decir un
// número y el menú otro. Las casas sin anuncio son una sugerencia: van en la misma tarjeta, pero con su propio número.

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

const { default: Anuncios } = await import("@/app/panel/anuncios/(lista)/page");
const { atencionDe } = await import("@/lib/panel/atencion");
const { contadoresDe } = await import("@/lib/panel/secciones");

type Fila = Record<string, unknown>;
const corredor = { id: ID.deluxe, activo: false, nombre: "Deluxe Properties", nombre_asistente: "Patty", whatsapp_numero: "+50670000000", zona_horaria: "America/Costa_Rica" };
const casa = (id: string, x: Fila = {}) => ({ id, corredor_id: ID.deluxe, codigo: id, titulo: `Casa ${id}`, estado: "activa", operacion: "venta", precio: 100, moneda: "USD", url_e24: null, fotos: [], ...x });
const anuncio = (id: string, x: Fila = {}) => ({ id, corredor_id: ID.deluxe, referencia: `REF${id}`, titulo: `Anuncio ${id}`, url: null, estado: "borrador", publicado_en: null, vence_en: null, propiedad_id: id, ...x });
const publicado = (id: string, vence_en: string, x: Fila = {}) => anuncio(id, { estado: "activo", e24_id: id, url: `https://www.encuentra24.com/${id}`, publicado_en: "2026-11-23", vence_en, ...x });

/** El número que dice el menú y los que dice la pantalla, por título. */
async function numeros(anuncios_e24: Fila[], propiedades: Fila[]) {
  const base = new BaseMemoria({ anuncios_e24, propiedades, contactos: [], citas: [], mensajes: [], conversaciones: [], alertas: [] }, ID.deluxe);
  estado.admin = base.backend;
  estado.sesion = { corredor, usuario: { id: ID.usuario, email: "patricia@ejemplo.com" }, supabase: base.sesion };
  const html = renderToStaticMarkup(await Anuncios({ searchParams: Promise.resolve({}) }));
  const de = (titulo: string) => Number(html.match(new RegExp(`${titulo} ?<span class="u-numero-suelto"[^>]*>(\\d+)<`))?.[1] ?? -1);
  const menu = contadoresDe(await atencionDe(base.sesion as unknown as SupabaseClient, corredor as unknown as Corredor)).anuncios?.n ?? 0;
  return { menu, hacer: de("Qué hacer hoy"), sinAnuncio: de("Casas sin anuncio"), html };
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-23T18:00:00Z"), toFake: ["Date"] });
});
afterEach(() => vi.useRealTimers());

describe("«Qué hacer hoy» dice el mismo número que el menú", () => {
  const conAnuncio = [casa("vencio"), casa("vence"), casa("falta"), casa("vendida", { estado: "vendida" })];
  const anuncios = [publicado("vencio", "2026-12-08", { estado: "vencido" }), publicado("vence", "2026-12-25"), anuncio("falta"), publicado("vendida", "2027-01-20")];

  it("con casas sin anuncio, van en la misma tarjeta y con su propio número", async () => {
    const n = await numeros(anuncios, [...conAnuncio, casa("s1"), casa("s2"), casa("s3")]);
    expect(n).toMatchObject({ menu: 4, hacer: 4, sinAnuncio: 3 });
    expect(n.html.match(/Preparar su anuncio/g)).toHaveLength(3);
  });

  it("sin casas por anunciar, no las nombra", async () => {
    expect(await numeros(anuncios, conAnuncio)).toMatchObject({ menu: 4, hacer: 4, sinAnuncio: -1 });
  });

  it("si solo hay casas sin anuncio, el menú no dice nada y la tarjeta tampoco dice que haya algo por hacer hoy", async () => {
    const n = await numeros([publicado("bien", "2027-01-20")], [casa("bien"), casa("s1"), casa("s2")]);
    expect(n).toMatchObject({ menu: 0, hacer: -1, sinAnuncio: 2 });
    expect(n.html).not.toContain("Qué hacer hoy");
  });
});
