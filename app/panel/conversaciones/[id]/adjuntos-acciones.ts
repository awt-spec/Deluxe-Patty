"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { dependenciasPara } from "@/lib/asistente/dependencias";
import { MAX_NOTA_VOZ_BYTES, enviarAdjuntosComoCorredor, enviarNotaDeVozComoCorredor, type AdjuntoListo } from "@/lib/panel/acciones";
import {
  BUCKET_ADJUNTO,
  MAX_ADJUNTOS_CHAT,
  caminoAdjunto,
  leerCaminoAdjunto,
  urlAdjunto,
  type ClaseAdjunto,
} from "@/lib/panel/adjuntos-chat";
import { NO_LO_MANDES_OTRA_VEZ, leerChatPropio, yaSeLeContesto } from "@/lib/panel/resolver-chat";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { hayTurnoPorMinuto } from "@/lib/panel/turno-ia";
import { reclamarEnvio } from "@/lib/panel/una-vez";
import { createAdminClient } from "@/lib/supabase/admin";

// Adjuntar fotos y PDF en el chat con un cliente. Dos pasos para no pasar por el límite de tamaño de las funciones:
// 1) permisos de subida (uno por archivo) a la carpeta de ese chat; 2) el teléfono sube y aquí se mandan por WhatsApp.
// Antes de todo se comprueba con la sesión del corredor (RLS) que el chat es suyo. Mandar algo es contestarle: el cliente sale de la fila y
// la respuesta por aprobar ya no hace falta, salvo que toque una visita (aquí no se le pregunta).

/** `salieron`: cuántos de los primeros sí llegaron; los demás se pueden volver a mandar. */
type Fallo = { ok: false; motivo: string; salieron?: number };
const NO_ES_TUYO: Fallo = { ok: false, motivo: "No encontré ese chat." };
const EN_LA_DEMO: Fallo = { ok: false, motivo: "En la demostración no se mandan archivos a clientes." };
const ES_CODIGO = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

async function chatPropio(conversacionId: unknown) {
  if (typeof conversacionId !== "string" || !ES_CODIGO.test(conversacionId)) return null;
  const { supabase, corredor } = await sesionConCorredor();
  const chat = await leerChatPropio(supabase, corredor.id, conversacionId);
  return chat && { corredor, conversacionId, chat };
}
/** Todo el panel cuenta lo mismo: la lista, Inicio, el menú y la campana. */
const refrescar = () => revalidatePath("/panel", "layout");

function baseStorage(): string | null {
  const u = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL;
  return u ? u.replace(/\/+$/, "") : null;
}

/** Paso 1: un permiso de subida por archivo, en la carpeta de este chat. */
export async function prepararAdjuntos(
  conversacionId: unknown,
  archivos: unknown,
): Promise<{ ok: true; subidas: { clase: ClaseAdjunto; camino: string; token: string }[] } | Fallo> {
  const propio = await chatPropio(conversacionId);
  if (!propio) return NO_ES_TUYO;
  if (propio.corredor.activo === false) return EN_LA_DEMO;
  if (!Array.isArray(archivos) || archivos.length < 1 || archivos.length > MAX_ADJUNTOS_CHAT) {
    return { ok: false, motivo: `Se mandan hasta ${MAX_ADJUNTOS_CHAT} archivos por vez.` };
  }
  const pedidos: { clase: ClaseAdjunto; nombre: string }[] = [];
  for (const a of archivos) {
    const clase = (a as { clase?: unknown })?.clase;
    const nombre = (a as { nombre?: unknown })?.nombre;
    if (clase !== "imagen" && clase !== "pdf") return { ok: false, motivo: "Desde aquí se mandan fotos y PDF." };
    pedidos.push({ clase, nombre: typeof nombre === "string" ? nombre.slice(0, 200) : "" });
  }
  if (!(await hayTurnoPorMinuto("chat_adjuntos", propio.corredor.id, 6))) {
    return { ok: false, motivo: "Muchos envíos seguidos. Espera un minuto." };
  }
  const admin = createAdminClient();
  const subidas: { clase: ClaseAdjunto; camino: string; token: string }[] = [];
  for (const p of pedidos) {
    const camino = caminoAdjunto(propio.corredor.id, propio.conversacionId, p.clase, randomUUID(), p.nombre);
    const { data, error } = await admin.storage.from(BUCKET_ADJUNTO[p.clase]).createSignedUploadUrl(camino);
    if (error || !data) return { ok: false, motivo: "No se pudo preparar el archivo. Inténtalo de nuevo." };
    subidas.push({ clase: p.clase, camino, token: data.token });
  }
  return { ok: true, subidas };
}

