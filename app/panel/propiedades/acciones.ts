"use server";

import { revalidatePath } from "next/cache";
import { RechazoModelo } from "@/lib/asistente/cerebro";
import { dependenciasPara } from "@/lib/asistente/dependencias";
import { mensajeFallaIA, registrarFallaIA } from "@/lib/asistente/falla-ia";
import { SIN_PRESUPUESTO, hayPresupuestoHoy } from "@/lib/asistente/limites";
import type { FichaParcial, Foto } from "@/lib/datos/tipos";
import { ErrorDatos, errorSeguro } from "@/lib/monitoreo/errores";
import { esCodigo } from "@/lib/panel/chat";
import { MAX_FOTOS_PROPIEDAD, agregarFotos, rutaDePropiedad, rutaFotoOriginal, siguienteCodigo } from "@/lib/panel/formularios";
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
import { createAdminClient } from "@/lib/supabase/admin";

// Lo que comparten las pantallas que suben fotos a una casa y el chat de la asistente ("agrega esta casa: …"). Los datos se leen y se
// guardan con la sesión del corredor (RLS); las fotos las escribe el backend, después de comprobar con la sesión que la casa es suya.
// Lo demás: agregar y cambiar datos en nueva/acciones.ts, vender o pausar en ciclo-acciones.ts, el orden de las fotos en [id]/acciones.ts.

const EN_LA_DEMO = "En la demo no se suben fotos.";
const NO_ESTA = "No encontré esa casa.";

/** Lo que falló queda en el registro (la operación y el código, nunca el mensaje) y a ella se le dice qué no se pudo. */
function noSePudo(operacion: string, corredorId: string, codigo: string | undefined, motivo: string) {
  console.error(JSON.stringify({ evento: `error_${operacion}`, corredorId, error: errorSeguro(new ErrorDatos(operacion, codigo, "")) }));
  return { error: motivo };
}

/** La casa y sus fotos, si es suya; si no, por qué: que no esté no es lo mismo que no haberla podido leer. */
async function propiedadPropia(id: string) {
  const { supabase, corredor } = await sesionConCorredor();
  if (!esCodigo(id)) return { error: NO_ESTA };
  const { data, error } = await supabase.from("propiedades").select("fotos").eq("corredor_id", corredor.id).eq("id", id).maybeSingle();
  if (error) return noSePudo("leer_casa_para_fotos", corredor.id, error.code, "No pude leer la casa. Vuelve a intentarlo.");
  return data ? { corredor, fotos: (data.fotos ?? []) as Foto[] } : { error: NO_ESTA };
}

// --- Subir fotos -----------------------------------------------------------------------------------

export type Subida = { camino: string; token: string };

/**
 * Permisos de subida directa al bucket "fotos" (el archivo no pasa por el servidor, así no choca con
 * el límite de tamaño de las funciones). Cada permiso sirve para una sola ruta dentro de la carpeta
 * del corredor y la propiedad.
 */
export async function pedirSubidas(propiedadId: string, nombres: string[]): Promise<Subida[] | { error: string }> {
  const propia = await propiedadPropia(propiedadId);
  if ("error" in propia) return propia;
  const { corredor, fotos } = propia;
  // En la demo cualquiera puede entrar: no se suben archivos al bucket público.
  if (corredor.activo === false) return { error: EN_LA_DEMO };
  if (nombres.length === 0 || nombres.length > 12 || fotos.length + nombres.length > MAX_FOTOS_PROPIEDAD) {
    return { error: `Una casa lleva hasta ${MAX_FOTOS_PROPIEDAD} fotos (hasta 12 por vez). Quita alguna para subir otras.` };
  }
  const almacen = createAdminClient().storage.from("fotos");
  const subidas: Subida[] = [];
  for (const nombre of nombres) {
    const camino = `${corredor.id}/${rutaFotoOriginal(propiedadId, nombre)}`;
    const { data, error } = await almacen.createSignedUploadUrl(camino);
    if (error || !data) return noSePudo("permiso_de_subida", corredor.id, error?.name, "No se pudo preparar la subida. Inténtalo de nuevo.");
    subidas.push({ camino, token: data.token });
  }
  return subidas;
}

/** Después de subirlas, las fotos se agregan a la propiedad en su orden. */
export async function registrarFotos(propiedadId: string, caminos: string[]): Promise<{ error?: string; guardadas?: number; descartadas?: number }> {
  const propia = await propiedadPropia(propiedadId);
  if ("error" in propia) return propia;
  const { corredor, fotos } = propia;
  const prefijo = `${corredor.id}/`;
  const validos = caminos.filter((c) => c.startsWith(prefijo) && rutaDePropiedad(c.slice(prefijo.length), propiedadId));
  if (validos.length !== caminos.length) return { error: "Alguna foto no se reconoció." };
  const admin = createAdminClient();
  const almacen = admin.storage.from("fotos");
  const todas = validos.map((c) => almacen.getPublicUrl(c).data.publicUrl);
  // Lo que no cabe en las 30 de la casa no se guarda en silencio: se cuenta y se informa.
  const nuevas = todas.filter((u) => !fotos.some((f) => f.url === u));
  const cupo = Math.max(0, MAX_FOTOS_PROPIEDAD - fotos.length);
  const urls = nuevas.slice(0, cupo);
  const descartadas = nuevas.length - urls.length;
  // Las fotos las escribe solo el backend (el corredor no puede escribir esa columna): la propiedad ya
  // se comprobó con su sesión y se filtra por su corredor_id.
  const { error } = await admin
    .from("propiedades")
    .update({ fotos: agregarFotos(fotos, urls) })
    .eq("corredor_id", corredor.id)
    .eq("id", propiedadId);
  if (error) return noSePudo("guardar_fotos_nuevas", corredor.id, error.code, "No se pudieron guardar las fotos.");
  revalidatePath(`/panel/propiedades/${propiedadId}`);
  return { guardadas: urls.length, descartadas };
}

// --- Agregar casa conversando ----------------------------------------------------------------------

/** Una respuesta rechazada por Claude ya se cobró: suma al gasto (los topes frenan con lo registrado). */
async function anotarRechazo(deps: ReturnType<typeof dependenciasPara>, corredorId: string, donde: string, e: unknown) {
  if (!(e instanceof RechazoModelo)) return;
  const c = e.consumo;
  await deps.repo
    .registrarUso(corredorId, { llamadasClaude: 1, tokensEntrada: c.tokensEntrada, tokensSalida: c.tokensSalida, costoClaudeUsd: c.costoUsd })
    .catch((err: unknown) => console.error(JSON.stringify({ evento: "error_registrar_uso", donde, corredorId, error: errorSeguro(err) })));
}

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
  const noSeGuardo = (error: { code?: string } | null) => noSePudo("guardar_casa_conversada", corredor.id, error?.code, "No se pudo guardar. Inténtalo de nuevo.");
  for (let intento = 1; ; intento++) {
    const { data: codigos, error: alLeer } = await supabase.from("propiedades").select("codigo").eq("corredor_id", corredor.id);
    if (alLeer) return noSeGuardo(alLeer);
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
    if (error?.code !== "23505" || intento === 3) return noSeGuardo(error);
  }
}
