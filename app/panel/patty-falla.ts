import { clasificarFalla, mensajeDeFalla } from "@/lib/panel/fallas";
import { avisarFalla } from "./ui/aviso-flotante";

/**
 * Qué decir en la tarjeta o en la caja cuando un pedido no llegó al servidor. Si el panel se publicó de nuevo con esta página abierta,
 * repetirlo no sirve: lo dice, y el aviso de abajo ofrece recargarla.
 */
export function porQueFallo(e: unknown, siNo: string): string {
  if (clasificarFalla(e) !== "vieja") return siNo;
  avisarFalla(e, siNo);
  return mensajeDeFalla("vieja");
}
