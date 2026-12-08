import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Cerebro } from "../lib/asistente/cerebro";
import { SIN_CONSUMO } from "../lib/asistente/costo";
import { procesarMensaje, type Dependencias } from "../lib/asistente/procesar";
import { botonesPropuesta, fotosQueFaltan, idBotonPropuesta, leerIdPropuesta } from "../lib/crm/propuestas";
import type { Corredor, Propiedad } from "../lib/datos/tipos";
import type { EnviadorWhatsApp } from "../lib/whatsapp/enviar";
import type { MensajeBotones, MensajeLista } from "../lib/whatsapp/interactivo";
import { corredorBase, entrante, repoEnMemoria } from "./dobles";

// Botones de una propuesta de casa: lo que pasa cuando el cliente toca "Quiero verla", "Más fotos" o "No, gracias".
// Lunes 19 de octubre de 2026, 8:00 en Costa Rica (UTC-6).
const AHORA = new Date("2026-10-19T14:00:00Z");
const foto = (n: number) => ({ url: `https://x.supabase.co/storage/v1/object/public/fotos/c1/p1/originales/${n}.jpg`, orden: n });

const casa = (extra: Partial<Propiedad> = {}): Propiedad =>
  ({
    id: "casa-1",
    codigo: "DP-01",
    titulo: "Casa en Escazú",
    zona: "Escazú",
    canton: "Escazú",
    estado: "activa",
    fotos: Array.from({ length: 7 }, (_, i) => foto(i + 1)),
    ...extra,
  }) as unknown as Propiedad;

