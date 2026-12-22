// QA swarm, ronda 2: el flujo de punta a punta con dobles (sin red, sin Claude, sin WhatsApp reales).
// Busca defectos nuevos alrededor de la lista de horarios ("vis:…"), el recordatorio prometido, el piloto en sombra,
// los comandos del corredor y los botones de propuesta (prop:<casa>:ver|fotos|no).
import { beforeEach, describe, expect, it, vi } from "vitest";
import { crearIdVisita } from "../../lib/agenda/id-visita";
import { enviarRecordatorios } from "../../lib/agenda/recordatorios";
import type { Cerebro, DecisionAgenda } from "../../lib/asistente/cerebro";
import { SIN_CONSUMO } from "../../lib/asistente/costo";
import { procesarMensaje, type Dependencias } from "../../lib/asistente/procesar";
import { idBotonPropuesta } from "../../lib/crm/propuestas";
import type { Corredor, Propiedad } from "../../lib/datos/tipos";
import { aprobarBorrador } from "../../lib/panel/acciones";
import type { EnviadorWhatsApp } from "../../lib/whatsapp/enviar";
import type { MensajeLista } from "../../lib/whatsapp/interactivo";
import { PATRICIA, corredorBase, entrante, repoEnMemoria } from "../dobles";

// Lunes 19 de octubre de 2026, 8:00 en Costa Rica (UTC-6). Horario del doble: lunes a viernes 8–17.
const AHORA = new Date("2026-10-19T14:00:00Z");
const local = (iso: string) => new Date(`${iso}-06:00`);
const foto = (casa: string, n: number) => ({ url: `https://x.supabase.co/storage/v1/object/public/fotos/c1/${casa}/originales/${n}.jpg`, orden: n });

const casa = (id: string, codigo: string, titulo: string, zona: string, nFotos = 7) =>
  ({
    id,
    codigo,
    titulo,
    tipo: "casa",
    operacion: "venta",
    precio: 485000,
    moneda: "USD",
    provincia: null,
    canton: zona,
    distrito: null,
    zona,
    habitaciones: 3,
    banos: 2,
    m2_construccion: null,
    m2_terreno: null,
    descripcion: null,
    amenidades: [],
    url_e24: null,
    estado: "activa",
    fotos: Array.from({ length: nFotos }, (_, i) => foto(id, i + 1)),
  }) as unknown as Propiedad;

const ESCAZU = casa("casa-1", "DP-01", "Casa en Escazú", "Escazú");
const SANTA_ANA = casa("casa-2", "DP-02", "Casa en Santa Ana", "Santa Ana");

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

