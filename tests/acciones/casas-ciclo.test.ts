import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Corredor } from "@/lib/datos/tipos";
import { claveMarca } from "@/lib/crm/casas-marcas";
import type { Resultado } from "@/lib/panel/resultado";
import { claveEstadoPortal } from "@/lib/sitio/marcas-de-estado";
import { dia, hace } from "../casas-base";
import { AHORA, ANA, ANUNCIO, APARTAMENTO, CASA, casasDePrueba, DEL_SITIO, EVA, LUIS, MARCO, MI_NUMERO, OTRA_CASA, PREPARADO, VISITA, type BaseCasas } from "./base-casas";
import { ID, estado, formulario } from "./entorno";

// Vender, reservar, pausar, volver a ofrecer y cambiarle el precio a una casa. La base es de mentira pero con las reglas de la de
// verdad (base-casas.ts); lo que sale por WhatsApp solo se cuenta.

vi.mock("next/navigation", () => import("./mocks/navegacion"));
vi.mock("next/cache", () => import("./mocks/cache"));
vi.mock("next/headers", () => import("./mocks/headers"));
vi.mock("next/server", () => import("./mocks/servidor-next"));
vi.mock("@/lib/panel/sesion", () => import("./mocks/sesion"));
vi.mock("@/lib/supabase/admin", () => import("./mocks/admin"));

const whatsapp = vi.hoisted(() => ({ texto: vi.fn(async (_numero: string, _telefono: string, _texto: string) => "wamid") }));
vi.mock("@/lib/asistente/dependencias", async () => {
  const { crearRepositorioSupabase } = await import("@/lib/datos/repositorio");
  const { estado: e } = await import("./entorno");
  // Como la de verdad: a un corredor inactivo (la demo) nada le sale por WhatsApp.
  const dependenciasPara = (c: Corredor) => ({
    repo: crearRepositorioSupabase(e.admin as never),
    whatsapp: c.activo === false ? { texto: async () => "demo" } : whatsapp,
    registrar: () => {},
  });
  return { dependenciasPara, dependencias: dependenciasPara, alertar: vi.fn(), esperarAlertas: async () => {}, crearMedios: () => ({}) };
});
const sitio = vi.hoisted(() => ({ dice: null as string | null }));
vi.mock("@/lib/sitio/estado-portal", async (original) => {
  const real = await original<typeof import("@/lib/sitio/estado-portal")>();
  const { porQueNoSeOfrece, esCodigoDelSitio } = await import("@/lib/sitio/casa-del-sitio");
  return {
    ...real,
    estadoEnElSitio: async (_db: unknown, _corredor: string, codigo: string) => (esCodigoDelSitio(codigo) ? sitio.dice : null),
    // La de verdad pregunta al sitio por la red: aquí lo contesta `sitio.dice`.
    cambiarEstadoDeCasa: async (...[supabase, admin, corredorId, casa, pedido]: Parameters<typeof real.cambiarEstadoDeCasa>) => {
      const porQueNo = pedido === "activa" && esCodigoDelSitio(casa.codigo) ? porQueNoSeOfrece(sitio.dice as never) : null;
      if (!porQueNo) return real.cambiarEstadoDeCasa(supabase, admin, corredorId, casa, pedido);
      const { marcarEstado } = await import("@/lib/sitio/marcas-de-estado");
      await marcarEstado(admin, corredorId, casa.id, "activa");
      return { ok: false, aviso: porQueNo };
    },
  };
});
const { venderCasa, reservarCasa, quitarReserva, pausarCasa, reactivarCasa, cambiarPrecio, deshacerCiclo, previaDeVender } = await import("@/app/panel/propiedades/ciclo-acciones");

const ENVIO = "aaaaaaaa-0000-4000-8000-000000000001";
const mandar = (accion: (f: FormData) => Promise<Resultado>, campos: Record<string, string>) => accion(formulario(campos));
type Salio = Extract<Resultado, { ok: true }>;
type Fallo = Extract<Resultado, { ok: false }>;
async function sale(r: Promise<Resultado>): Promise<Salio> {
  const dado = await r;
  if (!dado.ok) throw new Error(`No salió: ${dado.error}`);
  return dado;
}
async function falla(r: Promise<Resultado>): Promise<Fallo> {
  const dado = await r;
  if (dado.ok) throw new Error(`Salió: ${dado.aviso}`);
  // La pregunta sale al pie: con un campo, la ventana baja hasta el campo y en el teléfono la pregunta no se ve.
  if (dado.seguir) expect(dado).not.toHaveProperty("campo");
  return dado;
}
const deshacer = (r: Salio) => mandar(deshacerCiclo, r.deshacer!);

/** Lo que ella ve de la casa, sus clientes, la agenda y los anuncios: para comprobar que deshacer lo deja igual. */
function comoEsta(db: BaseCasas) {
  const { contactos, citas, anuncios_e24, propiedades, actividades } = db.tablas as Record<string, Record<string, unknown>[]>;
  return JSON.parse(JSON.stringify({ contactos, propiedades, anuncios_e24, actividades, citas: citas!.map(({ updated_at: _, ...c }) => c), marcas: db.marcas }));
}

