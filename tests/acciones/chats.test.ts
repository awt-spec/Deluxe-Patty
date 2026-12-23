import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AccionPendiente } from "@/lib/datos/tipos";
import type { Resultado } from "@/lib/panel/resultado";
import { baseFalsa, type BaseFalsa } from "../base-falsa";
import { AHORA, MIO, OTRO, casa, conChat, corredor, deElla, hace, id, msj, propuesta, renglon, tablas, visita, type Tablas } from "../filas-chat";
import { estado, formulario } from "./entorno";

// Las acciones de un chat con el repositorio de verdad sobre una base en memoria: la sesión solo ve lo suyo y no escribe, el backend
// lo ve todo. Lo único de mentira es WhatsApp, así que se prueba lo que queda guardado, no a quién se llamó.

const { envios, refrescar } = vi.hoisted(() => ({
  envios: { texto: vi.fn(), imagen: vi.fn(), documento: vi.fn(), audio: vi.fn() },
  refrescar: vi.fn(),
}));
vi.mock("next/navigation", () => import("./mocks/navegacion"));
vi.mock("next/cache", () => ({ revalidatePath: refrescar }));
vi.mock("@/lib/panel/sesion", () => import("./mocks/sesion"));
vi.mock("@/lib/supabase/admin", () => import("./mocks/admin"));
vi.mock("@/lib/asistente/dependencias", async () => {
  const { crearRepositorioSupabase } = await import("@/lib/datos/repositorio");
  const { estado } = await import("./entorno");
  return { dependenciasPara: () => ({ repo: crearRepositorioSupabase(estado.admin as never), whatsapp: envios, ahora: () => new Date() }) };
});

const chats = await import("@/app/panel/conversaciones/acciones");
const adjuntos = await import("@/app/panel/conversaciones/[id]/adjuntos-acciones");
const { pendientesDe } = await import("@/lib/panel/pendientes");
const { bandejaDe } = await import("@/lib/panel/bandeja");
const { crearRepositorioSupabase } = await import("@/lib/datos/repositorio");
const { chatDe } = await import("@/lib/panel/chat");

const VISITA: AccionPendiente = { tipo: "crear_cita", inicio: "2026-12-24T16:00:00Z", fin: "2026-12-24T17:00:00Z", propiedad_id: id(5, 1), reemplaza_cita_id: null };
const ENVIO = "6f1c2a8e-3b4d-4e5f-8a9b-0c1d2e3f4a5b";
const LAURA = { cliente: { nombre: "Laura Mora", telefono: "+50688000001" } };

let t: Tablas;
let admin: BaseFalsa;
let caidas: string[];

const chat = (n: number) => t.conversaciones.find((c) => c.id === id(3, n))!;
const mensaje = (clave: unknown) => t.mensajes.find((m) => m.id === clave)!;
const pendientes = (n: number) => t.mensajes.filter((m) => m.conversacion_id === id(3, n) && m.estado_borrador === "pendiente").map((m) => m.contenido);
const salientes = (n: number) => t.mensajes.filter((m) => m.conversacion_id === id(3, n) && m.direccion === "saliente" && m.estado_entrega === "enviado").map((m) => m.contenido);
const enCola = async () => (await pendientesDe(estado.sesion!.supabase as never, MIO, AHORA)).map((p) => p.contacto.nombre);
const deshacer = async (r: Resultado, con = chats.deshacerChat) => {
  if (!r.ok || !r.deshacer) throw new Error("esa acción no trae cómo deshacerla");
  return con(formulario(r.deshacer));
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AHORA);
  let n = 0;
  for (const f of Object.values(envios)) f.mockReset().mockImplementation(async () => `wamid-${++n}`);
  t = tablas();
  t.propiedades.push(casa(1, { titulo: "Casa moderna" }));
  // El chat de otro corredor: ninguna acción lo puede tocar.
  conChat(t, 9, [msj(30), propuesta(20, { contenido: "Ajena" })], { chat: { corredor_id: OTRO, estado: "escalada" }, cliente: { nombre: "Ajeno" } });
  caidas = [];
  admin = baseFalsa(t, { errorEn: caidas });
  estado.admin = admin.supabase as never;
  estado.sesion = { supabase: baseFalsa(t, { sesion: MIO }).supabase as never, corredor: corredor() as never, usuario: { id: id(1, 7), email: "patricia@ejemplo.com" } };
});
afterEach(() => vi.useRealTimers());

const soloLoMio = () => {
  expect(mensaje(t.mensajes.find((m) => m.contenido === "Ajena")!.id)).toMatchObject({ estado_borrador: "pendiente" });
  expect(chat(9)).toMatchObject({ estado: "escalada", control: "asistente" });
  expect(admin.escrituras()).toEqual([]);
  expect(Object.values(envios).every((f) => f.mock.calls.length === 0)).toBe(true);
  expect(refrescar).not.toHaveBeenCalled();
};

