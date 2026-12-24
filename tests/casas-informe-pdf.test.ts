import { describe, expect, it } from "vitest";
import { contarPaginas } from "../lib/fichas/diseno";
import { pdfInforme, type DatosPdfInforme } from "../lib/fichas/informe-dueno";
import { elegidoDe, informeDueno, TOPES_INFORME } from "../lib/fichas/informe-texto";
import { MARCA_DELUXE } from "../lib/fichas/marca";
import { rangoDe } from "../lib/panel/periodos";
import { AHORA, anuncio, casa, cliente, detalle, dia, visita, ZONA } from "./casas-base";

// El informe en papel: una página, dos si hay mucho que contar, con la marca del corredor o sin ella.

const d = detalle({
  casas: [casa(), ...[450_000, 480_000, 520_000].map((precio, n) => casa({ id: `o${n}`, codigo: `O-${n}`, titulo: `Otra ${n}`, precio }))],
  clientes: [cliente("c1", { propiedad_interes_id: "k1", etapa: "negociando", oferta_monto: 460_000, anuncio_id: "a1" })],
  anuncios: [anuncio({ publicado_en: dia(41), vence_en: dia(-20) })],
  visitas: [visita("v1", "c1", 9, "realizada"), visita("v2", "c1", 50, "realizada"), visita("v3", "c1", -2, "confirmada")],
});
const informe = informeDueno(d, rangoDe("30", AHORA, ZONA), { ahora: AHORA, zona: ZONA });
const datos = (x: Partial<DatosPdfInforme> = {}): DatosPdfInforme => ({ informe, elegido: elegidoDe(informe), marca: MARCA_DELUXE, corredor: "Deluxe Properties", dueno: null, fecha: "miércoles 23 de diciembre", logo: null, foto: null, ...x });

describe("el PDF para el dueño", () => {
  it("lo normal cabe en una página, con marca o sin ella", async () => {
    const conMarca = await pdfInforme(datos({ dueno: "Carlos R." }));
    expect(conMarca.subarray(0, 5).toString()).toBe("%PDF-");
    expect(contarPaginas(conMarca)).toBe(1);
    expect(contarPaginas(await pdfInforme(datos({ marca: null, elegido: { comentarios: [], hecho: [], sigue: [], comparacion: false } })))).toBe(1);
  }, 30_000);

  it("con todo lleno, y hasta en mayúsculas, nunca pasa de dos", async () => {
    const { comentarios, letras, lineas, letrasLinea } = TOPES_INFORME;
    const lleno = (cuantas: number, largo: number) => Array.from({ length: cuantas }, () => "LE GUSTÓ MUCHO LA COCINA ABIERTA ".repeat(20).slice(0, largo));
    const elegido = { comentarios: lleno(comentarios, letras), hecho: lleno(lineas, letrasLinea), sigue: lleno(lineas, letrasLinea), comparacion: true };
    const largo = { ...informe, casa: { ...informe.casa, titulo: "Casa con piscina, jardín tropical y vista al Valle Central en condominio con seguridad" } };
    expect(contarPaginas(await pdfInforme(datos({ informe: largo, elegido, dueno: "María de los Ángeles Rodríguez" })))).toBe(2);
  }, 30_000);
});
