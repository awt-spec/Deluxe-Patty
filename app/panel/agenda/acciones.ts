"use server";

import { randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { activa, NOMBRE_ESTADO, yaTermino } from "@/lib/agenda/estado-visita";
import { conPunto, etiquetaHorario, horaCorta } from "@/lib/agenda/formato";
import { guardarBloqueos, type FilaBloqueo } from "@/lib/agenda/guardar-bloqueos";
import { avisoDeApartado, leerApartado } from "@/lib/agenda/leer-apartado";
import { dudasDeVisita, OCUPADO, visitaEncima, yaPaso, type FranjaHorario, type OtraVisita } from "@/lib/agenda/revisar-hora";
import { zonaDeCasa } from "@/lib/agenda/ruta";
import { fechaDeIso, fechaIso, fechaLocal, instanteLocal } from "@/lib/agenda/tiempo";
import { dependenciasPara } from "@/lib/asistente/dependencias";
import type { Corredor, EstadoCita } from "@/lib/datos/tipos";
import { sincronizarAhora } from "@/lib/google/tareas";
import { ErrorDatos } from "@/lib/monitoreo/errores";
import { LIMITES, limpiarTexto, normalizarTelefono, textoLibre } from "@/lib/panel/formularios";
import { horasBuenas, type DiaConHoras } from "@/lib/panel/horas-buenas";
import { bien, esSeguro, mal, type Resultado } from "@/lib/panel/resultado";
import { abrir, sellar } from "@/lib/panel/sello";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { claveEnvio, leerEnvio, reclamarEnvio } from "@/lib/panel/una-vez";
import { cambiarVisita, corregirVisita, crearVisita, deshacerCambio, guardarDetalle, moverVisita, type Detalle, type ResultadoVisita, type Vuelta } from "@/lib/panel/visitas";
import { createAdminClient } from "@/lib/supabase/admin";
import { mismoTelefono } from "@/lib/whatsapp/telefono";

// Lo que se hace desde la agenda. Cada acción contesta con un `Resultado` (lib/panel/resultado.ts), comprueba con la sesión (RLS) que
// el cliente, la casa o la visita son del corredor y luego actúa con el backend (lib/panel/visitas.ts), porque la sesión no puede
// escribir visitas. Es su agenda: fuera del horario, en un rato apartado o sin tiempo de llegar se le pregunta (`seguro`), no se le
// impide. Encima de otra visita, no.

type Sesion = Awaited<ReturnType<typeof sesionConCorredor>>;
/** Lo que no pasó la revisión, listo para contestar. */
type Falta = { falta: Resultado };
type CasaCita = { zona: string | null; canton: string | null } | null;

const campo = (f: FormData, k: string) => limpiarTexto(f.get(k)).trim();
const esId = (v: string) => /^[0-9a-f-]{36}$/.test(v);
const uno = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null));

const NO_ESTA = mal("No encontré la visita.");
const MINUTOS_MALOS = mal("Una visita dura entre 15 minutos y 4 horas.", "minutos");
/** Con «Cómo fue la visita: » delante cabe en la Historia (500 letras). */
const COMO_FUE_MAX = 480;

/** Inicio, el menú, la agenda y la ficha del cliente enseñan visitas y tiempo apartado. */
const alDia = () => revalidatePath("/panel", "layout");

// --- Leer y revisar -------------------------------------------------------------------------------

function leerCuando(f: FormData, zona: string): { inicio: Date } | Falta {
  const [fecha, hora, ahora] = [campo(f, "fecha"), campo(f, "hora"), new Date()];
  if (!fechaDeIso(fecha)) return { falta: mal("Elige el día.", "fecha") };
  if (fecha < fechaIso(fechaLocal(ahora, zona))) return { falta: mal("Ese día ya pasó.", "fecha") };
  const inicio = instanteLocal(fecha, hora, zona);
  if (!inicio) return { falta: mal("Elige la hora.", "hora") };
  if (yaPaso(inicio, ahora)) return { falta: mal("Esa hora ya pasó. Elige una más tarde.", "hora") };
  return { inicio };
}

