import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OTRA_CASA, crearCharla, historialDe, queHace, type ArchivoListo, type PuertasPatty } from "../lib/panel/patty-charla";
import { FRESCA_MS, claves, leerCasa, leerLista, leerTurnos, type AlmacenPatty } from "../lib/panel/patty-conversaciones";
import { FICHA_VACIA } from "../lib/propiedades/conversar";

// La conversación con la asistente, sin pantalla ni servidor. Cada grupo es algo que antes salía mal: la casa a medias se
// tragaba las preguntas, cerrar el chat perdía lo escrito, una falla obligaba a escribir otra vez, la tarjeta de una
// herramienta quedaba siempre al final y «Nueva» borraba lo anterior.

const C = "00000000-0000-4000-8000-00000000000a";

function almacen(): AlmacenPatty & { datos: Map<string, string> } {
  const datos = new Map<string, string>();
  return { datos, getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => void datos.set(k, v), removeItem: (k) => void datos.delete(k) };
}

/** Una promesa que se resuelve cuando la prueba quiere. */
function pendiente<T>() {
  let lista!: (v: T) => void;
  const promesa = new Promise<T>((ok) => (lista = ok));
  return { promesa, lista };
}

const FICHA = { ...FICHA_VACIA, operacion: "venta" as const, tipo: "casa" as const, zona: "Escazú", precio: 250000, moneda: "USD" as const };
const TEXTOS = { titulo_es: "Casa en Escazú" };

function pagina(guardado: { almacen: AlmacenPatty; sesion: AlmacenPatty } = { almacen: almacen(), sesion: almacen() }) {
  let fotos: File[] = [];
  const avisos: { texto: string; deshacer?: () => void }[] = [];
  const puertas = {
    almacen: guardado.almacen,
    sesion: guardado.sesion,
    preguntar: vi.fn<PuertasPatty["preguntar"]>(async () => ({ ok: true, texto: "Tienes 2 visitas." })),
    conversarCasa: vi.fn<PuertasPatty["conversarCasa"]>(async () => ({ ficha: FICHA, mensaje: "¿Cuál es el precio?", lista: false, resumen: [] })),
    armarCasa: vi.fn<PuertasPatty["armarCasa"]>(async () => ({
      ok: true,
      ficha: FICHA,
      textos: TEXTOS,
      mensaje: "Así quedó. ¿Está bien?",
      pregunta: null,
      lista: true,
      puedeGuardar: true,
      resumen: ["Casa en Escazú"],
      sitio: true,
    })),
    guardarCasa: vi.fn<PuertasPatty["guardarCasa"]>(async () => ({ id: "casa-1", titulo: "Casa en Escazú" })),
    publicarCasa: vi.fn<PuertasPatty["publicarCasa"]>(async () => ({ ok: true, demo: false, codigo: "DP-1A2B3C", urlCasa: null, fotos: [] })),
    quitarApartado: vi.fn<PuertasPatty["quitarApartado"]>(async () => ({ ok: true, texto: "Listo: esas horas vuelven a estar libres." })),
    fotos: {
      anotar: (a: File[]) => (fotos = [...fotos, ...a].slice(0, 12)).length,
      cuantas: () => fotos.length,
      sacar: () => {
        const antes = fotos;
        fotos = [];
        return antes;
      },
      subir: vi.fn<PuertasPatty["fotos"]["subir"]>(async () => (fotos.length ? `Le puse ${fotos.length} fotos.` : null)),
    },
    enLinea: vi.fn(() => true),
    avisar: (texto: string, deshacer?: () => void) => void avisos.push({ texto, deshacer }),
    guiar: vi.fn(),
    refrescar: vi.fn(),
    ruta: () => "/panel/agenda",
  };
  const charla = crearCharla(C, puertas);
  charla.iniciar();
  const e = () => charla.estado();
  return {
    charla,
    puertas,
    avisos,
    e,
    textos: () => e().turnos.map((t) => t.texto),
    escribe: (t: string, archivos: ArchivoListo[] = []) => {
      charla.escribir(t);
      charla.ponerArchivos(archivos);
      charla.enviar();
    },
    /** Deja terminar lo que esté en camino. */
    listo: () => vi.waitFor(() => expect(charla.estado().ocupada).toBeNull()),
  };
}

