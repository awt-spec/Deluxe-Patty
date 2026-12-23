// Con qué nombre se saluda por escrito al dueño de una casa: «Hola, Cecilia», «Hola, doña Cecilia», «Hola, Sra. Rojas». Puro.

/** El trato solo no dice a quién: va con el nombre que sigue. */
const TRATO = /^(don|doña|señora?|señorita|familia)$/i;
const TRATO_CORTO = /^(sra?|srta|dra?|lic|licda|ing|arq)\.?$/i;
const EMPRESA = /^(inversiones|bienes|grupo|inmobiliaria|propiedades|realty|constructora|desarrollos|corporación|sociedad)$/i;

/** "MARÍA" y "maría" → "María"; "" si no parece el nombre de una persona. */
function deNombre(palabra: string): string {
  const p = palabra.replace(/[^\p{L}'’-]/gu, "");
  if (p.length < 2 || EMPRESA.test(p)) return "";
  return p === p.toUpperCase() || p === p.toLowerCase() ? p.charAt(0).toUpperCase() + p.slice(1).toLowerCase() : p;
}

/** null si no hay un nombre que sirva: mejor «Hola.» que un saludo raro. */
export function nombreParaSaludar(nombre: string | null | undefined): string | null {
  const [primera = "", segunda = ""] = (nombre ?? "").trim().split(/\s+/);
  const trato = TRATO.test(primera) ? primera.toLowerCase() : TRATO_CORTO.test(primera) ? primera : null;
  const quien = deNombre(trato ? segunda : primera);
  if (!quien) return null;
  return trato ? `${trato} ${quien}` : quien;
}
