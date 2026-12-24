import { describe, expect, it } from "vitest";
import { armarCartera, fechaCierre, ganado, interesDe, textoRecordatorio, totalesCartera, type FilaCasa, type FilaCliente, type FilaUltimo, type FilaVisita } from "../lib/crm/cartera";

const AHORA = new Date("2026-12-23T15:00:00Z");
const hace = (dias: number) => new Date(AHORA.getTime() - dias * 86_400_000).toISOString();

const fila = (x: Partial<FilaCliente> = {}): FilaCliente => ({
  id: "c1",
  nombre: "Ana Solano",
  telefono: "50688880001",
  etapa: "interesado",
  etapa_at: hace(20),
  created_at: hace(30),
  busca: null,
  origen: "whatsapp",
  seguimiento_fecha: null,
  seguimiento_nota: null,
  motivo_perdida: null,
  ultima_actividad_at: null,
  oferta_monto: null,
  oferta_moneda: null,
  propiedad_interes_id: null,
  cierre_precio: null,
  cierre_comision: null,
  cierre_moneda: null,
  cierre_at: null,
  ...x,
});
const CASA: FilaCasa = { id: "k1", titulo: "Casa en Escazú", codigo: "K-1", zona: "Escazú", precio: 500_000, moneda: "USD", operacion: "venta", estado: "activa" };
const RENTA: FilaCasa = { ...CASA, id: "k2", titulo: "Apartamento en Rohrmoser", codigo: "K-2", precio: 850_000, moneda: "CRC", operacion: "alquiler" };

const armar = (clientes: FilaCliente[], extra: { visitas?: FilaVisita[]; chats?: FilaUltimo[] } = {}) =>
  armarCartera({ clientes, casas: [CASA, RENTA], visitas: extra.visitas ?? [], chats: extra.chats ?? [], comisionPct: 5, zona: "America/Costa_Rica", ahora: AHORA });
const uno = (x: Partial<FilaCliente>, extra?: Parameters<typeof armar>[1]) => armar([fila(x)], extra)[0]!;

