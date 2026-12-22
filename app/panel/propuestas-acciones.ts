"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { dependenciasPara } from "@/lib/asistente/dependencias";
import type { Corredor } from "@/lib/datos/tipos";
import { enlaceWhatsApp, textoHistoria, ventanaDelCliente } from "@/lib/crm/propuestas";
import { fotosParaPropuesta, enviarPropuestaPorWhatsApp, hayMarca, marcarPropuesta, registrarPropuesta } from "@/lib/panel/propuestas";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { LIMITES, textoLibre } from "@/lib/panel/texto-libre";
import { hayTurnoPorMinuto } from "@/lib/panel/turno-ia";
import { leerEnvio, reclamarEnvio } from "@/lib/panel/una-vez";
import { createAdminClient } from "@/lib/supabase/admin";

// Match proactivo: proponerle una casa nueva a un cliente a quien le encaja. Nada sale solo: la corredora revisa el
// texto y toca. Antes de actuar con el backend se comprueba con su sesión (RLS) que el cliente y la casa son suyos.
// Los avisos no llevan nombres, teléfonos ni el texto del mensaje.

const ES_CODIGO = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const campo = (f: FormData, k: string) => String(f.get(k) ?? "");
const RUTAS = ["/panel", "/panel/revisar"];
const destino = (f: FormData) => (RUTAS.includes(campo(f, "volver")) ? campo(f, "volver") : "/panel/revisar");

function volver(ruta: string, aviso: string): never {
  for (const r of RUTAS) revalidatePath(r);
  redirect(`${ruta}?aviso=${encodeURIComponent(aviso)}`);
}

async function propia(f: FormData) {
  const ruta = destino(f);
  const contactoId = campo(f, "contacto");
  const casaId = campo(f, "casa");
  if (!ES_CODIGO.test(contactoId) || !ES_CODIGO.test(casaId)) volver(ruta, "No encontré ese cliente o esa casa.");
  const { supabase, corredor } = await sesionConCorredor();
  const [{ data: contacto }, { data: casa }] = await Promise.all([
    supabase
      .from("contactos")
      .select("id, telefono")
      .eq("corredor_id", corredor.id)
      .eq("id", contactoId)
      .eq("es_corredor", false)
      .maybeSingle(),
    supabase
      .from("propiedades")
      .select("id, codigo, titulo, fotos")
      .eq("corredor_id", corredor.id)
      .eq("id", casaId)
      .eq("estado", "activa")
      .maybeSingle(),
  ]);
  if (!contacto || !casa) volver(ruta, "No encontré ese cliente o esa casa.");
  return {
    ruta,
    supabase,
    corredor: corredor as Corredor,
    contacto: contacto as { id: string; telefono: string },
    casa: casa as { id: string; codigo: string; titulo: string; fotos: unknown },
  };
}

/** "Enviar": el texto y hasta 4 fotos por el número de la asistente, solo con la ventana de 24 horas abierta. */
export async function enviarPropuesta(f: FormData) {
  const { ruta, supabase, corredor, contacto, casa } = await propia(f);
  const admin = createAdminClient();
  const ahora = new Date();
  const m = textoLibre(campo(f, "texto"), LIMITES.mensajeCliente, "El mensaje");
  if (!m.ok) volver(ruta, m.motivo);
  if (!m.valor) volver(ruta, "El mensaje está vacío.");
  if (await hayMarca(admin, "enviada", corredor.id, contacto.id, casa.id)) volver(ruta, "Ya le propusiste esta casa a este cliente.");

  // La ventana se mira con la sesión; la vuelve a comprobar el envío antes de escribirle.
  const { data: conv } = await supabase
    .from("conversaciones")
    .select("id, ultimo_mensaje_cliente_at")
    .eq("corredor_id", corredor.id)
    .eq("contacto_id", contacto.id)
    .neq("estado", "cerrada")
    .maybeSingle();
  const ventana = ventanaDelCliente((conv?.ultimo_mensaje_cliente_at as string | null | undefined) ?? null, ahora);
  if (!conv || !ventana.abierta) volver(ruta, ventana.razon ?? "No se le puede escribir desde aquí. Ábrelo en tu WhatsApp.");

  // Un doble toque no le manda la misma casa dos veces al cliente. Se reclama antes del freno por minuto: el segundo
  // toque responde como hecho y no gasta un turno.
  const turno = await reclamarEnvio(admin, "propuesta", corredor.id, leerEnvio(f), `${contacto.id}\n${casa.id}\n${m.valor}`);
  if (!turno.primero) volver(ruta, "Enviado.");
  if (!(await hayTurnoPorMinuto("turno_propuesta", corredor.id, 6))) {
    await turno.soltar();
    volver(ruta, "Muchos envíos seguidos. Espera un minuto.");
  }

  const r = await enviarPropuestaPorWhatsApp(dependenciasPara(corredor), corredor, conv.id as string, m.valor, fotosParaPropuesta(casa.fotos), casa.id);
  if (!r.ok) {
    await turno.soltar();
    volver(ruta, r.motivo);
  }
  await registrarPropuesta(admin, corredor.id, contacto.id, casa.id, textoHistoria(casa));
  revalidatePath(`/panel/conversaciones/${conv.id}`);
  volver(ruta, r.aviso ?? "Enviado.");
}

/** "Abrir WhatsApp": se abre el chat del cliente en el WhatsApp de la corredora con el texto escrito; al tocar queda anotada. */
export async function abrirWhatsAppPropuesta(f: FormData) {
  const { ruta, corredor, contacto, casa } = await propia(f);
  const admin = createAdminClient();
  const m = textoLibre(campo(f, "texto"), LIMITES.mensajeCliente, "El mensaje");
  if (!m.ok) volver(ruta, m.motivo);
  if (!m.valor) volver(ruta, "El mensaje está vacío.");
  // Solo la primera vez deja la marca y la línea en la Historia (un doble toque o volver y tocar otra vez no la repite).
  const turno = await reclamarEnvio(admin, "propuesta_wa", corredor.id, leerEnvio(f), `${contacto.id}\n${casa.id}`);
  if (turno.primero && !(await hayMarca(admin, "enviada", corredor.id, contacto.id, casa.id))) {
    await registrarPropuesta(admin, corredor.id, contacto.id, casa.id, textoHistoria(casa));
  }
  for (const r of RUTAS) revalidatePath(r);
  redirect(enlaceWhatsApp(contacto.telefono, m.valor));
}

/** "No es para este cliente": no se le vuelve a proponer esta casa. */
export async function descartarPropuesta(f: FormData) {
  const { ruta, corredor, contacto, casa } = await propia(f);
  const ok = await marcarPropuesta(createAdminClient(), "no", corredor.id, contacto.id, casa.id);
  volver(ruta, ok ? "Listo, no se la propongo a este cliente." : "No se pudo guardar. Inténtalo de nuevo.");
}
