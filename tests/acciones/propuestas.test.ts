import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clavePropuesta } from "@/lib/crm/propuestas";
import type { AccionPendiente } from "@/lib/datos/tipos";
import type { Resultado } from "@/lib/panel/resultado";
import { ErrorWhatsApp } from "@/lib/whatsapp/enviar";
import { baseFalsa, type BaseFalsa } from "../base-falsa";
import { AHORA, MIO, OTRO, casa, conChat, corredor, hace, id, msj, propuesta, renglon, tablas, type Tablas } from "../filas-chat";
import { estado, formulario } from "./entorno";

// Mandarle una casa a un cliente, con el repositorio de verdad sobre una base en memoria: la sesión solo ve lo suyo y no escribe, el
// backend lo ve todo. Lo único de mentira es WhatsApp, así que se prueba qué le llega al cliente, en qué orden y qué queda guardado.

const { envios, conBotones, corredorDelEnvio, refrescar } = vi.hoisted(() => ({
  envios: { texto: vi.fn(), imagen: vi.fn(), documento: vi.fn(), interactivo: vi.fn() },
  conBotones: { valor: false },
  corredorDelEnvio: vi.fn(),
  refrescar: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidatePath: refrescar }));
vi.mock("@/lib/panel/sesion", () => import("./mocks/sesion"));
vi.mock("@/lib/supabase/admin", () => import("./mocks/admin"));
vi.mock("@/lib/asistente/dependencias", async () => {
  const { crearRepositorioSupabase } = await import("@/lib/datos/repositorio");
  const { estado } = await import("./entorno");
  return {
    dependenciasPara: (c: unknown) => {
      corredorDelEnvio(c);
      const { interactivo, ...sinBotones } = envios;
      return { repo: crearRepositorioSupabase(estado.admin as never), whatsapp: conBotones.valor ? { ...sinBotones, interactivo } : sinBotones, ahora: () => new Date() };
    },
  };
});

const acciones = await import("@/app/panel/propuestas-acciones");
const { casasParaMandar, propuestasDe } = await import("@/lib/panel/propuestas");

const ENVIO = "6f1c2a8e-3b4d-4e5f-8a9b-0c1d2e3f4a5b";
const OTRO_ENVIO = "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const TEXTO = "Hola Laura, mira esta casa.";
const FOTOS = Array.from({ length: 6 }, (_, i) => ({ url: `https://fotos.ejemplo/${i + 1}.jpg`, orden: i + 1, mejorada_url: "https://fotos.ejemplo/mejorada.jpg" }));
const VISITA: AccionPendiente = { tipo: "crear_cita", inicio: "2026-12-24T16:00:00Z", fin: "2026-12-24T17:00:00Z", propiedad_id: id(5, 1), reemplaza_cita_id: null };

let t: Tablas;
let admin: BaseFalsa;
let caidas: string[];
let orden: string[];
let registro: ReturnType<typeof vi.spyOn>;

const marcas = () => t.alertas.map((a) => String(a.clave)).filter((c) => /^propuesta(_no)?:/.test(c));
const historia = () => t.actividades.filter((a) => a.contacto_id === id(2, 1)).map((a) => a.texto);
const chat = () => t.conversaciones[0]!;
const cliente = () => t.contactos[0]!;
const guardados = () => t.mensajes.filter((m) => m.conversacion_id === id(3, 1) && m.direccion === "saliente" && m.estado_entrega === "enviado").map((m) => `${m.autor}/${m.tipo}: ${m.contenido}`);
const quedanPorAprobar = () => t.mensajes.filter((m) => m.conversacion_id === id(3, 1) && m.estado_borrador === "pendiente").length;
const mal = (error: unknown, extra: object = {}) => ({ ok: false, error, ...extra });

const pedido = (extra: Record<string, string> = {}) => formulario({ contacto: id(2, 1), casa: id(5, 1), texto: TEXTO, envio: ENVIO, ...extra });
const enviar = (extra?: Record<string, string>) => acciones.enviarPropuesta(pedido(extra));

