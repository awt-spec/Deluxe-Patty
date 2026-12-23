import { fechaDeIso, fechaIso } from "../agenda/tiempo";
import { fechaCorta } from "../formato";

// Lo que pasa con una casa queda escrito en la Historia del cliente (la casa no tiene una propia): «Reservó…», «Le propuse…»,
// «Oferta de…». Aquí están las frases que escribe el ciclo de la casa y cómo se vuelven a leer. Puro.

interface CasaNombrada {
  titulo: string;
  codigo: string;
}

/** "Casa en Escazú (P-001)": el código es lo que permite encontrar la casa aunque le cambien el título. */
const nombrar = (c: CasaNombrada) => `${c.titulo.trim()} (${c.codigo})`;

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
/** "2027-01-15" → "15 de enero de 2027": con año, porque se lee meses después. */
export const fechaConAnio = (iso: string) => `${fechaCorta(iso)} de ${iso.slice(0, 4)}`;

function leerFecha(texto: string): string | null {
  const m = /(\d{1,2}) de (\p{L}+) de (\d{4})/u.exec(texto);
  const mes = m ? MESES.indexOf(m[2]!.toLowerCase()) + 1 : 0;
  if (!m || mes === 0) return null;
  const f = fechaDeIso(`${m[3]}-${String(mes).padStart(2, "0")}-${m[1]!.padStart(2, "0")}`);
  return f && fechaIso(f);
}

export const textoReserva = (c: CasaNombrada, hasta: string | null) => `Reservó ${nombrar(c)}${hasta ? ` hasta el ${fechaConAnio(hasta)}` : ""}`;
export const textoSinReserva = (c: CasaNombrada) => `Se quitó la reserva de ${nombrar(c)}`;

/** Lo que dice un renglón de la Historia sobre una casa que se nombra con su código. */
export type LoQuePaso =
  | { que: "reservo"; codigo: string; hasta: string | null }
  | { que: "sin_reserva" | "propuesta" | "no_le_intereso"; codigo: string };

const FRASES: { que: LoQuePaso["que"]; empieza: string }[] = [
  { que: "reservo", empieza: "Reservó " },
  { que: "sin_reserva", empieza: "Se quitó la reserva de " },
  { que: "propuesta", empieza: "Le propuse " },
  { que: "no_le_intereso", empieza: "No le interesó " },
];

/** Cómo empiezan esos renglones, para pedirle a la base solo los que hablan de una casa. */
export const EMPIEZAN_CON_CASA = FRASES.map((f) => f.empieza);

/** null si el renglón no es de estas frases. El título puede llevar paréntesis: el código es el del último. */
export function leerDeCasa(texto: string): LoQuePaso | null {
  const frase = FRASES.find((f) => texto.startsWith(f.empieza));
  const m = frase && /^.*\(([^()]+)\)(.*)$/su.exec(texto);
  if (!frase || !m) return null;
  const codigo = m[1]!.trim().toUpperCase();
  return frase.que === "reservo" ? { que: "reservo", codigo, hasta: leerFecha(m[2]!) } : { que: frase.que, codigo };
}

/** El título de la casa en «Oferta de $440.000,00 por Casa en Escazú» (las ofertas no llevan código). */
export const tituloDeOferta = (texto: string): string | null => /^Oferta de \S+ por (.+)$/su.exec(texto)?.[1]?.trim() ?? null;
/** "$440.000" de «Oferta de $440.000,00 por…». */
export const montoDeOferta = (texto: string): string | null => /^Oferta de (\S+)/u.exec(texto)?.[1]?.replace(/,00$/, "") ?? null;
/** De qué casas habla una oferta. Si ese título ya no existe (se lo cambiaron), la que le interesa a quien la hizo. */
export function casasDeOferta(texto: string, porTitulo: ReadonlyMap<string, { id: string }[]>, interes: string | null | undefined): string[] {
  const titulo = tituloDeOferta(texto);
  const nombradas = titulo ? porTitulo.get(titulo) : undefined;
  return nombradas ? nombradas.map((c) => c.id) : interes ? [interes] : [];
}

/** Se la dejó de ofrecer: queda en la Historia de quienes la querían, para saber por qué no se les siguió hablando de ella. */
export const textoSePauso = (c: CasaNombrada, motivo: string | null) => `Se pausó ${nombrar(c)}${motivo ? `: ${motivo.charAt(0).toLowerCase()}${motivo.slice(1)}` : ""}`;

const COMO_FUE = "Cómo fue la visita: ";
/**
 * Lo que el panel escribe solo sobre una visita (lib/panel/visitas.ts). El título de la casa va con mayúscula o con número: con eso no
 * se confunde con algo escrito a mano, como «Fue a ver la casa con la esposa».
 */
const DE_VISITA = [
  /^Fue a ver la casa(?: (?<titulo>[\p{Lu}\d].*))?$/su,
  /^No llegó a la visita(?: a (?<titulo>[\p{Lu}\d].*))?$/su,
  /^Visita(?: a (?<titulo>.+?))? del .+?(?: cancelada|, corregida: .+)$/su,
  /^Visita(?: a (?<titulo>.+?))? confirmada para el /su,
  /^Visita agendada(?: a (?<titulo>.+?))? para el /su,
  /^Visita movida del .+ al /su,
  /^La visita del .+ (?:ahora es a (?<titulo>.+?)|quedó sin casa)(?: \(antes, .+\))?$/su,
];
/** Renglones automáticos que quedan como nota. */
const NOTA_AUTOMATICA = /^(Se pausó |Se unió con otro cliente|Hecho: )/;
/** Los botones de "Anotar" sin nada más escrito. */
const SIN_DECIR_NADA = /^(L[oa] llamé|L[oa] vi en persona)\.?$/;

/** De qué casa habla el renglón que dejó una visita. null si no dice o no es de esos. */
export function tituloDeVisita(texto: string): string | null {
  for (const forma of DE_VISITA) {
    const m = forma.exec(texto.trim());
    if (m) return m.groups?.titulo?.trim() ?? null;
  }
  return null;
}

/** ¿Ese renglón dice que la visita se canceló? Lo que contó ahí es por qué no fue, no lo que le pareció la casa. */
export const seCancelo = (renglon: string) => / cancelada$|, corregida: se canceló(?: \(.+\))?$/su.test(renglon.trim());

/** ¿Es lo que contó de una visita al anotar cómo salió? */
export const esComoFue = (texto: string) => texto.startsWith(COMO_FUE);

/**
 * Lo que ella escribió de un cliente (una nota, una llamada, que lo vio en persona), sin lo que el panel anota solo. null si el
 * renglón es automático o no cuenta nada. Un correo o un mensaje no entran: son lo que se le mandó, no lo que dijo.
 */
export function loQueAnoto(a: { tipo: string; texto: string }): string | null {
  const texto = a.texto.trim();
  if (a.tipo === "visita" ? DE_VISITA.some((f) => f.test(texto)) : a.tipo !== "nota" && a.tipo !== "llamada") return null;
  if (NOTA_AUTOMATICA.test(texto) || SIN_DECIR_NADA.test(texto) || leerDeCasa(texto)) return null;
  const dicho = (texto.startsWith(COMO_FUE.trim()) ? texto.slice(COMO_FUE.length) : texto).trim();
  return dicho ? dicho.charAt(0).toUpperCase() + dicho.slice(1) : null;
}
