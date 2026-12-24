"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { RechazoModelo, type Cerebro } from "@/lib/asistente/cerebro";
import type { Consumo } from "@/lib/asistente/costo";
import { dependenciasPara } from "@/lib/asistente/dependencias";
import { mensajeFallaIA, registrarFallaIA } from "@/lib/asistente/falla-ia";
import { hayPresupuestoHoy } from "@/lib/asistente/limites";
import { ANUNCIO_CON_EL_DE_ANTES } from "@/lib/crm/casas-ciclo";
import type { Corredor, Propiedad } from "@/lib/datos/tipos";
import { ErrorDatos, errorSeguro } from "@/lib/monitoreo/errores";
import { siguienteCodigo } from "@/lib/panel/formularios";
import { bien, esSeguro, mal, type Resultado } from "@/lib/panel/resultado";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { hayTurnoPorMinuto } from "@/lib/panel/turno-ia";
import { leerEnvio, reclamarEnvio } from "@/lib/panel/una-vez";
import { conversarCasaTexto } from "@/lib/propiedades/casa-texto";
import { MAX_PEGADO, diceAlgo, enlaceDeEncuentra24, entenderCasa, entenderPegado, lineasLimpias, numeroLimpio, preguntaLimpia, sinContestar } from "@/lib/propiedades/contar-casa";
import { MAX_MENSAJES_FICHA, conversarFicha } from "@/lib/propiedades/conversar";
import {
  SI_ES_EL_PRECIO,
  avisoDeCambios,
  casaRepetida,
  comoFicha,
  deshacerBloque,
  enPalabras,
  esBloque,
  escritoEnFormulario,
  esencialesQueFaltan,
  leerBloque,
  leerCasaNueva,
  leerVuelta,
  type CasaEditable,
} from "@/lib/propiedades/datos-casa";
import { cambiosQuePisaElSitio, esCodigoDelSitio, mandaElSitio, motivoDatosDelSitio, porQueNoSeOfrece } from "@/lib/sitio/casa-del-sitio";
import { NO_SE_PUDO_LA_ZONA, guardarZona, zonaElegida } from "@/lib/sitio/confirmar-zona";
import { NO_SE_PUDO_EL_ESTADO, cambiarEstadoDeCasa, estadoEnElSitio } from "@/lib/sitio/estado-portal";
import { marcarEstado } from "@/lib/sitio/marcas-de-estado";
import { createAdminClient } from "@/lib/supabase/admin";

// Agregar una casa y cambiar sus datos por bloques. Todo se lee y se guarda con la sesión del corredor (RLS) y filtrando por su
// corredor; las reglas de cada dato están en lib/propiedades/datos-casa.ts.

const COLUMNAS =
  "id, codigo, titulo, tipo, operacion, precio, moneda, provincia, canton, distrito, zona, habitaciones, banos, m2_construccion, m2_terreno, descripcion, amenidades, url_e24, estado";
const ES_ID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

const NO_ES_TUYA = "No encontré esa casa.";
const NO_SE_GUARDO = "No se pudo guardar. Lo que escribiste sigue aquí: vuelve a intentarlo.";
const CODIGO_REPETIDO = "Ya tienes otra casa con ese código.";

function motivoDeLaBase(donde: string, corredorId: string, error: { code?: string } | null): Resultado {
  if (error?.code === "23505") return mal(CODIGO_REPETIDO, "codigo");
  console.error(JSON.stringify({ evento: `error_${donde}`, corredorId, error: errorSeguro(new ErrorDatos(donde, error?.code, "")) }));
  return mal(NO_SE_GUARDO);
}

function refrescar(id: string) {
  revalidatePath("/panel/propiedades");
  revalidatePath(`/panel/propiedades/${id}`);
}

/**
 * Guarda UN bloque de una casa ("Zona y precio", "Medidas"…), con «Deshacer». Campos: `id`, `bloque` y los de ese bloque; uno que no
 * viene no cambia. Sirve también para deshacer: recibe lo que ella misma devolvió en `deshacer`.
 */