/** Laura busca en Escazú y entró una casa ahí hace dos días. */
const empezar = (mensajes = [msj(30)], x: Parameters<typeof conChat>[3] = {}) => {
  t = tablas();
  t.propiedades.push(casa(1, { titulo: "Casa moderna", codigo: "DP-01", created_at: hace(2 * 24 * 60), fotos: FOTOS }));
  conChat(t, 1, mensajes, { ...x, cliente: { nombre: "Laura Mora", telefono: "+50688000001", busca: { zonas: ["Escazú"] }, ...x.cliente } });
  t.propiedades.push(casa(9, { titulo: "Ajena", corredor_id: OTRO, fotos: FOTOS }));
  conChat(t, 9, [msj(30)], { chat: { corredor_id: OTRO }, cliente: { nombre: "Ajeno" } });
  caidas = [];
  admin = baseFalsa(t, { errorEn: caidas });
  estado.admin = admin.supabase as never;
  estado.sesion = { supabase: baseFalsa(t, { sesion: MIO }).supabase as never, corredor: corredor({ nombre_contacto: "Patricia Vargas" }) as never, usuario: { id: id(1, 7), email: "patricia@ejemplo.com" } };
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AHORA);
  registro = vi.spyOn(console, "error").mockImplementation(() => {});
  conBotones.valor = false;
  orden = [];
  let n = 0;
  for (const [que, f] of Object.entries(envios))
    f.mockReset().mockImplementation(async () => {
      orden.push(que);
      return `wamid-${++n}`;
    });
  empezar();
});
afterEach(() => {
  registro.mockRestore();
  vi.useRealTimers();
});

const nadaCambio = () => {
  expect(orden).toEqual([]);
  expect(marcas()).toEqual([]);
  expect(historia()).toEqual([]);
  expect(refrescar).not.toHaveBeenCalled();
};
/** Las que no son suyas, y las que no existen. */
const AJENOS: [string, Record<string, string>][] = [
  ["un cliente de otro corredor", { contacto: id(2, 9) }],
  ["una casa de otro corredor", { casa: id(5, 9) }],
  ["un código que no es", { contacto: "no-es-un-id" }],
];