describe("Escribirle desde el chat", () => {
  const escribir = (n: number, extra: Record<string, string> = {}) => chats.escribir(formulario({ conversacion: id(3, n), texto: "Paso a las 3", envio: ENVIO, ...extra }));

  it("sale, dice a quién y el chat queda en sus manos", async () => {
    conChat(t, 1, [msj(30)], LAURA);
    expect(await escribir(1)).toEqual({ ok: true, aviso: "Enviado a Laura." });
    expect(envios.texto).toHaveBeenCalledExactlyOnceWith("PNID", "+50688000001", "Paso a las 3");
    expect(chat(1)).toMatchObject({ control: "corredor", estado: "abierta" });
    expect(refrescar).toHaveBeenCalledWith("/panel", "layout");
  });

  it("si WhatsApp no lo acepta, el motivo va junto a la caja, no se recarga nada y el mismo formulario vuelve a intentar", async () => {
    conChat(t, 1, [msj(30), propuesta(20)], LAURA);
    envios.texto.mockRejectedValueOnce(new Error("caído"));
    expect(await escribir(1)).toEqual({ ok: false, error: "WhatsApp no aceptó el mensaje. Inténtalo de nuevo.", campo: "texto" });
    expect(refrescar).not.toHaveBeenCalled();
    // Lo que estaba por aprobar sigue ahí: no se le ha contestado.
    expect(pendientes(1)).toHaveLength(1);
    expect(await escribir(1)).toMatchObject({ ok: true });
    expect(salientes(1)).toEqual(["Paso a las 3"]);
  });

  it("vacío o más largo que lo que admite WhatsApp: el motivo en la caja, y no pregunta por la visita antes de tiempo", async () => {
    conChat(t, 1, [msj(30), propuesta(20, { accion: VISITA })], LAURA);
    expect(await escribir(1, { texto: "   " })).toEqual({ ok: false, error: "El mensaje está vacío.", campo: "texto" });
    expect(await escribir(1, { texto: "a".repeat(4200) })).toMatchObject({ ok: false, campo: "texto", error: expect.stringContaining("4.200") });
    expect(envios.texto).not.toHaveBeenCalled();
  });

  it("contestarle a quien quería hablar con ella lo saca de la fila", async () => {
    conChat(t, 1, [msj(30)], { ...LAURA, chat: { estado: "escalada" } });
    expect(await enCola()).toEqual(["Laura Mora"]);
    await escribir(1);
    expect(chat(1)).toMatchObject({ estado: "abierta", control: "corredor" });
    expect(await enCola()).toEqual([]);
  });

  it("la respuesta que esperaba aprobación ya no hace falta: se retira y no cuenta como corrección", async () => {
    conChat(t, 1, [msj(30), propuesta(20, { contenido: "La de Patty" })], LAURA);
    await escribir(1);
    expect(pendientes(1)).toEqual([]);
    expect(t.mensajes.find((m) => m.contenido === "La de Patty")).toMatchObject({ estado_borrador: "descartado" });
    expect(t.correcciones).toEqual([]);
  });

  it("si esa respuesta agendaba una visita, primero pregunta; al decir que sí, sale lo suyo y la visita no se agenda", async () => {
    conChat(t, 1, [msj(30), propuesta(20, { accion: VISITA })], LAURA);
    const duda = await escribir(1);
    expect(duda).toEqual({
      ok: false,
      error: "La respuesta que te dejó Patty agenda su visita a Casa moderna el jueves 24 de diciembre, 10:00 a. m. Si mandas lo tuyo, esa visita no se agenda.",
      seguir: "Mandar lo mío",
    });
    expect(envios.texto).not.toHaveBeenCalled();
    // El botón manda el mismo formulario, con el mismo código de envío.
    expect(await escribir(1, { seguro: "si" })).toEqual({ ok: true, aviso: "Enviado a Laura." });
    expect(pendientes(1)).toEqual([]);
    expect(t.citas).toEqual([]);
  });

  it("si la hora de esa visita ya pasó, no hay nada que preguntar", async () => {
    conChat(t, 1, [msj(30), propuesta(20, { accion: { ...VISITA, inicio: hace(10), fin: hace(-50) } })], LAURA);
    expect(await escribir(1)).toMatchObject({ ok: true });
    expect(pendientes(1)).toEqual([]);
  });

  it("un doble toque manda un solo mensaje y los dos dicen que salió", async () => {
    conChat(t, 1, [msj(30)], LAURA);
    const r = await Promise.all([escribir(1), escribir(1)]);
    expect(r).toEqual([{ ok: true, aviso: "Enviado a Laura." }, { ok: true, aviso: "Enviado a Laura." }]);
    expect(envios.texto).toHaveBeenCalledTimes(1);
  });

  it("si salió pero la base falla al anotarlo, no dice que no salió: lo mandaría dos veces", async () => {
    conChat(t, 1, [msj(30)], { ...LAURA, chat: { estado: "escalada" } });
    const consola = vi.spyOn(console, "error").mockImplementation(() => {});
    envios.texto.mockImplementationOnce(async () => (caidas.push("mensajes", "conversaciones"), "wamid-x"));
    const r = await escribir(1);
    expect(r).toMatchObject({ ok: true, aviso: expect.stringMatching(/^Enviado a Laura\. No lo mandes otra vez: salió/) });
    caidas.length = 0;
    expect(await escribir(1)).toMatchObject({ ok: true });
    expect(envios.texto).toHaveBeenCalledTimes(1);
    // Al registro, el tipo de falla: ni el texto ni el teléfono.
    expect(JSON.stringify(consola.mock.calls)).not.toMatch(/Paso a las 3|88000001|Laura/);
    consola.mockRestore();
  });

  it("si la base no contesta antes de mandar, no salió nada y el mismo formulario puede volver a intentar", async () => {
    conChat(t, 1, [msj(30)], LAURA);
    caidas.push("conversaciones");
    await expect(escribir(1)).rejects.toThrow();
    caidas.length = 0;
    expect(await escribir(1)).toEqual({ ok: true, aviso: "Enviado a Laura." });
    expect(envios.texto).toHaveBeenCalledTimes(1);
  });

  it("pasadas las 24 horas no sale y dice por qué", async () => {
    conChat(t, 1, [msj(60 * 25)], LAURA);
    expect(await escribir(1)).toMatchObject({ ok: false, campo: "texto", error: expect.stringContaining("24 horas") });
  });

  it("en el chat de otro corredor no hace nada", async () => {
    expect(await escribir(9)).toEqual({ ok: false, error: "No encontré la conversación." });
    soloLoMio();
  });
});

