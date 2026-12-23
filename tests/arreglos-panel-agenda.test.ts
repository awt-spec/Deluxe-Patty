// Regresión de los arreglos de la QA en el panel y la agenda:
// - Propuestas y nota de voz: el doble toque se reclama antes del freno por minuto (responde como hecho, no gasta turno,
//   y si el freno corta se suelta la marca para reintentar).
// - Aprobar tarde un borrador de visita cuya hora ya pasó no agenda ni le escribe al cliente.
// - Mover la misma visita a la misma hora desde dos pantallas a la vez: un solo aviso al cliente.
// - Tocar en la lista de OTRA casa la hora de una visita que ya tiene no confirma nada: dice cuál tiene y propone otras.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ID, conAlertasReales, estado, formulario, supabaseFalso, type SupabaseFalso } from "./acciones/entorno";
import { crearIdVisita } from "../lib/agenda/id-visita";
import type { Cerebro } from "../lib/asistente/cerebro";
import { SIN_CONSUMO } from "../lib/asistente/costo";
import { procesarMensaje, type Dependencias } from "../lib/asistente/procesar";
import type { Corredor, Propiedad } from "../lib/datos/tipos";
import type { EnviadorWhatsApp } from "../lib/whatsapp/enviar";
import type { MensajeLista } from "../lib/whatsapp/interactivo";
import { corredorBase, entrante, repoEnMemoria } from "./dobles";

vi.mock("next/navigation", () => import("./acciones/mocks/navegacion"));
vi.mock("next/cache", () => import("./acciones/mocks/cache"));
vi.mock("next/headers", () => import("./acciones/mocks/headers"));
vi.mock("next/server", () => import("./acciones/mocks/servidor-next"));
vi.mock("@/lib/panel/sesion", () => import("./acciones/mocks/sesion"));
vi.mock("@/lib/supabase/admin", () => import("./acciones/mocks/admin"));
vi.mock("@/lib/asistente/dependencias", () => ({
  dependenciasPara: vi.fn(() => ({})),
  dependencias: vi.fn(() => ({})),
  alertar: vi.fn(),
  esperarAlertas: async () => {},
  crearMedios: () => ({}),
}));
const envios = vi.hoisted(() => ({
  escribir: vi.fn(async (..._a: unknown[]) => ({ ok: true as boolean, aviso: undefined as string | undefined, motivo: "" })),
  voz: vi.fn(async (..._a: unknown[]) => ({ ok: true as const, aviso: "Nota de voz enviada." })),
}));
// Solo los envíos al cliente son dobles; aprobarBorrador sigue siendo el real.
vi.mock("@/lib/panel/acciones", async (orig) => ({
  ...(await orig<typeof import("@/lib/panel/acciones")>()),
  escribirComoCorredor: (...a: unknown[]) => envios.escribir(...a),
  enviarNotaDeVozComoCorredor: (...a: unknown[]) => envios.voz(...a),
}));

const { hayTurnoPorMinuto } = await import("@/lib/panel/turno-ia");
const { aprobarBorrador } = await import("@/lib/panel/acciones");
const propuestas = await import("@/app/panel/propuestas-acciones");
const adjuntos = await import("@/app/panel/conversaciones/[id]/adjuntos-acciones");
const visitas = await import("@/lib/panel/visitas");

const ENVIO = "6f1c2a8e-3b4d-4e5f-8a9b-0c1d2e3f4a5b";