/** null: no es lo que dura una visita. */
function leerMinutos(escrito: string): number | null {
  const n = Number(escrito);
  return Number.isInteger(n) && n >= 15 && n <= 240 ? n : null;
}

const minutosDe = (v: { inicio: string; fin: string }) => (Date.parse(v.fin) - Date.parse(v.inicio)) / 60_000;
const masMinutos = (inicio: Date, minutos: number) => new Date(inicio.getTime() + minutos * 60_000);

async function leerCasa({ supabase, corredor }: Sesion, id: string): Promise<{ casa: ({ id: string; titulo: string } & NonNullable<CasaCita>) | null } | Falta> {
  if (!id) return { casa: null };
  const { data, error } = esId(id)
    ? await supabase.from("propiedades").select("id, titulo, zona, canton").eq("corredor_id", corredor.id).eq("id", id).maybeSingle()
    : { data: null, error: null };
  if (error) throw new ErrorDatos("leer casa", error.code, "");
  return data ? { casa: data as { id: string; titulo: string; zona: string | null; canton: string | null } } : { falta: mal("No encontré esa casa: elígela otra vez.", "casa") };
}

async function visitaPropia({ supabase, corredor }: Sesion, id: string) {
  if (!esId(id)) return null;
  const { data, error } = await supabase
    .from("citas")
    .select("id, inicio, fin, estado, propiedades(zona, canton)")
    .eq("corredor_id", corredor.id)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new ErrorDatos("leer visita", error.code, "");
  if (!data) return null;
  const { propiedades, ...v } = data as unknown as { id: string; inicio: string; fin: string; estado: EstadoCita; propiedades: CasaCita | CasaCita[] };
  return { ...v, zonaCasa: zonaDeCasa(uno(propiedades)) };
}

interface OtraCita extends OtraVisita {
  id: string;
  contacto_id: string;
  cliente: string | null;
}
interface Alrededor {
  franjas: FranjaHorario[];
  bloqueos: { inicio: string; fin: string }[];
  otras: OtraCita[];
}

/** Más lejos que esto ya no importa el traslado: ninguna zona del país queda tan lejos de otra. */
const ALREDEDOR_MS = 12 * 60 * 60_000;

/** Su horario, lo que apartó y las visitas en pie cerca de ese rato (menos la que se está cambiando). */
async function alrededor({ supabase, corredor }: Sesion, v: { inicio: Date; fin: Date }, menos?: string): Promise<Alrededor | Falta> {
  const [horario, apartado, citas] = await Promise.all([
    supabase.from("horarios_visitas").select("dia_semana, hora_inicio, hora_fin").eq("corredor_id", corredor.id),
    supabase.from("bloqueos_agenda").select("inicio, fin").eq("corredor_id", corredor.id).lt("inicio", v.fin.toISOString()).gt("fin", v.inicio.toISOString()),
    supabase
      .from("citas")
      .select("id, contacto_id, inicio, fin, contactos(nombre), propiedades(zona, canton)")
      .eq("corredor_id", corredor.id)
      .in("estado", ["agendada", "confirmada"])
      .lt("inicio", new Date(v.fin.getTime() + ALREDEDOR_MS).toISOString())
      .gt("fin", new Date(v.inicio.getTime() - ALREDEDOR_MS).toISOString()),
  ]);
  if (horario.error || apartado.error || citas.error) return { falta: mal("No pude revisar tu agenda. Vuelve a intentarlo.") };
  const filas = (citas.data ?? []) as unknown as { id: string; contacto_id: string; inicio: string; fin: string; contactos: { nombre: string | null } | null; propiedades: CasaCita }[];
  return {
    franjas: (horario.data ?? []) as FranjaHorario[],
    bloqueos: (apartado.data ?? []) as { inicio: string; fin: string }[],
    otras: filas.filter((c) => c.id !== menos).map(({ contactos, propiedades, ...c }) => ({ ...c, cliente: uno(contactos)?.nombre ?? null, zona: zonaDeCasa(uno(propiedades)) })),
  };
}