describe("Mandar la respuesta que propone la asistente", () => {
  const conPropuesta = (x: Parameters<typeof propuesta>[1] = {}, chatX = {}) => {
    const p = propuesta(20, { contenido: "Sí, sigue disponible.", ...x });
    conChat(t, 1, [msj(30), p], { ...LAURA, chat: chatX });
    return p.id as string;
  };
  const aprobar = (mensaje: string, extra: Record<string, string> = {}) => chats.aprobar(formulario({ mensaje, texto: "Sí, sigue disponible.", ...extra }));

  it("sale y dice a quién", async () => {
    const p = conPropuesta();
    expect(await aprobar(p)).toEqual({ ok: true, aviso: "Enviado a Laura." });
    expect(mensaje(p)).toMatchObject({ estado_borrador: "aprobado", estado_entrega: "enviado" });
    // Un segundo toque responde como hecho.
    expect(await aprobar(p)).toEqual({ ok: true, aviso: "Enviado a Laura." });
    expect(envios.texto).toHaveBeenCalledTimes(1);
  });

  it("dice también lo que pasó con la visita", async () => {
    const p = conPropuesta({ accion: VISITA });
    expect(await aprobar(p)).toEqual({ ok: true, aviso: "Enviado a Laura. Quedó agendada su visita a Casa moderna el jueves 24 de diciembre, 10:00 a. m." });
    expect(t.citas).toHaveLength(1);
  });

  it("si escribió después de esa respuesta, pregunta con lo que dijo; al decir que sí, sale", async () => {
    const p = conPropuesta();
    t.mensajes.push({ ...msj(5, { contenido: "¿Y aceptan mascotas?" }), corredor_id: MIO, conversacion_id: id(3, 1) });
    expect(await aprobar(p)).toEqual({ ok: false, error: "Laura escribió después de esta respuesta: «¿Y aceptan mascotas?»", seguir: "Mandarla igual" });
    expect(envios.texto).not.toHaveBeenCalled();
    expect(await aprobar(p, { seguro: "si" })).toEqual({ ok: true, aviso: "Enviado a Laura." });
  });

  it("si mientras la corregía la asistente dejó otra, no se pierde lo suyo: pregunta y puede mandar la suya", async () => {
    const vieja = conPropuesta({ estado_borrador: "descartado" });
    t.mensajes.push(
      { ...msj(10, { contenido: "¿Aceptan mascotas?" }), corredor_id: MIO, conversacion_id: id(3, 1) },
      { ...propuesta(9, { contenido: "Sí aceptan mascotas." }), corredor_id: MIO, conversacion_id: id(3, 1) },
    );
    expect(await aprobar(vieja, { texto: "Sí, y puede llevar a su perro." })).toEqual({
      ok: false,
      error: "Laura volvió a escribir y Patty dejó otra respuesta: «Sí aceptan mascotas.»",
      seguir: "Mandar esta igual",
    });
    expect(await aprobar(vieja, { texto: "Sí, y puede llevar a su perro.", seguro: "si" })).toEqual({ ok: true, aviso: "Enviado a Laura." });
    expect(salientes(1)).toEqual(["Sí, y puede llevar a su perro."]);
    // Una sola respuesta por cliente: la otra ya no queda esperando.
    expect(pendientes(1)).toEqual([]);
  });

  it("si WhatsApp no la acepta, vuelve a quedar por mandar, el motivo va junto al texto y no se recarga nada", async () => {
    const p = conPropuesta();
    envios.texto.mockRejectedValueOnce(new Error("caído"));
    expect(await aprobar(p, { texto: "Sí, con gusto." })).toMatchObject({ ok: false, campo: "texto", error: expect.stringContaining("WhatsApp no aceptó") });
    expect(mensaje(p)).toMatchObject({ estado_borrador: "pendiente", contenido: "Sí, sigue disponible." });
    expect(refrescar).not.toHaveBeenCalled();
    expect(await aprobar(p, { texto: "Sí, con gusto." })).toMatchObject({ ok: true });
    expect(salientes(1)).toEqual(["Sí, con gusto."]);
  });

  it("si la visita quedó agendada y el mensaje no salió, lo dice y no la agenda dos veces", async () => {
    const p = conPropuesta({ accion: VISITA });
    envios.texto.mockRejectedValue(new Error("caído"));
    expect(await aprobar(p)).toMatchObject({ ok: false, campo: "texto", error: expect.stringMatching(/La visita quedó agendada, pero WhatsApp no aceptó/) });
    expect(await aprobar(p)).toMatchObject({ ok: false });
    envios.texto.mockResolvedValue("wamid-ya");
    expect(await aprobar(p)).toEqual({ ok: true, aviso: "Enviado a Laura." });
    expect(t.citas).toHaveLength(1);
  });

  describe("si al corregirla ya no le confirma esa hora", () => {
    const CONFIRMA = "Listo, quedó agendada su visita para ver Casa moderna el jueves 24 de diciembre, 10:00 a. m. Patricia le estará esperando.";
    const OTRA = "Ese día no puedo, Laura. ¿Le sirve el viernes a las 3?";
    const DUDA = "Tu mensaje ya no le confirma la visita a Casa moderna el jueves 24 de diciembre, 10:00 a. m. Si lo mandas así, no se agenda; para agendarla, déjale esa hora.";
    const conVisita = () => conPropuesta({ contenido: CONFIRMA, accion: VISITA });

    it("pregunta antes de mandar; con el sí sale, la visita no se agenda y lo dice", async () => {
      const p = conVisita();
      expect(await aprobar(p, { texto: OTRA })).toEqual({ ok: false, error: DUDA, seguir: "Mandar sin agendarla" });
      expect(envios.texto).not.toHaveBeenCalled();
      const aviso = "Enviado a Laura. Ojo: la visita a Casa moderna del jueves 24 de diciembre, 10:00 a. m. no quedó agendada.";
      expect(await aprobar(p, { texto: OTRA, seguro: "si" })).toEqual({ ok: true, aviso });
      expect(salientes(1)).toEqual([OTRA]);
      expect(t.citas).toEqual([]);
      // Ni en el chat ni en las cuentas queda como si la hubiera agendado.
      expect(mensaje(p)).toMatchObject({ estado_borrador: "corregido", accion: null });
      expect(t.contactos.find((c) => c.id === id(2, 1))).not.toMatchObject({ etapa: "visita" });
    });

    it("si la corrige y se la sigue confirmando, no pregunta y la agenda", async () => {
      const p = conVisita();
      expect(await aprobar(p, { texto: "Perfecto, Laura: nos vemos el jueves a las 10." })).toMatchObject({ ok: true, aviso: expect.stringContaining("Quedó agendada su visita") });
      expect(t.citas).toHaveLength(1);
    });

    it("si WhatsApp no la acepta, la respuesta vuelve con su visita", async () => {
      const p = conVisita();
      envios.texto.mockRejectedValueOnce(new Error("caído"));
      expect(await aprobar(p, { texto: OTRA, seguro: "si" })).toMatchObject({ ok: false, campo: "texto" });
      expect(mensaje(p)).toMatchObject({ estado_borrador: "pendiente", contenido: CONFIRMA, accion: VISITA });
      expect(await aprobar(p, { texto: CONFIRMA })).toMatchObject({ ok: true });
      expect(t.citas).toHaveLength(1);
    });

    it("si además escribió después, dice las dos cosas de una vez", async () => {
      const p = conVisita();
      t.mensajes.push({ ...msj(5, { contenido: "Mejor no, ese día no puedo" }), corredor_id: MIO, conversacion_id: id(3, 1) });
      const dijo = "Laura escribió después de esta respuesta: «Mejor no, ese día no puedo»";
      expect(await aprobar(p, { texto: CONFIRMA })).toEqual({ ok: false, error: dijo, seguir: "Mandarla igual" });
      expect(await aprobar(p, { texto: OTRA })).toEqual({ ok: false, error: `${dijo} ${DUDA}`, seguir: "Mandar sin agendarla" });
      expect(await aprobar(p, { texto: OTRA, seguro: "si" })).toMatchObject({ ok: true });
      expect(t.citas).toEqual([]);
    });

    it("la que movía una visita la deja a la hora que estaba", async () => {
      t.citas.push(visita(1, { contacto_id: id(2, 1), propiedad_id: id(5, 1) }));
      const antes = structuredClone(t.citas);
      const p = conPropuesta({ contenido: "Listo, su visita queda para el sábado 26 de diciembre, 10:00 a. m.", accion: { ...VISITA, inicio: "2026-12-26T16:00:00Z", fin: "2026-12-26T17:00:00Z", reemplaza_cita_id: id(6, 1) } });
      expect(await aprobar(p, { texto: "Ese día no puedo, Laura. ¿El domingo?" })).toEqual({
        ok: false,
        error: "Tu mensaje ya no le confirma el cambio de su visita a Casa moderna al sábado 26 de diciembre, 10:00 a. m. Si lo mandas así, no se mueve; para moverla, déjale esa hora.",
        seguir: "Mandar sin moverla",
      });
      expect(await aprobar(p, { texto: "Ese día no puedo, Laura. ¿El domingo?", seguro: "si" })).toMatchObject({ aviso: expect.stringContaining("su visita no se movió al sábado") });
      expect(t.citas).toEqual(antes);
    });
  });

  it("si no se pudo guardar la visita, no manda nada y sigue por mandar", async () => {
    const p = conPropuesta({ accion: VISITA });
    const consola = vi.spyOn(console, "error").mockImplementation(() => {});
    caidas.push("citas");
    expect(await aprobar(p)).toMatchObject({ ok: false, campo: "texto", error: expect.stringContaining("no mandé nada") });
    expect(envios.texto).not.toHaveBeenCalled();
    expect(mensaje(p)).toMatchObject({ estado_borrador: "pendiente" });
    consola.mockRestore();
  });

  it("si salió y la base falla al anotarlo, dice que salió y no lo da por fallido", async () => {
    const p = conPropuesta();
    const consola = vi.spyOn(console, "error").mockImplementation(() => {});
    envios.texto.mockImplementationOnce(async () => (caidas.push("mensajes"), "wamid-x"));
    expect(await aprobar(p)).toMatchObject({ ok: true, aviso: expect.stringMatching(/^Enviado a Laura\./) });
    caidas.length = 0;
    expect(await aprobar(p)).toMatchObject({ ok: true });
    expect(envios.texto).toHaveBeenCalledTimes(1);
    consola.mockRestore();
  });

  it("la corrección muy larga no se pierde: el motivo va junto al texto", async () => {
    const p = conPropuesta();
    expect(await aprobar(p, { texto: "a".repeat(4200) })).toMatchObject({ ok: false, campo: "texto" });
    expect(mensaje(p)).toMatchObject({ estado_borrador: "pendiente" });
  });

  it("a quien quiere hablar con ella, la respuesta de cortesía no la da por atendida", async () => {
    const p = conPropuesta({}, { estado: "escalada" });
    expect(await aprobar(p)).toEqual({ ok: true, aviso: "Enviado a Laura. Sigue esperando hablar contigo." });
    expect(chat(1)).toMatchObject({ estado: "escalada" });
  });

  it("las que quedaron de antes en el mismo chat se retiran con ella", async () => {
    const p = conPropuesta();
    t.mensajes.push({ ...propuesta(25, { contenido: "De antes" }), corredor_id: MIO, conversacion_id: id(3, 1) });
    await aprobar(p);
    expect(pendientes(1)).toEqual([]);
  });

  it("la de otro corredor no hace nada", async () => {
    expect(await aprobar(t.mensajes.find((m) => m.contenido === "Ajena")!.id as string)).toEqual({ ok: false, error: "No encontré el mensaje." });
    soloLoMio();
  });
});

