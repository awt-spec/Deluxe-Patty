"use server";

import { revalidatePath } from "next/cache";
import { errorSeguro } from "@/lib/monitoreo/errores";
import { reclamarConSupabase } from "@/lib/monitoreo/alertas";
import {
  comisionTexto,
  horaEnQueLlega,
  horaPlanTexto,
  leerComision,
  leerHoraPlan,
  leerNombreAsistente,
  leerNombreContacto,
  leerRangoPrecios,
  leerTemas,
  leerTono,
  rangoTexto,
} from "@/lib/panel/ajustes-reglas";
import { leerZona, leerZonas, zonasTexto } from "@/lib/panel/ajustes-zonas";
import { normalizarTelefono } from "@/lib/panel/formularios";
import { bien, esSeguro, mal, type Resultado } from "@/lib/panel/resultado";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { createAdminClient } from "@/lib/supabase/admin";
import { crearEnviadorWhatsApp, ErrorWhatsApp, explicarErrorWhatsApp } from "@/lib/whatsapp/enviar";

const texto = (f: FormData, k: string) => String(f.get(k) ?? "");

// Cada tema de Ajustes se guarda solo, con la sesión del corredor (RLS y permiso por columna), y contesta sin salir de la
// pantalla. Al deshacer, la misma acción recibe lo de antes con `vuelta=si`: no pregunta otra vez ni ofrece deshacer.

type Sesion = Awaited<ReturnType<typeof sesionConCorredor>>;
type Cambios = Partial<{
  tono: string;
  reglas_escalamiento: string[];
  respuesta_automatica: boolean;
  nombre_asistente: string;
  nombre_contacto: string;
  comision_pct: number;
  hora_plan_dia: string;
  zonas_e24: string[];
  precio_busqueda_min: number | null;
  precio_busqueda_max: number | null;
}>;

const NO_SE_GUARDO = "No se pudo guardar. Lo que escribiste sigue aquí: vuelve a intentarlo en un momento.";
const esVuelta = (f: FormData) => texto(f, "vuelta") === "si";
const deLaAsistente = (s: Sesion) => s.corredor.nombre_asistente ?? "Patty";

async function guardar({ supabase, corredor }: Sesion, cambios: Cambios): Promise<boolean> {
  const { error } = await supabase.from("corredores").update(cambios).eq("id", corredor.id);
  if (error) {
    console.error(JSON.stringify({ evento: "error_guardar_ajuste", que: Object.keys(cambios).join(","), codigo: error.code ?? null }));
    return false;
  }
  revalidatePath("/panel", "layout");
  return true;
}

/** Cómo escribe la asistente. Vacío también vale: usa su manera de siempre. */
export async function guardarTono(f: FormData): Promise<Resultado> {
  const s = await sesionConCorredor();
  const tono = leerTono(texto(f, "tono"));
  if (!tono.ok) return mal(tono.motivo, "tono");
  if (!(await guardar(s, { tono: tono.valor }))) return mal(NO_SE_GUARDO);
  if (esVuelta(f)) return bien(`${deLaAsistente(s)} escribe como antes.`);
  return bien(tono.valor ? `Guardado: ${deLaAsistente(s)} ya escribe así.` : `Guardado: ${deLaAsistente(s)} escribe a su manera de siempre.`, {
    deshacer: { tono: s.corredor.tono ?? "", vuelta: "si" },
  });
}

/** Los temas que no contesta y le pasa al corredor (campos `tema` y lo que quedó escrito en `otro`; al deshacer, `temas`, uno por renglón). */
export async function guardarTemas(f: FormData): Promise<Resultado> {
  const s = await sesionConCorredor();
  const asistente = deLaAsistente(s);
  const temas = leerTemas([...f.getAll("tema").map(String), texto(f, "otro"), texto(f, "temas")]);
  if (!temas.ok) return mal(temas.motivo, "otro");
  // Sin ningún tema contesta (o propone respuesta) para todo: se guarda solo si eso es lo que se quiere.
  if (!temas.valor.length && !esSeguro(f) && !esVuelta(f)) {
    return mal(
      s.corredor.respuesta_automatica
        ? `Sin temas, ${asistente} contesta sola hasta las ofertas y las quejas. ¿La dejas así?`
        : `Sin temas, ${asistente} te propone respuesta para todo, también para ofertas y quejas. ¿La dejas así?`,
      undefined,
      { seguir: "Guardar sin temas" },
    );
  }
  if (!(await guardar(s, { reglas_escalamiento: temas.valor }))) return mal(NO_SE_GUARDO);
  if (esVuelta(f)) return bien("Tus temas quedaron como estaban.");
  const n = temas.valor.length;
  return bien(n ? `Guardado: te pasa ${n} ${n === 1 ? "tema" : "temas"}.` : "Guardado: no te pasa ningún tema.", {
    deshacer: { temas: (s.corredor.reglas_escalamiento ?? []).join("\n"), vuelta: "si" },
  });
}

