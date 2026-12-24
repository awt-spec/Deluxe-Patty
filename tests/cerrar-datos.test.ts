import { describe, expect, it } from "vitest";
import { cierreActual, comisionEnElCampo, cuentaDelCierre, datosDelCierre, operacionDe, pistaDeOferta, precioPropuesto, renglonesDeCuenta, seCorrige, visitasDelCierre } from "@/app/panel/clientes/[id]/cerrar-datos";
import { comisionLeida, conCifra, montoLeido } from "@/app/panel/clientes/cifra";
import { armarCartera, type FilaCasa, type FilaCliente, type FilaVisita } from "@/lib/crm/cartera";
import type { Moneda } from "@/lib/crm/dinero";
import { aFormulario, bien, mismosDatos } from "@/lib/panel/resultado";

const AHORA = new Date("2026-12-23T18:00:00Z");
const ZONA = "America/Costa_Rica";

const cliente = (x: Partial<FilaCliente> = {}): FilaCliente => ({
  id: "laura",
  nombre: "Laura Méndez",
  telefono: "+50688880001",
  etapa: "negociando",
  etapa_at: "2026-12-10T15:00:00Z",
  created_at: "2026-11-20T15:00:00Z",
  busca: { operacion: "venta" },
  origen: "whatsapp",
  seguimiento_fecha: null,
  seguimiento_nota: null,
  motivo_perdida: null,
  ultima_actividad_at: null,
  oferta_monto: null,
  oferta_moneda: "USD",
  propiedad_interes_id: "escazu",
  cierre_propiedad_id: null,
  cierre_precio: null,
  cierre_comision: null,
  cierre_moneda: "USD",
  cierre_at: null,
  ...x,
});
const casa = (x: Partial<FilaCasa> & { id: string }): FilaCasa => ({ titulo: x.id, codigo: `C-${x.id}`, zona: "Escazú", precio: 400_000, moneda: "USD", operacion: "venta", estado: "activa", ...x });
const CASAS = [
  casa({ id: "atenas", titulo: "Atenas", estado: "vendida" }),
  casa({ id: "belen", titulo: "Belén", precio: "1500", operacion: "alquiler" }),
  casa({ id: "cariari", titulo: "Cariari", estado: "reservada", precio: 200_000_000, moneda: "CRC" }),
  casa({ id: "escazu", titulo: "Escazú" }),
];
const visita = (inicio: string, x: Partial<FilaVisita> = {}): FilaVisita => ({ id: inicio, contacto_id: "laura", propiedad_id: "escazu", inicio, estado: "agendada", ...x });

function datos(suyo: Partial<FilaCliente> = {}, extra: { otros?: FilaCliente[]; visitas?: FilaVisita[] } = {}) {
  const visitas = [...(extra.visitas ?? [])].sort((a, b) => b.inicio.localeCompare(a.inicio));
  const clientes = armarCartera({ clientes: [cliente(suyo), ...(extra.otros ?? [])], casas: CASAS, visitas, chats: [], comisionPct: 5, zona: "America/Costa_Rica", ahora: AHORA });
  return datosDelCierre({ cliente: clientes[0]!, clientes, casas: CASAS, visitas, comisionPct: 5, zona: ZONA, ahora: AHORA });
}
const concepto = (filas: ReturnType<typeof cuentaDelCierre>, nombre: string) => filas?.find((f) => f.concepto === nombre)?.monto;

