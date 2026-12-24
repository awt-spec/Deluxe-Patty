// Una lista del panel como archivo que abre Excel (o Numbers, o Google Sheets) con doble clic. Pura.
// Va separada por punto y coma porque Excel en español usa la coma para los decimales, y empieza con la marca de UTF-8 para que
// las tildes salgan bien.

export type CeldaExcel = string | number | null | undefined;

/** Un teléfono, un número o una fecha pueden empezar con «+» o «-» sin ser una fórmula. */
const SOLO_NUMERO = /^[+-]?[\d\s.,()/-]+$/;

function celda(valor: CeldaExcel): string {
  if (valor === null || valor === undefined) return "";
  const texto = String(valor).replace(/\r\n?/g, "\n").trim();
  // Lo que escribió un cliente nunca se ejecuta como fórmula al abrir el archivo.
  const seguro = /^[=+\-@\t]/.test(texto) && !SOLO_NUMERO.test(texto) ? `'${texto}` : texto;
  return /[;"\n]/.test(seguro) ? `"${seguro.replaceAll('"', '""')}"` : seguro;
}

export function listaExcel(titulos: string[], filas: CeldaExcel[][]): string {
  return `\uFEFF${[titulos, ...filas].map((f) => f.map(celda).join(";")).join("\r\n")}\r\n`;
}

/** Para contestar desde un `route.ts`. `nombre`: sin la terminación («Visitas de diciembre de 2026»). */
export function respuestaExcel(nombre: string, texto: string): Response {
  const archivo = `${nombre.replace(/[\\/:*?"<>|\r\n]+/g, " ").replace(/\s+/g, " ").trim() || "Lista"}.csv`;
  // Hay navegadores que solo entienden el nombre sin tildes; los demás usan el segundo.
  const simple = archivo.normalize("NFD").replace(/[^\x20-\x7e]/g, "");
  return new Response(texto, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${simple}"; filename*=UTF-8''${encodeURIComponent(archivo)}`,
      // Lleva nombres y teléfonos: que no se quede guardada en el camino.
      "Cache-Control": "private, no-store",
    },
  });
}
