import type { Propiedad } from "../datos/tipos";
import { miles } from "../panel/formato-panel";
import { cifrasInventadas, cifrasPermitidas, conCifrasDichas, traeCifra } from "./cifras";
import { corregirConFicha, fraseDiferencia, type CasaComparable } from "./comparar-ficha";
import { lineaContacto, precioCasa } from "./texto";

// "Mejorar el texto con IA" de la imagen para redes. Claude reescribe el texto del corredor (que entra como
// dato, nunca como instrucciones) con los datos de la ficha que le pasa el código. El código revisa lo que
// vuelve: si trae una cifra que no está en la ficha ni en el texto de antes (un precio cambiado, metros o
// distancias inventados), se descarta; si se perdió el precio, el código o el contacto, los vuelve a poner; y si quedó
// un precio, unos cuartos o unos metros que no son los de la ficha (venían del texto de antes), pone los de la ficha.

export type ModoTexto = "mejorar" | "corto" | "vendedor" | "ingles";

export const MODOS_TEXTO: Record<ModoTexto, { boton: string; pedido: string }> = {
  mejorar: { boton: "Mejorarlo", pedido: "Mejora el texto: más claro, ordenado y atractivo, en español, con el mismo largo aproximado." },
  corto: { boton: "Más corto", pedido: "Hazlo más corto: la mitad o menos, en español, solo lo más importante." },
  vendedor: { boton: "Más vendedor", pedido: "Hazlo más vendedor y emotivo (sin exagerar ni prometer nada que no esté en la ficha), en español." },
  ingles: { boton: "En inglés", pedido: "Tradúcelo y adáptalo al inglés para compradores extranjeros, natural y vendedor." },
};

export const esModoTexto = (m: unknown): m is ModoTexto => typeof m === "string" && m in MODOS_TEXTO;

/** Lo que entra (el texto del corredor) y lo que sale: el límite de Instagram para una publicación. */
export const MAX_TEXTO_REDES = 2200;

export type CasaTexto = Pick<Propiedad, "codigo" | "precio" | "moneda" | "operacion"> & Partial<CasaComparable>;
export type Contacto = { nombre: string; whatsapp: string | null };

/** `corregido`: qué decía el texto que no era lo de la ficha (ya cambiado). */
export type RevisionTexto = { ok: true; texto: string; repuesto: string[]; corregido: string[] } | { ok: false; motivo: string };

/** Motivo si el texto pasa del límite (el mismo en todas las acciones del texto); null si cabe. */
export const motivoTextoLargo = (t: string) => (t.length > MAX_TEXTO_REDES ? `El texto es muy largo: déjalo en menos de ${miles(MAX_TEXTO_REDES)} letras.` : null);

/** La casa con todo lo que se compara (lo que no viene cuenta como «la ficha no lo tiene»). */
const comparable = (c: CasaTexto): CasaComparable => ({ tipo: "casa", habitaciones: null, banos: null, m2_construccion: null, m2_terreno: null, ...c });

/** El texto del corredor con los datos de hoy de la ficha, antes de dárselo a la IA; `aviso` lo cuenta en una frase. */
export function textoAlDia(texto: string, casa: CasaTexto): { texto: string; aviso: string | null } {
  const { texto: alDia, corregidas, quedan } = corregirConFicha(texto, comparable(casa));
  const frases = [...corregidas, ...quedan].map(fraseDiferencia);
  return { texto: alDia, aviso: frases.length ? `${frases.join(" ")} Usé lo de la ficha.` : null };
}

export const MOTIVO_CIFRAS =
  "La IA puso un número que no está en la ficha de la casa, así que no usé su versión. Tu texto quedó como estaba.";

/**
 * Revisa el texto que propuso la IA. `ficha` es exactamente lo que se le pasó; `anterior`, el texto del corredor.
 */
export function revisarTextoIA(
  propuesto: string,
  o: {
    ficha: string;
    anterior: string;
    casa: CasaTexto;
    contacto: Contacto;
    modo: ModoTexto;
    /** Lo que pidió el corredor con sus palabras (chat): sus cifras se aceptan, las demás no. */
    dichoPorCorredor?: string;
  },
): RevisionTexto {
  let texto = propuesto.replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  if (!texto) return { ok: false, motivo: "La IA no devolvió texto. Inténtalo de nuevo." };
  if (texto.length > MAX_TEXTO_REDES + 200) return { ok: false, motivo: "La IA lo dejó demasiado largo. Inténtalo de nuevo." };

  const permitidas = conCifrasDichas(
    cifrasPermitidas(o.ficha, o.anterior, o.contacto.whatsapp, lineaContacto(o.casa, o.contacto), precioCasa(o.casa)),
    o.dichoPorCorredor,
  );
  if (cifrasInventadas(texto, permitidas).length > 0) return { ok: false, motivo: MOTIVO_CIFRAS };
  const conFicha = corregirConFicha(texto, comparable(o.casa));
  if (conFicha.quedan.length > 0) return { ok: false, motivo: MOTIVO_CIFRAS };
  texto = conFicha.texto;

  // Lo que nunca se pierde: el precio, el código de la casa y el contacto. Si faltan, el código los repone.
  const repuesto: string[] = [];
  const agregar: string[] = [];
  const precio = precioCasa(o.casa);
  if (precio && o.casa.precio && !traeCifra(texto, Math.round(o.casa.precio))) {
    agregar.push(`💰 ${precio}`);
    repuesto.push("el precio");
  }
  const tieneCodigo = texto.toLowerCase().includes(o.casa.codigo.toLowerCase());
  const tieneContacto = !o.contacto.whatsapp || traeCifra(texto, o.contacto.whatsapp);
  if (!tieneCodigo || !tieneContacto) {
    agregar.push(lineaContacto(o.casa, o.contacto, o.modo === "ingles" ? "en" : "es"));
    repuesto.push(!tieneCodigo && !tieneContacto ? "el código y el contacto" : !tieneCodigo ? "el código" : "el contacto");
  }
  if (agregar.length) texto = `${texto}\n\n${agregar.join("\n")}`;
  return { ok: true, texto: texto.slice(0, MAX_TEXTO_REDES + 400), repuesto, corregido: conFicha.corregidas.map(fraseDiferencia) };
}

/** Si el texto cambió de verdad: no todo pedido lo cambia («cuéntame un chiste»), y si quedó igual no se dice que cambió ni hay qué deshacer. */
export const cambioElTexto = (antes: string, despues: string): boolean => antes.trim() !== despues.trim();

/** Avisos de demostración que versiones anteriores anteponían al texto: se quitan para que nunca se apilen. */
const AVISO_DEMO = /^\s*\((?:Demostraci[oó]n|Demo)\b[^)]*\)\s*/i;

/**
 * En la demo no se gasta IA: una versión simulada hecha por código, con los mismos datos. El aviso de demostración
 * NO va dentro del texto (el que se publica): lo da la respuesta del chat o la nota bajo el campo. Se calcula sobre
 * el texto sin avisos, así que pedirlo dos veces da lo mismo.
 */
export function textoDemo(modo: ModoTexto, anterior: string): string {
  let limpio = anterior;
  while (AVISO_DEMO.test(limpio)) limpio = limpio.replace(AVISO_DEMO, "");
  limpio = limpio.trim();
  if (modo === "corto") {
    const llenas = limpio.split("\n").filter((l) => l.trim());
    return [...llenas.slice(0, 3), "", ...llenas.slice(-2)].join("\n");
  }
  return limpio;
}
