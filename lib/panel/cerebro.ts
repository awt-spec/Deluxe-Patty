import type { SupabaseClient } from "@supabase/supabase-js";
import { ErrorDatos } from "../monitoreo/errores";
import { PREFIJO_UBICACION } from "../sitio/ubicacion";
import { paraBuscar } from "./formato-panel";
import { LIMITES, limpiarTexto, textoLibre } from "./texto-libre";

// Lo que el corredor le enseña a la asistente (tabla `conocimiento`): activo lo usa al contestar, pendiente es una pregunta sin
// respuesta y archivado es lo que se le pidió olvidar. Lo usan el Cerebro y la calificación de "Probarla", con la sesión del
// corredor (RLS) y siempre por su corredor_id. Un tema tiene una sola respuesta: si ya había otra se dice y no se cambia sin que
// lo confirme, y cada cambio devuelve cómo estaba para poder deshacerlo.

export type EstadoSaber = "activo" | "pendiente" | "archivado";

export interface FilaSaber {
  id: string;
  tema: string;
  respuesta: string | null;
  estado: EstadoSaber;
  updated_at: string;
}

export type Ensenado =
  /** `deshacer`: las filas como hay que dejarlas para volver atrás. */
  | { que: "guardado"; deshacer: FilaSaber[] }
  /** Ya lo sabía así: no se escribió nada. */
  | { que: "igual" }
  /** Ese tema ya tenía otra respuesta: no se cambió nada. */
  | { que: "ya_sabe"; tema: string; respuesta: string };

/** Con algo que ya existe, además: que no esté (o sea de otro corredor), que sea la zona de una casa (se elige de la lista) o un dato del dueño. */
export type Puesto = Ensenado | { que: "no_esta" } | { que: "ubicacion" } | { que: "dato_del_dueno" };

const COLUMNAS = "id, tema, respuesta, estado, updated_at";
/** El tema admite 300 letras en la base (las preguntas que anota la asistente llegan hasta ahí). */
const MAX_TEMA_GUARDADO = 300;

// --- El texto -----------------------------------------------------------------------------------------------------

const DUENO = /(?:^|[^\p{L}])(?:dueñ[oa]s?|propietari[oa]s?)(?![\p{L}])/iu;
const MONTO = /[₡$]\s*[\d.,]+|\d[\d.,]*\s*(?:colones|d[oó]lares|mil\b|millones)/giu;
const TELEFONO = /(?<!\d)(?:\+?506[\s-]?)?\d{4}[\s-]?\d{4}(?!\d)/;
const CORREO = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i;
const QUIEN_ES = /se llama|c[eé]dula|(?:dueñ[oa]|propietari[oa]) es (?:don|doña|el señor|la señora)\s/iu;

/** ¿Es un teléfono, un correo o el nombre del dueño de una casa? Lo enseñado se usa para contestarles a los clientes. */
export function datoDelDueno(tema: string, respuesta: string): boolean {
  const todo = `${tema}\n${respuesta}`;
  if (!DUENO.test(todo)) return false;
  return TELEFONO.test(todo.replace(MONTO, " ")) || CORREO.test(todo) || QUIEN_ES.test(todo);
}

export const MOTIVO_DATO_DEL_DUENO = "Parece un dato del dueño de una casa. Lo que se enseña aquí se usa para contestarles a tus clientes, así que no se guarda. Quita el nombre, el teléfono o el correo.";

/** Tema y respuesta limpios (sin caracteres de dirección o control), dentro de su tope y sin datos del dueño; si no, el motivo y su campo. */
export function textoParaCerebro(
  tema: unknown,
  respuesta: unknown,
): { ok: true; tema: string | null; respuesta: string | null } | { ok: false; motivo: string; campo: "tema" | "respuesta" } {
  const t = textoLibre(tema, LIMITES.tema, "El tema");
  if (!t.ok) return { ...t, campo: "tema" };
  const r = textoLibre(respuesta, LIMITES.respuesta, "La respuesta");
  if (!r.ok) return { ...r, campo: "respuesta" };
  if (datoDelDueno(t.valor ?? "", r.valor ?? "")) return { ok: false, motivo: MOTIVO_DATO_DEL_DUENO, campo: "respuesta" };
  return { ok: true, tema: t.valor, respuesta: r.valor };
}

/** "¿Aceptan mascotas?" y "aceptan mascotas" son el mismo tema. */
export function claveDeTema(tema: string): string {
  const plano = paraBuscar(tema);
  return plano.replace(/[^\p{L}\p{N} ]/gu, " ").replace(/\s+/g, " ").trim() || plano;
}

