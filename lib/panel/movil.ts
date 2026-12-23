// Reglas puras de las hojas y las secciones plegadas del panel: su resumen en una línea y lo que dicen después de un cambio.
import { leerCifra, monedaDe, montoExacto } from "../crm/dinero";

/** El precio de la sección plegada como lo muestra el panel: "$350.000" o "₡350.000"; lo que no sea un número queda tal cual. */
export function resumenPrecio(precio: string, moneda: string): string {
  // Mismas reglas que el servidor (leerCifra): "450.000", "450,000", "$ 450000", "1.250.000,50".
  const n = leerCifra(precio);
  if (n === null) return "";
  return typeof n === "number" ? montoExacto(n, monedaDe(moneda)) : precio.trim();
}

/** Resumen de lo ya llenado en una sección plegada: los valores no vacíos, separados por " · ", cortado a `max`. */
export function resumenCampos(valores: (string | null | undefined)[], max = 64, vacio = "Sin llenar"): string {
  const llenos = valores.map((v) => (v ?? "").replace(/\s+/g, " ").trim()).filter(Boolean);
  if (!llenos.length) return vacio;
  const texto = llenos.join(" · ");
  return texto.length > max ? `${texto.slice(0, max - 1).trimEnd()}…` : texto;
}

/** Lo que dice la barra de una línea después de aplicar un cambio: "Listo: <primer cambio>" (o el texto corto). */
export function resumenListo(texto: string, cambios?: string[], max = 48): string {
  const base = (cambios?.find((c) => c.trim()) ?? texto).replace(/\s+/g, " ").trim();
  const corto = base.length > max ? `${base.slice(0, max - 1).trimEnd()}…` : base;
  return corto ? `Listo: ${corto.charAt(0).toLowerCase()}${corto.slice(1)}` : "Listo";
}
