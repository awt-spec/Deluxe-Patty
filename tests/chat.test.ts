import { describe, expect, it } from "vitest";
import { chatDe, huellasDe, leerChats, mensajesAntes, MENSAJES_POR_TANDA } from "../lib/panel/chat";
import { baseFalsa } from "./base-falsa";
import { AHORA, casa, conChat, corredor, deElla, dePatty, hace, id, MIO, msj, OTRO, propuesta, renglon, tablas, visita, type Tablas } from "./filas-chat";

const leer = async (t: Tablas, n = 1, opciones: Parameters<typeof corredor>[0] = {}) => chatDe(baseFalsa(t, { sesion: MIO }).supabase, corredor(opciones), id(3, n), AHORA);
const textos = (ms: { cuerpo: { tipo: string; texto?: unknown } }[]) => ms.map((m) => m.cuerpo.texto);

describe("los mensajes del chat (F1)", () => {
  /** 230 mensajes, uno por minuto, menos dos que entraron en el mismo instante justo donde se corta la tanda. */
  const largo = () => {
    const t = tablas();
    const lista = Array.from({ length: 230 }, (_, i) => (i % 3 === 0 ? msj : dePatty)(230 - i, { contenido: `m${i + 1}` }));
    lista[179]!.created_at = lista[180]!.created_at;
    conChat(t, 1, lista);
    return t;
  };

  it("con más de 200, se ve lo último que se dijo y en orden, no lo más viejo", async () => {
    const chat = (await leer(largo()))!;
    expect(chat.mensajes).toHaveLength(MENSAJES_POR_TANDA);
    expect(textos(chat.mensajes).at(-1)).toBe("m230");
    expect(textos(chat.mensajes)).toEqual(Array.from({ length: 50 }, (_, i) => `m${181 + i}`));
    expect(chat.hayMas).toBe(true);
  });

  it("«Ver anteriores» llega hasta el primero sin repetir ni saltarse ninguno", async () => {
    const { supabase } = baseFalsa(largo(), { sesion: MIO });
    const chat = (await chatDe(supabase, corredor(), id(3, 1), AHORA))!;
    let vistos = textos(chat.mensajes);
    let antes = chat.antes;
    let vueltas = 0;
    while (antes) {
      const tanda = await mensajesAntes(supabase, MIO, id(3, 1), antes);
      vistos = [...textos(tanda.mensajes), ...vistos];
      expect(tanda.hayMas).toBe(tanda.antes !== null);
      antes = tanda.antes;
      vueltas++;
    }
    expect(vueltas).toBe(4);
    expect(vistos).toEqual(Array.from({ length: 230 }, (_, i) => `m${i + 1}`));
  });

  it("un pedido mal armado no trae nada ni llega a la base", async () => {
    const { supabase, consultas } = baseFalsa(largo(), { sesion: MIO });
    for (const antes of ["", "ayer", `${hace(5)}|x`, `${hace(5)}|${id(4, 1)}),or(id.neq.1`, `2026-12-23T17:00:00Z","x|${id(4, 1)}`]) {
      expect(await mensajesAntes(supabase, MIO, id(3, 1), antes)).toEqual({ mensajes: [], hayMas: false, antes: null });
    }
    expect(consultas).toEqual([]);
  });
});

