"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { dependenciasPara } from "@/lib/asistente/dependencias";
import { aprobarBorrador, descartarBorrador, devolverControl, escribirComoCorredor, tomarControl, type Resultado } from "@/lib/panel/acciones";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { createAdminClient } from "@/lib/supabase/admin";
import { leerEnvio, reclamarEnvio } from "@/lib/panel/una-vez";

// Lo que se hace en un chat: aprobar o no la respuesta propuesta, escribirle, y quién le contesta.
// Antes de actuar con el backend (service_role) se comprueba con la sesión del usuario (RLS) que el mensaje o la conversación
// son de su corredor.

const texto = (f: FormData, k: string) => String(f.get(k) ?? "");
// Desde el inicio o desde "Revisar" las acciones vuelven ahí; si no, a la conversación.
const destino = (f: FormData, ruta: string) =>
  ["/panel", "/panel/revisar"].includes(texto(f, "volver")) ? texto(f, "volver") : ruta;

function volver(ruta: string, r: Resultado, ok: string): never {
  revalidatePath(ruta);
  redirect(`${ruta}?aviso=${encodeURIComponent(r.ok ? (r.aviso ?? ok) : r.motivo)}`);
}

async function conversacionPropia(conversacionId: string) {
  const s = await sesionConCorredor();
  const { data } = await s.supabase
    .from("conversaciones")
    .select("id")
    .eq("corredor_id", s.corredor.id)
    .eq("id", conversacionId)
    .maybeSingle();
  if (!data) redirect("/panel/conversaciones?aviso=No%20encontr%C3%A9%20la%20conversaci%C3%B3n.");
  return s.corredor;
}

async function mensajePropio(mensajeId: string) {
  const s = await sesionConCorredor();
  const { data } = await s.supabase
    .from("mensajes")
    .select("id, conversacion_id")
    .eq("corredor_id", s.corredor.id)
    .eq("id", mensajeId)
    .maybeSingle();
  if (!data) redirect("/panel/conversaciones?aviso=No%20encontr%C3%A9%20el%20mensaje.");
  return { corredor: s.corredor, conversacionId: data.conversacion_id as string };
}

export async function aprobar(f: FormData) {
  const mensaje = texto(f, "mensaje");
  const { corredor, conversacionId } = await mensajePropio(mensaje);
  const r = await aprobarBorrador(dependenciasPara(corredor), corredor, mensaje, texto(f, "texto"));
  volver(destino(f, `/panel/conversaciones/${conversacionId}`), r, "Enviado.");
}

export async function descartar(f: FormData) {
  const mensaje = texto(f, "mensaje");
  const { corredor, conversacionId } = await mensajePropio(mensaje);
  const r = await descartarBorrador(dependenciasPara(corredor), corredor, mensaje);
  volver(destino(f, `/panel/conversaciones/${conversacionId}`), r, "Listo, no se envió.");
}

export async function tomar(f: FormData) {
  const id = texto(f, "conversacion");
  const corredor = await conversacionPropia(id);
  volver(
    `/panel/conversaciones/${id}`,
    await tomarControl(dependenciasPara(corredor), corredor, id),
    "Ahora le contestas tú: la asistente no se mete en este chat.",
  );
}

export async function devolver(f: FormData) {
  const id = texto(f, "conversacion");
  const corredor = await conversacionPropia(id);
  volver(
    destino(f, `/panel/conversaciones/${id}`),
    await devolverControl(dependenciasPara(corredor), corredor, id),
    "Listo: la asistente vuelve a contestarle.",
  );
}

export async function escribir(f: FormData) {
  const id = texto(f, "conversacion");
  const corredor = await conversacionPropia(id);
  const ruta = `/panel/conversaciones/${id}`;
  // Un doble toque (o el navegador que reenvía el formulario) no le manda el mismo mensaje dos veces al cliente: el
  // segundo envío del mismo formulario con el mismo texto encuentra la marca y responde "Enviado." sin mandar nada.
  const turno = await reclamarEnvio(createAdminClient(), "escribir", corredor.id, leerEnvio(f), `${id}\n${texto(f, "texto").trim()}`);
  if (!turno.primero) volver(ruta, { ok: true }, "Enviado.");
  const r = await escribirComoCorredor(dependenciasPara(corredor), corredor, id, texto(f, "texto"));
  if (!r.ok) await turno.soltar();
  volver(ruta, r, "Enviado.");
}

/**
 * "Le escribo yo": la asistente deja ese chat (lo que tenía por enviar no sale) y se abre el WhatsApp
 * de la corredora con el cliente.
 */
export async function yoLeEscribo(f: FormData) {
  const id = texto(f, "conversacion");
  const { supabase, corredor } = await sesionConCorredor();
  const { data } = await supabase
    .from("conversaciones")
    .select("id, contactos!inner(telefono)")
    .eq("corredor_id", corredor.id)
    .eq("id", id)
    .maybeSingle();
  if (!data) redirect("/panel?aviso=No%20encontr%C3%A9%20el%20chat.");
  const deps = dependenciasPara(corredor);
  const { data: pendientes } = await supabase
    .from("mensajes")
    .select("id")
    .eq("corredor_id", corredor.id)
    .eq("conversacion_id", id)
    .eq("estado_borrador", "pendiente");
  for (const m of pendientes ?? []) await descartarBorrador(deps, corredor, m.id as string);
  await tomarControl(deps, corredor, id);
  revalidatePath("/panel");
  const contacto = (Array.isArray(data!.contactos) ? data!.contactos[0] : data!.contactos) as { telefono: string };
  redirect(`https://wa.me/${contacto.telefono.replace(/\D/g, "")}`);
}