describe("la cartera de clientes", () => {
  it("«hoy» y «ayer» son los del calendario del corredor, no bloques de 24 horas", () => {
    // Son las 9 a. m. del 23 en Costa Rica. Lo de las 9 p. m. del 22 fue anoche: ayer, aunque no hayan pasado 24 horas.
    const chat = (created_at: string, direccion: "entrante" | "saliente") => ({ chats: [{ contacto_id: "c1", conversacion_id: "v1", ultimo: { created_at, direccion }, escribio: created_at }] });
    const escribio = (cuando: string) => uno({}, chat(cuando, "entrante")).interes!.razones;
    expect(escribio("2026-12-23T03:00:00Z")).toContain("Escribió ayer");
    expect(escribio("2026-12-23T06:30:00Z")).toContain("Escribió hoy");
    expect(uno({}, chat("2026-12-21T03:00:00Z", "saliente"))).toMatchObject({ silencio: 3, quieto: 3 });
  });

  it("un mensaje de WhatsApp cuenta como movimiento: no dice «sin movimiento» de quien escribió hoy", () => {
    const chats = [{ contacto_id: "c1", conversacion_id: "v1", ultimo: { created_at: hace(0), direccion: "entrante" as const } }];
    expect(uno({}).quieto).toBe(20);
    expect(uno({}).estancado).toBe(true);
    expect(uno({}, { chats })).toMatchObject({ quieto: 0, estancado: false, silencio: null, chat: "v1" });
  });

  it("cuenta los días de silencio solo si lo último lo dijimos nosotros", () => {
    const con = (direccion: "entrante" | "saliente") => uno({}, { chats: [{ contacto_id: "c1", conversacion_id: "v1", ultimo: { created_at: hace(4), direccion } }] });
    expect(con("saliente").silencio).toBe(4);
    expect(con("entrante").silencio).toBeNull();
  });

  it("un alquiler se considera quieto antes que una compra", () => {
    const quieto = { etapa: "interesado" as const, etapa_at: hace(4) };
    expect(uno({ ...quieto, busca: { operacion: "alquiler" } }).estancado).toBe(true);
    expect(uno({ ...quieto, busca: { operacion: "venta" } }).estancado).toBe(false);
    expect(uno({ ...quieto, propiedad_interes_id: "k2" }).estancado).toBe(true);
  });

  it("con un recordatorio para después no pide atención; con uno vencido o de hoy, sí", () => {
    expect(uno({ seguimiento_fecha: "2026-12-28" })).toMatchObject({ estancado: false, atencion: false, recordatorio: { cuando: "futuro", dias: 5 } });
    expect(uno({ etapa_at: hace(1), seguimiento_fecha: "2026-12-23" })).toMatchObject({ atencion: true, recordatorio: { cuando: "hoy", dias: 0 } });
    expect(uno({ etapa_at: hace(1), seguimiento_fecha: "2026-12-20" })).toMatchObject({ atencion: true, recordatorio: { cuando: "atrasado", dias: 3 } });
  });

  it("los que cerraron o se perdieron no se estancan", () => {
    expect(uno({ etapa: "cerrado" }).estancado).toBe(false);
    expect(uno({ etapa: "perdido" })).toMatchObject({ activo: false, estancado: false, atencion: false });
  });

  it("vale la oferta en su moneda o, sin oferta, el precio de la casa que le interesa", () => {
    expect(uno({ propiedad_interes_id: "k1", oferta_monto: "480000", oferta_moneda: "USD" })).toMatchObject({
      valor: { monto: 480_000, moneda: "USD" },
      comision: { monto: 24_000, moneda: "USD" },
    });
    expect(uno({ propiedad_interes_id: "k1" }).valor).toEqual({ monto: 500_000, moneda: "USD" });
    // En alquiler, la comisión es un mes de renta.
    expect(uno({ propiedad_interes_id: "k2" }).comision).toEqual({ monto: 850_000, moneda: "CRC" });
    expect(uno({}).valor).toEqual({ monto: 0, moneda: "USD" });
  });

  it("si no hay casa anotada muestra la última que visitó, sin contarla como negocio", () => {
    const visitas = [
      { contacto_id: "c1", propiedad_id: "k2", inicio: hace(1), estado: "realizada" },
      { contacto_id: "c1", propiedad_id: "k1", inicio: hace(9), estado: "realizada" },
      { contacto_id: "c1", propiedad_id: "k1", inicio: hace(12), estado: "cancelada" },
    ];
    expect(uno({}, { visitas })).toMatchObject({ casa: { id: "k2" }, valor: { monto: 0 }, operacion: null, visitas: 2 });
    // La cancelada y la que no hizo no son una casa que vio, aunque sean lo último que tuvo.
    const luego = [
      { contacto_id: "c1", propiedad_id: "k1", inicio: hace(-2), estado: "cancelada" },
      { contacto_id: "c1", propiedad_id: "k1", inicio: hace(0.5), estado: "no_asistio" },
    ];
    expect(uno({}, { visitas: [...luego, ...visitas] }).casa?.id).toBe("k2");
    expect(uno({}, { visitas: luego }).casa).toBeNull();
    // La que va a ver sí cuenta.
    expect(uno({}, { visitas: [{ contacto_id: "c1", propiedad_id: "k1", inicio: hace(-2), estado: "agendada" }, ...visitas] }).casa?.id).toBe("k1");
  });

  it("suma por etapa sin mezclar dólares con colones ni ventas con rentas de un mes", () => {
    const t = totalesCartera(
      armar([
        fila({ id: "a", etapa: "negociando", propiedad_interes_id: "k1", etapa_at: hace(0) }),
        fila({ id: "b", etapa: "negociando", propiedad_interes_id: "k2", etapa_at: hace(0) }),
        fila({ id: "c", etapa: "cerrado", cierre_precio: 300_000, cierre_moneda: "USD" }),
        fila({ id: "d", etapa: "perdido" }),
      ]),
    );
    expect(t.activos).toBe(2);
    expect(t.etapas.negociando).toEqual({ n: 2, ventas: { USD: 500_000, CRC: 0 }, rentas: { USD: 0, CRC: 850_000 } });
    expect(t.comisionPosible).toEqual({ USD: 25_000, CRC: 850_000 });
    expect(t.etapas.cerrado.n).toBe(1);
    expect(t.etapas.nuevo.n).toBe(0);
  });

  it("una casa que quieren tres se cuenta una vez, por la oferta de verdad", () => {
    const quiere = (id: string, x: Partial<FilaCliente> = {}) => fila({ id, nombre: id, etapa: "negociando", propiedad_interes_id: "k1", etapa_at: hace(0), ...x });
    const lista = armar([quiere("a"), quiere("b", { oferta_monto: 450_000, oferta_moneda: "USD" }), quiere("c", { etapa: "visita" })]);
    const t = totalesCartera(lista);
    expect(t.etapas.negociando).toMatchObject({ n: 2, ventas: { USD: 450_000 } });
    expect(t.comisionPosible.USD).toBe(22_500);
    expect(lista[0]!.compiten.map((x) => x.id)).toEqual(["b", "c"]);
  });

  it("la fecha de un cierre viejo sin anotar es la de su etapa", () => {
    expect(fechaCierre({ etapa: "cerrado", cierre_at: null, etapa_at: "2026-10-01T00:00:00Z" })).toBe("2026-10-01T00:00:00Z");
    expect(fechaCierre({ etapa: "negociando", cierre_at: "2026-10-01T00:00:00Z", etapa_at: "2026-10-01T00:00:00Z" })).toBeNull();
    expect(ganado([{ cierre_comision: "12500.5", cierre_moneda: "USD" }, { cierre_comision: 900_000, cierre_moneda: "CRC" }, { cierre_comision: null, cierre_moneda: null }])).toEqual({ USD: 12_500.5, CRC: 900_000 });
  });

  it("dice los recordatorios en palabras", () => {
    const r = (cuando: "atrasado" | "hoy" | "futuro", dias: number) => textoRecordatorio({ cuando, dias, nota: null });
    expect([r("hoy", 0), r("atrasado", 1), r("atrasado", 4), r("futuro", 1), r("futuro", 6)]).toEqual(["Hoy", "Era para ayer", "Atrasado 4 días", "Mañana", "En 6 días"]);
  });
});