const dudasDe = (corredor: Corredor, a: Alrededor, v: { inicio: Date; fin: Date; zonaCasa: string | null }) => dudasDeVisita({ ...v, ...a, ahora: new Date(), zona: corredor.zona_horaria });
const deHastaDe = (v: { inicio: string; fin: string }, zona: string) => `de ${horaCorta(new Date(v.inicio), zona)} a ${horaCorta(new Date(v.fin), zona)}`;
const yaTienes = (v: OtraCita, zona: string) => mal(conPunto(`A esa hora ya tienes ${v.cliente ? `una visita con ${v.cliente}` : "otra visita"}, ${deHastaDe(v, zona)}`), "hora");

// --- Contestar ------------------------------------------------------------------------------------

const deQuien = (corredor: Corredor) => `visita:${corredor.id}`;

/** De lo que devuelve lib/panel/visitas.ts a lo que entiende el formulario. `ocupado`: el campo que lo causa. */
function contestar(corredor: Corredor, r: ResultadoVisita, { ocupado = "hora", frase = "", ir }: { ocupado?: string; frase?: string; ir?: string } = {}): Resultado {
  // También si no salió: casi siempre es que la pantalla estaba vieja.
  alDia();
  if (!r.ok) return mal(r.motivo, r.motivo === OCUPADO ? ocupado : undefined);
  after(() => sincronizarAhora(createAdminClient(), corredor));
  const vuelta = r.vuelta && sellar(deQuien(corredor), r.vuelta);
  return bien(`${r.aviso}${frase}`, { ...(vuelta ? { deshacer: { vuelta } } : {}), ...(ir ? { ir } : {}) });
}

/** Un toque, un envío: null si este mismo formulario ya se mandó. Si falla, la marca se suelta para poder reintentar. */
async function unaVez(accion: string, corredor: Corredor, f: FormData, pedido: string, hacer: (db: SupabaseClient) => Promise<ResultadoVisita>): Promise<ResultadoVisita | null> {
  const db = createAdminClient();
  const codigo = leerEnvio(f);
  const turno = await reclamarEnvio(db, accion, corredor.id, codigo, pedido);
  if (!turno.primero) return null;
  try {
    const r = await hacer(db);
    if (!r.ok) await turno.soltar();
    // Al deshacer también se suelta: el mismo formulario puede volver a pedirlo.
    else if (codigo) r.vuelta?.marcas.push(claveEnvio(accion, corredor.id, codigo, pedido));
    return r;
  } catch (e) {
    await turno.soltar();
    throw e;
  }
}

// --- Agendar --------------------------------------------------------------------------------------

interface Quien {
  /** null: es nuevo y hay que agregarlo. */
  id: string | null;
  /** Lo que se escribió de alguien nuevo. */
  nombre: string | null;
  telefono: string | null;
  /** Lo que conviene contarle al final. */
  frase: string;
}

