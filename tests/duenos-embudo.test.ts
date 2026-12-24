import { describe, expect, it } from "vitest";
import {
  cifrasDuenos,
  conCaida,
  diasQuieto,
  embudoDuenos,
  etapaDeCaida,
  haceCuanto,
  mensajeSegunEtapa,
  notaDeDescarte,
  quitarNota,
  sinCaida,
  sumarNota,
} from "@/lib/panel/duenos";
import { leerSenales } from "@/lib/encuentra24/senales";

// El embudo honesto (F5): descartar a un dueño no puede mejorar la conversión, y los que se cayeron se cuentan.

const ahora = new Date("2026-12-23T18:00:00Z");
const EMBUDO = ["nuevo", "nuevo", "nuevo", "contactado", "contactado", "contactado", "respondio", "respondio", "captado"];

describe("el embudo con los que se cayeron", () => {
  it("descartar no mejora la conversión: el que se cayó sigue contando hasta donde llegó", () => {
    const antes = embudoDuenos(EMBUDO);
    // Se descartan los tres que no contestaron: ninguno llegó más lejos.
    const despues = embudoDuenos(EMBUDO.filter((e) => e !== "contactado"), ["contactado", "contactado", "contactado"]);
    expect(despues.map((p) => p.llegaron)).toEqual(antes.map((p) => p.llegaron));
    expect(despues.map((p) => p.conversion)).toEqual(antes.map((p) => p.conversion));
    expect(despues[1]).toMatchObject({ clave: "contactado", ahora: 0, cayeron: 3 });
  });

  it("de un descarte viejo no se sabe hasta dónde llegó: cuenta como encontrado, no como avance", () => {
    const [encontrados, escritos] = embudoDuenos(["contactado"], [null]);
    expect(encontrados).toMatchObject({ llegaron: 2, cayeron: 1 });
    expect(escritos).toMatchObject({ llegaron: 1, conversion: 50, cayeron: 0 });
  });

  it("la etapa en que se cayó se guarda junto a las señales, sin estorbar a las razones ni a las fotos", () => {
    const senales = ["Trato directo", { tipo: "pro", texto: "Su único anuncio" }, { tipo: "foto", url: "https://photos.encuentra24.com/1.jpg" }];
    const con = conCaida(senales, "respondio");
    expect(etapaDeCaida(con)).toBe("respondio");
    expect(leerSenales(con)).toEqual(leerSenales(senales));
    expect(conCaida(con, "visitada").filter((s) => (s as { tipo?: string }).tipo === "caida")).toEqual([{ tipo: "caida", etapa: "visitada" }]);
    expect(sinCaida(con)).toEqual(senales);
    for (const raro of [null, {}, "x", [{ tipo: "caida", etapa: "descartado" }], [{ tipo: "caida" }]]) expect(etapaDeCaida(raro)).toBeNull();
    expect(sinCaida(null)).toEqual([]);
  });
});

describe("cifras de captación", () => {
  const d = (estado_contacto: string, extra: Record<string, unknown> = {}) => ({
    estado_contacto,
    es_dueno: true,
    created_at: "2026-11-02T12:00:00Z",
    estado_at: "2026-11-02T12:00:00Z",
    precio: 100000 as number | string | null,
    moneda: "USD" as string | null,
    ...extra,
  });

  it("cuenta cada grupo; los que ya no son dueños no cuentan en nada", () => {
    const c = cifrasDuenos(
      [
        d("nuevo", { created_at: "2026-12-05T12:00:00Z" }),
        d("nuevo"),
        d("contactado"),
        d("respondio"),
        d("visitada"),
        d("captado", { estado_at: "2026-12-19T12:00:00Z" }),
        d("publicada"),
        d("descartado", { created_at: "2026-12-06T12:00:00Z" }),
        d("descartado", { es_dueno: false, created_at: "2026-12-06T12:00:00Z" }),
      ],
      ahora,
    );
    expect(c).toMatchObject({ encontradosMes: 2, porEscribir: 2, conversando: 3, firmadas: 2, firmadasMes: 1, cayeron: 1, total: 8 });
  });

  it("el valor en conversación va por moneda, sin sumar dólares con colones, y dice a cuántos les falta el precio", () => {
    const c = cifrasDuenos([d("contactado", { precio: "350000.00" }), d("respondio", { precio: 178000000, moneda: "CRC" }), d("visitada", { precio: null }), d("contactado", { moneda: null }), d("nuevo", { precio: 999 })], ahora);
    expect(c.valor).toEqual({ USD: 350000, CRC: 178000000 });
    expect(c.sinPrecio).toBe(2);
  });

  it("el mes es el del corredor: el 30 de noviembre a las 9 de la noche no es diciembre", () => {
    const delFin = d("nuevo", { created_at: "2026-12-01T03:00:00Z" });
    expect(cifrasDuenos([delFin], ahora).encontradosMes).toBe(0);
    expect(cifrasDuenos([delFin], ahora, "UTC").encontradosMes).toBe(1);
  });
});

