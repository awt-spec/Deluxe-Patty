import { describe, expect, it } from "vitest";
import { diasEntreFechas } from "../lib/agenda/tiempo";
import { leerPedido } from "../lib/panel/agenda-vista";
import { armarAtencion, cuantosSon, GRUPOS_AVISOS, haceDias, haceRato, lugarDe, tareasDe, type DatosAtencion } from "../lib/panel/atencion-reglas";
import { contadoresDe } from "../lib/panel/secciones";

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
const cita = (id: string, inicio: string, estado: "agendada" | "confirmada" = "agendada", cliente = { id: "c1", ...ana, activo: true }) => ({
  id,
  inicio,
  fin: new Date(Date.parse(inicio) + 3600_000).toISOString(),
  estado,
  cliente,
  casa: { titulo: "Casa con jardín", zona: "Escazú" },
});
const recordatorio = (id: string, seguimiento_fecha: string, activo = true) => ({ id, nombre: `Cliente ${id}`, telefono: "+50688000009", seguimiento_fecha, seguimiento_nota: null, activo });

describe("lo que pide atención", () => {
  it("sin nada pendiente, lista vacía", () => expect(armarAtencion(base)).toEqual([]));

  it("primero quien espera, luego lo de hoy y al final lo de la semana", () => {
    const avisos = armarAtencion({
      ...base,
      dudas: { total: 2, primera: "¿Acepta mascotas?" },
      duenosNuevos: 3,
      seguimientos: [{ ...recordatorio("c9", "2026-12-20"), nombre: "Luis", seguimiento_nota: "Mandarle opciones" }],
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
    // En el teléfono el título es solo «Luis»: la nota ya dice qué hacer.
    expect(avisos[2]).toMatchObject({ titulo: "Llamar a Luis", quien: "Luis", cuando: "atrasado 3 días", detalle: "Mandarle opciones" });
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
      ["sin_contestar", "Cliente v2 sigue sin respuesta", "3 mensajes. «¿Sigue disponible?»", "hace 3 días"],
      ["sin_contestar", "Cliente v3 sigue sin respuesta", "«¿Sigue disponible?»", "hace 3 h"],
      ["sin_contestar", "Cliente v4 sigue sin respuesta", undefined, "hace 1 min"],
    ]);
    expect(avisos.every((a) => a.urgencia === "ya")).toBe(true);
    expect(avisos.map((a) => a.quien), "en el teléfono el título es solo el nombre").toEqual(["Ana Solís", "Cliente v2", "Cliente v3", "Cliente v4"]);
  });

  it("cuánto lleva esperando, en palabras", () => {
    const rato = (desde: string) => haceRato(desde, ahora, "America/Costa_Rica");
    // 11:00 p. m. del 22 en Costa Rica: hace 12 horas, pero ayer.
    expect(["2026-12-23T16:45:00Z", "2026-12-23T16:00:00Z", "2026-12-23T07:00:00Z", "2026-12-23T05:00:00Z", "2026-12-18T17:00:00Z"].map(rato)).toEqual(["hace 15 min", "hace 1 h", "hace 10 h", "ayer", "hace 5 días"]);
  });

  it("en «Te esperan»: quien pidió hablar, quien lleva desde ayer sin respuesta, lo que ya tiene respuesta lista y al final lo de hoy", () => {
    const chat = (id: string, desde: string) => ({ conversacionId: id, cliente: { nombre: `Cliente ${id}`, telefono: "+50688000003" }, dijo: "Hola", cuantos: 1, desde });
    const avisos = armarAtencion({
      ...base,
      pendientes: [
        { tipo: "respuesta", mensajeId: "m1", conversacionId: "lista", contacto: { id: "c2", nombre: "Beto", telefono: "+50688000002" }, propuesta: "Claro", accion: null, dijo: "¿Sigue?", abierta: true, desde: "2026-12-21T17:00:00Z" },
        { tipo: "hablar", conversacionId: "hablar", contacto: { id: "c1", ...ana }, dijo: null, desde: "2026-12-23T16:40:00Z" },
      ],
      sinContestar: [chat("hoy", "2026-12-23T14:00:00Z"), chat("ayer", "2026-12-22T14:00:00Z"), chat("antier", "2026-12-21T14:00:00Z")],
    });
    expect(avisos.map((a) => a.href.split("/").pop())).toEqual(["hablar", "antier", "ayer", "lista", "hoy"]);
  });

  it("las visitas: la de hoy, la de mañana sin confirmar y las que ya pasaron, de la más nueva a la más vieja; la de mañana confirmada no molesta", () => {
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
      seguimientos: [{ ...recordatorio("c1", "2026-12-21"), nombre: "Ana Solís", seguimiento_nota: "Mandarle el plano" }],
    });
    // Lo que tiene hora, luego a quién llamar y confirmar, y al final lo que es solo anotar. Mañana ya es tarde para confirmar la de mañana.
    expect(avisos.map((a) => [a.clave, a.tipo, a.urgencia, a.cuando?.replace(/\s/g, " ")])).toEqual([
      ["visita-tarde", "visita_sin_confirmar", "hoy", "3:00 p. m."],
      ["visita-lista", "visita_hoy", "hoy", "4:30 p. m."],
      ["seguimiento-c1", "seguimiento", "hoy", "atrasado 2 días"],
      ["visita-manana", "visita_manana", "hoy", "10:00 a. m."],
      ["resultado-temprano", "visita_sin_resultado", "hoy", "hoy"],
      ["resultado-pasada", "visita_sin_resultado", "hoy", "ayer"],
    ]);
    // El recordatorio se resuelve en la misma fila: la pantalla sabe de quién es.
    expect(avisos[2]!.recordatorioDe).toEqual({ id: "c1", nombre: "Ana Solís" });
    // Y la visita que ya pasó abre «¿Cómo te fue?» ahí mismo; las que faltan, no.
    expect(avisos.map((a) => a.visitaDe?.id)).toEqual([undefined, undefined, undefined, undefined, "temprano", "pasada"]);
    expect(avisos[5]!.visitaDe).toMatchObject({ cliente: { id: "c1", nombre: "Ana Solís" }, casa: "Casa con jardín", estado: "agendada" });
    // La de mañana se confirma hoy, pero no es una visita de hoy.
    expect(contadoresDe(avisos).agenda).toEqual({ n: 2, dice: "2 visitas hoy" });
  });

  it("las visitas viejas sin anotar no se pierden: una sale sola y varias en una fila que abre justo esas", () => {
    const deEl = (id: string) => ({ id, nombre: `Cliente ${id}`, telefono: "+50688000001", activo: true });
    const vieja = armarAtencion({ ...base, citas: [cita("x", "2026-12-10T15:00:00Z", "confirmada", deEl("c5"))] });
    expect(vieja).toMatchObject([{ tipo: "visita_sin_resultado", urgencia: "pronto", titulo: "¿Cómo te fue con Cliente c5?", cuando: "hace 13 días", visitaDe: { id: "x" } }]);

    const varias = armarAtencion({ ...base, citas: [cita("x", "2026-12-10T15:00:00Z", "confirmada", deEl("c5")), cita("y", "2026-12-01T15:00:00Z", "confirmada", deEl("c6")), cita("z", "2026-12-22T15:00:00Z", "confirmada", deEl("c5"))] });
    expect(varias.map((a) => [a.urgencia, a.titulo, a.cuantos])).toEqual([
      ["hoy", "¿Cómo te fue con Cliente c5?", undefined],
      ["pronto", "2 visitas de antes sin anotar", 2],
    ]);
    const abre = (href: string) => leerPedido(Object.fromEntries(new URL(href, "https://x.test").searchParams), "2026-12-23");
    expect(abre(varias[1]!.href)).toMatchObject({ vista: "lista", ver: "sin_anotar", todo: false });
    // «Todas» mira tres meses atrás: con una más vieja hay que pedirle todo.
    const muyVieja = armarAtencion({ ...base, citas: [cita("x", "2026-12-10T15:00:00Z"), cita("y", "2026-08-01T15:00:00Z")] });
    expect(abre(muyVieja[0]!.href)).toMatchObject({ ver: "sin_anotar", todo: true });
  });

  it("cuenta personas para el menú de Clientes: una vez cada una, y solo las que siguen en juego", () => {
    const beto = { id: "c2", nombre: "Beto", telefono: "+50688000002", activo: true };
    const cerrado = { id: "c3", nombre: "Caro", telefono: "+50688000003", activo: false };
    const avisos = armarAtencion({
      ...base,
      citas: [cita("a", "2026-12-22T15:00:00Z"), cita("b", "2026-12-23T21:00:00Z", "confirmada", beto), cita("c", "2026-12-23T16:30:00Z", "confirmada", { ...beto, id: "c4" }), cita("d", "2026-12-21T15:00:00Z", "confirmada", cerrado), cita("e", "2026-12-24T15:00:00Z", "agendada", { ...beto, id: "c5" })],
      seguimientos: [recordatorio("c1", "2026-12-23"), recordatorio("c3", "2026-12-23", false)],
    });
    // Ana (recordatorio y visita por anotar) y Beto (visita hoy). La que está pasando ahora, la de mañana y quien ya cerró no son «Para hoy».
    expect(contadoresDe(avisos).clientes).toEqual({ n: 2, dice: "2 clientes para hoy" });
  });

  it("con muchos recordatorios, los primeros sueltos y el resto en una fila: la cuenta es la de todos", () => {
    const avisos = armarAtencion({ ...base, seguimientos: Array.from({ length: 34 }, (_, i) => recordatorio(`c${i}`, "2026-12-20")) });
    expect(avisos).toHaveLength(31);
    expect(avisos.at(-1)).toMatchObject({ titulo: "4 recordatorios más", cuantos: 4, href: "/panel/clientes?ver=atencion" });
    expect(cuantosSon(avisos)).toBe(34);
    expect(contadoresDe(avisos)).toMatchObject({ clientes: { n: 34 }, avisos: { n: 34 } });
  });

  it("Inicio y la campana muestran lo mismo: una visita ya confirmada está en la agenda, no es algo por hacer", () => {
    const avisos = armarAtencion({ ...base, citas: [cita("a", "2026-12-23T21:00:00Z", "confirmada"), cita("b", "2026-12-23T22:30:00Z")], duenosNuevos: 2 });
    expect(tareasDe(avisos).map((a) => a.clave)).toEqual(["visita-b", "duenos"]);
    // El número de la campana es lo que no puede esperar a otro día.
    expect(contadoresDe(avisos).avisos).toMatchObject({ n: 1, dice: "1 cosa por hacer hoy" });
    expect(GRUPOS_AVISOS.map((g) => g.nombre)).toEqual(["Te esperan", "Para hoy", "Esta semana"]);
  });

  it("una visita que está pasando ahora todavía no pide resultado", () => {
    const [a] = armarAtencion({ ...base, citas: [cita("ahora", "2026-12-23T16:30:00Z", "confirmada")] });
    expect(a!.tipo).toBe("visita_hoy");
  });

  it("un mensaje que no llegó sale una vez por chat, y no si ese cliente ya está arriba esperando", () => {
    const avisos = armarAtencion({
      ...base,
      sinContestar: [{ conversacionId: "v3", cliente: ana, dijo: null, cuantos: 1, desde: "2026-12-23T14:00:00Z" }],
      fallidos: [
        { conversacionId: "v3", cuando: "2026-12-23T15:00:00Z", cliente: ana, ultimo: null },
        // De tres fotos juntas falló la del medio: la última llegó, y esa sigue sin llegarle.
        { conversacionId: "v1", cuando: "2026-12-23T15:00:00Z", cliente: ana, ultimo: "2026-12-23T15:00:09Z" },
        { conversacionId: "v1", cuando: "2026-12-22T15:00:00Z", cliente: ana, ultimo: "2026-12-23T15:00:09Z" },
        { conversacionId: "v2", cuando: "2026-12-22T15:00:00Z", cliente: null, ultimo: "2026-12-21T15:00:00Z" },
        // A este se le volvió a escribir y le llegó.
        { conversacionId: "v4", cuando: "2026-12-22T15:00:00Z", cliente: ana, ultimo: "2026-12-22T16:00:00Z" },
      ],
    });
    expect(avisos.map((a) => [a.urgencia, a.titulo])).toEqual([
      ["ya", "Ana Solís sigue sin respuesta"],
      ["hoy", "Un mensaje no le llegó a Ana Solís"],
      ["hoy", "Un mensaje no le llegó a un cliente"],
    ]);
    expect(avisos[1]!.cuando).toBe("hoy");
    // «Te esperan» es el mismo número que Chats en el menú.
    expect(contadoresDe(avisos).chats?.n).toBe(avisos.filter((a) => a.urgencia === "ya").length);
  });

  it("la negociación quieta no se repite si ya hay que llamar a ese cliente", () => {
    const oferta = { id: "c1", ...ana, oferta_monto: 480000, oferta_moneda: "USD", ultima_actividad_at: "2026-12-15T17:00:00Z" };
    const sola = armarAtencion({ ...base, ofertas: [oferta] });
    expect(sola[0]).toMatchObject({ tipo: "oferta_quieta", cuando: "8 días" });
    expect(sola[0]!.detalle).toMatch(/^Ofreció .*480/);
    const conLlamada = armarAtencion({ ...base, ofertas: [oferta], seguimientos: [recordatorio("c1", "2026-12-23")] });
    expect(conLlamada.map((a) => a.tipo)).toEqual(["seguimiento"]);
  });

  it("anuncios: vencido o de hoy urge; los demás, esta semana. De los que hay muchos, una sola fila", () => {
    const a = (id: string, tipo: DatosAtencion["anuncios"][number]["tipo"], faltan: number | null = null) => ({ id, tipo, nombre: `Casa ${id}`, faltan });
    const avisos = armarAtencion({ ...base, anuncios: [a("1", "vencido", -2), a("2", "por_vencer", 0), a("3", "por_vencer", 1), a("4", "por_vencer", 3), a("5", "por_publicar"), a("6", "quitar")] });
    expect(avisos.map((x) => [x.titulo, x.detalle, x.urgencia, x.href])).toEqual([
      ["Un anuncio ya venció", "Casa 1", "hoy", "/panel/anuncios/1"],
      ["Un anuncio vence hoy", "Casa 2", "hoy", "/panel/anuncios/2"],
      ["Un anuncio vence mañana", "Casa 3", "pronto", "/panel/anuncios/3"],
      ["Un anuncio vence en 3 días", "Casa 4", "pronto", "/panel/anuncios/4"],
      ["Falta publicar un anuncio", "Casa 5", "pronto", "/panel/anuncios/5/publicar"],
      ["Quita un anuncio: la casa ya no se ofrece", "Casa 6", "pronto", "/panel/anuncios/6"],
    ]);
    const muchos = armarAtencion({ ...base, anuncios: ["1", "2", "3", "4"].map((id) => a(id, "vencido", -5)) });
    expect(muchos).toMatchObject([{ titulo: "4 anuncios ya vencieron", cuantos: 4, urgencia: "hoy", href: "/panel/anuncios" }]);
    expect(contadoresDe(muchos).anuncios).toEqual({ n: 4, dice: "4 anuncios por atender" });
  });

  it("los correos con respuesta lista abren Gmail y las llamadas traen el teléfono", () => {
    const avisos = armarAtencion({
      ...base,
      correos: [
        { id: "g1", remitente: "Marta Quesada", resumen: "Pregunta si la casa acepta mascotas" },
        { id: "g2", remitente: null, resumen: null },
      ],
      seguimientos: [recordatorio("c1", "2026-12-23")],
    });
    expect(avisos.map((a) => [a.titulo, a.detalle, a.telefono])).toEqual([
      ["Llamar a Cliente c1", undefined, "+50688000009"],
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

  it("la casa con su zona, sin repetirla si el título ya la dice", () => {
    expect(lugarDe({ titulo: "Casa con jardín", zona: "Escazú" })).toBe("Casa con jardín · Escazú");
    expect(lugarDe({ titulo: "Casa nueva de dos plantas en Río Oro", zona: "Rio Oro" })).toBe("Casa nueva de dos plantas en Río Oro");
    expect(lugarDe({ titulo: "Casa con jardín", zona: null })).toBe("Casa con jardín");
    expect(lugarDe(null)).toBeUndefined();
  });

  it("días de calendario en palabras", () => {
    expect([0, 1, 5, -1, -3].map(haceDias)).toEqual(["hoy", "ayer", "hace 5 días", "mañana", "en 3 días"]);
    expect(diasEntreFechas("2026-12-31", "2027-01-02")).toBe(2);
  });
});
