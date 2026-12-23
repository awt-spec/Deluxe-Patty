import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Corredor } from "@/lib/datos/tipos";
import { CASA_ESCAZU, CASA_RIO_ORO, PERDIDO, agendaDePrueba, corredor as patricia, local, type BaseAgenda } from "./base-agenda";
import { ID, estado, type SupabaseFalso } from "./entorno";

// Lo que piden la visita, agendar y mover mientras se eligen las cosas (app/panel/agenda/visita/acciones.ts y lib/panel/visita-datos.ts):
// solo leen, y nada de otro corredor cambia lo que sale. Es lunes 16 de noviembre de 2026, 9:00 a. m.; mañana martes a las 2 hay una
// visita en Río Oro con Marta.

vi.mock("next/navigation", () => import("./mocks/navegacion"));
vi.mock("next/cache", () => import("./mocks/cache"));
vi.mock("next/headers", () => import("./mocks/headers"));
vi.mock("next/server", () => import("./mocks/servidor-next"));
vi.mock("@/lib/panel/sesion", () => import("./mocks/sesion"));
vi.mock("@/lib/supabase/admin", () => import("./mocks/admin"));

const { casasParaVisita, comoQuedaElDia, horasParaElegir } = await import("@/app/panel/agenda/visita/acciones");
const { casasParaElegir, clienteDelChat, clientesParaElegir, leerFichaDeVisita, visitasPorDelante } = await import("@/lib/panel/visita-datos");

const corredor = patricia as unknown as Corredor;
const PAUSADA = "60000000-0000-4000-8000-000000000013";
let db: BaseAgenda;
let foto: string;

/** La sesión, con `or`: la base en memoria no lo conoce, así que se aplica a lo que salió, con la misma frase que recibiría PostgREST. */
function conOr(sesion: SupabaseFalso): SupabaseFalso {
  type Fila = Record<string, unknown>;
  type Consulta = Record<string, (...a: unknown[]) => unknown> & PromiseLike<{ data: Fila[] | null }>;
  const envolver = (q: Consulta, pasa: (f: Fila) => boolean): Consulta =>
    new Proxy(q, {
      get(_, nombre: string) {
        if (nombre === "or")
          return (frase: string) => {
            const partes = [...frase.matchAll(/(\w+)\.in\.\(([^)]*)\)/g)].map(([, columna, lista]) => ({ columna: columna!, lista: lista!.split(",") }));
            return envolver(q, (f) => pasa(f) && partes.some((p) => p.lista.includes(String(f[p.columna]))));
          };
        if (nombre === "then") return (ok: (r: { data: Fila[] | null }) => unknown, no?: (e: unknown) => unknown) => q.then((r) => ok({ ...r, data: r.data?.filter(pasa) ?? null }), no);
        return (...a: unknown[]) => (nombre.endsWith("ingle") ? q[nombre]!(...a) : (q[nombre]!(...a), envolver(q, pasa)));
      },
    });
  return { from: (t: string) => envolver((sesion as unknown as { from: (t: string) => Consulta }).from(t), () => true) } as unknown as SupabaseFalso;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(local("2026-11-16T09:00")));
  db = agendaDePrueba();
  db.agregar("propiedades", { id: PAUSADA, corredor_id: ID.deluxe, codigo: "DP-3", titulo: "Casa pausada", zona: "Curridabat", canton: "Curridabat", estado: "inactiva" });
  foto = db.foto();
  estado.sesion!.supabase = conOr(db.sesion);
});
afterEach(() => {
  expect(db.sinCorredor).toEqual([]);
  // Mirar no cambia nada.
  expect(db.escrituras).toEqual([]);
  expect(db.foto()).toBe(foto);
  vi.useRealTimers();
});
const sesion = () => estado.sesion!.supabase as never;