describe("Proponerle una casa nueva (Revisar)", () => {
  it("manda hasta 4 fotos originales y después el texto, dice a quién, y deja marca y línea en la Historia", async () => {
    expect(await enviar()).toEqual({ ok: true, aviso: "Enviado a Laura con las fotos." });
    expect(orden).toEqual(["imagen", "imagen", "imagen", "imagen", "texto"]);
    expect(envios.imagen.mock.calls.map((c) => c[2])).toEqual(FOTOS.slice(0, 4).map((f) => f.url));
    expect(envios.texto).toHaveBeenCalledExactlyOnceWith("PNID", "+50688000001", TEXTO);
    expect(marcas()).toEqual([`propuesta:${MIO}:${id(2, 1)}:${id(5, 1)}`]);
    expect(historia()).toEqual(["Le propuse Casa moderna (DP-01)"]);
    expect(guardados()).toHaveLength(5);
    expect(refrescar).toHaveBeenCalledWith("/panel", "layout");
    expect(await propuestasDe(estado.sesion!.supabase as never, estado.admin as never, MIO, new Date())).toEqual([]);
  });

  it("no toca el chat: la asistente lo sigue llevando y lo que estaba por aprobar se queda", async () => {
    empezar([msj(30), propuesta(20)], { chat: { estado: "escalada" } });
    await enviar();
    expect(chat()).toMatchObject({ estado: "escalada", control: "asistente" });
    expect(quedanPorAprobar()).toBe(1);
  });

  it("si el chat estaba archivado, vuelve a la lista", async () => {
    empezar([msj(30)], { chat: { estado: "cerrada" } });
    expect(await enviar()).toMatchObject({ ok: true });
    expect(chat()).toMatchObject({ estado: "abierta", control: "asistente" });
  });

  it("sin fotos o con una sola, el aviso no dice de más", async () => {
    t.propiedades[0]!.fotos = [];
    expect(await enviar()).toMatchObject({ aviso: "Enviado a Laura." });
    empezar();
    t.propiedades[0]!.fotos = FOTOS.slice(0, 1);
    expect(await enviar()).toMatchObject({ aviso: "Enviado a Laura con la foto." });
  });

  it("si las fotos no salen, o salen algunas, el mensaje va igual y se dice", async () => {
    envios.imagen.mockRejectedValue(new Error("no"));
    expect(await enviar()).toMatchObject({ aviso: "Enviado a Laura, pero las fotos no salieron: mándaselas desde el chat." });
    empezar();
    envios.imagen.mockReset().mockResolvedValueOnce("a").mockResolvedValueOnce("b").mockRejectedValue(new Error("no"));
    expect(await enviar()).toMatchObject({ aviso: "Enviado a Laura con 2 de las 4 fotos: las demás no salieron." });
    expect(marcas()).toHaveLength(1);
  });

  it("con las 24 horas vencidas, o si nunca escribió, no manda nada y explica por qué", async () => {
    empezar([msj(25 * 60)]);
    expect(await enviar()).toEqual(mal("Te escribió hace más de un día: WhatsApp no deja escribirle primero desde aquí. Ábrelo en tu WhatsApp."));
    nadaCambio();
    empezar([]);
    expect(await enviar()).toEqual(mal(expect.stringContaining("no te ha escrito por la asistente")));
    nadaCambio();
  });

  it("un doble toque la manda una vez y los dos contestan que salió", async () => {
    const dos = await Promise.all([enviar(), enviar()]);
    expect(dos).toEqual([
      { ok: true, aviso: "Enviado a Laura con las fotos." },
      { ok: true, aviso: "Enviado a Laura." },
    ]);
    expect(envios.texto).toHaveBeenCalledTimes(1);
    expect(historia()).toHaveLength(1);
  });

  it("desde otra pantalla no se la manda dos veces", async () => {
    await enviar();
    expect(await enviar({ envio: OTRO_ENVIO })).toEqual(mal("Ya le propusiste esta casa a Laura."));
    expect(envios.texto).toHaveBeenCalledTimes(1);
  });

  it("si WhatsApp no la acepta, el motivo va junto al texto, no queda nada anotado y al reintentar no se repiten las fotos", async () => {
    envios.texto.mockRejectedValueOnce(new Error("caído"));
    expect(await enviar()).toEqual(mal(expect.stringContaining("no aceptó"), { campo: "texto" }));
    expect(marcas()).toEqual([]);
    expect(historia()).toEqual([]);
    expect(refrescar).not.toHaveBeenCalled();
    expect(await enviar()).toEqual({ ok: true, aviso: "Enviado a Laura. Las fotos ya le habían llegado." });
    expect(envios.imagen).toHaveBeenCalledTimes(4);
    expect(marcas()).toHaveLength(1);
  });

  it("si tampoco salieron las fotos, al reintentar van otra vez", async () => {
    envios.imagen.mockRejectedValueOnce(new Error("caído"));
    envios.texto.mockRejectedValueOnce(new Error("caído"));
    await enviar();
    expect(await enviar()).toEqual({ ok: true, aviso: "Enviado a Laura con las fotos." });
  });

  it("vacío, muy largo o con la casa ya vendida, no manda nada", async () => {
    expect(await enviar({ texto: "  " })).toEqual(mal("El mensaje está vacío.", { campo: "texto" }));
    expect(await enviar({ texto: "a".repeat(4200) })).toEqual(mal(expect.stringContaining("4.200"), { campo: "texto" }));
    t.propiedades[0]!.estado = "vendida";
    expect(await enviar()).toEqual(mal("Casa moderna ya no está entre tus casas activas."));
    nadaCambio();
  });

  it("más de seis por minuto espera, y el mismo formulario sirve después", async () => {
    for (let i = 0; i < 6; i++) t.alertas.push({ clave: `turno_propuesta:${MIO}:${i}`, enviada_at: hace(0) });
    expect(await enviar()).toEqual(mal("Muchos envíos seguidos. Espera un minuto."));
    nadaCambio();
    vi.setSystemTime(new Date(AHORA.getTime() + 61_000));
    expect(await enviar()).toMatchObject({ ok: true });
  });

  it("si salió y la base falla después, no dice que falló: avisa que no la mande otra vez", async () => {
    envios.texto.mockImplementationOnce(async () => {
      caidas.push("actividades", "mensajes");
      return "wamid-x";
    });
    const r = await enviar();
    expect(r).toMatchObject({ ok: true, aviso: expect.stringMatching(/^Enviado a Laura con las fotos\. No lo mandes otra vez/) });
    // La marca se guardó aunque la Historia no: no vuelve a la lista.
    expect(marcas()).toHaveLength(1);
    expect(registro.mock.calls.flat().join(" ")).not.toMatch(/Laura|88000001|mira esta casa/);
  });

  it.each(AJENOS)("con %s no hace nada", async (_, extra) => {
    expect(await enviar(extra)).toEqual(mal("No encontré ese cliente o esa casa."));
    nadaCambio();
    expect(admin.escrituras()).toEqual([]);
  });

  it("sale con el WhatsApp del corredor de la sesión, que en la demo es de mentira", async () => {
    await enviar();
    expect(corredorDelEnvio).toHaveBeenCalledWith(expect.objectContaining({ id: MIO, activo: false }));
  });

  it("las marcas no llevan nombres, teléfonos ni texto", async () => {
    await enviar();
    for (const a of t.alertas) expect(String(a.clave)).not.toMatch(/Laura|88000001|mira/);
  });
});