it("a doña Cecilia no le dice «Doña», y al empezar la frase va con mayúscula", async () => {
  const p = propuesta(20);
  conChat(t, 1, [msj(30), p, msj(10, { contenido: "¿Y aceptan mascotas?" })], { cliente: { nombre: "Doña Cecilia Mora" } });
  const dice = async (r: Promise<Resultado>) => ((x) => (x.ok ? x.aviso : x.error))(await r);
  const deEse = () => formulario({ mensaje: p.id as string });
  expect(await dice(chats.aprobar(deEse()))).toBe("Doña Cecilia escribió después de esta respuesta: «¿Y aceptan mascotas?»");
  expect(await dice(chats.archivar(formulario({ conversacion: id(3, 1) })))).toBe("Doña Cecilia espera respuesta: la que te dejó Patty no se ha mandado.");
  expect(await dice(chats.descartar(deEse()))).toBe("No se envió. Doña Cecilia sigue sin respuesta.");
  expect(await dice(chats.escribir(formulario({ conversacion: id(3, 1), texto: "Sí, aceptan", envio: ENVIO })))).toBe("Enviado a doña Cecilia.");
});

describe("No mandarla", () => {
  const conPropuesta = (x: Parameters<typeof propuesta>[1] = {}, chatX = {}) => {
    const p = propuesta(20, { contenido: "La de Patty", ...x });
    conChat(t, 1, [msj(30), p], { ...LAURA, chat: chatX });
    return p.id as string;
  };
  const descartar = (mensaje: string) => chats.descartar(formulario({ mensaje }));

  it("avisa que el cliente sigue sin respuesta y se puede deshacer", async () => {
    const p = conPropuesta();
    const r = await descartar(p);
    expect(r).toMatchObject({ ok: true, aviso: "No se envió. Laura sigue sin respuesta." });
    expect(mensaje(p)).toMatchObject({ estado_borrador: "descartado" });
    expect(await deshacer(r)).toEqual({ ok: true, aviso: "Listo: la respuesta para Laura vuelve a estar por mandar." });
    expect(mensaje(p)).toMatchObject({ estado_borrador: "pendiente" });
  });

  it("si tocaba una visita, dice que no quedó", async () => {
    expect(await descartar(conPropuesta({ accion: VISITA }))).toMatchObject({
      aviso: "No se envió. Laura sigue sin respuesta. Ojo: la visita a Casa moderna del jueves 24 de diciembre, 10:00 a. m. no quedó agendada.",
    });
  });

  it("a quien quiere hablar con ella, lo recuerda", async () => {
    expect(await descartar(conPropuesta({}, { estado: "escalada" }))).toMatchObject({ aviso: "No se envió. Laura sigue esperando hablar contigo." });
  });

  it("si ya hay otra respuesta, deshacer no trae la de antes", async () => {
    const p = conPropuesta();
    const r = await descartar(p);
    t.mensajes.push({ ...propuesta(1, { contenido: "Nueva" }), corredor_id: MIO, conversacion_id: id(3, 1) });
    expect(await deshacer(r)).toEqual({ ok: false, error: "Ya hay otra respuesta lista para Laura: esa es la que vale." });
    expect(pendientes(1)).toEqual(["Nueva"]);
  });

  it("la de otro corredor no se descarta ni se trae de vuelta", async () => {
    const ajena = t.mensajes.find((m) => m.contenido === "Ajena")!.id as string;
    expect(await descartar(ajena)).toEqual({ ok: false, error: "No encontré el mensaje." });
    expect(await chats.deshacerChat(formulario({ conversacion: id(3, 9), mensaje: ajena, control: "corredor" }))).toEqual({ ok: false, error: "No encontré la conversación." });
    soloLoMio();
  });

  it("con el chat propio y el mensaje de otro corredor, tampoco", async () => {
    conChat(t, 1, [msj(30)], LAURA);
    const ajena = t.mensajes.find((m) => m.contenido === "Ajena")!;
    ajena.estado_borrador = "descartado";
    expect(await chats.deshacerChat(formulario({ conversacion: id(3, 1), mensaje: ajena.id as string }))).toMatchObject({ ok: false });
    expect(ajena.estado_borrador).toBe("descartado");
    expect(admin.escrituras()).toEqual([]);
  });
});

