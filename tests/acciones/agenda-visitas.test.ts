import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Corredor } from "@/lib/datos/tipos";
import type { PedidoHoras } from "@/lib/panel/horas-buenas";
import { aFormulario, type Resultado } from "@/lib/panel/resultado";
import { CASA_ESCAZU, CASA_RIO_ORO, PERDIDO, agendaDePrueba, corredor, local, type BaseAgenda } from "./base-agenda";
import { ID, estado, formulario } from "./entorno";

// Las visitas que la corredora maneja desde la agenda, con las funciones de verdad sobre una base en memoria que se porta como la real
// (tests/acciones/base-agenda.ts). Solo WhatsApp es un doble. Es lunes 16 de noviembre de 2026, 9:00 a. m. en Costa Rica.

vi.mock("next/navigation", () => import("./mocks/navegacion"));
vi.mock("next/cache", () => import("./mocks/cache"));
vi.mock("next/headers", () => import("./mocks/headers"));
vi.mock("next/server", () => import("./mocks/servidor-next"));
vi.mock("@/lib/panel/sesion", () => import("./mocks/sesion"));
vi.mock("@/lib/supabase/admin", () => import("./mocks/admin"));
const texto = vi.hoisted(() => vi.fn(async (_numero: string, _telefono: string, _texto: string) => "wamid"));
vi.mock("@/lib/asistente/dependencias", async () => {
  const { crearRepositorioSupabase } = await import("@/lib/datos/repositorio");
  const { estado } = await import("./entorno");
  const dependenciasPara = () => ({ repo: crearRepositorioSupabase(estado.admin as never), whatsapp: { texto }, registrar: () => {} });
  return { dependenciasPara, dependencias: dependenciasPara, alertar: vi.fn(), esperarAlertas: async () => {}, crearMedios: () => ({}) };
});

const agenda = await import("@/app/panel/agenda/acciones");
const { horasBuenas } = await import("@/lib/panel/horas-buenas");

const ENVIO = "6f1c2a8e-3b4d-4e5f-8a9b-0c1d2e3f4a5b";
const MARTA = "20000000-0000-4000-8000-000000000004";
let db: BaseAgenda;
let foto: string;