const mismaRespuesta = (a: string | null, b: string | null) => paraBuscar(a ?? "") === paraBuscar(b ?? "");
export const esUbicacion = (tema: string) => tema.startsWith(PREFIJO_UBICACION);

// --- La base ------------------------------------------------------------------------------------------------------

const copia = (f: FilaSaber): FilaSaber => ({ id: f.id, tema: f.tema, respuesta: f.respuesta, estado: f.estado, updated_at: f.updated_at });

async function leerPropia(db: SupabaseClient, corredorId: string, id: string): Promise<FilaSaber | null> {
  const { data, error } = await db.from("conocimiento").select(COLUMNAS).eq("corredor_id", corredorId).eq("id", id).maybeSingle();
  if (error) throw new ErrorDatos("cerebro (leer)", error.code, error.message);
  return data ? copia(data as FilaSaber) : null;
}

/** Lo activo y lo pendiente con ese tema, escrito como sea. */
async function delMismoTema(db: SupabaseClient, corredorId: string, tema: string): Promise<FilaSaber[]> {
  const { data, error } = await db.from("conocimiento").select(COLUMNAS).eq("corredor_id", corredorId).in("estado", ["activo", "pendiente"]).limit(1000);
  if (error) throw new ErrorDatos("cerebro (buscar)", error.code, error.message);
  const clave = claveDeTema(tema);
  return ((data ?? []) as FilaSaber[]).filter((f) => claveDeTema(f.tema) === clave).map(copia);
}

async function escribir(db: SupabaseClient, corredorId: string, id: string, cambios: Partial<Omit<FilaSaber, "id">>) {
  const { error } = await db
    .from("conocimiento")
    .update({ updated_at: new Date().toISOString(), ...cambios })
    .eq("corredor_id", corredorId)
    .eq("id", id);
  if (error) throw new ErrorDatos("cerebro (guardar)", error.code, error.message);
}

/** Deja una fila con su respuesta y archiva las demás del mismo tema: al contestar solo hay una. */
async function dejarUna(db: SupabaseClient, corredorId: string, propia: FilaSaber, cambios: { tema: string; respuesta: string }, otras: FilaSaber[]): Promise<Ensenado> {
  await escribir(db, corredorId, propia.id, { ...cambios, estado: "activo" });
  for (const o of otras) await escribir(db, corredorId, o.id, { estado: "archivado" });
  return { que: "guardado", deshacer: [propia, ...otras] };
}

/** Enseñarle un tema con su respuesta. Si ya sabía otra cosa no la cambia, salvo con `cambiar`. */
export async function ensenarAlCerebro(db: SupabaseClient, corredorId: string, tema: string, respuesta: string, { cambiar = false } = {}): Promise<Ensenado> {
  const limpio = textoParaCerebro(tema, respuesta);
  if (!limpio.ok) throw new ErrorDatos("ensenarAlCerebro", "texto", "tema o respuesta que no se guardan");
  if (!limpio.tema || !limpio.respuesta) throw new ErrorDatos("ensenarAlCerebro", "vacio", "tema o respuesta vacíos");
  const nuevo = { tema: limpio.tema, respuesta: limpio.respuesta };

  const iguales = await delMismoTema(db, corredorId, nuevo.tema);
  const sabida = iguales.find((f) => f.estado === "activo");
  const preguntas = iguales.filter((f) => f.estado === "pendiente");
  if (sabida) {
    const misma = mismaRespuesta(sabida.respuesta, nuevo.respuesta);
    if (misma && !preguntas.length) return { que: "igual" };
    if (!misma && !cambiar) return { que: "ya_sabe", tema: sabida.tema, respuesta: sabida.respuesta ?? "" };
    return dejarUna(db, corredorId, sabida, { tema: sabida.tema, respuesta: misma ? (sabida.respuesta ?? nuevo.respuesta) : nuevo.respuesta }, preguntas);
  }
  const [pregunta, ...demas] = preguntas;
  if (pregunta) return dejarUna(db, corredorId, pregunta, { tema: pregunta.tema, respuesta: nuevo.respuesta }, demas);

  const { data, error } = await db
    .from("conocimiento")
    .insert({ corredor_id: corredorId, ...nuevo, estado: "activo", origen: "manual" })
    .select("id")
    .single();
  if (error || !data) throw new ErrorDatos("ensenarAlCerebro", error?.code, error?.message ?? "sin fila");
  return { que: "guardado", deshacer: [{ id: data.id as string, ...nuevo, estado: "archivado", updated_at: new Date().toISOString() }] };
}