describe("Usar la respuesta de antes, que agendaba la visita", () => {
  it("vuelve a ser la que vale y la nueva se retira; al deshacer, al revés", async () => {
    const conVisita = propuesta(20, { contenido: "Queda agendada", accion: VISITA, estado_borrador: "descartado", wa_message_id: "retirada:una" });
    conChat(t, 1, [msj(30), conVisita, msj(10, { contenido: "Gracias" }), propuesta(9, { contenido: "Con gusto" })], LAURA);
    const antes = (await chatDe(estado.sesion!.supabase as never, corredor(), id(3, 1), AHORA))!.propuesta!.anterior!;
    const r = await chats.usarAnterior(formulario({ mensaje: antes.mensaje }));
    expect(r).toMatchObject({ ok: true, aviso: "Esta es ahora la respuesta para Laura." });
    expect(pendientes(1)).toEqual(["Queda agendada"]);
    // Ya no es una que se quitó sola: si ahora no la manda, es porque ella no quiso.
    expect(t.mensajes.find((m) => m.id === antes.mensaje)).toMatchObject({ wa_message_id: null });
    expect(await deshacer(r, chats.usarAnterior)).toMatchObject({ ok: true });
    expect(pendientes(1)).toEqual(["Con gusto"]);
  });

  it("no revive lo que ya salió, ni una visita cuya hora pasó, ni lo de otro corredor", async () => {
    const enviada = propuesta(20, { estado_borrador: "aprobado", estado_entrega: "enviado" });
    const pasada = propuesta(15, { estado_borrador: "descartado", accion: { ...VISITA, inicio: hace(5), fin: hace(-55) } });
    conChat(t, 1, [msj(30), enviada, pasada], LAURA);
    for (const m of [enviada, pasada]) expect(await chats.usarAnterior(formulario({ mensaje: m.id as string }))).toMatchObject({ ok: false });
    expect(await chats.usarAnterior(formulario({ mensaje: t.mensajes.find((m) => m.contenido === "Ajena")!.id as string }))).toEqual({ ok: false, error: "No encontré el mensaje." });
    expect(admin.escrituras()).toEqual([]);
  });
});