beforeEach(() => {
  vi.clearAllMocks();
  // Con lo que se firma lo que vuelve en "Deshacer" (lib/panel/sello.ts).
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "de-prueba");
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(local("2026-11-16T09:00")));
  db = agendaDePrueba();
  foto = db.foto();
});
afterEach(() => {
  expect(db.sinCorredor).toEqual([]);
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

const si = (r: Resultado) => {
  if (!r.ok) throw new Error(`No salió: ${r.error}`);
  return r;
};
const no = (r: Resultado) => {
  if (r.ok) throw new Error(`Salió bien: ${r.aviso}`);
  return r;
};
const alCliente = () => texto.mock.calls.map((c) => c[2]);
const visitaDe = (contacto: string) => db.tablas.citas.filter((c) => c.contacto_id === contacto);
const deshacer = (r: Resultado) => agenda.deshacerVisita(aFormulario(si(r).deshacer!));
/** Una visita que ya no está en pie, o de otra hora, en lugar de la de Marta. */
const conVisita = (cambios: Record<string, unknown>) => {
  Object.assign(db.de("citas", ID.cita)!, cambios);
  foto = db.foto();
};

describe("Agendar una visita", () => {
  const agendar = (campos: Record<string, string> = {}) =>
    agenda.agendarVisita(formulario({ contacto: ID.cliente, casa: CASA_ESCAZU, fecha: "2026-11-19", hora: "10:00", minutos: "60", envio: ENVIO, ...campos }));

  it("guarda la visita con su nota, lleva al cliente a Visita y pasa a ese día", async () => {
    const r = si(await agendar({ notas: "  Va con el esposo.\nLlevar el plano. " }));
    expect(r).toMatchObject({ aviso: "Visita agendada.", ir: "/panel/agenda?vista=dia&fecha=2026-11-19" });
    expect(visitaDe(ID.cliente)).toMatchObject([
      { corredor_id: ID.deluxe, propiedad_id: CASA_ESCAZU, inicio: "2026-11-19T16:00:00+00:00", fin: "2026-11-19T17:00:00+00:00", estado: "agendada", notas: "Va con el esposo.\nLlevar el plano." },
    ]);
    expect(db.de("contactos", ID.cliente)).toMatchObject({ etapa: "visita" });
    expect(db.historia(ID.cliente)).toEqual(["Visita agendada a Casa en Escazú para el jueves 19 de noviembre, 10:00 a. m."]);
  });

  it.each(["perdido", "cerrado"])("F1: respeta al cliente elegido aunque esté %s, sin moverlo de etapa", async (etapa) => {
    db.de("contactos", PERDIDO)!.etapa = etapa;
    si(await agendar({ contacto: PERDIDO }));
    expect(visitaDe(PERDIDO)).toHaveLength(1);
    expect(visitaDe(ID.cliente)).toHaveLength(0);
    expect(db.de("contactos", PERDIDO)).toMatchObject({ etapa });
  });

  it("F1: si no encuentra al cliente (o es de otro corredor) lo dice en su campo y no agenda a nadie", async () => {
    for (const contacto of ["", ID.clienteAjeno, "20000000-0000-4000-8000-000000000099", "1 or 1=1"]) {
      expect(no(await agendar({ contacto })), contacto).toMatchObject({ campo: "contacto" });
    }
    // Es la corredora misma.
    expect(no(await agendar({ contacto: "20000000-0000-4000-8000-000000000005" }))).toMatchObject({ campo: "contacto" });
    expect(db.foto()).toBe(foto);
  });

  describe("con alguien nuevo", () => {
    const nuevo = (campos: Record<string, string>) => agendar({ contacto: "", ...campos });

    it("lo agrega a sus clientes y le agenda la visita", async () => {
      const r = si(await nuevo({ nuevo_nombre: " Juan Pérez ", nuevo_telefono: "8765-4321" }));
      expect(r.aviso).toBe("Visita agendada. Agregué a Juan Pérez a tus clientes.");
      const juan = db.tablas.contactos.find((c) => c.telefono === "+50687654321")!;
      expect(juan).toMatchObject({ corredor_id: ID.deluxe, nombre: "Juan Pérez", origen: "otro", etapa: "visita" });
      expect(visitaDe(String(juan.id))).toHaveLength(1);
    });

    it("deshacer quita la visita y dice que la persona sigue en sus clientes", async () => {
      const r = si(await deshacer(await nuevo({ nuevo_nombre: "Juan Pérez", nuevo_telefono: "87654321" })));
      expect(r.aviso).toBe("Listo, quité la visita. Juan Pérez sigue en tus clientes.");
      const juan = db.tablas.contactos.find((c) => c.telefono === "+50687654321")!;
      expect(juan).toMatchObject({ nombre: "Juan Pérez", etapa: "nuevo" });
      expect(visitaDe(String(juan.id))).toEqual([]);
      expect(db.historia(String(juan.id))).toEqual([]);
    });

    it("si ese teléfono ya es de un cliente que se llama así, usa ese y lo dice", async () => {
      const r = si(await nuevo({ nuevo_nombre: "doña Laura", nuevo_telefono: "+506 8888 0001" }));
      expect(r.aviso).toBe("Visita agendada. Ese teléfono ya era de Laura Mora: la visita quedó a su nombre.");
      expect(visitaDe(ID.cliente)).toHaveLength(1);
      expect(db.de("contactos", ID.cliente)).toMatchObject({ nombre: "Laura Mora" });
      expect(db.tablas.contactos).toHaveLength(5);
    });

    describe("si ese teléfono es de un cliente que se llama de otra forma", () => {
      const rosa = { nuevo_nombre: "Rosa Vega", nuevo_telefono: "8888 0001" };
      const ES_DE_LAURA = "Ese teléfono es de Laura Mora, no de Rosa Vega. Revisa el número.";

      it("pregunta antes: no agenda, no agrega a nadie ni le escribe a la otra persona", async () => {
        expect(no(await nuevo({ ...rosa, avisar: "on" }))).toEqual({ ok: false, error: ES_DE_LAURA, seguir: "Sí, es la misma persona" });
        expect(db.foto()).toBe(foto);
        expect(alCliente()).toEqual([]);
      });

      it("con el sí queda a nombre de quien ya estaba, una sola vez aunque se toque dos, y se puede deshacer", async () => {
        no(await nuevo(rosa));
        const toques = await Promise.all([nuevo({ ...rosa, seguro: "si" }), nuevo({ ...rosa, seguro: "si" })]);
        for (const r of toques) expect(si(r)).toMatchObject({ aviso: expect.stringMatching(/^Visita agendada/), ir: "/panel/agenda?vista=dia&fecha=2026-11-19" });
        expect(visitaDe(ID.cliente)).toHaveLength(1);
        expect(db.de("contactos", ID.cliente)).toMatchObject({ nombre: "Laura Mora" });
        expect(db.tablas.contactos).toHaveLength(5);
        si(await deshacer(toques.find((r) => si(r).deshacer)!));
        expect(db.foto()).toBe(foto);
      });

      it("las dudas de la hora que ya se veían en la pantalla no la callan, y si no se veían van en la misma pregunta", async () => {
        // Sábado: ese día no enseña casas.
        const sabado = { ...rosa, fecha: "2026-11-21" };
        expect(no(await nuevo({ ...sabado, dudas_vistas: "si" }))).toEqual({ ok: false, error: ES_DE_LAURA, seguir: "Sí, es la misma persona" });
        const juntas = no(await nuevo(sabado));
        expect(juntas.seguir).toBe("Agendar igual");
        expect(juntas.error.startsWith(`${ES_DE_LAURA} `)).toBe(true);
        expect(juntas.error.length).toBeGreaterThan(ES_DE_LAURA.length + 10);
        expect(db.foto()).toBe(foto);
      });

      it("si a esa hora ya hay una visita con quien tiene ese teléfono, no dice que ya estaba agendada", async () => {
        si(await agendar());
        expect(no(await nuevo(rosa))).toMatchObject({ error: ES_DE_LAURA });
        expect(si(await nuevo({ ...rosa, seguro: "si" })).aviso).toBe("Esa visita ya estaba agendada.");
        expect(visitaDe(ID.cliente)).toHaveLength(1);
      });
    });

    it("si otra pestaña lo agrega en ese momento, usa al que ya quedó", async () => {
      db.antes["insert contactos"] = () => db.tablas.contactos.push({ id: "20000000-0000-4000-8000-000000000077", corredor_id: ID.deluxe, telefono: "+50687654321", nombre: "Juan", etapa: "nuevo" });
      si(await nuevo({ nuevo_nombre: "Juan", nuevo_telefono: "87654321" }));
      expect(visitaDe("20000000-0000-4000-8000-000000000077")).toHaveLength(1);
    });

    it("el teléfono malo, el suyo, el nombre largo o las dos cosas a la vez: cada error en su campo, sin guardar nada", async () => {
      expect(no(await nuevo({ nuevo_nombre: "Juan", nuevo_telefono: "123" }))).toMatchObject({ campo: "nuevo_telefono", error: "Revisa el teléfono: 8 números, o con +506." });
      expect(no(await nuevo({ nuevo_nombre: "Juan", nuevo_telefono: "" }))).toMatchObject({ campo: "nuevo_telefono" });
      expect(no(await nuevo({ nuevo_nombre: "Yo", nuevo_telefono: "88880005" }))).toMatchObject({ campo: "nuevo_telefono", error: expect.stringMatching(/tu número/) });
      expect(no(await nuevo({ nuevo_nombre: "x".repeat(121), nuevo_telefono: "87654321" }))).toMatchObject({ campo: "nuevo_nombre" });
      expect(no(await agendar({ nuevo_nombre: "Juan", nuevo_telefono: "87654321" }))).toMatchObject({ campo: "contacto", error: expect.stringMatching(/no los dos/) });
      expect(db.foto()).toBe(foto);
    });

    it("una duda o una hora ocupada no dejan al cliente a medio crear", async () => {
      no(await nuevo({ nuevo_nombre: "Juan", nuevo_telefono: "87654321", fecha: "2026-11-21" }));
      no(await nuevo({ nuevo_nombre: "Juan", nuevo_telefono: "87654321", fecha: "2026-11-17", hora: "14:30" }));
      expect(db.foto()).toBe(foto);
    });
  });

  it("cada error en su campo: día, hora, duración, casa y nota", async () => {
    const casos: [Record<string, string>, string, RegExp][] = [
      [{ fecha: "" }, "fecha", /Elige el día/],
      [{ fecha: "2026-02-31" }, "fecha", /Elige el día/],
      [{ hora: "25:00" }, "hora", /Elige la hora/],
      [{ fecha: "2026-11-10" }, "fecha", /Ese día ya pasó/],
      [{ fecha: "2026-11-16", hora: "08:00" }, "hora", /Esa hora ya pasó/],
      [{ minutos: "600" }, "minutos", /15 minutos y 4 horas/],
      [{ minutos: "una hora" }, "minutos", /15 minutos y 4 horas/],
      [{ casa: ID.casaAjena }, "casa", /No encontré esa casa/],
      [{ notas: "x".repeat(501) }, "notas", /muy larga/],
    ];
    for (const [campos, campo, error] of casos) {
      expect(no(await agendar(campos)), JSON.stringify(campos).slice(0, 60)).toMatchObject({ campo, error: expect.stringMatching(error) });
    }
    expect(db.foto()).toBe(foto);
  });

  it("sin casa y sin duración vale: usa la duración de siempre", async () => {
    si(await agendar({ casa: "", minutos: "" }));
    expect(visitaDe(ID.cliente)).toMatchObject([{ propiedad_id: null, fin: "2026-11-19T17:00:00+00:00" }]);
  });

  it("encima de otra visita dice con quién es y a qué hora, y no hay cómo saltárselo", async () => {
    for (const seguro of [{}, { seguro: "si" }] as Record<string, string>[]) {
      expect(no(await agendar({ fecha: "2026-11-17", hora: "14:30", ...seguro }))).toEqual({
        ok: false,
        error: "A esa hora ya tienes una visita con Marta Ríos, de 2:00 p. m. a 3:00 p. m.",
        campo: "hora",
      });
    }
    expect(db.foto()).toBe(foto);
  });

  it("si otra pestaña ocupa la hora justo antes, lo dice y se puede reintentar con el mismo formulario", async () => {
    db.antes["insert citas"] = () => db.tablas.citas.push({ id: "otra", corredor_id: ID.deluxe, contacto_id: MARTA, inicio: local("2026-11-19T10:30"), fin: local("2026-11-19T11:30"), estado: "agendada" });
    expect(no(await agendar())).toMatchObject({ campo: "hora", error: "A esa hora ya hay otra visita. Elige otra hora." });
    expect(db.tablas.alertas).toEqual([]);
    si(await agendar({ hora: "13:00" }));
  });

  describe("dudas: no lo impide, pero lo dice antes", () => {
    it("F5: pegada a otra visita dice cuántos minutos tarde llegaría", async () => {
      const r = no(await agendar({ fecha: "2026-11-17", hora: "15:00" }));
      expect(r).toEqual({ ok: false, error: "Llegarías unos 25 min tarde: antes tienes una visita en Río Oro que termina a las 3:00 p. m.", seguir: "Agendar igual" });
      expect(db.foto()).toBe(foto);
      si(await agendar({ fecha: "2026-11-17", hora: "15:00", seguro: "si" }));
      expect(visitaDe(ID.cliente)).toHaveLength(1);
    });

    it("fuera del horario, en un rato apartado o para 2036", async () => {
      db.tablas.bloqueos_agenda.push({ id: "b", corredor_id: ID.deluxe, inicio: local("2026-11-19T09:00"), fin: local("2026-11-19T12:00") });
      expect(no(await agendar())).toMatchObject({ error: "Eso cae en un rato que apartaste.", seguir: "Agendar igual" });
      expect(no(await agendar({ fecha: "2026-11-21" }))).toMatchObject({ error: "Eso cae fuera de tu horario de visitas.", seguir: "Agendar igual" });
      expect(no(await agendar({ fecha: "2036-11-19" }))).toMatchObject({ error: expect.stringMatching(/de 2036: falta más de medio año/), seguir: "Agendar igual" });
      // Lo que apartó otro corredor no cuenta.
      si(await agendar({ fecha: "2026-11-18" }));
    });
  });

  describe("F7: lo que recibe el cliente", () => {
    it("por confirmar se le propone y se le pregunta", async () => {
      const r = si(await agendar({ avisar: "on" }));
      expect(r.aviso).toBe("Visita agendada. Le avisé por WhatsApp.");
      expect(alCliente()).toEqual(["Le propongo la visita para ver Casa en Escazú el jueves 19 de noviembre, 10:00 a. m. ¿Le queda bien?"]);
      // Ya lo sabe el cliente: no se ofrece deshacer a escondidas.
      expect(r.deshacer).toBeUndefined();
    });

    it("si ya le dijo que sí, nace confirmada y se le confirma una sola vez", async () => {
      si(await agendar({ avisar: "on", confirmada: "on" }));
      expect(visitaDe(ID.cliente)).toMatchObject([{ estado: "confirmada" }]);
      expect(alCliente()).toEqual(["Le confirmo su visita para ver Casa en Escazú el jueves 19 de noviembre, 10:00 a. m. Patricia le estará esperando."]);
      const id = String(visitaDe(ID.cliente)[0]!.id);
      si(await agenda.cambiarLaVisita(formulario({ id, estado: "confirmada", avisar: "on" })));
      expect(alCliente()).toHaveLength(1);
    });

    it("sin chat de WhatsApp la agenda igual y lo dice", async () => {
      const r = si(await agendar({ contacto: PERDIDO, avisar: "on" }));
      expect(r.aviso).toBe("Visita agendada. No le avisé: no tiene chat de WhatsApp.");
      expect(r.deshacer).toBeDefined();
    });
  });

  it("doble toque: una sola visita, un solo cliente nuevo y los dos toques salen bien", async () => {
    const campos = { contacto: "", nuevo_nombre: "Juan", nuevo_telefono: "87654321" };
    const r = await Promise.all([agendar(campos), agendar(campos)]);
    for (const x of r) expect(si(x)).toMatchObject({ aviso: expect.stringMatching(/^Visita agendada/), ir: "/panel/agenda?vista=dia&fecha=2026-11-19" });
    expect(db.tablas.contactos).toHaveLength(6);
    expect(db.tablas.citas).toHaveLength(3);
  });

  it("mandar otra vez el mismo formulario (volver con «Atrás») no crea otra: dice que ya estaba", async () => {
    si(await agendar({ avisar: "on" }));
    expect(si(await agendar({ avisar: "on" }))).toEqual({ ok: true, aviso: "Esa visita ya estaba agendada.", ir: "/panel/agenda?vista=dia&fecha=2026-11-19" });
    expect(visitaDe(ID.cliente)).toHaveLength(1);
    expect(alCliente()).toHaveLength(1);
  });

  it("deshacer deja todo como estaba, y el mismo formulario puede volver a agendar", async () => {
    const r = await agendar({ notas: "Llevar el plano" });
    expect(si(await deshacer(r)).aviso).toBe("Listo, quité la visita.");
    expect(db.foto()).toBe(foto);
    si(await agendar());
    expect(visitaDe(ID.cliente)).toHaveLength(1);
  });

  it("si ya está en Google Calendar, deshacer la cancela para que también se quite de allá", async () => {
    const r = await agendar();
    Object.assign(visitaDe(ID.cliente)[0]!, { calendario_sincronizado_at: local("2026-11-16T09:00") });
    si(await deshacer(r));
    expect(visitaDe(ID.cliente)).toMatchObject([{ estado: "cancelada" }]);
  });

  it("deshacer no le pasa por encima a lo que cambió después", async () => {
    const r = await agendar();
    Object.assign(visitaDe(ID.cliente)[0]!, { estado: "confirmada" });
    expect(no(await deshacer(r)).error).toMatch(/ya cambió/);
    expect(visitaDe(ID.cliente)).toHaveLength(1);
  });
});

describe("Mover una visita", () => {
  const mover = (campos: Record<string, string> = {}) => agenda.moverLaVisita(formulario({ id: ID.cita, fecha: "2026-11-18", hora: "10:00", envio: ENVIO, ...campos }));

  it("la mueve, la deja por confirmar, reinicia el recordatorio y lo dice; deshacer deja todo como estaba", async () => {
    conVisita({ estado: "confirmada", recordatorio_enviado_at: "2026-11-16T14:00:00+00:00" });
    const r = si(await mover());
    expect(r.aviso).toBe("Visita movida. Quedó por confirmar.");
    expect(r.ir).toBeUndefined();
    expect(db.de("citas", ID.cita)).toMatchObject({ inicio: "2026-11-18T16:00:00+00:00", fin: "2026-11-18T17:00:00+00:00", estado: "agendada", recordatorio_enviado_at: null });
    expect(si(await deshacer(r)).aviso).toBe("Listo, quedó como estaba.");
    expect(db.foto()).toBe(foto);
  });

  it("F11: al fallar contesta en el campo, sin tocar la visita", async () => {
    expect(no(await mover({ fecha: "" }))).toMatchObject({ campo: "fecha" });
    expect(no(await mover({ hora: "" }))).toMatchObject({ campo: "hora" });
    expect(no(await mover({ fecha: "2026-11-10" }))).toMatchObject({ campo: "fecha", error: expect.stringMatching(/ya pasó/) });
    expect(db.foto()).toBe(foto);
  });

  it("F30: a la hora que ya tiene dice que ya estaba, aunque esa hora caiga fuera del horario", async () => {
    conVisita({ inicio: "2026-11-21T16:00:00+00:00", fin: "2026-11-21T17:00:00+00:00" });
    expect(si(await mover({ fecha: "2026-11-21", hora: "10:00", avisar: "on" }))).toEqual({ ok: true, aviso: "Ya estaba a esa hora." });
    expect(db.foto()).toBe(foto);
    expect(texto).not.toHaveBeenCalled();
  });

  it("F5: revisa el traslado con las demás, no consigo misma", async () => {
    db.tablas.citas.push({ id: "50000000-0000-4000-8000-000000000009", corredor_id: ID.deluxe, contacto_id: ID.cliente, propiedad_id: CASA_ESCAZU, inicio: local("2026-11-18T09:00"), fin: local("2026-11-18T10:00"), estado: "confirmada" });
    expect(no(await mover())).toEqual({ ok: false, error: "Llegarías unos 25 min tarde: antes tienes una visita en Escazú que termina a las 10:00 a. m.", seguir: "Moverla igual" });
    // Media hora más tarde que ahora: choca con su propia hora, y eso no cuenta.
    si(await mover({ fecha: "2026-11-17", hora: "14:30" }));
  });

  it("encima de otra visita, o si otra pestaña le gana la hora: error en la hora", async () => {
    db.tablas.citas.push({ id: "50000000-0000-4000-8000-000000000009", corredor_id: ID.deluxe, contacto_id: ID.cliente, inicio: local("2026-11-18T10:30"), fin: local("2026-11-18T11:30"), estado: "agendada" });
    expect(no(await mover())).toMatchObject({ campo: "hora", error: "A esa hora ya tienes una visita con Laura Mora, de 10:30 a. m. a 11:30 a. m." });
    db.antes["update citas"] = () => db.tablas.citas.push({ id: "otra", corredor_id: ID.deluxe, contacto_id: MARTA, inicio: local("2026-11-19T10:00"), fin: local("2026-11-19T11:00"), estado: "agendada" });
    expect(no(await mover({ fecha: "2026-11-19" }))).toMatchObject({ campo: "hora", error: "A esa hora ya hay otra visita. Elige otra hora." });
    expect(db.tablas.alertas).toEqual([]);
  });

  it("si le avisó al cliente no ofrece deshacer; le pregunta si le queda bien", async () => {
    db.tablas.conversaciones.push({ id: "c-marta", corredor_id: ID.deluxe, contacto_id: MARTA, control: "corredor", ultimo_mensaje_cliente_at: local("2026-11-16T08:30") });
    const r = si(await mover({ avisar: "on" }));
    expect(r).toEqual({ ok: true, aviso: "Visita movida. Le avisé por WhatsApp." });
    expect(alCliente()).toEqual(["Le escribo para cambiar su visita a Casa en Río Oro: en vez del martes 17 de noviembre, 2:00 p. m., sería el miércoles 18 de noviembre, 10:00 a. m. ¿Le queda bien?"]);
  });

  it("el aviso no le quita el chat a la asistente: ella atiende el «sí»; si ya lo llevaba la corredora, sigue siendo suyo", async () => {
    for (const control of ["asistente", "corredor"]) {
      db.tablas.conversaciones = [{ id: "c-marta", corredor_id: ID.deluxe, contacto_id: MARTA, control, ultimo_mensaje_cliente_at: local("2026-11-16T08:30") }];
      si(await mover({ avisar: "on", hora: control === "asistente" ? "10:00" : "11:00" }));
      expect(db.de("conversaciones", "c-marta")).toMatchObject({ control });
    }
    expect(alCliente()).toHaveLength(2);
  });

  it("una cancelada, una de otro corredor o una que no existe no se mueven, y dicen por qué", async () => {
    expect(no(await mover({ id: ID.citaAjena })).error).toBe("No encontré la visita.");
    expect(no(await mover({ id: "x" })).error).toBe("No encontré la visita.");
    conVisita({ estado: "cancelada" });
    expect(no(await mover()).error).toBe("Esa visita está cancelada: agenda una nueva.");
    expect(db.foto()).toBe(foto);
  });

  it("deshacer cuando ya hay otra visita a la hora de antes lo dice y no la encima", async () => {
    const r = await mover();
    db.tablas.citas.push({ id: "otra", corredor_id: ID.deluxe, contacto_id: ID.cliente, inicio: local("2026-11-17T14:00"), fin: local("2026-11-17T15:00"), estado: "agendada" });
    expect(no(await deshacer(r)).error).toBe("A la hora de antes ya hay otra visita.");
    expect(db.de("citas", ID.cita)).toMatchObject({ inicio: "2026-11-18T16:00:00+00:00" });
  });
});

describe("Confirmar, cancelar y decir cómo salió", () => {
  const cambiar = (campos: Record<string, string>) => agenda.cambiarLaVisita(formulario({ id: ID.cita, ...campos }));
  const pasada = { inicio: "2026-11-13T16:00:00+00:00", fin: "2026-11-13T17:00:00+00:00" };
  const chatDeMarta = () => db.tablas.conversaciones.push({ id: "c-marta", corredor_id: ID.deluxe, contacto_id: MARTA, control: "corredor", ultimo_mensaje_cliente_at: local("2026-11-16T08:30") });

  it("confirmar le avisa una vez; sin aviso se puede deshacer", async () => {
    const r = await cambiar({ estado: "confirmada" });
    expect(si(r).aviso).toBe("Visita confirmada.");
    si(await deshacer(r));
    expect(db.foto()).toBe(foto);
    chatDeMarta();
    expect(si(await cambiar({ estado: "confirmada", avisar: "on" }))).toEqual({ ok: true, aviso: "Visita confirmada. Le avisé por WhatsApp." });
    expect(alCliente()).toEqual(["Le confirmo su visita del martes 17 de noviembre, 2:00 p. m."]);
  });

  it("F7: nunca recibe dos veces el mismo «Le confirmo», ni moviéndola y devolviéndola a su hora", async () => {
    chatDeMarta();
    si(await cambiar({ estado: "confirmada", avisar: "on" }));
    si(await agenda.moverLaVisita(formulario({ id: ID.cita, fecha: "2026-11-18", hora: "10:00" })));
    si(await agenda.moverLaVisita(formulario({ id: ID.cita, fecha: "2026-11-17", hora: "14:00" })));
    expect(si(await cambiar({ estado: "confirmada", avisar: "on" })).aviso).toBe("Visita confirmada. Ya se lo habías confirmado.");
    expect(alCliente()).toHaveLength(1);
  });

  it("«Se hizo» con lo que contó: queda en la Historia y deja el recordatorio; deshacer lo quita todo", async () => {
    conVisita(pasada);
    const r = await cambiar({ estado: "realizada", como_fue: "Le encantó la cocina." });
    expect(si(r).aviso).toBe("Listo, la visita quedó hecha. Te dejé un recordatorio para mañana: preguntarle qué le pareció.");
    expect(db.historia(MARTA)).toEqual(["Fue a ver la casa Casa en Río Oro", "Cómo fue la visita: Le encantó la cocina."]);
    expect(db.de("contactos", MARTA)).toMatchObject({ seguimiento_fecha: "2026-11-17", seguimiento_nota: "Preguntarle qué le pareció Casa en Río Oro" });
    si(await deshacer(r));
    expect(db.foto()).toBe(foto);
  });

  it("no pisa un recordatorio que ya tenía, y al deshacer tampoco lo quita", async () => {
    conVisita(pasada);
    Object.assign(db.de("contactos", MARTA)!, { seguimiento_fecha: "2026-11-20", seguimiento_nota: "Mandarle el plano" });
    foto = db.foto();
    const r = await cambiar({ estado: "realizada" });
    expect(si(r).aviso).toBe("Listo, la visita quedó hecha.");
    expect(db.de("contactos", MARTA)).toMatchObject({ seguimiento_fecha: "2026-11-20" });
    si(await deshacer(r));
    expect(db.foto()).toBe(foto);
  });

  it("si cambió el recordatorio después, deshacer lo respeta", async () => {
    conVisita(pasada);
    const r = await cambiar({ estado: "realizada" });
    Object.assign(db.de("contactos", MARTA)!, { seguimiento_nota: "Llamarla el viernes" });
    si(await deshacer(r));
    expect(db.de("contactos", MARTA)).toMatchObject({ seguimiento_nota: "Llamarla el viernes" });
    expect(db.de("citas", ID.cita)).toMatchObject({ estado: "agendada" });
  });

  it("una que todavía no pasa: «Se hizo» y «No llegó» preguntan antes", async () => {
    for (const estado of ["realizada", "no_asistio"]) {
      expect(no(await cambiar({ estado }))).toEqual({ ok: false, error: "Esa visita es el martes 17 de noviembre, 2:00 p. m.: todavía no pasa.", seguir: "Anotarla igual" });
    }
    expect(db.foto()).toBe(foto);
    si(await cambiar({ estado: "realizada", como_fue: "Vino un día antes", seguro: "si" }));
    expect(db.de("citas", ID.cita)).toMatchObject({ estado: "realizada" });
    // Con su fecha: sin ella, lo que contó se le pegaría a la última que sí había empezado.
    expect(db.historia(MARTA)).toEqual(["Visita a Casa en Río Oro del martes 17 de noviembre, 2:00 p. m., corregida: se hizo antes de esa hora", "Cómo fue la visita: Vino un día antes"]);
  });

  it("una que ya pasó no se confirma, y al cancelarla no se le escribe al cliente", async () => {
    conVisita(pasada);
    chatDeMarta();
    expect(no(await cambiar({ estado: "confirmada", avisar: "on" })).error).toBe("Esa visita ya pasó: anota cómo salió.");
    expect(si(await cambiar({ estado: "cancelada", avisar: "on" })).aviso).toBe("Visita cancelada.");
    expect(texto).not.toHaveBeenCalled();
  });

  it("cancelar una que viene le avisa y no saca de la pantalla (F31)", async () => {
    chatDeMarta();
    expect(si(await cambiar({ estado: "cancelada", avisar: "on" }))).toEqual({ ok: true, aviso: "Visita cancelada. Le avisé por WhatsApp." });
    expect(alCliente()).toEqual(["Le escribo para avisarle que la visita del martes 17 de noviembre, 2:00 p. m. queda cancelada. Con gusto buscamos otro día."]);
  });

  it("lo que contó demasiado largo, un estado inventado o una visita ajena no cambian nada", async () => {
    conVisita(pasada);
    expect(no(await cambiar({ estado: "realizada", como_fue: "x".repeat(481) }))).toMatchObject({ campo: "como_fue" });
    no(await cambiar({ estado: "borrada" }));
    no(await cambiar({ estado: "agendada" }));
    expect(no(await agenda.cambiarLaVisita(formulario({ id: ID.citaAjena, estado: "cancelada" }))).error).toBe("No encontré la visita.");
    expect(db.foto()).toBe(foto);
  });
});

describe("F8: corregir un resultado equivocado", () => {
  const corregir = (campos: Record<string, string>) => agenda.corregirResultado(formulario({ id: ID.cita, ...campos }));
  const cerrada = (estado: string) => conVisita({ estado, inicio: "2026-11-13T16:00:00+00:00", fin: "2026-11-13T17:00:00+00:00" });
  const automatico = { seguimiento_fecha: "2026-11-17", seguimiento_nota: "Preguntarle qué le pareció Casa en Río Oro" };

  it("de «No llegó» a «Se hizo»: rastro en la Historia, recordatorio, y la etapa no se toca", async () => {
    cerrada("no_asistio");
    Object.assign(db.de("contactos", MARTA)!, { etapa: "negociando" });
    foto = db.foto();
    const r = await corregir({ estado: "realizada", como_fue: "Llegó tarde pero le gustó" });
    expect(si(r).aviso).toBe("Corregido: se hizo. Te dejé un recordatorio para mañana: preguntarle qué le pareció.");
    expect(db.historia(MARTA)).toEqual([
      "Visita a Casa en Río Oro del viernes 13 de noviembre, 10:00 a. m., corregida: se hizo (antes decía «no llegó»)",
      "Cómo fue la visita: Llegó tarde pero le gustó",
    ]);
    expect(db.de("contactos", MARTA)).toMatchObject({ etapa: "negociando", ...automatico });
    si(await deshacer(r));
    expect(db.foto()).toBe(foto);
  });

  it("de «Se hizo» a «No llegó» quita el recordatorio que se había puesto solo; deshacer lo devuelve", async () => {
    cerrada("realizada");
    Object.assign(db.de("contactos", MARTA)!, automatico);
    foto = db.foto();
    const r = await corregir({ estado: "no_asistio" });
    expect(si(r).aviso).toBe("Corregido: no llegó. Quité el recordatorio de preguntarle qué le pareció.");
    expect(db.de("contactos", MARTA)).toMatchObject({ seguimiento_fecha: null, seguimiento_nota: null });
    si(await deshacer(r));
    expect(db.foto()).toBe(foto);
  });

  it("un recordatorio que escribió ella se queda", async () => {
    cerrada("realizada");
    Object.assign(db.de("contactos", MARTA)!, { seguimiento_fecha: "2026-11-17", seguimiento_nota: "Mandarle el plano" });
    expect(si(await corregir({ estado: "cancelada" })).aviso).toBe("Corregido: se canceló.");
    expect(db.de("contactos", MARTA)).toMatchObject({ seguimiento_nota: "Mandarle el plano" });
  });

  it("volver a ponerla en pie: no le escribe al cliente y lo dice; si la hora ya está tomada, no la encima", async () => {
    conVisita({ estado: "cancelada" });
    expect(si(await corregir({ estado: "confirmada" })).aviso).toBe("Corregido: sigue en pie. Al cliente no le escribí.");
    expect(db.de("citas", ID.cita)).toMatchObject({ estado: "confirmada" });
    expect(texto).not.toHaveBeenCalled();
    conVisita({ estado: "cancelada" });
    db.tablas.citas.push({ id: "otra", corredor_id: ID.deluxe, contacto_id: ID.cliente, inicio: local("2026-11-17T14:30"), fin: local("2026-11-17T15:30"), estado: "agendada" });
    expect(no(await corregir({ estado: "agendada" })).error).toBe("A esa hora ya hay otra visita: agéndala en otra hora.");
  });

  it("el mismo resultado con una frase solo suma la frase; sin nada, dice que ya estaba así", async () => {
    cerrada("realizada");
    expect(si(await corregir({ estado: "realizada" }))).toEqual({ ok: true, aviso: "Ya estaba así." });
    expect(db.foto()).toBe(foto);
    expect(si(await corregir({ estado: "realizada", como_fue: "Quiere volver con el papá" })).aviso).toBe("Anotado en su Historia.");
    // El renglón dice de cuál visita es: si tuvo otra después, lo contado no se le puede pegar a la otra.
    expect(db.historia(MARTA)).toEqual(["Visita a Casa en Río Oro del viernes 13 de noviembre, 10:00 a. m., corregida: se contó cómo fue", "Cómo fue la visita: Quiere volver con el papá"]);
  });

  it.each([["no_asistio", "no llegó"], ["cancelada", "se canceló"]])("contar por qué de una que quedó como «%s» lo dice en el renglón", async (estado, dice) => {
    cerrada(estado);
    expect(si(await corregir({ estado, como_fue: "Se le enfermó el hijo" })).aviso).toBe("Anotado en su Historia.");
    expect(db.historia(MARTA)).toEqual([`Visita a Casa en Río Oro del viernes 13 de noviembre, 10:00 a. m., corregida: ${dice} (se contó por qué)`, "Cómo fue la visita: Se le enfermó el hijo"]);
  });

  it("una que sigue en pie no tiene resultado que corregir; y una ajena no se toca", async () => {
    expect(no(await corregir({ estado: "realizada" })).error).toMatch(/todavía no tiene resultado/);
    expect(no(await agenda.corregirResultado(formulario({ id: ID.citaAjena, estado: "realizada" }))).error).toBe("No encontré la visita.");
    no(await corregir({ estado: "inventado" }));
    expect(db.foto()).toBe(foto);
  });
});

describe("F4: la nota, la casa y la duración de una visita", () => {
  const guardar = (campos: Record<string, string>) => agenda.guardarDetalleVisita(formulario({ id: ID.cita, ...campos }));

  it("guarda la nota (la escribe el backend: la sesión no puede) y se puede deshacer", async () => {
    const r = await guardar({ notas: " Va con el esposo. " });
    expect(si(r).aviso).toBe("Nota guardada.");
    expect(db.de("citas", ID.cita)).toMatchObject({ notas: "Va con el esposo.", propiedad_id: CASA_RIO_ORO });
    expect(db.escrituras.map((e) => [e.quien, e.op, e.tabla])).toEqual([["backend", "update", "citas"]]);
    si(await deshacer(r));
    expect(db.foto()).toBe(foto);
    // Vacía la quita.
    si(await guardar({ notas: "Algo" }));
    expect(si(await guardar({ notas: "" })).aviso).toBe("Nota quitada.");
    expect(db.de("citas", ID.cita)).toMatchObject({ notas: null });
  });

  it("cambia la casa y lo deja en la Historia; una ajena, error en su campo", async () => {
    const r = await guardar({ casa: CASA_ESCAZU });
    expect(si(r).aviso).toBe("Ahora es para ver Casa en Escazú. Al cliente no le escribí.");
    expect(db.historia(MARTA)).toEqual(["La visita del martes 17 de noviembre, 2:00 p. m. ahora es a Casa en Escazú (antes, Casa en Río Oro)"]);
    si(await deshacer(r));
    expect(db.foto()).toBe(foto);
    expect(no(await guardar({ casa: ID.casaAjena }))).toMatchObject({ campo: "casa" });
    expect(si(await guardar({ casa: "" })).aviso).toBe("La visita quedó sin casa. Al cliente no le escribí.");
    expect(db.de("citas", ID.cita)).toMatchObject({ propiedad_id: null });
  });

  it("con otra casa vuelve a revisar el traslado", async () => {
    db.tablas.citas.push({ id: "50000000-0000-4000-8000-000000000009", corredor_id: ID.deluxe, contacto_id: ID.cliente, propiedad_id: CASA_RIO_ORO, inicio: local("2026-11-17T15:10"), fin: local("2026-11-17T16:00"), estado: "agendada" });
    expect(no(await guardar({ casa: CASA_ESCAZU }))).toEqual({ ok: false, error: "Llegarías unos 15 min tarde a la visita de las 3:10 p. m. en Río Oro.", seguir: "Guardar igual" });
    si(await guardar({ casa: CASA_ESCAZU, seguro: "si" }));
  });

  it("cambia la duración sin encimarla con la siguiente", async () => {
    const r = await guardar({ minutos: "90" });
    expect(si(r).aviso).toBe("Ahora dura 1 hora y media: termina a las 3:30 p. m.");
    si(await deshacer(r));
    db.tablas.citas.push({ id: "50000000-0000-4000-8000-000000000009", corredor_id: ID.deluxe, contacto_id: ID.cliente, propiedad_id: CASA_RIO_ORO, inicio: local("2026-11-17T15:30"), fin: local("2026-11-17T16:00"), estado: "agendada" });
    expect(no(await guardar({ minutos: "120" }))).toMatchObject({ campo: "minutos", error: "Se encima con la visita de Laura Mora, de 3:30 p. m. a 4:00 p. m." });
    expect(no(await guardar({ minutos: "5" }))).toMatchObject({ campo: "minutos" });
  });

  it("de una visita ya hecha se corrige la casa o la nota sin preguntar por traslados ni choques", async () => {
    conVisita({ estado: "realizada" });
    db.tablas.citas.push({ id: "50000000-0000-4000-8000-000000000009", corredor_id: ID.deluxe, contacto_id: ID.cliente, propiedad_id: CASA_RIO_ORO, inicio: local("2026-11-17T14:00"), fin: local("2026-11-17T15:00"), estado: "realizada" });
    expect(si(await guardar({ casa: CASA_ESCAZU, notas: "Era la de Escazú" })).aviso).toBe("Ahora es para ver Casa en Escazú. Nota guardada.");
  });

  it("si el recordatorio que se puso solo nombra la casa de antes, cambia con ella", async () => {
    conVisita({ estado: "realizada" });
    Object.assign(db.de("contactos", MARTA)!, { seguimiento_fecha: "2026-11-18", seguimiento_nota: "Preguntarle qué le pareció Casa en Río Oro" });
    foto = db.foto();
    const r = await guardar({ casa: CASA_ESCAZU });
    expect(db.de("contactos", MARTA)).toMatchObject({ seguimiento_fecha: "2026-11-18", seguimiento_nota: "Preguntarle qué le pareció Casa en Escazú" });
    si(await deshacer(r));
    expect(db.foto()).toBe(foto);
  });

  it("sin cambios lo dice; con una visita ajena no escribe nada", async () => {
    expect(si(await guardar({ notas: "", casa: CASA_RIO_ORO, minutos: "60" }))).toEqual({ ok: true, aviso: "No había nada que cambiar." });
    expect(no(await guardar({ notas: "x".repeat(501) }))).toMatchObject({ campo: "notas" });
    expect(no(await agenda.guardarDetalleVisita(formulario({ id: ID.citaAjena, notas: "x" }))).error).toBe("No encontré la visita.");
    expect(db.foto()).toBe(foto);
  });
});

describe("Deshacer solo acepta lo que firmó el servidor", () => {
  const vuelta = async () => si(await agenda.moverLaVisita(formulario({ id: ID.cita, fecha: "2026-11-18", hora: "10:00" }))).deshacer!.vuelta!;

  it("inventado, cambiado a mano, de otro corredor o de hace dos horas: no toca nada", async () => {
    const buena = await vuelta();
    foto = db.foto();
    const [cuerpo, firma] = buena.split(".") as [string, string];
    const cambiado = Buffer.from(Buffer.from(cuerpo, "base64url").toString().replace(ID.cita, ID.citaAjena)).toString("base64url");
    for (const v of ["", "x.y", buena.slice(0, -2), `${cambiado}.${firma}`]) {
      expect(no(await agenda.deshacerVisita(formulario({ vuelta: v }))).error).toMatch(/Ya no se puede deshacer/);
    }
    estado.sesion!.corredor = { ...estado.sesion!.corredor, id: ID.otro };
    no(await agenda.deshacerVisita(formulario({ vuelta: buena })));
    estado.sesion!.corredor = { ...estado.sesion!.corredor, id: ID.deluxe };
    vi.setSystemTime(new Date(local("2026-11-16T11:01")));
    no(await agenda.deshacerVisita(formulario({ vuelta: buena })));
    expect(db.foto()).toBe(foto);
  });

  it("sin con qué firmar no ofrece deshacer, pero la visita se mueve igual", async () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    expect(si(await agenda.moverLaVisita(formulario({ id: ID.cita, fecha: "2026-11-18", hora: "10:00" })))).toEqual({ ok: true, aviso: "Visita movida." });
  });
});

describe("Lo de alrededor falla", () => {
  it("si no se puede leer la agenda, no agenda a ciegas", async () => {
    db.falla["select citas"] = { code: "57014" };
    expect(no(await agenda.agendarVisita(formulario({ contacto: ID.cliente, fecha: "2026-11-19", hora: "10:00" }))).error).toMatch(/No pude revisar tu agenda/);
    expect(db.foto()).toBe(foto);
  });

  it("si la Historia o el aviso fallan, la visita queda y se dice lo que se sabe", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    db.falla["insert actividades"] = { code: "57014" };
    texto.mockRejectedValueOnce(new Error("Meta no contesta"));
    const r = si(await agenda.agendarVisita(formulario({ contacto: ID.cliente, fecha: "2026-11-19", hora: "10:00", avisar: "on" })));
    expect(r.aviso).toMatch(/^Visita agendada\. No le pude avisar/);
    expect(visitaDe(ID.cliente)).toHaveLength(1);
    // El mensaje salió, pero no se pudo anotar en el chat: se dice, y no se ofrece deshacer.
    db.falla["insert mensajes"] = { code: "57014" };
    db.tablas.conversaciones.push({ id: "c-marta", corredor_id: ID.deluxe, contacto_id: MARTA, control: "corredor", ultimo_mensaje_cliente_at: local("2026-11-16T08:30") });
    const m = si(await agenda.moverLaVisita(formulario({ id: ID.cita, fecha: "2026-11-18", hora: "10:00", avisar: "on" })));
    expect(m).toEqual({ ok: true, aviso: "Visita movida. Le avisé por WhatsApp, pero no quedó anotado en su chat." });
    vi.mocked(console.error).mockRestore();
  });

  it("si no se puede abrir el chat, no dice que no tiene; y si se corta a medio camino, no afirma nada", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    db.tablas.conversaciones.push({ id: "c-marta", corredor_id: ID.deluxe, contacto_id: MARTA, control: "corredor", ultimo_mensaje_cliente_at: local("2026-11-16T08:30") });
    const confirmar = () => agenda.cambiarLaVisita(formulario({ id: ID.cita, estado: "confirmada", avisar: "1" }));
    db.falla["select conversaciones"] = { code: "57014" };
    const r = si(await confirmar());
    expect(r.aviso).toBe("Visita confirmada. No le pude avisar: no pude abrir su chat.");
    si(await deshacer(r));
    // Sin poder leer lo que ya se le escribió no se arriesga a repetirle el «Le confirmo».
    db.falla["select mensajes"] = { code: "57014" };
    const sinLeer = si(await confirmar());
    expect(sinLeer.aviso).toBe("Visita confirmada. No le pude avisar: no pude abrir su chat.");
    si(await deshacer(sinLeer));
    db.antes["select mensajes"] = () => (db.falla["select conversaciones"] = { code: "57014" });
    expect(await confirmar()).toEqual({ ok: true, aviso: "Visita confirmada. No sé si le llegó el aviso: míralo en su chat." });
    expect(alCliente()).toEqual([]);
    vi.mocked(console.error).mockRestore();
  });
});

