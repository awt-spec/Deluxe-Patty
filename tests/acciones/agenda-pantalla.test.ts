import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { leerAgenda, type VisitaAgenda } from "@/lib/panel/agenda-datos";
import { leerPedido } from "@/lib/panel/agenda-vista";
import type { Corredor } from "@/lib/datos/tipos";
import { CASA_ESCAZU, CASA_RIO_ORO, agendaDePrueba, corredor as patricia, local, type BaseAgenda } from "./base-agenda";
import { conOr } from "./con-or";
import { ID, estado } from "./entorno";

// Lo que dicen las vistas de la agenda (app/panel/agenda/(vista)): Mi día, la semana y Todas. Es lunes 16 de noviembre de 2026, 9:00 a. m.;
// mañana a las 2 hay una visita por confirmar con Marta, en Río Oro. Marta nunca ha escrito.

vi.mock("next/navigation", async () => ({
  ...(await import("./mocks/navegacion")),
  useRouter: () => ({ refresh() {}, push() {}, replace() {} }),
  usePathname: () => "/panel/agenda",
  useSearchParams: () => new URLSearchParams(),
  unstable_rethrow: () => {},
}));
vi.mock("next/cache", () => import("./mocks/cache"));
vi.mock("next/headers", () => import("./mocks/headers"));
vi.mock("next/server", () => import("./mocks/servidor-next"));
vi.mock("@/lib/panel/sesion", () => import("./mocks/sesion"));
vi.mock("@/lib/supabase/admin", () => import("./mocks/admin"));

const { VistaMiDia } = await import("@/app/panel/agenda/(vista)/mi-dia");
const { VistaSemana } = await import("@/app/panel/agenda/(vista)/semana");
const { VistaTodas } = await import("@/app/panel/agenda/(vista)/todas");
const { VentanaCancelar, VentanaConfirmar } = await import("@/app/panel/agenda/visita/ventanas");
const { avisarleDe } = await import("@/lib/panel/visita-reglas");

const HOY = "2026-11-16";
const MANANA = "2026-11-17";
const MARTA = "20000000-0000-4000-8000-000000000004";
const corredor = patricia as unknown as Corredor;
const VISTAS = { dia: VistaMiDia, semana: VistaSemana, lista: VistaTodas };

let db: BaseAgenda;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(local(`${HOY}T09:00`)));
  db = agendaDePrueba();
  estado.sesion!.supabase = conOr(db.sesion);
});
afterEach(() => {
  expect(db.sinCorredor).toEqual([]);
  // Mirarla no cambia nada.
  expect(db.escrituras).toEqual([]);
  vi.useRealTimers();
});

const liso = (html: string) => html.replaceAll("\u00a0", " ");
const dibujar = async (q: Record<string, string>) => {
  const pedido = leerPedido(q, HOY);
  return renderToStaticMarkup(await VISTAS[pedido.vista as keyof typeof VISTAS]({ supabase: estado.sesion!.supabase as never, corredor, pedido, ahora: new Date(), hoy: HOY }));
};
/** Marta escribió a esa hora de hoy: hay chat, y hasta mañana a esa hora se le puede escribir. */
const escribio = (cuando: string) => db.agregar("conversaciones", { id: "70000000-0000-4000-8000-000000000009", corredor_id: ID.deluxe, contacto_id: MARTA, ultimo_mensaje_cliente_at: local(cuando), updated_at: local(cuando) });
const visita = async (): Promise<VisitaAgenda> => (await leerAgenda(db.sesion as never, corredor, MANANA, MANANA)).visitas.find((v) => v.id === ID.cita)!;
/** Lo que dice el botón de confirmar de la primera visita, y si lo que hace es abrir una ventana. */
const confirmar = (html: string) => /<button\b([^>]*u-agenda-confirmar[^>]*)>([^<]*)</.exec(html);

describe("Confirmar desde la agenda", () => {
  it("con quien no se le puede escribir no promete avisarle", async () => {
    const donde: Record<string, string>[] = [{ fecha: MANANA }, { vista: "lista", ver: "sin_confirmar" }];
    for (const q of donde) {
      const html = await dibujar(q);
      expect(confirmar(html)?.[2], q.vista).toBe("Confirmar");
      expect(html).not.toContain("Confirmar y avisarle");
    }
    // Escribió hace más de un día: WhatsApp ya no deja.
    escribio("2026-11-14T10:00");
    expect(confirmar(await dibujar({ fecha: MANANA }))?.[2]).toBe("Confirmar");
  });

  it("con quien escribió hoy, sí; y antes de mandarle nada se abre la ventana con el mensaje", async () => {
    escribio(`${HOY}T08:00`);
    const [, atributos, texto] = confirmar(await dibujar({ fecha: MANANA }))!;
    expect(texto).toBe("Confirmar y avisarle");
    expect(atributos).toContain('aria-haspopup="dialog"');
    expect(atributos).toContain("Marta");
  });
});

