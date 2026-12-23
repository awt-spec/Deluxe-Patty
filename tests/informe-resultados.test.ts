import { describe, expect, it } from "vitest";
import type { FilaCliente } from "@/lib/crm/cartera";
import { contarPaginas } from "@/lib/fichas/diseno";
import { MARCA_DELUXE } from "@/lib/fichas/marca";
import { generarInformeResultados } from "@/lib/panel/informe-resultados";
import { resultadosDe } from "@/lib/panel/resultados-datos";
import { baseFalsa } from "./base-falsa";
import { AHORA, CLIENTES, contacto, corredor, tablas } from "./resultados-ejemplo";

// Resultados en papel: sale con la marca o sin ella, con muchos cierres se parte bien y sin nada también se arma.

const datos = (clientes: FilaCliente[] = CLIENTES, periodo: "anio" | "mes" = "anio") => {
  const { supabase } = baseFalsa(tablas({ contactos: clientes.map((c) => contacto(c)) }));
  return resultadosDe(supabase, corredor, { periodo, tipo: "todos", ahora: AHORA });
};
const pdf = async (d: ReturnType<typeof datos>, marca: typeof MARCA_DELUXE | null = MARCA_DELUXE) => generarInformeResultados(await d, { nombre: "Deluxe Properties", marca });

describe("el PDF de Resultados", () => {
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

  it("con cien cierres y nombres larguísimos se parte en páginas, sin caerse", async () => {
    const [modelo] = CLIENTES;
    const muchos = Array.from({ length: 100 }, (_, i): FilaCliente => ({ ...modelo!, id: `c${i}`, nombre: `María de los Ángeles Rodríguez Montealegre ${i} `.repeat(3).trim() }));
    const paginas = contarPaginas(await pdf(datos(muchos)));
    expect(paginas).toBeGreaterThan(3);
    expect(paginas).toBeLessThan(20);
  }, 60_000);
});