describe("Quién le contesta", () => {
  it("contestar ella, y deshacerlo", async () => {
    conChat(t, 1, [msj(30), propuesta(20)], LAURA);
    const r = await chats.tomar(formulario({ conversacion: id(3, 1) }));
    expect(r).toMatchObject({ ok: true, aviso: "Ahora le contestas tú a Laura. Patty no se mete en este chat." });
    expect(chat(1)).toMatchObject({ control: "corredor" });
    // La respuesta que ya estaba lista no se pierde.
    expect(pendientes(1)).toHaveLength(1);
    expect(await deshacer(r)).toMatchObject({ ok: true });
    expect(chat(1)).toMatchObject({ control: "asistente" });
  });

  it("que siga la asistente, y deshacerlo: quien quería hablar con ella vuelve a la fila", async () => {
    conChat(t, 1, [msj(30)], { ...LAURA, chat: { estado: "escalada", control: "corredor" } });
    const r = await chats.devolver(formulario({ conversacion: id(3, 1) }));
    // Lo que ya había escrito no lo contesta: la asistente actúa cuando entra un mensaje.
    expect(r).toMatchObject({ ok: true, aviso: "Patty vuelve a encargarse de Laura: cuando escriba, te propone qué decirle. Lo último que te escribió sigue sin respuesta." });
    expect(chat(1)).toMatchObject({ control: "asistente", estado: "abierta" });
    expect(await enCola()).toEqual([]);
    await deshacer(r);
    expect(chat(1)).toMatchObject({ control: "corredor", estado: "escalada" });
  });

  it("si la asistente contesta sola, el aviso no dice que propone", async () => {
    estado.sesion!.corredor = corredor({ respuesta_automatica: true, nombre_asistente: "Sofi" }) as never;
    conChat(t, 1, [msj(30), deElla(20)], { ...LAURA, chat: { control: "corredor" } });
    expect(await chats.devolver(formulario({ conversacion: id(3, 1) }))).toMatchObject({ aviso: "Sofi vuelve a encargarse de Laura: le contesta sola cuando escriba." });
  });

  it("un chat archivado no se reabre por aquí", async () => {
    conChat(t, 1, [msj(30)], { ...LAURA, chat: { estado: "cerrada" } });
    for (const accion of [chats.tomar, chats.devolver]) expect(await accion(formulario({ conversacion: id(3, 1) }))).toMatchObject({ ok: false, error: expect.stringContaining("archivado") });
    expect(chat(1)).toMatchObject({ estado: "cerrada" });
  });

  it("en el chat de otro corredor no hace nada", async () => {
    for (const accion of [chats.tomar, chats.devolver]) expect(await accion(formulario({ conversacion: id(3, 9) }))).toEqual({ ok: false, error: "No encontré la conversación." });
    soloLoMio();
  });
});

describe("Ya lo atendí", () => {
  const atendido = (extra: Record<string, string> = {}) => chats.atendido(formulario({ conversacion: id(3, 1), sigue: "yo", ...extra }));

  it("deja de esperar, lo sigue ella y queda anotado", async () => {
    conChat(t, 1, [msj(30), propuesta(29, { contenido: "Le aviso a Patricia" })], { ...LAURA, chat: { estado: "escalada" } });
    expect(await atendido({ nota: "Va a hablar con el banco" })).toMatchObject({ ok: true, aviso: "Listo: Laura ya no espera. Le sigues contestando tú." });
    expect(chat(1)).toMatchObject({ estado: "abierta", control: "corredor" });
    expect(t.actividades).toMatchObject([{ contacto_id: id(2, 1), tipo: "otro", autor: "corredor", texto: "Ya lo atendí: Va a hablar con el banco" }]);
    expect(await enCola()).toEqual([]);
    expect((await chatDe(estado.sesion!.supabase as never, corredor(), id(3, 1), AHORA))!.sinContestar).toBeNull();
  });

  it("puede seguir la asistente", async () => {
    conChat(t, 1, [msj(30)], { ...LAURA, chat: { estado: "escalada", control: "corredor" } });
    expect(await atendido({ sigue: "patty" })).toMatchObject({ ok: true, aviso: "Listo: Laura ya no espera. Cuando vuelva a escribir, Patty te propone qué decirle." });
    expect(chat(1)).toMatchObject({ estado: "abierta", control: "asistente" });
    expect(t.actividades).toMatchObject([{ texto: "Ya lo atendí" }]);
  });

  it("sin decir quién sigue, o con una nota muy larga, no hace nada", async () => {
    conChat(t, 1, [msj(30)], { ...LAURA, chat: { estado: "escalada" } });
    expect(await atendido({ sigue: "" })).toMatchObject({ ok: false, campo: "sigue" });
    expect(await atendido({ nota: "a".repeat(600) })).toMatchObject({ ok: false, campo: "nota" });
    expect(admin.escrituras()).toEqual([]);
  });

  it("si había una visita por agendar, pregunta antes", async () => {
    conChat(t, 1, [msj(30), propuesta(20, { accion: VISITA })], LAURA);
    expect(await atendido()).toMatchObject({ ok: false, seguir: "Ya lo atendí igual", error: expect.stringContaining("Si ya lo atendiste, esa visita no se agenda.") });
    expect(admin.escrituras()).toEqual([]);
    expect(await atendido({ seguro: "si" })).toMatchObject({ ok: true });
    expect(pendientes(1)).toEqual([]);
  });

  it("al deshacer vuelve todo: la espera, quién contestaba, la respuesta propuesta y la Historia", async () => {
    conChat(t, 1, [msj(30), propuesta(20, { contenido: "La de Patty" })], { cliente: { ...LAURA.cliente, ultima_actividad_at: hace(5000) }, chat: { estado: "escalada" } });
    t.actividades.push(renglon(1));
    const antes = structuredClone({ chat: chat(1), mensajes: t.mensajes, actividades: t.actividades, clientes: t.contactos });
    const r = await atendido({ nota: "Quedó en llamar" });
    expect(t.actividades).toHaveLength(2);
    expect(await deshacer(r)).toMatchObject({ ok: true });
    expect({ ...chat(1), updated_at: null }).toEqual({ ...antes.chat, updated_at: null });
    expect(t.mensajes).toEqual(antes.mensajes);
    expect(t.actividades).toEqual(antes.actividades);
    expect(t.contactos).toEqual(antes.clientes);
  });

  it("deshacer no borra otra cosa de la Historia", async () => {
    conChat(t, 1, [msj(30)], LAURA);
    t.actividades.push(renglon(1), renglon(2, { tipo: "otro", corredor_id: OTRO, contacto_id: id(2, 9) }));
    for (const nota of [id(7, 1), id(7, 2)]) await chats.deshacerChat(formulario({ conversacion: id(3, 1), nota }));
    expect(t.actividades).toHaveLength(2);
  });

  it("en el chat de otro corredor no hace nada", async () => {
    expect(await chats.atendido(formulario({ conversacion: id(3, 9), sigue: "yo", nota: "x" }))).toEqual({ ok: false, error: "No encontré la conversación." });
    soloLoMio();
  });
});