/** El cliente elegido, sea de la etapa que sea, o el que se escribió. Nunca otra persona. */
async function leerQuien({ supabase, corredor }: Sesion, f: FormData): Promise<Quien | Falta> {
  const falta = (error: string, donde: string): Falta => ({ falta: mal(error, donde) });
  const buscar = async (columna: "id" | "telefono", valor: string) => {
    const { data, error } = await supabase.from("contactos").select("id, nombre, es_corredor").eq("corredor_id", corredor.id).eq(columna, valor).maybeSingle();
    if (error) throw new ErrorDatos("leer cliente", error.code, "");
    return data as { id: string; nombre: string | null; es_corredor: boolean } | null;
  };
  const [contacto, escrito] = [campo(f, "contacto"), campo(f, "nuevo_telefono")];
  const nombre = textoLibre(f.get("nuevo_nombre"), LIMITES.nombre, "El nombre");
  if (!nombre.ok) return falta(nombre.motivo, "nuevo_nombre");
  if (contacto) {
    if (nombre.valor || escrito) return falta("Elige un cliente de la lista o escribe uno nuevo, no los dos.", "contacto");
    const ya = esId(contacto) ? await buscar("id", contacto) : null;
    return ya && !ya.es_corredor ? { id: ya.id, nombre: null, telefono: null, frase: "" } : falta("No encontré a ese cliente: elígelo otra vez.", "contacto");
  }
  if (!nombre.valor && !escrito) return falta("Elige el cliente, o escribe el nombre y el teléfono de uno nuevo.", "contacto");
  const telefono = normalizarTelefono(escrito);
  if (!telefono) return falta("Revisa el teléfono: 8 números, o con +506.", "nuevo_telefono");
  const ya = await buscar("telefono", telefono);
  if (ya?.es_corredor || mismoTelefono(corredor.whatsapp_corredor ?? "", telefono)) return falta("Ese es tu número: escribe el del cliente.", "nuevo_telefono");
  if (ya?.nombre) return { id: ya.id, nombre: null, telefono, frase: ` Ese teléfono ya era de ${ya.nombre}: la visita quedó a su nombre.` };
  if (!nombre.valor) return falta("Escribe su nombre.", "nuevo_nombre");
  return { id: ya?.id ?? null, nombre: nombre.valor, telefono, frase: ya ? ` Ese teléfono ya estaba en tus clientes, sin nombre: le puse ${nombre.valor}.` : ` Agregué a ${nombre.valor} a tus clientes.` };
}

/** El id del cliente, agregándolo si es nuevo. Si otra pestaña lo agregó en ese momento, el que quedó. */
async function asegurarCliente(db: SupabaseClient, corredor: Corredor, { id, nombre, telefono }: Quien): Promise<string> {
  if (id) {
    if (nombre) await db.from("contactos").update({ nombre }).eq("corredor_id", corredor.id).eq("id", id).is("nombre", null);
    return id;
  }
  const { data, error } = await db.from("contactos").insert({ corredor_id: corredor.id, telefono, nombre, origen: "otro" }).select("id").single();
  if (data) return data.id as string;
  const { data: ya } = error?.code === "23505" ? await db.from("contactos").select("id").eq("corredor_id", corredor.id).eq("telefono", telefono).maybeSingle() : { data: null };
  if (!ya) throw new ErrorDatos("agregar cliente", error?.code, "");
  return ya.id as string;
}

/**
 * `contacto` (id), o `nuevo_nombre` y `nuevo_telefono`; `casa` (id, o vacía si no se sabe), `fecha`, `hora`, `minutos` (vacío = la
 * duración de siempre), `notas`, `avisar`, `confirmada` (el cliente ya dijo que sí), `envio` y `seguro`. Pasa al día de la visita.
 */
