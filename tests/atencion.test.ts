import { describe, expect, it } from "vitest";
import { diasEntreFechas } from "../lib/agenda/tiempo";
import { armarAtencion, haceDias, haceRato, type DatosAtencion } from "../lib/panel/atencion-reglas";

// Miércoles 23 de diciembre de 2026, 11:00 a. m. en Costa Rica.
const ahora = new Date("2026-12-23T17:00:00Z");
const base: DatosAtencion = {
  ahora,
  zona: "America/Costa_Rica",
  hoyIso: "2026-12-23",
  asistente: "Patty",
  pendientes: [],
  sinContestar: [],
  citas: [],
  seguimientos: [],
  ofertas: [],
  anuncios: [],
  dudas: { total: 0, primera: null },
  duenosNuevos: 0,
  googleConError: false,
  fallidos: [],
  correos: [],
};
const ana = { nombre: "Ana Solís", telefono: "+50688000001" };
const cita = (id: string, inicio: string, estado: "agendada" | "confirmada" = "agendada", horas = 1) => ({
  id,
  inicio,
  fin: new Date(Date.parse(inicio) + horas * 3600_000).toISOString(),
  estado,
  cliente: { id: "c1", ...ana },
  casa: { titulo: "Casa con jardín", zona: "Escazú" },
});