/** Contesta una pregunta pendiente o cambia algo que ya sabe (el tema solo si viene). */
export async function ponerRespuesta(db: SupabaseClient, corredorId: string, d: { id: string; respuesta: string; tema?: string | null; cambiar?: boolean }): Promise<Puesto> {
  const propia = await leerPropia(db, corredorId, d.id);
  if (!propia) return { que: "no_esta" };
  if (esUbicacion(propia.tema)) return { que: "ubicacion" };
  const tema = d.tema || propia.tema;
  if (datoDelDueno(tema, d.respuesta)) return { que: "dato_del_dueno" };
  if (propia.estado === "activo" && propia.tema === tema && propia.respuesta === d.respuesta) return { que: "igual" };
  // Se abrió como pregunta y mientras tanto ya se contestó (en el teléfono o en otra pestaña): esa respuesta no se pisa sin preguntar.
  if (!d.tema && !d.cambiar && propia.estado === "activo" && !mismaRespuesta(propia.respuesta, d.respuesta)) return { que: "ya_sabe", tema: propia.tema, respuesta: propia.respuesta ?? "" };
  const otras = (await delMismoTema(db, corredorId, tema)).filter((f) => f.id !== propia.id);
  const choca = otras.find((f) => f.estado === "activo" && !mismaRespuesta(f.respuesta, d.respuesta));
  if (choca && !d.cambiar) return { que: "ya_sabe", tema: choca.tema, respuesta: choca.respuesta ?? "" };
  return dejarUna(db, corredorId, propia, { tema, respuesta: d.respuesta }, otras);
}

/** Olvida algo o quita una pregunta: queda archivado, no se borra. Devuelve cómo estaba, o null si no está. */
export async function olvidar(db: SupabaseClient, corredorId: string, id: string): Promise<FilaSaber[] | null> {
  const propia = await leerPropia(db, corredorId, id);
  if (!propia) return null;
  await escribir(db, corredorId, id, { estado: "archivado" });
  return [propia];
}

/** Vuelve a usar algo olvidado; si no tenía respuesta, vuelve a estar entre las preguntas. */
export async function volverAUsar(db: SupabaseClient, corredorId: string, id: string, { cambiar = false } = {}): Promise<Puesto> {
  const propia = await leerPropia(db, corredorId, id);
  if (!propia) return { que: "no_esta" };
  if (propia.estado !== "archivado") return { que: "igual" };
  if (propia.respuesta) return ponerRespuesta(db, corredorId, { id, respuesta: propia.respuesta, cambiar });
  await escribir(db, corredorId, id, { estado: "pendiente" });
  return { que: "guardado", deshacer: [propia] };
}

// --- Deshacer -----------------------------------------------------------------------------------------------------

const ES_ID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export const esIdDeSaber = (id: string) => ES_ID.test(id);
const MAX_DESHACER = 20;

/** Las filas que manda el navegador para deshacer, revisadas; null si algo no cuadra. */
export function leerFilasDeshacer(texto: string): FilaSaber[] | null {
  let lista: unknown;
  try {
    lista = JSON.parse(texto);
  } catch {
    return null;
  }
  if (!Array.isArray(lista) || !lista.length || lista.length > MAX_DESHACER) return null;
  const filas: FilaSaber[] = [];
  for (const x of lista as Partial<Record<keyof FilaSaber, unknown>>[]) {
    const { id, tema, respuesta, estado, updated_at } = x ?? {};
    if (typeof id !== "string" || !esIdDeSaber(id)) return null;
    if (typeof tema !== "string" || !tema.trim() || tema.length > MAX_TEMA_GUARDADO) return null;
    if (respuesta !== null && (typeof respuesta !== "string" || respuesta.length > LIMITES.respuesta)) return null;
    if (estado !== "activo" && estado !== "pendiente" && estado !== "archivado") return null;
    if (estado === "activo" && !respuesta) return null;
    if (typeof updated_at !== "string" || Number.isNaN(Date.parse(updated_at))) return null;
    filas.push({ id, tema: limpiarTexto(tema), respuesta: respuesta === null ? null : limpiarTexto(respuesta), estado, updated_at });
  }
  return filas;
}

/** Deja las filas como estaban, con su fecha: lo que se usa al contestar es lo más reciente. */
export async function restaurar(db: SupabaseClient, corredorId: string, filas: FilaSaber[]): Promise<void> {
  for (const { id, ...antes } of filas) await escribir(db, corredorId, id, antes);
}
