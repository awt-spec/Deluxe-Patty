import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BaseMemoria } from "./base-memoria";
import { ID, estado } from "./entorno";

// Si la base falla al leer la conexión de la extensión, ninguna pantalla puede decir «Sin instalar» ni mandar a instalar algo que ya
// está: dicen que no se pudo leer. Con las páginas de verdad: Dueños directos y las dos secciones de Ajustes que lo muestran.

vi.mock("next/navigation", async () => ({
  ...(await import("./mocks/navegacion")),
  useRouter: () => ({ refresh() {}, push() {}, replace() {} }),
  usePathname: () => "/panel/duenos",
  useSearchParams: () => new URLSearchParams(),
  unstable_rethrow: () => {},
}));
vi.mock("next/cache", () => import("./mocks/cache"));
vi.mock("next/headers", () => import("./mocks/headers"));
vi.mock("next/server", () => import("./mocks/servidor-next"));
vi.mock("@/lib/panel/sesion", () => import("./mocks/sesion"));
vi.mock("@/lib/supabase/admin", () => import("./mocks/admin"));
vi.mock("@/lib/panel/energia", () => ({ energiaDelCorredor: async () => null }));

const { default: Duenos } = await import("@/app/panel/duenos/page");
const { datosAjustes } = await import("@/app/panel/ajustes/datos");
const { SeccionResumen } = await import("@/app/panel/ajustes/resumen");
const { SeccionDuenos } = await import("@/app/panel/ajustes/duenos");

let base: BaseMemoria;
const corredor = { id: ID.deluxe, activo: true, nombre: "Deluxe Properties", nombre_asistente: "Patty", zona_horaria: "America/Costa_Rica", hora_plan_dia: "06:00:00", reglas_escalamiento: ["ofertas"] };
const armar = (conectada: boolean) => {
  const hace3 = new Date(Date.now() - 3 * 86_400_000).toISOString();
  base = new BaseMemoria(
    {
      corredores: [{ ...corredor, slug: "deluxe", zonas_e24: ["san-jose-escazu"], precio_busqueda_min: null, precio_busqueda_max: null, categoria_busqueda_e24: null }],
      extension_conexiones: conectada ? [{ id: "e1", corredor_id: ID.deluxe, conectada_at: hace3, revocada_at: null }] : [],
      leads_duenos: conectada ? [{ id: "a", corredor_id: ID.deluxe, estado_contacto: "nuevo", created_at: hace3, estado_at: hace3, titulo: "Casa en Escazú", url: "https://www.encuentra24.com/x", senales: [], es_dueno: true }] : [],
      alertas: [],
      contactos: [],
      propiedades: [],
      corredores_bloqueados: [],
      google_conexiones: [],
      mensajes: [],
      uso_mensual: [],
      horarios_visitas: [],
    },
    ID.deluxe,
  );
  estado.admin = base.backend;
  estado.sesion = { corredor, usuario: { id: ID.usuario, email: "patricia@ejemplo.com" }, supabase: base.sesion };
};

const pantallas = {
  "Dueños directos": async () => Duenos({ searchParams: Promise.resolve({}) }),
  "el resumen de Ajustes": async () => SeccionResumen(ajustes()),
  "la búsqueda en Ajustes": async () => SeccionDuenos(ajustes()),
};
const ajustes = () => {
  const ahora = new Date();
  const sesion = estado.sesion as unknown as Parameters<typeof datosAjustes>[0] & { usuario: { id: string; email: string } };
  return { sesion, ahora, datos: datosAjustes(sesion, ahora) } as unknown as Parameters<typeof SeccionResumen>[0];
};
const dibujar = async (cual: keyof typeof pantallas) => renderToStaticMarkup(await pantallas[cual]());

beforeEach(() => armar(true));
afterEach(() => vi.restoreAllMocks());

describe.each(Object.keys(pantallas) as (keyof typeof pantallas)[])("%s", (cual) => {
  it("si no se pudo leer la conexión, lo dice y no manda a instalarla", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    base.falla["select extension_conexiones"] = { code: "57014", message: "canceling statement" };
    const html = await dibujar(cual);
    expect(html).toContain("No se pudo leer");
    expect(html).not.toMatch(/Sin instalar|Instalar la extensión|Instalarlo|Falta instalarla|Desconectado/);
  });

  it("conectada o sin instalar, lo sigue diciendo como siempre", async () => {
    expect(await dibujar(cual)).toMatch(/Conectad[ao]/);
    armar(false);
    const html = await dibujar(cual);
    expect(html).toMatch(/Instalar(lo| la extensión)/);
    expect(html).not.toContain("No se pudo leer");
  });
});

it("con la conexión leída pero sin saber cuándo buscó, nadie dice que nunca ha buscado", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  for (const cual of Object.keys(pantallas) as (keyof typeof pantallas)[]) {
    armar(true);
    base.falla["select alertas"] = { code: "57014", message: "canceling statement" };
    const html = await dibujar(cual);
    expect(html).toMatch(/[Nn]o se pudo leer/);
    expect(html).not.toMatch(/[Tt]odavía no ha buscado/);
  }
});