export async function guardarBloqueCasa(f: FormData): Promise<Resultado> {
  return guardarBloque(f);
}

/**
 * Lo mismo, en una casa recién agregada: si con ese bloque ya tiene lo esencial que le faltaba, deja de estar pausada y queda en
 * oferta. «Deshacer» le quita las dos cosas.
 */
export async function completarCasa(f: FormData): Promise<Resultado> {
  return guardarBloque(f, true);
}

/** Lo esencial que le sigue faltando a una que quedó pausada por eso; null: está pausada porque así se quiso, o no está pausada. */
function porCompletar(casa: Propiedad, cambios: Partial<Propiedad>) {
  // Las del sitio tienen sus propias reglas para volver a ofrecerse (cambiarEstadoDeCasa).
  if (casa.estado !== "inactiva" || cambios.estado || esCodigoDelSitio(cambios.codigo ?? casa.codigo)) return null;
  return esencialesQueFaltan(casa).length ? esencialesQueFaltan({ ...casa, ...cambios }) : null;
}

/** Con otro precio, lo que queda por hacer en Encuentra24 si el anuncio sigue puesto. Lo mismo dice el lápiz de la cabecera (cambiarPrecio). */
async function loDeEncuentra24(supabase: SupabaseClient, corredorId: string, casa: Propiedad, cambios: Partial<Propiedad>): Promise<string> {
  if (casa.precio === null || !("precio" in cambios || "moneda" in cambios)) return "";
  const { data, error } = await supabase.from("anuncios_e24").select("estado").eq("corredor_id", corredorId).eq("propiedad_id", casa.id).neq("estado", "eliminado").limit(20);
  if (error) {
    // El precio se guarda igual: solo falta este recordatorio.
    console.error(JSON.stringify({ evento: "error_leer_anuncio_de_la_casa", corredorId, error: errorSeguro(new ErrorDatos("leer_anuncio_de_la_casa", error.code, "")) }));
    return "";
  }
  const suyos = (data ?? []) as { estado: string }[];
  const sigue = suyos.some((a) => a.estado === "activo") || (suyos.length === 0 && !!casa.url_e24);
  return sigue ? ` ${ANUNCIO_CON_EL_DE_ANTES}` : "";
}

async function guardarBloque(f: FormData, completar = false): Promise<Resultado> {
  const { supabase, corredor } = await sesionConCorredor();
  const id = String(f.get("id") ?? "");
  const bloque = f.get("bloque");
  if (!ES_ID.test(id) || !esBloque(bloque)) return mal(NO_ES_TUYA);
  const { data, error: alLeer } = await supabase.from("propiedades").select(COLUMNAS).eq("corredor_id", corredor.id).eq("id", id).maybeSingle();
  if (alLeer) return motivoDeLaBase("leer_casa", corredor.id, alLeer);
  if (!data) return mal(NO_ES_TUYA);
  const casa = data as unknown as Propiedad;

  const enElSitio = await estadoEnElSitio(supabase, corredor.id, casa.codigo);
  if (mandaElSitio(enElSitio)) return guardarCasaDelSitio(f, supabase, corredor.id, casa);

  const escrito = escritoEnFormulario(f);
  const esVuelta = f.get("vuelta") === "si";
  const leido = esVuelta ? leerVuelta(escrito, casa) : leerBloque(bloque, escrito, casa, esSeguro(f));
  if (!leido.ok) return mal(leido.motivo, leido.campo, leido.seguir ? { seguir: leido.seguir } : {});
  const faltan = completar && !esVuelta ? porCompletar(casa, leido.cambios) : null;
  // En la misma escritura que el dato: nunca queda completa y pausada sin que nadie lo haya pedido.
  const cambios: typeof leido.cambios = faltan?.length === 0 ? { ...leido.cambios, estado: "activa" } : leido.cambios;
  const queda = !faltan ? null : faltan.length ? `Sigue pausada: le falta ${enPalabras(faltan)}.` : "Ya está en oferta.";
  const avisar = (texto: string) => (queda ? `${texto} ${queda}` : texto);
  if (Object.keys(cambios).length === 0) return bien(avisar("No había cambios."));

  // Mientras tenga el código del sitio, el estado sigue las mismas reglas que en los botones (cambiarEstadoDeCasa): primero la marca,
  // para que una casa que hoy no se puede ofrecer vuelva sola cuando el sitio la publique otra vez.
  if (cambios.estado && esCodigoDelSitio(cambios.codigo ?? casa.codigo)) {
    if (!(await marcarEstado(createAdminClient(), corredor.id, id, cambios.estado))) return mal(NO_SE_PUDO_EL_ESTADO, "estado");
    const porQueNo = cambios.estado === "activa" ? porQueNoSeOfrece(enElSitio) : null;
    if (porQueNo) return mal(porQueNo, "estado");
  }
  const listo = esVuelta
    ? bien("Listo, quedó como estaba.")
    : bien(avisar(avisoDeCambios(leido.cambios, casa, leido.nota)) + (await loDeEncuentra24(supabase, corredor.id, casa, cambios)), { deshacer: { id, ...deshacerBloque(bloque, cambios, casa) } });
  const { error } = await supabase.from("propiedades").update(cambios).eq("corredor_id", corredor.id).eq("id", id);
  if (error) return motivoDeLaBase("guardar_casa", corredor.id, error);
  refrescar(id);
  return listo;
}