describe("la respuesta propuesta", () => {
  it("va aparte y no entre los mensajes; las que no salieron se quedan marcadas y sin señal de entrega (F12)", async () => {
    const t = tablas();
    conChat(t, 1, [
      msj(30, { contenido: "¿Tiene piscina?", intencion: "consulta_propiedad" }),
      dePatty(29, { contenido: "No, pero…", estado_borrador: "descartado", estado_entrega: "enviado" }),
      deElla(28, { contenido: "Sí tiene", estado_borrador: "corregido", estado_entrega: "leido", autor: "asistente" }),
      msj(5, { contenido: "¿Y jardín?", intencion: "consulta_propiedad" }),
      propuesta(4, { contenido: "Sí, amplio." }),
    ]);
    const chat = (await leer(t))!;
    expect(textos(chat.mensajes)).toEqual(["¿Tiene piscina?", "No, pero…", "Sí tiene", "¿Y jardín?"]);
    expect(chat.mensajes.map((m) => [m.entrega, m.descartado, m.corregido])).toEqual([
      [null, false, false],
      [null, true, false],
      ["leido", false, true],
      [null, false, false],
    ]);
    expect(chat.propuesta).toMatchObject({ texto: "Sí, amplio.", pasa: null, impedimento: null, entendio: "pregunta por una propiedad", vieja: false, despues: [], anterior: null });
    expect(chat.sinContestar).toEqual({ cuantos: 1, desde: hace(5) });
  });

  it("si el cliente escribió después, sale marcada con lo que dijo", async () => {
    const t = tablas();
    conChat(t, 1, [msj(30), propuesta(20), msj(3, { contenido: "Mejor el viernes" }), msj(2, { contenido: "Y a las 4" })]);
    const { propuesta: p } = (await leer(t))!;
    expect(p!.vieja).toBe(true);
    expect(textos(p!.despues)).toEqual(["Mejor el viernes", "Y a las 4"]);
  });

  it("dice qué va a pasar con la visita, con el nombre de la casa y la hora", async () => {
    const t = tablas();
    t.propiedades.push(casa(1, { titulo: "Villa blanca" }));
    t.citas.push(visita(1, { inicio: "2026-12-28T20:00:00Z", fin: "2026-12-28T21:00:00Z" }));
    conChat(t, 1, [msj(9), propuesta(8, { accion: { tipo: "crear_cita", inicio: "2026-12-24T16:00:00Z", fin: "2026-12-24T17:00:00Z", propiedad_id: id(5, 1), reemplaza_cita_id: id(6, 1) } })]);
    conChat(t, 2, [msj(9), propuesta(8, { accion: { tipo: "cancelar_cita", cita_id: id(6, 1) } })]);
    const [uno, dos] = [(await leer(t, 1))!, (await leer(t, 2))!];
    expect(uno.propuesta!.pasa).toBe("También mueve su visita a Villa blanca del lunes 28 de diciembre, 2:00 p. m. al jueves 24 de diciembre, 10:00 a. m.");
    expect(dos.propuesta!.pasa).toBe("También cancela su visita a Villa blanca del lunes 28 de diciembre, 2:00 p. m.");
    // Al cancelar no hay hora que el mensaje tenga que confirmar.
    expect(uno.propuesta!.visita).toEqual({
      inicio: "2026-12-24T16:00:00Z",
      zona: "America/Costa_Rica",
      siNo: "Así no se mueve su visita: tu mensaje ya no le confirma el jueves 24 de diciembre, 10:00 a. m.",
    });
    expect(dos.propuesta!.visita).toBeNull();
  });

  it("si la hora de la visita ya pasó o se acabó el día de WhatsApp, dice por qué no se puede mandar", async () => {
    const t = tablas();
    conChat(t, 1, [msj(90), propuesta(89, { accion: { tipo: "crear_cita", inicio: hace(10), fin: hace(-50), propiedad_id: null, reemplaza_cita_id: null } })]);
    conChat(t, 2, [msj(60 * 30), propuesta(60 * 30 - 1)]);
    expect((await leer(t, 1))!.propuesta!.impedimento).toContain("ya pasó");
    expect((await leer(t, 2))!.propuesta!.impedimento).toContain("hace más de un día");
  });

  it("si la anterior agendaba una visita y se retiró sola, no se pierde: queda a un toque", async () => {
    const accion = { tipo: "crear_cita" as const, inicio: "2026-12-24T16:00:00Z", fin: "2026-12-24T17:00:00Z", propiedad_id: null, reemplaza_cita_id: null };
    const t = tablas();
    const agendaba = propuesta(10, { contenido: "Le agendo el jueves", accion, estado_borrador: "descartado" });
    conChat(t, 1, [deElla(20), msj(12), agendaba, msj(3, { contenido: "Gracias" }), propuesta(2, { contenido: "Con gusto" })]);
    expect((await leer(t))!.propuesta!.anterior).toEqual({ mensaje: agendaba.id, texto: "Le agendo el jueves", pasa: "También agenda su visita el jueves 24 de diciembre, 10:00 a. m." });
    // Si ella ya le contestó después, esa propuesta quedó atrás.
    const u = tablas();
    conChat(u, 1, [msj(12), { ...agendaba }, deElla(5), msj(3), propuesta(2)]);
    expect((await leer(u))!.propuesta!.anterior).toBeNull();
    // Y si la hora ya pasó, no sirve de nada ofrecerla.
    const v = tablas();
    conChat(v, 1, [msj(12), { ...agendaba, accion: { ...accion, inicio: hace(1) } }, msj(3), propuesta(2)]);
    expect((await leer(v))!.propuesta!.anterior).toBeNull();
  });
});

