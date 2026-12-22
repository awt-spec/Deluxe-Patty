// QA swarm, ronda 1: el flujo de punta a punta con dobles (sin red, sin Claude, sin WhatsApp reales).
// Cliente → clasifica → responde con casas → pide visita → lista → toque "vis:…" → cita → recordatorio;
// piloto en sombra → borrador → aprobar; comandos del corredor; botones de propuesta.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { crearIdVisita } from "../../lib/agenda/id-visita";
import { enviarRecordatorios } from "../../lib/agenda/recordatorios";
import type { Cerebro, DecisionAgenda } from "../../lib/asistente/cerebro";
import { SIN_CONSUMO } from "../../lib/asistente/costo";
import { enviarPlanes } from "../../lib/asistente/plan";
import { procesarMensaje, type Dependencias } from "../../lib/asistente/procesar";
import { idBotonPropuesta } from "../../lib/crm/propuestas";
import type { Corredor, Propiedad } from "../../lib/datos/tipos";
import { aprobarBorrador, descartarBorrador } from "../../lib/panel/acciones";
import type { EnviadorWhatsApp } from "../../lib/whatsapp/enviar";
import type { MensajeBotones, MensajeLista } from "../../lib/whatsapp/interactivo";
import { PATRICIA, corredorBase, entrante, repoEnMemoria } from "../dobles";

// Lunes 19 de octubre de 2026, 8:00 en Costa Rica (UTC-6). Horario del doble: lunes a viernes 8–17.
const AHORA = new Date("2026-10-19T14:00:00Z");
const local = (iso: string) => new Date(`${iso}-06:00`);
const foto = (n: number) => ({ url: `https://x.supabase.co/storage/v1/object/public/fotos/c1/casa-1/originales/${n}.jpg`, orden: n });

const CASA = {
  id: "casa-1",
  codigo: "DP-01",
  titulo: "Casa en Escazú",
  tipo: "casa",
  operacion: "venta",
  precio: 485000,
  moneda: "USD",
  provincia: null,
  canton: "Escazú",
  distrito: null,
  zona: "Escazú",
  habitaciones: 3,
  banos: 2,
  m2_construccion: null,
  m2_terreno: null,
  descripcion: null,
  amenidades: [],
  url_e24: null,
  estado: "activa",
  fotos: Array.from({ length: 7 }, (_, i) => foto(i + 1)),
} as unknown as Propiedad;

const decision = (d: Partial<DecisionAgenda> = {}): DecisionAgenda => ({
  accion: "proponer",
  horarios: [],
  citaId: null,
  propiedadCodigo: null,
  mensaje: "",
  avisarCorredor: null,
  consumo: SIN_CONSUMO,
  ...d,
});