let n = 0;
const foto = (): ArchivoListo => ({
  id: `a${++n}`,
  tipo: "imagen",
  nombre: "sala.jpg",
  miniatura: "data:image/jpeg;base64,AAAA",
  mediaType: "image/jpeg",
  datos: "AAAA",
  tamano: 4,
  original: new File(["x"], "sala.jpg", { type: "image/jpeg" }),
});
const pdf = (): ArchivoListo => ({ id: `a${++n}`, tipo: "pdf", nombre: "avaluo.pdf", mediaType: "application/pdf", datos: "AAAA", tamano: 4 });

beforeEach(() => void vi.useFakeTimers({ now: new Date("2026-12-23T15:00:00Z"), shouldAdvanceTime: true }));
afterEach(() => void vi.useRealTimers());

describe("preguntarle", () => {
  it("manda la conversación y la pantalla, y la respuesta queda guardada", async () => {
    const p = pagina();
    p.escribe("¿Qué tengo hoy?");
    await p.listo();
    p.escribe("¿Y mañana?", [pdf()]);
    await p.listo();
    const [pedido] = p.puertas.preguntar.mock.lastCall!;
    expect(pedido).toEqual({
      historial: [
        { autor: "corredor", texto: "¿Qué tengo hoy?" },
        { autor: "asistente", texto: "Tienes 2 visitas." },
      ],
      mensaje: "¿Y mañana?",
      ruta: "/panel/agenda",
      adjuntos: [{ mediaType: "application/pdf", datos: "AAAA", nombre: "avaluo.pdf" }],
    });
    expect(leerTurnos(p.puertas.almacen, C, p.e().actual!).map((t) => t.texto)).toEqual(["¿Qué tengo hoy?", "Tienes 2 visitas.", "¿Y mañana?", "Tienes 2 visitas."]);
    expect(p.e()).toMatchObject({ texto: "", archivos: [], falla: null });
  });

  it("si la persona pasa a otra conversación, la respuesta queda en la que preguntó", async () => {
    const p = pagina();
    const r = pendiente<{ ok: true; texto: string }>();
    p.puertas.preguntar.mockReturnValueOnce(r.promesa);
    p.escribe("¿Cómo va el mes?");
    const primera = p.e().actual!;
    p.charla.abrir(null);
    r.lista({ ok: true, texto: "Va bien." });
    await p.listo();
    expect(p.e()).toMatchObject({ actual: null, turnos: [] });
    p.charla.abrir(primera);
    expect(p.textos()).toEqual(["¿Cómo va el mes?", "Va bien."]);
  });

  it("lo que apartó en la agenda se deshace desde la misma respuesta, una sola vez", async () => {
    const p = pagina();
    const apartado = ["a0000000-0000-4000-8000-000000000001", "a0000000-0000-4000-8000-000000000002"];
    p.puertas.preguntar.mockResolvedValueOnce({ ok: true, texto: "Listo, aparté mañana en la tarde.", cambio: true, deshacer: apartado });
    p.escribe("aparta mañana en la tarde");
    await p.listo();
    const respuesta = p.e().turnos.at(-1)!;
    // Sigue ahí al recargar la página.
    expect(leerTurnos(p.puertas.almacen, C, p.e().actual!).at(-1)!.deshacer).toEqual(apartado);

    p.puertas.quitarApartado.mockResolvedValueOnce({ ok: false, texto: "No se pudo quitar: ese tiempo sigue apartado." });
    p.charla.deshacer(respuesta.id);
    expect(queHace(p.e().ocupada!, 0)).toBe("Deshaciéndolo…");
    await p.listo();
    expect(p.e().falla).toMatchObject({ texto: "No se pudo quitar: ese tiempo sigue apartado." });
    expect(p.e().turnos.at(-1)!.deshacer).toEqual(apartado);

    p.e().falla!.reintentar!();
    await p.listo();
    expect(p.puertas.quitarApartado).toHaveBeenLastCalledWith(apartado);
    expect(p.textos()).toEqual(["aparta mañana en la tarde", "Listo, aparté mañana en la tarde.", "Listo: esas horas vuelven a estar libres."]);
    expect(p.e().turnos.some((t) => t.deshacer)).toBe(false);
    expect(p.puertas.refrescar).toHaveBeenCalledTimes(2);
    p.charla.deshacer(respuesta.id);
    expect(p.puertas.quitarApartado).toHaveBeenCalledTimes(2);
  });

  it("los pasos de la guía no quedan en el texto, y si algo cambió se vuelve a leer la pantalla", async () => {
    const p = pagina();
    p.puertas.preguntar.mockResolvedValueOnce({ ok: true, texto: "Te llevo a la agenda.\n<<ir /panel/agenda>>", cambio: true });
    p.escribe("llévame a la agenda");
    await p.listo();
    expect(p.textos()).toEqual(["llévame a la agenda", "Te llevo a la agenda."]);
    expect(p.puertas.guiar).toHaveBeenLastCalledWith({ pasos: [{ tipo: "ir", ruta: "/panel/agenda" }], respuesta: "Te llevo a la agenda." });
    expect(p.puertas.refrescar).toHaveBeenCalledTimes(1);
  });

  it("se detiene: lo que llegue después se descarta y se puede preguntar de nuevo sin repetir el mensaje", async () => {
    const p = pagina();
    const r = pendiente<{ ok: true; texto: string }>();
    p.puertas.preguntar.mockReturnValueOnce(r.promesa);
    p.escribe("¿A quién llamo?");
    const corte = p.puertas.preguntar.mock.lastCall![1];
    p.charla.detener();
    expect(corte.aborted).toBe(true);
    expect(p.e().ocupada).toBeNull();
    expect(p.e().falla).toMatchObject({ texto: "Detuve la respuesta.", suave: true });
    r.lista({ ok: true, texto: "A Laura." });
    await vi.advanceTimersByTimeAsync(10);
    expect(p.textos()).toEqual(["¿A quién llamo?"]);
    p.e().falla!.reintentar!();
    await p.listo();
    expect(p.textos()).toEqual(["¿A quién llamo?", "Tienes 2 visitas."]);
    expect(p.puertas.preguntar.mock.lastCall![0]).toMatchObject({ historial: [], mensaje: "¿A quién llamo?" });
  });

  it("si falla, se dice por qué y se repite tal cual, con sus archivos", async () => {
    const p = pagina();
    p.puertas.preguntar.mockResolvedValueOnce({ ok: false, motivo: "Vas muy rápido." });
    p.escribe("Analiza esto", [pdf()]);
    await p.listo();
    expect(p.e().falla).toMatchObject({ texto: "Vas muy rápido.", conversacion: p.e().actual });
    p.e().falla!.reintentar!();
    await p.listo();
    expect(p.textos()).toEqual(["Analiza esto", "Tienes 2 visitas."]);
    expect(p.puertas.preguntar.mock.calls.map(([x]) => x.adjuntos.length)).toEqual([1, 1]);
    expect(p.e().falla).toBeNull();
  });

  it("con la sesión cerrada manda a entrar, no a repetir", async () => {
    const p = pagina();
    p.puertas.preguntar.mockResolvedValueOnce({ ok: false, motivo: "Tu sesión se cerró.", sesion: true });
    p.escribe("Hola");
    await p.listo();
    expect(p.e().falla).toMatchObject({ sesion: true });
    expect(p.e().falla).not.toHaveProperty("reintentar");
  });
});

