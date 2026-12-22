// QA swarm, ronda 1: límites de WhatsApp/Meta y de archivos.
// Las pruebas "BUG: …" fallan hoy y muestran un defecto; las demás son regresión de límites que sí se cumplen.
import { afterEach, describe, expect, it, vi } from "vitest";
import { LIMITES_INTERACTIVO, cortar, normalizarInteractivo, type MensajeBotones, type MensajeLista } from "../../lib/whatsapp/interactivo";
import { armarAviso, citaCorta, ordenarParaWhatsApp } from "../../lib/whatsapp/formato";
import { ErrorWhatsApp, crearEnviadorWhatsApp, esErrorTransitorio, limpiarParametro } from "../../lib/whatsapp/enviar";
import { LIMITE_AUDIO, LIMITE_IMAGEN, LIMITE_PDF, crearDescargador, ErrorMedio } from "../../lib/whatsapp/media";
import { leerMedio } from "../../lib/asistente/medios";
import { MAX_FOTOS_CLIENTE, leyendaFotos, mandarFotosDeCasa } from "../../lib/asistente/fotos-casa";
import { MAX_ADJUNTOS_CHAT, MAX_PDF_BYTES, problemaDeArchivo, claseDeArchivo } from "../../lib/panel/adjuntos-chat";
import { MAX_ARCHIVOS_PATTY, MAX_BYTES_PATTY, MAX_BASE64_PATTY } from "../../lib/panel/adjuntos-limites";
import { MAX_NOTA_VOZ_BYTES, enviarAdjuntosComoCorredor, enviarNotaDeVozComoCorredor } from "../../lib/panel/acciones";
import type { Dependencias, Contexto } from "../../lib/asistente/contexto";
import type { Corredor, Propiedad } from "../../lib/datos/tipos";
import { corredorBase, entrante, repoEnMemoria } from "../dobles";

const L = LIMITES_INTERACTIVO;
const cp = (s: string) => Array.from(s).length;
const LARGO = "Casa en Escazú con piscina 🏊‍♀️ y vista 🇨🇷 ".repeat(150); // ~5000+ caracteres
/** Mitad de un par sustituto (UTF-16 inválido: Meta lo rechaza o lo muestra como "�"). */
const SUSTITUTO_HUERFANO = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
/** Indicadores regionales (banderas): siempre van de a pares. */
const indicadores = (s: string) => (s.match(/[\u{1F1E6}-\u{1F1FF}]/gu) ?? []).length;

