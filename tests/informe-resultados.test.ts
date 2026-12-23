import { describe, expect, it } from "vitest";
import type { FilaCliente } from "@/lib/crm/cartera";
import { contarPaginas } from "@/lib/fichas/diseno";
import { registrarFuentes } from "@/lib/fichas/ficha";
import { MARCA_DELUXE } from "@/lib/fichas/marca";
import { generarInformeResultados } from "@/lib/panel/informe-resultados";
import { resultadosDe } from "@/lib/panel/resultados-datos";
import { baseFalsa } from "./base-falsa";
import { pdfCon, textoDelPdf } from "./leer-pdf";
import { AHORA, CLIENTES, contacto, corredor, tablas } from "./resultados-ejemplo";

// Resultados en papel: sale con la marca o sin ella, con muchos cierres se parte bien y sin nada también se arma.

const datos = (clientes: FilaCliente[] = CLIENTES, periodo: "anio" | "mes" = "anio") => {
  const { supabase } = baseFalsa(tablas({ contactos: clientes.map((c) => contacto(c)) }));
  return resultadosDe(supabase, corredor, { periodo, tipo: "todos", ahora: AHORA });
};
const pdf = async (d: ReturnType<typeof datos>, marca: typeof MARCA_DELUXE | null = MARCA_DELUXE) => generarInformeResultados(await d, { nombre: "Deluxe Properties", marca });

describe("el PDF de Resultados", () => {
  it("dice los montos completos aunque antes, en el mismo servidor, se haya armado otro PDF", async () => {
    // Va primero: una ficha con «:» y «Á» en las letras de la marca, sin prepararlas, se comía el 4 de "₡4.800.000".
    registrarFuentes();
    for (const [fontFamily, fontWeight] of [["Playfair", 400], ["Inter", 400], ["Inter", 600]] as const) await pdfCon({ fontFamily, fontWeight }, "Precio: Área");
    const texto = textoDelPdf(await pdf(datos()));
    expect(texto).toContain("Ganado$34.400₡4.800.000");
    expect(texto).toContain("Puedeentrar$57.800₡8.600.000");
  }, 30_000);

  it("sale con la marca del corredor y también sin ella", async () => {
    for (const marca of [MARCA_DELUXE, null]) {
      const p = await pdf(datos(), marca);
      expect(p.subarray(0, 5).toString()).toBe("%PDF-");
      expect(contarPaginas(p)).toBeLessThanOrEqual(3);
    }
  }, 30_000);

  it("sin cierres ni nadie negociando cabe en una página", async () => {
    const nuevos = CLIENTES.filter((c) => c.etapa === "nuevo");
    expect(contarPaginas(await pdf(datos(nuevos, "mes")))).toBe(1);
  }, 30_000);

  const conCierres = async (n: number, nombre: string) =>
    contarPaginas(await pdf(datos(Array.from({ length: n }, (_, i): FilaCliente => ({ ...CLIENTES[0]!, id: `c${i}`, nombre })))));

  it("con cien cierres y nombres larguísimos se parte en páginas, sin caerse", async () => {
    const paginas = await conCierres(100, "María de los Ángeles Rodríguez Montealegre ".repeat(3).trim());
    expect(paginas).toBeGreaterThan(3);
    expect(paginas).toBeLessThan(20);
  }, 60_000);

  it("un nombre pegado, sin espacios, baja de renglón: no tapa la columna de al lado", async () => {
    expect(await conCierres(40, "Mariaguadalupe".repeat(8))).toBeGreaterThan(await conCierres(40, "María"));
  }, 60_000);
});