describe("lo que lleva la ventana de cerrar la venta", () => {
  it("abre con la casa que le interesa y lo que ofreció por ella; con otra casa, su precio de lista", () => {
    const d = datos({ oferta_monto: "372000" });
    expect(d).toMatchObject({ nombre: "Laura Méndez", casa: "escazu", hoy: "2026-12-23", oferta: { monto: 372_000, moneda: "USD" }, cierre: null });
    expect(precioPropuesto(d, "escazu")).toEqual({ precio: "372.000", moneda: "USD" });
    expect(precioPropuesto(d, "cariari")).toEqual({ precio: "200.000.000", moneda: "CRC" });
    expect(precioPropuesto(d, null)).toEqual({ precio: "", moneda: "USD" });
  });

  it("primero sus casas, luego las que están en oferta y al final las que ya no", () => {
    const d = datos({}, { visitas: [visita("2026-12-01T16:00:00Z", { propiedad_id: "belen", estado: "realizada" })] });
    expect(d.casas.map((c) => [c.id, c.suya, c.aviso])).toEqual([
      ["escazu", true, null],
      ["belen", true, null],
      ["cariari", false, "Reservada"],
      ["atenas", false, "Ya está vendida"],
    ]);
  });

  it("dice quién más quiere cada casa: solo clientes activos, y a él no", () => {
    const otros = [
      cliente({ id: "ana", nombre: "Ana" }),
      cliente({ id: "sin", nombre: null, telefono: "+50688880009" }),
      cliente({ id: "perdido", nombre: "Pedro", etapa: "perdido" }),
      cliente({ id: "otra", nombre: "Marta", propiedad_interes_id: "belen" }),
    ];
    expect(datos({}, { otros }).quieren).toEqual({ escazu: ["Ana", "+506 8888 0009"], belen: ["Marta"] });
  });

  it("las visitas que vienen, de la más próxima a la última, y solo las de la casa elegida", () => {
    const visitas = [
      visita("2026-12-26T16:00:00Z"),
      visita("2026-12-24T16:00:00Z", { propiedad_id: "belen" }),
      visita("2026-12-27T16:00:00Z", { estado: "cancelada" }),
      visita("2026-12-20T16:00:00Z"),
      visita("2026-12-28T16:00:00Z", { contacto_id: "ana" }),
    ];
    const d = datos({}, { visitas });
    expect(d.visitas.map((v) => v.cuando)).toEqual(["jueves 24 de diciembre, 10:00 a. m.", "sábado 26 de diciembre, 10:00 a. m."]);
    expect(visitasDelCierre(d, "escazu").map((v) => v.casa)).toEqual(["escazu"]);
    expect(visitasDelCierre(d, null)).toHaveLength(2);
  });

  it("al corregir abre con lo anotado y no con la oferta", () => {
    const d = datos({ etapa: "cerrado", oferta_monto: 372_000, cierre_propiedad_id: "escazu", cierre_precio: "380000.5", cierre_comision: "15000", cierre_at: "2026-12-20T05:00:00Z" });
    expect(seCorrige(d)).toBe(true);
    // Las 11 de la noche del 19 en Costa Rica.
    expect(d.cierre).toEqual({ casa: "escazu", precio: 380_000.5, comision: 15_000, moneda: "USD", dia: "2026-12-19" });
    expect(precioPropuesto(d, "escazu")).toEqual({ precio: "380.000,50", moneda: "USD" });
  });

  it("al corregir, la comisión que ya tenía se ve en su campo; al cambiar el precio sigue siendo la misma parte", () => {
    const campo = (x: Partial<FilaCliente>) => comisionEnElCampo(datos({ etapa: "cerrado", cierre_propiedad_id: "escazu", cierre_precio: 380_000, cierre_at: "2026-12-20T18:00:00Z", ...x })).replace(/\u00a0/g, " ");
    // Un porcentaje redondo se ve como porcentaje; lo demás, como el monto que se escribió.
    expect(campo({ cierre_comision: 15_200 })).toBe("4 %");
    expect(campo({ cierre_comision: "17100.00" })).toBe("4,5 %");
    expect(campo({ cierre_comision: 15_000 })).toBe("15.000");
    expect(campo({ cierre_comision: "15000.5" })).toBe("15.000,50");
    expect(campo({ cierre_comision: 0 })).toBe("0 %");
    // Un monto chico va con su signo: «50» se leería de otra manera.
    expect(campo({ cierre_propiedad_id: "belen", cierre_precio: 1_500, cierre_comision: 50 })).toBe("$50");
    // En un alquiler la de siempre es un mes: el campo vacío ya lo dice.
    expect(campo({ cierre_propiedad_id: "belen", cierre_precio: 1_500, cierre_comision: 1_500 })).toBe("");
    expect(campo({ cierre_propiedad_id: "belen", cierre_precio: 1_500, cierre_comision: 750 })).toBe("50 %");
    expect(campo({ cierre_comision: null })).toBe("");
    expect(comisionEnElCampo(datos())).toBe("");

    const d = datos({ etapa: "cerrado", cierre_propiedad_id: "escazu", cierre_precio: 380_000, cierre_comision: 15_200, cierre_at: "2026-12-20T18:00:00Z" });
    const con = (precio: string) => concepto(cuentaDelCierre(d, { casa: "escazu", precio, moneda: "USD", comision: comisionEnElCampo(d) }), "Tu comisión");
    expect(con("380.000")).toBe(15_200);
    expect(con("350.000")).toBe(14_000);
  });

  it("si cerró sin anotar el precio, todavía se está anotando", () => {
    const d = datos({ etapa: "cerrado", cierre_at: "2026-12-20T18:00:00Z" });
    expect(seCorrige(d)).toBe(false);
    expect(d.casa).toBe("escazu");
    expect(cierreActual(d)).toBeNull();
  });

  it("una venta sin casa anotada se corrige sin ponerle la que le interesaba", () => {
    expect(datos({ etapa: "cerrado", cierre_precio: 380_000, cierre_at: "2026-12-20T18:00:00Z" }).casa).toBeNull();
  });

  it("el recordatorio, con su día y lo que decía", () => {
    expect(datos({ seguimiento_fecha: "2026-12-26", seguimiento_nota: "Llamarla por la oferta" }).recordatorio).toBe("el sábado 26 de diciembre: Llamarla por la oferta");
    expect(datos({ seguimiento_fecha: "2026-12-23" }).recordatorio).toBe("hoy");
    expect(datos().recordatorio).toBeNull();
  });
});