describe("Archivar un chat", () => {
  const archivar = (extra: Record<string, string> = {}) => chats.archivar(formulario({ conversacion: id(3, 1), ...extra }));
  const enLaLista = async () => (await bandejaDe(estado.sesion!.supabase as never, MIO)).map((c) => c.contacto.nombre);

  it("sale de la lista, y si vuelve a escribir regresa el mismo chat (no otro) y lo atiende la asistente", async () => {
    conChat(t, 1, [msj(30), deElla(20)], { ...LAURA, chat: { control: "corredor" } });
    expect(await archivar()).toMatchObject({ ok: true, aviso: "Archivado. Si Laura vuelve a escribir, el chat vuelve a la lista." });
    expect(await enLaLista()).toEqual([]);
    const activa = await crearRepositorioSupabase(admin.supabase as never).conversacionActiva(MIO, id(2, 1));
    expect(activa).toMatchObject({ id: id(3, 1), estado: "abierta", control: "asistente" });
    expect(t.conversaciones.filter((c) => c.contacto_id === id(2, 1))).toHaveLength(1);
    expect(await enLaLista()).toEqual(["Laura Mora"]);
  });

  it("quien nunca ha escrito, o tiene archivado el chat de otro cliente, empieza uno nuevo", async () => {
    conChat(t, 1, [msj(30)], { ...LAURA, chat: { estado: "cerrada" } });
    t.contactos.push({ id: id(2, 2), corredor_id: MIO, nombre: "Nuevo", telefono: "+50688000002", es_corredor: false });
    const activa = await crearRepositorioSupabase(admin.supabase as never).conversacionActiva(MIO, id(2, 2));
    expect(activa).toMatchObject({ contacto_id: id(2, 2), estado: "abierta", control: "asistente" });
    expect(chat(1)).toMatchObject({ estado: "cerrada" });
  });

  it.each([
    ["quiere hablar con ella", { estado: "escalada" }, [msj(30)], "Laura quiere hablar contigo y sigue esperando."],
    ["tiene una respuesta por mandar", {}, [msj(30), propuesta(20)], "Laura espera respuesta: la que te dejó Patty no se ha mandado."],
    [
      "la respuesta por mandar agenda una visita",
      {},
      [msj(30), propuesta(20, { accion: VISITA })],
      "La respuesta que te dejó Patty agenda su visita a Casa moderna el jueves 24 de diciembre, 10:00 a. m. Si lo archivas, esa visita no se agenda.",
    ],
    ["lo último que escribió está sin contestar", { control: "corredor" }, [deElla(40), msj(30)], "Laura espera respuesta: lo último que escribió está sin contestar."],
  ])("si %s, pregunta antes y no cambia nada", async (_que, chatX, mensajes, error) => {
    conChat(t, 1, mensajes, { ...LAURA, chat: chatX });
    expect(await archivar()).toEqual({ ok: false, error, seguir: "Archivar igual" });
    expect(admin.escrituras()).toEqual([]);
    expect(refrescar).not.toHaveBeenCalled();
    expect(await archivar({ seguro: "si" })).toMatchObject({ ok: true });
    expect(chat(1)).toMatchObject({ estado: "cerrada" });
    // Lo que estaba por mandar no puede salir de un chat archivado.
    expect(pendientes(1)).toEqual([]);
  });

  it("al deshacer queda como estaba, con su respuesta por mandar", async () => {
    conChat(t, 1, [msj(30), propuesta(20, { contenido: "La de Patty" })], { ...LAURA, chat: { estado: "escalada", control: "corredor" } });
    const r = await archivar({ seguro: "si" });
    expect(await deshacer(r)).toEqual({ ok: true, aviso: "Listo: Laura vuelve a la lista de chats." });
    expect(chat(1)).toMatchObject({ estado: "escalada", control: "corredor" });
    expect(pendientes(1)).toEqual(["La de Patty"]);
  });

  it("archivarlo dos veces dice que ya estaba; sacarlo del archivo es deshacerChat con estado=abierta", async () => {
    conChat(t, 1, [msj(30), deElla(20)], { ...LAURA, chat: { estado: "cerrada" } });
    expect(await archivar()).toEqual({ ok: true, aviso: "El chat con Laura ya estaba archivado." });
    expect(await chats.deshacerChat(formulario({ conversacion: id(3, 1), estado: "abierta" }))).toEqual({ ok: true, aviso: "Listo: Laura vuelve a la lista de chats." });
    expect(chat(1)).toMatchObject({ estado: "abierta" });
  });

  it("si ya tiene otro chat abierto (se unieron dos clientes), lo dice y no rompe nada", async () => {
    conChat(t, 1, [msj(3000)], { ...LAURA, chat: { estado: "cerrada" } });
    t.conversaciones.push({ ...chat(1), id: id(3, 2), estado: "abierta" });
    expect(await chats.deshacerChat(formulario({ conversacion: id(3, 1), estado: "abierta" }))).toEqual({ ok: false, error: "Laura ya tiene otro chat abierto." });
    expect(chat(1)).toMatchObject({ estado: "cerrada" });
  });

  it("escribirle en un chat archivado lo devuelve a la lista", async () => {
    conChat(t, 1, [msj(30)], { ...LAURA, chat: { estado: "cerrada" } });
    expect(await chats.escribir(formulario({ conversacion: id(3, 1), texto: "Hola", envio: ENVIO }))).toEqual({ ok: true, aviso: "Enviado a Laura." });
    expect(chat(1)).toMatchObject({ estado: "abierta", control: "corredor" });
  });

  it("en el chat de otro corredor no hace nada", async () => {
    for (const accion of [chats.archivar, chats.deshacerChat]) {
      expect(await accion(formulario({ conversacion: id(3, 9), seguro: "si", estado: "cerrada" }))).toEqual({ ok: false, error: "No encontré la conversación." });
    }
    soloLoMio();
  });
});