export async function agendarVisita(f: FormData): Promise<Resultado> {
  const s = await sesionConCorredor();
  const { corredor } = s;
  const zona = corredor.zona_horaria;
  const [quien, casa] = await Promise.all([leerQuien(s, f), leerCasa(s, campo(f, "casa"))]);
  if ("falta" in quien) return quien.falta;
  if ("falta" in casa) return casa.falta;
  const cuando = leerCuando(f, zona);
  if ("falta" in cuando) return cuando.falta;
  const minutos = campo(f, "minutos") ? leerMinutos(campo(f, "minutos")) : corredor.duracion_visita_min;
  if (minutos === null) return MINUTOS_MALOS;
  const notas = textoLibre(f.get("notas"), LIMITES.nota, "La nota");
  if (!notas.ok) return mal(notas.motivo, "notas");

  const { inicio } = cuando;
  const v = { inicio, fin: masMinutos(inicio, minutos), zonaCasa: zonaDeCasa(casa.casa) };
  const ir = `/panel/agenda?vista=dia&fecha=${campo(f, "fecha")}`;
  const cerca = await alrededor(s, v);
  if ("falta" in cerca) return cerca.falta;
  const encima = visitaEncima(v, cerca.otras);
  // El mismo formulario otra vez (volver con "Atrás"): no es un choque, es la misma visita.
  if (encima && encima.contacto_id === quien.id && Date.parse(encima.inicio) === inicio.getTime()) return bien("Esa visita ya estaba agendada.", { ir });
  if (encima) return yaTienes(encima, zona);
  const dudas = dudasDe(corredor, cerca, v);
  if (dudas.length && !esSeguro(f)) return mal(dudas.join(" "), undefined, { seguir: "Agendar igual" });

  const r = await unaVez("agendar", corredor, f, `${quien.telefono ?? quien.id}|${inicio.toISOString()}`, async (db) =>
    crearVisita(dependenciasPara(corredor), db, corredor, {
      contactoId: await asegurarCliente(db, corredor, quien),
      propiedadId: casa.casa?.id ?? null,
      inicio,
      minutos,
      notas: notas.valor,
      confirmada: f.has("confirmada"),
      avisarCliente: f.has("avisar"),
    }),
  );
  if (!r) return bien("Visita agendada.", { ir });
  if (r.ok && r.vuelta && !quien.id) r.vuelta.queda = `${quien.nombre} sigue en tus clientes.`;
  return contestar(corredor, r, { ir, frase: quien.frase });
}

// --- Cambiar una visita ---------------------------------------------------------------------------

/** `id`, `fecha`, `hora`, `avisar`, `envio` y `seguro`. Conserva la duración. */
export async function moverLaVisita(f: FormData): Promise<Resultado> {
  const s = await sesionConCorredor();
  const { corredor } = s;
  const cita = await visitaPropia(s, campo(f, "id"));
  if (!cita) return NO_ESTA;
  if (!activa(cita.estado)) return mal(yaTermino(cita.estado, "mover"));
  if (instanteLocal(campo(f, "fecha"), campo(f, "hora"), corredor.zona_horaria)?.getTime() === Date.parse(cita.inicio)) return bien("Ya estaba a esa hora.");
  const cuando = leerCuando(f, corredor.zona_horaria);
  if ("falta" in cuando) return cuando.falta;

  const { inicio } = cuando;
  const v = { inicio, fin: masMinutos(inicio, minutosDe(cita)), zonaCasa: cita.zonaCasa };
  const cerca = await alrededor(s, v, cita.id);
  if ("falta" in cerca) return cerca.falta;
  const encima = visitaEncima(v, cerca.otras);
  if (encima) return yaTienes(encima, corredor.zona_horaria);
  const dudas = dudasDe(corredor, cerca, v);
  if (dudas.length && !esSeguro(f)) return mal(dudas.join(" "), undefined, { seguir: "Moverla igual" });

  const r = await unaVez("mover", corredor, f, `${cita.id}|${inicio.toISOString()}`, (db) => moverVisita(dependenciasPara(corredor), db, corredor, cita.id, inicio, f.has("avisar")));
  return r ? contestar(corredor, r) : bien("Visita movida.");
}

const pasoAlgo = (estado: EstadoCita) => estado === "realizada" || estado === "no_asistio";
const todaviaNo = (corredor: Corredor, cita: { inicio: string }) =>
  mal(`Esa visita es el ${etiquetaHorario(new Date(cita.inicio), corredor.zona_horaria)}: todavía no pasa.`, undefined, { seguir: "Anotarla igual" });

