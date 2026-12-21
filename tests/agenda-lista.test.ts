import { beforeEach, describe, expect, it, vi } from "vitest";
import { crearIdVisita } from "../lib/agenda/id-visita";
import type { Cerebro, DecisionAgenda } from "../lib/asistente/cerebro";
import { listaDeHorarios } from "../lib/asistente/agenda";
import { SIN_CONSUMO } from "../lib/asistente/costo";
import { procesarMensaje, type Dependencias } from "../lib/asistente/procesar";
import type { Corredor, Propiedad } from "../lib/datos/tipos";
import { ErrorWhatsApp, enviadorDemo, type EnviadorWhatsApp } from "../lib/whatsapp/enviar";
import type { MensajeLista } from "../lib/whatsapp/interactivo";
import { PATRICIA, corredorBase, entrante, repoEnMemoria } from "./dobles";

// Lunes 19 de octubre de 2026, 8:00 en Costa Rica (UTC-6). Horario lunes a viernes 8–17, anticipación 3 h.
const AHORA = new Date("2026-10-19T14:00:00Z");
const local = (iso: string) => new Date(`${iso}-06:00`);
const CASA = { id: "casa-1", codigo: "DP-01", titulo: "Casa en Escazú", zona: "Escazú", canton: "Escazú", estado: "activa" } as unknown as Propiedad;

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

