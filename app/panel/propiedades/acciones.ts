"use server";

import { mensajeFallaIA, registrarFallaIA } from "@/lib/asistente/falla-ia";
import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prepararAnuncio } from "@/lib/anuncios/preparar";
import { RechazoModelo } from "@/lib/asistente/cerebro";
import { dependenciasPara } from "@/lib/asistente/dependencias";
import { SIN_PRESUPUESTO, hayPresupuestoHoy } from "@/lib/asistente/limites";
import type { FichaParcial, Foto, Propiedad } from "@/lib/datos/tipos";
import { fichaDePropiedad } from "@/lib/fichas/comando";
import type { EstiloAmueblado } from "@/lib/fotos/editor";
import { mejorarFotos } from "@/lib/fotos/mejorar";
import { crearVariante, puedeUsarImagenes, sinVariante } from "@/lib/fotos/variantes";
import {
  MAX_FOTOS_PROPIEDAD,
  agregarFotos,
  leerPropiedad,
  moverFoto,
  ordenarFotos,
  rutaDePropiedad,
  rutaFotoOriginal,
  siguienteCodigo,
} from "@/lib/panel/formularios";
import { sesionConCorredor } from "@/lib/panel/sesion";
import {
  MAX_MENSAJES_FICHA,
  MAX_TEXTO_FICHA,
  conversarFicha,
  datosParaGuardar,
  faltantes,
  fichaLimpia,
  resumenFicha,
} from "@/lib/propiedades/conversar";
import { MOTIVO_FOTOS_DEL_SITIO, cambiosQuePisaElSitio, esCodigoDelSitio, mandaElSitio, motivoDatosDelSitio, pisaLasFotos, porQueNoSeOfrece } from "@/lib/sitio/casa-del-sitio";
import { NO_SE_PUDO_EL_ESTADO, cambiarEstadoDeCasa, estadoEnElSitio } from "@/lib/sitio/estado-portal";
import { COLUMNAS_CASA } from "@/lib/sitio/importar";
import { marcarEstado } from "@/lib/sitio/marcas-de-estado";
import { COLUMNAS_POR_UBICAR, NO_SE_PUDO_LA_ZONA, guardarZona, zonaElegida, type CasaPorUbicar } from "@/lib/sitio/confirmar-zona";
import { errorSeguro } from "@/lib/monitoreo/errores";
import { createAdminClient } from "@/lib/supabase/admin";

// Las propiedades se leen y se guardan con la sesión del corredor (RLS). Solo la subida de fotos y lo
// que generan la ficha, el anuncio y la mejora de fotos usan el backend, después de comprobar con la
// sesión que la propiedad es suya.