describe("QA r2 · flujo de punta a punta con dobles", () => {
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

  const fijarAhora = (d: Date) => {
    ahora = d;
    db.reloj.ahora = d;
  };

  beforeEach(() => {
    corredor = corredorBase();
    db = repoEnMemoria(corredor);
    fijarAhora(AHORA);
    db.propiedades.push(ESCAZU as never, SANTA_ANA as never);
    db.repo.propiedadesActivas = async (corredorId) => (corredorId === corredor.id ? [ESCAZU, SANTA_ANA] : []);
    // Como la base: la cita guarda created_at = now() del momento en que se inserta (el doble pone 1970).
    const crear = db.repo.crearCita.bind(db.repo);
    db.repo.crearCita = async (c) => {
      const id = await crear(c);
      const fila = db.citas.find((x) => x.id === id);
      if (fila) fila.creada = new Date(ahora.getTime());
      return id;
    };
    // El doble no trae el título de la casa de cada cita: lo agrega como la base (join a propiedades).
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
    whatsapp = {
      texto: vi.fn(async () => `wamid.t${++n}`),
      plantilla: vi.fn(async () => `wamid.p${++n}`),
      interactivo: vi.fn(async () => `wamid.i${++n}`),
      imagen: vi.fn(async () => `wamid.img${++n}`),
    };
    cerebro = {
      clasificar: vi.fn(async () => ({ intencion: "consulta_propiedad", tema: "casas", consumo: SIN_CONSUMO })),
      responder: vi.fn(async () => ({ texto: "Tengo la Casa en Escazú (DP-01).", avisarCorredor: null, consumo: SIN_CONSUMO })),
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
  const idVisita = (casaId: string | null, iso: string) => crearIdVisita({ propiedadId: casaId, inicio: local(iso) });
  const dePatricia = (texto: string) => entrante(texto, { telefono: PATRICIA, nombrePerfil: "Patricia", timestamp: ahora });
  const alCliente = () => whatsapp.texto.mock.calls.filter((c) => c[1] === "+50688880001").map((c) => String(c[2]));
  const ultimaLista = () => whatsapp.interactivo.mock.calls.at(-1)?.[2] as MensajeLista | undefined;
  const boton = (accion: "ver" | "fotos" | "no", casaId = "casa-1") => tocar(idBotonPropuesta(casaId, accion), "x");
  const fotosMandadas = () => whatsapp.imagen.mock.calls.map((c) => String(c[2]));

  // ───────────────────────── Recorrido feliz (regresión) ─────────────────────────
  describe("recorrido completo con respuesta automática", () => {
    it("consulta → pide visita → lista → toque → cita → recordatorio a las 20 h, sin modelo en el toque", async () => {
      expect(await procesarMensaje(deps, deCliente("¿Qué casas tienen en Escazú?"))).toEqual({
        tipo: "respondido",
        intencion: "consulta_propiedad",
        borrador: false,
      });
      cerebro.clasificar.mockResolvedValueOnce({ intencion: "agendar_visita", tema: "visita", consumo: SIN_CONSUMO });
      expect(await procesarMensaje(deps, deCliente("Quiero ver la de Escazú"))).toEqual({ tipo: "agenda", accion: "propuesto", borrador: false });
      const filas = ultimaLista()!.secciones[0].filas;
      expect(filas.every((f) => f.id.startsWith("vis:casa-1:"))).toBe(true);
      cerebro.clasificar.mockClear();
      expect(await procesarMensaje(deps, tocar(filas[0].id))).toEqual({ tipo: "agenda", accion: "agendado", borrador: false });
      expect(cerebro.clasificar).not.toHaveBeenCalled();
      expect(db.citas).toHaveLength(1);
      // Cita a más de 36 h: el recordatorio sale una vez (y no antes de las 24 h).
      const inicio = db.citas[0].inicio;
      if (inicio.getTime() - AHORA.getTime() > 36 * 3_600_000) {
        fijarAhora(new Date(inicio.getTime() - 30 * 3_600_000));
        expect(await enviarRecordatorios(deps)).toEqual({ enviados: 0, fallidos: 0 });
        fijarAhora(new Date(inicio.getTime() - 20 * 3_600_000));
        expect(await enviarRecordatorios(deps)).toEqual({ enviados: 1, fallidos: 0 });
      }
    });

    it("una visita cancelada ya no recibe recordatorio", async () => {
      await procesarMensaje(deps, tocar(idVisita("casa-1", "2026-10-22T10:00")));
      expect(db.citas).toHaveLength(1);
      await db.repo.cambiarEstadoCita("c1", db.citas[0].id, "cancelada");
      fijarAhora(local("2026-10-21T14:00"));
      expect(await enviarRecordatorios(deps)).toEqual({ enviados: 0, fallidos: 0 });
    });

    it("una visita agendada con menos de 36 h no promete recordatorio ni lo manda", async () => {
      await procesarMensaje(deps, tocar(idVisita("casa-1", "2026-10-20T10:00")));
      expect(alCliente().at(-1)).not.toContain("recordatorio");
      fijarAhora(local("2026-10-19T20:00"));
      expect(await enviarRecordatorios(deps)).toEqual({ enviados: 0, fallidos: 0 });
    });

    it("toque con un id inventado de una hora fuera del horario: no agenda; propone otra lista", async () => {
      // Sábado 24 a las 3:00 a. m. (fuera del horario).
      const r = await procesarMensaje(deps, tocar(idVisita("casa-1", "2026-10-24T03:00")));
      expect(r).toMatchObject({ tipo: "agenda", accion: "propuesto" });
      expect(db.citas).toHaveLength(0);
    });

    it("toque con un id de una hora a minutos sueltos (10:07) no agenda aunque esté dentro del horario", async () => {
      const r = await procesarMensaje(deps, tocar(idVisita("casa-1", "2026-10-21T10:07")));
      expect(r).toMatchObject({ accion: "propuesto" });
      expect(db.citas).toHaveLength(0);
    });

    it("toque que reemplaza una cita de OTRO cliente: el id no sirve y sigue el flujo normal (no cancela nada)", async () => {
      const ajena = await db.repo.crearCita({
        corredor_id: "c1",
        contacto_id: "otro",
        conversacion_id: null,
        propiedad_id: "casa-1",
        inicio: local("2026-10-22T10:00"),
        fin: local("2026-10-22T11:00"),
      });
      const id = crearIdVisita({ propiedadId: "casa-1", inicio: local("2026-10-23T10:00"), reemplazaCitaId: ajena! });
      await procesarMensaje(deps, tocar(id, "jueves"));
      expect(db.citas.find((c) => c.id === ajena)?.estado).toBe("agendada");
      expect(db.citas.filter((c) => c.contacto_id !== "otro")).toHaveLength(0);
      expect(cerebro.clasificar).toHaveBeenCalledTimes(1);
    });

    it("reprogramar con la lista: crea la nueva, cancela la vieja y avisa al corredor con 'antes:'", async () => {
      await procesarMensaje(deps, tocar(idVisita("casa-1", "2026-10-22T10:00")));
      const vieja = db.citas[0].id;
      const id = crearIdVisita({ propiedadId: "casa-1", inicio: local("2026-10-23T14:00"), reemplazaCitaId: vieja });
      expect(await procesarMensaje(deps, tocar(id))).toEqual({ tipo: "agenda", accion: "agendado", borrador: false });
      expect(db.citas.find((c) => c.id === vieja)?.estado).toBe("cancelada");
      expect(db.citas.filter((c) => c.estado === "agendada")).toHaveLength(1);
      const aviso = whatsapp.plantilla.mock.calls.filter((c) => c[1] === PATRICIA).map((c) => String(c[3][0])).at(-1)!;
      expect(aviso).toContain("Visita reprogramada");
      expect(aviso).toContain("antes:");
    });

    it("dos toques a la misma fila: una sola cita; el segundo dice que ya quedó agendada", async () => {
      const id = idVisita("casa-1", "2026-10-22T10:00");
      await procesarMensaje(deps, tocar(id));
      const r = await procesarMensaje(deps, tocar(id));
      expect(r).toMatchObject({ tipo: "agenda", accion: "respondido" });
      expect(db.citas).toHaveLength(1);
      expect(alCliente().at(-1)).toContain("ya quedó agendada");
    });

    it("BUG: el toque de una lista de OTRA casa a la misma hora de una visita que ya tiene dice «ya quedó agendada» sin agendar esa casa", async () => {
      // El cliente recibió dos listas (una por cada casa) con el miércoles 10:00 en ambas. Agenda Escazú…
      await procesarMensaje(deps, tocar(idVisita("casa-1", "2026-10-21T10:00")));
      expect(db.citas).toHaveLength(1);
      // …y luego toca el miércoles 10:00 de la lista de Santa Ana.
      await procesarMensaje(deps, tocar(idVisita("casa-2", "2026-10-21T10:00")));
      const ultimo = alCliente().at(-1)!;
      // Esperado: no se le confirma nada de Santa Ana (esa hora es de su visita a Escazú): se le dice cuál visita tiene
      // a esa hora o se le proponen otros horarios para Santa Ana. Hoy le llega "Su visita ya quedó agendada…" sin casa.
      const confirmaSinCasa = /ya quedó agendada/.test(ultimo) && !/Escazú/.test(ultimo);
      expect({ mensaje: ultimo, confirmaSinCasa }).toMatchObject({ confirmaSinCasa: false });
    });
  });

  // ───────────────────────── Piloto en sombra ─────────────────────────
  describe("piloto en sombra (respuesta_automatica = false)", () => {
    beforeEach(() => {
      corredor.respuesta_automatica = false;
    });

    it("pedido de visita en sombra: la lista sale como borrador de texto numerado, sin interactivo", async () => {
      cerebro.clasificar.mockResolvedValueOnce({ intencion: "agendar_visita", tema: "visita", consumo: SIN_CONSUMO });
      const r = await procesarMensaje(deps, deCliente("Quiero ver la de Escazú"));
      expect(r).toEqual({ tipo: "agenda", accion: "propuesto", borrador: true });
      expect(whatsapp.interactivo).not.toHaveBeenCalled();
      const b = db.mensajes.find((m) => m.direccion === "saliente")!;
      expect(b.estado_borrador).toBe("pendiente");
      expect(String(b.contenido)).toMatch(/1\. .+\n2\. /);
    });

    it("aprobar el borrador de la lista lo manda como texto (el corredor lo aprobó)", async () => {
      cerebro.clasificar.mockResolvedValueOnce({ intencion: "agendar_visita", tema: "visita", consumo: SIN_CONSUMO });
      await procesarMensaje(deps, deCliente("Quiero ver la de Escazú"));
      const b = db.mensajes.find((m) => m.direccion === "saliente")!;
      expect(await aprobarBorrador(deps, corredor, b.id)).toEqual({ ok: true });
      expect(alCliente()).toHaveLength(1);
      expect(db.uso.mensajes_total).toBe(2);
    });

    it("«Quiero verla» en sombra: la propuesta de horarios queda como borrador, sin cita", async () => {
      const r = await procesarMensaje(deps, boton("ver"));
      expect(r).toMatchObject({ tipo: "agenda", accion: "propuesto", borrador: true });
      expect(db.citas).toHaveLength(0);
      expect(alCliente()).toEqual([]);
    });

    it("«Más fotos» en sombra no manda fotos: borrador y aviso al corredor", async () => {
      await procesarMensaje(deps, boton("fotos"));
      expect(whatsapp.imagen).not.toHaveBeenCalled();
      expect(whatsapp.plantilla.mock.calls.some((c) => c[1] === PATRICIA && String(c[3][0]).includes("pidió más fotos"))).toBe(true);
    });

    it("BUG: el borrador promete «Un día antes le mando un recordatorio», el corredor lo aprueba esa noche y el recordatorio nunca sale", async () => {
      // Lunes 8:00: el cliente toca el miércoles 10:00 (50 h después). En sombra queda como borrador que promete recordatorio.
      await procesarMensaje(deps, tocar(idVisita("casa-1", "2026-10-21T10:00")));
      const b = db.mensajes.find((m) => m.direccion === "saliente")!;
      expect(String(b.contenido)).toContain("Un día antes le mando un recordatorio");
      // El corredor lo aprueba a las 23:30 del lunes (ventana de 24 h abierta).
      fijarAhora(local("2026-10-19T23:30"));
      expect(await aprobarBorrador(deps, corredor, b.id)).toEqual({ ok: true });
      expect(db.citas).toHaveLength(1);
      expect(alCliente().at(-1)).toContain("Un día antes le mando un recordatorio");
      // Martes 10:00 (24 h antes) y siguientes corridas del cron hasta 2 h antes: lo prometido debería salir una vez.
      let enviados = 0;
      for (let h = 10; h <= 23; h++) {
        fijarAhora(local(`2026-10-20T${String(h).padStart(2, "0")}:00`));
        enviados += (await enviarRecordatorios(deps)).enviados;
      }
      for (let h = 0; h <= 8; h++) {
        fijarAhora(local(`2026-10-21T0${h}:00`));
        enviados += (await enviarRecordatorios(deps)).enviados;
      }
      expect(enviados).toBe(1);
    });
  });

  // ───────────────────────── Comandos del corredor ─────────────────────────
  describe("comandos del corredor por WhatsApp", () => {
    it('"plan" trae la visita agendada hoy por la lista', async () => {
      await procesarMensaje(deps, tocar(idVisita("casa-1", "2026-10-19T14:00")));
      expect(db.citas).toHaveLength(1);
      whatsapp.texto.mockClear();
      expect(await procesarMensaje(deps, dePatricia("plan"))).toEqual({ tipo: "corredor", accion: "plan" });
      const plan = whatsapp.texto.mock.calls.map((c) => String(c[2])).join("\n");
      expect(plan).toContain("Tu plan para hoy");
      expect(plan).toMatch(/2:00|14:00/);
    });

    it('"anuncio dp-01" (minúsculas) también prepara el anuncio de la casa', async () => {
      expect(await procesarMensaje(deps, dePatricia("anuncio dp-01"))).toEqual({ tipo: "corredor", accion: "anuncio" });
      expect(db.anuncios[0]).toMatchObject({ estado: "borrador", propiedad_id: "casa-1" });
    });

    it('"anuncio DP-99" (código que no existe) no llama a Claude ni crea anuncio', async () => {
      await procesarMensaje(deps, dePatricia("anuncio DP-99"));
      expect(cerebro.prepararAnuncio).not.toHaveBeenCalled();
      expect(db.anuncios).toHaveLength(0);
    });

    it('"anuncio DP-01" dos veces deja un solo borrador con la misma referencia', async () => {
      await procesarMensaje(deps, dePatricia("anuncio DP-01"));
      await procesarMensaje(deps, dePatricia("anuncio DP-01"));
      expect(db.anuncios).toHaveLength(1);
    });

    it('"bloquear mañana en la tarde" con una visita en ese rato: aparta y le avisa que la visita sigue en pie', async () => {
      await procesarMensaje(deps, tocar(idVisita("casa-1", "2026-10-20T14:00")));
      whatsapp.texto.mockClear();
      expect(await procesarMensaje(deps, dePatricia("bloquear mañana en la tarde"))).toEqual({ tipo: "corredor", accion: "bloqueo" });
      const r = whatsapp.texto.mock.calls.map((c) => String(c[2])).join("\n");
      expect(r).toContain("Ojo: ya tenías 1 visita");
      expect(db.citas[0].estado).toBe("agendada");
    });

    it('"bloquear mañana en la tarde" dos veces no duplica el bloqueo', async () => {
      await procesarMensaje(deps, dePatricia("bloquear mañana en la tarde"));
      await procesarMensaje(deps, dePatricia("bloquear mañana en la tarde"));
      expect(db.bloqueos).toHaveLength(1);
    });

    it("después de apartar, un toque viejo de la lista sobre ese rato no agenda: propone otros", async () => {
      const id = idVisita("casa-1", "2026-10-20T14:00");
      await procesarMensaje(deps, dePatricia("bloquear mañana en la tarde"));
      const r = await procesarMensaje(deps, tocar(id));
      expect(r).toMatchObject({ tipo: "agenda", accion: "propuesto" });
      expect(db.citas).toHaveLength(0);
    });
  });

  // ───────────────────────── Botones de propuesta ─────────────────────────
  describe("botones de propuesta prop:<casa>:ver|fotos|no", () => {
    it("«Más fotos» con 7 fotos manda las 3 que la propuesta no mandó (5, 6 y 7) y en orden", async () => {
      await procesarMensaje(deps, boton("fotos"));
      expect(fotosMandadas()).toEqual([5, 6, 7].map((i) => foto("casa-1", i).url));
      // Leyenda armada por el código en la primera.
      expect(whatsapp.imagen.mock.calls[0][3]).toBe("Casa en Escazú (código DP-01)");
      expect(db.uso.mensajes_total).toBeGreaterThanOrEqual(4);
    });

    it("«Más fotos» repetido a los 10 minutos: no repite las fotos", async () => {
      await procesarMensaje(deps, boton("fotos"));
      fijarAhora(new Date(AHORA.getTime() + 10 * 60_000));
      await procesarMensaje(deps, boton("fotos"));
      expect(fotosMandadas()).toHaveLength(3);
    });

    it("«Más fotos» de una casa con 4 fotos o menos: «Esas son todas», sin fotos", async () => {
      const chica = casa("casa-3", "DP-03", "Apartamento en Rohrmoser", "Rohrmoser", 3);
      db.repo.propiedadesActivas = async () => [ESCAZU, SANTA_ANA, chica];
      await procesarMensaje(deps, boton("fotos", "casa-3"));
      expect(whatsapp.imagen).not.toHaveBeenCalled();
      const cuerpo = String((whatsapp.interactivo.mock.calls.at(-1)![2] as { cuerpo: string }).cuerpo);
      expect(cuerpo).toContain("Esas son todas");
    });

    it("BUG: «Más fotos» al día siguiente vuelve a mandar las mismas fotos aunque ya no queda ninguna sin mandar", async () => {
      await procesarMensaje(deps, boton("fotos"));
      expect(fotosMandadas()).toHaveLength(3);
      // 25 h después (la marca de 24 h venció) vuelve a tocar «Más fotos» de la misma propuesta.
      fijarAhora(new Date(AHORA.getTime() + 25 * 3_600_000));
      await procesarMensaje(deps, boton("fotos"));
      // Esperado: "manda las originales no enviadas"; como no queda ninguna, "Esas son todas" sin repetir fotos.
      expect(fotosMandadas()).toHaveLength(3);
    });

    it("«No, gracias» dos veces: una sola línea en la Historia", async () => {
      await procesarMensaje(deps, boton("no"));
      await procesarMensaje(deps, boton("no"));
      expect(db.actividades.filter((a) => a.texto.startsWith("No le interesó"))).toHaveLength(1);
    });

    it("«No, gracias» no cambia la etapa; «Quiero verla» la sube a interesado", async () => {
      await procesarMensaje(deps, boton("no"));
      const c = db.contactos.find((x) => !x.es_corredor)!;
      expect(c.etapa ?? "nuevo").toBe("nuevo");
      await procesarMensaje(deps, boton("ver", "casa-2"));
      expect(c.etapa).toBe("interesado");
    });

    it("«Quiero verla» de una casa vendida (fuera de las activas) se ignora y sigue el flujo normal", async () => {
      await procesarMensaje(deps, boton("ver", "casa-vendida"));
      expect(cerebro.clasificar).toHaveBeenCalledTimes(1);
      expect(whatsapp.interactivo.mock.calls.some((c) => (c[2] as MensajeLista).tipo === "lista")).toBe(false);
    });

    it("id de botón mal formado (prop:casa-1:borrar) se ignora y sigue el flujo normal", async () => {
      await procesarMensaje(deps, tocar("prop:casa-1:borrar", "Borrar"));
      expect(cerebro.clasificar).toHaveBeenCalledTimes(1);
      expect(db.actividades).toHaveLength(0);
    });

    it("«Quiero verla» en un chat escalado no responde nada al cliente", async () => {
      await procesarMensaje(deps, deCliente("Hola"));
      db.conversaciones[0].estado = "escalada";
      whatsapp.texto.mockClear();
      whatsapp.interactivo.mockClear();
      expect(await procesarMensaje(deps, boton("ver"))).toEqual({ tipo: "sin_respuesta", motivo: "escalada" });
      expect(whatsapp.interactivo).not.toHaveBeenCalled();
      expect(alCliente()).toEqual([]);
    });

    it("«Quiero verla» con el tope de mensajes del mes: no responde y avisa al corredor", async () => {
      corredor.tope_mensajes_mes = 0;
      const r = await procesarMensaje(deps, boton("ver"));
      expect(r).toEqual({ tipo: "sin_respuesta", motivo: "tope_mes" });
      expect(whatsapp.interactivo).not.toHaveBeenCalled();
    });
  });
});