describe("lo que pide atención", () => {
  it("sin nada pendiente, lista vacía", () => expect(armarAtencion(base)).toEqual([]));

  it("primero quien espera, luego lo de hoy y al final lo de la semana", () => {
    const avisos = armarAtencion({
      ...base,
      dudas: { total: 2, primera: "¿Acepta mascotas?" },
      duenosNuevos: 3,
      seguimientos: [{ id: "c9", nombre: "Luis", telefono: "+50688000009", seguimiento_fecha: "2026-12-20", seguimiento_nota: "Mandarle opciones" }],
      pendientes: [
        { tipo: "hablar", conversacionId: "v1", contacto: { id: "c1", ...ana }, dijo: "Quiero hablar con Patricia", desde: "2026-12-23T16:40:00Z" },
        { tipo: "respuesta", mensajeId: "m1", conversacionId: "v2", contacto: { id: "c2", nombre: null, telefono: "+50688000002" }, propuesta: "Claro", accion: null, dijo: "¿Sigue disponible?", abierta: true, desde: "2026-12-22T17:00:00Z" },
      ],
    });
    expect(avisos.map((a) => [a.urgencia, a.tipo])).toEqual([
      ["ya", "hablar"],
      ["ya", "respuesta"],
      ["hoy", "seguimiento"],
      ["pronto", "duda"],
      ["pronto", "duenos"],
    ]);
    expect(avisos[0]!.cuando).toBe("hace 20 min");
    expect(avisos[1]).toMatchObject({ titulo: "Respuesta lista para +506 8800 0002", cuando: "ayer" });
    expect(avisos[2]).toMatchObject({ titulo: "Llamar a Luis", cuando: "atrasado 3 días", detalle: "Mandarle opciones" });
  });

  it("quien escribió y nadie le contestó también espera: el que más lleva, primero, y sin repetir a quien ya está en la cola", () => {
    const chat = (id: string, desde: string, cuantos = 1, dijo: string | null = "¿Sigue disponible?") => ({ conversacionId: id, cliente: { nombre: `Cliente ${id}`, telefono: "+50688000003" }, dijo, cuantos, desde });
    const avisos = armarAtencion({
      ...base,
      pendientes: [{ tipo: "hablar", conversacionId: "v1", contacto: { id: "c1", ...ana }, dijo: null, desde: "2026-12-23T16:40:00Z" }],
      sinContestar: [chat("v1", "2026-12-20T17:00:00Z"), chat("v3", "2026-12-23T14:00:00Z"), chat("v2", "2026-12-20T17:00:00Z", 3), chat("v4", "2026-12-23T16:59:50Z", 1, null)],
    });
    expect(avisos.map((a) => [a.tipo, a.titulo, a.detalle, a.cuando])).toEqual([
      ["hablar", "Ana Solís quiere hablar contigo", undefined, "hace 20 min"],
      ["sin_contestar", "Cliente v2 escribió y nadie le ha contestado", "3 mensajes. «¿Sigue disponible?»", "hace 3 días"],
      ["sin_contestar", "Cliente v3 escribió y nadie le ha contestado", "«¿Sigue disponible?»", "hace 3 h"],
      ["sin_contestar", "Cliente v4 escribió y nadie le ha contestado", undefined, "hace 1 min"],
    ]);
    expect(avisos.every((a) => a.urgencia === "ya")).toBe(true);
  });

  it("cuánto lleva esperando, en palabras", () => {
    const rato = (desde: string) => haceRato(desde, ahora, "America/Costa_Rica");
    // 11:00 p. m. del 22 en Costa Rica: hace 12 horas, pero ayer.
    expect(["2026-12-23T16:45:00Z", "2026-12-23T16:00:00Z", "2026-12-23T07:00:00Z", "2026-12-23T05:00:00Z", "2026-12-18T17:00:00Z"].map(rato)).toEqual(["hace 15 min", "hace 1 h", "hace 10 h", "ayer", "hace 5 días"]);
  });

  it("las visitas: pasada sin resultado, la de hoy y la de mañana sin confirmar; la de mañana confirmada no molesta", () => {
    const avisos = armarAtencion({
      ...base,
      citas: [
        cita("pasada", "2026-12-22T15:00:00Z"),
        cita("temprano", "2026-12-23T14:00:00Z", "confirmada"),
        cita("tarde", "2026-12-23T21:00:00Z"),
        cita("lista", "2026-12-23T22:30:00Z", "confirmada"),
        cita("manana", "2026-12-24T16:00:00Z"),
        cita("manana-ok", "2026-12-24T18:00:00Z", "confirmada"),
      ],
      seguimientos: [{ ...ana, id: "c1", seguimiento_fecha: "2026-12-21", seguimiento_nota: "Mandarle el plano" }],
    });
    // Lo que tiene hora, luego a quién llamar y al final lo que es solo anotar.
    expect(avisos.map((a) => [a.clave, a.tipo, a.cuando?.replace(/\s/g, " ")])).toEqual([
      ["visita-tarde", "visita_sin_confirmar", "3:00 p. m."],
      ["visita-lista", "visita_hoy", "4:30 p. m."],
      ["seguimiento-c1", "seguimiento", "atrasado 2 días"],
      ["resultado-pasada", "visita_sin_resultado", "ayer"],
      ["resultado-temprano", "visita_sin_resultado", "hoy"],
      ["visita-manana", "visita_sin_confirmar", "10:00 a. m."],
    ]);
    // El recordatorio se resuelve en la misma fila: la pantalla sabe de quién es.
    expect(avisos[2]!.recordatorioDe).toEqual({ id: "c1", nombre: "Ana Solís" });
    // Y la visita que ya pasó abre «¿Cómo te fue?» ahí mismo; las que faltan, no.
    expect(avisos.map((a) => a.visitaDe?.id)).toEqual([undefined, undefined, undefined, "pasada", "temprano", undefined]);
    expect(avisos[3]!.visitaDe).toMatchObject({ cliente: { id: "c1", nombre: "Ana Solís" }, casa: "Casa con jardín", estado: "agendada" });
  });

  it("una visita que está pasando ahora todavía no pide resultado", () => {
    const [a] = armarAtencion({ ...base, citas: [cita("ahora", "2026-12-23T16:30:00Z", "confirmada")] });
    expect(a!.tipo).toBe("visita_hoy");
  });

  it("un mensaje que no llegó sale una vez por chat", () => {
    const avisos = armarAtencion({
      ...base,
      fallidos: [
        { conversacionId: "v1", cuando: "2026-12-23T15:00:00Z", cliente: ana },
        { conversacionId: "v1", cuando: "2026-12-22T15:00:00Z", cliente: ana },
        { conversacionId: "v2", cuando: "2026-12-22T15:00:00Z", cliente: null },
      ],
    });
    expect(avisos.map((a) => a.titulo)).toEqual(["Un mensaje no le llegó a Ana Solís", "Un mensaje no le llegó a un cliente"]);
    expect(avisos[0]!.cuando).toBe("hoy");
  });

  it("la negociación quieta no se repite si ya hay que llamar a ese cliente", () => {
    const oferta = { id: "c1", ...ana, oferta_monto: 480000, oferta_moneda: "USD", ultima_actividad_at: "2026-12-15T17:00:00Z" };
    const sola = armarAtencion({ ...base, ofertas: [oferta] });
    expect(sola[0]).toMatchObject({ tipo: "oferta_quieta", cuando: "8 días" });
    expect(sola[0]!.detalle).toMatch(/^Ofreció .*480/);
    const conLlamada = armarAtencion({ ...base, ofertas: [oferta], seguimientos: [{ ...ana, id: "c1", seguimiento_fecha: "2026-12-23", seguimiento_nota: null }] });
    expect(conLlamada.map((a) => a.tipo)).toEqual(["seguimiento"]);
  });

  it("anuncios: vencido o de hoy urge; si la casa ya no se ofrece, no se renueva", () => {
    const a = (id: string, vence_en: string, casaEstado = "activa") => ({ id, titulo: `Casa ${id}`, estado: "activo", vence_en, casaEstado });
    const avisos = armarAtencion({ ...base, anuncios: [a("1", "2026-12-21"), a("2", "2026-12-23"), a("3", "2026-12-24"), a("4", "2026-12-26"), a("5", "2026-12-24", "vendida")] });
    expect(avisos.map((x) => [x.titulo, x.urgencia])).toEqual([
      ["Un anuncio ya venció", "hoy"],
      ["Un anuncio vence hoy", "hoy"],
      ["Un anuncio vence mañana", "pronto"],
      ["Un anuncio vence en 3 días", "pronto"],
    ]);
  });

  it("los correos con respuesta lista abren Gmail y las llamadas traen el teléfono", () => {
    const avisos = armarAtencion({
      ...base,
      correos: [
        { id: "g1", remitente: "Marta Quesada", resumen: "Pregunta si la casa acepta mascotas" },
        { id: "g2", remitente: null, resumen: null },
      ],
      seguimientos: [{ ...ana, id: "c1", seguimiento_fecha: "2026-12-23", seguimiento_nota: null }],
    });
    expect(avisos.map((a) => [a.titulo, a.detalle, a.telefono])).toEqual([
      ["Llamar a Ana Solís", undefined, "+50688000001"],
      ["Respuesta por correo lista para Marta Quesada", "Pregunta si la casa acepta mascotas", undefined],
      ["Respuesta por correo lista para un cliente", undefined, undefined],
    ]);
    expect(avisos[1]!.href).toMatch(/^https:\/\/mail\.google\.com\//);
  });

  it("cada aviso lleva a una pantalla del panel y tiene clave propia", () => {
    const avisos = armarAtencion({
      ...base,
      googleConError: true,
      duenosNuevos: 1,
      dudas: { total: 1, primera: null },
      citas: [cita("a", "2026-12-23T21:00:00Z"), cita("b", "2026-12-24T21:00:00Z")],
    });
    expect(avisos.every((a) => a.href.startsWith("/panel/") && a.accion.length > 0)).toBe(true);
    expect(new Set(avisos.map((a) => a.clave)).size).toBe(avisos.length);
    expect(avisos.map((a) => a.titulo)).toContain("Patty tiene una pregunta para ti");
    expect(avisos.map((a) => a.titulo)).toContain("Hay un dueño nuevo sin escribirle");
  });

  it("días de calendario en palabras", () => {
    expect([0, 1, 5, -1, -3].map(haceDias)).toEqual(["hoy", "ayer", "hace 5 días", "mañana", "en 3 días"]);
    expect(diasEntreFechas("2026-12-31", "2027-01-02")).toBe(2);
  });
});
