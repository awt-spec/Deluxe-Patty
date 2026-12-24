import { describe, expect, it } from "vitest";
import { bandejaDe, buscarChats, sinContestarPorChat } from "../lib/panel/bandeja";
import { pasaFiltro } from "../lib/panel/bandeja-reglas";
import { carteraDe } from "../lib/panel/cartera";
import { chatDe } from "../lib/panel/chat";
import { baseFalsa } from "./base-falsa";
import { AHORA, casa, conChat, corredor, deElla, dePatty, hace, id, MIO, msj, OTRO, propuesta, renglon, tablas, type Tablas } from "./filas-chat";

const DIA = 24 * 60;
const FOTO = "https://proyecto.supabase.co/storage/v1/object/public/fotos/c/chats/x/1.jpg";
const lista = (t: Tablas, o: Parameters<typeof bandejaDe>[2] = {}) => bandejaDe(baseFalsa(t, { sesion: MIO }).supabase, MIO, { ahora: AHORA, ...o });

describe("la lista de chats", () => {
  it("cada chat trae su último mensaje aunque uno tenga mucho movimiento (F6)", async () => {
    const t = tablas();
    conChat(t, 1, Array.from({ length: 1200 }, (_, i) => (i % 2 ? deElla : msj)(i + 1)));
    conChat(t, 2, [msj(5 * DIA, { contenido: "¿Sigue disponible?" })]);
    const chats = await lista(t);
    expect(chats.map((c) => [c.id, c.vista, c.cuando])).toEqual([
      [id(3, 1), "Mensaje de hace 1", hace(1)],
      [id(3, 2), "¿Sigue disponible?", hace(5 * DIA)],
    ]);
  });

  it("va primero el del último mensaje de verdad: escribirle también lo sube, y una respuesta sin mandar no (F7)", async () => {
    const t = tablas();
    conChat(t, 1, [msj(300), deElla(2, { contenido: "Le confirmo" })]);
    conChat(t, 2, [msj(10)]);
    conChat(t, 3, [msj(400), propuesta(1)]);
    expect((await lista(t)).map((c) => c.id)).toEqual([id(3, 1), id(3, 2), id(3, 3)]);
    // Los pocos del Inicio son los mismos de arriba de la lista, no los que alguien tocó por último.
    expect((await lista(t, { limite: 1 })).map((c) => c.id)).toEqual([id(3, 1)]);
  });

  it("dice cuántos mensajes del cliente siguen sin contestar y desde cuándo", async () => {
    const t = tablas();
    conChat(t, 1, [deElla(90), msj(60), msj(40), msj(8)]);
    conChat(t, 2, [msj(60), deElla(50)]);
    // Lo que no le llegó no cuenta como respuesta, y un recordatorio automático tampoco.
    conChat(t, 3, [msj(60), deElla(50, { estado_entrega: "fallido" })]);
    conChat(t, 4, [msj(60), deElla(50, { tipo: "plantilla", autor: "sistema" })]);
    const por = new Map((await lista(t)).map((c) => [c.id, c]));
    expect(por.get(id(3, 1))).toMatchObject({ estado: "sin_contestar", sinContestar: { cuantos: 3, desde: hace(60) } });
    expect(por.get(id(3, 2))).toMatchObject({ estado: "asistente", sinContestar: null });
    expect(por.get(id(3, 3))).toMatchObject({ estado: "sin_contestar", sinContestar: { cuantos: 1, desde: hace(60) }, silencio: null });
    expect(por.get(id(3, 4))).toMatchObject({ estado: "sin_contestar", sinContestar: { cuantos: 1, desde: hace(60) } });
  });

  it("si anotó que lo llamó, ya no está sin contestar", async () => {
    const t = tablas();
    conChat(t, 1, [msj(60)], { chat: { control: "corredor" } });
    conChat(t, 2, [msj(60)]);
    t.actividades.push(renglon(1, { tipo: "llamada", texto: "Lo llamé", created_at: hace(20) }), renglon(2, { tipo: "nota", contacto_id: id(2, 2), created_at: hace(20) }));
    const por = new Map((await lista(t)).map((c) => [c.id, c]));
    expect(por.get(id(3, 1))).toMatchObject({ estado: "tuyo", sinContestar: null });
    // Una nota suelta no es haberle contestado.
    expect(por.get(id(3, 2))).toMatchObject({ estado: "sin_contestar", sinContestar: { cuantos: 1 } });
  });

  it("quien solo se despidió no espera, y la lista, «Te esperan», la campana, el chat y Clientes dicen lo mismo", async () => {
    const t = tablas();
    const casos: [string, string, boolean][] = [
      ["Quedó agendada su visita.", "Gracias Patricia 🙏", false],
      ["Le mando el plano mañana.", "Listo, nos vemos", false],
      ["¿Le sirve el jueves a las 10?", "Perfecto", true],
      ["Quedó agendada su visita.", "Gracias, ¿llevo algo?", true],
    ];
    casos.forEach(([leDije, dijo], i) => conChat(t, i + 1, [msj(90, { contenido: "Hola" }), deElla(60, { contenido: leDije }), msj(30, { contenido: dijo })]));
    const { supabase } = baseFalsa(t, { sesion: MIO });
    const chats = await bandejaDe(supabase, MIO, { ahora: AHORA });
    const campana = await sinContestarPorChat(supabase, MIO, casos.map((_, i) => id(3, i + 1)));
    const { clientes } = await carteraDe(supabase, corredor(), AHORA);
    for (const [i, [, , espera]] of casos.entries()) {
      const enLista = chats.find((c) => c.id === id(3, i + 1))!;
      const abierto = (await chatDe(supabase, corredor({ nombre: "Patricia Vargas" }), id(3, i + 1), AHORA))!;
      const cuenta = espera ? { cuantos: 1, desde: hace(30) } : null;
      expect(enLista).toMatchObject({ sinContestar: cuenta, estado: espera ? "sin_contestar" : "asistente" });
      expect(pasaFiltro(enLista, "esperan")).toBe(espera);
      expect(campana.get(id(3, i + 1)) ?? null).toEqual(cuenta);
      expect(abierto.sinContestar).toEqual(cuenta);
      expect(clientes.find((c) => c.id === id(2, i + 1))!.paso?.tipo === "contestar").toBe(espera);
    }
  });

  it("si pidió hablar con ella, eso es lo que se ve, aunque Patty haya dejado una respuesta", async () => {
    const t = tablas();
    conChat(t, 1, [msj(9), propuesta(8)], { chat: { estado: "escalada" } });
    conChat(t, 2, [msj(9), propuesta(8)]);
    expect((await lista(t)).map((c) => c.estado).sort()).toEqual(["hablar", "respuesta"]);
  });

  it("los archivos se leen con su nombre, no con su dirección (F15), y trae la casa que le interesa", async () => {
    const t = tablas();
    t.propiedades.push(casa(1, { titulo: "Villa blanca", codigo: "DP-01" }));
    conChat(t, 1, [msj(9), deElla(8, { tipo: "imagen", contenido: `${FOTO}\nLa cocina` })], { cliente: { propiedad_interes_id: id(5, 1) } });
    expect(await lista(t)).toMatchObject([{ vista: "Foto: La cocina", casa: { titulo: "Villa blanca", codigo: "DP-01" } }]);
  });

  it("los archivados solo si se piden; el chat de ella con Patty y los de otro corredor, nunca", async () => {
    const t = tablas();
    conChat(t, 1, [msj(9)], { chat: { estado: "cerrada" } });
    conChat(t, 2, [msj(8)], { cliente: { es_corredor: true } });
    conChat(t, 3, [msj(7)], { chat: { corredor_id: OTRO } });
    expect(await lista(t)).toEqual([]);
    expect((await lista(t, { cerrados: true })).map((c) => [c.id, c.estado, c.sinContestar])).toEqual([[id(3, 1), "cerrado", null]]);
    const { supabase, consultas } = baseFalsa(t);
    expect(await bandejaDe(supabase, MIO, { cerrados: true, ahora: AHORA })).toHaveLength(1);
    expect(consultas.every((c) => c.filtros.includes(`corredor_id eq ${MIO}`))).toBe(true);
  });

  it("si hay más chats de los que caben, quien espera sale igual, por viejo que sea", async () => {
    const t = tablas();
    const viejo = 3 * DIA;
    for (const n of [1, 2, 3]) conChat(t, n, [msj(n * 60), deElla(n * 60 - 5)]);
    conChat(t, 4, [msj(viejo)]);
    conChat(t, 5, [msj(viejo), propuesta(viejo - 1)]);
    conChat(t, 6, [msj(viejo), dePatty(viejo - 1)], { chat: { estado: "escalada" } });
    conChat(t, 7, [msj(viejo), deElla(viejo - 1)]);
    conChat(t, 8, [msj(viejo), propuesta(viejo - 1)], { chat: { corredor_id: OTRO, estado: "escalada" } });
    const { supabase, consultas } = baseFalsa(t);
    const chats = await bandejaDe(supabase, MIO, { limite: 2, cerrados: true, ahora: AHORA, conLosQueEsperan: true });
    expect(chats.slice(0, 2).map((c) => c.id)).toEqual([id(3, 1), id(3, 2)]);
    expect(Object.fromEntries(chats.slice(2).map((c) => [c.id, c.estado]))).toEqual({ [id(3, 4)]: "sin_contestar", [id(3, 5)]: "respuesta", [id(3, 6)]: "hablar" });
    expect(consultas.every((c) => c.filtros.includes(`corredor_id eq ${MIO}`))).toBe(true);
    // Inicio pide unos pocos, y esos son los que recibe. Si caben todos, no se lee nada de más.
    expect(await lista(t, { limite: 2 })).toHaveLength(2);
    const lecturas = async (conLosQueEsperan: boolean) => {
      const base = baseFalsa(t, { sesion: MIO });
      expect(await bandejaDe(base.supabase, MIO, { ahora: AHORA, conLosQueEsperan })).toHaveLength(7);
      return base.consultas.length;
    };
    expect(await lecturas(true)).toBe(await lecturas(false));
  });

  it("si la base no contesta, lo dice", async () => {
    const t = tablas();
    conChat(t, 1, [msj(9)]);
    for (const errorEn of [["conversaciones"], ["mensajes"]]) {
      await expect(bandejaDe(baseFalsa(t, { errorEn }).supabase, MIO, { ahora: AHORA })).rejects.toMatchObject({ name: "ErrorDatos", codigo: "57014" });
    }
  });
});