/** Paso 2: lo ya subido sale por WhatsApp (el texto de la caja va como pie del primero). */
export async function enviarAdjuntos(pedido: {
  conversacion: unknown;
  caminos: unknown;
  texto: unknown;
  envio: unknown;
}): Promise<{ ok: true; aviso: string } | Fallo> {
  const propio = await chatPropio(pedido.conversacion);
  if (!propio) return NO_ES_TUYO;
  const { corredor, conversacionId, chat } = propio;
  if (corredor.activo === false) return EN_LA_DEMO;
  const base = baseStorage();
  if (!base) return { ok: false, motivo: "Todavía no se pueden mandar archivos desde aquí. Mándalos desde tu WhatsApp." };
  if (!Array.isArray(pedido.caminos) || pedido.caminos.length < 1 || pedido.caminos.length > MAX_ADJUNTOS_CHAT) {
    return { ok: false, motivo: "No llegó ningún archivo." };
  }
  const adjuntos: AdjuntoListo[] = [];
  for (const camino of pedido.caminos) {
    const a = leerCaminoAdjunto(camino, corredor.id, conversacionId);
    if (!a) return { ok: false, motivo: "No reconocí uno de los archivos." };
    adjuntos.push({ clase: a.clase, url: urlAdjunto(base, a.clase, camino as string), nombre: a.nombre });
  }
  const texto = typeof pedido.texto === "string" ? pedido.texto : "";
  const codigo = typeof pedido.envio === "string" && ES_CODIGO.test(pedido.envio) ? pedido.envio : null;
  // Un doble toque no le manda los mismos archivos dos veces al cliente.
  const turno = await reclamarEnvio(createAdminClient(), "adjuntos", corredor.id, codigo, (pedido.caminos as string[]).join("\n"));
  if (!turno.primero) return { ok: true, aviso: "Enviado." };
  const deps = dependenciasPara(corredor);
  const r = await enviarAdjuntosComoCorredor(deps, corredor, conversacionId, adjuntos, texto);
  if (!r.ok) await turno.soltar();
  if (!r.ok && !r.salieron) return r;
  const guardado = await yaSeLeContesto(deps, corredor, chat, { dejarVisitas: true });
  refrescar();
  if (!r.ok) return r;
  const aviso = r.aviso ?? "Enviado.";
  return { ok: true, aviso: r.sinAnotar || !guardado ? `${aviso} ${NO_LO_MANDES_OTRA_VEZ}` : aviso };
}

/** Nota de voz grabada en el chat: viaja aquí (es chica) y sale directo a WhatsApp, sin guardar copia propia. */
export async function enviarNotaDeVoz(f: FormData): Promise<{ ok: true; aviso: string } | Fallo> {
  const propio = await chatPropio(f.get("conversacion"));
  if (!propio) return NO_ES_TUYO;
  const { corredor, conversacionId, chat } = propio;
  if (corredor.activo === false) return { ok: false, motivo: "En la demostración no se mandan notas de voz a clientes." };
  const archivo = f.get("audio");
  if (!(archivo instanceof File) || archivo.size === 0) return { ok: false, motivo: "No llegó el audio. Vuelve a grabarlo." };
  if (archivo.size > MAX_NOTA_VOZ_BYTES) return { ok: false, motivo: "La nota de voz es muy larga. Graba menos de 5 minutos." };
  const envio = String(f.get("envio") ?? "");
  const codigo = ES_CODIGO.test(envio) ? envio : null;
  // Se reclama antes del freno por minuto: un doble toque responde como hecho y no gasta un turno.
  const turno = await reclamarEnvio(createAdminClient(), "nota_voz", corredor.id, codigo, `${conversacionId}\n${archivo.size}`);
  if (!turno.primero) return { ok: true, aviso: "Nota de voz enviada." };
  if (!(await hayTurnoPorMinuto("chat_adjuntos", corredor.id, 6))) {
    await turno.soltar();
    return { ok: false, motivo: "Muchos envíos seguidos. Espera un minuto." };
  }
  const mime = (archivo.type || "").split(";")[0].trim().toLowerCase();
  const deps = dependenciasPara(corredor);
  const r = await enviarNotaDeVozComoCorredor(deps, corredor, conversacionId, new Uint8Array(await archivo.arrayBuffer()), mime, Number(f.get("segundos")));
  if (!r.ok) {
    await turno.soltar();
    return r;
  }
  const guardado = await yaSeLeContesto(deps, corredor, chat, { dejarVisitas: true });
  refrescar();
  const aviso = r.aviso ?? "Nota de voz enviada.";
  return { ok: true, aviso: r.sinAnotar || !guardado ? `${aviso} ${NO_LO_MANDES_OTRA_VEZ}` : aviso };
}