describe("horarios como lista de WhatsApp", () => {
  let corredor: Corredor;
  let db: ReturnType<typeof repoEnMemoria>;
  let whatsapp: { texto: ReturnType<typeof vi.fn>; plantilla: ReturnType<typeof vi.fn>; interactivo: ReturnType<typeof vi.fn> };
  let cerebro: { clasificar: ReturnType<typeof vi.fn>; responder: ReturnType<typeof vi.fn>; agendar: ReturnType<typeof vi.fn> };
  let deps: Dependencias;

  beforeEach(() => {
    corredor = corredorBase();
    db = repoEnMemoria(corredor);
    db.repo.propiedadesActivas = async () => [CASA];
    whatsapp = { texto: vi.fn(async () => "wamid.t"), plantilla: vi.fn(async () => "wamid.p"), interactivo: vi.fn(async () => "wamid.i") };
    cerebro = {
      clasificar: vi.fn(async () => ({ intencion: "agendar_visita", tema: "visita", consumo: SIN_CONSUMO })),
      responder: vi.fn(async () => ({ texto: "Con gusto", consumo: SIN_CONSUMO })),
      agendar: vi.fn(async () => decision()),
    };
    deps = {
      repo: db.repo,
      cerebro: cerebro as unknown as Cerebro,
      whatsapp: whatsapp as unknown as EnviadorWhatsApp,
      plantillaAviso: "aviso_corredor",
      plantillaRecordatorio: "recordatorio_visita",
      registrar: () => {},
      ahora: () => AHORA,
    };
  });

  const tocar = (id: string, titulo = "Lun 19 oct · 11:00 a. m.") => entrante(titulo, { respuesta: { id, titulo } });
  const idCasa = (iso: string, casa: string | null = "casa-1") => crearIdVisita({ propiedadId: casa, inicio: local(iso) });
  const lista = () => whatsapp.interactivo.mock.calls.at(-1)![2] as MensajeLista;

  describe("al proponer", () => {
    it("con respuesta automática manda una lista: filas con id verificable, título corto y la casa", async () => {
      cerebro.agendar.mockResolvedValueOnce(decision({ propiedadCodigo: "DP-01" }));
      const r = await procesarMensaje(deps, entrante("Quiero ver la casa"));
      expect(r).toEqual({ tipo: "agenda", accion: "propuesto", borrador: false });
      expect(whatsapp.texto).not.toHaveBeenCalled();
      expect(whatsapp.interactivo.mock.calls[0].slice(0, 2)).toEqual(["PNID", "+50688880001"]);
      const m = lista();
      expect(m.boton).toBe("Ver horarios");
      expect(m.cuerpo).toContain("Con gusto, tengo estos espacios:");
      expect(m.secciones[0].filas).toEqual([
        { id: idCasa("2026-10-19T11:00"), titulo: "Lun 19 oct · 11:00 a. m.", descripcion: "Casa en Escazú · Escazú" },
        { id: idCasa("2026-10-20T08:00"), titulo: "Mar 20 oct · 8:00 a. m.", descripcion: "Casa en Escazú · Escazú" },
      ]);
      // Lo que queda guardado es el texto de siempre, legible.
      const saliente = db.mensajes.find((x) => x.direccion === "saliente")!;
      expect(saliente.contenido).toBe("Con gusto, tengo estos espacios:\n\n1. Lunes 19 de octubre, 11:00 a. m.\n2. Martes 20 de octubre, 8:00 a. m.\n\n¿Cuál le queda mejor?");
      expect(saliente).toMatchObject({ estado_borrador: null, wa_message_id: "wamid.i", estado_entrega: "enviado" });
    });

    it("si el modelo pone una hora en la frase de entrada, se usa la frase fija: solo quedan las horas de la agenda", async () => {
      cerebro.agendar.mockResolvedValueOnce(decision({ propiedadCodigo: "DP-01", mensaje: "¡Claro! Le espero el lunes a las 9 am. Opciones:" }));
      await procesarMensaje(deps, entrante("Quiero ver la casa"));
      expect(lista().cuerpo).toContain("Con gusto, tengo estos espacios:");
      expect(lista().cuerpo).not.toContain("9 am");
    });

    it("una frase de entrada sin fechas ni montos se respeta", async () => {
      cerebro.agendar.mockResolvedValueOnce(decision({ propiedadCodigo: "DP-01", mensaje: "¡Qué bueno que le gustó! Estos son los espacios:" }));
      await procesarMensaje(deps, entrante("Quiero ver la casa"));
      expect(lista().cuerpo).toContain("¡Qué bueno que le gustó! Estos son los espacios:");
    });

    it("en piloto en sombra deja el borrador de texto de siempre (al aprobarlo sale como texto, no como lista)", async () => {
      corredor.respuesta_automatica = false;
      const r = await procesarMensaje(deps, entrante("Quiero ver la casa"));
      expect(r).toEqual({ tipo: "agenda", accion: "propuesto", borrador: true });
      expect(whatsapp.interactivo).not.toHaveBeenCalled();
      expect(whatsapp.texto).not.toHaveBeenCalled();
      expect(db.mensajes.find((x) => x.direccion === "saliente")).toMatchObject({
        estado_borrador: "pendiente",
        contenido: expect.stringContaining("1. Lunes 19 de octubre, 11:00 a. m.\n2. Martes 20 de octubre, 8:00 a. m."),
      });
    });

    it("sin lista posible (0 o más de 10 opciones) o sin enviador interactivo va como texto", async () => {
      const opciones = (n: number) => Array.from({ length: n }, (_, i) => ({ inicio: new Date(AHORA.getTime() + (i + 4) * 3_600_000), fin: new Date(AHORA.getTime() + (i + 5) * 3_600_000) }));
      const base = { intro: "Hola", casa: null, zona: "America/Costa_Rica", textoPlano: "x" };
      expect(listaDeHorarios({ ...base, opciones: opciones(10) })?.secciones[0].filas).toHaveLength(10);
      expect(listaDeHorarios({ ...base, opciones: opciones(11) })).toBeNull();
      expect(listaDeHorarios({ ...base, opciones: [] })).toBeNull();

      delete (whatsapp as { interactivo?: unknown }).interactivo;
      await procesarMensaje(deps, entrante("Quiero ver la casa"));
      expect(whatsapp.texto.mock.calls.at(-1)![2]).toContain("1. Lunes 19 de octubre, 11:00 a. m.");
    });

    it("si Meta rechaza la lista por algo permanente, manda el texto; si es pasajero no duplica y avisa", async () => {
      whatsapp.interactivo.mockRejectedValueOnce(new ErrorWhatsApp(400, 131009));
      await procesarMensaje(deps, entrante("Quiero ver la casa"));
      expect(whatsapp.texto).toHaveBeenCalledTimes(1);
      expect(whatsapp.texto.mock.calls[0][2]).toContain("¿Cuál le queda mejor?");
      expect(db.mensajes.find((x) => x.direccion === "saliente")).toMatchObject({ wa_message_id: "wamid.t", estado_entrega: "enviado" });

      whatsapp.interactivo.mockRejectedValueOnce(new ErrorWhatsApp(503, undefined));
      await procesarMensaje(deps, entrante("Otra vez", { telefono: "+50688880002" }));
      expect(whatsapp.texto).toHaveBeenCalledTimes(1);
      expect(db.mensajes.filter((x) => x.direccion === "saliente" && x.autor === "asistente").at(-1)?.estado_entrega).toBe("fallido");
    });
  });

  describe("al tocar una fila", () => {
    it("agenda por código en la hora correcta (Costa Rica), sin llamar al modelo", async () => {
      const r = await procesarMensaje(deps, tocar(idCasa("2026-10-20T08:00"), "Mar 20 oct · 8:00 a. m."));
      expect(r).toEqual({ tipo: "agenda", accion: "agendado", borrador: false });
      expect(cerebro.clasificar).not.toHaveBeenCalled();
      expect(cerebro.agendar).not.toHaveBeenCalled();
      expect(db.citas).toHaveLength(1);
      expect(db.citas[0]).toMatchObject({ inicio: local("2026-10-20T08:00"), fin: local("2026-10-20T09:00"), propiedad_id: "casa-1", estado: "agendada" });
      expect(db.citas[0].inicio.toISOString()).toBe("2026-10-20T14:00:00.000Z");
      const texto = whatsapp.texto.mock.calls.at(-1)![2] as string;
      expect(texto).toContain("quedó agendada su visita para ver Casa en Escazú el martes 20 de octubre, 8:00 a. m.");
      expect(whatsapp.plantilla).toHaveBeenCalledWith("PNID", PATRICIA, "aviso_corredor", [expect.stringContaining("Nueva visita")]);
      expect(db.contactos[0].etapa).toBe("visita");
      expect(db.mensajes.find((x) => x.direccion === "entrante")?.intencion).toBe("agendar_visita");
    });

    it("una hora que ya se ocupó no se agenda: se piden otros horarios en una lista nueva", async () => {
      await db.repo.crearCita({ corredor_id: "c1", contacto_id: "otro", conversacion_id: null, propiedad_id: null, inicio: local("2026-10-19T11:00"), fin: local("2026-10-19T12:00") });
      const r = await procesarMensaje(deps, tocar(idCasa("2026-10-19T11:00")));
      expect(r).toMatchObject({ accion: "propuesto" });
      expect(db.citas).toHaveLength(1);
      expect(cerebro.clasificar).not.toHaveBeenCalled();
      const m = lista();
      expect(m.cuerpo).toContain("Ese espacio ya no está libre");
      expect(m.secciones[0].filas.length).toBeGreaterThan(0);
      expect(m.secciones[0].filas.map((f) => f.id)).not.toContain(idCasa("2026-10-19T11:00"));
    });

    it("una hora que no es de la agenda (domingo a las 3 a. m.) no se agenda", async () => {
      await procesarMensaje(deps, tocar(idCasa("2026-10-25T03:00")));
      expect(db.citas).toHaveLength(0);
      expect(lista().cuerpo).toContain("ya no está libre");
    });

    it("una casa que no es de este corredor (o no está activa) o un id roto se ignoran: sigue el flujo normal con el texto", async () => {
      for (const id of [idCasa("2026-10-19T11:00", "casa-de-otro"), "vis:zzz", "vis:-:abc", `${idCasa("2026-10-19T11:00")}:cita-ajena`, idCasa("2026-10-19T11:00").replace("vis:", "prop:")]) {
        cerebro.clasificar.mockClear();
        cerebro.agendar.mockResolvedValueOnce(decision({ accion: "responder", mensaje: "¿Me confirma cuál hora?" }));
        await procesarMensaje(deps, tocar(id, `Fila ${id.length}`));
        expect(cerebro.clasificar).toHaveBeenCalledTimes(1);
        expect(cerebro.clasificar.mock.calls[0][2]).toContain("Fila");
      }
      expect(db.citas).toHaveLength(0);
    });

    it("un segundo toque sobre la hora que ya tiene agendada no la duplica ni la ofrece de nuevo", async () => {
      await procesarMensaje(deps, tocar(idCasa("2026-10-19T11:00")));
      await procesarMensaje(deps, tocar(idCasa("2026-10-19T11:00")));
      expect(db.citas).toHaveLength(1);
      expect(whatsapp.texto.mock.calls.at(-1)![2]).toContain("Su visita ya quedó agendada para el lunes 19 de octubre, 11:00 a. m.");
    });

    it("reprogramar: el id lleva la visita que reemplaza y solo vale si es del cliente", async () => {
      await procesarMensaje(deps, tocar(idCasa("2026-10-19T11:00")));
      const reemplaza = crearIdVisita({ propiedadId: "casa-1", inicio: local("2026-10-20T08:00"), reemplazaCitaId: db.citas[0].id });
      await procesarMensaje(deps, tocar(reemplaza));
      expect(db.citas.map((c) => c.estado)).toEqual(["cancelada", "agendada"]);
      expect(whatsapp.plantilla.mock.calls.at(-1)![3][0]).toContain("Visita reprogramada");
    });

    it("en piloto en sombra deja la cita como acción del borrador, igual que la decisión del modelo", async () => {
      corredor.respuesta_automatica = false;
      const r = await procesarMensaje(deps, tocar(idCasa("2026-10-20T08:00")));
      expect(r).toEqual({ tipo: "agenda", accion: "agendado", borrador: true });
      expect(db.citas).toHaveLength(0);
      expect(whatsapp.texto).not.toHaveBeenCalled();
      expect(db.mensajes.find((x) => x.direccion === "saliente")).toMatchObject({
        estado_borrador: "pendiente",
        accion: { tipo: "crear_cita", inicio: local("2026-10-20T08:00").toISOString(), propiedad_id: "casa-1", reemplaza_cita_id: null },
      });
    });

    it("los cortes de siempre ganan: chat escalado o del corredor no agenda ni contesta", async () => {
      await procesarMensaje(deps, entrante("Hola"));
      cerebro.agendar.mockClear();
      db.conversaciones[0].estado = "escalada";
      expect(await procesarMensaje(deps, tocar(idCasa("2026-10-20T08:00")))).toEqual({ tipo: "sin_respuesta", motivo: "escalada" });
      db.conversaciones[0].estado = "abierta";
      db.conversaciones[0].control = "corredor";
      expect(await procesarMensaje(deps, tocar(idCasa("2026-10-20T08:00")))).toEqual({ tipo: "sin_respuesta", motivo: "control_corredor" });
      expect(db.citas).toHaveLength(0);
    });

    it("un freno por tope de mensajes no agenda", async () => {
      corredor.tope_mensajes_mes = 0;
      const r = await procesarMensaje(deps, tocar(idCasa("2026-10-20T08:00")));
      expect(r).toMatchObject({ tipo: "sin_respuesta" });
      expect(db.citas).toHaveLength(0);
    });
  });

  describe("cuenta de demo", () => {
    it("nunca manda nada de verdad: la lista y la confirmación salen por el enviador simulado", async () => {
      const red = vi.fn();
      vi.stubGlobal("fetch", red);
      const demo = enviadorDemo();
      const interactivo = vi.spyOn(demo, "interactivo" as never) as unknown as ReturnType<typeof vi.fn>;
      deps = { ...deps, whatsapp: demo };
      await procesarMensaje(deps, entrante("Quiero ver la casa"));
      await procesarMensaje(deps, tocar(idCasa("2026-10-20T08:00")));
      vi.unstubAllGlobals();
      expect(red).not.toHaveBeenCalled();
      expect(interactivo).toHaveBeenCalledTimes(1);
      const enviados = db.mensajes.filter((x) => x.direccion === "saliente" && x.autor === "asistente");
      expect(enviados.length).toBeGreaterThanOrEqual(2);
      expect(enviados.every((x) => String((x as { wa_message_id?: string }).wa_message_id).startsWith("demo-"))).toBe(true);
    });
  });
});
