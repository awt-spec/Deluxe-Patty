// QA swarm, ronda 2: límites de WhatsApp/Meta y de archivos.
// Las pruebas "BUG: …" fallan hoy y muestran un defecto; las demás son regresión de límites que sí se cumplen.
import { afterEach, describe, expect, it, vi } from "vitest";
import { LIMITES_INTERACTIVO, normalizarInteractivo, textoDeInteractivo, type MensajeLista } from "../../lib/whatsapp/interactivo";
import { ordenarParaWhatsApp } from "../../lib/whatsapp/formato";
import { ErrorWhatsApp, crearEnviadorWhatsApp, limpiarParametro } from "../../lib/whatsapp/enviar";
import { mandarFotosDeCasa } from "../../lib/asistente/fotos-casa";
import { crearIdVisita, leerIdVisita } from "../../lib/agenda/id-visita";
import { enviarNotaDeVozComoCorredor, enviarAdjuntosComoCorredor } from "../../lib/panel/acciones";
import type { Contexto, Dependencias } from "../../lib/asistente/contexto";
import type { Corredor, Propiedad } from "../../lib/datos/tipos";

const cp = (s: string) => Array.from(s).length;
const LARGO = "Casa en Escazú 🏊‍♀️ con vista 🇨🇷 y ñ ".repeat(140); // ~5000 caracteres con emojis y tildes combinadas

// ---------------------------------------------------------------------------------------------------------------
// Fetch falso de Meta: respuestas en orden y lo que se mandó.
function metaFalsa(respuestas: { status: number; body: unknown }[]) {
  const f = vi.fn(async (_url: string, _init?: RequestInit) => {
    const r = respuestas.shift() ?? { status: 200, body: { messages: [{ id: "wamid.ok" }], id: "media.ok" } };
    return new Response(JSON.stringify(r.body), { status: r.status });
  });
  vi.stubGlobal("fetch", f);
  const esperas: number[] = [];
  const env = crearEnviadorWhatsApp("tok", { dormir: async (ms) => void esperas.push(ms) });
  return { f, esperas, env };
}

