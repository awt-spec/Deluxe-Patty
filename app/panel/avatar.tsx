// La foto redonda de cada cliente, con su inicial, como en WhatsApp: siempre el mismo color (sale de su nombre o teléfono), para
// reconocerlo de un vistazo en cualquier lista. La dibuja FotoRedonda (ui/piezas.tsx).
import { inicialDe } from "@/lib/panel/inicial";

const COLORES = ["#25a18e", "#d1495b", "#3d7ea6", "#e09f3e", "#7b5ea7", "#5c946e", "#c2185b", "#00838f"];

export function colorEInicial(nombre: string | null, telefono: string): { color: string; inicial: string } {
  let h = 0;
  for (const c of nombre ?? telefono) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return { color: COLORES[h % COLORES.length], inicial: inicialDe(nombre) };
}