describe("lo que hay que saber del cliente", () => {
  it("trae su próxima visita, la casa que le interesa, la oferta, el recordatorio y su Historia, en dos consultas como mucho", async () => {
    const t = tablas();
    t.propiedades.push(casa(1, { titulo: "Villa blanca", precio: "480000.00", fotos: [{ url: "https://x/2.jpg", orden: 2 }, { url: "https://x/1.jpg", orden: 1 }] }), casa(2));
    t.citas.push(
      visita(1, { inicio: "2026-12-29T16:00:00Z", fin: "2026-12-29T17:00:00Z", propiedad_id: id(5, 2) }),
      visita(2, { estado: "confirmada" }),
      visita(3, { inicio: hace(600), fin: hace(540) }),
      visita(4, { estado: "cancelada", inicio: "2026-12-23T20:00:00Z", fin: "2026-12-23T21:00:00Z" }),
    );
    t.actividades.push(renglon(2), renglon(1, { tipo: "oferta", texto: "Oferta de $ 460.000,00" }), renglon(3, { contacto_id: id(2, 2) }));
    conChat(t, 1, [msj(9)], {
      cliente: {
        nombre: "Laura Méndez",
        etapa: "negociando",
        notas: "Tiene perro",
        busca: { zonas: ["Escazú"] },
        propiedad_interes_id: id(5, 1),
        oferta_monto: "460000.00",
        oferta_moneda: "USD",
        seguimiento_fecha: "2026-12-24",
        seguimiento_nota: "Llamarla",
      },
    });
    const { supabase, consultas } = baseFalsa(t, { sesion: MIO });
    const chat = (await chatDe(supabase, corredor(), id(3, 1), AHORA))!;
    expect(chat.cliente).toMatchObject({ id: id(2, 1), nombre: "Laura Méndez", etapa: "negociando", notas: "Tiene perro", busca: { zonas: ["Escazú"] } });
    expect(chat.proximaVisita).toMatchObject({ id: id(6, 2), confirmada: true, casa: "Villa blanca", zona: "Escazú" });
    expect(chat.casa).toMatchObject({ titulo: "Villa blanca", precio: 480000, moneda: "USD", foto: "https://x/1.jpg" });
    expect(chat.oferta).toEqual({ monto: 460000, moneda: "USD" });
    expect(chat.recordatorio).toEqual({ fecha: "2026-12-24", nota: "Llamarla" });
    expect(chat.historia.map((h) => h.texto)).toEqual(["Oferta de $ 460.000,00", "Nota 2"]);
    expect(consultas).toHaveLength(1);
  });

  it("quién contesta y hasta cuándo se le puede escribir salen de los datos, no del que lleva el chat (F11)", async () => {
    const t = tablas();
    conChat(t, 1, [msj(60)]);
    conChat(t, 2, [msj(60 * 30)]);
    conChat(t, 3, [msj(60)], { chat: { estado: "escalada" } });
    conChat(t, 4, [], { chat: { estado: "cerrada" } });
    const quien = async (n: number, sola = false) => (await leer(t, n, { respuesta_automatica: sola }))!.quien.valor;
    expect([await quien(1), await quien(1, true), await quien(3, true), await quien(4, true)]).toEqual(["propone", "sola", "hablar", "cerrado"]);
    expect((await leer(t, 1))!.ventana).toMatchObject({ abierta: true, hasta: "2026-12-24T16:00:00.000Z" });
    expect((await leer(t, 2))!.ventana.abierta).toBe(false);
    expect((await leer(t, 4))!.ventana).toMatchObject({ abierta: false, hasta: null });
  });
});