/** Que conteste sola (`sola=si`) o que cada respuesta espere el visto bueno (`sola=no`). */
export async function cambiarSola(f: FormData): Promise<Resultado> {
  const s = await sesionConCorredor();
  const asistente = deLaAsistente(s);
  const pedido = texto(f, "sola");
  if (pedido !== "si" && pedido !== "no") return mal("Elige si contesta sola o espera tu visto bueno.");
  const sola = pedido === "si";
  if (sola && !(s.corredor.reglas_escalamiento ?? []).length && !esSeguro(f) && !esVuelta(f)) {
    return mal(`No tienes temas para ti: ${asistente} contestaría hasta las ofertas y las quejas.`, undefined, {
      seguir: "Que conteste sola igual",
      enlace: { href: "/panel/ajustes?ver=asistente#reglas", texto: "Elegir mis temas" },
    });
  }
  const listo = sola ? `${asistente} ya contesta sola.` : `${asistente} espera tu visto bueno: cada respuesta te queda en Revisar.`;
  // Tocó la que ya estaba: no hay nada que guardar ni que deshacer.
  if (!esVuelta(f) && sola === s.corredor.respuesta_automatica) return bien(listo);
  if (!(await guardar(s, { respuesta_automatica: sola }))) return mal(NO_SE_GUARDO);
  return esVuelta(f) ? bien(listo) : bien(listo, { deshacer: { sola: sola ? "no" : "si", vuelta: "si" } });
}

export async function guardarNombre(f: FormData): Promise<Resultado> {
  const s = await sesionConCorredor();
  const nombre = leerNombreAsistente(texto(f, "nombre_asistente"));
  if (!nombre.ok) return mal(nombre.motivo, "nombre_asistente");
  if (!(await guardar(s, { nombre_asistente: nombre.valor }))) return mal(NO_SE_GUARDO);
  if (esVuelta(f)) return bien(`Se llama ${nombre.valor}, como antes.`);
  return bien(`Guardado: ahora se llama ${nombre.valor}.`, { deshacer: { nombre_asistente: deLaAsistente(s), vuelta: "si" } });
}

/** Cómo nombra al corredor con sus clientes («Patricia le estará esperando»). */
export async function guardarContacto(f: FormData): Promise<Resultado> {
  const s = await sesionConCorredor();
  const nombre = leerNombreContacto(texto(f, "nombre_contacto"));
  if (!nombre.ok) return mal(nombre.motivo, "nombre_contacto");
  if (!(await guardar(s, { nombre_contacto: nombre.valor }))) return mal(NO_SE_GUARDO);
  if (esVuelta(f)) return bien("Tu nombre quedó como antes.");
  return bien(`Guardado: con tus clientes eres ${nombre.valor}.`, { deshacer: { nombre_contacto: s.corredor.nombre_contacto, vuelta: "si" } });
}

/** La comisión en ventas, con decimales («4,5»). */
export async function guardarComision(f: FormData): Promise<Resultado> {
  const s = await sesionConCorredor();
  const pct = leerComision(texto(f, "comision_pct"));
  if (!pct.ok) return mal(pct.motivo, "comision_pct");
  if (!(await guardar(s, { comision_pct: pct.valor }))) return mal(NO_SE_GUARDO);
  if (esVuelta(f)) return bien(`Tu comisión quedó en ${comisionTexto(pct.valor)} %, como antes.`);
  return bien(`Guardado: cobras ${comisionTexto(pct.valor)} % en ventas.`, { deshacer: { comision_pct: String(s.corredor.comision_pct ?? 5), vuelta: "si" } });
}

/** A qué hora sale el plan del día. En punto: es cuando corre la tarea que lo manda. */
export async function guardarHoraPlan(f: FormData): Promise<Resultado> {
  const s = await sesionConCorredor();
  const hora = leerHoraPlan(texto(f, "hora_plan"));
  if (!hora.ok) return mal(hora.motivo, "hora_plan");
  if (!(await guardar(s, { hora_plan_dia: hora.valor }))) return mal(NO_SE_GUARDO);
  const listo = `El plan del día te llega a las ${horaPlanTexto(hora.valor)}`;
  return esVuelta(f) ? bien(listo) : bien(listo, { deshacer: { hora_plan: horaEnQueLlega(s.corredor.hora_plan_dia), vuelta: "si" } });
}