describe("lo escrito no se pierde", () => {
  it("sin conexión sigue en la caja", () => {
    const p = pagina();
    p.puertas.enLinea.mockReturnValue(false);
    p.escribe("¿Qué tengo hoy?", [pdf()]);
    expect(p.e()).toMatchObject({ texto: "¿Qué tengo hoy?", turnos: [] });
    expect(p.e().archivos).toHaveLength(1);
    expect(p.e().falla?.texto).toMatch(/tu mensaje sigue en la caja/);
  });

  it("una pregunta que llega de otra pantalla mientras contesta queda en la caja", async () => {
    const p = pagina();
    p.puertas.preguntar.mockReturnValueOnce(pendiente<{ ok: true; texto: string }>().promesa);
    p.escribe("¿Cómo va el mes?");
    p.charla.enviar("¿Qué casa se mueve más?");
    expect(p.e().texto).toBe("¿Qué casa se mueve más?");
    expect(p.puertas.preguntar).toHaveBeenCalledTimes(1);
  });

  it("lo que se estaba escribiendo sigue ahí al recargar o cambiar de pantalla", () => {
    const p = pagina();
    p.charla.escribir("Escríbele a Laura que");
    expect(pagina(p.puertas).e().texto).toBe("Escríbele a Laura que");
    // Otra pestaña no hereda lo que se está escribiendo en esta.
    expect(pagina({ almacen: p.puertas.almacen, sesion: almacen() }).e().texto).toBe("");
  });
});