describe("debajo de lo que ofreció", () => {
  const pista = (escrito: string, casa: string | null = "escazu", moneda: "USD" | "CRC" = "USD") => pistaDeOferta(datos(), casa, escrito, moneda);

  it("dice cuánto piden y, con el monto completo, cómo queda", () => {
    expect(pista("")).toBe("Piden $400.000");
    expect(pista("372.000")).toBe("Piden $400.000: ofrece 7 % menos");
    expect(pista("400.000")).toBe("Piden $400.000: ofrece lo que pide");
    expect(pista("1.400", "belen")).toBe("Piden $1.500 al mes: ofrece 6,7 % menos");
    expect(pista("372.000", null)).toBeUndefined();
  });
  it("a medio escribir, con una coma dudosa o en otra moneda no compara", () => {
    for (const x of ["3", "37.2", "372,000"]) expect(pista(x), x).toBe("Piden $400.000");
    expect(pista("190.000.000", "escazu", "CRC")).toBe("Piden $400.000");
  });
  it("con un cero de más lo pregunta, igual que al guardar", () => {
    expect(pista("3.720.000")).toBe("Piden $400.000. ¿No sobra un cero?");
    expect(pista("1.200.000")).toBe("Piden $400.000: ofrece 200 % más");
  });
});

describe("la cuenta mientras escribe", () => {
  const d = datos();
  it("la misma que queda guardada: lista, descuento, comisión e IVA", () => {
    const filas = cuentaDelCierre(d, { casa: "escazu", precio: "380.000", moneda: "USD", comision: "4,5" });
    expect(concepto(filas, "Precio de lista")).toBe(400_000);
    expect(concepto(filas, "Descuento negociado")).toBe(-20_000);
    expect(concepto(filas, "Tu comisión")).toBe(17_100);
    expect(concepto(filas, "Total a facturar")).toBe(19_323);
  });

  it("en un alquiler, un mes de renta; y con otra moneda no se compara con la lista", () => {
    expect(operacionDe(d, "belen")).toBe("alquiler");
    expect(concepto(cuentaDelCierre(d, { casa: "belen", precio: "1.400", moneda: "USD", comision: "" }), "Tu comisión")).toBe(1_400);
    expect(concepto(cuentaDelCierre(d, { casa: "cariari", precio: "380.000", moneda: "USD", comision: "" }), "Precio de lista")).toBeUndefined();
  });

  it("no hay cuenta mientras no se entienda el precio", () => {
    for (const precio of ["", "1,180", "3", "doscientos"]) expect(cuentaDelCierre(d, { casa: "escazu", precio, moneda: "USD", comision: "" })).toBeNull();
  });

  it("al corregir sin tocar el precio, la comisión vacía es la que ya tenía", () => {
    const corregir = datos({ etapa: "cerrado", cierre_propiedad_id: "escazu", cierre_precio: 380_000, cierre_comision: 15_000, cierre_at: "2026-12-20T18:00:00Z" });
    const con = (precio: string) => concepto(cuentaDelCierre(corregir, { casa: "escazu", precio, moneda: "USD", comision: "" }), "Tu comisión");
    expect(con("380.000")).toBe(15_000);
    expect(con("390.000")).toBe(19_500);
  });
});

