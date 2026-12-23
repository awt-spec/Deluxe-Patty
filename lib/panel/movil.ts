// Lo que dice una hoja del teléfono cuando se vuelve una barra de una línea. Puro.

/** Lo que dice la barra de una línea después de aplicar un cambio: "Listo: <primer cambio>" (o el texto corto). */
export function resumenListo(texto: string, cambios?: string[], max = 48): string {
  const base = (cambios?.find((c) => c.trim()) ?? texto).replace(/\s+/g, " ").trim();
  const corto = base.length > max ? `${base.slice(0, max - 1).trimEnd()}…` : base;
  return corto ? `Listo: ${corto.charAt(0).toLowerCase()}${corto.slice(1)}` : "Listo";
}
