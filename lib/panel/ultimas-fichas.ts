import { almacenLocal, leerAlmacen } from "./almacen";

// Las últimas fichas que se abrieron (cliente, casa, visita): salen al abrir el buscador, antes de escribir. En el navegador se
// guardan las direcciones, nunca los nombres. Va aparte del buscador, que se descarga al abrirlo: las anota el marco
// (app/panel/ui/marco-cliente.tsx) desde la primera pantalla.

const FICHA = /^\/panel\/(clientes|propiedades|agenda\/visita)\/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const MAX_FICHAS = 8;
const clave = (corredor: string) => `panel-ultimas:${corredor}`;

export const fichasGuardadas = (v: unknown): string[] | null => (Array.isArray(v) && v.length <= MAX_FICHAS && v.every((x) => typeof x === "string" && FICHA.test(x)) ? v : null);
/** Con la que se acaba de abrir de primera. Las listas y los formularios no cuentan. */
export const sumarFicha = (antes: string[], ruta: string): string[] => (FICHA.test(ruta) ? [ruta, ...antes.filter((r) => r !== ruta)].slice(0, MAX_FICHAS) : antes);

export const leerFichas = (corredor: string): string[] => leerAlmacen(almacenLocal(), clave(corredor), fichasGuardadas) ?? [];

export function anotarFicha(corredor: string, ruta: string) {
  const antes = leerFichas(corredor);
  const ahora = sumarFicha(antes, ruta);
  if (ahora === antes) return;
  try {
    almacenLocal()?.setItem(clave(corredor), JSON.stringify(ahora));
  } catch {
    // Almacén lleno o bloqueado: el buscador abre sin lo último, y ya.
  }
}