describe("una casa a medias no se come las preguntas", () => {
  async function conCasa() {
    const p = pagina();
    p.escribe("agrega esta casa: casa en Escazú, 3 cuartos");
    await p.listo();
    expect(p.textos().at(-1)).toBe("¿Cuál es el precio?");
    return p;
  }

  it("un dato sigue con la casa", async () => {
    const p = await conCasa();
    p.escribe("250 mil dólares");
    await p.listo();
    expect(p.puertas.conversarCasa.mock.lastCall![0].map((m) => m.texto)).toEqual(["agrega esta casa: casa en Escazú, 3 cuartos", "¿Cuál es el precio?", "250 mil dólares"]);
    expect(p.puertas.preguntar).not.toHaveBeenCalled();
  });

  it("una pregunta la contesta la asistente y la casa queda en pausa, con todo", async () => {
    const p = await conCasa();
    p.escribe("¿Qué tengo hoy?");
    await p.listo();
    expect(p.puertas.preguntar.mock.lastCall![0].mensaje).toBe("¿Qué tengo hoy?");
    expect(p.e().casa).toMatchObject({ pausada: true, ficha: FICHA });
    expect(p.charla.casa.activa()).toBeNull();
    // En pausa, lo que se escribe es para la asistente.
    p.escribe("250 mil dólares");
    await p.listo();
    expect(p.puertas.conversarCasa).toHaveBeenCalledTimes(1);
  });

  it("también los botones «Pregúntale» de las pantallas", async () => {
    const p = await conCasa();
    p.charla.enviar("Dame un resumen de la zona", { paraPatty: true });
    await p.listo();
    expect(p.puertas.preguntar).toHaveBeenCalledTimes(1);
    expect(p.e().casa?.pausada).toBe(true);
  });

  it("«Seguir» repite lo que faltaba, aunque sea en otra conversación", async () => {
    const p = await conCasa();
    p.charla.abrir(null);
    expect(p.charla.casa.activa()).toBeNull();
    p.charla.casa.retomar();
    expect(p.textos()).toEqual(["Sigo con la casa. ¿Cuál es el precio?"]);
    expect(p.charla.casa.activa()).not.toBeNull();
    p.escribe("250 mil dólares");
    await p.listo();
    expect(p.puertas.conversarCasa.mock.lastCall![0]).toHaveLength(3);
  });

  it("el texto largo del anuncio es de la casa aunque empiece preguntando", async () => {
    const p = pagina();
    p.charla.casaNueva();
    p.escribe(`¿Cómo sería vivir en Escazú? ${"Casa amplia con jardín y vista a la montaña. ".repeat(8)}`);
    expect(p.e().casa?.conTexto?.paso).toBe("modo");
    expect(p.puertas.preguntar).not.toHaveBeenCalled();
  });

  it("si se pide cargar otra, pregunta cuál en vez de mezclarlas", async () => {
    const p = await conCasa();
    p.charla.casa.pausar();
    p.escribe("agrega esta casa: lote en Atenas");
    const tarjeta = p.e().turnos.at(-1)!;
    expect(tarjeta.tarjeta?.tipo).toBe("otra-casa");
    p.charla.elegirCasa(tarjeta.id, "otra");
    await p.listo();
    expect(p.textos().slice(-3)).toEqual([OTRA_CASA, "Empieza otra", "¿Cuál es el precio?"]);
    expect(p.puertas.conversarCasa.mock.lastCall![0]).toEqual([{ autor: "corredor", texto: "agrega esta casa: lote en Atenas" }]);
  });

  it("empezar otra se puede deshacer: vuelve la de antes, con sus fotos, en pausa", async () => {
    const p = await conCasa();
    p.escribe("", [foto(), foto()]);
    p.charla.casaNueva();
    p.charla.elegirCasa(p.e().turnos.at(-1)!.id, "otra");
    p.escribe("", [foto()]);
    expect(p.e().casa).toMatchObject({ ficha: null, fotos: 1 });
    p.avisos.at(-1)!.deshacer!();
    expect(p.e().casa).toMatchObject({ ficha: FICHA, fotos: 2, pausada: true });
    expect(p.puertas.fotos.cuantas()).toBe(2);
    expect(leerCasa(p.puertas.almacen, C)).toMatchObject({ ficha: FICHA, pausada: true });
  });

  it("dejarla se puede deshacer, con sus fotos", async () => {
    const p = await conCasa();
    p.escribe("", [foto(), foto()]);
    expect(p.e().casa?.fotos).toBe(2);
    p.charla.casa.dejar();
    expect(p.e().casa).toBeNull();
    expect(p.puertas.fotos.cuantas()).toBe(0);
    p.avisos.at(-1)!.deshacer!();
    expect(p.e().casa).toMatchObject({ ficha: FICHA, fotos: 2 });
    expect(p.e().fotosPerdidas).toBe(0);
    expect(p.textos().at(-1)).toMatch(/la recuperé/);
  });

  it("al recargar se dice cuántas fotos hay que volver a mandar", async () => {
    const p = await conCasa();
    p.escribe("", [foto(), foto(), foto()]);
    expect(p.e().fotosPerdidas).toBe(0);
    const otra = pagina(p.puertas);
    // La página nueva no tiene los archivos en memoria.
    expect(otra.e().fotosPerdidas).toBe(3);
    otra.escribe("", [foto(), foto(), foto()]);
    expect(otra.e().fotosPerdidas).toBe(0);
  });
});