describe("los días se cuentan por calendario, en la zona del corredor", () => {
  it("de anoche a hoy en la mañana es ayer, no hoy", () => {
    const anoche = "2026-12-23T03:00:00Z"; // 22 de diciembre, 9 de la noche en Costa Rica
    const temprano = Date.parse("2026-12-23T13:00:00Z"); // 23 de diciembre, 7 de la mañana
    expect(haceCuanto(anoche, temprano)).toBe("ayer");
    expect(diasQuieto(anoche, temprano)).toBe(1);
    expect(diasQuieto("no es fecha", temprano)).toBeNull();
  });
});

describe("las notas al descartar", () => {
  it("el motivo se suma al final, con su fecha, y al deshacer se quita solo esa línea", () => {
    const linea = notaDeDescarte("Ya firmó con otra persona", ahora);
    expect(linea).toBe("Descartado el 23 de diciembre: Ya firmó con otra persona");
    const notas = sumarNota("Prefiere llamadas.", linea);
    expect(notas).toBe(`Prefiere llamadas.\n${linea}`);
    expect(sumarNota(null, linea)).toBe(linea);
    expect(quitarNota(notas!, linea)).toBe("Prefiere llamadas.");
    expect(quitarNota(linea, linea)).toBeNull();
    // Lo que el corredor agregó después no se pierde.
    expect(quitarNota(`${notas}\nVolver a llamar en enero`, linea)).toBe("Prefiere llamadas.\nVolver a llamar en enero");
    expect(quitarNota("Otra cosa", linea)).toBe("Otra cosa");
  });

  it("si no cabe, no recorta callado lo que ya estaba escrito", () => {
    expect(sumarNota("x".repeat(1990), notaDeDescarte("No contesta", ahora))).toBeNull();
  });
});

describe("el mensaje según en qué va", () => {
  const dueno = { nombre_anunciante: "Rafael Solano", titulo: "Casa en Ciudad Colón con frutales", zona: "San José provincia, Mora, Colón" };
  const corredor = { nombre: "Deluxe Properties", nombre_contacto: "Patricia" };
  it("no se vuelve a presentar con quien ya contestó, y nunca lleva cifras", () => {
    const m = (e: Parameters<typeof mensajeSegunEtapa>[0]) => mensajeSegunEtapa(e, dueno, corredor);
    expect(m("nuevo")).toContain("Vi en Encuentra24 su anuncio");
    expect(m("contactado")).toContain("Le escribí hace unos días");
    expect(m("respondio")).toMatch(/^Hola, Rafael, buenas\. Le escribe Patricia, de Deluxe Properties\. .*pase a ver/);
    expect(m("visitada")).toContain("Gracias por enseñarme");
    for (const e of ["nuevo", "contactado", "respondio", "visitada", "captado", "publicada"] as const) expect(m(e).replaceAll("Encuentra24", ""), e).not.toMatch(/\d/);
    expect(mensajeSegunEtapa("respondio", { nombre_anunciante: null, titulo: null, zona: null }, { nombre: "Ana", nombre_contacto: null })).toMatch(/^Hola, buenas\. Le escribe Ana\./);
  });
});
