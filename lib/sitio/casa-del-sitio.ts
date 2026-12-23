import { leerCifra } from "../crm/dinero";
import type { Foto } from "../datos/tipos";
import type { DatosPropiedad } from "../panel/formularios";
import { limpiarTexto } from "../panel/texto-libre";

// Casas que vienen del sitio web del corredor (código DP-XXXXXX): qué manda el sitio y qué manda el portal. Reglas puras,
// sin base ni red: las usan la importación, las acciones del panel y la pantalla de la casa.
//
// La importación (lib/sitio/importar.ts, cada 10 minutos) vuelve a escribir los datos de la casa con lo que diga el sitio.
// Del portal se respeta:
//  - el estado que puso la corredora (vendida, reservada, pausada…): queda una marca (lib/sitio/marcas-de-estado.ts);
//  - la zona que confirmó: queda como respuesta de "Ubicación <código>" en `conocimiento`;
//  - las fotos que subió solo al portal (quedan al final) y las versiones mejoradas o ilustrativas de cualquiera.

export type EstadoCasa = DatosPropiedad["estado"];

/** Código que viene del sitio (DP- y 6 letras o números): así se distinguen de las casas hechas en el portal. */
export const CODIGO_SITIO = /^DP-[0-9A-Z]{6}$/;
export const esCodigoDelSitio = (codigo: string) => CODIGO_SITIO.test(codigo.toUpperCase());

/**
 * El estado con que queda la casa después de importar.
 *  - El sitio la tiene vendida u oculta: gana siempre (nunca se ofrece algo que el sitio ya no ofrece). Si la corredora ya
 *    la había dado por vendida o alquilada y el sitio solo la oculta, sigue así: tampoco se ofrece y dice más que "pausada".
 *  - El sitio la tiene disponible: vale lo que marcó la corredora y, si no marcó nada, está en oferta.
 */
export function estadoAlImportar(sitio: EstadoCasa, marca: EstadoCasa | null | undefined): EstadoCasa {
  if (sitio === "activa") return marca ?? "activa";
  if (sitio === "inactiva" && (marca === "vendida" || marca === "alquilada")) return marca;
  return sitio;
}

/** Lo que dice el sitio de una casa: su estado, "no_esta" si ya no la lista o "sin_leer" si el sitio no contestó. */
export type EnElSitio = EstadoCasa | "no_esta" | "sin_leer";

/** ¿La importación vuelve a escribir los datos de esta casa? Una que el sitio ya no lista se edita aquí como cualquier otra. */
export const mandaElSitio = (enElSitio: EnElSitio | null): boolean => enElSitio !== null && enElSitio !== "no_esta";

const COMO_ESTA: Record<EstadoCasa, string> = { activa: "disponible", reservada: "reservada", vendida: "vendida", alquilada: "alquilada", inactiva: "pausada" };
const COMO_ESTA_ALLA: Record<EstadoCasa, string> = { ...COMO_ESTA, inactiva: "oculta" };

/** Para la ficha: por qué el estado de aquí y el del sitio no dicen lo mismo, y qué hacer. null si no hay nada que explicar. */
export function notaDeEstado(tuyo: EstadoCasa | null, enElSitio: EnElSitio): string | null {
  if (!tuyo || enElSitio === "no_esta") return null;
  if (enElSitio === "sin_leer") return `La marcaste ${COMO_ESTA[tuyo]} aquí. Revisa que en tu sitio esté igual.`;
  if (enElSitio === "activa") return `La marcaste ${COMO_ESTA[tuyo]} aquí, pero en tu sitio sigue disponible: cámbiala también allá.`;
  if (estadoAlImportar(enElSitio, tuyo) === tuyo) return null;
  return `La marcaste ${COMO_ESTA[tuyo]}, pero tu sitio la tiene ${COMO_ESTA_ALLA[enElSitio]} y eso manda.`;
}

/** Por qué una casa del sitio no se puede volver a ofrecer desde aquí, o null si sí se puede. */
export function porQueNoSeOfrece(enElSitio: EnElSitio | null): string | null {
  if (enElSitio === null || enElSitio === "activa" || enElSitio === "sin_leer") return null;
  if (enElSitio === "no_esta") {
    return "Esta casa ya no está en tu sitio. Publícala allá y en unos minutos vuelve sola a estar en oferta; para ofrecerla solo desde aquí, cámbiale el código (por ejemplo, P-014).";
  }
  return `Tu sitio la tiene ${COMO_ESTA_ALLA[enElSitio]}: ponla disponible allá y en unos minutos vuelve sola a estar en oferta aquí.`;
}

