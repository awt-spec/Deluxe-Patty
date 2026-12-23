// Barra de abajo del teléfono (app/panel/navegacion.tsx): qué hace el botón de la asistente del centro.

/** En su pantalla ya está a la vista (queda marcado y tocarlo lleva a la caja de escribir); en las demás abre el chat encima. */
export function accionAsistente(ruta: string): "aqui" | "abrir" {
  return ruta.startsWith("/panel/patty") ? "aqui" : "abrir";
}

/** Barra de arriba (app/panel/ui/barra-superior.tsx) en el teléfono: sobra dentro de una conversación, que usa todo el alto. */
export function barraArribaEnTelefono(ruta: string): boolean {
  return !["/panel/conversaciones/", "/panel/patty", "/panel/probar"].some((r) => ruta.startsWith(r));
}
