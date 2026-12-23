// Con qué nombre se saluda por escrito al dueño de una casa: «Hola, Cecilia», «Hola, doña Cecilia», «Hola, Sra. Rojas». Puro.

/** El trato solo no dice a quién: va con el nombre que sigue. */
const TRATO = /^(don|doña|señora?|señorita|familia)$/i;
const TRATO_CORTO = /^(sra?|srta|dra?|lic|licda|ing|arq)\.?$/i;
const EMPRESA = /^(inversiones|bienes|grupo|inmobiliaria|propiedades|realty|constructora|desarrollos|corporación|sociedad|el|la|los|las|the)$/i;
/** «El Roble S.A.», «Casa Verde SRL»: termina como el nombre de una sociedad. */
const SOCIEDAD = /[\s,](s\.?\s?a|s\.?\s?r\.?\s?l|s\.?\s?a\.?\s?s|ltda|limitada|inc|llc|corp)\.?$/i;
/** «Deluxe Properties», «RE/MAX Altitud», «Century 21»: una inmobiliaria, aunque empiece como un nombre. */
const INMOBILIARIA = /(^|\s)(propert(y|ies)|realt(y|ors?)|real estate|bienes ra[ií]ces|inmobiliari[ao]s?|re\/?max|century\s?21|coldwell|sotheby.?s|keller williams)(\s|$)/i;

/** "MARÍA" y "maría" → "María"; "" si no parece el nombre de una persona. */
function deNombre(palabra: string): string {
  const p = palabra.replace(/[^\p{L}'’-]/gu, "");
  if (p.length < 2 || EMPRESA.test(p)) return "";
  return p === p.toUpperCase() || p === p.toLowerCase() ? p.charAt(0).toUpperCase() + p.slice(1).toLowerCase() : p;
}

/** null si no hay un nombre que sirva: mejor «Hola.» que un saludo raro. */
export function nombreParaSaludar(nombre: string | null | undefined): string | null {
  const completo = (nombre ?? "").trim();
  if (SOCIEDAD.test(completo) || INMOBILIARIA.test(completo)) return null;
  const [primera = "", segunda = ""] = completo.split(/\s+/);
  const trato = TRATO.test(primera) ? primera.toLowerCase() : TRATO_CORTO.test(primera) ? primera : null;
  const quien = deNombre(trato ? segunda : primera);
  if (!quien) return null;
  return trato ? `${trato} ${quien}` : quien;
}
