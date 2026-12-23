"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { quitarConexion } from "@/lib/google/conexion";
import { errorSeguro } from "@/lib/monitoreo/errores";
import { reclamarConSupabase } from "@/lib/monitoreo/alertas";
import { leerAjustes, normalizarTelefono } from "@/lib/panel/formularios";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { createAdminClient } from "@/lib/supabase/admin";
import { crearEnviadorWhatsApp, explicarErrorWhatsApp } from "@/lib/whatsapp/enviar";

const texto = (f: FormData, k: string) => String(f.get(k) ?? "");

export async function guardarAjustes(f: FormData) {
  const { supabase, corredor } = await sesionConCorredor();
  const volver = VOLVER_AJUSTES.includes(texto(f, "volver")) ? texto(f, "volver") : "/panel/ajustes";
  const leidos = leerAjustes(f);
  // Con `solo`, solo cuenta el error de ese campo (las guías mandan uno nomás).
  const soloCampo = SOLO_AJUSTE[texto(f, "solo")];
  const error = soloCampo ? leidos.errores[soloCampo] : Object.values(leidos.errores)[0];
  if (error) redirect(`${volver}?aviso=${encodeURIComponent(error)}`);
  const todo = leidos.valores;
  // Las guías paso a paso (/panel/empezar) guardan un solo campo con la misma lectura: `solo` dice cuál, y el resto
  // no se toca. Sin `solo`, el formulario completo de Ajustes, como siempre.
  const cambios = soloCampo ? { [soloCampo]: todo[soloCampo] } : todo;
  const { error: fallo } = await supabase.from("corredores").update(cambios).eq("id", corredor.id);
  revalidatePath("/panel", "layout");
  redirect(`${volver}?aviso=${encodeURIComponent(fallo ? "No se pudo guardar. Revisa los datos." : "Guardado.")}`);
}

/** Lo que una guía puede guardar sola desde guardarAjustes (nombre del campo del formulario → columna). */
const SOLO_AJUSTE: Record<string, "tono" | "reglas_escalamiento" | "respuesta_automatica" | undefined> = {
  tono: "tono",
  reglas: "reglas_escalamiento",
  respuesta_automatica: "respuesta_automatica",
};
/** Adónde puede volver guardarAjustes (nada de direcciones de afuera). */
const VOLVER_AJUSTES = ["/panel/ajustes", "/panel/empezar", "/panel/empezar/sola"];

/** Quita la conexión con Google (el permiso cifrado se borra; en Google puede quitarse también). */
export async function desconectarGoogle() {
  const { corredor } = await sesionConCorredor();
  await quitarConexion(createAdminClient(), corredor.id);
  revalidatePath("/panel/ajustes");
  redirect(`/panel/ajustes?aviso=${encodeURIComponent("Google desconectado.")}`);
}

/**
 * "Probar WhatsApp" (Ajustes): manda la plantilla hello_world de Meta (viene aprobada en todo número, en inglés) al
 * celular que escriba el corredor, desde su propio número. Comprueba con su sesión quién es; en la demo (corredor
 * inactivo) no sale nada. El aviso no lleva el teléfono ni el mensaje de Meta, solo tipo y código.
 */
export async function probarWhatsApp(f: FormData) {
  const { corredor } = await sesionConCorredor();
  const ruta = "/panel/ajustes";
  // El resultado vuelve dentro de la tarjeta de la prueba (que está abajo): un aviso arriba de la página no se veía.
  const aviso = (m: string, ok = false): never => {
    console.info(JSON.stringify({ evento: "prueba_whatsapp", ok }));
    revalidatePath(ruta);
    redirect(`${ruta}?prueba=${encodeURIComponent(m)}&ok=${ok ? 1 : 0}#probar-whatsapp`);
  };
  const para = normalizarTelefono(texto(f, "telefono"));
  if (!para) aviso("Escribe el celular con código de país, por ejemplo +506 8888 8888.");
  if (corredor.activo === false) aviso("Esta es una cuenta de demostración: no manda nada por WhatsApp.");
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  if (!token) aviso("Falta conectar WhatsApp: no está la llave de acceso en el servidor.");
  if (!corredor.whatsapp_phone_number_id) aviso("Este corredor todavía no tiene número de WhatsApp conectado.");
  // Tope: una prueba cada 5 minutos por corredor. Sin él, cualquier usuario del panel podría mandar plantillas a
  // cualquier número con la llave y el número de WhatsApp de la plataforma (costo y riesgo de que Meta lo marque).
  const libre = await reclamarConSupabase(createAdminClient())(`prueba_whatsapp:${corredor.id}`, 5).catch(() => false);
  if (!libre) aviso("Ya mandaste una prueba hace poco. Espera 5 minutos para mandar otra.");
  try {
    await crearEnviadorWhatsApp(token!).plantilla(corredor.whatsapp_phone_number_id!, para!, "hello_world", [], "en_US");
  } catch (e) {
    console.error(JSON.stringify({ evento: "error_prueba_whatsapp", error: errorSeguro(e) }));
    aviso(`WhatsApp no aceptó el mensaje (${errorSeguro(e)}). ${explicarErrorWhatsApp(e)}`);
  }
  aviso("Meta aceptó el mensaje de prueba. Si en un minuto no llega, revisa que el celular esté verificado en la lista de prueba de Meta.", true);
}