// ---------------------------------------------------------------------------------------------------------------
describe("normalizarInteractivo con entradas extremas", () => {
  it("botones: nunca más de 3, título ≤ 20, cuerpo ≤ 1024 aun con 5000 caracteres y emojis", () => {
    const m: MensajeBotones = {
      tipo: "botones",
      cuerpo: LARGO,
      botones: Array.from({ length: 8 }, (_, i) => ({ id: `b${i}`, titulo: `${i} ${"🏡".repeat(30)}\n\tlínea` })),
      pie: "pie ".repeat(100),
    };
    const r = normalizarInteractivo(m) as MensajeBotones;
    expect(r.botones).toHaveLength(L.botones);
    for (const b of r.botones) {
      expect(cp(b.titulo)).toBeLessThanOrEqual(L.tituloBoton);
      expect(b.titulo).not.toMatch(/[\n\t]/);
    }
    expect(cp(r.cuerpo)).toBeLessThanOrEqual(L.cuerpoBotones);
    expect(cp(r.pie!)).toBeLessThanOrEqual(L.pie);
    expect(SUSTITUTO_HUERFANO.test(r.cuerpo)).toBe(false);
  });

  it("lista: ≤ 10 filas en total, títulos de fila ≤ 24, descripción ≤ 72, sección ≤ 24, botón ≤ 20", () => {
    const secciones = Array.from({ length: 15 }, (_, s) => ({
      titulo: `Sección ${s} ${"x".repeat(50)}`,
      filas: Array.from({ length: 15 }, (_, i) => ({ id: `s${s}f${i}`, titulo: `Fila ${i} ${"ñ".repeat(60)}`, descripcion: LARGO })),
    }));
    const r = normalizarInteractivo({ tipo: "lista", cuerpo: LARGO, boton: "Ver todos los horarios del mes", secciones }) as MensajeLista;
    const filas = r.secciones.flatMap((s) => s.filas);
    expect(filas.length).toBeLessThanOrEqual(L.filas);
    expect(r.secciones.length).toBeLessThanOrEqual(L.secciones);
    for (const f of filas) {
      expect(cp(f.titulo)).toBeLessThanOrEqual(L.tituloFila);
      expect(cp(f.descripcion!)).toBeLessThanOrEqual(L.descripcionFila);
    }
    for (const s of r.secciones) expect(cp(s.titulo!)).toBeLessThanOrEqual(L.tituloSeccion);
    expect(cp(r.boton)).toBeLessThanOrEqual(L.botonLista);
    expect(cp(r.cuerpo)).toBeLessThanOrEqual(L.cuerpoLista);
  });

  it("ids: 256 pasa, 257 se descarta, vacío se descarta; ids repetidos no se repiten", () => {
    const r = normalizarInteractivo({
      tipo: "lista",
      cuerpo: "Elija",
      boton: "Ver",
      secciones: [{ filas: [{ id: "a".repeat(256), titulo: "ok" }, { id: "b".repeat(257), titulo: "largo" }, { id: "", titulo: "vacío" }, { id: "a".repeat(256), titulo: "repetido" }] }],
    }) as MensajeLista;
    expect(r.secciones[0].filas.map((f) => f.titulo)).toEqual(["ok"]);
    // 256 emojis (cada uno 2 unidades UTF-16) cuentan como 256 caracteres.
    const emo = normalizarInteractivo({ tipo: "botones", cuerpo: "x", botones: [{ id: "🏠".repeat(256), titulo: "Sí" }] });
    expect(emo).not.toBeNull();
  });

  it("es idempotente con entradas extremas (5000 caracteres, emojis, unicode combinado)", () => {
    const casos = [
      { tipo: "botones" as const, cuerpo: LARGO, botones: [{ id: "1", titulo: "e\u0301".repeat(30) }, { id: "2", titulo: "🇨🇷🇵🇦".repeat(10) }] },
      { tipo: "lista" as const, cuerpo: LARGO, boton: "👨‍👩‍👧‍👦".repeat(10), secciones: [{ titulo: "🏡".repeat(40), filas: [{ id: "x", titulo: "a\u0308".repeat(40), descripcion: LARGO }] }] },
    ];
    for (const c of casos) {
      const una = normalizarInteractivo(c)!;
      expect(normalizarInteractivo(una)).toEqual(una);
    }
  });

  it("cuerpo vacío, solo espacios o botones sin título: null (se manda texto)", () => {
    expect(normalizarInteractivo({ tipo: "botones", cuerpo: " \n\t ", botones: [{ id: "a", titulo: "Sí" }] })).toBeNull();
    expect(normalizarInteractivo({ tipo: "botones", cuerpo: "x", botones: [{ id: "a", titulo: " \n " }] })).toBeNull();
  });

  it("BUG: cortar parte una bandera (indicadores regionales) y deja medio emoji en el título del botón", () => {
    // 18 letras + 🇨🇷🇨🇷: el corte a 20 deja 18 letras + el primer indicador regional de la bandera + "…".
    const t = cortar(`${"a".repeat(18)}🇨🇷🇨🇷`, L.tituloBoton);
    expect(indicadores(t) % 2).toBe(0);
  });

  it("BUG: cortar parte un emoji compuesto (ZWJ) y deja un unidor suelto antes del …", () => {
    const t = cortar(`${"a".repeat(17)}👨‍👩‍👧 familia`, L.tituloBoton);
    expect(t).not.toMatch(/\u200d…$/);
    expect(t).not.toMatch(/\u200d$/);
  });

  it("BUG: cortar separa la tilde combinada de su letra (Mañana con ñ descompuesta queda como 'n')", () => {
    const titulo = `${"a".repeat(18)}n\u0303ana`; // "…ñana" en forma NFD
    const t = cortar(titulo, L.tituloBoton);
    // O entra la ñ completa o no entra la n: nunca la n sin su tilde.
    expect(t.normalize("NFC")).not.toMatch(/n…$/);
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe("ordenarParaWhatsApp", () => {
  const extremos = [
    LARGO,
    "## Casa 🏡\n**Precio:** ₡150.000.000\n- 3 cuartos\n- 2,5 baños\n| Dato | Valor |\n|---|---|\n| Precio | $1,250,000.50 |\n| Área | 350 m² |",
    "Vea https://www.encuentra24.com/costa-rica-es/bienes-raices__casas/a_b*c~d?x=1&y=__2__ y [Ficha](https://x.supabase.co/storage/v1/object/public/fichas/a_b.pdf)",
    "e\u0301\u0301 🇨🇷 👨‍👩‍👧 __~~x~~__ ***y*** - - - \n\n\n\n1) uno\n2. dos\n◦ sub\n• bala",
    "🤑".repeat(3000),
  ];

  it("es idempotente con 5000 caracteres, emojis, tablas y unicode combinado", () => {
    for (const x of extremos) {
      const a = ordenarParaWhatsApp(x);
      expect(ordenarParaWhatsApp(a)).toBe(a);
    }
  });

  it("no toca cifras ni URLs (con _, *, ~ y __ dentro)", () => {
    const out = ordenarParaWhatsApp(extremos[1] + "\n" + extremos[2]);
    for (const c of ["₡150.000.000", "$1,250,000.50", "350 m²", "2,5 baños"]) expect(out).toContain(c);
    expect(out).toContain("https://www.encuentra24.com/costa-rica-es/bienes-raices__casas/a_b*c~d?x=1&y=__2__");
    expect(out).toContain("https://x.supabase.co/storage/v1/object/public/fichas/a_b.pdf");
  });

  it("no se cuelga con entradas patológicas (5000 caracteres de | - * [)", () => {
    const t0 = Date.now();
    ordenarParaWhatsApp("|-".repeat(2500) + "x\n" + "|-".repeat(2500));
    ordenarParaWhatsApp("**a".repeat(2000) + "[".repeat(3000) + "](".repeat(1000));
    expect(Date.now() - t0).toBeLessThan(2000);
  });

  it("BUG: no es idempotente con código en línea de tres comillas (```…``` dentro de una frase)", () => {
    const a = ordenarParaWhatsApp("El precio es ```$250,000``` negociable");
    expect(ordenarParaWhatsApp(a)).toBe(a);
  });

  it("BUG: no es idempotente con negrita anidada (*__Oferta__* → **Oferta** → *Oferta*)", () => {
    const a = ordenarParaWhatsApp("Atención: *__Oferta especial__* hoy");
    expect(ordenarParaWhatsApp(a)).toBe(a);
  });

  it("BUG: borra entera una línea que empieza con ``` o ~~~ y se pierden las cifras de esa línea", () => {
    expect(ordenarParaWhatsApp("```Precio: $250,000 · https://x.com/casa```")).toContain("$250,000");
    expect(ordenarParaWhatsApp("Hola\n~~~Antes ₡90.000.000~~~ ahora ₡80.000.000")).toContain("₡80.000.000");
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe("limpiarParametro (plantilla de aviso)", () => {
  it("sin saltos ni tabuladores, sin 4 espacios seguidos y ≤ 900 aun con 5000 caracteres", () => {
    const aviso = armarAviso({ titulo: "Cliente nuevo", porQue: "quiere visitar", mensaje: LARGO, queHacer: "llamarlo", telefono: "+50688880001", detalles: ["\t\tcon    espacios\r\n\r\n• viñeta"] });
    const p = limpiarParametro(aviso + "\n" + LARGO);
    expect(p).not.toMatch(/[\n\r\t]/);
    expect(p).not.toMatch(/ {4,}/);
    expect(p.length).toBeLessThanOrEqual(900);
    expect(limpiarParametro("a\r\nb\rc\nd")).toBe("a · b · c · d");
  });

  it("BUG: el corte a 900 parte un emoji por la mitad (sustituto UTF-16 huérfano en la plantilla)", () => {
    const p = limpiarParametro(`${"a".repeat(898)}😀😀😀`);
    expect(SUSTITUTO_HUERFANO.test(p)).toBe(false);
  });

  it("BUG: deja pasar separadores de línea Unicode (U+2028/U+2029) que son saltos de línea", () => {
    expect(limpiarParametro("Cliente: Ana\u2028Mensaje: hola\u2029fin")).not.toMatch(/[\u2028\u2029]/);
  });

  it("BUG: citaCorta (lo que dijo el cliente en el aviso) parte un emoji al cortar en 200", () => {
    const cita = citaCorta(`${"a".repeat(198)}😍😍😍 me encantó`);
    expect(SUSTITUTO_HUERFANO.test(cita)).toBe(false);
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe("tamaños de archivos", () => {
  it("constantes: audio 8 MB, foto 5 MB, PDF 10 MB; chat Patty 10 archivos / 2,8 MB; chat cliente 5 / PDF 15 MB; nota de voz 4 MB", () => {
    expect([LIMITE_AUDIO, LIMITE_IMAGEN, LIMITE_PDF]).toEqual([8_000_000, 5_000_000, 10_000_000]);
    expect([MAX_ARCHIVOS_PATTY, MAX_BYTES_PATTY]).toEqual([10, 2_800_000]);
    expect(MAX_BASE64_PATTY).toBeLessThan(4.5 * 1024 * 1024);
    expect(MAX_ADJUNTOS_CHAT).toBe(5);
    expect(MAX_PDF_BYTES).toBe(15 * 1024 * 1024);
    expect(MAX_NOTA_VOZ_BYTES).toBe(4 * 1024 * 1024);
  });

  it("PDF del chat con el cliente: 15 MB exactos pasa, un byte más no; Word/Excel/video no", () => {
    expect(problemaDeArchivo("application/pdf", "a.pdf", MAX_PDF_BYTES)).toBeNull();
    expect(problemaDeArchivo("application/pdf", "a.pdf", MAX_PDF_BYTES + 1)).toMatch(/15 MB/);
    expect(claseDeArchivo("video/mp4", "v.mp4")).toBeNull();
    expect(claseDeArchivo("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "x.xlsx")).toBeNull();
  });

  describe("descargador de Meta", () => {
    function fetchFalso(info: Record<string, unknown>, bytes: number) {
      return vi.fn(async (url: string) => {
        if (url.includes("graph")) return new Response(JSON.stringify(info), { status: 200 });
        return new Response(new Uint8Array(bytes), { status: 200 });
      }) as unknown as typeof fetch;
    }
    it("file_size mayor al tope: muy_grande sin bajar el archivo", async () => {
      const f = fetchFalso({ url: "https://lookaside.fbsbx.com/x", file_size: LIMITE_AUDIO + 1, mime_type: "audio/ogg" }, 10);
      await expect(crearDescargador("tok", f)("123456789", LIMITE_AUDIO)).rejects.toMatchObject({ razon: "muy_grande" });
      expect(f).toHaveBeenCalledTimes(1);
    });
    it("sin file_size pero el archivo pesa de más: muy_grande; justo en el tope: pasa", async () => {
      const f1 = fetchFalso({ url: "https://lookaside.fbsbx.com/x" }, LIMITE_IMAGEN + 1);
      await expect(crearDescargador("tok", f1)("123456789", LIMITE_IMAGEN)).rejects.toBeInstanceOf(ErrorMedio);
      const f2 = fetchFalso({ url: "https://lookaside.fbsbx.com/x" }, LIMITE_IMAGEN);
      expect((await crearDescargador("tok", f2)("123456789", LIMITE_IMAGEN)).datos.length).toBe(LIMITE_IMAGEN);
    });
    it("una dirección fuera de Meta o un id raro no se bajan", async () => {
      const f = fetchFalso({ url: "https://evil.example.com/fbsbx.com" }, 10);
      await expect(crearDescargador("tok", f)("123456789", LIMITE_PDF)).rejects.toMatchObject({ razon: "no_disponible" });
      await expect(crearDescargador("tok", f)("../../me", LIMITE_PDF)).rejects.toMatchObject({ razon: "no_disponible" });
    });
  });

  it("leerMedio pide cada clase con su tope (audio 8 MB, foto 5 MB, PDF 10 MB) y no baja Word ni video", async () => {
    const corredor = corredorBase();
    const { repo } = repoEnMemoria(corredor);
    const topes: number[] = [];
    const medios = {
      descargar: vi.fn(async (_id: string, max: number) => {
        topes.push(max);
        return { datos: Buffer.from("x"), mime: "" };
      }),
      transcribir: vi.fn(async () => ({ texto: "hola", segundos: 3, costoUsd: 0.001 })),
    };
    const deps = { repo, medios } as unknown as Dependencias;
    const con = (media: NonNullable<ReturnType<typeof entrante>["media"]>) => entrante(null, { media });
    await leerMedio(deps, corredor, con({ id: "1111111", mime: "audio/ogg; codecs=opus", clase: "audio" }));
    await leerMedio(deps, corredor, con({ id: "1111111", mime: "image/jpeg", clase: "imagen" }));
    await leerMedio(deps, corredor, con({ id: "1111111", mime: "application/pdf", clase: "documento" }));
    expect(topes).toEqual([LIMITE_AUDIO, LIMITE_IMAGEN, LIMITE_PDF]);
    expect(await leerMedio(deps, corredor, con({ id: "1", mime: "application/msword", clase: "documento" }))).toEqual({ ok: false, motivo: "formato" });
    expect(await leerMedio(deps, corredor, con({ id: "1", mime: "video/mp4", clase: "video" }))).toEqual({ ok: false, motivo: "video" });
    expect(medios.descargar).toHaveBeenCalledTimes(3);
  });

  it("nota de voz al cliente: más de 4 MB se rechaza sin llamar a WhatsApp", async () => {
    const audio = vi.fn(async () => "wamid");
    const repo = { conversacionConContacto: vi.fn(async () => ({ telefono: "+50688880001", ultimo_mensaje_cliente_at: new Date().toISOString(), control: "asistente" })) };
    const deps = { repo, whatsapp: { audio } } as unknown as Dependencias;
    const grande = new Uint8Array(MAX_NOTA_VOZ_BYTES + 1);
    grande.set([0x4f, 0x67, 0x67, 0x53]);
    const r = await enviarNotaDeVozComoCorredor(deps, { id: "c1", whatsapp_phone_number_id: "P" } as Corredor, "conv", grande, "audio/ogg", 30);
    expect(r).toMatchObject({ ok: false, motivo: expect.stringMatching(/5 minutos/) });
    expect(audio).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe("ventana de 24 horas (adjuntos del corredor)", () => {
  const AHORA = new Date("2026-12-22T12:00:00Z");
  function armar(ultimo: string | null) {
    const whatsapp = { imagen: vi.fn(async () => "w"), documento: vi.fn(async () => "w") };
    const repo = {
      conversacionConContacto: vi.fn(async () => ({ telefono: "+50688880001", ultimo_mensaje_cliente_at: ultimo, control: "asistente" })),
      guardarMensaje: vi.fn(async () => "m"),
      registrarUso: vi.fn(async () => {}),
      actualizarConversacion: vi.fn(async () => {}),
    };
    return { deps: { repo, whatsapp, ahora: () => AHORA } as unknown as Dependencias, whatsapp };
  }
  const foto = { clase: "imagen" as const, url: "https://x/f.jpg", nombre: "f.jpg" };
  const c = { id: "c1", whatsapp_phone_number_id: "P" } as Corredor;

  it("23 h 59 min: sale; 24 h exactas, sin fecha o fecha inválida: no sale", async () => {
    const casos: [string | null, boolean][] = [
      ["2026-12-21T12:01:00Z", true],
      ["2026-12-21T12:00:00Z", false],
      [null, false],
      ["no-es-fecha", false],
    ];
    for (const [ultimo, sale] of casos) {
      const t = armar(ultimo);
      const r = await enviarAdjuntosComoCorredor(t.deps, c, "conv", [foto], "");
      expect(r.ok).toBe(sale);
      expect(t.whatsapp.imagen).toHaveBeenCalledTimes(sale ? 1 : 0);
    }
  });

  it("pie de 1024 caracteres pasa; 1025 se rechaza antes de mandar", async () => {
    const t = armar("2026-12-22T11:00:00Z");
    expect((await enviarAdjuntosComoCorredor(t.deps, c, "conv", [foto], "a".repeat(1024))).ok).toBe(true);
    const t2 = armar("2026-12-22T11:00:00Z");
    expect((await enviarAdjuntosComoCorredor(t2.deps, c, "conv", [foto], "a".repeat(1025))).ok).toBe(false);
    expect(t2.whatsapp.imagen).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe("fotos de una casa", () => {
  const casa = (n: number, titulo = "Casa en Escazú"): Propiedad =>
    ({
      id: "p1",
      codigo: "DP-0001",
      titulo,
      estado: "activa",
      fotos: Array.from({ length: n }, (_, i) => ({ url: `https://x.supabase.co/f${i}.jpg`, mejorada_url: `https://x/m${i}.jpg` })),
    }) as unknown as Propiedad;

  function ctxFalso() {
    const marcas = new Set<string>();
    const imagen = vi.fn(async () => "wamid");
    const ctx = {
      corredor: { id: "c1", whatsapp_phone_number_id: "P" },
      conversacion: { id: "conv1" },
      telefonoCliente: "+50688880001",
      log: vi.fn(),
      uso: vi.fn(async () => {}),
      unaVez: vi.fn(async (clave: string) => (marcas.has(clave) ? false : (marcas.add(clave), true))),
      deps: { whatsapp: { imagen }, repo: { guardarMensaje: vi.fn(async () => "m") } },
    } as unknown as Contexto;
    return { ctx, imagen };
  }

  it("manda máximo 6 originales y no repite la misma casa al mismo chat", async () => {
    const { ctx, imagen } = ctxFalso();
    expect(await mandarFotosDeCasa(ctx, [casa(20)], "dp-0001")).toBe(MAX_FOTOS_CLIENTE);
    expect(MAX_FOTOS_CLIENTE).toBe(6);
    const urls = imagen.mock.calls.map((c) => (c as unknown as string[])[2]);
    expect(urls.every((u) => !u.includes("/m"))).toBe(true);
    expect(await mandarFotosDeCasa(ctx, [casa(20)], "DP-0001")).toBe(0);
    expect(imagen).toHaveBeenCalledTimes(6);
  });

  it("si una foto falla, no salen las demás", async () => {
    const { ctx, imagen } = ctxFalso();
    imagen.mockResolvedValueOnce("w1").mockRejectedValueOnce(new ErrorWhatsApp(400, 131053));
    expect(await mandarFotosDeCasa(ctx, [casa(6)], "DP-0001")).toBe(1);
    expect(imagen).toHaveBeenCalledTimes(2);
  });

  it("BUG: la leyenda de la primera foto parte un emoji al cortar en 200", () => {
    const l = leyendaFotos({ titulo: `${"a".repeat(199)}🏡🏡 Escazú`, codigo: "DP-0001" });
    expect(SUSTITUTO_HUERFANO.test(l)).toBe(false);
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe("reintentos de envío", () => {
  afterEach(() => vi.unstubAllGlobals());
  function conRespuestas(respuestas: { status: number; body: unknown }[]) {
    const f = vi.fn(async () => {
      const r = respuestas.shift() ?? { status: 200, body: { messages: [{ id: "ok" }] } };
      return new Response(JSON.stringify(r.body), { status: r.status });
    });
    vi.stubGlobal("fetch", f);
    const esperas: number[] = [];
    const env = crearEnviadorWhatsApp("tok", { dormir: async (ms) => void esperas.push(ms) });
    return { f, esperas, env };
  }

  it("lo pasajero (5xx, 130429, 131056) se reintenta 2 veces con 1,5 s y 4 s y luego se rinde", async () => {
    for (const r of [{ status: 500, body: {} }, { status: 400, body: { error: { code: 130429 } } }, { status: 400, body: { error: { code: 131056 } } }]) {
      const t = conRespuestas([r, r, r, r]);
      await expect(t.env.texto("P", "+506", "hola")).rejects.toBeInstanceOf(ErrorWhatsApp);
      expect(t.f).toHaveBeenCalledTimes(3);
      expect(t.esperas).toEqual([1500, 4000]);
      vi.unstubAllGlobals();
    }
  });

  it("lo permanente (24 h, número sin WhatsApp, plantilla, llave) no se reintenta", async () => {
    for (const code of [131047, 131026, 132001, 190, 100]) {
      const t = conRespuestas([{ status: 400, body: { error: { code } } }]);
      await expect(t.env.texto("P", "+506", "hola")).rejects.toMatchObject({ codigo: code });
      expect(t.f).toHaveBeenCalledTimes(1);
      vi.unstubAllGlobals();
    }
    expect(esErrorTransitorio(new ErrorWhatsApp(0, undefined))).toBe(false);
  });

  it("pasajero y luego bien: devuelve el id al segundo intento", async () => {
    const t = conRespuestas([{ status: 503, body: {} }]);
    expect(await t.env.imagen("P", "+506", "https://x/f.jpg", "")).toBe("ok");
    expect(t.f).toHaveBeenCalledTimes(2);
  });

  it("interactivo inválido no llega a Meta (400 permanente, sin reintento)", async () => {
    const t = conRespuestas([]);
    await expect(t.env.interactivo!("P", "+506", { tipo: "botones", cuerpo: "", botones: [] })).rejects.toMatchObject({ status: 400 });
    expect(t.f).not.toHaveBeenCalled();
  });

  it("la plantilla manda cada parámetro aplanado (sin saltos) aunque traiga 5000 caracteres", async () => {
    const t = conRespuestas([]);
    await t.env.plantilla("P", "+506", "aviso", [armarAviso({ titulo: "X", mensaje: LARGO, queHacer: "a\nb" })]);
    const cuerpo = JSON.parse((t.f.mock.calls[0] as unknown as [string, { body: string }])[1].body);
    const texto: string = cuerpo.template.components[0].parameters[0].text;
    expect(texto).not.toMatch(/[\n\t]/);
    expect(texto.length).toBeLessThanOrEqual(900);
  });
});