describe("Los botones de respuesta", () => {
  const botones = () => (envios.interactivo.mock.calls[0]![2] as { botones: { id: string; titulo: string }[] }).botones;
  beforeEach(() => {
    conBotones.valor = true;
  });

  it("las fotos primero y después el texto con los tres botones; en el chat queda el texto limpio", async () => {
    await enviar();
    expect(orden).toEqual(["imagen", "imagen", "imagen", "imagen", "interactivo"]);
    expect(envios.interactivo.mock.calls[0]).toEqual(["PNID", "+50688000001", expect.objectContaining({ tipo: "botones", cuerpo: TEXTO })]);
    expect(botones()).toEqual([
      { id: `prop:${id(5, 1)}:ver`, titulo: "Quiero verla" },
      { id: `prop:${id(5, 1)}:fotos`, titulo: "Más fotos" },
      { id: `prop:${id(5, 1)}:no`, titulo: "No, gracias" },
    ]);
    expect(guardados().at(-1)).toBe(`corredor/texto: ${TEXTO}`);
  });

  it("con más de 1.024 caracteres va el texto normal y después un mensaje corto con los botones", async () => {
    const largo = "Una casa muy bonita. ".repeat(60).trim();
    await enviar({ texto: largo });
    expect(orden).toEqual(["imagen", "imagen", "imagen", "imagen", "texto", "interactivo"]);
    expect(envios.texto.mock.calls[0]![2]).toBe(largo);
    expect(envios.interactivo.mock.calls[0]![2]).toMatchObject({ cuerpo: "¿Qué te parece?" });
  });

  it("si WhatsApp rechaza los botones por algo permanente, va el texto", async () => {
    envios.interactivo.mockRejectedValueOnce(new ErrorWhatsApp(400, 131009));
    expect(await enviar()).toMatchObject({ ok: true, aviso: "Enviado a Laura con las fotos." });
    expect(envios.texto).toHaveBeenCalledExactlyOnceWith("PNID", "+50688000001", TEXTO);
  });

  it("si es algo pasajero no manda el texto de más: se puede reintentar", async () => {
    envios.interactivo.mockRejectedValueOnce(new ErrorWhatsApp(503, undefined));
    expect(await enviar()).toMatchObject({ ok: false, campo: "texto" });
    expect(envios.texto).not.toHaveBeenCalled();
    expect(marcas()).toEqual([]);
    expect(await enviar()).toMatchObject({ ok: true });
  });
});

