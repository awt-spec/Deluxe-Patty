/** Abre el buscador general desde cualquier botón. Vive aparte para que la barra no arrastre el buscador entero. */
export function abrirBuscador(texto?: string) {
  window.dispatchEvent(new CustomEvent("abrir-buscador", { detail: texto ?? null }));
}