/**
 * Los datos del formulario que el sitio vuelve a escribir en cada vuelta. No están ni el estado ni la zona: esos sí se
 * pueden cambiar en el portal y se quedan. Las fotos que vienen del sitio (`Foto.fuente`) y su orden también son de allá.
 */
export const CAMPOS_DEL_SITIO = {
  codigo: "el código",
  titulo: "el título",
  tipo: "el tipo",
  operacion: "la operación (venta o alquiler)",
  precio: "el precio",
  moneda: "la moneda",
  provincia: "la provincia",
  canton: "el cantón",
  distrito: "el distrito",
  habitaciones: "las habitaciones",
  banos: "los baños",
  m2_construccion: "los m² de construcción",
  m2_terreno: "los m² de terreno",
  descripcion: "la descripción",
  amenidades: "las amenidades",
  url_e24: "el enlace de Encuentra24",
} as const satisfies Partial<Record<keyof DatosPropiedad, string>>;

export type CampoDelSitio = keyof typeof CAMPOS_DEL_SITIO;

/** La explicación para la ficha de una casa del sitio: qué se pone al día solo y qué sí se cambia aquí. */
export const EXPLICACION_DEL_SITIO = {
  titulo: "Los datos de esta casa vienen de tu sitio",
  seCambiaAlla: "El título, el precio, la descripción, las medidas, la ubicación, las amenidades y las fotos con su orden se ponen al día solos cada 10 minutos: cámbialos en tu sitio.",
  seCambiaAqui: "Aquí puedes cambiar el estado y la zona, y subir más fotos (quedan al final).",
} as const;

const NUMEROS: ReadonlySet<string> = new Set(["precio", "habitaciones", "banos", "m2_construccion", "m2_terreno"]);

/** El dato en una forma que se pueda comparar: la cifra, la lista de amenidades o el texto sin espacios. */
function comparable(campo: CampoDelSitio, valor: unknown): string {
  if (NUMEROS.has(campo)) return String((typeof valor === "number" ? valor : leerCifra(limpiarTexto(valor))) ?? "");
  const texto = limpiarTexto(Array.isArray(valor) ? valor.join("\n") : valor);
  if (campo === "amenidades") return texto.split(/[\n,]/).map((a) => a.trim().toLocaleLowerCase("es")).filter(Boolean).join("\n");
  // Sin espacios ni saltos: cada campo del navegador los guarda a su manera y no son un cambio de la persona.
  const junto = texto.replace(/\s+/g, "");
  return campo === "codigo" ? junto.toUpperCase() : junto;
}

/**
 * Lo que la persona cambió en el formulario y se perdería en la próxima vuelta: compara lo que mandó con lo guardado. Un
 * dato que el formulario no trae (la pantalla lo muestra fijo) no cuenta como cambio.
 */
export function cambiosQuePisaElSitio(f: { get(campo: string): unknown; has(campo: string): boolean }, casa: Partial<Record<CampoDelSitio, unknown>>): CampoDelSitio[] {
  return (Object.keys(CAMPOS_DEL_SITIO) as CampoDelSitio[]).filter((k) => f.has(k) && comparable(k, f.get(k)) !== comparable(k, casa[k]));
}

/**
 * ¿Se perdería este cambio de fotos en la próxima vuelta? La importación pone primero las del sitio, todas y en su orden, y
 * al final las que se subieron aquí. Las dos listas llegan ya en orden.
 */
export function pisaLasFotos(antes: Foto[], despues: Foto[]): boolean {
  const quedarian = [...antes.filter((f) => f.fuente), ...despues.filter((f) => !f.fuente)];
  return quedarian.length !== despues.length || quedarian.some((f, i) => f.url !== despues[i].url);
}

export const MOTIVO_FOTOS_DEL_SITIO =
  "Las fotos del sitio y su orden se cambian en tu sitio, y en unos minutos se ponen al día aquí. Las que subiste aquí sí las puedes ordenar y quitar.";

/** Por qué no se guardan esos cambios y dónde se hacen. */
export function motivoDatosDelSitio(campos: CampoDelSitio[]): string {
  if (campos.includes("codigo")) return "El código de esta casa es el de tu sitio y no se cambia aquí: con otro código, la casa se duplica.";
  const nombres = campos.map((c) => CAMPOS_DEL_SITIO[c]);
  const lista = nombres.length > 1 ? `${nombres.slice(0, -1).join(", ")} y ${nombres.at(-1)}` : nombres[0];
  return `${EXPLICACION_DEL_SITIO.titulo}. Cambia allá ${lista} y en unos minutos se pone al día aquí; si lo cambias aquí, se pierde.`;
}
