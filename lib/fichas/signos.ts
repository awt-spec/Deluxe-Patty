// Las letras de los PDF no traen emojis ni flechas, y react-pdf no los deja en blanco: escribe otras letras encima. «🏡 Casa en Escazú»
// salía «<áCasa en Escazú» en la ficha que ve el cliente, y lo mismo con un nombre de WhatsApp como «María 🌸». Puro.

let dibujables: ReadonlySet<number> | null = null;

/** Los signos que sí tienen dibujo. Los anota `prepararLetras`, que es quien abre los archivos de letra. */
export function anotarSignos(signos: Iterable<number>): void {
  dibujables = new Set(signos);
}

const HUECO = "\uE000";
/** Unen o visten emojis; solos no dicen nada. */
const DE_EMOJI = /[\u200D\uFE0E\uFE0F]/;
const seDibuja = (letra: string) => letra < " " || (!DE_EMOJI.test(letra) && (dibujables?.has(letra.codePointAt(0)!) ?? true));

/** El texto sin lo que no se puede dibujar, que se va con su espacio: «piscina 🏊» es «piscina» y «vista 🌊 en Escazú», «vista en Escazú». */
export function soloLoQueSeDibuja(texto: string): string {
  const letras = [...texto];
  if (letras.every(seDibuja)) return texto;
  return letras
    .map((l) => (seDibuja(l) ? l : HUECO))
    .join("")
    .replace(/(^|\n) *\uE000[\uE000 ]*/g, "$1")
    .replace(/ *\uE000+(?=\n|$)/g, "")
    .replace(/ *\uE000[\uE000 ]*/g, " ");
}