describe("si la IA falla al armar la casa", () => {
  it("lo que se contó no se vuelve a escribir: se repite o se le suma algo", async () => {
    const p = pagina();
    p.puertas.conversarCasa.mockResolvedValueOnce({ error: "No te entendí bien esta vez." });
    p.escribe("agrega esta casa: casa en Escazú");
    await p.listo();
    expect(p.e().falla).toMatchObject({ texto: "No te entendí bien esta vez." });
    p.e().falla!.reintentar!();
    await p.listo();
    expect(p.puertas.conversarCasa.mock.lastCall![0]).toEqual([{ autor: "corredor", texto: "agrega esta casa: casa en Escazú" }]);
    expect(p.textos()).toEqual(["agrega esta casa: casa en Escazú", "¿Cuál es el precio?"]);

    p.puertas.conversarCasa.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    p.escribe("250 mil");
    await p.listo();
    expect(p.e().falla?.texto).toMatch(/no hay conexión/);
    p.escribe("dólares");
    await p.listo();
    expect(p.puertas.conversarCasa.mock.lastCall![0].map((m) => m.texto).slice(-2)).toEqual(["250 mil", "dólares"]);
  });

  it("con el texto del anuncio también se repite, sin elegir otra vez cómo dejarlo", async () => {
    const p = pagina();
    p.charla.casaNueva();
    p.escribe("Casa en Escazú, 3 cuartos, 250 mil dólares");
    p.puertas.armarCasa.mockResolvedValueOnce({ ok: false, motivo: "Vas muy rápido." });
    p.charla.casa.elegirModo("tal_cual");
    await p.listo();
    // «Seguir» más tarde hace lo mismo que «Intentar de nuevo».
    p.charla.casa.pausar();
    p.charla.casa.retomar();
    await p.listo();
    expect(p.puertas.armarCasa).toHaveBeenCalledTimes(2);
    expect(p.puertas.armarCasa.mock.lastCall![0]).toMatchObject({ modo: "tal_cual", texto: "Casa en Escazú, 3 cuartos, 250 mil dólares" });
    expect(p.e().turnos.at(-1)).toMatchObject({ casa: ["Casa en Escazú"] });
  });
});