/** Una casa que viene del sitio: aquí solo se cambian la zona y el estado; lo demás lo vuelve a escribir la importación en minutos. */
async function guardarCasaDelSitio(f: FormData, supabase: SupabaseClient, corredorId: string, casa: Propiedad): Promise<Resultado> {
  const perdidos = cambiosQuePisaElSitio(f, casa);
  if (perdidos.length > 0) return mal(motivoDatosDelSitio(perdidos), perdidos[0]);
  const zona = zonaElegida(f.get("zona") ?? casa.zona);
  if (f.has("zona") && zona !== zonaElegida(casa.zona)) {
    if (!zona) return mal("Escribe la zona de la casa.", "zona");
    const listo = bien(`Zona: ${zona}.`, casa.zona ? { deshacer: { id: casa.id, bloque: "precio", zona: casa.zona } } : {});
    if (!(await guardarZona(supabase, corredorId, casa, zona))) return mal(NO_SE_PUDO_LA_ZONA, "zona");
    refrescar(casa.id);
    return listo;
  }
  const estado = String(f.get("estado") ?? casa.estado);
  if (estado === casa.estado) return bien("No había cambios.");
  const deshacer = { id: casa.id, bloque: "otros", estado: casa.estado };
  const r = await cambiarEstadoDeCasa(supabase, createAdminClient(), corredorId, casa, estado);
  if (!r.ok) return mal(r.aviso, "estado");
  refrescar(casa.id);
  return bien(r.aviso, { deshacer });
}

// --- Agregar una casa ------------------------------------------------------------------------------------

/** Las casas que ya tiene, con lo justo para ponerle código a la nueva y ver si es una repetida. */
const LO_DE_COMPARAR = "id, codigo, titulo, operacion, tipo, zona, precio, moneda, url_e24";
const CODIGO_DE_ALLA = "Ese código es de tu sitio: la casa entra sola unos minutos después de publicarla allá. Déjalo vacío y le pongo uno.";

/**
 * Guarda una casa nueva: la del formulario o la que se contó (los mismos campos). Con venta o alquiler, qué es, zona y precio queda en
 * oferta; con menos, pausada y diciendo qué le falta. `precio_seguro`: el precio raro que ya confirmó al contarla.
 */
