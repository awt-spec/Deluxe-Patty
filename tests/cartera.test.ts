import { describe, expect, it } from "vitest";
import { armarCartera, fechaCierre, ganado, textoRecordatorio, totalesCartera, type FilaCasa, type FilaCliente, type FilaUltimo, type FilaVisita } from "../lib/crm/cartera";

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
  armarCartera({ clientes, casas: [CASA, RENTA], visitas: extra.visitas ?? [], chats: extra.chats ?? [], comisionPct: 5, hoy: "2026-12-23", ahora: AHORA });
const uno = (x: Partial<FilaCliente>, extra?: Parameters<typeof armar>[1]) => armar([fila(x)], extra)[0]!;

describe("la cartera de clientes", () => {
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
  });

  it("suma por etapa sin mezclar dólares con colones", () => {
    const t = totalesCartera(
      armar([
        fila({ id: "a", etapa: "negociando", propiedad_interes_id: "k1", etapa_at: hace(0) }),
        fila({ id: "b", etapa: "negociando", propiedad_interes_id: "k2", etapa_at: hace(0) }),
        fila({ id: "c", etapa: "cerrado", cierre_precio: 300_000, cierre_moneda: "USD" }),
        fila({ id: "d", etapa: "perdido" }),
      ]),
    );
    expect(t.activos).toBe(2);
    expect(t.etapas.negociando).toEqual({ n: 2, valor: { USD: 500_000, CRC: 850_000 } });
    expect(t.comisionPosible).toEqual({ USD: 25_000, CRC: 850_000 });
    expect(t.etapas.cerrado).toEqual({ n: 1, valor: { USD: 300_000, CRC: 0 } });
    expect(t.etapas.nuevo.n).toBe(0);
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