describe("Mandarle una casa cualquiera desde su chat", () => {
  const mandar = (extra: Record<string, string> = {}) => acciones.enviarCasa(formulario({ conversacion: id(3, 1), casa: id(5, 1), texto: TEXTO, envio: ENVIO, ...extra }));

  it("cuenta como contestarle: sale de la fila, y la asistente sigue en el chat para atender los botones", async () => {
    empezar([msj(30), propuesta(20)]);
    expect(await mandar()).toEqual({ ok: true, aviso: "Enviado a Laura con las fotos." });
    expect(quedanPorAprobar()).toBe(0);
    expect(chat()).toMatchObject({ estado: "abierta", control: "asistente" });
    expect(t.correcciones).toEqual([]);
    expect(historia()).toEqual(["Le propuse Casa moderna (DP-01)"]);
  });

  it("si quería hablar con ella, deja de esperar y le sigue contestando ella", async () => {
    empezar([msj(30)], { chat: { estado: "escalada" } });
    await mandar();
    expect(chat()).toMatchObject({ estado: "abierta", control: "corredor" });
  });

  it("archivado: vuelve a la lista", async () => {
    empezar([msj(30)], { chat: { estado: "cerrada" } });
    await mandar();
    expect(chat()).toMatchObject({ estado: "abierta", control: "asistente" });
  });

  it("también una que ya se le mandó o que no calza con lo que busca", async () => {
    t.alertas.push({ clave: clavePropuesta("enviada", MIO, id(2, 1), id(5, 1)), enviada_at: hace(600) });
    cliente().busca = { zonas: ["Jacó"] };
    expect(await mandar()).toMatchObject({ ok: true });
    expect(marcas()).toHaveLength(1);
  });

  it("desde la ficha basta con el cliente: usa el chat que tiene abierto", async () => {
    t.conversaciones.unshift({ ...chat(), id: id(3, 5), estado: "cerrada" });
    expect(await mandar({ conversacion: "", contacto: id(2, 1) })).toMatchObject({ ok: true });
    expect(guardados()).toHaveLength(5);
  });

  it("si la respuesta por aprobar agendaba una visita, primero pregunta", async () => {
    empezar([msj(30), propuesta(20, { accion: VISITA })]);
    expect(await mandar()).toEqual(
      mal("La respuesta que te dejó Patty agenda su visita a Casa moderna el jueves 24 de diciembre, 10:00 a. m. Si mandas la casa, esa visita no se agenda.", { seguir: "Mandar la casa" }),
    );
    nadaCambio();
    expect(quedanPorAprobar()).toBe(1);
    expect(await mandar({ seguro: "si" })).toMatchObject({ ok: true });
    expect(quedanPorAprobar()).toBe(0);
  });

  it("sin casa, sin chat o con las 24 horas vencidas, dice qué falta", async () => {
    expect(await mandar({ casa: "" })).toEqual(mal("Elige qué casa mandarle."));
    expect(await mandar({ texto: "" })).toEqual(mal("El mensaje está vacío.", { campo: "texto" }));
    empezar([msj(25 * 60)]);
    expect(await mandar()).toEqual(mal(expect.stringContaining("hace más de un día")));
    t.conversaciones.shift();
    expect(await mandar({ conversacion: "", contacto: id(2, 1) })).toEqual(mal(expect.stringContaining("no te ha escrito por la asistente")));
    nadaCambio();
  });

  it("con el chat, el cliente o la casa de otro corredor no hace nada", async () => {
    expect(await mandar({ conversacion: id(3, 9) })).toEqual(mal("No encontré la conversación."));
    expect(await mandar({ conversacion: "", contacto: id(2, 9) })).toEqual(mal("No encontré ese cliente."));
    expect(await mandar({ casa: id(5, 9) })).toEqual(mal("No encontré esa casa."));
    nadaCambio();
    expect(admin.escrituras()).toEqual([]);
  });
});