/** `id`, `estado` (confirmada, cancelada, realizada o no_asistio), `avisar`, `como_fue` (una frase para la Historia) y `seguro`. */
export async function cambiarLaVisita(f: FormData): Promise<Resultado> {
  const s = await sesionConCorredor();
  const { corredor } = s;
  const estado = (["confirmada", "cancelada", "realizada", "no_asistio"] as const).find((e) => e === campo(f, "estado"));
  if (!estado) return mal("Elige qué pasó con la visita.", "estado");
  const comoFue = textoLibre(f.get("como_fue"), COMO_FUE_MAX, "Lo que cuentas");
  if (!comoFue.ok) return mal(comoFue.motivo, "como_fue");
  const cita = await visitaPropia(s, campo(f, "id"));
  if (!cita) return NO_ESTA;
  const ahora = Date.now();
  const empezo = Date.parse(cita.inicio) <= ahora;
  if (activa(cita.estado)) {
    if (estado === "confirmada" && empezo) return mal(`Esa visita ya ${Date.parse(cita.fin) <= ahora ? "pasó" : "empezó"}: anota cómo salió.`);
    if (pasoAlgo(estado) && !empezo && !esSeguro(f)) return todaviaNo(corredor, cita);
  }
  // De una que ya empezó no se le escribe al cliente: cancelarla es ordenar la agenda.
  return contestar(corredor, await cambiarVisita(dependenciasPara(corredor), createAdminClient(), corredor, cita.id, estado, f.has("avisar") && !empezo, comoFue.valor));
}

/** Una que ya quedó hecha, cancelada o "no llegó", y no era así. `id`, `estado` (cualquiera de los cinco), `como_fue` y `seguro`. */
export async function corregirResultado(f: FormData): Promise<Resultado> {
  const s = await sesionConCorredor();
  const { corredor } = s;
  const estado = campo(f, "estado") as EstadoCita;
  if (!Object.hasOwn(NOMBRE_ESTADO, estado)) return mal("Elige en qué quedó la visita.", "estado");
  const comoFue = textoLibre(f.get("como_fue"), COMO_FUE_MAX, "Lo que cuentas");
  if (!comoFue.ok) return mal(comoFue.motivo, "como_fue");
  const cita = await visitaPropia(s, campo(f, "id"));
  if (!cita) return NO_ESTA;
  if (!activa(cita.estado) && cita.estado !== estado && pasoAlgo(estado) && Date.parse(cita.inicio) > Date.now() && !esSeguro(f)) return todaviaNo(corredor, cita);
  return contestar(corredor, await corregirVisita(createAdminClient(), corredor, cita.id, estado, comoFue.valor));
}

/** `id` y solo lo que se quiera cambiar: `notas` (vacía la quita), `casa` (vacía = todavía no se sabe), `minutos`. Y `seguro`. */
export async function guardarDetalleVisita(f: FormData): Promise<Resultado> {
  const s = await sesionConCorredor();
  const { corredor } = s;
  const notas = textoLibre(f.get("notas"), LIMITES.nota, "La nota");
  if (!notas.ok) return mal(notas.motivo, "notas");
  const cita = await visitaPropia(s, campo(f, "id"));
  if (!cita) return NO_ESTA;
  // La que ya tenía no se revisa: puede haberla puesto la asistente, y no es lo que se está cambiando.
  const minutos = f.has("minutos") && campo(f, "minutos") !== String(minutosDe(cita)) ? leerMinutos(campo(f, "minutos")) : undefined;
  if (minutos === null) return MINUTOS_MALOS;
  const elegida = f.has("casa") ? await leerCasa(s, campo(f, "casa")) : null;
  if (elegida && "falta" in elegida) return elegida.falta;

  const inicio = new Date(cita.inicio);
  const antes = { inicio, fin: new Date(cita.fin), zonaCasa: cita.zonaCasa };
  const v = { inicio, fin: minutos ? masMinutos(inicio, minutos) : antes.fin, zonaCasa: elegida ? zonaDeCasa(elegida.casa) : antes.zonaCasa };
  // Lo que ya pasó o ya no está en pie no ocupa la agenda: se corrige sin preguntar.
  if (activa(cita.estado) && antes.fin.getTime() > Date.now() && (v.fin.getTime() !== antes.fin.getTime() || v.zonaCasa !== antes.zonaCasa)) {
    const cerca = await alrededor(s, v, cita.id);
    if ("falta" in cerca) return cerca.falta;
    const encima = visitaEncima(v, cerca.otras);
    if (encima) return mal(conPunto(`Se encima con ${encima.cliente ? `la visita de ${encima.cliente}` : "otra visita"}, ${deHastaDe(encima, corredor.zona_horaria)}`), "minutos");
    // Solo lo que trae este cambio: lo demás ya lo supo al agendarla.
    const sabidas = dudasDe(corredor, cerca, antes);
    const nuevas = dudasDe(corredor, cerca, v).filter((d) => !sabidas.includes(d));
    if (nuevas.length && !esSeguro(f)) return mal(nuevas.join(" "), undefined, { seguir: "Guardar igual" });
  }
  const detalle: Detalle = {
    ...(f.has("notas") ? { notas: notas.valor } : {}),
    ...(elegida ? { casa: elegida.casa ?? { id: null, titulo: null } } : {}),
    ...(minutos ? { minutos } : {}),
  };
  return contestar(corredor, await guardarDetalle(createAdminClient(), corredor, cita.id, detalle), { ocupado: "minutos" });
}

