// Reglas puras de las pantallas del panel en el teléfono (< 900 px): la barra que se esconde al bajar, el resumen de una
// sección plegada y cuánto mover la página para que se vea lo que cambió encima de una hoja. Sin DOM: los componentes
// cliente las usan y las pruebas las cubren. Las de la agenda están en agenda-vista.ts.
import { leerCifra, monedaDe, montoExacto } from "../crm/dinero";

/**
 * Barra que se esconde con el desplazamiento: al bajar más de `umbral` px se oculta, al subir se muestra, y cerca
 * de arriba siempre se ve. `null` = no cambia (movimientos chicos, para que no parpadee).
 */
export function cambioBarra(anterior: number, actual: number, umbral = 8, arriba = 80): "ocultar" | "mostrar" | null {
  if (actual <= arriba) return "mostrar";
  const d = actual - anterior;
  if (d > umbral) return "ocultar";
  if (d < -umbral) return "mostrar";
  return null;
}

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

/** "Qué busca: comprar · Escazú · hasta $1.100.000" con los datos que la ficha ya armó (Para, Tipo, Zonas, Hasta, Cuartos). */
export function resumenBusca(datos: { k: string; v: string }[]): string {
  const partes = datos.map(({ k, v }) =>
    k === "Para" ? v.toLowerCase() : k === "Hasta" ? `hasta ${v}` : k === "Cuartos" ? `${v} ${v === "1" ? "cuarto" : "cuartos"}` : v,
  );
  return `Qué busca: ${resumenCampos(partes, 70, "todavía no lo dijo")}`;
}

/** Lo que dice la barra de una línea después de aplicar un cambio: "Listo: <primer cambio>" (o el texto corto). */
export function resumenListo(texto: string, cambios?: string[], max = 48): string {
  const base = (cambios?.find((c) => c.trim()) ?? texto).replace(/\s+/g, " ").trim();
  const corto = base.length > max ? `${base.slice(0, max - 1).trimEnd()}…` : base;
  return corto ? `Listo: ${corto.charAt(0).toLowerCase()}${corto.slice(1)}` : "Listo";
}

/**
 * Cuánto mover la página (px, positivo = bajar) para que un elemento quede a la vista entre `arriba` (lo pegajoso de
 * arriba) y `abajo` (donde empieza la hoja). Si cabe, se centra en ese espacio; si no, su borde de arriba queda en
 * `arriba`. 0 si ya se ve entero.
 */
export function desplazamientoParaVer(el: { top: number; alto: number }, arriba: number, abajo: number): number {
  const espacio = abajo - arriba;
  if (el.top >= arriba && el.top + el.alto <= abajo) return 0;
  if (el.alto >= espacio) return Math.round(el.top - arriba);
  return Math.round(el.top - (arriba + (espacio - el.alto) / 2));
}
