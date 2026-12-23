import type { AnuncioE24 } from "./parsear";

// Corredores conocidos: a quién reconoce la búsqueda semanal y qué se guarda al marcar «Es corredor». Quedarse corto deja pasar a un
// corredor, que se quita con un toque; pasarse esconde a un dueño de verdad sin que nadie se entere. Por eso el nombre cuenta solo si
// distingue a una persona o a una empresa. Puro.

export interface Bloqueado {
  nombre: string | null;
  anunciante_e24_id: string | null;
  telefono?: string | null;
}

export function normalizarNombre(nombre: string): string {
  return nombre
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const lista = (t: string) => new Set(t.trim().split(/\s+/));

/** Con una de estas palabras es una empresa o un agente: ya no puede ser un dueño que se llama igual. */
const DE_EMPRESA = lista(`
  inmobiliaria inmobiliarias inmuebles raices realty realtor realtors estate properties property propiedades remax century coldwell keller
  sothebys grupo group broker brokers corredor corredora corredores asesor asesora asesores agente agentes inversiones desarrollos
  desarrolladora constructora consultores asociados ltda srl
`);
const EMPRESA_EN_DOS = /\bre max\b|\bs a\b|\bs r l\b/;

/** Lo que se escribe en vez del nombre, y lo que lo acompaña: no dice quién es. */
const NO_ES_NOMBRE = lista(`
  de del la las los y e el en don dona sr sra srta senor senora lic licda ing arq dr dra familia fam dueno duena duenos directo directa
  propietario propietaria particular vendedor vendedora vendo vende venta ventas alquilo alquiler casa casas lote lotes apartamento
  apartamentos trato contacto usuario cliente anunciante privado costa rica
`);

/** Nombres de pila corrientes: «Juan Carlos» son dos palabras y no distingue a nadie. */
const DE_PILA = lista(`
  adriana alberto alejandra alejandro alfredo alicia alonso alvaro amalia ana andrea andres angel angela angelica antonio armando arturo
  beatriz bernardo bryan camila carla carlos carmen carolina catalina cecilia cesar christian clara claudia cristian cristina daniel
  daniela david diana diego edgar eduardo elena elizabeth emilia emilio enrique erick erika ernesto esteban eugenia eva fabian fabiola
  federico felipe fernanda fernando flor francisco gabriel gabriela gerardo german gilberto giovanni gloria gonzalo graciela guillermo
  gustavo hannia harold hector henry hernan hugo ignacio ileana ines irene isabel ivan ivannia jacqueline jaime javier jeffry jessica
  jesus jimena joaquin johanna jonathan jorge jose josue juan juana julia julian julio karen karina karla katherine kattia kenneth laura
  leonardo leticia lorena lucia luis luz manuel marcela marco marcos margarita maria mariana marianela maribel mario marlen marta martha
  mauricio melissa mercedes miguel milena minor monica natalia oscar olga orlando pablo paola patricia paula pedro pilar priscilla
  rafael ramon randall raul rebeca ricardo roberto rocio rodolfo rodrigo roger ronald rosa rosario roxana ruben sandra sara sergio
  shirley silvia sofia sonia stephanie steven susana tatiana teresa valeria vanessa veronica victor victoria viviana walter wendy
  william xinia yamileth yolanda
`);

/** ¿El nombre alcanza para reconocer a alguien? Nombre y apellido, o una empresa. */
export function nombreDistingue(nombre: string): boolean {
  const n = normalizarNombre(nombre);
  if (!/[a-z]/.test(n)) return false;
  const palabras = n.split(" ");
  if (EMPRESA_EN_DOS.test(n) || palabras.some((p) => DE_EMPRESA.has(p))) return true;
  // Las iniciales («Ana M.») y los números no cuentan como apellido.
  const suyas = palabras.filter((p) => p.length > 1 && /[a-z]/.test(p) && !NO_ES_NOMBRE.has(p));
  return suyas.length >= 2 && suyas.some((p) => !DE_PILA.has(p));
}

/** Los dígitos como se escriben en un anuncio: el 506 casi nunca se pone. */
const nacional = (telefono: string) => telefono.replace(/\D/g, "").replace(/^506(?=\d{8}$)/, "");

/** El teléfono dentro de un texto, con los espacios, puntos, guiones o paréntesis que le pongan, y sin ser parte de otro número. */
function patronTelefono(digitos: string): RegExp {
  const entre = "[\\s.()\\-]*";
  return new RegExp(`(?<!\\d)(?:(?:\\+|00)?${entre}506${entre})?${[...digitos].join(entre)}(?!\\d)`);
}

/** ¿El anuncio es de un corredor conocido? Una fila con cuenta se compara solo por su cuenta: su nombre lo puede tener otra persona. */
export function esConocido(bloqueados: readonly Bloqueado[]): (a: Pick<AnuncioE24, "titulo" | "descripcion" | "anunciante">) => boolean {
  const cuentas = new Set<string>();
  const nombres = new Set<string>();
  const telefonos = new Map<string, RegExp>();
  for (const b of bloqueados) {
    const digitos = nacional(b.telefono ?? "");
    if (digitos.length >= 8) telefonos.set(digitos, patronTelefono(digitos));
    if (b.anunciante_e24_id) cuentas.add(b.anunciante_e24_id);
    else if (b.nombre && nombreDistingue(b.nombre)) nombres.add(normalizarNombre(b.nombre));
  }
  return (a) => {
    if (a.anunciante.id && cuentas.has(a.anunciante.id)) return true;
    if ([a.anunciante.nombre, a.anunciante.empresa].some((n) => n && nombres.has(normalizarNombre(n)))) return true;
    if (telefonos.size === 0) return false;
    const texto = `${a.titulo}\n${a.descripcion}`;
    const digitos = texto.replace(/\D/g, "");
    // Primero lo barato: buscar cada número con su patrón en cada anuncio sería lento con una lista larga.
    return [...telefonos].some(([d, patron]) => digitos.includes(d) && patron.test(texto));
  };
}

export interface FilaBloqueo {
  nombre: string | null;
  anunciante_e24_id: string | null;
  telefono: string | null;
}

interface Anunciante {
  nombre: string | null;
  cuenta: string | null;
  telefono: string | null;
}

/** ¿Ya está en Corredores conocidos? Con cuenta, por su cuenta; sin ella, por su teléfono o por su nombre completo. */
export function yaConocido(d: Anunciante, conocidos: readonly Bloqueado[]): boolean {
  if (d.cuenta) return conocidos.some((b) => b.anunciante_e24_id === d.cuenta);
  if (d.telefono && conocidos.some((b) => b.telefono === d.telefono)) return true;
  if (!d.nombre || !nombreDistingue(d.nombre)) return false;
  const nombre = normalizarNombre(d.nombre);
  return conocidos.some((b) => !b.anunciante_e24_id && !!b.nombre && normalizarNombre(b.nombre) === nombre);
}

/** «Es corredor»: qué se guarda para reconocerlo la próxima vez (null: nada sirve o ya estaba) y qué se le dice, sin prometer de más. */
export function bloqueoPara(d: Anunciante, conocidos: readonly Bloqueado[]): { fila: FilaBloqueo | null; aviso: string } {
  if (yaConocido(d, conocidos)) return { fila: null, aviso: "Ya estaba en Corredores conocidos: quité también este anuncio." };
  const nombre = d.nombre?.trim() || null;
  // El teléfono no se puede repetir en la lista: si ya es de otro conocido, se guarda solo la cuenta.
  const telefono = conocidos.some((b) => b.telefono === d.telefono) ? null : d.telefono;
  const fila = { nombre, anunciante_e24_id: d.cuenta, telefono };
  if (d.cuenta || (nombre && nombreDistingue(nombre))) return { fila, aviso: `Listo: lo que publique ${nombre ?? "esa cuenta"} ya no sale como dueño directo.` };
  if (d.telefono) return { fila, aviso: "Guardé su teléfono: si otro anuncio lo trae, no sale como dueño directo." };
  return {
    fila: null,
    aviso: nombre ? `Solo sé que se llama ${nombre}, y eso no alcanza para reconocerlo: solo quité este anuncio.` : "No tengo su nombre ni su cuenta: solo quité este anuncio.",
  };
}