describe("Entre quiénes y qué casas se elige", () => {
  it("sus clientes de todas las etapas, con su chat; ni él mismo ni los de otro corredor", async () => {
    const clientes = await clientesParaElegir(sesion(), corredor);
    expect(clientes.map((c) => c.nombre).sort()).toEqual(["Darío Solano", "Laura Mora", "Marta Ríos"]);
    const laura = clientes.find((c) => c.nombre === "Laura Mora")!;
    expect(laura).toMatchObject({ id: ID.cliente, chat: ID.conversacion, busca: {}, interes: null });
    expect(Date.parse(laura.escribio!)).toBe(Date.parse(local("2026-11-16T08:00")));
    expect(clientes.find((c) => c.id === PERDIDO)).toMatchObject({ etapa: "perdido", chat: null, escribio: null });
  });

  it("las casas que se ofrecen y, si se pide, la pausada; la de otro corredor nunca", async () => {
    const ids = async (tambien?: (string | null)[]) => (await casasParaElegir(sesion(), corredor, tambien)).map((c) => c.id).sort();
    expect(await ids()).toEqual([CASA_ESCAZU, CASA_RIO_ORO]);
    expect(await ids([PAUSADA, null])).toEqual([CASA_ESCAZU, CASA_RIO_ORO, PAUSADA]);
    expect(await ids([ID.casaAjena, "no es un id),estado.eq.(vendida"])).toEqual([CASA_ESCAZU, CASA_RIO_ORO]);
  });

  it("desde un chat, el cliente de ese chat; el de otro corredor no es nadie", async () => {
    expect(await clienteDelChat(sesion(), corredor, ID.conversacion)).toBe(ID.cliente);
    expect(await clienteDelChat(sesion(), corredor, ID.conversacionAjena)).toBeNull();
    expect(await clienteDelChat(sesion(), corredor, "nada")).toBeNull();
  });

  it("las visitas que ya tienen por delante: la más cercana primero, sin las que pasaron, las canceladas ni las de otro corredor", async () => {
    const otra = (id: string, inicio: string, estado: string) => ({ id: `50000000-0000-4000-8000-0000000000${id}`, corredor_id: ID.deluxe, contacto_id: ID.cliente, inicio: local(inicio), fin: local(inicio), estado });
    db.agregar("citas", otra("11", "2026-11-20T10:00", "confirmada"), otra("12", "2026-11-18T10:00", "cancelada"), otra("13", "2026-11-13T10:00", "agendada"), otra("14", "2026-11-16T15:30", "agendada"));
    foto = db.foto();
    const suyas = await visitasPorDelante(sesion(), corredor, new Date());
    expect(suyas.map((v) => ({ ...v, cuando: v.cuando.replaceAll("\u00a0", " ") }))).toEqual([
      { id: "50000000-0000-4000-8000-000000000014", cliente: ID.cliente, cuando: "lunes 16 de noviembre, 3:30 p. m.", casa: null },
      { id: ID.cita, cliente: "20000000-0000-4000-8000-000000000004", cuando: "martes 17 de noviembre, 2:00 p. m.", casa: "Casa en Río Oro" },
      { id: "50000000-0000-4000-8000-000000000011", cliente: ID.cliente, cuando: "viernes 20 de noviembre, 10:00 a. m.", casa: null },
    ]);
  });

  it("«Cambiar la casa» trae también la que ya tiene la visita, aunque esté pausada; de una visita ajena, nada", async () => {
    db.de("citas", ID.cita)!.propiedad_id = PAUSADA;
    foto = db.foto();
    expect((await casasParaVisita(ID.cita)).map((c) => c.id).sort()).toEqual([CASA_ESCAZU, CASA_RIO_ORO, PAUSADA]);
    expect(await casasParaVisita(ID.citaAjena)).toEqual([]);
    expect(await casasParaVisita("nada")).toEqual([]);
  });

  it("la hoja de una visita ajena sale vacía", async () => {
    expect(await leerFichaDeVisita(sesion(), corredor, ID.citaAjena)).toEqual({ casa: null, interes: null, escribio: null });
  });
});