export async function crearCasa(f: FormData): Promise<Resultado> {
  const { supabase, corredor } = await sesionConCorredor();
  const escrito = escritoEnFormulario(f);
  const { data, error: alLeer } = await supabase.from("propiedades").select(LO_DE_COMPARAR).eq("corredor_id", corredor.id);
  if (alLeer) return motivoDeLaBase("leer_casas", corredor.id, alLeer);
  const tuyas = (data ?? []) as unknown as (CasaEditable & { id: string; codigo: string; titulo: string })[];

  const leida = leerCasaNueva(escrito, { codigo: siguienteCodigo(tuyas.map((c) => c.codigo)) });
  if (!leida.ok) return mal(leida.motivo, leida.campo);
  if (escrito.codigo && esCodigoDelSitio(escrito.codigo)) return mal(CODIGO_DE_ALLA, "codigo");
  if (!esSeguro(f)) {
    const precio = Number(f.get("precio_seguro")) === leida.valor.precio ? null : leida.duda;
    const igual = casaRepetida(leida.valor, tuyas);
    if (igual) {
      const cual = `Ya tienes una ${igual.por === "enlace" ? "con ese enlace" : "igual"}: «${igual.casa.titulo}» (${igual.casa.codigo}).`;
      return mal([precio, cual].filter(Boolean).join(" "), undefined, { seguir: "Guardarla de todas formas", enlace: { href: `/panel/propiedades/${igual.casa.id}`, texto: `Ver ${igual.casa.codigo}` } });
    }
    if (precio) return mal(precio, "precio", { seguir: SI_ES_EL_PRECIO });
  }

  // Un doble toque la guarda una sola vez; con otro dato, o con «de todas formas», es otra casa.
  const turno = await reclamarEnvio(createAdminClient(), "casa_nueva", corredor.id, leerEnvio(f), JSON.stringify([escrito, esSeguro(f)]));
  if (!turno.primero) return bien("Ya estaba guardada.", { ir: "/panel/propiedades" });
  let valor = leida.valor;
  for (let intento = 1; ; intento++) {
    const { data: nueva, error } = await supabase
      .from("propiedades")
      .insert({ ...valor, corredor_id: corredor.id })
      .select("id")
      .single();
    if (nueva) {
      const id = nueva.id as string;
      refrescar(id);
      const como = leida.faltan.length ? `Guardada y pausada (${valor.codigo}): le falta ${enPalabras(leida.faltan)}.` : `Guardada: ${valor.titulo} (${valor.codigo}).`;
      return bien(como, { ir: `/panel/propiedades/nueva?lista=${id}` });
    }
    if (error?.code !== "23505" || escrito.codigo || intento === 3) {
      await turno.soltar();
      return motivoDeLaBase("crear_casa", corredor.id, error);
    }
    // Otra casa tomó el mismo código al mismo tiempo: como se puso solo, se prueba con el siguiente.
    valor = { ...valor, codigo: siguienteCodigo([...tuyas.map((c) => c.codigo), valor.codigo]) };
  }
}

/** Quién lo entendió: la IA, o reglas sencillas en la demostración y cuando ya no queda energía (la pantalla lo dice). */
export type ComoSeEntendio = "ia" | "demo" | "sin_energia";
type Entendido<T> = ({ ok: true; como: ComoSeEntendio } & T) | { ok: false; motivo: string };

const PEDIDOS_POR_MINUTO = 12;
const MUCHOS = "Vas muy rápido: espera un minuto y vuelve a intentarlo.";
const NO_ENTENDI = "No te entendí bien esta vez. ¿Me lo repites?";