describe("el próximo paso de cada cliente", () => {
  const visita = (dias: number, estado = "agendada", id = "v1"): FilaVisita => ({ id, contacto_id: "c1", propiedad_id: "k1", inicio: hace(-dias), fin: hace(-dias - 0.04), estado });
  const espera = (e: FilaUltimo["espera"]): FilaUltimo => ({ contacto_id: "c1", conversacion_id: "v1", ultimo: { created_at: hace(0.1), direccion: "entrante" }, espera: e, escribio: hace(0.1) });

  it("contestarle va antes que todo: nunca «todo al día» con el cliente esperando", () => {
    const c = uno({ seguimiento_fecha: "2026-12-20" }, { chats: [espera("sin_contestar")], visitas: [visita(1)] });
    expect(c.paso).toEqual({ tipo: "contestar", que: "sin_contestar", desde: hace(0.1) });
  });

  it("a quien ya cerró o se perdió también se le contesta, y es lo único que le toca", () => {
    for (const etapa of ["cerrado", "perdido"] as const) {
      expect(uno({ etapa, seguimiento_fecha: "2026-12-20" }, { chats: [espera("hablar")] }).paso, etapa).toEqual({ tipo: "contestar", que: "hablar", desde: hace(0.1) });
      expect(uno({ etapa, seguimiento_fecha: "2026-12-20" }, { chats: [espera(null)] }).paso, etapa).toBeNull();
    }
  });

  it("luego anotar la visita, el recordatorio vencido, la visita que viene y el recordatorio de después", () => {
    expect(uno({ seguimiento_fecha: "2026-12-20" }, { visitas: [visita(3, "confirmada", "v2"), visita(-1)] }).paso).toMatchObject({ tipo: "resultado", visita: "v1" });
    expect(uno({ seguimiento_fecha: "2026-12-20", seguimiento_nota: "Mandarle el plano" }, { visitas: [visita(3)] }).paso).toMatchObject({ tipo: "recordatorio", cuando: "atrasado", dias: 3, nota: "Mandarle el plano" });
    expect(uno({ seguimiento_fecha: "2026-12-28" }, { visitas: [visita(6, "agendada", "v3"), visita(3, "confirmada", "v2")] }).paso).toMatchObject({ tipo: "visita", visita: "v2", confirmada: true });
    expect(uno({ seguimiento_fecha: "2026-12-28" }).paso).toMatchObject({ tipo: "recordatorio", cuando: "futuro", dias: 5 });
  });

  it("quien no tiene nada por delante se cuenta como «sin próximo paso»", () => {
    const lista = armar([fila({ id: "a", etapa_at: hace(1) }), fila({ id: "b", etapa_at: hace(20) }), fila({ id: "c", seguimiento_fecha: "2026-12-28" }), fila({ id: "d", etapa: "perdido" })]);
    expect(lista.map((c) => c.paso?.tipo ?? null)).toEqual(["ninguno", "enfriado", "recordatorio", null]);
    expect(totalesCartera(lista).sinPaso).toBe(2);
  });

  it("con una visita por delante no está enfriado aunque lleve días callado", () => {
    expect(uno({ etapa_at: hace(20) }, { visitas: [visita(2)] })).toMatchObject({ estancado: false, atencion: false, visitas: 1, visitasHechas: 0 });
  });
});