describe("Lo que ella dice de una propuesta", () => {
  const enLaLista = async () => (await propuestasDe(estado.sesion!.supabase as never, estado.admin as never, MIO, new Date())).length;
  const deshacer = (r: Resultado) => {
    if (!r.ok || !r.deshacer) throw new Error("esa acción no trae cómo deshacerla");
    return acciones.deshacerPropuesta(formulario(r.deshacer));
  };

  it("«Sí, ya se la mandé»: queda anotada y no se le propone otra vez; deshacer lo deja como estaba", async () => {
    t.actividades.push(renglon(48, { texto: "Lo llamé" }));
    cliente().ultima_actividad_at = hace(48 * 60);
    const r = await acciones.propuestaMandada(pedido());
    expect(r).toMatchObject({ ok: true, aviso: "Anotado: Laura ya tiene Casa moderna." });
    expect(historia()).toEqual(["Lo llamé", "Le propuse Casa moderna (DP-01)"]);
    expect(await enLaLista()).toBe(0);
    expect(orden).toEqual([]);

    expect(await deshacer(r)).toEqual({ ok: true, aviso: "Listo: vuelve a la lista." });
    expect(historia()).toEqual(["Lo llamé"]);
    expect(cliente().ultima_actividad_at).toBe(hace(48 * 60));
    expect(await enLaLista()).toBe(1);
  });

  it("dicho dos veces, se anota una y las dos ponen al día la pantalla", async () => {
    await acciones.propuestaMandada(pedido());
    const r = await acciones.propuestaMandada(pedido());
    // Sin «Deshacer»: ese borraría lo que se anotó antes.
    expect(r).toEqual({ ok: true, aviso: "Anotado: Laura ya tiene Casa moderna." });
    expect(historia()).toHaveLength(1);
    expect(await acciones.descartarPropuesta(pedido())).toMatchObject({ deshacer: { marca: "no" } });
    expect(await acciones.descartarPropuesta(pedido())).toEqual({ ok: true, aviso: "Listo: no le propongo Casa moderna a Laura." });
    // La segunda vez es de una pantalla que no se había puesto al día.
    expect(refrescar).toHaveBeenCalledTimes(4);
  });

  it("si la Historia no se guarda, no queda a medias", async () => {
    caidas.push("actividades");
    await expect(acciones.propuestaMandada(pedido())).rejects.toThrow("anotar_propuesta");
    expect(marcas()).toEqual([]);
    caidas.length = 0;
    expect(await acciones.propuestaMandada(pedido())).toMatchObject({ ok: true, deshacer: { marca: "enviada" } });
  });

  it("«No le sirve»: sale de la lista sin decir que se la mandó; deshacer la devuelve", async () => {
    const r = await acciones.descartarPropuesta(pedido());
    expect(r).toMatchObject({ ok: true, aviso: "Listo: no le propongo Casa moderna a Laura." });
    expect(marcas()).toEqual([`propuesta_no:${MIO}:${id(2, 1)}:${id(5, 1)}`]);
    expect(historia()).toEqual([]);
    expect(await enLaLista()).toBe(0);
    expect((await casasParaMandar(estado.sesion!.supabase as never, estado.admin as never, corredor(), id(2, 1), AHORA))[0]!.ya).toBe("no");
    await deshacer(r);
    expect(await enLaLista()).toBe(1);
  });

  it("deshacer solo quita esa marca, y de la Historia nada que no sea esa propuesta", async () => {
    t.actividades.push(renglon(1, { tipo: "mensaje", texto: "Le escribí" }));
    t.alertas.push({ clave: clavePropuesta("no", MIO, id(2, 1), id(5, 1)), enviada_at: hace(60) });
    const pide = (extra: Record<string, string>) => acciones.deshacerPropuesta(formulario({ contacto: id(2, 1), casa: id(5, 1), marca: "enviada", ...extra }));
    await pide({ nota: id(7, 1) });
    expect(historia()).toEqual(["Le escribí"]);
    expect(marcas()).toHaveLength(1);
    expect(await pide({ marca: "otra" })).toEqual(mal("No encontré qué deshacer."));
  });

  it.each(AJENOS)("con %s no hace nada", async (_, extra) => {
    for (const accion of [acciones.propuestaMandada, acciones.descartarPropuesta, acciones.deshacerPropuesta]) expect(await accion(pedido({ marca: "no", ...extra }))).toEqual(mal("No encontré ese cliente o esa casa."));
    nadaCambio();
    expect(admin.escrituras()).toEqual([]);
  });
});
