import { clasificarFalla, mensajeDeFalla } from "@/lib/panel/fallas";
import { avisarFalla } from "./ui/aviso-flotante";

/**
 * Qué decir en la tarjeta o en la caja cuando un pedido no llegó al servidor. Si se cerró la sesión o el panel se publicó de nuevo con
 * esta página abierta, repetirlo no sirve: lo dice, y en lo segundo el aviso de abajo ofrece recargarla.
 */
export function porQueFallo(e: unknown, siNo: string): string {
  const falla = clasificarFalla(e);
  if (falla === "vieja") avisarFalla(e, siNo);
  return falla === "vieja" || falla === "sesion" ? mensajeDeFalla(falla) : siNo;
}