describe("buscar en los chats", () => {
  const datos = () => {
    const t = tablas();
    t.propiedades.push(casa(1, { titulo: "Villa blanca con piscina", codigo: "DP-7788" }));
    conChat(t, 1, [msj(300, { contenido: "Hola, ¿la casa de Lindora\ntiene jardín para el perro?" }), dePatty(299, { contenido: "Sí, un *jardín* amplio" }), msj(20, { contenido: "Gracias" })], { cliente: { nombre: "Laura Méndez" } });
    conChat(t, 2, [msj(50, { contenido: "Busco algo en Escazú" })], { cliente: { nombre: null, telefono: "+50688123456", propiedad_interes_id: id(5, 1) } });
    conChat(t, 3, [msj(5 * DIA, { contenido: "Me interesa por el jardin" })], { cliente: { nombre: "Jardinería Solís" }, chat: { estado: "cerrada" } });
    conChat(t, 4, [msj(5, { contenido: "Un jardín de otro corredor" })], { cliente: { nombre: "Laura Ajena" }, chat: { corredor_id: OTRO } });
    conChat(t, 5, [msj(5, { contenido: "Patty, ¿qué jardín?" })], { cliente: { nombre: "Laura Corredora", es_corredor: true } });
    return t;
  };
  const buscar = async (q: string, limite?: number) => buscarChats(baseFalsa(datos(), { sesion: MIO }).supabase, MIO, q, { ahora: AHORA, limite });
  const hallados = async (q: string) => (await buscar(q)).chats.map((c) => [c.id, c.encontrado.en]);

  it("por nombre, sin tildes ni mayúsculas y en cualquier orden", async () => {
    expect(await hallados("mendez laura")).toEqual([[id(3, 1), "nombre"]]);
    expect(await hallados("SOLÍS")).toEqual([[id(3, 3), "nombre"]]);
    expect(await hallados("mendoza")).toEqual([]);
  });

  it("por teléfono, con y sin formato", async () => {
    for (const q of ["88123456", "8812-3456", "+506 8812 3456", "3456"]) expect(await hallados(q), q).toEqual([[id(3, 2), "telefono"]]);
  });

  it("por la casa que le interesa: su nombre o su código", async () => {
    const { chats } = await buscar("villa piscina");
    expect(chats).toMatchObject([{ id: id(3, 2), encontrado: { en: "casa", trozo: { antes: "Villa blanca con ", igual: "piscina", despues: "" } } }]);
    expect(await hallados("dp-7788")).toEqual([[id(3, 2), "casa"]]);
  });

  it("por lo que se dijo, con el trozo encontrado y cuándo fue; primero por nombre y luego lo más reciente", async () => {
    const { chats, hayMas } = await buscar("jardín");
    expect(chats.map((c) => [c.id, c.encontrado.en, c.estado])).toEqual([[id(3, 3), "nombre", "cerrado"], [id(3, 1), "mensaje", "asistente"]]);
    expect(chats[1]!.encontrado).toEqual({ en: "mensaje", trozo: { antes: "Sí, un ", igual: "jardín", despues: " amplio" }, cuando: hace(299), mensaje: expect.any(String) });
    // Y el chat trae lo mismo que en la lista: su último mensaje, no el encontrado.
    expect(chats[1]!.vista).toBe("Gracias");
    expect(hayMas).toBe(false);
    expect((await buscar("jardín para el")).chats[0]!.encontrado.trozo).toEqual({ antes: "Hola, ¿la casa de Lindora tiene ", igual: "jardín para el", despues: " perro?" });
    // Las palabras sueltas también, aunque no vayan seguidas.
    expect(await hallados("perro lindora")).toEqual([[id(3, 1), "mensaje"]]);
  });

  it("desde 2 letras el nombre y desde 3 los mensajes; los signos son signos y no comodines", async () => {
    expect(await buscar("l")).toEqual({ chats: [], hayMas: false });
    expect(await buscar("  ")).toEqual({ chats: [], hayMas: false });
    // "me" también está en "Me interesa…", pero con 2 letras los mensajes no se miran.
    expect(await hallados("me")).toEqual([[id(3, 1), "nombre"]]);
    for (const q of ["%%%", "...", ".*", "l.ura", "[a-z]+", "a,b)(", 'x"y\\']) expect(await hallados(q), q).toEqual([]);
  });

  it("no encuentra lo que se retiró sin mandar ni la dirección de una foto", async () => {
    const t = tablas();
    conChat(t, 1, [msj(9), deElla(8, { tipo: "imagen", contenido: FOTO }), dePatty(7, { contenido: "Le ofrezco la terraza", estado_borrador: "descartado" }), propuesta(6, { contenido: "La terraza mide 20 m²" })]);
    const { supabase } = baseFalsa(t, { sesion: MIO });
    for (const q of ["supabase", "fotos", "terraza"]) expect((await buscarChats(supabase, MIO, q, { ahora: AHORA })).chats, q).toEqual([]);
  });

  it("tiene tope y avisa si hay más", async () => {
    const t = tablas();
    for (let n = 1; n <= 30; n++) conChat(t, n, [msj(n, { contenido: "Quiero verla el sábado" })]);
    const { supabase, consultas } = baseFalsa(t, { sesion: MIO });
    const r = await buscarChats(supabase, MIO, "sabado", { ahora: AHORA });
    expect(r.chats).toHaveLength(20);
    expect(r.chats[0]!.id).toBe(id(3, 1));
    expect(r.hayMas).toBe(true);
    expect(consultas.every((c) => c.filtros.includes(`corredor_id eq ${MIO}`))).toBe(true);
  });
});
