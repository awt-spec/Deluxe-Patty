/** Abre el chat de Patty desde cualquier botón de la página, con una pregunta lista.
 *  Vive aparte para que la barra, el menú y los botones "Pregúntale" no arrastren todo el chat. */
export function abrirPatty(pregunta?: string) {
  window.dispatchEvent(new CustomEvent("abrir-patty", { detail: pregunta ?? null }));
}