describe("de quién es", () => {
  it("un chat de otro corredor, el de ella misma con Patty o un código inventado no existen", async () => {
    const t = tablas();
    conChat(t, 1, [msj(5)], { chat: { corredor_id: OTRO } });
    conChat(t, 2, [msj(5)], { cliente: { es_corredor: true } });
    expect(await leer(t, 1)).toBeNull();
    expect(await leer(t, 2)).toBeNull();
    expect(await leer(t, 9)).toBeNull();
    const { supabase, consultas } = baseFalsa(t);
    // También sin RLS de por medio: cada consulta lleva su corredor.
    expect(await chatDe(supabase, corredor(), id(3, 1), AHORA)).toBeNull();
    expect((await mensajesAntes(supabase, MIO, id(3, 1), `${hace(0)}|${id(4, 1)}`)).mensajes).toEqual([]);
    expect((await huellasDe(supabase, MIO, id(3, 1))).chat).toBeNull();
    expect(consultas.every((c) => c.filtros.includes(`corredor_id eq ${MIO}`))).toBe(true);
    const antes = consultas.length;
    expect(await chatDe(supabase, corredor(), "../ajustes", AHORA)).toBeNull();
    expect(consultas).toHaveLength(antes);
  });

  it("si la base no contesta, lo dice: no lo hace pasar por un chat vacío", async () => {
    const t = tablas();
    conChat(t, 1, [msj(5)]);
    const { supabase } = baseFalsa(t, { errorEn: ["conversaciones", "mensajes"] });
    await expect(chatDe(supabase, corredor(), id(3, 1), AHORA)).rejects.toMatchObject({ name: "ErrorDatos", codigo: "57014" });
    await expect(mensajesAntes(supabase, MIO, id(3, 1), `${hace(0)}|${id(4, 1)}`)).rejects.toMatchObject({ name: "ErrorDatos", codigo: "57014" });
    await expect(huellasDe(supabase, MIO, id(3, 1))).rejects.toMatchObject({ name: "ErrorDatos", codigo: "57014" });
  });
});

describe("saber si hay algo nuevo sin leer todo", () => {
  it("la marca del chat es la misma que trajo la pantalla, y cambia con lo que se ve", async () => {
    const t = tablas();
    conChat(t, 1, [msj(9), deElla(8), msj(5), propuesta(4)]);
    conChat(t, 2, [msj(50)]);
    const { supabase, consultas } = baseFalsa(t, { sesion: MIO });
    const chat = (await chatDe(supabase, corredor(), id(3, 1), AHORA))!;
    const primera = await huellasDe(supabase, MIO, id(3, 1));
    expect(primera.chat).toBe(chat.huella);
    expect(await huellasDe(supabase, MIO, id(3, 1))).toEqual(primera);
    // Le llegó: solo cambia la del chat.
    t.mensajes[1]!.estado_entrega = "entregado";
    const segunda = await huellasDe(supabase, MIO, id(3, 1));
    expect(segunda.chat).not.toBe(primera.chat);
    expect(segunda.lista).toBe(primera.lista);
    // Escribió otro cliente: solo cambia la de la lista.
    t.mensajes.push({ ...msj(0), corredor_id: MIO, conversacion_id: id(3, 2) });
    const tercera = await huellasDe(supabase, MIO, id(3, 1));
    expect(tercera.chat).toBe(segunda.chat);
    expect(tercera.lista).not.toBe(segunda.lista);
    // Y no se leen textos.
    expect(consultas.slice(1).every((c) => !c.seleccion.includes("contenido"))).toBe(true);
  });

  it("varios a la vez, cada uno con sus mensajes (las tarjetas de Revisar)", async () => {
    const t = tablas();
    conChat(t, 1, Array.from({ length: 30 }, (_, i) => msj(i + 1)));
    conChat(t, 2, [msj(500), msj(400)]);
    const chats = await leerChats(baseFalsa(t, { sesion: MIO }).supabase, corredor(), [id(3, 1), id(3, 2)], { mensajes: 6, ahora: AHORA });
    expect(chats.map((c) => [c.mensajes.length, c.hayMas])).toEqual([[6, true], [2, false]]);
  });
});
