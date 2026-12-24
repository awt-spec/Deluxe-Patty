import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { VisitaPorAnotar } from "@/lib/panel/como-te-fue";
import { CASA_ESCAZU, CASA_RIO_ORO, agendaDePrueba, local, type BaseAgenda } from "./base-agenda";
import { conOr } from "./con-or";
import { ID, NoEncontrado, estado } from "./entorno";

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

const { default: Visita, generateMetadata: pestana } = await import("@/app/panel/agenda/visita/[id]/page");
const { default: MoverVisita, generateMetadata: pestanaDeMover } = await import("@/app/panel/agenda/visita/[id]/mover/page");
const { default: NuevaVisita } = await import("@/app/panel/agenda/nueva/page");
const { HojaComoTeFue } = await import("@/app/panel/agenda/como-te-fue");

let db: BaseAgenda;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(local("2026-11-16T09:00")));
  db = agendaDePrueba();
  estado.sesion!.supabase = conOr(db.sesion);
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

  it("sin casa: antes de ir ofrece elegirla; de la que ya pasó no habla en futuro, y a la cancelada no se la pide", async () => {
    const tarjeta = async (cita: Record<string, unknown>) => {
      const [html] = (await dibujar({ propiedad_id: null, ...cita })).match(/<section class="u-tarjeta u-visita-casa".*?<\/section>/s)!;
      return html.split(/(?:<[^>]*>)+/).filter(Boolean).join("|");
    };
    // Lo de «¿Qué casa va a ver?» es el título de la lista que se abre.
    expect(await tarjeta({ estado: "agendada" })).toBe("Qué casa|Todavía no se sabe qué casa va a ver|Con la casa te digo a qué hora salir.|Elegir la casa|¿Qué casa va a ver?");
    expect(await tarjeta({ estado: "cancelada" })).toBe("Qué casa|No se anotó qué casa era");
    const YA_FUE = "Qué casa|No se anotó qué casa era|Al elegirla, esta visita sale también en la ficha de esa casa.|Elegir la casa|¿Qué casa era?";
    expect(await tarjeta({ estado: "confirmada", ...AYER })).toBe(YA_FUE);
    expect(await tarjeta({ estado: "realizada", ...AYER })).toBe(YA_FUE);
  });

  it("ya pasó y nadie dijo cómo salió: ¿cómo te fue?", async () => {
    const html = await dibujar({ estado: "confirmada", ...AYER });
    expect(partes(html)).toEqual({ arriba: ["¿Cómo te fue?"], abajo: ["¿Cómo te fue?"] });
    expect(html).not.toContain("Cómo llegar");
  });

  it("está pasando: dice a qué hora termina, como se dice", async () => {
    const ahora = (termina: string) => dibujar({ estado: "confirmada", inicio: local("2026-11-16T08:30"), fin: local(`2026-11-16T${termina}`) });
    expect(await ahora("13:00")).toContain("Es ahora: termina a la 1:00 p. m.");
    expect(await ahora("10:00")).toContain("Es ahora: termina a las 10:00 a. m.");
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

  it("con quien ya cerró con esa casa (la entrega de llaves): ni «ya se vendió» en rojo ni un plan B", async () => {
    Object.assign(db.de("propiedades", CASA_RIO_ORO)!, { estado: "vendida" });
    const otro = await dibujar({ estado: "confirmada" });
    expect(otro).toContain("Esta casa ya se vendió.");
    expect(otro).toContain("u-visita-planb");
    Object.assign(db.de("contactos", db.de("citas", ID.cita)!.contacto_id as string)!, { etapa: "cerrado", cierre_propiedad_id: CASA_RIO_ORO });
    const suya = await dibujar();
    expect(suya).toContain("Marta ya la compró.");
    expect(suya).not.toContain("Esta casa ya se vendió.");
    expect(suya).not.toContain("u-visita-planb");
  });

  it("lo que ya vio no se mezcla con la que tiene antes de esta y todavía no pasa", async () => {
    const marta = { ...db.de("citas", ID.cita)! };
    const otra = (n: number, cuando: string, estadoDeOtra: string, casa: string) => ({ ...marta, id: `40000000-0000-4000-8000-00000000009${n}`, estado: estadoDeOtra, propiedad_id: casa, inicio: local(`${cuando}:00`), fin: local(`${cuando}:30`) });
    const tarjeta = async (citas: Record<string, unknown>[]) => {
      db = agendaDePrueba({ citas });
      estado.sesion!.supabase = conOr(db.sesion);
      const [html] = (await dibujar()).match(/<section class="u-tarjeta u-visita-antes".*?<\/section>/s)!;
      return html.split(/(?:<[^>]*>)+/).filter(Boolean).join("|");
    };
    const hoyMasTarde = otra(1, "2026-11-16T16", "agendada", CASA_ESCAZU);
    expect(await tarjeta([marta, hoyMasTarde, otra(2, "2026-11-12T10", "realizada", CASA_RIO_ORO), otra(3, "2026-11-10T10", "no_asistio", CASA_RIO_ORO)])).toBe(
      "Lo que ya vio|1|Casa en Río Oro|Jueves 12 de noviembre|No anotaste qué le pareció.|Casa en Río Oro|No llegó|Martes 10 de noviembre|Antes de esta tiene otra|Casa en Escazú|Por confirmar|Lunes 16 de noviembre",
    );
    expect(await tarjeta([marta, otra(3, "2026-11-10T10", "no_asistio", CASA_RIO_ORO)])).toBe("Visitas anteriores|Casa en Río Oro|No llegó|Martes 10 de noviembre");
    expect(await tarjeta([marta, hoyMasTarde])).toBe("Lo que ya vio|Todavía ninguna.|Antes de esta tiene otra|Casa en Escazú|Por confirmar|Lunes 16 de noviembre");
    expect(await tarjeta([marta])).toBe("Lo que ya vio|Es la primera visita de Marta contigo.");
  });

  it("la de otro corredor no existe, ni para verla ni para moverla", async () => {
    await expect(dibujar({}, ID.citaAjena)).rejects.toBeInstanceOf(NoEncontrado);
    await expect(MoverVisita({ params: Promise.resolve({ id: ID.citaAjena }) })).rejects.toBeInstanceOf(NoEncontrado);
  });
});