describe("Escribirle desde su WhatsApp", () => {
  const yo = (extra: Record<string, string> = {}) => chats.yoLeEscribo(formulario({ conversacion: id(3, 1), ...extra }));

  it("con solo el chat: trae el enlace con el texto que ya estaba, retira la respuesta y el chat queda en sus manos", async () => {
    conChat(t, 1, [msj(30), propuesta(20, { contenido: "Hola, Laura: sí hay." })], { ...LAURA, chat: { estado: "escalada" } });
    const r = await yo();
    expect(r).toMatchObject({ ok: true, aviso: "Le escribes tú a Laura desde tu WhatsApp. Patty no se mete en este chat.", whatsapp: "https://wa.me/50688000001?text=Hola%2C%20Laura%3A%20s%C3%AD%20hay." });
    expect(pendientes(1)).toEqual([]);
    expect(chat(1)).toMatchObject({ control: "corredor", estado: "abierta" });
    expect(await enCola()).toEqual([]);
    expect(await deshacer(r)).toMatchObject({ ok: true });
    expect(pendientes(1)).toEqual(["Hola, Laura: sí hay."]);
    expect(chat(1)).toMatchObject({ control: "asistente", estado: "escalada" });
  });

  it("lleva lo que ella había corregido, y sin nada escrito abre el chat vacío", async () => {
    conChat(t, 1, [msj(30)], LAURA);
    expect(await yo({ texto: "¿A las 3?" })).toMatchObject({ whatsapp: "https://wa.me/50688000001?text=%C2%BFA%20las%203%3F" });
    expect(await yo()).toMatchObject({ whatsapp: "https://wa.me/50688000001" });
  });

  it("si la respuesta agendaba una visita, dice que no quedó (aquí no se puede preguntar antes: WhatsApp ya se abrió)", async () => {
    conChat(t, 1, [msj(30), propuesta(20, { accion: VISITA })], LAURA);
    expect(await yo()).toMatchObject({ aviso: expect.stringContaining("Ojo: la visita a Casa moderna del jueves 24 de diciembre, 10:00 a. m. no quedó agendada.") });
  });

  it("en el chat de otro corredor no hace nada", async () => {
    expect(await chats.yoLeEscribo(formulario({ conversacion: id(3, 9) }))).toEqual({ ok: false, error: "No encontré la conversación." });
    soloLoMio();
  });
});

describe("Fotos, PDF y notas de voz también son contestar", () => {
  const FOTO = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
  const mandarFoto = () => adjuntos.enviarAdjuntos({ conversacion: id(3, 1), caminos: [`${MIO}/chats/${id(3, 1)}/${FOTO}.jpg`], texto: "", envio: ENVIO });
  const mandarNota = () => {
    const f = formulario({ conversacion: id(3, 1), segundos: "3", envio: ENVIO });
    const datos = new Uint8Array(200);
    datos.set(new TextEncoder().encode("OggS"), 0);
    datos.set(new TextEncoder().encode("OpusHead"), 28);
    f.set("audio", new File([datos], "n.ogg", { type: "audio/ogg" }));
    return adjuntos.enviarNotaDeVoz(f);
  };
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://portal.supabase.co");
    estado.sesion!.corredor = corredor({ activo: true }) as never;
  });
  afterEach(() => vi.unstubAllEnvs());

  it.each([
    ["una foto", mandarFoto],
    ["una nota de voz", mandarNota],
  ])("%s saca al cliente de la fila y retira la respuesta propuesta", async (_que, mandar) => {
    conChat(t, 1, [msj(30), propuesta(20)], { ...LAURA, chat: { estado: "escalada" } });
    expect(await mandar()).toMatchObject({ ok: true });
    expect(chat(1)).toMatchObject({ estado: "abierta", control: "corredor" });
    expect(pendientes(1)).toEqual([]);
    expect(await enCola()).toEqual([]);
  });

  it.each([
    ["una foto", mandarFoto],
    ["una nota de voz", mandarNota],
  ])("%s no se lleva por delante una visita por agendar: esa respuesta sigue ahí", async (_que, mandar) => {
    conChat(t, 1, [msj(30), propuesta(20, { accion: VISITA })], LAURA);
    expect(await mandar()).toMatchObject({ ok: true });
    expect(pendientes(1)).toHaveLength(1);
  });

  it("si no salió, no cambia nada", async () => {
    conChat(t, 1, [msj(30), deElla(25), msj(22), propuesta(20)], { ...LAURA, chat: { estado: "escalada" } });
    envios.imagen.mockRejectedValue(new Error("caído"));
    expect(await mandarFoto()).toMatchObject({ ok: false });
    expect(chat(1)).toMatchObject({ estado: "escalada" });
    expect(pendientes(1)).toHaveLength(1);
  });
});

it("lo que ya pasó con una visita se dice con su casa y su hora: moverla, cancelarla y confirmarla", async () => {
  t.citas.push(visita(1, { contacto_id: id(2, 1) }));
  const casos: [AccionPendiente, string][] = [
    [{ ...VISITA, inicio: "2026-12-26T16:00:00Z", fin: "2026-12-26T17:00:00Z", reemplaza_cita_id: id(6, 1) } as AccionPendiente, "Su visita a Casa moderna pasó al sábado 26 de diciembre, 10:00 a. m."],
    [{ tipo: "confirmar_asistencia", cita_id: id(6, 1) }, "Quedó confirmada su visita a Casa moderna del jueves 24 de diciembre, 10:00 a. m."],
    [{ tipo: "cancelar_cita", cita_id: id(6, 1) }, "Quedó cancelada su visita a Casa moderna del jueves 24 de diciembre, 10:00 a. m."],
  ];
  const copia = structuredClone(t.citas);
  for (const [i, [accion, dice]] of casos.entries()) {
    t.citas.splice(0, t.citas.length, ...structuredClone(copia));
    const p = propuesta(20, { accion });
    conChat(t, i + 1, [msj(30), p], LAURA);
    expect(await chats.aprobar(formulario({ mensaje: p.id as string, texto: "Listo" }))).toEqual({ ok: true, aviso: `Enviado a Laura. ${dice}` });
  }
});