describe("guardar la casa", () => {
  async function porConfirmar(sitio = true) {
    const p = pagina();
    p.charla.casaNueva();
    p.escribe("Casa en Escazú, 250 mil dólares", [foto()]);
    if (!sitio) {
      p.puertas.armarCasa.mockResolvedValueOnce({
        ok: true,
        ficha: FICHA,
        textos: TEXTOS,
        mensaje: "Así quedó. ¿Está bien?",
        pregunta: null,
        lista: true,
        puedeGuardar: true,
        resumen: ["Casa en Escazú"],
        sitio: false,
      });
    }
    p.charla.casa.elegirModo("mejorar");
    await p.listo();
    expect(p.e().casa?.tarjeta).toBe(p.e().turnos.at(-1)!.id);
    return p;
  }

  it("solo al confirmar; después la casa a medias ya no está", async () => {
    const p = await porConfirmar();
    expect(p.puertas.guardarCasa).not.toHaveBeenCalled();
    p.charla.casa.confirmar(true);
    await p.listo();
    expect(p.puertas.guardarCasa).toHaveBeenCalledTimes(1);
    expect(p.textos().slice(-2)).toEqual([
      "Listo, guardé **Casa en Escazú** en tu portal. [Ver la casa](/panel/propiedades/casa-1)\n\nLe puse 1 fotos.",
      "Quedó publicada en el sitio web con el código **DP-1A2B3C**.",
    ]);
    expect(leerCasa(p.puertas.almacen, C)).toBeNull();
  });

  it("si se cortó mientras guardaba no se repite a ciegas: podría quedar dos veces", async () => {
    const p = await porConfirmar();
    p.puertas.guardarCasa.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    p.charla.casa.confirmar();
    await p.listo();
    expect(p.e().falla).toMatchObject({ enlace: { href: "/panel/propiedades" } });
    expect(p.e().falla).not.toHaveProperty("reintentar");
    expect(p.e().casa?.tarjeta).toBeTruthy();
  });

  it("si solo falla el sitio, se repite solo el sitio", async () => {
    const p = await porConfirmar();
    p.puertas.publicarCasa.mockResolvedValueOnce({ ok: false, motivo: "El sitio no contestó." });
    p.charla.casa.confirmar(true);
    await p.listo();
    expect(p.e().falla?.texto).toBe("La casa quedó guardada, pero no se publicó en el sitio: El sitio no contestó.");
    p.e().falla!.reintentar!();
    await p.listo();
    expect(p.puertas.guardarCasa).toHaveBeenCalledTimes(1);
    expect(p.puertas.publicarCasa).toHaveBeenCalledTimes(2);
    expect(p.textos().at(-1)).toMatch(/DP-1A2B3C/);
  });

  it("si se cortó mientras la publicaba, repetirlo es el mismo envío: no queda dos veces en el sitio", async () => {
    const p = await porConfirmar();
    p.puertas.publicarCasa.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    p.charla.casa.confirmar(true);
    await p.listo();
    // La primera vez sí llegó: el servidor dice que ya está, y eso no es una falla.
    p.puertas.publicarCasa.mockResolvedValueOnce({ ok: false, motivo: "Esa casa ya está en el sitio.", yaVa: true });
    p.e().falla!.reintentar!();
    await p.listo();
    const [primero, segundo] = p.puertas.publicarCasa.mock.calls.map(([c]) => c.envio);
    expect(segundo).toBe(primero);
    expect(p.e().falla).toBeNull();
    expect(p.textos().at(-1)).toBe("Esa casa ya está en el sitio.");
  });

  it("si el panel se publicó de nuevo con la página abierta, no se guardó: se recarga y la casa sigue ahí", async () => {
    const p = await porConfirmar();
    p.puertas.guardarCasa.mockRejectedValueOnce(Object.assign(new Error("not found"), { name: "UnrecognizedActionError" }));
    p.charla.casa.confirmar();
    await p.listo();
    expect(p.e().falla).toMatchObject({ recargar: true, texto: expect.stringMatching(/quedó vieja/) });
    // Repetirlo en esta página volvería a fallar.
    expect(p.e().falla).not.toHaveProperty("reintentar");
    expect(p.e().falla).not.toHaveProperty("enlace");
    expect(pagina(p.puertas).e().casa?.tarjeta).toBe(p.e().casa!.tarjeta);
  });

  it("lo que el sitio avisa se dice", async () => {
    const p = await porConfirmar();
    p.puertas.publicarCasa.mockResolvedValueOnce({ ok: true, demo: false, codigo: "DP-1A2B3C", urlCasa: null, fotos: [], aviso: "Aquí la pausaste: queda pausada en los dos lados." });
    p.charla.casa.confirmar(true);
    await p.listo();
    expect(p.textos().at(-1)).toMatch(/queda pausada en los dos lados/);
  });

  it("«sí» escrito vale como el botón; con dos formas de guardarla, pregunta cuál", async () => {
    const solo = await porConfirmar(false);
    solo.escribe("Sí, guárdala");
    await solo.listo();
    expect(solo.puertas.guardarCasa).toHaveBeenCalledTimes(1);
    const dos = await porConfirmar();
    dos.escribe("sí");
    await dos.listo();
    expect(dos.puertas.guardarCasa).not.toHaveBeenCalled();
    expect(dos.textos().at(-1)).toMatch(/solo en el portal/);
    expect(dos.puertas.armarCasa).toHaveBeenCalledTimes(1);
  });
});