async function entender<T extends object>(corredor: Corredor, donde: string, conIA: (cerebro: Cerebro) => Promise<{ consumo: Consumo; sale: T }>, sinIA: () => T): Promise<Entendido<T>> {
  if (corredor.activo === false) return { ok: true, como: "demo", ...sinIA() };
  const deps = dependenciasPara(corredor);
  if (!(await hayPresupuestoHoy(deps.repo, corredor))) return { ok: true, como: "sin_energia", ...sinIA() };
  if (!(await hayTurnoPorMinuto("casa_nueva", corredor.id, PEDIDOS_POR_MINUTO))) return { ok: false, motivo: MUCHOS };
  const sumar = (c: Consumo) => deps.repo.registrarUso(corredor.id, { llamadasClaude: 1, tokensEntrada: c.tokensEntrada, tokensSalida: c.tokensSalida, costoClaudeUsd: c.costoUsd });
  try {
    const { consumo, sale } = await conIA(deps.cerebro);
    await sumar(consumo);
    return { ok: true, como: "ia", ...sale };
  } catch (e) {
    // Una respuesta rechazada también se cobró: suma al gasto (los topes frenan con lo registrado).
    if (e instanceof RechazoModelo) {
      await sumar(e.consumo).catch((err: unknown) => console.error(JSON.stringify({ evento: "error_registrar_uso", donde, corredorId: corredor.id, error: errorSeguro(err) })));
    }
    const causa = registrarFallaIA(deps.registrar, { corredorId: corredor.id, donde }, e);
    return { ok: false, motivo: causa === "otra" ? NO_ENTENDI : mensajeFallaIA(causa, corredor.nombre_asistente) };
  }
}

/** Un turno de la conversación: solo dice qué datos entendió. Qué se anota, qué se contesta y qué se pregunta lo decide contar-casa.ts. */
export async function contarCasa(p: { lineas: unknown; casa: unknown; pregunta: unknown; /** El que se dijo suelto y espera saber de qué es: la IA lo ve en la conversación. */ numero?: unknown }): Promise<Entendido<{ ficha: CasaEditable }>> {
  const { corredor } = await sesionConCorredor();
  const lineas = lineasLimpias(p?.lineas, MAX_MENSAJES_FICHA);
  const dicho = sinContestar(lineas);
  if (!dicho) return { ok: false, motivo: "Cuéntame algo de la casa." };
  const casa = comoFicha((p.casa ?? {}) as CasaEditable);
  return entender<{ ficha: CasaEditable }>(
    corredor,
    "agregar_casa",
    async (cerebro) => {
      const r = await conversarFicha(cerebro, corredor, lineas, casa);
      return { consumo: r.consumo, sale: { ficha: r.ficha } };
    },
    () => ({ ficha: entenderCasa(dicho, casa, preguntaLimpia(p.pregunta), numeroLimpio(p.numero)) }),
  );
}

/** El texto pegado de un anuncio o de un mensaje. `tal_cual`: la descripción es ese texto, palabra por palabra. */
export async function leerTextoPegado(p: { texto: unknown; modo: unknown; casa: unknown }): Promise<Entendido<{ ficha: CasaEditable; duda: string | null }>> {
  const { corredor } = await sesionConCorredor();
  const texto = typeof p?.texto === "string" ? p.texto.trim().slice(0, MAX_PEGADO) : "";
  if (texto.length < 20 || !diceAlgo(texto)) return { ok: false, motivo: "Pega el texto completo de la casa: con eso no alcanza." };
  const casa = comoFicha((p.casa ?? {}) as CasaEditable);
  return entender<{ ficha: CasaEditable; duda: string | null }>(
    corredor,
    "casa_pegada",
    async (cerebro) => {
      let dudas: string[] = [];
      const lector: Pick<Cerebro, "casaDesdeTexto"> = {
        casaDesdeTexto: async (...a) => {
          const r = await cerebro.casaDesdeTexto(...a);
          dudas = r.dudas;
          return r;
        },
      };
      const r = await conversarCasaTexto(lector, corredor, { texto, modo: p.modo === "tal_cual" ? "tal_cual" : "mejorar", mensajes: [], actual: casa, preguntadas: [] });
      return { consumo: r.consumo, sale: { ficha: { ...r.ficha, url_e24: enlaceDeEncuentra24(texto) }, duda: dudas[0] ?? null } };
    },
    () => ({ ficha: entenderPegado(texto, casa), duda: null }),
  );
}
