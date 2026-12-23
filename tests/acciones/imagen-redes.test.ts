// La imagen para redes de una casa (ruta /panel/propiedades/<id>/redes/imagen), dibujada de verdad: se revisa el píxel del
// centro de la foto. Una foto WebP dejaba ese espacio en blanco y una que no se podía leer cortaba la respuesta a medias.
import { NextRequest } from "next/server";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hexARgb, legibleSobre } from "@/lib/redes/estilo-video";
import { ID, estado, supabaseFalso, type SupabaseFalso } from "./entorno";

vi.mock("next/navigation", () => import("./mocks/navegacion"));
vi.mock("@/lib/panel/sesion", () => import("./mocks/sesion"));

const { GET } = await import("@/app/panel/propiedades/[id]/redes/imagen/route");

const BASE = "https://datos.ejemplo.com";
const FOTO = `${BASE}/storage/v1/object/public/fotos/${ID.deluxe}/${ID.casa}/originales/web-1.webp`;
const LOGO = "https://marca.ejemplo.com/logo";
const AZUL = { r: 20, g: 60, b: 200 };
const ROJO = { r: 200, g: 30, b: 30 };

const lisa = (background: typeof AZUL, width = 300, height = 200) => sharp({ create: { width, height, channels: 3, background } });
const foto = (tipo: "webp" | "jpeg" | "png") => lisa(AZUL).toFormat(tipo).toBuffer();

/** Lo que contestan el Storage con la foto y el sitio del logo; las demás direcciones quedan anotadas y fallan. */
let alPedirFoto: () => Promise<Response>;
let alPedirLogo: () => Promise<Response>;
let pedidos: string[];

beforeEach(() => {
  pedidos = [];
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", BASE);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (u: string | URL | Request) => {
      const url = String(u instanceof Request ? u.url : u);
      pedidos.push(url);
      if (url === FOTO) return alPedirFoto();
      if (url === LOGO) return alPedirLogo();
      throw new TypeError("sin red");
    }),
  );
  vi.spyOn(console, "error").mockImplementation(() => {});
  const propiedad = (id: string, corredor_id: string) => ({
    id,
    corredor_id,
    codigo: "DP-1A2B3C",
    titulo: "Casa de prueba",
    operacion: "venta",
    tipo: "casa",
    precio: 185000000,
    moneda: "CRC",
    zona: "Escazú",
    canton: "Escazú",
    habitaciones: 3,
    banos: 2.5,
    m2_construccion: 228,
    m2_terreno: null,
    fotos: [{ url: FOTO, orden: 1 }],
  });
  estado.sesion = {
    corredor: { id: ID.deluxe, activo: true, nombre: "Corredora Uno", marca: null, whatsapp_numero: null },
    usuario: { id: ID.usuario, email: "corredora@ejemplo.com" },
    supabase: supabaseFalso({ propiedades: [propiedad(ID.casa, ID.deluxe), propiedad(ID.casaAjena, ID.otro)] }),
  };
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.doUnmock("sharp");
  vi.resetModules();
});

const pedir = (id = ID.casa, extra = "", ruta = GET) =>
  ruta(new NextRequest(`http://localhost/panel/propiedades/${id}/redes/imagen?formato=cuadrado${extra}`), { params: Promise.resolve({ id }) });
const contesta = (cuerpo: BodyInit, estadoHttp = 200) => async () => new Response(cuerpo, { status: estadoHttp });

