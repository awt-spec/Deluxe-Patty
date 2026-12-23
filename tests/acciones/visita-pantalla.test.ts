import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CASA_RIO_ORO, agendaDePrueba, local, type BaseAgenda } from "./base-agenda";
import { ID, NoEncontrado } from "./entorno";

// La hoja de una visita (app/panel/agenda/visita/[id]): según su estado y la hora, una sola cosa es lo principal, y es la que toca. En el
// teléfono es el botón de color de la barra de abajo. Es lunes 16 de noviembre de 2026, 9:00 a. m.; la visita es con Marta en Río Oro.

vi.mock("next/navigation", async () => ({
  ...(await import("./mocks/navegacion")),
  useRouter: () => ({ refresh() {}, push() {}, replace() {} }),
  usePathname: () => `/panel/agenda/visita/${ID.cita}`,
  unstable_rethrow: () => {},
}));
vi.mock("next/cache", () => import("./mocks/cache"));
vi.mock("next/headers", () => import("./mocks/headers"));
vi.mock("next/server", () => import("./mocks/servidor-next"));
vi.mock("@/lib/panel/sesion", () => import("./mocks/sesion"));
vi.mock("@/lib/supabase/admin", () => import("./mocks/admin"));

const { default: Visita } = await import("@/app/panel/agenda/visita/[id]/page");
const { default: MoverVisita } = await import("@/app/panel/agenda/visita/[id]/mover/page");

let db: BaseAgenda;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(local("2026-11-16T09:00")));
  db = agendaDePrueba();
});
afterEach(() => {
  expect(db.sinCorredor).toEqual([]);
  // Abrirla no cambia nada.
  expect(db.escrituras).toEqual([]);
  vi.useRealTimers();
});

const dibujar = async (cita: Record<string, unknown> = {}, id: string = ID.cita) => {
  Object.assign(db.de("citas", ID.cita)!, cita);
  return renderToStaticMarkup(await Visita({ params: Promise.resolve({ id }), searchParams: Promise.resolve({}) })).replaceAll("\u00a0", " ");
};
const AYER = { inicio: local("2026-11-13T14:00"), fin: local("2026-11-13T15:00") };
/** Lo que dice cada botón o enlace de color de un pedazo de la pantalla, sin sus dibujos. */
const principales = (html: string) => [...html.matchAll(/<(button|a)\b[^>]*data-tipo="primario"[^>]*>(.*?)<\/\1>/g)].map((m) => m[2]!.replace(/<[^>]*>/g, ""));
/** Los de la computadora, junto al título, y los del teléfono, en la barra de abajo. */
const partes = (html: string) => {
  const [arriba = "", resto = ""] = html.split("</header>");
  return { arriba: principales(arriba), abajo: principales(resto.slice(resto.indexOf("u-acciones-fijas"))) };
};

describe("Lo principal de una visita es lo que toca ahora", () => {
  it("por confirmar: confirmarla", async () => {
    const html = await dibujar({ estado: "agendada" });
    expect(partes(html)).toEqual({ arriba: ["Confirmar la visita"], abajo: [] });
    expect(html).toContain("Cómo llegar");
    // Marta nunca ha escrito: no hay cómo avisarle desde aquí, y no se promete.
    expect(html).not.toContain("Confirmar y avisarle");
  });

  it("confirmada: cómo llegar, y dice que el camino es al centro de la zona", async () => {
    const html = await dibujar({ estado: "confirmada" });
    expect(partes(html)).toEqual({ arriba: ["Cómo llegar"], abajo: ["Cómo llegar"] });
    expect(html).toContain("El camino es al centro de Río Oro, no a la casa.");
  });

  it("confirmada sin casa, o con una que no dice dónde queda: decirlo, no agendar otra", async () => {
    const sinCasa = await dibujar({ estado: "confirmada", propiedad_id: null });
    expect(partes(sinCasa)).toEqual({ arriba: ["Elegir la casa"], abajo: ["Elegir la casa"] });
    expect(sinCasa).not.toContain("Agendar otra");
    Object.assign(db.de("propiedades", CASA_RIO_ORO)!, { zona: null, canton: null });
    expect(partes(await dibujar({ propiedad_id: CASA_RIO_ORO }))).toEqual({ arriba: ["Poner la zona"], abajo: ["Poner la zona"] });
  });

  it("ya pasó y nadie dijo cómo salió: ¿cómo te fue?", async () => {
    const html = await dibujar({ estado: "confirmada", ...AYER });
    expect(partes(html)).toEqual({ arriba: ["¿Cómo te fue?"], abajo: ["¿Cómo te fue?"] });
    expect(html).not.toContain("Cómo llegar");
  });

  it("no llegó: buscarle otro día para la misma casa; lo anotado se puede corregir", async () => {
    const html = await dibujar({ estado: "no_asistio", ...AYER });
    expect(partes(html)).toEqual({ arriba: ["Agendar otra"], abajo: ["Agendar otra"] });
    expect(html).toContain(`/panel/agenda/nueva?cliente=20000000-0000-4000-8000-000000000004&amp;casa=${CASA_RIO_ORO}`);
    expect(html).toContain("Anotar qué pasó");
  });

  it("se hizo: la hoja cuenta cómo salió y agendar otra es con otra casa", async () => {
    const html = await dibujar({ estado: "realizada", ...AYER });
    expect(partes(html)).toEqual({ arriba: [], abajo: [] });
    expect(html).toContain("No anotaste qué le pareció.");
    expect(html).toContain('/panel/agenda/nueva?cliente=20000000-0000-4000-8000-000000000004"');
  });

  it("se canceló y todavía no llega su hora: se puede recuperar", async () => {
    const html = await dibujar({ estado: "cancelada" });
    expect(partes(html).arriba).toEqual(["Recuperar la visita"]);
    expect(html).not.toContain("Cómo llegar");
  });

  it("la de otro corredor no existe, ni para verla ni para moverla", async () => {
    await expect(dibujar({}, ID.citaAjena)).rejects.toBeInstanceOf(NoEncontrado);
    await expect(MoverVisita({ params: Promise.resolve({ id: ID.citaAjena }) })).rejects.toBeInstanceOf(NoEncontrado);
  });
});

describe("Mover", () => {
  const mover = async (cita: Record<string, unknown> = {}) => {
    Object.assign(db.de("citas", ID.cita)!, cita);
    return renderToStaticMarkup(await MoverVisita({ params: Promise.resolve({ id: ID.cita }) })).replaceAll("\u00a0", " ");
  };
  it("dice para cuándo estaba y no trae ninguna hora elegida", async () => {
    const html = await mover();
    expect(html).toContain("Estaba para: Mañana, martes 17 de noviembre, de 2:00 p. m. a 3:00 p. m. (1 hora) · Casa en Río Oro");
    expect(html).toContain("Falta la hora");
    expect(html).not.toContain('aria-pressed="true"');
  });
  it("una cancelada o ya anotada no se mueve: ofrece agendar otra con lo mismo", async () => {
    expect(await mover({ estado: "cancelada" })).toContain("Esa visita está cancelada");
    const html = await mover({ estado: "realizada" });
    expect(html).toContain("Esa visita ya tiene resultado");
    expect(html).toContain(`/panel/agenda/nueva?cliente=20000000-0000-4000-8000-000000000004&amp;casa=${CASA_RIO_ORO}`);
  });
});