// ---------------------------------------------------------------------------------------------------------------
describe("acciones del panel: un toque, un envío antes del freno por minuto", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-16T15:00:00Z"));
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://portal.supabase.co";
    process.env.SUPABASE_URL = "https://portal.supabase.co";
  });
  afterEach(() => vi.useRealTimers());

  describe("Propuestas: Enviar", () => {
    const CASA = "60000000-0000-4000-8000-000000000100";
    const corredor = { id: ID.deluxe, activo: true, zona_horaria: "America/Costa_Rica", whatsapp_phone_number_id: "PNID" };
    const pedido = () => formulario({ contacto: ID.cliente, casa: CASA, texto: "Hola, mira esta casa.", envio: ENVIO });

    beforeEach(() => {
      const chat = { id: ID.conversacion, corredor_id: ID.deluxe, contacto_id: ID.cliente, estado: "abierta", ultimo_mensaje_cliente_at: "2026-11-16T10:00:00Z" };
      const cliente = { id: ID.cliente, corredor_id: ID.deluxe, nombre: "Laura Soto", telefono: "+50688880001", es_corredor: false };
      const filas = () => ({
        contactos: [{ ...cliente, conversaciones: [chat] }],
        propiedades: [{ id: CASA, corredor_id: ID.deluxe, codigo: "DP-01", titulo: "Casa", estado: "activa", fotos: [] }],
        conversaciones: [{ ...chat, contactos: cliente }],
      });
      estado.sesion = { corredor, usuario: { id: ID.usuario, email: "p@ejemplo.com" }, supabase: supabaseFalso(filas()) };
      estado.admin = conAlertasReales(supabaseFalso({ ...filas(), actividades: [] }));
    });

    it("el segundo toque del mismo formulario responde que se envió y no gasta un turno del minuto", async () => {
      const r = await Promise.all([propuestas.enviarPropuesta(pedido()), propuestas.enviarPropuesta(pedido())]);
      expect(r).toEqual([
        { ok: true, aviso: "Enviado a Laura." },
        { ok: true, aviso: "Enviado a Laura." },
      ]);
      expect(envios.escribir).toHaveBeenCalledTimes(1);
      // Se gastó un solo turno: quedan 5 de 6 en el minuto.
      const quedan: boolean[] = [];
      for (let i = 0; i < 6; i++) quedan.push(await hayTurnoPorMinuto("turno_propuesta", ID.deluxe, 6));
      expect(quedan).toEqual([true, true, true, true, true, false]);
    });

    it("si el freno por minuto corta, se suelta la marca: el mismo formulario puede reintentar después", async () => {
      for (let i = 0; i < 6; i++) await hayTurnoPorMinuto("turno_propuesta", ID.deluxe, 6);
      expect(await propuestas.enviarPropuesta(pedido())).toEqual({ ok: false, error: "Muchos envíos seguidos. Espera un minuto." });
      expect(envios.escribir).not.toHaveBeenCalled();
      expect((estado.admin.tablas.alertas ?? []).some((a) => String(a.clave).startsWith("envio:"))).toBe(false);
    });
  });

  describe("Nota de voz al cliente", () => {
    const nota = () => {
      const f = new FormData();
      f.set("conversacion", ID.conversacion);
      f.set("audio", new File([new Uint8Array([0x4f, 0x67, 0x67, 0x53, 1, 2, 3])], "n.ogg", { type: "audio/ogg" }));
      f.set("segundos", "3");
      f.set("envio", ENVIO);
      return f;
    };
    beforeEach(() => {
      const cliente = { id: ID.cliente, nombre: "Laura Soto", telefono: "+50688880001" };
      const filas = () => ({ conversaciones: [{ id: ID.conversacion, corredor_id: ID.deluxe, estado: "abierta", control: "asistente", contactos: cliente }], mensajes: [] });
      estado.sesion = {
        corredor: { id: ID.deluxe, activo: true, whatsapp_phone_number_id: "PNID" },
        usuario: { id: ID.usuario, email: "p@ejemplo.com" },
        supabase: conAlertasReales(supabaseFalso(filas())),
      };
      estado.admin = conAlertasReales(supabaseFalso(filas()));
    });

    it("doble toque con el último turno del minuto: los dos responden como hecho y sale una sola", async () => {
      for (let i = 0; i < 5; i++) await hayTurnoPorMinuto("chat_adjuntos", ID.deluxe, 6);
      const r = await Promise.all([adjuntos.enviarNotaDeVoz(nota()), adjuntos.enviarNotaDeVoz(nota())]);
      expect(r).toEqual([
        { ok: true, aviso: "Nota de voz enviada." },
        { ok: true, aviso: "Nota de voz enviada." },
      ]);
      expect(envios.voz).toHaveBeenCalledTimes(1);
    });

    it("frenada por el minuto: no sale y la marca se suelta", async () => {
      for (let i = 0; i < 6; i++) await hayTurnoPorMinuto("chat_adjuntos", ID.deluxe, 6);
      expect(await adjuntos.enviarNotaDeVoz(nota())).toEqual({ ok: false, motivo: "Muchos envíos seguidos. Espera un minuto." });
      expect(envios.voz).not.toHaveBeenCalled();
      expect((estado.admin.tablas.alertas ?? []).some((a) => String(a.clave).startsWith("envio:nota_voz:"))).toBe(false);
    });
  });

  describe("Mover una visita", () => {
    let db: SupabaseFalso;
    const corredor = { id: ID.deluxe, activo: true, zona_horaria: "America/Costa_Rica", whatsapp_phone_number_id: "PNID", nombre_contacto: "Patricia" };
    const nueva = new Date("2026-11-19T15:00:00Z");
    const mover = (inicio: Date) => visitas.moverVisita({} as never, db as never, corredor as never, ID.cita, inicio, true);

    beforeEach(() => {
      db = conAlertasReales(
        supabaseFalso({
          citas: [{ id: ID.cita, corredor_id: ID.deluxe, contacto_id: ID.cliente, inicio: "2026-11-18T15:00:00Z", fin: "2026-11-18T16:00:00Z", estado: "agendada", updated_at: "v1" }],
          conversaciones: [{ id: ID.conversacion, corredor_id: ID.deluxe, contacto_id: ID.cliente }],
          actividades: [],
        }),
      );
    });

    it("desde dos pantallas a la vez a la misma hora: una sola la mueve y avisa; la otra responde como hecho", async () => {
      const r = await Promise.all([mover(nueva), mover(nueva)]);
      expect(envios.escribir).toHaveBeenCalledTimes(1);
      expect(r.map((x) => x.ok)).toEqual([true, true]);
      expect(r.some((x) => x.ok && x.aviso === "La visita ya está a esa hora.")).toBe(true);
    });

    it("si la base no deja moverla, se suelta la marca y se puede reintentar", async () => {
      db.errorEn.citas = { code: "23P01", message: "exclusión" };
      expect(await mover(nueva)).toEqual({ ok: false, motivo: "A esa hora ya hay otra visita. Elige otra hora." });
      expect(await mover(nueva)).toMatchObject({ ok: true, aviso: expect.stringMatching(/^Visita movida\./) });
      expect(envios.escribir).toHaveBeenCalledTimes(1);
    });

    it("la marca no lleva datos del cliente (solo corredor, la visita y una huella)", async () => {
      await mover(nueva);
      const claves = (db.tablas.alertas ?? []).map((a) => String(a.clave));
      expect(claves.some((c) => c.startsWith(`envio:mover_visita:${ID.deluxe}:${ID.cita}:`))).toBe(true);
      expect(claves.join(" ")).not.toMatch(/\+506|8888/);
    });
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe("flujo con dobles: aprobar tarde y listas de otra casa", () => {
  // Lunes 19 de octubre de 2026, 8:00 en Costa Rica (UTC-6). Horario del doble: lunes a viernes 8–17.
  const local = (iso: string) => new Date(`${iso}-06:00`);
  const casa = (id: string, codigo: string, titulo: string, zona: string) =>
    ({
      id,
      codigo,
      titulo,
      tipo: "casa",
      operacion: "venta",
      precio: 485000,
      moneda: "USD",
      canton: zona,
      zona,
      habitaciones: 3,
      banos: 2,
      amenidades: [],
      estado: "activa",
      fotos: [],
    }) as unknown as Propiedad;
  const ESCAZU = casa("casa-1", "DP-01", "Casa en Escazú", "Escazú");
  const SANTA_ANA = casa("casa-2", "DP-02", "Casa en Santa Ana", "Santa Ana");

  let corredor: Corredor;
  let db: ReturnType<typeof repoEnMemoria>;
  let ahora: Date;
  let whatsapp: { texto: ReturnType<typeof vi.fn>; plantilla: ReturnType<typeof vi.fn>; interactivo: ReturnType<typeof vi.fn> };
  let deps: Dependencias;

  beforeEach(() => {
    vi.clearAllMocks();
    corredor = corredorBase();
    db = repoEnMemoria(corredor);
    ahora = local("2026-10-19T08:00");
    db.reloj.ahora = ahora;
    db.propiedades.push(ESCAZU as never, SANTA_ANA as never);
    db.repo.propiedadesActivas = async (c) => (c === corredor.id ? [ESCAZU, SANTA_ANA] : []);
    db.repo.citasProximasContacto = async (_c, contactoId, desde) =>
      db.citas
        .filter((c) => c.contacto_id === contactoId && (c.estado === "agendada" || c.estado === "confirmada") && c.inicio >= desde)
        .map((c) => ({
          id: c.id,
          inicio: c.inicio,
          fin: c.fin,
          estado: c.estado,
          propiedad_titulo: [ESCAZU, SANTA_ANA].find((p) => p.id === c.propiedad_id)?.titulo ?? null,
        }));
    whatsapp = { texto: vi.fn(async () => "wamid.t"), plantilla: vi.fn(async () => "wamid.p"), interactivo: vi.fn(async () => "wamid.i") };
    deps = {
      repo: db.repo,
      cerebro: { clasificar: vi.fn(async () => ({ intencion: "consulta_propiedad", tema: "casas", consumo: SIN_CONSUMO })) } as unknown as Cerebro,
      whatsapp: whatsapp as unknown as EnviadorWhatsApp,
      plantillaAviso: "aviso_corredor",
      plantillaRecordatorio: "recordatorio_visita",
      registrar: () => {},
      ahora: () => ahora,
    };
  });

  const tocar = (casaId: string | null, iso: string) => {
    const id = crearIdVisita({ propiedadId: casaId, inicio: local(iso) });
    return entrante("fila", { timestamp: ahora, respuesta: { id, titulo: "fila" } });
  };
  const alCliente = () => whatsapp.texto.mock.calls.filter((c) => c[1] === "+50688880001").map((c) => String(c[2]));

  describe("piloto en sombra: aprobar un borrador de visita", () => {
    beforeEach(() => {
      corredor.respuesta_automatica = false;
    });

    it("con la hora ya pasada: no agenda, no le escribe al cliente y el borrador sigue pendiente", async () => {
      await procesarMensaje(deps, tocar("casa-1", "2026-10-19T11:00"));
      const b = db.mensajes.find((m) => m.direccion === "saliente")!;
      ahora = local("2026-10-19T14:00");
      const r = await aprobarBorrador(deps, corredor, b.id);
      expect(r).toEqual({ ok: false, motivo: "La hora de esa visita ya pasó. No la mandes y pídele otro horario." });
      expect(db.citas).toHaveLength(0);
      expect(alCliente()).toEqual([]);
      expect(b.estado_borrador).toBe("pendiente");
    });

    it("con la hora todavía por venir: agenda y le confirma (sin cambio)", async () => {
      await procesarMensaje(deps, tocar("casa-1", "2026-10-19T11:00"));
      const b = db.mensajes.find((m) => m.direccion === "saliente")!;
      ahora = local("2026-10-19T09:30");
      expect(await aprobarBorrador(deps, corredor, b.id)).toEqual({ ok: true });
      expect(db.citas).toHaveLength(1);
      expect(alCliente()).toHaveLength(1);
    });
  });

  describe("toque en la lista de horarios con una visita ya a esa hora", () => {
    it("de OTRA casa: no confirma nada, nombra la visita que tiene y propone otros horarios para esta casa", async () => {
      await procesarMensaje(deps, tocar("casa-1", "2026-10-21T10:00"));
      expect(db.citas).toHaveLength(1);
      const r = await procesarMensaje(deps, tocar("casa-2", "2026-10-21T10:00"));
      expect(r).toMatchObject({ tipo: "agenda", accion: "propuesto" });
      expect(db.citas).toHaveLength(1);
      expect(alCliente().slice(1).some((t) => /ya quedó agendada/.test(t))).toBe(false);
      const lista = whatsapp.interactivo.mock.calls.at(-1)?.[2] as MensajeLista;
      expect(lista.cuerpo).toContain("Casa en Escazú");
      expect(lista.cuerpo).toContain("Para ver Casa en Santa Ana");
      expect(lista.secciones[0].filas.every((f) => f.id.startsWith("vis:casa-2:"))).toBe(true);
    });

    it("de la MISMA casa (segundo toque): sigue diciendo que ya quedó agendada", async () => {
      await procesarMensaje(deps, tocar("casa-1", "2026-10-21T10:00"));
      const r = await procesarMensaje(deps, tocar("casa-1", "2026-10-21T10:00"));
      expect(r).toMatchObject({ tipo: "agenda", accion: "respondido" });
      expect(db.citas).toHaveLength(1);
      expect(alCliente().at(-1)).toContain("ya quedó agendada");
    });
  });
});