describe("botones de una propuesta de casa", () => {
  let corredor: Corredor;
  let db: ReturnType<typeof repoEnMemoria>;
  let propiedades: Propiedad[];
  let whatsapp: { texto: ReturnType<typeof vi.fn>; imagen: ReturnType<typeof vi.fn>; plantilla: ReturnType<typeof vi.fn>; interactivo: ReturnType<typeof vi.fn> };
  let cerebro: { clasificar: ReturnType<typeof vi.fn>; responder: ReturnType<typeof vi.fn>; agendar: ReturnType<typeof vi.fn> };
  let deps: Dependencias;
  let contador = 0;

  beforeEach(() => {
    corredor = corredorBase();
    db = repoEnMemoria(corredor);
    propiedades = [casa()];
    db.repo.propiedadesActivas = async (corredorId) => (corredorId === corredor.id ? propiedades.filter((p) => p.estado === "activa" || p.estado === "reservada") : []);
    whatsapp = {
      texto: vi.fn(async () => "wamid.t"),
      imagen: vi.fn(async () => `wamid.img${++contador}`),
      plantilla: vi.fn(async () => "wamid.p"),
      interactivo: vi.fn(async () => "wamid.i"),
    };
    cerebro = {
      clasificar: vi.fn(async () => ({ intencion: "consulta_propiedad", tema: "x", consumo: SIN_CONSUMO })),
      responder: vi.fn(async () => ({ texto: "Con gusto", consumo: SIN_CONSUMO })),
      agendar: vi.fn(),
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

  const tocar = (id: string, titulo = "x") => entrante(titulo, { respuesta: { id, titulo } });
  const boton = (accion: "ver" | "fotos" | "no", casaId = "casa-1") => tocar(idBotonPropuesta(casaId, accion));
  const salientes = () => db.mensajes.filter((m) => m.direccion === "saliente" && m.autor === "asistente");

  describe("ids", () => {
    it("son tres, con prefijo, sin datos personales y se leen de vuelta", () => {
      const b = botonesPropuesta("0b9d6f5e-1111-4222-8333-444455556666");
      expect(b.map((x) => x.titulo)).toEqual(["Quiero verla", "Más fotos", "No, gracias"]);
      expect(b.map((x) => x.id)).toEqual(["ver", "fotos", "no"].map((a) => `prop:0b9d6f5e-1111-4222-8333-444455556666:${a}`));
      expect(leerIdPropuesta(b[1].id)).toEqual({ casaId: "0b9d6f5e-1111-4222-8333-444455556666", accion: "fotos" });
    });
    it("lo mal formado no se lee", () => {
      for (const id of ["prop:", "prop:x", "prop:x:otra", "prop:a b:ver", "prop:x:ver:mas", "vis:x:ver", "", null, undefined, `prop:${"a".repeat(300)}:ver`]) {
        expect(leerIdPropuesta(id)).toBeNull();
      }
      expect(botonesPropuesta("con espacio")).toEqual([]);
    });
    it("las fotos que faltan son las que la propuesta no mandó (las primeras 4)", () => {
      expect(fotosQueFaltan(casa().fotos, 6)).toEqual([5, 6, 7].map((n) => foto(n).url));
      expect(fotosQueFaltan(casa({ fotos: [foto(1), foto(2)] }).fotos, 6)).toEqual([]);
    });
  });

  describe("Quiero verla", () => {
    it("propone horarios para ESA casa (lista de WhatsApp), sin llamar al modelo, y el cliente pasa a interesado", async () => {
      propiedades = [casa({ id: "otra", codigo: "DP-02", titulo: "Otra casa" }), casa()];
      const r = await procesarMensaje(deps, boton("ver"));
      expect(r).toEqual({ tipo: "agenda", accion: "propuesto", borrador: false });
      expect(cerebro.clasificar).not.toHaveBeenCalled();
      expect(cerebro.agendar).not.toHaveBeenCalled();
      const m = whatsapp.interactivo.mock.calls[0][2] as MensajeLista;
      expect(m.tipo).toBe("lista");
      expect(m.cuerpo).toContain("ver Casa en Escazú");
      expect(m.secciones[0].filas.every((f) => f.id.startsWith("vis:casa-1:"))).toBe(true);
      expect(db.contactos[0].etapa).toBe("interesado");
      expect(db.mensajes.find((x) => x.direccion === "entrante")?.intencion).toBe("agendar_visita");
    });

    it("en piloto en sombra queda como borrador de texto", async () => {
      corredor.respuesta_automatica = false;
      const r = await procesarMensaje(deps, boton("ver"));
      expect(r).toEqual({ tipo: "agenda", accion: "propuesto", borrador: true });
      expect(whatsapp.interactivo).not.toHaveBeenCalled();
      expect(whatsapp.texto).not.toHaveBeenCalled();
      expect(salientes()[0]).toMatchObject({ estado_borrador: "pendiente", contenido: expect.stringContaining("1. Lunes 19 de octubre") });
    });
  });

  describe("Más fotos", () => {
    it("manda solo las originales que la propuesta no mandó, con la leyenda armada por el código, y pregunta por la visita", async () => {
      const r = await procesarMensaje(deps, boton("fotos"));
      expect(r).toEqual({ tipo: "agenda", accion: "respondido", borrador: false });
      expect(cerebro.clasificar).not.toHaveBeenCalled();
      expect(whatsapp.imagen.mock.calls.map((c) => c[2])).toEqual([5, 6, 7].map((n) => foto(n).url));
      expect(whatsapp.imagen.mock.calls[0][3]).toBe("Casa en Escazú (código DP-01)");
      expect(whatsapp.imagen.mock.calls[1][3]).toBe("");
      expect(db.mensajes.filter((m) => m.tipo === "imagen")).toHaveLength(3);
      const m = whatsapp.interactivo.mock.calls[0][2] as MensajeBotones;
      expect(m.cuerpo).toBe("¿Te gustaría verla en persona?");
      expect(m.botones.map((b) => b.id)).toEqual(["prop:casa-1:ver", "prop:casa-1:no"]);
      expect(db.contactos[0].etapa).toBe("interesado");
    });

    it("un segundo toque tras el éxito no repite las fotos ni dice que son todas", async () => {
      await procesarMensaje(deps, boton("fotos"));
      await procesarMensaje(deps, boton("fotos"));
      expect(whatsapp.imagen).toHaveBeenCalledTimes(3);
      const m = whatsapp.interactivo.mock.calls.at(-1)![2] as MensajeBotones;
      expect(m.cuerpo).toBe("Ya te las mandé arriba. ¿Te gustaría verla en persona?");
      expect(m.cuerpo).not.toContain("todas");
    });

    it("tras una falla total no afirma nada falso: no deja marca de éxito, un toque seguido no dice nada y uno posterior reintenta", async () => {
      whatsapp.imagen.mockRejectedValue(new Error("falló"));
      await procesarMensaje(deps, boton("fotos"));
      expect([...db.alertas.keys()].some((k) => k.startsWith("fotos_mas_ok:"))).toBe(false);
      // El corredor devuelve el chat a la asistente (la falla lo había escalado).
      for (const c of db.conversaciones) c.estado = "abierta";
      const antes = whatsapp.interactivo.mock.calls.length;
      const imagenes = whatsapp.imagen.mock.calls.length;
      const r = await procesarMensaje(deps, boton("fotos"));
      expect(r).toEqual({ tipo: "agenda", accion: "respondido", borrador: false });
      expect(whatsapp.imagen).toHaveBeenCalledTimes(imagenes);
      expect(whatsapp.interactivo).toHaveBeenCalledTimes(antes);
      // Pasan unos minutos y la red vuelve: el toque siguiente sí las manda.
      whatsapp.imagen.mockImplementation(async () => `wamid.img${++contador}`);
      db.reloj.ahora = new Date(Date.now() + 10 * 60_000);
      for (const c of db.conversaciones) c.estado = "abierta";
      await procesarMensaje(deps, boton("fotos"));
      expect(whatsapp.imagen).toHaveBeenCalledTimes(imagenes + 3);
    });

    it("si no quedan fotos por mandar, lo dice con el botón Quiero verla", async () => {
      propiedades = [casa({ fotos: [foto(1), foto(2), foto(3)] as never })];
      await procesarMensaje(deps, boton("fotos"));
      expect(whatsapp.imagen).not.toHaveBeenCalled();
      const m = whatsapp.interactivo.mock.calls[0][2] as MensajeBotones;
      expect(m.cuerpo).toBe("Esas son todas las fotos que tengo de Casa en Escazú. ¿Te gustaría verla en persona?");
      expect(m.botones[0]).toEqual({ id: "prop:casa-1:ver", titulo: "Quiero verla" });
    });

    it("en piloto en sombra no manda fotos: borrador de texto y aviso al corredor", async () => {
      corredor.respuesta_automatica = false;
      const r = await procesarMensaje(deps, boton("fotos"));
      expect(r).toEqual({ tipo: "agenda", accion: "respondido", borrador: true });
      expect(whatsapp.imagen).not.toHaveBeenCalled();
      expect(whatsapp.interactivo).not.toHaveBeenCalled();
      expect(salientes()[0]).toMatchObject({ estado_borrador: "pendiente", contenido: "Con gusto, le comparto más fotos de Casa en Escazú." });
      expect(whatsapp.plantilla).toHaveBeenCalledTimes(1);
    });

    it("si WhatsApp no acepta las fotos, el corredor se entera y el chat queda para él", async () => {
      whatsapp.imagen.mockRejectedValue(new Error("falló"));
      const r = await procesarMensaje(deps, boton("fotos"));
      expect(r).toMatchObject({ tipo: "escalado" });
      expect(whatsapp.plantilla).toHaveBeenCalled();
    });
  });

  describe("No, gracias", () => {
    it("responde amable, deja la marca del panel y una línea en la Historia (una sola vez)", async () => {
      const r = await procesarMensaje(deps, boton("no"));
      expect(r).toEqual({ tipo: "agenda", accion: "respondido", borrador: false });
      expect(cerebro.clasificar).not.toHaveBeenCalled();
      expect(whatsapp.texto.mock.calls[0][2]).toBe("Gracias por avisarme. Si te interesa algo distinto, cuéntame y te busco opciones.");
      const ct = db.contactos[0].id;
      expect([...db.alertas.keys()]).toContain(`propuesta_no:c1:${ct}:casa-1`);
      expect(db.actividades.map((a) => a.texto)).toEqual(["No le interesó Casa en Escazú (DP-01)"]);
      expect(db.contactos[0].etapa ?? "nuevo").toBe("nuevo");
      await procesarMensaje(deps, boton("no"));
      expect(db.actividades).toHaveLength(1);
    });

    it("en piloto en sombra la respuesta es borrador y la marca igual queda", async () => {
      corredor.respuesta_automatica = false;
      const r = await procesarMensaje(deps, boton("no"));
      expect(r).toEqual({ tipo: "agenda", accion: "respondido", borrador: true });
      expect(whatsapp.texto).not.toHaveBeenCalled();
      expect(salientes()[0]).toMatchObject({ estado_borrador: "pendiente" });
      expect([...db.alertas.keys()].some((k) => k.startsWith("propuesta_no:c1:"))).toBe(true);
    });
  });

  describe("ids que no sirven", () => {
    it("casa de otro corredor, casa vendida o basura se ignoran: sigue el flujo normal con el título", async () => {
      propiedades = [casa({ estado: "vendida" as never })];
      for (const id of [idBotonPropuesta("casa-1", "ver"), idBotonPropuesta("casa-1", "fotos"), idBotonPropuesta("casa-1", "no"), idBotonPropuesta("de-otro", "ver"), "prop:???", "prop:casa-1:borrar"]) {
        cerebro.clasificar.mockClear();
        const r = await procesarMensaje(deps, entrante("Quiero verla", { respuesta: { id, titulo: "Quiero verla" } }));
        expect(r, id).toMatchObject({ tipo: "respondido" });
        expect(cerebro.clasificar).toHaveBeenCalledTimes(1);
        expect(cerebro.clasificar.mock.calls[0][2]).toBe("Quiero verla");
      }
      expect(whatsapp.imagen).not.toHaveBeenCalled();
      expect(db.actividades).toEqual([]);
      expect(db.alertas.size).toBe(0);
    });

    it("la casa de otro corredor no se ve aunque el id sea válido", async () => {
      db.repo.propiedadesActivas = async (corredorId) => (corredorId === "c-otro" ? [casa()] : []);
      await procesarMensaje(deps, boton("fotos"));
      expect(whatsapp.imagen).not.toHaveBeenCalled();
      expect(cerebro.clasificar).toHaveBeenCalledTimes(1);
    });
  });
});
