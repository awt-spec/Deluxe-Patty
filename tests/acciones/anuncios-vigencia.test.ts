import { revalidatePath } from "next/cache";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { sumarDiasIso } from "@/lib/anuncios/vigencia";
import { diaEn } from "@/lib/formato";
import { aFormulario, type Resultado } from "@/lib/panel/resultado";
import { BaseMemoria } from "./base-memoria";
import { ID, estado, formulario, redirigeA } from "./entorno";

// Vigencia de un anuncio de Encuentra24 (app/panel/anuncios/acciones.ts): renovarlo, cambiar la fecha, pausarlo, reactivarlo y
// quitarlo. Se comprueba con la sesión del corredor que es suyo; el cambio lo hace el backend con su corredor_id y, si salió mal,
// se deshace sin pisar lo que se haya cambiado después.

vi.mock("next/navigation", () => import("./mocks/navegacion"));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => import("./mocks/headers"));
vi.mock("@/lib/panel/sesion", () => import("./mocks/sesion"));
vi.mock("@/lib/supabase/admin", () => import("./mocks/admin"));

const { renovarAnuncio, cambiarVencimiento, pausarAnuncio, reactivarAnuncio, quitarAnuncio, deshacerAnuncio } = await import("@/app/panel/anuncios/acciones");
const TODAS = { renovarAnuncio, cambiarVencimiento, pausarAnuncio, reactivarAnuncio, quitarAnuncio, deshacerAnuncio };

const A = "80000000-0000-4000-8000-000000000001";
const AJENO = "80000000-0000-4000-8000-000000000002";
const BORRADOR = "80000000-0000-4000-8000-000000000003";
const CASA = "81000000-0000-4000-8000-000000000001";
const AVISO = "2026-12-08T10:00:00.123456+00:00";

const hoy = () => diaEn("America/Costa_Rica");
const masDias = (n: number) => sumarDiasIso(hoy(), n);
let base: BaseMemoria;

function armar(anuncio: Record<string, unknown> = {}, casa: Record<string, unknown> = {}) {
  const fila = (id: string, corredor_id: string, x: Record<string, unknown> = {}) => ({
    id,
    corredor_id,
    propiedad_id: CASA,
    titulo: "Casa en Escazú",
    referencia: "A1B2C3",
    estado: "activo",
    e24_id: `e-${id}`,
    url: "https://www.encuentra24.com/costa-rica-es/1",
    vence_en: masDias(10),
    aviso_vencimiento_enviado_at: AVISO,
    ...x,
  });
  base = new BaseMemoria(
    {
      anuncios_e24: [
        fila(A, ID.deluxe, anuncio),
        fila(AJENO, ID.otro),
        fila(BORRADOR, ID.deluxe, { estado: "borrador", vence_en: null, e24_id: null, url: null, aviso_vencimiento_enviado_at: null }),
      ],
      propiedades: [{ id: CASA, corredor_id: ID.deluxe, codigo: "DLX-1", titulo: "Casa", estado: "activa", ...casa }],
    },
    ID.deluxe,
  );
  estado.admin = base.backend;
  estado.sesion = {
    corredor: { id: ID.deluxe, activo: true, zona_horaria: "America/Costa_Rica" },
    usuario: { id: ID.usuario, email: "patricia@ejemplo.com" },
    supabase: base.sesion,
  };
}
const anuncio = (id = A) => base.tablas.anuncios_e24.find((a) => a.id === id)!;
const enlaceDeLaCasa = () => base.tablas.propiedades[0].url_e24;
/** Lo guardado, sin la hora de la última escritura (la pone la base). */
const guardado = (id = A) => Object.fromEntries(Object.entries(anuncio(id)).filter(([columna]) => columna !== "updated_at"));
function bienDe(r: Resultado) {
  if (!r.ok) throw new Error(`Salió mal: ${r.error}`);
  return r;
}
function malDe(r: Resultado) {
  if (r.ok) throw new Error(`Salió bien: ${r.aviso}`);
  return r;
}
const deshacer = (r: Resultado) => deshacerAnuncio(aFormulario(bienDe(r).deshacer!));

beforeEach(() => {
  vi.mocked(revalidatePath).mockClear();
  armar();
});