/** Vuelve a una pantalla con su aviso. El aviso va antes del ancla: detrás del `#` el navegador no lo lee y no se veía. */
const ir = (ruta: string, aviso: string): never => {
  revalidatePath("/panel/propiedades");
  const [camino, ancla] = ruta.split("#");
  redirect(`${camino}?aviso=${encodeURIComponent(aviso)}${ancla ? `#${ancla}` : ""}`);
};

const EN_LA_DEMO = "En la demo no se suben ni se mejoran fotos.";

async function propiedadPropia(id: string) {
  const s = await sesionConCorredor();
  const { data } = await s.supabase
    .from("propiedades")
    .select(COLUMNAS_CASA)
    .eq("corredor_id", s.corredor.id)
    .eq("id", id)
    .maybeSingle();
  if (!data) ir("/panel/propiedades", "No encontré la propiedad.");
  return { ...s, propiedad: data as Propiedad & { fotos: Foto[] } };
}

function motivoError(error: { code?: string; message: string }): string {
  if (error.code === "23505") return "Ya tienes otra propiedad con ese código.";
  return "No se pudo guardar. Revisa los datos.";
}

/** Si algo no cuadra, el formulario vuelve con lo escrito y el motivo (no se pierde nada). */
export type EstadoFormulario = { motivo: string; datos: Record<string, string> } | null;

const devolver = (f: FormData, motivo: string): EstadoFormulario => ({
  motivo,
  datos: Object.fromEntries([...f.entries()].map(([k, v]) => [k, String(v)])),
});

export async function crearPropiedad(_previo: EstadoFormulario, f: FormData): Promise<EstadoFormulario> {
  const { supabase, corredor } = await sesionConCorredor();
  const r = leerPropiedad(f);
  if (!r.ok) return devolver(f, r.motivo);
  const { data, error } = await supabase
    .from("propiedades")
    .insert({ ...r.valor, corredor_id: corredor.id })
    .select("id")
    .single();
  if (error || !data) return devolver(f, motivoError(error ?? { message: "" }));
  return ir(`/panel/propiedades/${data.id}`, "Guardada. Ahora súbele las fotos.");
}

export async function guardarPropiedad(_previo: EstadoFormulario, f: FormData): Promise<EstadoFormulario> {
  const id = String(f.get("id") ?? "");
  const { supabase, corredor, propiedad } = await propiedadPropia(id);
  // Si el sitio ya no lista la casa, la importación no vuelve a escribir sus datos: se edita como cualquier otra.
  const enElSitio = await estadoEnElSitio(supabase, corredor.id, propiedad.codigo);
  if (mandaElSitio(enElSitio)) return guardarCasaDelSitio(f, supabase, corredor.id, propiedad);
  const r = leerPropiedad(f);
  if (!r.ok) return devolver(f, r.motivo);
  // Mientras conserve el código del sitio, el estado sigue las mismas reglas que en los botones (cambiarEstadoDeCasa).
  if (esCodigoDelSitio(r.valor.codigo) && r.valor.estado !== propiedad.estado) {
    const porQueNo = r.valor.estado === "activa" ? porQueNoSeOfrece(enElSitio) : null;
    if (porQueNo) return devolver(f, porQueNo);
    if (!(await marcarEstado(createAdminClient(), corredor.id, id, r.valor.estado))) return devolver(f, NO_SE_PUDO_EL_ESTADO);
  }
  const { error } = await supabase.from("propiedades").update(r.valor).eq("corredor_id", corredor.id).eq("id", id);
  if (error) return devolver(f, motivoError(error));
  return ir(`/panel/propiedades/${id}`, "Guardado.");
}

/**
 * El formulario de una casa que viene del sitio. Aquí solo se guardan el estado y la zona; lo demás lo vuelve a escribir la
 * importación en minutos, así que en vez de guardarlo y perderlo se dice dónde se cambia (y lo escrito no se borra).
 */
async function guardarCasaDelSitio(f: FormData, supabase: SupabaseClient, corredorId: string, casa: Propiedad): Promise<EstadoFormulario> {
  const perdidos = cambiosQuePisaElSitio(f, casa);
  if (perdidos.length > 0) return devolver(f, motivoDatosDelSitio(perdidos));
  const zona = zonaElegida(f.get("zona") ?? casa.zona);
  if (casa.zona && !zona) return devolver(f, "Escribe la zona de la casa.");
  if (zona && zona !== zonaElegida(casa.zona) && !(await guardarZona(supabase, corredorId, casa, zona))) return devolver(f, NO_SE_PUDO_LA_ZONA);
  const estado = String(f.get("estado") ?? casa.estado);
  if (estado === casa.estado) return ir(`/panel/propiedades/${casa.id}`, "Guardado.");
  const r = await cambiarEstadoDeCasa(supabase, createAdminClient(), corredorId, casa, estado);
  return r.ok ? ir(`/panel/propiedades/${casa.id}`, r.aviso) : devolver(f, r.aviso);
}

export async function cambiarEstado(f: FormData) {
  const id = String(f.get("id") ?? "");
  const { supabase, corredor, propiedad } = await propiedadPropia(id);
  const r = await cambiarEstadoDeCasa(supabase, createAdminClient(), corredor.id, propiedad, String(f.get("estado") ?? ""));
  // Desde el grupo "Pausadas" de Mis casas se vuelve a la lista.
  ir(String(f.get("volver_a") ?? "") === "lista" ? "/panel/propiedades" : `/panel/propiedades/${id}`, r.aviso);
}

// --- Ubicación por confirmar ------------------------------------------------------------------------

/** "¿Dónde queda esta casa?": el corredor elige la zona (la agenda calcula el traslado con ella). */
export async function confirmarUbicacion(f: FormData) {
  const id = String(f.get("id") ?? "");
  const zona = zonaElegida(f.get("zona"));
  const volverAFicha = String(f.get("volver_a") ?? "") === "ficha";
  const volver = volverAFicha && /^[0-9a-f-]{36}$/.test(id) ? `/panel/propiedades/${id}` : "/panel/propiedades";
  if (!/^[0-9a-f-]{36}$/.test(id) || !zona) ir(volver, "Elige la zona.");
  const { supabase, corredor } = await sesionConCorredor();
  const { data: casa } = await supabase
    .from("propiedades")
    .select(COLUMNAS_POR_UBICAR)
    .eq("corredor_id", corredor.id)
    .eq("id", id)
    .maybeSingle();
  if (!casa) ir("/panel/propiedades", "No encontré la propiedad.");
  const c = casa as unknown as CasaPorUbicar;
  if (!(await guardarZona(supabase, corredor.id, c, zona))) ir(volver, NO_SE_PUDO_LA_ZONA);
  revalidatePath(`/panel/propiedades/${c.id}`);
  ir(volver, `Listo: ${c.codigo} queda en ${zona}.`);
}

// --- Fotos -----------------------------------------------------------------------------------------

export type Subida = { camino: string; token: string };

/**
 * Permisos de subida directa al bucket "fotos" (el archivo no pasa por el servidor, así no choca con
 * el límite de tamaño de las funciones). Cada permiso sirve para una sola ruta dentro de la carpeta
 * del corredor y la propiedad.
 */
export async function pedirSubidas(propiedadId: string, nombres: string[]): Promise<Subida[] | { error: string }> {
  const { corredor, propiedad } = await propiedadPropia(propiedadId);
  // En la demo cualquiera puede entrar: no se suben archivos al bucket público.
  if (corredor.activo === false) return { error: EN_LA_DEMO };
  if (nombres.length === 0 || nombres.length > 12 || propiedad.fotos.length + nombres.length > MAX_FOTOS_PROPIEDAD) {
    return { error: `Una casa lleva hasta ${MAX_FOTOS_PROPIEDAD} fotos (hasta 12 por vez). Quita alguna para subir otras.` };
  }
  const almacen = createAdminClient().storage.from("fotos");
  const subidas: Subida[] = [];
  for (const nombre of nombres) {
    const camino = `${corredor.id}/${rutaFotoOriginal(propiedadId, nombre)}`;
    const { data, error } = await almacen.createSignedUploadUrl(camino);
    if (error || !data) return { error: "No se pudo preparar la subida. Inténtalo de nuevo." };
    subidas.push({ camino, token: data.token });
  }
  return subidas;
}

/** Después de subirlas, las fotos se agregan a la propiedad en su orden. */
export async function registrarFotos(propiedadId: string, caminos: string[]): Promise<{ error?: string; guardadas?: number; descartadas?: number }> {
  const { corredor, propiedad } = await propiedadPropia(propiedadId);
  const prefijo = `${corredor.id}/`;
  const validos = caminos.filter((c) => c.startsWith(prefijo) && rutaDePropiedad(c.slice(prefijo.length), propiedadId));
  if (validos.length !== caminos.length) return { error: "Alguna foto no se reconoció." };
  const admin = createAdminClient();
  const almacen = admin.storage.from("fotos");
  const todas = validos.map((c) => almacen.getPublicUrl(c).data.publicUrl);
  // Lo que no cabe en las 30 de la casa no se guarda en silencio: se cuenta y se informa.
  const nuevas = todas.filter((u) => !propiedad.fotos.some((f) => f.url === u));
  const cupo = Math.max(0, MAX_FOTOS_PROPIEDAD - propiedad.fotos.length);
  const urls = nuevas.slice(0, cupo);
  const descartadas = nuevas.length - urls.length;
  // Las fotos las escribe solo el backend (el corredor no puede escribir esa columna): la propiedad ya
  // se comprobó con su sesión y se filtra por su corredor_id.
  const { error } = await admin
    .from("propiedades")
    .update({ fotos: agregarFotos(propiedad.fotos, urls) })
    .eq("corredor_id", corredor.id)
    .eq("id", propiedadId);
  revalidatePath(`/panel/propiedades/${propiedadId}`);
  return error ? { error: "No se pudieron guardar las fotos." } : { guardadas: urls.length, descartadas };
}

const ACCIONES_FOTO = new Set(["principal", "subir", "bajar", "quitar"]);

export async function ordenarFoto(f: FormData) {
  const id = String(f.get("id") ?? "");
  const accion = String(f.get("accion") ?? "");
  const { supabase, corredor, propiedad } = await propiedadPropia(id);
  if (ACCIONES_FOTO.has(accion)) {
    const fotos = moverFoto(propiedad.fotos, String(f.get("url") ?? ""), accion as "principal");
    // Las fotos del sitio y su orden los vuelve a poner la importación: guardarlos aquí sería perderlos en minutos.
    if (pisaLasFotos(ordenarFotos(propiedad.fotos), fotos) && mandaElSitio(await estadoEnElSitio(supabase, corredor.id, propiedad.codigo))) {
      ir(`/panel/propiedades/${id}#fotos`, MOTIVO_FOTOS_DEL_SITIO);
    }
    // El archivo queda en el bucket: quitarla de la propiedad no borra nada que ya se haya compartido.
    await createAdminClient().from("propiedades").update({ fotos }).eq("corredor_id", corredor.id).eq("id", id);
  }
  revalidatePath(`/panel/propiedades/${id}`);
  redirect(`/panel/propiedades/${id}#fotos`);
}

// --- Lo que la asistente prepara -----------------------------------------------------------------

export async function generarFicha(f: FormData) {
  const id = String(f.get("id") ?? "");
  const { corredor, propiedad } = await propiedadPropia(id);
  // redirect() lanza una excepción: se decide el destino dentro del try y se redirige afuera.
  let destino: string;
  try {
    const ficha = await fichaDePropiedad(dependenciasPara(corredor), corredor, propiedad.codigo);
    destino =
      ficha.tipo === "pdf" ? ficha.url : `/panel/propiedades/${id}?aviso=${encodeURIComponent(ficha.texto)}`;
  } catch {
    destino = `/panel/propiedades/${id}?aviso=${encodeURIComponent("No pude generar la ficha ahora. Inténtalo de nuevo en un rato.")}`;
  }
  redirect(destino);
}

/** Una respuesta rechazada por Claude ya se cobró: suma al gasto (los topes frenan con lo registrado). */
async function anotarRechazo(deps: ReturnType<typeof dependenciasPara>, corredorId: string, donde: string, e: unknown) {
  if (!(e instanceof RechazoModelo)) return;
  const c = e.consumo;
  await deps.repo
    .registrarUso(corredorId, { llamadasClaude: 1, tokensEntrada: c.tokensEntrada, tokensSalida: c.tokensSalida, costoClaudeUsd: c.costoUsd })
    .catch((err: unknown) => console.error(JSON.stringify({ evento: "error_registrar_uso", donde, corredorId, error: errorSeguro(err) })));
}

export async function prepararAnuncioPanel(f: FormData) {
  const id = String(f.get("id") ?? "");
  const { corredor, propiedad } = await propiedadPropia(id);
  const deps = dependenciasPara(corredor);
  if (!(await hayPresupuestoHoy(deps.repo, corredor))) ir("/panel/anuncios", SIN_PRESUPUESTO);
  let aviso: string;
  try {
    const listo = await prepararAnuncio(deps, corredor, propiedad.codigo);
    if (listo.consumo) {
      await deps.repo.registrarUso(corredor.id, {
        llamadasClaude: 1,
        tokensEntrada: listo.consumo.tokensEntrada,
        tokensSalida: listo.consumo.tokensSalida,
        costoClaudeUsd: listo.consumo.costoUsd,
      });
    }
    aviso = listo.consumo ? "Anuncio listo: el texto está abajo, en “Por publicar”." : listo.mensajes[0];
  } catch (e) {
    await anotarRechazo(deps, corredor.id, "anuncio_panel", e);
    console.error(JSON.stringify({ evento: "error_anuncio_panel", corredorId: corredor.id, error: errorSeguro(e) }));
    aviso = "No pude preparar el anuncio ahora. Inténtalo de nuevo en un rato.";
  }
  ir("/panel/anuncios", aviso);
}

export async function mejorarFotosPanel(f: FormData) {
  const id = String(f.get("id") ?? "");
  const { corredor, propiedad } = await propiedadPropia(id);
  // Mejorar fotos usa OpenAI y sube archivos: en la demo no.
  if (corredor.activo === false) ir(`/panel/propiedades/${id}`, EN_LA_DEMO);
  const deps = dependenciasPara(corredor);
  // Fuera del try: redirect() lanza una excepción que el catch no debe tragarse. Mismas reglas que el resto de
  // las imágenes con IA: configuradas, `imagenes_activas` del superadmin y dentro del tope de gasto.
  const bloqueo = await puedeUsarImagenes(deps, corredor);
  if (bloqueo) ir(`/panel/propiedades/${id}`, bloqueo);
  let aviso: string;
  try {
    const r = await mejorarFotos(deps, corredor, propiedad.codigo, async () => {});
    aviso =
      r.mejoradas.length > 0
        ? `Mejoré ${r.mejoradas.length} ${r.mejoradas.length === 1 ? "foto" : "fotos"}${r.fallidas ? ` (${r.fallidas} no se pudieron)` : ""}. Revísalas antes de publicarlas.`
        : (r.mensajes[0] ?? "No se pudo mejorar ninguna foto.");
  } catch {
    aviso = "No pude mejorar las fotos ahora. Inténtalo de nuevo en un rato.";
  }
  ir(`/panel/propiedades/${id}#fotos`, aviso);
}

// --- Agregar casa conversando ----------------------------------------------------------------------

export type RespuestaCasa =
  | { ficha: FichaParcial; mensaje: string; lista: boolean; resumen: string[] }
  | { error: string };

/** Un turno del chat de "Agregar casa": Claude actualiza la ficha con lo que contó el corredor. */
export async function conversarCasa(mensajesNavegador: unknown, fichaNavegador: unknown): Promise<RespuestaCasa> {
  const { corredor } = await sesionConCorredor();
  const mensajes = (Array.isArray(mensajesNavegador) ? mensajesNavegador : [])
    .slice(-MAX_MENSAJES_FICHA)
    .map((m) => ({
      autor: (m?.autor === "asistente" ? "asistente" : "corredor") as "asistente" | "corredor",
      texto: String(m?.texto ?? "").slice(0, MAX_TEXTO_FICHA),
    }))
    .filter((m) => m.texto.trim());
  if (!mensajes.some((m) => m.autor === "corredor")) return { error: "Cuéntame algo de la casa." };
  const deps = dependenciasPara(corredor);
  if (!(await hayPresupuestoHoy(deps.repo, corredor))) return { error: SIN_PRESUPUESTO };
  try {
    const r = await conversarFicha(deps.cerebro, corredor, mensajes, fichaNavegador ? fichaLimpia(fichaNavegador) : null);
    await deps.repo.registrarUso(corredor.id, {
      llamadasClaude: 1,
      tokensEntrada: r.consumo.tokensEntrada,
      tokensSalida: r.consumo.tokensSalida,
      costoClaudeUsd: r.consumo.costoUsd,
    });
    return { ficha: r.ficha, mensaje: r.mensaje, lista: r.lista, resumen: resumenFicha(r.ficha) };
  } catch (error) {
    await anotarRechazo(deps, corredor.id, "agregar_casa", error);
    const causa = registrarFallaIA(deps.registrar, { corredorId: corredor.id, donde: "agregar_casa" }, error);
    console.error(JSON.stringify({ evento: "error_ficha_conversada", corredorId: corredor.id, causa, error: error instanceof Error ? error.name : "desconocido" }));
    return { error: causa === "otra" ? "No te entendí bien esta vez. ¿Me lo repites?" : mensajeFallaIA(causa, corredor.nombre_asistente) };
  }
}

/**
 * Guarda la casa conversada, con el siguiente código libre. La llaman "Sí, guardarla" de Agregar casa y del chat
 * de Patty (nunca sin que el corredor la confirme); devuelve el código y el título para contarle cómo quedó.
 */
export async function guardarCasaConversada(fichaNavegador: unknown): Promise<{ id: string; codigo: string; titulo: string } | { error: string }> {
  const { supabase, corredor } = await sesionConCorredor();
  const ficha = fichaLimpia(fichaNavegador);
  // Lo esencial que la conversación exige antes de mostrar "Sí, guardarla" se vuelve a comprobar aquí.
  if (faltantes(ficha).length > 0) return { error: "Todavía falta saber si es venta o alquiler, qué es, la zona o el precio." };
  for (let intento = 0; intento < 3; intento++) {
    const { data: codigos } = await supabase.from("propiedades").select("codigo").eq("corredor_id", corredor.id);
    const r = datosParaGuardar(ficha, siguienteCodigo((codigos ?? []).map((c) => c.codigo as string)));
    if (!r.ok) return { error: r.motivo };
    const { data, error } = await supabase
      .from("propiedades")
      .insert({ ...r.valor, corredor_id: corredor.id })
      .select("id")
      .single();
    if (data) {
      revalidatePath("/panel/propiedades");
      return { id: data.id as string, codigo: r.valor.codigo, titulo: r.valor.titulo };
    }
    // Otro guardado tomó el mismo código al mismo tiempo: se reintenta con el siguiente.
    if (error?.code !== "23505") break;
  }
  return { error: "No se pudo guardar. Inténtalo de nuevo." };
}

// --- Fotos ilustrativas con IA: amueblar un cuarto vacío o quitar objetos que estorban ---------------

const ESTILOS_VALIDOS: EstiloAmueblado[] = ["moderno", "clasico", "minimalista", "tropical"];

async function varianteDesdePanel(f: FormData, pedido: Parameters<typeof crearVariante>[5]) {
  const id = String(f.get("id") ?? "");
  const { corredor, propiedad } = await propiedadPropia(id);
  let aviso: string;
  try {
    const r = await crearVariante(dependenciasPara(corredor), corredor, propiedad.id, propiedad.fotos ?? [], String(f.get("url") ?? ""), pedido);
    aviso = r.ok
      ? pedido.tipo === "amueblada"
        ? "Listo, la amueblé. Revísala: es una imagen ilustrativa y así hay que decirlo al publicarla."
        : "Listo, la limpié. Revísala antes de usarla: la IA puede cambiar detalles."
      : r.motivo;
  } catch {
    aviso = "No pude hacer la imagen ahora. Inténtalo de nuevo en un rato.";
  }
  ir(`/panel/propiedades/${id}#fotos`, aviso);
}

/** "Amueblar": versión amueblada y decorada de un cuarto vacío. */
export async function amueblarFoto(f: FormData) {
  const estilo = String(f.get("estilo") ?? "") as EstiloAmueblado;
  await varianteDesdePanel(f, {
    tipo: "amueblada",
    estilo: ESTILOS_VALIDOS.includes(estilo) ? estilo : "moderno",
    cuarto: String(f.get("cuarto") ?? "").trim().slice(0, 80) || undefined,
  });
}

/** "Quitar objetos": la foto sin lo que estorba (carros, basura, cables…). */
export async function limpiarFoto(f: FormData) {
  await varianteDesdePanel(f, { tipo: "limpia", queQuitar: String(f.get("quitar") ?? "").trim().slice(0, 300) });
}

/** Quita una imagen ilustrativa de la casa. */
export async function quitarVariante(f: FormData) {
  const id = String(f.get("id") ?? "");
  const { corredor, propiedad } = await propiedadPropia(id);
  const urlFoto = String(f.get("url") ?? "");
  const urlVariante = String(f.get("variante") ?? "");
  await dependenciasPara(corredor).repo.fusionarFotos(corredor.id, propiedad.id, (actuales) => {
    sinVariante(actuales, urlFoto, urlVariante);
    return actuales;
  });
  ir(`/panel/propiedades/${id}#fotos`, "Imagen quitada.");
}
