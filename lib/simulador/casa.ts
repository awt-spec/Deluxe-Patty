// La casa por la que pregunta el cliente de una prueba. Puro: lo usan el navegador y la calificación.

export interface CasaDePrueba {
  id: string;
  codigo: string;
  titulo: string;
}

/** Lo mismo que trae el botón de WhatsApp de esa casa en el sitio (lib/sitio/publico.ts): así llegan casi todos. */
export const fraseDeCasa = (c: CasaDePrueba) => `Hola, me interesa la propiedad ${c.codigo} (${c.titulo}) que vi en su sitio web.`;
const esPorLaCasa = (c: CasaDePrueba) => ` Es por la propiedad ${c.codigo} (${c.titulo}).`;

const nombra = (texto: string, c: CasaDePrueba) => texto.toLowerCase().includes(c.codigo.toLowerCase());

/** La caja de escribir al elegir una casa. Lo que la persona ya escribió se queda. */
export function conCasa(texto: string, casa: CasaDePrueba | null, antes: CasaDePrueba | null): string {
  const propio = (antes ? texto.replace(fraseDeCasa(antes), "").replace(esPorLaCasa(antes), "") : texto).trim();
  if (!casa) return propio;
  if (!propio) return fraseDeCasa(casa);
  return nombra(propio, casa) ? propio : propio + esPorLaCasa(casa);
}

/** Una pregunta que se manda de un toque: con la casa elegida, si en esta prueba todavía no se habló de ella. */
export const conCodigo = (pregunta: string, casa: CasaDePrueba | null, dicho: string[]): string => (casa && !dicho.some((t) => nombra(t, casa)) ? conCasa(pregunta, casa, null) : pregunta);

const SALUDO = /^(?:[¡!\s]*(?:hola|buen[oa]s?(?: (?:d[ií]as|tardes|noches))?)[\s,.!¡]*)+/iu;

/** Con qué tema queda lo que se le enseña desde una respuesta. Lo de una casa lleva su código: no vale para las demás. */
export function temaParaEnsenar(pregunta: string, casa: CasaDePrueba | null): string {
  const sinCasa = casa ? conCasa(pregunta, null, casa) : pregunta.trim();
  const tema = sinCasa.replace(SALUDO, "").trim();
  if (!casa) return tema || sinCasa;
  if (nombra(tema, casa)) return tema;
  return `${tema || casa.titulo} (${casa.codigo})`;
}