describe("Ya lo renové", () => {
  it("deja el anuncio publicado, 30 días desde hoy y con el aviso por mandar; Deshacer lo devuelve igual", async () => {
    armar({ estado: "vencido", vence_en: masDias(-15) });
    const antes = guardado();
    const r = await renovarAnuncio(formulario({ id: A }));
    expect(bienDe(r).aviso).toMatch(/^Listo: el anuncio vence el \d+ de \p{L}+( de \d{4})?\.$/u);
    expect(anuncio()).toMatchObject({ estado: "activo", vence_en: masDias(30), aviso_vencimiento_enviado_at: null });
    expect(vi.mocked(revalidatePath).mock.calls.map((c) => c[0])).toEqual(["/panel/anuncios", `/panel/anuncios/${A}/publicar`, "/panel"]);
    expect(bienDe(await deshacer(r)).aviso).toBe("Listo: el anuncio quedó como estaba.");
    // También el aviso de vencimiento, con su hora exacta: si no, el cron lo volvería a mandar.
    expect(guardado()).toEqual(antes);
  });

  it("por 90 o 180 días si así lo pagó; otro plazo no", async () => {
    bienDe(await renovarAnuncio(formulario({ id: A, dias: "180" })));
    expect(anuncio().vence_en).toBe(masDias(180));
    expect(malDe(await renovarAnuncio(formulario({ id: A, dias: "45" })))).toMatchObject({ error: "Elige 30, 90 o 180 días.", campo: "dias" });
    expect(anuncio().vence_en).toBe(masDias(180));
  });

  it("nunca lo acorta sin preguntar", async () => {
    armar({ vence_en: masDias(113) });
    const r = malDe(await renovarAnuncio(formulario({ id: A, dias: "30" })));
    expect(r).toMatchObject({ seguir: "Dejarlo en 30 días" });
    expect(r.error).toMatch(/^Ya vence más tarde, el .+: con 30 días quedaría en el .+\.$/);
    expect(anuncio().vence_en).toBe(masDias(113));
    bienDe(await renovarAnuncio(formulario({ id: A, dias: "30", seguro: "si" })));
    expect(anuncio().vence_en).toBe(masDias(30));
  });

  it("si la casa ya se vendió, pregunta: lo que toca es quitar el anuncio", async () => {
    armar({}, { estado: "vendida" });
    expect(malDe(await renovarAnuncio(formulario({ id: A })))).toEqual({
      ok: false,
      error: "Esta casa ya se vendió: lo que toca es quitar el anuncio de Encuentra24.",
      seguir: "Renovarlo igual",
    });
    expect(base.escrituras).toEqual([]);
  });

  it("renovado dos veces el mismo día no cambia nada ni ofrece deshacer", async () => {
    bienDe(await renovarAnuncio(formulario({ id: A })));
    const escritas = base.escrituras.length;
    const r = bienDe(await renovarAnuncio(formulario({ id: A })));
    expect(r.aviso).toMatch(/^Ya estaba renovado: vence el /);
    expect(r.deshacer).toBeUndefined();
    expect(base.escrituras).toHaveLength(escritas);
  });

  it("un anuncio pausado se puede renovar y queda publicado; uno por publicar o quitado, no", async () => {
    armar({ estado: "pausado", vence_en: masDias(-8) });
    bienDe(await renovarAnuncio(formulario({ id: A })));
    expect(anuncio()).toMatchObject({ estado: "activo", vence_en: masDias(30) });
    expect(malDe(await renovarAnuncio(formulario({ id: BORRADOR }))).error).toBe("Ese anuncio todavía no está publicado.");
    // Lo quitó en otra pestaña y en esta todavía se veía: se dice qué pasó y la lista se pone al día.
    armar({ estado: "eliminado" });
    expect(malDe(await renovarAnuncio(formulario({ id: A }))).error).toBe("Ese anuncio ya lo quitaste. Actualicé la lista.");
    expect(revalidatePath).toHaveBeenCalledWith("/panel/anuncios");
  });

  it("sin sesión manda a entrar", async () => {
    estado.sesion = null;
    expect(await redirigeA(renovarAnuncio(formulario({ id: A })))).toBe("/entrar");
  });
});

describe("Cambiar la fecha", () => {
  it("guarda la fecha elegida, deja el aviso por mandar y se puede deshacer", async () => {
    const antes = guardado();
    const r = await cambiarVencimiento(formulario({ id: A, vence_en: masDias(12) }));
    expect(anuncio()).toMatchObject({ estado: "activo", vence_en: masDias(12), aviso_vencimiento_enviado_at: null });
    bienDe(await deshacer(r));
    expect(guardado()).toEqual(antes);
  });

  it("una fecha que ya pasó (dentro del año) lo deja vencido y lo dice; un pausado sigue pausado", async () => {
    expect(bienDe(await cambiarVencimiento(formulario({ id: A, vence_en: masDias(-5) }))).aviso).toMatch(/^Listo: quedó como vencido, desde el /);
    expect(anuncio()).toMatchObject({ estado: "vencido", vence_en: masDias(-5) });
    armar({ estado: "pausado" });
    expect(bienDe(await cambiarVencimiento(formulario({ id: A, vence_en: masDias(-5) }))).aviso).toMatch(/Sigue pausado\.$/);
    expect(anuncio()).toMatchObject({ estado: "pausado", vence_en: masDias(-5) });
  });

  it("rechaza fechas fuera de rango o inválidas en su campo, sin escribir", async () => {
    // El máximo pasó de 120 a 180 días: es el plan más largo de Encuentra24.
    for (const v of [masDias(-366), masDias(181), "", "2026-02-30", "pronto"]) {
      expect(malDe(await cambiarVencimiento(formulario({ id: A, vence_en: v }))).campo).toBe("vence_en");
    }
    expect(base.escrituras).toEqual([]);
  });
});