describe("QA r1 · flujo de punta a punta con dobles", () => {
  let corredor: Corredor;
  let db: ReturnType<typeof repoEnMemoria>;
  let ahora: Date;
  let whatsapp: {
    texto: ReturnType<typeof vi.fn>;
    plantilla: ReturnType<typeof vi.fn>;
    interactivo: ReturnType<typeof vi.fn>;
    imagen: ReturnType<typeof vi.fn>;
  };
  let cerebro: Record<string, ReturnType<typeof vi.fn>>;
  let deps: Dependencias;
  let n = 0;

  beforeEach(() => {
    corredor = corredorBase();
    db = repoEnMemoria(corredor);
    ahora = AHORA;
    db.propiedades.push(CASA as never);
    db.repo.propiedadesActivas = async (corredorId) => (corredorId === corredor.id ? [CASA] : []);
    whatsapp = {
      texto: vi.fn(async () => `wamid.t${++n}`),
      plantilla: vi.fn(async () => `wamid.p${++n}`),
      interactivo: vi.fn(async () => `wamid.i${++n}`),
      imagen: vi.fn(async () => `wamid.img${++n}`),
    };
    cerebro = {
      clasificar: vi.fn(async () => ({ intencion: "consulta_propiedad", tema: "casa en Escazú", consumo: SIN_CONSUMO })),
      responder: vi.fn(async () => ({
        texto: "Sí, tengo la Casa en Escazú (DP-01): 3 habitaciones, 2 baños, $485,000.",
        avisarCorredor: null,
        consumo: SIN_CONSUMO,
      })),
      agendar: vi.fn(async () => decision({ propiedadCodigo: "DP-01" })),
      analizar: vi.fn(async () => ({ texto: "Análisis", avisarCorredor: null, consumo: SIN_CONSUMO })),
      prepararAnuncio: vi.fn(async () => ({
        tituloEs: "Casa en venta en Escazú · 3 hab",
        descripcionEs: "Casa amplia.",
        tituloEn: "House for sale in Escazú · 3 bed",
        descripcionEn: "Spacious house.",
        ordenFotos: [{ foto: 1, muestra: "fachada" }],
        sugerencias: [],
        consumo: SIN_CONSUMO,
      })),
      entenderApartado: vi.fn(),
    };
    deps = {
      repo: db.repo,
      cerebro: cerebro as unknown as Cerebro,
      whatsapp: whatsapp as unknown as EnviadorWhatsApp,
      plantillaAviso: "aviso_corredor",
      plantillaRecordatorio: "recordatorio_visita",
      registrar: () => {},
      ahora: () => ahora,
    };
  });

  const deCliente = (texto: string, extra = {}) => entrante(texto, { timestamp: ahora, ...extra });
  const tocar = (id: string, titulo = "fila") => deCliente(titulo, { respuesta: { id, titulo } });
  const idVisita = (iso: string) => crearIdVisita({ propiedadId: "casa-1", inicio: local(iso) });
  const dePatricia = (texto: string) => entrante(texto, { telefono: PATRICIA, nombrePerfil: "Patricia", timestamp: ahora });
  const alCliente = () => whatsapp.texto.mock.calls.filter((c) => c[1] === "+50688880001").map((c) => String(c[2]));

  describe("cliente con respuesta automática: consulta → lista → toque → cita → recordatorio", () => {
    it("todo el recorrido funciona y cada paso deja su rastro", async () => {
      // 1) Consulta: Haiku clasifica, Sonnet responde con las casas activas del corredor.
      const r1 = await procesarMensaje(deps, deCliente("¿Tienen casas en Escazú?"));
      expect(r1).toEqual({ tipo: "respondido", intencion: "consulta_propiedad", borrador: false });
      expect(cerebro.clasificar).toHaveBeenCalledTimes(1);
      expect(JSON.stringify(cerebro.responder.mock.calls[0])).toContain("DP-01");
      expect(alCliente()[0]).toContain("Casa en Escazú (DP-01)");

      // 2) Pide visita: la lista de horarios sale como lista interactiva con ids verificables.
      cerebro.clasificar.mockResolvedValueOnce({ intencion: "agendar_visita", tema: "visita", consumo: SIN_CONSUMO });
      const r2 = await procesarMensaje(deps, deCliente("Quiero verla"));
      expect(r2).toEqual({ tipo: "agenda", accion: "propuesto", borrador: false });
      const lista = whatsapp.interactivo.mock.calls.at(-1)![2] as MensajeLista;
      expect(lista.tipo).toBe("lista");
      const filas = lista.secciones[0].filas;
      expect(filas.length).toBeGreaterThan(0);
      expect(filas.length).toBeLessThanOrEqual(10);
      expect(filas.every((f) => f.id.startsWith("vis:casa-1:") && f.id.length <= 256)).toBe(true);
      // Ningún id de fila lleva el teléfono ni el nombre del cliente.
      expect(filas.some((f) => f.id.includes("88880001") || /ana/i.test(f.id))).toBe(false);

      // 3) Toca una fila: agenda por código, sin modelo.
      cerebro.clasificar.mockClear();
      cerebro.agendar.mockClear();
      const r3 = await procesarMensaje(deps, tocar(filas[1].id, filas[1].titulo));
      expect(r3).toEqual({ tipo: "agenda", accion: "agendado", borrador: false });
      expect(cerebro.clasificar).not.toHaveBeenCalled();
      expect(cerebro.agendar).not.toHaveBeenCalled();
      expect(db.citas).toHaveLength(1);
      expect(db.citas[0]).toMatchObject({ propiedad_id: "casa-1", estado: "agendada" });
      expect(alCliente().at(-1)).toContain("quedó agendada su visita para ver Casa en Escazú");
      expect(whatsapp.plantilla.mock.calls.some((c) => c[1] === PATRICIA && String(c[3][0]).includes("Nueva visita"))).toBe(true);
      expect(db.contactos.find((c) => !c.es_corredor)?.etapa).toBe("visita");

      // 4) Recordatorio: el cron (de 2 a 24 h antes) le manda la plantilla al cliente una sola vez.
      const inicio = db.citas[0].inicio;
      ahora = new Date(inicio.getTime() - 20 * 3_600_000);
      expect(await enviarRecordatorios(deps)).toEqual({ enviados: 1, fallidos: 0 });
      const rec = whatsapp.plantilla.mock.calls.find((c) => c[2] === "recordatorio_visita")!;
      expect(rec[1]).toBe("+50688880001");
      expect(rec[3][0]).toBe("Patricia");
      expect(await enviarRecordatorios(deps)).toEqual({ enviados: 0, fallidos: 0 });
      expect(db.mensajes.filter((m) => m.tipo === "plantilla" && String(m.contenido).startsWith("Recordatorio de visita"))).toHaveLength(1);
    });

    it("el uso del mes suma entrantes y salientes en todo el recorrido", async () => {
      await procesarMensaje(deps, deCliente("¿Tienen casas en Escazú?"));
      expect(db.uso.mensajes_total).toBeGreaterThanOrEqual(2);
    });

    it("un mismo wa_message_id dos veces se procesa una sola (idempotente)", async () => {
      const m = deCliente("¿Tienen casas en Escazú?", { waMessageId: "wamid.fijo" });
      await procesarMensaje(deps, m);
      expect(await procesarMensaje(deps, m)).toMatchObject({ tipo: "duplicado" });
      expect(cerebro.responder).toHaveBeenCalledTimes(1);
    });
  });

  describe("piloto en sombra (respuesta_automatica = false)", () => {
    beforeEach(() => {
      corredor.respuesta_automatica = false;
    });

    it("la respuesta queda como borrador pendiente; nada sale al cliente", async () => {
      const r = await procesarMensaje(deps, deCliente("¿Tienen casas en Escazú?"));
      expect(r).toMatchObject({ borrador: true });
      expect(alCliente()).toEqual([]);
      expect(whatsapp.interactivo).not.toHaveBeenCalled();
      const b = db.mensajes.find((m) => m.direccion === "saliente")!;
      expect(b.estado_borrador).toBe("pendiente");
    });

    it("aprobar el borrador lo envía una sola vez; un segundo toque responde como hecho", async () => {
      await procesarMensaje(deps, deCliente("¿Tienen casas en Escazú?"));
      const b = db.mensajes.find((m) => m.direccion === "saliente")!;
      expect(await aprobarBorrador(deps, corredor, b.id)).toEqual({ ok: true });
      expect(alCliente()).toHaveLength(1);
      expect(b.estado_borrador).toBe("aprobado");
      expect(await aprobarBorrador(deps, corredor, b.id)).toEqual({ ok: true, aviso: "Enviado." });
      expect(alCliente()).toHaveLength(1);
    });

    it("corregir el borrador manda la versión del corredor y la guarda como corrección", async () => {
      await procesarMensaje(deps, deCliente("¿Tienen casas en Escazú?"));
      const b = db.mensajes.find((m) => m.direccion === "saliente")!;
      expect(await aprobarBorrador(deps, corredor, b.id, "Hola, sí tengo una en Escazú. ¿Le mando fotos?")).toEqual({ ok: true });
      expect(alCliente()).toEqual(["Hola, sí tengo una en Escazú. ¿Le mando fotos?"]);
      expect(db.correcciones).toHaveLength(1);
    });

    it("descartar no envía nada; un segundo toque es 'hecho'", async () => {
      await procesarMensaje(deps, deCliente("¿Tienen casas en Escazú?"));
      const b = db.mensajes.find((m) => m.direccion === "saliente")!;
      expect(await descartarBorrador(deps, corredor, b.id)).toEqual({ ok: true });
      expect(await descartarBorrador(deps, corredor, b.id)).toMatchObject({ ok: true });
      expect(await aprobarBorrador(deps, corredor, b.id)).toMatchObject({ ok: false });
      expect(alCliente()).toEqual([]);
    });

    it("con la ventana de 24 h cerrada no se aprueba", async () => {
      await procesarMensaje(deps, deCliente("¿Tienen casas en Escazú?"));
      const b = db.mensajes.find((m) => m.direccion === "saliente")!;
      ahora = new Date(AHORA.getTime() + 25 * 3_600_000);
      expect(await aprobarBorrador(deps, corredor, b.id)).toMatchObject({ ok: false });
      expect(alCliente()).toEqual([]);
    });

    it("toque 'vis:' en sombra deja la cita como acción del borrador; al aprobar se crea y sale la confirmación", async () => {
      const r = await procesarMensaje(deps, tocar(idVisita("2026-10-20T08:00")));
      expect(r).toEqual({ tipo: "agenda", accion: "agendado", borrador: true });
      expect(db.citas).toHaveLength(0);
      const b = db.mensajes.find((m) => m.direccion === "saliente")!;
      expect(await aprobarBorrador(deps, corredor, b.id)).toEqual({ ok: true });
      expect(db.citas).toHaveLength(1);
      expect(db.citas[0].inicio.toISOString()).toBe(local("2026-10-20T08:00").toISOString());
      expect(db.citas[0].fin.toISOString()).toBe(local("2026-10-20T09:00").toISOString());
      expect(alCliente()).toHaveLength(1);
    });

    it("si al aprobar la hora ya está ocupada por otra cita, no se envía y el borrador vuelve a pendiente", async () => {
      await procesarMensaje(deps, tocar(idVisita("2026-10-20T08:00")));
      const b = db.mensajes.find((m) => m.direccion === "saliente")!;
      await db.repo.crearCita({ corredor_id: "c1", contacto_id: "otro", conversacion_id: null, propiedad_id: null, inicio: local("2026-10-20T08:00"), fin: local("2026-10-20T09:00") });
      expect(await aprobarBorrador(deps, corredor, b.id)).toMatchObject({ ok: false });
      expect(b.estado_borrador).toBe("pendiente");
      expect(alCliente()).toEqual([]);
    });

    it("BUG: aprobar tarde un borrador de visita cuya hora ya pasó crea la cita en el pasado y le confirma al cliente", async () => {
      // Lunes 8:00: el cliente toca "lunes 11:00". En sombra queda como borrador.
      await procesarMensaje(deps, tocar(idVisita("2026-10-19T11:00")));
      const b = db.mensajes.find((m) => m.direccion === "saliente")!;
      expect(b.accion).toMatchObject({ tipo: "crear_cita" });
      // El corredor lo aprueba a las 2 p. m., con la visita ya vencida (ventana de 24 h todavía abierta).
      ahora = local("2026-10-19T14:00");
      const r = await aprobarBorrador(deps, corredor, b.id);
      // Esperado: no se agenda una visita que ya pasó ni se le confirma al cliente "quedó agendada … 11:00 a. m.".
      expect({ ok: r.ok, citas: db.citas.length, alCliente: alCliente() }).toEqual({ ok: false, citas: 0, alCliente: [] });
      expect(db.citas).toHaveLength(0);
      expect(alCliente()).toEqual([]);
    });

    it("BUG: aprobar un borrador de visita sobre un rato que el corredor ya apartó la agenda igual", async () => {
      await procesarMensaje(deps, tocar(idVisita("2026-10-20T14:00")));
      const b = db.mensajes.find((m) => m.direccion === "saliente")!;
      // Después, el corredor aparta "mañana en la tarde" (12–18 h del martes).
      await db.repo.crearBloqueo("c1", local("2026-10-20T12:00"), local("2026-10-20T18:00"), "dentista");
      const r = await aprobarBorrador(deps, corredor, b.id);
      // Esperado: la hora ya no está libre (bloqueo) → no se agenda; el corredor decide.
      expect(r.ok).toBe(false);
      expect(db.citas).toHaveLength(0);
    });
  });

  describe("comandos del corredor por WhatsApp", () => {
    it('"plan" manda el plan del día sin llamar a la IA', async () => {
      const r = await procesarMensaje(deps, dePatricia("plan"));
      expect(r).toEqual({ tipo: "corredor", accion: "plan" });
      expect(String(whatsapp.texto.mock.calls[0][2])).toContain("Tu plan para hoy");
      expect(cerebro.analizar).not.toHaveBeenCalled();
      expect(cerebro.clasificar).not.toHaveBeenCalled();
    });

    it('"anuncio DP-01" prepara el anuncio y lo guarda como borrador con referencia', async () => {
      const r = await procesarMensaje(deps, dePatricia("anuncio DP-01"));
      expect(r).toEqual({ tipo: "corredor", accion: "anuncio" });
      expect(cerebro.prepararAnuncio).toHaveBeenCalledTimes(1);
      expect(db.anuncios[0]).toMatchObject({ estado: "borrador", propiedad_id: "casa-1" });
      expect(whatsapp.texto.mock.calls.map((c) => String(c[2])).join("\n")).toContain("ref. ");
    });

    it('"anuncio DP-01" con el tope de mensajes del mes alcanzado no llama a Claude', async () => {
      corredor.tope_mensajes_mes = 0;
      const r = await procesarMensaje(deps, dePatricia("anuncio DP-01"));
      expect(r).toEqual({ tipo: "corredor", accion: "error" });
      expect(cerebro.prepararAnuncio).not.toHaveBeenCalled();
    });

    it('"bloquear mañana en la tarde" aparta la tarde del martes sin llamar al modelo', async () => {
      const r = await procesarMensaje(deps, dePatricia("bloquear mañana en la tarde"));
      expect(r).toEqual({ tipo: "corredor", accion: "bloqueo" });
      expect(cerebro.entenderApartado).not.toHaveBeenCalled();
      expect(db.bloqueos).toHaveLength(1);
      expect(db.bloqueos[0].inicio.toISOString()).toBe(local("2026-10-20T12:00").toISOString());
      expect(db.bloqueos[0].fin.toISOString()).toBe(local("2026-10-20T18:00").toISOString());
    });

    it("la tarde apartada ya no se ofrece al cliente", async () => {
      await procesarMensaje(deps, dePatricia("bloquear mañana en la tarde"));
      cerebro.clasificar.mockResolvedValueOnce({ intencion: "agendar_visita", tema: "visita", consumo: SIN_CONSUMO });
      await procesarMensaje(deps, deCliente("Quiero verla"));
      const lista = whatsapp.interactivo.mock.calls.at(-1)?.[2] as MensajeLista | undefined;
      const inicios = (lista?.secciones[0].filas ?? []).map((f) => f.id);
      const tarde = Array.from({ length: 6 }, (_, i) => idVisita(`2026-10-20T${String(12 + i).padStart(2, "0")}:00`));
      expect(inicios.some((id) => tarde.includes(id))).toBe(false);
    });

    it("BUG: con el plan del día esperando, «apartar mañana en la tarde» entrega el plan pero se traga el pedido (no aparta nada)", async () => {
      // 7:00, ventana del corredor cerrada: el plan sale por plantilla y queda pendiente.
      ahora = local("2026-10-20T07:00");
      expect(await enviarPlanes(deps)).toMatchObject({ avisados: 1 });
      // El corredor responde lo que el mismo plan le sugiere escribir.
      ahora = local("2026-10-20T07:05");
      const r = await procesarMensaje(deps, dePatricia("apartar mañana en la tarde"));
      expect(whatsapp.texto.mock.calls.map((c) => String(c[2])).join("\n")).toContain("Tu plan para hoy");
      // Esperado: además del plan, aparta el miércoles en la tarde y se lo confirma.
      expect(r).toEqual({ tipo: "corredor", accion: "bloqueo" });
      expect(db.bloqueos).toHaveLength(1);
    });

    it("BUG: con la lista de dueños esperando la ventana, «reporte» se responde solo con la lista (el reporte se pierde)", async () => {
      await db.repo.guardarEnvioPendiente("c1", "lista_duenos", "*Dueños directos de la semana (2)*");
      const r = await procesarMensaje(deps, dePatricia("reporte"));
      expect(r).toEqual({ tipo: "corredor", accion: "reporte" });
    });

    it("con el plan esperando, un acuse corto («ok») solo entrega el plan y no llama a la IA", async () => {
      ahora = local("2026-10-20T07:00");
      await enviarPlanes(deps);
      const r = await procesarMensaje(deps, dePatricia("ok"));
      expect(r).toEqual({ tipo: "corredor", accion: "plan_pendiente" });
      expect(cerebro.analizar).not.toHaveBeenCalled();
    });
  });

  describe("botones de propuesta prop:<casa>:ver|fotos|no", () => {
    const boton = (accion: "ver" | "fotos" | "no", casaId = "casa-1") => tocar(idBotonPropuesta(casaId, accion), "x");

    it("ver → lista de esa casa → toque → cita, sin modelo en ningún paso", async () => {
      await procesarMensaje(deps, boton("ver"));
      const lista = whatsapp.interactivo.mock.calls.at(-1)![2] as MensajeLista;
      expect(lista.secciones[0].filas.every((f) => f.id.startsWith("vis:casa-1:"))).toBe(true);
      await procesarMensaje(deps, tocar(lista.secciones[0].filas[0].id));
      expect(db.citas).toHaveLength(1);
      expect(cerebro.clasificar).not.toHaveBeenCalled();
      expect(cerebro.agendar).not.toHaveBeenCalled();
    });

    it("fotos → manda hasta 6 originales que faltan, y pregunta por la visita con botones", async () => {
      await procesarMensaje(deps, boton("fotos"));
      expect(whatsapp.imagen.mock.calls.length).toBeGreaterThan(0);
      expect(whatsapp.imagen.mock.calls.length).toBeLessThanOrEqual(6);
      expect(whatsapp.imagen.mock.calls.every((c) => String(c[2]).includes("/originales/"))).toBe(true);
      const m = whatsapp.interactivo.mock.calls.at(-1)![2] as MensajeBotones;
      expect(m.botones.length).toBeLessThanOrEqual(3);
    });

    it("no → respuesta amable y línea en la Historia", async () => {
      await procesarMensaje(deps, boton("no"));
      expect(alCliente()).toHaveLength(1);
      expect(db.actividades.map((a) => a.texto)).toEqual(["No le interesó Casa en Escazú (DP-01)"]);
    });

    it("casa de otro corredor: se ignora y sigue el flujo normal", async () => {
      await procesarMensaje(deps, boton("fotos", "casa-ajena"));
      expect(whatsapp.imagen).not.toHaveBeenCalled();
      expect(cerebro.clasificar).toHaveBeenCalledTimes(1);
    });

    it("en un chat tomado por el corredor, el botón no responde nada", async () => {
      await procesarMensaje(deps, deCliente("Hola"));
      db.conversaciones[0].control = "corredor";
      whatsapp.texto.mockClear();
      const r = await procesarMensaje(deps, boton("no"));
      expect(r).toEqual({ tipo: "sin_respuesta", motivo: "control_corredor" });
      expect(alCliente()).toEqual([]);
    });
  });
});