// ---------------------------------------------------------------------------------------------------------------
describe("ordenarParaWhatsApp: URLs y cifras", () => {
  it("un enlace markdown cuya etiqueta es otra URL deja solo la URL destino, intacta", () => {
    expect(ordenarParaWhatsApp("[https://x.co/a_b](https://x.co/a_b?r=1)")).toBe("https://x.co/a_b?r=1");
  });

  it("URLs con _, *, ~ y emojis alrededor no cambian (5000 caracteres)", () => {
    const url = "https://deluxe.cr/casas/escazu_lujo*2~3?x=__1__";
    const t = `${LARGO}\n**Véala:** ${url} 🏡`;
    expect(ordenarParaWhatsApp(t)).toContain(url);
  });

  it("BUG: con dos enlaces seguidos, la URL de la etiqueta del segundo pierde su '_' (URL.test global deja lastIndex viejo)", () => {
    const t = "Mire [https://deluxe.cr/casas/escazu-de-lujo-1](https://deluxe.cr/c/1) y [https://x.co/a_b](https://x.co/a_b?r=1)";
    const r = ordenarParaWhatsApp(t);
    // El mismo enlace solo sale bien ("https://x.co/a_b?r=1"); detrás de otro sale "https://x.co/ab: …", una URL rota.
    expect(r).not.toContain("https://x.co/ab");
    expect(r).toBe("Mire https://deluxe.cr/c/1 y https://x.co/a_b?r=1");
  });

  it("tabla de 2 columnas con cabecera 'Dato | Valor': las filas quedan como • dato: valor", () => {
    expect(ordenarParaWhatsApp("| Dato | Valor |\n|---|---|\n| Precio | $250.000 |\n| Cuartos | 3 |")).toBe("• Precio: $250.000\n• Cuartos: 3");
  });

  it("BUG: tabla de 2 columnas sin cabecera de rótulos: la primera fila (con el precio) desaparece", () => {
    const r = ordenarParaWhatsApp("| Precio | $250.000 |\n|---|---|\n| Cuartos | 3 |");
    expect(r).toContain("$250.000");
  });

  it("BUG: tabla de varias columnas: la fila de cabecera con el código de la casa se pierde", () => {
    const r = ordenarParaWhatsApp("| Casa DP-1 | $300.000 | 3 cuartos |\n|---|---|---|\n| Escazú | 200 m² | 2 baños |");
    expect(r).toContain("DP-1");
  });

  it("idempotente con enlaces, tablas, emojis y 5000 caracteres", () => {
    const t = `${LARGO}\n| a | b |\n|---|---|\n| 1 | 2 |\n[ver](https://x.co/a_b) **$1.000**`;
    const a = ordenarParaWhatsApp(t);
    expect(ordenarParaWhatsApp(a)).toBe(a);
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe("limpiarParametro y plantillas", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("une líneas con ' · ', quita viñetas y tabuladores, ≤ 900", () => {
    expect(limpiarParametro("• uno\n\t◦ dos\r\ntres")).toBe("uno · dos · tres");
    expect(limpiarParametro(LARGO).length).toBeLessThanOrEqual(900);
  });

  it("BUG: un parámetro vacío (o solo viñetas/espacios) sale como texto vacío y Meta rechaza la plantilla", async () => {
    const t = metaFalsa([]);
    await t.env.plantilla("P", "+50688880000", "aviso", ["Cliente nuevo", "•  \n ◦ "]);
    const cuerpo = JSON.parse((t.f.mock.calls[0][1] as RequestInit).body as string);
    const textos: string[] = cuerpo.template.components[0].parameters.map((p: { text: string }) => p.text);
    expect(textos.every((x) => x.trim().length > 0)).toBe(true);
  });

  it("BUG: deja pasar tabulador vertical, salto de página y NEL (U+000B, U+000C, U+0085), que son saltos", () => {
    for (const c of ["\u000b", "\u000c", "\u0085"]) {
      expect(limpiarParametro(`Visita${c}mañana`)).not.toMatch(/[\u000b\u000c\u0085]/);
    }
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe("normalizarInteractivo: ids de lista", () => {
  const lista = (id: string): MensajeLista => ({ tipo: "lista", cuerpo: "Horarios", boton: "Ver", secciones: [{ filas: [{ id, titulo: "Lunes 9:00" }] }] });

  it("los ids que arma el código para visitas caben de sobra (≤ 200) y se leen de vuelta", () => {
    const id = crearIdVisita({ propiedadId: "a".repeat(64), inicio: new Date("2026-12-23T15:00:00Z"), reemplazaCitaId: "b".repeat(64) });
    expect(id.length).toBeLessThanOrEqual(200);
    expect(leerIdVisita(id)?.reemplazaCitaId).toBe("b".repeat(64));
    // Un segmento con datos raros (teléfono con +, espacios, emoji) no entra al id.
    expect(crearIdVisita({ propiedadId: "+506 8888 🏡", inicio: new Date(0) })).toBe("vis:-:0");
  });

  it("lista con 5000 caracteres de cuerpo y 30 filas: ≤ 4096, ≤ 10 filas, títulos ≤ 24 y descripción ≤ 72", () => {
    const m = normalizarInteractivo({
      tipo: "lista",
      cuerpo: LARGO,
      boton: LARGO,
      secciones: [{ titulo: LARGO, filas: Array.from({ length: 30 }, (_, i) => ({ id: `f${i}`, titulo: `🇨🇷 ${LARGO}`, descripcion: LARGO })) }],
    }) as MensajeLista;
    expect(cp(m.cuerpo)).toBeLessThanOrEqual(LIMITES_INTERACTIVO.cuerpoLista);
    expect(cp(m.boton)).toBeLessThanOrEqual(20);
    const filas = m.secciones.flatMap((s) => s.filas);
    expect(filas.length).toBe(10);
    expect(filas.every((f) => cp(f.titulo) <= 24 && cp(f.descripcion ?? "") <= 72)).toBe(true);
    expect(textoDeInteractivo(m)).toContain("10. ");
  });

  it("BUG: acepta ids de fila de 201 a 256 caracteres, y Meta corta los de fila de lista en 200", () => {
    const m = normalizarInteractivo(lista(`vis:${"x".repeat(220)}`));
    // Meta (Cloud API, objeto row): "id — máximo 200 caracteres"; 256 es el límite de los botones de respuesta.
    expect(m === null || (m as MensajeLista).secciones.every((s) => s.filas.every((f) => f.id.length <= 200))).toBe(true);
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe("reintentos: subida de la nota de voz", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("el envío del audio (ya subido) reintenta lo pasajero", async () => {
    const t = metaFalsa([{ status: 200, body: { id: "media1" } }, { status: 503, body: {} }]);
    expect(await t.env.audio!("P", "+506", new Uint8Array(200), "audio/ogg")).toBe("wamid.ok");
    expect(t.esperas).toEqual([1500]);
  });

  it("BUG: la subida a /media no reintenta un 503 pasajero: la nota de voz falla al primer tropiezo", async () => {
    const t = metaFalsa([{ status: 503, body: {} }]);
    await expect(t.env.audio!("P", "+506", new Uint8Array(200), "audio/ogg")).resolves.toBe("wamid.ok");
  });

  it("lo permanente en la subida no se reintenta", async () => {
    const t = metaFalsa([{ status: 400, body: { error: { code: 131053 } } }]);
    await expect(t.env.audio!("P", "+506", new Uint8Array(200), "audio/ogg")).rejects.toBeInstanceOf(ErrorWhatsApp);
    expect(t.f).toHaveBeenCalledTimes(1);
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe("fotos de una casa: falla y 24 h", () => {
  const casa: Propiedad = {
    id: "p1",
    codigo: "DP-0001",
    titulo: "Casa 🏡 en Escazú",
    estado: "activa",
    fotos: Array.from({ length: 9 }, (_, i) => ({ url: `https://x.supabase.co/f${i}.jpg` })),
  } as unknown as Propiedad;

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

  it("casa vendida, de otro corredor o código inventado: no sale nada", async () => {
    const { ctx, imagen } = ctxFalso();
    expect(await mandarFotosDeCasa(ctx, [{ ...casa, estado: "vendida" } as Propiedad], "DP-0001")).toBe(0);
    expect(await mandarFotosDeCasa(ctx, [casa], "DP-9999")).toBe(0);
    expect(await mandarFotosDeCasa(ctx, [casa], "🏡".repeat(2000))).toBe(0);
    expect(imagen).not.toHaveBeenCalled();
  });

  it("BUG: si la primera foto falla (Meta caído), la casa queda bloqueada 24 h para ese chat sin haber mandado ninguna", async () => {
    const { ctx, imagen } = ctxFalso();
    imagen.mockRejectedValueOnce(new ErrorWhatsApp(503, undefined));
    expect(await mandarFotosDeCasa(ctx, [casa], "DP-0001")).toBe(0);
    // El cliente las vuelve a pedir un minuto después y Meta ya respondió: deberían salir.
    expect(await mandarFotosDeCasa(ctx, [casa], "DP-0001")).toBe(6);
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe("nota de voz y adjuntos al cliente: 5 min y ventana", () => {
  const corredor = { id: "c1", whatsapp_phone_number_id: "P" } as unknown as Corredor;
  function ogg(bytes: number): Uint8Array {
    const d = new Uint8Array(bytes);
    d.set(new TextEncoder().encode("OggS"), 0);
    d.set(new TextEncoder().encode("OpusHead"), 28);
    return d;
  }
  function deps(ultimo: string | null) {
    const audio = vi.fn(async () => "wamid");
    const imagen = vi.fn(async () => "wamid");
    const documento = vi.fn(async () => "wamid");
    const d = {
      ahora: () => new Date("2026-12-22T12:00:00Z"),
      whatsapp: { audio, imagen, documento },
      repo: {
        conversacionConContacto: vi.fn(async () => ({ telefono: "+50688880001", control: "asistente", ultimo_mensaje_cliente_at: ultimo })),
        guardarMensaje: vi.fn(async () => "m"),
        registrarUso: vi.fn(async () => {}),
        actualizarConversacion: vi.fn(async () => {}),
      },
    } as unknown as Dependencias;
    return { d, audio, imagen, documento };
  }

  it("nota de voz de 4 MB exactos pasa; un byte más no, sin llamar a WhatsApp", async () => {
    const a = deps("2026-12-22T11:00:00Z");
    expect((await enviarNotaDeVozComoCorredor(a.d, corredor, "conv", ogg(4 * 1024 * 1024), "audio/ogg", 60)).ok).toBe(true);
    const b = deps("2026-12-22T11:00:00Z");
    expect((await enviarNotaDeVozComoCorredor(b.d, corredor, "conv", ogg(4 * 1024 * 1024 + 1), "audio/ogg", 60)).ok).toBe(false);
    expect(b.audio).not.toHaveBeenCalled();
  });

  it("nota de voz con la ventana de 24 h cerrada no sale", async () => {
    const a = deps("2026-12-21T11:59:00Z");
    expect((await enviarNotaDeVozComoCorredor(a.d, corredor, "conv", ogg(5000), "audio/ogg", 10)).ok).toBe(false);
    expect(a.audio).not.toHaveBeenCalled();
  });

  it("BUG: el servidor deja pasar una nota de voz de 20 minutos (solo mira los 4 MB, no los 5 min)", async () => {
    const a = deps("2026-12-22T11:00:00Z");
    const r = await enviarNotaDeVozComoCorredor(a.d, corredor, "conv", ogg(3_000_000), "audio/ogg", 20 * 60);
    expect(r.ok).toBe(false);
    expect(a.audio).not.toHaveBeenCalled();
  });

  it("adjuntos: pie con 5000 caracteres y emojis se rechaza antes de mandar; con la ventana cerrada no sale", async () => {
    const a = deps("2026-12-22T11:00:00Z");
    const r = await enviarAdjuntosComoCorredor(a.d, corredor, "conv", [{ clase: "imagen", url: "https://x/f.jpg", nombre: "f" }], LARGO);
    expect(r.ok).toBe(false);
    expect(a.imagen).not.toHaveBeenCalled();
    const b = deps(null);
    expect((await enviarAdjuntosComoCorredor(b.d, corredor, "conv", [{ clase: "pdf", url: "https://x/a.pdf", nombre: "a.pdf" }], "")).ok).toBe(false);
    expect(b.documento).not.toHaveBeenCalled();
  });
});