/**
 * Las horas que conviene ofrecer para esa casa (lib/panel/horas-buenas.ts), para volver a pedirlas al cambiar de casa o de duración
 * en la pantalla. `casa`: id, o null si no se sabe. `visita`: la que se está moviendo.
 */
export async function horasParaVisita(p: { casa: string | null; visita?: string; minutos?: number }): Promise<DiaConHoras[]> {
  const s = await sesionConCorredor();
  const [elegida, cita] = await Promise.all([leerCasa(s, String(p.casa ?? "")), p.visita ? visitaPropia(s, String(p.visita)) : null]);
  // Con una casa o una visita que no son suyas no se calcula nada.
  if ("falta" in elegida || (p.visita && !cita)) return [];
  const minutos = leerMinutos(String(p.minutos ?? "")) ?? undefined;
  return horasBuenas(s.corredor, { casa: elegida.casa, ...(minutos ? { minutos } : {}), ...(cita ? { mover: cita } : {}) });
}

/** Deshace cualquiera de las de arriba: recibe la `vuelta` que vino en su `deshacer`. */
export async function deshacerVisita(f: FormData): Promise<Resultado> {
  const s = await sesionConCorredor();
  const vuelta = abrir<Vuelta>(deQuien(s.corredor), campo(f, "vuelta"));
  if (!vuelta) return mal("Ya no se puede deshacer: revisa la visita en la agenda.");
  if (!(await visitaPropia(s, vuelta.visita))) return NO_ESTA;
  return contestar(s.corredor, await deshacerCambio(createAdminClient(), s.corredor, vuelta));
}

// --- Apartar tiempo -------------------------------------------------------------------------------
// Lo guarda la sesión del corredor (RLS).

/**
 * `fecha`, `fecha_hasta` (varios días seguidos), `rato` (todo, manana, tarde, noche u horas), `hora_desde`, `hora_hasta`, `motivo`,
 * `seguro` y `ver_dia` (si viene, al guardar pasa a ese día en la agenda).
 */
export async function bloquearDesdeAgenda(f: FormData): Promise<Resultado> {
  const { supabase, corredor } = await sesionConCorredor();
  const zona = corredor.zona_horaria;
  const a = leerApartado(f, zona, new Date());
  if (!a.ok) return mal(a.error, a.campo);
  if (a.duda && !esSeguro(f)) return mal(a.duda, undefined, { seguir: "Apartarlos igual" });
  const r = await guardarBloqueos(supabase, corredor.id, a.filas);
  if (!r.ok) return mal("No se pudo apartar ese tiempo. Vuelve a intentarlo.");
  alDia();
  const ir = f.has("ver_dia") ? { ir: `/panel/agenda?vista=dia&fecha=${campo(f, "fecha")}` } : {};
  if (r.repetidos === a.filas.length) return bien("Ese rato ya estaba apartado.", ir);
  const { data, error } = await supabase
    .from("citas")
    .select("inicio, fin, contactos(nombre)")
    .eq("corredor_id", corredor.id)
    .in("estado", ["agendada", "confirmada"])
    .lt("inicio", a.filas.at(-1)!.fin)
    .gt("fin", a.filas[0].inicio);
  const visitas = ((data ?? []) as unknown as { inicio: string; fin: string; contactos: { nombre: string | null } | null }[]).map((v) => ({ inicio: v.inicio, fin: v.fin, cliente: uno(v.contactos)?.nombre ?? null }));
  return bien(`${avisoDeApartado(a.filas, visitas, zona)}${error ? " No pude revisar si ya tienes visitas ahí." : ""}`, { deshacer: { ids: r.ids.join(",") }, ...ir });
}