it("la cuenta se lee de un vistazo: sin aclarar lo que ya se entiende", () => {
  const filas = renglonesDeCuenta(cuentaDelCierre(datos(), { casa: "escazu", precio: "380.000", moneda: "USD", comision: "" })!);
  expect(filas.map((f) => [f.concepto, f.detalle])).toEqual([
    ["Precio de lista", undefined],
    ["Descuento negociado", "5\u00a0% de la lista"],
    ["Precio final", undefined],
    ["Tu comisión", "5\u00a0% del precio final"],
    ["IVA 13 % (estimado)", undefined],
    ["Total a facturar", undefined],
  ]);
});

describe("un monto como se dice", () => {
  it.each<[string, Moneda, string, Moneda]>([
    ["372 mil", "USD", "372000", "USD"],
    ["1,2 millones", "USD", "1200000", "USD"],
    ["₡95 millones", "USD", "95000000", "CRC"],
    // Con dólares puestos en el campo se guardaba como $180.000.000.
    ["₡180.000.000", "USD", "180.000.000", "CRC"],
    ["372.000", "CRC", "372.000", "CRC"],
    // ¿1,25 o 1.250? Va como está y lo pregunta el servidor.
    ["1.250 millones", "CRC", "1.250 millones", "CRC"],
    ["", "CRC", "", "CRC"],
  ])("«%s» con %s", (escrito, moneda, monto, cual) => {
    expect(montoLeido(escrito, moneda)).toEqual({ monto, moneda: cual });
  });

  it("de la comisión solo cambia la que dice miles o millones: en las demás, el símbolo dice si es un monto o un porcentaje", () => {
    expect(["15 mil", "$15 mil", "1 millón"].map(comisionLeida)).toEqual(["15000", "15000", "1000000"]);
    for (const igual of ["", "5", "4,5 %", "$50", "USD 15", "15.000", "un mes"]) expect(comisionLeida(igual)).toBe(igual);
  });

  it("al servidor llega la cifra y el formulario se queda con lo escrito: así reconoce el «Sí, guardarlo así»", async () => {
    const escrito = { cliente: "laura", precio: "₡3 millones", moneda: "USD", comision: "15 mil", casa: "" };
    const f = aFormulario(escrito);
    const llegaron: Record<string, unknown>[] = [];
    await conCifra(async (x) => (llegaron.push(Object.fromEntries(x)), bien()), "precio", "moneda")(f);
    expect(llegaron).toEqual([{ ...escrito, precio: "3000000", moneda: "CRC", comision: "15000" }]);
    expect(mismosDatos(f, aFormulario(escrito))).toBe(true);
  });
});