let db: BaseCasas;
beforeEach(() => {
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "de-prueba");
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AHORA);
  whatsapp.texto.mockClear();
  sitio.dice = "activa";
  db = casasDePrueba();
});
afterEach(() => {
  expect(db.sinCorredor).toEqual([]);
  vi.unstubAllEnvs();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const A_MARCO = { id: CASA, quien: "cliente", cliente: MARCO, precio: "480000", moneda: "USD" };

describe("previaDeVender", () => {
  it("dice qué va a pasar, sin tocar nada", async () => {
    const foto = db.foto();
    const r = await previaDeVender(CASA);
    if (!r.ok) throw new Error(r.error);
    expect(r.previa.candidatos.map((c) => c.id)).toEqual([MARCO, ANA, LUIS]);
    expect(r.previa.visitas.map((v) => [v.id, v.noSeLeEscribe === null, v.porGoogle])).toEqual([
      [VISITA.marco, true, false],
      [VISITA.ana, true, true],
      [VISITA.luis, false, false],
    ]);
    expect(r.previa.anuncio).toMatchObject({ id: ANUNCIO });
    expect(r.previa.comisionPct).toBe(5);
    expect(db.foto()).toBe(foto);
  });
  it("con la casa de otro corredor, o un id cualquiera, no dice nada", async () => {
    expect(await previaDeVender(ID.casaAjena)).toMatchObject({ ok: false });
    expect(await previaDeVender("x")).toMatchObject({ ok: false });
  });
});

describe("vender a un interesado", () => {
  it("cierra al comprador, marca la casa y dice qué sigue abierto", async () => {
    const r = await sale(mandar(venderCasa, A_MARCO));
    expect(db.casa(CASA).estado).toBe("vendida");
    expect(db.de("contactos", MARCO)).toMatchObject({ etapa: "cerrado", cierre_propiedad_id: CASA, cierre_precio: 480_000, cierre_comision: 24_000, cierre_moneda: "USD", seguimiento_fecha: null });
    expect(db.historia(MARCO)).toEqual(["Cerró Casa en Escazú en $480.000 · comisión $24.000"]);
    expect(r.aviso).toMatch(/quedó en \$480\.000 y tu comisión es de \$24\.000/);
    // El recordatorio que tenía era de otra cosa (contestarle la oferta): se quita, y se dice de quién.
    // Con su nombre: si en la ventana quedó elegido otro, aquí se nota.
    expect(r.aviso).toMatch(/Se la vendiste a Marco Solís y quité su recordatorio\./);
    // No pidió nada más: las visitas y el anuncio siguen y se dice.
    expect(r.aviso).toMatch(/Siguen en la agenda 2 visitas a esta casa: Ana Mora y Luis Solano/);
    expect(r.aviso).toMatch(/El anuncio sigue publicado/);
    expect(db.de("citas", VISITA.ana)!.estado).toBe("agendada");
    expect(db.de("anuncios_e24", ANUNCIO)!.estado).toBe("activo");
    expect(db.de("contactos", ANA)!.seguimiento_fecha).toBeNull();
    expect(whatsapp.texto).not.toHaveBeenCalled();
  });

  it("con todo marcado: cancela y avisa, pausa el anuncio y recuerda ofrecerles otra", async () => {
    const r = await sale(mandar(venderCasa, { ...A_MARCO, comision: "4", cancelar_visitas: "si", avisar: "si", bajar_anuncio: "si", ofrecer_otra: "si" }));
    expect(db.de("contactos", MARCO)!.cierre_comision).toBe(19_200);
    expect([VISITA.ana, VISITA.luis, VISITA.marco].map((v) => db.de("citas", v)!.estado)).toEqual(["cancelada", "cancelada", "confirmada"]);
    // Solo a Ana: Luis no tiene chat y la visita de Marco, que la compró, no se toca.
    expect(whatsapp.texto).toHaveBeenCalledTimes(1);
    expect(whatsapp.texto.mock.calls[0]!.slice(1)).toEqual([
      "+50688880011",
      "Le escribo para avisarle que Casa en Escazú ya no está disponible, así que la visita del viernes 25 de diciembre, 12:00 p. m. queda cancelada. Con gusto le ayudo a buscar otra opción.",
    ]);
    // El chat sigue siendo de la asistente.
    expect(db.tablas.conversaciones!.map((c) => c.control)).toEqual(["asistente", "asistente", "asistente"]);
    expect(db.de("anuncios_e24", ANUNCIO)!.estado).toBe("pausado");
    expect(db.de("anuncios_e24", PREPARADO)!.estado).toBe("borrador");
    expect(db.de("contactos", ANA)).toMatchObject({ seguimiento_fecha: "2026-12-24", seguimiento_nota: "Ofrecerle otra casa: se vendió Casa en Escazú" });
    // Luis ya tenía uno: no se le pisa.
    expect(db.de("contactos", LUIS)).toMatchObject({ seguimiento_fecha: dia(-5), seguimiento_nota: "Volver a llamarle" });
    expect(r.aviso).toMatch(/Cancelé 2 visitas\. No le pude avisar a Luis Solano: escríbele tú\./);
    // Lo que le queda por hacer a ella va al final, donde se alcanza a leer.
    expect(r.aviso).toMatch(/La de Marco Solís sigue\. Mañana te recuerdo ofrecerle otra casa a Ana Mora\. Pausé el anuncio aquí: quítalo también de Encuentra24\.$/);
    expect(r.aviso).not.toMatch(/Luis Solano ya tenía un recordatorio/);
  });

  it("cancelar sin avisar no le escribe a nadie, y lo dice", async () => {
    const r = await sale(mandar(venderCasa, { ...A_MARCO, cancelar_visitas: "si" }));
    expect(whatsapp.texto).not.toHaveBeenCalled();
    expect(r.aviso).toMatch(/Cancelé 2 visitas: no les escribí, pero a Ana Mora Google le manda la cancelación por correo/);
  });

  it("Deshacer deja la casa, los clientes, la agenda y el anuncio como estaban", async () => {
    const antes = comoEsta(db);
    const campos = { ...A_MARCO, cancelar_visitas: "si", bajar_anuncio: "si", ofrecer_otra: "si", envio: ENVIO };
    const r = await sale(mandar(venderCasa, campos));
    expect(comoEsta(db)).not.toEqual(antes);
    expect((await sale(deshacer(r))).aviso).toBe("Listo, quedó como estaba.");
    expect(comoEsta(db)).toEqual(antes);
    // Dos veces no hace nada más, y el mismo formulario puede volver a vender.
    const foto = db.foto();
    expect((await sale(deshacer(r))).aviso).toBe("Listo, quedó como estaba.");
    expect(db.foto()).toBe(foto);
    await sale(mandar(venderCasa, campos));
    expect(db.casa(CASA).estado).toBe("vendida");
  });

  it("a quien tenía dos visitas se le nombra una vez, al vender y al deshacer", async () => {
    db.de("citas", VISITA.luis)!.contacto_id = ANA;
    const r = await sale(mandar(venderCasa, { ...A_MARCO, cancelar_visitas: "si", avisar: "si" }));
    expect(r.aviso).toMatch(/Cancelé las 2 visitas de Ana Mora y le avisé por WhatsApp\. La de Marco Solís sigue\./);
    expect((await sale(deshacer(r))).aviso).toBe("Listo, quedó como estaba. Las 2 visitas de Ana Mora siguen canceladas: ya le había avisado.");
  });

  it("a quien ya se le avisó no se le repone la visita, y se dice", async () => {
    const r = await sale(mandar(venderCasa, { ...A_MARCO, cancelar_visitas: "si", avisar: "si" }));
    const vuelta = await sale(deshacer(r));
    expect(db.de("citas", VISITA.ana)!.estado).toBe("cancelada");
    expect(db.de("citas", VISITA.luis)!.estado).toBe("agendada");
    expect(db.casa(CASA).estado).toBe("activa");
    expect(vuelta.aviso).toBe("Listo, quedó como estaba. La visita de Ana Mora sigue cancelada: ya le había avisado.");
  });

  it("si la casa o el comprador cambiaron después, no deshace nada", async () => {
    const r = await sale(mandar(venderCasa, A_MARCO));
    db.de("contactos", MARCO)!.cierre_precio = 490_000;
    const foto = db.foto();
    expect((await falla(deshacer(r))).error).toMatch(/Marco Solís cambió después/);
    expect(db.foto()).toBe(foto);

    db = casasDePrueba();
    const otra = await sale(mandar(venderCasa, A_MARCO));
    db.de("propiedades", CASA)!.estado = "inactiva";
    expect((await falla(deshacer(otra))).error).toMatch(/La casa cambió después/);
    expect(db.de("contactos", MARCO)!.etapa).toBe("cerrado");
  });

  it("un recordatorio que ella cambió después no se borra al deshacer", async () => {
    const r = await sale(mandar(venderCasa, { ...A_MARCO, ofrecer_otra: "si" }));
    db.de("contactos", ANA)!.seguimiento_nota = "Llevarla a ver la de Santa Ana";
    await sale(deshacer(r));
    expect(db.de("contactos", ANA)).toMatchObject({ seguimiento_fecha: "2026-12-24", seguimiento_nota: "Llevarla a ver la de Santa Ana" });
  });

  it("un sello de otra casa o inventado no deshace nada", async () => {
    const r = await sale(mandar(venderCasa, A_MARCO));
    const foto = db.foto();
    await falla(mandar(deshacerCiclo, { casa: APARTAMENTO, vuelta: r.deshacer!.vuelta! }));
    await falla(mandar(deshacerCiclo, { casa: CASA, vuelta: "abc.def" }));
    vi.setSystemTime(new Date(AHORA.getTime() + 2 * 3_600_000));
    expect((await falla(deshacer(r))).error).toMatch(/Ya no se puede deshacer/);
    expect(db.foto()).toBe(foto);
  });

  it("una reservada se vende igual, y un alquiler queda como alquilada", async () => {
    db.de("propiedades", CASA)!.estado = "reservada";
    await sale(mandar(venderCasa, A_MARCO));
    expect(db.casa(CASA).estado).toBe("vendida");
    const r = await sale(mandar(venderCasa, { id: APARTAMENTO, quien: "cliente", cliente: ANA, precio: "1450", moneda: "USD" }));
    expect(db.casa(APARTAMENTO).estado).toBe("alquilada");
    expect(db.de("contactos", ANA)).toMatchObject({ cierre_precio: 1_450, cierre_comision: 1_450 });
    expect(r.aviso).toMatch(/\$1\.450 al mes.* Se la alquilaste a Ana Mora/);
  });

  it("precio que no se cree, comisión imposible y montos raros", async () => {
    const foto = db.foto();
    expect(await falla(mandar(venderCasa, { ...A_MARCO, precio: "" }))).toMatchObject({ campo: "precio" });
    expect(await falla(mandar(venderCasa, { ...A_MARCO, precio: "480" }))).toMatchObject({ campo: "precio" });
    expect(await falla(mandar(venderCasa, { ...A_MARCO, precio: "1,180" }))).toMatchObject({ campo: "precio" });
    expect(await falla(mandar(venderCasa, { ...A_MARCO, comision: "900000" }))).toMatchObject({ campo: "comision" });
    expect(await falla(mandar(venderCasa, { ...A_MARCO, fecha: "2027-05-01" }))).toMatchObject({ campo: "fecha" });
    const duda = await falla(mandar(venderCasa, { ...A_MARCO, precio: "4800000" }));
    expect(duda).toMatchObject({ seguir: "Sí, guardarlo así" });
    expect(duda.error).toMatch(/9,6 veces/);
    expect(db.foto()).toBe(foto);
    await sale(mandar(venderCasa, { ...A_MARCO, precio: "4800000", seguro: "si" }));
    expect(db.de("contactos", MARCO)!.cierre_precio).toBe(4_800_000);
  });

  it("un doble toque la vende una sola vez", async () => {
    const campos = { ...A_MARCO, cancelar_visitas: "si", avisar: "si", envio: ENVIO };
    await sale(mandar(venderCasa, campos));
    const foto = db.foto();
    expect((await sale(mandar(venderCasa, campos))).aviso).toMatch(/ya quedó/i);
    expect(db.foto()).toBe(foto);
    expect(whatsapp.texto).toHaveBeenCalledTimes(1);
  });

  it("si la venta no se pudo guardar, la casa vuelve a como estaba y se puede reintentar", async () => {
    const antes = comoEsta(db);
    db.falla["update contactos"] = { code: "XX000" };
    vi.spyOn(console, "error").mockImplementation(() => {});
    const campos = { ...A_MARCO, cancelar_visitas: "si", envio: ENVIO };
    expect((await falla(mandar(venderCasa, campos))).error).toMatch(/No se pudo guardar/);
    expect(comoEsta(db)).toEqual(antes);
    await sale(mandar(venderCasa, campos));
    expect(db.casa(CASA).estado).toBe("vendida");
  });

  it("si una visita no se pudo cancelar, la venta queda y lo dice", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    db.falla["update citas"] = { code: "XX000" };
    const r = await sale(mandar(venderCasa, { ...A_MARCO, cancelar_visitas: "si" }));
    expect(db.casa(CASA).estado).toBe("vendida");
    expect(r.aviso).toMatch(/No pude cancelar la visita de Ana Mora: revísala en la agenda/);
    expect(db.de("citas", VISITA.luis)!.estado).toBe("cancelada");
  });

  it("sin decir a quién, pregunta", async () => {
    expect(await falla(mandar(venderCasa, { id: CASA }))).toMatchObject({ campo: "quien" });
    expect(await falla(mandar(venderCasa, { id: CASA, quien: "cliente", precio: "480000" }))).toMatchObject({ campo: "cliente" });
  });
});

describe("vender a alguien que ya compró otra", () => {
  const A_EVA = { id: CASA, quien: "cliente", cliente: EVA, precio: "480000", moneda: "USD" };
  it("no le pisa la venta que ya tiene: ofrece marcarla sin anotar a quién", async () => {
    const foto = db.foto();
    const duda = await falla(mandar(venderCasa, A_EVA));
    expect(duda.error).toMatch(/Eva Ruiz ya tiene anotada la venta de Casa en Belén/);
    expect(duda.seguir).toBe("Marcarla vendida sin anotar a quién");
    expect(db.foto()).toBe(foto);
    const eva = JSON.stringify(db.de("contactos", EVA));
    const r = await sale(mandar(venderCasa, { ...A_EVA, seguro: "si" }));
    expect(db.casa(CASA).estado).toBe("vendida");
    expect(JSON.stringify(db.de("contactos", EVA))).toBe(eva);
    expect(r.aviso).toMatch(/La venta no quedó anotada/);
  });
  it("si su venta no dice de qué casa es, pregunta si es esta", async () => {
    Object.assign(db.de("contactos", EVA)!, { cierre_propiedad_id: null });
    const duda = await falla(mandar(venderCasa, A_EVA));
    expect(duda.error).toMatch(/\$295\.000/);
    expect(duda.seguir).toBe("Sí, es esta venta");
    await sale(mandar(venderCasa, { ...A_EVA, seguro: "si" }));
    expect(db.de("contactos", EVA)).toMatchObject({ cierre_propiedad_id: CASA, cierre_precio: 480_000 });
  });
});

describe("vender a otra persona", () => {
  const A_OTRA = { id: CASA, quien: "otra", nombre: "Rosa Vega", telefono: "8777 0001", precio: "490000", moneda: "USD" };
  const rosa = () => db.tablas.contactos!.find((c) => c.telefono === "+50687770001");

  it("la agrega a los clientes con la venta anotada", async () => {
    const r = await sale(mandar(venderCasa, A_OTRA));
    expect(rosa()).toMatchObject({ nombre: "Rosa Vega", origen: "otro", etapa: "cerrado", cierre_propiedad_id: CASA, cierre_precio: 490_000, cierre_comision: 24_500, propiedad_interes_id: CASA, corredor_id: ID.deluxe });
    expect(db.historia(String(rosa()!.id))).toHaveLength(1);
    expect(r.aviso).toMatch(/Agregué a Rosa Vega a tus clientes/);
    // Los tres que la querían siguen abiertos: ninguno la compró.
    expect(r.aviso).toMatch(/Siguen en la agenda 3 visitas/);
  });

  it("al deshacer, la persona queda como cliente nuevo y sin la venta", async () => {
    const r = await sale(mandar(venderCasa, A_OTRA));
    expect((await sale(deshacer(r))).aviso).toBe("Listo, quedó como estaba. Rosa Vega sigue en tus clientes.");
    expect(rosa()).toMatchObject({ etapa: "nuevo", cierre_precio: null, cierre_propiedad_id: null, cierre_at: null, propiedad_interes_id: null });
    expect(db.historia(String(rosa()!.id))).toEqual([]);
    expect(db.casa(CASA).estado).toBe("activa");
  });

  it("si ese teléfono ya es de un cliente, la venta queda a su nombre y se dice", async () => {
    const r = await sale(mandar(venderCasa, { ...A_OTRA, nombre: "Don Luis", telefono: "8888 0012" }));
    expect(db.tablas.contactos).toHaveLength(6);
    expect(db.de("contactos", LUIS)).toMatchObject({ nombre: "Luis Solano", etapa: "cerrado", cierre_propiedad_id: CASA });
    expect(r.aviso).toMatch(/Ese teléfono ya era de Luis Solano/);
    expect(r.aviso).toMatch(/Siguen en la agenda 2 visitas/);
  });

  it("si ese teléfono es de alguien que se llama de otra forma, pregunta antes: puede ser un número mal escrito", async () => {
    const foto = db.foto();
    const malEscrito = { ...A_OTRA, telefono: "8888 0012" };
    expect(await falla(mandar(venderCasa, malEscrito))).toEqual({
      ok: false,
      error: "Ese teléfono es de Luis Solano, no de Rosa Vega. Revisa el número.",
      seguir: "Sí, es la misma persona",
    });
    // Al reservarla, igual.
    expect(await falla(mandar(reservarCasa, malEscrito))).toMatchObject({ seguir: "Sí, es la misma persona" });
    expect(db.foto()).toBe(foto);
    // Con otra duda, van juntas: un solo sí las cubre.
    expect((await falla(mandar(venderCasa, { ...malEscrito, precio: "4800000" }))).error).toMatch(/^Ese teléfono es de Luis Solano, no de Rosa Vega\. Revisa el número\. .+4\.800\.000/);
    await sale(mandar(venderCasa, { ...malEscrito, seguro: "si" }));
    expect(db.de("contactos", LUIS)).toMatchObject({ nombre: "Luis Solano", etapa: "cerrado", cierre_propiedad_id: CASA });
    expect(rosa()).toBeUndefined();
  });

  it("su propio número, un teléfono malo o sin nombre", async () => {
    const foto = db.foto();
    expect(await falla(mandar(venderCasa, { ...A_OTRA, telefono: MI_NUMERO }))).toMatchObject({ campo: "telefono" });
    expect(await falla(mandar(venderCasa, { ...A_OTRA, telefono: "123" }))).toMatchObject({ campo: "telefono" });
    expect(await falla(mandar(venderCasa, { ...A_OTRA, nombre: " " }))).toMatchObject({ campo: "nombre" });
    expect(db.foto()).toBe(foto);
  });

  it("sin teléfono no se puede guardar: pregunta y, si sigue, solo marca la casa", async () => {
    const duda = await falla(mandar(venderCasa, { ...A_OTRA, telefono: "" }));
    expect(duda).toMatchObject({ seguir: "Marcarla vendida sin anotar a quién" });
    const r = await sale(mandar(venderCasa, { ...A_OTRA, telefono: "", seguro: "si" }));
    expect(db.casa(CASA).estado).toBe("vendida");
    expect(db.tablas.contactos).toHaveLength(6);
    expect(r.aviso).toMatch(/La venta no quedó anotada/);
  });

  it("si entró por WhatsApp en ese mismo instante, no se repite", async () => {
    db.antes["insert contactos"] = () =>
      void db.agregar("contactos", { id: "20000000-0000-4000-8000-0000000000aa", corredor_id: ID.deluxe, nombre: null, telefono: "+50687770001", etapa: "nuevo", cierre_precio: null, cierre_propiedad_id: null, cierre_moneda: "USD", ultima_actividad_at: hace(0) });
    await sale(mandar(venderCasa, A_OTRA));
    expect(db.tablas.contactos!.filter((c) => c.telefono === "+50687770001")).toHaveLength(1);
    expect(rosa()).toMatchObject({ etapa: "cerrado", cierre_propiedad_id: CASA });
  });
});

describe("la vendió otro corredor", () => {
  it("queda vendida sin precio ni comprador, y no se vuelve a pedir que la anote", async () => {
    const r = await sale(mandar(venderCasa, { id: CASA, quien: "corredor", bajar_anuncio: "si" }));
    expect(db.casa(CASA).estado).toBe("vendida");
    expect(db.marcas).toEqual([claveMarca(ID.deluxe, CASA, "cerro.otro_corredor")]);
    expect(db.tablas.contactos!.filter((c) => c.cierre_propiedad_id === CASA)).toEqual([]);
    expect(r.aviso).toMatch(/La casa quedó como vendida/);
    await sale(deshacer(r));
    expect(db.marcas).toEqual([]);
    expect(db.casa(CASA).estado).toBe("activa");
    expect(db.de("anuncios_e24", ANUNCIO)!.estado).toBe("activo");
  });
  it("si después resulta que sí fue de ella, se puede anotar", async () => {
    await sale(mandar(venderCasa, { id: CASA, quien: "corredor" }));
    const r = await sale(mandar(venderCasa, A_MARCO));
    expect(db.marcas).toEqual([]);
    expect(db.de("contactos", MARCO)!.cierre_propiedad_id).toBe(CASA);
    await sale(deshacer(r));
    expect(db.marcas).toEqual([claveMarca(ID.deluxe, CASA, "cerro.otro_corredor")]);
    expect(db.casa(CASA).estado).toBe("vendida");
  });
});

describe("una que ya estaba vendida", () => {
  it("sin la venta anotada, la anota", async () => {
    db.de("propiedades", CASA)!.estado = "vendida";
    await sale(mandar(venderCasa, A_MARCO));
    expect(db.de("contactos", MARCO)!.cierre_propiedad_id).toBe(CASA);
  });
  it("con la venta anotada, manda a corregirla a la ficha del cliente", async () => {
    const foto = db.foto();
    const r = await falla(mandar(venderCasa, { ...A_MARCO, id: OTRA_CASA }));
    expect(r.error).toMatch(/La venta ya está anotada: Eva Ruiz, \$295\.000/);
    expect(r.enlace).toEqual({ href: `/panel/clientes/${EVA}`, texto: "Abrir la ficha de Eva Ruiz" });
    expect(db.foto()).toBe(foto);
  });
});

describe("reservar", () => {
  it("la marca, anota quién y hasta cuándo, y lo pasa a Negociando", async () => {
    const antes = comoEsta(db);
    const r = await sale(mandar(reservarCasa, { id: CASA, quien: "cliente", cliente: ANA, hasta: "2027-01-15" }));
    expect(db.casa(CASA).estado).toBe("reservada");
    expect(db.historia(ANA)).toEqual(["Reservó Casa en Escazú (P-001) hasta el 15 de enero de 2027", "Pasó a Negociando"]);
    expect(db.de("contactos", ANA)).toMatchObject({ etapa: "negociando", propiedad_interes_id: CASA });
    expect(r.aviso).toMatch(/Reservada por Ana Mora hasta el viernes 15 de enero de 2027/);
    expect((await sale(deshacer(r))).aviso).toBe("Listo, quedó como estaba.");
    expect(comoEsta(db)).toEqual(antes);
  });

  it("quien reserva una sin haberla pedido queda interesado en esa; un perdido vuelve a Negociando y a quien ya compró no se le toca la etapa", async () => {
    Object.assign(db.de("contactos", LUIS)!, { etapa: "perdido", motivo_perdida: "Compró otra", propiedad_interes_id: OTRA_CASA });
    await sale(mandar(reservarCasa, { id: CASA, quien: "cliente", cliente: LUIS }));
    expect(db.de("contactos", LUIS)).toMatchObject({ etapa: "negociando", motivo_perdida: null, propiedad_interes_id: CASA });
    await sale(mandar(reservarCasa, { id: APARTAMENTO, quien: "cliente", cliente: EVA }));
    expect(db.de("contactos", EVA)).toMatchObject({ etapa: "cerrado", cierre_precio: 295_000 });
    expect(db.historia(EVA)).toEqual(["Reservó Apartamento en Rohrmoser (P-003)"]);
  });

  it("si la tenía otra persona, a esa se le anota que ya no", async () => {
    await sale(mandar(reservarCasa, { id: CASA, quien: "cliente", cliente: MARCO }));
    vi.setSystemTime(new Date(AHORA.getTime() + 60_000));
    const r = await sale(mandar(reservarCasa, { id: CASA, quien: "cliente", cliente: ANA }));
    expect(db.historia(MARCO)).toEqual(["Reservó Casa en Escazú (P-001)", "Se quitó la reserva de Casa en Escazú (P-001)"]);
    expect(r.aviso).toMatch(/Antes la tenía Marco Solís/);
    const previa = await previaDeVender(CASA);
    expect(previa.ok && previa.previa.candidatos.map((c) => [c.id, c.reservo])).toEqual([
      [ANA, true],
      [MARCO, false],
      [LUIS, false],
    ]);
    await sale(deshacer(r));
    expect(db.historia(MARCO)).toEqual(["Reservó Casa en Escazú (P-001)"]);
    expect(db.casa(CASA).estado).toBe("reservada");
  });

  it("si al final la compra otra persona, a quien la tenía se le anota que ya no", async () => {
    await sale(mandar(reservarCasa, { id: CASA, quien: "cliente", cliente: MARCO }));
    const antes = comoEsta(db);
    vi.setSystemTime(new Date(AHORA.getTime() + 60_000));
    const r = await sale(mandar(venderCasa, { ...A_MARCO, cliente: ANA, ofrecer_otra: "si" }));
    expect(db.historia(MARCO).at(-1)).toBe("Se quitó la reserva de Casa en Escazú (P-001)");
    await sale(deshacer(r));
    expect(comoEsta(db)).toEqual(antes);
  });

  it("la misma reserva otra vez no se repite", async () => {
    const campos = { id: CASA, quien: "cliente", cliente: MARCO, hasta: "2027-01-15" };
    await sale(mandar(reservarCasa, campos));
    const foto = db.foto();
    expect((await sale(mandar(reservarCasa, campos))).aviso).toBe("Ya estaba reservada así.");
    expect(db.foto()).toBe(foto);
  });

  it("alguien nuevo entra a los clientes; sin nadie, pregunta", async () => {
    const r = await sale(mandar(reservarCasa, { id: CASA, quien: "otra", nombre: "Rosa Vega", telefono: "87770001" }));
    const rosa = db.tablas.contactos!.find((c) => c.telefono === "+50687770001");
    expect(rosa).toMatchObject({ etapa: "negociando", propiedad_interes_id: CASA, cierre_precio: null });
    expect(r.aviso).toMatch(/Agregué a Rosa Vega a tus clientes/);

    db = casasDePrueba();
    const duda = await falla(mandar(reservarCasa, { id: CASA }));
    expect(duda.seguir).toBe("Reservarla sin decir quién");
    expect(db.casa(CASA).estado).toBe("activa");
    const sinNadie = await sale(mandar(reservarCasa, { id: CASA, hasta: "2027-01-15", seguro: "si" }));
    expect(db.casa(CASA).estado).toBe("reservada");
    expect(sinNadie.aviso).toMatch(/^La casa quedó reservada\. Sin decir quién la reservó no se guarda hasta cuándo\./);
  });

  it("una vendida no se reserva, y una fecha que ya pasó no vale", async () => {
    expect((await falla(mandar(reservarCasa, { id: OTRA_CASA, quien: "cliente", cliente: ANA }))).error).toMatch(/vendida/);
    expect(await falla(mandar(reservarCasa, { id: CASA, quien: "cliente", cliente: ANA, hasta: "2026-12-01" }))).toMatchObject({ campo: "hasta" });
  });
});

describe("se cayó la reserva", () => {
  it("vuelve a estar en oferta y queda en la Historia de quien la tenía", async () => {
    await sale(mandar(reservarCasa, { id: CASA, quien: "cliente", cliente: MARCO }));
    vi.setSystemTime(new Date(AHORA.getTime() + 60_000));
    const r = await sale(mandar(quitarReserva, { id: CASA }));
    expect(db.casa(CASA).estado).toBe("activa");
    expect(db.historia(MARCO).at(-1)).toBe("Se quitó la reserva de Casa en Escazú (P-001)");
    expect(r.aviso).toBe("Listo, la casa vuelve a estar en oferta. Marco Solís sigue en Negociando: cámbiale la etapa si ya no va.");
    await sale(deshacer(r));
    expect(db.casa(CASA).estado).toBe("reservada");
    expect(db.historia(MARCO)).toEqual(["Reservó Casa en Escazú (P-001)"]);
  });
  it("si nunca se anotó quién, no se le anota a nadie", async () => {
    Object.assign(db.de("propiedades", CASA)!, { estado: "reservada" });
    expect((await sale(mandar(quitarReserva, { id: CASA }))).aviso).toMatch(/Marco Solís sigue en Negociando/);
    expect(db.tablas.actividades).toEqual([]);
  });
  it("si no estaba reservada, no toca nada", async () => {
    const foto = db.foto();
    expect((await sale(mandar(quitarReserva, { id: CASA }))).aviso).toMatch(/ya estaba en oferta/);
    expect(await falla(mandar(quitarReserva, { id: OTRA_CASA }))).toMatchObject({ ok: false });
    expect(db.foto()).toBe(foto);
  });
});

describe("pausar y volver a ofrecer", () => {
  it("con visitas por venir pregunta; al seguir, guarda el motivo y lo anota a quienes la quieren sin moverlos", async () => {
    expect(await falla(mandar(pausarCasa, { id: CASA }))).toMatchObject({ campo: "motivo" });
    const duda = await falla(mandar(pausarCasa, { id: CASA, motivo: "arreglos" }));
    expect(duda.seguir).toBe("Pausarla igual");
    // De la más cercana a la más lejana.
    expect(duda.error).toBe("Tiene 3 visitas por venir: Marco Solís, Ana Mora y Luis Solano. Pausarla no las cancela.");
    const antes = comoEsta(db);
    const r = await sale(mandar(pausarCasa, { id: CASA, motivo: "arreglos", seguro: "si" }));
    expect(r.aviso).toMatch(/Siguen en la agenda 3 visitas a esta casa: Marco Solís, Ana Mora y Luis Solano\./);
    expect(db.casa(CASA).estado).toBe("inactiva");
    expect(db.marcas).toEqual([claveMarca(ID.deluxe, CASA, "pausa.arreglos")]);
    expect(db.historia(ANA)).toEqual(["Se pausó Casa en Escazú (P-001): está en arreglos"]);
    // Pausarla no es hablar con ella: sigue contando los días que lleva quieta.
    expect(db.de("contactos", ANA)!.ultima_actividad_at).toBe(antes.contactos.find((c: { id: string }) => c.id === ANA).ultima_actividad_at);
    expect(db.de("citas", VISITA.ana)!.estado).toBe("agendada");
    await sale(deshacer(r));
    expect(comoEsta(db)).toEqual(antes);
  });

  it("la visita que está pasando ahora ya no cuenta entre las que vienen", async () => {
    vi.setSystemTime(new Date(Date.parse(String(db.de("citas", VISITA.marco)!.inicio)) + 10 * 60_000));
    expect((await falla(mandar(pausarCasa, { id: CASA, motivo: "arreglos" }))).error).toBe("Tiene 2 visitas por venir: Ana Mora y Luis Solano. Pausarla no las cancela.");
    // Ni la de quien se la reserva.
    expect((await sale(mandar(reservarCasa, { id: CASA, quien: "cliente", cliente: ANA }))).aviso).toBe("Reservada por Ana Mora. Sigue en la agenda la visita de Luis Solano.");
  });

  it("pausada otra vez: el mismo motivo no hace nada y otro lo cambia", async () => {
    await sale(mandar(pausarCasa, { id: APARTAMENTO, motivo: "arreglos" }));
    const foto = db.foto();
    expect((await sale(mandar(pausarCasa, { id: APARTAMENTO, motivo: "arreglos" }))).aviso).toMatch(/Ya estaba pausada/);
    expect(db.foto()).toBe(foto);
    const r = await sale(mandar(pausarCasa, { id: APARTAMENTO, motivo: "dueno" }));
    expect(db.marcas).toEqual([claveMarca(ID.deluxe, APARTAMENTO, "pausa.dueno")]);
    await sale(deshacer(r));
    expect(db.marcas).toEqual([claveMarca(ID.deluxe, APARTAMENTO, "pausa.arreglos")]);
    expect(await falla(mandar(pausarCasa, { id: OTRA_CASA, motivo: "arreglos" }))).toMatchObject({ ok: false });
  });

  it("al volver a ofrecerla se quita el motivo", async () => {
    await sale(mandar(pausarCasa, { id: APARTAMENTO, motivo: "precio" }));
    const r = await sale(mandar(reactivarCasa, { id: APARTAMENTO }));
    expect(db.casa(APARTAMENTO).estado).toBe("activa");
    expect(db.marcas).toEqual([]);
    await sale(deshacer(r));
    expect(db.casa(APARTAMENTO).estado).toBe("inactiva");
    expect(db.marcas).toEqual([claveMarca(ID.deluxe, APARTAMENTO, "pausa.precio")]);
    expect((await sale(mandar(reactivarCasa, { id: CASA }))).aviso).toMatch(/ya estaba en oferta/);
  });

  it("si le falta lo esencial se ofrece igual, y dice qué le falta", async () => {
    Object.assign(db.de("propiedades", APARTAMENTO)!, { estado: "inactiva", precio: null, zona: null, distrito: null, canton: null });
    const r = await sale(mandar(reactivarCasa, { id: APARTAMENTO }));
    expect(db.casa(APARTAMENTO).estado).toBe("activa");
    expect(r.aviso).toBe("Listo, la casa vuelve a estar en oferta. Le falta la zona y el precio: a los clientes se les dice que lo confirmas tú.");
  });

  it("una vendida con la venta anotada pregunta antes, y la venta no se borra", async () => {
    const duda = await falla(mandar(reactivarCasa, { id: OTRA_CASA }));
    expect(duda).toMatchObject({ seguir: "Sí, volver a ofrecerla", enlace: { href: `/panel/clientes/${EVA}` } });
    const r = await sale(mandar(reactivarCasa, { id: OTRA_CASA, seguro: "si" }));
    expect(db.casa(OTRA_CASA).estado).toBe("activa");
    expect(db.de("contactos", EVA)!.cierre_precio).toBe(295_000);
    expect(r.aviso).toMatch(/La venta de Eva Ruiz sigue anotada/);
  });
});

describe("cambiarle el precio", () => {
  it("lo cambia, dice cuánto bajó y a quién contarle, y se puede deshacer", async () => {
    const r = await sale(mandar(cambiarPrecio, { id: CASA, precio: "480000", moneda: "USD" }));
    expect(db.casa(CASA)).toMatchObject({ precio: 480_000, moneda: "USD" });
    expect(r.aviso).toMatch(/\$480\.000.*antes \$500\.000/);
    expect(r.aviso).toMatch(/Bajó 4\s%/);
    expect(r.aviso).toMatch(/Encuentra24/);
    expect((await sale(deshacer(r))).aviso).toBe("Listo, quedó como estaba.");
    expect(db.casa(CASA).precio).toBe(500_000);
  });
  it("frena los precios raros", async () => {
    const foto = db.foto();
    expect(await falla(mandar(cambiarPrecio, { id: CASA, precio: "", moneda: "USD" }))).toMatchObject({ campo: "precio" });
    expect(await falla(mandar(cambiarPrecio, { id: CASA, precio: "450", moneda: "USD" }))).toMatchObject({ campo: "precio" });
    expect(await falla(mandar(cambiarPrecio, { id: CASA, precio: "1,180", moneda: "USD" }))).toMatchObject({ campo: "precio" });
    expect((await falla(mandar(cambiarPrecio, { id: CASA, precio: "48000", moneda: "USD" }))).seguir).toBe("Sí, guardarlo así");
    expect((await falla(mandar(cambiarPrecio, { id: CASA, precio: "250000000", moneda: "CRC" }))).seguir).toBe("Sí, guardarlo así");
    expect(db.foto()).toBe(foto);
    await sale(mandar(cambiarPrecio, { id: CASA, precio: "250000000", moneda: "CRC", seguro: "si" }));
    expect(db.casa(CASA)).toMatchObject({ precio: 250_000_000, moneda: "CRC" });
  });
  it("sin el campo de la moneda se queda la que tenía, y el mismo precio no se guarda otra vez", async () => {
    await sale(mandar(cambiarPrecio, { id: CASA, precio: "$490.000" }));
    expect(db.casa(CASA)).toMatchObject({ precio: 490_000, moneda: "USD" });
    const foto = db.foto();
    expect((await sale(mandar(cambiarPrecio, { id: CASA, precio: "490000" }))).aviso).toBe("Listo, ya estaba así.");
    expect(db.foto()).toBe(foto);
  });
});

it("con la misma hoja abierta, un segundo cambio también se guarda; el doble toque, no", async () => {
  await sale(mandar(cambiarPrecio, { id: CASA, precio: "480000", envio: ENVIO }));
  expect((await sale(mandar(cambiarPrecio, { id: CASA, precio: "480000", envio: ENVIO }))).aviso).toBe("Listo, eso ya quedó hecho.");
  await sale(mandar(cambiarPrecio, { id: CASA, precio: "470000", envio: ENVIO }));
  expect(db.casa(CASA).precio).toBe(470_000);
  await sale(mandar(reservarCasa, { id: CASA, quien: "cliente", cliente: ANA, envio: ENVIO }));
  await sale(mandar(reservarCasa, { id: CASA, quien: "cliente", cliente: LUIS, envio: ENVIO }));
  expect(db.historia(LUIS).at(-1)).toMatch(/Negociando|Reservó/);
});

describe("una casa que viene del sitio web", () => {
  it("vendida: deja la marca que la importación respeta y recuerda cambiarla allá", async () => {
    const r = await sale(mandar(venderCasa, { ...A_MARCO, id: DEL_SITIO, precio: "690000" }));
    expect(db.marcas).toEqual([claveEstadoPortal(ID.deluxe, DEL_SITIO, "vendida")]);
    expect(r.aviso).toMatch(/cámbiala también allá/);
    await sale(deshacer(r));
    expect(db.marcas).toEqual([]);
    expect(db.casa(DEL_SITIO).estado).toBe("activa");
  });
  it("si el sitio ya no la ofrece, Deshacer no la vuelve a ofrecer y lo dice; la venta se queda", async () => {
    const r = await sale(mandar(venderCasa, { ...A_MARCO, id: DEL_SITIO, precio: "690000" }));
    sitio.dice = "vendida";
    const antes = comoEsta(db);
    expect((await falla(deshacer(r))).error).toMatch(/^No lo deshice\. Tu sitio la tiene vendida/);
    expect(comoEsta(db)).toEqual(antes);
  });
  it("pausada por el sitio no se vuelve a ofrecer desde aquí", async () => {
    db.de("propiedades", DEL_SITIO)!.estado = "inactiva";
    sitio.dice = "inactiva";
    expect((await falla(mandar(reactivarCasa, { id: DEL_SITIO }))).error).toMatch(/Tu sitio la tiene oculta/);
    expect(db.casa(DEL_SITIO).estado).toBe("inactiva");
  });
  it("el precio se cambia allá, salvo que el sitio ya no la tenga", async () => {
    const r = await falla(mandar(cambiarPrecio, { id: DEL_SITIO, precio: "690000", moneda: "USD" }));
    expect(r).toMatchObject({ campo: "precio" });
    expect(r.error).toMatch(/tu sitio/);
    expect(db.casa(DEL_SITIO).precio).toBe(700_000);
    sitio.dice = "no_esta";
    await sale(mandar(cambiarPrecio, { id: DEL_SITIO, precio: "690000", moneda: "USD" }));
    expect(db.casa(DEL_SITIO).precio).toBe(690_000);
  });
});

describe("lo que no es de este corredor", () => {
  const acciones: [string, (f: FormData) => Promise<Resultado>, Record<string, string>][] = [
    ["venderCasa", venderCasa, { quien: "corredor" }],
    ["reservarCasa", reservarCasa, { quien: "cliente", cliente: MARCO, seguro: "si" }],
    ["quitarReserva", quitarReserva, {}],
    ["pausarCasa", pausarCasa, { motivo: "arreglos", seguro: "si" }],
    ["reactivarCasa", reactivarCasa, { seguro: "si" }],
    ["cambiarPrecio", cambiarPrecio, { precio: "480000", moneda: "USD" }],
  ];
  it.each(acciones)("%s con la casa de otro, o con un id cualquiera, no hace nada", async (_nombre, accion, campos) => {
    const foto = db.foto();
    for (const id of [ID.casaAjena, "no-es-un-id", ""]) expect((await falla(mandar(accion, { ...campos, id }))).error).toMatch(/No encontré esa casa/);
    expect(db.foto()).toBe(foto);
  });
  it("un cliente de otro corredor no compra ni reserva", async () => {
    const foto = db.foto();
    for (const cliente of [ID.clienteAjeno, "20000000-0000-4000-8000-000000000019"]) {
      await falla(mandar(venderCasa, { ...A_MARCO, cliente, seguro: "si" }));
      await falla(mandar(reservarCasa, { id: CASA, quien: "cliente", cliente, seguro: "si" }));
    }
    expect(db.foto()).toBe(foto);
  });
  it("sin sesión manda a la entrada", async () => {
    estado.sesion = null;
    await expect(mandar(venderCasa, A_MARCO)).rejects.toThrow("/entrar");
    await expect(previaDeVender(CASA)).rejects.toThrow("/entrar");
  });
});

describe("cuando algo falla", () => {
  it("si no se pueden leer las casas, lo dice y no se cae", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    db.falla["select propiedades"] = { code: "XX000" };
    expect((await falla(mandar(venderCasa, A_MARCO))).error).toBe("No se pudo guardar. Vuelve a intentarlo.");
  });
  it("en la demo se guarda todo pero no sale ningún mensaje", async () => {
    db = casasDePrueba({ corredor: { activo: false } });
    await sale(mandar(venderCasa, { ...A_MARCO, cancelar_visitas: "si", avisar: "si" }));
    expect(db.casa(CASA).estado).toBe("vendida");
    expect(whatsapp.texto).not.toHaveBeenCalled();
  });
});