/** Los que se apartan de una vez (lib/agenda/leer-apartado.ts): los mismos que se pueden quitar o reponer. */
const MAX_APARTADOS = 62;

/** `id`, o `ids` separados por comas (los que dejó `bloquearDesdeAgenda` en su `deshacer`). */
export async function quitarBloqueoAgenda(f: FormData): Promise<Resultado> {
  const { supabase, corredor } = await sesionConCorredor();
  const ids = (campo(f, "ids") || campo(f, "id")).split(",").filter(esId).slice(0, MAX_APARTADOS);
  const { data, error } = ids.length ? await supabase.from("bloqueos_agenda").delete().eq("corredor_id", corredor.id).in("id", ids).select("inicio, fin, motivo") : { data: [], error: null };
  if (error) return mal("No se pudo quitar: ese tiempo sigue apartado. Vuelve a intentarlo.");
  alDia();
  return data?.length ? bien("Listo: esas horas vuelven a estar libres.", { deshacer: { filas: JSON.stringify(data) } }) : bien("Ese tiempo ya no estaba apartado.");
}

/** Deshace `quitarBloqueoAgenda`: recibe las `filas` que vinieron en su `deshacer`. */
export async function restaurarBloqueo(f: FormData): Promise<Resultado> {
  const { supabase, corredor } = await sesionConCorredor();
  const filas = filasApartadas(campo(f, "filas"));
  if (!filas) return mal("Ya no se puede deshacer: apártalo de nuevo.");
  const r = await guardarBloqueos(supabase, corredor.id, filas);
  if (!r.ok) return mal("No se pudo volver a apartar. Vuelve a intentarlo.");
  alDia();
  return bien("Listo, quedó apartado otra vez.");
}

/** Vuelven del navegador: solo ratos que existan, sin nada más. null si algo no cuadra. */
function filasApartadas(json: string): FilaBloqueo[] | null {
  try {
    const filas = (JSON.parse(json) as Record<string, unknown>[]).map((x) => {
      const [inicio, fin] = [new Date(String(x.inicio)), new Date(String(x.fin))];
      const motivo = textoLibre(x.motivo, LIMITES.motivo, "El motivo");
      if (!(fin > inicio) || !motivo.ok) throw new Error("fila mala");
      return { inicio: inicio.toISOString(), fin: fin.toISOString(), motivo: motivo.valor };
    });
    return filas.length > 0 && filas.length <= MAX_APARTADOS ? filas : null;
  } catch {
    return null;
  }
}

// --- El calendario del teléfono -------------------------------------------------------------------

/** Por si el enlace se compartió sin querer: el viejo deja de funcionar. La sesión no puede leerlo ni cambiarlo; lo hace el backend. */
export async function cambiarEnlaceCalendario(): Promise<Resultado> {
  const { corredor } = await sesionConCorredor();
  const { error } = await createAdminClient()
    .from("corredores")
    .update({ token_calendario: randomBytes(32).toString("hex") })
    .eq("id", corredor.id);
  if (error) return mal("No se pudo cambiar el enlace. Vuelve a intentarlo.");
  revalidatePath("/panel/agenda", "layout");
  return bien("Listo: el enlace anterior ya no funciona. Vuelve a suscribirte con el nuevo.");
}