describe("La pestaña del navegador", () => {
  const titulo = async (de: typeof pestana, id: string) => (await de({ params: Promise.resolve({ id }), searchParams: Promise.resolve({}) })).title;

  it("dice con quién es, para distinguir una visita de otra", async () => {
    expect(await titulo(pestana, ID.cita)).toBe("Visita con Marta Ríos");
    expect(await titulo(pestanaDeMover, ID.cita)).toBe("Mover la visita de Marta Ríos");
  });
  it("de otro corredor o con una dirección que no es de una visita, no dice de nadie", async () => {
    for (const id of [ID.citaAjena, "no-existe"]) expect(await titulo(pestana, id)).toBe("Visita");
  });
});

describe("¿Cómo te fue?", () => {
  const hoja = (visita: { estado: string; comoFue?: string }) =>
    renderToStaticMarkup(
      createElement(HojaComoTeFue, { abierta: true, alCerrar: () => {}, visita: { id: ID.cita, cliente: { id: ID.cliente, nombre: "Marta Ríos" }, casa: "Casa familiar con jardín", cuando: "ayer, 2:00 p. m.", ...visita } as VisitaPorAnotar }),
    ).replaceAll("\u00a0", " ");

  it("primero, qué pasó; lo demás sale al contestarlo", () => {
    const html = hoja({ estado: "confirmada" });
    expect(html).toContain("Marta Ríos");
    expect(["Se hizo", "No llegó", "Se canceló"].filter((t) => !html.includes(t))).toEqual([]);
    expect(html).not.toContain("¿Qué le pareció?");
    expect(html).not.toContain("Guardar");
  });

  it("al corregir trae lo que ya se contó, y se puede escribir o dictar", () => {
    const html = hoja({ estado: "realizada", comoFue: "Le gustó, pero… El patio le pareció chico." });
    expect(html).toContain("Cambiar el resultado");
    expect(html).toMatch(/<textarea[^>]*name="como_fue"[^>]*>El patio le pareció chico\.<\/textarea>/);
    expect(html).toMatch(/<input[^>]*name="opinion"[^>]*checked=""[^>]*value="pero"|<input[^>]*name="opinion"[^>]*value="pero"[^>]*checked=""/);
    expect(html).toContain('aria-label="Dictar con la voz"');
    expect(html).toContain("Al cliente no le llega nada.");
  });
});

describe("Agendar", () => {
  const agendar = async (q: Record<string, string> = {}) => renderToStaticMarkup(await NuevaVisita({ searchParams: Promise.resolve(q) })).replaceAll("\u00a0", " ");
  /** El valor con que sale un campo. */
  const campo = (html: string, nombre: string) => html.match(new RegExp(`<input[^>]*name="${nombre}"[^>]*>`))?.[0].match(/value="([^"]*)"/)?.[1] ?? null;

  it("F12: con una hora libre de otro día viene elegida; una de hoy que ya pasó, no: salen las que quedan hoy", async () => {
    const jueves = await agendar({ fecha: "2026-11-19", hora: "10:00" });
    expect([campo(jueves, "fecha"), campo(jueves, "hora")]).toEqual(["2026-11-19", "10:00"]);
    // Son las 9:00 a. m. de hoy, lunes 16.
    const hoy = await agendar({ fecha: "2026-11-16", hora: "08:00" });
    expect(campo(hoy, "hora") || "").toBe("");
    expect(hoy).toContain("Falta con quién");
    const horas = [...hoy.matchAll(/class="u-visita-hora"[^>]*>(.*?)<\/button>/g)].map((m) => m[1]!.replace(/<[^>]*>/g, ""));
    expect(hoy.indexOf("Lunes 16 de noviembre")).toBeGreaterThan(-1);
    expect(horas[0]).toBe("12:00 p. m.");
  });

  it("un cliente o una casa de otro corredor no salen: lo dice y no viene nadie elegido", async () => {
    const html = await agendar({ cliente: ID.clienteAjeno, casa: ID.casaAjena });
    expect(html).toContain("Ese cliente ya no está en tu lista: elige con quién es la visita.");
    expect(html).toContain("Esa casa ya no está en Mis casas: elige cuál va a ver.");
    expect(html).not.toContain("Ajeno");
    expect(html).not.toContain("Casa ajena");
  });
});

describe("Mover", () => {
  const mover = async (cita: Record<string, unknown> = {}) => {
    Object.assign(db.de("citas", ID.cita)!, cita);
    return renderToStaticMarkup(await MoverVisita({ params: Promise.resolve({ id: ID.cita }) })).replaceAll("\u00a0", " ");
  };
  it("dice para cuándo estaba y no trae ninguna hora elegida", async () => {
    const html = await mover();
    expect(html).toContain("Estaba para: mañana, martes 17 de noviembre, de 2:00 p. m. a 3:00 p. m. (1 hora) · Casa en Río Oro");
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