/** El color de un punto de la imagen terminada (la foto va de 0 a 640; el logo, abajo a la izquierda). */
async function color(png: ArrayBuffer, left: number, top: number) {
  const [r, g, b] = await sharp(Buffer.from(png)).extract({ left, top, width: 1, height: 1 }).removeAlpha().raw().toBuffer();
  return { r, g, b };
}
function esperarColor(c: typeof AZUL, esperado: typeof AZUL) {
  const distancia = Math.max(...(["r", "g", "b"] as const).map((k) => Math.abs(c[k] - esperado[k])));
  expect(distancia, `salió ${JSON.stringify(c)}`).toBeLessThanOrEqual(8);
}
const conLogo = () => {
  const colores = { principal: "#D4AF6A", soporte: "#B89968", profundo: "#1A1308", base: "#F5F0E8" };
  estado.sesion!.corredor.marca = { nombre: "Marca", logoSobreProfundo: LOGO, colores, eslogan: null, firma: null };
};

describe("imagen para redes", () => {
  it.each(["webp", "jpeg", "png"] as const)("con una foto %s se ve la foto", async (tipo) => {
    const bytes = await foto(tipo);
    alPedirFoto = contesta(new Uint8Array(bytes));
    const r = await pedir();
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("image/png");
    esperarColor(await color(await r.arrayBuffer(), 540, 320), AZUL);
  });

  it("si la base no contesta no dice que la casa no es suya: pide intentarlo otra vez y avisa a soporte", async () => {
    const lectura = { select: () => lectura, eq: () => lectura, maybeSingle: async () => ({ data: null, error: { code: "57014" } }) };
    estado.sesion!.supabase.from = (() => lectura) as unknown as SupabaseFalso["from"];
    const r = await pedir();
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ motivo: "sin_datos", error: "No pude leer la casa. Prueba otra vez en un momento." });
    expect(vi.mocked(console.error).mock.calls.flat().join(" ")).toContain("error_imagen_redes");
    expect(pedidos).toEqual([]);
  });

  it("una foto que el teléfono guardó de cabeza sale derecha", async () => {
    // Arriba azul y abajo rojo, con la marca de «gírala 180°»: derecha, el rojo queda arriba.
    const abajo = await lisa(ROJO, 1080, 320).png().toBuffer();
    const bytes = await lisa(AZUL, 1080, 640).composite([{ input: abajo, left: 0, top: 320 }]).jpeg().withMetadata({ orientation: 3 }).toBuffer();
    alPedirFoto = contesta(new Uint8Array(bytes));
    const png = await (await pedir()).arrayBuffer();
    esperarColor(await color(png, 540, 100), ROJO);
    esperarColor(await color(png, 540, 540), AZUL);
  });

  it("un logo WebP también se ve, y uno que no abre no tumba la imagen (va el nombre del corredor)", async () => {
    conLogo();
    const [bytes, logo] = [await foto("jpeg"), await lisa(ROJO, 300, 104).webp().toBuffer()];
    alPedirFoto = contesta(new Uint8Array(bytes));
    alPedirLogo = contesta(new Uint8Array(logo));
    esperarColor(await color(await (await pedir()).arrayBuffer(), 200, 1015), ROJO);
    alPedirLogo = async () => new Response("no", { status: 404 });
    const sinLogo = await pedir();
    expect(sinLogo.status).toBe(200);
    esperarColor(await color(await sinLogo.arrayBuffer(), 540, 320), AZUL);
  });

  it("el precio en colones se dibuja con las letras del proyecto, sin pedir nada a internet", async () => {
    const bytes = await foto("jpeg");
    alPedirFoto = contesta(new Uint8Array(bytes));
    await (await pedir()).arrayBuffer();
    expect(pedidos).toEqual([FOTO]);
  });

  it("?precio=no quita el precio y ?titulo= cambia el título, sin pedir nada a internet", async () => {
    const bytes = await foto("jpeg");
    alPedirFoto = contesta(new Uint8Array(bytes));
    const dibujar = async (extra = "") => Buffer.from(await (await pedir(ID.casa, extra)).arrayBuffer());
    // El precio es lo único en ese color entre la foto y la franja del logo: el principal, oscurecido para que se lea sobre el fondo.
    const delPrecio = hexARgb(legibleSobre("#00A884", "#FFFFFF", "#111B21", 4.5));
    const conColorDelPrecio = async (png: Buffer) => {
      const puntos = await sharp(png).extract({ left: 0, top: 640, width: 1080, height: 310 }).removeAlpha().raw().toBuffer();
      let n = 0;
      for (let i = 0; i < puntos.length; i += 3) if (delPrecio.every((v, k) => Math.abs(puntos[i + k] - v) < 20)) n++;
      return n;
    };
    const normal = await dibujar();
    expect(await conColorDelPrecio(normal)).toBeGreaterThan(200);
    expect(await conColorDelPrecio(await dibujar("&precio=no"))).toBe(0);
    expect((await dibujar(`&titulo=${encodeURIComponent("Vista al valle 🌿")}`)).equals(normal)).toBe(false);
    // Un número que no es de la ficha no se dibuja: queda el título de la ficha.
    expect((await dibujar(`&titulo=${encodeURIComponent("Solo $1.000")}`)).equals(normal)).toBe(true);
    expect([...new Set(pedidos)]).toEqual([FOTO]);
  });

  it("descargar manda el archivo con el código de la casa", async () => {
    const bytes = await foto("jpeg");
    alPedirFoto = contesta(new Uint8Array(bytes));
    expect((await pedir(ID.casa, "&descargar=1")).headers.get("content-disposition")).toBe('attachment; filename="DP-1A2B3C-cuadrado.png"');
  });

  it.each([
    ["el Storage no la encuentra", async () => new Response("no", { status: 404 }), 502, "no_se_pudo_bajar"],
    ["se cae la red", async () => Promise.reject(new TypeError("sin red")), 502, "no_se_pudo_bajar"],
    ["pesa demasiado", async () => new Response(new Uint8Array(15 * 1024 * 1024 + 1)), 413, "muy_pesada"],
    ["no es una foto", async () => new Response("<html>hola</html>"), 422, "no_es_foto"],
    ["está dañada", async () => new Response(new Uint8Array((await foto("jpeg")).subarray(0, 200))), 422, "danada"],
  ] as [string, () => Promise<Response>, number, string][])("si %s, contesta un error que la pantalla puede explicar", async (_que, respuesta, status, motivo) => {
    alPedirFoto = respuesta;
    const r = await pedir(ID.casa, "&descargar=1");
    expect(r.status).toBe(status);
    expect(r.headers.get("content-disposition")).toBeNull();
    const cuerpo = (await r.json()) as { error: string; motivo: string };
    expect(cuerpo.motivo).toBe(motivo);
    expect(cuerpo.error).toMatch(/^[A-ZÁÉÍÓÚ].+\.$/);
  });

  it("sin el conversor, una foto JPG se sigue viendo y una WebP da el motivo en vez de un cuadro en blanco", async () => {
    vi.resetModules();
    vi.doMock("sharp", () => {
      throw new Error("no está");
    });
    const { GET: sinConversor } = await import("@/app/panel/propiedades/[id]/redes/imagen/route");
    const [jpeg, webp] = [await foto("jpeg"), await foto("webp")];
    alPedirFoto = contesta(new Uint8Array(jpeg));
    expect((await pedir(ID.casa, "", sinConversor)).status).toBe(200);
    alPedirFoto = contesta(new Uint8Array(webp));
    const r = await pedir(ID.casa, "", sinConversor);
    expect(r.status).toBe(422);
    expect(await r.json()).toMatchObject({ motivo: "sin_conversor" });
  });

  it("sin fotos lo dice, y con la casa de otro corredor no pide nada", async () => {
    estado.sesion!.supabase.tablas.propiedades[0].fotos = [];
    const r = await pedir();
    expect(r.status).toBe(404);
    expect(await r.json()).toMatchObject({ motivo: "sin_fotos" });
    expect((await pedir(ID.casaAjena)).status).toBe(404);
    expect(pedidos).toEqual([]);
  });
});