describe("Las horas buenas", () => {
  it("primero el día en que ya va cerca de esa casa", async () => {
    // El martes ya va a Río Oro. Hoy lunes también tiene horas, pero sería otro viaje.
    const { dias, sinHoras } = await horasParaElegir({ casa: CASA_RIO_ORO });
    expect(dias.slice(0, 2)).toMatchObject([
      { fecha: "2026-11-17", cerca: "Río Oro" },
      { fecha: "2026-11-16", cerca: null },
    ]);
    expect(sinHoras).toBe(false);
    expect(dias.length).toBeLessThanOrEqual(8);
  });

  it("si se llegó desde un día, ese va de primero; si no tiene horas, lo dice", async () => {
    expect((await horasParaElegir({ casa: null, fecha: "2026-11-20" })).dias[0]!.fecha).toBe("2026-11-20");
    // El sábado no trabaja.
    const sabado = await horasParaElegir({ casa: null, fecha: "2026-11-21" });
    expect(sabado.sinHoras).toBe(true);
    expect(sabado.dias.length).toBeGreaterThan(0);
  });

  it("al mover, la hora que ya tiene no estorba ni se ofrece otra vez", async () => {
    const delMartes = async (visita?: string) => (await horasParaElegir({ casa: CASA_RIO_ORO, visita, fecha: "2026-11-17" })).dias[0]!.horas.map((h) => h.hora);
    const moviendo = await delMartes(ID.cita);
    expect(moviendo).not.toContain("14:00");
    // A la 1 terminaría justo cuando empieza la de las 2: sin moverla no hay tiempo entre una y otra; moviéndola, sí.
    expect(await delMartes()).not.toContain("13:00");
    expect(moviendo).toContain("13:00");
  });

  it("una casa o una visita de otro corredor no cambian nada: salen las horas libres de siempre", async () => {
    const siempre = await horasParaElegir({ casa: null });
    expect(await horasParaElegir({ casa: ID.casaAjena })).toEqual(siempre);
    expect(await horasParaElegir({ casa: null, visita: ID.citaAjena })).toEqual(siempre);
    expect(await horasParaElegir({ casa: "x", minutos: -5, visita: "y" })).toEqual(siempre);
  });
});

describe("Cómo queda ese día", () => {
  const como = (campos: Partial<Parameters<typeof comoQuedaElDia>[0]> = {}) => comoQuedaElDia({ fecha: "2026-11-17", hora: "10:00", minutos: 60, casa: CASA_ESCAZU, ...campos });

  it("la ruta con la visita nueva puesta, desde donde sale ese día", async () => {
    const d = (await como())!;
    expect(d.dia).toBe("martes 17 de noviembre");
    expect(d.paradas.map((p) => [p.esta, p.quien, p.donde])).toEqual([
      [true, null, "Escazú"],
      [false, "Marta Ríos", "Río Oro"],
    ]);
    expect(d.paradas[0]!.salida).toMatch(/^Sal de Lindora/);
    expect([d.problema, d.dudas]).toEqual([null, []]);
  });

  it("encima de otra dice con quién; moviendo esa misma, no", async () => {
    expect((await como({ hora: "14:30" }))!.problema).toContain("Marta Ríos");
    expect((await como({ hora: "14:30", visita: ID.cita }))!.problema).toBeNull();
    // Lo de otro corredor no aparece ni estorba.
    expect((await como({ hora: "10:30" }))!.problema).toBeNull();
    expect(JSON.stringify(await como())).not.toContain("Ajeno");
  });

  it("una casa ajena no presta su zona, y un día que no existe no da nada", async () => {
    expect((await como({ casa: ID.casaAjena }))!.paradas[0]).toMatchObject({ donde: null, salida: null });
    expect(await como({ fecha: "2026-02-31" })).toBeNull();
    expect(await como({ hora: "99:99" })).toBeNull();
  });
});