describe("el interés, con su porqué", () => {
  const base = { etapa: "interesado" as const, busca: {}, ofrecio: false, casaDisponible: false, visitasHechas: 0, vaAVer: false, falto: false, escribioHace: null };

  it("ordena como lo haría una corredora", () => {
    const completa = { operacion: "venta" as const, zonas: ["Escazú"], presupuesto_max: 500_000 };
    const ofertando = interesDe({ ...base, etapa: "negociando", ofrecio: true, visitasHechas: 2, vaAVer: true, escribioHace: 0, busca: completa, casaDisponible: true });
    expect(ofertando).toEqual({ puntos: 100, nivel: "caliente", razones: ["Ofertó", "Hizo 2 visitas", "Tiene visita", "Escribió hoy"] });
    const curioso = interesDe({ ...base, etapa: "nuevo", escribioHace: 30 });
    expect(curioso).toEqual({ puntos: 5, nivel: "frio", razones: ["Todavía no ha visto ninguna casa", "Escribió hace 30 días", "No sabemos cuánto puede pagar"] });
    expect(interesDe({ ...base, etapa: "visita", visitasHechas: 1, escribioHace: 5, busca: completa }).nivel).toBe("tibio");
  });

  it("no llegar a la última visita baja, salvo que ya tenga otra", () => {
    const v = (vaAVer: boolean) => interesDe({ ...base, etapa: "visita", falto: true, vaAVer });
    expect(v(false).puntos).toBe(15);
    expect(v(false).razones).toContain("No llegó a la última visita");
    expect(v(true).puntos).toBe(30);
  });

  it("los que ya cerraron o se perdieron no tienen interés ni próximo paso", () => {
    expect(uno({ etapa: "cerrado" })).toMatchObject({ interes: null, paso: null });
  });
});