describe("Las horas que conviene ofrecer", () => {
  const horas = (pedido: Omit<PedidoHoras, "casa"> & { casa: string }) => {
    const { zona, canton } = db.de("propiedades", pedido.casa) as { zona: string; canton: string };
    return horasBuenas(corredor as unknown as Corredor, { ...pedido, casa: { zona, canton } });
  };

  it("para una casa: primero el día en que ya va a estar cerca, y ninguna encima de otra visita", async () => {
    db.agregar("propiedades", { id: "60000000-0000-4000-8000-000000000013", corredor_id: ID.deluxe, codigo: "DP-3", titulo: "Casa en Santa Ana", zona: "Santa Ana", canton: "Santa Ana", estado: "activa" });
    const [martes, hoy] = await horas({ casa: "60000000-0000-4000-8000-000000000013" });
    // La de Río Oro es de 2 a 3: con media hora para el camino, ni la 1 ni las 3.
    expect(martes).toEqual({
      fecha: "2026-11-17",
      dia: "martes 17 de noviembre",
      cerca: "Río Oro",
      horas: [
        { hora: "10:00", texto: "10:00 a. m." },
        { hora: "11:00", texto: "11:00 a. m." },
        { hora: "12:00", texto: "12:00 p. m." },
        { hora: "16:00", texto: "4:00 p. m." },
      ],
    });
    expect(hoy).toMatchObject({ fecha: "2026-11-16", cerca: null });
  });

  it("al mover, la visita no se estorba a sí misma; y cada una dura lo que se pida", async () => {
    const mover = db.de("citas", ID.cita) as { inicio: string; fin: string };
    const martes = async (minutos?: number) => (await horas({ casa: CASA_RIO_ORO, mover, minutos })).find((d) => d.fecha === "2026-11-17")!;
    expect((await martes()).cerca).toBeNull();
    expect((await martes()).horas.map((h) => h.hora)).toContain("13:00");
    // Cuatro horas de visita, y termina a las 5.
    expect((await martes(240)).horas.at(-1)!.hora).toBe("13:00");
  });
});