describe("herramientas en la conversación", () => {
  it("quedan en su lugar: al cerrarlas, el mismo mensaje dice cómo salió", async () => {
    const p = pagina();
    p.charla.usarHerramienta("post");
    const tarjeta = p.e().turnos.at(-1)!;
    expect(p.e().vivas).toEqual([tarjeta.id]);
    p.escribe("¿Qué tengo hoy?");
    await p.listo();
    // Lo que sigue abierto no se le cuenta a la asistente.
    expect(p.puertas.preguntar.mock.lastCall![0].historial).toEqual([{ autor: "corredor", texto: "Post de Instagram" }]);
    p.charla.cerrarTarjeta(tarjeta.id, { texto: "Armé el post de **Casa en Escazú**." });
    expect(p.textos()).toEqual(["Post de Instagram", "Armé el post de **Casa en Escazú**.", "¿Qué tengo hoy?", "Tienes 2 visitas."]);
    expect(p.e().vivas).toEqual([]);
    p.charla.reabrirTarjeta(tarjeta.id);
    expect(p.e().vivas).toEqual([tarjeta.id]);
  });

  it("si termina cuando ya se ve otra conversación, se anota en la suya", () => {
    const p = pagina();
    p.charla.usarHerramienta("ficha");
    const { id } = p.e().turnos.at(-1)!;
    const suya = p.e().actual!;
    p.charla.abrir(null);
    p.charla.cerrarTarjeta(id, { texto: "Armé la ficha." });
    expect(p.e().turnos).toEqual([]);
    expect(leerTurnos(p.puertas.almacen, C, suya).at(-1)).toMatchObject({ texto: "Armé la ficha.", tarjeta: { cerrada: true } });
  });

  it("«No era eso» le pregunta a la asistente, sin repetir el mensaje", async () => {
    const p = pagina();
    p.escribe("hazme un post de la casa de Escazú");
    const tarjeta = p.e().turnos.at(-1)!;
    expect(tarjeta.tarjeta).toMatchObject({ tipo: "post", porPalabras: true });
    p.charla.noEraEso(tarjeta.id);
    await p.listo();
    expect(p.puertas.preguntar.mock.lastCall![0]).toMatchObject({ historial: [], mensaje: "hazme un post de la casa de Escazú" });
    expect(p.textos().filter(Boolean)).toEqual(["hazme un post de la casa de Escazú", "Tienes 2 visitas."]);
  });

  it("«Subir fotos al sitio» no toca lo que se estaba escribiendo", () => {
    const p = pagina();
    p.charla.escribir("Pregúntale a Laura");
    const f = foto();
    p.charla.subirAlSitio([f]);
    const tarjeta = p.e().turnos.at(-1)!;
    expect(tarjeta.tarjeta?.tipo).toBe("al-sitio");
    expect(p.charla.archivosDe(tarjeta.id)).toEqual([f]);
    expect(p.e().texto).toBe("Pregúntale a Laura");
    p.charla.cerrarTarjeta(tarjeta.id, { texto: "Subí 1 foto.", sitio: { fotos: ["https://x.test/1.jpg"], url: null } });
    expect(p.e().turnos.at(-1)).toMatchObject({ texto: "Subí 1 foto.", sitio: { fotos: ["https://x.test/1.jpg"], url: null } });
    expect(p.puertas.refrescar).toHaveBeenCalled();
  });
});

describe("fotos sin decir para qué", () => {
  function sueltas() {
    const p = pagina();
    p.escribe("", [foto(), foto()]);
    const tarjeta = p.e().turnos.at(-1)!;
    expect(tarjeta.tarjeta?.tipo).toBe("que-hago");
    return { ...p, id: tarjeta.id };
  }

  it("casa nueva: quedan anotadas y pide el texto", () => {
    const p = sueltas();
    p.charla.elegirFotos(p.id, "casa");
    expect(p.textos().slice(1)).toEqual(["¿Qué hago con estas 2 fotos?", "Son de una casa nueva", expect.stringMatching(/^Anoté las 2 fotos para la casa nueva/)]);
    expect(p.e().casa).toMatchObject({ fotos: 2, conTexto: { paso: "texto" } });
  });
  it("al sitio: la tarjeta recibe las mismas fotos", () => {
    const p = sueltas();
    p.charla.elegirFotos(p.id, "sitio");
    const t = p.e().turnos.at(-1)!;
    expect(t.tarjeta?.tipo).toBe("al-sitio");
    expect(p.charla.archivosDe(t.id)).toHaveLength(2);
  });
  it("analizarlas: van a la asistente", async () => {
    const p = sueltas();
    p.charla.elegirFotos(p.id, "analizar");
    await p.listo();
    expect(p.puertas.preguntar.mock.lastCall![0]).toMatchObject({ mensaje: "Analiza estas fotos", adjuntos: [{}, {}] });
  });
  it("nada: se dice y no pasa nada", () => {
    const p = sueltas();
    p.charla.elegirFotos(p.id, "nada");
    expect(p.puertas.preguntar).not.toHaveBeenCalled();
    expect(p.e().casa).toBeNull();
  });
});