describe("Las ventanas de confirmar y cancelar, las mismas desde la agenda y desde la hoja de la visita", () => {
  const ventana = async (Cual: typeof VentanaConfirmar, que: "confirmar" | "cancelar") =>
    liso(renderToStaticMarkup(createElement(Cual, { id: ID.cita, abierta: true, alCerrar: () => {}, ...avisarleDe(que, await visita(), corredor, new Date()) })));
  /** Los botones que mandan, con lo que mandan. */
  const botones = (html: string) => [...html.matchAll(/<button\b([^>]*type="submit"[^>]*)>(.*?)<\/button>/g)].map(([, a, t]) => [t!.replace(/<[^>]*>/g, ""), /name="([^"]*)"/.exec(a!)?.[1] ?? null]);

  it("si le llega: el mensaje exacto, que ya no se puede deshacer, y la forma de no avisarle", async () => {
    escribio(`${HOY}T08:00`);
    const confirma = await ventana(VentanaConfirmar, "confirmar");
    expect(confirma).toContain("A Marta le llega por WhatsApp:");
    expect(confirma).toContain("Le confirmo su visita del martes 17 de noviembre, 2:00 p. m.");
    expect(confirma).toContain("Si le avisas, ya no se puede deshacer.");
    expect(botones(confirma)).toEqual([
      ["Sin avisarle", "callada"],
      ["Confirmar y avisarle", "avisar"],
    ]);
    const cancela = await ventana(VentanaCancelar, "cancelar");
    expect(cancela).toContain("la visita del martes 17 de noviembre, 2:00 p. m. queda cancelada");
    expect(cancela).toContain("Si le avisas, ya no se puede deshacer.");
    expect(botones(cancela)).toEqual([
      ["Cancelar sin avisarle", "callada"],
      ["Cancelar y avisarle", "avisar"],
    ]);
  });

  it("si no le llega: dice por qué, deja el texto para mandarlo a mano y no habla de avisarle", async () => {
    for (const html of [await ventana(VentanaConfirmar, "confirmar"), await ventana(VentanaCancelar, "cancelar")]) {
      expect(html).toContain("Marta no te ha escrito por aquí, y WhatsApp no deja escribirle primero.");
      expect(html).toContain("Abrir WhatsApp con el mensaje");
      expect(html).not.toContain("ya no se puede deshacer");
      expect(botones(html)).toHaveLength(1);
      expect(botones(html)[0]![1]).toBeNull();
    }
  });
});

describe("Lo que dice cada día", () => {
  it("si ya faltó antes, pide confirmarla; si ya está confirmada, no la manda a confirmar otra vez", async () => {
    db.agregar("citas", { id: "50000000-0000-4000-8000-000000000031", corredor_id: ID.deluxe, contacto_id: MARTA, propiedad_id: CASA_ESCAZU, inicio: local("2026-11-10T10:00"), fin: local("2026-11-10T11:00"), estado: "no_asistio" });
    expect(await dibujar({ fecha: MANANA })).toContain("La última vez no llegó: confírmala antes de salir.");
    db.de("citas", ID.cita)!.estado = "confirmada";
    expect(await dibujar({ fecha: MANANA })).not.toContain("antes de salir");
  });

  it("de cada cliente dice en qué va, salvo «Visita»: al lado de una visita no dice nada", async () => {
    const enQueVa = async (etapa: string) => {
      db.de("contactos", MARTA)!.etapa = etapa;
      return /u-agenda-como-va u-solo-pc">(.*?)<\/div>/.exec(await dibujar({ fecha: MANANA }))![1]!.replace(/<[^>]*>/g, "|").replace(/\|+/g, "|");
    };
    expect(await enQueVa("negociando")).toBe("|Negociando|Por confirmar|");
    expect(await enQueVa("visita")).toBe("|Por confirmar|");
  });

  it("la que viene se puede mover sin abrirla; la que ya empezó, no", async () => {
    const mover = `href="/panel/agenda/visita/${ID.cita}/mover"`;
    expect(await dibujar({ fecha: MANANA })).toContain(mover);
    vi.setSystemTime(new Date(local(`${MANANA}T14:30`)));
    expect(await dibujar({ fecha: MANANA })).not.toContain(mover);
  });

  it("a qué hora se vuelve, sin partir la hora ni los minutos en dos renglones", async () => {
    const html = await dibujar({ fecha: MANANA });
    expect(html).toMatch(/Vuelves a [^<]*? cerca de las \d+:\d\d\u00a0p\.\u00a0m\. \(\d+\u00a0min\)/);
  });

  it("para el lector de pantalla, «a la 1:00»", async () => {
    const semana = liso(await dibujar({ vista: "semana", fecha: "2026-11-18" }));
    expect(semana).toContain("a la 1:00 p. m.");
    expect(semana).not.toContain("a las 1:00");
  });
});

describe("Sin nada que mostrar", () => {
  it("no dice de más: puede ser solo un mes, una casa o los últimos tres meses", async () => {
    db.tablas.citas = [];
    const dice = async (ver: string, extra: Record<string, string> = {}) => liso(await dibujar({ vista: "lista", ver, ...extra }));
    expect(await dice("proximas")).toContain("No hay visitas por venir.");
    expect(await dice("sin_confirmar")).toContain("No hay ninguna sin confirmar.");
    expect(await dice("sin_anotar")).toContain("No hay ninguna sin anotar.");
    expect(await dice("pasadas")).toContain("No hay visitas pasadas.");
    expect(await dice("canceladas", { casa: CASA_RIO_ORO })).toContain("No hay visitas canceladas.");
  });
});