describe("Pausar, reactivar y quitar", () => {
  it("pausado sale de lo publicado y vuelve con Reactivar", async () => {
    expect(bienDe(await pausarAnuncio(formulario({ id: A }))).aviso).toBe("Quedó pausado. Cuando lo actives en Encuentra24, toca «Reactivarlo».");
    expect(anuncio()).toMatchObject({ estado: "pausado", vence_en: masDias(10) });
    expect(bienDe(await reactivarAnuncio(formulario({ id: A }))).aviso).toMatch(/^Listo: está publicado otra vez y vence el /);
    expect(anuncio().estado).toBe("activo");
  });

  it("reactivar uno que venció mientras estaba pausado no lo da por publicado", async () => {
    armar({ estado: "pausado", vence_en: masDias(-8) });
    expect(bienDe(await reactivarAnuncio(formulario({ id: A }))).aviso).toMatch(/^Quedó como vencido: venció el .+\. Renuévalo en Encuentra24 y toca «Ya lo renové»\.$/);
    expect(anuncio().estado).toBe("vencido");
  });

  it("reactivar el de una casa ya alquilada pregunta antes", async () => {
    armar({ estado: "pausado" }, { estado: "alquilada" });
    expect(malDe(await reactivarAnuncio(formulario({ id: A })))).toMatchObject({
      error: "Esta casa ya se alquiló: lo que toca es quitar el anuncio de Encuentra24.",
      seguir: "Reactivarlo igual",
    });
    expect(anuncio().estado).toBe("pausado");
  });

  it("«Ya lo quité» lo saca de la lista desde publicado, vencido o pausado, y se puede deshacer", async () => {
    for (const desde of ["activo", "vencido", "pausado"]) {
      armar({ estado: desde });
      const antes = guardado();
      const r = await quitarAnuncio(formulario({ id: A }));
      expect(bienDe(r).aviso).toBe("Listo: ya no sale en tus anuncios. Los clientes que trajo siguen en Clientes.");
      expect(anuncio().estado).toBe("eliminado");
      bienDe(await deshacer(r));
      expect(guardado()).toEqual(antes);
    }
  });

  // Ese enlace lo abre el corredor desde la ficha, sale en el sitio y la asistente se lo pasa a los clientes.
  it("al quitarlo, la ficha de la casa deja de llevar su enlace, y Deshacer lo devuelve", async () => {
    const [url, conOtroTitulo, deOtro] = ["casa-en-escazu/31234567", "casa-con-piscina/31234567", "casa-en-escazu/39999999"].map((x) => `https://www.encuentra24.com/costa-rica-es/${x}`);
    for (const url_e24 of [url, conOtroTitulo]) {
      armar({ url, e24_id: "31234567" }, { url_e24 });
      const r = await quitarAnuncio(formulario({ id: A }));
      expect(enlaceDeLaCasa()).toBeNull();
      bienDe(await deshacer(r));
      expect(enlaceDeLaCasa()).toBe(url);
    }
    // El de otro anuncio no se toca, ni al quitar ni al deshacer.
    for (const url_e24 of [deOtro, null]) {
      armar({ url, e24_id: "31234567" }, { url_e24 });
      const r = await quitarAnuncio(formulario({ id: A }));
      expect(enlaceDeLaCasa()).toBe(url_e24);
      bienDe(await deshacer(r));
      expect(enlaceDeLaCasa()).toBe(url_e24);
    }
    expect(base.sinCorredor).toEqual([]);
  });

  it("si el enlace de la ficha no se pudo quitar, lo dice", async () => {
    const url = "https://www.encuentra24.com/costa-rica-es/casa/31234567";
    armar({ url, e24_id: "31234567" }, { url_e24: url });
    base.falla["update propiedades"] = { code: "57014", message: "timeout" };
    expect(bienDe(await quitarAnuncio(formulario({ id: A }))).aviso).toBe("Listo: ya no sale en tus anuncios, pero la ficha de la casa todavía lleva su enlace. Bórralo ahí.");
    expect(anuncio().estado).toBe("eliminado");
  });

  it("uno por publicar también se puede descartar, y vuelve igual al deshacer", async () => {
    const antes = guardado(BORRADOR);
    const r = await quitarAnuncio(formulario({ id: BORRADOR }));
    expect(bienDe(r).aviso).toBe("Listo: descarté ese anuncio por publicar.");
    // La base exige número y dirección de Encuentra24 en todo lo que no es borrador.
    expect(anuncio(BORRADOR)).toMatchObject({ estado: "eliminado", e24_id: `sin-publicar:${BORRADOR}`, url: "https://www.encuentra24.com/costa-rica-es" });
    bienDe(await deshacer(r));
    expect(guardado(BORRADOR)).toEqual(antes);
  });

  it("si mientras tanto se preparó otro para la misma casa, el descartado no vuelve y lo dice", async () => {
    const r = await quitarAnuncio(formulario({ id: BORRADOR }));
    base.tablas.anuncios_e24.push({ ...anuncio(BORRADOR), id: "80000000-0000-4000-8000-000000000009", estado: "borrador", e24_id: null, url: null });
    expect(malDe(await deshacer(r)).error).toBe("Ya hay otro anuncio por publicar de esa casa: usa ese.");
    expect(anuncio(BORRADOR).estado).toBe("eliminado");
  });

  it("no se pausa lo que no está publicado ni se reactiva lo que no está pausado", async () => {
    armar({ estado: "vencido" });
    expect(malDe(await pausarAnuncio(formulario({ id: A }))).error).toBe("Ese anuncio ya no está publicado. Actualicé la lista.");
    expect(malDe(await reactivarAnuncio(formulario({ id: A }))).error).toBe("Ese anuncio ya no está pausado. Actualicé la lista.");
    expect(base.escrituras).toEqual([]);
  });
});