describe("las conversaciones", () => {
  it("«Nueva» guarda la anterior y se vuelve a ella; borrar se deshace", async () => {
    const p = pagina();
    p.escribe("¿Cómo va el mes?");
    await p.listo();
    const primera = p.e().actual!;
    p.charla.abrir(null);
    p.escribe("¿Qué tengo hoy?");
    await p.listo();
    expect(p.e().lista.map((c) => c.titulo)).toEqual(["¿Qué tengo hoy?", "¿Cómo va el mes?"]);
    p.charla.abrir(primera);
    expect(p.textos()[0]).toBe("¿Cómo va el mes?");
    p.charla.borrar(primera);
    expect(p.e()).toMatchObject({ actual: null, turnos: [] });
    expect(p.e().lista).toHaveLength(1);
    p.avisos.at(-1)!.deshacer!();
    expect(p.e().actual).toBe(primera);
    expect(p.e().lista).toHaveLength(2);
  });

  it("al recargar sigue en la misma; si se tocó «Nueva», en la nueva", async () => {
    const p = pagina();
    p.escribe("¿Cómo va el mes?");
    await p.listo();
    expect(pagina(p.puertas).textos()).toEqual(["¿Cómo va el mes?", "Tienes 2 visitas."]);
    p.charla.abrir(null);
    expect(pagina(p.puertas).e().actual).toBeNull();
  });

  it("después de un buen rato abre en la bienvenida, sin perder la anterior", async () => {
    const p = pagina();
    p.escribe("¿Cómo va el mes?");
    await p.listo();
    p.charla.alAbrir();
    expect(p.e().actual).not.toBeNull();
    vi.setSystemTime(Date.now() + FRESCA_MS + 60_000);
    p.charla.alAbrir();
    expect(p.e()).toMatchObject({ actual: null, turnos: [] });
    expect(p.e().lista).toHaveLength(1);
  });

  it("lo que llega de otra pestaña se suma, y lo de esta no se pierde", async () => {
    const p = pagina();
    p.escribe("Uno");
    await p.listo();
    const id = p.e().actual!;
    const otra = pagina({ almacen: p.puertas.almacen, sesion: almacen() });
    expect(otra.e().actual).toBe(id);
    otra.escribe("Dos");
    await otra.listo();
    p.charla.desdeOtraPestana(claves(C).turnos(id));
    p.charla.desdeOtraPestana(claves(C).lista);
    expect(p.textos()).toEqual(["Uno", "Tienes 2 visitas.", "Dos", "Tienes 2 visitas."]);
    expect(leerLista(p.puertas.almacen, C)).toHaveLength(1);
  });

  it("borrar la que está contestando corta la respuesta", async () => {
    const p = pagina();
    const r = pendiente<{ ok: true; texto: string }>();
    p.puertas.preguntar.mockReturnValueOnce(r.promesa);
    p.escribe("¿Cómo va el mes?");
    p.charla.borrar(p.e().actual!);
    r.lista({ ok: true, texto: "Bien." });
    await vi.advanceTimersByTimeAsync(10);
    expect(p.e()).toMatchObject({ actual: null, ocupada: null, lista: [] });
  });
});

describe("lo que se dice mientras contesta", () => {
  it("cambia con lo que está haciendo y con el tiempo", () => {
    const o = { que: "respuesta" as const, desde: 0, conversacion: null, conArchivos: false };
    expect([0, 6, 25].map((s) => queHace(o, s))).toEqual(["Leyendo tu agenda, tus clientes y tus casas…", "Pensando la respuesta…", "Sigo en eso…"]);
    expect(queHace({ ...o, conArchivos: true }, 0)).toBe("Mirando lo que mandaste…");
    expect(queHace({ ...o, que: "casa" }, 0)).toBe("Armando la ficha de la casa…");
    expect(queHace({ ...o, que: "guardar" }, 30)).toBe("Guardando la casa y sus fotos…");
  });
  it("en el historial, los archivos van como una nota y lo vacío no va", () => {
    expect(
      historialDe([
        {
          id: "1",
          autor: "corredor",
          texto: "",
          adjuntos: [
            { tipo: "imagen", nombre: "a.jpg" },
            { tipo: "imagen", nombre: "v.mp4 · 0:03" },
            { tipo: "pdf", nombre: "avaluo.pdf" },
          ],
        },
        { id: "2", autor: "asistente", texto: "", tarjeta: { tipo: "que-hago", texto: "" } },
        { id: "3", autor: "asistente", texto: "Listo" },
      ]),
    ).toEqual([
      { autor: "corredor", texto: '[Adjuntó: una foto, fotogramas de un video (1), PDF "avaluo.pdf"]' },
      { autor: "asistente", texto: "Listo" },
    ]);
  });
});