/** Dónde y de qué precio busca dueños (campos `zona`, lo escrito en `nueva` y los dos precios; al deshacer, `zonas`, una por renglón). */
export async function guardarBusqueda(f: FormData): Promise<Resultado> {
  const s = await sesionConCorredor();
  const lista = [...f.getAll("zona").map(String), ...texto(f, "zonas").split("\n")];
  if (texto(f, "nueva").trim()) {
    const nueva = leerZona(texto(f, "nueva"));
    if (!nueva.ok) return mal(nueva.motivo, "nueva");
    lista.push(nueva.valor);
  }
  const zonas = leerZonas(lista);
  if (!zonas.ok) return mal(zonas.motivo, "nueva");
  const rango = leerRangoPrecios(texto(f, "precio_min"), texto(f, "precio_max"));
  if (!rango.ok) return mal(rango.motivo, rango.campo);
  if (!zonas.valor.length && !esSeguro(f) && !esVuelta(f)) {
    return mal("Sin zonas no hay dónde buscar: la búsqueda de dueños se detiene. ¿La dejas así?", undefined, { seguir: "Guardar sin zonas" });
  }
  // Lo de antes no viene con la sesión. Si no se puede leer, se guarda igual y solo no se ofrece deshacer.
  const { data: antes } = await s.supabase.from("corredores").select("zonas_e24, precio_busqueda_min, precio_busqueda_max").eq("id", s.corredor.id).maybeSingle();
  const deshacer = antes && {
    zonas: ((antes.zonas_e24 as string[] | null) ?? []).join("\n"),
    precio_min: String(antes.precio_busqueda_min ?? ""),
    precio_max: String(antes.precio_busqueda_max ?? ""),
    vuelta: "si",
  };
  if (!(await guardar(s, { zonas_e24: zonas.valor, precio_busqueda_min: rango.valor.min, precio_busqueda_max: rango.valor.max }))) return mal(NO_SE_GUARDO);
  if (esVuelta(f)) return bien("La búsqueda de dueños quedó como estaba.");
  return bien(
    zonas.valor.length ? `Guardado: busca en ${zonasTexto(zonas.valor)}, ${rangoTexto(rango.valor)}.` : "Guardado: sin zonas, la búsqueda de dueños está detenida.",
    deshacer ? { deshacer } : {},
  );
}

/** Quita la conexión con Google: el permiso cifrado se borra de la base. */
export async function quitarGoogle(): Promise<Resultado> {
  const { corredor } = await sesionConCorredor();
  const { error } = await createAdminClient().from("google_conexiones").delete().eq("corredor_id", corredor.id);
  if (error) {
    console.error(JSON.stringify({ evento: "error_quitar_google", codigo: error.code ?? null }));
    return mal("No se pudo desconectar. Vuelve a intentarlo en un momento.");
  }
  revalidatePath("/panel", "layout");
  return bien("Google desconectado.");
}

/**
 * Manda la plantilla hello_world de Meta (viene aprobada en todo número, en inglés) al celular que escriba el corredor, desde su
 * propio número. En la demostración no sale nada, y el registro no lleva el teléfono ni el mensaje de Meta.
 */
export async function mandarPrueba(f: FormData): Promise<Resultado> {
  const { corredor } = await sesionConCorredor();
  const para = normalizarTelefono(texto(f, "telefono"));
  if (!para) return mal("Escribe el celular completo, por ejemplo 8888 8888. Si es de otro país, con su código: +1 305…", "telefono");
  if (corredor.activo === false) return mal("Esta es una cuenta de demostración: no manda nada por WhatsApp.");
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  if (!token || !corredor.whatsapp_phone_number_id) return mal("WhatsApp todavía no está conectado. De eso se encarga soporte.");
  try {
    // Una prueba cada 5 minutos por corredor: con la llave de la plataforma no se le escribe a cualquiera sin freno.
    const libre = await reclamarConSupabase(createAdminClient())(`prueba_whatsapp:${corredor.id}`, 5);
    if (!libre) return mal("Ya mandaste una prueba hace poco. Espera 5 minutos para mandar otra.");
    await crearEnviadorWhatsApp(token).plantilla(corredor.whatsapp_phone_number_id, para, "hello_world", [], "en_US");
  } catch (e) {
    console.error(JSON.stringify({ evento: "error_prueba_whatsapp", error: errorSeguro(e) }));
    return mal(e instanceof ErrorWhatsApp ? `WhatsApp no aceptó el mensaje. ${explicarErrorWhatsApp(e)}` : "No se pudo mandar la prueba. Vuelve a intentarlo en un momento.");
  }
  return bien("Prueba enviada: en un minuto llega un mensaje en inglés que dice «Hello World».");
}