describe("Con dos pantallas a la vez", () => {
  it("si cambió justo antes de guardar, no lo pisa", async () => {
    base.antes["update anuncios_e24"] = () => Object.assign(anuncio(), { estado: "eliminado" });
    expect(malDe(await renovarAnuncio(formulario({ id: A }))).error).toBe("Ese anuncio cambió mientras tanto. Actualicé la lista: vuelve a intentarlo.");
    expect(anuncio()).toMatchObject({ estado: "eliminado", vence_en: masDias(10) });
  });

  it("Deshacer no pisa lo que se hizo después", async () => {
    const r = await pausarAnuncio(formulario({ id: A }));
    bienDe(await renovarAnuncio(formulario({ id: A, dias: "90" })));
    expect(malDe(await deshacer(r)).error).toBe("Ese anuncio cambió después: no lo moví.");
    expect(anuncio()).toMatchObject({ estado: "activo", vence_en: masDias(90) });
  });

  it("Deshacer solo acepta estados y fechas que existen", async () => {
    const r = await pausarAnuncio(formulario({ id: A }));
    const datos = bienDe(r).deshacer!;
    for (const [campo, malo] of [["estado", "eliminado"], ["estado", "borrador"], ["estado", "x"], ["vence_en", "mañana"], ["aviso", "ayer"]]) {
      expect(malDe(await deshacerAnuncio(aFormulario({ ...datos, [campo]: malo }))).error).toBe("No se pudo deshacer. Inténtalo de nuevo.");
    }
    expect(anuncio().estado).toBe("pausado");
  });
});

describe("Lo que no debe pasar", () => {
  it("con datos de otro corredor, o un id raro, ninguna hace nada", async () => {
    for (const [nombre, accion] of Object.entries(TODAS)) {
      const pedido = { vence_en: masDias(10), desde: "activo", desde_vence: masDias(10), estado: "pausado", aviso: "", seguro: "si" };
      expect(malDe(await accion(formulario({ id: AJENO, ...pedido }))).ok, nombre).toBe(false);
      expect(malDe(await accion(formulario({ id: "no-es-un-id", ...pedido }))).ok, nombre).toBe(false);
    }
    expect(base.escrituras).toEqual([]);
    expect(base.sinCorredor).toEqual([]);
  });

  it("si la base falla, lo dice y no promete nada", async () => {
    for (const [accion, pedido] of [
      [renovarAnuncio, { id: A }],
      [cambiarVencimiento, { id: A, vence_en: masDias(12) }],
      [pausarAnuncio, { id: A }],
      [quitarAnuncio, { id: A }],
    ] as const) {
      armar();
      base.falla["update anuncios_e24"] = { code: "57014", message: "timeout" };
      expect(malDe(await accion(formulario(pedido))).error).toBe("No se pudo guardar. Vuelve a intentarlo.");
      armar();
      base.falla["select anuncios_e24"] = { code: "57014", message: "timeout" };
      expect(malDe(await accion(formulario(pedido))).error).toBe("No se pudo guardar. Vuelve a intentarlo.");
    }
  });
});
